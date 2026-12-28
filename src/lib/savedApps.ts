/** Which apps Notivault saves: all of them except those switched off, or only the ones chosen. */
export interface SavedApps {
  mode: 'all' | 'chosen';
  /** Used when mode is 'all'. */
  off: string[];
  /** Used when mode is 'chosen'. */
  chosen: string[];
}

export const ALL_APPS: SavedApps = { mode: 'all', off: [], chosen: [] };

/** Mirrors Pulse.savesApp in Kotlin. */
export const saves = (s: SavedApps, pkg: string): boolean => (s.mode === 'chosen' ? s.chosen.includes(pkg) : !s.off.includes(pkg));

export function setSaved(s: SavedApps, pkg: string, on: boolean): SavedApps {
  const without = (list: string[]) => list.filter((p) => p !== pkg);
  return s.mode === 'chosen' ? { ...s, chosen: on ? [...without(s.chosen), pkg] : without(s.chosen) } : { ...s, off: on ? without(s.off) : [...without(s.off), pkg] };
}

/** Changing to "only the ones I choose" for the first time starts with `suggested`, so nothing important stops by surprise. */
export function setMode(s: SavedApps, mode: SavedApps['mode'], suggested: string[]): SavedApps {
  return { ...s, mode, chosen: mode === 'chosen' && s.chosen.length === 0 ? suggested.filter((p) => !s.off.includes(p)) : s.chosen };
}

export function describe(s: SavedApps): string {
  const apps = (n: number) => (n === 1 ? '1 app' : `${n} apps`);
  if (s.mode === 'chosen') return s.chosen.length ? `Only ${apps(s.chosen.length)} you chose` : 'No app chosen yet: nothing is saved';
  return s.off.length ? `All apps except ${s.off.length}` : 'All apps';
}

/** Reads the choice from a backup. Null when it is not there or makes no sense. */
export function cleanSavedApps(raw: unknown): SavedApps | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.mode !== 'all' && r.mode !== 'chosen') return null;
  const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x !== ''))] : []);
  return { mode: r.mode, off: list(r.off), chosen: list(r.chosen) };
}
