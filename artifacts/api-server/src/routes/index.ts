import { Router, type IRouter } from "express";
import healthRouter from "./health";
import neighborhoodsRouter from "./neighborhoods";
import routePlansRouter from "./route-plans";
import homeVisitsRouter from "./home-visits";
import notesRouter from "./notes";
import mediaRouter from "./media";
import geocodeRouter from "./geocode";

const router: IRouter = Router();

router.use(healthRouter);
router.use(neighborhoodsRouter);
router.use(routePlansRouter);
router.use(homeVisitsRouter);
router.use(notesRouter);
router.use(mediaRouter);
router.use(geocodeRouter);

export default router;
