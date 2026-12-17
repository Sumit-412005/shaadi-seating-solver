# Shaadi Seating Solver — Development Log

> **Related Documents**: [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) | [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md) | [ARCHITECTURE.md](./ARCHITECTURE.md)

## Permanent Documentation Protocol

Every contributor and AI coding agent must follow this protocol on every major task:
- **Before starting**: Read all four authoritative documents, verify they reflect the repository, and treat them as the source of truth.
- **After completing**: Update any affected documents (`PROJECT_CONTEXT.md`, `PROJECT_REQUIREMENTS.md`, `ARCHITECTURE.md`), append a dated entry here, and cross-check all four documents for consistency. Never invent test results, implementation status, or deployment status.

---

## 2026-12-17 — Task 1: Complete Project Architecture & Authoritative Documentation

### Summary
Completed Milestone 1 by designing the complete system architecture for **Shaadi Seating Solver** and creating the four authoritative root documentation files. No application source code, dependencies, or AWS resources were created, per Task 1 constraints.

### Files Created
1. [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) — Project overview, 400-guest problem statement, target personas, 12 core features, 6 end-to-end user workflows, JS+JSDoc / React / AWS technology stack, current Milestone 1 status, planned setup commands, and Permanent Documentation Protocol.
2. [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md) — Functional requirements (`FR-01` through `FR-12`), formal hard constraints (`HC-01` through `HC-07`), soft preferences (`SP-01` through `SP-05`) with weights, non-functional requirements (`NFR-01` through `NFR-08`), acceptance criteria, edge-case behavior matrix, and milestone mapping.
3. [ARCHITECTURE.md](./ARCHITECTURE.md) — Seven-module clean architecture and import boundaries, planned monorepo folder structure, JSDoc domain models, DynamoDB single-table schema (`PK`, `SK`, `GSI1`, `GSI2`, optimistic locking, transactions), `/api/v1` REST API contracts, $O(G+T+C)$ feasibility pre-check and `HC-01`..`HC-07` validator design, 4-phase pure-JS seating optimization algorithm (constructive + repair, multi-start Simulated Annealing, seat slot assignment, explanations), incremental vs. full RSVP re-optimization strategy, data flow diagrams, AWS SAM + Step Functions + Cognito + Amplify design, security architecture, testing strategy, ADRs (`ADR-001`..`ADR-007`), and development milestones (`M1`..`M8`).
4. [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md) — Initialized chronological engineering log with this entry.

### Commands Executed
- `Get-ChildItem -Force -Path "<project root>"` — Confirmed empty workspace prior to creating documentation, and verified post-creation that only the four `.md` files exist in the project root.

### Tests Performed
- **None executed.** Task 1 is strictly architecture and documentation; no source code or test suites exist yet.

### Outcomes & Consistency Verification
- Verified consistent terminology across all four documents:
  - Hard constraint IDs (`HC-01`..`HC-07`), soft preference IDs (`SP-01`..`SP-05`), and functional requirement IDs (`FR-01`..`FR-12`) match across `PROJECT_REQUIREMENTS.md` and `ARCHITECTURE.md`.
  - All seven independent modules (`packages/domain`, `packages/validator`, `packages/optimizer`, `packages/persistence`, `packages/backend`, `apps/web`, `infra/`) and their strict dependency boundaries match across `PROJECT_CONTEXT.md` and `ARCHITECTURE.md`.
  - JavaScript (ES Modules + JSDoc) rather than TypeScript, and AWS SDK for JavaScript v3 are consistently specified everywhere.
  - Current status is accurately reported as Milestone 1 complete (pending user review) with zero code, dependencies, tests, or AWS deployments.

### Known Issues / Open Questions for Architecture Review
- **Seat-slot occupancy rule (`HC-03`) — RESOLVED**: Non-wheelchair guests may occupy unused `WHEELCHAIR` slots (removable standard chairs at the venue) provided all `requiresWheelchair` guests' slot requirements remain satisfied (`HC-03` in `PROJECT_REQUIREMENTS.md` and `ADR-006` in `ARCHITECTURE.md`).
- **Optimization budget**: Default AWS Lambda allocation is set to `1024 MB` with a `3500 ms` solver budget (configurable up to `15000 ms`). Confirm acceptable target wait time for the async Step Functions run.
- **Multi-event guest list sharing**: Current schema scopes guests and families strictly per `eventId` (supporting different RSVPs/tables per wedding ceremony such as Sangeet vs. Reception), with bulk import planned for reuse across events. Confirm if cross-event guest import/cloning should be prioritized for `M5`/`M7`.

### Next Steps
1. Await user review and approval of the architecture across all four documents.
2. Upon approval, begin **Milestone 2**: scaffold npm workspaces (`package.json`, ESLint module-boundary rules, Vitest config) and implement `packages/domain` with unit tests.

---

## 2026-12-17 — Task 1.5: Official Winter Hacks Brief & Documentation Corrections

### Summary
Updated all four authoritative documentation files prior to the independent architecture review to incorporate the official Winter Hacks problem statement and resolve technical, terminology, and prioritization inconsistencies. No application source code, dependencies, or AWS resources were created.

### Files Updated
1. [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) — Added the **Official Winter Hacks Problem Statement** section (source: `https://www.wemakedevs.org/aws/winter`, accessed `2026-12-17`), recording the official 400-guest winter wedding challenge, suggested AWS services (Amplify, Step Functions, Lambda), event theme, and clear distinction from project design extensions; updated runtime to **Node.js 24.x LTS** (`>= 24.0.0`); standardized relationship terminology to `FRIEND` (removed `SEAT_WITH`); replaced absolute `file:///` links with relative links.
2. [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md) — Updated `FR-08` to remove global optimality claims; restructured Section 7 to separate **Essential Hackathon MVP**, **Important Enhancements**, and **Optional Stretch Features**; replaced absolute `file:///` links with relative links.
3. [ARCHITECTURE.md](./ARCHITECTURE.md) — Updated Lambda runtime references from Node.js 20.x to **Node.js 24.x**; corrected `POST /api/v1/events/{eventId}/guests/bulk` to document `BatchWriteItem` limits (25 items/request, non-atomic, `UnprocessedItems` with exponential backoff retries, idempotency, and partial-failure recovery); updated Section 8.1 to remove global optimality guarantees and distinguish invalid input, proven infeasibility, search-budget exhaustion, and valid-but-potentially-suboptimal solutions; replaced absolute `file:///` links with relative links.
4. [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md) — Marked the `HC-03` wheelchair slot policy question as resolved; replaced absolute `file:///` links with relative links; appended this entry.

### Commands Executed
- `Select-String -Path *.md -Pattern "Node\.js 20|20\.x|20\.11|BatchWriteItem|SEAT_WITH|file:///"` — Located all instances of outdated runtime versions, bulk-write claims, `SEAT_WITH` terminology, and machine-specific links across the four documents.

### Tests Performed
- **None executed.** Documentation-only update; no source code or test suites exist yet.

### Unresolved Issues
- **Optimization budget** and **Multi-event guest list sharing** remain open questions from Task 1 for architecture review.

---

## 2026-12-18 — Task 2: Independent Architecture Review & Project Validation

### Summary
Independent review of all four authoritative documents against the official Winter Hacks brief and official AWS documentation. The review was interrupted once after the reading/research phase (checkpoint reported 26 issues, no files modified). After the user initialized Git and committed the baseline (`bc334c5`), all 26 issues were resolved in the documents. Documentation only: no application source code, dependencies, AWS resources or deployments were created.

### Sources Consulted
- **Official Winter Hacks page** — `https://www.wemakedevs.org/aws/winter` (fetched 2026-12-17): idea wording ("away from the draught", "those two uncles", "everyone wants the same warm tables", "a family RSVPs at the last minute"), suggested services (Amplify, Step Functions, Lambda), deliverables (repo, writeup, demo video under 3 minutes, no live demo), deadline (form closes midnight IST, Sun 20 Dec 2026), judging criteria, AWS-usage rule for prizes. The Judges and Rules sub-pages were **not** reviewed.
- **AWS documentation** (fetched 2026-12-17/18):
  - Lambda runtimes (`lambda-runtimes.html`): `nodejs24.x` supported (deprecation listed 2028-04-30); `nodejs26.x` and `nodejs22.x` also listed; `nodejs20.x` no longer listed; all supported runtimes support arm64.
  - Lambda quotas / timeout / memory (`gettingstarted-limits.html`, `configuration-timeout.html`, `configuration-memory.html`): timeout max 1 800 s for standard functions; memory 128–10 240 MB; 1 769 MB ≈ one vCPU; 6 MB sync payloads; 50 MB zipped / 250 MB unzipped packages.
  - Step Functions quotas (`service-quotas.html`): 256 KiB max input/output per task, state or execution.
  - DynamoDB `TransactWriteItems` API + quotas: up to 100 actions, 4 MB aggregate, no two actions on the same item; 400 KB item limit.
  - DynamoDB `BatchWriteItem` API: up to 25 put/delete requests, 16 MB, not atomic as a whole, `UnprocessedItems` + exponential backoff, no conditions, cannot put and delete the same item in one call.
  - DynamoDB transactions IAM (`transaction-apis-iam.html`): authorized via underlying `PutItem`/`UpdateItem`/`DeleteItem`/`GetItem`; `dynamodb:ConditionCheckItem` for `ConditionCheck`.
  - DynamoDB GSI page: GSIs support eventually consistent reads (no strongly consistent reads stated).
  - API Gateway HTTP API quotas: 30 s max integration timeout; 10 MB payload.

### Issues Reviewed and Corrections Made

**Group A — Critical architecture & data integrity**
1. *Step Functions 256 KiB limit* — workflow redesigned to pass only `{jobId, eventId, planId, outcome codes}`; tasks load from and write to DynamoDB (`ADR-008`, ARCHITECTURE §11.3, `AC-11`).
2. *Partially persisted plans* — staged persistence `STAGING → (verify count + validatePlan) → DRAFT → ACTIVE`; `STAGING`/`ABANDONED` never activatable; activation is a ≤ 5-action conditional transaction (ARCHITECTURE §5.5, `AC-08`).
3. *Non-deterministic wall-clock budget* — iteration/plateau budgets with a separate safety timeout recorded as `terminationReason = SAFETY_TIMEOUT`, `deterministic: false`; input canonicalization (`ADR-009`, `NFR-03`).
4. *Infeasibility misclassification* — new terminal statuses `INVALID_INPUT` and `NO_SOLUTION_FOUND`; `INFEASIBLE` only with a proof from `F1`–`F8` (REQUIREMENTS §4, `AC-03`).
5. *SA only checked HC-01..HC-04* — all moves checked for every touched guest; HC-05/06 preserved by construction, HC-07 by Phase 3, all seven re-checked by postcondition and by `VerifyStagedPlan` (ARCHITECTURE §8.4).
6. *DynamoDB consistency* — job SK changed to `JOB#<jobId>` (strongly consistent `GetItem` polling); GSI2 and guest/plan/job GSI keys removed; blind-write condition `attribute_not_exists(version) OR ...` removed; per-prefix snapshot queries (ARCHITECTURE §5.1–5.3, `ADR-002` revised).

**Group B — Requirements & optimization consistency**
7. *P0/P1 contradictions* — manual adjustments + locking → `P1`; incremental re-opt + `PlanDiff` summary → `P0`; visual diff → `P1`; change table in REQUIREMENTS §9.1.
8. *3-way rotation* — `P2` stretch operator everywhere.
9. *Weights summing to 90* — FULL weights now 40/25/20/15/0 = 100; score normalized by applicable weight sum for any weights (REQUIREMENTS §3.1–3.2).
10. *Adjacency not scored* — FR-07 now states table-level co-location is scored; seat adjacency is a best-effort Phase 3 ordering rule.
11. *Incoherent SP-04* — replaced by a single utilization metric (`min(1, fill/0.6)` averaged over used tables).
12. *Friend priority / CONFLICT priority* — `FRIEND` priority `1 NORMAL | 2 HIGH | 3 VERY_HIGH`; `CONFLICT.priority = null`; one relationship per pair (`IV-02`); same-family friend edges excluded from SP-02 to avoid double counting.
13. *Vague wheelchair-to-warm rule, wrong AC-2 example* — explicit checks `F1`–`F8` incl. `F5` (warm capacity including wheelchair overflow); AC-02 rewritten with four exact examples.
14. *Stale-plan detection* — event `dataVersion` bumped atomically with every seating-input change; plans record `inputDataVersion`; activation re-validates and conditions on it (`ADR-010`, `AC-09`).
15. *Plus-ones & pending reservations* — both deferred to `P2` (`OD-02`, `OD-03`); MVP adds spare-capacity warnings for pending guests.

**Group C — AWS, infrastructure & reliability**
16. *Event deletion* — `DELETING` status + async idempotent `CleanupEventFunction` (`P1`, ARCHITECTURE §5.8).
17. *Lambda memory/time* — optimizer Lambda 1 769 MB (one vCPU; solver is single-threaded), 120 s timeout, 60 s solver safety timeout; all performance numbers labelled as unverified targets.
18. *API timeout* — `ApiFunction` timeout 20 s vs 30 s HTTP API limit; p95 design target < 3 s; ADR-003/004 corrected (was "29 s").
19. *BatchWriteItem import* — create-only, deterministic IDs from `externalId`, client `importId` for idempotent resume, 25-item chunks, `UnprocessedItems` retry with exponential backoff + jitter, `207` partial-failure reporting (ARCHITECTURE §5.6–5.7, `ADR-011`, `AC-10`); endpoint renamed `POST /guests/bulk` → `POST /import`.
20. *Transaction limits & IAM* — transaction catalogue with action counts (max 52), duplicate-item rule, IAM via underlying actions + `ConditionCheckItem` (ARCHITECTURE §5.4, §11.4).
21. *Console vs CLI/SAM* — responsibility table (ARCHITECTURE §11.5).
22. *Testing & debugging* — 14-layer test plan and 8-step debugging protocol (ARCHITECTURE §13).

**Group D — Scope & documentation**
23. *Exports* — `FR-14`: CSV `P1` (client-side), PDF `P2`; not officially required.
24. *Workflow payload & failure recovery docs* — state contracts, retries, catch handler, idempotency, start-failure handling (ARCHITECTURE §11.3).
25. *Folder tree* — stray `packages/apps/` line and persistence indentation fixed; handlers renamed to the new workflow; `e2e/` added.
26. *Tooling/boundaries/links* — `.eslintrc.cjs` → `eslint.config.js` (flat config); `apps/web` may import `aws-amplify/auth` only, never `@aws-sdk/*`; all links relative.

### Additional Findings Corrected
- `wheelchairSlots > capacity` moved from a hard constraint (HC-01) to input validity (`IV-01`).
- `HC-07` now also checks `slotType` consistency with `seatNumber` and references to existing tables.
- Locked non-wheelchair guests in wheelchair seats reduce available wheelchair seats (feasibility + optimizer state).
- Official wording corrected ("draught", not "cold drafts"); official deliverables and deadline recorded (`DR-01`..`DR-03`); traceability table added.
- New `P0` requirements: `FR-15` (JSON import + deterministic 400-guest sample wedding — the demo data path) and `FR-16` (atomic batch RSVP).
- "Graviton2" removed (architecture stated only as `arm64`); runtime choice `nodejs24.x` kept (supported; `nodejs26.x` noted).
- Encryption statement simplified to default DynamoDB encryption at rest.
- Previous open questions resolved: optimization budget → iteration-based (`OD-01`, to calibrate in M4); multi-event sharing → `P2`.

### Decisions Finalized
`ADR-002` (revised, one GSI), `ADR-004` (revised workflow), `ADR-008` (staged plans, reference-only payloads), `ADR-009` (iteration budgets), `ADR-010` (`dataVersion`), `ADR-011` (deterministic create-only import); priority changes per REQUIREMENTS §9.1.

### Files Modified
- [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) — rewritten: official wording, submission/judging facts, scope by priority, workflows, stack, status, protocol additions.
- [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md) — rewritten: traceability, FR-01..FR-16, HC + IV rules, scoring definitions, outcome classification, NFR-01..NFR-11, DR-01..DR-03, AC-01..AC-16, edge cases, priorities + change log, open decisions OD-01..OD-08.
- [ARCHITECTURE.md](./ARCHITECTURE.md) — rewritten: modules/extension points, folder tree, models, DynamoDB design (keys, consistency, transactions, staged plans, batch writer, import, deletion), API, feasibility F1–F8, optimizer, re-optimizer, data flows, AWS infra (limits table, workflow, IAM, console vs CLI), testing & debugging, ADRs, milestones + delivery plan.
- [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md) — this entry appended; earlier entries left unchanged as history.

### Commands Executed
- `ls -la`, `wc -l *.md`, `wc -c *.md`, `find . -type f` — inspected repository contents (only the four documents).
- `git status`, `git log` — first run (before Git init): `fatal: not a git repository`; second run: branch `main`, clean tree, baseline commit `bc334c5 docs: establish initial project architecture`.
- `git diff --stat HEAD` — confirmed no changes before editing.
- Read-only web fetches of the official pages listed above (via a fetch sub-agent).
- `grep`-based consistency scans of the four documents (see below).

### Tests Performed
- **No application tests executed** — no source code exists.
- Documentation consistency scan only (stale-term and cross-reference checks across the four documents).

### Remaining Open Questions
`OD-01` solver budgets (calibrate in M4) · `OD-02` pending-seat reservation (P2) · `OD-03` plus-ones (P2) · `OD-04` `vipTier` usage · `OD-05` AWS region · `OD-06` hosted Git remote for repo + Amplify · `OD-07` deploy before deadline vs local demo · `OD-08` exact deadline interpretation (Rules page not reviewed). Also to confirm by tests: exactness claim of `F1`–`F5` (property tests vs brute force) and all performance targets (benchmark).

### Known Risks
- **Schedule**: submission closes midnight IST 20 Dec 2026; M2–M8 must fit in about two days. Cut order is defined in ARCHITECTURE §15.1.
- Performance targets are unmeasured estimates.

### Next Milestone
**M2 — Monorepo scaffolding & domain layer**: root `package.json` (npm workspaces), `eslint.config.js` with boundary rules, Vitest workspace, `packages/domain` (enums, models, ID helpers incl. deterministic import IDs, `IV-01`..`IV-06`, canonicalization, `generateSampleWedding({ seed })`) with unit tests — then M3 (validator) immediately after.

---

## 2026-12-18 — M2: Monorepo Scaffolding & Domain Layer

### Summary
Completed Milestone 2 by scaffolding the npm workspaces monorepo, configuring ESLint 10 flat configuration (`eslint.config.js`) with module-boundary `no-restricted-imports` rules and Vitest 5 (`vitest.config.js`), and implementing the pure JavaScript + JSDoc domain layer in `packages/domain` including `generateSampleWedding({ seed })` and 39 passing unit/fixture tests. No AWS resources, M3 validator logic, or M4 optimizer logic were implemented, and no git commits were created.

### Files Created / Modified
- **Root configuration**:
  - [.gitignore](./.gitignore) — ignores `node_modules/`, `coverage/`, `dist/`, `.aws-sam/`, `.env*`, logs, OS files.
  - [package.json](./package.json) — npm workspaces (`packages/*`, `apps/*`), Node `>=24` / npm `>=10` engines, scripts (`test`, `test:watch`, `test:domain`, `lint`, `check`).
  - [package-lock.json](./package-lock.json) — generated lockfile from `npm install`.
  - [eslint.config.js](./eslint.config.js) — ESLint flat config with `@eslint/js` recommended rules, ES2024 globals, and per-module `no-restricted-imports` rules enforcing `ARCHITECTURE.md` §2 (including allowing only `aws-amplify/auth` in `apps/web`).
  - [vitest.config.js](./vitest.config.js) — Vitest 5 `test.projects` configuration with the `domain` project active.
- **Workspace scaffolds**:
  - [packages/domain/package.json](./packages/domain/package.json) (`@shaadi/domain`, zero runtime dependencies)
  - [packages/validator/package.json](./packages/validator/package.json), [packages/validator/src/index.js](./packages/validator/src/index.js) (`@shaadi/validator`, placeholder for M3)
  - [packages/optimizer/package.json](./packages/optimizer/package.json), [packages/optimizer/src/index.js](./packages/optimizer/src/index.js) (`@shaadi/optimizer`, placeholder for M4)
  - [packages/persistence/package.json](./packages/persistence/package.json), [packages/persistence/src/index.js](./packages/persistence/src/index.js) (`@shaadi/persistence`, placeholder for M5)
  - [packages/backend/package.json](./packages/backend/package.json), [packages/backend/src/index.js](./packages/backend/src/index.js) (`@shaadi/backend`, placeholder for M5)
  - [apps/web/package.json](./apps/web/package.json), [apps/web/src/index.js](./apps/web/src/index.js) (`@shaadi/web`, placeholder for M7)
  - [infra/.gitkeep](./infra/.gitkeep), [e2e/.gitkeep](./e2e/.gitkeep)
- **`packages/domain/src/`**:
  - [enums.js](./packages/domain/src/enums.js) — deep-frozen enums, constraint/preference/violation/feasibility/explanation constants, `DOMAIN_LIMITS`, `DEFAULT_WEIGHTS`, `DEFAULT_OPTIMIZER_BUDGET`, `SAFETY_TIMEOUT_MS`, `ENUM_VALUE_SETS`.
  - [errors.js](./packages/domain/src/errors.js) — `DomainError`, `InputValidationError` (`422`), `ConflictError` (`409`), `NotFoundError` (`404`), `AuthorizationError` (`403`), `InternalInvariantError` (`500`).
  - [ids.js](./packages/domain/src/ids.js) — pure-JS FIPS 180-4 `sha256Bytes`/`sha256Hex`, `encodeCrockfordBase32`, `generateUlid`, `generateId`, deterministic `generateImportId` (`ADR-011`), `buildRelationshipId`, `parseRelationshipId`, `derivePlanIdFromJobId`, `parseEntityId`, `isValidEntityId`.
  - [models/](./packages/domain/src/models/index.js) — `weddingEvent.js`, `family.js`, `guest.js`, `relationship.js`, `table.js` (incl. `deriveSlotType`, `getTableSeatSlots`), `seatingPlan.js`, `seatAssignment.js`, `optimizationJob.js`, `importJob.js`, `historyEntry.js`.
  - [canonicalize.js](./packages/domain/src/canonicalize.js) — `compareIds`, `canonicalizeRelationship`, `canonicalizeAssignments`, `sortAssignmentsBySeat`, `canonicalizeSnapshot`.
  - [inputValidity.js](./packages/domain/src/inputValidity.js) — `IV-01`..`IV-06` validators (`validateTableInput`, `validateFamilyInput`, `validateGuestInput`, `validateRelationshipInput`, `validateLockedAssignments`, `validateWeights`, `validateBatchRsvpUpdates`, `validateEventSnapshot`).
  - [utils.js](./packages/domain/src/utils.js) — `getConfirmedGuests`, `getGuestFullName`, `groupGuestsByFamily`, `buildRelationshipIndexes`, `computeEventCapacitySummary`, `computeGuestDemandSummary`, `isPlanStale`, `isPlanActivatable`, `isTerminalJobStatus`, `getRingAdjacentSeats`.
  - [sampleData/wedding400.js](./packages/domain/src/sampleData/wedding400.js) — deterministic `generateSampleWedding({ seed })` (400 confirmed, 24 pending incl. 4-member pending families, 16 declined, 48 tables across `WARM`/`NEUTRAL`/`DRAFT_PRONE`, wheelchair + warm overlap, warm preference demand exceeding supply, conflicts and cross-family friends, post-validated with `validateEventSnapshot`).
  - [index.js](./packages/domain/src/index.js) — barrel exports.
- **`packages/domain/test/`**:
  - [enums.test.js](./packages/domain/test/enums.test.js) (5 tests)
  - [ids.test.js](./packages/domain/test/ids.test.js) (7 tests, incl. SHA-256 cross-check vs `node:crypto`)
  - [models.test.js](./packages/domain/test/models.test.js) (5 tests)
  - [inputValidity.test.js](./packages/domain/test/inputValidity.test.js) (8 tests)
  - [canonicalize.test.js](./packages/domain/test/canonicalize.test.js) (4 tests)
  - [utils.test.js](./packages/domain/test/utils.test.js) (3 tests)
  - [wedding400.test.js](./packages/domain/test/wedding400.test.js) (5 tests)
  - [fixtures/invalidAndInfeasible.js](./packages/domain/test/fixtures/invalidAndInfeasible.js) & [fixtures/fixtures.test.js](./packages/domain/test/fixtures/fixtures.test.js) (2 tests)
- **Authoritative docs updated**:
  - [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md), [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md), [ARCHITECTURE.md](./ARCHITECTURE.md), [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md).

### Dependencies Added
- Root `devDependencies` only: `eslint` (`^10.0.0` / installed `v10.17.0`), `@eslint/js`, `globals`, `vitest` (`^5.0.0` / installed `5.1.2`).
- `@shaadi/domain` has **zero runtime dependencies** and zero `node:*` imports so it runs identically in Node 24 and browsers.

### Commands Executed & Real Results
- `node -v; npm -v` → `v24.16.0`, `11.13.0`
- `npm install -D eslint @eslint/js globals vitest` → installed 119 packages, 0 vulnerabilities
- `npx vitest --version; npx eslint --version` → `vitest/5.1.2 win32-x64 node-v24.16.0`, `v10.17.0`
- `npm run check` (`npm run lint && npm test`) → exit code `0`:
  - `eslint .` → 0 errors, 0 warnings
  - `vitest run` → **8 test files passed, 39 tests passed** (`enums.test.js`, `ids.test.js`, `utils.test.js`, `models.test.js`, `canonicalize.test.js`, `inputValidity.test.js`, `fixtures.test.js`, `wedding400.test.js`)
- `npm run test:domain` → exit code `0`, 8 test files passed, 39 tests passed
- ESLint module-boundary negative checks (`npx eslint --stdin --stdin-filename ...`):
  - `packages/domain/src/__boundary_check__.js` importing `react`, `@shaadi/validator`, `node:fs` → all rejected with `no-restricted-imports` (exit code `1`)
  - `apps/web/src/__boundary_check__.js` importing `@aws-sdk/client-dynamodb`, `aws-amplify`, `aws-amplify/api` → all rejected with `no-restricted-imports` (exit code `1`); importing `aws-amplify/auth` → allowed (exit code `0`)

### Documentation Consistency Check
- Cross-checked all four documents:
  - `PROJECT_CONTEXT.md` updated to reflect M2 completion, installed tooling (`eslint`, `vitest`), working commands, and M3 as next milestone.
  - `PROJECT_REQUIREMENTS.md` updated to mark `FR-15` as `In Progress` (sample wedding generator implemented in M2; import API/UI pending M5/M7) and confirm `NFR-04` ESLint boundary rules are enforced; all requirement IDs (`FR-01`..`FR-16`, `HC-01`..`HC-07`, `IV-01`..`IV-06`, `SP-01`..`SP-05`) remain consistent and unchanged.
  - `ARCHITECTURE.md` updated to document `vitest.config.js` (replacing `vitest.workspace.js`), `.gitignore`, `packages/domain/src/utils.js`, `packages/domain/src/models/index.js`, `packages/domain/test/fixtures/invalidAndInfeasible.js`, workspace package names `@shaadi/*`, and M2 status `Completed`.
  - Relative markdown links verified across all four files (no machine-specific paths).

### Known Issues & Remaining Work
- `packages/validator`, `packages/optimizer`, `packages/persistence`, `packages/backend`, `apps/web`, `infra/`, and `e2e/` contain M2 scaffold placeholders only.
- `fast-check`, `aws-sdk-client-mock`, React Testing Library, and Playwright will be added in their respective milestones (M3–M8).
- Optimizer performance targets (`NFR-01`/`NFR-02`) remain unmeasured until M4.

### Next Milestone
**M3 — Constraint Validator** (`packages/validator`): implement `F1`–`F8` feasibility pre-checks, `HC-01`..`HC-07` constraint registry, `SP-01`..`SP-05` soft preference scorers + normalization, `validatePlan`, `validateAdjustment`, and unit + `fast-check` property tests.

---

## 2026-12-18 — M3: Constraint Validator (`packages/validator`)

### Summary
Completed Milestone 3 by implementing the complete deterministic constraint validation, feasibility pre-check (`F1`–`F8`), hard-constraint registry (`HC-01`..`HC-07`), soft-preference scoring (`SP-01`..`SP-05` with normalization), lock auditing, and manual adjustment validation in `packages/validator`, together with 31 unit and `fast-check` property tests (including brute-force oracle verification) and 400-guest timing measurements. No optimizer, backend, persistence, frontend, or AWS resources were implemented, and no git commits were created.

### Files Created / Modified
- **Root / workspace configuration**:
  - [package.json](./package.json) — added `fast-check` (`^5.0.1`) devDependency and `test:validator`, `measure:validator` scripts.
  - [package-lock.json](./package-lock.json) — updated lockfile.
  - [vitest.config.js](./vitest.config.js) — added `validator` project (`packages/validator/test/**/*.test.js`).
  - [packages/validator/package.json](./packages/validator/package.json) — added `"test": "vitest run"` script.
- **Test fixture correction (in `packages/domain/test/`)**:
  - [packages/domain/test/fixtures/invalidAndInfeasible.js](./packages/domain/test/fixtures/invalidAndInfeasible.js) — fixed `f5WarmOverflowDeficit` table `W1` capacity (`8` → `7`, keeping `wheelchairSlots: 3`) so that `F1`–`F4` pass and `F5` genuinely fails (`5 + (4 - 1) = 8 > 7`, deficit `1`). Domain runtime source in `packages/domain/src/` was not modified.
- **Validator source (`packages/validator/src/`)**:
  - [index.js](./packages/validator/src/index.js) — public API barrel exports.
  - [violations.js](./packages/validator/src/violations.js) — `makeViolation`, `sortViolations`, `violationKey`.
  - [context.js](./packages/validator/src/context.js) — `buildValidationContext` (canonical snapshot/assignments, lookup maps, `effectiveTableByGuest`).
  - [locks.js](./packages/validator/src/locks.js) — `auditLockedAssignments` (validates locked baseline assignments against RSVP, table, seat, duplicates, wheelchair/warm, and lock-vs-lock conflicts).
  - [feasibility.js](./packages/validator/src/feasibility.js) — `checkFeasibility` (`IV-*` check, lock seat accounting, `F1`–`F8`, warnings, stats) and `findGreedyConflictClique`.
  - [constraints/index.js](./packages/validator/src/constraints/index.js) + `hc01Capacity.js`..`hc07SeatSlots.js` — ordered registry `HARD_CONSTRAINTS`, `getHardConstraint`, `checkMoveAll`.
  - [preferences/index.js](./packages/validator/src/preferences/index.js) + `sp01Family.js`..`sp05Stability.js` + `normalize.js` — ordered registry `SOFT_PREFERENCES`, `resolveWeights`, `combineScores`.
  - [scorePlan.js](./packages/validator/src/scorePlan.js) — `scorePlan`.
  - [validatePlan.js](./packages/validator/src/validatePlan.js) — `validatePlan`.
  - [validateAdjustment.js](./packages/validator/src/validateAdjustment.js) — `validateAdjustment` (`MOVE`, `SWAP`, `TOGGLE_LOCK`).
- **Validator tests & measurement script (`packages/validator/`)**:
  - [test/helpers/builders.js](./packages/validator/test/helpers/builders.js)
  - [test/unit/feasibility.test.js](./packages/validator/test/unit/feasibility.test.js) (6 tests)
  - [test/unit/constraints.test.js](./packages/validator/test/unit/constraints.test.js) (7 tests)
  - [test/unit/preferences.test.js](./packages/validator/test/unit/preferences.test.js) (5 tests)
  - [test/unit/validatePlan.test.js](./packages/validator/test/unit/validatePlan.test.js) (2 tests)
  - [test/unit/validateAdjustment.test.js](./packages/validator/test/unit/validateAdjustment.test.js) (4 tests)
  - [test/unit/performance.test.js](./packages/validator/test/unit/performance.test.js) (2 tests)
  - [test/property/validator.property.test.js](./packages/validator/test/property/validator.property.test.js) (5 tests: valid-by-construction + shuffle determinism ×150 runs, 7 single-constraint mutation checks ×150 runs, weight/score bounds ×150 runs, brute-force `F1`–`F5` exactness oracle ×250 runs, brute-force `F1`–`F8` conflict soundness ×250 runs)
  - [scripts/measure-400.js](./packages/validator/scripts/measure-400.js)
- **Authoritative docs updated**:
  - [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md), [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md), [ARCHITECTURE.md](./ARCHITECTURE.md), [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md).

### Dependencies Added
- Root `devDependencies`: `fast-check` (`^5.0.1`) for property-based and brute-force oracle testing (`ARCHITECTURE.md` §13).
- `@shaadi/validator` continues to have `@shaadi/domain` (`0.1.0`) as its sole runtime dependency.

### Result & Violation Formats
- `ConstraintViolation`: `{ constraintId, code, message, guestIds, tableId, seatNumber }` sorted by `(HC-01..HC-07, code, tableId, seatNumber, guestIds)`.
- `checkFeasibility`: `{ outcome: 'FEASIBLE'|'INFEASIBLE'|'INVALID_INPUT', feasible, inputErrors, checks, blockers, warnings, stats }`.
- `validatePlan`: `{ isValid, violations, violationCounts, scoreBreakdown }`.
- `validateAdjustment`: `{ isValid, errors, violations, introducedViolations, assignments, affectedTableIds, scoreBreakdown }`.

### Commands Executed & Real Results
- `npm install -D fast-check` → added 2 packages, 0 vulnerabilities (`fast-check` `^5.0.1`).
- `npm run lint` (`eslint .`) → exit code `0`, 0 errors, 0 warnings.
- `npm test` (`vitest run`) → exit code `0`, **15 test files passed, 70 tests passed** (`domain`: 8 files / 39 tests; `validator`: 7 files / 31 tests).
- `npm run test:validator` → exit code `0`, **7 test files passed, 31 tests passed**.
- `npm run test:domain` → exit code `0`, **8 test files passed, 39 tests passed**.
- ESLint module-boundary negative check (`"import '@shaadi/optimizer';" | npx eslint --stdin --stdin-filename packages/validator/src/__boundary_check__.js`) → exit code `1` (`no-restricted-imports`).
- `npm run measure:validator` (Node `v24.16.0`, CPU `13th Gen Intel(R) Core(TM) i5-1340P`, default 400-guest sample wedding, 20 runs after 3 warmups, naive plan with 57 violations, `feasibilityOutcome: "FEASIBLE"`):
  - `checkFeasibility`: median `1.9 ms`, p95 `3.08 ms`, max `3.09 ms`
  - `validatePlan`: median `1.085 ms`, p95 `2.556 ms`, max `2.604 ms`
  - `scorePlan`: median `0.378 ms`, p95 `0.789 ms`, max `0.932 ms`
  - `validateAdjustment`: median `1.699 ms`, p95 `3.3 ms`, max `3.395 ms`

### Documentation Consistency Check
- Cross-checked all four documents:
  - `PROJECT_CONTEXT.md` updated for M3 completion, `fast-check`, scripts, and M4 as next milestone.
  - `PROJECT_REQUIREMENTS.md` reviewed: no requirement definitions, weights, or priorities changed; clarified empty-applicable score (`100`) and `ideal_f = 0` edge case (`1`); `FR-15` remains `In Progress`, all other FRs remain `Not Started`.
  - `ARCHITECTURE.md` updated for validator actual files, `checkMove` signature, deferred `delta`, `checkFeasibility`/`validatePlan`/`validateAdjustment` result contracts and full-revalidation decision, Layer 2–5 test status, and M3 `Completed`.
  - Relative markdown links verified across all four files.

### Known Issues & Limitations
- `F6`–`F8` conflict clique checks are sound but incomplete (verified with a 5-cycle graph on 2 tables returning `FEASIBLE` rather than false `INFEASIBLE`).
- Soft-preference incremental `delta(state, move)` methods depend on the optimizer's `state.js` and are deferred to M4.
- `validateAdjustment` runs full `O(G + T + C + A)` `validatePlan` rather than table-local incremental checks; measured at `1.699 ms` median on 400 guests, so optimization is unnecessary unless profiling indicates otherwise.
- `validatePlan` assumes callers provide an `IV`-valid snapshot (calling `checkFeasibility` or `validateEventSnapshot` enforces `IV-01`..`IV-06`).
- `packages/optimizer`, `packages/persistence`, `packages/backend`, `apps/web`, `infra/`, and `e2e/` remain M2 placeholders (M4 has not been started).

### Next Milestone
**M4 — Seating Optimizer** (`packages/optimizer`): implement Mulberry32 PRNG, incremental solver state and `delta` scorers, constructive + bounded repair initialization, simulated annealing (relocate, swap, family-block), seat assigner, incremental/full re-optimizer, `PlanDiff`, explanations, determinism tests, and 400-guest benchmark.
