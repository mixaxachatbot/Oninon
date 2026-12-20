import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  Bug,
  Check,
  Eraser,
  LoaderCircle,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { AppInfo } from '../types';
import { HELPER_QUESTIONS, answerErrorQuestion, type HelperReply } from '../lib/helper';
import {
  ERRORS_CHANGED_EVENT,
  clearLoggedErrors,
  getLoggedErrors,
  recordError,
  type LoggedError,
} from '../lib/errorLog';
import { submitErrorReport } from '../lib/api';
import { platformLabel } from '../lib/bridge';
import { useToast } from '../state/ToastContext';

interface ErrorsPageProps {
  info: AppInfo | null;
  currentPage: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'helper';
  text?: string;
  reply?: HelperReply;
}

const REPORTS_KEY = 'oninon:error-reports';

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatTime(time: number): string {
  try {
    return new Date(time).toLocaleString();
  } catch {
    return '';
  }
}

function loadReports(): number {
  try {
    const raw = localStorage.getItem(REPORTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

function saveLocalReport(payload: Record<string, unknown>): void {
  try {
    const raw = localStorage.getItem(REPORTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    list.unshift({ ...payload, savedAt: Date.now() });
    localStorage.setItem(REPORTS_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // Local backup is best effort; the server copy is still sent.
  }
}

const WELCOME_REPLY: HelperReply = {
  title: 'Hi, I am Oninon Helper',
  body: [
    'Tell me what went wrong and I will look for the cause in your recent errors and give you steps to fix it.',
    'I run inside Oninon, so I also work without internet. Pick a question below or type your own.',
  ],
  followUps: HELPER_QUESTIONS.slice(0, 4),
};

export function ErrorsPage({ info, currentPage }: ErrorsPageProps) {
  const pushToast = useToast();
  const [logs, setLogs] = useState<LoggedError[]>(() => getLoggedErrors());
  const [message, setMessage] = useState('');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [sentNote, setSentNote] = useState('');
  const [errorNote, setErrorNote] = useState('');
  const [savedReports, setSavedReports] = useState(() => loadReports());
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'welcome', role: 'helper', reply: WELCOME_REPLY },
  ]);
  const [question, setQuestion] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refresh = () => setLogs(getLoggedErrors());
    window.addEventListener(ERRORS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(ERRORS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  const platformText = useMemo(() => {
    if (!info) return '';
    return `${platformLabel(info.platform)} ${info.version}${info.arch ? ` (${info.arch})` : ''}${
      info.isDesktop ? ' desktop' : ' web'
    }`;
  }, [info]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanMessage = message.trim();
    if (cleanMessage.length < 3) {
      pushToast({
        kind: 'error',
        title: 'Describe the error first',
        detail: 'Write a few words about what went wrong.',
      });
      return;
    }
    setSending(true);
    setSentNote('');
    setErrorNote('');
    const payload = {
      message: cleanMessage.slice(0, 2000),
      details: details.trim().slice(0, 4000),
      page: currentPage,
      version: info?.version ?? 'unknown',
      platform: platformText || 'unknown',
      logs: logs.slice(0, 15).map((entry) => ({
        message: entry.message.slice(0, 500),
        source: entry.source,
        time: entry.time,
      })),
    };
    saveLocalReport(payload);
    setSavedReports(loadReports());
    try {
      const result = await submitErrorReport(payload);
      setSentNote(
        result.id
          ? `Report sent. Reference: ${result.id.slice(0, 8)}. Thank you!`
          : 'Report sent. Thank you!',
      );
      setMessage('');
      setDetails('');
      pushToast({
        kind: 'success',
        title: 'Error report sent',
        detail: 'The report was saved on the Oninon server.',
      });
    } catch (reason) {
      setErrorNote(
        `Saved on this device, but it could not be sent: ${
          reason instanceof Error ? reason.message : 'the server could not be reached'
        }. Oninon Helper below can still help.`,
      );
      pushToast({
        kind: 'error',
        title: 'Report not sent',
        detail: 'It is saved on this device. Check your internet connection and try again.',
      });
    } finally {
      setSending(false);
    }
  };

  const ask = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text) return;
      const reply = answerErrorQuestion(text, {
        page: currentPage,
        platform: platformText || undefined,
        isDesktop: info?.isDesktop,
        recentErrors: logs,
      });
      setMessages((current) => [
        ...current,
        { id: makeId(), role: 'user', text },
        { id: makeId(), role: 'helper', reply },
      ]);
      setQuestion('');
    },
    [currentPage, info?.isDesktop, logs, platformText],
  );

  const handleAsk = (event: FormEvent) => {
    event.preventDefault();
    ask(question);
  };

  const sendTestError = () => {
    recordError({
      message: 'Test error from the Errors tab',
      source: 'manual',
      page: currentPage,
    });
    pushToast({
      kind: 'info',
      title: 'Test entry added',
      detail: 'The Errors list now shows one test entry. Clear it any time.',
    });
  };

  const lastReply = [...messages].reverse().find((entry) => entry.reply)?.reply ?? WELCOME_REPLY;

  return (
    <div className="page errors-page">
      <header className="page-head">
        <div className="head-copy">
          <span className="eyebrow">
            <Bug size={13} aria-hidden="true" />
            ERRORS &amp; HELPER
          </span>
          <h1>Something broke? Let&apos;s fix it.</h1>
          <p className="head-sub">
            Send an error report to the Oninon team and ask Oninon Helper what to do. The helper
            reads your recent errors and works offline.
          </p>
        </div>
      </header>

      <div className="errors-grid">
        <section className="settings-card report-card" aria-labelledby="report-heading">
          <div className="settings-card-head">
            <span className="settings-icon" aria-hidden="true">
              <AlertTriangle size={18} />
            </span>
            <div>
              <h2 id="report-heading">Submit an error</h2>
              <p>Tell us what happened. The app details and recent errors are added for you.</p>
            </div>
          </div>

          <form className="report-form" onSubmit={(event) => void handleSubmit(event)}>
            <label className="settings-field">
              <span className="select-label">What went wrong?</span>
              <input
                type="text"
                className="text-input"
                value={message}
                onChange={(event) => setMessage(event.target.value.slice(0, 200))}
                placeholder="Example: Set wallpaper failed on GNOME"
                maxLength={200}
              />
            </label>
            <label className="settings-field">
              <span className="select-label">More details (optional)</span>
              <textarea
                className="text-area"
                value={details}
                onChange={(event) => setDetails(event.target.value.slice(0, 4000))}
                placeholder="What did you press? What did you expect to happen? What happened instead?"
                rows={4}
                maxLength={4000}
              />
            </label>

            <div className="report-context">
              <span>{platformText || 'App details are added automatically'}</span>
              <span>{logs.length} recent {logs.length === 1 ? 'error' : 'errors'} attached</span>
            </div>

            <div className="report-actions">
              <button type="submit" className="btn btn-primary" disabled={sending}>
                {sending ? (
                  <LoaderCircle size={15} className="spin" aria-hidden="true" />
                ) : (
                  <Send size={15} aria-hidden="true" />
                )}
                {sending ? 'Sending…' : 'Send error report'}
              </button>
              {savedReports > 0 ? (
                <span className="settings-note">{savedReports} saved on this device</span>
              ) : null}
            </div>
            {sentNote ? (
              <p className="report-success" role="status">
                <Check size={14} aria-hidden="true" />
                {sentNote}
              </p>
            ) : null}
            {errorNote ? (
              <p className="report-warning" role="alert">
                {errorNote}
              </p>
            ) : null}
          </form>

          <div className="recent-errors">
            <div className="recent-errors-head">
              <h3>Recent errors on this device</h3>
              <div className="recent-errors-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={sendTestError}>
                  <Sparkles size={13} aria-hidden="true" />
                  Add test entry
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => clearLoggedErrors()}
                  disabled={logs.length === 0}
                >
                  <Eraser size={13} aria-hidden="true" />
                  Clear
                </button>
              </div>
            </div>
            {logs.length === 0 ? (
              <p className="settings-note">
                No errors logged. If the app crashes, the error is saved here for you.
              </p>
            ) : (
              <ul className="error-log-list">
                {logs.map((entry) => (
                  <li key={entry.id}>
                    <div className="error-log-top">
                      <span className="error-log-source">{entry.source}</span>
                      <span className="error-log-time">{formatTime(entry.time)}</span>
                      <span className="error-log-page">{entry.page}</span>
                    </div>
                    <p>{entry.message}</p>
                    {entry.stack ? (
                      <details>
                        <summary>Show details</summary>
                        <pre>{entry.stack}</pre>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="settings-card helper-card" aria-labelledby="helper-heading">
          <div className="settings-card-head">
            <span className="settings-icon" aria-hidden="true">
              <Bot size={18} />
            </span>
            <div>
              <h2 id="helper-heading">Oninon Helper</h2>
              <p>Built-in assistant for errors. It reads your question and your recent error log.</p>
            </div>
          </div>

          <div className="helper-messages" aria-live="polite">
            {messages.map((entry) =>
              entry.role === 'user' ? (
                <div key={entry.id} className="helper-message is-user">
                  <p>{entry.text}</p>
                </div>
              ) : entry.reply ? (
                <div key={entry.id} className="helper-message is-helper">
                  <strong>{entry.reply.title}</strong>
                  {entry.reply.body.map((line, index) => (
                    <p key={index}>{line}</p>
                  ))}
                </div>
              ) : null,
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="helper-chips">
            {lastReply.followUps.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                className="helper-chip"
                onClick={() => ask(suggestion)}
              >
                {suggestion}
              </button>
            ))}
          </div>

          <form className="helper-form" onSubmit={handleAsk}>
            <input
              type="text"
              className="text-input"
              value={question}
              onChange={(event) => setQuestion(event.target.value.slice(0, 300))}
              placeholder="Ask about an error…"
              aria-label="Ask Oninon Helper about an error"
              maxLength={300}
            />
            <button type="submit" className="btn btn-primary" disabled={!question.trim()}>
              <Send size={15} aria-hidden="true" />
              Ask
            </button>
          </form>
          <p className="settings-fineprint">
            <Trash2 size={13} aria-hidden="true" />
            Oninon Helper runs on this device with a built-in list of fixes. It does not send your
            question anywhere.
          </p>
        </section>
      </div>
    </div>
  );
}
