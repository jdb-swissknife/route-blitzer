import { Router, type IRouter } from "express";
import healthRouter from "./health";
import { fieldCaptureRouter } from "./field-capture";
import { parcelPrefillRouter } from "./parcel-prefill";
import authRouter from "./auth-local";
import neighborhoodsRouter from "./neighborhoods";
import routePlansRouter from "./route-plans";
import homesRouter from "./homes";
import homeTasksRouter from "./home-tasks";
import homeVisitsRouter from "./home-visits";
import notesRouter from "./notes";
import mediaRouter from "./media";
import geocodeRouter from "./geocode";
import managerRouter from "./manager";
import coachRouter from "./coach";
import agentRouter from "./agent";
import suggestionsRouter from "./suggestions";
import neighborhoodAssignmentsRouter from "./neighborhood-assignments";
import availabilityRouter from "./availability";
import appointmentsRouter from "./appointments";
import callbacksRouter from "./callbacks";
import jobStagesRouter from "./job-stages";
import teamsRouter from "./teams";
import blitzCampaignsRouter from "./blitz-campaigns";
import mindVaultIntegrationRouter from "./mindvault-integration";
import knowledgeCapturesRouter from "./knowledge-captures";
import {
  requireActiveOperationalMembership,
  requireAuth,
} from "../middlewares/local-auth";

const router: IRouter = Router();

// Public routes (no auth needed)
router.use(healthRouter);
router.use(coachRouter);

// Agent API surface (API-key auth applied inside agent router)
router.use(agentRouter);

// Dedicated server-to-server connector. Its own middleware runs before the
// browser session guard and never reuses rep/manager or agent credentials.
router.use(mindVaultIntegrationRouter);

// Auth routes (requireAuth applied inside for /auth/me)
router.use(authRouter);

// All app routes below require a valid session
router.use(requireAuth);
router.use(requireActiveOperationalMembership);
// Pulsia Field Calendar talks to /api/field/appointments; reuse the existing
// appointment handlers without changing HomeRun /api/appointments paths.
router.use((req, _res, next) => {
  if (
    req.url === "/field/appointments" ||
    req.url.startsWith("/field/appointments?") ||
    req.url.startsWith("/field/appointments/")
  ) {
    req.url = req.url.replace("/field/appointments", "/appointments");
  }
  next();
});
router.use(fieldCaptureRouter);
router.use(parcelPrefillRouter);
router.use(suggestionsRouter);
router.use(neighborhoodsRouter);
router.use(routePlansRouter);
router.use(homesRouter);
router.use(homeTasksRouter);
router.use(homeVisitsRouter);
router.use(neighborhoodAssignmentsRouter);
router.use(notesRouter);
router.use(mediaRouter);
router.use(geocodeRouter);
router.use(managerRouter);
router.use(availabilityRouter);
router.use(appointmentsRouter);
router.use(callbacksRouter);
router.use(jobStagesRouter);
router.use(teamsRouter);
router.use(blitzCampaignsRouter);
router.use(knowledgeCapturesRouter);

export default router;
