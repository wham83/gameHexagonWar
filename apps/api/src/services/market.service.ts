import { z } from "zod";
import { RESOURCE_TYPES, type ResourceType } from "../domain/balance.js";
import { prisma } from "../lib/prisma.js";
import { settleUserResources } from "./production.service.js";
import { storageCapacity, storageTotal } from "./storage.service.js";

const resourceSchema = z.enum(RESOURCE_TYPES);
const MARKET_BROKER_FEE_RATE = 0.03;
const MARKET_ORDER_LIFETIME_MS = 24 * 60 * 60 * 1_000;

export const createMarketOrderSchema = z.object({
  originRegionId: z.string(),
  resource: resourceSchema,
  amount: z.number().int().positive().max(100_000),
  unitPriceGold: z.number().int().positive().max(100_000),
});

export const purchaseMarketOrderSchema = z.object({
  deliveryRegionId: z.string(),
  amount: z.number().int().positive().max(100_000),
});

function marketOrderSelect() {
  return {
    id: true,
    resource: true,
    unitPriceGold: true,
    amountTotal: true,
    amountRemaining: true,
    status: true,
    expiresAt: true,
    createdAt: true,
    sellerId: true,
    seller: { select: { nickname: true } },
    originRegion: { select: { name: true } },
    _count: { select: { trades: true } },
  } as const;
}

export async function listMarketOrders(userId: string) {
  const now = new Date();
  await prisma.marketOrder.updateMany({ where: { status: "OPEN", expiresAt: { lte: now } }, data: { status: "EXPIRED" } });
  const [orders, mine] = await Promise.all([
    prisma.marketOrder.findMany({
      where: { status: "OPEN", amountRemaining: { gt: 0 }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      select: marketOrderSelect(),
      orderBy: [{ resource: "asc" }, { unitPriceGold: "asc" }, { createdAt: "asc" }],
      take: 60,
    }),
    prisma.marketOrder.findMany({
      where: { sellerId: userId },
      select: marketOrderSelect(),
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);
  const trades = await prisma.marketTrade.findMany({
    where: { OR: [{ buyerId: userId }, { order: { sellerId: userId } }] },
    include: {
      buyer: { select: { nickname: true } },
      deliveryRegion: { select: { name: true } },
      order: { include: { seller: { select: { nickname: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return {
    orders,
    mine,
    brokerFeeRate: MARKET_BROKER_FEE_RATE,
    history: trades.map((trade) => ({
      id: trade.id,
      role: trade.buyerId === userId ? "PURCHASE" : "SALE",
      resource: trade.order.resource,
      amount: trade.amount,
      totalGold: trade.totalGold,
      counterparty: trade.buyerId === userId ? trade.order.seller.nickname : trade.buyer.nickname,
      deliveryRegion: trade.deliveryRegion.name,
      createdAt: trade.createdAt,
    })),
  };
}

export async function createMarketOrder(userId: string, input: z.infer<typeof createMarketOrderSchema>) {
  const payload = createMarketOrderSchema.parse(input);
  await settleUserResources(userId);
  return prisma.$transaction(async (tx) => {
    const ownership = await tx.regionOwnership.findFirst({
      where: { userId, regionId: payload.originRegionId },
      include: { region: { include: { storage: true } } },
    });
    if (!ownership) throw new Error("Sell orders must originate from one of your sectors");
    const storage = ownership.region.storage ?? await tx.regionStorage.create({ data: { regionId: payload.originRegionId } });
    if (storage[payload.resource] < payload.amount) throw new Error(`Not enough ${payload.resource} in sector storage`);

    await tx.regionStorage.update({
      where: { id: storage.id },
      data: { [payload.resource]: { decrement: payload.amount } },
    });
    return tx.marketOrder.create({
      data: {
        sellerId: userId,
        originRegionId: payload.originRegionId,
        resource: payload.resource,
        unitPriceGold: payload.unitPriceGold,
        amountTotal: payload.amount,
        amountRemaining: payload.amount,
        expiresAt: new Date(Date.now() + MARKET_ORDER_LIFETIME_MS),
      },
    });
  });
}

export async function purchaseMarketOrder(userId: string, orderId: string, input: z.infer<typeof purchaseMarketOrderSchema>) {
  const payload = purchaseMarketOrderSchema.parse(input);
  await settleUserResources(userId);

  return prisma.$transaction(async (tx) => {
    const [order, destination, buyerStock, logistics, warehouse] = await Promise.all([
      tx.marketOrder.findUnique({ where: { id: orderId } }),
      tx.regionOwnership.findFirst({
        where: { userId, regionId: payload.deliveryRegionId },
        include: { region: { include: { storage: true } } },
      }),
      tx.userResource.findUnique({ where: { userId } }),
      tx.userResearch.findUnique({ where: { userId_type: { userId, type: "logistics" } } }),
      tx.userBuilding.findUnique({ where: { userId_type: { userId, type: "warehouse" } } }),
    ]);
    if (!order || order.status !== "OPEN" || order.amountRemaining <= 0 || (order.expiresAt && order.expiresAt <= new Date())) throw new Error("This market order is no longer available");
    if (order.sellerId === userId) throw new Error("You cannot purchase your own order");
    if (!destination) throw new Error("Choose one of your sectors for delivery");
    if (!buyerStock) throw new Error("User resources not found");
    if (payload.amount > order.amountRemaining) throw new Error("Requested amount exceeds the remaining order");

    const deliveryStorage = destination.region.storage ?? await tx.regionStorage.create({ data: { regionId: payload.deliveryRegionId } });
    if (storageTotal(deliveryStorage) + payload.amount > storageCapacity(destination.defenseLevel, logistics?.level ?? 0, warehouse?.level ?? 1)) throw new Error("Delivery sector storage is full");
    const totalGold = payload.amount * order.unitPriceGold;
    const brokerFee = Math.max(1, Math.ceil(totalGold * MARKET_BROKER_FEE_RATE));
    if (buyerStock.gold < totalGold + brokerFee) throw new Error("Not enough gold for this purchase and broker fee");

    await tx.userResource.update({ where: { userId }, data: { gold: { decrement: totalGold + brokerFee } } });
    await tx.userResource.update({ where: { userId: order.sellerId }, data: { gold: { increment: totalGold } } });
    await tx.regionStorage.update({ where: { id: deliveryStorage.id }, data: { [order.resource as ResourceType]: { increment: payload.amount } } });
    await tx.marketOrder.update({
      where: { id: order.id },
      data: {
        amountRemaining: { decrement: payload.amount },
        status: payload.amount === order.amountRemaining ? "FILLED" : "OPEN",
      },
    });
    return tx.marketTrade.create({
      data: {
        orderId: order.id,
        buyerId: userId,
        deliveryRegionId: payload.deliveryRegionId,
        amount: payload.amount,
        unitPriceGold: order.unitPriceGold,
        totalGold,
      },
    });
  });
}

export async function cancelMarketOrder(userId: string, orderId: string) {
  return prisma.$transaction(async (tx) => {
    const [order, logistics, warehouse] = await Promise.all([
      tx.marketOrder.findFirst({
      where: { id: orderId, sellerId: userId, status: "OPEN" },
      include: { originRegion: { include: { storage: true, ownership: true } } },
      }),
      tx.userResearch.findUnique({ where: { userId_type: { userId, type: "logistics" } } }),
      tx.userBuilding.findUnique({ where: { userId_type: { userId, type: "warehouse" } } }),
    ]);
    if (!order) throw new Error("Open market order not found");
    const storage = order.originRegion.storage ?? await tx.regionStorage.create({ data: { regionId: order.originRegionId } });
    const level = order.originRegion.ownership?.defenseLevel ?? 1;
    if (storageTotal(storage) + order.amountRemaining > storageCapacity(level, logistics?.level ?? 0, warehouse?.level ?? 1)) throw new Error("Origin sector storage is full");
    await tx.regionStorage.update({ where: { id: storage.id }, data: { [order.resource as ResourceType]: { increment: order.amountRemaining } } });
    return tx.marketOrder.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
  });
}
