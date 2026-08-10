import { prisma } from "../lib/prisma.js";

type Sector = { regionId: string; claimedAt: Date; region: { x: number; y: number } };

export function hexDistance(from: { x: number; y: number }, to: { x: number; y: number }) {
  const fromQ = from.x - (from.y - (from.y & 1)) / 2;
  const toQ = to.x - (to.y - (to.y & 1)) / 2;
  const fromS = -fromQ - from.y;
  const toS = -toQ - to.y;
  return (Math.abs(fromQ - toQ) + Math.abs(from.y - to.y) + Math.abs(fromS - toS)) / 2;
}

export function areAdjacent(left: { x: number; y: number }, right: { x: number; y: number }) {
  return hexDistance(left, right) === 1;
}

/** The earliest-held sector is the command sector; connected owned sectors are supplied. */
export function suppliedRegionIds(ownerships: Sector[]) {
  if (!ownerships.length) return new Set<string>();
  const commandSector = [...ownerships].sort((left, right) => left.claimedAt.getTime() - right.claimedAt.getTime())[0];
  const supplied = new Set([commandSector.regionId]);
  const queue = [commandSector];
  while (queue.length) {
    const current = queue.shift()!;
    for (const candidate of ownerships) {
      if (supplied.has(candidate.regionId) || !areAdjacent(current.region, candidate.region)) continue;
      supplied.add(candidate.regionId);
      queue.push(candidate);
    }
  }
  return supplied;
}

export async function getSuppliedRegionIds(userId: string) {
  const ownerships = await prisma.regionOwnership.findMany({
    where: { userId },
    include: { region: { select: { x: true, y: true } } },
    orderBy: { claimedAt: "asc" },
  });
  return suppliedRegionIds(ownerships);
}
