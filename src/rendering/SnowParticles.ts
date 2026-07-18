import * as THREE from 'three';
import { DOMINO } from '../types/layout';

const MAX_PARTICLES = 5000;
const EMIT_RATE = 72;
const SNOW_DURATION = 3.4;
const INITIAL_BURST = 48;

interface Snowflake {
  alive: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  drift: number;
  phase: number;
  r: number;
  g: number;
  b: number;
}

interface SnowSource {
  x: number;
  y: number;
  z: number;
  remaining: number;
  acc: number;
  spread: number;
  fall: number;
}

/**
 * Soft snowflakes drifting down over snow-effect dominos.
 */
export class SnowParticles {
  readonly points: THREE.Points;
  private readonly particles: Snowflake[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly sources = new Map<number, SnowSource>();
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
        drift: 0,
        phase: 0,
        r: 0.95,
        g: 0.97,
        b: 1,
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
      map: makeSnowTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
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
    this.sources.set(id, {
      x,
      y,
      z,
      remaining: SNOW_DURATION,
      acc: 0,
      spread: 0.5 + Math.random() * 0.9,
      fall: 0.65 + Math.random() * 0.75,
    });

    for (let i = 0; i < INITIAL_BURST; i++) {
      this.spawnFlake(this.sources.get(id)!);
    }
  }

  setSourcePosition(id: number, x: number, y: number, z: number): void {
    const src = this.sources.get(id);
    if (!src) return;
    src.x = x;
    src.y = y;
    src.z = z;
  }

  removeSource(id: number): void {
    this.sources.delete(id);
  }

  clear(): void {
    this.sources.clear();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].alive = false;
      this.positions[i * 3 + 1] = -10;
    }
    this.geometry.setDrawRange(0, 0);
    this.freeHead = 0;
  }

  update(dt: number): void {
    for (const [id, src] of this.sources) {
      src.remaining -= dt;
      if (src.remaining <= 0) {
        this.sources.delete(id);
        continue;
      }

      src.acc += EMIT_RATE * dt;
      while (src.acc >= 1) {
        src.acc -= 1;
        this.spawnFlake(src);
      }
    }

    let write = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.alive) continue;

      p.life -= dt;
      if (p.life <= 0 || p.y < 0.002) {
        p.alive = false;
        continue;
      }

      p.vy -= 0.04 * dt;
      p.vx += Math.sin(p.life * p.drift + p.phase) * 0.05 * dt;
      p.vz += Math.cos(p.life * p.drift * 0.85 + p.phase) * 0.05 * dt;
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
    this.material.size = 0.018 + Math.min(write, 700) * 0.000008;
  }

  private spawnFlake(src: SnowSource): void {
    const p = this.alloc();
    if (!p) return;

    const spread = (0.02 + 0.04 * src.spread) * DOMINO.spacing;
    p.alive = true;
    p.maxLife = 2.4 + Math.random() * 2.2;
    p.life = p.maxLife;
    p.x = src.x + (Math.random() - 0.5) * spread * 2;
    p.y = src.y + DOMINO.height * (0.55 + Math.random() * 0.55);
    p.z = src.z + (Math.random() - 0.5) * spread * 2;
    p.vx = (Math.random() - 0.5) * 0.025;
    p.vy = -(0.03 + Math.random() * 0.06) * src.fall;
    p.vz = (Math.random() - 0.5) * 0.025;
    p.drift = 2 + Math.random() * 4;
    p.phase = Math.random() * Math.PI * 2;

    const tint = Math.random();
    if (tint < 0.5) {
      p.r = 0.92;
      p.g = 0.95;
      p.b = 1;
    } else {
      p.r = 0.98;
      p.g = 0.99;
      p.b = 1;
    }
  }

  private alloc(): Snowflake | null {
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

function makeSnowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, 'rgba(230,240,255,0.45)');
  g.addColorStop(0.7, 'rgba(200,220,255,0.12)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
