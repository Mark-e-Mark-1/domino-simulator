import * as THREE from 'three';

export interface LightTraits {
  phase: number;
  flickerHz: number;
  warmth: number;
  strength: number;
}

interface LightSource {
  light: THREE.PointLight;
  phase: number;
  flickerHz: number;
  warmth: number;
  strength: number;
}

/**
 * Point lights and glow traits for dominos that illuminate when tipped.
 */
export class DominoLights {
  private readonly scene: THREE.Scene;
  private readonly sources = new Map<number, LightSource>();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  sourceIds(): Iterable<number> {
    return this.sources.keys();
  }

  ignite(id: number, x: number, y: number, z: number): void {
    this.removeSource(id);

    const warmth = Math.random();
    const strength = 0.55 + Math.random() * 0.65;
    const light = new THREE.PointLight(0xfff2c8, 1.4 * strength, 0.55, 2);
    light.position.set(x, y + 0.01, z);
    light.castShadow = false;
    this.applyLightColor(light, warmth);
    this.scene.add(light);

    this.sources.set(id, {
      light,
      phase: Math.random() * Math.PI * 2,
      flickerHz: 5 + Math.random() * 9,
      warmth,
      strength,
    });
  }

  getTraits(id: number): Readonly<LightTraits> | undefined {
    const src = this.sources.get(id);
    if (!src) return undefined;
    return {
      phase: src.phase,
      flickerHz: src.flickerHz,
      warmth: src.warmth,
      strength: src.strength,
    };
  }

  setPosition(id: number, x: number, y: number, z: number): void {
    const src = this.sources.get(id);
    if (!src) return;
    src.light.position.set(x, y + 0.01, z);
  }

  removeSource(id: number): void {
    const src = this.sources.get(id);
    if (!src) return;
    this.scene.remove(src.light);
    src.light.dispose();
    this.sources.delete(id);
  }

  update(time: number): void {
    for (const src of this.sources.values()) {
      const flick =
        0.62 +
        0.38 * src.strength * Math.sin(time * src.flickerHz + src.phase);
      src.light.intensity = (0.9 + flick * 1.35) * src.strength;
      this.applyLightColor(src.light, src.warmth, flick);
    }
  }

  clear(): void {
    for (const id of [...this.sources.keys()]) {
      this.removeSource(id);
    }
  }

  private applyLightColor(light: THREE.PointLight, warmth: number, flick = 1): void {
    const warm = warmth * (0.85 + 0.15 * flick);
    light.color.setRGB(
      0.82 + warm * 0.18,
      0.78 + warm * 0.16,
      0.95 - warm * 0.42,
    );
  }
}
