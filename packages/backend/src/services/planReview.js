import { EVENT_STATUS, getConfirmedGuests, isPlanStale, validateEventSnapshot } from '@shaadi/domain';
import { validatePlan } from '@shaadi/validator';
import { eventNotFound } from './eventAccess.js';

/** The part of a score breakdown that is stored with a plan. */
export const storedScore = ({ total, components, weights }) => ({ total, components, weights });

/**
 * `SeatingPlan.validationSummary` for a validation against this snapshot.
 * @param {{ snapshot: import('../ports.js').Snapshot, assignments: Array<object>, violations: Array<object> }} validation
 */
export const validationSummaryOf = ({ snapshot, assignments, violations }) => ({
  isValid: violations.length === 0,
  violationCount: violations.length,
  confirmedCount: getConfirmedGuests(snapshot.guests).length,
  seatedCount: assignments.length,
  validatedAtDataVersion: snapshot.event.dataVersion,
});

/**
 * Compare stored plans with the current event data. Verification, activation, the validation endpoint and
 * manual adjustments all judge a plan through this module, and it leaves the judgement to `@shaadi/validator`.
 * @param {Pick<import('../ports.js').Repositories, 'events'|'plans'>} repositories
 */
export function createPlanReview({ events, plans }) {
  /**
   * The plan as it is stored, the current event data, and the plan that this one was derived from.
   * `inputErrors` are the problems of the event data itself. If there are any, the plan must not be given
   * to the validator, which relies on valid data.
   * @param {import('@shaadi/domain').SeatingPlan} plan
   */
  async function loadPlanData(plan) {
    const [snapshot, assignments, baselineAssignments] = await Promise.all([
      events.loadSnapshot(plan.eventId),
      plans.getAssignments(plan.id),
      plan.parentPlanId ? plans.getAssignments(plan.parentPlanId) : undefined,
    ]);
    if (snapshot?.event.status !== EVENT_STATUS.ACTIVE) throw eventNotFound(plan.eventId);
    return { snapshot, assignments, baselineAssignments, inputErrors: validateEventSnapshot(snapshot).errors };
  }

  return {
    loadPlanData,

    /**
     * Validate a stored plan independently of how it was made (`AC-01`, `AC-09`).
     * @param {import('@shaadi/domain').SeatingPlan} plan
     */
    async reviewPlan(plan) {
      const { inputErrors, ...data } = await loadPlanData(plan);
      const { violations, violationCounts, scoreBreakdown } =
        inputErrors.length > 0
          ? { violations: [], violationCounts: {}, scoreBreakdown: null }
          : validatePlan({ ...data, mode: plan.sourceMode, weights: plan.scoreBreakdown.weights });
      return {
        ...data,
        inputErrors,
        violations,
        violationCounts,
        scoreBreakdown: scoreBreakdown && storedScore(scoreBreakdown),
        isComplete: data.assignments.length === plan.expectedAssignmentCount,
        isValid: inputErrors.length === 0 && violations.length === 0,
        isStale: isPlanStale(plan, data.snapshot.event),
        validationSummary: validationSummaryOf({ ...data, violations }),
      };
    },
  };
}
