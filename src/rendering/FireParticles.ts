import * as THREE from 'three';
import { DOMINO } from '../types/layout';

const MAX_PARTICLES = 4000;
const BASE_EMISSION_RATE = 100; // particles per second at full strength

interface FireSource {
  x: number;
  y: number;
  z: number;
  strength: number;
  spread: number;
  rise: number;
  turbulence: number;
  flickerHz: number;
  warmth: number;
  sizeBias: number;
  phase: number;
}

interface Flame {
  alive: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
}

/**
 * Flame particles for dominos that ignite after they tip.
 */
export class FireParticles {
  readonly points: THREE.Points;
  private readonly particles: Flame[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly sources = new Map<number, FireSource>();
  private readonly emitAcc = new Map<number, number>();
  private burnTime = 0;
  private freeHead = 0;

  constructor() {
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        alive: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        r: 1,
        g: 0.4,
        b: 0,
      });
      this.positions[i * 3 + 1] = -10;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage),
    );
    this.geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage),
    );
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.PointsMaterial({
      size: 0.022,
      sizeAttenuation: true,
      map: makeFlameTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 9;
  }

  /** Active burning domino ids (for ember color flicker). */
  sourceIds(): Iterable<number> {
    return this.sources.keys();
  }

  /** Start burning a tipped domino with randomized traits unless strength is provided. */
  ignite(id: number, x: number, y: number, z: number, strength?: number): void {
    const s = strength ?? 0.2 + Math.random() * 0.8;
    this.sources.set(id, {
      x,
      y,
      z,
      strength: s,
      spread: 0.55 + Math.random() * 1.1,
      rise: 0.65 + Math.random() * 0.9,
      turbulence: 0.45 + Math.random() * 1.25,
      flickerHz: 6 + Math.random() * 12,
      warmth: Math.random(),
      sizeBias: 0.65 + Math.random() * 0.85,
      phase: Math.random() * Math.PI * 2,
    });
    this.emitAcc.set(id, 0);
  }

  getStrength(id: number): number | undefined {
    return this.sources.get(id)?.strength;
  }

  getTraits(id: number): Readonly<FireSource> | undefined {
    return this.sources.get(id);
  }

  removeSource(id: number): void {
    this.sources.delete(id);
    this.emitAcc.delete(id);
  }

  setSourcePosition(id: number, x: number, y: number, z: number): void {
    const src = this.sources.get(id);
    if (src) {
      src.x = x;
      src.y = y;
      src.z = z;
    }
  }

  clear(): void {
    this.sources.clear();
    this.emitAcc.clear();
    this.burnTime = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].alive = false;
      this.positions[i * 3 + 1] = -10;
    }
    this.geometry.setDrawRange(0, 0);
    this.freeHead = 0;
  }

  update(dt: number): void {
    this.burnTime += dt;

    for (const [id, src] of this.sources) {
      const pulse =
        0.72 +
        0.28 * Math.sin(this.burnTime * src.flickerHz + src.phase) +
        0.12 * Math.sin(this.burnTime * src.flickerHz * 2.37 + src.phase * 1.7);
      const rate = BASE_EMISSION_RATE * src.strength * Math.max(0.5, pulse);
      let acc = (this.emitAcc.get(id) ?? 0) + rate * dt;
      while (acc >= 1) {
        acc -= 1;
        this.emitFlame(src, 'base');
        if (Math.random() < 0.55) this.emitFlame(src, 'base');
        else if (Math.random() < 0.3) this.emitFlame(src, 'plume');
      }
      this.emitAcc.set(id, acc);
    }

    let write = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.alive) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        continue;
      }

      p.vy += 0.35 * dt;
      p.vx *= 1 - 1.5 * dt;
      p.vz *= 1 - 1.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const fade = p.life / p.maxLife;
      const idx = write * 3;
      this.positions[idx] = p.x;
      this.positions[idx + 1] = p.y;
      this.positions[idx + 2] = p.z;
      this.colors[idx] = p.r * fade;
      this.colors[idx + 1] = p.g * fade;
      this.colors[idx + 2] = p.b * fade;
      write++;
    }

    this.geometry.setDrawRange(0, write);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    const sizeBoost = this.sources.size > 0 ? 1 : 0;
    this.material.size =
      0.016 + Math.min(write, 800) * 0.000008 + sizeBoost * 0.002;
  }

  private emitFlame(src: FireSource, layer: 'base' | 'plume' = 'base'): void {
    const p = this.alloc();
    if (!p) return;

    const { x, y, z, strength, spread, rise, turbulence, warmth, sizeBias } = src;
    const atBase = layer === 'base';
    const spreadAmt =
      (atBase ? 0.01 + 0.022 * strength : 0.006 + 0.014 * strength) * spread;
    p.alive = true;
    p.maxLife =
      (atBase ? 0.3 + Math.random() * 0.38 : 0.22 + Math.random() * 0.42) *
      (0.65 + strength * 0.55) *
      (0.8 + sizeBias * 0.35);
    p.life = p.maxLife;

    const footY = y - DOMINO.height * 0.46;
    if (atBase) {
      p.y = footY + Math.random() * DOMINO.height * 0.16;
    } else {
      p.y = footY + DOMINO.height * (0.12 + Math.random() * 0.42);
    }
    const spreadScale = atBase ? 2.6 : 2;
    p.x = x + (Math.random() - 0.5) * spreadAmt * spreadScale;
    p.z = z + (Math.random() - 0.5) * spreadAmt * spreadScale;
    p.vx = (Math.random() - 0.5) * (atBase ? 0.06 : 0.05) * strength * turbulence;
    p.vy =
      (atBase ? 0.02 + Math.random() * 0.07 : 0.08 + Math.random() * 0.18) *
      (0.6 + strength * 0.6) *
      rise;
    p.vz = (Math.random() - 0.5) * (atBase ? 0.06 : 0.05) * strength * turbulence;

    const t = Math.random();
    if (warmth > 0.72) {
      if (t < 0.45) {
        p.r = 1;
        p.g = 0.92 + Math.random() * 0.08;
        p.b = 0.15 + Math.random() * 0.2;
      } else {
        p.r = 1;
        p.g = 0.7 + Math.random() * 0.2;
        p.b = 0.05;
      }
    } else if (warmth < 0.28) {
      p.r = 1;
      p.g = 0.08 + Math.random() * 0.18;
      p.b = 0;
    } else if (t < 0.35) {
      p.r = 1;
      p.g = 0.85 + Math.random() * 0.12;
      p.b = 0.1 + Math.random() * 0.15;
    } else if (t < 0.7) {
      p.r = 1;
      p.g = 0.35 + Math.random() * 0.2;
      p.b = 0.02;
    } else {
      p.r = 1;
      p.g = 0.12 + Math.random() * 0.12;
      p.b = 0;
    }
  }

  private alloc(): Flame | null {
    for (let n = 0; n < MAX_PARTICLES; n++) {
      const i = (this.freeHead + n) % MAX_PARTICLES;
      if (!this.particles[i].alive) {
        this.freeHead = (i + 1) % MAX_PARTICLES;
        return this.particles[i];
      }
    }
    return null;
  }
}

function makeFlameTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,220,1)');
  g.addColorStop(0.2, 'rgba(255,200,60,0.95)');
  g.addColorStop(0.45, 'rgba(255,90,20,0.55)');
  g.addColorStop(0.75, 'rgba(180,20,0,0.15)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
