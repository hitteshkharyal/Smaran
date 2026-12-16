import { X, Calendar, DollarSign, CheckCircle2, Circle, Sparkles } from 'lucide-react';
import type { EmailRecord } from '../types';

interface EmailModalProps {
  email: EmailRecord | null;
  onClose: () => void;
  onToggleAction: (actionId: string) => void;
  onDraftReply: (email: EmailRecord) => void;
}

export function EmailModal({ email, onClose, onToggleAction, onDraftReply }: EmailModalProps) {
  if (!email) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                {email.category}
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                {email.priority}
              </span>
              <span>{new Date(email.received_at).toLocaleString()}</span>
            </div>
            <h2 className="mt-2 text-lg font-semibold text-slate-900">{email.subject}</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              From <span className="font-medium text-slate-800">{email.sender_name}</span> &lt;
              {email.sender_email}&gt;
            </p>
          </div>

          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl bg-indigo-50/50 p-3.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            AI Summary & Extracted Metadata
          </div>
          <p className="mt-1 text-sm text-slate-700">{email.summary}</p>

          {(email.deadlines.length > 0 || email.amounts.length > 0) && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {email.deadlines.map((d, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1 rounded-md bg-amber-100/80 px-2 py-1 text-xs font-medium text-amber-900"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  {d.label}: {d.date}
                </span>
              ))}
              {email.amounts.map((a, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-100/80 px-2 py-1 text-xs font-medium text-emerald-900"
                >
                  <DollarSign className="h-3.5 w-3.5" />
                  {a.amount}
                </span>
              ))}
            </div>
          )}
        </div>

        {email.action_items.length > 0 && (
          <div className="mt-4">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Action Items
            </h4>
            <ul className="mt-2 space-y-1.5">
              {email.action_items.map((act) => (
                <li key={act.id}>
                  <button
                    onClick={() => onToggleAction(act.id)}
                    className="flex items-center gap-2 text-left text-sm text-slate-700 hover:text-indigo-700"
                  >
                    {act.completed ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-slate-300" />
                    )}
                    <span className={act.completed ? 'line-through text-slate-400' : ''}>
                      {act.description}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700">
            {email.body}
          </pre>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          <button
            onClick={() => {
              onDraftReply(email);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Draft Reply with AI
          </button>
        </div>
      </div>
    </div>
  );
}
