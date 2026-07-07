import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DOMINO } from '../types/layout';

const TABLE_SIZE = 4;

/** Domino-run palette; colors shift gradually along placement order. */
const PALETTE = [
  0xe8564e, // red
  0xf0913c, // orange
  0xf3c53d, // yellow
  0x5cb867, // green
  0x4d9de0, // blue
  0x9070e0, // purple
];
const COLORS_PER_SECTION = 12;

export class SceneManager {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  readonly raycaster = new THREE.Raycaster();
  readonly dominoMeshes = new Map<number, THREE.Mesh>();
  private readonly dominoGeometry: RoundedBoxGeometry;
  private dominoIndex = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.scene.background = new THREE.Color(0x12121a);
    this.scene.fog = new THREE.Fog(0x12121a, 8, 22);

    this.camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.01,
      100,
    );
    this.camera.position.set(1.2, 0.9, 1.4);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    // Image-based lighting so glossy plastic picks up realistic reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0.3, 0.02, 0);
    this.controls.maxPolarAngle = Math.PI / 2.05;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 12;

    this.dominoGeometry = new RoundedBoxGeometry(
      DOMINO.thickness,
      DOMINO.height,
      DOMINO.width,
      3,
      0.0012,
    );

    this.createTable();
    this.setupLighting();

    window.addEventListener('resize', () => this.onResize());
  }

  private createTable(): void {
    const woodTexture = makeWoodTexture();
    woodTexture.wrapS = THREE.RepeatWrapping;
    woodTexture.wrapT = THREE.RepeatWrapping;
    woodTexture.repeat.set(2, 2);
    woodTexture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    const geo = new THREE.BoxGeometry(TABLE_SIZE, 0.08, TABLE_SIZE);
    const mat = new THREE.MeshPhysicalMaterial({
      map: woodTexture,
      roughness: 0.4,
      metalness: 0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.35,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = -0.04;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // Dark floor far below the table so the void doesn't glow
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({ color: 0x0a0a0f, roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.9;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  private setupLighting(): void {
    const ambient = new THREE.AmbientLight(0x404060, 0.55);
    this.scene.add(ambient);

    const key = new THREE.DirectionalLight(0xfff5eb, 1.4);
    key.position.set(2.5, 4, 2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 15;
    key.shadow.camera.left = -3;
    key.shadow.camera.right = 3;
    key.shadow.camera.top = 3;
    key.shadow.camera.bottom = -3;
    key.shadow.bias = -0.0002;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0x8899cc, 0.35);
    fill.position.set(-2, 2, -1);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffeedd, 0.25);
    rim.position.set(0, 1, -3);
    this.scene.add(rim);
  }

  addDominoMesh(id: number, x: number, y: number, z: number, rotY: number): THREE.Mesh {
    // Glossy plastic with colors that shift through the palette in sections,
    // like a real domino-run build
    if (this.dominoMeshes.size === 0) this.dominoIndex = 0;
    const section = Math.floor(this.dominoIndex / COLORS_PER_SECTION);
    const base = new THREE.Color(PALETTE[section % PALETTE.length]);
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    base.setHSL(
      hsl.h + (Math.random() - 0.5) * 0.015,
      hsl.s,
      hsl.l + (Math.random() - 0.5) * 0.04,
    );
    this.dominoIndex++;

    const material = new THREE.MeshPhysicalMaterial({
      color: base,
      roughness: 0.22,
      metalness: 0,
      clearcoat: 0.8,
      clearcoatRoughness: 0.18,
    });

    const mesh = new THREE.Mesh(this.dominoGeometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.userData.dominoId = id;
    this.scene.add(mesh);
    this.dominoMeshes.set(id, mesh);
    return mesh;
  }

  removeDominoMesh(id: number): void {
    const mesh = this.dominoMeshes.get(id);
    if (!mesh) return;
    this.scene.remove(mesh);
    (mesh.material as THREE.Material).dispose();
    this.dominoMeshes.delete(id);
  }

  syncMeshFromBody(
    id: number,
    position: { x: number; y: number; z: number },
    rotation: { x: number; y: number; z: number; w: number },
  ): void {
    const mesh = this.dominoMeshes.get(id);
    if (!mesh) return;
    mesh.position.set(position.x, position.y, position.z);
    mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
  }

  raycastTable(clientX: number, clientY: number): THREE.Vector3 | null {
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(plane, hit)) {
      const half = TABLE_SIZE / 2 - 0.05;
      hit.x = THREE.MathUtils.clamp(hit.x, -half, half);
      hit.z = THREE.MathUtils.clamp(hit.z, -half, half);
      return hit;
    }
    return null;
  }

  raycastDomino(clientX: number, clientY: number): number | null {
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const meshes = [...this.dominoMeshes.values()];
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length === 0) return null;
    return hits[0].object.userData.dominoId as number;
  }

  private markers: THREE.Mesh[] = [];

  addMarker(x: number, z: number): void {
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.008, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xedb363 }),
    );
    marker.position.set(x, 0.008, z);
    this.scene.add(marker);
    this.markers.push(marker);
  }

  clearMarkers(): void {
    for (const m of this.markers) {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.markers = [];
  }

  render(): void {
    // OrbitControls.update() repositions the camera from its internal state,
    // so it must not run while the cinematic director owns the camera.
    if (this.controls.enabled) this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  setControlsEnabled(enabled: boolean): void {
    this.controls.enabled = enabled;
    if (enabled) {
      // Re-sync internal state to wherever the camera currently is
      this.controls.update();
    }
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
}

/** Procedural wood-grain texture drawn on a canvas. */
function makeWoodTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6b4a32';
  ctx.fillRect(0, 0, size, size);

  // Plank stripes
  const planks = 8;
  const plankW = size / planks;
  for (let p = 0; p < planks; p++) {
    const shade = 0.9 + Math.random() * 0.2;
    ctx.fillStyle = `rgb(${Math.floor(107 * shade)}, ${Math.floor(74 * shade)}, ${Math.floor(50 * shade)})`;
    ctx.fillRect(p * plankW, 0, plankW, size);

    // Grain lines within each plank
    for (let i = 0; i < 26; i++) {
      const gx = p * plankW + Math.random() * plankW;
      const alpha = 0.05 + Math.random() * 0.1;
      const width = 1 + Math.random() * 2.5;
      ctx.strokeStyle = `rgba(40, 24, 12, ${alpha})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      // Wavy vertical grain
      for (let y = 0; y <= size; y += 32) {
        ctx.lineTo(gx + Math.sin(y * 0.02 + i) * 6 + (Math.random() - 0.5) * 4, y);
      }
      ctx.stroke();
    }

    // Plank seam
    ctx.strokeStyle = 'rgba(20, 12, 6, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(p * plankW, 0);
    ctx.lineTo(p * plankW, size);
    ctx.stroke();
  }

  // Soft vignette for warmth
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.2,
    size / 2,
    size / 2,
    size * 0.75,
  );
  grad.addColorStop(0, 'rgba(255, 220, 180, 0.06)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
