import { Router } from "express";
import { pool } from "@workspace/db";
import { requireAuth, requireTeamMember } from "../middlewares/local-auth";
import type { ConnectedConfig } from "../lib/connected-staging";
import { connectedActive, standingPrivate } from "../lib/connected-staging";

export function connectedWorkspaceRouter(c: ConnectedConfig) {
 const router=Router();
 router.get("/workspace-handoff/:reference",requireAuth,requireTeamMember,async(req,res)=>{
  const deny=()=>res.status(404).json({error:"Handoff unavailable for this account and scope"});
  const matches=c.bindings.filter(b=>b.reference===req.params.reference);
  if(matches.length!==1 || Object.keys(req.query).length || !connectedActive(c)){deny();return;}
  const b=matches[0];
  if(req.mustReset || req.userRole!=="rep" || req.userId!==b.userId || req.workspaceId!==b.workspaceId || req.teamId!==b.teamId || req.teamMembershipId!==b.membershipId || req.teamMembershipRole!=="rep" || req.teamMembershipStatus!=="active"){deny();return;}
  try {
   const result=await pool.query(`SELECT u.username,t.name team_name,w.name workspace_name,c.name campaign_name
    FROM users u JOIN team_memberships m ON m.user_id=u.id
    JOIN teams t ON t.id=m.team_id JOIN workspaces w ON w.id=t.workspace_id
    JOIN blitz_campaigns c ON c.team_id=t.id AND c.workspace_id=w.id
    JOIN blitz_campaign_members cm ON cm.blitz_campaign_id=c.id AND cm.team_membership_id=m.id
    JOIN blitz_campaign_regions r ON r.blitz_campaign_id=c.id
    JOIN pulsia_connected_scopes s ON s.reference=$8 AND s.environment_id=$9
    WHERE u.id=$1 AND u.role='rep' AND u.deactivated_at IS NULL AND u.must_reset=false
    AND m.id=$2 AND m.status='active' AND m.role='rep' AND t.id=$3 AND t.status='active' AND w.id=$4
    AND c.id=$5 AND c.status='active' AND cm.participation_status='selected'
    AND r.region_type='zip' AND r.region_value=$6 AND r.state_code=$7 AND r.country_code='US'
    AND ($13::boolean OR (now() AT TIME ZONE c.timezone)::date BETWEEN c.start_date AND c.end_date)
    AND (SELECT count(*) FROM team_memberships WHERE user_id=u.id)=1
    AND s.enabled AND ((s.expires_at IS NULL AND $11::timestamptz IS NULL) OR (s.expires_at>now() AND s.expires_at=$11::timestamptz)) AND s.binding=$10::jsonb
    AND EXISTS(SELECT 1 FROM blitz_campaign_products cp JOIN products p ON p.id=cp.product_id WHERE cp.blitz_campaign_id=c.id AND p.code='solar' AND p.status='active')
    AND NOT EXISTS(SELECT 1 FROM blitz_campaign_products cp JOIN products p ON p.id=cp.product_id WHERE cp.blitz_campaign_id=c.id AND (p.status<>'active' OR NOT p.code=ANY($12::text[])))`,
    [b.userId,b.membershipId,b.teamId,b.workspaceId,b.campaignId,b.region,b.stateCode,b.reference,c.environmentId,JSON.stringify(b),c.expiresAt,b.productCodes,standingPrivate(c)]);
   if(result.rows.length!==1){deny();return;}
   res.json({...b,...result.rows[0],role:"rep",expiresAt:c.expiresAt,state:"connected_scope_verified",fieldPath:`/territory?campaignId=${b.campaignId}`,disclosure:"Fictional connected rehearsal only. This reference grants no access, live installer authorization, training completion or payment readiness."});
  }catch{res.status(503).json({error:"Scope verification unavailable. No authorization inferred."});}
 });
 return router;
}
