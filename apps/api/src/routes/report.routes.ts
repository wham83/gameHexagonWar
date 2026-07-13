import { Router } from "express";
import { asyncRoute, getTestUserId } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";

export const reportRouter = Router();

reportRouter.get(
  "/battles",
  asyncRoute(async (req, res) => {
    const userId = await getTestUserId(req);
    res.json(
      await prisma.battleReport.findMany({
        where: { OR: [{ attackerId: userId }, { defenderId: userId }] },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    );
  }),
);
