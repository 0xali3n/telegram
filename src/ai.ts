/**
 * Fast draft rewrite — persona + rules in, final post out.
 * Model is chosen per request (OPENAI_MODEL), not in the OpenAI dashboard.
 */
import { env } from "./config.js";

export type RewriteOpts = {
  persona?: string;
  rules?: string;
  tagline?: string;
};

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
      "Sports, news, analysis only — never betting, odds, or gambling funnels.",
      "Keep the author's meaning. Fix grammar and make it punchy.",
      "No hashtag spam. No emojis unless the draft already uses them sparingly.",
      "Output ONLY the final post text — no quotes, no preamble, no explanations.",
    ].join(" ")
  );
}

function defaultTagline(): string {
  return env("AI_TAGLINE", "").trim();
}

export async function rewriteDraft(draft: string, opts: RewriteOpts = {}): Promise<string> {
  const text = (draft || "").trim();
  if (!text) return text;
  if (!aiEnabled()) return text;

  const key = env("OPENAI_API_KEY");
  const model = openaiModel();
  const persona = (opts.persona || defaultPersona()).trim();
  const rules = (opts.rules || defaultRules()).trim();
  const tagline = (opts.tagline || defaultTagline()).trim();

  const system = [
    persona,
    "",
    "Rules:",
    rules,
    tagline ? `\nIf helpful, end with this tagline on its own line: ${tagline}` : "",
    "",
    "Rewrite the user draft into one clean channel post. Return only that post.",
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
      // gpt-6-luna only accepts default temperature — omit the field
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
  return out || text;
}
