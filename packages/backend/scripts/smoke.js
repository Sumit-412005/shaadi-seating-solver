/**
 * Smoke test of the backend API: `npm run smoke:backend`.
 *
 * It starts the development server as `npm run dev:backend` does, on a free port, and works through the
 * API over real HTTP: first without data, then with the 400-guest sample wedding. It needs no setup, stops
 * its servers at the end, and exits with 1 if anything is not as expected. The data is in memory, so this
 * says nothing about DynamoDB or AWS.
 */
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('dev-server.js', import.meta.url));
const STARTUP_TIMEOUT_MS = 30_000;
const JOB_TIMEOUT_MS = 60_000;

let passed = 0;
let failed = 0;

/** One step. If it fails, the rest of its part is skipped, because the steps build on each other. */
async function step(name, run) {
  const start = performance.now();
  try {
    const result = await run();
    passed += 1;
    console.log(`  ok    ${name} (${(performance.now() - start).toFixed(0)} ms)`);
    return result;
  } catch (error) {
    failed += 1;
    console.log(`  FAIL  ${name}\n        ${error.message.replaceAll('\n', '\n        ')}`);
    throw error;
  }
}

/** Start the server and wait until it says where it listens. */
async function startServer(args) {
  const tokens = { planner: randomBytes(16).toString('hex'), stranger: randomBytes(16).toString('hex') };
  const child = spawn(process.execPath, [SERVER, ...args], {
    env: { ...process.env, PORT: '0', LOG_LEVEL: 'error', LOCAL_AUTH_USERS: `${tokens.planner}:planner,${tokens.stranger}:stranger` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  let errors = '';
  child.stderr.on('data', (chunk) => (errors += chunk));
  const output = { baseUrl: null, sampleEventId: null, log: [] };
  const ready = new Promise((resolve) => {
    createInterface({ input: child.stdout }).on('line', (line) => {
      output.log.push(line);
      output.baseUrl ??= /^Backend: +(\S+)/.exec(line)?.[1] ?? null;
      output.sampleEventId ??= /^Sample: +\/events\/(\S+)/.exec(line)?.[1] ?? null;
      if (output.baseUrl && (output.sampleEventId || !args.includes('--sample'))) resolve();
    });
  });
  let timer;
  const problem = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The server did not start within ${STARTUP_TIMEOUT_MS / 1000} s.`)), STARTUP_TIMEOUT_MS);
    exited.then((code) => reject(new Error(`The server ended with code ${code}. ${errors}`)));
  });
  const stop = async () => {
    child.kill();
    await exited;
  };
  try {
    await Promise.race([ready, problem]);
  } catch (error) {
    await stop();
    throw error;
  } finally {
    clearTimeout(timer);
    problem.catch(() => {});
  }
  return { ...output, tokens, stop };
}

/** Calls that insist on a status and return the body. */
function createClient({ baseUrl, tokens }) {
  const call = async (status, method, path, { body, token = tokens.planner } = {}) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    assert.equal(response.status, status, `${method} ${path} answered ${response.status} instead of ${status}: ${text.slice(0, 300)}`);
    return text === '' ? null : JSON.parse(text);
  };
  return {
    get: (path, options) => call(200, 'GET', path, options),
    post: (path, body, status = 200) => call(status, 'POST', path, { body }),
    patch: (path, body) => call(200, 'PATCH', path, { body }),
    /** A request that must be refused with this status and error code. */
    async refused(status, code, method, path, options) {
      const { error } = await call(status, method, path, options);
      assert.equal(error.code, code);
      assert.ok(error.requestId, 'The error has no request ID.');
      return error;
    },
    call,
  };
}

/** Start a job and poll it as the web app will. */
async function runJob({ get, post }, event, path, options = {}) {
  const { job } = await post(`${event}/${path}`, options, 202);
  assert.equal(job.status, 'QUEUED');
  const end = Date.now() + JOB_TIMEOUT_MS;
  while (Date.now() < end) {
    const { job: current } = await get(`${event}/jobs/${job.id}`);
    if (!['QUEUED', 'VALIDATING', 'RUNNING', 'VERIFYING'].includes(current.status)) return current;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Job ${job.id} did not end within ${JOB_TIMEOUT_MS / 1000} s.`);
}

const seatOf = (assignments, guest) => assignments.find((a) => a.guestId === guest.id);

/** Every guest has one seat, no seat is used twice, and every seat has its reasons. */
function checkSeating({ plan, assignments }, guestIds) {
  assert.deepEqual(assignments.map((a) => a.guestId).sort(), [...guestIds].sort(), 'The seated guests are not the confirmed guests.');
  assert.equal(new Set(assignments.map((a) => `${a.tableId} ${a.seatNumber}`)).size, assignments.length, 'A seat is used twice.');
  for (const a of assignments) assert.ok(a.explanations.length > 0 && a.explanationSummary, `Guest ${a.guestId} has no explanation.`);
  assert.equal(plan.validationSummary.isValid, true);
  assert.equal(plan.validationSummary.violationCount, 0);
}

async function checkWithoutSampleData(server) {
  const api = createClient(server);
  const { get, post, patch, refused, call } = api;

  await step('health check, without sign-in', async () => assert.equal((await get('/health', { token: null })).status, 'ok'));
  await step('requests without a valid token are refused', async () => {
    await refused(401, 'UNAUTHENTICATED', 'GET', '/events', { token: null });
    await refused(401, 'UNAUTHENTICATED', 'GET', '/events', { token: 'wrong-token' });
  });
  await step('the server starts without events', async () => assert.deepEqual((await get('/events')).events, []));

  const event = await step('create an event', async () => {
    const { event: created } = await post('/events', { name: 'Smoke test', eventDate: '2026-12-20' }, 201);
    assert.deepEqual((await get('/events')).events.map((e) => e.id), [created.id]);
    return `/events/${created.id}`;
  });
  await step('another user cannot see it', () => refused(403, 'FORBIDDEN', 'GET', event, { token: server.tokens.stranger }));
  await step('invalid input is refused', async () => {
    await refused(422, 'INPUT_INVALID', 'POST', `${event}/guests`, { body: { firstName: '' } });
    await refused(422, 'INPUT_INVALID', 'POST', `${event}/tables`, { body: { label: 'Table', capacity: 0 } });
  });

  const data = await step('add a family, guests, tables and relationships', async () => {
    const { family } = await post(`${event}/families`, { name: 'Rao', side: 'BRIDE' }, 201);
    const guest = async (firstName, fields) => (await post(`${event}/guests`, { firstName, ...fields }, 201)).guest;
    const grandmother = await guest('Amala', { familyId: family.id, requiresWheelchair: true, requiresWarmSeating: true });
    const bina = await guest('Bina', { familyId: family.id });
    const jay = await guest('Jay');
    const kavi = await guest('Kavi');
    const late = await guest('Hema', { familyId: family.id, rsvpStatus: 'PENDING' });
    const warm = (await post(`${event}/tables`, { label: 'Fireplace', capacity: 4, zone: 'WARM', wheelchairSlots: 1 }, 201)).table;
    const middle = (await post(`${event}/tables`, { label: 'Middle', capacity: 4 }, 201)).table;
    await post(`${event}/relationships`, { guestIdA: jay.id, guestIdB: kavi.id, type: 'CONFLICT' }, 201);
    await post(`${event}/relationships`, { guestIdA: bina.id, guestIdB: jay.id, type: 'FRIEND', priority: 2 }, 201);
    return { grandmother, bina, jay, kavi, late, warm, middle };
  });
  await step('change a guest, and refuse the same change of an outdated version', async () => {
    const path = `${event}/guests/${data.jay.id}`;
    const { guest } = await patch(path, { version: data.jay.version, preferredZone: 'NEUTRAL' });
    assert.equal(guest.preferredZone, 'NEUTRAL');
    await refused(409, 'VERSION_CONFLICT', 'PATCH', path, { body: { version: data.jay.version, preferredZone: 'WARM' } });
  });
  await step('the guests fit', async () => assert.equal((await post(`${event}/feasibility`)).report.outcome, 'FEASIBLE'));

  const draft = await step('an optimization job stores a valid, explained plan', async () => {
    const job = await runJob(api, event, 'optimize');
    assert.equal(job.status, 'SUCCEEDED');
    const result = await get(`${event}/plans/${job.resultPlanId}`);
    assert.equal(result.plan.status, 'DRAFT');
    checkSeating(result, [data.grandmother.id, data.bina.id, data.jay.id, data.kavi.id]);
    const seat = seatOf(result.assignments, data.grandmother);
    assert.deepEqual([seat.tableId, seat.slotType], [data.warm.id, 'WHEELCHAIR']);
    assert.notEqual(seatOf(result.assignments, data.jay).tableId, seatOf(result.assignments, data.kavi).tableId);
    return result;
  });
  const first = await step('activate the plan', async () => {
    await post(`${event}/plans/${draft.plan.id}/activate`, { planVersion: draft.plan.version });
    const active = await get(`${event}/plans/active`);
    assert.equal(active.plan.status, 'ACTIVE');
    assert.deepEqual(active.assignments, draft.assignments);
    return active;
  });
  await step('a late RSVP makes the plan outdated', async () => {
    const { impact } = await post(`${event}/guests/rsvp`, { updates: [{ guestId: data.late.id, rsvpStatus: 'CONFIRMED', version: data.late.version }] });
    assert.deepEqual(impact.guestsToSeat, [data.late.id]);
    const review = await post(`${event}/plans/${first.plan.id}/validate`);
    assert.deepEqual([review.isValid, review.isStale], [false, true]);
  });
  const second = await step('re-optimize incrementally and activate', async () => {
    const job = await runJob(api, event, 'reoptimize', { activateOnSuccess: true });
    assert.equal(job.status, 'SUCCEEDED');
    const active = await get(`${event}/plans/active`);
    assert.equal(active.plan.id, job.resultPlanId);
    assert.equal(active.plan.sourceMode, 'INCREMENTAL');
    checkSeating(active, [data.grandmother.id, data.bina.id, data.jay.id, data.kavi.id, data.late.id]);
    assert.equal((await get(`${event}/plans/${active.plan.id}/diff`)).summary.added, 1);
    assert.equal((await get(`${event}/plans/${first.plan.id}`)).plan.status, 'ARCHIVED');
    return active;
  });
  await step('lock a seat, refuse to move its guest, unlock it', async () => {
    const path = `${event}/plans/${second.plan.id}/adjustments`;
    const { guestId } = seatOf(second.assignments, data.grandmother);
    const { planVersion } = await post(path, { type: 'TOGGLE_LOCK', guestId, planVersion: second.plan.version });
    await refused(409, 'SEAT_LOCKED', 'POST', path, { body: { type: 'SWAP', guestIdA: guestId, guestIdB: data.bina.id, planVersion } });
    await post(path, { type: 'TOGGLE_LOCK', guestId, planVersion });
  });
  await step('refuse a move that breaks a rule, accept one that does not', async () => {
    const { plan, assignments } = await get(`${event}/plans/active`);
    const path = `${event}/plans/${plan.id}/adjustments`;
    const free = (table) => [4, 3, 2, 1].find((n) => !assignments.some((a) => a.tableId === table.id && a.seatNumber === n));
    const error = await refused(422, 'HARD_CONSTRAINT_VIOLATION', 'POST', path, {
      body: { type: 'MOVE', guestId: data.grandmother.id, toTableId: data.middle.id, toSeatNumber: free(data.middle), planVersion: plan.version },
    });
    assert.ok(error.details.some((d) => d.constraintId === 'HC-04'), JSON.stringify(error.details));
    const table = seatOf(assignments, data.bina).tableId === data.warm.id ? data.middle : data.warm;
    const moved = await post(path, { type: 'MOVE', guestId: data.bina.id, toTableId: table.id, toSeatNumber: free(table), planVersion: plan.version });
    assert.equal(seatOf(moved.updatedAssignments, data.bina).tableId, table.id);
    assert.equal((await post(`${event}/plans/${plan.id}/validate`)).isValid, true);
  });
  await step('the history has every step', async () => {
    const { entries } = await get(`${event}/history`);
    assert.deepEqual(entries.map((e) => e.action), ['MANUAL_MOVE', 'SEAT_LOCK_TOGGLED', 'SEAT_LOCK_TOGGLED', 'PLAN_ACTIVATED', 'PLAN_REOPTIMIZED', 'RSVP_UPDATED', 'PLAN_ACTIVATED', 'PLAN_GENERATED']);
  });
  await step('too many guests are reported as infeasible, with the missing seats', async () => {
    for (const firstName of ['Lata', 'Mohan', 'Nila', 'Om']) await post(`${event}/guests`, { firstName }, 201);
    const job = await runJob(api, event, 'optimize');
    assert.equal(job.status, 'INFEASIBLE');
    const blocker = job.feasibilityReport.blockers.find((b) => b.check === 'F1');
    assert.deepEqual([blocker.required, blocker.available, blocker.deficit], [9, 8, 1]);
    assert.equal(job.resultPlanId, null);
  });
  await step('delete the event', async () => {
    await call(202, 'DELETE', event);
    await refused(404, 'NOT_FOUND', 'GET', event);
    assert.deepEqual((await get('/events')).events, []);
  });
}

async function checkSampleWedding(server) {
  const api = createClient(server);
  const { get, post } = api;
  const event = `/events/${server.sampleEventId}`;

  await step('health check, without sign-in', async () => assert.equal((await get('/health', { token: null })).status, 'ok'));
  await step('the sample event has 440 guests, 48 tables and an active plan', async () => {
    const { summary } = await get(`${event}/summary`);
    assert.deepEqual([summary.guests.totalGuests, summary.guests.confirmedCount, summary.guests.pendingCount, summary.guests.declinedCount], [440, 400, 24, 16]);
    assert.equal((await get(`${event}/tables`)).tables.length, 48);
    assert.ok(summary.activePlan);
  });
  const { guests } = await get(`${event}/guests`);
  const confirmedIds = (list) => list.filter((g) => g.rsvpStatus === 'CONFIRMED').map((g) => g.id);
  const first = await step('the active plan seats all 400 confirmed guests by the rules', async () => {
    const active = await get(`${event}/plans/active`);
    checkSeating(active, confirmedIds(guests));
    const review = await post(`${event}/plans/${active.plan.id}/validate`);
    assert.deepEqual([review.isValid, review.isStale, review.violations], [true, false, []]);
    return active;
  });
  await step('five guests decline and a family of four is coming', async () => {
    const declined = guests.filter((g) => g.rsvpStatus === 'CONFIRMED').filter((_, i) => i % 75 === 5).slice(0, 5);
    const family = [...Map.groupBy(guests.filter((g) => g.rsvpStatus === 'PENDING' && g.familyId), (g) => g.familyId).values()].find((members) => members.length === 4);
    const update = (rsvpStatus) => ({ id, version }) => ({ guestId: id, rsvpStatus, version });
    const { impact } = await post(`${event}/guests/rsvp`, { updates: [...declined.map(update('DECLINED')), ...family.map(update('CONFIRMED'))] });
    assert.deepEqual([impact.seatsToRelease.length, impact.guestsToSeat.length], [5, 4]);
  });
  await step('incremental re-optimization seats 399 guests and keeps at least 90% in place', async () => {
    const job = await runJob(api, event, 'reoptimize', { activateOnSuccess: true });
    assert.equal(job.status, 'SUCCEEDED');
    const second = await get(`${event}/plans/active`);
    assert.equal(second.plan.id, job.resultPlanId);
    checkSeating(second, confirmedIds((await get(`${event}/guests`)).guests));
    const tables = new Map(first.assignments.map((a) => [a.guestId, a.tableId]));
    const both = second.assignments.filter((a) => tables.has(a.guestId));
    const kept = both.filter((a) => tables.get(a.guestId) === a.tableId).length;
    assert.equal(both.length, 395);
    assert.ok(kept / both.length >= 0.9, `Only ${kept} of ${both.length} guests stayed at their table.`);
  });
}

for (const [title, args, check] of [
  ['Server without sample data', [], checkWithoutSampleData],
  ['Server with the sample wedding (--sample)', ['--sample'], checkSampleWedding],
]) {
  console.log(title);
  const failedBefore = failed;
  let server;
  try {
    server = await step('the server starts', () => startServer(args));
    await check(server);
  } catch (error) {
    if (failed === failedBefore) {
      // Not in a step, so nothing has been reported yet.
      failed += 1;
      console.log(`  FAIL  ${error.stack}`);
    }
  } finally {
    await server?.stop();
  }
}

console.log(`\n${passed} steps passed, ${failed} failed.`);
process.exitCode = failed === 0 ? 0 : 1;
