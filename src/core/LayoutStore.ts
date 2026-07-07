export interface StoredLayout {
  name: string;
  savedAt: string;
  count: number;
  dominos: Array<{ x: number; z: number; rotY: number }>;
}

const STORAGE_KEY = 'dominos.layouts.v1';

/** Persists user layouts in localStorage. */
export class LayoutStore {
  list(): StoredLayout[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as StoredLayout[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  save(name: string, dominos: Array<{ x: number; z: number; rotY: number }>): void {
    const layouts = this.list().filter((l) => l.name !== name);
    layouts.unshift({
      name,
      savedAt: new Date().toISOString(),
      count: dominos.length,
      dominos,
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
