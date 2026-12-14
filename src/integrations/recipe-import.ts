/**
 * Recipe import from a web page (schema.org Recipe JSON-LD) or pasted plain text.
 *
 * Fetching arbitrary user-supplied URLs is an SSRF risk, so before every request
 * (including each redirect hop) we check: http/https only, no credentials, port 80/443,
 * and every DNS answer must be a public unicast address. Bodies are capped at 2 MB and
 * the whole operation at 10 s.
 *
 * The connection itself goes through `createPinnedFetch`, whose DNS lookup applies the
 * same address check, so a DNS-rebinding answer at connect time is refused too.
 */
import { parseIngredient } from "parse-ingredient";
import type { Nutrients } from "@/core/types";
import { INGREDIENTS } from "@/core/meals/ingredients";
import type { FetchLike, ImportedRecipe } from "./types";
import { BlockedAddressError, createPinnedFetch } from "./pinned-fetch";

const TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const NO_RECIPE_MESSAGE = "This page doesn't include structured recipe data; paste the recipe text instead";

export type ResolveHost = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

export interface RecipeImportOptions {
  fetchImpl?: FetchLike;
  resolveHost?: ResolveHost;
  /** Overrides for tests. */
  timeoutMs?: number;
  maxBytes?: number;
}

export class RecipeImportError extends Error {
  constructor(
    message: string,
    public readonly code: "blocked_url" | "fetch_failed" | "too_large" | "timeout" | "no_recipe" | "bad_content",
  ) {
    super(message);
    this.name = "RecipeImportError";
  }
}

// ---------------------------------------------------------------------------
// SSRF protection
// ---------------------------------------------------------------------------
const defaultResolveHost: ResolveHost = async (hostname) => {
  const { lookup } = await import("node:dns/promises");
  return lookup(hostname, { all: true, verbatim: true });
};

function parseIPv4(s: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((p) => p >= 0 && p <= 255) ? parts : null;
}

/** Expand an IPv6 string to 8 16-bit groups (handles "::" and a trailing dotted IPv4). */
function parseIPv6(input: string): number[] | null {
  let s = input.toLowerCase();
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  if (!s.includes(":")) return null;
  // Trailing embedded IPv4, e.g. ::ffff:127.0.0.1
  const lastColon = s.lastIndexOf(":");
  const tail = s.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = parseIPv4(tail);
    if (!v4) return null;
    s = `${s.slice(0, lastColon + 1)}${((v4[0]! << 8) | v4[1]!).toString(16)}:${((v4[2]! << 8) | v4[3]!).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const parse = (h: string) => (h === "" ? [] : h.split(":"));
  const head = parse(halves[0]!);
  const rest = halves.length === 2 ? parse(halves[1]!) : [];
  const groupsStr = halves.length === 2 ? [...head, ...Array(8 - head.length - rest.length).fill("0"), ...rest] : head;
  if (groupsStr.length !== 8) return null;
  const groups: number[] = [];
  for (const g of groupsStr) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    groups.push(parseInt(g, 16));
  }
  return groups;
}

function isBlockedIPv4(p: number[]): boolean {
  const [a, b, c] = p as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8 "this network" / unspecified
  if (a === 10) return true; // private
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local (cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 0 && c === 0) return true; // IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // private
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast 224/4, reserved 240/4, broadcast
  return false;
}

function isBlockedIPv6(g: number[]): boolean {
  const embeddedV4 = (): number[] => [g[6]! >> 8, g[6]! & 0xff, g[7]! >> 8, g[7]! & 0xff];
  const firstFiveZero = g.slice(0, 5).every((x) => x === 0);
  if (g.every((x) => x === 0)) return true; // :: unspecified
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1 loopback
  if (firstFiveZero && g[5] === 0xffff) return isBlockedIPv4(embeddedV4()); // ::ffff:0:0/96 mapped
  if (firstFiveZero && g[5] === 0) return true; // ::/96 IPv4-compatible (deprecated) — block outright
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return isBlockedIPv4(embeddedV4()); // NAT64
  if (g[0] === 0x2002) return isBlockedIPv4([g[1]! >> 8, g[1]! & 0xff, g[2]! >> 8, g[2]! & 0xff]); // 6to4
  if ((g[0]! & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0]! & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0]! & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local (deprecated)
  if ((g[0]! & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  if (g[0] === 0x0100 && g.slice(1, 4).every((x) => x === 0)) return true; // discard-only 100::/64
  return false;
}

/** True when an IP literal is not a public unicast address (or isn't parseable). */
export function isBlockedAddress(address: string): boolean {
  const v4 = parseIPv4(address);
  if (v4) return isBlockedIPv4(v4);
  const v6 = parseIPv6(address);
  if (v6) return isBlockedIPv6(v6);
  return true;
}

/** Validate a URL for outbound fetching. Throws RecipeImportError("blocked_url"). */
export async function assertPublicHttpUrl(raw: string, resolveHost: ResolveHost = defaultResolveHost): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new RecipeImportError("That doesn't look like a valid web address", "blocked_url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new RecipeImportError("Only http and https links can be imported", "blocked_url");
  }
  if (url.username || url.password) throw new RecipeImportError("Links with embedded credentials are not allowed", "blocked_url");
  if (url.port && url.port !== "80" && url.port !== "443") throw new RecipeImportError("Only the standard web ports (80/443) are allowed", "blocked_url");

  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (!host) throw new RecipeImportError("The link has no host", "blocked_url");
  if (host === "localhost" || host.endsWith(".localhost")) throw new RecipeImportError("Links to local or private addresses are not allowed", "blocked_url");

  const isLiteral = parseIPv4(host) !== null || parseIPv6(host) !== null;
  let addresses: string[];
  if (isLiteral) {
    addresses = [host];
  } else {
    let answers: Array<{ address: string; family: number }>;
    try {
      answers = await resolveHost(host);
    } catch {
      throw new RecipeImportError(`Couldn't find the website "${host}"`, "fetch_failed");
    }
    addresses = answers.map((a) => a.address);
    if (addresses.length === 0) throw new RecipeImportError(`Couldn't find the website "${host}"`, "fetch_failed");
  }
  if (addresses.some(isBlockedAddress)) {
    throw new RecipeImportError("Links to local or private addresses are not allowed", "blocked_url");
  }
  return url;
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------
async function readCapped(res: Response, maxBytes: number, controller: AbortController): Promise<string> {
  const len = Number(res.headers.get("content-length"));
  if (Number.isFinite(len) && len > maxBytes) {
    controller.abort();
    throw new RecipeImportError("The page is too large to import (over 2 MB)", "too_large");
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      controller.abort();
      throw new RecipeImportError("The page is too large to import (over 2 MB)", "too_large");
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  const charset = /charset=["']?([\w-]+)/i.exec(res.headers.get("content-type") ?? "")?.[1];
  try {
    return new TextDecoder(charset ?? "utf-8").decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

async function fetchHtml(rawUrl: string, opts: RecipeImportOptions): Promise<{ html: string; finalUrl: string }> {
  const resolveHost = opts.resolveHost ?? defaultResolveHost;
  const fetchImpl = opts.fetchImpl ?? createPinnedFetch(resolveHost, (a) => !isBlockedAddress(a));
  const maxBytes = opts.maxBytes ?? MAX_BODY_BYTES;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new RecipeImportError("The website took too long to respond", "timeout")), opts.timeoutMs ?? TIMEOUT_MS);
  try {
    let current = rawUrl;
    for (let hop = 0; ; hop++) {
      const url = await assertPublicHttpUrl(current, resolveHost);
      if (controller.signal.aborted) throw new RecipeImportError("The website took too long to respond", "timeout");
      let res: Response;
      try {
        res = await fetchImpl(url.toString(), {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: {
            Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
            "User-Agent": "Mozilla/5.0 (compatible; PersonalRecipeImporter/1.0)",
          },
        });
      } catch (e) {
        if (e instanceof RecipeImportError) throw e;
        if (e instanceof BlockedAddressError) throw new RecipeImportError("Links to local or private addresses are not allowed", "blocked_url");
        if (controller.signal.aborted) throw new RecipeImportError("The website took too long to respond", "timeout");
        throw new RecipeImportError("Couldn't load that page", "fetch_failed");
      }

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        await res.body?.cancel().catch(() => undefined);
        if (!location) throw new RecipeImportError(`The website redirected without a destination (HTTP ${res.status})`, "fetch_failed");
        if (hop >= MAX_REDIRECTS) throw new RecipeImportError("Too many redirects", "fetch_failed");
        current = new URL(location, url).toString();
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        throw new RecipeImportError(`The website returned an error (HTTP ${res.status})`, "fetch_failed");
      }
      const ctype = (res.headers.get("content-type") ?? "").toLowerCase();
      if (ctype && !/(html|xml|text\/plain|ld\+json)/.test(ctype)) {
        await res.body?.cancel().catch(() => undefined);
        throw new RecipeImportError("That link isn't a web page", "bad_content");
      }
      let html: string;
      try {
        html = await readCapped(res, maxBytes, controller);
      } catch (e) {
        if (e instanceof RecipeImportError) throw e;
        if (controller.signal.aborted) throw new RecipeImportError("The website took too long to respond", "timeout");
        throw new RecipeImportError("Couldn't read that page", "fetch_failed");
      }
      return { html, finalUrl: url.toString() };
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function importRecipeFromUrl(url: string, opts: RecipeImportOptions = {}): Promise<ImportedRecipe> {
  const { html, finalUrl } = await fetchHtml(url.trim(), opts);
  return parseRecipeHtml(html, finalUrl);
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", sbquo: "‚", bdquo: "„", laquo: "«", raquo: "»",
  deg: "°", frac12: "½", frac14: "¼", frac34: "¾", frac13: "⅓", frac23: "⅔", frac18: "⅛", times: "×",
  copy: "©", reg: "®", trade: "™", middot: "·", bull: "•", eacute: "é", egrave: "è", ecirc: "ê",
  aacute: "á", agrave: "à", acirc: "â", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", ccedil: "ç",
  uuml: "ü", ouml: "ö", auml: "ä", szlig: "ß", Eacute: "É", shy: "", zwj: "", zwnj: "", ensp: " ", emsp: " ", thinsp: " ",
};

export function decodeEntities(s: string): string {
  const once = (t: string) =>
    t.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, ent: string) => {
      if (ent[0] === "#") {
        const code = ent[1] === "x" || ent[1] === "X" ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return m;
        try {
          return String.fromCodePoint(code);
        } catch {
          return m;
        }
      }
      return NAMED_ENTITIES[ent] ?? NAMED_ENTITIES[ent.toLowerCase()] ?? m;
    });
  // Many sites double-encode (&amp;#39;), so decode twice.
  return once(once(s));
}

function cleanText(s: string): string {
  return decodeEntities(
    s
      .replace(/<\s*br\s*\/?>/gi, " ")
      .replace(/<\/?(p|div|li)\b[^>]*>/gi, " ")
      .replace(/<[^>]*>/g, ""),
  )
    .replace(/<[^>]*>/g, "") // tags that were entity-encoded
    .replace(/[\s ]+/g, " ")
    .trim();
}

function asString(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  return null;
}

/** ISO-8601 duration (PT1H15M, P0DT45M, PT90M) -> whole minutes. */
export function parseIsoDurationMinutes(v: unknown): number | null {
  const s = asString(v)?.trim();
  if (!s) return null;
  const m = /^P(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(s);
  if (!m || s.toUpperCase() === "P" || s.toUpperCase() === "PT") return null;
  const [w, d, h, min, sec] = m.slice(1).map((x) => (x ? Number(x) : 0)) as [number, number, number, number, number];
  const total = w * 7 * 1440 + d * 1440 + h * 60 + min + sec / 60;
  return Number.isFinite(total) ? Math.round(total) : null;
}

/** recipeYield: 4 | "4" | "4 servings" | "Serves 4-6" | ["4", "4 servings"] -> 4. */
export function parseYield(v: unknown): number | null {
  if (Array.isArray(v)) {
    for (const item of v) {
      const n = parseYield(item);
      if (n != null) return n;
    }
    return null;
  }
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  if (v && typeof v === "object" && "value" in v) return parseYield((v as { value: unknown }).value);
  const s = asString(v);
  if (!s) return null;
  const m = /(\d+(?:\.\d+)?)/.exec(s);
  if (!m) return null;
  const n = Math.round(Number(m[1]));
  return n > 0 && n < 1000 ? n : null;
}

/** "350 calories" | "25 g" | "1,200 mg" -> number in the field's unit. */
function parseAmount(v: unknown, field: keyof Nutrients): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = asString(v);
  if (!s) return null;
  const m = /(\d[\d,]*(?:\.\d+)?|\.\d+)\s*([a-zµμ]*)/i.exec(s.replace(/ /g, " "));
  if (!m) return null;
  let n = Number(m[1]!.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const unit = (m[2] ?? "").toLowerCase();
  if (field === "kcal") {
    if (unit === "kj") n /= 4.184;
  } else if (field === "sodiumMg") {
    if (unit === "g") n *= 1000;
    else if (unit === "mcg" || unit === "µg" || unit === "μg") n /= 1000;
  } else if (unit === "mg") {
    n /= 1000;
  }
  return Math.round(n * 10) / 10;
}

function parseNutrition(v: unknown): Partial<Nutrients> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const n = v as Record<string, unknown>;
  const map: Array<[keyof Nutrients, string]> = [
    ["kcal", "calories"],
    ["proteinG", "proteinContent"],
    ["carbsG", "carbohydrateContent"],
    ["fatG", "fatContent"],
    ["fiberG", "fiberContent"],
    ["satFatG", "saturatedFatContent"],
    ["sodiumMg", "sodiumContent"],
    ["sugarG", "sugarContent"],
  ];
  const out: Partial<Nutrients> = {};
  for (const [key, prop] of map) {
    const val = parseAmount(n[prop], key);
    if (val != null) (out as Record<string, number>)[key] = key === "kcal" || key === "sodiumMg" ? Math.round(val) : val;
  }
  return Object.keys(out).length ? out : null;
}

function parseImage(v: unknown, base: string): string | null {
  const pick = (x: unknown): string | null => {
    if (typeof x === "string") return x;
    if (Array.isArray(x)) {
      for (const i of x) {
        const r = pick(i);
        if (r) return r;
      }
      return null;
    }
    if (x && typeof x === "object") {
      const o = x as Record<string, unknown>;
      return asString(o.url) ?? asString(o.contentUrl) ?? null;
    }
    return null;
  };
  const raw = pick(v);
  if (!raw) return null;
  try {
    const u = new URL(decodeEntities(raw.trim()), base || undefined);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function parseInstructions(v: unknown, depth = 0): string[] {
  if (depth > 6 || v == null) return [];
  if (typeof v === "string") {
    // A single blob: split on line breaks / <li> / <p> if present.
    const parts = v
      .split(/<\/?(?:li|p|br)\b[^>]*>|\r?\n+/i)
      .map(cleanText)
      .filter(Boolean);
    return parts;
  }
  if (Array.isArray(v)) return v.flatMap((x) => parseInstructions(x, depth + 1));
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (o.itemListElement != null) return parseInstructions(o.itemListElement, depth + 1);
    const text = asString(o.text) ?? asString(o.name) ?? asString(o.description);
    return text ? parseInstructions(text, depth + 1) : [];
  }
  return [];
}

// ---------------------------------------------------------------------------
// JSON-LD extraction
// ---------------------------------------------------------------------------
function extractJsonLdBlocks(html: string): unknown[] {
  const out: unknown[] = [];
  const re = /<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi;
  for (const m of html.matchAll(re)) {
    let body = (m[1] ?? "").trim();
    body = body.replace(/^<!--/, "").replace(/-->$/, "").replace(/^\/\/\s*<!\[CDATA\[/, "").replace(/\/\/\s*\]\]>$/, "").trim();
    if (!body) continue;
    try {
      out.push(JSON.parse(body));
    } catch {
      try {
        // Raw control characters inside strings are a common error.
        out.push(JSON.parse(body.replace(/[\u0000-\u001f]+/g, " ")));
      } catch {
        // Tolerate broken blocks.
      }
    }
  }
  return out;
}

function isRecipeType(t: unknown): boolean {
  const check = (x: unknown) => typeof x === "string" && /^(?:https?:\/\/schema\.org\/)?Recipe$/i.test(x.trim());
  return Array.isArray(t) ? t.some(check) : check(t);
}

export function findRecipeNode(data: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > 8 || data == null || typeof data !== "object") return null;
  if (Array.isArray(data)) {
    for (const item of data) {
      const r = findRecipeNode(item, depth + 1);
      if (r) return r;
    }
    return null;
  }
  const o = data as Record<string, unknown>;
  if (isRecipeType(o["@type"])) return o;
  for (const key of ["@graph", "mainEntity", "mainEntityOfPage", "itemListElement", "item"]) {
    if (o[key] != null) {
      const r = findRecipeNode(o[key], depth + 1);
      if (r) return r;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Ingredient parsing + mapping to the built-in table
// ---------------------------------------------------------------------------
const UNIT_MAP: Record<string, string> = {
  pound: "lb", ounce: "oz", "fluid ounce": "fl oz", tablespoon: "tbsp", teaspoon: "tsp", gram: "g", kilogram: "kg",
  milligram: "mg", milliliter: "ml", liter: "l", cup: "cup", pint: "pint", quart: "quart", gallon: "gallon",
  can: "can", clove: "clove", slice: "slice", pinch: "pinch", dash: "dash", piece: "each", large: "each",
  medium: "each", small: "each", package: "package", stick: "stick", bunch: "bunch", head: "head", sprig: "sprig",
};

const STOPWORDS = new Set([
  "a", "an", "and", "or", "of", "the", "to", "for", "with", "into", "in", "on", "about", "plus", "taste", "as", "needed",
  "divided", "optional", "fresh", "freshly", "chopped", "diced", "minced", "sliced", "thinly", "finely", "roughly",
  "coarsely", "shredded", "grated", "peeled", "cubed", "cut", "inch", "pieces", "piece", "large", "medium", "small",
  "whole", "halved", "trimmed", "packed", "softened", "melted", "room", "temperature", "cooked", "uncooked", "raw",
  "dry", "dried", "canned", "frozen", "drained", "rinsed", "can", "cans", "jar", "package", "bag", "box", "lb", "oz",
  "cup", "cups", "tbsp", "tsp", "g", "kg", "ml", "x", "extra", "virgin", "kosher", "sea", "to", "serve", "serving",
  "garnish", "low", "sodium", "reduced", "fat", "lean", "nsa", "added", "salt-free", "each", "any", "color", "pct",
]);
// "whole"/"salt"/"ground" intentionally have meaning: keep "ground" & "salt"; "whole" is dropped (whole milk ~ milk).

function singular(t: string): string {
  if (t.length <= 3) return t;
  if (t.endsWith("ies")) return `${t.slice(0, -3)}y`;
  if (t.endsWith("oes")) return t.slice(0, -2);
  if (/(ches|shes|sses|xes)$/.test(t)) return t.slice(0, -2);
  if (t.endsWith("ves")) return `${t.slice(0, -3)}f`;
  if (t.endsWith("s") && !t.endsWith("ss")) return t.slice(0, -1);
  return t;
}

function tokens(s: string, dropStop = true): string[] {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\([^)]*\)/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !/^\d/.test(t))
    .map(singular)
    .filter((t) => !dropStop || !STOPWORDS.has(t));
}

interface IndexedIngredient {
  key: string;
  keyCore: Set<string>;
  all: Set<string>;
}

let INDEX: IndexedIngredient[] | null = null;
function ingredientIndex(): IndexedIngredient[] {
  if (INDEX) return INDEX;
  INDEX = Object.values(INGREDIENTS).map((info) => {
    const keyCore = new Set(tokens(info.key.replace(/_/g, " ")));
    const all = new Set([...keyCore, ...tokens(info.name)]);
    return { key: info.key, keyCore, all };
  });
  return INDEX;
}

/**
 * Map an ingredient name to an INGREDIENTS key by token overlap. Score blends
 * recall (how much of the line is explained) and key precision (how much of the
 * key's core is mentioned). Returns null when nothing scores >= 0.7.
 */
export function matchIngredientKey(name: string): string | null {
  const lineTokens = [...new Set(tokens(name))];
  if (lineTokens.length === 0) return null;
  let best: { key: string; score: number; size: number } | null = null;
  for (const ing of ingredientIndex()) {
    let matched = 0;
    for (const t of lineTokens) if (ing.all.has(t)) matched++;
    if (matched === 0) continue;
    const recall = matched / lineTokens.length;
    let coreHits = 0;
    for (const t of ing.keyCore) if (lineTokens.includes(t)) coreHits++;
    const precision = ing.keyCore.size ? coreHits / ing.keyCore.size : 0;
    if (recall < 0.5 || coreHits === 0) continue;
    const score = 0.6 * recall + 0.4 * precision;
    if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && ing.all.size < best.size)) {
      best = { key: ing.key, score, size: ing.all.size };
    }
  }
  return best && best.score >= 0.7 ? best.key : null;
}

function parseIngredientLine(line: string): ImportedRecipe["ingredients"][number] {
  let qty: number | null = null;
  let unit: string | null = null;
  let description = line;
  try {
    const parsed = parseIngredient(line, { normalizeUOM: true })[0];
    if (parsed) {
      qty = parsed.quantity;
      unit = parsed.unitOfMeasureID ? (UNIT_MAP[parsed.unitOfMeasureID] ?? parsed.unitOfMeasureID) : null;
      description = parsed.description || line;
    }
  } catch {
    // Keep the raw line.
  }
  const name =
    description
      .replace(/\([^)]*\)/g, " ")
      .split(/,|;|\bfor serving\b|\bto taste\b/i)[0]!
      .replace(/\s+/g, " ")
      .trim() || description.trim();
  return { line, qty, unit, name, ingredientKey: matchIngredientKey(name) };
}

function toLines(v: unknown): string[] {
  if (typeof v === "string") return v.split(/\r?\n/).map(cleanText).filter(Boolean);
  if (Array.isArray(v)) return v.flatMap(toLines);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const t = asString(o.text) ?? asString(o.name);
    return t ? toLines(t) : [];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Public parsers
// ---------------------------------------------------------------------------
export function parseRecipeHtml(html: string, sourceUrl: string): ImportedRecipe {
  let node: Record<string, unknown> | null = null;
  for (const block of extractJsonLdBlocks(html)) {
    node = findRecipeNode(block);
    if (node) break;
  }
  if (!node) throw new RecipeImportError(NO_RECIPE_MESSAGE, "no_recipe");

  const ingredientLines = toLines(node.recipeIngredient ?? node.ingredients);
  const steps = parseInstructions(node.recipeInstructions);
  let prepMin = parseIsoDurationMinutes(node.prepTime);
  let cookMin = parseIsoDurationMinutes(node.cookTime);
  const totalMin = parseIsoDurationMinutes(node.totalTime);
  // Fill one missing part from totalTime; with only totalTime, count it all as cook time.
  if (prepMin == null && cookMin != null && totalMin != null && totalMin >= cookMin) prepMin = totalMin - cookMin;
  else if (cookMin == null && totalMin != null) cookMin = Math.max(0, totalMin - (prepMin ?? 0));

  const title = cleanText(asString(node.name) ?? asString(node.headline) ?? "") || "Imported recipe";
  return {
    title,
    description: cleanText(asString(node.description) ?? ""),
    servings: parseYield(node.recipeYield ?? node.yield),
    prepMin,
    cookMin,
    ingredientLines,
    ingredients: ingredientLines.map(parseIngredientLine),
    steps,
    sourceUrl,
    imageUrl: parseImage(node.image ?? node.thumbnailUrl, sourceUrl),
    declaredNutrition: parseNutrition(node.nutrition),
  };
}

const QTY_START =
  /^(\d|[½⅓⅔¼¾⅛⅜⅝⅞]|(a|an|one|two|three|four|five|six|half)\s+(cups?|tablespoons?|tbsp|teaspoons?|tsp|pounds?|lbs?|ounces?|oz|cans?|cloves?|pinch|dash|handful|bunch|sprigs?|slices?|large|medium|small|whole)\b)/i;
const BULLET = /^\s*(?:[-*•·▪◦]|•)\s*/;
const NUMBERED = /^\s*(?:step\s*)?(\d{1,2})\s*[.):-]\s+|^\s*step\s*\d{1,2}\s*:?\s*/i;
const ING_HEADER = /^(?:#+\s*)?ingredients?\s*:?\s*$/i;
const STEP_HEADER = /^(?:#+\s*)?(instructions|directions|method|steps|preparation|how to make it)\s*:?\s*$/i;
const OTHER_HEADER = /^(?:#+\s*)?(notes?|tips?|nutrition(?: facts| information)?|equipment|storage)\s*:?\s*$/i;

function parseTimeText(s: string): number | null {
  const h = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i.exec(s);
  const m = /(\d+)\s*(?:m|min|mins|minute|minutes)\b/i.exec(s);
  if (!h && !m) return null;
  return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
}

/** Parse a pasted plain-text recipe. */
export function parseRecipeText(text: string): ImportedRecipe {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => decodeEntities(l).replace(/\s+/g, " ").trim());
  const nonEmpty = lines.filter(Boolean);
  const title = (nonEmpty[0] ?? "Pasted recipe").replace(/^#+\s*/, "").replace(/^title\s*:\s*/i, "").trim() || "Pasted recipe";

  let servings: number | null = null;
  let prepMin: number | null = null;
  let cookMin: number | null = null;
  const ingredientLines: string[] = [];
  const steps: string[] = [];
  const descriptionParts: string[] = [];
  let section: "none" | "ingredients" | "steps" | "other" = "none";
  let sawHeader = false;

  for (const line of nonEmpty.slice(1)) {
    if (ING_HEADER.test(line)) {
      section = "ingredients";
      sawHeader = true;
      continue;
    }
    if (STEP_HEADER.test(line)) {
      section = "steps";
      sawHeader = true;
      continue;
    }
    if (OTHER_HEADER.test(line)) {
      section = "other";
      continue;
    }
    const servMatch = /^(?:serves|servings?|yield|yields|makes)\s*:?\s*(?:about\s*)?(\d+)/i.exec(line) ?? /^(\d+)\s+servings?\b/i.exec(line);
    if (servMatch && line.length < 60) {
      servings = Number(servMatch[1]);
      continue;
    }
    const prep = /^prep(?:aration)?(?: time)?\s*:?\s*(.+)$/i.exec(line);
    if (prep && line.length < 60 && parseTimeText(prep[1]!) != null) {
      prepMin = parseTimeText(prep[1]!);
      continue;
    }
    const cook = /^(?:cook|cooking|bake|baking)(?: time)?\s*:?\s*(.+)$/i.exec(line);
    if (cook && line.length < 60 && parseTimeText(cook[1]!) != null) {
      cookMin = parseTimeText(cook[1]!);
      continue;
    }
    if (/^total(?: time)?\s*:/i.test(line) && line.length < 60) continue;

    const stripped = line.replace(BULLET, "");
    if (section === "ingredients") {
      ingredientLines.push(stripped);
    } else if (section === "steps") {
      const s = stripped.replace(NUMBERED, "").trim();
      if (s) steps.push(s);
    } else if (section === "none") {
      // Heuristics when there are no headers.
      if (NUMBERED.test(line)) {
        steps.push(line.replace(NUMBERED, "").trim());
      } else if (QTY_START.test(stripped) && stripped.length <= 100 && !/[.!]\s+\S/.test(stripped)) {
        ingredientLines.push(stripped);
      } else if (BULLET.test(line) && stripped.length <= 80) {
        ingredientLines.push(stripped);
      } else if (!sawHeader && steps.length === 0 && ingredientLines.length === 0) {
        descriptionParts.push(line);
      } else {
        steps.push(stripped);
      }
    }
  }

  return {
    title,
    description: descriptionParts.join(" "),
    servings,
    prepMin,
    cookMin,
    ingredientLines,
    ingredients: ingredientLines.map(parseIngredientLine),
    steps,
    sourceUrl: "",
    imageUrl: null,
    declaredNutrition: null,
  };
}
