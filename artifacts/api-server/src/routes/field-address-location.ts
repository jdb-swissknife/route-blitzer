import { Router, type Request } from "express";
import { z } from "zod/v4";
import { validFieldAddress } from "../../../../lib/field-address";
import { AddressLocationError, locateFieldAddress } from "../lib/field-address-location";

const inputSchema = z.object({
  campaignId: z.number().int().positive(), street: z.string().trim().max(160),
  city: z.string().trim().max(80), zip: z.string().trim().regex(/^(?:\d{5})?$/).optional().default(""),
}).strict().refine(validFieldAddress);
// A narrow read-only POST keeps addresses out of URL/access logs. Auth and active
// membership run before this router; campaign authorization precedes all egress.
export function fieldAddressRouter(authorize: (req: Request, campaignId: number) => Promise<unknown>, fetcher?: typeof fetch) {
  const router = Router();
  const rates = new Map<number, { at: number; count: number }>();
  router.post("/field-capture/address-location", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const parsed = inputSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Enter a street number, street and city. ZIP is optional; if supplied, use five digits." }); return; }
    if (!req.userId || !await authorize(req, parsed.data.campaignId)) { res.status(404).end(); return; }
    const now = Date.now();
    for (const [id, rate] of rates) if (now - rate.at >= 60000) rates.delete(id);
    const prior = rates.get(req.userId);
    if ((prior?.count ?? 0) >= 10 || (!prior && rates.size >= 1000)) {
      res.status(429).json({ error: "Too many address lookups. Wait a minute, or use GPS and tap the roof." }); return;
    }
    rates.set(req.userId, prior ? { ...prior, count: prior.count + 1 } : { at: now, count: 1 });
    try { res.json(await locateFieldAddress(parsed.data, fetcher)); }
    catch (error) {
      res.status(error instanceof AddressLocationError ? error.status : 502).json({ error: error instanceof AddressLocationError ? error.message : "Address lookup unavailable. Your draft is unchanged." });
    }
  });
  return router;
}
