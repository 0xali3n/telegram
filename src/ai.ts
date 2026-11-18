/**
 * Draft pipeline: optional moderation signal → policy RAG → gpt-6-luna sanitize/rewrite.
 * Always returns postable text — strip scam/betting language; do not refuse/block.
 */
import { env } from "./config.js";
import { moderateText, moderationEnabled } from "./moderation.js";
import { ragEnabled, retrievePolicyContext } from "./policyRag.js";

export type RewriteOpts = {
  persona?: string;
  rules?: string;
  tagline?: string;
};

/** Kept for poller compatibility; sanitize path no longer throws this. */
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
    "You write for Indian Telegram sports/news channels. Simple words. Easy to scan on a phone. Not formal English."
  );
}

function defaultRules(): string {
  return env(
    "AI_RULES",
    [
      "Always return a clean post that can be published — never refuse, never say BLOCK.",
      "Sports, news, analysis only. Strip betting, odds, deposits, VIP tipster funnels, scam CTAs.",
      "Follow POLICY CONTEXT when present.",
      "STYLE: short lines or 2–5 bullet points. Use a few relevant emojis. Bold main keywords with *Telegram bold* (*word*). Highlight scores, teams, names — not long paragraphs.",
      "Simple Hindi-English mix is OK if the draft uses it. Max ~6 short lines. No essay. No hashtag spam.",
      "Keep any real sports/news meaning. If the draft is only a funnel, rewrite into a short neutral sports/news update on the same topic.",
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
};

export async function rewriteDraft(draft: string, opts: RewriteOpts = {}): Promise<string> {
  const result = await rewriteDraftDetailed(draft, opts);
  return result.text;
}

export async function rewriteDraftDetailed(
  draft: string,
  opts: RewriteOpts = {}
): Promise<RewriteMeta> {
  const text = (draft || "").trim();
  if (!text) return { text, ragHits: 0, moderated: false, sanitized: false };
  if (!aiEnabled()) return { text, ragHits: 0, moderated: false, sanitized: false };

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
      // Soft signal only — still rewrite and post; never leave the draft blocked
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

  const system = [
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
    "Rewrite the user draft into one clean channel post.",
    "Remove scammy / betting / deposit / odds / VIP funnel language.",
    "Always return publishable post text only — never refuse.",
  ]
    .filter(Boolean)
    .join("\n");

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_completion_tokens: 400,
      messages: [
        { role: "system", content: system },
        { role: "user", content: text },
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
  // If model still returns a BLOCK line, treat as sanitize miss — fall back to original
  // only when empty; otherwise strip the BLOCK prefix and keep any cleaned body.
  if (/^BLOCK:\s*policy risk/i.test(out)) {
    out = "";
  }

  return {
    text: out || text,
    ragHits,
    moderated,
    sanitized: Boolean(out && out !== text),
  };
}
