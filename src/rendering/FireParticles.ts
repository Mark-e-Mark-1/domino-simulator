import * as THREE from 'three';
import { DOMINO } from '../types/layout';

const MAX_PARTICLES = 4000;
const BASE_EMISSION_RATE = 55; // particles per second at full strength

interface FireSource {
  x: number;
  y: number;
  z: number;
  strength: number;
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

  /** Start burning a tipped domino with random strength unless provided. */
  ignite(id: number, x: number, y: number, z: number, strength?: number): void {
    this.sources.set(id, {
      x,
      y,
      z,
      strength: strength ?? 0.35 + Math.random() * 0.65,
    });
    this.emitAcc.set(id, 0);
  }

  getStrength(id: number): number | undefined {
    return this.sources.get(id)?.strength;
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
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].alive = false;
      this.positions[i * 3 + 1] = -10;
    }
    this.geometry.setDrawRange(0, 0);
    this.freeHead = 0;
  }

  update(dt: number): void {
    for (const [id, src] of this.sources) {
      let acc = (this.emitAcc.get(id) ?? 0) + BASE_EMISSION_RATE * src.strength * dt;
      while (acc >= 1) {
        acc -= 1;
        this.emitFlame(src.x, src.y, src.z, src.strength);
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
    this.material.size = 0.018 + Math.min(write, 800) * 0.000008;
  }

  private emitFlame(x: number, y: number, z: number, strength: number): void {
    const p = this.alloc();
    if (!p) return;

    const spread = 0.008 + 0.012 * strength;
    p.alive = true;
    p.maxLife = (0.28 + Math.random() * 0.38) * (0.75 + strength * 0.45);
    p.life = p.maxLife;
    p.x = x + (Math.random() - 0.5) * spread;
    p.y = y + DOMINO.height * 0.35 + Math.random() * DOMINO.height * 0.25;
    p.z = z + (Math.random() - 0.5) * spread;
    p.vx = (Math.random() - 0.5) * 0.04 * strength;
    p.vy = (0.1 + Math.random() * 0.16) * (0.7 + strength * 0.55);
    p.vz = (Math.random() - 0.5) * 0.04 * strength;

    const t = Math.random();
    if (t < 0.35) {
      p.r = 1;
      p.g = 0.95;
      p.b = 0.2;
    } else if (t < 0.7) {
      p.r = 1;
      p.g = 0.45;
      p.b = 0.02;
    } else {
      p.r = 1;
      p.g = 0.15;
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
