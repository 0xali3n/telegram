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

export type PaymentSettings = {
  id: number;
  network_label: string;
  trc20_address: string;
  qr_image_url: string | null;
  qr_url: string;
  updated_at?: string | null;
};

export type Overview = {
  ok: boolean;
  bot: BotInfo["bot"];
  poller: Health["poller"];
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
  payment_settings?: PaymentSettings;
};
