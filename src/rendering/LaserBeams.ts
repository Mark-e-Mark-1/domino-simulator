import * as THREE from 'three';

const MAX_BEAMS = 24;

interface Beam {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

/**
 * Brief additive laser streaks between dominos.
 */
export class LaserBeams {
  readonly group: THREE.Group;
  private readonly beams: Beam[] = [];
  private readonly material: THREE.LineBasicMaterial;

  constructor() {
    this.group = new THREE.Group();
    this.material = new THREE.LineBasicMaterial({
      color: 0xff3355,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
  }

  fire(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color = 0xff3355,
  ): void {
    while (this.beams.length >= MAX_BEAMS) {
      this.removeBeam(0);
    }

    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x1, y1, z1),
      new THREE.Vector3(x2, y2, z2),
    ]);
    const line = new THREE.Line(geo, this.material.clone());
    (line.material as THREE.LineBasicMaterial).color.setHex(color);
    line.renderOrder = 12;
    this.group.add(line);

    const maxLife = 0.16 + Math.random() * 0.14;
    this.beams.push({ line, life: maxLife, maxLife });
  }

  update(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const beam = this.beams[i];
      beam.life -= dt;
      if (beam.life <= 0) {
        this.removeBeam(i);
        continue;
      }
      const fade = beam.life / beam.maxLife;
      const mat = beam.line.material as THREE.LineBasicMaterial;
      mat.opacity = fade * (0.75 + 0.25 * fade);
    }
  }

  clear(): void {
    while (this.beams.length > 0) {
      this.removeBeam(0);
    }
  }

  private removeBeam(index: number): void {
    const beam = this.beams[index];
    this.group.remove(beam.line);
    beam.line.geometry.dispose();
    (beam.line.material as THREE.Material).dispose();
    this.beams.splice(index, 1);
  }
}
