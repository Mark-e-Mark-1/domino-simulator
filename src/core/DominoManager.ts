import {
  DOMINO,
  chainForward,
  rotYFromDirection,
  type DominoRecord,
} from '../types/layout';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { SceneManager } from '../rendering/SceneManager';

const SNAP = 0.005;
const CENTER_Y = DOMINO.height / 2;

export class DominoManager {
  private dominos: DominoRecord[] = [];
  private nextId = 1;

  constructor(
    private scene: SceneManager,
    private physics: PhysicsWorld,
  ) {}

  get count(): number {
    return this.dominos.length;
  }

  getAll(): readonly DominoRecord[] {
    return this.dominos;
  }

  snap(value: number): number {
    return Math.round(value / SNAP) * SNAP;
  }

  dominoCenter(x: number, z: number, rotY = 0): { x: number; y: number; z: number; rotY: number } {
    return { x, y: CENTER_Y, z, rotY };
  }

  addDomino(x: number, z: number, rotY = 0, chainSnap = true): DominoRecord | null {
    const snapped = chainSnap ? this.snapToChainSlot(x, z, rotY) : null;
    const sx = snapped?.x ?? (chainSnap ? this.snap(x) : x);
    const sz = snapped?.z ?? (chainSnap ? this.snap(z) : z);
    const finalRotY = snapped?.rotY ?? rotY;
    if (this.isOccupied(sx, sz)) return null;

    const record: DominoRecord = {
      id: this.nextId++,
      x: sx,
      y: CENTER_Y,
      z: sz,
      rotY: finalRotY,
    };
    this.dominos.push(record);
    this.scene.addDominoMesh(record.id, record.x, record.y, record.z, record.rotY);
    return record;
  }

  /** Snap a click near an existing domino to the next valid chain slot. */
  private snapToChainSlot(
    x: number,
    z: number,
    rotY: number,
  ): { x: number; z: number; rotY: number } | null {
    const snapRadius = DOMINO.spacing * 0.9;
    let nearest: DominoRecord | null = null;
    let nearestDist = snapRadius;

    for (const d of this.dominos) {
      const dist = Math.hypot(d.x - x, d.z - z);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = d;
      }
    }

    if (!nearest) return null;

    const dx = x - nearest.x;
    const dz = z - nearest.z;
    const chainRotY = Math.abs(rotY) > 0.01 ? rotY : rotYFromDirection(dx, dz);
    const fwd = chainForward(chainRotY);
    const along = dx * fwd.x + dz * fwd.z;
    const slot = along >= 0 ? 1 : -1;

    return {
      x: this.snap(nearest.x + fwd.x * DOMINO.spacing * slot),
      z: this.snap(nearest.z + fwd.z * DOMINO.spacing * slot),
      rotY: chainRotY,
    };
  }

  addLine(x1: number, z1: number, x2: number, z2: number): number {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const length = Math.hypot(dx, dz);
    if (length < DOMINO.spacing * 0.5) {
      return this.addDomino(x1, z1) ? 1 : 0;
    }

    const count = Math.max(2, Math.floor(length / DOMINO.spacing) + 1);
    const rotY = rotYFromDirection(dx, dz);
    let placed = 0;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const x = x1 + dx * t;
      const z = z1 + dz * t;
      if (this.addDomino(x, z, rotY, false)) placed++;
    }
    return placed;
  }

  /**
   * Place dominos along a smooth Catmull-Rom spline through the waypoints,
   * spaced evenly and oriented face-to-face along the curve tangent.
   */
  addCurve(points: Array<{ x: number; z: number }>): number {
    if (points.length < 2) return 0;
    if (points.length === 2) {
      return this.addLine(points[0].x, points[0].z, points[1].x, points[1].z);
    }

    // Densely sample the spline, then walk it at chain spacing
    const dense: Array<{ x: number; z: number }> = [];
    const segments = points.length - 1;
    const samplesPerSegment = 64;
    for (let s = 0; s < segments; s++) {
      const p0 = points[Math.max(0, s - 1)];
      const p1 = points[s];
      const p2 = points[s + 1];
      const p3 = points[Math.min(points.length - 1, s + 2)];
      for (let i = 0; i < samplesPerSegment; i++) {
        const t = i / samplesPerSegment;
        dense.push(catmullRom(p0, p1, p2, p3, t));
      }
    }
    dense.push(points[points.length - 1]);

    let placed = 0;
    let prev: { x: number; z: number } | null = null;
    let acc = 0;
    for (let i = 1; i < dense.length; i++) {
      const a = dense[i - 1];
      const b = dense[i];
      acc += Math.hypot(b.x - a.x, b.z - a.z);
      if (prev === null || acc >= DOMINO.spacing) {
        const rotY = rotYFromDirection(b.x - a.x, b.z - a.z);
        if (this.addDomino(b.x, b.z, rotY, false)) placed++;
        prev = b;
        acc = 0;
      }
    }
    return placed;
  }

  /** Centroid and bounding radius of the layout on the XZ plane. */
  getBounds(): { x: number; z: number; radius: number } {
    if (this.dominos.length === 0) return { x: 0, z: 0, radius: 0.5 };
    let cx = 0;
    let cz = 0;
    for (const d of this.dominos) {
      cx += d.x;
      cz += d.z;
    }
    cx /= this.dominos.length;
    cz /= this.dominos.length;
    let radius = 0;
    for (const d of this.dominos) {
      radius = Math.max(radius, Math.hypot(d.x - cx, d.z - cz));
    }
    return { x: cx, z: cz, radius };
  }

  getById(id: number): DominoRecord | undefined {
    return this.dominos.find((d) => d.id === id);
  }

  /** Serializable snapshot of the current layout. */
  toRecords(): Array<{ x: number; z: number; rotY: number }> {
    return this.dominos.map((d) => ({ x: d.x, z: d.z, rotY: d.rotY }));
  }

  /** Replace the current layout with the given records. */
  loadRecords(records: Array<{ x: number; z: number; rotY: number }>): void {
    this.clear();
    for (const r of records) {
      this.addDomino(r.x, r.z, r.rotY, false);
    }
  }

  removeDomino(id: number): boolean {
    const idx = this.dominos.findIndex((d) => d.id === id);
    if (idx === -1) return false;
    this.dominos.splice(idx, 1);
    this.scene.removeDominoMesh(id);
    return true;
  }

  clear(): void {
    for (const d of [...this.dominos]) {
      this.scene.removeDominoMesh(d.id);
    }
    this.dominos = [];
  }

  /**
   * Spawn physics bodies and return the lead domino to push.
   * The lead is the first-placed domino; the push aims at the next piece in
   * placement order so the chain always starts from its true beginning.
   */
  beginSimulation(): { id: number; dirX: number; dirZ: number } | null {
    if (this.dominos.length === 0) return null;

    this.physics.startSimulation();
    for (const d of this.dominos) {
      this.physics.addDomino(d.id, d.x, d.y, d.z, d.rotY);
    }

    const lead = this.dominos[0];
    let dir = chainForward(lead.rotY);
    if (this.dominos.length > 1) {
      const next = this.dominos[1];
      const dx = next.x - lead.x;
      const dz = next.z - lead.z;
      const len = Math.hypot(dx, dz);
      if (len > 1e-6) {
        dir = { x: dx / len, z: dz / len };
      }
    }
    return { id: lead.id, dirX: dir.x, dirZ: dir.z };
  }

  endSimulation(): void {
    this.physics.clear();
    for (const d of this.dominos) {
      this.scene.syncMeshFromBody(
        d.id,
        { x: d.x, y: d.y, z: d.z },
        { x: 0, y: Math.sin(d.rotY / 2), z: 0, w: Math.cos(d.rotY / 2) },
      );
      const mesh = this.scene.dominoMeshes.get(d.id);
      if (mesh) {
        mesh.rotation.set(0, d.rotY, 0);
      }
    }
  }

  syncVisuals(): void {
    for (const d of this.dominos) {
      const body = this.physics.getBody(d.id);
      if (!body) continue;
      this.scene.syncMeshFromBody(d.id, body.translation(), body.rotation());
    }
  }

  private isOccupied(x: number, z: number): boolean {
    const minDist = DOMINO.spacing * 0.75;
    return this.dominos.some((d) => Math.hypot(d.x - x, d.z - z) < minDist);
  }
}

function catmullRom(
  p0: { x: number; z: number },
  p1: { x: number; z: number },
  p2: { x: number; z: number },
  p3: { x: number; z: number },
  t: number,
): { x: number; z: number } {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    z:
      0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * t +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  };
}
