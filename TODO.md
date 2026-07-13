# Hexagon War MVP TODO

## Decisions

- [x] Use the document's default stack: Vite + React + TypeScript + Phaser for web.
- [x] Use Express + TypeScript + Prisma for API.
- [x] Use PostgreSQL as the production/local DB target via `DATABASE_URL`.
- [x] Use Docker Compose for local PostgreSQL.
- [ ] Decide later whether mobile packaging should be PWA first or Capacitor first.

## Implementation

- [x] Create npm workspace and monorepo layout.
- [x] Add Prisma schema and seed data for one test user, resources, buildings, workers, and 10x10 regions.
- [x] Implement API server routes for resources, mine, buildings, world, commands, and reports.
- [x] Implement resource settlement and production formulas.
- [x] Implement building upgrade command creation.
- [x] Implement command worker for building upgrades, region claims, attacks, and trade.
- [x] Implement React app shell with resource bar and bottom navigation.
- [x] Implement Phaser host component with lifecycle cleanup and resize handling.
- [x] Implement MineScene with workers, nodes, mining tweens, and floating resource text.
- [x] Implement WorldScene with selectable 10x10 territory grid.
- [x] Replace rough WorldScene tile drawing with cropped concept-image tile assets.
- [x] Implement Buildings, Commands, and Reports panels.
- [x] Add README with setup and run instructions.
- [x] Run dependency install.
- [x] Run Prisma generate.
- [x] Run Prisma db push/seed after PostgreSQL is available.
- [x] Verify building upgrade command completion against PostgreSQL.
- [x] Verify region claim command completion against PostgreSQL.
- [x] Run build checks.
- [x] Run local browser smoke test.

## Current User Decisions Needed

- Decide later whether mobile packaging should be PWA first or Capacitor first.
