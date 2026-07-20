import { Router } from "express";
import { asyncRoute, getUserId } from "../lib/http.js";
import { getResourceSummary, serializeResources } from "../services/production.service.js";

export const resourceRouter = Router();

resourceRouter.get(
  "/",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    const resources = await getResourceSummary(userId);
    res.json(serializeResources(resources));
  }),
);
