// Instant, forgiving name suggestions for the RSVP guest search (runs in the browser).

export const normName = (s: string) =>
  String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const words = (s: string) => normName(s).split(" ").filter(Boolean);

/** Edit distance with an early exit once it passes `max`. */
function dist(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** How a typed word fits a name word: 3 = starts it, 1 = close with a typo, 0 = no. */
function wordFit(q: string, w: string): number {
  if (w.startsWith(q)) return 3;
  if (q.length < 3) return 0;
  const max = q.length >= 6 ? 2 : 1;
  return dist(q, w.slice(0, q.length), max) <= max || dist(q, w, max) <= max ? 1 : 0;
}

/**
 * Best matches first: the whole name starting with what was typed, then every typed word starting a name word
 * (in any order: "valle rol" finds "Rolando Valle"), then text found anywhere, then near-misses with a typo.
 */
export function suggest<T extends { name: string }>(list: T[], query: string, limit = 6): T[] {
  const q = normName(query);
  if (!q) return [];
  const qw = q.split(" ");
  const scored: { item: T; score: number }[] = [];
  for (const item of list) {
    const n = normName(item.name);
    const nw = n.split(" ");
    let score = 0;
    if (n.startsWith(q)) score = 100;
    else {
      const fits = qw.map((x) => Math.max(0, ...nw.map((w) => wordFit(x, w))));
      if (fits.every((f) => f === 3)) score = 80;
      else if (n.includes(q) || n.replace(/ /g, "").includes(q.replace(/ /g, ""))) score = 60; // "de la" finds "dela"
      else if (fits.every((f) => f > 0)) score = 40 - fits.filter((f) => f === 1).length;
    }
    if (score) scored.push({ item, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length || a.item.name.localeCompare(b.item.name))
    .slice(0, limit)
    .map((s) => s.item);
}

/** Splits a name into [text, highlighted] parts: the start of each word that a typed word begins. */
export function highlight(name: string, query: string): { text: string; on: boolean }[] {
  const qw = words(query);
  const out: { text: string; on: boolean }[] = [];
  for (const part of name.split(/(\s+)/)) {
    const n = normName(part);
    const len = n ? Math.max(0, ...qw.filter((q) => n.startsWith(q)).map((q) => q.length)) : 0;
    // normalised and original lengths match for plain letters; accented letters fall back to no highlight
    if (len && normName(part.slice(0, len)) === n.slice(0, len)) out.push({ text: part.slice(0, len), on: true }, { text: part.slice(len), on: false });
    else out.push({ text: part, on: false });
  }
  return out.filter((p) => p.text);
}
