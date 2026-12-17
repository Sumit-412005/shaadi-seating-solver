# Shaadi Seating Solver — Project Requirements

> **Related Documents**: [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) | [ARCHITECTURE.md](./ARCHITECTURE.md) | [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md)

---

## 1. Functional Requirements (Mapped to Core Features)

All feature implementation statuses are currently **Not Started** (Milestone 1 — Architecture & Documentation).

| ID | Core Feature | Requirement Description | Priority | Status |
| :--- | :--- | :--- | :--- | :--- |
| **FR-01** | **Wedding Event Management** | Authenticated users shall create, read, update, list, and archive/delete wedding events (e.g., Mehndi, Sangeet, Ceremony, Reception) with name, event date, venue name, default table capacity, and optimization settings. | `P0` | Not Started |
| **FR-02** | **Guest & Family Management** | Users shall create, edit, delete, search, filter, and bulk-import guests and families. Each guest shall store `firstName`, `lastName`, `rsvpStatus` (`CONFIRMED`, `PENDING`, `DECLINED`), optional `familyId`, `requiresWheelchair`, `requiresWarmSeating`, optional `preferredZone`, `dietaryNotes`, and `vipTier`. | `P0` | Not Started |
| **FR-03** | **Dining Table & Venue Management** | Users shall create, edit, delete, and position dining tables for an event, specifying `label`, `capacity` (must be `>= 1`), `wheelchairSlots` (`0 <= wheelchairSlots <= capacity`), `zone`, optional `shape` (`ROUND`, `RECTANGLE`, `HEAD`), and optional floor coordinates (`positionX`, `positionY`). | `P0` | Not Started |
| **FR-04** | **Warm, Neutral & Draft-Prone Zones** | Every table shall be assigned exactly one physical zone: `WARM`, `NEUTRAL`, or `DRAFT_PRONE`. Guests with `requiresWarmSeating = true` shall only be seated in `WARM` tables; other guests may express a soft `preferredZone`. | `P0` | Not Started |
| **FR-05** | **Wheelchair-Accessible Seat Allocation** | Tables shall declare `wheelchairSlots` representing dedicated accessible positions included **within** `capacity` (e.g., capacity 10 with 2 wheelchair slots = 2 `WHEELCHAIR` slots + 8 `STANDARD` slots = 10 total seats). Confirmed wheelchair guests must receive a `WHEELCHAIR` slot (`1..wheelchairSlots`). Non-wheelchair guests may use an unoccupied `WHEELCHAIR` slot (removable chair) so table capacity is not wasted, provided all wheelchair guests' needs are met. | `P0` | Not Started |
| **FR-06** | **Conflicting Guest Restrictions** | Users shall define symmetric `CONFLICT` relationships between any two distinct guests in the same event (with optional `reason`). Conflicting pairs must never share a table. | `P0` | Not Started |
| **FR-07** | **Family & Friend Seating Preferences** | Users shall group guests into families (`familyId`) and define symmetric `FRIEND` (seat-together) relationships with priority `1` (normal), `2` (high), or `3` (must-try soft). The optimizer shall reward co-locating family members and friends at the same table and adjacent seats. | `P0` | Not Started |
| **FR-08** | **Automatic Seating Optimization** | Users shall trigger asynchronous optimization for an event. The system shall first run a deterministic feasibility pre-check, then compute a high-scoring, hard-constraint-compliant `SeatingPlan` for ~400 guests via AWS Step Functions (without guaranteeing global optimality), persist the plan, and expose job status (`QUEUED`, `VALIDATING`, `RUNNING`, `SUCCEEDED`, `INFEASIBLE`, `FAILED`). | `P0` | Not Started |
| **FR-09** | **Visual Seating Dashboard** | The React SPA shall render an interactive table layout and guest sidebar showing table occupancy (`assigned / capacity`), zone badges (`WARM`/`NEUTRAL`/`DRAFT_PRONE`), wheelchair slots, lock indicators, family color/tags, conflict alerts, and search/filter controls (by RSVP status, family, unassigned, wheelchair, warm seating). | `P0` | Not Started |
| **FR-10** | **Last-Minute RSVP Re-Optimization** | Users shall update guest RSVP statuses individually or in batch and trigger re-optimization in either `INCREMENTAL` mode (default — preserves locked seats and minimizes table moves) or `FULL` mode. The system shall return a structured `PlanDiff` detailing `added`, `removed`, `moved`, `unchanged`, and `churnRate`. | `P0` | Not Started |
| **FR-11** | **Manual Seating Adjustments** | Users shall drag-and-drop or select-and-move/swap guests between tables or specific seat slots, and toggle `isLocked` on individual assignments. The UI shall preview constraint validation immediately via `packages/validator`, and the backend shall atomically validate and persist valid changes while rejecting any move that violates a hard constraint. | `P0` | Not Started |
| **FR-12** | **Seating History & Assignment Explanations** | Every optimization run, re-optimization, manual adjustment, and plan activation shall create an immutable audit entry in `HistoryEntry`. Every `SeatAssignment` shall include structured `explanations` (tags + human-readable reasons) explaining why the guest was placed at that table/slot. | `P1` | Not Started |

---

## 2. Hard Constraints (`HC-01` through `HC-07`)

Hard constraints are **strict invariants**. A seating plan is valid **if and only if** zero hard-constraint violations exist. **Hard constraints must never be sacrificed to improve soft preferences.**

| ID | Constraint Name | Formal Specification | Violation Condition |
| :--- | :--- | :--- | :--- |
| **HC-01** | **Table Capacity Never Exceeded** | For every table $t \in T$: $\|\{a \in A \mid a.\text{tableId} = t.\text{id}\}\| \le t.\text{capacity}$. Dedicated wheelchair slots are included within $t.\text{capacity}$ ($0 \le t.\text{wheelchairSlots} \le t.\text{capacity}$). | Assigned guest count at table $t$ exceeds $t.\text{capacity}$, or $t.\text{wheelchairSlots} > t.\text{capacity}$. |
| **HC-02** | **No Conflicting Pairs at Same Table** | For every conflict relationship $(u, v) \in C$: if both $u$ and $v$ are assigned, then $a(u).\text{tableId} \ne a(v).\text{tableId}$. | Any two guests linked by a `CONFLICT` relationship share the same `tableId`. |
| **HC-03** | **Wheelchair-Accessible Seat Allocation** | For every confirmed guest $g$ with $g.\text{requiresWheelchair} = \text{true}$: $a(g).\text{slotType} = \text{'WHEELCHAIR'}$ and $1 \le a(g).\text{seatNumber} \le t.\text{wheelchairSlots}$. Furthermore, for every table $t$: $\|\{g \in \text{table}(t) \mid g.\text{requiresWheelchair}\}\| \le t.\text{wheelchairSlots}$. *(Note: Non-wheelchair guests may occupy an unused wheelchair slot $1..t.\text{wheelchairSlots}$ if needed for capacity, because venues treat wheelchair slots as spaces where a standard chair can be placed or removed.)* | A wheelchair-requiring guest is placed in a `STANDARD` slot (`seatNumber > t.wheelchairSlots`), or total wheelchair guests at table $t$ exceed $t.\text{wheelchairSlots}$. |
| **HC-04** | **Warm-Seating Requirement** | For every confirmed guest $g$ with $g.\text{requiresWarmSeating} = \text{true}$: the assigned table $t$ must satisfy $t.\text{zone} = \text{'WARM'}$. | A guest with `requiresWarmSeating = true` is placed at a `NEUTRAL` or `DRAFT_PRONE` table. |
| **HC-05** | **Every Confirmed Guest Seated Exactly Once** | For every guest $g$ with $g.\text{rsvpStatus} = \text{'CONFIRMED'}$: $\|\{a \in A \mid a.\text{guestId} = g.\text{id}\}\| = 1$. | A confirmed guest has `0` assignments or `> 1` assignments. |
| **HC-06** | **Pending & Declined Guests Unassigned** | For every guest $g$ with $g.\text{rsvpStatus} \in \{\text{'PENDING'}, \text{'DECLINED'}\}$: $\|\{a \in A \mid a.\text{guestId} = g.\text{id}\}\| = 0$. | Any `PENDING` or `DECLINED` guest appears in `SeatAssignment` records. |
| **HC-07** | **Unique Seat Slot Allocation** | For every table $t$ and seat number $s \in [1, t.\text{capacity}]$: at most one guest assignment holds $(t.\text{id}, s)$, and $1 \le s \le t.\text{capacity}$. | Two or more assignments reference the same `(tableId, seatNumber)`, or `seatNumber` is out of range `[1, t.capacity]`. |

---

## 3. Soft Preferences (`SP-01` through `SP-05`)

Soft preferences determine the **quality score** (`0` to `100` normalized composite score, plus per-category breakdown) among valid hard-feasible plans.

| ID | Preference Name | Default Weight | Objective & Scoring Semantics |
| :--- | :--- | :--- | :--- |
| **SP-01** | **Keep Families Together** | `40` (fresh) / `30` (incremental) | Maximize co-location of guests sharing the same `familyId`. For a family of size $k$ and max table capacity $M$: ideal is $\lceil k / M \rceil$ tables, with no isolated singleton member (`size = 1` at a table when $k > 1$) unless forced by hard constraints (e.g., intra-family conflict or warm-seating split). |
| **SP-02** | **Keep Friends Together** | `25` (fresh) / `20` (incremental) | Reward each satisfied symmetric `FRIEND` relationship $(u, v)$ where $a(u).\text{tableId} = a(v).\text{tableId}$, scaled by relationship `priority` (`1`, `2`, `3`). |
| **SP-03** | **Respect Preferred Seating Zones** | `15` (fresh) / `10` (incremental) | For guests with `preferredZone` set (and not already constrained by `requiresWarmSeating`), reward matching `table.zone === guest.preferredZone`; apply mild penalty for placing non-requesting guests in `DRAFT_PRONE` when `NEUTRAL` space is available. |
| **SP-04** | **Balance Table Occupancy** | `10` (fresh) / `10` (incremental) | Minimize variance in occupancy ratio (`assigned / capacity`) across used tables and penalize creating nearly empty tables (e.g., `< 40%` full) when consolidation is feasible. |
| **SP-05** | **Preserve Existing Assignments (RSVP Re-Opt)** | `0` (fresh) / `30` (incremental) | In `INCREMENTAL` re-optimization, penalize moving any unchanged confirmed guest from their baseline `tableId` (heavy penalty) or `seatNumber` (light penalty). Assignments with `isLocked = true` are treated as pinned unless they directly violate a newly introduced hard constraint. |

---

## 4. Non-Functional Requirements

| ID | Category | Requirement | Target / Measurement |
| :--- | :--- | :--- | :--- |
| **NFR-01** | **Optimization Performance (400 Guests)** | Full optimization for 400 confirmed guests, 45–50 tables, 50+ families, 40+ conflicts, 60+ friend links must complete comfortably within AWS Lambda limits. | Pure-JS solver execution target: **<= 5 seconds** (configurable budget up to 15s); Step Functions end-to-end target: **<= 20 seconds**. |
| **NFR-02** | **Incremental Re-Opt Speed** | Last-minute RSVP changes (1–20 guest status changes) in `INCREMENTAL` mode must complete rapidly. | Pure-JS incremental repair target: **<= 1.5 seconds**. |
| **NFR-03** | **Determinism & Reproducibility** | Given identical input snapshots and the same `seed`, `packages/optimizer` must produce **bit-for-bit identical** assignments, scores, and explanations. | Verified via automated determinism tests in Vitest. |
| **NFR-04** | **Module Independence** | `packages/domain`, `packages/validator`, and `packages/optimizer` must have zero imports from React, Vite, DOM APIs, or AWS SDK. | Enforced by package dependencies and automated lint/import boundary checks. |
| **NFR-05** | **Security & Tenant Isolation** | All API endpoints (except health/auth) must authenticate via Cognito JWT. Every query and mutation must verify `event.ownerId === callerSub`. | 100% of API routes protected; IAM roles follow least privilege. |
| **NFR-06** | **Reliability & Data Integrity** | Manual seat adjustments and plan activation must be atomic and protected against concurrent overwrites. | DynamoDB `TransactWriteItems` + integer `version` optimistic locking (`ConditionalCheckFailedException` -> HTTP `409 Conflict`). |
| **NFR-07** | **Usability & Accessibility** | Visual seating dashboard must be responsive on desktop/tablet, support keyboard navigation for seat moves, and clearly distinguish zones/wheelchair status without relying solely on color (use icons + text badges). | WCAG 2.1 AA contrast & iconography compliance. |
| **NFR-08** | **Cost Efficiency (Serverless)** | Idle cost near zero; pay-per-use DynamoDB, HTTP API v2, ARM64 Lambdas, and Amplify Hosting. | DynamoDB `PAY_PER_REQUEST`, single-table design minimizing GSIs (2 GSIs). |

---

## 5. Acceptance Criteria

1. **Hard Constraint Zero-Tolerance**: For any valid output returned by `optimizeSeating` or `reoptimizeSeating` and any accepted manual adjustment, `validatePlan()` returns `isValid: true` and `violations: []`.
2. **Infeasibility Detection**: When hard constraints cannot be satisfied (e.g., 12 wheelchair guests but only 8 `wheelchairSlots` across `WARM`+all tables, or 25 warm-seating guests with only 20 `WARM` seats), the feasibility pre-check reports `feasible: false` with exact deficit counts and actionable remediation hints before running Simulated Annealing.
3. **400-Guest Scale**: A realistic 400-guest synthetic wedding dataset (including multi-generational families, wheelchair+warm overlap guests, conflict clusters, and friend groups) optimizes within budget with zero hard violations.
4. **RSVP Churn Control**: Changing 5 guests from `CONFIRMED` to `DECLINED` and 4 guests from `PENDING` to `CONFIRMED` on a 400-guest plan in `INCREMENTAL` mode keeps `>= 90%` of unaffected guests at their existing tables (whenever feasible) and leaves all valid `isLocked` assignments untouched.
5. **Manual Swap Atomicity**: Attempting a manual swap that creates a conflict or exceeds warm/wheelchair limits is rejected with HTTP `422` and detailed violation objects, leaving DynamoDB unchanged; valid swaps update both assignments and log a `HistoryEntry` atomically.
6. **Explanation Completeness**: Every `SeatAssignment` returned by the optimizer contains at least one structured explanation tag and a concise human-readable summary string.

---

## 6. Edge Cases & Expected System Behavior

| Edge Case | Expected Behavior |
| :--- | :--- |
| **Compound Requirement (`requiresWheelchair && requiresWarmSeating`)** | Guest must be placed at a table that **both** has `zone === 'WARM'` AND has an available `WHEELCHAIR` slot. Feasibility pre-check validates compound capacity separately (`count(WC && Warm) <= sum(t.wheelchairSlots where t.zone === 'WARM')`), not just marginal totals. |
| **Non-Wheelchair Guest in Wheelchair Slot** | Permitted **only** when doing so does not displace any wheelchair guest (`sum(wheelchairGuestsAtTable) <= t.wheelchairSlots` and `totalGuestsAtTable <= t.capacity`). Optimizer prefers `STANDARD` slots first for non-wheelchair guests and only uses remaining `WHEELCHAIR` slots if needed. |
| **Family Larger Than Single Table Capacity** | E.g., a 16-person family when max table capacity is 10. System must **not** fail; it splits the family across the minimum number of tables ($\ge 2$), avoiding a 15+1 or 9+1 singleton split (prefers balanced sub-groups like 8+8 or 6+5+5) and seating sub-groups at adjacent/nearby tables when possible. |
| **Intra-Family Conflict** | Two members of the same `familyId` have a `CONFLICT` relationship. `HC-02` overrides `SP-01`; the optimizer places them at separate tables and splits remaining family members around them without failing. |
| **Conflict Clique Larger Than Table Count** | E.g., 5 mutually conflicting guests when only 4 tables exist (or only 2 `WARM` tables exist for 3 mutually conflicting `requiresWarmSeating` guests). Feasibility pre-check or constructive solver detects graph-coloring impossibility and reports `INFEASIBLE` with the conflicting guest IDs/sub-group. |
| **Locked Seat Becomes Invalid After RSVP/Guest Edit** | E.g., a locked guest is edited to `requiresWarmSeating = true` while locked at a `DRAFT_PRONE` table, or locked guest is marked `DECLINED`. During re-optimization: `DECLINED`/`PENDING` locked guests are unassigned (`HC-06` wins); invalid locked guests are unlocked and relocated (`HC-01..HC-04` win) with a `WARNING` recorded in `PlanDiff` and `HistoryEntry`. |
| **Zero Confirmed Guests or Zero Tables** | `0` confirmed guests -> valid empty plan (`0` assignments) or clear `NO_CONFIRMED_GUESTS` warning; `> 0` confirmed guests and `0` tables -> `INFEASIBLE` with `INSUFFICIENT_TOTAL_CAPACITY`. |
| **Sudden RSVP Surge Exceeding Capacity** | Late confirmations push confirmed count above total capacity (`405` guests for `400` seats). Feasibility pre-check rejects optimization immediately with exact deficit (`shortfall: 5`) without corrupting the active plan. |
| **Empty / Single-Seat Manual Swap vs. Occupied Swap** | Moving a guest to an empty seat updates 1 assignment; swapping two guests updates both atomically (`TransactWriteItems`); moving a guest to a `LOCKED` target seat is rejected unless the user explicitly unlocks or forces swap via confirm flag. |
| **Concurrent Dashboard Edits** | Two browser tabs edit the same plan concurrently. Optimistic locking (`version` mismatch) returns HTTP `409 Conflict` so the second client refreshes rather than silently overwriting the first user's changes. |

---

## 7. Feature Prioritization & Milestone Mapping

To preserve the complete product vision without treating every advanced capability as a day-one blocker, features are separated into three release tiers:

| Release Tier | Scope & Features | Target Milestones |
| :--- | :--- | :--- |
| **Essential Hackathon MVP** | Core domain models (`WeddingEvent`, `Guest`, `Family`, `Table`, `Relationship`, `SeatingPlan`), `HC-01`..`HC-07` & `SP-01`..`SP-05` validator, feasibility pre-check, pure-JS constructive + Simulated Annealing optimizer, DynamoDB single-table persistence, Step Functions + Lambda + API Gateway + Cognito backend, basic React + Vite + Tailwind visual dashboard, manual table/seat adjustments, and RSVP re-optimization. | Milestones 2–7 |
| **Important Enhancements** | Incremental minimal-churn `PlanDiff` reporting, seat locking (`isLocked`), per-guest assignment explanations, immutable `HistoryEntry` audit log, and chunked CSV/JSON bulk guest import (up to 500 guests). | Milestones 4, 5, 7 |
| **Optional Stretch Features** | Cross-event guest list cloning, advanced floor-canvas coordinate positioning, 3-way rotation SA moves, and custom soft-preference weight tuning UI. | Milestone 8 / Post-MVP |
