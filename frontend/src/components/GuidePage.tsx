import { ArrowLeft, BookOpen, Cpu, KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

interface GuidePageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onBack: () => void;
}

export function GuidePage({ theme, onToggleTheme, onBack }: GuidePageProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5 sm:px-6">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <div className="flex items-center gap-2 text-sm font-bold">
            <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Mail, SMTP & Local Ollama Setup Guide
          </div>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-base font-bold">
            <Mail className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Option 1: Connect Any Email via IMAP & SMTP (Recommended & Fastest)
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            No <code>.env</code> edits needed. Each user enters their own IMAP/SMTP credentials directly inside{' '}
            <strong>Dashboard → Mail & AI Settings</strong>. Secrets are encrypted per-user in the database.
          </p>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2">Provider</th>
                  <th className="px-3 py-2">IMAP Host / Port</th>
                  <th className="px-3 py-2">SMTP Host / Port</th>
                  <th className="px-3 py-2">Password Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <tr>
                  <td className="px-3 py-2 font-medium">Gmail</td>
                  <td className="px-3 py-2"><code>imap.gmail.com</code> : <code>993</code></td>
                  <td className="px-3 py-2"><code>smtp.gmail.com</code> : <code>465</code></td>
                  <td className="px-3 py-2">16-char Google App Password</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium">Outlook / Office 365</td>
                  <td className="px-3 py-2"><code>outlook.office365.com</code> : <code>993</code></td>
                  <td className="px-3 py-2"><code>smtp.office365.com</code> : <code>587</code></td>
                  <td className="px-3 py-2">Account or App Password</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium">Yahoo Mail</td>
                  <td className="px-3 py-2"><code>imap.mail.yahoo.com</code> : <code>993</code></td>
                  <td className="px-3 py-2"><code>smtp.mail.yahoo.com</code> : <code>465</code></td>
                  <td className="px-3 py-2">Yahoo App Password</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 p-4 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
            <p className="font-semibold">How to get a Gmail App Password:</p>
            <ol className="mt-1.5 list-inside list-decimal space-y-1">
              <li>Enable 2-Step Verification in your Google Account Security settings.</li>
              <li>Search for <strong>App passwords</strong> in Google Account → Security.</li>
              <li>Create a new app password (name it <em>Smart Mailer</em>) and copy the 16-character code.</li>
              <li>Paste it into <strong>Mail Password / App Password</strong> inside Dashboard Settings.</li>
            </ol>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-base font-bold">
            <KeyRound className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            Option 2: Connect Gmail via OAuth 2.0 (Per-User Dashboard Secrets)
          </div>
          <ol className="mt-3 list-inside list-decimal space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <li>Open Google Cloud Console → Create a project → Enable the <strong>Gmail API</strong>.</li>
            <li>Go to <strong>OAuth consent screen</strong> → External → Add your Gmail under Test Users.</li>
            <li>Go to <strong>Credentials → Create OAuth client ID → Web application</strong>.</li>
            <li>
              Add Authorized Redirect URI: <code>http://localhost:8000/api/auth/gmail/callback</code>
            </li>
            <li>
              Copy the <strong>Client ID</strong> and <strong>Client Secret</strong> into your Dashboard{' '}
              <strong>Mail & AI Settings → Gmail OAuth</strong>, save, and click <strong>Authorize Gmail</strong>.
            </li>
          </ol>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-base font-bold">
            <Cpu className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
            Option 3: Local AI with Ollama (Auto-Start Enabled)
          </div>
          <ol className="mt-3 list-inside list-decimal space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <li>
              Install Ollama from <code>https://ollama.com/download</code>.
            </li>
            <li>
              Pull a lightweight model once in your terminal: <code>ollama pull llama3.2</code>
            </li>
            <li>
              In <strong>Dashboard → Mail & AI Settings → AI Model</strong>, select <strong>Ollama (Local)</strong>.
              Smart Mailer automatically detects your local installation, starts <code>ollama serve</code> if it
              isn&apos;t running, and lists your available models.
            </li>
          </ol>
        </section>

        <div className="flex items-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          Privacy First: Your API keys and mail passwords stay strictly in your browser (local or session-only storage) and are never saved in the database.
        </div>
      </main>
    </div>
  );
}
