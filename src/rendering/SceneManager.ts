import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DOMINO } from '../types/layout';
import type { DominoEffect } from '../types/layout';
import { BubbleParticles } from './BubbleParticles';
import { ConfettiParticles } from './ConfettiParticles';
import { DominoLights } from './DominoLights';
import { FireParticles } from './FireParticles';
import { FireworksParticles } from './FireworksParticles';
import { FountainParticles } from './FountainParticles';
import { GroundRipples } from './GroundRipples';
import { ImpactParticles } from './ImpactParticles';
import { LaserBeams } from './LaserBeams';
import { SmokeParticles } from './SmokeParticles';
import { SnowParticles } from './SnowParticles';

const TABLE_SIZE = 4;
const INITIAL_CAPACITY = 512;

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

const EFFECT_COLORS: Record<DominoEffect, number> = {
  spin: 0x2ecc71, // green so spin pieces read at a glance
  note: 0x3d8bfd, // bright blue for musical pieces
  chime: 0x5fd4c8, // soft teal bell
  drum: 0xc45c26, // warm drum copper
  steelDrums: 0xf0b429, // bright steel-pan gold
  fountain: 0x00b4ff, // bright water blue for fountain pieces
  rocket: 0xe74c3c, // rocket red
  fire: 0xff4500, // ember orange (animated while burning)
  confetti: 0xff4fa3, // festive pink
  fireworks: 0x6c5ce7, // violet rocket shell
  light: 0xfff1a8, // warm lamp yellow
  bubbles: 0x8fd3ff, // airy sky blue
  bounce: 0xff9f43, // springy orange
  float: 0xc9a0ff, // soft lavender
  smoke: 0x7a7a7a, // ash gray
  siren: 0xff3b30, // alert red
  volcano: 0xb83200, // lava red
  laser: 0xff1744, // beam crimson
  snow: 0xd6ecff, // frost white-blue
  magnet: 0x5c6bc0, // steel purple-blue
};

export class SceneManager {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  readonly raycaster = new THREE.Raycaster();

  private readonly dominoGeometry: THREE.BufferGeometry;
  private readonly dominoMaterial: THREE.MeshPhysicalMaterial;
  private mesh: THREE.InstancedMesh;
  private capacity = INITIAL_CAPACITY;
  private instanceCount = 0;
  private readonly idToIndex = new Map<number, number>();
  private readonly indexToId: number[] = [];
  private readonly idToBaseColor = new Map<number, THREE.Color>();
  private dominoIndex = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly tempMatrix = new THREE.Matrix4();
  private readonly tempColor = new THREE.Color();
  private readonly tempQuat = new THREE.Quaternion();
  private matricesDirty = false;
  private colorsDirty = false;

  private readonly triggerMarker: THREE.Group;
  private readonly markers: THREE.Mesh[] = [];
  private ghostMesh: THREE.InstancedMesh;
  private readonly ghostDummy = new THREE.Object3D();
  private readonly pathLine: THREE.Line;
  private ghostCapacity = 256;
  private readonly fireParticles = new FireParticles();
  private readonly fountainParticles = new FountainParticles();
  private readonly confettiParticles = new ConfettiParticles();
  private readonly fireworksParticles = new FireworksParticles();
  private readonly bubbleParticles = new BubbleParticles();
  private readonly smokeParticles = new SmokeParticles();
  private readonly snowParticles = new SnowParticles();
  private readonly laserBeams = new LaserBeams();
  private readonly groundRipples = new GroundRipples();
  private readonly dominoLights: DominoLights;
  private readonly impactParticles = new ImpactParticles();

  constructor(canvas: HTMLCanvasElement) {
    this.scene.background = new THREE.Color(0x0a0a10);
    this.scene.fog = new THREE.Fog(0x0a0a10, 6, 18);

    this.camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.01,
      100,
    );

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.28;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.035;
    this.controls.target.set(0.3, 0.02, 0);
    this.controls.maxPolarAngle = Math.PI / 2.05;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 12;
    this.controls.zoomSpeed = 0.22;
    this.controls.rotateSpeed = 0.55;
    this.controls.panSpeed = 0.5;

    this.applySetupCamera();
    this.setLayoutControls();

    this.dominoGeometry = createDominoGeometry();
    this.dominoMaterial = new THREE.MeshPhysicalMaterial({
      roughness: 0.22,
      metalness: 0,
      clearcoat: 0.8,
      clearcoatRoughness: 0.18,
      vertexColors: true,
    });

    this.mesh = this.createInstancedMesh(this.capacity);
    this.scene.add(this.mesh);

    const ghostMat = new THREE.MeshPhysicalMaterial({
      color: 0xedb363,
      roughness: 0.35,
      metalness: 0,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.ghostMesh = new THREE.InstancedMesh(this.dominoGeometry, ghostMat, this.ghostCapacity);
    this.ghostMesh.castShadow = false;
    this.ghostMesh.receiveShadow = false;
    this.ghostMesh.frustumCulled = false;
    this.ghostMesh.count = 0;
    this.ghostMesh.visible = false;
    this.scene.add(this.ghostMesh);

    this.pathLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: 0xedb363,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    );
    this.pathLine.frustumCulled = false;
    this.pathLine.visible = false;
    this.scene.add(this.pathLine);

    this.triggerMarker = createTriggerMarker();
    this.triggerMarker.visible = false;
    this.scene.add(this.triggerMarker);

    this.scene.add(this.fireParticles.points);
    this.scene.add(this.fountainParticles.points);
    this.scene.add(this.confettiParticles.points);
    this.scene.add(this.fireworksParticles.points);
    this.scene.add(this.bubbleParticles.points);
    this.scene.add(this.smokeParticles.points);
    this.scene.add(this.snowParticles.points);
    this.scene.add(this.laserBeams.group);
    this.scene.add(this.groundRipples.group);
    this.scene.add(this.impactParticles.points);

    this.dominoLights = new DominoLights(this.scene);

    this.createTable();
    this.setupLighting();

    window.addEventListener('resize', () => this.onResize());
  }

  private createInstancedMesh(capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.dominoGeometry, this.dominoMaterial, capacity);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    return mesh;
  }

  private ensureCapacity(needed: number): void {
    if (needed <= this.capacity) return;
    const newCap = Math.max(needed, this.capacity * 2);
    const next = this.createInstancedMesh(newCap);
    for (let i = 0; i < this.instanceCount; i++) {
      this.mesh.getMatrixAt(i, this.tempMatrix);
      next.setMatrixAt(i, this.tempMatrix);
      if (this.mesh.instanceColor) {
        this.mesh.getColorAt(i, this.tempColor);
        next.setColorAt(i, this.tempColor);
      }
    }
    next.count = this.instanceCount;
    this.scene.remove(this.mesh);
    this.mesh.dispose();
    this.mesh = next;
    this.scene.add(this.mesh);
    this.capacity = newCap;
    this.matricesDirty = true;
    this.colorsDirty = true;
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
      roughness: 0.55,
      metalness: 0,
      clearcoat: 0.25,
      clearcoatRoughness: 0.55,
    });
    const table = new THREE.Mesh(geo, mat);
    table.position.y = -0.04;
    table.receiveShadow = true;
    this.scene.add(table);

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
    // Very low ambient so cast shadows stay deep
    const ambient = new THREE.AmbientLight(0x14141e, 0.12);
    this.scene.add(ambient);

    // Warm key — angled for long dramatic shadows across the table
    const key = new THREE.DirectionalLight(0xffe2c4, 2.55);
    key.position.set(4.2, 4.8, 2.4);
    key.castShadow = true;
    key.shadow.mapSize.set(4096, 4096);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 18;
    key.shadow.camera.left = -4;
    key.shadow.camera.right = 4;
    key.shadow.camera.top = 4;
    key.shadow.camera.bottom = -4;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.018;
    key.shadow.radius = 2.5;
    this.scene.add(key);

    // Cool fill — minimal, so the dark side stays in shadow
    const fill = new THREE.DirectionalLight(0x5a6a90, 0.16);
    fill.position.set(-3.5, 1.8, -1.5);
    this.scene.add(fill);

    // Hot rim from behind — edge highlights without filling shadows
    const rim = new THREE.DirectionalLight(0xffd4a8, 0.95);
    rim.position.set(-0.5, 2.2, -4.5);
    this.scene.add(rim);

    // Soft pool with its own contact shadows on the table
    const pool = new THREE.SpotLight(0xfff0dd, 22, 9, Math.PI / 4.5, 0.6, 1.35);
    pool.position.set(0.5, 3.4, 0.35);
    pool.target.position.set(0.15, 0, 0);
    pool.castShadow = true;
    pool.shadow.mapSize.set(2048, 2048);
    pool.shadow.camera.near = 0.5;
    pool.shadow.camera.far = 10;
    pool.shadow.bias = -0.0002;
    pool.shadow.normalBias = 0.02;
    pool.shadow.radius = 3;
    this.scene.add(pool);
    this.scene.add(pool.target);

    // Slightly reduce IBL so baked shadows from the key read more strongly
    this.scene.environmentIntensity = 0.18;
  }

  private nextColor(): THREE.Color {
    if (this.instanceCount === 0) this.dominoIndex = 0;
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
    return base;
  }

  addDominoMesh(id: number, x: number, y: number, z: number, rotY: number): void {
    this.ensureCapacity(this.instanceCount + 1);
    const index = this.instanceCount++;
    this.idToIndex.set(id, index);
    this.indexToId[index] = id;

    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(0, rotY, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(index, this.dummy.matrix);
    const color = this.nextColor();
    this.idToBaseColor.set(id, color.clone());
    this.mesh.setColorAt(index, color);
    this.mesh.count = this.instanceCount;
    this.matricesDirty = true;
    this.colorsDirty = true;
  }

  /** Tint a piece for its special effect (or restore the base palette color). */
  setDominoEffect(id: number, effect: DominoEffect | undefined): void {
    const index = this.idToIndex.get(id);
    if (index === undefined) return;

    if (effect !== 'fire') {
      this.fireParticles.removeSource(id);
    }
    if (effect !== 'smoke') {
      this.smokeParticles.removeSource(id);
    }
    if (effect !== 'light') {
      this.dominoLights.removeSource(id);
    }
    if (effect !== 'bubbles') {
      this.bubbleParticles.removeSource(id);
    }
    if (effect !== 'snow') {
      this.snowParticles.removeSource(id);
    }

    if (effect === 'fire') {
      this.tempColor.setHex(EFFECT_COLORS.fire);
    } else if (effect === 'smoke') {
      this.tempColor.setHex(EFFECT_COLORS.smoke);
    } else if (effect === 'light') {
      this.tempColor.setHex(EFFECT_COLORS.light);
    } else if (effect) {
      this.tempColor.setHex(EFFECT_COLORS[effect]);
    } else {
      const base = this.idToBaseColor.get(id);
      if (base) this.tempColor.copy(base);
      else this.tempColor.setHex(PALETTE[0]);
    }
    this.mesh.setColorAt(index, this.tempColor);
    this.colorsDirty = true;
  }

  private dominoWorldPosition(id: number): { x: number; y: number; z: number } | null {
    const index = this.idToIndex.get(id);
    if (index === undefined) return null;
    this.mesh.getMatrixAt(index, this.tempMatrix);
    this.dummy.position.setFromMatrixPosition(this.tempMatrix);
    return {
      x: this.dummy.position.x,
      y: this.dummy.position.y,
      z: this.dummy.position.z,
    };
  }

  removeDominoMesh(id: number): void {
    const index = this.idToIndex.get(id);
    if (index === undefined) return;

    const last = this.instanceCount - 1;
    if (index !== last) {
      const lastId = this.indexToId[last];
      this.mesh.getMatrixAt(last, this.tempMatrix);
      this.mesh.setMatrixAt(index, this.tempMatrix);
      if (this.mesh.instanceColor) {
        this.mesh.getColorAt(last, this.tempColor);
        this.mesh.setColorAt(index, this.tempColor);
      }
      this.idToIndex.set(lastId, index);
      this.indexToId[index] = lastId;
    }

    this.idToIndex.delete(id);
    this.idToBaseColor.delete(id);
    this.fireParticles.removeSource(id);
    this.smokeParticles.removeSource(id);
    this.snowParticles.removeSource(id);
    this.dominoLights.removeSource(id);
    this.bubbleParticles.removeSource(id);
    this.instanceCount--;
    this.mesh.count = this.instanceCount;
    this.matricesDirty = true;
    this.colorsDirty = true;
  }

  syncMeshFromBody(
    id: number,
    position: { x: number; y: number; z: number },
    rotation: { x: number; y: number; z: number; w: number },
  ): void {
    const index = this.idToIndex.get(id);
    if (index === undefined) return;
    this.dummy.position.set(position.x, position.y, position.z);
    this.tempQuat.set(rotation.x, rotation.y, rotation.z, rotation.w);
    this.dummy.quaternion.copy(this.tempQuat);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(index, this.dummy.matrix);
    this.matricesDirty = true;
    this.fireParticles.setSourcePosition(id, position.x, position.y, position.z);
    this.smokeParticles.setSourcePosition(id, position.x, position.y, position.z);
    this.snowParticles.setSourcePosition(id, position.x, position.y, position.z);
    this.dominoLights.setPosition(id, position.x, position.y, position.z);
    this.bubbleParticles.setSourcePosition(id, position.x, position.y, position.z);
  }

  resetDominoPose(id: number, x: number, y: number, z: number, rotY: number): void {
    const index = this.idToIndex.get(id);
    if (index === undefined) return;
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(0, rotY, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(index, this.dummy.matrix);
    this.matricesDirty = true;
    this.fireParticles.setSourcePosition(id, x, y, z);
    this.smokeParticles.setSourcePosition(id, x, y, z);
    this.snowParticles.setSourcePosition(id, x, y, z);
    this.dominoLights.setPosition(id, x, y, z);
    this.bubbleParticles.setSourcePosition(id, x, y, z);
  }

  /** Highlight the trigger domino and show push direction. */
  setTriggerMarker(
    visible: boolean,
    x = 0,
    y = 0,
    z = 0,
    dirX = 1,
    dirZ = 0,
  ): void {
    this.triggerMarker.visible = visible;
    if (!visible) return;
    this.triggerMarker.position.set(x, y, z);
    const angle = Math.atan2(-dirZ, dirX);
    this.triggerMarker.rotation.y = angle;
  }

  raycastTable(clientX: number, clientY: number): THREE.Vector3 | null {
    const ndc = this.clientToNdc(clientX, clientY);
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
    const ndc = this.clientToNdc(clientX, clientY);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.mesh, false);
    if (hits.length === 0) return null;
    const instanceId = hits[0].instanceId;
    if (instanceId === undefined) return null;
    return this.indexToId[instanceId] ?? null;
  }

  /** Map screen coords to table XZ via the domino mesh, then nearest center. */
  pickDomino(
    clientX: number,
    clientY: number,
    positions: ReadonlyArray<{ id: number; x: number; z: number }>,
    maxDist: number,
  ): number | null {
    const direct = this.raycastDomino(clientX, clientY);
    if (direct !== null) return direct;

    const onTable = this.raycastTable(clientX, clientY);
    if (!onTable) return null;

    let bestId: number | null = null;
    let bestDist = maxDist;
    for (const d of positions) {
      const dist = Math.hypot(d.x - onTable.x, d.z - onTable.z);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = d.id;
      }
    }
    return bestId;
  }

  private clientToNdc(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = rect.width > 0 ? ((clientX - rect.left) / rect.width) * 2 - 1 : 0;
    const y = rect.height > 0 ? -((clientY - rect.top) / rect.height) * 2 + 1 : 0;
    return new THREE.Vector2(x, y);
  }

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
    this.markers.length = 0;
  }

  /**
   * Ghost dominos + optional path polyline while drawing a line or curve.
   * Pass empty arrays to clear.
   */
  setDrawPreview(
    poses: Array<{ x: number; z: number; rotY: number }>,
    path: Array<{ x: number; z: number }> = [],
  ): void {
    if (poses.length === 0 && path.length < 2) {
      this.clearDrawPreview();
      return;
    }

    this.ensureGhostCapacity(Math.max(poses.length, 1));

    const y = DOMINO.height / 2;
    for (let i = 0; i < poses.length; i++) {
      const p = poses[i];
      this.ghostDummy.position.set(p.x, y, p.z);
      this.ghostDummy.rotation.set(0, p.rotY, 0);
      this.ghostDummy.scale.set(1, 1, 1);
      this.ghostDummy.updateMatrix();
      this.ghostMesh.setMatrixAt(i, this.ghostDummy.matrix);
    }
    this.ghostMesh.count = poses.length;
    this.ghostMesh.instanceMatrix.needsUpdate = true;
    this.ghostMesh.visible = poses.length > 0;

    const linePts = path.length >= 2 ? path : poses;
    if (linePts.length >= 2) {
      const points = linePts.map((p) => new THREE.Vector3(p.x, 0.003, p.z));
      this.pathLine.geometry.dispose();
      this.pathLine.geometry = new THREE.BufferGeometry().setFromPoints(points);
      this.pathLine.visible = true;
    } else {
      this.pathLine.visible = false;
    }
  }

  clearDrawPreview(): void {
    this.ghostMesh.count = 0;
    this.ghostMesh.visible = false;
    this.pathLine.visible = false;
  }

  private ensureGhostCapacity(needed: number): void {
    if (needed <= this.ghostCapacity) return;
    const mat = this.ghostMesh.material as THREE.Material;
    this.ghostCapacity = Math.max(needed, this.ghostCapacity * 2);
    this.scene.remove(this.ghostMesh);
    this.ghostMesh.dispose();
    this.ghostMesh = new THREE.InstancedMesh(
      this.dominoGeometry,
      mat,
      this.ghostCapacity,
    );
    this.ghostMesh.castShadow = false;
    this.ghostMesh.receiveShadow = false;
    this.ghostMesh.frustumCulled = false;
    this.ghostMesh.count = 0;
    this.scene.add(this.ghostMesh);
  }

  fountainBurst(x: number, y: number, z: number): void {
    this.fountainParticles.fountainBurst(x, y, z);
  }

  updateFountain(dt: number): void {
    this.fountainParticles.update(dt);
  }

  confettiBurst(x: number, y: number, z: number): void {
    this.confettiParticles.confettiBurst(x, y, z);
  }

  updateConfetti(dt: number): void {
    this.confettiParticles.update(dt);
  }

  launchFirework(x: number, y: number, z: number): void {
    this.fireworksParticles.launchFirework(x, y, z);
  }

  updateFireworks(dt: number): void {
    this.fireworksParticles.update(dt);
  }

  burstImpact(x: number, y: number, z: number, strength = 0.5): void {
    this.impactParticles.burst(x, y, z, strength);
  }

  eruptVolcano(id: number): void {
    const pos = this.dominoWorldPosition(id);
    if (!pos) return;
    this.fireParticles.ignite(id, pos.x, pos.y, pos.z, 0.85 + Math.random() * 0.15);
    this.smokeParticles.ignite(id, pos.x, pos.y, pos.z);
    this.burstImpact(pos.x, DOMINO.height * 0.48, pos.z, 1);
    this.groundRipples.burst(pos.x, pos.z);
    this.groundRipples.burst(pos.x, pos.z);
  }

  fireLaser(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
  ): void {
    this.laserBeams.fire(x1, y1, z1, x2, y2, z2);
    this.burstImpact(x2, y2, z2, 0.55);
  }

  updateLasers(dt: number): void {
    this.laserBeams.update(dt);
  }

  updateRipples(dt: number): void {
    this.groundRipples.update(dt);
  }

  finaleImpact(x: number, y: number, z: number): void {
    this.impactParticles.finaleBurst(x, y, z);
  }

  updateImpacts(dt: number): void {
    this.impactParticles.update(dt);
  }

  /** Ignite flames on a tipped fire-effect domino (random strength per piece). */
  igniteDominoFire(id: number): void {
    const pos = this.dominoWorldPosition(id);
    if (!pos) return;
    this.fireParticles.ignite(id, pos.x, pos.y, pos.z);
  }

  igniteDominoLight(id: number): void {
    const pos = this.dominoWorldPosition(id);
    if (!pos) return;
    this.dominoLights.ignite(id, pos.x, pos.y, pos.z);
  }

  igniteDominoBubbles(id: number): void {
    const pos = this.dominoWorldPosition(id);
    if (!pos) return;
    this.bubbleParticles.ignite(id, pos.x, pos.y, pos.z);
  }

  igniteDominoSnow(id: number): void {
    const pos = this.dominoWorldPosition(id);
    if (!pos) return;
    this.snowParticles.ignite(id, pos.x, pos.y, pos.z);
  }

  fireMagnetBeam(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
  ): void {
    this.laserBeams.fire(x1, y1, z1, x2, y2, z2, 0x8866ff);
  }

  updateSnow(dt: number): void {
    this.snowParticles.update(dt);
    for (const id of this.snowParticles.sourceIds()) {
      const pos = this.dominoWorldPosition(id);
      if (pos) this.snowParticles.setSourcePosition(id, pos.x, pos.y, pos.z);
    }
  }

  igniteDominoSmoke(id: number): void {
    const pos = this.dominoWorldPosition(id);
    if (!pos) return;
    this.smokeParticles.ignite(id, pos.x, pos.y, pos.z);
  }

  updateSmoke(dt: number): void {
    this.smokeParticles.update(dt);
    const t = performance.now() * 0.001;
    for (const id of this.smokeParticles.sourceIds()) {
      const index = this.idToIndex.get(id);
      if (index === undefined) continue;
      const pos = this.dominoWorldPosition(id);
      if (pos) this.smokeParticles.setSourcePosition(id, pos.x, pos.y, pos.z);
      const traits = this.smokeParticles.getTraits(id);
      if (!traits) continue;
      const flick =
        0.55 +
        0.45 * traits.strength * Math.sin(t * traits.puffHz + traits.phase);
      const shade = 0.28 + 0.18 * flick;
      this.tempColor.setRGB(shade, shade, shade + 0.04);
      this.mesh.setColorAt(index, this.tempColor);
      this.colorsDirty = true;
    }
  }

  updateFire(dt: number): void {
    this.fireParticles.update(dt);
    const t = performance.now() * 0.001;
    for (const id of this.fireParticles.sourceIds()) {
      const index = this.idToIndex.get(id);
      if (index === undefined) continue;
      const pos = this.dominoWorldPosition(id);
      if (pos) this.fireParticles.setSourcePosition(id, pos.x, pos.y, pos.z);
      const traits = this.fireParticles.getTraits(id);
      if (!traits) continue;
      const flick =
        0.68 +
        0.32 *
          traits.strength *
          Math.sin(t * traits.flickerHz + traits.phase);
      const green = 0.12 + 0.3 * flick * (0.55 + traits.warmth * 0.55);
      const blue = 0.02 + 0.1 * (1 - flick) * (1 - traits.warmth * 0.8);
      this.tempColor.setRGB(1, green, blue);
      this.mesh.setColorAt(index, this.tempColor);
      this.colorsDirty = true;
    }
  }

  updateLight(_dt: number): void {
    const t = performance.now() * 0.001;
    this.dominoLights.update(t);
    for (const id of this.dominoLights.sourceIds()) {
      const index = this.idToIndex.get(id);
      if (index === undefined) continue;
      const pos = this.dominoWorldPosition(id);
      if (pos) this.dominoLights.setPosition(id, pos.x, pos.y, pos.z);
      const traits = this.dominoLights.getTraits(id);
      if (!traits) continue;
      const flick =
        0.7 +
        0.3 * traits.strength * Math.sin(t * traits.flickerHz + traits.phase);
      const warm = traits.warmth * (0.85 + 0.15 * flick);
      this.tempColor.setRGB(1, 0.88 + warm * 0.1, 0.55 + (1 - warm) * 0.42);
      this.mesh.setColorAt(index, this.tempColor);
      this.colorsDirty = true;
    }
  }

  updateBubbles(dt: number): void {
    this.bubbleParticles.update(dt);
    for (const id of this.bubbleParticles.sourceIds()) {
      const pos = this.dominoWorldPosition(id);
      if (pos) this.bubbleParticles.setSourcePosition(id, pos.x, pos.y, pos.z);
    }
  }

  clearImpacts(): void {
    this.impactParticles.clear();
    this.fountainParticles.clear();
    this.confettiParticles.clear();
    this.fireworksParticles.clear();
    this.bubbleParticles.clear();
    this.snowParticles.clear();
    this.laserBeams.clear();
    this.groundRipples.clear();
  }

  clearFire(): void {
    this.fireParticles.clear();
    this.smokeParticles.clear();
    this.dominoLights.clear();
  }

  render(): void {
    if (this.matricesDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.matricesDirty = false;
    }
    if (this.colorsDirty && this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
      this.colorsDirty = false;
    }
    if (this.controls.enabled) this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  setControlsEnabled(enabled: boolean): void {
    this.controls.enabled = enabled;
    if (enabled) this.controls.update();
  }

  /** Fixed overhead or free 3D navigation while laying out dominos. */
  setLayoutControls(fixed = true): void {
    if (fixed) {
      this.setLayoutControlsFixed();
    } else {
      this.setLayoutControlsFree();
    }
  }

  /** Fixed overhead view for layout — pan and zoom only, no orbit. */
  private setLayoutControlsFixed(): void {
    this.controls.enabled = true;
    this.controls.enableRotate = false;
    this.controls.enablePan = true;
    this.controls.enableZoom = true;
    this.controls.minPolarAngle = 0;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 9;
    this.controls.mouseButtons = {
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.applySetupCamera();
  }

  /** Free 3D orbit while editing — keeps the current camera pose. */
  private setLayoutControlsFree(): void {
    this.controls.enabled = true;
    this.controls.enableRotate = true;
    this.controls.enablePan = true;
    this.controls.enableZoom = true;
    this.controls.minPolarAngle = 0;
    this.controls.maxPolarAngle = Math.PI / 2.05;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 12;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.update();
  }

  /** Free orbit for manual camera during playback. */
  setPlayOrbitControls(): void {
    this.controls.enabled = true;
    this.controls.enableRotate = true;
    this.controls.enablePan = true;
    this.controls.enableZoom = true;
    this.controls.minPolarAngle = 0;
    this.controls.maxPolarAngle = Math.PI / 2.05;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 12;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.update();
  }

  private applySetupCamera(): void {
    const height = TABLE_SIZE * 1.35;
    this.camera.position.set(0, height, 0.001);
    this.controls.target.set(0, 0, 0);
    this.camera.lookAt(0, 0, 0);
    this.controls.update();
  }

  resize(): void {
    const parent = this.renderer.domElement.parentElement;
    const w = parent?.clientWidth ?? window.innerWidth;
    const h = parent?.clientHeight ?? window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private onResize(): void {
    this.resize();
  }
}

/**
 * Rounded box with raised dark pips and a center divider on both large faces.
 * Vertex colors darken the pips so they read against instance body colors.
 */
function createDominoGeometry(): THREE.BufferGeometry {
  const box = new RoundedBoxGeometry(
    DOMINO.thickness,
    DOMINO.height,
    DOMINO.width,
    3,
    0.0012,
  );
  paintVertices(box, 1, 1, 1);

  const parts: THREE.BufferGeometry[] = [box];
  const faceZ = DOMINO.width / 2;
  const pipR = 0.00235;
  const pipH = 0.00115;
  const inset = -0.00015; // sit slightly proud of the face

  // Classic layouts: 3 on top half, 5 on bottom (same on both faces)
  const topPips: Array<[number, number]> = [
    [-0.0055, 0.015],
    [0.0055, 0.015],
    [0, 0.008],
  ];
  const bottomPips: Array<[number, number]> = [
    [-0.0055, -0.015],
    [0.0055, -0.015],
    [-0.0055, -0.008],
    [0.0055, -0.008],
    [0, -0.0115],
  ];

  for (const sign of [-1, 1] as const) {
    const z = sign * (faceZ - inset);

    // Raised divider ridge across the face
    const groove = new THREE.BoxGeometry(DOMINO.thickness * 0.82, 0.0011, pipH * 0.75);
    groove.translate(0, 0, z);
    paintVertices(groove, 0.08, 0.07, 0.06);
    parts.push(groove);

    for (const [x, y] of [...topPips, ...bottomPips]) {
      // Slightly tapered cylinders read as molded pips under light
      const pip = new THREE.CylinderGeometry(pipR, pipR * 0.88, pipH, 14);
      pip.rotateX(Math.PI / 2);
      pip.translate(x, y, z);
      paintVertices(pip, 0.05, 0.045, 0.04);
      parts.push(pip);

      // Tiny highlight cap so pips catch the key light
      const cap = new THREE.CylinderGeometry(pipR * 0.55, pipR * 0.55, pipH * 0.35, 10);
      cap.rotateX(Math.PI / 2);
      cap.translate(x, y, z + sign * pipH * 0.35);
      paintVertices(cap, 0.12, 0.11, 0.1);
      parts.push(cap);
    }
  }

  const merged = mergeGeometries(parts, false);
  if (!merged) return box;
  for (const part of parts) part.dispose();
  return merged;
}

function paintVertices(geo: THREE.BufferGeometry, r: number, g: number, b: number): void {
  const count = geo.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** Arrow + ring showing which domino will be pushed. */
function createTriggerMarker(): THREE.Group {
  const group = new THREE.Group();

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.016, 0.02, 32),
    new THREE.MeshBasicMaterial({
      color: 0x68d391,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -DOMINO.height / 2 + 0.001;
  group.add(ring);

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0012, 0.0012, 0.028, 8),
    new THREE.MeshBasicMaterial({ color: 0x9ae6b4 }),
  );
  shaft.rotation.z = -Math.PI / 2;
  shaft.position.set(0.022, 0.01, 0);
  group.add(shaft);

  const head = new THREE.Mesh(
    new THREE.ConeGeometry(0.004, 0.01, 10),
    new THREE.MeshBasicMaterial({ color: 0x9ae6b4 }),
  );
  head.rotation.z = -Math.PI / 2;
  head.position.set(0.04, 0.01, 0);
  group.add(head);

  return group;
}

/** Procedural dark wood-grain texture drawn on a canvas. */
function makeWoodTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Deep walnut base
  ctx.fillStyle = '#2a1a12';
  ctx.fillRect(0, 0, size, size);

  const planks = 8;
  const plankW = size / planks;
  for (let p = 0; p < planks; p++) {
    const shade = 0.85 + Math.random() * 0.25;
    const r = Math.floor(42 * shade);
    const g = Math.floor(26 * shade);
    const b = Math.floor(16 * shade);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(p * plankW, 0, plankW, size);

    // Dense dark grain lines
    for (let i = 0; i < 34; i++) {
      const gx = p * plankW + Math.random() * plankW;
      const alpha = 0.12 + Math.random() * 0.22;
      const width = 1 + Math.random() * 3;
      ctx.strokeStyle = `rgba(8, 4, 2, ${alpha})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      for (let y = 0; y <= size; y += 32) {
        ctx.lineTo(gx + Math.sin(y * 0.018 + i) * 7 + (Math.random() - 0.5) * 5, y);
      }
      ctx.stroke();
    }

    // Occasional lighter mid-tone streaks
    for (let i = 0; i < 6; i++) {
      const gx = p * plankW + Math.random() * plankW;
      ctx.strokeStyle = `rgba(90, 58, 36, ${0.04 + Math.random() * 0.06})`;
      ctx.lineWidth = 1 + Math.random() * 2;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      for (let y = 0; y <= size; y += 40) {
        ctx.lineTo(gx + Math.sin(y * 0.015 + i * 2) * 4, y);
      }
      ctx.stroke();
    }

    // Deep plank seams
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p * plankW, 0);
    ctx.lineTo(p * plankW, size);
    ctx.stroke();
  }

  // Soft edge vignette — darker toward the rim
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.15,
    size / 2,
    size / 2,
    size * 0.78,
  );
  grad.addColorStop(0, 'rgba(255, 200, 150, 0.03)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
