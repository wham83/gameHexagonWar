# Hexagon War

Phaser + React 기반 비동기 자원/영토 전략 게임 MVP입니다. React는 서비스 UI를, Phaser는 광산과 월드맵 캔버스를, API/Worker는 시간 기반 명령 처리를 담당합니다.

## Stack

- Web: Vite, React, TypeScript, Phaser
- API: Node.js, Express, TypeScript, Prisma, Zod
- DB: PostgreSQL

## Setup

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

## Next TODO

- Decide whether mobile packaging should be PWA first or Capacitor first.
- Add auth/session model after the test-user phase.
- Replace placeholder/cropped Phaser assets with production sprite assets.
- Add mobile PWA polish and offline shell.
