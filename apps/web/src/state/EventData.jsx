import { isTerminalJobStatus } from '@shaadi/domain';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '../auth/AuthContext.jsx';
import { pollJob } from '../lib/jobPolling.js';
import { buildSeatingView } from '../lib/seating.js';

const EventDataContext = createContext(null);

const PARTS = Object.freeze(['event', 'summary', 'families', 'guests', 'tables', 'relationships']);

/** @param {ReturnType<typeof import('../api/seatingApi.js').createSeatingApi>} api */
const loadersOf = (api, eventId, options) => ({
  event: () => api.getEvent(eventId, options),
  summary: () => api.getSummary(eventId, options),
  families: () => api.listFamilies(eventId, options),
  guests: () => api.listGuests(eventId, options),
  tables: () => api.listTables(eventId, options),
  relationships: () => api.listRelationships(eventId, options),
});

/**
 * The data of one event, shared by all its screens, so that changing the screen loads nothing again.
 * It also follows the optimization job of the event, whatever screen is open.
 */
export function EventDataProvider({ eventId, children }) {
  const api = useApi();
  const [state, setState] = useState({ status: 'LOADING', error: null, data: null });
  const [job, setJob] = useState({ current: null, error: null });
  const lifetime = useRef(new AbortController());

  /**
   * Loads some parts again. With the summary come the seats of the active plan, because both change together.
   * @param {Array<string>} parts
   */
  const refresh = useCallback(
    async (parts) => {
      const { signal } = lifetime.current;
      const loaders = loadersOf(api, eventId, { signal });
      const loaded = Object.fromEntries(await Promise.all(parts.map(async (part) => [part, await loaders[part]()])));
      if (parts.includes('summary')) loaded.assignments = loaded.summary.activePlan ? (await api.getActivePlan(eventId, { signal })).assignments : null;
      if (!signal.aborted) setState((previous) => ({ status: 'READY', error: null, data: { ...previous.data, ...loaded } }));
    },
    [api, eventId],
  );

  /** Follows a job to its end and loads its result. @returns {Promise<object|null>} `null` without an end: the screen was closed, or the connection was lost. */
  const follow = useCallback(
    async (started) => {
      const { signal } = lifetime.current;
      setJob({ current: started, error: null });
      try {
        const ended = await pollJob({
          getJob: (pollSignal) => api.getJob(eventId, started.id, { signal: pollSignal }),
          onUpdate: (current) => setJob({ current, error: null }),
          signal,
        });
        await refresh(['event', 'summary']);
        return ended;
      } catch (error) {
        if (!signal.aborted) setJob((previous) => ({ ...previous, error }));
        return null;
      }
    },
    [api, eventId, refresh],
  );

  const load = useCallback(async () => {
    lifetime.current.abort();
    const controller = new AbortController();
    lifetime.current = controller;
    const { signal } = controller;
    setState({ status: 'LOADING', error: null, data: null });
    setJob({ current: null, error: null });
    try {
      const [, { jobs }] = await Promise.all([refresh(PARTS), api.listJobs(eventId, { signal })]);
      if (signal.aborted || jobs.length === 0) return;
      setJob({ current: jobs[0], error: null });
      // A job that was started before the page was loaded, or in another tab.
      if (!isTerminalJobStatus(jobs[0].status)) follow(jobs[0]);
    } catch (error) {
      if (!signal.aborted) setState({ status: 'FAILED', error, data: null });
    }
  }, [api, eventId, refresh, follow]);

  useEffect(() => {
    load();
    return () => lifetime.current.abort();
  }, [load]);

  const view = useMemo(() => (state.data ? buildSeatingView(state.data) : null), [state.data]);
  const value = useMemo(
    () => ({
      ...state,
      eventId,
      view,
      plan: state.data?.summary.activePlan ?? null,
      reload: load,
      refresh,
      /** The latest job of the event, as the backend reports it. */
      job: job.current,
      jobError: job.error,
      isOptimizing: job.current !== null && !isTerminalJobStatus(job.current.status) && job.error === null,
      /** @param {'FULL'|'INCREMENTAL'} mode @param {object} [options] @returns {Promise<object|null>} The job when it has ended. */
      optimize: async (mode, options) => follow(await api.startJob(eventId, mode, options)),
      /** Looks again after the connection was lost. */
      resumeJob: () => job.current && follow(job.current),
    }),
    [state, eventId, view, load, refresh, job, follow, api],
  );
  return <EventDataContext value={value}>{children}</EventDataContext>;
}

/** @returns {any} See `EventDataProvider`. */
export const useEventData = () => useContext(EventDataContext);
