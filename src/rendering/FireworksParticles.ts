import * as THREE from 'three';

const MAX_PARTICLES = 10000;
const TRAIL_RATE = 90;

const FIREWORK_PALETTES: ReadonlyArray<ReadonlyArray<[number, number, number]>> = [
  [
    [1, 0.25, 0.35],
    [1, 0.55, 0.15],
    [1, 0.9, 0.35],
  ],
  [
    [0.35, 0.75, 1],
    [0.55, 0.9, 1],
    [0.85, 0.95, 1],
  ],
  [
    [0.75, 0.35, 1],
    [1, 0.45, 0.95],
    [1, 0.75, 1],
  ],
  [
    [0.25, 1, 0.55],
    [0.55, 1, 0.75],
    [0.85, 1, 0.9],
  ],
];

interface Spark {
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

interface Shell {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  fuse: number;
  trailAcc: number;
  palette: ReadonlyArray<[number, number, number]>;
}

interface DelayedBurst {
  remaining: number;
  x: number;
  y: number;
  z: number;
  count: number;
  speedMin: number;
  speedMax: number;
  palette: ReadonlyArray<[number, number, number]>;
}

/**
 * Firework shells that launch upward and burst into colorful sparks.
 */
export class FireworksParticles {
  readonly points: THREE.Points;
  private readonly particles: Spark[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly shells: Shell[] = [];
  private readonly delayedBursts: DelayedBurst[] = [];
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
      size: 0.032,
      sizeAttenuation: true,
      map: makeSparkTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 11;
  }

  launchFirework(x: number, y: number, z: number): void {
    const shellCount = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < shellCount; i++) {
      const palette =
        FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
      this.shells.push({
        x: x + (Math.random() - 0.5) * 0.01,
        y: y + Math.random() * 0.01,
        z: z + (Math.random() - 0.5) * 0.01,
        vx: (Math.random() - 0.5) * 0.08,
        vy: 1.55 + Math.random() * 0.75,
        vz: (Math.random() - 0.5) * 0.08,
        age: 0,
        fuse: 0.65 + Math.random() * 0.55 + i * 0.18,
        trailAcc: 0,
        palette,
      });
    }

    this.spawnBurst(x, y + 0.01, z, 18, 0.18, 0.35, [
      [1, 0.85, 0.35],
      [1, 0.55, 0.2],
    ]);
  }

  update(dt: number): void {
    for (let b = this.delayedBursts.length - 1; b >= 0; b--) {
      const burst = this.delayedBursts[b];
      burst.remaining -= dt;
      if (burst.remaining <= 0) {
        this.spawnBurst(
          burst.x,
          burst.y,
          burst.z,
          burst.count,
          burst.speedMin,
          burst.speedMax,
          burst.palette,
        );
        this.delayedBursts.splice(b, 1);
      }
    }

    for (let s = this.shells.length - 1; s >= 0; s--) {
      const shell = this.shells[s];
      shell.age += dt;
      shell.vy -= 0.55 * dt;
      shell.x += shell.vx * dt;
      shell.y += shell.vy * dt;
      shell.z += shell.vz * dt;

      shell.trailAcc += TRAIL_RATE * dt;
      while (shell.trailAcc >= 1) {
        shell.trailAcc -= 1;
        this.spawnTrail(shell.x, shell.y, shell.z);
      }

      if (shell.age >= shell.fuse) {
        this.explode(shell);
        this.shells.splice(s, 1);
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

      p.vy -= 1.8 * dt;
      p.vx *= Math.max(0, 1 - 1.8 * dt);
      p.vz *= Math.max(0, 1 - 1.8 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const fade = p.life / p.maxLife;
      const glow = 0.5 + 0.5 * fade;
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
    this.material.size = 0.026 + Math.min(write, 1000) * 0.000012;
  }

  clear(): void {
    this.shells.length = 0;
    this.delayedBursts.length = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].alive = false;
      this.positions[i * 3 + 1] = -10;
    }
    this.geometry.setDrawRange(0, 0);
    this.freeHead = 0;
  }

  private explode(shell: Shell): void {
    const count = 150 + Math.floor(Math.random() * 90);
    this.spawnBurst(shell.x, shell.y, shell.z, count, 0.55, 1.35, shell.palette);

    if (Math.random() < 0.45) {
      this.delayedBursts.push({
        remaining: 0.12 + Math.random() * 0.18,
        x: shell.x + (Math.random() - 0.5) * 0.06,
        y: shell.y + (Math.random() - 0.5) * 0.04,
        z: shell.z + (Math.random() - 0.5) * 0.06,
        count: 55 + Math.floor(Math.random() * 35),
        speedMin: 0.25,
        speedMax: 0.75,
        palette: shell.palette,
      });
    }
  }

  private spawnTrail(x: number, y: number, z: number): void {
    const p = this.alloc();
    if (!p) return;

    p.alive = true;
    p.maxLife = 0.18 + Math.random() * 0.22;
    p.life = p.maxLife;
    p.x = x + (Math.random() - 0.5) * 0.004;
    p.y = y + (Math.random() - 0.5) * 0.004;
    p.z = z + (Math.random() - 0.5) * 0.004;
    p.vx = (Math.random() - 0.5) * 0.04;
    p.vy = -0.05 - Math.random() * 0.08;
    p.vz = (Math.random() - 0.5) * 0.04;
    p.r = 1;
    p.g = 0.72 + Math.random() * 0.2;
    p.b = 0.25 + Math.random() * 0.2;
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    speedMin: number,
    speedMax: number,
    palette: ReadonlyArray<[number, number, number]>,
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      if (!p) break;

      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const theta = Math.random() * Math.PI * 2;
      const elev = 0.15 + Math.random() * 1.35;
      const horiz = Math.sin(elev);
      const [r, g, b] = palette[Math.floor(Math.random() * palette.length)];

      p.alive = true;
      p.maxLife = 0.75 + Math.random() * 1.35;
      p.life = p.maxLife;
      p.x = x + (Math.random() - 0.5) * 0.01;
      p.y = y + (Math.random() - 0.5) * 0.01;
      p.z = z + (Math.random() - 0.5) * 0.01;
      p.vx = Math.cos(theta) * horiz * speed;
      p.vy = Math.cos(elev) * speed * (0.35 + Math.random() * 0.55);
      p.vz = Math.sin(theta) * horiz * speed;
      p.r = r;
      p.g = g;
      p.b = b;
    }
  }

  private alloc(): Spark | null {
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

function makeSparkTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,240,180,0.95)');
  g.addColorStop(0.42, 'rgba(255,150,80,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
