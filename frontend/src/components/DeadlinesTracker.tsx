import { CheckCircle2, Circle, Calendar, ExternalLink } from 'lucide-react';
import type { ActionItemWithEmail } from '../types';

interface DeadlinesTrackerProps {
  items: ActionItemWithEmail[];
  onToggle: (actionId: string) => void;
  onOpenEmail: (emailId: string) => void;
}

export function DeadlinesTracker({ items, onToggle, onOpenEmail }: DeadlinesTrackerProps) {
  const completedCount = items.filter((i) => i.completed).length;
  const progress = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Deadlines & Action Items</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {completedCount} of {items.length} completed ({progress}%)
          </p>
        </div>
        <div className="h-2 w-40 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-indigo-600 transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {items.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500">
          No extracted action items yet. Sync your inbox to extract tasks and deadlines.
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3 py-3">
              <button
                onClick={() => onToggle(item.id)}
                className="flex flex-1 items-start gap-3 text-left group"
              >
                {item.completed ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300 group-hover:text-indigo-500" />
                )}
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium ${
                      item.completed ? 'text-slate-400 line-through' : 'text-slate-800'
                    }`}
                  >
                    {item.description}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-600">{item.sender_name}</span>
                    <span>·</span>
                    <span className="truncate max-w-xs">{item.email_subject}</span>
                    {item.due_date && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800">
                        <Calendar className="h-3 w-3" />
                        {item.due_date}
                      </span>
                    )}
                  </div>
                </div>
              </button>

              <button
                onClick={() => onOpenEmail(item.email_id)}
                title="View source email"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <ExternalLink className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
