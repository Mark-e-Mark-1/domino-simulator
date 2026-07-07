// Verify a diagonal chain (35°) falls end to end, using the app's rotY convention:
// rotY = -atan2(dz, dx); forward = (cos rotY, 0, -sin rotY).
import RAPIER from '@dimforge/rapier3d-compat';

const HEIGHT = 0.048;
const HALF = { x: 0.0035, y: 0.024, z: 0.012 };
const SPACING = HEIGHT * 0.6;
const COUNT = 20;

const angle = (35 * Math.PI) / 180;
const dx = Math.cos(angle);
const dz = Math.sin(angle);
const rotY = -Math.atan2(dz, dx);
const fwd = { x: Math.cos(rotY), z: -Math.sin(rotY) };

await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

const table = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
world.createCollider(
  RAPIER.ColliderDesc.cuboid(3, 0.05, 3)
    .setTranslation(0, -0.05, 0)
    .setFriction(0.7)
    .setRestitution(0.02),
  table,
);

const bodies = [];
for (let i = 0; i < COUNT; i++) {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(i * SPACING * dx, HEIGHT / 2, i * SPACING * dz)
      .setRotation({ x: 0, y: Math.sin(rotY / 2), z: 0, w: Math.cos(rotY / 2) })
      .setLinearDamping(0.01)
      .setAngularDamping(0.01)
      .setCcdEnabled(true),
  );
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(HALF.x, HALF.y, HALF.z)
      .setDensity(1800)
      .setFriction(0.5)
      .setRestitution(0.1),
    body,
  );
  bodies.push(body);
}

for (let i = 0; i < 10; i++) world.step();

bodies[0].wakeUp();
const p0 = bodies[0].translation();
bodies[0].applyImpulseAtPoint(
  { x: fwd.x * 0.002, y: 0, z: fwd.z * 0.002 },
  { x: p0.x, y: p0.y + HEIGHT * 0.45, z: p0.z },
  true,
);

world.timestep = 1 / 120;
for (let i = 0; i < 720; i++) world.step();

let fallen = 0;
for (const b of bodies) {
  const r = b.rotation();
  const upY = 1 - 2 * (r.x * r.x + r.z * r.z);
  if (upY < 0.5) fallen++;
}

console.log(`Fallen (35° diagonal): ${fallen}/${COUNT}`);
if (fallen === COUNT) {
  console.log('PASS');
} else {
  console.log('FAIL');
  process.exit(1);
}
