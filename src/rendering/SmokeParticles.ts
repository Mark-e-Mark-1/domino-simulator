import * as THREE from 'three';
import { DOMINO } from '../types/layout';

const MAX_PARTICLES = 3500;
const BASE_EMISSION_RATE = 42;

interface SmokeSource {
  x: number;
  y: number;
  z: number;
  strength: number;
  spread: number;
  drift: number;
  rise: number;
  puffHz: number;
  density: number;
  phase: number;
}

interface SmokePuff {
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
 * Lingering gray smoke plumes from smoke-effect dominos.
 */
export class SmokeParticles {
  readonly points: THREE.Points;
  private readonly particles: SmokePuff[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly sources = new Map<number, SmokeSource>();
  private readonly emitAcc = new Map<number, number>();
  private smokeTime = 0;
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
        r: 0.5,
        g: 0.5,
        b: 0.5,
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
      size: 0.05,
      sizeAttenuation: true,
      map: makeSmokeTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.NormalBlending,
      toneMapped: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  sourceIds(): Iterable<number> {
    return this.sources.keys();
  }

  ignite(id: number, x: number, y: number, z: number): void {
    const strength = 0.35 + Math.random() * 0.65;
    this.sources.set(id, {
      x,
      y,
      z,
      strength,
      spread: 0.55 + Math.random() * 1.0,
      drift: 0.45 + Math.random() * 1.1,
      rise: 0.35 + Math.random() * 0.55,
      puffHz: 2 + Math.random() * 4,
      density: 0.55 + Math.random() * 0.85,
      phase: Math.random() * Math.PI * 2,
    });
    this.emitAcc.set(id, 0);

    for (let i = 0; i < 18; i++) {
      this.emitPuff(this.sources.get(id)!, true);
    }
  }

  getTraits(id: number): Readonly<SmokeSource> | undefined {
    return this.sources.get(id);
  }

  removeSource(id: number): void {
    this.sources.delete(id);
    this.emitAcc.delete(id);
  }

  setSourcePosition(id: number, x: number, y: number, z: number): void {
    const src = this.sources.get(id);
    if (!src) return;
    src.x = x;
    src.y = y;
    src.z = z;
  }

  clear(): void {
    this.sources.clear();
    this.emitAcc.clear();
    this.smokeTime = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].alive = false;
      this.positions[i * 3 + 1] = -10;
    }
    this.geometry.setDrawRange(0, 0);
    this.freeHead = 0;
  }

  update(dt: number): void {
    this.smokeTime += dt;

    for (const [id, src] of this.sources) {
      const pulse =
        0.65 +
        0.35 * Math.sin(this.smokeTime * src.puffHz + src.phase);
      const rate = BASE_EMISSION_RATE * src.strength * src.density * Math.max(0.4, pulse);
      let acc = (this.emitAcc.get(id) ?? 0) + rate * dt;
      while (acc >= 1) {
        acc -= 1;
        this.emitPuff(src, false);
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

      p.vy += 0.08 * dt;
      p.vx += (Math.random() - 0.5) * 0.02 * dt;
      p.vz += (Math.random() - 0.5) * 0.02 * dt;
      p.vx *= 1 - 0.35 * dt;
      p.vz *= 1 - 0.35 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const lifeT = 1 - p.life / p.maxLife;
      const fadeIn = Math.min(1, lifeT * 4);
      const fadeOut = p.life / p.maxLife;
      const alpha = fadeIn * fadeOut;
      const idx = write * 3;
      this.positions[idx] = p.x;
      this.positions[idx + 1] = p.y;
      this.positions[idx + 2] = p.z;
      this.colors[idx] = p.r * alpha;
      this.colors[idx + 1] = p.g * alpha;
      this.colors[idx + 2] = p.b * alpha;
      write++;
    }

    this.geometry.setDrawRange(0, write);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    this.material.size = 0.042 + Math.min(write, 600) * 0.00002;
  }

  private emitPuff(src: SmokeSource, burst: boolean): void {
    const p = this.alloc();
    if (!p) return;

    const { x, y, z, strength, spread, drift, rise } = src;
    const spreadAmt = (0.012 + 0.02 * strength) * spread;
    p.alive = true;
    p.maxLife = burst
      ? 1.8 + Math.random() * 1.6
      : (2.4 + Math.random() * 2.8) * (0.7 + strength * 0.45);
    p.life = p.maxLife;

    const footY = y - DOMINO.height * 0.38;
    p.x = x + (Math.random() - 0.5) * spreadAmt * 2.2;
    p.y = footY + Math.random() * DOMINO.height * 0.22;
    p.z = z + (Math.random() - 0.5) * spreadAmt * 2.2;
    p.vx = (Math.random() - 0.5) * 0.06 * drift;
    p.vy = (0.02 + Math.random() * 0.05) * rise;
    p.vz = (Math.random() - 0.5) * 0.06 * drift;

    const shade = 0.32 + Math.random() * 0.28;
    const warm = Math.random() * 0.08;
    p.r = shade + warm;
    p.g = shade + warm * 0.6;
    p.b = shade + warm * 0.2;
  }

  private alloc(): SmokePuff | null {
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

function makeSmokeTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(220,220,220,0.55)');
  g.addColorStop(0.25, 'rgba(170,170,170,0.35)');
  g.addColorStop(0.55, 'rgba(120,120,120,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
