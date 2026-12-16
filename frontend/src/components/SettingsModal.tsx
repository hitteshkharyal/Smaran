import { useEffect, useState } from 'react';
import {
  X,
  BookOpen,
  Cpu,
  Mail,
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type { OllamaStatus, UserSettingsPublic } from '../types';
import {
  clearClientSecrets,
  getClientSecrets,
  isSessionOnlyMode,
  saveClientSecrets,
} from '../utils/clientSecrets';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenGuide: () => void;
  onSaved: () => void;
}

export function SettingsModal({ open, onClose, onOpenGuide, onSaved }: SettingsModalProps) {
  const [settings, setSettings] = useState<UserSettingsPublic | null>(null);
  const [mailProvider, setMailProvider] = useState<'demo' | 'imap_smtp' | 'gmail'>('demo');
  const [imapHost, setImapHost] = useState('');
  const [imapPort, setImapPort] = useState(993);
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(465);
  const [mailUsername, setMailUsername] = useState('');
  const [mailPassword, setMailPassword] = useState('');
  const [gmailClientId, setGmailClientId] = useState('');
  const [gmailClientSecret, setGmailClientSecret] = useState('');

  const [llmProvider, setLlmProvider] = useState<'fallback' | 'ollama' | 'openai' | 'gemini'>('fallback');
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState('http://localhost:11434');
  const [ollamaModel, setOllamaModel] = useState('llama3.2');
  const [openaiModel, setOpenaiModel] = useState('gpt-4o-mini');
  const [openaiKey, setOpenaiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-2.5-flash');
  const [geminiKey, setGeminiKey] = useState('');

  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [ollamaBusy, setOllamaBusy] = useState(false);
  const [sessionOnlySecrets, setSessionOnlySecrets] = useState(() => isSessionOnlyMode());
  const [hasLocalSecrets, setHasLocalSecrets] = useState({
    mail_password: false,
    gmail_client_secret: false,
    openai_api_key: false,
    gemini_api_key: false,
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setMsg(null);
    const local = getClientSecrets();
    setHasLocalSecrets({
      mail_password: Boolean(local.mail_password),
      gmail_client_secret: Boolean(local.gmail_client_secret),
      openai_api_key: Boolean(local.openai_api_key),
      gemini_api_key: Boolean(local.gemini_api_key),
    });
    setSessionOnlySecrets(isSessionOnlyMode());
    api.getSettings().then((s) => {
      setSettings(s);
      setMailProvider(s.mail_provider);
      setImapHost(s.imap_host || 'imap.gmail.com');
      setImapPort(s.imap_port || 993);
      setSmtpHost(s.smtp_host || 'smtp.gmail.com');
      setSmtpPort(s.smtp_port || 465);
      setMailUsername(s.mail_username || '');
      setGmailClientId(s.gmail_client_id || '');
      setLlmProvider(s.llm_provider);
      setOllamaBaseUrl(s.ollama_base_url || 'http://localhost:11434');
      setOllamaModel(s.ollama_model || 'llama3.2');
      setOpenaiModel(s.openai_model || 'gpt-4o-mini');
      setGeminiModel(s.gemini_model || 'gemini-2.5-flash');
      if (s.llm_provider === 'ollama') {
        api.getOllamaStatus(s.ollama_base_url).then(setOllamaStatus).catch(() => {});
      }
    });
  }, [open]);

  if (!open) return null;

  const handleSelectOllama = async () => {
    setLlmProvider('ollama');
    setOllamaBusy(true);
    setMsg(null);
    try {
      const st = await api.autoStartOllama(ollamaBaseUrl);
      setOllamaStatus(st);
      if (st.models.length > 0 && !st.models.includes(ollamaModel)) {
        setOllamaModel(st.models[0]);
      }
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Ollama check failed' });
    } finally {
      setOllamaBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      // Save secrets ONLY in the client's browser (never sent to database)
      const nextLocal = saveClientSecrets(
        {
          ...(mailPassword ? { mail_password: mailPassword } : {}),
          ...(gmailClientSecret ? { gmail_client_secret: gmailClientSecret } : {}),
          ...(openaiKey ? { openai_api_key: openaiKey } : {}),
          ...(geminiKey ? { gemini_api_key: geminiKey } : {}),
        },
        sessionOnlySecrets,
      );
      setHasLocalSecrets({
        mail_password: Boolean(nextLocal.mail_password),
        gmail_client_secret: Boolean(nextLocal.gmail_client_secret),
        openai_api_key: Boolean(nextLocal.openai_api_key),
        gemini_api_key: Boolean(nextLocal.gemini_api_key),
      });

      // Save ONLY non-secret preferences to the database
      const updated = await api.updateSettings({
        mail_provider: mailProvider,
        imap_host: imapHost,
        imap_port: Number(imapPort),
        smtp_host: smtpHost,
        smtp_port: Number(smtpPort),
        mail_username: mailUsername,
        gmail_client_id: gmailClientId,
        llm_provider: llmProvider,
        ollama_base_url: ollamaBaseUrl,
        ollama_model: ollamaModel,
        openai_model: openaiModel || 'gpt-4o-mini',
        gemini_model: geminiModel || 'gemini-2.5-flash',
      });
      setSettings(updated);
      setMailPassword('');
      setGmailClientSecret('');
      setOpenaiKey('');
      setGeminiKey('');
      setMsg({
        type: 'ok',
        text: 'Saved! Preferences synced to account; API keys & passwords kept strictly in your browser.',
      });
      onSaved();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save settings' });
    } finally {
      setSaving(false);
    }
  };

  const handleAuthorizeGmail = async () => {
    try {
      saveClientSecrets(
        { ...(gmailClientSecret ? { gmail_client_secret: gmailClientSecret } : {}) },
        sessionOnlySecrets,
      );
      await api.updateSettings({
        mail_provider: 'gmail',
        gmail_client_id: gmailClientId,
      });
      const { url } = await api.getGmailAuthUrl();
      window.location.href = url;
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to start Gmail OAuth' });
    }
  };

  const handleClearSecrets = () => {
    clearClientSecrets();
    setHasLocalSecrets({
      mail_password: false,
      gmail_client_secret: false,
      openai_api_key: false,
      gemini_api_key: false,
    });
    setMsg({ type: 'ok', text: 'All API keys and mail passwords cleared from this browser.' });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold">Mail & AI Settings</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Personal per-user credentials — stored securely in your account, no .env editing required.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              <strong>Browser-Only Secrets:</strong> API keys &amp; mail passwords stay in your browser and are{' '}
              <strong>never stored in the database</strong>.
            </span>
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
              <input
                type="checkbox"
                checked={sessionOnlySecrets}
                onChange={(e) => setSessionOnlySecrets(e.target.checked)}
                className="rounded border-emerald-400"
              />
              Session-only
            </label>
            <button
              type="button"
              onClick={handleClearSecrets}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
            >
              <Trash2 className="h-3 w-3" /> Clear Secrets
            </button>
          </div>
        </div>

        {msg && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
              msg.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300'
            }`}
          >
            {msg.type === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            {msg.text}
          </div>
        )}

        <form onSubmit={handleSave} className="mt-5 space-y-6">
          {/* MAIL SECRETS SECTION */}
          <div className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Mail className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                Mail Connection & Secrets
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGuide();
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300 dark:hover:bg-indigo-900"
              >
                <BookOpen className="h-3.5 w-3.5" />
                How to get Mail / SMTP Secrets? (Guide)
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'demo', label: 'Demo Inbox' },
                { id: 'imap_smtp', label: 'IMAP / SMTP' },
                { id: 'gmail', label: 'Gmail OAuth 2.0' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMailProvider(opt.id as 'demo' | 'imap_smtp' | 'gmail')}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    mailProvider === opt.id
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {mailProvider === 'imap_smtp' && (
              <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-medium">IMAP Host</label>
                  <input
                    type="text"
                    value={imapHost}
                    onChange={(e) => setImapHost(e.target.value)}
                    placeholder="imap.gmail.com"
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium">IMAP Port</label>
                  <input
                    type="number"
                    value={imapPort}
                    onChange={(e) => setImapPort(Number(e.target.value))}
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium">SMTP Host</label>
                  <input
                    type="text"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="smtp.gmail.com"
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium">SMTP Port</label>
                  <input
                    type="number"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(Number(e.target.value))}
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium">Email / Username</label>
                  <input
                    type="email"
                    value={mailUsername}
                    onChange={(e) => setMailUsername(e.target.value)}
                    placeholder="you@gmail.com"
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium">
                    App Password / Secret {hasLocalSecrets.mail_password ? '(Saved in browser)' : ''}
                  </label>
                  <input
                    type="password"
                    value={mailPassword}
                    onChange={(e) => setMailPassword(e.target.value)}
                    placeholder={hasLocalSecrets.mail_password ? '•••••••••••• (leave blank to keep)' : '16-char app password'}
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
            )}

            {mailProvider === 'gmail' && (
              <div className="space-y-3 pt-2">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-medium">Gmail Client ID</label>
                    <input
                      type="text"
                      value={gmailClientId}
                      onChange={(e) => setGmailClientId(e.target.value)}
                      placeholder="xxx.apps.googleusercontent.com"
                      className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium">
                      Gmail Client Secret {hasLocalSecrets.gmail_client_secret ? '(Saved in browser)' : ''}
                    </label>
                    <input
                      type="password"
                      value={gmailClientSecret}
                      onChange={(e) => setGmailClientSecret(e.target.value)}
                      placeholder={hasLocalSecrets.gmail_client_secret ? '••••••••••••' : 'Client secret'}
                      className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAuthorizeGmail}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {settings?.gmail_connected ? 'Re-Authorize Gmail OAuth' : 'Authorize Gmail OAuth'}
                </button>
              </div>
            )}
          </div>

          {/* AI / OLLAMA SECTION */}
          <div className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Cpu className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
              AI Model Provider (Local Ollama or Cloud)
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { id: 'fallback', label: 'Built-in Smart' },
                { id: 'ollama', label: 'Ollama (Local)' },
                { id: 'openai', label: 'OpenAI' },
                { id: 'gemini', label: 'Gemini' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    if (opt.id === 'ollama') {
                      handleSelectOllama();
                    } else {
                      setLlmProvider(opt.id as 'fallback' | 'ollama' | 'openai' | 'gemini');
                    }
                  }}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    llmProvider === opt.id
                      ? 'border-cyan-600 bg-cyan-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {llmProvider === 'ollama' && (
              <div className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium">
                    {ollamaBusy
                      ? 'Checking & starting local Ollama...'
                      : ollamaStatus?.message || 'Click Auto-Start to connect local Ollama.'}
                  </span>
                  <button
                    type="button"
                    onClick={handleSelectOllama}
                    disabled={ollamaBusy}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-cyan-600 dark:hover:bg-cyan-500"
                  >
                    {ollamaBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                    Check & Auto-Start
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-medium">Ollama URL</label>
                    <input
                      type="text"
                      value={ollamaBaseUrl}
                      onChange={(e) => setOllamaBaseUrl(e.target.value)}
                      className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium">Local Model</label>
                    {ollamaStatus && ollamaStatus.models.length > 0 ? (
                      <select
                        value={ollamaModel}
                        onChange={(e) => setOllamaModel(e.target.value)}
                        className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        {ollamaStatus.models.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={ollamaModel}
                        onChange={(e) => setOllamaModel(e.target.value)}
                        placeholder="llama3.2"
                        className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    )}
                  </div>
                </div>
              </div>
            )}

            {llmProvider === 'openai' && (
              <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2 dark:bg-slate-800/60">
                <div>
                  <label className="text-xs font-medium">OpenAI Model (editable)</label>
                  <input
                    type="text"
                    value={openaiModel}
                    onChange={(e) => setOpenaiModel(e.target.value)}
                    placeholder="gpt-4o-mini"
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Default: <code>gpt-4o-mini</code> (you can change to any OpenAI model).
                  </p>
                </div>
                <div>
                  <label className="text-xs font-medium">
                    OpenAI API Key {hasLocalSecrets.openai_api_key ? '(Saved in browser)' : ''}
                  </label>
                  <input
                    type="password"
                    value={openaiKey}
                    onChange={(e) => setOpenaiKey(e.target.value)}
                    placeholder={hasLocalSecrets.openai_api_key ? '•••••••••••• (leave blank to keep)' : 'sk-...'}
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>
            )}

            {llmProvider === 'gemini' && (
              <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2 dark:bg-slate-800/60">
                <div>
                  <label className="text-xs font-medium">Gemini Model (editable)</label>
                  <input
                    type="text"
                    value={geminiModel}
                    onChange={(e) => setGeminiModel(e.target.value)}
                    placeholder="gemini-2.5-flash"
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Default: <code>gemini-2.5-flash</code> (free tier available via Google AI Studio).
                  </p>
                </div>
                <div>
                  <label className="text-xs font-medium">
                    Gemini API Key {hasLocalSecrets.gemini_api_key ? '(Saved in browser)' : ''}
                  </label>
                  <input
                    type="password"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder={hasLocalSecrets.gemini_api_key ? '•••••••••••• (leave blank to keep)' : 'AIza...'}
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
