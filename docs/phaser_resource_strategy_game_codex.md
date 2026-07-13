# Phaser 기반 비동기 자원/영토 전략 게임 MVP 개발 지시서

## 0. 목적

이 문서는 Codex/개발 AI가 초기 프로젝트 뼈대를 만들기 위한 개발 지시서다.

목표 게임은 다음 요소를 결합한 웹 기반 전략 게임이다.

- 지하 광산에서 캐릭터들이 자원을 채굴한다.
- 지역마다 생산 자원과 생산량이 다르다.
- 유저는 건물, 연구, 광부, 병력, 운송 기술을 업그레이드한다.
- 유저의 업그레이드 상태에 따라 자원 생산량이 달라진다.
- 월드맵의 지역을 점령하고, 점령지를 통해 추가 자원을 얻는다.
- 생산한 자원을 기반으로 교역, 병력 생산, 공격, 방어를 수행한다.
- 전투와 교역은 실시간 액션이 아니라 비동기 명령 기반으로 처리한다.
- 클라이언트는 웹으로 만들고, 추후 PWA 또는 Capacitor 래핑으로 모바일 앱화할 수 있게 한다.

초기 MVP는 완성형 게임이 아니라, 다음 기능이 돌아가는 프로토타입을 목표로 한다.

1. 로그인 없는 단일 테스트 유저 또는 Mock 유저
2. 광산 화면에서 광부 캐릭터 이동 및 채굴 애니메이션
3. 자원 자동 생산 계산
4. 건물 업그레이드
5. 간단한 월드맵 지역 표시
6. 지역 점령 상태 표시
7. 공격/교역 명령을 예약하고 완료 시간 후 결과 반영하는 구조
8. 서버 API와 DB 모델의 기본 골격

---

## 1. 추천 기술 스택

### Frontend

- React
- TypeScript
- Vite
- Phaser 3
- Zustand 또는 Jotai 상태관리
- TanStack Query 또는 간단한 fetch wrapper
- CSS Modules 또는 Tailwind CSS 중 하나 선택

초기 구현은 `Vite + React + TypeScript + Phaser` 조합을 사용한다.

### Backend

- Node.js
- TypeScript
- Express 또는 Fastify
- PostgreSQL
- Prisma
- Zod
- node-cron 또는 별도 Worker 프로세스

초기에는 단순성을 위해 Express를 사용해도 된다.

### Optional

MVP 이후 확장 후보:

- Redis
- BullMQ
- Firebase Cloud Messaging
- Capacitor
- WebSocket 또는 Server-Sent Events

초기 MVP에서는 Redis, WebSocket, 실시간 서버는 사용하지 않는다.

---

## 2. 전체 아키텍처

```txt
Client Web App
  - React UI
  - Phaser GameCanvas

API Server
  - User/Game State API
  - Resource API
  - Building API
  - Region API
  - Command API

PostgreSQL
  - users
  - resources
  - buildings
  - researches
  - mine_workers
  - regions
  - region_ownerships
  - armies
  - commands
  - battle_reports

Worker
  - resource settlement
  - building completion
  - research completion
  - march/attack completion
  - trade completion
```

핵심 설계 원칙:

- 클라이언트는 결과를 계산하지 않고 서버 상태를 표시한다.
- 자원 생산은 매초 DB 업데이트하지 않는다.
- `last_calculated_at` 기준으로 필요한 순간에 누적 생산량을 계산한다.
- 전투, 교역, 이동은 `command` 또는 `march` 레코드로 예약한다.
- 완료 시간이 지난 명령은 Worker가 처리한다.

---

## 3. 프론트엔드 프로젝트 구조

```txt
/apps/web
  /src
    /app
      App.tsx
      router.tsx
    /components
      ResourceBar.tsx
      BottomNav.tsx
      Modal.tsx
      Loading.tsx
    /features
      /mine
        MineScreen.tsx
        MineScene.ts
        mineStore.ts
        mineApi.ts
        types.ts
      /world
        WorldScreen.tsx
        WorldScene.ts
        worldStore.ts
        worldApi.ts
        types.ts
      /buildings
        BuildingPanel.tsx
        buildingApi.ts
        types.ts
      /commands
        CommandPanel.tsx
        commandApi.ts
        types.ts
      /reports
        BattleReportList.tsx
        reportApi.ts
        types.ts
    /game
      PhaserGame.tsx
      createPhaserConfig.ts
      sceneKeys.ts
      events.ts
    /lib
      apiClient.ts
      format.ts
      time.ts
    /styles
      globals.css
```

### React와 Phaser 역할 분리

React 담당:

- 메뉴
- 자원 표시
- 건물/연구/병력 패널
- 교역/공격 명령 UI
- 전투 리포트
- 모달
- 라우팅
- API 통신

Phaser 담당:

- 광산 화면
- 광부 캐릭터 이동
- 채굴 애니메이션
- 월드맵 타일 렌더링
- 점령 색상 표시
- 군대 이동 라인 표시
- 간단한 전투 연출

React와 Phaser는 이벤트 버스 또는 상태 스토어로 최소한만 통신한다.

---

## 4. 백엔드 프로젝트 구조

```txt
/apps/api
  /src
    /server.ts
    /routes
      user.routes.ts
      resource.routes.ts
      mine.routes.ts
      building.routes.ts
      world.routes.ts
      command.routes.ts
      report.routes.ts
    /services
      resource.service.ts
      production.service.ts
      building.service.ts
      world.service.ts
      command.service.ts
      battle.service.ts
      trade.service.ts
    /workers
      commandWorker.ts
      resourceWorker.ts
    /lib
      prisma.ts
      time.ts
      errors.ts
      zod.ts
    /domain
      formulas.ts
      constants.ts
      balance.ts
/prisma
  schema.prisma
  seed.ts
```

---

## 5. 주요 도메인 개념

### User

초기 MVP에서는 로그인 없이 테스트 유저 1명을 사용해도 된다.

추후 확장:

- 이메일 로그인
- OAuth
- 게스트 계정
- 세션 인증

### Resource

초기 자원:

- gold
- iron
- stone
- food
- crystal

자원은 유저 단위로 보유한다.

```txt
현재 자원량 = 저장된 자원량 + 시간 경과량 × 초당 생산량
```

자원 생산량은 다음 요소의 합산으로 결정된다.

- 본거지 기본 생산량
- 광산 건물 레벨
- 광부 수
- 광부 등급
- 연구 보너스
- 점령 지역 보너스
- 지역별 자원 보너스

### Mine

광산 화면은 Phaser로 구현한다.

초기 MVP의 광산 화면 요구사항:

- 2D 타일맵 또는 간단한 좌표 기반 맵
- 광부 캐릭터 2~3명 표시
- 광부가 광석 노드로 이동
- 광석 앞에서 채굴 애니메이션 반복
- 일정 시간마다 자원 획득 표시
- 실제 자원 정산은 서버 기준
- 클라이언트 애니메이션은 시각적 표현만 담당

### Region

월드맵의 각 지역은 다음 속성을 가진다.

- id
- name
- x, y 좌표
- terrain type
- main resource type
- base production modifier
- owner user id
- defense power
- trade modifier

지역 예시:

```txt
Iron Valley
- main resource: iron
- iron production +30%
- stone production +5%

Crystal Cave
- main resource: crystal
- crystal production +40%
- research speed +5%

Golden Plain
- main resource: food
- food production +35%
- army upkeep -5%
```

### Command

명령은 즉시 결과가 발생하지 않는다.

명령 종류:

- BUILDING_UPGRADE
- RESEARCH
- TRAIN_UNIT
- ATTACK_REGION
- TRADE_SEND
- CLAIM_EMPTY_REGION

명령 상태:

- PENDING
- RUNNING
- COMPLETED
- FAILED
- CANCELED

명령은 다음 필드를 가진다.

- user_id
- type
- payload_json
- started_at
- finishes_at
- status

Worker는 `finishes_at <= now`이고 `status = RUNNING`인 명령을 처리한다.

---

## 6. Prisma 모델 초안

아래 스키마를 기반으로 초기 Prisma schema를 작성한다.

```prisma
model User {
  id        String   @id @default(cuid())
  nickname  String
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  resources       UserResource?
  buildings       UserBuilding[]
  researches      UserResearch[]
  workers         MineWorker[]
  regionOwnerships RegionOwnership[]
  commands        GameCommand[]
  battleReportsAsAttacker BattleReport[] @relation("BattleAttacker")
  battleReportsAsDefender BattleReport[] @relation("BattleDefender")
}

model UserResource {
  id        String   @id @default(cuid())
  userId    String   @unique
  user      User     @relation(fields: [userId], references: [id])

  gold      Int      @default(0)
  iron      Int      @default(0)
  stone     Int      @default(0)
  food      Int      @default(0)
  crystal   Int      @default(0)

  lastCalculatedAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model UserBuilding {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id])

  type      String
  level     Int      @default(1)
  updatedAt DateTime @updatedAt

  @@unique([userId, type])
}

model UserResearch {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id])

  type      String
  level     Int      @default(0)
  updatedAt DateTime @updatedAt

  @@unique([userId, type])
}

model MineWorker {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id])

  name      String
  level     Int      @default(1)
  grade     String   @default("COMMON")
  miningPower Int    @default(1)
  assignedResource String @default("iron")

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model Region {
  id        String   @id @default(cuid())
  name      String
  x         Int
  y         Int
  terrain   String
  mainResource String
  baseProductionModifier Float @default(1.0)
  defensePower Int @default(10)
  tradeModifier Float @default(1.0)

  ownership RegionOwnership?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model RegionOwnership {
  id        String   @id @default(cuid())
  regionId  String   @unique
  region    Region   @relation(fields: [regionId], references: [id])

  userId    String
  user      User     @relation(fields: [userId], references: [id])

  claimedAt DateTime @default(now())
  defenseLevel Int @default(1)
}

model GameCommand {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id])

  type      String
  status    String   @default("RUNNING")
  payloadJson Json

  startedAt DateTime @default(now())
  finishesAt DateTime
  completedAt DateTime?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([status, finishesAt])
}

model BattleReport {
  id        String   @id @default(cuid())

  attackerId String
  attacker   User @relation("BattleAttacker", fields: [attackerId], references: [id])

  defenderId String?
  defender   User? @relation("BattleDefender", fields: [defenderId], references: [id])

  regionId   String
  result     String
  payloadJson Json

  createdAt DateTime @default(now())
}
```

필요하면 enum으로 바꾸되, 초기에는 문자열로 빠르게 진행한다.

---

## 7. 밸런스 데이터 초안

`/apps/api/src/domain/balance.ts`에 초기 밸런스를 정의한다.

```ts
export const RESOURCE_TYPES = ["gold", "iron", "stone", "food", "crystal"] as const;

export const BUILDING_DEFS = {
  mine: {
    baseCost: { stone: 50, iron: 20 },
    baseDurationSec: 60,
    productionBonusPerLevel: 0.15,
  },
  warehouse: {
    baseCost: { stone: 40, iron: 10 },
    baseDurationSec: 45,
    capacityBonusPerLevel: 1000,
  },
  barracks: {
    baseCost: { stone: 80, iron: 60, food: 40 },
    baseDurationSec: 120,
  },
  tradingPost: {
    baseCost: { wood: 0, stone: 60, gold: 30 },
    baseDurationSec: 90,
  },
} as const;

export const BASE_PRODUCTION_PER_HOUR = {
  gold: 20,
  iron: 60,
  stone: 80,
  food: 100,
  crystal: 5,
} as const;
```

자세한 밸런스는 이후 조정 가능하게 만든다.

---

## 8. API 설계 초안

### 공통

초기 MVP에서는 테스트 유저를 고정한다.

```txt
x-test-user-id: <userId>
```

또는 서버에서 seed된 첫 번째 유저를 사용한다.

### Resource API

```txt
GET /api/resources
```

응답:

```json
{
  "gold": 120,
  "iron": 500,
  "stone": 700,
  "food": 900,
  "crystal": 12,
  "productionPerHour": {
    "gold": 20,
    "iron": 60,
    "stone": 80,
    "food": 100,
    "crystal": 5
  },
  "lastCalculatedAt": "2026-07-09T00:00:00.000Z"
}
```

### Mine API

```txt
GET /api/mine/state
```

응답:

```json
{
  "workers": [
    {
      "id": "worker_1",
      "name": "Miner A",
      "level": 1,
      "grade": "COMMON",
      "miningPower": 1,
      "assignedResource": "iron"
    }
  ],
  "nodes": [
    {
      "id": "node_1",
      "resource": "iron",
      "x": 320,
      "y": 180
    }
  ]
}
```

### Building API

```txt
GET /api/buildings
POST /api/buildings/:type/upgrade
```

업그레이드 요청은 즉시 레벨을 올리지 않고 `GameCommand`를 생성한다.

### World API

```txt
GET /api/world/regions
POST /api/world/regions/:regionId/claim
```

빈 지역 점령은 테스트를 위해 짧은 시간의 명령으로 처리한다.

### Command API

```txt
GET /api/commands
POST /api/commands/attack-region
POST /api/commands/trade-send
```

### Report API

```txt
GET /api/reports/battles
```

---

## 9. Phaser 구현 요구사항

### PhaserGame React 컴포넌트

`PhaserGame.tsx`는 Phaser 인스턴스를 생성하고 unmount 시 destroy한다.

요구사항:

- React lifecycle에 맞게 Phaser.Game 생성/정리
- scene key를 props로 받을 수 있게 구성
- container id 또는 ref 기반으로 canvas 삽입
- resize 대응

### MineScene

`MineScene.ts` 요구사항:

- 배경 타일 또는 단색 지하 배경 렌더링
- 광석 노드 3개 표시
- 광부 스프라이트 2~3명 표시
- 광부가 노드로 이동하는 tween 구현
- 노드 앞에서 채굴 애니메이션 구현
- 채굴 시 `+iron`, `+stone` 같은 floating text 표시
- 실제 서버 자원은 바꾸지 않는다. 시각 효과만 담당한다.

초기에는 외부 이미지 에셋 없이 Phaser Graphics로 임시 캐릭터와 광석을 그려도 된다.

예시:

- 광부: 작은 원 또는 사각형
- 광석: 색이 다른 원형 노드
- 배경: 어두운 갈색 사각형

### WorldScene

`WorldScene.ts` 요구사항:

- 간단한 10x10 타일맵 렌더링
- 각 타일은 Region 데이터를 기반으로 표시
- 소유자에 따라 색상 또는 테두리 변경
- 클릭 시 React 쪽으로 선택된 region id 전달
- 선택한 지역의 상세 정보 패널은 React에서 표시

### React ↔ Phaser 통신

가벼운 EventEmitter를 사용한다.

```ts
export const gameEvents = new EventTarget();
```

이벤트 예시:

```txt
region:selected
mine:node-clicked
command:created
```

또는 Zustand store를 사용해도 된다.

---

## 10. 서버 로직 요구사항

### 자원 정산

`production.service.ts`에 다음 함수 구현:

```ts
settleUserResources(userId: string): Promise<UserResource>
```

동작:

1. UserResource 조회
2. 마지막 계산 시점부터 현재까지 elapsed seconds 계산
3. 유저 생산량 계산
4. 저장된 자원에 누적량 더함
5. lastCalculatedAt 갱신
6. 저장 후 반환

주의:

- 모든 자원 사용 API는 먼저 `settleUserResources`를 호출한다.
- 창고 용량은 MVP에서는 무시 가능하다.

### 생산량 계산

`calculateProductionPerHour(userId)` 구현.

반영 요소:

- 기본 생산량
- mine 건물 레벨
- mine worker miningPower
- 점령 지역 mainResource 보너스

초기 공식 예시:

```txt
production = baseProduction * (1 + mineLevel * 0.15 + regionBonus + workerBonus)
```

### 건물 업그레이드

`upgradeBuilding(userId, buildingType)` 구현.

동작:

1. 자원 정산
2. 현재 건물 레벨 조회
3. 다음 레벨 비용 계산
4. 자원 충분 여부 확인
5. 자원 차감
6. GameCommand 생성
7. 완료 시간 반환

완료 시 Worker가 건물 레벨을 올린다.

### 명령 처리 Worker

`commandWorker.ts` 구현.

동작:

1. `status = RUNNING`이고 `finishesAt <= now`인 GameCommand 조회
2. command type별 처리
3. transaction으로 결과 반영
4. status를 COMPLETED로 변경
5. 실패 시 FAILED로 변경하고 error 기록 가능

명령 처리 타입:

- BUILDING_UPGRADE
- CLAIM_EMPTY_REGION
- ATTACK_REGION
- TRADE_SEND

MVP에서는 10초마다 polling해도 된다.

---

## 11. 전투 계산 MVP

전투는 단순 공식으로 시작한다.

공격력:

```txt
attackPower = infantry * 10 + cavalry * 20 + siege * 50
```

방어력:

```txt
defensePower = region.defensePower + defenseLevel * 20 + defenderArmyPower
```

결과:

```txt
attackPower > defensePower 이면 공격 성공
그 외 방어 성공
```

공격 성공 시:

- 지역 소유권을 공격자로 변경
- BattleReport 생성

방어 성공 시:

- 지역 소유권 유지
- BattleReport 생성

MVP에서는 병력 손실은 단순 비율로 처리하거나 생략 가능하다.

---

## 12. 교역 MVP

교역은 초기에는 단순 명령으로 처리한다.

```txt
POST /api/commands/trade-send
```

payload:

```json
{
  "fromRegionId": "region_1",
  "toRegionId": "region_2",
  "resource": "iron",
  "amount": 100
}
```

동작:

1. 자원 정산
2. 유저 자원에서 amount 차감
3. 거리 기반 도착 시간 계산
4. GameCommand 생성
5. 완료 시 목적지 보너스 또는 gold로 변환

MVP에서는 타 유저 거래 시장은 만들지 않는다.

---

## 13. UI 화면 MVP

### Main Layout

- 상단: 자원 바
- 중앙: 현재 화면
- 하단: 메뉴

하단 메뉴:

- Mine
- World
- Buildings
- Commands
- Reports

### Mine 화면

- Phaser MineScene 표시
- 우측 또는 하단에 광부 목록
- 현재 생산량 표시

### World 화면

- Phaser WorldScene 표시
- 선택한 지역 정보 패널
- 빈 지역이면 점령 버튼
- 타 유저 지역이면 공격 버튼

### Buildings 화면

- Mine
- Warehouse
- Barracks
- Trading Post
- 각 건물 레벨 표시
- 업그레이드 비용 표시
- 업그레이드 버튼

### Commands 화면

- 진행 중 명령 목록
- 남은 시간 표시

### Reports 화면

- 전투 리포트 목록

---

## 14. 초기 Seed 데이터

Seed 생성 항목:

- 테스트 유저 1명
- 기본 자원
- 기본 건물
- 기본 광부 3명
- 10x10 지역 100개
- 일부 지역은 빈 지역
- 일부 지역은 NPC 소유처럼 표시 가능

지역 생성 규칙:

- x: 0~9
- y: 0~9
- mainResource는 랜덤 배정
- 중앙 근처는 낮은 보너스
- 외곽 또는 특정 구역은 높은 보너스

---

## 15. 개발 순서

Codex는 다음 순서로 작업한다.

### Step 1. Monorepo 또는 단일 repo 구성

가능하면 다음 구조로 만든다.

```txt
/apps/web
/apps/api
/prisma
/package.json
```

pnpm workspace 사용 가능.

복잡하면 단일 repo 안에 `web`, `api` 폴더로 구성한다.

### Step 2. Web 앱 생성

- Vite React TypeScript 생성
- Phaser 설치
- 기본 라우팅 또는 화면 전환 구현
- ResourceBar, BottomNav 구현
- PhaserGame 컴포넌트 구현
- MineScene 구현
- WorldScene 구현

### Step 3. API 서버 생성

- Express TypeScript 서버 생성
- Prisma 설정
- PostgreSQL 연결
- seed 작성
- resources/buildings/world/commands API 작성

### Step 4. 자원 정산 구현

- production formula
- settle resources
- GET /api/resources

### Step 5. 건물 업그레이드 구현

- 비용 계산
- command 생성
- worker 처리

### Step 6. 월드맵 구현

- regions API
- WorldScene 렌더링
- region 선택 이벤트
- claim 명령 생성

### Step 7. 전투/교역 MVP

- attack command
- trade command
- command worker 처리
- battle report 생성

### Step 8. 모바일 최적화 기본

- 반응형 레이아웃
- 터치 입력
- Phaser canvas resize
- 화면 회전 대응은 우선 세로 모드 기준

---

## 16. 코딩 규칙

- TypeScript strict mode 사용
- API input은 Zod로 검증
- Prisma transaction 사용
- 클라이언트는 서버 상태를 신뢰한다.
- Phaser는 시각 효과 담당이며, 자원/전투 결과를 독자적으로 확정하지 않는다.
- magic number는 `balance.ts`로 분리한다.
- MVP에서는 디자인보다 동작 우선
- 외부 이미지 에셋은 일단 사용하지 말고 Phaser Graphics로 대체 가능

---

## 17. 피해야 할 것

초기 MVP에서 하지 말 것:

- 실시간 WebSocket 서버
- 대규모 MMO 동기화
- 3D 엔진 도입
- 복잡한 로그인/결제
- 길드 시스템
- 실시간 채팅
- 상점/가챠
- 정교한 전투 밸런스
- 수천 개 타일을 React DOM으로 렌더링
- 자원을 매초 DB에 업데이트

---

## 18. 우선 구현해야 할 최소 동작 시나리오

최종적으로 다음 흐름이 동작해야 한다.

1. 사용자가 웹 앱에 접속한다.
2. 상단에 현재 자원이 표시된다.
3. Mine 화면에서 광부들이 광석을 캐는 애니메이션이 보인다.
4. 일정 시간이 지난 뒤 자원 조회 시 서버 기준으로 자원이 증가한다.
5. Buildings 화면에서 Mine 건물을 업그레이드할 수 있다.
6. 업그레이드 버튼 클릭 시 자원이 차감되고 명령이 생성된다.
7. Commands 화면에서 업그레이드 완료까지 남은 시간이 보인다.
8. Worker가 완료 시간이 지난 명령을 처리한다.
9. 완료 후 Mine 건물 레벨이 오른다.
10. 생산량이 증가한다.
11. World 화면에서 지역 타일이 보인다.
12. 빈 지역을 선택하고 점령 명령을 보낼 수 있다.
13. 완료 후 해당 지역이 내 소유가 된다.
14. 점령 지역의 자원 보너스가 생산량에 반영된다.
15. 다른 지역을 공격하는 명령을 보낼 수 있다.
16. 완료 후 전투 리포트가 생성된다.

---

## 19. 향후 확장 방향

MVP 이후 다음 기능을 추가할 수 있게 설계한다.

- 계정/로그인
- 시즌제 서버
- 길드/연맹
- 푸시 알림
- 교역 시장
- 약탈 가능 운송로
- 병력 종류 확장
- 지역별 특수 건물
- 연구 트리
- 희귀 광맥 이벤트
- NPC 세력
- 랭킹
- 관리자 밸런스 툴
- PWA
- Capacitor 앱 래핑
- FCM 푸시

---

## 20. 개발 AI에게 요청할 첫 작업

Codex는 먼저 다음 산출물을 생성한다.

1. Vite React TypeScript 프론트엔드
2. Express TypeScript API 서버
3. Prisma schema와 seed
4. Phaser MineScene, WorldScene 기본 구현
5. ResourceBar, BottomNav, BuildingPanel, CommandPanel 기본 구현
6. 자원 정산 API
7. 건물 업그레이드 command API
8. command worker
9. README 실행 방법

실행 명령 예시:

```bash
pnpm install
pnpm db:push
pnpm db:seed
pnpm dev
```

또는 web/api를 분리 실행:

```bash
pnpm --filter web dev
pnpm --filter api dev
pnpm --filter api worker
```

---

## 21. README에 포함할 내용

README에는 다음을 포함한다.

- 프로젝트 개요
- 기술 스택
- 폴더 구조
- 환경변수 예시
- DB 세팅 방법
- seed 실행 방법
- web 실행 방법
- api 실행 방법
- worker 실행 방법
- 현재 구현된 기능
- 다음 작업 TODO

환경변수 예시:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/resource_strategy_game?schema=public"
API_PORT=4000
VITE_API_BASE_URL="http://localhost:4000"
```

---

## 22. 최종 방향성

이 프로젝트는 처음부터 완성형 4X 전략 게임을 만들지 않는다.

초기 목표는 다음이다.

```txt
광산 캐릭터 애니메이션이 있는 비동기 자원/영토 전략 게임의 작동 가능한 MVP
```

기술적으로는 다음 원칙을 지킨다.

```txt
React = 서비스 UI
Phaser = 게임 화면
API Server = 게임 명령 검증
PostgreSQL = 영속 상태
Worker = 시간 기반 결과 처리
```

이 원칙을 깨지 않고 최소 기능부터 빠르게 구현한다.
