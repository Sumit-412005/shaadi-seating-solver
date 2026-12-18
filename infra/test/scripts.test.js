/** The parts of the AWS scripts that can be tested without AWS. */
import { describe, expect, test, vi } from 'vitest';
import { summarizeHistory, summarizeJobs, summarizeLambdaReports, summarizeTimes, toTable } from '../scripts/lib/measurements.js';
import { SetupError, requireProjectSession } from '../scripts/lib/session.js';

describe('the check before a script changes something in AWS', () => {
  const account = '123456789012';
  const clientOf = (Arn) => ({ send: vi.fn(async () => ({ Arn })) });

  test('refuses the root user', async () => {
    const error = await requireProjectSession({ client: clientOf(`arn:aws:iam::${account}:root`), env: {} }).catch((e) => e);
    expect(error).toBeInstanceOf(SetupError);
    expect(error.message).toMatch(/root user/);
  });

  test.each(['AWS_REGION', 'AWS_DEFAULT_REGION'])('refuses another region in %s before it asks AWS anything', async (name) => {
    const client = clientOf(`arn:aws:iam::${account}:user/deployer`);
    await expect(requireProjectSession({ client, env: { [name]: 'us-east-1' } })).rejects.toThrow(/only in ap-south-1/);
    expect(client.send).not.toHaveBeenCalled();
  });

  test('explains a missing session', async () => {
    const client = { send: () => Promise.reject(Object.assign(new Error('x'), { name: 'CredentialsProviderError' })) };
    await expect(requireProjectSession({ client, env: {} })).rejects.toThrow(/aws login/);
  });

  test.each([
    [`arn:aws:iam::${account}:user/someone`, 'IAM user'],
    [`arn:aws:sts::${account}:assumed-role/deployer/someone`, 'role'],
  ])('accepts %s without printing who it is', async (arn, kind) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(await requireProjectSession({ client: clientOf(arn), env: { AWS_REGION: 'ap-south-1' } })).toEqual({ region: 'ap-south-1' });
      expect(log.mock.calls).toEqual([[`AWS session: ${kind}, region ap-south-1`]]);
    } finally {
      log.mockRestore();
    }
  });
});

describe('measurements', () => {
  test('requests are grouped by route, without refused ones', () => {
    const request = (path, ms, status = 200) => ({ method: 'GET', path, ms, status });
    const requests = [request('/events/evt_1/plans/pln_1', 30), request('/events/evt_2/plans/pln_2?limit=1', 10), request('/events/evt_2/plans/active', 5), request('/events', 99, 401)];
    expect(summarizeTimes(requests)).toEqual([
      ['GET /events/{id}/plans/active', 1, 5, 5, 5],
      ['GET /events/{id}/plans/{id}', 2, 10, 30, 30],
    ]);
  });

  test('an execution has a duration, state transitions, task times and a largest payload', () => {
    const at = (ms) => new Date(1_000_000 + ms);
    const entered = (name, ms, input, type = 'TaskStateEntered') => ({ type, timestamp: at(ms), stateEnteredEventDetails: { name, input } });
    const exited = (name, ms, output) => ({ type: 'TaskStateExited', timestamp: at(ms), stateExitedEventDetails: { name, output } });
    const history = [
      { type: 'ExecutionStarted', timestamp: at(0) },
      entered('A', 10, '{}'),
      { type: 'TaskSucceeded', timestamp: at(100) },
      exited('A', 110, '{"a":"ä"}'),
      entered('B', 110, '{"a":"ä"}', 'ChoiceStateEntered'),
      entered('C', 120, '{}'),
      exited('C', 150, '{}'),
      { type: 'ExecutionSucceeded', timestamp: at(160) },
    ];
    expect(summarizeHistory(history)).toEqual({ totalMs: 160, transitions: 3, largestPayloadBytes: 10, states: [{ name: 'A', ms: 100 }, { name: 'C', ms: 30 }] });
  });

  test('jobs are grouped by mode, with median, 95th percentile and maximum of their times', () => {
    const job = (mode, ms) => ({ mode, totalMs: ms + 100, execution: { totalMs: ms }, solverMs: ms / 10 });
    expect(summarizeJobs([job('INCREMENTAL', 50), job('FULL', 300), job('FULL', 100), job('FULL', 200)])).toEqual([
      ['FULL', 3, '300 / 400 / 400', '200 / 300 / 300', '20 / 30 / 30'],
      ['INCREMENTAL', 1, '150 / 150 / 150', '50 / 50 / 50', '5 / 5 / 5'],
    ]);
  });

  test('Lambda reports are grouped by function, with cold starts', () => {
    const report = (stream, metrics) => ({
      logStreamName: `2026/12/19/${stream}[$LATEST]0123`,
      message: JSON.stringify({ type: 'platform.report', record: { metrics: { memorySizeMB: 512, maxMemoryUsedMB: 100, ...metrics } } }),
    });
    const reports = [
      report('shaadi-seating-dev-api', { durationMs: 20.4, initDurationMs: 400.2 }),
      report('shaadi-seating-dev-api', { durationMs: 10, maxMemoryUsedMB: 120 }),
      report('shaadi-seating-dev-finalize-job', { durationMs: 5 }),
    ];
    expect(summarizeLambdaReports(reports)).toEqual([
      ['shaadi-seating-dev-api', 2, 10, 20, 1, 400, 512, 120],
      ['shaadi-seating-dev-finalize-job', 1, 5, 5, 0, '', 512, 100],
    ]);
    expect(toTable(['Name', 'calls'], [['api', 2]])).toBe('Name  calls\napi       2');
  });
});
