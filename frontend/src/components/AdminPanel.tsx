import { useEffect, useState } from 'react';
import { X, Shield, KeyRound, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../api';
import type { PasswordResetRequestItem, UserPublic } from '../types';

interface AdminPanelProps {
  open: boolean;
  onClose: () => void;
}

export function AdminPanel({ open, onClose }: AdminPanelProps) {
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [requests, setRequests] = useState<PasswordResetRequestItem[]>([]);
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [u, r] = await Promise.all([api.adminListUsers(), api.adminListResetRequests()]);
      setUsers(u);
      setRequests(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data');
    }
  };

  useEffect(() => {
    if (open) {
      setNotice(null);
      setError(null);
      load();
    }
  }, [open]);

  if (!open) return null;

  const handleReset = async (userId: string, requestId?: string) => {
    const newPass = passwords[userId] || '';
    if (newPass.length < 6) {
      setError('Temporary password must be at least 6 characters.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await api.adminResetPassword(userId, newPass, requestId);
      setPasswords((prev) => ({ ...prev, [userId]: '' }));
      setNotice('Password reset successfully.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  const handleRoleChange = async (userId: string, role: 'admin' | 'user') => {
    setError(null);
    setNotice(null);
    try {
      const updated = await api.adminUpdateUserRole(userId, role);
      setNotice(`Updated ${updated.email} role to ${updated.role}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-lg font-bold">Admin Console — Password Resets & Users</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Reset any user&apos;s password on request.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {notice && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="mt-5 space-y-5">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Password Reset Requests ({requests.filter((r) => r.status === 'pending').length} pending)
            </h3>
            {requests.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No password reset requests yet.</p>
            ) : (
              <div className="mt-2 space-y-2">
                {requests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div>
                      <span className="font-semibold">{req.email}</span>
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          req.status === 'pending'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}
                      >
                        {req.status}
                      </span>
                      {req.reason && (
                        <p className="mt-0.5 text-slate-500 dark:text-slate-400">Reason: {req.reason}</p>
                      )}
                    </div>
                    {req.status === 'pending' && req.user_id && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="New password (6+ chars)"
                          value={passwords[req.user_id] || ''}
                          onChange={(e) =>
                            setPasswords((p) => ({ ...p, [req.user_id!]: e.target.value }))
                          }
                          className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                        <button
                          onClick={() => handleReset(req.user_id!, req.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          <KeyRound className="h-3 w-3" /> Reset
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              All Registered Users ({users.length})
            </h3>
            <div className="mt-2 space-y-2">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <div>
                    <span className="font-semibold">{u.name}</span>{' '}
                    <span className="text-slate-500 dark:text-slate-400">({u.email})</span>
                    <span className="ml-2 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium dark:bg-slate-800">
                      {u.role}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={u.role}
                      onChange={(e) => handleRoleChange(u.id, e.target.value as 'admin' | 'user')}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="user">user</option>
                      <option value="admin">admin</option>
                    </select>
                    <input
                      type="text"
                      placeholder="New password"
                      value={passwords[u.id] || ''}
                      onChange={(e) => setPasswords((p) => ({ ...p, [u.id]: e.target.value }))}
                      className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      onClick={() => handleReset(u.id)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      Set Password
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
