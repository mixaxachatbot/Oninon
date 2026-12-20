/**
 * A small local log of runtime errors, used by the Errors tab and the helper.
 * Kept in localStorage so an error survives a reload and a crash screen.
 */

export type ErrorSource = 'error' | 'unhandledrejection' | 'react' | 'manual';

export interface LoggedError {
  id: string;
  message: string;
  stack?: string;
  source: ErrorSource;
  page: string;
  time: number;
}

const STORAGE_KEY = 'oninon:error-log';
const LIMIT = 25;
export const ERRORS_CHANGED_EVENT = 'oninon:errors-changed';

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function readLog(): LoggedError[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is LoggedError =>
          Boolean(
            entry &&
              typeof entry === 'object' &&
              typeof (entry as LoggedError).message === 'string' &&
              typeof (entry as LoggedError).time === 'number',
          ),
      )
      .slice(0, LIMIT);
  } catch {
    return [];
  }
}

function writeLog(list: LoggedError[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, LIMIT)));
  } catch {
    // Private mode or full storage: keep the in-memory list only.
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ERRORS_CHANGED_EVENT));
  }
}

export function getLoggedErrors(): LoggedError[] {
  return readLog();
}

export function recordError(input: {
  message: string;
  stack?: string;
  source?: ErrorSource;
  page?: string;
}): LoggedError {
  const message = input.message.trim().slice(0, 800) || 'Unknown error';
  const current = readLog();
  const last = current[0];
  const now = Date.now();
  if (last && last.message === message && now - last.time < 4000) {
    return last;
  }
  const entry: LoggedError = {
    id: makeId(),
    message,
    stack: input.stack ? input.stack.slice(0, 2000) : undefined,
    source: input.source ?? 'error',
    page: (input.page ?? 'app').slice(0, 40),
    time: now,
  };
  writeLog([entry, ...current].slice(0, LIMIT));
  return entry;
}

export function clearLoggedErrors(): void {
  writeLog([]);
}

/** Listen for errors that escape React, event handlers or promises. */
export function installErrorCapture(getPage: () => string): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onError = (event: ErrorEvent) => {
    const stack = event.error && typeof event.error.stack === 'string' ? event.error.stack : undefined;
    recordError({
      message: event.message || 'Unknown script error',
      stack,
      source: 'error',
      page: getPage(),
    });
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason: unknown = event.reason;
    const message =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : 'Unhandled promise rejection';
    const stack = reason instanceof Error ? reason.stack : undefined;
    recordError({ message, stack, source: 'unhandledrejection', page: getPage() });
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
