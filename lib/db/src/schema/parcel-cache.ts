import { pgTable, text, jsonb, timestamp, integer, boolean, primaryKey, real, index, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const parcelCacheTable = pgTable('parcel_cache', {
  countyId: text('county_id').notNull(), source: text('source').notNull(), parcelId: text('parcel_id').notNull(),
  payload: jsonb('payload').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
  sourceUpdatedAt: timestamp('source_updated_at', { withTimezone: true }), taxYear: integer('tax_year'),
  noAdvertisingMail: boolean('no_advertising_mail').notNull().default(true),
  minLat: real('min_lat').notNull(), maxLat: real('max_lat').notNull(), minLon: real('min_lon').notNull(), maxLon: real('max_lon').notNull(),
}, t => [
  primaryKey({ columns: [t.countyId, t.source, t.parcelId] }),
  index('parcel_cache_county_bounds_idx').on(t.countyId, t.minLat, t.maxLat),
  check('parcel_cache_no_advertising_mail', sql`(${t.noAdvertisingMail} = true AND ${t.payload}->'restrictions'->>'noAdvertisingMail' = 'true') IS TRUE`),
  check('parcel_cache_county_source', sql`(${t.countyId} = 'fulton_ga' AND ${t.source} = 'fulton_arcgis') OR (${t.countyId} = 'chatham_ga' AND ${t.source} = 'chatham_sagis' AND ${t.taxYear} IS NULL) OR (${t.countyId} = 'liberty_ga' AND ${t.source} = 'liberty_crc' AND ${t.taxYear} IS NULL)`),
]);
