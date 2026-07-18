import * as THREE from 'three';

const MAX_PARTICLES = 8000;
const INITIAL_BURST = 220;
const TRICKLE_RATE = 55;
const TRICKLE_DURATION = 1.8;

const CONFETTI_COLORS: ReadonlyArray<[number, number, number]> = [
  [1, 0.2, 0.35],
  [1, 0.55, 0.1],
  [1, 0.92, 0.2],
  [0.25, 0.85, 0.45],
  [0.2, 0.65, 1],
  [0.55, 0.35, 1],
  [1, 0.35, 0.75],
  [0.95, 0.95, 1],
];

interface ConfettiPiece {
  alive: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  flutter: number;
  r: number;
  g: number;
  b: number;
}

interface ConfettiSource {
  x: number;
  y: number;
  z: number;
  remaining: number;
  acc: number;
}

/**
 * Colorful paper confetti that bursts outward when a confetti-effect domino tips.
 */
export class ConfettiParticles {
  readonly points: THREE.Points;
  private readonly particles: ConfettiPiece[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly sources: ConfettiSource[] = [];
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
        spin: 0,
        flutter: 0,
        r: 1,
        g: 0.5,
        b: 0.2,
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
      size: 0.028,
      sizeAttenuation: true,
      map: makeConfettiTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      blending: THREE.NormalBlending,
      toneMapped: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
  }

  confettiBurst(x: number, y: number, z: number): void {
    this.sources.push({
      x,
      y,
      z,
      remaining: TRICKLE_DURATION,
      acc: 0,
    });

    for (let i = 0; i < INITIAL_BURST; i++) {
      this.spawnPiece(x, y, z, 1);
    }
  }

  private spawnPiece(x: number, y: number, z: number, power = 1): void {
    const p = this.alloc();
    if (!p) return;

    const speed = (0.45 + Math.random() * 1.05) * power;
    const theta = Math.random() * Math.PI * 2;
    const elev = 0.35 + Math.random() * 1.05;
    const horiz = Math.sin(elev);
    const [r, g, b] = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];

    p.alive = true;
    p.maxLife = 2.2 + Math.random() * 2.4;
    p.life = p.maxLife;
    p.x = x + (Math.random() - 0.5) * 0.02;
    p.y = y + Math.random() * 0.02;
    p.z = z + (Math.random() - 0.5) * 0.02;
    p.vx = Math.cos(theta) * horiz * speed;
    p.vy = (Math.cos(elev) * 0.35 + 0.75) * speed;
    p.vz = Math.sin(theta) * horiz * speed;
    p.spin = (Math.random() - 0.5) * 14;
    p.flutter = 4 + Math.random() * 8;
    p.r = r;
    p.g = g;
    p.b = b;
  }

  update(dt: number): void {
    for (let s = this.sources.length - 1; s >= 0; s--) {
      const src = this.sources[s];
      src.remaining -= dt;
      if (src.remaining <= 0) {
        this.sources.splice(s, 1);
        continue;
      }

      src.acc += TRICKLE_RATE * dt;
      while (src.acc >= 1) {
        src.acc -= 1;
        this.spawnPiece(src.x, src.y, src.z, 0.55);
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

      p.vy -= 1.65 * dt;
      p.vx += Math.sin(p.life * p.flutter + p.spin) * 0.12 * dt;
      p.vz += Math.cos(p.life * p.flutter * 0.9 + p.spin) * 0.12 * dt;
      p.vx *= 1 - 0.28 * dt;
      p.vz *= 1 - 0.28 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.y < 0.004) {
        p.y = 0.004;
        p.vy *= -0.18;
        p.vx *= 0.42;
        p.vz *= 0.42;
      }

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
    this.material.size = 0.024 + Math.min(write, 900) * 0.000008;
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

  private alloc(): ConfettiPiece | null {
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

function makeConfettiTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(255,255,255,1)';
  ctx.fillRect(size * 0.18, size * 0.28, size * 0.64, size * 0.44);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(size * 0.18, size * 0.28, size * 0.64, size * 0.44);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
