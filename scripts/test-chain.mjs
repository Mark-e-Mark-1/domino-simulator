// Headless verification that a domino chain falls end to end.
import RAPIER from '@dimforge/rapier3d-compat';

const HEIGHT = 0.048;
const HALF = { x: 0.0035, y: 0.024, z: 0.012 }; // thickness/2, height/2, width/2
const SPACING = HEIGHT * 0.6;
const COUNT = 20;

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
      .setTranslation(i * SPACING, HEIGHT / 2, 0)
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

// Settle
for (let i = 0; i < 10; i++) world.step();

// Flick first domino forward at its top (+X chain direction)
bodies[0].wakeUp();
const p0 = bodies[0].translation();
bodies[0].applyImpulseAtPoint(
  { x: 0.002, y: 0, z: 0 },
  { x: p0.x, y: p0.y + HEIGHT * 0.45, z: p0.z },
  true,
);

// Simulate 6 seconds at 120 Hz
world.timestep = 1 / 120;
for (let i = 0; i < 720; i++) world.step();

let fallen = 0;
for (const b of bodies) {
  const r = b.rotation();
  // Angle of local Y axis from vertical
  const upY = 1 - 2 * (r.x * r.x + r.z * r.z);
  if (upY < 0.5) fallen++; // tilted more than ~60°
}

console.log(`Fallen: ${fallen}/${COUNT}`);
if (fallen === COUNT) {
  console.log('PASS: full chain knocked down');
} else {
  console.log('FAIL: chain stopped early');
  process.exit(1);
}
