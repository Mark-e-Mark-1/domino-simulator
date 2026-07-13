import { DOMINO, rotYFromDirection } from '../types/layout';

export type Pose = { x: number; z: number; rotY: number };
export type Pt = { x: number; z: number };

/** Evenly spaced poses along a straight segment (same rules as placing a line). */
export function computeLinePoses(x1: number, z1: number, x2: number, z2: number): Pose[] {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz);
  if (length < DOMINO.spacing * 0.5) {
    return [{ x: x1, z: z1, rotY: 0 }];
  }

  const count = Math.max(2, Math.floor(length / DOMINO.spacing) + 1);
  const rotY = rotYFromDirection(dx, dz);
  const out: Pose[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    out.push({ x: x1 + dx * t, z: z1 + dz * t, rotY });
  }
  return out;
}

/**
 * Dense samples of a Catmull-Rom path through waypoints (includes endpoints).
 * Used for both placement and the draw preview path line.
 */
export function sampleCurvePath(points: Pt[]): Pt[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [{ x: points[0].x, z: points[0].z }];
  if (points.length === 2) {
    const dense: Pt[] = [];
    const steps = 32;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      dense.push({
        x: points[0].x + (points[1].x - points[0].x) * t,
        z: points[0].z + (points[1].z - points[0].z) * t,
      });
    }
    return dense;
  }

  const dense: Pt[] = [];
  const segments = points.length - 1;
  const samplesPerSegment = 64;
  for (let s = 0; s < segments; s++) {
    const p0 = points[Math.max(0, s - 1)];
    const p1 = points[s];
    const p2 = points[s + 1];
    const p3 = points[Math.min(points.length - 1, s + 2)];
    for (let i = 0; i < samplesPerSegment; i++) {
      const t = i / samplesPerSegment;
      dense.push(catmullRom(p0, p1, p2, p3, t));
    }
  }
  dense.push(points[points.length - 1]);
  return dense;
}

/** Evenly spaced poses along a curve through waypoints. */
export function computeCurvePoses(points: Pt[]): Pose[] {
  if (points.length < 2) return [];
  if (points.length === 2) {
    return computeLinePoses(points[0].x, points[0].z, points[1].x, points[1].z);
  }

  const dense = sampleCurvePath(points);
  const out: Pose[] = [];
  let prev: Pt | null = null;
  let acc = 0;
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i];
    acc += Math.hypot(b.x - a.x, b.z - a.z);
    if (prev === null || acc >= DOMINO.spacing) {
      out.push({
        x: b.x,
        z: b.z,
        rotY: rotYFromDirection(b.x - a.x, b.z - a.z),
      });
      prev = b;
      acc = 0;
    }
  }
  return out;
}

/** Evenly spaced poses around a circle; each piece is tangent to the ring. */
export function computeCirclePoses(
  cx: number,
  cz: number,
  radius: number,
  dominoCount?: number,
): Pose[] {
  const count =
    dominoCount ?? Math.max(8, Math.round((2 * Math.PI * radius) / DOMINO.spacing));
  const out: Pose[] = [];
  for (let i = 0; i < count; i++) {
    const theta = (i / count) * Math.PI * 2;
    const x = cx + radius * Math.cos(theta);
    const z = cz + radius * Math.sin(theta);
    const tx = -Math.sin(theta);
    const tz = Math.cos(theta);
    out.push({ x, z, rotY: rotYFromDirection(tx, tz) });
  }
  return out;
}

/** Evenly spaced poses along the perimeter of an axis-aligned rectangle. */
export function computeRectanglePoses(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): Pose[] {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minZ = Math.min(z1, z2);
  const maxZ = Math.max(z1, z2);
  const width = Math.max(maxX - minX, DOMINO.spacing * 2);
  const depth = Math.max(maxZ - minZ, DOMINO.spacing * 2);
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const hw = width / 2;
  const hd = depth / 2;
  const corners = [
    { x: cx - hw, z: cz - hd },
    { x: cx + hw, z: cz - hd },
    { x: cx + hw, z: cz + hd },
    { x: cx - hw, z: cz + hd },
  ];
  const out: Pose[] = [];
  for (let e = 0; e < 4; e++) {
    const a = corners[e];
    const b = corners[(e + 1) % 4];
    const segment = computeLinePoses(a.x, a.z, b.x, b.z);
    const start = e === 0 ? 0 : 1;
    for (let i = start; i < segment.length; i++) {
      out.push(segment[i]);
    }
  }
  return out;
}

/** Outline polyline for circle draw previews. */
export function sampleCirclePath(
  cx: number,
  cz: number,
  radius: number,
  steps = 64,
): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    pts.push({
      x: cx + radius * Math.cos(theta),
      z: cz + radius * Math.sin(theta),
    });
  }
  return pts;
}

/** Outline polyline for rectangle draw previews. */
export function sampleRectanglePath(x1: number, z1: number, x2: number, z2: number): Pt[] {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minZ = Math.min(z1, z2);
  const maxZ = Math.max(z1, z2);
  return [
    { x: minX, z: minZ },
    { x: maxX, z: minZ },
    { x: maxX, z: maxZ },
    { x: minX, z: maxZ },
    { x: minX, z: minZ },
  ];
}

function catmullRom(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    z:
      0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * t +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  };
}
