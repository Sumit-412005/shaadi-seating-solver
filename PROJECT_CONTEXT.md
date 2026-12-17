# Shaadi Seating Solver — Project Context

> **Authoritative Documentation Set**
> This repository maintains four authoritative documents in the project root. Every contributor and AI coding agent must treat them as the single source of truth:
> - [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) — Overview, users, workflows, stack, status, setup, and documentation protocol (this file)
> - [PROJECT_REQUIREMENTS.md](./PROJECT_REQUIREMENTS.md) — Functional/non-functional requirements, constraints, preferences, acceptance criteria, edge cases
> - [ARCHITECTURE.md](./ARCHITECTURE.md) — System architecture, folder structure, models, DynamoDB schema, APIs, algorithms, AWS & testing strategy
> - [DEVELOPMENT_LOG.md](./DEVELOPMENT_LOG.md) — Chronological engineering log, verified work, test records, and next steps

---

## Official Winter Hacks Problem Statement

- **Event & Theme**: **Winter Hacks** (part of the *Bharat Builds Tour*, hosted by WeMakeDevs in collaboration with AWS Builder Center), where demonstrating meaningful AWS usage is a core evaluation criterion.
- **Official Source**: [https://www.wemakedevs.org/aws/winter](https://www.wemakedevs.org/aws/winter) (accessed `2026-12-17`)

### Core Challenge (From Official Prompt)
Participants are asked to build an application that:
- Seats approximately **400 guests** at a winter wedding.
- Gives **grandparents seating away from cold drafts**.
- Reserves **appropriate wheelchair space**.
- Keeps **specified conflicting guests at separate tables**.
- Finds a **feasible arrangement when many guests prefer the same warm tables**.
- **Adjusts the arrangement** when a family confirms attendance at the last minute.

### Officially Suggested AWS Services
- **AWS Amplify** (frontend / full-stack hosting)
- **AWS Step Functions** (workflow orchestration)
- **AWS Lambda** (serverless compute)

### Distinction: Official Prompt vs. Project Design Extensions
The official Winter Hacks brief defines the core 400-guest winter wedding seating problem and suggests Amplify, Step Functions, and Lambda. Additional capabilities in this repository—such as multi-event management, bulk CSV/JSON guest import, drag-and-drop manual seat locking, immutable `HistoryEntry` audit trails, per-guest `SeatAssignment` explanations, and `PlanDiff` churn reporting—are **project design extensions** introduced by our architecture, not requirements directly specified by the hackathon organizers.

---

## 1. Project Overview

**Shaadi Seating Solver** is a wedding seating optimization web application designed for large South Asian weddings and receptions with approximately **400 guests** across ~40–55 dining tables.

Large weddings introduce a combinatorial seating problem that spreadsheets and manual drag-and-drop tools handle poorly:
- Elderly guests and young children may require **warm seating zones** away from air-conditioning vents or venue doors (`DRAFT_PRONE` areas).
- Guests using wheelchairs require **dedicated wheelchair-accessible slots** that are physically integrated into specific tables' total seating capacity.
- Interpersonal **conflicts** (e.g., estranged relatives, divorced partners, rival family factions) must strictly be separated across different tables.
- Multi-generational **families** and **friend circles** strongly prefer to sit together.
- **Last-minute RSVP changes** (cancellations, late confirmations, plus-one additions, accessibility updates) routinely arrive hours before the event and require rapid re-optimization **without scrambling the entire room** or undoing manually locked VIP tables.

Shaadi Seating Solver solves this by combining a deterministic, independently testable JavaScript constraint validation and optimization engine with a visual React dashboard and a serverless AWS backend.

---

## 2. Target Users & Personas

| Persona | Primary Responsibilities | Key Pain Points | Primary Needs |
| :--- | :--- | :--- | :--- |
| **Wedding Planner / Coordinator** | Manages multiple wedding events (Sangeet, Mehndi, Ceremony, Reception), imports guest lists, runs optimization, handles day-of floor changes. | Rebuilding seating charts manually after late RSVPs; accidentally seating conflicting guests together or exceeding wheelchair capacity. | Fast, explainable automated layouts; instant conflict/capacity warnings; minimal-churn RSVP re-optimization. |
| **Host / Bride & Groom / Family Lead** | Reviews family groupings, marks interpersonal conflicts and friend groups, locks VIP/head tables, approves final seating plan. | Balancing delicate family politics while keeping elders comfortable and friends happy. | Clear visual dashboard grouped by family/zone; transparency into *why* each guest was placed at a table. |
| **Venue Floor Manager** *(read/operational view)* | Verifies physical table setup: warm vs. draft-prone zones, wheelchair space placement, final seat counts per table. | Last-minute seat mismatches at the venue; missing wheelchair clearances. | Accurate table-by-table seat roster showing exact wheelchair slots, zone tags, and locked seats. |

---

## 3. Major Features

1. **Wedding Event Management** — Create and manage distinct wedding events (e.g., Reception, Sangeet, Walima) with independent guest lists, table layouts, and seating plans.
2. **Guest and Family Management** — Manage ~400+ guests per event with RSVP status (`CONFIRMED`, `PENDING`, `DECLINED`), family grouping, wheelchair needs, warm-seating needs, and optional zone preferences.
3. **Dining Table and Venue Management** — Configure dining tables with capacity, shape/label, seating zone, and dedicated wheelchair slot count (included within total table capacity).
4. **Warm, Neutral, and Draft-Prone Seating Zones** — Classify venue tables into `WARM`, `NEUTRAL`, or `DRAFT_PRONE` zones and enforce strict warm-seating rules alongside soft zone preferences.
5. **Wheelchair-Accessible Seat Allocation** — Reserve dedicated wheelchair slots (`1..wheelchairSlots`) within table capacity; strictly enforce that wheelchair users only occupy wheelchair slots while allowing unused wheelchair slots to serve standard guests when needed.
6. **Conflicting Guest Restrictions** — Define symmetric conflict pairs (`CONFLICT`) that are strictly prohibited from sharing a table.
7. **Family and Friend Seating Preferences** — Group family members (`familyId`) and friend links (`FRIEND` with priority 1–3) together when hard constraints allow.
8. **Automatic Seating Optimization** — Generate constraint-compliant, high-scoring seating plans asynchronously via AWS Step Functions using a pure-JS multi-start Simulated Annealing + constructive repair engine.
9. **Visual Seating Dashboard** — Interactive React + Tailwind CSS floor/table dashboard showing table occupancy, zones, wheelchair slots, conflict/preference indicators, and guest filters.
10. **Last-Minute RSVP Re-Optimization** — Re-optimize an active plan after RSVP updates using an **incremental minimal-churn mode** (default) or a full re-solve, producing a clear before/after diff report.
11. **Manual Seating Adjustments** — Drag-and-drop or move/swap guests between tables and seats with real-time client-side constraint feedback, server-authoritative validation, and optional seat locking (`isLocked`).
12. **Seating History and Assignment Explanations** — Maintain immutable seating plan snapshots, audit history entries, plan diffs, and human-readable per-guest placement explanations (e.g., *"Seated with 5/5 Sharma family members; assigned to WARM zone as required"*).

---

## 4. Core User Workflows

1. **Event & Venue Setup**: Planner creates a Wedding Event, defines Dining Tables (capacity, wheelchair slots, zone: `WARM` / `NEUTRAL` / `DRAFT_PRONE`), and optionally positions them on the visual floor grid.
2. **Guest, Family & Relationship Setup**: Planner adds or bulk-imports ~400 guests, assigns families, flags `requiresWheelchair` and `requiresWarmSeating`, sets RSVP statuses, and records `CONFLICT` and `FRIEND` relationships.
3. **Feasibility Check & Auto-Optimization**: Planner triggers optimization (`POST /api/v1/events/{eventId}/optimize`). The system runs an immediate feasibility check, launches the Step Functions optimization workflow, polls job progress, and displays the newly generated `SeatingPlan` with score breakdown and per-guest explanations.
4. **Review & Manual Adjustments**: Planner/Host inspects the visual dashboard, locks VIP/head table assignments (`isLocked: true`), and performs manual drag-and-drop swaps. Invalid moves (e.g., creating a conflict or violating warm seating) are blocked immediately with specific constraint violation messages.
5. **Last-Minute RSVP Change & Incremental Re-Optimization**: Guests switch between `CONFIRMED`, `PENDING`, and `DECLINED`. Planner triggers `POST /api/v1/events/{eventId}/reoptimize` in `INCREMENTAL` mode. Newly declined/pending guests are removed, newly confirmed guests are placed into freed or minimally swapped slots, locked seats remain untouched, and a `PlanDiff` summarizes exact changes (`added`, `removed`, `moved`, `unchanged`, `churnRate`).
6. **History & Audit Review**: Planner inspects past plan versions, compares score improvements, and reviews per-guest explanations and adjustment history before exporting or finalizing the floor plan.

---

## 5. Technology Stack & Architectural Principles

| Layer | Technology Choice | Notes |
| :--- | :--- | :--- |
| **Language** | **JavaScript (ES Modules) + JSDoc** | Strictly JavaScript rather than TypeScript across all packages and frontend. |
| **Frontend** | React, Vite, JavaScript, Tailwind CSS | Hosted on **AWS Amplify Hosting**. Never imports AWS SDK directly. |
| **Backend Compute** | Node.js 24.x LTS (ESM), AWS Lambda (ARM64) | Stateless API handlers and Step Functions task handlers. |
| **API Layer** | Amazon API Gateway (HTTP API v2) | Secured with Amazon Cognito User Pool JWT Authorizer. |
| **Orchestration** | AWS Step Functions (Standard Workflow) | Orchestrates input loading, feasibility check, optimization, verification, and persistence. |
| **Database** | Amazon DynamoDB (Single-Table Design) | `PAY_PER_REQUEST` billing, PITR enabled, accessed via **AWS SDK for JavaScript v3**. |
| **IaC** | AWS SAM (`template.yaml` + ASL JSON) | Reproducible serverless stack definition. |
| **Testing** | Vitest, React Testing Library, `aws-sdk-client-mock` | Unit, property-based, integration, and 400-guest benchmark tests. |

### Core Architectural Principles
- **Seven Independent Modules**: `packages/domain`, `packages/validator`, `packages/optimizer`, `packages/persistence`, `packages/backend`, `apps/web`, and `infra/` communicate strictly through explicit interfaces.
- **Framework- & Cloud-Free Optimizer**: `packages/optimizer` depends **only** on `packages/domain` and `packages/validator`. It has zero dependency on React, Vite, DynamoDB, Lambda, or any AWS SDK, making it 100% deterministic and locally testable.
- **Hard Constraints Are Inviolable**: Soft preferences never override hard constraints (`HC-01` through `HC-07`). Both the optimizer and the persistence gate enforce full validation before any plan is saved.

---

## 6. Current Project Status

| Aspect | Status |
| :--- | :--- |
| **Current Milestone** | **Milestone 1 — Complete Project Architecture & Authoritative Documentation** |
| **Completed Work** | Complete system design, requirements specification, domain/DB/API/algorithm/AWS architecture, and documentation protocol established in the 4 root `.md` files. |
| **Application Source Code** | Not yet created (per Task 1 scope). |
| **Dependencies Installed** | None (per Task 1 scope). |
| **AWS Resources / Deployment** | None created or deployed (per Task 1 scope). |
| **Test Execution** | None executed yet (no source code exists). |

---

## 7. Planned Setup Instructions (For Milestone 2+)

> [!NOTE]
> The repository currently contains only the four authoritative architecture documents. The commands and workspace layout below describe the **planned** setup once Milestone 2 (Monorepo Scaffolding) begins.

### Prerequisites (Planned)
- **Node.js**: `>= 24.0.0` (LTS) and `npm >= 10.x`
- **AWS CLI v2** and **AWS SAM CLI** (for backend local invocation and deployment in Milestones 5–8)
- **Git**

### Planned Local Development Commands
```powershell
# 1. Install workspace dependencies (Milestone 2+)
npm install

# 2. Run pure-JS unit tests for domain, validator, and optimizer (no AWS required)
npm test

# 3. Run 400-guest optimizer benchmark suite (Milestone 4+)
npm run test:benchmark

# 4. Start the React + Vite frontend dev server (Milestone 7+)
npm run dev --workspace=apps/web
```

---

## 8. Permanent Documentation Protocol

This protocol is a permanent engineering requirement for all human developers and AI coding agents working on Shaadi Seating Solver.

### Before Every Major Development Task
1. **Read** all four authoritative documents (`PROJECT_CONTEXT.md`, `PROJECT_REQUIREMENTS.md`, `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`).
2. **Verify** that they reflect the current repository state.
3. **Use** them as the project source of truth (never deviate from defined schemas, IDs, or boundaries without updating the docs).

### After Every Completed Task
1. **Update `PROJECT_CONTEXT.md`** if project functionality, setup instructions, technologies, or milestone status changed.
2. **Update `PROJECT_REQUIREMENTS.md`** if requirements, acceptance criteria, scope, or feature status changed.
3. **Update `ARCHITECTURE.md`** if system design, domain models, database schema, APIs, algorithms, infrastructure, or technical decisions changed.
4. **Append a dated entry to `DEVELOPMENT_LOG.md`** describing the work completed, files changed, commands executed, tests actually performed, observed results, known issues, and next steps.
5. **Cross-check all four documents** for consistency (IDs, entity names, routes, module boundaries, status).

### Truthfulness Rule
- If a document does not need a substantive change after a task, verify it and explicitly report in `DEVELOPMENT_LOG.md` that it remains current.
- **Never** invent test results, implementation status, deployment status, or performance metrics.
