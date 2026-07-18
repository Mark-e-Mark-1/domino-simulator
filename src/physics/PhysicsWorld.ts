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
const BOUNCE_DURATION_SEC = 4;
const FLOAT_DURATION_SEC = 4.5;
const MAGNET_DURATION_SEC = 2.4;
const DEFAULT_RESTITUTION = 0.1;
const DEFAULT_FRICTION = 0.5;
const DEFAULT_LINEAR_DAMPING = 0.01;
const DEFAULT_ANGULAR_DAMPING = 0.01;

interface ActiveSpin {
  remaining: number;
  omegaY: number;
}

interface ActiveBounce {
  remaining: number;
}

interface ActiveFloat {
  remaining: number;
}

interface ActiveMagnet {
  remaining: number;
  targetId: number;
  strength: number;
}

export class PhysicsWorld {
  world: RAPIER.World | null = null;
  private bodies = new Map<number, PhysicsBodyHandle>();
  private dominoColliders = new Set<number>();
  private eventQueue: RAPIER.EventQueue | null = null;
  private initialized = false;
  private readonly spinning = new Map<number, ActiveSpin>();
  private readonly bouncing = new Map<number, ActiveBounce>();
  private readonly floating = new Map<number, ActiveFloat>();
  private readonly magnetized = new Map<number, ActiveMagnet>();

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

  /** Extra bouncy restitution so the domino rebounds off the table and neighbors. */
  bounceDomino(id: number): void {
    const handle = this.bodies.get(id);
    if (!handle) return;

    const body = handle.body;
    body.wakeUp();
    body.setLinearDamping(0.003);
    body.setAngularDamping(0.003);
    handle.collider.setRestitution(0.62 + Math.random() * 0.28);
    handle.collider.setFriction(0.22 + Math.random() * 0.18);

    const av = body.angvel();
    body.setAngvel(
      {
        x: av.x + (Math.random() - 0.5) * 2.5,
        y: av.y + (Math.random() - 0.5) * 1.2,
        z: av.z + (Math.random() - 0.5) * 2.5,
      },
      true,
    );

    body.applyImpulse(
      {
        x: (Math.random() - 0.5) * 0.004,
        y: 0.011 + Math.random() * 0.009,
        z: (Math.random() - 0.5) * 0.004,
      },
      true,
    );

    this.bouncing.set(id, { remaining: BOUNCE_DURATION_SEC });
  }

  /** Low gravity so the domino tips and falls in slow motion. */
  floatDomino(id: number): void {
    const handle = this.bodies.get(id);
    if (!handle) return;

    const body = handle.body;
    body.wakeUp();
    body.setGravityScale(0.12 + Math.random() * 0.18, true);
    body.setLinearDamping(0.003);
    body.setAngularDamping(0.005);

    body.applyImpulse(
      {
        x: (Math.random() - 0.5) * 0.003,
        y: 0.007 + Math.random() * 0.006,
        z: (Math.random() - 0.5) * 0.003,
      },
      true,
    );

    this.floating.set(id, { remaining: FLOAT_DURATION_SEC });
  }

  /** Pull a tipping domino toward a nearby target for a short time. */
  magnetDomino(id: number, targetId: number): void {
    const handle = this.bodies.get(id);
    const target = this.bodies.get(targetId);
    if (!handle || !target) return;

    handle.body.wakeUp();
    handle.body.setLinearDamping(0.006);
    handle.body.setAngularDamping(0.008);

    this.magnetized.set(id, {
      remaining: MAGNET_DURATION_SEC,
      targetId,
      strength: 0.75 + Math.random() * 0.55,
    });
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

  private maintainBouncing(dt: number): void {
    for (const [id, bounce] of [...this.bouncing]) {
      bounce.remaining -= dt;
      if (bounce.remaining <= 0) {
        const handle = this.bodies.get(id);
        if (handle) {
          handle.collider.setRestitution(DEFAULT_RESTITUTION);
          handle.collider.setFriction(DEFAULT_FRICTION);
          handle.body.setLinearDamping(DEFAULT_LINEAR_DAMPING);
          handle.body.setAngularDamping(DEFAULT_ANGULAR_DAMPING);
        }
        this.bouncing.delete(id);
        continue;
      }

      const body = this.bodies.get(id)?.body;
      if (!body) {
        this.bouncing.delete(id);
        continue;
      }
      body.wakeUp();
    }
  }

  private maintainFloating(dt: number): void {
    for (const [id, float] of [...this.floating]) {
      float.remaining -= dt;
      if (float.remaining <= 0) {
        const body = this.bodies.get(id)?.body;
        if (body) {
          body.setGravityScale(1, true);
          body.setLinearDamping(DEFAULT_LINEAR_DAMPING);
          body.setAngularDamping(DEFAULT_ANGULAR_DAMPING);
        }
        this.floating.delete(id);
        continue;
      }

      const body = this.bodies.get(id)?.body;
      if (!body) {
        this.floating.delete(id);
        continue;
      }
      body.wakeUp();
    }
  }

  private maintainMagnetism(dt: number): void {
    for (const [id, magnet] of [...this.magnetized]) {
      magnet.remaining -= dt;
      if (magnet.remaining <= 0) {
        const body = this.bodies.get(id)?.body;
        if (body) {
          body.setLinearDamping(DEFAULT_LINEAR_DAMPING);
          body.setAngularDamping(DEFAULT_ANGULAR_DAMPING);
        }
        this.magnetized.delete(id);
        continue;
      }

      const handle = this.bodies.get(id);
      const target = this.bodies.get(magnet.targetId);
      if (!handle || !target) {
        this.magnetized.delete(id);
        continue;
      }

      const body = handle.body;
      body.wakeUp();
      const pos = body.translation();
      const tpos = target.body.translation();
      const dx = tpos.x - pos.x;
      const dy = tpos.y - pos.y;
      const dz = tpos.z - pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1e-4) continue;

      const pull = (0.0014 * magnet.strength) / (dist + 0.04);
      body.applyImpulse(
        {
          x: (dx / dist) * pull,
          y: (dy / dist) * pull * 0.35,
          z: (dz / dist) * pull,
        },
        true,
      );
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
    this.maintainBouncing(dt);
    this.maintainFloating(dt);
    this.maintainMagnetism(dt);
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
    this.bouncing.clear();
    this.floating.clear();
    this.magnetized.clear();
    this.world = null;
    this.eventQueue = null;
  }
}
