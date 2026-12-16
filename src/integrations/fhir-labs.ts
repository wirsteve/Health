/**
 * Lab results from Apple Health clinical records (the `clinical-records/*.json`
 * FHIR resources inside export.zip, written when Health Records is set up).
 *
 * Runs in the browser during the history import, so it has no dependencies.
 * Reads Observation resources in the laboratory category, DSTU2 or R4, and
 * keeps only what a results list needs. Anything it can't read is skipped,
 * never guessed.
 */

export interface LabResult {
  /** Date of the sample (or of the report when the sample date is missing), YYYY-MM-DD. */
  date: string;
  name: string;
  loinc: string | null;
  value: number | null;
  /** A text result ("Negative") or a comparator kept with its number ("<0.5"). */
  valueText: string | null;
  unit: string | null;
  low: number | null;
  high: number | null;
  rangeText: string | null;
  /** The lab's own flag, when it gave one. */
  flag: "high" | "low" | "abnormal" | "normal" | null;
  /** Who reported it, when the record says. */
  source: string | null;
}

/** The most results one import keeps. */
export const MAX_LABS = 5_000;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const str = (v: unknown, max = 200): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

function codings(concept: unknown): Json[] {
  return arr(obj(concept)?.coding).map(obj).filter((c): c is Json => c !== null);
}

function isLaboratory(r: Json): boolean {
  const cats = arr(r.category);
  return cats.some((c) => codings(c).some((k) => /^(laboratory|lab)$/i.test(String(k.code ?? ""))) || /laboratory/i.test(String(obj(c)?.text ?? "")));
}

function dateOf(r: Json): string | null {
  const d = str(r.effectiveDateTime) ?? str(obj(r.effectivePeriod)?.start) ?? str(r.issued);
  return d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : null;
}

function flagOf(r: Json): LabResult["flag"] {
  for (const c of arr(r.interpretation).flatMap(codings)) {
    const code = String(c.code ?? "").toUpperCase();
    if (code === "H" || code === "HH" || code === "HU" || code === ">") return "high";
    if (code === "L" || code === "LL" || code === "LU" || code === "<") return "low";
    if (code === "A" || code === "AA") return "abnormal";
    if (code === "N") return "normal";
  }
  return null;
}

/** One lab result from a FHIR resource, or null when it isn't one or can't be read. */
export function labFromFhir(resource: unknown): LabResult | null {
  const r = obj(resource);
  if (!r || r.resourceType !== "Observation" || !isLaboratory(r)) return null;
  if (typeof r.status === "string" && /entered-in-error|cancelled/i.test(r.status)) return null;
  const date = dateOf(r);
  const code = obj(r.code);
  const loinc = codings(code).find((c) => /loinc/i.test(String(c.system ?? ""))) ?? null;
  const name = str(code?.text) ?? str(loinc?.display) ?? str(codings(code)[0]?.display);
  if (!date || !name) return null;

  const q = obj(r.valueQuantity);
  let value = num(q?.value);
  let valueText: string | null = null;
  const comparator = str(q?.comparator, 2);
  if (value != null && comparator) {
    valueText = `${comparator}${value}`;
    value = null;
  }
  if (value == null && !valueText) valueText = str(r.valueString) ?? str(obj(r.valueCodeableConcept)?.text) ?? str(codings(r.valueCodeableConcept)[0]?.display);
  if (value == null && !valueText) return null;

  const range = obj(arr(r.referenceRange)[0]);
  const performer = obj(arr(r.performer)[0]);
  return {
    date,
    name,
    loinc: str(loinc?.code, 20),
    value,
    valueText,
    unit: str(q?.unit, 40) ?? str(q?.code, 40),
    low: num(obj(range?.low)?.value),
    high: num(obj(range?.high)?.value),
    rangeText: str(range?.text),
    flag: flagOf(r),
    source: str(performer?.display),
  };
}

/** Is this archive path a clinical record? */
export const isClinicalRecordPath = (name: string) => /(^|\/)clinical-records\/[^/]+\.json$/i.test(name.replace(/\\/g, "/"));

/** Labs from the text of clinical-record files; unreadable files are skipped. Duplicates (same test, date and result) are dropped. */
export function labsFromFiles(texts: Iterable<string>): LabResult[] {
  const seen = new Set<string>();
  const out: LabResult[] = [];
  for (const t of texts) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(t);
    } catch {
      continue;
    }
    const lab = labFromFhir(parsed);
    if (!lab) continue;
    const k = `${lab.date}|${lab.name}|${lab.value ?? lab.valueText}|${lab.unit}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(lab);
    if (out.length >= MAX_LABS) break;
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
}

/** Where a result sits against the lab's own range, in plain words. The lab's flag wins; otherwise the number is compared with the range the lab printed. Never an interpretation. */
export function rangeStatus(l: Pick<LabResult, "flag" | "value" | "low" | "high">): { tone: "out" | "in" | "none"; text: string } {
  if (l.flag === "high") return { tone: "out", text: "Above the lab's range" };
  if (l.flag === "low") return { tone: "out", text: "Below the lab's range" };
  if (l.flag === "abnormal") return { tone: "out", text: "Flagged by the lab" };
  if (l.value != null && l.high != null && l.value > l.high) return { tone: "out", text: "Above the lab's range" };
  if (l.value != null && l.low != null && l.value < l.low) return { tone: "out", text: "Below the lab's range" };
  if (l.flag === "normal" || (l.value != null && (l.low != null || l.high != null))) return { tone: "in", text: "Within the lab's range" };
  return { tone: "none", text: "" };
}

/** The lab's range as text: "3.5–5.0 mmol/L", "under 200 mg/dL", or the lab's own wording. */
export function rangeLabel(l: Pick<LabResult, "low" | "high" | "unit" | "rangeText">): string | null {
  const u = l.unit ? ` ${l.unit}` : "";
  if (l.low != null && l.high != null) return `${l.low}–${l.high}${u}`;
  if (l.high != null) return `up to ${l.high}${u}`;
  if (l.low != null) return `at least ${l.low}${u}`;
  return l.rangeText;
}

export interface LabGroup {
  name: string;
  latest: LabResult;
  /** Older results for the same test, newest first. */
  history: LabResult[];
}

/** Results grouped by test (LOINC code when there is one, else the name), each newest first; tests flagged out of range in their latest result come first, then by name. */
export function groupLabs(labs: LabResult[]): LabGroup[] {
  const by = new Map<string, LabResult[]>();
  for (const l of labs) {
    const k = l.loinc ? `loinc:${l.loinc}` : `name:${l.name.toLowerCase()}`;
    const list = by.get(k);
    if (list) list.push(l);
    else by.set(k, [l]);
  }
  const groups: LabGroup[] = [];
  for (const list of by.values()) {
    const [latest, ...history] = list.slice().sort((a, b) => b.date.localeCompare(a.date));
    if (latest) groups.push({ name: latest.name, latest, history });
  }
  const out = (g: LabGroup) => (rangeStatus(g.latest).tone === "out" ? 0 : 1);
  return groups.sort((a, b) => out(a) - out(b) || a.name.localeCompare(b.name));
}
