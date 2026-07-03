import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, homeTasksTable } from "@workspace/db";

const router: IRouter = Router();

router.patch("/home-tasks/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid task id" });
    return;
  }

  const updateData: Record<string, unknown> = { updatedAt: new Date() };

  if (req.body.status !== undefined) {
    const status = String(req.body.status);
    if (!["completed", "cancelled", "open"].includes(status)) {
      res.status(400).json({ error: "Invalid status. Use: completed, cancelled, or open." });
      return;
    }
    updateData.status = status;
    updateData.completedAt = status === "completed" ? new Date() : null;
  }

  if (req.body.dueAt !== undefined) {
    if (req.body.dueAt === null) {
      updateData.dueAt = null;
    } else {
      const parsed = new Date(req.body.dueAt);
      if (Number.isNaN(parsed.getTime())) {
        res.status(400).json({ error: "Invalid dueAt date" });
        return;
      }
      updateData.dueAt = parsed;
    }
  }

  if (Object.keys(updateData).length === 1) {
    res.status(400).json({ error: "No updateable fields provided (status, dueAt)" });
    return;
  }

  const [updated] = await db
    .update(homeTasksTable)
    .set(updateData)
    .where(eq(homeTasksTable.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Task not found" });
    return;
  }

  res.json(updated);
});

export default router;
