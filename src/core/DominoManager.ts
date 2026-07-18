import {
  DOMINO,
  chainForward,
  rotYFromDirection,
  type DominoEffect,
  type DominoRecord,
  type LayoutPose,
  type LayoutSnapshot,
} from '../types/layout';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { SceneManager } from '../rendering/SceneManager';
import { computeCurvePoses, computeCirclePoses, computeLinePoses, computeRectanglePoses } from './placement';

const SNAP = 0.005;
const CENTER_Y = DOMINO.height / 2;

export class DominoManager {
  private dominos: DominoRecord[] = [];
  private nextId = 1;
  private triggerId: number | null = null;
  /** +1 / −1 flips the Start arrow and simulation push. */
  private pushSign: 1 | -1 = 1;
  /** Dominos already flicked by cross-branch seeding (avoid repeat impulses). */
  private branchSeeded = new Set<number>();

  constructor(
    private scene: SceneManager,
    private physics: PhysicsWorld,
  ) {}

  get count(): number {
    return this.dominos.length;
  }

  getAll(): readonly DominoRecord[] {
    return this.dominos;
  }

  getTriggerId(): number | null {
    return this.triggerId;
  }

  getPushSign(): 1 | -1 {
    return this.pushSign;
  }

  /**
   * Select which domino starts the chain. Clicking the same piece again
   * flips the push direction.
   */
  setTrigger(id: number): boolean {
    if (!this.dominos.some((d) => d.id === id)) return false;
    if (this.triggerId === id) {
      this.pushSign = this.pushSign === 1 ? -1 : 1;
    } else {
      this.triggerId = id;
      this.pushSign = 1;
    }
    this.syncTriggerMarker();
    return true;
  }

  /** Flip the Start arrow without changing which piece is selected. */
  togglePushDirection(): boolean {
    if (this.triggerId === null) return false;
    this.pushSign = this.pushSign === 1 ? -1 : 1;
    this.syncTriggerMarker();
    return true;
  }

  getPickRadius(): number {
    return DOMINO.spacing * 0.9;
  }

  pickDomino(clientX: number, clientY: number): number | null {
    const positions = this.dominos.map((d) => ({ id: d.id, x: d.x, z: d.z }));
    return this.scene.pickDomino(clientX, clientY, positions, this.getPickRadius());
  }

  snap(value: number): number {
    return Math.round(value / SNAP) * SNAP;
  }

  addDomino(x: number, z: number, rotY = 0, chainSnap = true): DominoRecord | null {
    const snapped = chainSnap ? this.snapToChainSlot(x, z, rotY) : null;
    const sx = snapped?.x ?? (chainSnap ? this.snap(x) : x);
    const sz = snapped?.z ?? (chainSnap ? this.snap(z) : z);
    const finalRotY = snapped?.rotY ?? rotY;
    if (this.isOccupied(sx, sz)) return null;

    const record: DominoRecord = {
      id: this.nextId++,
      x: sx,
      y: CENTER_Y,
      z: sz,
      rotY: finalRotY,
    };
    this.dominos.push(record);
    this.scene.addDominoMesh(record.id, record.x, record.y, record.z, record.rotY);
    if (this.triggerId === null) this.triggerId = record.id;
    this.syncTriggerMarker();
    return record;
  }

  /**
   * Replace a laid-out piece with a special-effect domino (or clear the effect).
   * Clicking the same effect again removes it.
   */
  setEffect(id: number, effect: DominoEffect | undefined): boolean {
    const d = this.dominos.find((row) => row.id === id);
    if (!d) return false;
    if (effect !== undefined && d.effect === effect) {
      return this.assignEffect(id, undefined);
    }
    return this.assignEffect(id, effect);
  }

  /** Domino ids whose centers lie inside an axis-aligned rectangle. */
  getIdsInRect(x1: number, z1: number, x2: number, z2: number): number[] {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minZ = Math.min(z1, z2);
    const maxZ = Math.max(z1, z2);
    return this.dominos
      .filter((d) => d.x >= minX && d.x <= maxX && d.z >= minZ && d.z <= maxZ)
      .map((d) => d.id);
  }

  /**
   * Apply an effect to every domino in a rectangle.
   * If every selected piece already has the effect, clears them instead.
   */
  setEffectsInRect(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    effect: DominoEffect,
  ): number {
    const ids = this.getIdsInRect(x1, z1, x2, z2);
    if (ids.length === 0) return 0;

    const allHave = ids.every((id) => this.getById(id)?.effect === effect);
    let changed = 0;
    for (const id of ids) {
      if (this.assignEffect(id, allHave ? undefined : effect)) changed++;
    }
    return changed;
  }

  private assignEffect(id: number, effect: DominoEffect | undefined): boolean {
    const d = this.dominos.find((row) => row.id === id);
    if (!d) return false;
    if (effect === undefined) {
      delete d.effect;
    } else {
      d.effect = effect;
    }
    this.scene.setDominoEffect(id, d.effect);
    return true;
  }

  private snapToChainSlot(
    x: number,
    z: number,
    rotY: number,
  ): { x: number; z: number; rotY: number } | null {
    const snapRadius = DOMINO.spacing * 0.9;
    let nearest: DominoRecord | null = null;
    let nearestDist = snapRadius;

    for (const d of this.dominos) {
      const dist = Math.hypot(d.x - x, d.z - z);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = d;
      }
    }

    if (!nearest) return null;

    const dx = x - nearest.x;
    const dz = z - nearest.z;
    const chainRotY = Math.abs(rotY) > 0.01 ? rotY : rotYFromDirection(dx, dz);
    const fwd = chainForward(chainRotY);
    const along = dx * fwd.x + dz * fwd.z;
    const slot = along >= 0 ? 1 : -1;

    return {
      x: this.snap(nearest.x + fwd.x * DOMINO.spacing * slot),
      z: this.snap(nearest.z + fwd.z * DOMINO.spacing * slot),
      rotY: chainRotY,
    };
  }

  addLine(x1: number, z1: number, x2: number, z2: number): number {
    let placed = 0;
    for (const pose of computeLinePoses(x1, z1, x2, z2)) {
      if (this.addDomino(pose.x, pose.z, pose.rotY, false)) placed++;
    }
    return placed;
  }

  addCurve(points: Array<{ x: number; z: number }>): number {
    let placed = 0;
    for (const pose of computeCurvePoses(points)) {
      if (this.addDomino(pose.x, pose.z, pose.rotY, false)) placed++;
    }
    return placed;
  }

  addCircle(cx: number, cz: number, radius: number): number {
    const minRadius = (8 * DOMINO.spacing) / (2 * Math.PI);
    const r = Math.max(radius, minRadius);
    let placed = 0;
    for (const pose of computeCirclePoses(cx, cz, r)) {
      if (this.addDomino(pose.x, pose.z, pose.rotY, false)) placed++;
    }
    return placed;
  }

  addRectangle(x1: number, z1: number, x2: number, z2: number): number {
    let placed = 0;
    for (const pose of computeRectanglePoses(x1, z1, x2, z2)) {
      if (this.addDomino(pose.x, pose.z, pose.rotY, false)) placed++;
    }
    return placed;
  }

  getBounds(): { x: number; z: number; radius: number } {
    if (this.dominos.length === 0) return { x: 0, z: 0, radius: 0.5 };
    let cx = 0;
    let cz = 0;
    for (const d of this.dominos) {
      cx += d.x;
      cz += d.z;
    }
    cx /= this.dominos.length;
    cz /= this.dominos.length;
    let radius = 0;
    for (const d of this.dominos) {
      radius = Math.max(radius, Math.hypot(d.x - cx, d.z - cz));
    }
    return { x: cx, z: cz, radius };
  }

  getById(id: number): DominoRecord | undefined {
    return this.dominos.find((d) => d.id === id);
  }

  /** Next domino along the chain-forward axis (for laser targeting). */
  findDownstreamNeighbor(
    id: number,
    neighbors: ReadonlyMap<number, number[]>,
  ): DominoRecord | undefined {
    const source = this.getById(id);
    if (!source) return undefined;

    const fwd = chainForward(source.rotY);
    const neighborIds = neighbors.get(id) ?? [];
    let best: DominoRecord | undefined;
    let bestAlong = -Infinity;

    for (const nid of neighborIds) {
      const n = this.getById(nid);
      if (!n) continue;
      const dx = n.x - source.x;
      const dz = n.z - source.z;
      const along = dx * fwd.x + dz * fwd.z;
      if (along > DOMINO.thickness && along > bestAlong) {
        bestAlong = along;
        best = n;
      }
    }

    return best;
  }

  /** Closest other domino within range (for magnet targeting). */
  findNearestNeighbor(
    id: number,
    maxDist = DOMINO.spacing * 3.2,
  ): DominoRecord | undefined {
    const source = this.getById(id);
    if (!source) return undefined;

    let best: DominoRecord | undefined;
    let bestDist = Infinity;

    for (const d of this.dominos) {
      if (d.id === id) continue;
      const dist = Math.hypot(d.x - source.x, d.z - source.z);
      if (dist > maxDist || dist < DOMINO.thickness * 0.5) continue;
      if (dist < bestDist) {
        bestDist = dist;
        best = d;
      }
    }

    return best;
  }

  /** Poses only — used by samples and simple callers. */
  toRecords(): LayoutPose[] {
    return this.dominos.map((d) => {
      const pose: LayoutPose = { x: d.x, z: d.z, rotY: d.rotY };
      if (d.effect) pose.effect = d.effect;
      return pose;
    });
  }

  /** Full snapshot including start piece and push direction. */
  toSnapshot(): LayoutSnapshot {
    this.ensureTrigger();
    const triggerIndex =
      this.triggerId === null
        ? -1
        : this.dominos.findIndex((d) => d.id === this.triggerId);
    return {
      version: 2,
      dominos: this.toRecords(),
      triggerIndex,
      pushSign: this.pushSign,
    };
  }

  loadRecords(records: LayoutPose[]): void {
    this.loadSnapshot({
      version: 2,
      dominos: records,
      triggerIndex: records.length > 0 ? 0 : -1,
      pushSign: 1,
    });
  }

  loadSnapshot(snapshot: LayoutSnapshot | { dominos: LayoutPose[] }): void {
    const dominos = snapshot.dominos;
    const triggerIndex =
      'triggerIndex' in snapshot && typeof snapshot.triggerIndex === 'number'
        ? snapshot.triggerIndex
        : dominos.length > 0
          ? 0
          : -1;
    const pushSign: 1 | -1 =
      'pushSign' in snapshot && snapshot.pushSign === -1 ? -1 : 1;

    this.clear();
    for (const r of dominos) {
      const added = this.addDomino(r.x, r.z, r.rotY, false);
      if (added && r.effect) {
        const effect =
          (r.effect as string | undefined) === 'fart'
            ? 'spin'
            : (r.effect as string | undefined) === 'jump'
              ? 'fountain'
              : r.effect;
        added.effect = effect;
        this.scene.setDominoEffect(added.id, effect);
      }
    }
    if (triggerIndex >= 0 && triggerIndex < this.dominos.length) {
      this.triggerId = this.dominos[triggerIndex].id;
    }
    this.pushSign = pushSign;
    this.syncTriggerMarker();
  }

  removeDomino(id: number): boolean {
    const idx = this.dominos.findIndex((d) => d.id === id);
    if (idx === -1) return false;
    this.dominos.splice(idx, 1);
    this.scene.removeDominoMesh(id);
    if (this.triggerId === id) {
      this.triggerId = this.dominos[0]?.id ?? null;
      this.pushSign = 1;
    }
    this.syncTriggerMarker();
    return true;
  }

  clear(): void {
    for (const d of [...this.dominos]) {
      this.scene.removeDominoMesh(d.id);
    }
    this.dominos = [];
    this.triggerId = null;
    this.pushSign = 1;
    this.syncTriggerMarker();
  }

  beginSimulation(): { id: number; dirX: number; dirZ: number } | null {
    if (this.dominos.length === 0) return null;
    this.ensureTrigger();
    this.branchSeeded.clear();

    this.physics.startSimulation();
    for (const d of this.dominos) {
      this.physics.addDomino(d.id, d.x, d.y, d.z, d.rotY);
    }

    const lead =
      this.dominos.find((d) => d.id === this.triggerId) ?? this.dominos[0];
    const dir = this.resolvePushDirection(lead);
    this.branchSeeded.add(lead.id);
    this.scene.setTriggerMarker(false);
    return { id: lead.id, dirX: dir.x, dirZ: dir.z };
  }

  endSimulation(): void {
    this.physics.clear();
    this.branchSeeded.clear();
    this.scene.clearFire();
    for (const d of this.dominos) {
      this.scene.resetDominoPose(d.id, d.x, d.y, d.z, d.rotY);
      if (d.effect) this.scene.setDominoEffect(d.id, d.effect);
    }
    this.syncTriggerMarker();
  }

  propagateCrossFalls(
    newlyFallen: ReadonlyArray<{ id: number; x: number; z: number }>,
  ): void {
    if (newlyFallen.length === 0) return;

    const knockRadius = DOMINO.spacing * 1.85;

    for (const f of newlyFallen) {
      const fallen = this.getById(f.id);
      if (!fallen) continue;
      const fallenFwd = chainForward(fallen.rotY);

      for (const d of this.dominos) {
        if (d.id === fallen.id) continue;
        if (this.branchSeeded.has(d.id)) continue;

        const dist = Math.hypot(d.x - fallen.x, d.z - fallen.z);
        if (dist > knockRadius || dist < DOMINO.thickness * 0.4) continue;

        const dFwd = chainForward(d.rotY);
        const align = Math.abs(fallenFwd.x * dFwd.x + fallenFwd.z * dFwd.z);
        if (align > 0.5) continue;

        const body = this.physics.getBody(d.id);
        if (!body) continue;
        const r = body.rotation();
        const upY = 1 - 2 * (r.x * r.x + r.z * r.z);
        if (upY < 0.9) continue;

        const awayX = d.x - fallen.x;
        const awayZ = d.z - fallen.z;
        const along = awayX * dFwd.x + awayZ * dFwd.z;
        const dir = along >= 0 ? dFwd : { x: -dFwd.x, z: -dFwd.z };

        this.physics.pushDomino(d.id, dir.x, dir.z);
        this.branchSeeded.add(d.id);
      }
    }
  }

  syncVisuals(): void {
    for (const d of this.dominos) {
      const body = this.physics.getBody(d.id);
      if (!body) continue;
      this.scene.syncMeshFromBody(d.id, body.translation(), body.rotation());
    }
  }

  syncTriggerMarker(): void {
    this.ensureTrigger();
    if (this.triggerId === null) {
      this.scene.setTriggerMarker(false);
      return;
    }
    const lead = this.dominos.find((d) => d.id === this.triggerId);
    if (!lead) {
      this.scene.setTriggerMarker(false);
      return;
    }
    const dir = this.resolvePushDirection(lead);
    this.scene.setTriggerMarker(true, lead.x, lead.y, lead.z, dir.x, dir.z);
  }

  private ensureTrigger(): void {
    if (this.triggerId !== null && this.dominos.some((d) => d.id === this.triggerId)) {
      return;
    }
    this.triggerId = this.dominos[0]?.id ?? null;
    this.pushSign = 1;
  }

  private resolvePushDirection(lead: DominoRecord): { x: number; z: number } {
    const fwd = chainForward(lead.rotY);
    const maxDist = DOMINO.spacing * 2.5;
    let bestFwd: { dx: number; dz: number; dist: number } | null = null;
    let bestAny: { dx: number; dz: number; dist: number } | null = null;

    for (const d of this.dominos) {
      if (d.id === lead.id) continue;
      const dx = d.x - lead.x;
      const dz = d.z - lead.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1e-6 || dist > maxDist) continue;
      if (!bestAny || dist < bestAny.dist) bestAny = { dx, dz, dist };
      const along = dx * fwd.x + dz * fwd.z;
      if (along > 0 && (!bestFwd || dist < bestFwd.dist)) {
        bestFwd = { dx, dz, dist };
      }
    }

    const pick = bestFwd ?? bestAny;
    const dir = pick
      ? { x: pick.dx / pick.dist, z: pick.dz / pick.dist }
      : fwd;
    return { x: dir.x * this.pushSign, z: dir.z * this.pushSign };
  }

  private isOccupied(x: number, z: number): boolean {
    const minDist = DOMINO.spacing * 0.75;
    return this.dominos.some((d) => Math.hypot(d.x - x, d.z - z) < minDist);
  }

  /**
   * Build chain adjacency once. Endpoints have 0–1 neighbors (row tips).
   */
  getChainGraph(): {
    neighbors: Map<number, number[]>;
    endpoints: number[];
  } {
    const neighbors = this.buildChainNeighborMap();
    const endpoints: number[] = [];
    for (const d of this.dominos) {
      if ((neighbors.get(d.id)?.length ?? 0) <= 1) endpoints.push(d.id);
    }
    return { neighbors, endpoints };
  }

  private buildChainNeighborMap(): Map<number, number[]> {
    const map = new Map<number, number[]>();
    for (const d of this.dominos) map.set(d.id, []);

    const minDist = DOMINO.spacing * 0.55;
    const maxDist = DOMINO.spacing * 1.45;

    for (let i = 0; i < this.dominos.length; i++) {
      const a = this.dominos[i];
      for (let j = i + 1; j < this.dominos.length; j++) {
        const b = this.dominos[j];
        const dist = Math.hypot(a.x - b.x, a.z - b.z);
        if (dist < minDist || dist > maxDist) continue;

        // Prefer pairs that sit along either piece's chain axis
        const aFwd = chainForward(a.rotY);
        const bFwd = chainForward(b.rotY);
        const dx = (b.x - a.x) / dist;
        const dz = (b.z - a.z) / dist;
        const alongA = Math.abs(dx * aFwd.x + dz * aFwd.z);
        const alongB = Math.abs(dx * bFwd.x + dz * bFwd.z);
        if (alongA < 0.55 && alongB < 0.55) continue;

        map.get(a.id)!.push(b.id);
        map.get(b.id)!.push(a.id);
      }
    }
    return map;
  }
}
