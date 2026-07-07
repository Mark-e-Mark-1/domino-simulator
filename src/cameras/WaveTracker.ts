import type { DominoRecord } from '../types/layout';
import { PhysicsWorld } from '../physics/PhysicsWorld';

export interface WaveState {
  /** Center of the action — the most recently toppled dominos. */
  x: number;
  z: number;
  /** Travel direction of the wave (unit vector, XZ plane). */
  dirX: number;
  dirZ: number;
  /** True while dominos are actively falling. */
  active: boolean;
  fallenCount: number;
  /** Dominoes that tipped past the threshold this frame. */
  newlyFallen: Array<{ x: number; z: number }>;
}

/** Tracks the leading edge of the falling chain during playback. */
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

  reset(startX: number, startZ: number): void {
    this.fallen.clear();
    this.state = {
      x: startX,
      z: startZ,
      dirX: 1,
      dirZ: 0,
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

    let newestX = 0;
    let newestZ = 0;
    let newCount = 0;
    this.state.newlyFallen = [];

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
        this.state.newlyFallen.push({ x: p.x, z: p.z });
        newestX += p.x;
        newestZ += p.z;
        newCount++;
      }
    }

    if (newCount > 0) {
      const nx = newestX / newCount;
      const nz = newestZ / newCount;
      const dx = nx - this.state.x;
      const dz = nz - this.state.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.005) {
        // Smooth the direction so camera moves don't jitter
        const blend = 0.35;
        this.state.dirX = this.state.dirX * (1 - blend) + (dx / len) * blend;
        this.state.dirZ = this.state.dirZ * (1 - blend) + (dz / len) * blend;
        const norm = Math.hypot(this.state.dirX, this.state.dirZ) || 1;
        this.state.dirX /= norm;
        this.state.dirZ /= norm;
      }
      this.state.x = nx;
      this.state.z = nz;
      this.lastFallTime = this.elapsed;
      this.state.fallenCount = this.fallen.size;
    }

    this.state.active = this.elapsed - this.lastFallTime < 1.2;
    return this.state;
  }
}
