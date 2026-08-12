import { Router, type IRouter } from "express";
import healthRouter from "./health";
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
import jobStagesRouter from "./job-stages";
import teamsRouter from "./teams";
import blitzCampaignsRouter from "./blitz-campaigns";
import { requireActiveOperationalMembership, requireAuth } from "../middlewares/local-auth";

const router: IRouter = Router();

// Public routes (no auth needed)
router.use(healthRouter);
router.use(coachRouter);

// Agent API surface (API-key auth applied inside agent router)
router.use(agentRouter);

// Auth routes (requireAuth applied inside for /auth/me)
router.use(authRouter);

// All app routes below require a valid session
router.use(requireAuth);
router.use(requireActiveOperationalMembership);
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
router.use(jobStagesRouter);
router.use(teamsRouter);
router.use(blitzCampaignsRouter);

export default router;