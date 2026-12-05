import { useCallback, useEffect, useRef, useState } from 'react';

export interface BackgroundTaskItem {
  id: string;
  label: string;
  doneLabel: string;
  percent: number;
  status: 'running' | 'done' | 'error';
  errorMessage?: string;
}

export interface RunBackgroundOptions<T> {
  label: string;
  doneLabel: string;
  task: () => Promise<T>;
  onSuccess?: (result: T) => void | Promise<void>;
  onError?: (error: Error) => void;
}

export type RunInBackgroundFn = <T>(options: RunBackgroundOptions<T>) => Promise<T | undefined>;

export function useBackgroundTasks() {
  const [tasks, setTasks] = useState<BackgroundTaskItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const clearTimer = (id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearInterval(timer);
      timersRef.current.delete(id);
    }
  };

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearInterval(timerId));
      timers.clear();
    };
  }, []);

  const dismissTask = useCallback((id: string) => {
    clearTimer(id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const runInBackground: RunInBackgroundFn = useCallback(async <T,>(options: RunBackgroundOptions<T>) => {
    const id = `bg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setTasks((prev) => [
      {
        id,
        label: options.label,
        doneLabel: options.doneLabel,
        percent: 16,
        status: 'running',
      },
      ...prev.slice(0, 3),
    ]);

    const intervalId = window.setInterval(() => {
      setTasks((prev) =>
        prev.map((item) => {
          if (item.id !== id || item.status !== 'running') return item;
          const nextStep = item.percent < 60 ? 11 : item.percent < 84 ? 5 : 2;
          return { ...item, percent: Math.min(92, item.percent + nextStep) };
        })
      );
    }, 240);
    timersRef.current.set(id, intervalId);

    try {
      const result = await options.task();
      clearTimer(id);
      if (options.onSuccess) {
        await options.onSuccess(result);
      }
      setTasks((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, percent: 100, status: 'done' } : item
        )
      );
      window.setTimeout(() => {
        setTasks((prev) => prev.filter((item) => item.id !== id));
      }, 3600);
      return result;
    } catch (err) {
      clearTimer(id);
      const errorObj = err instanceof Error ? err : new Error('Proses gagal dijalankan.');
      setTasks((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, percent: 100, status: 'error', errorMessage: errorObj.message }
            : item
        )
      );
      options.onError?.(errorObj);
      window.setTimeout(() => {
        setTasks((prev) => prev.filter((item) => item.id !== id));
      }, 6500);
      return undefined;
    }
  }, []);

  return {
    tasks,
    runInBackground,
    dismissTask,
  };
}
