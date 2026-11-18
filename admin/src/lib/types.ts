export type Health = {
  ok: boolean;
  poller: {
    running?: boolean;
    mode?: string;
    last_error?: string | null;
    updates_seen?: number;
    echoed?: number;
    deleted?: number;
    verified_channels?: number;
    allowed_joins?: number;
    left_unauthorized?: number;
  };
};

export type BotInfo = {
  ok: boolean;
  bot: { id?: number | null; username?: string; name?: string };
  supabase_verified_channels?: number[];
  supabase_verified_channels_count?: number;
  poller?: Health["poller"];
};

export type UserRow = {
  telegram_id: number;
  username?: string | null;
  first_name?: string | null;
  flow_state?: string | null;
  selected_plan?: string | null;
  plan_status?: string | null;
  payment_status?: string | null;
  payment_amount?: number | null;
  paid_at?: string | null;
  plan_started_at?: string | null;
  plan_expires_at?: string | null;
  days_remaining?: number | null;
  channel_username?: string | null;
  channel_chat_id?: number | null;
  channel_title?: string | null;
  channel_status?: string | null;
  channel_verified_at?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

export type ChannelRow = {
  telegram_id: number;
  username?: string | null;
  chat_id?: number | null;
  title?: string | null;
  status?: string | null;
  verified_at?: string | null;
  owner_username?: string | null;
  plan_status?: string | null;
  selected_plan?: string | null;
  has_active_subscription?: boolean;
  allowed_now?: boolean;
  paused?: boolean;
};

export type PendingPayment = {
  telegram_id: number;
  username?: string | null;
  first_name?: string | null;
  selected_plan?: string | null;
  plan_status?: string | null;
  payment_status?: string | null;
  payment_amount?: number | null;
  channel_username?: string | null;
  channel_title?: string | null;
  updated_at?: string | null;
};

export type AiStatus = {
  enabled?: boolean;
  model?: string | null;
  rag?: boolean;
  moderation?: boolean;
  policy_index?: {
    loaded?: boolean;
    chunks?: number;
    model?: string | null;
    built_at?: string | null;
  } | null;
  rewrites?: number;
  sanitized?: number;
  scrubbed?: number;
  skipped?: number;
  errors?: number;
  rag_hits?: number;
};

export type AiPreview = {
  ok: boolean;
  model?: string;
  before: string;
  after: string;
  before_risk?: string[];
  after_risk?: string[];
  rag_hits?: number;
  moderated?: boolean;
  sanitized?: boolean;
  scrubbed?: boolean;
};

export type Overview = {
  ok: boolean;
  bot: BotInfo["bot"];
  poller: Health["poller"] & Record<string, unknown>;
  ai?: AiStatus;
  stats: {
    customers: number;
    active_plans: number;
    pending_payment: number;
    verified_channels: number;
    pending_channels: number;
    paused_channels?: number;
  };
  users: UserRow[];
  channels: ChannelRow[];
  pending_payments?: PendingPayment[];
};
