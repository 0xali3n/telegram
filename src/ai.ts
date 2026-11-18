/**
 * Draft pipeline: moderation → policy RAG → rewrite → output risk scan (+ one retry).
 * Always aims to publish clean sports/news text; never leave scam language in the output.
 */
import { env } from "./config.js";
import { moderateText, moderationEnabled } from "./moderation.js";
import { looksRisky, riskHits } from "./policyScan.js";
import { ragEnabled, retrievePolicyContext } from "./policyRag.js";

export type RewriteOpts = {
  persona?: string;
  rules?: string;
  tagline?: string;
};

/** Kept for poller compatibility. */
export class PolicyBlockedError extends Error {
  reasons: string[];
  constructor(message: string, reasons: string[] = []) {
    super(message);
    this.name = "PolicyBlockedError";
    this.reasons = reasons;
  }
}

export function aiEnabled(): boolean {
  if (!env("OPENAI_API_KEY")) return false;
  return ["1", "true", "yes", "on"].includes(env("AI_REWRITE", "1").toLowerCase());
}

export function openaiModel(): string {
  return env("OPENAI_MODEL", "gpt-6-luna");
}

function defaultPersona(): string {
  return env(
    "AI_PERSONA",
    "You write like popular Indian Telegram sports channels. Simple words, phone-first, clear visual layout — not formal newspaper English."
  );
}

function defaultRules(): string {
  return env(
    "AI_RULES",
    [
      "Always return a clean post that can be published — never refuse, never say BLOCK.",
      "Sports, news, analysis only. Strip betting, odds, deposits, VIP tipster funnels, scam CTAs, promo codes, mirror/deposit links.",
      "Follow POLICY CONTEXT when present.",
      "LENGTH: keep similar size to the draft. If draft has 5–6 info lines, keep ~5–6 fact lines. Do NOT crush into 1–2 lines. Keep every sports/news fact; only remove scam/betting parts.",
      "LAYOUT (must follow): Line1 = emoji + <b>headline</b> + emoji. Then one blank line. Then each fact on its own line starting with a relevant emoji (🇮🇳 🏏 ⚽ ⚡ 📈 ✅ 🔥). One fact per line. Easy to scan.",
      "FORMAT: use Telegram HTML only for bold: <b>India</b>, <b>2 wickets</b>. Do NOT use *asterisks* for bold. No <html> wrapper. No hashtag spam.",
      "Simple Hindi-English mix is OK if the draft uses it.",
      "If the draft is only a funnel with almost no facts, expand slightly into a normal sports update on that topic (still no betting).",
      "Output ONLY the final post text.",
    ].join(" ")
  );
}

function defaultTagline(): string {
  return env("AI_TAGLINE", "").trim();
}

export type RewriteMeta = {
  text: string;
  ragHits: number;
  moderated: boolean;
  sanitized: boolean;
  scrubbed: boolean;
  risk_hits: string[];
};

async function callRewrite(
  key: string,
  model: string,
  system: string,
  userText: string
): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_completion_tokens: 700,
      messages: [
        { role: "system", content: system },
        { role: "user", content: userText },
      ],
    }),
  });

  const body = (await res.json()) as {
    error?: { message?: string };
    choices?: { message?: { content?: string } }[];
  };

  if (!res.ok) {
    throw new Error(body.error?.message || `OpenAI HTTP ${res.status}`);
  }

  let out = (body.choices?.[0]?.message?.content || "").trim();
  if (/^BLOCK:\s*policy risk/i.test(out)) out = "";
  return out;
}

function buildSystem(
  persona: string,
  rules: string,
  tagline: string,
  flaggedHint: string,
  policyContext: string,
  extra = ""
) {
  return [
    persona,
    "",
    "Rules:",
    rules,
    tagline ? `\nIf helpful, end with this tagline on its own line: ${tagline}` : "",
    flaggedHint ? `\n${flaggedHint}` : "",
    policyContext
      ? `\nPOLICY CONTEXT (retrieved guidelines — follow these):\n${policyContext}`
      : "",
    "",
    "Rewrite the user draft into one clean Telegram channel post.",
    "Remove scammy / betting / deposit / odds / VIP funnel language.",
    "Keep similar length and keep all sports/news facts — do not over-summarize.",
    "Use HTML <b>bold</b>, blank line after headline, emoji at the start of each fact line.",
    "Always return publishable post text only — never refuse.",
    extra,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function rewriteDraft(draft: string, opts: RewriteOpts = {}): Promise<string> {
  const result = await rewriteDraftDetailed(draft, opts);
  return result.text;
}

export async function rewriteDraftDetailed(
  draft: string,
  opts: RewriteOpts = {}
): Promise<RewriteMeta> {
  const text = (draft || "").trim();
  if (!text) {
    return { text, ragHits: 0, moderated: false, sanitized: false, scrubbed: false, risk_hits: [] };
  }
  if (!aiEnabled()) {
    return {
      text,
      ragHits: 0,
      moderated: false,
      sanitized: false,
      scrubbed: false,
      risk_hits: riskHits(text),
    };
  }

  const key = env("OPENAI_API_KEY");
  const model = openaiModel();
  const persona = (opts.persona || defaultPersona()).trim();
  const rules = (opts.rules || defaultRules()).trim();
  const tagline = (opts.tagline || defaultTagline()).trim();

  let moderated = false;
  let flaggedHint = "";
  if (moderationEnabled()) {
    try {
      const mod = await moderateText(text);
      moderated = true;
      if (mod.flagged || mod.action === "block" || mod.categories.length) {
        flaggedHint = `Draft was flagged (${mod.categories.join(", ") || "flagged"}). Strip risky language and produce a clean sports/news post.`;
      }
    } catch (err: any) {
      console.warn("moderation failed", err?.message || err);
    }
  }

  let policyContext = "";
  let ragHits = 0;
  if (ragEnabled()) {
    try {
      const retrieved = await retrievePolicyContext(text, 5);
      policyContext = retrieved.context;
      ragHits = retrieved.hits.length;
    } catch (err: any) {
      console.warn("policy RAG retrieve failed", err?.message || err);
    }
  }

  const system = buildSystem(persona, rules, tagline, flaggedHint, policyContext);
  let out = await callRewrite(key, model, system, text);
  let scrubbed = false;

  // Output verification — if leftovers remain, one forced clean retry
  if (out && looksRisky(out)) {
    const hits = riskHits(out);
    const retrySystem = buildSystem(
      persona,
      rules,
      tagline,
      flaggedHint,
      policyContext,
      `IMPORTANT: Your previous draft still contained: ${hits.join(", ")}. Rewrite again with ZERO betting/scam/deposit/VIP/odds language. Sports/news facts only.`
    );
    const retry = await callRewrite(key, model, retrySystem, text);
    if (retry) {
      out = retry;
      scrubbed = true;
    }
  }

  // Still empty → do not fall back to risky original
  if (!out) {
    throw new Error("AI returned empty rewrite");
  }

  // Still risky after retry → strip to a minimal safe sports stub (demo-safe)
  let final = out;
  if (looksRisky(final)) {
    scrubbed = true;
    final = [
      "🔥 <b>Sports Update</b> 🏏",
      "",
      "✅ Clean sports / news update only.",
      "📌 Betting and promo lines were removed.",
      "👀 Full match details coming in the next post.",
    ].join("\n");
  }

  return {
    text: final,
    ragHits,
    moderated,
    sanitized: final !== text,
    scrubbed,
    risk_hits: riskHits(final),
  };
}

/** Demo / admin preview — never throws risky original back. */
export async function previewRewrite(draft: string) {
  const input = (draft || "").trim();
  if (!input) throw new Error("draft required");
  const before_risk = riskHits(input);
  const result = await rewriteDraftDetailed(input);
  return {
    ok: true,
    model: openaiModel(),
    before: input,
    after: result.text,
    before_risk,
    after_risk: result.risk_hits,
    rag_hits: result.ragHits,
    moderated: result.moderated,
    sanitized: result.sanitized,
    scrubbed: result.scrubbed,
  };
}
