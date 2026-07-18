import * as THREE from 'three';

const MAX_RIPPLES = 8;

interface Ripple {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

/**
 * Expanding ground rings for volcano eruptions.
 */
export class GroundRipples {
  readonly group: THREE.Group;
  private readonly ripples: Ripple[] = [];
  private readonly geometry: THREE.RingGeometry;
  private readonly material: THREE.MeshBasicMaterial;

  constructor() {
    this.group = new THREE.Group();
    this.geometry = new THREE.RingGeometry(0.01, 0.022, 48);
    this.material = new THREE.MeshBasicMaterial({
      color: 0xff6622,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
  }

  burst(x: number, z: number): void {
    while (this.ripples.length >= MAX_RIPPLES) {
      this.removeRipple(0);
    }

    const mesh = new THREE.Mesh(this.geometry, this.material.clone());
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.004, z);
    mesh.renderOrder = 4;
    this.group.add(mesh);

    const maxAge = 0.75 + Math.random() * 0.35;
    this.ripples.push({ mesh, age: 0, maxAge });
  }

  update(dt: number): void {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const ripple = this.ripples[i];
      ripple.age += dt;
      if (ripple.age >= ripple.maxAge) {
        this.removeRipple(i);
        continue;
      }

      const t = ripple.age / ripple.maxAge;
      const scale = 1 + t * 5.5;
      ripple.mesh.scale.set(scale, scale, scale);
      const mat = ripple.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - t) * 0.7;
    }
  }

  clear(): void {
    while (this.ripples.length > 0) {
      this.removeRipple(0);
    }
  }

  private removeRipple(index: number): void {
    const ripple = this.ripples[index];
    this.group.remove(ripple.mesh);
    (ripple.mesh.material as THREE.Material).dispose();
    this.ripples.splice(index, 1);
  }
}
