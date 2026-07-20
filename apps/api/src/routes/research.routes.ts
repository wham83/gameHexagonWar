import { Router } from "express";
import { asyncRoute, getUserId } from "../lib/http.js";
import { listResearch, researchTypeSchema, startResearch } from "../services/research.service.js";

export const researchRouter = Router();

researchRouter.get("/", asyncRoute(async (req, res) => res.json(await listResearch(await getUserId(req)))));
researchRouter.post("/:type/start", asyncRoute(async (req, res) => {
  const userId = await getUserId(req);
  res.status(201).json(await startResearch(userId, researchTypeSchema.parse(req.params.type)));
}));
