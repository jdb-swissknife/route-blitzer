# Solar-first campaign availability — local candidate, 2026-09-18

Owner standard: Solar is available by default for this business; HVAC may be secondary. Availability, targeting/scoring, homeowner interest, and installer authorization are distinct.

## Configuration and scope

`PULSIA_SOLAR_FIRST_SCOPES_JSON` is a server-only JSON array of exact canonical `{workspaceId, teamId}` pairs. The default is `[]`. IDs come from the authenticated team model, not request body, display names, email domains, geography, or a global tenant assumption. No existing business policy setting was found in the workspace/team schema; this opt-in therefore requires a separately reviewed mapping for each deployment. It is not enabled on any public service by this change.

Only newly created campaigns in the configured pairs acquire `settings.salesOfferingPolicy = solar_first_v1`. Existing campaigns and history are not backfilled. Unrelated team defaults remain unchanged. Malformed configuration fails closed. No schema change is required.

For a new scoped campaign:
- Omitted products select Solar targeting with `unscored_neutral` unless the caller explicitly supplies a targeting mode. This is a visible neutral/manual default, not Solar scoring evidence.
- Explicit HVAC targeting retains its role, weights, `primaryProductCode`, score readiness, and score visibility. Missing Solar is added as `offer_only`, weight 0.
- Empty or invalid targeting mixes still fail validation. Explicit Solar targeting without a mode still fails.
- Solar may not be removed from a campaign created with this policy. Legacy draft edits retain their prior rules.
- New-policy visit forms start with general product context and no interest selected. Solar is displayed first, but no interest/result is submitted unless selected.
- The closer brief now includes explicitly recorded product-interest rows from its authorized visit timeline. The return outcome product starts at “Not recorded”; the closer must select it. This records visit-level product context, not a new product-specific revenue ledger or installer approval.

`primaryProductCode` continues to mean the targeting product. It was deliberately not repurposed as the standard sales offering.

## Release separation

Authoritative local test tree: /root/projects/route-blitzer-hrn-reliability-20260918
Portable Field foundation: /root/projects/pulsia-solar-first-release-prep-20260918/field
Evidence: /root/business/planning/pulsia-solar-first-20260918

The portable foundation starts from 0ff5aeb20c3c1284cb197b09a5075b5142cf864d and overlays the reviewed Solar feature, brief/product-context presentation, prior idempotency/return-home fixes, late-hour Calendar fix, and local-font HTML. It does NOT include the localhost synthetic handoff, synthetic map or its fixture-only startup composition. Dependencies are installed from the frozen lockfile, not linked to prior worktrees.

This is not an approved connected-staging release. An environment-specific HRN/Field binding loader, bounded public staging runtime, exact account/installer scope, paired release identity and authenticated HTTPS acceptance remain release gates. Do not expose the acceptance runner or extend its fixed expiry. Refer to DEPLOYMENT-PROPOSAL.txt in the evidence directory.

## Verification limits

New local browser checks cover desktop and emulated mobile, not physical phones. Follow-up outcome/product attribution is exercised; this change does not introduce or certify a product-level sold-revenue ledger. No real recording, real homeowner, public account reset, invitation, provider activation, or public deployment is authorized by this source change. PULSIA-BRAND-001 remains open for owner review.
