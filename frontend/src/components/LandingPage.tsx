import {
  Inbox,
  Sparkles,
  ShieldCheck,
  Mic,
  Cpu,
  MailCheck,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

interface LandingPageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onGetStarted: (mode: 'login' | 'signup') => void;
  onOpenGuide: () => void;
}

const FEATURES = [
  {
    icon: Sparkles,
    title: 'Automated AI Triage & Digest',
    desc: 'Classifies emails into Deadlines, Finance, Work, Travel, and Updates while extracting dates, amounts, and tasks.',
  },
  {
    icon: Cpu,
    title: 'Local Ollama Auto-Start',
    desc: 'Run 100% private AI locally. Select Ollama in your dashboard and we auto-detect, launch, and connect it.',
  },
  {
    icon: MailCheck,
    title: 'Per-User Mail & SMTP Secrets',
    desc: 'Every user configures their own IMAP/SMTP or Gmail OAuth credentials right inside their dashboard — zero .env editing.',
  },
  {
    icon: Mic,
    title: 'Voice STT + Normalized TTS',
    desc: 'Speak queries into the search chatbot and listen to clean, link-free read-aloud digests and replies.',
  },
  {
    icon: ShieldCheck,
    title: 'Safe Draft-First Workflow',
    desc: 'AI prepares editable reply drafts for your review and never sends an email without your explicit confirmation.',
  },
  {
    icon: Inbox,
    title: 'Multi-User & Admin Reset',
    desc: 'Isolated workspaces per account with built-in admin password reset handling on user request.',
  },
];

export function LandingPage({
  theme,
  onToggleTheme,
  onGetStarted,
  onOpenGuide,
}: LandingPageProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Inbox className="h-5 w-5" />
            </div>
            <span className="text-base font-bold tracking-tight">Smaran</span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={onOpenGuide}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Setup Guide
            </button>
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <button
              onClick={() => onGetStarted('login')}
              className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Sign In
            </button>
            <button
              onClick={() => onGetStarted('signup')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
            >
              Get Started <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            Local-First Ollama + Multi-User Mail Dashboard
          </span>

          <h1 className="mt-6 text-4xl font-extrabold tracking-tight sm:text-5xl">
            Turn inbox chaos into{' '}
            <span className="bg-gradient-to-r from-indigo-600 to-cyan-500 bg-clip-text text-transparent">
              clear daily action
            </span>
          </h1>

          <p className="mt-5 text-base leading-relaxed text-slate-600 dark:text-slate-400">
            Sign in to your private workspace, connect IMAP/SMTP or Gmail right from the dashboard,
            run local Ollama models automatically, and manage deadlines with voice-enabled AI.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => onGetStarted('signup')}
              className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Create Your Account <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={() => onGetStarted('login')}
              className="rounded-2xl border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              Sign In to Dashboard
            </button>
          </div>
        </div>

        <section className="mt-20 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-sm font-semibold">{f.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {f.desc}
                </p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
