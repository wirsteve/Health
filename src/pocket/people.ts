/**
 * More than one person on one phone (the installed app only). Each person has
 * their own saved plan under their own storage key; the first keeps the
 * original key so an existing plan carries over. Names stay on the phone.
 * Pure: no DOM, no storage access.
 */

export interface Person {
  id: string;
  name: string;
}

export interface People {
  list: Person[];
  active: string;
}

export const MAIN_ID = "main";
export const MAX_PEOPLE = 4;
export const DEFAULT_PEOPLE: People = { list: [{ id: MAIN_ID, name: "" }], active: MAIN_ID };

/** Where a person's plan is saved. */
export function storageKey(base: string, id: string): string {
  return id === MAIN_ID ? base : `${base}:${id}`;
}

/** Read the saved list, falling back to one unnamed person for anything malformed. */
export function parsePeople(raw: string | null): People {
  if (!raw) return DEFAULT_PEOPLE;
  try {
    const p = JSON.parse(raw) as Partial<People>;
    const list = Array.isArray(p.list)
      ? p.list.filter((x): x is Person => !!x && typeof x.id === "string" && /^[a-z0-9-]{1,40}$/.test(x.id) && typeof x.name === "string").map((x) => ({ id: x.id, name: cleanName(x.name) }))
      : [];
    if (!list.some((x) => x.id === MAIN_ID)) list.unshift({ id: MAIN_ID, name: "" });
    const active = list.some((x) => x.id === p.active) ? p.active! : MAIN_ID;
    return { list: list.slice(0, MAX_PEOPLE), active: list.slice(0, MAX_PEOPLE).some((x) => x.id === active) ? active : MAIN_ID };
  } catch {
    return DEFAULT_PEOPLE;
  }
}

/** A first name or nickname: trimmed, single-spaced, at most 24 characters. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, 24);
}

/** Add someone and make them active. No-op at the limit. */
export function addPerson(p: People, name: string, id: string): People {
  if (p.list.length >= MAX_PEOPLE) return p;
  return { list: [...p.list, { id, name: cleanName(name) }], active: id };
}

export function renamePerson(p: People, id: string, name: string): People {
  return { ...p, list: p.list.map((x) => (x.id === id ? { ...x, name: cleanName(name) } : x)) };
}

/** Remove someone other than the first person; the first becomes active if they were. */
export function removePerson(p: People, id: string): People {
  if (id === MAIN_ID) return p;
  const list = p.list.filter((x) => x.id !== id);
  return { list, active: p.active === id ? MAIN_ID : p.active };
}

/** How to show a person: their name, or a numbered placeholder. */
export function labelOf(p: People, id: string): string {
  const i = p.list.findIndex((x) => x.id === id);
  return p.list[i]?.name || (i <= 0 ? "Me" : `Person ${i + 1}`);
}
