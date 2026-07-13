import type { DominoRecord } from '../types/layout';
import { DOMINO } from '../types/layout';
import { PhysicsWorld } from '../physics/PhysicsWorld';

export interface WaveState {
  /** Center of the action — the leading edge of the primary cascade. */
  x: number;
  z: number;
  /** Travel direction of the wave (unit vector, XZ plane). */
  dirX: number;
  dirZ: number;
  /** True while dominos are actively falling. */
  active: boolean;
  fallenCount: number;
  /** Dominoes that tipped past the threshold this frame. */
  newlyFallen: Array<{ id: number; x: number; z: number }>;
}

/** Tracks the leading edge of the primary falling chain during playback. */
export class WaveTracker {
  private fallen = new Set<number>();
  private state: WaveState = {
    x: 0,
    z: 0,
    dirX: 1,
    dirZ: 0,
    active: false,
    fallenCount: 0,
    newlyFallen: [],
  };
  private lastFallTime = 0;
  private elapsed = 0;

  get fallenCount(): number {
    return this.fallen.size;
  }

  hasFallen(id: number): boolean {
    return this.fallen.has(id);
  }

  reset(startX: number, startZ: number, dirX = 1, dirZ = 0): void {
    this.fallen.clear();
    const len = Math.hypot(dirX, dirZ) || 1;
    this.state = {
      x: startX,
      z: startZ,
      dirX: dirX / len,
      dirZ: dirZ / len,
      active: true,
      fallenCount: 0,
      newlyFallen: [],
    };
    this.lastFallTime = 0;
    this.elapsed = 0;
  }

  update(
    dt: number,
    dominos: readonly DominoRecord[],
    physics: PhysicsWorld,
  ): WaveState {
    this.elapsed += dt;

    this.state.newlyFallen = [];
    const fresh: Array<{ id: number; x: number; z: number }> = [];

    for (const d of dominos) {
      if (this.fallen.has(d.id)) continue;
      const body = physics.getBody(d.id);
      if (!body) continue;
      const r = body.rotation();
      const upY = 1 - 2 * (r.x * r.x + r.z * r.z);
      if (upY < 0.85) {
        // Started tipping past ~30°
        this.fallen.add(d.id);
        const p = body.translation();
        const entry = { id: d.id, x: p.x, z: p.z };
        this.state.newlyFallen.push(entry);
        fresh.push(entry);
      }
    }

    if (fresh.length > 0) {
      this.advancePrimaryFront(fresh);
      this.lastFallTime = this.elapsed;
      this.state.fallenCount = this.fallen.size;
    }

    this.state.active = this.elapsed - this.lastFallTime < 1.2;
    return this.state;
  }

  /**
   * Lock onto one cascade. When several rows tip in the same frame (crosses),
   * pick the tip that best continues the current front and ignore distant branches.
   */
  private advancePrimaryFront(
    fresh: Array<{ id: number; x: number; z: number }>,
  ): void {
    let best = fresh[0];
    let bestScore = -Infinity;

    for (const f of fresh) {
      const dx = f.x - this.state.x;
      const dz = f.z - this.state.z;
      const dist = Math.hypot(dx, dz);
      const along =
        dist > 1e-6
          ? (dx * this.state.dirX + dz * this.state.dirZ) / dist
          : 1;
      // Prefer nearby tips that continue forward; penalize sideways/branch jumps
      const score = along * 3 - dist / Math.max(DOMINO.spacing, 1e-6);
      if (score > bestScore) {
        bestScore = score;
        best = f;
      }
    }

    // Average only tips in a tight cluster around the primary tip
    const clusterR = DOMINO.spacing * 2.2;
    let cx = 0;
    let cz = 0;
    let n = 0;
    for (const f of fresh) {
      if (Math.hypot(f.x - best.x, f.z - best.z) <= clusterR) {
        cx += f.x;
        cz += f.z;
        n++;
      }
    }
    const nx = cx / n;
    const nz = cz / n;

    const dx = nx - this.state.x;
    const dz = nz - this.state.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.004) {
      const blend = 0.2;
      this.state.dirX = this.state.dirX * (1 - blend) + (dx / len) * blend;
      this.state.dirZ = this.state.dirZ * (1 - blend) + (dz / len) * blend;
      const norm = Math.hypot(this.state.dirX, this.state.dirZ) || 1;
      this.state.dirX /= norm;
      this.state.dirZ /= norm;
    }

    // Ease the focus point so close cameras don't jitter between frames
    const posBlend = 0.35;
    this.state.x += (nx - this.state.x) * posBlend;
    this.state.z += (nz - this.state.z) * posBlend;
  }
}
