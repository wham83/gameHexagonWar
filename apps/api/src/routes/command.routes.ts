import { Router } from "express";
import { asyncRoute, getUserId } from "../lib/http.js";
import { getArmy, getTrainingInfo, trainArmy, trainArmySchema } from "../services/army.service.js";
import { listCommands, processDueCommands } from "../services/command.service.js";
import { attackRegion, attackRegionSchema, tradeSend, tradeSendSchema } from "../services/world.service.js";

export const commandRouter = Router();

commandRouter.get(
  "/",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    // A screen reaching its ETA is a useful on-demand worker tick. This keeps
    // the UI from waiting for the background interval before showing its next action.
    await processDueCommands();
    res.json(await listCommands(userId));
  }),
);

commandRouter.get(
  "/army/training-info",
  asyncRoute(async (req, res) => {
    res.json(await getTrainingInfo(await getUserId(req)));
  }),
);

commandRouter.post(
  "/army/train",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    res.status(201).json(await trainArmy(userId, trainArmySchema.parse(req.body)));
  }),
);

commandRouter.get(
  "/army",
  asyncRoute(async (req, res) => {
    res.json(await getArmy(await getUserId(req)));
  }),
);

commandRouter.post(
  "/attack-region",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    const command = await attackRegion(userId, attackRegionSchema.parse(req.body));
    res.status(201).json(command);
  }),
);

commandRouter.post(
  "/trade-send",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    const command = await tradeSend(userId, tradeSendSchema.parse(req.body));
    res.status(201).json(command);
  }),
);

commandRouter.post(
  "/process-due",
  asyncRoute(async (req, res) => {
    await getUserId(req);
    res.json({ processed: await processDueCommands() });
  }),
);
