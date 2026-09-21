import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

const router: IRouter = Router();

router.get("/healthz", async (_req, res) => {
  if (process.env.PULSIA_GEORGIA_PILOT === "true") {
    try { await db.execute(sql`SELECT 1`); }
    catch { res.status(503).json({ status: "unavailable" }); return; }
  }
  res.json({ status: "ok" });
});

export default router;
