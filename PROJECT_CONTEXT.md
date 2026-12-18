# Shaadi Seating Solver — Project Context

> **Authoritative Documentation Set**
> This repository maintains four authoritative documents in the project root. Every contributor and AI coding agent must treat them as the single source of truth:
> - [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) — Overview, official brief, users, workflows, stack, status, setup and documentation protocol (this file)
> - [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md) — Requirements, priorities, constraints, scoring, outcome classification, acceptance criteria, edge cases, open decisions
> - [ARCHITECTURE.md](./ARCHITECTURE.md) — Modules, folder structure, models, DynamoDB design, APIs, algorithms, AWS architecture, testing & debugging strategy, ADRs, milestones
> - [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md) — Chronological engineering log of verified work, commands, tests and next steps
>
> **Last reviewed**: 2026-12-18 (M5 — persistence and backend completed; nothing deployed to AWS).

---

## Official Winter Hacks Problem Statement

- **Event**: **Winter Hacks** — event 03 of the *Bharat Builds Tour*, organised by **WeMakeDevs** in collaboration with **AWS Builder Center**. Online, 17–20 Dec 2026; teams of 1–4.
- **Official source**: [https://www.wemakedevs.org/aws/winter](https://www.wemakedevs.org/aws/winter) (accessed 2026-12-17). The separate Judges and Rules pages have not yet been reviewed.

### The "Shaadi Seating Solver" Idea (official wording)
> "Seat 400 guests at a winter wedding. Give grandparents a spot away from the draught, leave space for wheelchairs, and keep those two uncles at separate tables."
>
> **The hard part:** "Finding a workable seating plan when everyone wants the same warm tables, then adjusting it when a family RSVPs at the last minute."

**Suggested AWS services**: AWS Amplify, AWS Step Functions, AWS Lambda.

### Official Submission & Judging Facts
- **Deliverables**: a code repository, a writeup and a **demo video under three minutes**. There is no live demo — judges see the video.
- **Deadline**: the submission form closes at **midnight IST on Sunday, 20 Dec 2026**.
- **Judging criteria**: Idea and impact; Built on AWS; Design and usability; Execution; Demo video.
- **AWS usage**: using AWS services or an AWS open-source project is mandatory to be eligible for a prize. Deploying to the AWS cloud is not strictly required, but this project plans to deploy (see `OD-07` in [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md#10-open-decisions)).

### Official Brief vs. Project Design Decisions
The official brief defines the problem in one paragraph. The following are **our modelling decisions**, not organizer requirements: interpreting "away from the draught" as a `requiresWarmSeating` flag plus `WARM`/`NEUTRAL`/`DRAFT_PRONE` table zones; wheelchair seats counted within table capacity; RSVP states (`CONFIRMED`/`PENDING`/`DECLINED`); soft preferences (family, friends, preferred zone, table utilization, stability); the specific optimization algorithm; and all extensions — JSON/CSV import, manual adjustments and locking, assignment explanations, history, exports, multi-event features. The traceability from each official sentence to our requirements is in [PROJECT_REQUIREMENTS.md §0.1](./PROJECT_REQUIREMENTS.md#01-official-winter-hacks-brief--requirement-traceability).

---

## 1. Project Overview

**Shaadi Seating Solver** is a wedding seating optimization web application for large South Asian weddings: about **400 guests** across ~40–55 tables.

It addresses the combinatorial seating problem that spreadsheets and manual tools handle poorly:
- Grandparents and other guests who need warmth must sit at **`WARM`** tables, away from doors and draughts — while many other guests *prefer* the same warm tables.
- **Wheelchair users** need wheelchair-accessible seats, which are counted within table capacity.
- **Conflicting guests** ("those two uncles") must sit at different tables.
- **Families** and **friend groups** want to sit together.
- **Last-minute RSVPs** — typically a whole family confirming late — must be absorbed **without reshuffling the whole room**.

The solution combines a deterministic, framework-free JavaScript validation and optimization engine with a React dashboard and a serverless AWS backend in which an AWS Step Functions workflow orchestrates validation, optimization, verification and plan activation on AWS Lambda.

The optimizer is a **heuristic**: it guarantees that every returned plan satisfies all hard constraints, proves infeasibility only when a sound check demonstrates it, reports "no solution found" honestly when its search budget runs out, and never claims a globally optimal plan.

---

## 2. Target Users & Personas

| Persona | Responsibilities | Pain points | Needs |
| :--- | :--- | :--- | :--- |
| **Wedding planner / coordinator** | Imports guest lists, configures tables, runs optimization, handles late RSVPs. | Rebuilding charts after late RSVPs; accidentally seating conflicting guests or exceeding warm/wheelchair capacity. | Fast valid plans, clear infeasibility explanations, minimal-churn re-optimization. |
| **Host / family lead** | Defines families, conflicts and friend groups; approves the final plan. | Family politics; keeping elders comfortable. | Clear visual dashboard; (P1) explanations of why each guest sits where. |
| **Venue floor manager** | Sets up tables, wheelchair spaces and zones. | Last-minute seat mismatches. | Accurate table-by-table roster with wheelchair seats and zones; (P1) CSV export. |

---

## 3. Features by Priority

Priorities are defined in [PROJECT_REQUIREMENTS.md §9](./PROJECT_REQUIREMENTS.md#9-feature-prioritization).

**Essential MVP (`P0`)**
1. Wedding event management (create, edit, list).
2. Guest and family management, including RSVP status, wheelchair and warm-seating needs and preferred zones.
3. Table and venue management with `WARM` / `NEUTRAL` / `DRAFT_PRONE` zones and wheelchair seats.
4. Conflict and friend relationships.
5. Constraint validation (`HC-01`..`HC-07`) and feasibility pre-check with honest outcome classification (`INVALID_INPUT`, `INFEASIBLE`, `NO_SOLUTION_FOUND`, `SUCCEEDED`, `FAILED`).
6. Automatic seating optimization via Step Functions + Lambda.
7. JSON import and a deterministic **400-guest sample wedding** for the demonstration.
8. Atomic batch RSVP updates (a whole family confirms at once) and incremental minimal-churn re-optimization with a `PlanDiff` summary.
9. Plan activation with completeness and staleness checks.
10. Visual seating dashboard.
11. Meaningful AWS integration: Amplify Hosting, API Gateway, Cognito, Lambda, Step Functions, DynamoDB, CloudWatch, deployed with AWS SAM.

**Important Enhancements (`P1`)**: manual move/swap and seat locking; assignment explanations; seating history; CSV export; CSV import parsing; visual plan-diff view; event deletion.

**Optional Stretch (`P2`)**: free-form floor-plan editor; advanced analytics; extra optimization operators (3-way rotation); weight-tuning UI; multi-event enhancements; PDF export; plus-one modelling; pending-seat reservations.

---

## 4. Core User Workflows

1. **Setup**: create an event; define tables (capacity, wheelchair seats, zone) or import them.
2. **Guests & relationships**: add guests and families, or click **"Load sample 400-guest wedding"** / import JSON; mark wheelchair and warm-seating needs; record conflicts and friend links.
3. **Optimize**: run the feasibility pre-check (instant), then start optimization (`POST /api/v1/events/{eventId}/optimize`). The Step Functions workflow validates input, checks feasibility, optimizes, stages and verifies the plan. The UI polls the job and shows the plan with its score breakdown — or a clear `INFEASIBLE` / `NO_SOLUTION_FOUND` explanation.
4. **Review & activate**: inspect the dashboard and activate the plan.
5. **Late RSVP**: a family confirms at the last minute → one atomic batch RSVP update → the active plan is flagged out of date → `INCREMENTAL` re-optimization (`POST /api/v1/events/{eventId}/reoptimize`) seats the family while keeping other guests where they were → review the `PlanDiff` summary and activate.
6. **(P1) Adjust & audit**: manual moves/swaps with live validation, seat locks, explanations, history, CSV export.

---

## 5. Technology Stack & Architectural Principles

| Layer | Choice | Notes |
| :--- | :--- | :--- |
| **Language** | JavaScript (ES Modules) + JSDoc | No TypeScript (`ADR-001`). |
| **Frontend** | React, Vite, Tailwind CSS | Hosted on **AWS Amplify Hosting**. Uses `aws-amplify/auth` for Cognito sign-in only; never imports `@aws-sdk/*` directly. |
| **Backend compute** | AWS Lambda, **Node.js 24.x** (`nodejs24.x`, verified supported), arm64, bundled with esbuild | One HTTP router function plus five workflow task functions. |
| **API** | Amazon API Gateway HTTP API + Cognito JWT authorizer | 30 s integration limit → nothing heavy runs synchronously. |
| **Orchestration** | AWS Step Functions (Standard) | Validate → feasibility branch → optimize & stage → verify → finalize, with retries and failure handling. |
| **Database** | Amazon DynamoDB, single table, one GSI, on-demand, PITR | AWS SDK for JavaScript v3. |
| **Auth** | Amazon Cognito User Pool | |
| **Observability** | Amazon CloudWatch Logs, Step Functions execution history | |
| **IaC** | AWS SAM (`template.yaml` + ASL definition) | |
| **Quality tooling** | ESLint flat config (`eslint.config.js`), Vitest (`vitest.config.js`), `fast-check`, `aws-sdk-client-mock`; planned: React Testing Library (M7), Playwright (M8) | ESLint enforces the module boundaries, keeps development code out of deployed code ([ARCHITECTURE.md §2.2](./ARCHITECTURE.md#22-development-only-code)), and rejects `fast-check` assertions that are not awaited. The DynamoDB adapter is verified against the real service in M6 ([ARCHITECTURE.md §13.4](./ARCHITECTURE.md#134-dynamodb-verification-in-m6)). |

### Architectural Principles
- **Seven modules** with enforced boundaries: `packages/domain`, `packages/validator`, `packages/optimizer`, `packages/persistence`, `packages/backend`, `apps/web`, `infra/`.
- **Framework- and cloud-free core**: `domain`, `validator` and `optimizer` have no React, DOM or AWS dependencies and are deterministic under iteration budgets.
- **Hard constraints are inviolable**: soft preferences never override `HC-01`..`HC-07`; plans are validated by the optimizer, re-verified after staging, and re-validated on activation.
- **Small workflow payloads**: Step Functions carries IDs and outcome codes only; data lives in DynamoDB.
- **Honest outcomes**: proven infeasibility, invalid input, search-budget exhaustion and valid-but-heuristic results are always distinguished. A search that finds no plan is reported as `NO_SOLUTION_FOUND`, never as `INFEASIBLE` (`OD-09`), and a seat explanation never invents a reason (`OD-10`).

---

## 6. Current Project Status

| Aspect | Status |
| :--- | :--- |
| **Current milestone** | **M5 — Persistence & backend: completed** (2026-12-18). The whole backend runs and is tested locally. It has not run on AWS, and its DynamoDB adapter has not run against a real DynamoDB. That check is deferred to M6, on a temporary table in the AWS account ([ARCHITECTURE.md §13.4](./ARCHITECTURE.md#134-dynamodb-verification-in-m6)). |
| **Next milestone** | **M6 — AWS infrastructure** (`infra/`; see [ARCHITECTURE.md §15](./ARCHITECTURE.md#15-development-milestones)). Not started. M7 (frontend) is not started either. |
| **Repository** | Git initialized (`main`); baseline `bc334c5`, Task 2 review `949d639`, M2 `f4f68b3`, M3 `32bd295` and M4 `9d14668` committed. M5 is the commit after `9d14668`; it passed its final checkpoint on 2026-12-18. No hosted remote yet (`OD-06`). |
| **Application source code** | `packages/domain` (M2), `packages/validator` (M3: `F1`–`F8` feasibility, `HC-01`..`HC-07` registry, `SP-01`..`SP-05` scoring + normalization, lock audit, `validatePlan`, `validateAdjustment`) and `packages/optimizer` (M4: `optimizeSeating`, `reoptimizeSeating` — seeded PRNG, constructive + repair + bounded backtracking, simulated annealing with relocate/swap/family-block moves and incremental scoring, multi-start, seat assignment, explanations (at least one tag and a one-sentence summary for every guest), `PlanDiff`, `INCREMENTAL` re-optimization) implemented. M5 added `packages/persistence` (repositories for all entities on one table port, with a DynamoDB adapter and an in-memory table, transactions, batch writer) and `packages/backend` (HTTP API, services, validation, optimization workflow tasks, event cleanup, local development server). Placeholder scaffolds exist for `apps/web`, `infra/`, `e2e/`. |
| **Dependencies installed** | Root `devDependencies`: `eslint` `^10`, `@eslint/js`, `globals`, `vitest` `^5`, `fast-check` `^5`, `aws-sdk-client-mock` `^4`. Runtime dependencies: only `packages/persistence` has external ones (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb` `^3`). Every other package depends only on `@shaadi/*` packages, and `packages/domain` on nothing. |
| **AWS resources / deployment** | None. |
| **Tests executed** | `63` files, `890` tests, all passing, none skipped: `domain` (`9` files, `47` tests), `validator` (`8`, `54`), `optimizer` (`18`, `158`), `persistence` (`7`, `269`) and `backend` (`21`, `362`). `eslint .` passes with zero errors. The API smoke test (`npm run smoke:backend`) passes all `25` steps over real HTTP. |
| **Measured performance (local)** | 400-guest sample wedding on a laptop (Node `v24.16.0`, Intel i5-1340P). **Solver** (M5 run of `npm run bench:optimizer`, 10 seeds): `FULL` median `382.1 ms` / p95 `404.6 ms` (`NFR-01` target `<= 5 s`); `INCREMENTAL` median `32.7 ms` / p95 `73.0 ms` (`NFR-02` target `<= 1.5 s`); scores identical to M4, zero violations. **Backend** (`npm run measure:backend`, 20 rounds, table in memory): complete `FULL` job median `409.0 ms`, `INCREMENTAL` job `60.5 ms`, from a 9-guest RSVP batch to the new active plan `79.6 ms`, every other API request below `20 ms`. These times include no network, DynamoDB, Lambda or Step Functions; repeat them in M6. Details in [ARCHITECTURE.md §10.4](./ARCHITECTURE.md#104-backend-performance-with-400-guests-measured-in-m5-local) and [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md). |

---

## 7. Setup Instructions (M2+)

### Prerequisites
- Node.js `>= 24` and npm `>= 10`
- Git
- AWS CLI v2 and AWS SAM CLI (from M6, for deployment)

### Workspace Commands
```powershell
npm install                          # install workspace devDependencies
npm test                             # run Vitest unit + property tests across configured workspace projects
npm run test:domain                  # run packages/domain tests only
npm run test:validator               # run packages/validator tests only
npm run test:optimizer               # run packages/optimizer tests only
npm run test:persistence             # run packages/persistence tests only
npm run test:backend                 # run packages/backend tests only
npm run test:dynamodb-local          # repository contract on DynamoDB Local (optional, not part of the plan, see below)
npm run dev:backend                  # local backend without data
npm run dev:backend -- --sample      # local backend with the 400-guest sample wedding and an active plan
npm run smoke:backend                # start the local backend and check the main workflows over HTTP
npm run measure:validator            # measure 400-guest validator/scorer timings
npm run measure:backend              # measure 400-guest backend timings (API, jobs, plan persistence)
npm run bench:optimizer              # 400-guest optimizer benchmark (FULL + INCREMENTAL, real timings)
npm run lint                         # ESLint incl. module-boundary rules
npm run check                        # lint + tests
npm run dev --workspace=apps/web     # Vite dev server (planned M7+)
sam validate --lint; sam build; sam deploy --guided   # backend stack (planned M6+)
```
The split between AWS Console and CLI/SAM tasks is defined in [ARCHITECTURE.md §11.5](./ARCHITECTURE.md#115-aws-console-vs-aws-cli--sam-cli-responsibilities). Run the measurements while nothing else is running.

### Local Backend
`npm run dev:backend` starts the whole backend in one Node.js process: the HTTP API, the optimization workflow and the event cleanup. It needs no AWS account and no database. **All data is in memory and gone when the server stops** (Ctrl+C).

- It listens on `http://127.0.0.1:3001/api/v1` and cannot be reached from other computers.
- It prints what you need: the address, a sign-in token and, with `--sample`, the path of the sample event.
- It refuses to start with `NODE_ENV=production` or inside Lambda, because its sign-in is not a real one.

Settings are optional. They come from the environment or from a file `.env`; copy [.env.example](./.env.example) to create one.

| Variable | Default | Meaning |
| :--- | :--- | :--- |
| `PORT` | `3001` | Port on `127.0.0.1`; `0` picks a free one. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` or `silent`. |
| `WEB_ORIGIN` | `http://localhost:5173` | The only web page that the browser lets use the API (CORS). |
| `LOCAL_AUTH_USERS` | one user with a random token | `<token>:<user>,<token>:<user>`, tokens of at least 8 characters. Two users show that nobody can open the events of somebody else. |

### API Testing
1. **Automatically**: `npm run smoke:backend` starts the server twice on a free port, without and with the sample wedding, goes through the main workflows over HTTP and stops it again. It exits with `1` if anything is wrong.
2. **By hand**: start the server and send the printed token. Every route except `/health` needs it. In PowerShell:

```powershell
$api = 'http://127.0.0.1:3001/api/v1'
$headers = @{ Authorization = 'Bearer <printed token>' }
Invoke-RestMethod "$api/health"
Invoke-RestMethod "$api/events" -Headers $headers
Invoke-RestMethod "$api/events" -Headers $headers -Method Post -ContentType 'application/json' -Body '{"name":"My wedding","eventDate":"2026-12-20"}'
Invoke-RestMethod "$api/events/<eventId>/import/sample" -Headers $headers -Method Post
Invoke-RestMethod "$api/events/<eventId>/optimize" -Headers $headers -Method Post -ContentType 'application/json' -Body '{"activateOnSuccess":true}'
Invoke-RestMethod "$api/events/<eventId>/plans/active" -Headers $headers
```

3. **DynamoDB**: the adapter is verified in M6 against the actual service, on a temporary development table ([ARCHITECTURE.md §13.4](./ARCHITECTURE.md#134-dynamodb-verification-in-m6)). Docker, Java and DynamoDB Local are not needed for this project. If somebody has DynamoDB Local anyway, the repository contract can run against it. The tests create tables with names of their own and delete only those. Without the variable the command fails instead of passing without a test. It has never been run.

```powershell
$env:DYNAMODB_LOCAL_ENDPOINT = 'http://127.0.0.1:8000'; npm run test:dynamodb-local
```

All routes and their contracts are in [ARCHITECTURE.md §6](./ARCHITECTURE.md#6-rest-api-contracts-apiv1).

---

## 8. Permanent Documentation Protocol

This protocol is a permanent requirement for all human developers and AI coding agents.

### Before Every Major Task
1. **Read** all four authoritative documents.
2. **Verify** that they match the repository state (`git status`, file tree).
3. **Use** them as the source of truth; do not deviate from defined schemas, IDs, contracts or module boundaries without updating the documents.

### After Every Completed Task
1. Update `PROJECT_CONTEXT.md` if functionality, setup, technologies or status changed.
2. Update `PROJECT_REQUIREMENTS.md` if requirements, acceptance criteria, scope or priorities changed.
3. Update `ARCHITECTURE.md` if design, models, schema, APIs, algorithms, infrastructure or decisions changed.
4. Append a dated entry to `DEVELOPMENT_LOG.md`: work done, files changed, commands executed, tests actually run with real results, known issues, next steps.
5. Cross-check all four documents for consistency (IDs, entity names, routes, statuses, priorities).
6. Use relative Markdown links only; no machine-specific paths.
7. Do not create additional authoritative documents.

### Debugging
Follow the debugging protocol in [ARCHITECTURE.md §13.1](./ARCHITECTURE.md#131-debugging-protocol): reproduce → isolate module → root cause → smallest safe fix → regression test → re-run relevant tests → broader tests when needed → update documentation.

### Git
Do not commit or push automatically; commit coherent, verified milestones only, with the user's approval.

### Truthfulness Rule
- If a document needs no change after a task, verify it and say so in `DEVELOPMENT_LOG.md`.
- **Never** invent test results, implementation status, deployment status or performance metrics.
