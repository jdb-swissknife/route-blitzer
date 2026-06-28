import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, mediaTable } from "@workspace/db";
import { writeFile, readFile } from "fs/promises";
import { existsSync, mkdirSync } from "fs";
import { join, extname } from "path";

const router: IRouter = Router();

const UPLOAD_DIR = join(process.cwd(), "data", "uploads");
if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });

// List media for a visit
router.get("/visits/:visitId/media", async (req, res): Promise<void> => {
  const visitId = parseInt(req.params.visitId);
  const media = await db
    .select()
    .from(mediaTable)
    .where(eq(mediaTable.homeVisitId, visitId))
    .orderBy(mediaTable.createdAt);
  res.json(media);
});

// Create media record (JSON with URL — used for external/already-stored files)
router.post("/visits/:visitId/media", async (req, res): Promise<void> => {
  const visitId = parseInt(req.params.visitId);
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
  const { type, base64, filename, caption } = req.body;

  if (!base64 || !filename) {
    res.status(400).json({ error: "base64 and filename are required" });
    return;
  }

  // Strip data URI prefix if present
  const raw = base64.replace(/^data:[^;]+;base64,/, "");
  const buf = Buffer.from(raw, "base64");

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
    })
    .returning();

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

  res.setHeader("Content-Type", mime);
  res.setHeader("Cache-Control", "public, max-age=31536000");
  res.send(data);
});

export default router;
