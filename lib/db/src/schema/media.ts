import { pgTable, text, serial, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { homeVisitsTable } from "./home-visits";

export const mediaTable = pgTable("media", {
  id: serial("id").primaryKey(),
  homeVisitId: integer("home_visit_id").notNull().references(() => homeVisitsTable.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  url: text("url").notNull(),
  filename: text("filename").notNull(),
  caption: text("caption"),
  mimeType: text("mime_type"),
  sizeBytes: integer("size_bytes"),
  transcript: text("transcript"),
  transcriptionStatus: text("transcription_status").notNull().default("none"),
  transcriptionError: text("transcription_error"),
  aiStructured: jsonb("ai_structured"),
  transcriptionMetadata: jsonb("transcription_metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertMediaSchema = createInsertSchema(mediaTable).omit({ id: true, createdAt: true });
export type InsertMedia = z.infer<typeof insertMediaSchema>;
export type Media = typeof mediaTable.$inferSelect;
