/**
 * Lightweight keyword scan — catches betting/scam leftovers after AI rewrite.
 */
const RISK_RE =
  /\b(odds?|betting|bet\b|bookie|bookmaker|casino|gambling|satta|aviator|crash\s*game|sure\s*shot|locked\s*odds|vip\s*(group|tips?|signals?)|promo\s*code|deposit|withdraw(al)?|upi\s*deposit|guaranteed\s*returns?|prediction\s*market|mirror\s*site|dm\s*["']?vip)\b/i;

export function riskHits(text: string): string[] {
  const t = text || "";
  if (!t.trim()) return [];
  const hits: string[] = [];
  const re = new RegExp(RISK_RE.source, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const w = m[0].toLowerCase();
    if (!hits.includes(w)) hits.push(w);
    if (hits.length >= 8) break;
  }
  return hits;
}

export function looksRisky(text: string): boolean {
  return riskHits(text).length > 0;
}
