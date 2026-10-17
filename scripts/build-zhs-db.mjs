import { createReadStream, createWriteStream, readFileSync } from "node:fs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST_DIR = path.join(ROOT, "dist");
const DATA_DIR = path.join(ROOT, "data");

// --- Data sources (data/ is gitignored; see README for how to refresh) -----
//   A. magic-cards-zhs-oracle.json — community MTGZH translations (names +
//      full rules text + type) for ~35k oracle faces. This is the same source
//      mtgch.com serves; baking it in removes almost all runtime API lookups.
//      Pulled from the HeliumOctahelide/magic-cards-zhs release tarball
//      (zhs_oracle.json). Newlines are double-escaped (see unescapeZhsText).
//   B. magic-cards-zhs-names.json — community zh names, widest name coverage;
//      the current snapshot also folds in translated names from the latest
//      oracle release. Kept as the base name map.
//   C. AtomicCards.json.gz — MTGJSON. Supplies mana cost / power / toughness /
//      loyalty / defense, plus official WotC Chinese text as a fallback for
//      the handful of faces oracle.json has no text for.
//   D. scryfall-tokens.json — Scryfall token cards (scripts/fetch-tokens.mjs).
//      AtomicCards excludes tokens, so without this the local DB has token
//      names + text but no P/T. Tiny (~600 names) and build-time only.
//   E. magic-cards-zhs-flavor.json — community zh flavor text / flavor names
//      (zhs_flavor.json from the release tarball), keyed by printing (set +
//      collector number). Baked in so most hovers show flavor without a runtime
//      mtgch request. Flavor belongs to a printing, so only cards whose flavor
//      is identical across every printing get a name-level field; reprints with
//      differing flavor go into a print-level map keyed by SET/NUM.
const ORACLE_PATH = path.join(DATA_DIR, "magic-cards-zhs-oracle.json");
const NAMES_PATH = path.join(DATA_DIR, "magic-cards-zhs-names.json");
const ATOMIC_PATH = path.join(DATA_DIR, "AtomicCards.json.gz");
const TOKENS_PATH = path.join(DATA_DIR, "scryfall-tokens.json");
const FLAVOR_PATH = path.join(DATA_DIR, "magic-cards-zhs-flavor.json");
const OUT_PATH = path.join(DIST_DIR, "en2zhs.json.gz");

// magic-cards-zhs double-escapes line breaks: the JSON carries the two
// characters backslash backslash before 'n', meaning the source generator
// stringified the text twice. Undo that to get real newlines. A literal quote
// in the text is likewise double-escaped to backslash quote after parsing, so
// drop that redundant backslash too.
function unescapeZhsText(text) {
  if (!text) return text;
  return text.replace(/\\\\n/g, "\n").replace(/\\n/g, "\n").replace(/\\"/g, '"');
}

// Parse one JSONL record from a magic-cards-zhs file. The upstream files
// occasionally double-escape a quote: a literal backslash + quote in the card
// text lands in the file as two backslashes followed by a quote ("\\""), which
// is not valid JSON — the parser reads the first two backslashes as one escaped
// backslash and then the quote closes the string early, so JSON.parse throws
// and the whole record is lost (this silently dropped ~2350 oracle faces,
// leaving their cards named in English). Valid double-escaping needs three
// backslashes; add the missing one and retry.
function parseZhsLine(line) {
  const twoBackslashesQuote = "\\" + "\\" + '"';
  const threeBackslashesQuote = "\\" + "\\" + "\\" + '"';
  const repair = (s) => s.split(twoBackslashesQuote).join(threeBackslashesQuote);
  try {
    return JSON.parse(line);
  } catch (_) {
    try {
      return JSON.parse(repair(line));
    } catch (_) {
      return null;
    }
  }
}

function score(entry) {
  return (entry.zhName ? 1 : 0) + (entry.zhText ? 2 : 0);
}

// A: zhs_oracle.json — JSONL, one face per line.
function loadOracle() {
  const raw = readFileSync(ORACLE_PATH, "utf-8");
  const lines = raw.split("\n").filter((l) => l.trim().length > 0);
  const map = new Map();
  let dropped = 0;
  for (const line of lines) {
    const o = parseZhsLine(line);
    if (!o) {
      dropped++;
      continue;
    }
    const key = String(o.name || "").toLowerCase().trim();
    if (!key) continue;
    // An empty English oracle_text means the card genuinely has no rules text
    // (vanilla creatures, basic lands) — no runtime API upgrade can help. Cards
    // with oracle text that simply aren't translated yet still get upgraded.
    const noText = !o.oracle_text;
    const entry = {
      zhName: o.translated_name || undefined,
      zhText: noText ? undefined : unescapeZhsText(o.translated_text) || undefined,
      zhType: o.translated_type || undefined,
      noText,
    };
    const prev = map.get(key);
    if (!prev || score(entry) > score(prev)) map.set(key, entry);
  }
  console.log(`[oracle] ${map.size} unique names loaded${dropped ? ` (${dropped} unparsable lines skipped)` : ""}`);
  return map;
}

// B: magic-cards-zhs-names.json — { source, release, names: {en: zh} }
async function loadNames() {
  const raw = await readFile(NAMES_PATH, "utf-8");
  const data = JSON.parse(raw);
  const names = data.names ?? {};
  console.log(`[names] ${Object.keys(names).length} entries (source: ${data.source}, release: ${data.release})`);
  return { names, release: data.release };
}

// C: MTGJSON AtomicCards — per-face printings carry cost / P/T / loyalty /
//    defense and (sometimes) official Chinese text.
async function loadAtomic() {
  const { gunzip } = await import("node:zlib");
  const { promisify } = await import("node:util");
  const gunzipAsync = promisify(gunzip);

  const compressed = await readFile(ATOMIC_PATH);
  const data = JSON.parse((await gunzipAsync(compressed)).toString("utf-8"));
  const cards = data.data ?? {};

  const faces = new Map();
  for (const [key, printings] of Object.entries(cards)) {
    if (!Array.isArray(printings)) continue;
    for (const printing of printings) {
      const faceName = printing.faceName || printing.name;
      const lower = String(faceName || "").toLowerCase().trim();
      if (!lower) continue;
      const zh = (printing.foreignData || []).find((f) => f.language === "Chinese Simplified");
      const entry = {
        zhName: (zh && zh.name) || undefined,
        zhText: (zh && zh.text) || undefined,
        zhType: (zh && zh.type) || undefined,
        c: printing.manaCost || undefined,
        p: printing.power || undefined,
        q: printing.toughness || undefined,
        l: printing.loyalty || undefined,
        d: printing.defense || undefined,
      };
      const prev = faces.get(lower);
      if (!prev || score(entry) > score(prev)) {
        faces.set(lower, entry);
      } else {
        // Keep the higher-scoring entry but fill any fields the weak one has.
        if (!prev.c && entry.c) prev.c = entry.c;
        if (!prev.p && entry.p) prev.p = entry.p;
        if (!prev.q && entry.q) prev.q = entry.q;
        if (!prev.l && entry.l) prev.l = entry.l;
        if (!prev.d && entry.d) prev.d = entry.d;
      }
    }
  }
  console.log(`[atomic] ${faces.size} faces indexed`);
  return faces;
}

function copyStats(at, entry) {
  if (at) {
    if (at.c) entry.c = at.c;
    if (at.p) entry.p = at.p;
    if (at.q) entry.q = at.q;
    if (at.l) entry.l = at.l;
    if (at.d) entry.d = at.d;
  }
}

// D: scryfall-tokens.json — { source, count, cards: { name: {c,p,q,l,d} } }
function loadTokens() {
  try {
    const raw = readFileSync(TOKENS_PATH, "utf-8");
    const data = JSON.parse(raw);
    const tokens = data.cards ?? {};
    console.log(`[tokens] ${Object.keys(tokens).length} token names loaded`);
    return tokens;
  } catch (_) {
    console.log("[tokens] scryfall-tokens.json missing — token P/T skipped");
    return {};
  }
}

// E: magic-cards-zhs-flavor.json — JSONL, one flavor entry per printing.
//   name = printed English name, set + collector_number = printing identity,
//   translated_flavor_text / translated_flavor_name = Simplified Chinese.
// Returns { nameFlavor, prints }:
//   nameFlavor: name -> { f, fn } — only for names whose flavor is identical
//     across every printing (safe to attach at the name level).
//   prints: "SET/NUM" -> [f, fn?] — for names whose flavor varies by printing.
function loadFlavor() {
  let raw;
  try {
    raw = readFileSync(FLAVOR_PATH, "utf-8");
  } catch (_) {
    console.log("[flavor] magic-cards-zhs-flavor.json missing — flavor skipped");
    return { nameFlavor: new Map(), prints: {} };
  }
  const lines = raw.split("\n").filter((l) => l.trim().length > 0);
  const sigVal = new Map(); // signature -> { f, fn }
  const byName = new Map(); // name -> Set(signature)
  const records = [];
  let dropped = 0;
  for (const line of lines) {
    const x = parseZhsLine(line);
    if (!x) {
      dropped++;
      continue;
    }
    const f = unescapeZhsText(x.translated_flavor_text) || undefined;
    const fn = x.translated_flavor_name || undefined;
    if (!f && !fn) continue;
    const sig = (f || "") + "\u0000" + (fn || "");
    if (!sigVal.has(sig)) sigVal.set(sig, { f, fn });
    const name = String(x.name || "").toLowerCase().trim();
    if (name) {
      if (!byName.has(name)) byName.set(name, new Set());
      byName.get(name).add(sig);
    }
    records.push({
      name,
      key: String(x.set || "").toUpperCase().trim() + "/" + String(x.collector_number || "").trim().toLowerCase(),
      set: String(x.set || "").toUpperCase().trim(),
      num: String(x.collector_number || "").trim().toLowerCase(),
      sig,
    });
  }

  const nameFlavor = new Map();
  const ambiguous = new Set();
  for (const [name, sigs] of byName) {
    if (sigs.size === 1) nameFlavor.set(name, sigVal.get(sigs.values().next().value));
    else ambiguous.add(name);
  }

  const prints = {};
  for (const r of records) {
    if (!r.set || !r.num || !ambiguous.has(r.name)) continue;
    const v = sigVal.get(r.sig);
    prints[r.set + "/" + r.num] = v.fn ? [v.f, v.fn] : [v.f];
  }

  console.log(
    `[flavor] ${records.length} entries → ${nameFlavor.size} name-level, ${Object.keys(prints).length} print-level${dropped ? ` (${dropped} unparsable lines skipped)` : ""}`,
  );
  return { nameFlavor, prints };
}

// Attach a name-level flavor field when the card's flavor is print-invariant.
function applyNameFlavor(entry, key, nameFlavor) {
  const nf = nameFlavor.get(key);
  if (!nf) return;
  if (nf.f) entry.f = nf.f;
  if (nf.fn) entry.fn = nf.fn;
}

function merge(names, release, oracle, atomic, tokens, flavor) {
  const nameFlavor = (flavor && flavor.nameFlavor) || new Map();
  let withText = 0;
  let nameOnly = 0;
  let withFlavor = 0;
  const merged = {};

  for (const [enName, zhName] of Object.entries(names)) {
    const key = enName.toLowerCase();
    const or = oracle.get(key);
    const at = atomic.get(key);
    const entry = { n: zhName };

    if (or && or.zhText) {
      entry.t = or.zhText;
      withText++;
    } else if (at && at.zhText) {
      entry.t = at.zhText;
      withText++;
    } else {
      nameOnly++;
      if (or && or.noText) entry.o = 1; // genuinely textless (vanilla) — no API upgrade
    }

    if (or && or.zhType) entry.y = or.zhType;
    else if (at && at.zhType) entry.y = at.zhType;

    copyStats(at, entry);
    applyNameFlavor(entry, key, nameFlavor);
    merged[key] = entry;
  }

  // Faces present in oracle/atomic but missing from the names map.
  for (const [key, or] of oracle) {
    if (merged[key]) continue;
    const at = atomic.get(key);
    const entry = { n: or.zhName || (at && at.zhName) || key };
    if (or.zhText) {
      entry.t = or.zhText;
      withText++;
    } else if (at && at.zhText) {
      entry.t = at.zhText;
      withText++;
    } else {
      nameOnly++;
      if (or.noText) entry.o = 1;
    }
    if (or.zhType) entry.y = or.zhType;
    else if (at && at.zhType) entry.y = at.zhType;
    copyStats(at, entry);
    applyNameFlavor(entry, key, nameFlavor);
    merged[key] = entry;
  }

  // MTGJSON-only faces (e.g. some tokens) — name may fall back to English.
  for (const [key, at] of atomic) {
    if (merged[key]) continue;
    const entry = { n: at.zhName || key };
    if (at.zhText) {
      entry.t = at.zhText;
      withText++;
    } else {
      nameOnly++;
    }
    if (at.zhType) entry.y = at.zhType;
    copyStats(at, entry);
    applyNameFlavor(entry, key, nameFlavor);
    merged[key] = entry;
  }

  // Scryfall token stats — fill in P/T / cost for token names (Soldier, Goblin,
  // Beast, …) that AtomicCards doesn't carry. Only ever adds missing fields; a
  // name that is also a real card keeps its AtomicCards data.
  let tokenEnriched = 0;
  for (const [key, tk] of Object.entries(tokens || {})) {
    const e = merged[key];
    if (!e) continue;
    let changed = false;
    if (!e.c && tk.c) { e.c = tk.c; changed = true; }
    if (e.p == null && tk.p != null) { e.p = tk.p; changed = true; }
    if (e.q == null && tk.q != null) { e.q = tk.q; changed = true; }
    if (e.l == null && tk.l != null) { e.l = tk.l; changed = true; }
    if (e.d == null && tk.d != null) { e.d = tk.d; changed = true; }
    if (changed) tokenEnriched++;
  }
  console.log(`[tokens] enriched ${tokenEnriched} DB entries with token stats`);

  for (const key in merged) {
    if (merged[key].f || merged[key].fn) withFlavor++;
  }
  const prints = (flavor && flavor.prints) || {};

  return {
    _meta: {
      source: "HeliumOctahelide/magic-cards-zhs (oracle ⊕ names ⊕ flavor) ⊕ MTGJSON AtomicCards",
      release,
      total: Object.keys(merged).length,
      nameFlavor: nameFlavor.size,
      printFlavor: Object.keys(prints).length,
    },
    cards: merged,
    prints,
    stats: { withText, nameOnly, withFlavor },
  };
}

async function main() {
  await mkdir(DIST_DIR, { recursive: true });

  console.log("Building zh database (v2 — oracle ⊕ names ⊕ flavor ⊕ atomic ⊕ tokens)…\n");
  const [{ names, release }, oracle, atomic] = await Promise.all([
    loadNames(),
    Promise.resolve(loadOracle()),
    loadAtomic(),
  ]);
  const tokens = loadTokens();
  const flavor = loadFlavor();

  const db = merge(names, release, oracle, atomic, tokens, flavor);
  console.log(
    `[merge] ${Object.keys(db.cards).length} entries: ` +
      `${db.stats.withText} with text, ${db.stats.nameOnly} name-only, ` +
      `${db.stats.withFlavor} with name-level flavor; ` +
      `${Object.keys(db.prints).length} print-level flavors`
  );

  // Sanity check a few name-only cards from v1 that should now have text.
  for (const probe of ["black lotus", "savannah lions", "tarmogoyf", "delver of secrets", "insectile aberration", "soldier", "goblin", "treasure"]) {
    const e = db.cards[probe];
    console.log(`  ${probe.padEnd(22)} ${e ? (e.t ? "TEXT " + e.n : "name-only " + e.n) : "MISSING"}${e && e.c ? " | cost " + e.c : ""}${e && e.p != null ? " | " + e.p + "/" + e.q : ""}`);
  }
  // Verify newline unescaping on a multi-paragraph card.
  const rs = db.cards["rocksteady, mutant marauder"];
  if (rs && rs.t) {
    console.log("  newline check:", JSON.stringify(rs.t.slice(rs.t.indexOf("牌库"), rs.t.indexOf("牌库") + 26)));
  }

  const json = JSON.stringify(db);
  console.log(`[write] JSON ${(json.length / 1024 / 1024).toFixed(2)} MB`);

  const rawPath = path.join(DIST_DIR, "en2zhs.json");
  await writeFile(rawPath, json);
  await pipeline(
    createReadStream(rawPath),
    createGzip({ level: 9 }),
    createWriteStream(OUT_PATH),
  );
  const { stat } = await import("node:fs/promises");
  const gzStat = await stat(OUT_PATH);
  console.log(`[write] Gzipped: ${(gzStat.size / 1024 / 1024).toFixed(2)} MB`);
  console.log(`\nDone → ${OUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
