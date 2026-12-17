# Shaadi Seating Solver — Technical Architecture

> **Related Documents**: [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) | [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md) | [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md)
>
> **Last reviewed**: 2026-12-18 (M3 — Constraint Validator). Requirement IDs (`FR-*`, `HC-*`, `IV-*`, `SP-*`, `NFR-*`, `AC-*`, `DR-*`, `OD-*`) are defined in [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md).

---

## 1. System Architecture Overview

Shaadi Seating Solver is a **modular monorepo** written in **JavaScript (ES Modules + JSDoc)**. The computational core (domain, validator, optimizer) is pure JavaScript with no dependency on React or AWS, so it runs identically in unit tests, in AWS Lambda and (validator only) in the browser.

```mermaid
flowchart TB
    User["Planner / Host (Browser)"]
    Amplify["AWS Amplify Hosting<br/>apps/web (React + Vite + Tailwind)"]
    Cognito["Amazon Cognito User Pool"]
    APIGW["Amazon API Gateway HTTP API<br/>JWT authorizer"]
    ApiFn["ApiFunction (Lambda)<br/>packages/backend HTTP router"]

    subgraph SFN["AWS Step Functions — OptimizationWorkflow (Standard)"]
        S1["LoadAndCheckFeasibility"]
        C1{"check outcome"}
        S2["OptimizeAndStagePlan"]
        C2{"solve outcome"}
        S3["VerifyStagedPlan"]
        S4["FinalizeJob"]
        SF["MarkJobFailed (Catch)"]
    end

    DDB[("Amazon DynamoDB<br/>single table + 1 GSI")]
    CW["Amazon CloudWatch Logs"]

    User --> Amplify
    User --> Cognito
    Amplify -->|"HTTPS + Bearer JWT"| APIGW --> ApiFn
    ApiFn --> DDB
    ApiFn -->|"StartExecution {jobId, eventId}"| S1
    S1 --> C1
    C1 -->|"FEASIBLE"| S2
    C1 -->|"INFEASIBLE / INVALID_INPUT"| S4
    S2 --> C2
    C2 -->|"STAGED"| S3 --> S4
    C2 -->|"NO_SOLUTION_FOUND / INFEASIBLE"| S4
    S1 & S2 & S3 & S4 -.->|"Catch States.ALL"| SF
    S1 & S2 & S3 & S4 & SF --> DDB
    ApiFn & SFN --> CW
```

**Key principle**: Step Functions passes only identifiers and small outcome codes between states. Every task loads what it needs from DynamoDB and writes large results (assignments, reports) directly to DynamoDB (`ADR-008`).

---

## 2. Module Independence & Dependency Rules

| Module | Path | Responsibility | Allowed dependencies | Forbidden |
| :--- | :--- | :--- | :--- | :--- |
| **Domain** | `packages/domain` | Enums, entity factories, ID helpers, input validity rules `IV-01`..`IV-06`, canonicalization, deterministic sample-wedding generator. | none | React, DOM, Vite, `@aws-sdk/*`, any other workspace package |
| **Validator** | `packages/validator` | Feasibility checks `F1`–`F8`, `validatePlan` (`HC-01`..`HC-07`), scoring `SP-01`..`SP-05`, manual-adjustment checks. | `domain` | React, DOM, `@aws-sdk/*`, `optimizer`, `persistence`, `backend` |
| **Optimizer** | `packages/optimizer` | Seeded PRNG, solver state, constructive + repair, simulated annealing, seat assignment, incremental re-optimizer, explanations, `PlanDiff`. | `domain`, `validator` | React, DOM, `@aws-sdk/*`, `persistence`, `backend` |
| **Persistence** | `packages/persistence` | DynamoDB repositories implementing repository interfaces, key builders, batch writer, transactions. | `domain`, `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb` | React, `optimizer`, `backend`, API Gateway event types |
| **Backend** | `packages/backend` | Use-case services, HTTP router/handlers, Step Functions task handlers, auth helpers. | `domain`, `validator`, `optimizer`, `persistence`, `@aws-sdk/client-sfn`, `@aws-sdk/client-lambda` | React, DOM |
| **Frontend** | `apps/web` | React SPA, API client, dashboard, forms, import, CSV export. | `domain`, `validator`, React, Tailwind, `aws-amplify` (**`aws-amplify/auth` only**, for Cognito sign-in), icon library | `@aws-sdk/*` (direct), `persistence`, `backend`, `optimizer` |
| **Infrastructure** | `infra/` | SAM template, state machine definition, `amplify.yml`. | SAM / CloudFormation / ASL | application runtime code |

Boundaries are enforced with ESLint **flat config** (`eslint.config.js`) using per-directory `no-restricted-imports` rules, plus explicit `dependencies` (`"0.1.0"` workspace versions across `@shaadi/*` packages) in each workspace `package.json`.

### 2.1 Extension Points (avoiding rewrites)

- **Hard constraints** are registered in `validator/src/constraints/index.js` as objects `{ id, codes, description, checkPlan(ctx) → Violation[], checkMove(ctx, move) → Violation|null }`, where `move` is `{ guestId, toTableId, tableGuestIds, availableWheelchairSeats? }`. Adding a constraint means adding one module plus tests; the optimizer calls the registry, never constraint-specific code, for move legality.
- **Soft preferences** are registered in `validator/src/preferences/index.js` as `{ id, defaultWeights, isApplicable(ctx), score(ctx) → [0,1] }`. Incremental `delta(state, move)` methods depend on the optimizer's `state.js` and are deferred to M4. Normalization (requirements §3.1) needs no change when a preference is added.
- **Persistence is replaceable**: backend services depend on repository interfaces (JSDoc `@typedef` ports: `EventRepository`, `GuestRepository`, `PlanRepository`, …) injected at handler construction. An in-memory implementation backs service tests; DynamoDB is one adapter.
- **Physical seats**: seats are currently numbered `1..capacity` around a ring (adjacency = `seat ± 1 mod capacity`). A future `Table.seats[]` with coordinates can replace the ring adjacency function without changing assignments (`tableId`, `seatNumber`).

---

## 3. Monorepo & Planned Folder Structure

As of M3, root configuration, all workspace package manifests (`@shaadi/domain`, `@shaadi/validator`, `@shaadi/optimizer`, `@shaadi/persistence`, `@shaadi/backend`, `@shaadi/web`), `infra/` and `e2e/` placeholders, and the complete `packages/domain` and `packages/validator` implementations and test suites exist. Downstream packages (`optimizer`, `persistence`, `backend`, `apps/web`) contain placeholder `src/index.js` entrypoints to be filled in M4–M8.

```text
shaadi-seating-solver/
├── .gitignore
├── PROJECT_CONTEXT.md
├── PROJECT_REQUIREMENTS.md
├── ARCHITECTURE.md
├── DEVELOPMENT_LOG.md
├── package.json                    # npm workspaces root + shared scripts
├── eslint.config.js                # ESLint flat config incl. module-boundary rules
├── vitest.config.js                # Vitest projects config (domain + validator active in M3)
├── packages/
│   ├── domain/
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── index.js
│   │   │   ├── enums.js
│   │   │   ├── ids.js              # prefix_ULID + pure-JS SHA-256 import IDs
│   │   │   ├── canonicalize.js     # stable sort of entities for determinism
│   │   │   ├── inputValidity.js    # IV-01..IV-06
│   │   │   ├── utils.js            # capacity/demand summaries, grouping, ring adjacency
│   │   │   ├── models/             # index.js + weddingEvent, family, guest, relationship,
│   │   │   │                       # table, seatingPlan, seatAssignment, optimizationJob,
│   │   │   │                       # importJob, historyEntry
│   │   │   ├── sampleData/
│   │   │   │   └── wedding400.js   # generateSampleWedding({ seed }) — demo + benchmark fixture
│   │   │   └── errors.js
│   │   └── test/                   # enums, ids, models, inputValidity, canonicalize, utils,
│   │                               # wedding400 + fixtures/invalidAndInfeasible.js
│   ├── validator/                  # M3 complete
│   │   ├── package.json
│   │   ├── scripts/
│   │   │   └── measure-400.js      # 400-guest validator/scorer timing script
│   │   ├── src/
│   │   │   ├── index.js
│   │   │   ├── context.js          # buildValidationContext
│   │   │   ├── violations.js       # makeViolation, sortViolations, violationKey
│   │   │   ├── locks.js            # auditLockedAssignments
│   │   │   ├── feasibility.js      # F1–F8 + findGreedyConflictClique
│   │   │   ├── constraints/        # hc01..hc07 + registry (index.js)
│   │   │   ├── preferences/        # sp01..sp05 + normalize.js + registry (index.js)
│   │   │   ├── scorePlan.js
│   │   │   ├── validatePlan.js
│   │   │   └── validateAdjustment.js
│   │   └── test/
│   │       ├── helpers/builders.js
│   │       ├── unit/               # feasibility, constraints, preferences, validatePlan, validateAdjustment, performance
│   │       └── property/           # fast-check property + brute-force oracle tests
│   ├── optimizer/
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── index.js            # optimizeSeating(), reoptimizeSeating()
│   │   │   ├── prng.js             # Mulberry32
│   │   │   ├── state.js            # incremental solver state
│   │   │   ├── constructive.js     # Phase 1
│   │   │   ├── annealing.js        # Phase 2
│   │   │   ├── moves.js            # relocate, swap, family-block (P0); rotation (P2)
│   │   │   ├── seatAssigner.js     # Phase 3
│   │   │   ├── explainer.js        # Phase 4 explanations
│   │   │   ├── planDiff.js
│   │   │   └── reoptimizer.js
│   │   └── test/
│   │       ├── unit/
│   │       ├── property/
│   │       ├── determinism.test.js
│   │       └── benchmark/
│   │           └── wedding400.bench.js
│   ├── persistence/
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── index.js
│   │   │   ├── dynamoClient.js
│   │   │   ├── keys.js
│   │   │   ├── batchWriter.js      # 25-item chunks, UnprocessedItems retry, backoff + jitter
│   │   │   ├── transactions.js     # TransactWriteItems helpers (<= 100 actions guard)
│   │   │   └── repositories/
│   │   │       ├── eventRepository.js
│   │   │       ├── familyRepository.js
│   │   │       ├── guestRepository.js
│   │   │       ├── relationshipRepository.js
│   │   │       ├── tableRepository.js
│   │   │       ├── planRepository.js
│   │   │       ├── jobRepository.js
│   │   │       ├── importRepository.js
│   │   │       └── historyRepository.js
│   │   └── test/
│   │       ├── unit/               # aws-sdk-client-mock
│   │       └── integration/        # DynamoDB Local (optional, Docker)
│   └── backend/
│       ├── package.json
│       ├── src/
│       │   ├── index.js
│       │   ├── ports.js            # repository interface typedefs
│       │   ├── services/           # event, guest, table, relationship, import,
│       │   │                       # optimization, plan, history services
│       │   ├── handlers/
│       │   │   ├── http/
│       │   │   │   ├── router.js   # single ApiFunction entry point
│       │   │   │   └── routes/     # events, families, guests, relationships, tables,
│       │   │   │                   # imports, optimization, plans, history, health
│       │   │   ├── stepFunctions/
│       │   │   │   ├── loadAndCheckFeasibility.js
│       │   │   │   ├── optimizeAndStagePlan.js
│       │   │   │   ├── verifyStagedPlan.js
│       │   │   │   ├── finalizeJob.js
│       │   │   │   └── markJobFailed.js
│       │   │   └── async/
│       │   │       └── cleanupEvent.js   # P1
│       │   └── utils/              # auth, httpResponse, logger
│       └── test/
│           ├── unit/
│           └── integration/
├── apps/
│   └── web/
│       ├── package.json
│       ├── index.html
│       ├── vite.config.js
│       ├── src/
│       │   ├── main.jsx
│       │   ├── App.jsx
│       │   ├── api/                # fetch client (JSDoc-typed)
│       │   ├── auth/               # aws-amplify/auth wrapper
│       │   ├── hooks/              # job polling, filters, local validation preview
│       │   ├── components/
│       │   │   ├── layout/
│       │   │   ├── floor/          # TableCard, SeatSlot, FloorGrid
│       │   │   ├── guests/         # GuestSidebar, GuestForm, ImportDialog, RsvpBadge
│       │   │   ├── relationships/
│       │   │   ├── optimization/   # OptimizePanel, FeasibilityBanner, PlanDiffSummary
│       │   │   ├── history/        # P1
│       │   │   └── export/         # P1 CSV
│       │   └── pages/              # Events, SeatingDashboard, GuestsAndFamilies,
│       │                           # TablesAndZones, History (P1)
│       └── test/
├── e2e/                            # Playwright end-to-end tests
└── infra/
    ├── template.yaml               # AWS SAM: DynamoDB, Cognito, HTTP API, Lambdas, state machine
    ├── samconfig.toml
    ├── amplify.yml
    └── statemachine/
        └── optimization-workflow.asl.json
```

Tailwind is configured through the Vite plugin/CSS entry of the Tailwind version chosen at scaffolding time (M2/M7); no `tailwind.config.js` is mandated.

---

## 4. Domain Models & Enumerations (`packages/domain`)

### 4.1 Enumerations
- `RSVP_STATUS`: `CONFIRMED | PENDING | DECLINED`
- `TABLE_ZONE`: `WARM | NEUTRAL | DRAFT_PRONE`
- `TABLE_SHAPE`: `ROUND | RECTANGLE | HEAD`
- `SLOT_TYPE`: `WHEELCHAIR | STANDARD` (derived: `seatNumber <= wheelchairSlots ⇒ WHEELCHAIR`)
- `RELATION_TYPE`: `CONFLICT | FRIEND`
- `FRIEND_PRIORITY`: `1 = NORMAL | 2 = HIGH | 3 = VERY_HIGH` (all soft)
- `OPTIMIZATION_MODE`: `FULL | INCREMENTAL`
- `JOB_STATUS`: `QUEUED | VALIDATING | RUNNING | VERIFYING | SUCCEEDED | INVALID_INPUT | INFEASIBLE | NO_SOLUTION_FOUND | FAILED`
- `PLAN_STATUS`: `STAGING | DRAFT | ACTIVE | ARCHIVED | ABANDONED`
- `TERMINATION_REASON`: `ITERATION_BUDGET | PLATEAU | SAFETY_TIMEOUT`
- `EVENT_STATUS`: `ACTIVE | DELETING`
- `IMPORT_STATUS`: `IN_PROGRESS | COMPLETED | PARTIAL_FAILURE`
- `HISTORY_ACTION`: `PLAN_GENERATED | PLAN_REOPTIMIZED | PLAN_ACTIVATED | MANUAL_MOVE | MANUAL_SWAP | SEAT_LOCK_TOGGLED | RSVP_UPDATED | DATA_IMPORTED`

### 4.2 Identifiers
- Format `<prefix>_<ULID>` (`evt_`, `fam_`, `gst_`, `rel_`, `tbl_`, `pln_`, `job_`, `imp_`, `his_`). ULIDs sort chronologically.
- **Imported entities** get deterministic IDs: `<prefix>_x` + first 25 base32 chars of `SHA-256(eventId | entityType | externalId)`, so the same row can never create two entities (`ADR-011`).
- **Relationship ID**: `rel_<guestIdA>__<guestIdB>` with `guestIdA < guestIdB` (double underscore separator; ULIDs contain none).
- **Plan created by a job**: `pln_<jobULID>` — deterministic per job so Step Functions retries overwrite the same items.

### 4.3 Entities (JSDoc specification)

```js
/** @typedef {Object} WeddingEvent
 * @property {string} id                 // evt_...
 * @property {string} ownerId            // Cognito sub
 * @property {string} name
 * @property {string} eventDate          // ISO date
 * @property {string} venueName
 * @property {number} defaultTableCapacity
 * @property {'ACTIVE'|'DELETING'} status
 * @property {string|null} activePlanId
 * @property {number} dataVersion        // ++ on every guest/family/table/relationship change (ADR-010)
 * @property {number} planCounter        // allocates SeatingPlan.planNumber
 * @property {Object} optimizerDefaults  // { weights, budget: { restarts, iterationsPerRestart, incrementalIterations }, seed }
 * @property {number} version            // optimistic lock for event metadata edits
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/** @typedef {Object} Family
 * @property {string} id                 // fam_...
 * @property {string} eventId
 * @property {string} name
 * @property {'BRIDE'|'GROOM'|'MUTUAL'|'OTHER'} side
 * @property {string} colorTag           // UI only; never the sole indicator (NFR-07)
 * @property {string|null} externalId
 * @property {number} version
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/** @typedef {Object} Guest
 * @property {string} id                 // gst_...
 * @property {string} eventId
 * @property {string} firstName
 * @property {string} lastName
 * @property {string|null} familyId
 * @property {'CONFIRMED'|'PENDING'|'DECLINED'} rsvpStatus
 * @property {boolean} requiresWheelchair
 * @property {boolean} requiresWarmSeating
 * @property {'WARM'|'NEUTRAL'|'DRAFT_PRONE'|null} preferredZone
 * @property {'NONE'|'VIP'|'HEAD_TABLE'} vipTier   // metadata only in MVP (OD-04)
 * @property {string} dietaryNotes
 * @property {string|null} externalId
 * @property {number} version
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/** @typedef {Object} Relationship      // one per unordered guest pair (IV-02)
 * @property {string} id                 // rel_<guestIdA>__<guestIdB>
 * @property {string} eventId
 * @property {string} guestIdA           // lexicographically smaller
 * @property {string} guestIdB
 * @property {'CONFLICT'|'FRIEND'} type
 * @property {1|2|3|null} priority       // FRIEND: 1|2|3; CONFLICT: null
 * @property {string} notes
 * @property {string} createdAt
 */

/** @typedef {Object} Table
 * @property {string} id                 // tbl_...
 * @property {string} eventId
 * @property {string} label
 * @property {number} capacity           // 1..30, includes wheelchairSlots
 * @property {number} wheelchairSlots    // seats 1..wheelchairSlots are WHEELCHAIR
 * @property {'WARM'|'NEUTRAL'|'DRAFT_PRONE'} zone
 * @property {'ROUND'|'RECTANGLE'|'HEAD'} shape
 * @property {number|null} positionX
 * @property {number|null} positionY
 * @property {string|null} externalId
 * @property {number} version
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/** @typedef {Object} SeatingPlan
 * @property {string} id                 // pln_...
 * @property {string} eventId
 * @property {number} planNumber
 * @property {'STAGING'|'DRAFT'|'ACTIVE'|'ARCHIVED'|'ABANDONED'} status
 * @property {'FULL'|'INCREMENTAL'} sourceMode
 * @property {string|null} parentPlanId  // baseline for INCREMENTAL
 * @property {string|null} jobId
 * @property {number} inputDataVersion   // event.dataVersion read before loading the snapshot
 * @property {Object} inputCounts        // { guests, confirmed, tables, relationships }
 * @property {number} expectedAssignmentCount
 * @property {string} optimizerVersion   // semver of packages/optimizer
 * @property {Object} solverRun          // { seed, budget, iterations, terminationReason, computeMs, deterministic }
 * @property {Object} scoreBreakdown     // { total, components: { SP-01: s|null, ... }, weights }
 * @property {Object} validationSummary  // { isValid, violationCount, confirmedCount, seatedCount, validatedAtDataVersion }
 * @property {Object|null} diffSummary   // { added, removed, moved, reseated, unchanged, unlockedDueToInvalidity, churnRate }
 * @property {number} version            // incremented by every manual adjustment (P1)
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/** @typedef {Object} SeatAssignment
 * @property {string} planId
 * @property {string} eventId
 * @property {string} guestId
 * @property {string} tableId
 * @property {number} seatNumber         // 1..table.capacity
 * @property {'WHEELCHAIR'|'STANDARD'} slotType  // must match seatNumber (HC-07)
 * @property {boolean} isLocked          // only set via FR-11 (P1); default false
 * @property {Array<{code: string, message: string}>} explanations  // FR-13 (P1); [] allowed in MVP
 * @property {string} updatedAt
 */

/** @typedef {Object} OptimizationJob
 * @property {string} id                 // job_...
 * @property {string} eventId
 * @property {string} ownerId
 * @property {'FULL'|'INCREMENTAL'} mode
 * @property {string|null} baselinePlanId
 * @property {Object} options            // { seed, weights, budget, preserveLocked, activateOnSuccess }
 * @property {string} status             // JOB_STATUS
 * @property {Object|null} feasibilityReport  // capped at 64 KB (lists truncated with totals)
 * @property {Object|null} diagnostics   // NO_SOLUTION_FOUND details, capped at 64 KB
 * @property {string|null} resultPlanId
 * @property {string|null} errorCode
 * @property {string|null} errorMessage
 * @property {string|null} executionArn
 * @property {Object} timings            // { queuedAt, startedAt, finishedAt, computeMs }
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/** @typedef {Object} ImportJob
 * @property {string} id                 // imp_... (client-supplied ULID for idempotent retries)
 * @property {string} eventId
 * @property {'IN_PROGRESS'|'COMPLETED'|'PARTIAL_FAILURE'} status
 * @property {Object} counts             // { requested, created, skippedExisting, failed } per entity type
 * @property {Array<{entityType: string, externalId: string, reason: string}>} failures  // capped
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/** @typedef {Object} HistoryEntry       // immutable (P1)
 * @property {string} id                 // his_<ULID>
 * @property {string} eventId
 * @property {string|null} planId
 * @property {string} actorId            // Cognito sub or "SYSTEM_OPTIMIZER"
 * @property {string} action             // HISTORY_ACTION
 * @property {string} summary
 * @property {Object} details            // capped at 32 KB
 * @property {string} createdAt
 */
```

---

## 5. Amazon DynamoDB Single-Table Schema

- **Table**: `shaadi-seating-<stage>`; **billing** on-demand (`PAY_PER_REQUEST`); **PITR** enabled; default encryption at rest.
- **Keys**: `PK` (S), `SK` (S). **One GSI**: `GSI1` (`GSI1PK`, `GSI1SK`) for listing an owner's events.

### 5.1 Entity Keys

| Entity | `PK` | `SK` | `GSI1PK` | `GSI1SK` |
| :--- | :--- | :--- | :--- | :--- |
| WeddingEvent | `EVENT#<eventId>` | `METADATA` | `OWNER#<ownerId>` (removed when `DELETING`) | `EVENT#<createdAt>#<eventId>` |
| Family | `EVENT#<eventId>` | `FAMILY#<familyId>` | — | — |
| Guest | `EVENT#<eventId>` | `GUEST#<guestId>` | — | — |
| Relationship | `EVENT#<eventId>` | `REL#<guestIdA>#<guestIdB>` | — | — |
| Table | `EVENT#<eventId>` | `TABLE#<tableId>` | — | — |
| SeatingPlan | `EVENT#<eventId>` | `PLAN#<planId>` | — | — |
| SeatAssignment | `PLAN#<planId>` | `ASSIGN#<guestId>` | — | — |
| OptimizationJob | `EVENT#<eventId>` | `JOB#<jobId>` | — | — |
| ImportJob | `EVENT#<eventId>` | `IMPORT#<importId>` | — | — |
| HistoryEntry | `EVENT#<eventId>` | `HISTORY#<historyId>` | — | — |

**Changes from the Task 1 design** (`ADR-002` revised): the second GSI and the guest/plan/job GSI keys were removed. Every per-event access pattern is a base-table `GetItem`/`Query` within one partition (≤ ~2 000 small items), which supports **strongly consistent reads**; GSIs only support eventually consistent reads (verified, AWS docs). Guest filtering by RSVP/family and assignment-by-table grouping are done in memory after one query. Job SK changed from `JOB#<createdAt>#<jobId>` to `JOB#<jobId>` so polling is a strongly consistent `GetItem` (job ULIDs still sort chronologically).

### 5.2 Access Patterns

| # | Pattern | Operation | Consistency |
| :--- | :--- | :--- | :--- |
| 1 | List my events | `Query GSI1 GSI1PK = OWNER#<sub>` | Eventually consistent (acceptable: UI navigates to a newly created event by ID) |
| 2 | Get event | `GetItem EVENT#id / METADATA` | Strong |
| 3 | Load seating snapshot | `GetItem` event (read `dataVersion` **first**), then 4 parallel `Query` on `PK = EVENT#id` with `SK begins_with` `FAMILY#`, `GUEST#`, `REL#`, `TABLE#` (paginate on `LastEvaluatedKey`) | Strong |
| 4 | List plans / jobs / imports / history | `Query` with `SK begins_with PLAN#` / `JOB#` / `IMPORT#` / `HISTORY#` (history: `ScanIndexForward=false`, `Limit`) | Strong (plans/jobs), eventual acceptable for history |
| 5 | Poll job | `GetItem EVENT#id / JOB#jobId` | **Strong** |
| 6 | Load plan assignments | `Query PK = PLAN#planId` | Strong |

Per-prefix queries (pattern 3) keep snapshot loading independent of how many plans, jobs and history entries accumulate in the event partition.

### 5.3 Optimistic Locking & Concurrency

- **Create**: `ConditionExpression: attribute_not_exists(PK)`.
- **Update**: `ConditionExpression: version = :expected`, `SET version = version + 1`. The Task 1 condition `attribute_not_exists(version) OR version = :expected` was removed because it allowed blind writes to items missing a version.
- `ConditionalCheckFailedException` / `TransactionCanceledException` with a `ConditionalCheckFailed` reason → `ConflictError` → HTTP `409 VERSION_CONFLICT` (response includes the current version).
- **Data version (`ADR-010`)**: every write that changes seating input (guest, family, table, relationship) runs in one `TransactWriteItems` together with `UPDATE EVENT METADATA SET dataVersion = dataVersion + 1` (condition `status = ACTIVE`). Plans record `inputDataVersion`; a plan is **stale** when `inputDataVersion < event.dataVersion`.
- **Snapshot consistency**: the loader reads `dataVersion` *before* querying entities. Any concurrent write bumps `dataVersion` after or atomically with its entity write, so a snapshot can only be labelled with an equal-or-older version — never newer — and is therefore never wrongly considered fresh.
- **Plan mutations** (`P1` manual adjustments) all condition on `plan.version`, serializing edits per plan; this is what protects `HC-07` seat uniqueness, since seats are not separate key items.

### 5.4 Transaction Catalogue

Verified limits: `TransactWriteItems` ≤ **100 actions**, ≤ **4 MB** aggregate, **no two actions on the same item**. All transactions below stay far under these limits.

| Operation | Actions | Max actions |
| :--- | :--- | :--- |
| Create/update/delete guest, family, table or relationship | entity write + event `dataVersion` update (+ `HistoryEntry` for RSVP changes, `P1`) | 3 |
| Batch RSVP (`FR-16`) | ≤ 50 guest updates (each `version`-conditioned) + event `dataVersion` update + history put | 52 |
| Activate plan | event update (`activePlanId`, condition `dataVersion = :validatedVersion AND activePlanId = :previous`) + new plan `DRAFT|ARCHIVED → ACTIVE` + previous plan `ACTIVE → ARCHIVED` + history put | 4 |
| Finalize job | job → terminal status + **either** `ConditionCheck` plan `status = DRAFT` (no activation) **or** the activation actions, whose plan update carries that same condition (a plan item is never targeted twice) + history | ≤ 5 |
| Manual move/swap (`P1`) | plan `version` update + 1–2 assignment updates + `ConditionCheck` event `dataVersion` + history put | 5 |
| Create job | job put + (none other) — single `PutItem` | 1 |

`transactions.js` asserts the action count (`<= 100`) and the no-duplicate-item rule before calling DynamoDB.

### 5.5 Staged Plan Persistence & Activation (`ADR-008`)

A plan has ~400 assignment items, which cannot be written in one transaction. Plans are therefore written in stages, and only a verified, complete plan can be activated:

1. **Stage header** (`OptimizeAndStagePlan`): `PutItem` plan `status = STAGING`, `expectedAssignmentCount = N`, `inputDataVersion`, `jobId`. Condition: `attribute_not_exists(PK) OR status = STAGING` (idempotent on retry).
2. **Write assignments**: `BatchWriteItem` into `PK = PLAN#planId` in chunks of 25 with the batch-writer retry policy (§5.6). Items are deterministic (`ASSIGN#guestId`), so retries overwrite rather than duplicate.
3. **Verify** (`VerifyStagedPlan`): strongly consistent `Query PLAN#planId`; require exactly `N` items; reload the current snapshot; run `validatePlan`. On success: `UpdateItem status STAGING → DRAFT` (condition `status = STAGING`), set `validationSummary.validatedAtDataVersion`. On failure: `status → ABANDONED`.
4. **Activate** (job finalization with `activateOnSuccess`, or `POST /plans/{planId}/activate`): allowed only from `DRAFT` or `ARCHIVED`. The service reloads the current snapshot and plan, runs `validatePlan`, then executes the 4-action activation transaction (§5.4), conditioned on the `dataVersion` it validated against and on the expected previous `activePlanId`.

`STAGING` and `ABANDONED` plans are never returned with assignments, never activatable (`409 PLAN_NOT_ACTIVATABLE`) and never shown as current. Abandoned plans remain until event deletion; automated garbage collection is `P2`.

### 5.6 Batch Writer Policy (`batchWriter.js`)

Verified `BatchWriteItem` facts: ≤ **25** put/delete requests and ≤ **16 MB** per call; individual puts/deletes are atomic but **the batch as a whole is not**; failed requests are returned in `UnprocessedItems`; conditions are **not** supported; the same item cannot be put and deleted in one call; AWS recommends exponential backoff.

- Chunk into ≤ 25 requests; reject duplicate keys within a chunk.
- Resend only `UnprocessedItems`, with exponential backoff and full jitter: base 50 ms, factor 2, cap 2 s, max 8 attempts per chunk.
- Throttling errors raised by the SDK are retried by the SDK's standard retry strategy; the writer's own retries cover `UnprocessedItems`.
- After the final attempt, return `{ written, failedKeys }` — never throw away the failure list. Callers decide: plan staging throws (Step Functions retries the idempotent task); import records failures.
- Because there are no conditions, batch writes are used only where overwriting is safe: deterministic plan-assignment items, create-only import items pre-filtered against existing keys, and deletes during cleanup.

### 5.7 Bulk Import (BatchWriteItem)

`POST /api/v1/events/{eventId}/import` (body ≤ 1 MB; ≤ 500 guests, ≤ 200 families, ≤ 200 tables, ≤ 2 000 relationships per request; relationships reference guests by `externalId`):

1. **Validate** the whole document (`IV-01`..`IV-06`, referential integrity within the document and against existing data). Any validation error → `422` with row-level errors; nothing is written.
2. **Idempotency**: the client supplies `importId` (ULID). `PutItem IMPORT#importId` with `attribute_not_exists(PK)`; if it exists and is `COMPLETED`, return the stored summary (`200`). If `IN_PROGRESS`/`PARTIAL_FAILURE`, continue (resume).
3. **Duplicate prevention**: compute deterministic IDs from `externalId`; query existing keys for the event (snapshot query); entities that already exist are **skipped** (`skippedExisting`), never overwritten. Import is **create-only** (upsert is out of scope).
4. **Write** in dependency order (families → tables → guests → relationships) via the batch writer.
5. **Finish**: one transaction updates `IMPORT#importId` (`COMPLETED` or `PARTIAL_FAILURE` with capped `failures`) and bumps event `dataVersion` (+ history `DATA_IMPORTED`, `P1`).
6. **Response**: `200` with counts when fully successful, `207` with failures otherwise. **Recovery**: re-submitting the same `importId` (or the same rows under a new one) writes only the missing entities, because existing deterministic IDs are skipped.

Partially imported data is visible only as ordinary entities; because `dataVersion` changes at the end, any plan computed during an import is stale and is re-validated before activation (§5.3, §5.5).

### 5.8 Event Deletion (`P1`)

1. `DELETE /events/{eventId}` → transaction: set `status = DELETING`, remove `GSI1PK/GSI1SK` (the event disappears from listings immediately). Returns `202`.
2. The API invokes `CleanupEventFunction` **asynchronously** (Lambda async invocation retries failures automatically). It queries each plan partition and the event partition and deletes items via the batch writer, deleting `METADATA` last.
3. Cleanup is idempotent and resumable; a repeated `DELETE` on a `DELETING` event re-triggers it. All other routes return `404` for `DELETING` events; jobs and imports for them are rejected.

---

## 6. REST API Contracts (`/api/v1`)

All routes except `GET /api/v1/health` require `Authorization: Bearer <Cognito JWT>`; every event-scoped route verifies `event.ownerId === callerSub` (`403` otherwise) and `event.status = ACTIVE` (`404` otherwise).

### 6.1 Error Envelope
```json
{
  "error": {
    "code": "HARD_CONSTRAINT_VIOLATION",
    "message": "Manual move violates 1 hard constraint.",
    "details": [
      { "constraintId": "HC-02", "message": "gst_12 conflicts with gst_89 at Table 04.", "tableId": "tbl_04", "guestIds": ["gst_12", "gst_89"] }
    ],
    "requestId": "req_9f8a7b6c"
  }
}
```
Status codes: `200`, `201`, `202` (accepted async work), `204`, `207` (partial import), `400` (malformed request), `401`/`403`, `404`, `409` (`VERSION_CONFLICT`, `DUPLICATE`, `PLAN_NOT_ACTIVATABLE`, `SEAT_LOCKED`, `TABLE_IN_ACTIVE_PLAN`), `422` (`INPUT_INVALID`, `HARD_CONSTRAINT_VIOLATION`), `500`.

### 6.2 Endpoints

| Group | Method & path | Purpose | Priority |
| :--- | :--- | :--- | :--- |
| Health | `GET /health` | Liveness (no auth) | P0 |
| Events | `GET /events` | List my events | P0 |
| | `POST /events` | Create event | P0 |
| | `GET /events/{eventId}` | Event + counts + `activePlanId` + `dataVersion` | P0 |
| | `PATCH /events/{eventId}` | Update metadata (`version` required) | P0 |
| | `DELETE /events/{eventId}` | Mark `DELETING`, async cleanup → `202` | P1 |
| Families | `GET/POST /events/{eventId}/families`, `PATCH/DELETE /families/{familyId}` | CRUD (delete unlinks guests) | P0 |
| Guests | `GET /events/{eventId}/guests` | List (filtering done client- or service-side in memory) | P0 |
| | `POST /events/{eventId}/guests` | Create | P0 |
| | `PATCH /events/{eventId}/guests/{guestId}` | Update incl. RSVP (`version` required) | P0 |
| | `POST /events/{eventId}/guests/rsvp` | **Atomic batch RSVP** `{ updates: [{ guestId, rsvpStatus, version }] }`, ≤ 50 | P0 |
| | `DELETE /events/{eventId}/guests/{guestId}` | Delete guest + its relationships in one transaction (guest + event `dataVersion` + ≤ 97 relationships ≤ 100 actions; a guest with more relationships is rejected `422` until some are removed) | P0 |
| Relationships | `GET/POST /events/{eventId}/relationships`, `DELETE /relationships/{relationshipId}` | `POST` normalizes pair order; `409 DUPLICATE` if the pair already has a relationship | P0 |
| Tables | `GET/POST /events/{eventId}/tables`, `PATCH/DELETE /tables/{tableId}` | `DELETE` → `409 TABLE_IN_ACTIVE_PLAN` unless `?force=true` | P0 |
| Import | `POST /events/{eventId}/import` | JSON import (§5.7) → `200`/`207` | P0 |
| | `GET /events/{eventId}/imports/{importId}` | Import status | P0 |
| Optimization | `POST /events/{eventId}/feasibility` | Synchronous `checkFeasibility` report | P0 |
| | `POST /events/{eventId}/optimize` | Start `FULL` job: `{ seed?, weights?, budget?, preserveLocked?, activateOnSuccess? }` → `202 { job }` | P0 |
| | `POST /events/{eventId}/reoptimize` | Start job: `{ mode: 'INCREMENTAL'|'FULL', baselinePlanId?, ... }` (baseline defaults to `activePlanId`) → `202` | P0 |
| | `GET /events/{eventId}/jobs/{jobId}` | Poll (strongly consistent) | P0 |
| Plans | `GET /events/{eventId}/plans` | List plans (metadata, incl. `isStale`) | P0 |
| | `GET /events/{eventId}/plans/{planId}` | Plan + assignments (only `DRAFT`/`ACTIVE`/`ARCHIVED`) | P0 |
| | `POST /events/{eventId}/plans/{planId}/activate` | Re-validate + activate (§5.5) | P0 |
| | `POST /events/{eventId}/plans/{planId}/validate` | Validate against current data (drift detection) | P0 |
| | `POST /events/{eventId}/plans/{planId}/adjustments` | `{ type: 'MOVE'|'SWAP'|'TOGGLE_LOCK', ..., planVersion }` | P1 |
| History | `GET /events/{eventId}/history?limit=&cursor=` | Paginated audit log | P1 |

Server-side bounds: `budget` values are clamped to server maxima; clients cannot set the safety timeout. All routes are designed for p95 latency `< 3 s`; nothing runs the optimizer synchronously.

---

## 7. Constraint Validation (`packages/validator`)

### 7.1 `checkFeasibility` — Sound Necessary Conditions

Runs on the canonical snapshot after `IV-*` validation. Locked assignments (re-optimization) are pre-placed first and their seats removed from the capacities below; a locked non-wheelchair guest in a wheelchair seat reduces that table's available wheelchair seats. Notation over **confirmed, not-yet-placed** guests: `W` = wheelchair, `H` = warm-required, `WH` = both, `W\WH` = wheelchair only. `cap(X)`, `wc(X)` = available seats / wheelchair seats over table set `X`; `Warm`, `NonWarm` = table sets by zone.

| Check | Condition (violation ⇒ **proven** `INFEASIBLE`) |
| :--- | :--- |
| `F1` Total seats | `confirmed ≤ cap(all)` |
| `F2` Wheelchair seats | `|W| ≤ wc(all)` |
| `F3` Warm seats | `|H| ≤ cap(Warm)` |
| `F4` Warm wheelchair seats | `|WH| ≤ wc(Warm)` |
| `F5` Warm seats incl. wheelchair overflow | `|H| + max(0, |W\WH| − wc(NonWarm)) ≤ cap(Warm)` — wheelchair-only guests who cannot fit in non-warm wheelchair seats must use warm wheelchair seats, consuming warm capacity. This replaces the vague Task 1 "wheelchair-to-warm isolation" rule. |
| `F6` Conflict clique | A clique of mutually conflicting confirmed guests found by a deterministic greedy search has size `> number of tables`. |
| `F7` Warm conflict clique | A clique within `H` has size `> |Warm tables|`. |
| `F8` Wheelchair conflict clique | A clique within `W` has size `> number of tables with wc ≥ 1`. |

`F1`–`F5` are intended to be **exact** for the capacity/zone/wheelchair counting sub-problem when there are no conflicts or locks (within a zone class, any count-feasible distribution can be realised table by table). This claim must be confirmed by property tests against a brute-force solver on small instances (§13) before being relied on in documentation for users. `F6`–`F8` are sound (a found clique is a real proof) but incomplete (not finding one proves nothing).

**Warnings** (non-blocking): `PENDING_DEMAND_EXCEEDS_SPARE` (emitted per category `SEATS`, `WARM_SEATS`, `WHEELCHAIR_SEATS` when spare ≥ 0 and pending demand exceeds spare), `HIGH_CONFLICT_DEGREE` (confirmed guests with confirmed-conflict degree ≥ `tables.length`), `WARM_PREFERENCE_DEMAND_EXCEEDS_SUPPLY`, `NO_CONFIRMED_GUESTS`.

If `IV-*` validation fails, returns `{ outcome: 'INVALID_INPUT', feasible: false, inputErrors, checks: [], blockers: [], warnings: [], stats: null }`. Otherwise returns `{ outcome: 'FEASIBLE'|'INFEASIBLE', feasible, inputErrors: [], checks: [{ check, status: 'PASSED'|'FAILED', required, available, deficit, message, guestIds?, largestCliqueSize? }], blockers: [{ check, required, available, deficit, guestIds? }], warnings, stats }`.

### 7.2 `validatePlan({ snapshot, assignments, mode?, weights?, baselineAssignments? })`

Builds a canonical `ValidationContext` (callers pass an IV-valid snapshot) and runs every registered hard constraint (`HC-01`..`HC-07`) in `O(G + T + C + A)` with hash maps, returning `{ isValid, violations[], violationCounts, scoreBreakdown }`. Each violation is `{ constraintId, code, message, guestIds[], tableId, seatNumber }` sorted deterministically. It is the single source of truth used by the optimizer postcondition, `VerifyStagedPlan`, plan activation, `/validate` and manual adjustments.

### 7.3 `validateAdjustment({ snapshot, assignments, adjustment, mode?, weights?, baselineAssignments? })` (`P1`)

Accepts `MOVE` (`{ type: 'MOVE', guestId, toTableId, toSeatNumber }`), `SWAP` (`{ type: 'SWAP', guestIdA, guestIdB }`), or `TOGGLE_LOCK` (`{ type: 'TOGGLE_LOCK', guestId, isLocked? }`). Checks lock and input errors (`UNKNOWN_ADJUSTMENT_TYPE`, `MISSING_FIELD`, `GUEST_NOT_ASSIGNED`, `GUEST_ASSIGNMENT_AMBIGUOUS`, `GUEST_LOCKED`, `SEAT_LOCKED`, `SAME_GUEST`), applies the change to a canonical copy, and runs full `validatePlan` before/after (measured at `1.699 ms` median on 400 guests, making table-local incremental validation unnecessary). Returns `{ isValid, errors, violations, introducedViolations, assignments, affectedTableIds, scoreBreakdown }`.

---

## 8. Seating Optimization (`packages/optimizer`)

### 8.1 Guarantees and Non-Guarantees
- **Valid output**: any plan returned has passed `validatePlan` (all `HC-01`..`HC-07`) as a postcondition; otherwise the optimizer throws `InternalInvariantError` and nothing is persisted.
- **No optimality claim**: results are heuristic — valid and potentially suboptimal.
- **Outcome classification**: `INVALID_INPUT`, `INFEASIBLE` (proven), `NO_SOLUTION_FOUND` (budget exhausted without proof), `SUCCEEDED` (valid, heuristic) — see requirements §4.
- **Pure**: no I/O, no `Date.now()`/`Math.random()` in decision logic; only the safety timeout reads a clock (injected `now()` function).

### 8.2 Determinism and Budgets (`ADR-009`)
- **Canonicalization**: input entities are sorted by ID before solving, so input order cannot affect results. Iteration over guests/tables uses these sorted arrays (never object-key or hash-iteration order that depends on insertion).
- **PRNG**: Mulberry32 seeded from `seed`; each restart `r` uses `seed + r * 0x9E3779B9 (mod 2^32)`.
- **Budget** (deterministic): `restarts` × `iterationsPerRestart`; early stop on **plateau** = `plateauIterations` consecutive iterations without best-score improvement (counted, not timed). Initial defaults per `OD-01`.
- **Safety timeout** (non-deterministic backstop): `safetyTimeoutMs` (FULL `60000`, INCREMENTAL `20000`) checked every 1 024 iterations. If it fires, the best valid state so far is returned with `terminationReason = SAFETY_TIMEOUT` and `solverRun.deterministic = false`. Calibrated budgets should make this rare.
- **Scope of determinism**: same canonical input, seed, budget options, `optimizerVersion` and Node.js major version. Floating-point `Math.exp` may differ across engines; acceptance tests run on one runtime.

### 8.3 Phase 1 — Constructive Initialization (Most-Constrained-First)
1. Pre-place valid locked assignments; compute per-table remaining seats and remaining wheelchair seats.
2. Order unplaced confirmed guests: (1) wheelchair + warm, (2) wheelchair, (3) warm, (4) by descending conflict degree, (5) family blocks by descending size, (6) remaining guests; ties broken by ID.
3. For each guest (or family sub-block that fits a table), choose among **hard-feasible** tables the one with the best greedy soft delta; tie-break by table ID.
4. **Bounded repair** when a guest has no feasible table: try (a) evicting one unconstrained, unlocked guest from a table that would become feasible and relocating it elsewhere, then (b) a two-step chain. Budget: `maxRepairSteps` (default 2 000).
5. If any guest remains unplaced: return `NO_SOLUTION_FOUND` with the unplaced guests and blocking constraints — **not** `INFEASIBLE` (only `checkFeasibility` proofs produce `INFEASIBLE`).

### 8.4 Phase 2 — Simulated Annealing over the Feasible Space
- **State** (`state.js`): per-table guest lists, counts, wheelchair counts, available wheelchair seats (after locks), family counts per table, and conflict/friend adjacency lists — enabling `O(1)` legality checks and `O(degree)` score deltas.
- **Move operators (P0)**, sampled with the seeded PRNG:
  1. **Relocate** (≈ 45%): move one unlocked guest to another table with a free seat.
  2. **Swap** (≈ 40%): swap two unlocked guests at different tables.
  3. **Family-block move** (≈ 15%): move/swap a family's sub-group at one table with an equal-size set of unlocked guests at another table.
  4. **3-way rotation** — `P2` stretch operator (disabled by default; enabled via options when implemented).
- **Invariant preservation**: every move is checked through the constraint registry's `checkMove` for `HC-01` (capacity), `HC-02` (conflicts), `HC-03` (wheelchair users ≤ available wheelchair seats at the table) and `HC-04` (warm zone) for **every** guest it touches, and it never moves a locked guest. `HC-05`/`HC-06` are preserved by construction (moves permute confirmed guests only; no guest is added or removed), and `HC-07` is guaranteed by Phase 3 (table-level counts within capacity and wheelchair limits always admit a valid seat numbering). The final `validatePlan` postcondition re-checks all seven.
- **Acceptance**: maximize score; improving moves are always accepted; worsening moves are accepted with probability `exp(Δ/T)`; `T` cools geometrically from `T0` (calibrated deterministically from a seeded sample of move deltas) to `Tmin`. The best state across restarts is kept.

### 8.5 Phase 3 — Seat Assignment (`seatAssigner.js`)
Per table: keep locked guests on their seats; place wheelchair users on free seats `1..wheelchairSlots`; order remaining guests by family, then friend links, so family members are consecutive around the ring (best-effort adjacency, `FR-07`); fill `STANDARD` seats first, then any leftover wheelchair seats. `slotType` is derived from `seatNumber`.

### 8.6 Phase 4 — Explanations & Diff (`explainer.js`, `planDiff.js`)
Explanation tags (`P1` display): `WARM_ZONE_REQUIRED`, `WHEELCHAIR_SEAT_ASSIGNED`, `FAMILY_COHESION`, `FRIEND_GROUP`, `PREFERRED_ZONE_MATCH`, `LOCKED_BY_PLANNER`, `PRESERVED_FROM_PREVIOUS_PLAN`. `PlanDiff`: `added`, `removed`, `moved` (table changed), `reseated` (same table, new seat), `unchanged`, `unlockedDueToInvalidity`, and `churnRate = moved / |guests confirmed in both plans|`.

### 8.7 Scoring
Implements requirements §3 exactly: per-component scores in `[0,1]`, applicability, normalization by applicable weight sum. Each preference module provides an incremental `delta` used by Phase 2 and a full `score` used for verification; tests assert that accumulated deltas equal a full recomputation.

### 8.8 Suitability for ~400 Guests / 45–50 Tables (analysis, unmeasured)
- Each iteration costs `O(degree + family-block size)`; with ~400 guests and ~100 relationships this is tens of operations, so ~450 000 iterations are expected to complete within a few seconds on one vCPU. **This is an estimate; the M4 benchmark must measure it.**
- Memory use is small (< 50 MB expected); the 1 769 MB Lambda setting is chosen for CPU, not memory (§11.1).
- **Known failure/weak cases**: (1) dense conflict graphs where greedy clique search misses the proof → `NO_SOLUTION_FOUND`; (2) warm capacity exactly equal to warm demand with many conflicts among warm guests — repair may need more steps; (3) very large families plus tight tables — family-block moves help but may plateau; (4) `SAFETY_TIMEOUT` on slow hardware breaks determinism (reported, not hidden).

---

## 9. RSVP Re-Optimization (`reoptimizer.js`)

### Mode A — `INCREMENTAL` (default)
1. **Baseline**: `baselinePlanId` (default `event.activePlanId`; must be `ACTIVE`, `DRAFT` or `ARCHIVED`) and the current snapshot.
2. **Prune**: remove assignments of guests now `PENDING`/`DECLINED` or deleted (`HC-06`).
3. **Audit**: any remaining assignment that now violates `HC-01`..`HC-04` or `HC-07` (e.g., guest now needs warm seating, table shrunk, new conflict) is removed and its guest queued; if it was locked it is unlocked and recorded in `unlockedDueToInvalidity` with a warning.
4. **Pin** remaining valid locked assignments (`preserveLocked`, default true).
5. **Place** queued and newly confirmed guests: direct placement into free hard-feasible seats maximizing family/friend affinity → bounded repair (relocate unlocked guests to free a needed wheelchair/warm seat) → short annealing pass with `INCREMENTAL` weights (`SP-05` = 30) and `incrementalIterations` budget.
6. **Classify**: proven `INFEASIBLE` (pre-check with locks), `NO_SOLUTION_FOUND`, or `SUCCEEDED` — identical to `FULL`.
7. **Diff** against the baseline.

### Mode B — `FULL`
Runs the full pipeline from scratch (honouring valid locks when `preserveLocked = true`) and still computes `PlanDiff` against the baseline for visibility.

---

## 10. Key Data Flows

### 10.1 Optimization Job (Step Functions)

```mermaid
sequenceDiagram
    actor Planner
    participant Web as React app
    participant API as ApiFunction
    participant SFN as Step Functions
    participant L1 as LoadAndCheckFeasibility
    participant L2 as OptimizeAndStagePlan
    participant L3 as VerifyStagedPlan
    participant L4 as FinalizeJob
    participant DDB as DynamoDB

    Planner->>Web: Optimize / Re-optimize
    Web->>API: POST /optimize or /reoptimize
    API->>DDB: PutItem job (QUEUED, options)
    API->>SFN: StartExecution(name=jobId, input={jobId,eventId})
    API-->>Web: 202 {job}
    loop every 1.5 s until terminal
        Web->>API: GET /jobs/{jobId}
        API->>DDB: GetItem (strongly consistent)
    end
    SFN->>L1: {jobId,eventId}
    L1->>DDB: job→VALIDATING; read dataVersion; load snapshot; IV + F1–F8; store report on job
    L1-->>SFN: {check, inputDataVersion}
    alt check = FEASIBLE
        SFN->>L2: {jobId,eventId,inputDataVersion}
        L2->>DDB: job→RUNNING; reload snapshot (+baseline); solve; postcondition validatePlan
        L2->>DDB: Put plan STAGING; BatchWrite assignments (25/chunk)
        L2-->>SFN: {solve:'STAGED', planId, assignmentCount}
        SFN->>L3: {jobId,eventId,planId}
        L3->>DDB: job→VERIFYING; consistent Query count; reload snapshot; validatePlan; plan→DRAFT (or ABANDONED)
        L3-->>SFN: {verify:'VERIFIED'|'INPUT_CHANGED'|'INVALID'}
    end
    SFN->>L4: {jobId, eventId, outcome fields}
    L4->>DDB: Transaction: job terminal status (+ optional activation + history)
```

### 10.2 Batch RSVP + Incremental Re-Optimization
1. `POST /guests/rsvp` with a family's 4 guests → one transaction (4 guest updates + `dataVersion` bump + history) → active plan becomes stale.
2. Dashboard shows "Plan out of date — 4 newly confirmed guests unseated" (from `/validate`).
3. `POST /reoptimize { mode: 'INCREMENTAL' }` → job → `DRAFT` plan with `diffSummary`.
4. Planner reviews the diff summary and activates (`POST /plans/{planId}/activate`).

### 10.3 Manual Adjustment (`P1`)
Client preview via `validateAdjustment` → `POST /adjustments { ..., planVersion }` → service loads snapshot + assignments (strong), applies, runs `validatePlan` → `422` on violation, otherwise the 5-action transaction (§5.4) → `200 { updatedAssignments, scoreBreakdown, planVersion }`; `409` on version mismatch.

---

## 11. AWS Infrastructure Architecture (`infra/`)

### 11.1 Compute and Services

| Resource | Configuration | Notes |
| :--- | :--- | :--- |
| **Lambda runtime** | `nodejs24.x`, `arm64`, ESM, bundled with esbuild (SAM `BuildMethod: esbuild`) | `nodejs24.x` verified as supported (deprecation listed as 2028-04-30). `nodejs26.x` is also available; staying on 24.x per project decision — revisit after the hackathon. |
| `ApiFunction` | 512 MB, timeout **20 s** | Single HTTP router. Kept well under the 30 s HTTP API integration limit. |
| `LoadAndCheckFeasibilityFunction` | 512 MB, 30 s | |
| `OptimizeAndStagePlanFunction` | **1 769 MB** (= 1 vCPU), timeout **120 s** | Solver is single-threaded, so more than 1 vCPU gives no benefit; 1 769 MB is the documented one-vCPU point. Covers 60 s safety timeout + staging writes. Adjust after benchmarking. |
| `VerifyStagedPlanFunction` | 1 024 MB, 60 s | |
| `FinalizeJobFunction`, `MarkJobFailedFunction` | 256 MB, 15 s | |
| `CleanupEventFunction` (`P1`) | 512 MB, 300 s, async invoke | |
| **API Gateway** | HTTP API, Cognito JWT authorizer, CORS for the Amplify domain + `http://localhost:5173` | |
| **Step Functions** | `OptimizationWorkflow`, **Standard** type | Execution name = `jobId` (duplicate starts fail with `ExecutionAlreadyExists` instead of running twice). |
| **DynamoDB** | §5 | |
| **Cognito** | User Pool + public app client (no secret), email sign-in | |
| **Amplify Hosting** | Builds `apps/web` with `amplify.yml`; env vars `VITE_API_URL`, `VITE_USER_POOL_ID`, `VITE_USER_POOL_CLIENT_ID` from SAM outputs | Needs a hosted Git remote (`OD-06`). |
| **CloudWatch Logs** | 30-day retention, structured JSON | |

### 11.2 Verified AWS Service Limits & Design Margins

Verified against official AWS documentation on 2026-12-17/18 (see the Task 2 entry in [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md)).

| Limit (official) | Value | Our design |
| :--- | :--- | :--- |
| Lambda max timeout | 1 800 s (standard functions) | ≤ 120 s |
| Lambda memory | 128–10 240 MB; 1 769 MB ≈ 1 vCPU | 256–1 769 MB |
| Lambda sync payload | 6 MB request / 6 MB response | API responses < 1 MB (400-guest plan ≈ 0.2–0.4 MB est.) |
| Lambda package | 50 MB zipped (direct upload), 250 MB unzipped | esbuild bundles, expected < 5 MB |
| Step Functions state input/output | 256 KiB | < 8 KB per state (IDs + outcome codes only; `AC-11`) |
| DynamoDB `TransactWriteItems` | 100 actions, 4 MB, no duplicate item | ≤ 52 actions |
| DynamoDB `BatchWriteItem` | 25 requests, 16 MB, not atomic, no conditions | 25-item chunks + retries (§5.6) |
| DynamoDB item size | 400 KB | Job reports capped at 64 KB; history details at 32 KB |
| DynamoDB GSI reads | Eventually consistent only | GSI used only for event listing |
| HTTP API integration timeout | 30 s | Lambda timeout 20 s; p95 target < 3 s |
| HTTP API payload | 10 MB | Import body ≤ 1 MB |

### 11.3 Step Functions Workflow Design

- **State contracts** (everything else is in DynamoDB):
  - Execution input: `{ "jobId", "eventId" }` (mode and options are read from the job item).
  - `LoadAndCheckFeasibility` → `{ "check": "FEASIBLE"|"INFEASIBLE"|"INVALID_INPUT", "inputDataVersion" }`
  - `OptimizeAndStagePlan` → `{ "solve": "STAGED"|"NO_SOLUTION_FOUND"|"INFEASIBLE", "planId"?, "assignmentCount"? }`
  - `VerifyStagedPlan` → `{ "verify": "VERIFIED"|"INPUT_CHANGED"|"INVALID" }` — `VERIFIED`: complete and valid against current data (plan `DRAFT`, flagged stale if `dataVersion` moved on); `INPUT_CHANGED`: data changed during the run and the plan is no longer valid; `INVALID`: incomplete or invalid although data did not change (an optimizer/persistence bug). The latter two set the plan `ABANDONED`.
  - Each task's result is merged with `ResultSelector`/`ResultPath` so only these fields (from `$.Payload`) are carried forward.
- **Retries**: every Lambda task retries `Lambda.ServiceException`, `Lambda.AWSLambdaException`, `Lambda.SdkClientException`, `Lambda.TooManyRequestsException` (interval 2 s, backoff 2.0, max 3 attempts). Handlers are **idempotent**: deterministic `planId`, conditional status transitions that accept "already in target state", deterministic assignment keys.
- **Failure handling**: `Catch States.ALL` on every task → `MarkJobFailed` (records `errorCode`, sets any `STAGING` plan to `ABANDONED`) → `Fail` state. `FinalizeJob` maps business outcomes: `INVALID_INPUT`, `INFEASIBLE`, `NO_SOLUTION_FOUND`, `SUCCEEDED`, or `FAILED` with `errorCode` `INPUT_CHANGED_DURING_RUN` / `VERIFICATION_FAILED`.
- **Start failures**: if `StartExecution` fails after the job item was written, the API marks the job `FAILED` (`WORKFLOW_START_FAILED`) and returns `500`.
- **Why Step Functions is meaningful here**: it orchestrates validation → branching on feasibility → compute → verification → finalization, isolates the heavy compute from the 30 s API path, provides per-step retries, and gives an auditable execution history per job (useful in the demo video).

### 11.4 IAM (least privilege)

DynamoDB transactions are authorized on their **underlying item actions** (verified): `PutItem`, `UpdateItem`, `DeleteItem`, and `ConditionCheckItem` for `ConditionCheck` actions; no separate "transact" permission is relied on.

| Principal | Permissions |
| :--- | :--- |
| `ApiFunction` | `dynamodb:GetItem, Query, PutItem, UpdateItem, DeleteItem, ConditionCheckItem, BatchWriteItem` on the table; `dynamodb:Query` on `GSI1`; `states:StartExecution` on `OptimizationWorkflow`; `lambda:InvokeFunction` on `CleanupEventFunction` (`P1`). |
| Workflow task functions | `GetItem, Query, PutItem, UpdateItem, ConditionCheckItem` (+ `BatchWriteItem` for `OptimizeAndStagePlan`) on the table only. |
| `CleanupEventFunction` | `Query, BatchWriteItem, DeleteItem, UpdateItem` on the table. |
| State machine role | `lambda:InvokeFunction` on the five workflow functions only; CloudWatch Logs delivery if execution logging is enabled. |

### 11.5 AWS Console vs. AWS CLI / SAM CLI Responsibilities

| Task | Where | Notes |
| :--- | :--- | :--- |
| Account setup, billing alarm / AWS Budget, enable region | **Console** | One-time, by the account owner. |
| CLI credentials (IAM Identity Center/SSO or IAM user) | **Console** + `aws configure sso` / `aws configure` | Never commit credentials. |
| Validate, build and deploy backend stack (DynamoDB, Cognito, HTTP API, Lambdas, state machine, log groups, IAM) | **SAM CLI**: `sam validate --lint`, `sam build`, `sam deploy --guided` (first time) then `sam deploy` | Infrastructure is never created by hand in the console. |
| Local handler testing | **SAM CLI**: `sam local invoke`, `sam local start-api` | Step Functions workflow is tested against a deployed dev stack. |
| Run/inspect a workflow execution | **AWS CLI** `aws stepfunctions start-execution` / `describe-execution`; **Console** for the visual execution graph | Console graph is useful for the demo video. |
| Logs | `sam logs --tail` or **Console** (CloudWatch) | |
| Create demo user | **AWS CLI** `aws cognito-idp admin-create-user` or app sign-up | |
| Amplify Hosting app + Git connection + env vars | **Console** (Amplify) | Needs a hosted Git remote and repository authorization. Build settings come from `infra/amplify.yml`. |
| Teardown | **SAM CLI** `sam delete`; Amplify app deleted in **Console** | |

---

## 12. Security Architecture

- **Authentication**: Cognito JWT verified by the HTTP API authorizer before Lambda runs.
- **Authorization**: `callerSub` from `requestContext.authorizer.jwt.claims.sub`; every event-scoped operation loads the event and checks `ownerId`.
- **Input validation**: request schemas, size limits (import ≤ 1 MB, batch RSVP ≤ 50), `IV-*` rules, budget clamping.
- **Least-privilege IAM** (§11.4); no wildcard resources except where a service requires it.
- **Data protection**: TLS in transit; DynamoDB encryption at rest; no secrets in the repo (Cognito pool/client IDs are public configuration). Guest names and dietary notes are personal data: logs contain IDs, never names or notes.

---

## 13. Testing & Debugging Strategy

> **Verification policy**: tests are reported as passing only after they have actually been executed against implemented code. As of M3, Layers 1–4 and validator parts of Layer 5 (`F1`–`F5` brute-force exactness, `F1`–`F8` soundness, `validatePlan` invariants, determinism, and score bounds) are implemented and passing (`15` files, `70` tests). Layer 5 items (a)/(d-optimizer)/(e) and Layers 6–14 remain planned for M4–M8.

Installed through M3: ESLint 10 (`eslint`, `@eslint/js`, `globals`), Vitest 5 (`vitest`), `fast-check` (`^5.0.1`). Planned for M5+: `aws-sdk-client-mock`, React Testing Library + jsdom, Playwright, optional DynamoDB Local (Docker).

| # | Layer | Tool | What is tested | Milestone |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Domain unit** | Vitest | Factories, `IV-01`..`IV-06`, ID helpers (deterministic import IDs), relationship normalization, canonicalization, sample-wedding generator determinism and statistics (400 confirmed, overlap guests, warm demand > supply). | M2 |
| 2 | **Hard-constraint verification** | Vitest | One failing and one passing fixture per `HC-01`..`HC-07` and per violation code; compound wheelchair+warm; locked non-wheelchair guest in wheelchair seat; `slotType` mismatch. | M3 |
| 3 | **Feasibility** | Vitest | `AC-02` cases (`F1`–`F5` with exact deficits), clique proofs `F6`–`F8`, warnings, locked-seat accounting. | M3 |
| 4 | **Soft-preference scoring** | Vitest | Hand-computed fixtures for each `SP-*`, applicability/normalization (score ∈ [0,100] for random weights), same-family friend edges excluded, `delta` vs full recompute equality. | M3 |
| 5 | **Property-based** | fast-check | (a) Any optimizer output on random small valid instances passes `validatePlan`; (b) `F1`–`F5` agree with a brute-force solver on tiny conflict-free instances (confirms the exactness claim, §7.1); (c) `INFEASIBLE` is only returned when brute force finds no solution; (d) scores always in [0,100]; (e) move operators preserve invariants. | M3–M4 |
| 6 | **Optimizer unit** | Vitest | PRNG sequence, constructive ordering, repair, each move operator, seat assigner (wheelchair seats, locked seats, family adjacency), explanations, `PlanDiff`. | M4 |
| 7 | **Determinism** | Vitest | Same seed → deep-equal output (in-process and in a child process); shuffled input → same output; different seeds → valid outputs; `SAFETY_TIMEOUT` sets `deterministic: false` (injected clock). | M4 |
| 8 | **400-guest benchmark** | Vitest bench / script | Sample wedding, `FULL` and `INCREMENTAL`: median and p95 compute time over ≥ 5 seeds, iterations, score, `terminationReason`; record Node version and machine. Results are logged in `DEVELOPMENT_LOG.md` only when actually run; compared against `NFR-01`/`NFR-02` targets; used to set `OD-01` budgets. Repeat on the deployed Lambda in M6. | M4, M6 |
| 9 | **Incremental RSVP** | Vitest | `AC-06` scenario; locked-invalid cases; newly confirmed wheelchair+warm guest requiring repair; surge above capacity → `INFEASIBLE`; churn metric correctness. | M4 |
| 10 | **DynamoDB repository** | Vitest + `aws-sdk-client-mock`; optional DynamoDB Local | Key builders; conditional expressions; `409` mapping; transaction builders (≤ 100 actions, no duplicate items); batch writer chunking, `UnprocessedItems` retry/backoff with fake timers, failure reporting; staged plan state machine (`STAGING → DRAFT → ACTIVE`, `ABANDONED` never activatable); import idempotency/resume. | M5 |
| 11 | **Backend integration** | Vitest (in-memory repositories + mocked SFN) | Route auth (`401`/`403`), ownership, validation errors (`400`/`422`), batch RSVP atomicity (`AC-07`), activation re-validation (`AC-09`), Step Functions task handlers: idempotent retries, outcome mapping, payload size `< 8 KB` (`AC-11`), mid-staging failure (`AC-08`). | M5 |
| 12 | **Frontend component** | Vitest + RTL | Table card occupancy/zone/wheelchair badges (icon + text), filters, feasibility banner per outcome status, job polling states, import dialog errors, diff summary; accessibility queries by role/label. | M7 |
| 13 | **AWS integration** | Script/Vitest against a deployed **dev** stack | `sam validate --lint`; authenticated CRUD; import sample wedding; run optimization end-to-end through Step Functions; verify terminal status, DynamoDB items, CloudWatch logs; deliberately infeasible event → `INFEASIBLE`; measure deployed timings. | M6 |
| 14 | **End-to-end** | Playwright | Sign in → create event → load sample wedding → optimize → dashboard shows 400 seated → confirm a late family → incremental re-optimize → activate → verify diff. This flow is also the demo-video script (`DR-03`). | M8 |

### 13.1 Debugging Protocol

1. **Reproduce** — capture the failing input (event snapshot export, seed, options, job ID / execution ARN, request ID) and reproduce locally; for optimizer issues, reproduce with the pure package and the same seed.
2. **Isolate the module** — use the module boundaries: `domain` (data), `validator` (rule), `optimizer` (search), `persistence` (storage), `backend` (orchestration), `infra` (permissions/config), `apps/web` (UI). Check Step Functions execution history and CloudWatch logs by `jobId`.
3. **Find the root cause** — explain *why* it fails (not only where); confirm with a minimal failing test.
4. **Smallest safe fix** — change only the responsible module; do not weaken hard constraints, validation or outcome classification to make a test pass.
5. **Regression test** — add the minimal failing case (fixed seed for optimizer issues) to the suite.
6. **Re-run relevant tests** — the affected package's tests.
7. **Run broader tests** when the fix touches shared code (`domain`, `validator`, persistence keys) or contracts: full workspace tests, determinism and benchmark suites.
8. **Update documentation** — record the issue, cause, fix and actual test results in `DEVELOPMENT_LOG.md`; update requirements/architecture if behaviour or contracts changed.

---

## 14. Architecture Decision Records

1. **ADR-001 — JavaScript (ESM) + JSDoc instead of TypeScript.** Project requirement; zero-transpile execution with JSDoc-based editor type checking.
2. **ADR-002 — DynamoDB single-table design with one GSI** *(revised 2026-12-18)*. All per-event access is within the event partition with strongly consistent reads; one GSI lists an owner's events. The second GSI and guest/plan/job GSI keys were removed to avoid eventually consistent reads and unnecessary write amplification.
3. **ADR-003 — API Gateway HTTP API.** Lower cost/latency than REST APIs and native JWT authorizers. Its 30 s integration limit is why no optimization runs synchronously.
4. **ADR-004 — Step Functions Standard workflow for optimization** *(revised)*. Validation, feasibility branching, compute, verification and finalization as separate idempotent tasks with retries and failure handling, decoupled from the 30 s API limit.
5. **ADR-005 — Constructive most-constrained-first + simulated annealing.** Pure-JS, dependency-free, deterministic under iteration budgets; avoids native MIP/CP solvers in Lambda. Trade-off: no optimality guarantee and possible `NO_SOLUTION_FOUND` on hard instances.
6. **ADR-006 — Non-wheelchair guests may use unused wheelchair seats.** Matches venue practice (removable chairs) and avoids wasted capacity; `HC-03` still reserves wheelchair seats for wheelchair users.
7. **ADR-007 — AWS SAM for IaC.** Concise serverless definitions, esbuild bundling, `sam local`.
8. **ADR-008 — Staged plan persistence; references-only workflow payloads** *(new)*. Plans are written as `STAGING`, verified complete and valid, then marked `DRAFT`; only `DRAFT`/`ARCHIVED` plans can be activated, via a conditional transaction. Large data never passes through Step Functions (256 KiB limit).
9. **ADR-009 — Iteration-based search budgets with a separate safety timeout** *(new)*. Deterministic results under identical inputs; the wall-clock safety timeout is a non-deterministic backstop whose use is recorded.
10. **ADR-010 — Event `dataVersion` for stale-plan detection** *(new)*. One monotonically increasing counter per event, bumped atomically with every seating-input change, recorded on each plan; activation re-validates and conditions on it.
11. **ADR-011 — Deterministic, create-only bulk import** *(new)*. IDs derived from `externalId` prevent duplicates despite non-atomic `BatchWriteItem`; existing entities are skipped; imports are resumable by `importId`.

---

## 15. Development Milestones

| Milestone | Scope | Key deliverables | Status |
| :--- | :--- | :--- | :--- |
| **M1** | Architecture & docs | Four authoritative documents; Task 2 independent review | **Completed** (review 2026-12-18) |
| **M2** | Monorepo scaffolding & domain | npm workspaces, `eslint.config.js` boundaries, `vitest.config.js` projects, `packages/domain` (enums, models, IDs, `IV-*`, canonicalization, utilities, `generateSampleWedding`) + tests | **Completed** (2026-12-18) |
| **M3** | Validator | `F1`–`F8`, `HC-01`..`HC-07` registry, `SP-01`..`SP-05` + normalization, `validatePlan`, `validateAdjustment` + unit/property tests | **Completed** (2026-12-18) |
| **M4** | Optimizer | PRNG, state, constructive + repair, annealing (relocate/swap/family-block), seat assigner, re-optimizer, diff, explanations + determinism tests + 400-guest benchmark | Not Started |
| **M5** | Persistence & backend | Repositories, batch writer, transactions, staged plans, import, services, HTTP router, Step Functions task handlers + tests | Not Started |
| **M6** | AWS infrastructure | `template.yaml`, ASL definition, Cognito, IAM, `amplify.yml`; dev deployment; AWS integration tests | Not Started |
| **M7** | Frontend | Auth, events, guests/families, tables/zones, import + sample wedding, dashboard, optimize/re-optimize, batch RSVP, activation, diff summary + component tests | Not Started |
| **M8** | Integration & submission | E2E test, P1 items as time allows, writeup (`DR-02`), demo video (`DR-03`), public repo (`DR-01`) | Not Started |

### 15.1 Hackathon Delivery Plan

The submission form closes at **midnight IST, 20 Dec 2026** (`OD-08`). The critical path is M2 → M3 → M4 (pure core, testable without AWS) in parallel with M6 scaffolding, then M5 → M7 → M8. If time runs short, cut in this order and never cut `P0`: `P2` items → event deletion → CSV import parsing → visual diff view → history → explanations UI → CSV export → manual adjustments/locking. The writeup and demo video (`DR-02`, `DR-03`) must be reserved time on the final day.
