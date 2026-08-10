import { existsSync } from "node:fs";
import { scrypt as scryptCallback } from "node:crypto";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";

const candidatePaths = [
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), "../.env"),
  resolve(process.cwd(), "../../.env"),
];

for (const path of candidatePaths) {
  if (existsSync(path)) {
    dotenv.config({ path });
    break;
  }
}

const prisma = new PrismaClient();
const resources = ["gold", "iron", "stone", "food", "crystal"] as const;
const terrain = ["plain", "ridge", "forest", "cavern", "ruins"] as const;
const scrypt = promisify(scryptCallback);

async function seedPasswordHash(password: string) {
  const salt = "hexagon-war-local-seed";
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

async function main() {
  const passwordHash = await seedPasswordHash("command123");
  const user = await prisma.user.upsert({
    where: { id: "test-user" },
    update: { email: "commander@hexagon.local", passwordHash },
    create: { id: "test-user", email: "commander@hexagon.local", passwordHash, nickname: "Commander" },
  });
  const merchant = await prisma.user.upsert({
    where: { id: "merchant-user" },
    update: { email: "merchant@hexagon.local", nickname: "Quartermaster" },
    create: { id: "merchant-user", email: "merchant@hexagon.local", nickname: "Quartermaster" },
  });
  const warden = await prisma.user.upsert({
    where: { id: "warden-user" },
    update: { email: "warden@hexagon.local", nickname: "Iron Warden" },
    create: { id: "warden-user", email: "warden@hexagon.local", nickname: "Iron Warden" },
  });

  await prisma.userResource.upsert({
    where: { userId: user.id },
    update: {},
    create: { userId: user.id, gold: 240, iron: 640, stone: 760, food: 900, crystal: 24 },
  });
  await prisma.userResource.upsert({
    where: { userId: warden.id },
    update: {},
    create: { userId: warden.id, gold: 2_000, iron: 1_200, stone: 1_500, food: 1_000, crystal: 120 },
  });
  await prisma.userArmy.upsert({ where: { userId: warden.id }, update: {}, create: { userId: warden.id, infantry: 55, cavalry: 20, siege: 6 } });

  await prisma.userArmy.upsert({
    where: { userId: user.id },
    update: {},
    create: { userId: user.id, infantry: 40, cavalry: 16, siege: 4 },
  });

  await prisma.userResource.upsert({
    where: { userId: merchant.id },
    update: {},
    create: { userId: merchant.id, gold: 5_000, iron: 500, stone: 500, food: 500, crystal: 500 },
  });

  for (const type of ["mine", "warehouse", "barracks", "tradingPost"]) {
    await prisma.userBuilding.upsert({
      where: { userId_type: { userId: user.id, type } },
      update: {},
      create: { userId: user.id, type, level: 1 },
    });
  }

  for (const [index, worker] of [
    { name: "Mina", assignedResource: "iron", miningPower: 2, trait: "iron_specialist" },
    { name: "Brann", assignedResource: "stone", miningPower: 1, trait: "stone_mason" },
    { name: "Lyra", assignedResource: "crystal", miningPower: 1, trait: "crystal_scout" },
  ].entries()) {
    await prisma.mineWorker.upsert({
      where: { id: `worker-${index + 1}` },
      update: worker,
      create: { id: `worker-${index + 1}`, userId: user.id, level: 1, grade: "COMMON", ...worker },
    });
  }

  for (let y = 0; y < 10; y += 1) {
    for (let x = 0; x < 10; x += 1) {
      const mainResource = resources[(x * 3 + y * 5) % resources.length];
      const distanceFromCenter = Math.abs(x - 4.5) + Math.abs(y - 4.5);
      await prisma.region.upsert({
        where: { x_y: { x, y } },
        update: {},
        create: {
          name: `${mainResource[0].toUpperCase()}${mainResource.slice(1)} Sector ${x}-${y}`,
          x,
          y,
          terrain: terrain[(x + y) % terrain.length],
          mainResource,
          baseProductionModifier: distanceFromCenter < 3 ? 1.25 : 1.1,
          defensePower: 8 + ((x + y) % 6) * 5,
          tradeModifier: 1 + ((x * y) % 4) * 0.05,
        },
      });
    }
  }

  const center = await prisma.region.findUnique({ where: { x_y: { x: 4, y: 4 } } });
  if (center) {
    await prisma.region.update({ where: { id: center.id }, data: { name: "Iron Mine", mainResource: "iron", terrain: "mine" } });
    await prisma.regionOwnership.upsert({
      where: { regionId: center.id },
      update: {},
      create: { regionId: center.id, userId: user.id, defenseLevel: 2 },
    });
    await prisma.regionStorage.upsert({
      where: { regionId: center.id },
      update: {},
      create: { regionId: center.id, gold: 80, iron: 260, stone: 180, food: 120, crystal: 18 },
    });
  }

  const merchantRegion = await prisma.region.findUnique({ where: { x_y: { x: 7, y: 4 } } });
  if (merchantRegion) {
    await prisma.regionOwnership.upsert({
      where: { regionId: merchantRegion.id },
      update: {},
      create: { regionId: merchantRegion.id, userId: merchant.id, defenseLevel: 3, specialization: "tradeHub", specializationLevel: 1 },
    });
    const merchantOwnership = await prisma.regionOwnership.findUnique({ where: { regionId: merchantRegion.id } });
    if (merchantOwnership?.userId === merchant.id && !merchantOwnership.specialization) {
      await prisma.regionOwnership.update({ where: { regionId: merchantRegion.id }, data: { specialization: "tradeHub", specializationLevel: 1 } });
    }
    await prisma.regionStorage.upsert({
      where: { regionId: merchantRegion.id },
      update: {},
      create: { regionId: merchantRegion.id, crystal: 560, food: 600 },
    });
    await prisma.marketOrder.upsert({
      where: { id: "seed-order-crystal" },
      update: {},
      create: { id: "seed-order-crystal", sellerId: merchant.id, originRegionId: merchantRegion.id, resource: "crystal", unitPriceGold: 6, amountTotal: 240, amountRemaining: 240 },
    });
  }

  const wardenRegion = await prisma.region.findUnique({ where: { x_y: { x: 6, y: 6 } } });
  if (wardenRegion) {
    await prisma.regionOwnership.upsert({
      where: { regionId: wardenRegion.id },
      update: {},
      create: { regionId: wardenRegion.id, userId: warden.id, defenseLevel: 5, specialization: "fortress", specializationLevel: 2 },
    });
    const wardenOwnership = await prisma.regionOwnership.findUnique({ where: { regionId: wardenRegion.id } });
    if (wardenOwnership?.userId === warden.id && !wardenOwnership.specialization) {
      await prisma.regionOwnership.update({ where: { regionId: wardenRegion.id }, data: { specialization: "fortress", specializationLevel: 2 } });
    }
    await prisma.regionStorage.upsert({
      where: { regionId: wardenRegion.id },
      update: {},
      create: { regionId: wardenRegion.id, iron: 520, stone: 680, food: 380 },
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
    console.log("Seed complete");
  })
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
