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
