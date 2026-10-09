import { sql, type SQL } from "drizzle-orm";
import { homesTable } from "@workspace/db";
export function repZoneVisibility(
  userId: number,
  campaignId: number | undefined,
  mode: "shared_pool" | "exclusive_zones",
): SQL {
  const owned =
    campaignId === undefined
      ? sql`EXISTS (SELECT 1 FROM zone_homes zh_owned JOIN zones z_owned ON z_owned.id=zh_owned.zone_id WHERE zh_owned.home_id=${homesTable.id} AND zh_owned.revoked_at IS NULL AND z_owned.status='active' AND z_owned.owner_rep_user_id=${userId})`
      : sql`EXISTS (SELECT 1 FROM zone_homes zh_owned JOIN zones z_owned ON z_owned.id=zh_owned.zone_id WHERE zh_owned.home_id=${homesTable.id} AND zh_owned.blitz_campaign_id=${campaignId} AND zh_owned.revoked_at IS NULL AND z_owned.status='active' AND z_owned.owner_rep_user_id=${userId})`;
  if (mode === "exclusive_zones") return owned;
  const sliced =
    campaignId === undefined
      ? sql`EXISTS (SELECT 1 FROM zone_homes zh_slicing JOIN zones z_slicing ON z_slicing.id=zh_slicing.zone_id WHERE zh_slicing.home_id=${homesTable.id} AND zh_slicing.revoked_at IS NULL AND z_slicing.status='active')`
      : sql`EXISTS (SELECT 1 FROM zone_homes zh_slicing JOIN zones z_slicing ON z_slicing.id=zh_slicing.zone_id WHERE zh_slicing.home_id=${homesTable.id} AND zh_slicing.blitz_campaign_id=${campaignId} AND zh_slicing.revoked_at IS NULL AND z_slicing.status='active')`;
  return sql`(NOT ${sliced} OR ${owned})`;
}
