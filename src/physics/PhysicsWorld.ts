import RAPIER from '@dimforge/rapier3d-compat';
import { DOMINO, chainForward } from '../types/layout';

export interface PhysicsBodyHandle {
  dominoId: number;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

/** Realistic domino material density (plastic/resin), kg/m³. */
const DOMINO_DENSITY = 1800;

const SPIN_ROTATIONS = 10;
const SPIN_DURATION_SEC = 5;

interface ActiveSpin {
  remaining: number;
  omegaY: number;
}

export class PhysicsWorld {
  world: RAPIER.World | null = null;
  private bodies = new Map<number, PhysicsBodyHandle>();
  private dominoColliders = new Set<number>();
  private eventQueue: RAPIER.EventQueue | null = null;
  private initialized = false;
  private readonly spinning = new Map<number, ActiveSpin>();

  async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    this.initialized = true;
  }

  startSimulation(): void {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.eventQueue = new RAPIER.EventQueue(true);

    const tableBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(3, 0.05, 3)
        .setTranslation(0, -0.05, 0)
        .setFriction(0.7)
        .setRestitution(0.02),
      tableBody,
    );
  }

  addDomino(
    id: number,
    x: number,
    y: number,
    z: number,
    rotY: number,
  ): PhysicsBodyHandle {
    if (!this.world) throw new Error('Physics world not started');

    const q = new RAPIER.Quaternion(
      0,
      Math.sin(rotY / 2),
      0,
      Math.cos(rotY / 2),
    );

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation(q)
      .setLinearDamping(0.01)
      .setAngularDamping(0.01)
      .setCanSleep(true)
      .setCcdEnabled(true);

    const body = this.world.createRigidBody(bodyDesc);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(
        DOMINO.halfExtents.x,
        DOMINO.halfExtents.y,
        DOMINO.halfExtents.z,
      )
        .setDensity(DOMINO_DENSITY)
        .setFriction(0.5)
        .setRestitution(0.1)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      body,
    );

    const handle: PhysicsBodyHandle = { dominoId: id, body, collider };
    this.bodies.set(id, handle);
    this.dominoColliders.add(collider.handle);
    return handle;
  }

  /**
   * Tip the lead domino by applying a small horizontal impulse near its top,
   * toward the next domino in the chain — like a finger flick. (Setting
   * angular velocity directly doesn't work: the ground contact solver
   * cancels it.)
   */
  pushDomino(id: number, dirX: number, dirZ: number): void {
    const handle = this.bodies.get(id);
    if (!handle) return;

    const body = handle.body;
    body.wakeUp();

    const pos = body.translation();
    const flick = 0.002; // N·s — tips a ~15 g domino firmly without launching it

    body.applyImpulseAtPoint(
      { x: dirX * flick, y: 0, z: dirZ * flick },
      { x: pos.x, y: pos.y + DOMINO.height * 0.45, z: pos.z },
      true,
    );
  }

  /** Blast a domino off the table like a missile along its chain axis. */
  rocketDomino(id: number, rotY: number): void {
    const handle = this.bodies.get(id);
    if (!handle) return;

    const body = handle.body;
    body.wakeUp();

    const fwd = chainForward(rotY);
    const yaw = (Math.random() - 0.5) * 1.1;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const dx = fwd.x * cos - fwd.z * sin;
    const dz = fwd.x * sin + fwd.z * cos;

    const strength = 0.085 + Math.random() * 0.055;
    const up = 0.55 + Math.random() * 0.35;
    const horiz = 0.45 + Math.random() * 0.35;
    const hLen = Math.hypot(dx, dz) || 1;

    body.applyImpulse(
      {
        x: (dx / hLen) * horiz * strength,
        y: up * strength,
        z: (dz / hLen) * horiz * strength,
      },
      true,
    );

    body.applyTorqueImpulse(
      {
        x: (Math.random() - 0.5) * 0.00025,
        y: (Math.random() - 0.5) * 0.00015,
        z: (Math.random() - 0.5) * 0.00025,
      },
      true,
    );
  }

  /** Spin a tipping domino ~10 full turns over up to 5 seconds. */
  spinDomino(id: number): void {
    const handle = this.bodies.get(id);
    if (!handle) return;

    const body = handle.body;
    body.wakeUp();
    body.setAngularDamping(0.002);

    const omega = (SPIN_ROTATIONS * 2 * Math.PI) / SPIN_DURATION_SEC;
    const sign = Math.random() < 0.5 ? -1 : 1;
    const omegaY = sign * omega;

    const av = body.angvel();
    body.setAngvel({ x: av.x, y: omegaY, z: av.z }, true);
    this.spinning.set(id, { remaining: SPIN_DURATION_SEC, omegaY });

    // Small lift so table friction doesn't kill the spin immediately
    body.applyImpulse({ x: 0, y: 0.006 + Math.random() * 0.004, z: 0 }, true);
  }

  private maintainSpinning(dt: number): void {
    for (const [id, spin] of [...this.spinning]) {
      spin.remaining -= dt;
      if (spin.remaining <= 0) {
        this.spinning.delete(id);
        continue;
      }

      const body = this.bodies.get(id)?.body;
      if (!body) {
        this.spinning.delete(id);
        continue;
      }

      body.wakeUp();
      const av = body.angvel();
      body.setAngvel({ x: av.x, y: spin.omegaY, z: av.z }, true);
    }
  }

  drainCollisions(): Array<{ x: number; y: number; z: number; strength: number }> {
    const hits: Array<{ x: number; y: number; z: number; strength: number }> = [];
    if (!this.eventQueue || !this.world) return hits;

    this.eventQueue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      if (!this.dominoColliders.has(h1) || !this.dominoColliders.has(h2)) return;
      const c1 = this.world!.getCollider(h1);
      const c2 = this.world!.getCollider(h2);
      if (!c1 || !c2) return;
      const b1 = c1.parent();
      const b2 = c2.parent();
      if (!b1 || !b2) return;
      const p1 = b1.translation();
      const p2 = b2.translation();
      // Midpoint between faces — typical strike height sits above the table
      hits.push({
        x: (p1.x + p2.x) * 0.5,
        y: (p1.y + p2.y) * 0.5 + DOMINO.height * 0.15,
        z: (p1.z + p2.z) * 0.5,
        strength: 0.35 + Math.random() * 0.35,
      });
    });

    return hits;
  }

  getBody(id: number): RAPIER.RigidBody | undefined {
    return this.bodies.get(id)?.body;
  }

  step(dt: number): void {
    if (!this.world || !this.eventQueue) return;
    const fixed = 1 / 120;
    let remaining = Math.min(dt, 0.05);
    while (remaining > 0) {
      const step = Math.min(remaining, fixed);
      this.world.timestep = step;
      this.world.step(this.eventQueue);
      remaining -= step;
    }
    this.maintainSpinning(dt);
  }

  clear(): void {
    if (this.world) {
      for (const handle of this.bodies.values()) {
        this.world.removeRigidBody(handle.body);
      }
    }
    this.bodies.clear();
    this.dominoColliders.clear();
    this.spinning.clear();
    this.world = null;
    this.eventQueue = null;
  }
}
