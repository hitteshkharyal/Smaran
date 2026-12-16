export type EmailCategory =
  | 'Deadlines & Action Items'
  | 'Finance & Bills'
  | 'Work & Projects'
  | 'Travel & Bookings'
  | 'Updates & Newsletters'
  | 'Other';

export type PriorityLevel = 'Urgent' | 'High' | 'Normal' | 'Low';

export interface ExtractedDeadline {
  label: string;
  date: string;
}

export interface ExtractedAmount {
  label: string;
  amount: string;
  due_date?: string | null;
}

export interface ActionItem {
  id: string;
  email_id: string;
  description: string;
  due_date?: string | null;
  completed: boolean;
}

export interface ActionItemWithEmail extends ActionItem {
  email_subject: string;
  sender_name: string;
  sender_email: string;
  priority: PriorityLevel;
  category: EmailCategory;
  received_at: string;
}

export interface EmailRecord {
  id: string;
  message_id: string;
  thread_id: string;
  sender_name: string;
  sender_email: string;
  subject: string;
  body: string;
  snippet: string;
  received_at: string;
  category: EmailCategory;
  priority: PriorityLevel;
  summary: string;
  deadlines: ExtractedDeadline[];
  amounts: ExtractedAmount[];
  action_items: ActionItem[];
  key_entities: string[];
  is_read: boolean;
  source: string;
}

export interface DigestItem {
  email_id: string;
  title: string;
  detail: string;
  priority: PriorityLevel;
  due_date?: string | null;
  amount?: string | null;
}

export interface InboxDigestReport {
  id: string;
  generated_at: string;
  time_window: string;
  total_emails: number;
  unread_count: number;
  urgent_items: DigestItem[];
  upcoming_deadlines: DigestItem[];
  financial_mentions: DigestItem[];
  pending_followups: DigestItem[];
  category_breakdown: Record<string, number>;
  executive_summary: string;
  llm_powered: boolean;
}

export interface DraftPreview {
  id: string;
  email_id?: string | null;
  to_email: string;
  to_name: string;
  subject: string;
  body: string;
  status: 'draft' | 'sent' | 'discarded';
  created_at: string;
}

export interface ToolTrace {
  tool: string;
  args: Record<string, unknown>;
  result_count?: number | null;
}

export interface ChatResponse {
  reply: string;
  referenced_emails: EmailRecord[];
  draft?: DraftPreview | null;
  tool_traces: ToolTrace[];
  llm_powered: boolean;
}

export interface HealthStatus {
  status: string;
  authenticated?: boolean;
  mail_provider?: string;
  gmail_configured?: boolean;
  gmail_connected?: boolean;
  llm_provider?: string;
  ollama_model?: string;
  email_count?: number;
}

export interface UserPublic {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  created_at: string;
}

export interface AuthResponse {
  token: string;
  user: UserPublic;
}

export interface PasswordResetRequestItem {
  id: string;
  user_id?: string | null;
  email: string;
  reason: string;
  status: 'pending' | 'resolved';
  created_at: string;
  resolved_at?: string | null;
  resolved_by?: string | null;
}

export interface UserSettingsPublic {
  llm_provider: 'fallback' | 'ollama' | 'openai' | 'gemini';
  ollama_base_url: string;
  ollama_model: string;
  has_openai_key: boolean;
  openai_model: string;
  has_gemini_key: boolean;
  gemini_model: string;
  mail_provider: 'demo' | 'imap_smtp' | 'gmail';
  imap_host: string;
  imap_port: number;
  smtp_host: string;
  smtp_port: number;
  mail_username: string;
  has_mail_password: boolean;
  gmail_client_id: string;
  has_gmail_client_secret: boolean;
  gmail_connected: boolean;
}

export interface UserSettingsUpdate {
  llm_provider?: string;
  ollama_base_url?: string;
  ollama_model?: string;
  openai_api_key?: string;
  openai_model?: string;
  gemini_api_key?: string;
  gemini_model?: string;
  mail_provider?: string;
  imap_host?: string;
  imap_port?: number;
  smtp_host?: string;
  smtp_port?: number;
  mail_username?: string;
  mail_password?: string;
  gmail_client_id?: string;
  gmail_client_secret?: string;
}

export interface OllamaStatus {
  installed: boolean;
  running: boolean;
  auto_started: boolean;
  base_url: string;
  models: string[];
  message: string;
}
