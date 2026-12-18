# Shaadi Seating Solver — Technical Architecture

> **Related Documents**: [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) | [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md) | [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md)
>
> **Last reviewed**: 2026-12-18 (M4 finalization — `ADR-015`, validator audit). Requirement IDs (`FR-*`, `HC-*`, `IV-*`, `SP-*`, `NFR-*`, `AC-*`, `DR-*`, `OD-*`) are defined in [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md).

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
- **Soft preferences** are registered in `validator/src/preferences/index.js` as `{ id, defaultWeights, isApplicable(ctx), score(ctx) → [0,1] }`. Normalization (requirements §3.1) needs no change when a preference is added. *(M4 decision)* Incremental deltas are **not** registry `delta(state, move)` methods. They live in the optimizer's `state.js` as per-component accumulators that use the validator's arithmetic. The validator may not depend on optimizer state (§2), so this keeps the dependency direction intact and leaves `score(ctx)` as the single reference. Adding a preference therefore also needs one accumulator term in `optimizer/src/state.js`. The tests compare accumulated deltas against `scorePlan` (§8.7).
- **Persistence is replaceable**: backend services depend on repository interfaces (JSDoc `@typedef` ports: `EventRepository`, `GuestRepository`, `PlanRepository`, …) injected at handler construction. An in-memory implementation backs service tests; DynamoDB is one adapter.
- **Physical seats**: seats are currently numbered `1..capacity` around a ring (adjacency = `seat ± 1 mod capacity`). A future `Table.seats[]` with coordinates can replace the ring adjacency function without changing assignments (`tableId`, `seatNumber`).

---

## 3. Monorepo & Planned Folder Structure

As of M4, the repository contains:
- root configuration;
- all workspace package manifests (`@shaadi/domain`, `@shaadi/validator`, `@shaadi/optimizer`, `@shaadi/persistence`, `@shaadi/backend`, `@shaadi/web`);
- `infra/` and `e2e/` placeholders;
- the complete `packages/domain`, `packages/validator` and `packages/optimizer` implementations and test suites.

The remaining packages (`persistence`, `backend`, `apps/web`) contain placeholder `src/index.js` entrypoints, to be filled in M5–M8.

```text
shaadi-seating-solver/
├── .gitignore
├── PROJECT_CONTEXT.md
├── PROJECT_REQUIREMENTS.md
├── ARCHITECTURE.md
├── DEVELOPMENT_LOG.md
├── package.json                    # npm workspaces root + shared scripts
├── eslint.config.js                # ESLint flat config: module boundaries, awaited fast-check assertions
├── vitest.config.js                # Vitest projects config (domain, validator, optimizer active in M4)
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
│   │                               # wedding400, property/explanations
│   │                               # + fixtures/invalidAndInfeasible.js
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
│   │       ├── helpers/            # builders; oracles (brute-force feasibility, HC-01..HC-07)
│   │       ├── unit/               # feasibility, constraints, preferences, validatePlan, validateAdjustment, performance
│   │       └── property/           # validator (valid plans, injected violations, scores, F1–F8),
│   │                               # arbitraryPlans (any plan, any locks)
│   ├── optimizer/                  # M4 complete
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── index.js            # optimizeSeating(), reoptimizeSeating() + public exports
│   │   │   ├── solve.js            # pipeline: feasibility → model → Phases 1–4 → postcondition
│   │   │   ├── options.js          # option resolution/validation, annealing defaults
│   │   │   ├── prng.js             # Mulberry32 + restart seed derivation
│   │   │   ├── model.js            # immutable index-based solver model (canonical input)
│   │   │   ├── state.js            # mutable solver state + incremental SP-01..SP-05 scoring
│   │   │   ├── legality.js         # fast pre-screen + constraint-registry confirmation
│   │   │   ├── constructive.js     # Phase 1: MRV greedy, repair, backtracking
│   │   │   ├── moves.js            # relocate, swap, family-block (P0); rotation (P2, not built)
│   │   │   ├── annealing.js        # Phase 2: calibration, acceptance, cooling
│   │   │   ├── seatAssigner.js     # Phase 3
│   │   │   ├── explainer.js        # Phase 4 explanations: tags + summary sentence
│   │   │   ├── planDiff.js
│   │   │   └── reoptimizer.js      # INCREMENTAL baseline prune/audit/retain
│   │   └── test/
│   │       ├── helpers/            # builders, solver harness, explanation oracle, scenarios
│   │       ├── unit/               # one file per module + end-to-end: optimizeSeating,
│   │       │                       # reoptimizeSeating, explanationCoverage
│   │       ├── property/           # fast-check properties + brute-force oracle
│   │       ├── determinism.test.js
│   │       └── benchmark/
│   │           └── wedding400.bench.js   # plain Node script (npm run bench:optimizer)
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
- `EXPLANATION_TAG`: `LOCKED_BY_PLANNER | WARM_ZONE_REQUIRED | WHEELCHAIR_SEAT_ASSIGNED | FAMILY_COHESION | FRIEND_GROUP | PREFERRED_ZONE_MATCH | PRESERVED_FROM_PREVIOUS_PLAN | GENERAL_PLACEMENT`. The last one is the generic fallback (§8.6, `ADR-014`).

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
 * @property {Array<{code: string, message: string}>} explanations  // FR-13 (P1); code = EXPLANATION_TAG
 *   // optimizer output always has >= 1 entry (AC-14); [] stays valid for other or older data
 * @property {string} updatedAt
 */

/** @typedef {SeatAssignment & { explanationSummary: string }} ExplainedSeatAssignment
 *   // defined in @shaadi/optimizer: the assignments of a SUCCEEDED result (§8.6, ADR-015).
 *   // createSeatAssignment drops explanationSummary, so M5 must copy it when it stores a plan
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
2. **Write assignments**: `BatchWriteItem` into `PK = PLAN#planId` in chunks of 25 with the batch-writer retry policy (§5.6). Items are deterministic (`ASSIGN#guestId`), so retries overwrite rather than duplicate. Each item also stores the optimizer's `explanationSummary` (§8.6).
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

`F1`–`F5` are **exact** for the capacity/zone/wheelchair counting sub-problem when there are no conflicts (within a zone class, any count-feasible distribution can be realised table by table). They stay exact around valid locks, because only the free seats count. Tests confirm this against a brute-force solver (§13): on all 23 940 conflict-free instances with at most 2 tables of up to 3 seats and at most 5 guests, and on random instances with up to 3 tables and 7 guests, with and without locks. Whenever `F3` fails, `F5` fails too; `F3` is kept because it names the simpler cause. `F6`–`F8` are sound (a found clique is a real proof) but incomplete (not finding one proves nothing).

**Warnings** (non-blocking): `PENDING_DEMAND_EXCEEDS_SPARE` (emitted per category `SEATS`, `WARM_SEATS`, `WHEELCHAIR_SEATS` when spare ≥ 0 and pending demand exceeds spare), `HIGH_CONFLICT_DEGREE` (confirmed guests with confirmed-conflict degree ≥ `tables.length`), `WARM_PREFERENCE_DEMAND_EXCEEDS_SUPPLY`, `NO_CONFIRMED_GUESTS`.

If `IV-*` validation fails, returns `{ outcome: 'INVALID_INPUT', feasible: false, inputErrors, checks: [], blockers: [], warnings: [], stats: null }`. Otherwise returns `{ outcome: 'FEASIBLE'|'INFEASIBLE', feasible, inputErrors: [], checks: [{ check, status: 'PASSED'|'FAILED', required, available, deficit, message, guestIds?, largestCliqueSize? }], blockers: [{ check, required, available, deficit, guestIds? }], warnings, stats }`.

### 7.2 `validatePlan({ snapshot, assignments, mode?, weights?, baselineAssignments? })`

Builds a canonical `ValidationContext` (callers pass an IV-valid snapshot) and runs every registered hard constraint (`HC-01`..`HC-07`) in `O(G + T + C + A)` with hash maps, returning `{ isValid, violations[], violationCounts, scoreBreakdown }`. Each violation is `{ constraintId, code, message, guestIds[], tableId, seatNumber }` sorted deterministically. It is the single source of truth used by the optimizer postcondition, `VerifyStagedPlan`, plan activation, `/validate` and manual adjustments.

**Malformed entries**: a `null` entry, or one without a guest or table ID, is reported as `UNKNOWN_REFERENCE` (`HC-07`) in the plan and ignored in the baseline. Input order never shows in the result (`NFR-03`), not even when a malformed plan contains a guest twice at the same table and seat.

### 7.3 `validateAdjustment({ snapshot, assignments, adjustment, mode?, weights?, baselineAssignments? })` (`P1`)

Accepts `MOVE` (`{ type: 'MOVE', guestId, toTableId, toSeatNumber }`), `SWAP` (`{ type: 'SWAP', guestIdA, guestIdB }`), or `TOGGLE_LOCK` (`{ type: 'TOGGLE_LOCK', guestId, isLocked? }`). Checks lock and input errors (`UNKNOWN_ADJUSTMENT_TYPE`, `MISSING_FIELD`, `GUEST_NOT_ASSIGNED`, `GUEST_ASSIGNMENT_AMBIGUOUS`, `GUEST_LOCKED`, `SEAT_LOCKED`, `SAME_GUEST`), applies the change to a canonical copy, and runs full `validatePlan` before/after (measured at `1.699 ms` median on 400 guests, making table-local incremental validation unnecessary). Returns `{ isValid, errors, violations, introducedViolations, assignments, affectedTableIds, scoreBreakdown }`.

**Explanations are not updated**: the returned `assignments` still carry the `explanations` and the `explanationSummary` from before the adjustment. These can now be wrong for the guests who moved, and for their family and friends at the tables involved. The service that stores an adjustment (`FR-11`, §10.3) must clear or rebuild them first.

---

## 8. Seating Optimization (`packages/optimizer`)

Implemented in M4. `solve.js` runs the pipeline: feasibility pre-check → canonical solver model → Phase 1 → Phase 2 → Phase 3 → Phase 4 → `validatePlan` postcondition.

### 8.1 Guarantees and Non-Guarantees
- **Valid output**: every `SUCCEEDED` result has passed `validatePlan` (all `HC-01`..`HC-07`) as a postcondition. If it fails, the optimizer throws `InternalInvariantError` and returns nothing.
- **No silent drops**: a `SUCCEEDED` plan seats every confirmed guest exactly once. If construction cannot seat everyone, the outcome is `NO_SOLUTION_FOUND` and no partial plan is returned.
- **No optimality claim**: results are heuristic: valid, but possibly suboptimal.
- **Outcome classification** (`OPTIMIZER_OUTCOME`):

  | Outcome | When | Evidence in the result |
  | :--- | :--- | :--- |
  | `INVALID_INPUT` | Stored data fails `IV-*`. | `inputErrors` |
  | `INFEASIBLE` | Proven by `F1`–`F8`, before any search. | `blockers` |
  | `NO_SOLUTION_FOUND` | Construction, repair and bounded backtracking failed, whether or not the search was exhaustive. Never reported as `INFEASIBLE` (`ADR-013`). | `diagnostics`, including `searchCompleted` |
  | `SUCCEEDED` | A valid plan was found. | `assignments`, scores |

  `FAILED` is a job-level status that the backend owns (M5). Invalid *caller options* (seed, budget, annealing parameters, …) are programming errors, not `INVALID_INPUT`: they throw `InputValidationError` with `{ code: 'INVALID_OPTIMIZER_OPTION', field, message }` details.
- **Pure**: no I/O and no `Date.now()`/`Math.random()`. The only clock is the injected `options.now()` (default `performance.now`), and it is used only for timings and the safety timeout. A source-hygiene test enforces this.

### 8.2 Determinism and Budgets (`ADR-009`)
- **Canonicalization**: `canonicalizeSnapshot` and `canonicalizeAssignments` sort the input by ID. The solver model (`model.js`) is index-based over these sorted arrays, so input order cannot affect results.
- **PRNG**: Mulberry32 (`prng.js`). Restart `r` uses `deriveRestartSeed(seed, r) = (seed + r × 0x9E3779B9) mod 2^32`. The seed comes from `options.seed`, else `event.optimizerDefaults.seed`, else `20261218`; it must be an integer in `0..2^32−1`.
- **Budget**: resolved from `options.budget`, else `event.optimizerDefaults.budget`, else `DEFAULT_OPTIMIZER_BUDGET`. Defaults (`OD-01`, kept after the M4 calibration):

  | Field | Default |
  | :--- | :--- |
  | `restarts` | 3 |
  | `iterationsPerRestart` | 150 000 |
  | `incrementalIterations` | 40 000 |
  | `plateauIterations` | 25 000 |
  | `maxRepairSteps` | 2 000 |

  `FULL` runs `restarts` restarts of `iterationsPerRestart` iterations each. `INCREMENTAL` runs one restart of `incrementalIterations`. A restart also stops on **plateau**: `plateauIterations` consecutive iterations without a new best score (an improvement greater than `1e-9`). Iterations are counted, not timed.
- **Termination reason**: `SAFETY_TIMEOUT` if the timeout fired; `PLATEAU` if every restart ended on the plateau rule; otherwise `ITERATION_BUDGET`.
- **Safety timeout** (a non-deterministic backstop): `safetyTimeoutMs` is `60000` for `FULL` and `20000` for `INCREMENTAL`, checked every 1 024 iterations. If it fires:
  - the remaining restarts are skipped;
  - the best valid state so far is returned, with `terminationReason = SAFETY_TIMEOUT` and `solverRun.deterministic = false`;
  - a `SAFETY_TIMEOUT` warning is added.
- **Scope of determinism**: same canonical input, seed, options, `optimizerVersion` (`0.1.0`) and Node.js major version. Wall-clock fields (`solverRun.computeMs`, `stats.timings`) are excluded; tests pin them with an injected clock. `Math.exp` may differ across JavaScript engines. Verified: a repeated run, shuffled input arrays and a separate Node.js process all give deep-equal results (§13, Layer 7).

### 8.3 Phase 1 — Constructive Initialization (Most-Constrained-First)
1. **Base state**: valid locks (from `auditLockedAssignments`) are pinned, each confirmed through the constraint registry. In `INCREMENTAL` mode the retained baseline assignments are added (§9).
2. **Static priority** (`model.staticRank`), in this order:
   1. class: wheelchair + warm, then wheelchair, then warm, then unconstrained;
   2. conflict degree, highest first;
   3. family size, largest first;
   4. family;
   5. guest ID.
3. **Greedy pass with dynamic minimum-remaining-values (MRV)**: repeatedly take the unplaced guest with the fewest currently feasible tables (ties broken by static priority). Seat it at the feasible table that is best by, in order:
   1. the construction objective: every weighted, applicable preference except `SP-04`, which means nothing on a partial plan;
   2. the most free seats;
   3. table order.

   The registry confirms every placement.
4. **Bounded repair** for a guest with no feasible table:
   - **Eviction**: remove one unlocked guest from a table that would then admit the guest, and move the evicted guest to its best legal table.
   - **Two-step chain**: the evicted guest displaces a third guest at another table, and that guest moves to a legal table.

   Each evaluated candidate costs one of `maxRepairSteps`.
5. **Squeaky wheel**: up to 4 greedy passes in total. Each pass restarts from the base state and places first the guests left unplaced in earlier passes.
6. **Backtracking fallback**: a depth-first search that starts from the locks-only state and covers all unlocked guests. It uses:
   - MRV ordering;
   - forward checking: a guest with zero options ends the branch;
   - symmetry breaking: only one empty table per `(capacity, available wheelchair seats, zone)` signature is tried.

   The search visits at most `maxRepairSteps` nodes.
7. **Failure** → `NO_SOLUTION_FOUND`, never `INFEASIBLE`: only `checkFeasibility` proofs produce `INFEASIBLE`. The state is restored to the base, and no partial plan is returned. `diagnostics` contains:

   | Field | Content |
   | :--- | :--- |
   | `unplacedGuestIds`, `totalUnplaced` | The guests that could not be seated. |
   | `unplacedGuests` | Up to 50 guests, each with per-constraint blocking counts from the registry. |
   | `repairStepsUsed`, `backtrackNodesUsed`, `maxRepairSteps` | Search effort against the budget. |
   | `searchCompleted` | `true`: the backtracking explored the whole symmetry-reduced space, so no plan exists under the valid locks; the outcome is still `NO_SOLUTION_FOUND` (`ADR-013`). `false`: the node budget cut the search short; raise `maxRepairSteps`. |
   | `suggestion` | A matching suggestion for the planner. |

### 8.4 Phase 2 — Simulated Annealing over the Feasible Space
- **State** (`state.js`, `SolverState`): per-table member lists, counts and wheelchair counts, per-family per-table counts, and raw `SP-01`..`SP-05` accumulators.
  - `evaluate(move)` returns the new total of a tentative move in `O(movers × (conflict/friend degree + family size))` without changing the assignment.
  - `apply` commits the move.
  - `verify()` recomputes all bookkeeping from scratch; the tests use it.
- **Move operators** (`moves.js`). The move kind is sampled with `moveMix`: relocate `0.45`, swap `0.40`, family-block `0.15`.
  1. **Relocate**: a random unlocked guest moves to another table. With probability `0.5` this is the table of a random family member or friend (a guided move); otherwise it is a uniformly random table.
  2. **Swap**: a random unlocked guest swaps tables with a random guest at a target table, chosen the same way. The proposal is discarded if the second guest is locked.
  3. **Family-block**: the unlocked members of a random family who sit at one table move together to another table. With probability `0.7` the target already holds other family members. If the target lacks room, the members swap with an equal number of random unlocked non-family guests from it.
  4. **3-way rotation**: a `P2` stretch operator, not implemented.
- **Two-tier legality** (`legality.js`):
  1. `fastLegality` is an index-based pre-screen. It rejects a move if it touches a locked guest, moves a guest twice, or violates `HC-01`..`HC-04` for any arriving guest, checked against the final composition of the destination table.
  2. `registryViolation` then confirms **every** pre-screen-legal move through the validator registry's `checkMove(ctx, { guestId, toTableId, tableGuestIds, availableWheelchairSeats })` before the move is applied.

  A property test checks that the two tiers agree on random moves.
- **`HC-05`–`HC-07`**: their registry `checkMove` returns `null`, so other mechanisms cover them.
  - `HC-05`/`HC-06` hold by bookkeeping. The model contains only confirmed guests, and moves only permute table membership, so each guest keeps exactly one table. `verify()` and the move tests check this.
  - `HC-07` holds because two table-level invariants always admit a valid seat numbering: count ≤ capacity, and wheelchair users ≤ available wheelchair seats. Phase 3 throws `InternalInvariantError` if either is broken.
  - The final `validatePlan` postcondition independently re-checks all seven constraints.
- **Rejected moves never change the state**: the pre-screen and `evaluate` use scratch marks that are reset afterwards. A property test fingerprints the state to check this.
- **Acceptance** (Metropolis): a move with `Δ ≥ 0` is always accepted. A move with `Δ < 0` is accepted with probability `exp(Δ/T)`, using one PRNG draw (only worsening moves draw).
- **Cooling**: geometric, `T(i) = T0 · (Tmin/T0)^(i/N)`, where `N` is the restart's iteration budget.
- **Calibration** (deterministic, per restart): `calibrationSamples` (200) moves are proposed from the start state with the restart's PRNG, and only the legal ones are kept. Then `T0 = meanWorseningΔ / −ln(initialAcceptance)` and `Tmin = T0 · finalTemperatureRatio`. If no worsening move was sampled, the mean non-zero `|Δ|` is used instead, and if there is none, `1e-3`.

  Defaults (`DEFAULT_ANNEALING`, calibrated in M4):

  | Mode | `initialAcceptance` | `finalTemperatureRatio` |
  | :--- | :--- | :--- |
  | `FULL` | `0.1` | `0.01` |
  | `INCREMENTAL` | `1e-6` | `0.001` |

  `INCREMENTAL` starts almost greedy because every move of a retained guest costs `SP-05`. With `0.05`, it never improved the baseline (measured in M4).
- **Best retention**: a restart returns its best state (an improvement greater than `1e-9`), not its final state.
- **Multi-start**: every restart begins from the same constructed state with its own seed stream.
  - The candidates are the construction result plus each restart's best state.
  - Each candidate goes through Phase 3 and is scored with the authoritative `scorePlan`. The highest total wins; ties go to the earliest candidate.
  - `result.selection` records `source`, `restartIndex` and `candidateScores`.
  - `result.restarts[]` records, per restart: seed, `T0`/`Tmin`, calibration, termination reason, start, best and authoritative scores, and move statistics (iterations, accepted, rejected, illegal by constraint, per-kind counts, registry vetoes).

### 8.5 Phase 3 — Seat Assignment (`seatAssigner.js`)
Seats are assigned per table, using the domain's `getTableSeatSlots`:
1. Locked guests keep their seats.
2. When a baseline exists and `SP-05` is weighted, wheelchair users keep a free baseline wheelchair seat.
3. Other wheelchair users take free wheelchair seats: first seats not wanted by retained guests, then the lowest number.
4. When the baseline is being preserved, other guests keep their free baseline seat at the same table.
5. Everyone else is ordered by family and then by friend links, so family members sit consecutively and linked groups sit next to each other (best-effort ring adjacency, `FR-07`). They fill free `STANDARD` seats first, then any leftover `WHEELCHAIR` seats.

`slotType` is derived from `seatNumber` (`HC-07`). If a table-level invariant is broken, Phase 3 throws `InternalInvariantError`.

### 8.6 Phase 4 — Explanations & Diff (`explainer.js`, `planDiff.js`)
- **Explanations** use the domain's `EXPLANATION_TAG` values, always in this order:
  1. `LOCKED_BY_PLANNER`
  2. `WARM_ZONE_REQUIRED`
  3. `WHEELCHAIR_SEAT_ASSIGNED` (with the seat number)
  4. `FAMILY_COHESION` (*"Seated with k of n other ⟨family⟩ members."*)
  5. `FRIEND_GROUP`
  6. `PREFERRED_ZONE_MATCH`
  7. `PRESERVED_FROM_PREVIOUS_PLAN` (same table, or same table and seat)
  8. `GENERAL_PLACEMENT`, the generic fallback: used alone, and only when none of the others applies (*"Seat meets all required seating rules; no more specific reason was identified."*)

  So every assignment has at least one tag. The fallback text must be true for every guest who gets it, including a guest whose preferred zone was missed or whose table was decided by a conflict. It therefore states only what the `validatePlan` postcondition guarantees, and names no reason (`ADR-014`).
- **Summary** (`ADR-015`): every assignment of a `SUCCEEDED` result also has `explanationSummary`, the same reasons as one sentence (`AC-14`). Example: *"Requires warm seating; placed at WARM table Table 05; seated with 2 of 3 other Dhillon Family members."*
  - Each reason is written once, as a clause. A tag's `message` is its clause as a sentence. The summary is all clauses of the guest, in tag order, joined with `; `.
  - With a single tag, the summary equals its message. This includes the `GENERAL_PLACEMENT` fallback.
  - So the summary is never empty, says neither more nor less than the tags, and is as deterministic as they are.
  - There is no length limit. On the sample wedding the median and maximum are 53 and 193 characters in `FULL` mode, and 107 and 247 in `INCREMENTAL` mode, where most guests also have `PRESERVED_FROM_PREVIOUS_PLAN`.

  Tags and summaries are built after the winning candidate has been selected, so they cannot affect feasibility, assignments or scores.
- **`PlanDiff`** (`computePlanDiff`, exported) has two parts:
  - `summary`, stored as `SeatingPlan.diffSummary`: counts for `added`, `removed`, `moved`, `reseated` and `unchanged`, plus `unlockedDueToInvalidity` (guest IDs) and `churnRate = moved / |guests in both plans|` (0 when no guest is in both).
  - `details`: the `added`, `removed` and `unchanged` guest IDs, plus `moved[] { guestId, fromTableId, toTableId, fromSeatNumber, toSeatNumber }` and `reseated[] { guestId, tableId, fromSeatNumber, toSeatNumber }`.

  When a guest has several assignments, the first in canonical order is used.

### 8.7 Scoring
- `scorePlan` (requirements §3) remains the authority. Candidate selection, `initialScore`, `scoreBreakdown` and the postcondition all use it.
- Incremental scoring lives in `state.js` (decision in §2.1). Each component has an accumulator:
  - `SP-01`: pairs per family, against `familyIdealPairs`;
  - `SP-02`: matched friend priorities;
  - `SP-03`: matched zone preferences;
  - `SP-04`: the sum of utilization terms over used tables (`τ = 0.6`);
  - `SP-05`: the count of guests retained at their baseline table.

  The accumulators are combined with the same applicability rules and normalization as `combineScores`, and they respect the mode and weights.
- During search, `SP-05` uses the table-level proxy `sameTable / |R|`, because seats are chosen only in Phase 3. The proxy equals the validator's value when Phase 3 keeps every retained guest's baseline seat. With wheelchair-seat contention, the real value lies in `[0.85 × proxy, proxy]`.
- **Verified**:
  - After random sequences of every move kind, the accumulated `FULL` score equals `scorePlan` to within `1e-9`, including on the 400-guest sample.
  - The `INCREMENTAL` score equals a table-level oracle.
  - The real-seat `SP-05` stays within the bound above.

### 8.8 Performance at ~400 Guests / 48 Tables (measured in M4, local)
- **Environment**: Node `v24.16.0`, Windows 11, Intel i5-1340P, default budgets. Sample wedding: 440 guests (400 confirmed), 48 tables, 69 families, 141 relationships. Not yet measured on Lambda (M6).
- **`FULL`**, 10 seeds:
  - solver compute: median `290.1 ms`, p95 `321.9 ms`;
  - iterations: 424 461–450 000;
  - score: `56.53` after construction → median `73.53` (range `73.07`–`74.20`);
  - zero violations.

  Phase times for seed `20261218`:

  | Feasibility | Construction | Annealing | Seats | Scoring | Validation |
  | :--- | :--- | :--- | :--- | :--- | :--- |
  | `2.6 ms` | `21.7 ms` | `285.0 ms` | `2.7 ms` | `3.7 ms` | `2.0 ms` |
- **`INCREMENTAL`** (`AC-06` scenario), 10 seeds: median `29.7 ms`, p95 `40.0 ms`; at least `99.49%` of unaffected guests kept; score gain `+0.02` to `+0.41`.
- **Memory**: peak process RSS `131.2 MiB` (the whole Node.js process); heap used at most `53.5 MiB`.
- **Known weak cases**:
  1. Greedy traps depend on the bounded backtracking. If `maxRepairSteps` is too small, the result is `NO_SOLUTION_FOUND` with `searchCompleted: false`.
  2. Backtracking is exponential in the worst case. Large hard instances (dense conflicts with tight warm or wheelchair capacity) can use up the budget without a proof.
  3. Large families with tight tables may plateau.
  4. A `SAFETY_TIMEOUT` breaks determinism. This is reported, not hidden.
  5. In the M4 calibration runs, `INCREMENTAL` moved about 12% of unaffected guests to gain score when the baseline was weak (construction-only). Raise the `SP-05` weight to keep more guests in place. From optimized baselines (the `AC-06` setting) it kept at least `99.49%`.

### 8.9 Public API & Result Contract (`index.js`)
- `optimizeSeating({ snapshot, mode = 'FULL', baselineAssignments?, baselinePlan?, options? })`.
- `reoptimizeSeating({ snapshot, baselineAssignments, baselinePlan?, mode = 'INCREMENTAL', options? })` throws `InputValidationError` without `baselineAssignments`. `INCREMENTAL` mode always requires a baseline.
- `options`:
  - `seed`, `weights`;
  - `budget { restarts, iterationsPerRestart, incrementalIterations, plateauIterations, maxRepairSteps }`;
  - `preserveLocked` (default `true`);
  - `safetyTimeoutMs`, `now`, `planId`, `timestamp`;
  - `annealing { initialAcceptance, finalTemperatureRatio, calibrationSamples, moveMix }`.
- Also exported: `OPTIMIZER_OUTCOME`, `MAX_DIAGNOSTIC_GUESTS`, `DEFAULT_ANNEALING`, `DEFAULT_SEED`, `OPTIMIZER_VERSION`, `resolveOptimizerOptions`, `Mulberry32`, `createPrng`, `deriveRestartSeed`, `RESTART_SEED_STEP`, `computePlanDiff`.
- **Fields in every result**:
  - `outcome`, `mode`, `optimizerVersion`;
  - `feasibility`: the `checkFeasibility` report;
  - `warnings`: feasibility warnings, plus `LOCKED_ASSIGNMENT_UNLOCKED`, `BASELINE_NEWER_THAN_SNAPSHOT` and `SAFETY_TIMEOUT`;
  - `solverRun { seed, budget, iterations, terminationReason, computeMs, deterministic }`;
  - `stats.timings`: wall-clock time per phase.
- **Fields per outcome**:

  | Outcome | Fields |
  | :--- | :--- |
  | `INVALID_INPUT` | `inputErrors` |
  | `INFEASIBLE` | `blockers` |
  | `NO_SOLUTION_FOUND` | `diagnostics`, `construction` |
  | `SUCCEEDED` | `assignments` (`ExplainedSeatAssignment[]` in canonical guest order: each has at least one explanation and a non-empty `explanationSummary`, §8.6), `scoreBreakdown`, `initialScore`, `validation`, `restarts`, `selection`, `construction`, `retention` (`INCREMENTAL`), `diff` (with a baseline), `baseline` (staleness, with `baselinePlan`), `planFields` |

  `planFields` holds the `SeatingPlan` fields that M5 persists: `sourceMode`, `parentPlanId`, `inputDataVersion`, `inputCounts`, `expectedAssignmentCount`, `optimizerVersion`, `solverRun`, `scoreBreakdown`, `validationSummary` and `diffSummary`.

---

## 9. RSVP Re-Optimization (`reoptimizer.js`)

### Mode A — `INCREMENTAL` (default)
1. **Baseline**: `baselineAssignments` (required) and the current snapshot. An optional `baselinePlan { id, inputDataVersion }` adds `result.baseline { planId, inputDataVersion, currentDataVersion, stale }` (via the domain's `isPlanStale`). If the baseline claims a newer `dataVersion` than the snapshot, a `BASELINE_NEWER_THAN_SNAPSHOT` warning is added. In M5 the backend chooses `baselinePlanId`: by default `event.activePlanId`, which must be `ACTIVE`, `DRAFT` or `ARCHIVED`.
2. **Feasibility**: `F1`–`F8` run with valid locks pre-placed. An RSVP surge above capacity returns `INFEASIBLE` and does not change the baseline.
3. **Lock audit** (`auditLockedAssignments`): invalid locks are unlocked, with a `LOCKED_ASSIGNMENT_UNLOCKED` warning that gives the reason, and listed in `PlanDiff.unlockedDueToInvalidity`. Valid locks are pinned (`preserveLocked`, default true).
4. **Prune and audit** (`retainBaseline`): baseline entries are processed in canonical order, using the first entry per guest.
   - Guests who are now `PENDING`/`DECLINED`, or who were deleted, are pruned (`HC-06`).
   - A still-confirmed guest is re-queued if its entry is no longer valid. The recorded reason is one of `LOCK_INVALIDATED`, `UNKNOWN_TABLE`, `INVALID_SEAT_NUMBER`, `DUPLICATE_SEAT_SLOT`, `HC-03` (a wheelchair user no longer in a wheelchair seat), or the ID of the constraint the registry reports (`HC-01`..`HC-04`).
   - Every other guest is retained at their baseline table.
5. **Place** re-queued and newly confirmed guests with Phase 1:
   1. direct placement;
   2. eviction or chain repair, which may relocate retained unlocked guests;
   3. squeaky-wheel passes;
   4. the backtracking fallback, which restarts from the locks only and may therefore move retained guests.
6. **Anneal**: one restart of `incrementalIterations` with `INCREMENTAL` weights (`SP-05` = 30) and the near-greedy calibration (§8.4). Phase 3 keeps baseline seats where possible.
7. **Classify**: `INVALID_INPUT`, proven `INFEASIBLE`, `NO_SOLUTION_FOUND` or `SUCCEEDED`, exactly as in `FULL` mode.
8. **Report**: `diff` against the baseline, and `retention { retained, lockedPinned, requeued[{ guestId, reason }], pruned, newlyPlaced }`.

### Mode B — `FULL`
Runs the full pipeline from scratch, honouring valid locks when `preserveLocked = true`, and still computes the `PlanDiff` against the baseline for visibility. With the default `FULL` weights (`SP-05` = 0), the baseline does not affect the score.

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

> **Verification policy**: tests are reported as passing only after they have actually been executed against implemented code.
>
> As of the M4 finalization, Layers 1–7 and 9 are implemented and passing (`34` files, `248` tests: domain `44`, validator `54`, optimizer `150`), including all of Layer 5. Layer 8 was run locally with `npm run bench:optimizer`; the Lambda repeat is planned for M6. Layers 10–14 remain planned for M5–M8.

Installed through M4 (M4 added no dependencies): ESLint 10 (`eslint`, `@eslint/js`, `globals`), Vitest 5 (`vitest`), `fast-check` (`^5.0.1`). Planned for M5+: `aws-sdk-client-mock`, React Testing Library + jsdom, Playwright, optional DynamoDB Local (Docker).

**Always `await fc.assert(...)`** in an `async` test: in `fast-check` 5 it returns a promise, even for synchronous properties. Without the `await`, a failing property becomes an unhandled rejection: the run still exits with code `1`, but the test itself is listed as passed. ESLint enforces the `await` in every JavaScript file, also for `fc.sample` and `fc.statistics`. It recognises the calls by the name `fc`, so it also requires the import form `import * as fc from 'fast-check'`.

**A property must be able to fail.** Two guards check this in the validator tests: the five properties of `validator.property.test.js` must fail on 17 deliberately broken validators, and the properties in `arbitraryPlans.property.test.js` must have met every violation code and every lock rejection reason.

Optimizer test files (M4):

| Area | Files |
| :--- | :--- |
| Shared helpers | `test/helpers/` (builders, a solver harness with oracle scoring and validation, an oracle for tags, messages and summaries, rich and RSVP-churn scenarios) |
| Module unit tests | `test/unit/` — `prng`, `options`, `state`, `legality`, `moves`, `incrementalScoring`, `constructive`, `annealing`, `seatAssigner`, `explainer`, `planDiff`, `reoptimizer` |
| End-to-end | `test/unit/optimizeSeating.test.js`, `test/unit/reoptimizeSeating.test.js`, `test/unit/explanationCoverage.test.js` |
| Properties | `test/property/optimizer.property.test.js` |
| Determinism | `test/determinism.test.js` |
| Benchmark | `test/benchmark/wedding400.bench.js` (a plain Node script, not a Vitest file) |

| # | Layer | Tool | What is tested | Milestone |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Domain unit** | Vitest, fast-check | Factories, `IV-01`..`IV-06`, ID helpers (deterministic import IDs), relationship normalization, canonicalization, sample-wedding generator determinism and statistics (400 confirmed, overlap guests, warm demand > supply), the `EXPLANATION_TAG` values, and (property-based) explanations passing through factories and canonicalization unchanged. Canonical order of malformed entries. | M2, M4 |
| 2 | **Hard-constraint verification** | Vitest, fast-check | One failing and one passing fixture per `HC-01`..`HC-07` and per violation code; compound wheelchair+warm; locked non-wheelchair guest in wheelchair seat; `slotType` mismatch. Property-based: on arbitrary plans, the validator reports exactly the violations that an independent oracle finds. | M3, M4 |
| 3 | **Feasibility** | Vitest, fast-check | `AC-02` cases (`F1`–`F5` with exact deficits), clique proofs `F6`–`F8`, warnings, locked-seat accounting, and `F1`–`F5` against brute force on every small conflict-free instance (§7.1). | M3, M4 |
| 4 | **Soft-preference scoring** | Vitest | Hand-computed fixtures for each `SP-*`, applicability/normalization (score ∈ [0,100] for random weights), same-family friend edges excluded, `delta` vs full recompute equality (the deltas live in the optimizer's `state.js` and are tested in M4, §2.1). | M3 (deltas M4) |
| 5 | **Property-based** | fast-check | (a) Any optimizer output on random small valid instances passes `validatePlan`; (b) `F1`–`F5` agree with a brute-force solver on tiny conflict-free instances (confirms the exactness claim, §7.1); (c) `INFEASIBLE` is only returned when brute force finds no solution; (d) scores always in [0,100]; (e) move operators preserve invariants. M4 adds: (f) optimizer outcomes agree with brute force (feasible ⇒ `SUCCEEDED`; `NO_SOLUTION_FOUND` ⇒ no plan exists and `searchCompleted`); (g) incremental score = full recomputation; (h) the fast pre-screen agrees with the registry, and rejected moves do not change state; (i) annealing never loses feasibility, and its best score never falls below any accepted state; (j) `INCREMENTAL` after declines always succeeds and keeps valid locks; (k) feasible but difficult instances (full tables, dense conflicts) are never reported as infeasible, and end without a plan only when the budget runs out (`searchCompleted: false`); (l) every seated guest has at least one valid explanation tag and a summary, and all tags and texts match an independent oracle; (m) on arbitrary plans, the validator's violations equal an independent oracle's, in any input order; (n) the lock audit accepts exactly the locks that can hold together, and `F1`–`F8` stay sound (without conflicts: exact) around them. | M3–M4 |
| 6 | **Optimizer unit** | Vitest | PRNG sequence (BigInt reference), source hygiene (no `Math.random`/`Date.now`), options, state bookkeeping, legality per `HC-01`..`HC-07`, each move operator (locks, coverage, rejected-move integrity), incremental scoring against `scorePlan` per move kind, constructive ordering, MRV, eviction/chain repair, backtracking and budget exhaustion, annealing (acceptance, cooling, calibration, restart streams, best retention, safety timeout), seat assigner (wheelchair seats, locked seats, baseline seats, family adjacency), explanation tags and summaries, `PlanDiff`, retention reasons, and end-to-end outcomes (`AC-02`, `AC-03`, `AC-04`). | M4 |
| 7 | **Determinism** | Vitest | Same seed → deep-equal output (in-process and in a child process); shuffled input → same output; different seeds → valid outputs; `SAFETY_TIMEOUT` sets `deterministic: false` (injected clock). | M4 |
| 8 | **400-guest benchmark** | Node script (`npm run bench:optimizer`) | Sample wedding, `FULL` and `INCREMENTAL`: median and p95 compute time over ≥ 5 seeds, iterations, score, `terminationReason`; record Node version and machine. Results are logged in `DEVELOPMENT_LOG.md` only when actually run; compared against `NFR-01`/`NFR-02` targets; used to set `OD-01` budgets. Repeat on the deployed Lambda in M6. | M4, M6 |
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
12. **ADR-012 — Incremental scoring in the optimizer, registry-confirmed moves** *(M4)*.
    - **Decision**: soft-preference deltas live in `optimizer/src/state.js` rather than as validator `delta(state, move)` methods. Every search move passes a fast index-based pre-screen **and** the validator's `checkMove` registry before it is applied.
    - **Why**: the validator cannot depend on optimizer state (§2), and the validator stays the single reference. Tests check the deltas against `scorePlan`. The final `validatePlan` postcondition is kept as an independent safeguard.
    - **Trade-off**: a new preference needs an accumulator term in `state.js` as well as its validator module.
13. **ADR-013 — `INFEASIBLE` only from `F1`–`F8`; a search without a result is `NO_SOLUTION_FOUND`** *(M4 follow-up, resolves `OD-09`)*.
    - **Decision**: only `checkFeasibility` produces `INFEASIBLE`, before any search. When the search ends without a plan, the outcome is `NO_SOLUTION_FOUND`, even if the backtracking examined the whole space. `diagnostics.searchCompleted` records whether it did. Requirements §4, `AC-03` and the result API are unchanged.
    - **Why**: an `F1`–`F8` proof names the failing check, the deficit and the guests involved, so it can be verified without trusting the optimizer. An exhausted search has no such evidence, and its conclusion holds only for the current locks.
    - **Trade-off**: some inputs that the search has shown to have no plan are still reported as `NO_SOLUTION_FOUND`. Clients that need the distinction read `searchCompleted`.
14. **ADR-014 — One generic explanation tag as the fallback** *(M4 follow-up, resolves `OD-10`)*.
    - **Decision**: the domain's `EXPLANATION_TAG` gains `GENERAL_PLACEMENT`. `buildExplanations` uses it alone, only when no specific tag applies. `SeatAssignment` keeps its shape and its `[]` default, so existing data stays valid.
    - **Why**: `AC-14` requires at least one tag per assignment, and the tag must not claim more than the solver knows. `BEST_AVAILABLE_SEAT`, the name first proposed in M4, would have implied optimality. A text such as "no preference applies" would be false for a guest whose preference was missed.
    - **Trade-off**: the fallback tells the planner only that the seat is valid. It does not say which preference was missed or which conflict mattered.
15. **ADR-015 — The explanation summary is an extra field of the optimizer's assignments** *(M4 finalization, completes `AC-14` at optimizer level)*.
    - **Decision**: each assignment of a `SUCCEEDED` result carries `explanationSummary`, one sentence made of the same clauses as its tag messages (§8.6). The domain's `SeatAssignment` and `createSeatAssignment` are unchanged.
    - **Why**: `AC-14` asks for a summary on optimizer output only. A domain field would need a default for assignments that were made by hand or stored earlier. Because tags and summary share their clauses, they cannot contradict each other, and the summary cannot claim a reason that has no tag.
    - **Trade-off**: `createSeatAssignment` drops the field, so M5 must copy it when it stores a plan. A summary with many reasons gets long; the UI can show the tag messages as a list instead.

---

## 15. Development Milestones

| Milestone | Scope | Key deliverables | Status |
| :--- | :--- | :--- | :--- |
| **M1** | Architecture & docs | Four authoritative documents; Task 2 independent review | **Completed** (review 2026-12-18) |
| **M2** | Monorepo scaffolding & domain | npm workspaces, `eslint.config.js` boundaries, `vitest.config.js` projects, `packages/domain` (enums, models, IDs, `IV-*`, canonicalization, utilities, `generateSampleWedding`) + tests | **Completed** (2026-12-18) |
| **M3** | Validator | `F1`–`F8`, `HC-01`..`HC-07` registry, `SP-01`..`SP-05` + normalization, `validatePlan`, `validateAdjustment` + unit/property tests | **Completed** (2026-12-18) |
| **M4** | Optimizer | PRNG, state, constructive + repair, annealing (relocate/swap/family-block), seat assigner, re-optimizer, diff, explanations + determinism tests + 400-guest benchmark | **Completed** (2026-12-18; local benchmark, Lambda repeat in M6) |
| **M5** | Persistence & backend | Repositories, batch writer, transactions, staged plans, import, services, HTTP router, Step Functions task handlers + tests | Not Started |
| **M6** | AWS infrastructure | `template.yaml`, ASL definition, Cognito, IAM, `amplify.yml`; dev deployment; AWS integration tests | Not Started |
| **M7** | Frontend | Auth, events, guests/families, tables/zones, import + sample wedding, dashboard, optimize/re-optimize, batch RSVP, activation, diff summary + component tests | Not Started |
| **M8** | Integration & submission | E2E test, P1 items as time allows, writeup (`DR-02`), demo video (`DR-03`), public repo (`DR-01`) | Not Started |

### 15.1 Hackathon Delivery Plan

The submission form closes at **midnight IST, 20 Dec 2026** (`OD-08`). The critical path is M2 → M3 → M4 (pure core, testable without AWS) in parallel with M6 scaffolding, then M5 → M7 → M8. If time runs short, cut in this order and never cut `P0`: `P2` items → event deletion → CSV import parsing → visual diff view → history → explanations UI → CSV export → manual adjustments/locking. The writeup and demo video (`DR-02`, `DR-03`) must be reserved time on the final day.
