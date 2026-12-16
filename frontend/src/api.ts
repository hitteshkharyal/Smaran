import type {
  ActionItem,
  ActionItemWithEmail,
  AuthResponse,
  ChatResponse,
  DraftPreview,
  EmailRecord,
  HealthStatus,
  InboxDigestReport,
  OllamaStatus,
  PasswordResetRequestItem,
  UserPublic,
  UserSettingsPublic,
  UserSettingsUpdate,
} from './types';
import { getClientSecrets } from './utils/clientSecrets';

const TOKEN_STORAGE_KEY = 'smart_mailer_token';
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') || '';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
  else localStorage.removeItem(TOKEN_STORAGE_KEY);
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const secrets = getClientSecrets();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (Object.keys(secrets).length > 0) {
    headers['X-Smaran-Client-Secrets'] = JSON.stringify(secrets);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) detail = err.detail;
    } catch {
      // ignore parse failure
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth
  signup: (name: string, email: string, password: string) =>
    request<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),

  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () => request<{ status: string }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<UserPublic>('/api/auth/me'),

  requestPasswordReset: (email: string, reason: string) =>
    request<PasswordResetRequestItem>('/api/auth/request-reset', {
      method: 'POST',
      body: JSON.stringify({ email, reason }),
    }),

  // Admin
  adminListUsers: () => request<UserPublic[]>('/api/admin/users'),

  adminListResetRequests: () =>
    request<PasswordResetRequestItem[]>('/api/admin/reset-requests'),

  adminResetPassword: (user_id: string, new_password: string, request_id?: string) =>
    request<{ status: string; user_id: string }>('/api/admin/reset-password', {
      method: 'POST',
      body: JSON.stringify({ user_id, new_password, request_id }),
    }),

  adminUpdateUserRole: (user_id: string, role: 'admin' | 'user') =>
    request<UserPublic>(`/api/admin/users/${user_id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  // Settings & Ollama
  getSettings: () => request<UserSettingsPublic>('/api/settings'),

  updateSettings: (patch: UserSettingsUpdate) =>
    request<UserSettingsPublic>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  getOllamaStatus: (baseUrl = 'http://localhost:11434') =>
    request<OllamaStatus>(`/api/ollama/status?base_url=${encodeURIComponent(baseUrl)}`),

  autoStartOllama: (baseUrl = 'http://localhost:11434') =>
    request<OllamaStatus>(`/api/ollama/start?base_url=${encodeURIComponent(baseUrl)}`, {
      method: 'POST',
    }),

  // Inbox & AI
  health: () => request<HealthStatus>('/api/health'),

  sync: (mode?: string) =>
    request<{
      source: string;
      fetched: number;
      inserted: number;
      skipped_duplicates: number;
      total_emails: number;
    }>(`/api/sync${mode ? `?mode=${encodeURIComponent(mode)}` : ''}`, { method: 'POST' }),

  getEmails: (params?: { category?: string; search?: string; priority?: string; time_window?: string }) => {
    const q = new URLSearchParams();
    if (params?.category && params.category !== 'All') q.set('category', params.category);
    if (params?.priority && params.priority !== 'All') q.set('priority', params.priority);
    if (params?.search) q.set('search', params.search);
    if (params?.time_window && params.time_window !== 'all') q.set('time_window', params.time_window);
    const qs = q.toString();
    return request<EmailRecord[]>(`/api/emails${qs ? `?${qs}` : ''}`);
  },

  toggleEmailRead: (emailId: string, is_read?: boolean) =>
    request<EmailRecord>(`/api/emails/${emailId}/read`, {
      method: 'PATCH',
      body: JSON.stringify({ is_read }),
    }),

  getActionItems: () => request<ActionItemWithEmail[]>('/api/action-items'),

  toggleActionItem: (actionId: string, completed?: boolean) =>
    request<ActionItem>(`/api/action-items/${actionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed }),
    }),

  getDigest: (timeWindow = 'all', refresh = false) =>
    request<InboxDigestReport>(
      `/api/digest?time_window=${encodeURIComponent(timeWindow)}&refresh=${refresh}`,
    ),

  regenerateDigest: (timeWindow = 'all') =>
    request<InboxDigestReport>(`/api/digest/regenerate?time_window=${encodeURIComponent(timeWindow)}`, {
      method: 'POST',
    }),

  chat: (message: string, history: { role: string; content: string }[]) =>
    request<ChatResponse>('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    }),

  updateDraft: (draftId: string, subject: string, body: string) =>
    request<DraftPreview>(`/api/drafts/${draftId}`, {
      method: 'PATCH',
      body: JSON.stringify({ subject, body }),
    }),

  confirmSendDraft: (draftId: string) =>
    request<{ draft: DraftPreview; delivery: Record<string, unknown> }>(
      `/api/drafts/${draftId}/confirm-send`,
      { method: 'POST' },
    ),

  discardDraft: (draftId: string) =>
    request<{ status: string; draft: DraftPreview }>(`/api/drafts/${draftId}`, {
      method: 'DELETE',
    }),

  getGmailAuthUrl: () => request<{ url: string }>('/api/auth/gmail/url'),
};
