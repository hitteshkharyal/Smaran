import { Calendar, DollarSign, CheckSquare, Mail, MailOpen } from 'lucide-react';
import type { EmailRecord, PriorityLevel } from '../types';

interface EmailCardProps {
  email: EmailRecord;
  onSelect: (email: EmailRecord) => void;
  onToggleRead: (emailId: string) => void;
}

const PRIORITY_STYLES: Record<PriorityLevel, string> = {
  Urgent: 'bg-rose-100 text-rose-800 border-rose-200',
  High: 'bg-amber-100 text-amber-800 border-amber-200',
  Normal: 'bg-sky-50 text-sky-700 border-sky-200',
  Low: 'bg-slate-100 text-slate-600 border-slate-200',
};

const CATEGORY_STYLES: Record<string, string> = {
  'Deadlines & Action Items': 'bg-purple-50 text-purple-700',
  'Finance & Bills': 'bg-emerald-50 text-emerald-700',
  'Work & Projects': 'bg-indigo-50 text-indigo-700',
  'Travel & Bookings': 'bg-cyan-50 text-cyan-700',
  'Updates & Newsletters': 'bg-slate-100 text-slate-600',
  Other: 'bg-stone-100 text-stone-700',
};

export function EmailCard({ email, onSelect, onToggleRead }: EmailCardProps) {
  const receivedDate = new Date(email.received_at).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });

  return (
    <article
      onClick={() => onSelect(email)}
      className={`group cursor-pointer rounded-2xl border p-4 transition hover:border-indigo-300 hover:shadow-sm dark:hover:border-indigo-600 ${
        email.is_read
          ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
          : 'border-indigo-200 bg-indigo-50/20 dark:border-indigo-800 dark:bg-indigo-950/30'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {!email.is_read && (
              <span className="h-2 w-2 rounded-full bg-indigo-600" title="Unread" />
            )}
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{email.sender_name}</span>
            <span className="text-xs text-slate-400">&lt;{email.sender_email}&gt;</span>
            <span className="text-xs text-slate-400">· {receivedDate}</span>
          </div>
          <h3 className="mt-1 text-sm font-semibold text-slate-900 group-hover:text-indigo-700 dark:text-slate-100 dark:group-hover:text-indigo-400">
            {email.subject}
          </h3>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
              PRIORITY_STYLES[email.priority]
            }`}
          >
            {email.priority}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleRead(email.id);
            }}
            title={email.is_read ? 'Mark as unread' : 'Mark as read'}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            {email.is_read ? <MailOpen className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{email.summary}</p>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span
          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
            CATEGORY_STYLES[email.category] || 'bg-slate-100 text-slate-700'
          }`}
        >
          {email.category}
        </span>

        {email.deadlines.map((d, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
          >
            <Calendar className="h-3 w-3" />
            {d.date}
          </span>
        ))}

        {email.amounts.map((a, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800"
          >
            <DollarSign className="h-3 w-3" />
            {a.amount}
          </span>
        ))}

        {email.action_items.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
            <CheckSquare className="h-3 w-3" />
            {email.action_items.filter((a) => a.completed).length}/{email.action_items.length} tasks
          </span>
        )}

        {email.key_entities.slice(0, 3).map((entity) => (
          <span
            key={entity}
            className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-500"
          >
            {entity}
          </span>
        ))}
      </div>
    </article>
  );
}
