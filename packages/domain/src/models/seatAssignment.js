import { SLOT_TYPE } from '../enums.js';

/**
 * @typedef {Object} AssignmentExplanation
 * @property {string} code      An `EXPLANATION_TAG` value.
 * @property {string} message
 */

/**
 * @typedef {Object} SeatAssignment
 * @property {string} planId
 * @property {string} eventId
 * @property {string} guestId
 * @property {string} tableId
 * @property {number} seatNumber
 * @property {'WHEELCHAIR'|'STANDARD'} slotType
 * @property {boolean} isLocked
 * @property {Array<AssignmentExplanation>} explanations  The optimizer always sets at least one
 *   (`AC-14`); `[]` stays valid for assignments created by hand or stored earlier.
 * @property {string} updatedAt
 */

/**
 * Create a SeatAssignment entity with canonical defaults.
 * @param {Partial<SeatAssignment> & { planId: string, eventId: string, guestId: string, tableId: string, seatNumber: number }} input
 * @returns {SeatAssignment}
 */
export function createSeatAssignment(input) {
  return {
    planId: input.planId,
    eventId: input.eventId,
    guestId: input.guestId,
    tableId: input.tableId,
    seatNumber: input.seatNumber,
    slotType: input.slotType ?? SLOT_TYPE.STANDARD,
    isLocked: Boolean(input.isLocked),
    explanations: Array.isArray(input.explanations) ? [...input.explanations] : [],
    updatedAt: input.updatedAt ?? new Date().toISOString(),
  };
}
