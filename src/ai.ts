/**
 * Draft pipeline: moderation → policy RAG → gpt-6-luna rewrite.
 */
import { env } from "./config.js";
import { moderateText, moderationEnabled } from "./moderation.js";
import { ragEnabled, retrievePolicyContext } from "./policyRag.js";

export type RewriteOpts = {
  persona?: string;
  rules?: string;
  tagline?: string;
};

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
    "You are the posting voice for a sports and news Telegram channel. Clear, confident, short."
  );
}

function defaultRules(): string {
  return env(
    "AI_RULES",
    [
      "Sports, news, analysis only — never betting, odds, deposit links, VIP tipster funnels, or gambling promotion.",
      "Follow POLICY CONTEXT when present (Telegram / India posting constraints).",
      "If the draft is primarily a betting/scam funnel, reply exactly: BLOCK: policy risk",
      "Otherwise keep the author's meaning, fix grammar, make it punchy.",
      "No hashtag spam. Output ONLY the final post text (or the BLOCK line).",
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
};

/**
 * Full safe rewrite. Throws PolicyBlockedError when moderation or model blocks.
 */
export async function rewriteDraft(draft: string, opts: RewriteOpts = {}): Promise<string> {
  const result = await rewriteDraftDetailed(draft, opts);
  return result.text;
}

export async function rewriteDraftDetailed(
  draft: string,
  opts: RewriteOpts = {}
): Promise<RewriteMeta> {
  const text = (draft || "").trim();
  if (!text) return { text, ragHits: 0, moderated: false };
  if (!aiEnabled()) return { text, ragHits: 0, moderated: false };

  const key = env("OPENAI_API_KEY");
  const model = openaiModel();
  const persona = (opts.persona || defaultPersona()).trim();
  const rules = (opts.rules || defaultRules()).trim();
  const tagline = (opts.tagline || defaultTagline()).trim();

  let moderated = false;
  if (moderationEnabled()) {
    const mod = await moderateText(text);
    moderated = true;
    if (mod.action === "block") {
      throw new PolicyBlockedError("Blocked by moderation", mod.categories);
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
      // Fail open on RAG retrieval errors — still rewrite with base rules
      console.warn("policy RAG retrieve failed", err?.message || err);
    }
  }

  const system = [
    persona,
    "",
    "Rules:",
    rules,
    tagline ? `\nIf helpful, end with this tagline on its own line: ${tagline}` : "",
    policyContext
      ? `\nPOLICY CONTEXT (retrieved guidelines — follow these):\n${policyContext}`
      : "",
    "",
    "Rewrite the user draft into one clean channel post that complies with the rules and POLICY CONTEXT.",
    "Return only that post, or exactly: BLOCK: policy risk",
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

  const out = (body.choices?.[0]?.message?.content || "").trim();
  if (/^BLOCK:\s*policy risk/i.test(out)) {
    throw new PolicyBlockedError("Blocked by policy rewrite", ["policy_rewrite"]);
  }

  // Optional second moderation pass on model output
  if (moderationEnabled() && out) {
    const modOut = await moderateText(out);
    if (modOut.action === "block") {
      throw new PolicyBlockedError("Blocked by output moderation", modOut.categories);
    }
  }

  return { text: out || text, ragHits, moderated };
}
