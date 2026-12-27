import { useCallback, useEffect, useRef, useState } from "react";
import type { FeedbackAdapter, FeedbackRecord, FeedbackViewer } from "../types";

type Load<T> = { data: T; loading: boolean; error: boolean };

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export { errorMessage };

/** The viewer, then the feedback on `path`: live through `adapter.subscribe`, else polled. */
export function useFeedbackData(
  adapter: FeedbackAdapter,
  path: string,
  pollInterval: number,
) {
  const [viewer, setViewer] = useState<Load<FeedbackViewer | null>>({
    data: null,
    loading: true,
    error: false,
  });
  const [records, setRecords] = useState<Load<FeedbackRecord[]>>({
    data: [],
    loading: true,
    error: false,
  });
  const adapterRef = useRef(adapter);
  adapterRef.current = adapter;

  useEffect(() => {
    let cancelled = false;
    adapterRef.current
      .getViewer()
      .then((data) => {
        if (!cancelled) setViewer({ data, loading: false, error: false });
      })
      .catch(() => {
        if (!cancelled) setViewer({ data: null, loading: false, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signedIn = Boolean(viewer.data);

  const refetch = useCallback(async () => {
    try {
      const data = await adapterRef.current.list({ path });
      setRecords({ data, loading: false, error: false });
    } catch {
      setRecords((current) => ({ ...current, loading: false, error: true }));
    }
  }, [path]);

  useEffect(() => {
    if (!signedIn) return;
    setRecords({ data: [], loading: true, error: false });

    const { subscribe } = adapterRef.current;
    if (subscribe) {
      return subscribe.call(adapterRef.current, { path }, (data) =>
        setRecords({ data, loading: false, error: false }),
      );
    }

    void refetch();
    const interval = window.setInterval(() => void refetch(), pollInterval);
    return () => window.clearInterval(interval);
  }, [signedIn, path, pollInterval, refetch]);

  return { viewer, records, refetch };
}

/** A tiny mutation helper: tracks pending state and refreshes the list after success. */
export function useAction<Args extends unknown[], Result>(
  run: (...args: Args) => Promise<Result>,
  options: {
    onSuccess?: (result: Result) => void;
    onError?: (error: unknown) => void;
  } = {},
) {
  const [pending, setPending] = useState(false);
  const latest = useRef({ run, options });
  latest.current = { run, options };

  const mutate = useCallback(async (...args: Args) => {
    setPending(true);
    try {
      const result = await latest.current.run(...args);
      latest.current.options.onSuccess?.(result);
      return result;
    } catch (error) {
      latest.current.options.onError?.(error);
      throw error;
    } finally {
      setPending(false);
    }
  }, []);

  return { mutate, pending };
}
