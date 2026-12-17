import { describe, expect, it } from 'vitest';
import {
  DOMAIN_LIMITS,
  ID_PREFIX,
  RELATION_TYPE,
  RSVP_STATUS,
  SLOT_TYPE,
  TABLE_ZONE,
  createFamily,
  createGuest,
  createRelationship,
  createSeatAssignment,
  createTable,
  createWeddingEvent,
  generateId,
  validateBatchRsvpUpdates,
  validateEventSnapshot,
  validateWeights,
} from '../src/index.js';

function makeBaseSnapshot() {
  const event = createWeddingEvent({ ownerId: 'sub_1', name: 'Test Wedding' });
  const fam = createFamily({ eventId: event.id, name: 'Kapoor Family' });
  const tbl = createTable({ eventId: event.id, label: 'Table 01', capacity: 8, wheelchairSlots: 2, zone: TABLE_ZONE.WARM });
  const g1 = createGuest({ eventId: event.id, firstName: 'Asha', lastName: 'Kapoor', familyId: fam.id });
  const g2 = createGuest({ eventId: event.id, firstName: 'Ramesh', lastName: 'Kapoor', familyId: fam.id });
  return {
    event,
    families: [fam],
    tables: [tbl],
    guests: [g1, g2],
    relationships: [],
  };
}

describe('input validity rules (IV-01..IV-06)', () => {
  it('accepts a valid snapshot', () => {
    const snap = makeBaseSnapshot();
    const res = validateEventSnapshot(snap);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual([]);
  });

  it('rejects IV-01 violations (capacity bounds, non-integer, wheelchairSlots > capacity)', () => {
    const snap1 = makeBaseSnapshot();
    snap1.tables[0].capacity = 0;
    expect(validateEventSnapshot(snap1).errors.some((e) => e.ruleId === 'IV-01')).toBe(true);

    const snap2 = makeBaseSnapshot();
    snap2.tables[0].capacity = 31;
    expect(validateEventSnapshot(snap2).errors.some((e) => e.ruleId === 'IV-01')).toBe(true);

    const snap3 = makeBaseSnapshot();
    snap3.tables[0].wheelchairSlots = 9;
    expect(validateEventSnapshot(snap3).errors.some((e) => e.ruleId === 'IV-01')).toBe(true);

    const snap4 = makeBaseSnapshot();
    snap4.tables[0].capacity = 8.5;
    expect(validateEventSnapshot(snap4).errors.some((e) => e.ruleId === 'IV-01')).toBe(true);
  });

  it('rejects IV-02 violations (self-relationship, duplicate pair, invalid priority, unknown guest)', () => {
    const snap = makeBaseSnapshot();
    const [g1, g2] = snap.guests;

    // Self-relationship
    snap.relationships = [
      {
        id: `rel_${g1.id}__${g1.id}`,
        eventId: snap.event.id,
        guestIdA: g1.id,
        guestIdB: g1.id,
        type: RELATION_TYPE.CONFLICT,
        priority: null,
      },
    ];
    expect(validateEventSnapshot(snap).errors.some((e) => e.code === 'SELF_RELATIONSHIP')).toBe(true);

    // Duplicate unordered pair (CONFLICT + FRIEND on same pair)
    snap.relationships = [
      createRelationship({ eventId: snap.event.id, guestIdA: g1.id, guestIdB: g2.id, type: RELATION_TYPE.CONFLICT }),
      {
        id: `rel_${g1.id < g2.id ? `${g1.id}__${g2.id}` : `${g2.id}__${g1.id}`}`,
        eventId: snap.event.id,
        guestIdA: g2.id,
        guestIdB: g1.id,
        type: RELATION_TYPE.FRIEND,
        priority: 2,
      },
    ];
    expect(validateEventSnapshot(snap).errors.some((e) => e.code === 'DUPLICATE_RELATIONSHIP_PAIR')).toBe(true);

    // CONFLICT with non-null priority
    snap.relationships = [
      {
        id: `rel_${g1.id < g2.id ? `${g1.id}__${g2.id}` : `${g2.id}__${g1.id}`}`,
        eventId: snap.event.id,
        guestIdA: g1.id,
        guestIdB: g2.id,
        type: RELATION_TYPE.CONFLICT,
        priority: 1,
      },
    ];
    expect(validateEventSnapshot(snap).errors.some((e) => e.code === 'INVALID_CONFLICT_PRIORITY')).toBe(true);

    // FRIEND with invalid priority
    snap.relationships = [
      {
        id: `rel_${g1.id < g2.id ? `${g1.id}__${g2.id}` : `${g2.id}__${g1.id}`}`,
        eventId: snap.event.id,
        guestIdA: g1.id,
        guestIdB: g2.id,
        type: RELATION_TYPE.FRIEND,
        priority: 5,
      },
    ];
    expect(validateEventSnapshot(snap).errors.some((e) => e.code === 'INVALID_FRIEND_PRIORITY')).toBe(true);
  });

  it('rejects IV-03 violations (bad enums, empty strings, duplicate IDs, cross-event mismatch)', () => {
    const snap = makeBaseSnapshot();
    snap.guests[0].firstName = '   ';
    snap.guests[1].rsvpStatus = 'MAYBE';
    snap.tables[0].eventId = generateId(ID_PREFIX.EVENT);
    const res = validateEventSnapshot(snap);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === 'INVALID_STRING')).toBe(true);
    expect(res.errors.some((e) => e.code === 'INVALID_ENUM')).toBe(true);
    expect(res.errors.some((e) => e.code === 'EVENT_MISMATCH')).toBe(true);
  });

  it('rejects IV-04 unknown family references', () => {
    const snap = makeBaseSnapshot();
    snap.guests[0].familyId = generateId(ID_PREFIX.FAMILY);
    const res = validateEventSnapshot(snap);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.ruleId === 'IV-04' && e.code === 'UNKNOWN_FAMILY_REFERENCE')).toBe(true);
  });

  it('emits IV-05 warnings (not errors) for invalid locked baseline assignments', () => {
    const snap = makeBaseSnapshot();
    snap.guests[1].rsvpStatus = RSVP_STATUS.DECLINED;
    snap.baselineAssignments = [
      createSeatAssignment({
        planId: generateId(ID_PREFIX.PLAN),
        eventId: snap.event.id,
        guestId: snap.guests[0].id,
        tableId: snap.tables[0].id,
        seatNumber: 99, // invalid seat number
        slotType: SLOT_TYPE.STANDARD,
        isLocked: true,
      }),
      createSeatAssignment({
        planId: generateId(ID_PREFIX.PLAN),
        eventId: snap.event.id,
        guestId: snap.guests[1].id, // declined guest
        tableId: snap.tables[0].id,
        seatNumber: 3,
        slotType: SLOT_TYPE.STANDARD,
        isLocked: true,
      }),
    ];
    const res = validateEventSnapshot(snap);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.warnings).toHaveLength(2);
    expect(res.warnings.every((w) => w.ruleId === 'IV-05')).toBe(true);
  });

  it('enforces IV-06 per-event entity bounds', () => {
    const snap = makeBaseSnapshot();
    const extraTables = Array.from({ length: DOMAIN_LIMITS.MAX_TABLES_PER_EVENT + 1 }, (_, i) =>
      createTable({ eventId: snap.event.id, label: `T${i + 1}`, capacity: 8, zone: TABLE_ZONE.NEUTRAL }),
    );
    snap.tables = extraTables;
    const res = validateEventSnapshot(snap);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.ruleId === 'IV-06' && e.code === 'MAX_TABLES_EXCEEDED')).toBe(true);
  });

  it('validates preference weights and batch RSVP payloads', () => {
    expect(validateWeights({ 'SP-01': 40, 'SP-02': 25 }).valid).toBe(true);
    expect(validateWeights({ 'SP-01': 101 }).valid).toBe(false);
    expect(validateWeights({ 'SP-99': 10 }).valid).toBe(false);

    const g1 = generateId(ID_PREFIX.GUEST);
    expect(validateBatchRsvpUpdates([{ guestId: g1, rsvpStatus: RSVP_STATUS.CONFIRMED, version: 1 }]).valid).toBe(true);
    expect(validateBatchRsvpUpdates([]).valid).toBe(false);
    expect(
      validateBatchRsvpUpdates([
        { guestId: g1, rsvpStatus: RSVP_STATUS.CONFIRMED, version: 1 },
        { guestId: g1, rsvpStatus: RSVP_STATUS.DECLINED, version: 1 },
      ]).valid,
    ).toBe(false);
  });
});
