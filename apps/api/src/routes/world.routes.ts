import { Router } from "express";
import { z } from "zod";
import { asyncRoute, getUserId } from "../lib/http.js";
import { autoHaulSchema, claimRegion, developSpecialization, developSpecializationSchema, garrisonSchema, getScoutReport, listFrontierScenarios, listRegions, manageGarrison, scoutRegion, setAutoHaul, upgradeRegionDefense } from "../services/world.service.js";
import { listOwnedRegionStorage, moveRegionCargo } from "../services/storage.service.js";

const cargoSchema = z.object({
  resource: z.enum(["gold", "iron", "stone", "food", "crystal"]),
  amount: z.number().int().positive(),
  direction: z.enum(["deposit", "withdraw"]),
});

export const worldRouter = Router();

worldRouter.get(
  "/regions",
  asyncRoute(async (req, res) => {
    res.json(await listRegions(await getUserId(req)));
  }),
);

worldRouter.get(
  "/scenarios",
  asyncRoute(async (req, res) => {
    res.json(await listFrontierScenarios(await getUserId(req)));
  }),
);

worldRouter.post(
  "/regions/:regionId/claim",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    const command = await claimRegion(userId, req.params.regionId);
    res.status(201).json(command);
  }),
);

worldRouter.post(
  "/regions/:regionId/specialization",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    const { specialization } = developSpecializationSchema.parse(req.body);
    res.status(201).json(await developSpecialization(userId, req.params.regionId, specialization));
  }),
);

worldRouter.post(
  "/regions/:regionId/defense/upgrade",
  asyncRoute(async (req, res) => {
    res.status(201).json(await upgradeRegionDefense(await getUserId(req), req.params.regionId));
  }),
);

worldRouter.post(
  "/regions/:regionId/auto-haul",
  asyncRoute(async (req, res) => {
    const { enabled } = autoHaulSchema.parse(req.body);
    res.json(await setAutoHaul(await getUserId(req), req.params.regionId, enabled));
  }),
);

worldRouter.get("/regions/:regionId/scout", asyncRoute(async (req, res) => {
  res.json(await getScoutReport(await getUserId(req), req.params.regionId));
}));

worldRouter.post("/regions/:regionId/scout", asyncRoute(async (req, res) => {
  res.status(201).json(await scoutRegion(await getUserId(req), req.params.regionId));
}));

worldRouter.post("/regions/:regionId/garrison", asyncRoute(async (req, res) => {
  const { mode, ...units } = garrisonSchema.parse(req.body);
  res.status(201).json(await manageGarrison(await getUserId(req), req.params.regionId, { mode, ...units }));
}));

worldRouter.get(
  "/cargo",
  asyncRoute(async (req, res) => {
    res.json(await listOwnedRegionStorage(await getUserId(req)));
  }),
);

worldRouter.post(
  "/regions/:regionId/cargo",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    res.json(await moveRegionCargo(userId, { regionId: req.params.regionId, ...cargoSchema.parse(req.body) }));
  }),
);
