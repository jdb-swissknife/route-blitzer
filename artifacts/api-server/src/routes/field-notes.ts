import { Router } from "express";
import { z } from "zod/v4";
import { and, eq, desc, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import {
  db,
  notesTable,
  mediaTable,
  homeVisitsTable,
  visitRevisionsTable,
} from "@workspace/db";
import { fieldNoteHome, fieldNoteVisit } from "../lib/field-note-access";
import { savePilotAudio } from "../lib/pilot-audio";
export const fieldNotesRouter = Router();
const audio = z
  .object({
    type: z.literal("audio"),
    base64: z.string().max(14000000),
    mimeType: z.string().max(80),
    recordingPurpose: z.literal("rep_memo"),
    memoConfirmed: z.literal(true),
  })
  .strict();
const noteSchema = z
  .object({
    campaignId: z.number().int().positive(),
    requestId: z.uuid(),
    content: z.string().trim().max(4000).optional(),
    audio: audio.optional(),
  })
  .strict()
  .refine(
    (p) => !!p.content || !!p.audio,
    "Type a note or record your own voice memo first.",
  );
fieldNotesRouter.get(
  "/field-capture/visits/:id/notes/:requestId",
  async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const id = Number(req.params.id),
      campaignId = Number(req.query.campaignId),
      requestId = String(req.params.requestId);
    if (
      !z.uuid().safeParse(requestId).success ||
      !(await fieldNoteVisit(req, id, campaignId))
    ) {
      res.status(404).end();
      return;
    }
    const [row] = await db
      .select()
      .from(visitRevisionsTable)
      .where(
        and(
          eq(visitRevisionsTable.homeVisitId, id),
          eq(visitRevisionsTable.revisedByUserId, req.userId!),
          sql`${visitRevisionsTable.changedFields}->'fieldNote'->>'requestId'=${requestId}`,
        ),
      )
      .limit(1);
    const receipt = (row?.changedFields as Record<string, unknown> | undefined)
      ?.fieldNote as
      | { noteId: number | null; mediaId: number | null }
      | undefined;
    if (!receipt) {
      res.status(404).end();
      return;
    }
    res.json({ requestId, noteId: receipt.noteId, mediaId: receipt.mediaId });
  },
);
fieldNotesRouter.post("/field-capture/visits/:id/notes", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const parsed = noteSchema.safeParse(req.body),
    id = Number(req.params.id);
  if (!parsed.success || !Number.isSafeInteger(id) || id <= 0) {
    res
      .status(400)
      .json({ error: "Valid note, visit and retry identity required." });
    return;
  }
  const body = parsed.data;
  if (!(await fieldNoteVisit(req, id, body.campaignId))) {
    res.status(404).end();
    return;
  }
  const digest = createHash("sha256")
    .update(
      JSON.stringify({
        content: body.content ?? "",
        audio: body.audio ?? null,
      }),
    )
    .digest("hex");
  try {
    const result = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`field-note:${id}:${req.userId}:${body.requestId}`}))`,
      );
      const [prior] = await tx
        .select()
        .from(visitRevisionsTable)
        .where(
          and(
            eq(visitRevisionsTable.homeVisitId, id),
            eq(visitRevisionsTable.revisedByUserId, req.userId!),
            sql`${visitRevisionsTable.changedFields}->'fieldNote'->>'requestId'=${body.requestId}`,
          ),
        )
        .limit(1);
      const receipt = (
        prior?.changedFields as Record<string, unknown> | undefined
      )?.fieldNote as
        | {
            requestId: string;
            digest: string;
            noteId: number | null;
            mediaId: number | null;
          }
        | undefined;
      if (receipt) {
        if (receipt.digest !== digest)
          throw new Error("Retry identity belongs to different note content.");
        return { ...receipt, idempotent: true };
      }
      const media = body.audio
        ? await savePilotAudio(id, req.userId!, body.audio, {
            tx,
            repMemo: true,
          })
        : null;
      const [note] = body.content
        ? await tx
            .insert(notesTable)
            .values({
              homeVisitId: id,
              type: "field_text",
              content: body.content,
            })
            .returning()
        : [];
      const next = {
        requestId: body.requestId,
        digest,
        noteId: note?.id ?? null,
        mediaId: media?.id ?? null,
      };
      await tx
        .insert(visitRevisionsTable)
        .values({
          homeVisitId: id,
          revisedByUserId: req.userId!,
          reason: "Field observation added",
          previousValues: {},
          changedFields: { fieldNote: next },
        });
      return { ...next, idempotent: false };
    });
    res
      .status(result.idempotent ? 200 : 201)
      .json({
        requestId: result.requestId,
        noteId: result.noteId,
        mediaId: result.mediaId,
        idempotent: result.idempotent,
      });
  } catch (error) {
    res
      .status(String(error).includes("Retry identity") ? 409 : 400)
      .json({
        error: error instanceof Error ? error.message : "Note was not saved.",
      });
  }
});
fieldNotesRouter.get("/field-capture/homes/:id/notes", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const id = Number(req.params.id),
    campaignId = Number(req.query.campaignId);
  if (!(await fieldNoteHome(req, campaignId, id))) {
    res.status(404).end();
    return;
  }
  const visits = await db
    .select({
      id: homeVisitsTable.id,
      outcome: homeVisitsTable.outcome,
      visitedAt: homeVisitsTable.visitedAt,
      repName: homeVisitsTable.repName,
    })
    .from(homeVisitsTable)
    .where(
      and(
        eq(homeVisitsTable.homeId, id),
        eq(homeVisitsTable.blitzCampaignId, campaignId),
      ),
    )
    .orderBy(desc(homeVisitsTable.visitedAt), desc(homeVisitsTable.id));
  const entries = [];
  for (const v of visits) {
    const notes = await db
      .select({
        id: notesTable.id,
        content: notesTable.content,
        createdAt: notesTable.createdAt,
      })
      .from(notesTable)
      .where(
        and(
          eq(notesTable.homeVisitId, v.id),
          eq(notesTable.type, "field_text"),
        ),
      );
    const audio = await db
      .select({
        id: mediaTable.id,
        url: mediaTable.url,
        mimeType: mediaTable.mimeType,
        createdAt: mediaTable.createdAt,
      })
      .from(mediaTable)
      .where(
        and(
          eq(mediaTable.homeVisitId, v.id),
          eq(mediaTable.type, "audio"),
          sql`${mediaTable.transcriptionMetadata}->>'recordingPurpose'='rep_memo'`,
        ),
      );
    entries.push({ ...v, notes, audio });
  }
  res.json({ homeId: id, visits: entries });
});
