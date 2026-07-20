import { Router } from "express";
import { asyncRoute, getUserId } from "../lib/http.js";
import { cancelMarketOrder, createMarketOrder, createMarketOrderSchema, listMarketOrders, purchaseMarketOrder, purchaseMarketOrderSchema } from "../services/market.service.js";

export const marketRouter = Router();

marketRouter.get(
  "/orders",
  asyncRoute(async (req, res) => {
    res.json(await listMarketOrders(await getUserId(req)));
  }),
);

marketRouter.post(
  "/orders",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    res.status(201).json(await createMarketOrder(userId, createMarketOrderSchema.parse(req.body)));
  }),
);

marketRouter.post(
  "/orders/:orderId/purchase",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    res.status(201).json(await purchaseMarketOrder(userId, req.params.orderId, purchaseMarketOrderSchema.parse(req.body)));
  }),
);

marketRouter.post(
  "/orders/:orderId/cancel",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    res.json(await cancelMarketOrder(userId, req.params.orderId));
  }),
);
