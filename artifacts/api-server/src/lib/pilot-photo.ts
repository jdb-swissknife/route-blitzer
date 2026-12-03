import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db, mediaTable } from "@workspace/db";
import { decodeBase64Payload } from "./media-payload";
import { pilotUploadDirectory } from "./pilot-audio";

export function validatePilotPhoto(body: Record<string, unknown>) {
  if (body.type !== "photo") throw new Error("Photo type required");
  if (typeof body.base64 !== "string" || body.base64.length > 11_000_000) throw new Error("Photo exceeds 8 MB");
  const bytes = decodeBase64Payload(body.base64);
  if (!bytes.length || bytes.length > 8_000_000) throw new Error("Photo must be between 1 byte and 8 MB");
  const mimeType = String(body.mimeType ?? "");
  const jpeg = mimeType === "image/jpeg" && bytes.subarray(0, 3).toString("hex") === "ffd8ff" && bytes.subarray(-2).toString("hex") === "ffd9";
  const png = mimeType === "image/png" && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  const webp = mimeType === "image/webp" && bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
  if (!(jpeg || png || webp)) throw new Error("Use a JPEG, PNG, or WebP photo matching its format");
  return { bytes, mimeType, extension: jpeg ? "jpg" : png ? "png" : "webp" };
}

export async function savePilotPhoto(visitId: number, userId: number, body: Record<string, unknown>) {
  const { bytes, mimeType, extension } = validatePilotPhoto(body);
  const digest = createHash("sha256").update(bytes).digest("hex");
  const name = `photo-${visitId}-${digest}.${extension}`;
  const url = `/api/media/file/${name}`;
  const dir = pilotUploadDirectory();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${url}))`);
    const [existing] = await tx.select().from(mediaTable).where(and(eq(mediaTable.homeVisitId, visitId), eq(mediaTable.url, url))).limit(1);
    if (existing) return existing;
    await writeFile(join(dir, name), bytes, { mode: 0o600 });
    const [saved] = await tx.insert(mediaTable).values({ homeVisitId: visitId, type: "photo", url, filename: name, mimeType, sizeBytes: bytes.length, caption: "Visit photo", transcriptionStatus: "none", transcriptionMetadata: { uploadedByUserId: userId, sha256: digest, providerProcessing: false } }).returning();
    return saved;
  });
}
