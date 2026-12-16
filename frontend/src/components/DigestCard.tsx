import { RefreshCw, Volume2, Square, AlertTriangle, Calendar, DollarSign, CheckSquare } from 'lucide-react';
import type { InboxDigestReport } from '../types';

interface DigestCardProps {
  digest: InboxDigestReport | null;
  loading: boolean;
  timeWindow: string;
  onTimeWindowChange: (window: string) => void;
  onRegenerate: () => void;
  isSpeaking: boolean;
  onToggleSpeak: (text: string) => void;
  onSelectEmailId: (emailId: string) => void;
}

const WINDOWS = [
  { id: 'all', label: 'All Time' },
  { id: '24h', label: '24 Hours' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
];

export function DigestCard({
  digest,
  loading,
  timeWindow,
  onTimeWindowChange,
  onRegenerate,
  isSpeaking,
  onToggleSpeak,
  onSelectEmailId,
}: DigestCardProps) {
  const buildSpeechText = () => {
    if (!digest) return '';
    const urgent = digest.urgent_items.slice(0, 3).map((u) => u.title).join('. ');
    const deadlines = digest.upcoming_deadlines
      .slice(0, 3)
      .map((d) => `${d.title}${d.due_date ? ` due ${d.due_date}` : ''}`)
      .join('. ');
    return `Overall Inbox Digest. ${digest.executive_summary} ${
      urgent ? `Urgent items: ${urgent}.` : ''
    } ${deadlines ? `Upcoming deadlines: ${deadlines}.` : ''}`;
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Overall Inbox Digest</h2>
            {digest?.llm_powered ? (
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                AI Synthesized
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Smart Digest
              </span>
            )}
          </div>
          {digest && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {digest.total_emails} emails analyzed · {digest.unread_count} unread · Updated{' '}
              {new Date(digest.generated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            {WINDOWS.map((w) => (
              <button
                key={w.id}
                onClick={() => onTimeWindowChange(w.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  timeWindow === w.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => onToggleSpeak(buildSpeechText())}
            disabled={!digest}
            title={isSpeaking ? 'Stop reading digest' : 'Read digest aloud'}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              isSpeaking
                ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            } disabled:opacity-50`}
          >
            {isSpeaking ? <Square className="h-3.5 w-3.5 fill-current" /> : <Volume2 className="h-3.5 w-3.5" />}
            {isSpeaking ? 'Stop' : 'Read Aloud'}
          </button>

          <button
            onClick={onRegenerate}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Regenerate
          </button>
        </div>
      </div>

      {loading && !digest ? (
        <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Generating inbox digest...</div>
      ) : digest ? (
        <div className="mt-4 space-y-4">
          <p className="rounded-xl bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
            {digest.executive_summary}
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-rose-100 bg-rose-50/40 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                Urgent & High ({digest.urgent_items.length})
              </div>
              <ul className="mt-2 space-y-1.5">
                {digest.urgent_items.slice(0, 3).map((item, idx) => (
                  <li key={`${item.email_id}-${idx}`}>
                    <button
                      onClick={() => onSelectEmailId(item.email_id)}
                      className="line-clamp-1 text-left text-xs text-slate-700 hover:text-indigo-700 hover:underline"
                    >
                      • {item.title}
                    </button>
                  </li>
                ))}
                {digest.urgent_items.length === 0 && (
                  <li className="text-xs text-slate-400">No urgent items</li>
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                <Calendar className="h-3.5 w-3.5" />
                Deadlines ({digest.upcoming_deadlines.length})
              </div>
              <ul className="mt-2 space-y-1.5">
                {digest.upcoming_deadlines.slice(0, 3).map((item, idx) => (
                  <li key={`${item.email_id}-${idx}`}>
                    <button
                      onClick={() => onSelectEmailId(item.email_id)}
                      className="line-clamp-1 text-left text-xs text-slate-700 hover:text-indigo-700 hover:underline"
                    >
                      • {item.due_date ? `[${item.due_date}] ` : ''}{item.title}
                    </button>
                  </li>
                ))}
                {digest.upcoming_deadlines.length === 0 && (
                  <li className="text-xs text-slate-400">No upcoming deadlines</li>
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <DollarSign className="h-3.5 w-3.5" />
                Financial ({digest.financial_mentions.length})
              </div>
              <ul className="mt-2 space-y-1.5">
                {digest.financial_mentions.slice(0, 3).map((item, idx) => (
                  <li key={`${item.email_id}-${idx}`}>
                    <button
                      onClick={() => onSelectEmailId(item.email_id)}
                      className="line-clamp-1 text-left text-xs text-slate-700 hover:text-indigo-700 hover:underline"
                    >
                      • {item.title}
                    </button>
                  </li>
                ))}
                {digest.financial_mentions.length === 0 && (
                  <li className="text-xs text-slate-400">No financial mentions</li>
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-800">
                <CheckSquare className="h-3.5 w-3.5" />
                Pending Follow-ups ({digest.pending_followups.length})
              </div>
              <ul className="mt-2 space-y-1.5">
                {digest.pending_followups.slice(0, 3).map((item, idx) => (
                  <li key={`${item.email_id}-${idx}`}>
                    <button
                      onClick={() => onSelectEmailId(item.email_id)}
                      className="line-clamp-1 text-left text-xs text-slate-700 hover:text-indigo-700 hover:underline"
                    >
                      • {item.title}
                    </button>
                  </li>
                ))}
                {digest.pending_followups.length === 0 && (
                  <li className="text-xs text-slate-400">All caught up!</li>
                )}
              </ul>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
