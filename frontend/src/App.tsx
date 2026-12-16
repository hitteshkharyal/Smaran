import { useCallback, useEffect, useState } from 'react';
import {
  Inbox,
  RefreshCw,
  Search,
  CheckSquare,
  Mail,
  AlertCircle,
  Sparkles,
  Settings,
  BookOpen,
  Shield,
  LogOut,
} from 'lucide-react';
import { api, getAuthToken, setAuthToken } from './api';
import { setActiveSecretUser } from './utils/clientSecrets';
import { AdminPanel } from './components/AdminPanel';
import { AuthPage } from './components/AuthPage';
import { ChatPanel, type UiChatMessage } from './components/ChatPanel';
import { DeadlinesTracker } from './components/DeadlinesTracker';
import { DigestCard } from './components/DigestCard';
import { EmailCard } from './components/EmailCard';
import { EmailModal } from './components/EmailModal';
import { GuidePage } from './components/GuidePage';
import { LandingPage } from './components/LandingPage';
import { SettingsModal } from './components/SettingsModal';
import { ThemeToggle } from './components/ThemeToggle';
import type {
  ActionItemWithEmail,
  EmailRecord,
  HealthStatus,
  InboxDigestReport,
  UserPublic,
} from './types';
import { speakText, stopSpeaking } from './utils/speech';

const CATEGORIES = [
  'All',
  'Deadlines & Action Items',
  'Finance & Bills',
  'Work & Projects',
  'Travel & Bookings',
  'Updates & Newsletters',
  'Other',
];

const PRIORITIES = ['All', 'Urgent', 'High', 'Normal', 'Low'];

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('smart_mailer_theme') as 'light' | 'dark') || 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('smart_mailer_theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const [user, setUser] = useState<UserPublic | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [view, setView] = useState<'landing' | 'auth' | 'guide' | 'dashboard'>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [guideReturnTo, setGuideReturnTo] = useState<'landing' | 'dashboard'>('landing');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [emails, setEmails] = useState<EmailRecord[]>([]);
  const [actionItems, setActionItems] = useState<ActionItemWithEmail[]>([]);
  const [digest, setDigest] = useState<InboxDigestReport | null>(null);

  const [activeTab, setActiveTab] = useState<'emails' | 'tracker'>('emails');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedPriority, setSelectedPriority] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [timeWindow, setTimeWindow] = useState('all');

  const [selectedEmail, setSelectedEmail] = useState<EmailRecord | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [loadingDigest, setLoadingDigest] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<UiChatMessage[]>([]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    api
      .me()
      .then((u) => {
        setActiveSecretUser(u.id);
        setUser(u);
        setView('dashboard');
      })
      .catch(() => {
        setAuthToken(null);
      })
      .finally(() => setAuthChecking(false));
  }, []);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoadingEmails(true);
    setLoadingDigest(true);
    try {
      const [h, em, acts, dig] = await Promise.all([
        api.health(),
        api.getEmails({
          category: selectedCategory,
          priority: selectedPriority,
          search: searchQuery,
          time_window: timeWindow,
        }),
        api.getActionItems(),
        api.getDigest(timeWindow, false),
      ]);
      setHealth(h);
      setEmails(em);
      setActionItems(acts);
      setDigest(dig);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load inbox data',
      });
    } finally {
      setLoadingEmails(false);
      setLoadingDigest(false);
    }
  }, [user, selectedCategory, selectedPriority, searchQuery, timeWindow]);

  useEffect(() => {
    if (user && view === 'dashboard') {
      loadAll();
    }
  }, [user, view, loadAll]);

  const handleSync = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      const res = await api.sync();
      setBanner({
        type: 'info',
        text: `Synced ${res.source.toUpperCase()}: ${res.inserted} new email(s), ${res.skipped_duplicates} deduplicated.`,
      });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Sync failed',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleRegenerateDigest = async () => {
    setLoadingDigest(true);
    try {
      const fresh = await api.regenerateDigest(timeWindow);
      setDigest(fresh);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to regenerate digest',
      });
    } finally {
      setLoadingDigest(false);
    }
  };

  const handleToggleSpeak = (id: string, text: string) => {
    if (speakingId === id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    speakText(text, {
      onStart: () => setSpeakingId(id),
      onEnd: () => setSpeakingId(null),
      onError: () => setSpeakingId(null),
    });
  };

  const handleToggleActionItem = async (actionId: string) => {
    try {
      await api.toggleActionItem(actionId);
      const [acts, em, dig] = await Promise.all([
        api.getActionItems(),
        api.getEmails({
          category: selectedCategory,
          priority: selectedPriority,
          search: searchQuery,
          time_window: timeWindow,
        }),
        api.getDigest(timeWindow, true),
      ]);
      setActionItems(acts);
      setEmails(em);
      setDigest(dig);
      if (selectedEmail) {
        const updated = em.find((item) => item.id === selectedEmail.id);
        if (updated) setSelectedEmail(updated);
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update task',
      });
    }
  };

  const handleToggleRead = async (emailId: string) => {
    try {
      const updated = await api.toggleEmailRead(emailId);
      setEmails((prev) => prev.map((e) => (e.id === emailId ? updated : e)));
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update read status',
      });
    }
  };

  const handleSendChat = async (text: string) => {
    const userMsg: UiChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setChatLoading(true);
    try {
      const res = await api.chat(
        text,
        nextHistory.map((m) => ({ role: m.role, content: m.content })),
      );
      const assistantMsg: UiChatMessage = {
        id: `asst-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        referenced_emails: res.referenced_emails,
        tool_traces: res.tool_traces,
        draft: res.draft,
      };
      setChatMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Error: ${err instanceof Error ? err.message : 'Unable to reach assistant.'}`,
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleUpdateDraft = async (draftId: string, subject: string, body: string) => {
    const updated = await api.updateDraft(draftId, subject, body);
    setChatMessages((prev) =>
      prev.map((m) => (m.draft?.id === draftId ? { ...m, draft: updated } : m)),
    );
  };

  const handleConfirmSendDraft = async (draftId: string) => {
    try {
      const res = await api.confirmSendDraft(draftId);
      setChatMessages((prev) =>
        prev.map((m) => (m.draft?.id === draftId ? { ...m, draft: res.draft } : m)),
      );
      setBanner({
        type: 'info',
        text: `Reply to ${res.draft.to_email} confirmed and sent (${String(res.delivery.mode || 'demo')} mode).`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send draft',
      });
    }
  };

  const handleDiscardDraft = async (draftId: string) => {
    const res = await api.discardDraft(draftId);
    setChatMessages((prev) =>
      prev.map((m) => (m.draft?.id === draftId ? { ...m, draft: res.draft } : m)),
    );
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setAuthToken(null);
    setActiveSecretUser(null);
    setUser(null);
    setChatMessages([]);
    setView('landing');
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-400">
        Loading Smaran...
      </div>
    );
  }

  if (view === 'guide') {
    return (
      <GuidePage
        theme={theme}
        onToggleTheme={toggleTheme}
        onBack={() => setView(guideReturnTo)}
      />
    );
  }

  if (!user || view === 'landing') {
    if (view === 'auth') {
      return (
        <AuthPage
          initialMode={authMode}
          theme={theme}
          onToggleTheme={toggleTheme}
          onBack={() => setView('landing')}
          onAuthenticated={(u) => {
            setActiveSecretUser(u.id);
            setUser(u);
            setView('dashboard');
          }}
        />
      );
    }
    return (
      <LandingPage
        theme={theme}
        onToggleTheme={toggleTheme}
        onGetStarted={(m) => {
          setAuthMode(m);
          setView('auth');
        }}
        onOpenGuide={() => {
          setGuideReturnTo('landing');
          setView('guide');
        }}
      />
    );
  }

  const openCount = actionItems.filter((a) => !a.completed).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Inbox className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight">Smaran</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Signed in as <span className="font-semibold">{user.name}</span> ({user.role})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {health && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <span
                  className={`h-2 w-2 rounded-full ${
                    health.mail_provider === 'demo' ? 'bg-indigo-500' : 'bg-emerald-500'
                  }`}
                />
                {health.mail_provider === 'imap_smtp'
                  ? 'IMAP / SMTP'
                  : health.mail_provider === 'gmail'
                  ? 'Gmail OAuth'
                  : 'Demo Inbox'}
                <span className="text-slate-400">·</span>
                <Sparkles className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                {health.llm_provider === 'ollama'
                  ? `Ollama (${health.ollama_model || 'local'})`
                  : health.llm_provider === 'fallback'
                  ? 'Local Smart'
                  : health.llm_provider}
              </span>
            )}

            <button
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Settings className="h-3.5 w-3.5" />
              Mail & AI Settings
            </button>

            <button
              onClick={() => {
                setGuideReturnTo('dashboard');
                setView('guide');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Guide
            </button>

            {user.role === 'admin' && (
              <button
                onClick={() => setAdminOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
              >
                <Shield className="h-3.5 w-3.5" />
                Admin
              </button>
            )}

            <ThemeToggle theme={theme} onToggle={toggleTheme} />

            <button
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync Inbox'}
            </button>

            <button
              onClick={handleLogout}
              title="Sign Out"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {banner && (
        <div className="mx-auto max-w-[1440px] px-4 pt-3 sm:px-6">
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
              banner.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300'
                : 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-300'
            }`}
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {banner.text}
            </span>
            <button onClick={() => setBanner(null)} className="ml-4 underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 py-5 sm:px-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <DigestCard
            digest={digest}
            loading={loadingDigest}
            timeWindow={timeWindow}
            onTimeWindowChange={setTimeWindow}
            onRegenerate={handleRegenerateDigest}
            isSpeaking={speakingId === 'digest'}
            onToggleSpeak={(text) => handleToggleSpeak('digest', text)}
            onSelectEmailId={(emailId) => {
              const found = emails.find((e) => e.id === emailId);
              if (found) setSelectedEmail(found);
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <button
                onClick={() => setActiveTab('emails')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === 'emails'
                    ? 'bg-slate-900 text-white dark:bg-indigo-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Mail className="h-3.5 w-3.5" />
                Categorized Inbox ({emails.length})
              </button>
              <button
                onClick={() => setActiveTab('tracker')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === 'tracker'
                    ? 'bg-slate-900 text-white dark:bg-indigo-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <CheckSquare className="h-3.5 w-3.5" />
                Deadlines & Action Items ({openCount} open)
              </button>
            </div>

            {activeTab === 'emails' && (
              <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search subject, sender, entity..."
                    className="h-8 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <select
                  value={selectedPriority}
                  onChange={(e) => setSelectedPriority(e.target.value)}
                  className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p === 'All' ? 'All Priorities' : p}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {activeTab === 'emails' ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => {
                  const count =
                    cat === 'All'
                      ? digest?.total_emails ?? emails.length
                      : digest?.category_breakdown?.[cat] ?? 0;
                  return (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        selectedCategory === cat
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {cat} ({count})
                    </button>
                  );
                })}
              </div>

              {loadingEmails ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  Loading emails...
                </div>
              ) : emails.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  No emails match your current filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {emails.map((email) => (
                    <EmailCard
                      key={email.id}
                      email={email}
                      onSelect={setSelectedEmail}
                      onToggleRead={handleToggleRead}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            <DeadlinesTracker
              items={actionItems}
              onToggle={handleToggleActionItem}
              onOpenEmail={(emailId) => {
                const found = emails.find((e) => e.id === emailId);
                if (found) setSelectedEmail(found);
              }}
            />
          )}
        </div>

        <div className="lg:col-span-4 lg:sticky lg:top-20 lg:self-start">
          <ChatPanel
            messages={chatMessages}
            loading={chatLoading}
            speakingId={speakingId}
            onToggleSpeak={handleToggleSpeak}
            onSendMessage={handleSendChat}
            onUpdateDraft={handleUpdateDraft}
            onConfirmSendDraft={handleConfirmSendDraft}
            onDiscardDraft={handleDiscardDraft}
            onSelectEmail={setSelectedEmail}
          />
        </div>
      </main>

      <EmailModal
        email={selectedEmail}
        onClose={() => setSelectedEmail(null)}
        onToggleAction={handleToggleActionItem}
        onDraftReply={(email) =>
          handleSendChat(`Draft a reply to ${email.sender_name} about "${email.subject}"`)
        }
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenGuide={() => {
          setGuideReturnTo('dashboard');
          setView('guide');
        }}
        onSaved={loadAll}
      />

      <AdminPanel open={adminOpen} onClose={() => setAdminOpen(false)} />
    </div>
  );
}

export default App;
