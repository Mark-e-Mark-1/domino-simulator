import type { LayoutPose, LayoutSnapshot } from '../types/layout';

export interface StoredLayout {
  name: string;
  savedAt: string;
  count: number;
  version: 2;
  dominos: LayoutPose[];
  triggerIndex: number;
  pushSign: 1 | -1;
}

const STORAGE_KEY = 'dominos.layouts.v2';
const LEGACY_KEY = 'dominos.layouts.v1';

function normalize(raw: unknown): StoredLayout[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredLayout[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (typeof row.name !== 'string' || !Array.isArray(row.dominos)) continue;
    const dominos = row.dominos as LayoutPose[];
    const triggerIndex =
      typeof row.triggerIndex === 'number' &&
      row.triggerIndex >= 0 &&
      row.triggerIndex < dominos.length
        ? row.triggerIndex
        : dominos.length > 0
          ? 0
          : -1;
    const pushSign: 1 | -1 = row.pushSign === -1 ? -1 : 1;
    out.push({
      name: row.name,
      savedAt:
        typeof row.savedAt === 'string' ? row.savedAt : new Date().toISOString(),
      count: dominos.length,
      version: 2,
      dominos,
      triggerIndex,
      pushSign,
    });
  }
  return out;
}

/** Persists user layouts in localStorage. */
export class LayoutStore {
  list(): StoredLayout[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return normalize(JSON.parse(raw));

      // One-time migrate from v1 (no trigger metadata)
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (!legacy) return [];
      const migrated = normalize(JSON.parse(legacy));
      if (migrated.length > 0) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      }
      return migrated;
    } catch {
      return [];
    }
  }

  save(name: string, snapshot: LayoutSnapshot): void {
    const layouts = this.list().filter((l) => l.name !== name);
    layouts.unshift({
      name,
      savedAt: new Date().toISOString(),
      count: snapshot.dominos.length,
      version: 2,
      dominos: snapshot.dominos,
      triggerIndex: snapshot.triggerIndex,
      pushSign: snapshot.pushSign,
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layouts));
  }

  load(name: string): StoredLayout | null {
    return this.list().find((l) => l.name === name) ?? null;
  }

  remove(name: string): void {
    const layouts = this.list().filter((l) => l.name !== name);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layouts));
  }
}

/** Build a shareable JSON document from a named snapshot. */
export function toExportDocument(
  name: string,
  snapshot: LayoutSnapshot,
): string {
  return JSON.stringify(
    {
      version: 2 as const,
      name,
      dominos: snapshot.dominos,
      triggerIndex: snapshot.triggerIndex,
      pushSign: snapshot.pushSign,
    },
    null,
    2,
  );
}

/** Parse an exported layout file; returns null if invalid. */
export function parseImportDocument(text: string): {
  name: string;
  snapshot: LayoutSnapshot;
} | null {
  try {
    const data = JSON.parse(text) as Record<string, unknown>;
    if (!data || !Array.isArray(data.dominos)) return null;
    const dominos = data.dominos as LayoutPose[];
    for (const d of dominos) {
      if (
        typeof d?.x !== 'number' ||
        typeof d?.z !== 'number' ||
        typeof d?.rotY !== 'number'
      ) {
        return null;
      }
    }
    const triggerIndex =
      typeof data.triggerIndex === 'number' &&
      data.triggerIndex >= 0 &&
      data.triggerIndex < dominos.length
        ? data.triggerIndex
        : dominos.length > 0
          ? 0
          : -1;
    const pushSign: 1 | -1 = data.pushSign === -1 ? -1 : 1;
    const name =
      typeof data.name === 'string' && data.name.trim()
        ? data.name.trim()
        : 'Imported layout';
    return {
      name,
      snapshot: {
        version: 2,
        dominos,
        triggerIndex,
        pushSign,
      },
    };
  } catch {
    return null;
  }
}
