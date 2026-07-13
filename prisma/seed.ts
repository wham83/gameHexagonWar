import { existsSync } from "node:fs";
import { resolve } from "node:path";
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

async function main() {
  const user = await prisma.user.upsert({
    where: { id: "test-user" },
    update: {},
    create: { id: "test-user", nickname: "Commander" },
  });

  await prisma.userResource.upsert({
    where: { userId: user.id },
    update: { gold: 240, iron: 640, stone: 760, food: 900, crystal: 24 },
    create: { userId: user.id, gold: 240, iron: 640, stone: 760, food: 900, crystal: 24 },
  });

  for (const type of ["mine", "warehouse", "barracks", "tradingPost"]) {
    await prisma.userBuilding.upsert({
      where: { userId_type: { userId: user.id, type } },
      update: {},
      create: { userId: user.id, type, level: 1 },
    });
  }

  for (const [index, worker] of [
    { name: "Mina", assignedResource: "iron", miningPower: 2 },
    { name: "Brann", assignedResource: "stone", miningPower: 1 },
    { name: "Lyra", assignedResource: "crystal", miningPower: 1 },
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
    await prisma.regionOwnership.upsert({
      where: { regionId: center.id },
      update: { userId: user.id },
      create: { regionId: center.id, userId: user.id, defenseLevel: 2 },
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
