import { describe, expect, test, vi } from 'vitest';
import { createApiClient } from '../../src/api/client.js';

const answer = (status, body) => new Response(body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body), { status });

function setUp(...answers) {
  const fetch = vi.fn(async () => {
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  const onSessionExpired = vi.fn();
  const getAccessToken = vi.fn(async ({ forceRefresh } = {}) => (forceRefresh ? 'new-token' : 'token'));
  return { fetch, onSessionExpired, getAccessToken, request: createApiClient({ baseUrl: 'https://api.example.com/api/v1', getAccessToken, onSessionExpired, fetch, retryDelayMs: 1 }) };
}

test('a request has the token, the query and the body as JSON', async () => {
  const { fetch, request } = setUp(answer(200, { guests: [] }));
  expect(await request('POST', '/events/evt_1/guests', { query: { limit: 5, cursor: undefined, search: 'a&b' }, body: { firstName: 'Ä' } })).toEqual({ guests: [] });
  const [address, options] = fetch.mock.calls[0];
  expect(address).toBe('https://api.example.com/api/v1/events/evt_1/guests?limit=5&search=a%26b');
  expect(options).toMatchObject({ method: 'POST', headers: { authorization: 'Bearer token', 'content-type': 'application/json' }, body: '{"firstName":"Ä"}' });
});

test('an empty answer is null', async () => {
  expect(await setUp(answer(202)).request('DELETE', '/events/evt_1')).toBeNull();
});

test.each([
  [400, 'VALIDATION', 'The body is not valid.'],
  [403, 'FORBIDDEN', 'No.'],
  [404, 'NOT_FOUND', 'The event does not exist.'],
  [409, 'VERSION_CONFLICT', 'The guest has changed.'],
  [422, 'INPUT_INVALID', 'The capacity is too small.'],
  [500, 'INTERNAL', 'Something went wrong.'],
])('%i becomes an error with the code, text and details of the backend', async (status, code, message) => {
  const { fetch, request } = setUp(answer(status, { error: { code, message, details: [{ message: 'x' }], requestId: 'req-1' } }));
  await expect(request('POST', '/x', { body: {} })).rejects.toMatchObject({ name: 'ApiError', status, code, message, details: [{ message: 'x' }], requestId: 'req-1' });
  expect(fetch).toHaveBeenCalledOnce();
});

describe('the session', () => {
  test('a refused token is renewed once, and the request is repeated', async () => {
    const { fetch, request, onSessionExpired } = setUp(answer(401, { message: 'Unauthorized' }), answer(200, { ok: true }));
    expect(await request('POST', '/x', { body: {} })).toEqual({ ok: true });
    expect(fetch.mock.calls.map(([, { headers }]) => headers.authorization)).toEqual(['Bearer token', 'Bearer new-token']);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  test('a second refusal ends it', async () => {
    const { fetch, request, onSessionExpired } = setUp(answer(401, { message: 'Unauthorized' }), answer(401, { message: 'Unauthorized' }));
    await expect(request('GET', '/x')).rejects.toMatchObject({ status: 401, code: 'SESSION_EXPIRED' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(onSessionExpired).toHaveBeenCalledOnce();
  });

  test('without a token nothing is sent', async () => {
    const { fetch, getAccessToken, request, onSessionExpired } = setUp();
    getAccessToken.mockResolvedValue(null);
    await expect(request('GET', '/x')).rejects.toMatchObject({ status: 401 });
    expect(fetch).not.toHaveBeenCalled();
    expect(onSessionExpired).toHaveBeenCalledOnce();
  });

  test('a connection that is lost while renewing the token does not end it', async () => {
    const { getAccessToken, request, onSessionExpired } = setUp();
    getAccessToken.mockRejectedValue(new Error('offline'));
    await expect(request('GET', '/x')).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
});

describe('repeating', () => {
  test('too many requests: again after a pause, also when writing, because nothing was done', async () => {
    const { fetch, request } = setUp(answer(429, { message: 'Too Many Requests' }), answer(201, { ok: true }));
    expect(await request('POST', '/x', { body: {} })).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('it gives up after two more attempts', async () => {
    const { fetch, request } = setUp(...[1, 2, 3].map(() => answer(429, { message: 'Too Many Requests' })));
    await expect(request('GET', '/x')).rejects.toMatchObject({ status: 429, code: 'THROTTLED' });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test('reading is repeated after an unavailable server, writing is not', async () => {
    expect(await setUp(answer(503, 'gateway'), answer(200, { ok: 1 })).request('GET', '/x')).toEqual({ ok: 1 });
    const write = setUp(answer(503, 'gateway'), answer(200, {}));
    await expect(write.request('POST', '/x', { body: {} })).rejects.toMatchObject({ status: 503 });
    expect(write.fetch).toHaveBeenCalledOnce();
  });

  test('no connection', async () => {
    const write = setUp(new TypeError('Failed to fetch'));
    await expect(write.request('PATCH', '/x', { body: {} })).rejects.toMatchObject({ status: 0, code: 'NETWORK', message: expect.stringContaining('Check your connection') });
    expect(await setUp(new TypeError('Failed to fetch'), answer(200, { ok: 1 })).request('GET', '/x')).toEqual({ ok: 1 });
  });

  test('a request that the screen has cancelled is neither repeated nor translated', async () => {
    const controller = new AbortController();
    const fetch = vi.fn(async () => {
      controller.abort();
      throw controller.signal.reason;
    });
    const request = createApiClient({ baseUrl: 'https://x', getAccessToken: async () => 't', onSessionExpired: () => {}, fetch });
    await expect(request('GET', '/x', { signal: controller.signal })).rejects.toHaveProperty('name', 'AbortError');
    expect(fetch).toHaveBeenCalledOnce();
  });

  test('an answer that is not JSON', async () => {
    await expect(setUp(answer(200, '<html>')).request('GET', '/x')).rejects.toMatchObject({ code: 'INVALID_ANSWER' });
  });
});
