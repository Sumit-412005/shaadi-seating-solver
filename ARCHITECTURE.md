# Shaadi Seating Solver — Technical Architecture

> **Related Documents**: [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) | [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md) | [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md)

---

## 1. System Architecture Overview

Shaadi Seating Solver follows a **modular clean-architecture monorepo** built entirely in **JavaScript (ES Modules + JSDoc)**. The computational core (domain, constraint validator, and seating optimizer) is completely isolated from the React browser UI and from AWS infrastructure.

```mermaid
flowchart TB
    User["Wedding Planner / Host (Browser)"]
    Amplify["AWS Amplify Hosting<br/>(apps/web: React + Vite + Tailwind)"]
    Cognito["Amazon Cognito User Pool<br/>(JWT Authentication)"]
    APIGW["Amazon API Gateway<br/>(HTTP API v2 + JWT Authorizer)"]

    subgraph Compute["AWS Lambda (Node.js 24.x ESM, ARM64)"]
        CRUDLambda["Event / Guest / Table / Plan<br/>API Handlers (packages/backend)"]
        OptTrigger["Optimization Trigger &<br/>Status Handlers (packages/backend)"]
    end

    subgraph SFN["AWS Step Functions (Standard Workflow)"]
        LoadVal["1. LoadAndValidateInput"]
        Choice{"IsFeasible?"}
        Infeasible["MarkJobInfeasible"]
        RunOpt["2. RunOptimization<br/>(packages/optimizer)"]
        VerifyPersist["3. VerifyAndPersistPlan<br/>(packages/validator + persistence)"]
        FailHandler["MarkJobFailed"]
    end

    DDB["Amazon DynamoDB<br/>(ShaadiSeatingTable - Single Table)"]

    User --> Amplify
    User --> Cognito
    Amplify -->|"HTTPS + Bearer JWT (/api/v1)"| APIGW
    APIGW -->|"JWT Verified"| CRUDLambda
    APIGW -->|"JWT Verified"| OptTrigger
    CRUDLambda --> DDB
    OptTrigger -->|"StartExecution"| SFN
    OptTrigger --> DDB
    LoadVal --> DDB
    LoadVal --> Choice
    Choice -->|"No"| Infeasible --> DDB
    Choice -->|"Yes"| RunOpt --> VerifyPersist --> DDB
    RunOpt -.->|"Catch Error"| FailHandler --> DDB
    VerifyPersist -.->|"Catch Error"| FailHandler
```

---

## 2. Module Independence & Dependency Rules

The codebase is partitioned into **seven independent modules** enforced via npm workspaces and strict import boundaries:

| Module | Path | Responsibility | Allowed Dependencies | Forbidden Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| **1. Domain Models** | `packages/domain` | Entities, enums, ID helpers, factory constructors, JSDoc typedefs, schema assertions. | None (pure JS standard library only) | React, Vite, AWS SDK, `validator`, `optimizer`, `persistence`, `backend` |
| **2. Constraint Validator** | `packages/validator` | Hard constraint validation (`HC-01`..`HC-07`), soft preference scoring (`SP-01`..`SP-05`), feasibility pre-check, manual move delta validation. | `packages/domain` | React, Vite, AWS SDK, `optimizer`, `persistence`, `backend` |
| **3. Seating Optimizer** | `packages/optimizer` | Deterministic seeded PRNG, constructive solver, repair, multi-start Simulated Annealing, incremental RSVP re-optimizer, explanation & diff generators. | `packages/domain`, `packages/validator` | **React, Vite, DOM, AWS SDK, `persistence`, `backend`** |
| **4. Persistence Layer** | `packages/persistence` | DynamoDB client wrapper (AWS SDK v3), single-table key builders, entity repositories, optimistic locking, `TransactWriteItems` & batch operations. | `packages/domain`, `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb` | React, `optimizer`, HTTP/API Gateway event types |
| **5. Backend Services** | `packages/backend` | Application use-case services, request/response DTO mappers, API Gateway Lambda handlers, Step Functions task handlers. | `packages/domain`, `packages/validator`, `packages/optimizer`, `packages/persistence`, `@aws-sdk/client-sfn` | React, Vite, DOM |
| **6. Frontend** | `apps/web` | React + Vite + Tailwind SPA: dashboard, CRUD forms, drag-and-drop seat adjustment with instant client preview, RSVP diff view, history/explanations. | `packages/domain`, `packages/validator`, React, Tailwind, Lucide/UI libs | **AWS SDK (`@aws-sdk/*`), `packages/persistence`, `packages/backend`, direct `optimizer` execution in prod API flows** |
| **7. AWS Infrastructure** | `infra/` | AWS SAM template, Step Functions ASL JSON, Cognito config, IAM policies, Amplify build spec. | CloudFormation / SAM / ASL | Application runtime code |

> **Architectural Invariant**: `packages/validator` and `packages/optimizer` execute identically inside Node.js unit tests, AWS Lambda, and (for `validator` preview) the browser.

---

## 3. Planned Folder Structure

```text
shaadi-seating-solver/
├── PROJECT_CONTEXT.md
├── PROJECT_REQUIREMENTS.md
├── ARCHITECTURE.md
├── DEVELOPMENT_LOG.md
├── package.json                          # npm workspaces root + shared test/lint scripts
├── .eslintrc.cjs                         # Enforces ESM JS rules + module boundary restrictions
├── packages/
│   ├── domain/
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── index.js
│   │   │   ├── enums.js                  # RSVP_STATUS, TABLE_ZONE, SLOT_TYPE, RELATION_TYPE, JOB_STATUS, etc.
│   │   │   ├── models/
│   │   │   │   ├── weddingEvent.js
│   │   │   │   ├── family.js
│   │   │   │   ├── guest.js
│   │   │   │   ├── relationship.js       # Canonical symmetric pair normalization (guestA < guestB)
│   │   │   │   ├── table.js
│   │   │   │   ├── seatingPlan.js
│   │   │   │   ├── seatAssignment.js
│   │   │   │   ├── optimizationJob.js
│   │   │   │   └── historyEntry.js
│   │   │   └── errors.js                 # DomainValidationError, InfeasibleError, ConflictError
│   │   └── test/
│   │       └── domain.test.js
│   ├── validator/
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── index.js
│   │   │   ├── feasibility.js            # Pre-solve O(G+T+C) capacity, compound WC+Warm & conflict checks
│   │   │   ├── hardConstraints.js        # HC-01 through HC-07 checkers + incremental move validators
│   │   │   ├── softPreferences.js        # SP-01 through SP-05 scorers + normalized breakdown
│   │   │   └── validatePlan.js           # Unified plan validation entry point
│   │   └── test/
│   │       ├── feasibility.test.js
│   │       ├── hardConstraints.test.js
│   │       └── softPreferences.test.js
│   ├── optimizer/
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── index.js
│   │   │   ├── prng.js                   # Deterministic Mulberry32 seeded PRNG
│   │   │   ├── state.js                  # Fast O(1)-lookup mutable solver state (table occupancy, family counts, conflicts)
│   │   │   ├── constructive.js           # Phase 1: Most-constrained-first + bounded backtracking repair
│   │   │   ├── simulatedAnnealing.js     # Phase 2: Multi-start SA + local search over feasible space
│   │   │   ├── moveOperators.js          # Relocate, 1-1 swap, family/block swap, 3-way chain swap
│   │   │   ├── seatSlotAssigner.js       # Phase 3: Wheelchair slots (1..wheelchairSlots) + adjacent family/friends
│   │   │   ├── reoptimizer.js            # Incremental RSVP minimal-churn repair + Full mode router
│   │   │   ├── explainer.js              # Phase 4: Per-guest explanation tags & PlanDiff generator
│   │   │   └── optimizeSeating.js        # Public pure-JS facade
│   │   └── test/
│   │       ├── fixtures/
│   │       │   └── wedding400.js         # Realistic 400-guest synthetic benchmark dataset
│   │       ├── constructive.test.js
│   │       ├── simulatedAnnealing.test.js
│   │       ├── reoptimizer.test.js
│   │       ├── determinism.test.js
│   │       └── benchmark400.test.js
│   ├── persistence/
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── index.js
│   │   │   ├── dynamoClient.js           # AWS SDK v3 DynamoDBDocumentClient factory
│   │   │   ├── keys.js                   # PK, SK, GSI1, GSI2 deterministic key builders
│   │   │   └── repositories/
│   │       ├── eventRepository.js
│   │       ├── guestRepository.js
│   │       ├── familyRepository.js
│   │       ├── relationshipRepository.js
│   │       ├── tableRepository.js
│   │       ├── planRepository.js         # Snapshot, assignments batch read/write, atomic swaps
│   │       ├── jobRepository.js
│   │       └── historyRepository.js
│   │   └── test/
│   │       └── repositories.test.js      # Mocked with aws-sdk-client-mock
│   ├── backend/
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── index.js
│   │   │   ├── services/
│   │   │   │   ├── eventService.js
│   │   │   │   ├── guestService.js
│   │   │   │   ├── tableService.js
│   │   │   │   ├── planService.js        # Manual adjustment, locking, activation, validation
│   │   │   │   └── optimizationService.js
│   │   │   ├── handlers/
│   │   │   │   ├── http/                 # API Gateway HTTP API v2 Lambda handlers
│   │   │   │   │   ├── events.js
│   │   │   │   │   ├── guests.js
│   │   │   │   │   ├── families.js
│   │   │   │   │   ├── relationships.js
│   │   │   │   │   ├── tables.js
│   │   │   │   │   ├── plans.js
│   │   │   │   │   ├── optimize.js
│   │   │   │   │   └── history.js
│   │   │   │   └── stepFunctions/        # Step Functions task handlers
│   │   │   │       ├── loadAndValidate.js
│   │   │   │       ├── runOptimization.js
│   │   │   │       ├── verifyAndPersist.js
│   │   │   │       └── markJobStatus.js
│   │   │   └── utils/
│   │   │       ├── auth.js               # Extract & verify Cognito sub + event ownership
│   │   │       └── httpResponse.js       # Standardized JSON + error envelope
│   │   └── test/
│   │       └── handlers.test.js
│   └── apps/ (Note: apps/ lives at root beside packages/)
├── apps/
│   └── web/
│       ├── package.json
│       ├── index.html
│       ├── vite.config.js
│       ├── tailwind.config.js
│       ├── src/
│       │   ├── main.jsx
│       │   ├── App.jsx
│       │   ├── api/                      # Typed-via-JSDoc fetch client for API Gateway
│       │   ├── auth/                     # Cognito OIDC/Amplify auth integration
│       │   ├── hooks/                    # Polling, optimistic seat preview, filters
│       │   ├── components/
│       │   │   ├── layout/
│       │   │   ├── floor/                # Interactive TableCard, SeatSlot, FloorGrid
│       │   │   ├── guests/               # GuestSidebar, GuestModal, BulkImportModal, RSVPBadge
│       │   │   ├── relationships/        # Conflict & Friend matrix/editor
│       │   │   ├── optimization/         # OptimizeDrawer, FeasibilityBanner, PlanDiffModal
│       │   │   └── history/              # HistoryTimeline, ExplanationPopover
│       │   └── pages/
│       │       ├── EventsPage.jsx
│       │       ├── SeatingDashboardPage.jsx
│       │       ├── GuestsAndFamiliesPage.jsx
│       │       ├── TablesAndZonesPage.jsx
│       │       └── HistoryPage.jsx
│       └── test/
│           └── dashboard.test.jsx
└── infra/
    ├── template.yaml                     # AWS SAM template (DynamoDB, Cognito, HTTP API, Lambdas, SFN)
    ├── samconfig.toml
    ├── amplify.yml                       # AWS Amplify Hosting build config for apps/web
    └── statemachine/
        └── optimization-workflow.asl.json
```

---

## 4. Domain Models & Enumerations (`packages/domain`)

### 4.1 Enumerations
- `RSVP_STATUS`: `'CONFIRMED' | 'PENDING' | 'DECLINED'`
- `TABLE_ZONE`: `'WARM' | 'NEUTRAL' | 'DRAFT_PRONE'`
- `TABLE_SHAPE`: `'ROUND' | 'RECTANGLE' | 'HEAD'`
- `SLOT_TYPE`: `'WHEELCHAIR' | 'STANDARD'`
- `RELATION_TYPE`: `'CONFLICT' | 'FRIEND'`
- `OPTIMIZATION_MODE`: `'FULL' | 'INCREMENTAL'`
- `JOB_STATUS`: `'QUEUED' | 'VALIDATING' | 'RUNNING' | 'SUCCEEDED' | 'INFEASIBLE' | 'FAILED'`
- `PLAN_STATUS`: `'DRAFT' | 'ACTIVE' | 'ARCHIVED'`
- `HISTORY_ACTION`: `'PLAN_GENERATED' | 'PLAN_REOPTIMIZED' | 'PLAN_ACTIVATED' | 'MANUAL_MOVE' | 'MANUAL_SWAP' | 'SEAT_LOCK_TOGGLED' | 'RSVP_UPDATED'`

### 4.2 Core Entities (JSDoc Schema Specification)

#### `WeddingEvent`
```js
/**
 * @typedef {Object} WeddingEvent
 * @property {string} id                 // ULID/UUID e.g. "evt_01J..."
 * @property {string} ownerId            // Cognito User Pool `sub`
 * @property {string} name               // e.g. "Sharma-Patel Reception"
 * @property {string} eventDate          // ISO-8601 date "2027-02-14"
 * @property {string} venueName
 * @property {number} defaultTableCapacity // e.g. 10
 * @property {string|null} activePlanId
 * @property {Object} optimizerDefaults  // { weights, timeBudgetMs, seed }
 * @property {number} version            // Optimistic locking counter (>= 1)
 * @property {string} createdAt          // ISO-8601 timestamp
 * @property {string} updatedAt
 */
```

#### `Family`
```js
/**
 * @typedef {Object} Family
 * @property {string} id                 // "fam_..."
 * @property {string} eventId
 * @property {string} name               // e.g. "Bride's Paternal Family"
 * @property {string} side               // "BRIDE" | "GROOM" | "MUTUAL" | "OTHER"
 * @property {string} colorTag           // Hex color for UI grouping
 * @property {number} version
 * @property {string} createdAt
 * @property {string} updatedAt
 */
```

#### `Guest`
```js
/**
 * @typedef {Object} Guest
 * @property {string} id                 // "gst_..."
 * @property {string} eventId
 * @property {string} firstName
 * @property {string} lastName
 * @property {string|null} familyId
 * @property {'CONFIRMED'|'PENDING'|'DECLINED'} rsvpStatus
 * @property {boolean} requiresWheelchair
 * @property {boolean} requiresWarmSeating
 * @property {'WARM'|'NEUTRAL'|'DRAFT_PRONE'|null} preferredZone
 * @property {string} vipTier            // "NONE" | "VIP" | "HEAD_TABLE"
 * @property {string} dietaryNotes
 * @property {number} version
 * @property {string} createdAt
 * @property {string} updatedAt
 */
```

#### `Relationship` (Symmetric, Normalized)
Always stored with `guestIdA < guestIdB` lexicographically to prevent duplicate mirrored edges (`A-B` vs `B-A`).
```js
/**
 * @typedef {Object} Relationship
 * @property {string} id                 // Deterministic `${guestIdA}#${guestIdB}#${type}`
 * @property {string} eventId
 * @property {string} guestIdA           // Lexicographically smaller guest ID
 * @property {string} guestIdB           // Lexicographically larger guest ID
 * @property {'CONFLICT'|'FRIEND'} type
 * @property {number} priority           // 1 (normal) | 2 (high) | 3 (very high) for FRIEND; 3 for CONFLICT
 * @property {string} notes
 * @property {string} createdAt
 */
```

#### `Table`
Dedicated wheelchair slots occupy seat numbers `1..wheelchairSlots`. Standard seats occupy `(wheelchairSlots + 1)..capacity`.
```js
/**
 * @typedef {Object} Table
 * @property {string} id                 // "tbl_..."
 * @property {string} eventId
 * @property {string} label              // e.g. "Table 01 - Lotus"
 * @property {number} capacity           // Total seats >= 1 (includes wheelchairSlots)
 * @property {number} wheelchairSlots    // 0 <= wheelchairSlots <= capacity
 * @property {'WARM'|'NEUTRAL'|'DRAFT_PRONE'} zone
 * @property {'ROUND'|'RECTANGLE'|'HEAD'} shape
 * @property {number} positionX          // Floor canvas coordinate
 * @property {number} positionY
 * @property {number} version
 * @property {string} createdAt
 * @property {string} updatedAt
 */
```

#### `SeatingPlan` & `SeatAssignment`
```js
/**
 * @typedef {Object} SeatingPlan
 * @property {string} id                 // "pln_..."
 * @property {string} eventId
 * @property {number} planNumber         // Sequential 1, 2, 3...
 * @property {'DRAFT'|'ACTIVE'|'ARCHIVED'} status
 * @property {'FULL'|'INCREMENTAL'|'MANUAL'} sourceMode
 * @property {string|null} parentPlanId
 * @property {string|null} jobId
 * @property {number} seed
 * @property {Object} scoreBreakdown     // { total, familyScore, friendScore, zoneScore, balanceScore, stabilityScore }
 * @property {Object} validationSummary  // { isValid, hardViolationsCount, confirmedCount, seatedCount }
 * @property {Object|null} diffSummary   // { added, removed, moved, unchanged, churnRate }
 * @property {number} version
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * @typedef {Object} SeatAssignment
 * @property {string} planId
 * @property {string} eventId
 * @property {string} guestId
 * @property {string} tableId
 * @property {number} seatNumber         // 1..table.capacity
 * @property {'WHEELCHAIR'|'STANDARD'} slotType
 * @property {boolean} isLocked          // Pinned against incremental re-opt moves
 * @property {Array<{code: string, message: string}>} explanations
 * @property {string} updatedAt
 */
```

#### `OptimizationJob` & `HistoryEntry`
```js
/**
 * @typedef {Object} OptimizationJob
 * @property {string} id                 // "job_..."
 * @property {string} eventId
 * @property {string} ownerId
 * @property {'FULL'|'INCREMENTAL'} mode
 * @property {string|null} baselinePlanId
 * @property {'QUEUED'|'VALIDATING'|'RUNNING'|'SUCCEEDED'|'INFEASIBLE'|'FAILED'} status
 * @property {number} seed
 * @property {Object} weights
 * @property {Object|null} feasibilityReport
 * @property {string|null} resultPlanId
 * @property {string|null} errorMessage
 * @property {string|null} sfnExecutionArn
 * @property {number} durationMs
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * @typedef {Object} HistoryEntry
 * @property {string} id                 // ULID for chronological sorting
 * @property {string} eventId
 * @property {string|null} planId
 * @property {string} actorId            // Cognito sub or "SYSTEM_OPTIMIZER"
 * @property {string} action             // HISTORY_ACTION enum
 * @property {string} summary
 * @property {Object} details            // Structured before/after or PlanDiff summary
 * @property {string} createdAt
 */
```

---

## 5. Amazon DynamoDB Single-Table Schema (`ShaadiSeatingTable`)

- **Table Name**: `ShaadiSeatingTable` (parameterized per stage: `shaadi-seating-{env}`)
- **Billing Mode**: `PAY_PER_REQUEST` (On-Demand)
- **Point-in-Time Recovery (PITR)**: Enabled
- **Encryption**: AWS-managed KMS (`SSE_KMS` / default DynamoDB encryption at rest)
- **Key Attributes**: `PK` (String), `SK` (String)
- **Global Secondary Indexes**:
  - `GSI1`: `GSI1PK` (String), `GSI1SK` (String) — Owner event listing, job lookups, RSVP status filtering
  - `GSI2`: `GSI2PK` (String), `GSI2SK` (String) — Table-centric assignment queries (`PK = PLAN#<planId>` vs `GSI2PK = PLAN#<planId>#TABLE#<tableId>`)

### 5.1 Entity Key Design

| Entity | `PK` | `SK` | `GSI1PK` | `GSI1SK` | `GSI2PK` | `GSI2SK` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **WeddingEvent** | `EVENT#<eventId>` | `METADATA` | `OWNER#<ownerId>` | `EVENT#<createdAt>#<eventId>` | — | — |
| **Family** | `EVENT#<eventId>` | `FAMILY#<familyId>` | — | — | — | — |
| **Guest** | `EVENT#<eventId>` | `GUEST#<guestId>` | `EVENT#<eventId>#RSVP#<rsvpStatus>` | `GUEST#<lastName>#<guestId>` | `EVENT#<eventId>#FAM#<familyId\|NONE>` | `GUEST#<guestId>` |
| **Relationship** | `EVENT#<eventId>` | `REL#<guestIdA>#<guestIdB>#<type>` | — | — | — | — |
| **Table** | `EVENT#<eventId>` | `TABLE#<tableId>` | — | — | — | — |
| **SeatingPlan** | `EVENT#<eventId>` | `PLAN#<planId>` | `PLAN#<planId>` | `METADATA` | — | — |
| **SeatAssignment** | `PLAN#<planId>` | `ASSIGN#<guestId>` | — | — | `PLAN#<planId>#TABLE#<tableId>` | `SEAT#<seatNumber_padded>` |
| **OptimizationJob** | `EVENT#<eventId>` | `JOB#<createdAt>#<jobId>` | `JOB#<jobId>` | `METADATA` | — | — |
| **HistoryEntry** | `EVENT#<eventId>` | `HISTORY#<createdAt>#<historyId>` | — | — | — | — |

### 5.2 Key Access Patterns
1. **List all events for a user**: Query `GSI1` where `GSI1PK = OWNER#<ownerId>` (sorted newest/oldest).
2. **Load full event snapshot for optimization/dashboard**: Query base table `PK = EVENT#<eventId>` with `SK` prefixes (`METADATA`, `FAMILY#`, `GUEST#`, `REL#`, `TABLE#`). For 400 guests + 50 tables + 100 relationships (~600 items, ~200 KB total), a single paginated `Query` takes ~10–25 ms.
3. **Load all assignments for a plan**: Query base table `PK = PLAN#<planId>` and `SK begins_with ASSIGN#`.
4. **Load assignments for one table**: Query `GSI2` where `GSI2PK = PLAN#<planId>#TABLE#<tableId>`.
5. **Poll optimization job**: Query `GSI1` where `GSI1PK = JOB#<jobId>` (`Limit = 1`).
6. **Atomic manual swap / move**: `TransactWriteItems` updating 1–2 `SeatAssignment` items (`attribute_exists(PK)` + plan `version` check on `PLAN` item) + writing 1 `HistoryEntry` item.
7. **Concurrent edit protection**: Every mutable entity uses `ConditionExpression: "attribute_not_exists(version) OR version = :expectedVersion"` and increments `version = version + 1`.

---

## 6. REST API Contracts (`/api/v1`)

All endpoints require `Authorization: Bearer <Cognito_JWT>` and enforce `event.ownerId === callerSub`.

### 6.1 Standard Error Envelope
```json
{
  "error": {
    "code": "HARD_CONSTRAINT_VIOLATION",
    "message": "Manual move violates 1 hard constraint.",
    "details": [
      {
        "constraintId": "HC-02",
        "message": "Guest gst_12 conflicts with gst_89 already seated at Table 04.",
        "tableId": "tbl_04",
        "guestIds": ["gst_12", "gst_89"]
      }
    ],
    "requestId": "req_9f8a7b6c"
  }
}
```
HTTP Status Codes: `200`, `201`, `202` (async job accepted), `204`, `400` (malformed input), `401`/`403` (auth/ownership), `404`, `409` (optimistic lock version mismatch or duplicate), `422` (domain/constraint violation), `500`.

### 6.2 Endpoints Summary

| Group | Method & Path | Purpose | Request / Response Highlights |
| :--- | :--- | :--- | :--- |
| **Events** | `GET /api/v1/events` | List user's events | Returns `{ items: WeddingEvent[] }` |
| | `POST /api/v1/events` | Create event | Body: `{ name, eventDate, venueName, defaultTableCapacity }` -> `201` |
| | `GET /api/v1/events/{eventId}` | Get event + summary counts | Returns event, guest/table summary, activePlanId |
| | `PATCH /api/v1/events/{eventId}` | Update event (`version` required) | Returns updated `WeddingEvent` |
| | `DELETE /api/v1/events/{eventId}` | Delete event & scoped data | `204` |
| **Families** | `GET /api/v1/events/{eventId}/families` | List families | Returns `{ items: Family[] }` |
| | `POST /api/v1/events/{eventId}/families` | Create family | Body: `{ name, side, colorTag }` -> `201` |
| | `PATCH /api/v1/events/{eventId}/families/{familyId}` | Update family | `200` |
| | `DELETE /api/v1/events/{eventId}/families/{familyId}` | Delete family (unlinks guests) | `204` |
| **Guests** | `GET /api/v1/events/{eventId}/guests` | List/filter guests (`?rsvpStatus=&familyId=`) | Returns `{ items: Guest[] }` |
| | `POST /api/v1/events/{eventId}/guests` | Create guest | Validates enums & fields -> `201` |
| | `POST /api/v1/events/{eventId}/guests/bulk` | Bulk import up to 500 guests (CSV/JSON parsed) | Input validation + chunked `BatchWriteItem` (max 25 items/request, non-atomic) with exponential backoff retries for `UnprocessedItems`, idempotent guest IDs, and partial-failure summary -> `201` (or `207` on partial failure) |
| | `PATCH /api/v1/events/{eventId}/guests/{guestId}` | Update guest details or RSVP (`version` required) | Updates guest; logs `RSVP_UPDATED` history if RSVP changed |
| | `DELETE /api/v1/events/{eventId}/guests/{guestId}` | Delete guest & cascade relationships | `204` |
| **Relationships** | `GET /api/v1/events/{eventId}/relationships` | List conflicts & friend links | Returns `{ items: Relationship[] }` |
| | `POST /api/v1/events/{eventId}/relationships` | Create `CONFLICT` or `FRIEND` link | Normalizes `guestIdA < guestIdB`; rejects self-link -> `201` |
| | `DELETE /api/v1/events/{eventId}/relationships/{relationshipId}` | Remove relationship | `204` |
| **Tables** | `GET /api/v1/events/{eventId}/tables` | List tables | Returns `{ items: Table[] }` |
| | `POST /api/v1/events/{eventId}/tables` | Create table (`wheelchairSlots <= capacity`) | `201` |
| | `PATCH /api/v1/events/{eventId}/tables/{tableId}` | Update capacity/zone/wheelchairSlots/coords | `200` |
| | `DELETE /api/v1/events/{eventId}/tables/{tableId}` | Delete table | Rejects `409` if referenced by active locked seats unless confirmed |
| **Optimization** | `POST /api/v1/events/{eventId}/feasibility` | Synchronous dry-run feasibility pre-check | Returns `FeasibilityReport` (`200`) |
| | `POST /api/v1/events/{eventId}/optimize` | Start async `FULL` optimization job | Body: `{ seed?, weights?, timeBudgetMs?, activateOnSuccess? }` -> `202 { job }` |
| | `POST /api/v1/events/{eventId}/reoptimize` | Start async RSVP re-optimization job | Body: `{ mode: 'INCREMENTAL'|'FULL', baselinePlanId?, preserveLocked?: true, seed?, weights? }` -> `202 { job }` |
| | `GET /api/v1/events/{eventId}/jobs/{jobId}` | Poll job progress & result | Returns `OptimizationJob` (includes `resultPlanId` or `feasibilityReport`) |
| **Seating Plans** | `GET /api/v1/events/{eventId}/plans` | List all generated/saved plans | Returns `{ items: SeatingPlan[] }` |
| | `GET /api/v1/events/{eventId}/plans/{planId}` | Get plan metadata + all `SeatAssignment`s + validation summary | Full dashboard payload |
| | `POST /api/v1/events/{eventId}/plans/{planId}/activate` | Set plan as event's `activePlanId` | Validates plan first; updates event + plan statuses |
| | `POST /api/v1/events/{eventId}/plans/{planId}/validate` | Validate current plan against latest guests/tables/rules | Returns `ValidationResult` (detects drift after RSVP edits) |
| | `POST /api/v1/events/{eventId}/plans/{planId}/adjustments` | Perform manual move, swap, or lock toggle | Body: `{ type: 'MOVE'|'SWAP'|'TOGGLE_LOCK', ... , planVersion }` -> `200` or `422` |
| **History** | `GET /api/v1/events/{eventId}/history` | Paginated audit log (`?limit=50&cursor=`) | Returns `{ items: HistoryEntry[], nextCursor }` |

---

## 7. Constraint Validation Strategy (`packages/validator`)

`packages/validator` is a pure-JS module exposing three deterministic entry points:

### 7.1 `checkFeasibility({ guests, tables, relationships })` — $O(G + T + C)$ Pre-Check
Evaluates necessary conditions before launching optimization:
1. Partition guests into `confirmed`, `pending`, `declined`.
2. Verify total seats: `confirmed.length <= sum(t.capacity)`.
3. Verify wheelchair capacity: `count(g.requiresWheelchair) <= sum(t.wheelchairSlots)`.
4. Verify warm-zone capacity: `count(g.requiresWarmSeating) <= sum(t.capacity where t.zone === 'WARM')`.
5. Verify **compound intersection** capacity:
   `count(g.requiresWheelchair && g.requiresWarmSeating) <= sum(t.wheelchairSlots where t.zone === 'WARM')`.
6. Verify wheelchair-to-warm isolation: ensure remaining warm capacity after seating wheelchair+warm guests is sufficient for non-wheelchair warm guests.
7. Conflict sanity check: check if any single guest has conflicts with too many guests or if a detected greedy conflict clique among `WARM` guests exceeds the number of `WARM` tables (or overall conflict clique exceeds `tables.length`).
8. Returns `{ feasible: boolean, blockers: FeasibilityIssue[], warnings: FeasibilityIssue[], stats: {...} }`.

### 7.2 `validatePlan({ guests, tables, relationships, assignments })` — Full Verification
Runs all seven hard constraints in linear time $O(G + T + C + A)$ using hash maps:
- `HC-01` (`CAPACITY_EXCEEDED`): Checks `tableGuestCount <= table.capacity` and `0 <= table.wheelchairSlots <= table.capacity`.
- `HC-02` (`CONFLICT_SAME_TABLE`): Iterates `CONFLICT` edges and checks `guestTableMap.get(a) !== guestTableMap.get(b)`.
- `HC-03` (`WHEELCHAIR_VIOLATION`): Verifies every `requiresWheelchair` guest has `slotType === 'WHEELCHAIR'` and `1 <= seatNumber <= table.wheelchairSlots`, and per-table wheelchair guest count `<= table.wheelchairSlots`.
- `HC-04` (`WARM_SEATING_VIOLATION`): Verifies every `requiresWarmSeating` guest is assigned to a table with `zone === 'WARM'`.
- `HC-05` (`UNSEATED_CONFIRMED_GUEST` / `DUPLICATE_GUEST_ASSIGNMENT`): Verifies every `CONFIRMED` guest appears exactly once.
- `HC-06` (`NON_CONFIRMED_GUEST_SEATED`): Verifies zero `PENDING` or `DECLINED` guests appear in `assignments`.
- `HC-07` (`DUPLICATE_SEAT_SLOT` / `INVALID_SEAT_NUMBER`): Verifies unique `(tableId, seatNumber)` within `1..table.capacity`.

Returns `{ isValid: boolean, violations: HardViolation[], scoreBreakdown: ScoreBreakdown }`.

### 7.3 `validateManualAdjustment({ planState, adjustment })` — Delta Check
Used by both the React UI (instant drag-and-drop highlight) and `planService` (authoritative gate) to check `MOVE` and `SWAP` operations in $O(\text{tableSize} + \text{guestDegree})$ time before running full verification.

---

## 8. Seating Optimization Algorithm (`packages/optimizer`)

### 8.1 Design Goals & Guarantees
- **Hard-feasible guarantee**: Never outputs a plan with any `HC-01`..`HC-07` violation.
- **No global optimality guarantee**: Uses a constructive heuristic, bounded repair, and multi-start Simulated Annealing; outputs are **valid but potentially suboptimal** solutions rather than proven global optima.
- **Outcome classification**: The solver and validator explicitly distinguish:
  1. **Invalid input** (`400`/`422`): Malformed entities, invalid enums, or `wheelchairSlots > capacity`.
  2. **Proven infeasibility** (`INFEASIBLE`): Deterministic pre-check or clique/capacity analysis proves no valid assignment exists.
  3. **Search-budget exhaustion** (`FAILED` / `INFEASIBLE` with diagnostic): Constructive + bounded repair could not find a feasible placement within budget, or Simulated Annealing reached its time/iteration limit.
  4. **Valid, potentially suboptimal solution** (`SUCCEEDED`): Satisfies all `HC-01`..`HC-07` hard constraints with a high `SP-01`..`SP-05` score.
- **Scale**: Solves 400 confirmed guests across ~45–50 tables in **under 5 seconds** in Node.js 24.
- **Deterministic**: Seeded **Mulberry32 PRNG** ensures reproducible results for any `seed`.
- **Zero external dependencies**: Pure JavaScript operating on plain objects/arrays.

### 8.2 Four-Phase Optimization Pipeline

#### Phase 1: Constructive Feasible Initialization
1. Filter to `CONFIRMED` guests only (`HC-06` satisfied by construction).
2. Group/order guests by **constraint tightness (Most Constrained First)**:
   - Tier 1: `requiresWheelchair && requiresWarmSeating`
   - Tier 2: `requiresWheelchair`
   - Tier 3: `requiresWarmSeating`
   - Tier 4: High conflict-degree guests (descending conflict count)
   - Tier 5: Multi-person families (sorted by size descending, keeping family units together when feasible)
   - Tier 6: Solo guests / remaining friends
3. For each guest (or compatible family sub-block), score candidate tables that satisfy all hard constraints (`capacity`, `wheelchairSlots`, `zone === 'WARM'`, zero conflicts with already-placed guests) using a greedy soft-preference heuristic.
4. **Bounded Backtracking Repair**: If a late-placed constrained guest has no hard-feasible table because earlier unconstrained guests consumed `WARM` or `WHEELCHAIR` capacity, run a targeted swap/eviction search (1-move eviction or 2-step chain) to relocate an unconstrained guest out of a `WARM`/`WHEELCHAIR` table into a `NEUTRAL`/`DRAFT_PRONE` table. If even bounded repair cannot place all guests, emit a structured `INFEASIBLE` diagnostic.

#### Phase 2: Multi-Start Simulated Annealing (Strictly Over Feasible Space)
Once a valid initial solution $S_0$ exists, optimize soft preferences (`SP-01`..`SP-05`) while rejecting any move that violates `HC-01`..`HC-04`:
- **Fast Incremental Solver State (`state.js`)**: Maintains typed arrays / maps for `tableGuestIds`, `tableWheelchairCount`, `tableFamilyCounts`, `guestConflictNeighbors`, `guestFriendNeighbors`, enabling $O(1)$ hard-feasibility checks and $O(\text{deg})$ delta-score calculations per candidate move.
- **Four Move Operators** (sampled probabilistically):
  1. **Single-Guest Relocate (40%)**: Move guest $g$ from table $t_1$ to a compatible table $t_2$ with open capacity.
  2. **1-to-1 Guest Swap (35%)**: Swap guest $g_1 \in t_1$ with $g_2 \in t_2$ (preserves occupancy, checks zone/wheelchair/conflict validity for both).
  3. **Family Sub-Group Swap (15%)**: Move or swap an entire family sub-cluster together to escape single-guest local optima (crucial for keeping families united!).
  4. **3-Way Rotation Move (10%)**: Rotate $g_1 \to t_2, g_2 \to t_3, g_3 \to t_1$ to resolve tight table capacities.
- **Cooling Schedule & Multi-Start**:
  - Default budget: `3500 ms` across `3` deterministic restarts (with early exit if plateaued), keeping the best feasible state $S^*$ found across all iterations.
  - Acceptance probability: $\Delta E > 0$ always accepted; $\Delta E \le 0$ accepted with $\exp(\Delta E / T)$ where $T$ cools geometrically from $T_0$ to $T_{\min}$.

#### Phase 3: Within-Table Seat Slot Assignment (`seatSlotAssigner.js`)
Assigns exact `seatNumber` (`1..table.capacity`) and `slotType` (`WHEELCHAIR` vs `STANDARD`) per table:
1. Place all `requiresWheelchair` guests at the table into `1..table.wheelchairSlots` (`slotType = 'WHEELCHAIR'`).
2. Order remaining guests at the table by family cluster and friend adjacency so family members sit consecutively around the table ring.
3. Assign remaining guests first to `STANDARD` slots `(wheelchairSlots + 1)..capacity`, and only to leftover `WHEELCHAIR` slots if needed (`slotType = 'WHEELCHAIR'` slot physically used by a non-wheelchair guest's standard chair).

#### Phase 4: Assignment Explanation & Score Breakdown (`explainer.js`)
Generates structured, human-readable explanations for every `SeatAssignment`:
- Hard-constraint tags: `WARM_ZONE_REQUIRED`, `WHEELCHAIR_SLOT_ASSIGNED`.
- Soft-preference tags: `FAMILY_COHESION` (*"Seated with 4 of 4 family members"*), `FRIEND_GROUP` (*"Seated with 2 friends"*), `PREFERRED_ZONE_MATCH`, `LOCKED_BY_PLANNER`, `PRESERVED_FROM_PREVIOUS_PLAN`.

### 8.3 Soft Preference Objective Formula
$$\text{Score}(S) = w_1 \cdot \text{SP01}_{\text{family}} + w_2 \cdot \text{SP02}_{\text{friend}} + w_3 \cdot \text{SP03}_{\text{zone}} + w_4 \cdot \text{SP04}_{\text{balance}} + w_5 \cdot \text{SP05}_{\text{stability}}$$
Each component is normalized to $[0, 1]$ so the total weighted score maps cleanly to $[0, 100]$, allowing users to inspect clear category scores (e.g., *Family Cohesion: 94%, Friend Links: 88%, Zone Fit: 91%, Balance: 96%*).

---

## 9. RSVP Re-Optimization Strategy (`reoptimizer.js`)

Last-minute RSVP updates must adapt the seating chart with **minimal disruption** to already-seated guests.

### Mode A: `INCREMENTAL` (Default)
1. **Load Baseline**: Start from the `baselinePlanId` (usually `event.activePlanId`) assignments and current `guests`, `tables`, `relationships`.
2. **Prune Departures (`HC-06`)**: Remove assignments for guests whose `rsvpStatus` changed to `DECLINED` or `PENDING`. Their freed `(tableId, seatNumber)` slots become available.
3. **Audit Existing Assignments (`HC-01`..`HC-04`)**: Identify any previously seated `CONFIRMED` guest whose current assignment is now invalid (e.g., guest edited to `requiresWarmSeating = true` while at a `DRAFT_PRONE` table, table capacity reduced, or a new `CONFLICT` was added between two co-tabled guests). If a locked assignment became invalid, mark it unlocked with a warning and move the guest into the **unplaced queue**.
4. **Pin Locked Assignments**: All remaining valid assignments with `isLocked === true` are pinned and excluded from Simulated Annealing move operators.
5. **Local Placement & Repair for Unplaced/New Confirmed Guests**:
   - **Step 5a**: Try direct placement into freed/empty slots that satisfy all hard constraints and maximize family/friend affinity.
   - **Step 5b**: If no direct slot satisfies hard constraints (e.g., a new wheelchair+warm guest arrives when `WARM` wheelchair slots are occupied by non-wheelchair guests), perform targeted 1-swap / 2-swap relocations of unlocked non-wheelchair guests to open the needed slot.
   - **Step 5c**: Run a **short, stability-weighted Simulated Annealing pass** (`SP-05` weight = `30`, budget ~`1200 ms`) over unlocked guests so newly added guests can sit near their families while keeping unaffected guests at their original tables (`churnRate` typically `< 5–10%`).
6. **Compute `PlanDiff`**: Compare `baselinePlan` vs new plan to produce `{ added, removed, moved, unchanged, unlockedDueToInvalidity, churnRate }`.

### Mode B: `FULL`
Ignores prior table placements (except optionally respecting `isLocked` seats if `preserveLocked: true` is passed) and runs the full 4-phase solver from scratch, still computing `PlanDiff` against `baselinePlanId` for visibility.

---

## 10. Key Data Flows

### 10.1 Asynchronous Optimization & Re-Optimization Flow
```mermaid
sequenceDiagram
    actor Planner
    participant Web as React App (apps/web)
    participant API as API Gateway + OptTrigger Lambda
    participant SFN as Step Functions
    participant Opt as RunOptimization Lambda (packages/optimizer)
    participant Ver as VerifyAndPersist Lambda (packages/validator + persistence)
    participant DDB as DynamoDB

    Planner->>Web: Click "Optimize Seating" (or "Re-Optimize RSVPs")
    Web->>API: POST /api/v1/events/{id}/optimize (or /reoptimize)
    API->>DDB: Create OptimizationJob (status=QUEUED)
    API->>SFN: StartExecution(jobId, eventId, mode, options)
    API-->>Web: 202 Accepted { job }
    loop Poll every 1.5s until terminal state
        Web->>API: GET /api/v1/events/{id}/jobs/{jobId}
        API->>DDB: Get job record
        API-->>Web: 200 { status: RUNNING | SUCCEEDED | INFEASIBLE }
    end
    SFN->>DDB: LoadAndValidateInput -> checkFeasibility()
    alt Infeasible
        SFN->>DDB: Update Job (status=INFEASIBLE, feasibilityReport)
    else Feasible
        SFN->>Opt: RunOptimization -> optimizeSeating() / reoptimizeSeating()
        Opt-->>SFN: Candidate assignments + scoreBreakdown + diff
        SFN->>Ver: VerifyAndPersist -> validatePlan() (defense in depth)
        Ver->>DDB: Write SeatingPlan + BatchWrite SeatAssignments + HistoryEntry + Update Job (SUCCEEDED)
    end
    Web->>API: GET /api/v1/events/{id}/plans/{resultPlanId}
    API-->>Web: 200 { plan, assignments }
```

### 10.2 Manual Drag-and-Drop Adjustment Flow
```mermaid
sequenceDiagram
    actor Planner
    participant Web as React App + packages/validator
    participant API as Plans Lambda (packages/backend)
    participant DDB as DynamoDB

    Planner->>Web: Drag Guest A to Table 12 (or Swap A & B)
    Web->>Web: validateManualAdjustment() locally -> instant green/red feedback
    alt Client Preview Valid
        Planner->>Web: Confirm Drop
        Web->>API: POST /plans/{planId}/adjustments { type, guestId, targetTableId, seatNumber, planVersion }
        API->>DDB: Load Plan, Assignments, Guests, Tables, Relationships
        API->>API: Run validatePlan() on resulting state
        alt Any Hard Violation
            API-->>Web: 422 { code: "HARD_CONSTRAINT_VIOLATION", details }
        else Valid
            API->>DDB: TransactWriteItems (Update assignments + Increment plan.version + Put HistoryEntry)
            API-->>Web: 200 { updatedAssignments, scoreBreakdown, newVersion }
        end
    end
```

---

## 11. AWS Infrastructure Architecture (`infra/`)

1. **Amazon API Gateway (HTTP API v2)**:
   - Low-latency, lower-cost HTTP API with native Cognito JWT Authorizer (`$default` CORS configured for Amplify domain + `localhost` dev).
2. **AWS Lambda (Node.js 24.x, ARM64 Graviton2)**:
   - `ApiRouterFunction` (512 MB, 15s timeout): Handles REST CRUD, manual adjustments, and job trigger/polling.
   - `LoadAndValidateFunction` (512 MB, 30s timeout): Loads event snapshot and runs `checkFeasibility()`.
   - `RunOptimizationFunction` (1024 MB, 60s timeout): Runs `packages/optimizer` (allocated 1024 MB for higher vCPU share so 400-guest SA finishes rapidly).
   - `VerifyAndPersistFunction` (512 MB, 30s timeout): Re-validates via `packages/validator` and persists plan/assignments/history.
   - `MarkJobStatusFunction` (256 MB, 15s timeout): Handles `INFEASIBLE` and `FAILED` job transitions.
3. **AWS Step Functions (`OptimizationStateMachine`, Standard Workflow)**:
   - Defined in `infra/statemachine/optimization-workflow.asl.json`.
   - Provides visual execution audit, automatic retries on transient DynamoDB throttling, and clean `Catch` error handling.
4. **Amazon Cognito User Pool**:
   - Email/password sign-up & sign-in, issuing JWT ID/Access tokens containing `sub` for tenant isolation.
5. **AWS Amplify Hosting**:
   - Builds `apps/web` (`npm run build --workspace=apps/web`) and serves static SPA assets via CloudFront CDN.
6. **Observability**:
   - Structured JSON logging from all Lambdas (`requestId`, `eventId`, `jobId`, `durationMs`) to Amazon CloudWatch Logs (30-day retention).

---

## 12. Security Architecture

- **Authentication**: Cognito User Pool JWT enforced at API Gateway before Lambda invocation.
- **Authorization / Tenant Isolation**: Every backend service extracts `callerSub` from `event.requestContext.authorizer.jwt.claims.sub` and verifies `weddingEvent.ownerId === callerSub` before returning or mutating any entity.
- **Least-Privilege IAM**:
  - API Lambdas: scoped `dynamodb:GetItem`, `Query`, `PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem` on `ShaadiSeatingTable` and its 2 GSIs, plus `states:StartExecution` on `OptimizationStateMachine` only.
  - Step Functions role: `lambda:InvokeFunction` scoped strictly to the 4 workflow Lambdas.
- **Input Validation**: Strict boundary validation in `packages/domain` and `packages/backend` (max payload sizes, integer bounds, enum checks, no arbitrary code execution).
- **Data Protection**: TLS 1.2+ in transit; DynamoDB encryption at rest; no secrets committed to repo (environment variables / Cognito public client IDs only).

---

## 13. Testing Strategy

| Layer | Framework / Tool | Scope & Coverage Targets |
| :--- | :--- | :--- |
| **Domain (`packages/domain`)** | Vitest | Entity factories, `Relationship` canonical ordering (`guestA < guestB`), boundary validation errors. |
| **Validator (`packages/validator`)** | Vitest | Exhaustive unit tests for every `HC-01`..`HC-07` violation, `SP-01`..`SP-05` scoring accuracy, compound `WC+Warm` feasibility edge cases, manual move delta checks. |
| **Optimizer (`packages/optimizer`)** | Vitest + Property Tests | Constructive repair tests, determinism tests (same seed -> identical JSON output), RSVP incremental churn tests (`>= 90%` stability), and **400-guest synthetic benchmark** verifying `isValid === true` and execution time. |
| **Persistence (`packages/persistence`)** | Vitest + `aws-sdk-client-mock` | Key builder assertions, optimistic lock `ConditionalCheckFailedException` -> `ConflictError`, `TransactWriteItems` swap structure. |
| **Backend (`packages/backend`)** | Vitest + `aws-sdk-client-mock` | Handler auth/ownership enforcement (`403` on mismatched `ownerId`), `422` rejection on invalid manual swaps, Step Functions task handler contracts. |
| **Frontend (`apps/web`)** | Vitest + React Testing Library | Dashboard rendering, zone/wheelchair badges, drag-and-drop constraint feedback banner, RSVP diff modal. |

> **Verification Policy**: Tests are only reported as passing after actual execution against implemented code. No test results exist in Milestone 1.

---

## 14. Key Technical Decisions (ADRs)

1. **ADR-001 — JavaScript (ESM) + JSDoc instead of TypeScript**: Explicitly chosen per project requirements; provides zero-transpile execution in Node.js 24 while preserving IDE type checking and clear module contracts via JSDoc typedefs.
2. **ADR-002 — DynamoDB Single-Table Design with 2 GSIs**: Minimizes operational overhead and supports loading an entire 400-guest wedding event in a single fast `Query`, while `GSI2` enables table-specific seat lookups without scanning.
3. **ADR-003 — API Gateway HTTP API v2 over REST API v1**: Lower latency, ~70% lower cost, and native Cognito JWT authorizer support.
4. **ADR-004 — AWS Step Functions Standard Workflow for Optimization**: Decouples API Gateway's 29-second timeout from optimization runs, provides clean state transitions (`QUEUED -> VALIDATING -> RUNNING -> SUCCEEDED/INFEASIBLE/FAILED`), and enables defense-in-depth validation before persistence.
5. **ADR-005 — Constructive Most-Constrained-First + Multi-Start Simulated Annealing**: Ideal for 400-guest constrained combinatorial seating where exact MIP/ILP solvers require native binaries or heavy runtimes; pure JS SA + repair runs in seconds inside a standard Node.js Lambda with zero native dependencies and full determinism.
6. **ADR-006 — Non-Wheelchair Guests Permitted in Unused Wheelchair Slots**: Reflects real venue operations (wheelchair spaces are floor slots where a standard chair can be placed if unoccupied by a wheelchair user), preventing artificial capacity deadlocks while strictly reserving slots for `requiresWheelchair` guests via `HC-03`.
7. **ADR-007 — AWS SAM for IaC**: Simpler local Lambda/API testing (`sam local`) and concise serverless resource declarations tailored to Lambda + API Gateway + Step Functions + DynamoDB.

---

## 15. Development Milestones

| Milestone | Scope | Key Deliverables | Status |
| :--- | :--- | :--- | :--- |
| **M1** | **Project Architecture & Authoritative Docs** | `PROJECT_CONTEXT.md`, `PROJECT_REQUIREMENTS.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md` | **Completed (Pending Review)** |
| **M2** | **Monorepo Scaffolding & Domain Layer** | Root npm workspaces, ESLint boundary rules, Vitest config, `packages/domain` + unit tests | Not Started |
| **M3** | **Constraint Validation Engine** | `packages/validator` (`HC-01`..`HC-07`, `SP-01`..`SP-05`, feasibility pre-check, delta check) + unit tests | Not Started |
| **M4** | **Seating Optimization Engine** | `packages/optimizer` (PRNG, constructive + repair, multi-start SA, seat slot assigner, incremental RSVP re-optimizer, explanations, 400-guest benchmark) | Not Started |
| **M5** | **Persistence & Backend Services** | `packages/persistence` (DynamoDB repos) + `packages/backend` (services, HTTP & Step Functions handlers) + mocked tests | Not Started |
| **M6** | **AWS Infrastructure** | `infra/template.yaml` (SAM), `optimization-workflow.asl.json`, Cognito & IAM policies, `amplify.yml` | Not Started |
| **M7** | **Visual Seating Dashboard (Frontend)** | `apps/web` (React + Vite + Tailwind, auth, CRUD pages, interactive floor/table dashboard, drag-and-drop with live preview, RSVP diff, history/explanations) + UI tests | Not Started |
| **M8** | **Integration Verification & Release Prep** | Full workspace test pass, 400-guest E2E validation, security/accessibility review, deployment guide | Not Started |
