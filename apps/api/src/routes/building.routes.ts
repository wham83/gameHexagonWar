import { Router } from "express";
import { z } from "zod";
import { BUILDING_DEFS, type BuildingType } from "../domain/balance.js";
import { asyncRoute, getTestUserId } from "../lib/http.js";
import { listBuildings, upgradeBuilding } from "../services/building.service.js";

export const buildingRouter = Router();
const buildingTypeSchema = z.enum(Object.keys(BUILDING_DEFS) as [BuildingType, ...BuildingType[]]);

buildingRouter.get(
  "/",
  asyncRoute(async (req, res) => {
    const userId = await getTestUserId(req);
    res.json(await listBuildings(userId));
  }),
);

buildingRouter.post(
  "/:type/upgrade",
  asyncRoute(async (req, res) => {
    const userId = await getTestUserId(req);
    const type = buildingTypeSchema.parse(req.params.type);
    const command = await upgradeBuilding(userId, type);
    res.status(201).json(command);
  }),
);
