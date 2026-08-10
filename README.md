# Hexagon War

Phaser + React 기반 비동기 자원/영토 전략 게임 MVP입니다. React는 서비스 UI를, Phaser는 광산과 월드맵 캔버스를, API/Worker는 시간 기반 명령 처리를 담당합니다.

## Stack

- Web: Vite, React, TypeScript, Phaser
- API: Node.js, Express, TypeScript, Prisma, Zod
- DB: PostgreSQL

## Setup

Requires Node.js 18 or newer. The web workspace is pinned to Vite 6 for Node 18 compatibility.

```bash
npm install
copy .env.example .env
npm run db:up
npm run db:generate
npm run db:push
npm run db:seed
npm run dev
```

`DATABASE_URL` in `.env.example` matches the Docker database started by `npm run db:up`.
If you use your own PostgreSQL server, update `.env` so the username, password, host, port, and database name match your local server.

Worker만 따로 실행하려면:

```bash
npm run worker
```

## Apps

- Web: `apps/web`
- API: `apps/api`
- Prisma schema and seed: `prisma`

## Implemented MVP

- Test user seed
- Resource settlement based on `lastCalculatedAt`
- Mine worker state and animated Phaser Mine screen
- 10x10 world regions and selectable Phaser World screen
- Building upgrade command queue
- Region claim, attack, and trade command processing
- Battle reports
- Email/password registration and HttpOnly server-side sessions
- Password recovery and email verification links, device-session revocation, CSRF protection, rate limits, and account audit events
- Installable PWA manifest, icons, and offline shell
- Configurable combat deployments and trade caravan quotes
- Persistent army availability, terrain-adjusted combat, travel time, and battle casualties
- Sector cargo capacity, player-to-player market orders, and direct delivery to owned territory
- Barracks training orders that consume resources and add units after server-side completion
- Territory production that accumulates inside sector storage, with logistics research increasing capacity
- Research, defense reinforcement, NPC frontier scenarios, market history, and optional game action sounds
- One permanent sector specialization: extractor, military foundry, trade hub, or frontier fortress
- Production world and mine background artwork
- Animated transparent miner sprites and lazy-loaded Phaser scenes
- Cohesive production hex tile atlas with matching point-top world geometry
- In-app PWA install and update notifications

## Next TODO

- Verify PWA installation and offline launch on physical mobile devices.

## Account email delivery

Set `EMAIL_WEBHOOK_URL` in production to an HTTPS endpoint that accepts a JSON body containing `to`, `kind`, and `link`; use it to hand account emails to your mail provider. When it is unset in local development, the one-time link is written only to the API console, never returned by the API.

## Local account

After `npm run db:seed`, sign in with:

```text
commander@hexagon.local
command123
```

The web client uses an HttpOnly session cookie. `WEB_ORIGIN` must match the browser origin when the API and web app are hosted separately.
