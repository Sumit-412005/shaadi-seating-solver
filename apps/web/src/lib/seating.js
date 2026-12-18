/**
 * Puts the lists of the backend together for the screens: who sits where, who has no seat, what is free.
 * Nothing here decides whether a plan is valid. That is the answer of the backend.
 */
import { RSVP_STATUS, TABLE_ZONE, buildRelationshipIndexes, getGuestFullName, getTableSeatSlots } from '@shaadi/domain';

const byId = (list) => new Map(list.map((entity) => [entity.id, entity]));

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** "Table 2" comes before "Table 10". */
export const compareText = (a, b) => collator.compare(a, b);

export const guestName = (guest) => (guest ? getGuestFullName(guest) : 'Deleted guest');

/** Two letters for a seat: "AK" for Aarav Kapoor. */
export const initialsOf = (guest) =>
  [guest?.firstName, guest?.lastName]
    .map((name) => (name ?? '').trim().charAt(0))
    .join('')
    .toUpperCase() || '?';

/**
 * @param {{ guests: Array<object>, families: Array<object>, tables: Array<object>, relationships: Array<object>, assignments: Array<object>|null }} data
 */
export function buildSeatingView({ guests, families, tables, relationships, assignments }) {
  const seats = assignments ?? [];
  const guestById = byId(guests);
  const seatOf = seatsByGuest(seats);
  const seatsAt = new Map(tables.map((table) => [table.id, new Map()]));
  for (const seat of seats) seatsAt.get(seat.tableId)?.set(seat.seatNumber, seat);
  const { conflictsByGuest, friendsByGuest } = buildRelationshipIndexes(relationships);
  const isComing = (guest) => guest?.rsvpStatus === RSVP_STATUS.CONFIRMED;
  const capacity = tables.reduce((sum, table) => sum + table.capacity, 0);
  return {
    guestById,
    familyById: byId(families),
    tableById: byId(tables),
    seatOf,
    seatsAt,
    conflictsByGuest,
    friendsByGuest,
    sortedTables: tables.toSorted((a, b) => compareText(a.label, b.label)),
    /** Confirmed guests for whom the plan has no seat. */
    unseatedGuests: guests.filter((guest) => isComing(guest) && !seatOf.has(guest.id)),
    /** Seats that the plan still holds for guests who are not coming. */
    seatsToRelease: seats.filter((seat) => !isComing(guestById.get(seat.guestId))),
    capacity,
    assigned: seats.length,
    available: capacity - seats.length,
  };
}

/** @typedef {ReturnType<typeof buildSeatingView>} SeatingView */

/** @param {Array<object>|null} assignments */
export const seatsByGuest = (assignments) => new Map((assignments ?? []).map((seat) => [seat.guestId, seat]));

/**
 * All seats of a table in order, with the guests of the plan.
 * @param {object} table
 * @param {SeatingView} view
 */
export const seatsOfTable = (table, view) =>
  getTableSeatSlots(table).map((slot) => {
    const seat = view.seatsAt.get(table.id)?.get(slot.seatNumber) ?? null;
    return { ...slot, seat, guest: seat ? (view.guestById.get(seat.guestId) ?? null) : null };
  });

/** @param {{ zone: string }} table */
export const isWarm = (table) => table.zone === TABLE_ZONE.WARM;

/**
 * The guests of a table by family, largest family first, guests without one at the end.
 * @param {object} table
 * @param {SeatingView} view
 * @returns {Array<{ family: object|null, guests: Array<{ guest: object, seat: object }> }>}
 */
export function familiesAtTable(table, view) {
  const taken = seatsOfTable(table, view).filter(({ guest }) => guest);
  const groups = Map.groupBy(taken, ({ guest }) => guest.familyId ?? null);
  return [...groups]
    .map(([familyId, members]) => ({ family: view.familyById.get(familyId) ?? null, guests: members }))
    .sort((a, b) => Number(!a.family) - Number(!b.family) || b.guests.length - a.guests.length || compareText(a.family?.name ?? '', b.family?.name ?? ''));
}

export const NEED = Object.freeze({ WHEELCHAIR: 'WHEELCHAIR', WARM: 'WARM', PREFERS_WARM: 'PREFERS_WARM', CONFLICT: 'CONFLICT' });
export const SEATED = Object.freeze({ YES: 'YES', NO: 'NO' });
export const NO_FAMILY = 'none';

const HAS_NEED = {
  [NEED.WHEELCHAIR]: (guest) => guest.requiresWheelchair,
  [NEED.WARM]: (guest) => guest.requiresWarmSeating,
  [NEED.PREFERS_WARM]: (guest) => guest.preferredZone === TABLE_ZONE.WARM,
  [NEED.CONFLICT]: (guest, view) => view.conflictsByGuest.has(guest.id),
};

/** Guests without a family or a seat come last. */
const LAST = '\uFFFF';

const SORT = {
  name: (guest) => [guestName(guest), ''],
  family: (guest, view) => [view.familyById.get(guest.familyId)?.name ?? LAST, guestName(guest)],
  table: (guest, view) => {
    const seat = view.seatOf.get(guest.id);
    return seat ? [view.tableById.get(seat.tableId)?.label ?? LAST, String(seat.seatNumber)] : [LAST, guestName(guest)];
  },
};

/** Whether every word of the search is in the name of the guest or of the family. */
const matchesSearch = (words, guest, view) => {
  const text = `${guestName(guest)} ${view.familyById.get(guest.familyId)?.name ?? ''}`.toLocaleLowerCase();
  return words.every((word) => text.includes(word));
};

const wordsOf = (search) => search.toLocaleLowerCase().split(/\s+/).filter(Boolean);

/**
 * @param {Array<object>} guests
 * @param {SeatingView} view
 * @param {{ search?: string, rsvp?: string, familyId?: string, need?: string, seated?: string, sort?: string }} filters
 */
export function filterGuests(guests, view, { search = '', rsvp, familyId, need, seated, sort = 'name' } = {}) {
  const words = wordsOf(search);
  const found = guests.filter(
    (guest) =>
      (!rsvp || guest.rsvpStatus === rsvp) &&
      (!familyId || (guest.familyId ?? NO_FAMILY) === familyId) &&
      (!need || HAS_NEED[need](guest, view)) &&
      (!seated || view.seatOf.has(guest.id) === (seated === SEATED.YES)) &&
      matchesSearch(words, guest, view),
  );
  const keyOf = SORT[sort] ?? SORT.name;
  const keys = new Map(found.map((guest) => [guest.id, keyOf(guest, view)]));
  const compareKeys = (x, y) => (x === y ? 0 : x === LAST ? 1 : y === LAST ? -1 : compareText(x, y));
  return found.sort((a, b) => {
    const [x, y] = [keys.get(a.id), keys.get(b.id)];
    return compareKeys(x[0], y[0]) || compareText(x[1], y[1]);
  });
}

/**
 * Families with their members, for the RSVP screen: first the families that still have to answer. A guest
 * without a family is a group of one.
 * @param {SeatingView} view
 * @param {{ search?: string, onlyPending?: boolean }} filters
 * @returns {Array<{ key: string, name: string, members: Array<object>, pending: number }>}
 */
export function familiesWithMembers(view, { search = '', onlyPending = false } = {}) {
  const words = wordsOf(search);
  return [...Map.groupBy(view.guestById.values(), (guest) => guest.familyId ?? guest.id)]
    .map(([key, guests]) => ({
      key,
      name: view.familyById.get(key)?.name ?? guestName(guests[0]),
      members: guests.toSorted((a, b) => compareText(guestName(a), guestName(b))),
      pending: guests.filter((guest) => guest.rsvpStatus === RSVP_STATUS.PENDING).length,
    }))
    .filter(({ name, members, pending }) => {
      const text = [name, ...members.map(guestName)].join(' ').toLocaleLowerCase();
      return (!onlyPending || pending > 0) && words.every((word) => text.includes(word));
    })
    .sort((a, b) => b.pending - a.pending || compareText(a.name, b.name));
}

/**
 * The tables that a new plan changes, with what happens at each of them.
 * @param {{ added: string[], removed: string[], moved: object[], reseated: object[] }} details  From the plan comparison of the backend.
 * @param {{ after: Map<string, object>, before: Map<string, object> }} seats  Seat by guest, in the new and in the old plan.
 * @returns {Array<{ tableId: string, arriving: string[], leaving: string[], reseated: string[] }>}
 */
export function changesByTable({ added, removed, moved, reseated }, { after, before }) {
  const changes = new Map();
  const note = (tableId, kind, guestId) => {
    if (!tableId) return;
    if (!changes.has(tableId)) changes.set(tableId, { tableId, arriving: [], leaving: [], reseated: [] });
    changes.get(tableId)[kind].push(guestId);
  };
  for (const guestId of added) note(after.get(guestId)?.tableId, 'arriving', guestId);
  for (const guestId of removed) note(before.get(guestId)?.tableId, 'leaving', guestId);
  for (const { guestId, fromTableId, toTableId } of moved) {
    note(fromTableId, 'leaving', guestId);
    note(toTableId, 'arriving', guestId);
  }
  for (const { guestId, tableId } of reseated) note(tableId, 'reseated', guestId);
  return [...changes.values()];
}
