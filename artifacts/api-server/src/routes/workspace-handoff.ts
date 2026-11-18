import { Router, type IRouter } from "express";
import { pool } from "@workspace/db";
import { requireAuth, requireTeamMember } from "../middlewares/local-auth";

export interface SyntheticWorkspaceBinding {
  reference: string;
  userId: number; workspaceId: number; teamId: number; membershipId: number;
  campaignId: number; installerRef: string; region: string; stateCode: string;
  role: "rep"; expiresAt: string;
}

// Local composition seam only. No production/env loader, exchange token, SSO,
// source snapshot or live connector. A public reference is never authorization.
export function syntheticWorkspaceHandoffRouter(inputs: readonly SyntheticWorkspaceBinding[] = []): IRouter {
  if (inputs.length) {
    const u = new URL(process.env.DATABASE_URL || "");
    if (process.env.NODE_ENV !== "test" || u.searchParams.get("host") !== "/tmp/pulsia-hrn-first-pilot-field-20260917/socket" || u.pathname !== "/pulsia_connected_field_synthetic") throw new Error("Refusing non-task synthetic handoff bindings");
  }
  const bindings = inputs.map(b => Object.freeze({ ...b }));
  const router = Router();
  router.get("/workspace-handoff/:reference", requireAuth, requireTeamMember, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const deny = () => { res.status(404).json({ error: "Synthetic handoff unavailable for this account and scope" }); };
    const matches = bindings.filter(b => b.reference === req.params.reference);
    if (matches.length !== 1 || Object.keys(req.query).length) { deny(); return; }
    const b = matches[0];
    const expiry = Date.parse(b.expiresAt);
    if (!/^synthetic-[a-z0-9-]{1,80}$/.test(b.reference) || !b.installerRef.startsWith("synthetic-") || !/^\d{5}$/.test(b.region) || !/^[A-Z]{2}$/.test(b.stateCode) || b.role !== "rep" ||
      ![b.userId,b.workspaceId,b.teamId,b.membershipId,b.campaignId].every(id => Number.isSafeInteger(id) && id > 0) ||
      !Number.isFinite(expiry) || Date.now() >= expiry || expiry > Date.parse("2026-09-18T02:13:18Z") ||
      req.mustReset || req.userId !== b.userId || req.userRole !== b.role || req.workspaceId !== b.workspaceId || req.teamId !== b.teamId || req.teamMembershipId !== b.membershipId || req.teamMembershipRole !== b.role || req.teamMembershipStatus !== "active") { deny(); return; }
    try {
      // Recheck persisted identity, canonical membership, selected campaign,
      // geography and active date window. Cookie claims alone are insufficient.
      const result = await pool.query(`SELECT u.username, t.name AS team_name, w.name AS workspace_name, c.name AS campaign_name
        FROM users u JOIN team_memberships m ON m.user_id=u.id
        JOIN teams t ON t.id=m.team_id JOIN workspaces w ON w.id=t.workspace_id
        JOIN blitz_campaigns c ON c.team_id=t.id AND c.workspace_id=w.id
        JOIN blitz_campaign_members cm ON cm.blitz_campaign_id=c.id AND cm.team_membership_id=m.id
        JOIN blitz_campaign_regions r ON r.blitz_campaign_id=c.id
        WHERE u.id=$1 AND u.role='rep' AND u.deactivated_at IS NULL AND u.must_reset=false
        AND m.id=$2 AND m.status='active' AND m.role='rep' AND t.id=$3 AND t.status='active' AND w.id=$4
        AND c.id=$5 AND c.status='active' AND cm.participation_status='selected'
        AND r.region_type='zip' AND r.region_value=$6 AND r.state_code=$7 AND r.country_code='US'
        AND (now() AT TIME ZONE c.timezone)::date BETWEEN c.start_date AND c.end_date
        AND (SELECT count(*) FROM team_memberships WHERE user_id=u.id)=1`,
        [b.userId,b.membershipId,b.teamId,b.workspaceId,b.campaignId,b.region,b.stateCode]);
      if (result.rows.length !== 1) { deny(); return; }
      res.json({ ...b, ...result.rows[0], state:"synthetic_scope_verified", fieldPath:`/territory?campaignId=${b.campaignId}`, disclosure:"Synthetic practice only. No live installer connection, campaign activation, training completion or payment authorization is granted by this handoff." });
    } catch { res.status(503).json({ error:"Pulsia Field could not verify this handoff. No authorization inferred." }); }
  });
  return router;
}
