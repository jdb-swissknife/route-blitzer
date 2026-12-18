import crypto from "node:crypto";
import { pool } from "@workspace/db";
import {
  SAVANNAH_CAMPAIGN_NAME,
  SAVANNAH_CAMPAIGN_SLUG,
  SAVANNAH_MARKET_SLUG,
  SAVANNAH_OWNER_USERNAME,
  SAVANNAH_PLANNING_SCOPE,
  SAVANNAH_TEAM_NAME,
  SAVANNAH_TEAM_SLUG,
  SAVANNAH_TIMEZONE,
  SAVANNAH_WORKSPACE_NAME,
  SAVANNAH_WORKSPACE_SLUG,
  SAVANNAH_ZONES,
  assertSavannahSeedAllowed,
  leadExternalKey,
  loadSavannahLeads,
  normalizeAddress,
} from "./seed-savannah-lib";

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const key = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt:${salt}:${key}`;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required");
  }
  const leads = loadSavannahLeads();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('mindvault-savannah-seed-v1'))",
    );
    const existing = await client.query<{ slug: string }>(
      "SELECT slug FROM workspaces",
    );
    assertSavannahSeedAllowed({
      seedMarket: process.env.SEED_MARKET,
      seedWorkspace: process.env.SEED_WORKSPACE,
      existingWorkspaceSlugs: existing.rows.map((row) => row.slug),
    });

    const password = process.env.SEED_SAVANNAH_OWNER_PASSWORD;
    const owner = await client.query<{ id: number }>(
      `SELECT id FROM users WHERE username = $1 AND deactivated_at IS NULL LIMIT 1`,
      [SAVANNAH_OWNER_USERNAME],
    );
    let ownerUserId = owner.rows[0]?.id;
    if (!ownerUserId) {
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
         VALUES ($1, 'MindVault', 'Savannah', 'manager', $2, $3)
         RETURNING id`,
        [
          SAVANNAH_OWNER_USERNAME,
          password ? hashPassword(password) : null,
          !password,
        ],
      );
      ownerUserId = inserted.rows[0].id;
    }

    const workspace = await client.query<{ id: number }>(
      `SELECT id FROM workspaces WHERE slug = $1 LIMIT 1`,
      [SAVANNAH_WORKSPACE_SLUG],
    );
    let workspaceId = workspace.rows[0]?.id;
    if (!workspaceId) {
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO workspaces (name, slug, vertical_label, country_code, state_code, timezone)
         VALUES ($1, $2, 'MindVault Field', 'US', 'GA', $3)
         RETURNING id`,
        [SAVANNAH_WORKSPACE_NAME, SAVANNAH_WORKSPACE_SLUG, SAVANNAH_TIMEZONE],
      );
      workspaceId = inserted.rows[0].id;
    } else {
      await client.query(
        `UPDATE workspaces SET timezone = $2, state_code = 'GA', updated_at = now()
         WHERE id = $1 AND slug = $3`,
        [workspaceId, SAVANNAH_TIMEZONE, SAVANNAH_WORKSPACE_SLUG],
      );
    }

    const team = await client.query<{ id: number }>(
      `SELECT id FROM teams WHERE workspace_id = $1 AND slug = $2 LIMIT 1`,
      [workspaceId, SAVANNAH_TEAM_SLUG],
    );
    let teamId = team.rows[0]?.id;
    if (!teamId) {
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO teams (workspace_id, name, slug, leader_user_id, status)
         VALUES ($1, $2, $3, $4, 'active')
         RETURNING id`,
        [workspaceId, SAVANNAH_TEAM_NAME, SAVANNAH_TEAM_SLUG, ownerUserId],
      );
      teamId = inserted.rows[0].id;
    }

    await client.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status)
       VALUES ($1, $2, 'leader', 'active')
       ON CONFLICT (team_id, user_id) DO NOTHING`,
      [teamId, ownerUserId],
    );
    const membership = await client.query<{ id: number }>(
      `SELECT id FROM team_memberships WHERE team_id = $1 AND user_id = $2 LIMIT 1`,
      [teamId, ownerUserId],
    );

    const campaign = await client.query<{ id: number }>(
      `SELECT id FROM blitz_campaigns WHERE workspace_id = $1 AND slug = $2 LIMIT 1`,
      [workspaceId, SAVANNAH_CAMPAIGN_SLUG],
    );
    let campaignId = campaign.rows[0]?.id;
    if (!campaignId) {
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO blitz_campaigns
           (workspace_id, team_id, market_slug, name, slug, objective, status, timezone, start_date, end_date, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, '2026-12-01', '2027-12-31', $8)
         RETURNING id`,
        [
          workspaceId,
          teamId,
          SAVANNAH_MARKET_SLUG,
          SAVANNAH_CAMPAIGN_NAME,
          SAVANNAH_CAMPAIGN_SLUG,
          "MindVault Studio Savannah door-to-door field campaign",
          SAVANNAH_TIMEZONE,
          ownerUserId,
        ],
      );
      campaignId = inserted.rows[0].id;
    }
    await client.query(
      `UPDATE workspaces SET active_blitz_campaign_id = $2, updated_at = now()
       WHERE id = $1 AND slug = $3`,
      [workspaceId, campaignId, SAVANNAH_WORKSPACE_SLUG],
    );
    if (membership.rows[0]) {
      await client.query(
        `INSERT INTO blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
         VALUES ($1, $2, 'manager', 'selected')
         ON CONFLICT (blitz_campaign_id, team_membership_id) DO NOTHING`,
        [campaignId, membership.rows[0].id],
      );
    }

    const neighborhoodIdByZone = new Map<string, number>();
    const zoneIdByCode = new Map<string, number>();
    for (const zone of SAVANNAH_ZONES) {
      const neighborhoodName = `${zone.name} leads`;
      const existingNeighborhood = await client.query<{ id: number }>(
        `SELECT id FROM neighborhoods WHERE name = $1 AND city = $2 AND zip = $3 LIMIT 1`,
        [neighborhoodName, zone.city, zone.zip],
      );
      let neighborhoodId = existingNeighborhood.rows[0]?.id;
      if (!neighborhoodId) {
        const zoneLeads = leads.filter((lead) => lead.zone === zone.code);
        const lat =
          zoneLeads.reduce((sum, lead) => sum + lead.lat, 0) / zoneLeads.length;
        const lng =
          zoneLeads.reduce((sum, lead) => sum + lead.lng, 0) / zoneLeads.length;
        const inserted = await client.query<{ id: number }>(
          `INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id`,
          [
            neighborhoodName,
            zone.city,
            zone.zip,
            zone.county,
            lat,
            lng,
            `MindVault Savannah ${zone.code}`,
          ],
        );
        neighborhoodId = inserted.rows[0].id;
      }
      neighborhoodIdByZone.set(zone.code, neighborhoodId);

      const existingZone = await client.query<{ id: number }>(
        `SELECT id FROM zones WHERE planning_scope_key = $1 AND name = $2 LIMIT 1`,
        [SAVANNAH_PLANNING_SCOPE, zone.name],
      );
      let zoneId = existingZone.rows[0]?.id;
      if (!zoneId) {
        const inserted = await client.query<{ id: number }>(
          `INSERT INTO zones (name, color, planning_scope_key, status, sort_order, blitz_campaign_id, created_by_user_id)
           VALUES ($1, $2, $3, 'active', $4, $5, $6)
           RETURNING id`,
          [
            zone.name,
            zone.color,
            SAVANNAH_PLANNING_SCOPE,
            zone.sortOrder,
            campaignId,
            ownerUserId,
          ],
        );
        zoneId = inserted.rows[0].id;
      }
      zoneIdByCode.set(zone.code, zoneId);

      await client.query(
        `INSERT INTO zone_neighborhoods (zone_id, neighborhood_id, blitz_campaign_id)
         SELECT $1, $2, $3
         WHERE NOT EXISTS (
           SELECT 1 FROM zone_neighborhoods
           WHERE zone_id = $1 AND neighborhood_id = $2 AND revoked_at IS NULL
         )`,
        [zoneId, neighborhoodId, campaignId],
      );
    }

    let createdHomes = 0;
    let updatedHomes = 0;
    for (const lead of leads) {
      const neighborhoodId = neighborhoodIdByZone.get(lead.zone);
      const zoneId = zoneIdByCode.get(lead.zone);
      if (!neighborhoodId || !zoneId) {
        throw new Error(`Missing zone mapping for ${lead.zone}`);
      }
      const externalKey = leadExternalKey(lead);
      const productContext = JSON.stringify({
        website: lead.website,
        sector: lead.sector,
        priority: lead.priority,
        sourceUrl: lead.sourceUrl,
        geocodeSource: lead.geocodeSource,
        routeDay: lead.routeDay,
        callType: lead.callType,
        zone: lead.zone,
        market: "savannah",
      });
      const existingHome = await client.query<{ id: number }>(
        `SELECT id FROM homes WHERE external_home_key = $1 LIMIT 1`,
        [externalKey],
      );
      let homeId = existingHome.rows[0]?.id;
      if (!homeId) {
        const inserted = await client.query<{ id: number }>(
          `INSERT INTO homes (
             neighborhood_id, blitz_campaign_id, external_home_key, display_address, normalized_address,
             latitude, longitude, owner_name, contact_name, contact_phone, property_type,
             product_context, notes_summary, current_status
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'to_knock')
           RETURNING id`,
          [
            neighborhoodId,
            campaignId,
            externalKey,
            lead.address,
            normalizeAddress(lead.address),
            lead.lat,
            lead.lng,
            lead.name,
            lead.name,
            lead.phone,
            lead.sector,
            productContext,
            lead.notes,
          ],
        );
        homeId = inserted.rows[0].id;
        createdHomes += 1;
      } else {
        await client.query(
          `UPDATE homes SET
             neighborhood_id = $2,
             blitz_campaign_id = $3,
             display_address = $4,
             normalized_address = $5,
             latitude = $6,
             longitude = $7,
             owner_name = $8,
             contact_name = $9,
             contact_phone = $10,
             property_type = $11,
             product_context = $12,
             notes_summary = $13,
             updated_at = now()
           WHERE id = $1`,
          [
            homeId,
            neighborhoodId,
            campaignId,
            lead.address,
            normalizeAddress(lead.address),
            lead.lat,
            lead.lng,
            lead.name,
            lead.name,
            lead.phone,
            lead.sector,
            productContext,
            lead.notes,
          ],
        );
        updatedHomes += 1;
      }

      await client.query(
        `INSERT INTO zone_homes (zone_id, home_id, blitz_campaign_id)
         SELECT $1, $2, $3
         WHERE NOT EXISTS (
           SELECT 1 FROM zone_homes
           WHERE zone_id = $1 AND home_id = $2 AND revoked_at IS NULL
         )`,
        [zoneId, homeId, campaignId],
      );
    }

    const counts = await client.query<{
      zones: string;
      homes: string;
    }>(
      `SELECT
         (SELECT count(*) FROM zones WHERE planning_scope_key = $1) AS zones,
         (SELECT count(*) FROM homes WHERE external_home_key LIKE 'mindvault-savannah:%') AS homes`,
      [SAVANNAH_PLANNING_SCOPE],
    );

    await client.query("COMMIT");
    console.log(
      JSON.stringify(
        {
          workspaceId,
          teamId,
          campaignId,
          ownerUserId,
          createdHomes,
          updatedHomes,
          zones: Number(counts.rows[0].zones),
          homes: Number(counts.rows[0].homes),
        },
        null,
        2,
      ),
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
