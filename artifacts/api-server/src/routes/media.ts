import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, mediaTable } from "@workspace/db";
import { writeFile, readFile } from "fs/promises";
import { existsSync, mkdirSync } from "fs";
import { join, extname } from "path";
import { processMediaTranscription } from "../lib/speko-transcription";
import { canAccessVisit } from "../lib/visit-access";
import { decodeBase64Payload } from "../lib/media-payload";
import { savePilotAudio, pilotUploadDirectory } from "../lib/pilot-audio";
import { fieldNoteVisit } from '../lib/field-note-access';
import { savePilotPhoto } from '../lib/pilot-photo';

const router: IRouter = Router();

const UPLOAD_DIR = process.env.PULSIA_GEORGIA_PILOT === "true" ? pilotUploadDirectory() : join(process.cwd(), "data", "uploads");
if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });

export { decodeBase64Payload } from "../lib/media-payload";

// List media for a visit
router.get("/visits/:visitId/media", async (req, res): Promise<void> => {
  const visitId = parseInt(req.params.visitId);
  const privateAccess = await canAccessVisit(req, visitId);
  const photoAccess = process.env.PULSIA_GEORGIA_PILOT === "true" && await fieldNoteVisit(req, visitId);
  if (!privateAccess && !photoAccess) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }
  const media = await db
    .select()
    .from(mediaTable)
    .where(eq(mediaTable.homeVisitId, visitId))
    .orderBy(mediaTable.createdAt);
  res.json(process.env.PULSIA_GEORGIA_PILOT !== "true" ? media : media.filter(item => item.type === "photo" ? !!photoAccess : privateAccess));
});

// Create media record (JSON with URL — used for external/already-stored files)
router.post("/visits/:visitId/media", async (req, res): Promise<void> => {
  const visitId = parseInt(req.params.visitId);
  if (!(await canAccessVisit(req, visitId))) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }
  const [media] = await db
    .insert(mediaTable)
    .values({
      homeVisitId: visitId,
      type: req.body.type,
      url: req.body.url,
      filename: req.body.filename,
      caption: req.body.caption,
      mimeType: req.body.mimeType,
      sizeBytes: req.body.sizeBytes,
    })
    .returning();
  res.status(201).json(media);
});

// Upload file (photo or voice note) — base64 JSON body
// Body: { type: "photo"|"audio", base64: "...", filename: "...", mimeType: "..." }
router.post("/visits/:visitId/media/upload", async (req, res): Promise<void> => {
  const visitId = parseInt(req.params.visitId);
  const pilotPhoto = process.env.PULSIA_GEORGIA_PILOT === "true" && req.body.type === "photo";
  if (!(pilotPhoto ? await fieldNoteVisit(req, visitId) : await canAccessVisit(req, visitId))) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }
  const { type, base64, filename, caption } = req.body;

  if (process.env.PULSIA_GEORGIA_PILOT === "true") {
    try { res.status(201).json(await (type === "photo" ? savePilotPhoto(visitId, req.userId!, req.body) : savePilotAudio(visitId, req.userId!, req.body))); }
    catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Recording upload failed" }); }
    return;
  }

  if (!base64 || !filename) {
    res.status(400).json({ error: "base64 and filename are required" });
    return;
  }

  const buf = decodeBase64Payload(base64);

  // Generate unique filename
  const ext = extname(filename) || (type === "audio" ? ".webm" : ".jpg");
  const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  const filePath = join(UPLOAD_DIR, uniqueName);

  await writeFile(filePath, buf);

  const mimeType =
    req.body.mimeType ||
    (ext === ".webm" ? "audio/webm" : ext === ".png" ? "image/png" : "image/jpeg");

  const [media] = await db
    .insert(mediaTable)
    .values({
      homeVisitId: visitId,
      type: type || "photo",
      url: `/api/media/file/${uniqueName}`,
      filename,
      caption,
      mimeType,
      sizeBytes: buf.length,
      transcriptionStatus: type === "audio" ? "processing" : "none",
    })
    .returning();

  if (type === "audio") {
    // Return the stored media immediately; Speko transcription and structured
    // coaching run asynchronously and update the media record for polling.
    void processMediaTranscription(media.id, {
      buffer: buf,
      filename,
      mimeType,
    });
  }

  res.status(201).json(media);
});

// Serve uploaded files
router.get("/media/file/:filename", async (req, res): Promise<void> => {
  const filename = req.params.filename;
  // Prevent path traversal
  if (filename.includes("..") || filename.includes("/")) {
    res.status(400).json({ error: "Invalid filename" });
    return;
  }

  const [media] = await db
    .select({ homeVisitId: mediaTable.homeVisitId, type: mediaTable.type, mimeType: mediaTable.mimeType, transcriptionMetadata:mediaTable.transcriptionMetadata })
    .from(mediaTable)
    .where(eq(mediaTable.url, `/api/media/file/${filename}`))
    .limit(1);
  const memo=(media?.transcriptionMetadata as Record<string,unknown>|null)?.recordingPurpose==='rep_memo';
  const photo = process.env.PULSIA_GEORGIA_PILOT === "true" && media?.type === "photo";
  if (!media || !((memo || photo) ? await fieldNoteVisit(req, media.homeVisitId) : await canAccessVisit(req, media.homeVisitId))) {
    res.status(404).json({ error: "File not found" });
    return;
  }

  const filePath = join(UPLOAD_DIR, filename);
  if (!existsSync(filePath)) {
    res.status(404).json({ error: "File not found" });
    return;
  }

  const data = await readFile(filePath);
  const ext = extname(filename);
  const mime =
    ext === ".webm" ? "audio/webm" :
    ext === ".png" ? "image/png" :
    ext === ".mp4" ? "video/mp4" :
    "image/jpeg";

  res.setHeader("Content-Type", process.env.PULSIA_GEORGIA_PILOT === "true" ? media.mimeType || "application/octet-stream" : mime);
  res.setHeader("Cache-Control", process.env.PULSIA_GEORGIA_PILOT === "true" ? "private, no-store" : "public, max-age=31536000");
  res.send(data);
});

export default router;
