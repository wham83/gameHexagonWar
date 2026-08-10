# Hexagon War MVP TODO

## Decisions

- [x] Use the document's default stack: Vite + React + TypeScript + Phaser for web.
- [x] Use Express + TypeScript + Prisma for API.
- [x] Use PostgreSQL as the production/local DB target via `DATABASE_URL`.
- [x] Use Docker Compose for local PostgreSQL.
- [x] Ship PWA first; keep Capacitor as a later packaging option.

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

None for the current milestone.

## Post-MVP Productization

### Production art

- [x] Generate and integrate production world and mine background plates.
- [x] Preserve the original cropped world tiles while introducing versioned production assets.
- [x] Create and integrate a transparent worker sprite set with idle/walk/mine animation frames.
- [x] Replace the remaining cropped world tiles with a cohesive production hex tile atlas.
- [x] Add an asset provenance manifest for generated project artwork.

### PWA

- [x] Add installable web manifest, 192/512 icons, theme metadata, and standalone display mode.
- [x] Add a production service worker with offline app-shell and runtime asset caching.
- [x] Add an in-app install prompt and update-available notification.
- [x] Verify the responsive PWA layout at a 375px mobile viewport with no horizontal overflow.
- [ ] Verify installability and offline launch on Android Chrome and iOS Safari.

### Auth and session

- [x] Add email/password accounts using salted scrypt password hashes.
- [x] Add hashed, expiring server-side sessions and HttpOnly cookie authentication.
- [x] Add register, login, current-user, and logout endpoints and UI.
- [x] Protect game APIs and remove the implicit first-seeded-user fallback.
- [x] Add password reset/email verification and session/device management.
- [x] Add auth rate limiting, audit events, and CSRF hardening before public launch.

### Combat and trade depth

- [x] Add editable unit composition, attack/defense preview, validation, and deployment feedback.
- [x] Add trade departure/destination/resource/amount controls and quoted route returns.
- [x] Deduct dispatched trade cargo and settle the quoted return on completion.
- [x] Replace raw command JSON and minimal battle rows with readable summaries.
- [x] Add persistent army inventory, casualties, travel distance, and combat modifiers.
- [x] Add player-to-player market orders and region-level cargo/storage accounting.

### Gameplay expansion

- [x] Route territory production into each sector's storage instead of directly into command reserves.
- [x] Balance barracks training with unit-specific costs, weighted training time, and level-based order capacity.
- [x] Add market search, sorting, and a personal purchase/sale history.
- [x] Add metallurgy, logistics, and tactics research plus sector defense upgrades.
- [x] Add merchant and rival-warden NPC frontier scenarios that coexist with registered players.
- [x] Improve mobile controls, in-game notifications, and optional action sounds.
- [x] Add one resource- and terrain-aware specialization path per owned sector.
- [x] Add mine-worker reassignment, worker training, and a live production forecast.
- [x] Add Logistics-gated auto-haul to recover surplus from near-full sector storage.
- [x] Make warehouse levels raise every sector's real storage limit, and add an economy command dashboard.
- [x] Add 24-hour market order expiry and a transparent 3% buyer broker fee.
- [x] Add frontier scouting and sector garrisons to make territorial defense a player decision.

### Frontier campaign and strategic depth

- [x] Add an adjacent-sector claim rule, claim cost, and a visible supply network rooted at the command sector.
- [x] Pause production and auto-haul in sectors disconnected from the command supply network.
- [x] Add defender garrison casualties, victory loot, and richer battle reports.
- [x] Surface the first five Frontier Campaign objectives in the command dashboard.
- [x] Add a five-step Frontier Campaign: secure a route, establish supply, trade with the Quartermaster, scout the Warden, and capture the stronghold.
- [x] Add resource maintenance and distinct resource sinks for food, gold, iron, stone, and crystal.
- [x] Replace generic caravan yield with NPC contracts and regional demand.
- [x] Add unit-counter combat rules and terrain-specific tactical effects.
- [x] Add recruitable, trait-bearing mine workers.
- [ ] Add seasonal/league and alliance systems after the PvE campaign loop is proven.
