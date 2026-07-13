import { Router } from "express";
import { asyncRoute, getTestUserId } from "../lib/http.js";
import { claimRegion, listRegions } from "../services/world.service.js";

export const worldRouter = Router();

worldRouter.get(
  "/regions",
  asyncRoute(async (_req, res) => {
    res.json(await listRegions());
  }),
);

worldRouter.post(
  "/regions/:regionId/claim",
  asyncRoute(async (req, res) => {
    const userId = await getTestUserId(req);
    const command = await claimRegion(userId, req.params.regionId);
    res.status(201).json(command);
  }),
);
