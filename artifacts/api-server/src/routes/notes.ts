import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, notesTable } from "@workspace/db";

const router: IRouter = Router();

// List notes for a visit
router.get("/visits/:visitId/notes", async (req, res): Promise<void> => {
  const visitId = parseInt(req.params.visitId);
  const notes = await db
    .select()
    .from(notesTable)
    .where(eq(notesTable.homeVisitId, visitId))
    .orderBy(notesTable.createdAt);
  res.json(notes);
});

// Create note
router.post("/visits/:visitId/notes", async (req, res): Promise<void> => {
  const visitId = parseInt(req.params.visitId);
  const [note] = await db
    .insert(notesTable)
    .values({
      homeVisitId: visitId,
      type: req.body.type || "text",
      content: req.body.content,
      audioUrl: req.body.audioUrl,
      durationSeconds: req.body.durationSeconds,
    })
    .returning();
  res.status(201).json(note);
});

export default router;
