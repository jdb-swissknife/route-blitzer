import { Router, type IRouter } from "express";
import {
  desc,
  eq,
  and,
  or,
  isNull,
  gt,
  sql,
  exists,
  type SQL,
} from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  agentSuggestionsTable,
  teamMembershipsTable,
  usersTable,
} from "@workspace/db";
import { suggestionBus } from "../lib/suggestion-bus";
import { canAccessAppointment } from "../lib/appointment-access";
import type { Request } from "express";
import { requireAuth, canSeeAllReps } from "../middlewares/local-auth";

/**
 * App-facing suggestions feed (what the rep sees).
 *
 *   GET   /api/suggestions          -- list (status filter; expired excluded by default)
 *   PATCH /api/suggestions/:id      -- unread / read / acted / dismissed
 *   GET   /api/suggestions/stream   -- SSE: new suggestions pushed live
 */
const router: IRouter = Router();

async function ownsSuggestionAppointment(
  req: Request,
  data: unknown,
): Promise<boolean> {
  const id = (data as Record<string, unknown> | null)?.appointmentId;
  if (id == null) return true;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0)
    return false;
  return canAccessAppointment(req, id);
}

router.use(requireAuth);

const ListQuery = z.object({
  status: z.enum(["unread", "read", "acted", "dismissed"]).optional(),
  includeExpired: z.coerce.boolean().optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
});

router.get("/suggestions", async (req, res): Promise<void> => {
  const query = ListQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const conditions: SQL[] = [];
  // Callback reminder privacy applies to managers as well as other setters.
  conditions.push(
    sql`(((${agentSuggestionsTable.data}->>'callbackVisitId') is null and coalesce(${agentSuggestionsTable.data}->>'callbackOnly','false') <> 'true') or ${agentSuggestionsTable.repName} = ${req.repName ?? ""})`,
  );
  // Reps see only their own suggestions. Canonical managers see only cards
  // addressed to an active member of their own team; legacy sessions preserve
  // the historical behavior until the legacy data migration is approved.
  if (!canSeeAllReps(req.userRole) && req.repName) {
    conditions.push(eq(agentSuggestionsTable.repName, req.repName));
  }
  if (req.teamId) {
    conditions.push(
      exists(
        db
          .select({ id: teamMembershipsTable.id })
          .from(teamMembershipsTable)
          .innerJoin(usersTable, eq(teamMembershipsTable.userId, usersTable.id))
          .where(
            and(
              eq(teamMembershipsTable.teamId, req.teamId),
              eq(teamMembershipsTable.status, "active"),
              eq(usersTable.username, agentSuggestionsTable.repName),
            ),
          ),
      ),
    );
  }
  if (query.data.status) {
    conditions.push(eq(agentSuggestionsTable.status, query.data.status));
  }
  if (!query.data.includeExpired) {
    const notExpired = or(
      isNull(agentSuggestionsTable.expiresAt),
      gt(agentSuggestionsTable.expiresAt, new Date()),
    );
    if (notExpired) conditions.push(notExpired);
  }

  const suggestions = await db
    .select()
    .from(agentSuggestionsTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(agentSuggestionsTable.createdAt))
    .limit(query.data.limit ?? 50);

  const allowed = await Promise.all(
    suggestions.map((s) => ownsSuggestionAppointment(req, s.data)),
  );
  res.json(suggestions.filter((_, i) => allowed[i]));
});

router.get("/suggestions/stream", async (req, res): Promise<void> => {
  // requireAuth already guarantees req.userId; use repName for scoping.
  const subscriberRepName = req.repName;
  const subscriberCanSeeAll = canSeeAllReps(req.userRole);
  const teamRecipientNames = req.teamId
    ? new Set(
        (
          await db
            .select({ username: usersTable.username })
            .from(teamMembershipsTable)
            .innerJoin(
              usersTable,
              eq(teamMembershipsTable.userId, usersTable.id),
            )
            .where(
              and(
                eq(teamMembershipsTable.teamId, req.teamId),
                eq(teamMembershipsTable.status, "active"),
              ),
            )
        ).map((row) => row.username),
      )
    : null;

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write(": connected\n\n");

  const unsubscribe = suggestionBus.subscribe(async (suggestion) => {
    const data = suggestion.data as Record<string, unknown> | null;
    if (
      (data?.callbackVisitId != null || data?.callbackOnly === true) &&
      suggestion.repName !== subscriberRepName
    )
      return;
    if (!subscriberCanSeeAll && suggestion.repName !== subscriberRepName)
      return;
    if (
      teamRecipientNames &&
      (!suggestion.repName || !teamRecipientNames.has(suggestion.repName))
    )
      return;
    // Re-check the appointment, not just its recipient. Historical misroutes
    // and stale cards must fail closed on the live stream as on the list.
    try {
      if (
        !(await ownsSuggestionAppointment(req, suggestion.data)) ||
        res.destroyed
      )
        return;
      res.write(`event: suggestion\ndata: ${JSON.stringify(suggestion)}\n\n`);
    } catch {
      /* Authorization lookup failure must not disclose the card. */
    }
  });

  const heartbeat = setInterval(() => {
    res.write(": ping\n\n");
  }, 25_000);

  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

const PatchParams = z.object({ id: z.coerce.number().int().positive() });
const PatchBody = z.object({
  status: z.enum(["unread", "read", "acted", "dismissed"]),
});

router.patch("/suggestions/:id", async (req, res): Promise<void> => {
  const params = PatchParams.safeParse(req.params);
  const body = PatchBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res
      .status(400)
      .json({ error: (params.success ? body : params).error?.message });
    return;
  }

  const status = body.data.status;
  const now = new Date();
  const set: Record<string, unknown> = { status };

  if (status === "read") {
    set.readAt = sql`COALESCE(${agentSuggestionsTable.readAt}, ${now})`;
  } else if (status === "acted") {
    set.actedAt = now;
    set.readAt = sql`COALESCE(${agentSuggestionsTable.readAt}, ${now})`;
  } else if (status === "dismissed") {
    set.dismissedAt = now;
  } else if (status === "unread") {
    set.readAt = null;
    set.actedAt = null;
    set.dismissedAt = null;
  }

  const [existing] = await db
    .select({
      id: agentSuggestionsTable.id,
      repName: agentSuggestionsTable.repName,
      data: agentSuggestionsTable.data,
    })
    .from(agentSuggestionsTable)
    .where(eq(agentSuggestionsTable.id, params.data.id))
    .limit(1);
  if (!existing || !(await ownsSuggestionAppointment(req, existing.data))) {
    res.status(404).json({ error: "Suggestion not found" });
    return;
  }
  const existingData = existing.data as Record<string, unknown> | null;
  if (
    (existingData?.callbackVisitId != null ||
      existingData?.callbackOnly === true) &&
    existing.repName !== req.repName
  ) {
    res.status(404).json({ error: "Suggestion not found" });
    return;
  }
  if (req.teamId) {
    const [recipient] = await db
      .select({ id: teamMembershipsTable.id })
      .from(teamMembershipsTable)
      .innerJoin(usersTable, eq(teamMembershipsTable.userId, usersTable.id))
      .where(
        and(
          eq(teamMembershipsTable.teamId, req.teamId),
          eq(teamMembershipsTable.status, "active"),
          eq(usersTable.username, existing.repName ?? ""),
        ),
      )
      .limit(1);
    if (!recipient) {
      res.status(404).json({ error: "Suggestion not found" });
      return;
    }
  } else if (!canSeeAllReps(req.userRole) && existing.repName !== req.repName) {
    res.status(404).json({ error: "Suggestion not found" });
    return;
  }

  const [updated] = await db
    .update(agentSuggestionsTable)
    .set(set)
    .where(eq(agentSuggestionsTable.id, params.data.id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Suggestion not found" });
    return;
  }

  res.json(updated);
});

export default router;
