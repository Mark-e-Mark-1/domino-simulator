import { DOMINO, rotYFromDirection } from '../types/layout';
import crazy2Data from './data/crazy2.json';

export interface SampleLayout {
  name: string;
  description: string;
  dominos: Array<{ x: number; z: number; rotY: number }>;
  triggerIndex?: number;
  pushSign?: 1 | -1;
}

type Pt = { x: number; z: number };

/** Place records along a polyline of dense points at chain spacing. */
function alongPath(points: Pt[]): Array<{ x: number; z: number; rotY: number }> {
  const out: Array<{ x: number; z: number; rotY: number }> = [];
  let acc = DOMINO.spacing; // place at the very start
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen === 0) continue;
    acc += segLen;
    while (acc >= DOMINO.spacing) {
      acc -= DOMINO.spacing;
      const t = 1 - acc / segLen;
      out.push({
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        rotY: rotYFromDirection(b.x - a.x, b.z - a.z),
      });
    }
  }
  return out;
}

function sampleFn(fn: (t: number) => Pt, steps: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    pts.push(fn(i / steps));
  }
  return pts;
}

function straightLine(): SampleLayout {
  return {
    name: 'Straight Line',
    description: '40 dominos in a classic row',
    dominos: alongPath([
      { x: -0.55, z: 0 },
      { x: 0.55, z: 0 },
    ]),
  };
}

function sCurve(): SampleLayout {
  const pts = sampleFn(
    (t) => ({
      x: -0.6 + 1.2 * t,
      z: 0.3 * Math.sin(t * Math.PI * 2),
    }),
    240,
  );
  return {
    name: 'S-Curve',
    description: 'A smooth serpentine path',
    dominos: alongPath(pts),
  };
}

function spiral(): SampleLayout {
  const turns = 2.5;
  const pts = sampleFn((t) => {
    const angle = t * turns * Math.PI * 2;
    const radius = 0.12 + t * 0.5;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  }, 600);
  // Reverse so the chain starts at the outside and spirals inward
  pts.reverse();
  return {
    name: 'Spiral',
    description: 'Starts outside, spirals inward — great from overhead',
    dominos: alongPath(pts),
  };
}

function zigzag(): SampleLayout {
  const pts: Pt[] = [];
  const legs = 5;
  for (let i = 0; i <= legs; i++) {
    pts.push({
      x: -0.5 + (i / legs) * 1.0,
      z: i % 2 === 0 ? -0.25 : 0.25,
    });
  }
  // Round the corners slightly by densifying with a simple chaikin pass
  const rounded = chaikin(chaikin(pts));
  return {
    name: 'Zigzag',
    description: 'Sharp switchbacks with rounded corners',
    dominos: alongPath(rounded),
  };
}

function cross(): SampleLayout {
  const horizontal = alongPath([
    { x: -0.55, z: 0 },
    { x: 0.55, z: 0 },
  ]);
  const vertical = alongPath([
    { x: 0, z: -0.55 },
    { x: 0, z: 0.55 },
  ]);
  // Skip vertical pieces that sit on top of the horizontal line
  const minDist = DOMINO.spacing * 0.75;
  const filtered = vertical.filter((v) =>
    horizontal.every((h) => Math.hypot(h.x - v.x, h.z - v.z) >= minDist),
  );
  return {
    name: 'Cross',
    description: 'Two lines meet — the cascade splits both ways',
    dominos: [...horizontal, ...filtered],
  };
}

function chaikin(points: Pt[]): Pt[] {
  if (points.length < 3) return points;
  const out: Pt[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    out.push(
      { x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 },
      { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 },
    );
  }
  out.push(points[points.length - 1]);
  return out;
}

function crazy2(): SampleLayout {
  return {
    name: 'Crazy 2',
    description: 'Dense freeform cascade — 772 pieces',
    dominos: crazy2Data.dominos,
    triggerIndex: crazy2Data.triggerIndex,
    pushSign: crazy2Data.pushSign === -1 ? -1 : 1,
  };
}

export const SAMPLE_LAYOUTS: SampleLayout[] = [
  straightLine(),
  sCurve(),
  spiral(),
  zigzag(),
  cross(),
  crazy2(),
];
