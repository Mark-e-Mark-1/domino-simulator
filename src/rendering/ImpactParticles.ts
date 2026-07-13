import * as THREE from 'three';

const MAX_PARTICLES = 6000;
const BURST_COUNT = 28;
const LIFE_MIN = 0.35;
const LIFE_MAX = 0.7;

interface Particle {
  alive: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

/**
 * Additive spark bursts for domino impacts.
 * Dense cascades produce a near-continuous particle stream.
 */
export class ImpactParticles {
  readonly points: THREE.Points;
  private readonly particles: Particle[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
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
        size: 0,
        r: 1,
        g: 1,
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
      size: 0.028,
      sizeAttenuation: true,
      map: makeSparkTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  burst(x: number, y: number, z: number, strength = 0.5): void {
    this.spawnBurst(x, y, z, {
      count: Math.round(BURST_COUNT * (0.75 + strength)),
      speedMin: 0.12,
      speedMax: 0.12 + 0.35 * (0.6 + strength),
      lifeMin: LIFE_MIN,
      lifeMax: LIFE_MAX,
      spread: 0.012,
      upward: 0.65,
    });
  }

  /** Big celebratory blast when the final domino tips. */
  finaleBurst(x: number, y: number, z: number): void {
    this.spawnBurst(x, y, z, {
      count: 420,
      speedMin: 0.35,
      speedMax: 1.35,
      lifeMin: 0.7,
      lifeMax: 1.6,
      spread: 0.04,
      upward: 0.95,
    });
    // Punchier spark size for the finale
    this.material.size = 0.055;
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    opts: {
      count: number;
      speedMin: number;
      speedMax: number;
      lifeMin: number;
      lifeMax: number;
      spread: number;
      upward: number;
    },
  ): void {
    for (let i = 0; i < opts.count; i++) {
      const p = this.alloc();
      if (!p) break;

      const speed = opts.speedMin + Math.random() * (opts.speedMax - opts.speedMin);
      const theta = Math.random() * Math.PI * 2;
      const elev = 0.2 + Math.random() * 1.25;
      const horiz = Math.sin(elev);
      const sx = Math.cos(theta) * horiz;
      const sy = Math.cos(elev) * 0.25 + opts.upward;
      const sz = Math.sin(theta) * horiz;

      p.alive = true;
      p.maxLife = opts.lifeMin + Math.random() * (opts.lifeMax - opts.lifeMin);
      p.life = p.maxLife;
      p.x = x + (Math.random() - 0.5) * opts.spread;
      p.y = Math.max(0.01, y + (Math.random() - 0.5) * opts.spread);
      p.z = z + (Math.random() - 0.5) * opts.spread;
      p.vx = sx * speed;
      p.vy = sy * speed * (0.75 + Math.random() * 0.55);
      p.vz = sz * speed;
      p.size = 1;

      const t = Math.random();
      if (t < 0.25) {
        p.r = 1.0;
        p.g = 0.98;
        p.b = 0.88;
      } else if (t < 0.55) {
        p.r = 1.0;
        p.g = 0.72;
        p.b = 0.22;
      } else if (t < 0.8) {
        p.r = 1.0;
        p.g = 0.42;
        p.b = 0.12;
      } else {
        p.r = 1.0;
        p.g = 0.28;
        p.b = 0.08;
      }
    }
  }

  update(dt: number): void {
    let write = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.alive) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        continue;
      }

      p.vy -= 2.2 * dt;
      p.vx *= Math.max(0, 1 - 2.2 * dt);
      p.vz *= Math.max(0, 1 - 2.2 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.004) {
        p.y = 0.004;
        p.vy *= -0.2;
        p.vx *= 0.65;
        p.vz *= 0.65;
      }

      const fade = p.life / p.maxLife;
      const idx = write * 3;
      this.positions[idx] = p.x;
      this.positions[idx + 1] = p.y;
      this.positions[idx + 2] = p.z;
      // Brighten early life so ACES/scene still reads the sparks
      const glow = 0.55 + 0.45 * fade;
      this.colors[idx] = p.r * glow;
      this.colors[idx + 1] = p.g * glow;
      this.colors[idx + 2] = p.b * glow;
      write++;
    }

    this.geometry.setDrawRange(0, write);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    // Ease spark size back after a finale blast
    const targetSize = 0.022 + Math.min(write, 800) * 0.000035;
    this.material.size += (targetSize - this.material.size) * Math.min(1, dt * 3);
  }

  clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].alive = false;
    }
    this.geometry.setDrawRange(0, 0);
    this.freeHead = 0;
  }

  private alloc(): Particle | null {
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
  g.addColorStop(0.2, 'rgba(255,230,160,0.95)');
  g.addColorStop(0.45, 'rgba(255,150,50,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
