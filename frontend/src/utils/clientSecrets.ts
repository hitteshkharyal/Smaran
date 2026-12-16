export interface ClientSecrets {
  openai_api_key?: string;
  gemini_api_key?: string;
  mail_password?: string;
  gmail_client_secret?: string;
}

const SECRETS_KEY = 'smaran_client_secrets';
const MODE_KEY = 'smaran_secrets_session_only';

export function isSessionOnlyMode(): boolean {
  return localStorage.getItem(MODE_KEY) === 'true';
}

export function getClientSecrets(): ClientSecrets {
  const raw = sessionStorage.getItem(SECRETS_KEY) || localStorage.getItem(SECRETS_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as ClientSecrets;
  } catch {
    return {};
  }
}

export function saveClientSecrets(patch: ClientSecrets, sessionOnly: boolean): ClientSecrets {
  const current = getClientSecrets();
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
    sessionStorage.setItem(SECRETS_KEY, serialized);
    localStorage.removeItem(SECRETS_KEY);
  } else {
    localStorage.setItem(SECRETS_KEY, serialized);
    sessionStorage.removeItem(SECRETS_KEY);
  }
  return next;
}

export function clearClientSecrets(): void {
  sessionStorage.removeItem(SECRETS_KEY);
  localStorage.removeItem(SECRETS_KEY);
}
