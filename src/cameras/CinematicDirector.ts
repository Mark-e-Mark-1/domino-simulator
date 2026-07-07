import * as THREE from 'three';
import type { WaveState } from './WaveTracker';

export type ShotName =
  | 'wide'
  | 'hero'
  | 'tracking'
  | 'closeup'
  | 'overhead'
  | 'macro';

export const SHOT_NAMES: ShotName[] = [
  'wide',
  'hero',
  'tracking',
  'closeup',
  'overhead',
  'macro',
];

export const SHOT_LABELS: Record<ShotName, string> = {
  wide: 'Wide',
  hero: 'Low Hero',
  tracking: 'Tracking',
  closeup: 'Close-Up',
  overhead: 'Overhead',
  macro: 'Macro',
};

interface ShotTarget {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

/** Sequence the auto-director cycles through while the wave is moving. */
const AUTO_SEQUENCE: ShotName[] = [
  'wide',
  'tracking',
  'closeup',
  'hero',
  'tracking',
  'overhead',
  'closeup',
];

const MIN_SHOT_SECONDS = 2.0;

/**
 * Drives the camera during playback: computes dramatic shot positions
 * relative to the wave front and eases the camera toward them.
 */
export class CinematicDirector {
  private currentShot: ShotName = 'wide';
  private shotTime = 0;
  private sequenceIndex = 0;
  private smoothedLook = new THREE.Vector3();
  private layoutCenter = new THREE.Vector3();
  private layoutRadius = 0.5;
  auto = true;

  begin(
    camera: THREE.PerspectiveCamera,
    center: { x: number; z: number },
    radius: number,
  ): void {
    this.layoutCenter.set(center.x, 0, center.z);
    this.layoutRadius = Math.max(0.3, radius);
    this.currentShot = 'wide';
    this.sequenceIndex = 0;
    this.shotTime = 0;
    this.auto = true;
    this.smoothedLook.copy(this.layoutCenter);
    // Start from the wide position immediately (hard cut into the show)
    const t = this.shotTarget('wide', null);
    camera.position.copy(t.position);
    camera.lookAt(t.lookAt);
  }

  setShot(shot: ShotName): void {
    this.currentShot = shot;
    this.shotTime = 0;
    this.auto = false;
  }

  get shot(): ShotName {
    return this.currentShot;
  }

  update(dt: number, camera: THREE.PerspectiveCamera, wave: WaveState): void {
    this.shotTime += dt;

    if (this.auto && this.shotTime > MIN_SHOT_SECONDS && wave.active) {
      this.sequenceIndex = (this.sequenceIndex + 1) % AUTO_SEQUENCE.length;
      this.currentShot = AUTO_SEQUENCE[this.sequenceIndex];
      this.shotTime = 0;
    }

    // When the chain dies down, settle on a wide view
    if (this.auto && !wave.active && this.shotTime > 1.0) {
      this.currentShot = 'wide';
    }

    const target = this.shotTarget(this.currentShot, wave);

    // Ease position and look-at; faster easing for close shots that must track
    const isTrackingShot =
      this.currentShot === 'tracking' ||
      this.currentShot === 'closeup' ||
      this.currentShot === 'macro';
    const posK = isTrackingShot ? 5.5 : 2.5;
    const lookK = 7;

    const posAlpha = 1 - Math.exp(-posK * dt);
    const lookAlpha = 1 - Math.exp(-lookK * dt);

    camera.position.lerp(target.position, posAlpha);
    this.smoothedLook.lerp(target.lookAt, lookAlpha);
    camera.lookAt(this.smoothedLook);
  }

  private shotTarget(shot: ShotName, wave: WaveState | null): ShotTarget {
    const c = this.layoutCenter;
    const r = this.layoutRadius;

    const wx = wave ? wave.x : c.x;
    const wz = wave ? wave.z : c.z;
    const dx = wave ? wave.dirX : 1;
    const dz = wave ? wave.dirZ : 0;
    // Right-hand perpendicular of travel direction
    const rx = -dz;
    const rz = dx;

    switch (shot) {
      case 'wide':
        return {
          position: new THREE.Vector3(c.x + r * 1.6, r * 1.4, c.z + r * 1.8),
          lookAt: new THREE.Vector3(c.x, 0.02, c.z),
        };
      case 'overhead':
        return {
          position: new THREE.Vector3(c.x + 0.001, r * 2.6, c.z),
          lookAt: new THREE.Vector3(c.x, 0, c.z),
        };
      case 'hero':
        // Near the floor, ahead of the wave, looking back into the falling pieces
        return {
          position: new THREE.Vector3(wx + dx * 0.28, 0.025, wz + dz * 0.28),
          lookAt: new THREE.Vector3(wx, 0.03, wz),
        };
      case 'tracking':
        // Rides alongside the wave
        return {
          position: new THREE.Vector3(
            wx - dx * 0.12 + rx * 0.22,
            0.14,
            wz - dz * 0.12 + rz * 0.22,
          ),
          lookAt: new THREE.Vector3(wx + dx * 0.12, 0.02, wz + dz * 0.12),
        };
      case 'closeup':
        // Just ahead and to the side of the impact point
        return {
          position: new THREE.Vector3(
            wx + dx * 0.1 + rx * 0.09,
            0.07,
            wz + dz * 0.1 + rz * 0.09,
          ),
          lookAt: new THREE.Vector3(wx + dx * 0.05, 0.025, wz + dz * 0.05),
        };
      case 'macro':
        // Extreme close, low, tight on the contact point
        return {
          position: new THREE.Vector3(
            wx + dx * 0.06 + rx * 0.045,
            0.035,
            wz + dz * 0.06 + rz * 0.045,
          ),
          lookAt: new THREE.Vector3(wx + dx * 0.03, 0.02, wz + dz * 0.03),
        };
    }
  }
}
