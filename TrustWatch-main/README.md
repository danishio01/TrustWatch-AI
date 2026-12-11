# TrustWatch — AI-Powered Online Examination & Proctoring Platform

TrustWatch is a full-stack, privacy-first online examination, real-time AI proctoring, automated question generation, and rubric-based answer evaluation platform built with **Next.js (App Router)**, **TypeScript**, **PostgreSQL + Prisma**, **MediaPipe**, **TensorFlow.js**, **Socket.IO**, **Redis + BullMQ**, and **Google Gemini API**.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Technology Stack](#technology-stack)
3. [Application Architecture](#application-architecture)
4. [Folder Structure](#folder-structure)
5. [Prerequisites](#prerequisites)
6. [Installation & Environment Setup](#installation--environment-setup)
7. [PostgreSQL & Prisma Management](#postgresql--prisma-management)
8. [Redis & Background Services](#redis--background-services)
9. [Running the Application](#running-the-application)
10. [Testing & Load Testing](#testing--load-testing)
11. [Docker Deployment](#docker-deployment)
12. [Production Hosting & Platform Considerations](#production-hosting--platform-considerations)
13. [Known Limitations](#known-limitations)

---

## Project Overview

- **Role-Based Portals**: Dedicated authenticated portals for **Students** (`/student`), **Teachers** (`/teacher`), and **Administrators** (`/admin`), enforced via NextAuth v5 middleware and server-side API/page guards.
- **Online Examination Management**: Full exam lifecycle (`DRAFT` → `PUBLISHED` → `IN_PROGRESS` → `COMPLETED` → `ARCHIVED`), 4 question types (`MCQ`, `MULTI_SELECT`, `SHORT_ANSWER`, `DESCRIPTIVE`), rubrics, distraction-free exam runner with timer, autosave, and auto-grading for objective items.
- **Privacy-First Browser AI Proctoring**: MediaPipe FaceLandmarker + TensorFlow.js COCO-SSD run inside a browser Web Worker. **Raw video frames are never uploaded or stored.** Only structured, deduplicated telemetry events are transmitted after sustained temporal thresholds and cooldowns.
- **Real-Time Monitoring & Interventions**: Standalone Socket.IO service with JWT authentication, Redis pub/sub bridge, explainable suspicion scoring (`v1.0.0`, 0–100 with exponential time decay), and auditable teacher interventions (`WARN`, `PAUSE`, `RESUME`, `FORCE_SUBMIT`).
- **AI Question Paper Generation**: Teachers upload PDF study materials to private server storage; BullMQ workers extract text (`pdf-parse`) and invoke Google Gemini to generate schema-validated question drafts for teacher review before publishing.
- **AI Answer Evaluation & Similarity Detection**: BullMQ workers evaluate descriptive answers against teacher rubrics with confidence scoring and human-review flagging, plus lexical (TF-cosine + 3-gram Jaccard) and semantic (Gemini `text-embedding-004`) cross-submission similarity analysis.
- **Analytics, Reporting & Exports**: Database-backed teacher analytics, student performance & AI feedback views (with strict isolation of internal suspicion scores), admin directory/audit management, and formula-safe CSV exports.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend & SSR | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Lucide, Recharts |
| Authentication | NextAuth.js v5 (Credentials + JWT sessions), `bcryptjs`, `jose` |
| Database & ORM | PostgreSQL 16, Prisma 6 |
| Browser CV | `@mediapipe/tasks-vision`, `@tensorflow/tfjs`, `@tensorflow-models/coco-ssd` (Web Worker) |
| Realtime | Socket.IO 4, `@socket.io/redis-adapter` |
| Queues & Cache | Redis 7, BullMQ 6, `ioredis` |
| AI & PDF | `@google/genai` (Google Gemini API), `pdf-parse` |
| Testing & Load | Vitest, React Testing Library, Playwright, k6 |

---

## Application Architecture

TrustWatch is structured as **three separately deployable runtime services** backed by PostgreSQL and Redis:

1. **Next.js Web & API Server (`npm run start`)** — Port `3000`:
   - Serves App Router UI, REST APIs (`/api/**`), NextAuth authentication, and `/api/health`.
   - Enqueues BullMQ jobs and publishes teacher interventions to Redis pub/sub (`trustwatch:realtime`).
2. **Socket.IO Realtime Service (`services/realtime/server.ts`)** — Port `4001` (from `NEXT_PUBLIC_REALTIME_URL`):
   - Authenticates WebSocket handshakes via `REALTIME_TOKEN_SECRET` / `AUTH_SECRET` JWTs.
   - Manages exam-scoped rooms (`exam:<examId>:monitors`, `attempt:<attemptId>`), ingests deduplicated proctoring telemetry, recomputes suspicion scores, and bridges Redis pub/sub events.
   - Exposes `GET /health`.
3. **BullMQ Background Worker (`workers/index.ts`)**:
   - Processes `question-generation` (PDF extraction + Gemini structured synthesis) and `answer-evaluation` (rubric evaluation + similarity analysis) asynchronously with retries and idempotency guards.

---

## Folder Structure

```text
trustwatch/
├── prisma/
│   ├── schema.prisma          # PostgreSQL schema
│   ├── migrations/            # Prisma SQL migrations
│   └── seed.ts                # Development seed script
├── services/realtime/
│   └── server.ts              # Standalone Socket.IO realtime server
├── workers/
│   └── index.ts               # Standalone BullMQ worker process
├── src/
│   ├── app/
│   │   ├── (admin)/admin/     # Admin portal pages
│   │   ├── (auth)/            # Login, register, forgot-password
│   │   ├── (exam-runner)/     # Distraction-free exam taking UI
│   │   ├── (marketing)/       # Public landing page
│   │   ├── (student)/student/ # Student dashboard, exams, history, profile
│   │   ├── (teacher)/teacher/ # Teacher dashboard, exams, monitoring, evaluation, analytics
│   │   └── api/               # Route Handlers (auth, student, teacher, admin, health)
│   ├── components/            # Shared UI, AppShell, shadcn/ui primitives
│   ├── features/              # Feature modules (analytics, evaluation, exams, monitoring, proctoring, question-bank)
│   ├── lib/                   # Auth guards, Prisma client, Redis, BullMQ queues, Gemini, CSV, validations
│   ├── server/services/       # Core server business logic
│   └── middleware.ts          # Role-based route protection
├── tests/
│   ├── unit/                  # Vitest unit tests
│   ├── components/            # React Testing Library component tests
│   ├── e2e/                   # Playwright end-to-end tests
│   └── load/                  # k6 load testing scripts
├── Dockerfile                 # Next.js web container
├── Dockerfile.realtime        # Socket.IO container
├── Dockerfile.worker          # BullMQ worker container
├── docker-compose.yml         # Full multi-service stack
└── .github/workflows/ci.yml   # GitHub Actions CI pipeline
```

---

## Prerequisites

- **Node.js** `>= 20` (tested on `v24.16.0`) and **npm**
- **PostgreSQL** `>= 15`
- **Redis** `>= 7`
- **Google Gemini API Key** (from Google AI Studio)
- Optional: **Docker** & **Docker Compose**, **k6** (for load testing)

---

## Installation & Environment Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in values:
   ```bash
   cp .env.example .env
   ```

| Variable | Description | Where to Obtain |
|---|---|---|
| `APP_BASE_URL` | Public base URL of the Next.js app (e.g. `http://localhost:3000`) | Deployment URL |
| `DATABASE_URL` | PostgreSQL connection string (`postgresql://user:pass@host:5432/trustwatch`) | Local Postgres or managed DB |
| `AUTH_SECRET` | Random 32+ char secret for NextAuth JWT signing | `openssl rand -base64 32` |
| `REDIS_URL` | Redis connection URL (`redis://localhost:6379`) | Local/Docker Redis or managed Redis |
| `NEXT_PUBLIC_REALTIME_URL` | Public URL/port for Socket.IO server (`http://localhost:4001`) | Realtime service host |
| `REALTIME_TOKEN_SECRET` | 32+ char HMAC secret for Socket.IO JWTs (falls back to `AUTH_SECRET`) | `openssl rand -base64 32` |
| `GEMINI_API_KEY` | Server-side Google Gemini API key (never exposed to browser) | Google AI Studio |
| `GEMINI_MODEL` | Gemini model ID (default: `gemini-2.5-flash`) | Gemini API docs |

---

## PostgreSQL & Prisma Management

- **Generate Prisma Client**:
  ```bash
  npx prisma generate
  ```
- **Apply Migrations (Development)**:
  ```bash
  npx prisma migrate dev
  ```
- **Apply Migrations (Production — non-destructive)**:
  ```bash
  npx prisma migrate deploy
  ```
- **Seed Development Data** (refuses to run when `NODE_ENV=production`):
  ```bash
  npm run db:seed
  ```
  Default dev accounts created by `prisma/seed.ts`:
  - Admin: `admin@trustwatch.dev` / `Admin@1234`
  - Teacher: `teacher@trustwatch.dev` / `Teacher@1234`
  - Student: `student@trustwatch.dev` / `Student@1234`

### Backup & Restoration

- **Logical Backup**:
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner -f trustwatch-backup.dump
  ```
- **Restore**:
  ```bash
  pg_restore --dbname="$DATABASE_URL" --clean --if-exists trustwatch-backup.dump
  ```
- Always run `pg_dump` before executing `npx prisma migrate deploy` in production.

---

## Redis & Background Services

Redis powers:
1. Socket.IO multi-instance adapter + `trustwatch:realtime` pub/sub bridge.
2. BullMQ queues (`question-generation` and `answer-evaluation`).

Start Redis locally via Docker if not already running:
```bash
docker run -d --name trustwatch-redis -p 6379:6379 redis:7-alpine
```

---

## Running the Application

### Development

Run all three services concurrently:
```bash
npm run dev:all
```

Or run them in separate terminals:
```bash
npm run dev           # Next.js web server (port 3000)
npm run dev:realtime  # Socket.IO service (port 4001)
npm run dev:worker    # BullMQ worker
```

### Production

```bash
npm run build
npm run start
npx tsx services/realtime/server.ts
npx tsx workers/index.ts
```

---

## Testing & Load Testing

```bash
npm run lint        # ESLint
npm run typecheck   # TypeScript compiler check
npm test            # Vitest unit & React Testing Library component tests
npm run test:e2e    # Playwright E2E tests (requires running app on APP_BASE_URL)
```

### k6 Load Testing

```bash
k6 run tests/load/k6-exam-load.js
# Or target a specific concurrency stage (50, 100, 250, 500):
k6 run -e STAGE_PROFILE=250 tests/load/k6-exam-load.js
```

---

## Docker Deployment

Build and start the entire stack (`postgres`, `redis`, `web`, `realtime`, `worker`):
```bash
docker compose up --build -d
docker compose exec web npx prisma migrate deploy
```

---

## Production Hosting & Platform Considerations

- **Persistent Services Required**: The Socket.IO server (`services/realtime/server.ts`) requires persistent WebSocket connections, and the BullMQ worker (`workers/index.ts`) requires a long-running Node.js process. Serverless-only platforms (e.g., standard Vercel Functions alone) cannot host these two services directly.
- **Recommended Split Deployment**:
  - **Next.js App**: Vercel, Railway, Fly.io, Render, or AWS ECS/Fargate.
  - **Socket.IO + BullMQ Worker**: Railway, Render Background Worker/Web Service, Fly.io, or Docker on a VM/ECS.
  - **PostgreSQL & Redis**: Managed Postgres (Neon, Supabase, RDS) and managed Redis (Upstash TCP/Redis Cloud, ElastiCache).
  - **Private File Storage**: Persist `/app/storage/study-materials` on a mounted volume or S3-compatible private bucket in multi-replica deployments.
- **HTTPS & Cookies**: Terminate TLS at the reverse proxy/load balancer so NextAuth issues `Secure`, `HttpOnly`, `SameSite=Lax` cookies and Socket.IO connects over `wss://`.

---

## Known Limitations

- In-process rate limiting (`src/lib/security/rate-limit.ts`) is per-instance memory; multi-replica production deployments should switch the rate limiter store to Redis `INCR`/`EXPIRE`.
- Uploaded PDF study materials currently store files on local private disk (`storage/study-materials/`); horizontal scaling of `web` + `worker` across separate hosts requires a shared volume or S3 adapter.
- Browser-based MediaPipe/TF.js proctoring performance depends on client CPU/GPU hardware and browser WebGL/WASM support.
