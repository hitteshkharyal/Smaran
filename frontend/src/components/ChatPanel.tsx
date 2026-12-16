import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Mic,
  MicOff,
  Send,
  Volume2,
  Square,
  Check,
  Trash2,
  Wrench,
  ShieldCheck,
} from 'lucide-react';
import type { DraftPreview, EmailRecord, ToolTrace } from '../types';
import {
  createSpeechRecognizer,
  isSttSupported,
  type SpeechRecognitionLike,
} from '../utils/speech';

export interface UiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  referenced_emails?: EmailRecord[];
  tool_traces?: ToolTrace[];
  draft?: DraftPreview | null;
}

interface ChatPanelProps {
  messages: UiChatMessage[];
  loading: boolean;
  speakingId: string | null;
  onToggleSpeak: (id: string, text: string) => void;
  onSendMessage: (text: string) => void;
  onUpdateDraft: (draftId: string, subject: string, body: string) => Promise<void>;
  onConfirmSendDraft: (draftId: string) => Promise<void>;
  onDiscardDraft: (draftId: string) => Promise<void>;
  onSelectEmail: (email: EmailRecord) => void;
}

const SUGGESTED_PROMPTS = [
  'Find emails about invoices or deadlines this week',
  'Summarize messages from Marcus',
  'Draft a reply to Dr. Elena Vance',
];

export function ChatPanel({
  messages,
  loading,
  speakingId,
  onToggleSpeak,
  onSendMessage,
  onUpdateDraft,
  onConfirmSendDraft,
  onDiscardDraft,
  onSelectEmail,
}: ChatPanelProps) {
  const [input, setInput] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [sttError, setSttError] = useState<string | null>(null);
  const [editingDrafts, setEditingDrafts] = useState<Record<string, { subject: string; body: string }>>({});
  const recognizerRef = useRef<SpeechRecognitionLike | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const startOrStopRecording = () => {
    setSttError(null);
    if (isRecording) {
      recognizerRef.current?.stop();
      setIsRecording(false);
      return;
    }
    const rec = createSpeechRecognizer();
    if (!rec) {
      setSttError('Voice input (Web Speech API) is not supported in this browser.');
      return;
    }
    recognizerRef.current = rec;
    setLiveTranscript('');
    setIsRecording(true);

    rec.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setLiveTranscript(transcript);
      setInput(transcript);
    };

    rec.onerror = (event) => {
      setSttError(`Microphone error: ${event.error}`);
      setIsRecording(false);
    };

    rec.onend = () => {
      setIsRecording(false);
    };

    rec.start();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    if (isRecording) {
      recognizerRef.current?.stop();
      setIsRecording(false);
    }
    setLiveTranscript('');
    setInput('');
    onSendMessage(trimmed);
  };

  const getDraftState = (draft: DraftPreview) =>
    editingDrafts[draft.id] || { subject: draft.subject, body: draft.body };

  return (
    <aside className="flex h-[calc(100vh-7.5rem)] flex-col rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">AI Search & Action Assistant</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Tool-backed search · Safe draft previews</p>
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="space-y-3 py-4">
            <p className="text-xs text-slate-500">
              Ask me to search your inbox, summarize a sender, or draft a safe reply preview:
            </p>
            <div className="flex flex-col gap-2">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => onSendMessage(prompt)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/40"
                >
                  “{prompt}”
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          const isSpeaking = speakingId === msg.id;
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-800'
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.content}</div>

                {msg.role === 'assistant' && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2">
                    <button
                      onClick={() => onToggleSpeak(msg.id, msg.content)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                        isSpeaking
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {isSpeaking ? (
                        <>
                          <Square className="h-3 w-3 fill-current" /> Stop
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3 w-3" /> Read Aloud
                        </>
                      )}
                    </button>

                    {msg.tool_traces?.map((t, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700"
                      >
                        <Wrench className="h-2.5 w-2.5" />
                        {t.tool}
                        {t.result_count !== undefined && t.result_count !== null
                          ? ` (${t.result_count})`
                          : ''}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {msg.referenced_emails && msg.referenced_emails.length > 0 && (
                <div className="mt-2 flex max-w-[92%] flex-wrap gap-1.5">
                  {msg.referenced_emails.map((em) => (
                    <button
                      key={em.id}
                      onClick={() => onSelectEmail(em)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-left text-[11px] text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                    >
                      <span className="font-medium">{em.sender_name}:</span>{' '}
                      <span className="truncate">{em.subject.slice(0, 36)}</span>
                    </button>
                  ))}
                </div>
              )}

              {msg.draft && (
                <div className="mt-2.5 w-full rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-800">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {msg.draft.status === 'draft'
                        ? 'Draft Preview (Never Auto-Sent)'
                        : msg.draft.status === 'sent'
                        ? 'Confirmed & Sent'
                        : 'Discarded'}
                    </span>
                    <span className="text-[11px] text-slate-500">To: {msg.draft.to_email}</span>
                  </div>

                  {msg.draft.status === 'draft' ? (
                    <div className="mt-2 space-y-2">
                      <input
                        type="text"
                        value={getDraftState(msg.draft).subject}
                        onChange={(e) =>
                          setEditingDrafts((prev) => ({
                            ...prev,
                            [msg.draft!.id]: {
                              ...getDraftState(msg.draft!),
                              subject: e.target.value,
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-400 focus:outline-none"
                      />
                      <textarea
                        rows={4}
                        value={getDraftState(msg.draft).body}
                        onChange={(e) =>
                          setEditingDrafts((prev) => ({
                            ...prev,
                            [msg.draft!.id]: {
                              ...getDraftState(msg.draft!),
                              body: e.target.value,
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-400 focus:outline-none"
                      />
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          onClick={() => onDiscardDraft(msg.draft!.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                        >
                          <Trash2 className="h-3 w-3" /> Discard
                        </button>
                        <button
                          onClick={async () => {
                            const state = getDraftState(msg.draft!);
                            await onUpdateDraft(msg.draft!.id, state.subject, state.body);
                            await onConfirmSendDraft(msg.draft!.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                        >
                          <Check className="h-3 w-3" /> Confirm & Send
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1.5 text-xs text-slate-600">
                      Subject: <span className="font-medium">{msg.draft.subject}</span>
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
            Searching inbox & running tools...
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSubmit} className="border-t border-slate-100 p-3 dark:border-slate-800">
        {isRecording && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
            <span className="flex items-center gap-2 font-medium">
              <span className="h-2 w-2 animate-ping rounded-full bg-rose-600" />
              Listening... {liveTranscript ? `"${liveTranscript}"` : 'Speak now'}
            </span>
            <button type="button" onClick={startOrStopRecording} className="underline">
              Stop
            </button>
          </div>
        )}

        {sttError && (
          <div className="mb-2 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] text-amber-800">
            {sttError}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={startOrStopRecording}
            disabled={!isSttSupported() && !isRecording}
            title={
              isSttSupported()
                ? isRecording
                  ? 'Stop recording'
                  : 'Voice input (Speech-to-Text)'
                : 'Speech-to-Text unavailable in this browser'
            }
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
              isRecording
                ? 'border-rose-300 bg-rose-600 text-white animate-pulse'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
            } disabled:opacity-40`}
          >
            {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about emails, deadlines, or draft a reply..."
            className="h-9 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none"
          />

          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
