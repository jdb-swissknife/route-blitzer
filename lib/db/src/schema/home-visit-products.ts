import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { homeVisitsTable } from "./home-visits";
import { productsTable } from "./products";

export const VISIT_PRODUCT_INTEREST_LEVELS = ["high", "medium", "low", "unknown"] as const;
export const VISIT_PRODUCT_RESULTS = ["interested", "not_interested", "callback", "booked"] as const;

export type VisitProductInterestLevel = (typeof VISIT_PRODUCT_INTEREST_LEVELS)[number];
export type VisitProductResult = (typeof VISIT_PRODUCT_RESULTS)[number];

/**
 * Explicit homeowner product discussion/interest. A row exists only when a
 * rep selected the product during a visit; campaign product availability never
 * creates rows here.
 */
export const homeVisitProductsTable = pgTable(
  "home_visit_products",
  {
    id: serial("id").primaryKey(),
    homeVisitId: integer("home_visit_id")
      .notNull()
      .references(() => homeVisitsTable.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => productsTable.id, { onDelete: "restrict" }),
    interestLevel: text("interest_level"),
    result: text("result"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("home_visit_products_visit_product_uq").on(t.homeVisitId, t.productId),
    index("home_visit_products_product_idx").on(t.productId),
    check(
      "home_visit_products_interest_level_ck",
      sql`${t.interestLevel} IS NULL OR ${t.interestLevel} IN ('high', 'medium', 'low', 'unknown')`,
    ),
    check(
      "home_visit_products_result_ck",
      sql`${t.result} IS NULL OR ${t.result} IN ('interested', 'not_interested', 'callback', 'booked')`,
    ),
  ],
);

export const insertHomeVisitProductSchema = createInsertSchema(homeVisitProductsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertHomeVisitProduct = z.infer<typeof insertHomeVisitProductSchema>;
export type HomeVisitProduct = typeof homeVisitProductsTable.$inferSelect;
