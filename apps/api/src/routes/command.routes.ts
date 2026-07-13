import { Router } from "express";
import { asyncRoute, getTestUserId } from "../lib/http.js";
import { listCommands, processDueCommands } from "../services/command.service.js";
import { attackRegion, attackRegionSchema, tradeSend, tradeSendSchema } from "../services/world.service.js";

export const commandRouter = Router();

commandRouter.get(
  "/",
  asyncRoute(async (req, res) => {
    const userId = await getTestUserId(req);
    res.json(await listCommands(userId));
  }),
);

commandRouter.post(
  "/attack-region",
  asyncRoute(async (req, res) => {
    const userId = await getTestUserId(req);
    const command = await attackRegion(userId, attackRegionSchema.parse(req.body));
    res.status(201).json(command);
  }),
);

commandRouter.post(
  "/trade-send",
  asyncRoute(async (req, res) => {
    const userId = await getTestUserId(req);
    const command = await tradeSend(userId, tradeSendSchema.parse(req.body));
    res.status(201).json(command);
  }),
);

commandRouter.post(
  "/process-due",
  asyncRoute(async (_req, res) => {
    res.json({ processed: await processDueCommands() });
  }),
);
