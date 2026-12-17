import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  OPTIMIZATION_MODE,
  RELATION_TYPE,
  RSVP_STATUS,
  SLOT_TYPE,
  TABLE_ZONE,
  VIOLATION_CODE,
} from '@shaadi/domain';
import { checkFeasibility, scorePlan, validatePlan } from '../../src/index.js';
import {
  makeTestAssignment,
  makeTestEvent,
  makeTestFamily,
  makeTestGuest,
  makeTestRelationship,
  makeTestTable,
} from '../helpers/builders.js';

const ZONES = [TABLE_ZONE.WARM, TABLE_ZONE.NEUTRAL, TABLE_ZONE.DRAFT_PRONE];

/**
 * fast-check arbitrary producing a valid-by-construction seating instance (snapshot + assignments).
 */
const validInstanceArb = fc
  .record({
    tableSpecs: fc.array(
      fc.record({
        capacity: fc.integer({ min: 1, max: 5 }),
        wcRatio: fc.integer({ min: 0, max: 5 }),
        zone: fc.constantFrom(...ZONES),
      }),
      { minLength: 1, maxLength: 4 },
    ),
    familyCount: fc.integer({ min: 0, max: 3 }),
    extraNonConfirmed: fc.integer({ min: 0, max: 3 }),
    occupyMask: fc.array(fc.boolean(), { minLength: 20, maxLength: 20 }),
    prefZones: fc.array(fc.constantFrom(null, ...ZONES), { minLength: 20, maxLength: 20 }),
    familyChoices: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 20, maxLength: 20 }),
    conflictSalt: fc.integer({ min: 0, max: 1000 }),
  })
  .map((raw) => {
    const event = makeTestEvent(900, 'Property Event');
    const families = Array.from({ length: raw.familyCount }, (_, i) => makeTestFamily(event.id, i + 1));
    const tables = raw.tableSpecs.map((spec, idx) =>
      makeTestTable(event.id, idx + 1, {
        capacity: spec.capacity,
        wheelchairSlots: Math.min(spec.wcRatio, spec.capacity),
        zone: spec.zone,
      }),
    );

    const guests = [];
    const assignments = [];
    const tableOfGuest = new Map();
    let guestIdx = 1;

    // Seat a valid subset of confirmed guests on distinct valid slots
    let maskPos = 0;
    for (const table of tables) {
      for (let seat = 1; seat <= table.capacity; seat++) {
        const occupy = raw.occupyMask[maskPos % raw.occupyMask.length];
        const prefZone = raw.prefZones[maskPos % raw.prefZones.length];
        const famChoice = raw.familyChoices[maskPos % raw.familyChoices.length];
        maskPos += 1;
        if (!occupy) continue;

        const isWcSlot = seat <= table.wheelchairSlots;
        const requiresWheelchair = isWcSlot && (guestIdx + raw.conflictSalt) % 2 === 0;
        const requiresWarmSeating = table.zone === TABLE_ZONE.WARM && (guestIdx + raw.conflictSalt) % 3 === 0;
        const familyId =
          families.length > 0 && famChoice > 0 ? families[(famChoice - 1) % families.length].id : null;

        const guest = makeTestGuest(event.id, guestIdx++, {
          familyId,
          rsvpStatus: RSVP_STATUS.CONFIRMED,
          requiresWheelchair,
          requiresWarmSeating,
          preferredZone: prefZone,
        });
        guests.push(guest);
        tableOfGuest.set(guest.id, table.id);
        assignments.push(
          makeTestAssignment({ eventId: event.id, guestId: guest.id, table, seatNumber: seat }),
        );
      }
    }

    // Add unseated PENDING / DECLINED guests
    for (let i = 0; i < raw.extraNonConfirmed; i++) {
      guests.push(
        makeTestGuest(event.id, guestIdx++, {
          rsvpStatus: i % 2 === 0 ? RSVP_STATUS.PENDING : RSVP_STATUS.DECLINED,
        }),
      );
    }

    // Add conflict edges only between guests seated at DIFFERENT tables
    const relationships = [];
    for (let i = 0; i < guests.length; i++) {
      for (let j = i + 1; j < guests.length; j++) {
        const tA = tableOfGuest.get(guests[i].id);
        const tB = tableOfGuest.get(guests[j].id);
        if (tA && tB && tA !== tB && (i + j + raw.conflictSalt) % 5 === 0) {
          relationships.push(
            makeTestRelationship(event.id, guests[i].id, guests[j].id, RELATION_TYPE.CONFLICT),
          );
        }
      }
    }

    return {
      snapshot: { event, families, tables, guests, relationships },
      assignments,
      tableOfGuest,
    };
  });

/**
 * Exhaustive backtracking feasibility solver for tiny instances (<= 6 confirmed guests, <= 3 tables).
 * Ground-truth oracle for F1-F5 exactness (conflict-free) and F1-F8 soundness (with conflicts).
 */
function isBruteForceFeasible(snapshot) {
  const confirmed = snapshot.guests.filter((g) => g.rsvpStatus === RSVP_STATUS.CONFIRMED);
  const tables = snapshot.tables;
  const conflicts = new Map();
  for (const r of snapshot.relationships) {
    if (r.type !== RELATION_TYPE.CONFLICT) continue;
    if (!conflicts.has(r.guestIdA)) conflicts.set(r.guestIdA, new Set());
    if (!conflicts.has(r.guestIdB)) conflicts.set(r.guestIdB, new Set());
    conflicts.get(r.guestIdA).add(r.guestIdB);
    conflicts.get(r.guestIdB).add(r.guestIdA);
  }

  const counts = new Array(tables.length).fill(0);
  const wcCounts = new Array(tables.length).fill(0);
  const occupants = Array.from({ length: tables.length }, () => []);

  function backtrack(idx) {
    if (idx === confirmed.length) return true;
    const guest = confirmed[idx];
    const guestConflicts = conflicts.get(guest.id);

    for (let tIdx = 0; tIdx < tables.length; tIdx++) {
      const table = tables[tIdx];
      if (counts[tIdx] + 1 > table.capacity) continue;
      if (guest.requiresWarmSeating && table.zone !== TABLE_ZONE.WARM) continue;
      if (guest.requiresWheelchair && wcCounts[tIdx] + 1 > table.wheelchairSlots) continue;

      let conflictHit = false;
      if (guestConflicts) {
        for (const otherId of occupants[tIdx]) {
          if (guestConflicts.has(otherId)) {
            conflictHit = true;
            break;
          }
        }
      }
      if (conflictHit) continue;

      counts[tIdx] += 1;
      if (guest.requiresWheelchair) wcCounts[tIdx] += 1;
      occupants[tIdx].push(guest.id);

      if (backtrack(idx + 1)) return true;

      occupants[tIdx].pop();
      if (guest.requiresWheelchair) wcCounts[tIdx] -= 1;
      counts[tIdx] -= 1;
    }
    return false;
  }

  return backtrack(0);
}

describe('validator property-based tests (fast-check)', () => {
  it('accepts every valid-by-construction plan with zero violations and preserves determinism under shuffling', () => {
    fc.assert(
      fc.property(validInstanceArb, ({ snapshot, assignments }) => {
        const res1 = validatePlan({ snapshot, assignments });
        expect(res1.isValid).toBe(true);
        expect(res1.violations).toEqual([]);

        const shuffled = {
          event: snapshot.event,
          families: [...snapshot.families].reverse(),
          tables: [...snapshot.tables].reverse(),
          guests: [...snapshot.guests].reverse(),
          relationships: [...snapshot.relationships].reverse(),
        };
        const res2 = validatePlan({
          snapshot: shuffled,
          assignments: [...assignments].reverse(),
        });
        expect(res2).toEqual(res1);
      }),
      { numRuns: 150 },
    );
  });

  it('detects injected single-constraint mutations on valid instances', () => {
    fc.assert(
      fc.property(
        validInstanceArb.filter((inst) => inst.assignments.length >= 1),
        ({ snapshot, assignments }) => {
          // 1. Drop first assignment -> UNSEATED_CONFIRMED_GUEST
          const dropped = validatePlan({ snapshot, assignments: assignments.slice(1) });
          expect(dropped.isValid).toBe(false);
          expect(dropped.violations.some((v) => v.code === VIOLATION_CODE.UNSEATED_CONFIRMED_GUEST)).toBe(true);

          // 2. Mark first seated guest PENDING -> NON_CONFIRMED_GUEST_SEATED
          const firstGuestId = assignments[0].guestId;
          const pendingSnap = {
            ...snapshot,
            guests: snapshot.guests.map((g) =>
              g.id === firstGuestId ? { ...g, rsvpStatus: RSVP_STATUS.PENDING } : g,
            ),
          };
          const pendingRes = validatePlan({ snapshot: pendingSnap, assignments });
          expect(pendingRes.isValid).toBe(false);
          expect(pendingRes.violations.some((v) => v.code === VIOLATION_CODE.NON_CONFIRMED_GUEST_SEATED)).toBe(true);

          // 3. Force first guest requiresWarmSeating on a non-WARM table -> WARM_SEATING_VIOLATION
          const nonWarmAssign = assignments.find(
            (a) => snapshot.tables.find((t) => t.id === a.tableId)?.zone !== TABLE_ZONE.WARM,
          );
          if (nonWarmAssign) {
            const warmSnap = {
              ...snapshot,
              guests: snapshot.guests.map((g) =>
                g.id === nonWarmAssign.guestId ? { ...g, requiresWarmSeating: true } : g,
              ),
            };
            const warmRes = validatePlan({ snapshot: warmSnap, assignments });
            expect(warmRes.violations.some((v) => v.code === VIOLATION_CODE.WARM_SEATING_VIOLATION)).toBe(true);
          }

          // 4. Force guest in STANDARD seat to require wheelchair -> WHEELCHAIR_VIOLATION
          const stdAssign = assignments.find((a) => a.slotType === SLOT_TYPE.STANDARD);
          if (stdAssign) {
            const wcSnap = {
              ...snapshot,
              guests: snapshot.guests.map((g) =>
                g.id === stdAssign.guestId ? { ...g, requiresWheelchair: true } : g,
              ),
            };
            const wcRes = validatePlan({ snapshot: wcSnap, assignments });
            expect(wcRes.violations.some((v) => v.code === VIOLATION_CODE.WHEELCHAIR_VIOLATION)).toBe(true);
          }

          // 5. Duplicate a seat slot if at least 2 assignments exist
          if (assignments.length >= 2) {
            const dupSeatAssignments = assignments.map((a, idx) =>
              idx === 1
                ? {
                    ...a,
                    tableId: assignments[0].tableId,
                    seatNumber: assignments[0].seatNumber,
                    slotType: assignments[0].slotType,
                  }
                : a,
            );
            const dupRes = validatePlan({ snapshot, assignments: dupSeatAssignments });
            expect(dupRes.violations.some((v) => v.code === VIOLATION_CODE.DUPLICATE_SEAT_SLOT)).toBe(true);
          }

          // 6. Add conflict between two same-table guests if any table has >= 2 seated
          const byTable = new Map();
          for (const a of assignments) {
            const list = byTable.get(a.tableId) ?? [];
            list.push(a.guestId);
            byTable.set(a.tableId, list);
          }
          const shared = [...byTable.values()].find((list) => list.length >= 2);
          if (shared) {
            const [ga, gb] = shared;
            const conflictSnap = {
              ...snapshot,
              relationships: [
                ...snapshot.relationships.filter(
                  (r) =>
                    !((r.guestIdA === ga && r.guestIdB === gb) || (r.guestIdA === gb && r.guestIdB === ga)),
                ),
                makeTestRelationship(snapshot.event.id, ga, gb, RELATION_TYPE.CONFLICT),
              ],
            };
            const conflictRes = validatePlan({ snapshot: conflictSnap, assignments });
            expect(conflictRes.violations.some((v) => v.code === VIOLATION_CODE.CONFLICT_SAME_TABLE)).toBe(true);
          }

          // 7. Exceed capacity of table 0 by adding extra confirmed seated guest
          const t0 = snapshot.tables[0];
          const extraGuest = makeTestGuest(snapshot.event.id, 999);
          const extraAssignments = Array.from({ length: t0.capacity + 1 }, (_, idx) =>
            makeTestAssignment({
              eventId: snapshot.event.id,
              guestId: idx === 0 ? extraGuest.id : makeTestGuest(snapshot.event.id, 900 + idx).id,
              table: t0,
              seatNumber: Math.min(t0.capacity, idx + 1),
            }),
          );
          const capGuests = extraAssignments.map((a, idx) =>
            makeTestGuest(snapshot.event.id, 900 + idx, { id: a.guestId }),
          );
          const capRes = validatePlan({
            snapshot: { event: snapshot.event, families: [], tables: [t0], guests: capGuests, relationships: [] },
            assignments: extraAssignments,
          });
          expect(capRes.violations.some((v) => v.code === VIOLATION_CODE.CAPACITY_EXCEEDED)).toBe(true);
        },
      ),
      { numRuns: 150 },
    );
  });

  it('always produces scores in [0, 100] and components in [0, 1] or null for any integer weights 0..100', () => {
    const weightsArb = fc.record({
      'SP-01': fc.integer({ min: 0, max: 100 }),
      'SP-02': fc.integer({ min: 0, max: 100 }),
      'SP-03': fc.integer({ min: 0, max: 100 }),
      'SP-04': fc.integer({ min: 0, max: 100 }),
      'SP-05': fc.integer({ min: 0, max: 100 }),
    });

    fc.assert(
      fc.property(
        validInstanceArb,
        weightsArb,
        fc.constantFrom(OPTIMIZATION_MODE.FULL, OPTIMIZATION_MODE.INCREMENTAL),
        ({ snapshot, assignments }, weights, mode) => {
          const score = scorePlan({
            snapshot,
            assignments,
            mode,
            weights,
            baselineAssignments: assignments,
          });
          expect(score.total).toBeGreaterThanOrEqual(0);
          expect(score.total).toBeLessThanOrEqual(100);
          for (const val of Object.values(score.components)) {
            if (val !== null) {
              expect(val).toBeGreaterThanOrEqual(0);
              expect(val).toBeLessThanOrEqual(1);
            }
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it('confirms F1-F5 exactness against brute-force solver on tiny conflict-free instances (ARCHITECTURE §7.1)', () => {
    const tinyNoConflictArb = fc.record({
      tables: fc.array(
        fc.record({
          capacity: fc.integer({ min: 1, max: 3 }),
          wc: fc.integer({ min: 0, max: 3 }),
          zone: fc.constantFrom(...ZONES),
        }),
        { minLength: 1, maxLength: 3 },
      ),
      guests: fc.array(
        fc.record({
          requiresWheelchair: fc.boolean(),
          requiresWarmSeating: fc.boolean(),
        }),
        { minLength: 0, maxLength: 6 },
      ),
    });

    fc.assert(
      fc.property(tinyNoConflictArb, ({ tables, guests }) => {
        const event = makeTestEvent(950, 'Oracle');
        const snap = {
          event,
          families: [],
          tables: tables.map((t, i) =>
            makeTestTable(event.id, i + 1, {
              capacity: t.capacity,
              wheelchairSlots: Math.min(t.wc, t.capacity),
              zone: t.zone,
            }),
          ),
          guests: guests.map((g, i) => makeTestGuest(event.id, i + 1, g)),
          relationships: [],
        };

        const feas = checkFeasibility({ snapshot: snap });
        const oracle = isBruteForceFeasible(snap);
        expect(feas.feasible).toBe(oracle);
      }),
      { numRuns: 250 },
    );
  });

  it('confirms F1-F8 soundness with conflicts: INFEASIBLE implies brute-force finds no solution', () => {
    const tinyWithConflictArb = fc.record({
      tables: fc.array(
        fc.record({
          capacity: fc.integer({ min: 1, max: 3 }),
          wc: fc.integer({ min: 0, max: 3 }),
          zone: fc.constantFrom(...ZONES),
        }),
        { minLength: 1, maxLength: 3 },
      ),
      guests: fc.array(
        fc.record({
          requiresWheelchair: fc.boolean(),
          requiresWarmSeating: fc.boolean(),
        }),
        { minLength: 2, maxLength: 6 },
      ),
      edgeMask: fc.array(fc.boolean(), { minLength: 15, maxLength: 15 }),
    });

    fc.assert(
      fc.property(tinyWithConflictArb, ({ tables, guests, edgeMask }) => {
        const event = makeTestEvent(951, 'Soundness');
        const builtGuests = guests.map((g, i) => makeTestGuest(event.id, i + 1, g));
        const relationships = [];
        let edgeIdx = 0;
        for (let i = 0; i < builtGuests.length; i++) {
          for (let j = i + 1; j < builtGuests.length; j++) {
            if (edgeMask[edgeIdx++ % edgeMask.length]) {
              relationships.push(
                makeTestRelationship(event.id, builtGuests[i].id, builtGuests[j].id, RELATION_TYPE.CONFLICT),
              );
            }
          }
        }

        const snap = {
          event,
          families: [],
          tables: tables.map((t, i) =>
            makeTestTable(event.id, i + 1, {
              capacity: t.capacity,
              wheelchairSlots: Math.min(t.wc, t.capacity),
              zone: t.zone,
            }),
          ),
          guests: builtGuests,
          relationships,
        };

        const feas = checkFeasibility({ snapshot: snap });
        if (feas.outcome === 'INFEASIBLE') {
          expect(isBruteForceFeasible(snap)).toBe(false);
        }
      }),
      { numRuns: 250 },
    );
  });
});
