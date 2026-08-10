import { Router } from "express";
import { asyncRoute, getUserId } from "../lib/http.js";
import { assignWorker, getMineState, hireWorker, upgradeWorker, workerAssignmentSchema } from "../services/mine.service.js";

export const mineRouter = Router();

mineRouter.get(
  "/state",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    res.json(await getMineState(userId));
  }),
);

mineRouter.post("/workers/:workerId/assign", asyncRoute(async (req, res) => {
  const userId = await getUserId(req);
  const { resource } = workerAssignmentSchema.parse(req.body);
  res.json(await assignWorker(userId, req.params.workerId, resource));
}));

mineRouter.post("/workers/:workerId/upgrade", asyncRoute(async (req, res) => {
  const userId = await getUserId(req);
  res.status(201).json(await upgradeWorker(userId, req.params.workerId));
}));

mineRouter.post("/recruitment/:offerId/hire", asyncRoute(async (req, res) => {
  res.status(201).json(await hireWorker(await getUserId(req), req.params.offerId));
}));
