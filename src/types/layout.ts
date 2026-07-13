/**
 * Standard domino dimensions in meters.
 * - width × height = large face (24 × 48 mm)
 * - thickness = depth between faces (7 mm) — chain runs through this axis
 */
export const DOMINO = {
  width: 0.024,
  height: 0.048,
  thickness: 0.007,
  /**
   * Center-to-center spacing along a chain (face-to-face).
   * ~60% of height gives a reliable knock-down: close enough for a solid hit,
   * far enough that pieces aren't touching.
   */
  spacing: 0.048 * 0.6,
  /** Visible gap between facing large faces when chained. */
  get gap(): number {
    return this.spacing - this.thickness;
  },
  /** Half-extents at rotY=0: chain along local X (thickness), width along Z. */
  halfExtents: {
    x: 0.0035,
    y: 0.024,
    z: 0.012,
  },
} as const;

/**
 * Unit vector of chain direction (+local X) on the XZ plane.
 * A rotation of rotY about Y maps local +X to (cos rotY, 0, −sin rotY).
 */
export function chainForward(rotY: number): { x: number; z: number } {
  return { x: Math.cos(rotY), z: -Math.sin(rotY) };
}

/** Rotation that aligns the chain axis with world direction (dx, dz). */
export function rotYFromDirection(dx: number, dz: number): number {
  return -Math.atan2(dz, dx);
}

/** Unit vector pointing upstream (toward the domino that should be pushed first). */
export function chainUpstream(rotY: number): { x: number; z: number } {
  const f = chainForward(rotY);
  return { x: -f.x, z: -f.z };
}

export type AppMode = 'setup' | 'play';

export type Tool =
  | 'place'
  | 'line'
  | 'curve'
  | 'circle'
  | 'rectangle'
  | 'delete'
  | 'trigger'
  | 'effect';

/** Special behaviors that fire when a piece tips. */
export type DominoEffect = 'spin' | 'note' | 'fountain' | 'rocket' | 'fire';

export const DOMINO_EFFECTS: ReadonlyArray<{
  id: DominoEffect;
  label: string;
  title: string;
}> = [
  { id: 'spin', label: '🌀 Spin', title: 'Replace a domino that spins 10 times over 5 seconds when knocked over' },
  {
    id: 'note',
    label: '🎵 Note',
    title: 'Replace a domino with a random musical-note piece',
  },
  {
    id: 'fountain',
    label: '⛲ Fountain',
    title: 'Replace a domino that sprays a water fountain when knocked over',
  },
  {
    id: 'rocket',
    label: '🚀 Rocket',
    title: 'Replace a domino that blasts off like a missile when tipped',
  },
  {
    id: 'fire',
    label: '🔥 Fire',
    title: 'Replace a domino that burns with rising flames',
  },
];

export interface DominoRecord {
  id: number;
  x: number;
  y: number;
  z: number;
  /** Rotation around Y axis in radians — 0 means chain runs along +X. */
  rotY: number;
  /** Optional special effect when knocked over. */
  effect?: DominoEffect;
}

export interface LayoutPose {
  x: number;
  z: number;
  rotY: number;
  effect?: DominoEffect;
}

/** Serializable layout including which piece starts the chain. */
export interface LayoutSnapshot {
  version: 2;
  dominos: LayoutPose[];
  /** Index into `dominos` for the start piece (−1 if none). */
  triggerIndex: number;
  /** +1 or −1 — flips the Start arrow / push direction. */
  pushSign: 1 | -1;
}

export interface SavedLayout {
  version: 1;
  dominos: Omit<DominoRecord, 'id'>[];
}
