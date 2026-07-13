import * as THREE from 'three';

const MAX_PARTICLES = 12000;
const EMIT_RATE = 160; // droplets per second while a fountain is active
const FOUNTAIN_DURATION = 3.2; // seconds each fountain keeps spraying
const INITIAL_BURST = 120;

interface Droplet {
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

interface FountainSource {
  x: number;
  y: number;
  z: number;
  remaining: number;
  acc: number;
}

/**
 * Water droplets that burst outward when a fountain-effect domino tips.
 */
export class FountainParticles {
  readonly points: THREE.Points;
  private readonly particles: Droplet[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly sources: FountainSource[] = [];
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
        r: 0.4,
        g: 0.75,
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
      size: 0.038,
      sizeAttenuation: true,
      map: makeDropletTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
  }

  /** Start a sustained fountain spray from a tipping domino. */
  fountainBurst(x: number, y: number, z: number): void {
    this.sources.push({
      x,
      y,
      z,
      remaining: FOUNTAIN_DURATION,
      acc: 0,
    });

    for (let i = 0; i < INITIAL_BURST; i++) {
      this.spawnDroplet(x, y, z);
    }
  }

  private spawnDroplet(x: number, y: number, z: number): void {
    const p = this.alloc();
    if (!p) return;

    const speed = 0.55 + Math.random() * 1.35;
    const theta = Math.random() * Math.PI * 2;
    const elev = 0.25 + Math.random() * 1.15;
    const horiz = Math.sin(elev);
    const sx = Math.cos(theta) * horiz;
    const sz = Math.sin(theta) * horiz;
    const sy = Math.cos(elev) * (0.65 + Math.random() * 1.15);

    p.alive = true;
    p.maxLife = 1.6 + Math.random() * 2.4;
    p.life = p.maxLife;
    p.x = x + (Math.random() - 0.5) * 0.018;
    p.y = y + Math.random() * 0.02;
    p.z = z + (Math.random() - 0.5) * 0.018;
    p.vx = sx * speed;
    p.vy = sy * speed;
    p.vz = sz * speed;

    const tint = Math.random();
    if (tint < 0.35) {
      p.r = 0.65;
      p.g = 0.9;
      p.b = 1;
    } else if (tint < 0.7) {
      p.r = 0.45;
      p.g = 0.78;
      p.b = 1;
    } else {
      p.r = 0.85;
      p.g = 0.95;
      p.b = 1;
    }
  }

  update(dt: number): void {
    for (let s = this.sources.length - 1; s >= 0; s--) {
      const src = this.sources[s];
      src.remaining -= dt;
      if (src.remaining <= 0) {
        this.sources.splice(s, 1);
        continue;
      }

      src.acc += EMIT_RATE * dt;
      while (src.acc >= 1) {
        src.acc -= 1;
        this.spawnDroplet(src.x, src.y, src.z);
      }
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

      p.vy -= 2.0 * dt;
      p.vx *= 1 - 0.35 * dt;
      p.vz *= 1 - 0.35 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.y < 0.004) {
        p.y = 0.004;
        p.vy *= -0.12;
        p.vx *= 0.55;
        p.vz *= 0.55;
      }

      const fade = p.life / p.maxLife;
      const glow = 0.7 + 0.3 * fade;
      const idx = write * 3;
      this.positions[idx] = p.x;
      this.positions[idx + 1] = p.y;
      this.positions[idx + 2] = p.z;
      this.colors[idx] = p.r * glow;
      this.colors[idx + 1] = p.g * glow;
      this.colors[idx + 2] = p.b * glow;
      write++;
    }

    this.geometry.setDrawRange(0, write);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    this.material.size = 0.032 + Math.min(write, 1200) * 0.00001;
  }

  clear(): void {
    this.sources.length = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].alive = false;
      this.positions[i * 3 + 1] = -10;
    }
    this.geometry.setDrawRange(0, 0);
    this.freeHead = 0;
  }

  private alloc(): Droplet | null {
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

function makeDropletTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(180,230,255,0.95)');
  g.addColorStop(0.45, 'rgba(80,170,255,0.65)');
  g.addColorStop(0.75, 'rgba(30,120,255,0.25)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
