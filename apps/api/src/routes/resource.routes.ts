import { Router } from "express";
import { asyncRoute, getTestUserId } from "../lib/http.js";
import { serializeResources, settleUserResources } from "../services/production.service.js";

export const resourceRouter = Router();

resourceRouter.get(
  "/",
  asyncRoute(async (req, res) => {
    const userId = await getTestUserId(req);
    const resources = await settleUserResources(userId);
    res.json(serializeResources(resources));
  }),
);
