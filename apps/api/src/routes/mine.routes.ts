import { Router } from "express";
import { asyncRoute, getTestUserId } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";

export const mineRouter = Router();

mineRouter.get(
  "/state",
  asyncRoute(async (req, res) => {
    const userId = await getTestUserId(req);
    const workers = await prisma.mineWorker.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
    res.json({
      workers,
      nodes: [
        { id: "node_iron", resource: "iron", x: 610, y: 210 },
        { id: "node_stone", resource: "stone", x: 720, y: 390 },
        { id: "node_crystal", resource: "crystal", x: 500, y: 440 },
      ],
    });
  }),
);
