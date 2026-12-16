export interface ClientSecrets {
  openai_api_key?: string;
  gemini_api_key?: string;
  mail_password?: string;
  gmail_client_secret?: string;
}

const ACTIVE_USER_KEY = 'smaran_active_user_id';
const MODE_KEY = 'smaran_secrets_session_only';

function secretsKeyForUser(userId?: string | null): string {
  const uid = userId || localStorage.getItem(ACTIVE_USER_KEY) || sessionStorage.getItem(ACTIVE_USER_KEY) || 'anon';
  return `smaran_client_secrets_${uid}`;
}

export function setActiveSecretUser(userId: string | null): void {
  if (userId) {
    localStorage.setItem(ACTIVE_USER_KEY, userId);
  } else {
    localStorage.removeItem(ACTIVE_USER_KEY);
  }
}

export function isSessionOnlyMode(): boolean {
  return localStorage.getItem(MODE_KEY) === 'true';
}

export function getClientSecrets(userId?: string | null): ClientSecrets {
  const key = secretsKeyForUser(userId);
  const raw = sessionStorage.getItem(key) || localStorage.getItem(key);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as ClientSecrets;
  } catch {
    return {};
  }
}

export function saveClientSecrets(
  patch: ClientSecrets,
  sessionOnly: boolean,
  userId?: string | null,
): ClientSecrets {
  const key = secretsKeyForUser(userId);
  const current = getClientSecrets(userId);
  const next: ClientSecrets = { ...current };
  (Object.keys(patch) as (keyof ClientSecrets)[]).forEach((k) => {
    const val = patch[k];
    if (val !== undefined) {
      if (val === '') delete next[k];
      else next[k] = val;
    }
  });

  localStorage.setItem(MODE_KEY, sessionOnly ? 'true' : 'false');
  const serialized = JSON.stringify(next);
  if (sessionOnly) {
    sessionStorage.setItem(key, serialized);
    localStorage.removeItem(key);
  } else {
    localStorage.setItem(key, serialized);
    sessionStorage.removeItem(key);
  }
  return next;
}

export function clearClientSecrets(userId?: string | null): void {
  const key = secretsKeyForUser(userId);
  sessionStorage.removeItem(key);
  localStorage.removeItem(key);
}
