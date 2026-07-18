import * as THREE from 'three';
import { DOMINO } from '../types/layout';

const MAX_PARTICLES = 6000;
const EMIT_RATE = 48;
const BUBBLE_DURATION = 3.6;
const INITIAL_BURST = 36;

interface Bubble {
  alive: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  wobble: number;
  phase: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

interface BubbleSource {
  x: number;
  y: number;
  z: number;
  remaining: number;
  acc: number;
  spread: number;
  rise: number;
}

/**
 * Slow-rising translucent bubbles from bubble-effect dominos.
 */
export class BubbleParticles {
  readonly points: THREE.Points;
  private readonly particles: Bubble[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly sources = new Map<number, BubbleSource>();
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
        wobble: 0,
        phase: 0,
        size: 1,
        r: 0.75,
        g: 0.9,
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
      size: 0.034,
      sizeAttenuation: true,
      map: makeBubbleTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.NormalBlending,
      toneMapped: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  sourceIds(): Iterable<number> {
    return this.sources.keys();
  }

  ignite(id: number, x: number, y: number, z: number): void {
    this.sources.set(id, {
      x,
      y,
      z,
      remaining: BUBBLE_DURATION,
      acc: 0,
      spread: 0.45 + Math.random() * 0.85,
      rise: 0.7 + Math.random() * 0.8,
    });

    for (let i = 0; i < INITIAL_BURST; i++) {
      this.spawnBubble(x, y, z, this.sources.get(id)!);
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
        this.spawnBubble(src.x, src.y, src.z, src);
      }
    }

    let write = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.alive) continue;

      p.life -= dt;
      if (p.life <= 0 || p.y > 0.42) {
        p.alive = false;
        continue;
      }

      p.vy += 0.22 * p.size * dt;
      p.vx += Math.sin(p.life * p.wobble + p.phase) * 0.08 * dt;
      p.vz += Math.cos(p.life * p.wobble * 0.85 + p.phase) * 0.08 * dt;
      p.vx *= 1 - 0.35 * dt;
      p.vz *= 1 - 0.35 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const fade = p.life / p.maxLife;
      const pop = p.y > 0.34 ? Math.max(0, 1 - (p.y - 0.34) / 0.08) : 1;
      const alpha = fade * pop;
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
    this.material.size = 0.028 + Math.min(write, 500) * 0.00001;
  }

  private spawnBubble(x: number, y: number, z: number, src: BubbleSource): void {
    const p = this.alloc();
    if (!p) return;

    const spread = 0.008 + 0.014 * src.spread;
    p.alive = true;
    p.maxLife = 1.8 + Math.random() * 2.2;
    p.life = p.maxLife;
    p.x = x + (Math.random() - 0.5) * spread * 2;
    p.y = y - DOMINO.height * (0.1 + Math.random() * 0.18);
    p.z = z + (Math.random() - 0.5) * spread * 2;
    p.vx = (Math.random() - 0.5) * 0.03;
    p.vy = (0.05 + Math.random() * 0.1) * src.rise;
    p.vz = (Math.random() - 0.5) * 0.03;
    p.wobble = 3 + Math.random() * 5;
    p.phase = Math.random() * Math.PI * 2;
    p.size = 0.75 + Math.random() * 0.55;

    const tint = Math.random();
    if (tint < 0.4) {
      p.r = 0.72;
      p.g = 0.9;
      p.b = 1;
    } else if (tint < 0.75) {
      p.r = 0.85;
      p.g = 0.95;
      p.b = 1;
    } else {
      p.r = 0.95;
      p.g = 0.98;
      p.b = 1;
    }
  }

  private alloc(): Bubble | null {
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

function makeBubbleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.22, 'rgba(210,235,255,0.55)');
  g.addColorStop(0.5, 'rgba(140,200,255,0.22)');
  g.addColorStop(0.78, 'rgba(80,150,255,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
