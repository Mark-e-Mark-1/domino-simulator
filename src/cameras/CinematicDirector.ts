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
  hero: 'Tight Wide',
  tracking: 'Tracking',
  closeup: 'Close-Up',
  overhead: 'Overhead',
  macro: 'Macro',
};

interface ShotTarget {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

/** Auto mode still cycles these two. */
const AUTO_SEQUENCE: ShotName[] = ['wide', 'tracking'];

/** Tour mode only uses cameras 1, 2, and 3. */
const TOUR_SEQUENCE: ShotName[] = ['wide', 'hero', 'tracking'];

const MIN_SHOT_SECONDS = 5.0;
const TOUR_SHOT_SECONDS = 7.0;
/** Soften easing for this long after each Tour cut. */
const TOUR_BLEND_SECONDS = 2.8;

/** Pull framing 50% closer than the layout radius alone. */
const FRAMING_ZOOM = 0.5;

/** Camera 2 = same angle as wide, another 20% tighter on the action. */
const HERO_ZOOM = 0.8;

/** Aim height near mid-domino so tipping pieces read as frame-center. */
const FOCUS_Y = 0.022;

/**
 * Drives the camera during playback: Tour cycles Wide / Tight Wide / Tracking
 * by default; Auto and manual shots are also available.
 */
export class CinematicDirector {
  private currentShot: ShotName = 'wide';
  private shotTime = 0;
  private sequenceIndex = 0;
  private smoothedLook = new THREE.Vector3();
  private smoothedFocus = new THREE.Vector3();
  private layoutCenter = new THREE.Vector3();
  private layoutRadius = 0.5;
  private readonly followPos = new THREE.Vector3();
  private readonly followLook = new THREE.Vector3();
  private readonly tempFocus = new THREE.Vector3();

  /** When false, stay on the selected shot (Manual). */
  auto = false;
  /** Default playback mode — Tour through cameras 1–3. */
  boardOrbit = true;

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
    this.auto = false;
    this.boardOrbit = true;
    this.smoothedLook.set(center.x, 0.02, center.z);
    this.smoothedFocus.set(center.x, FOCUS_Y, center.z);

    const t = this.resolveShotTarget('wide', null);
    camera.position.lerp(t.position, 0.45);
    this.smoothedLook.lerp(t.lookAt, 0.45);
    camera.lookAt(this.smoothedLook);
  }

  setShot(shot: ShotName): void {
    this.currentShot = shot;
    this.shotTime = 0;
    this.auto = false;
    this.boardOrbit = false;
  }

  enableBoardOrbit(): void {
    this.boardOrbit = true;
    this.auto = false;
    this.sequenceIndex = TOUR_SEQUENCE.indexOf(this.currentShot);
    if (this.sequenceIndex < 0) this.sequenceIndex = 0;
    this.currentShot = TOUR_SEQUENCE[this.sequenceIndex];
    this.shotTime = 0;
  }

  get shot(): ShotName {
    return this.currentShot;
  }

  update(dt: number, camera: THREE.PerspectiveCamera, wave: WaveState): void {
    this.shotTime += dt;

    // Keep a shared action focus for hero / tracking framing
    this.tempFocus.set(wave.x, FOCUS_Y, wave.z);
    this.smoothedFocus.lerp(this.tempFocus, 1 - Math.exp(-2.2 * dt));

    if (this.boardOrbit) {
      if (this.shotTime > TOUR_SHOT_SECONDS && wave.active) {
        this.sequenceIndex = (this.sequenceIndex + 1) % TOUR_SEQUENCE.length;
        this.currentShot = TOUR_SEQUENCE[this.sequenceIndex];
        this.shotTime = 0;
      } else if (!wave.active && this.shotTime > 2.5) {
        this.currentShot = 'wide';
        this.sequenceIndex = 0;
      }
      this.applyShot(dt, camera, wave, true);
      return;
    }

    if (this.auto && this.shotTime > MIN_SHOT_SECONDS && wave.active) {
      this.sequenceIndex = (this.sequenceIndex + 1) % AUTO_SEQUENCE.length;
      this.currentShot = AUTO_SEQUENCE[this.sequenceIndex];
      this.shotTime = 0;
    }

    if (this.auto && !wave.active && this.shotTime > 2.0) {
      this.currentShot = 'wide';
    }

    this.applyShot(dt, camera, wave, this.auto);
  }

  /** Ease camera toward the active shot; Tour uses extra-soft blends. */
  private applyShot(
    dt: number,
    camera: THREE.PerspectiveCamera,
    wave: WaveState,
    softTransitions: boolean,
  ): void {
    const target = this.resolveShotTarget(this.currentShot, wave);

    let posK: number;
    let lookK: number;

    if (softTransitions) {
      // Ramp from very slow right after a cut up to a gentle cruise
      const blend = Math.min(1, this.shotTime / TOUR_BLEND_SECONDS);
      const ease = blend * blend * (3 - 2 * blend); // smoothstep
      posK = 0.28 + 0.55 * ease;
      lookK = 0.4 + 0.7 * ease;
    } else if (
      this.currentShot === 'tracking' ||
      this.currentShot === 'closeup' ||
      this.currentShot === 'macro'
    ) {
      posK = 1.6;
      lookK = 2.2;
    } else if (this.currentShot === 'hero') {
      posK = 1.2;
      lookK = 1.6;
    } else {
      posK = 0.7;
      lookK = 0.95;
    }

    const posAlpha = 1 - Math.exp(-posK * dt);
    const lookAlpha = 1 - Math.exp(-lookK * dt);

    camera.position.lerp(target.position, posAlpha);
    this.smoothedLook.lerp(target.lookAt, lookAlpha);
    camera.lookAt(this.smoothedLook);
  }

  private resolveShotTarget(shot: ShotName, wave: WaveState | null): ShotTarget {
    switch (shot) {
      case 'wide':
        return this.wideTarget(1, false);
      case 'hero':
        return this.wideTarget(HERO_ZOOM, true);
      case 'tracking':
      case 'closeup':
        return this.centeredFollowTarget(
          shot,
          wave ?? {
            x: this.layoutCenter.x,
            z: this.layoutCenter.z,
            dirX: 1,
            dirZ: 0,
            active: false,
            fallenCount: 0,
            newlyFallen: [],
          },
        );
      case 'overhead': {
        const c = this.layoutCenter;
        const r = this.layoutRadius * FRAMING_ZOOM;
        this.followPos.set(c.x + 0.001, r * 2.6, c.z);
        this.followLook.set(c.x, 0, c.z);
        return { position: this.followPos, lookAt: this.followLook };
      }
      case 'macro': {
        const wx = wave?.x ?? this.layoutCenter.x;
        const wz = wave?.z ?? this.layoutCenter.z;
        const dx = wave?.dirX ?? 1;
        const dz = wave?.dirZ ?? 0;
        const rx = -dz;
        const rz = dx;
        this.followPos.set(
          wx + dx * 0.06 + rx * 0.045,
          0.035,
          wz + dz * 0.06 + rz * 0.045,
        );
        this.followLook.set(wx, FOCUS_Y, wz);
        return { position: this.followPos, lookAt: this.followLook };
      }
    }
  }

  /**
   * Elevated wide angle. When followAction is set, aim at the cascade focus
   * (camera 2); otherwise frame the whole layout (camera 1).
   */
  private wideTarget(zoom: number, followAction: boolean): ShotTarget {
    const r = this.layoutRadius * FRAMING_ZOOM * zoom;
    if (followAction) {
      const fx = this.smoothedFocus.x;
      const fz = this.smoothedFocus.z;
      this.followLook.set(fx, FOCUS_Y, fz);
      this.followPos.set(fx + r * 1.6, r * 1.4, fz + r * 1.8);
    } else {
      const c = this.layoutCenter;
      this.followLook.set(c.x, 0.02, c.z);
      this.followPos.set(c.x + r * 1.6, r * 1.4, c.z + r * 1.8);
    }
    return { position: this.followPos, lookAt: this.followLook };
  }

  private centeredFollowTarget(shot: ShotName, wave: WaveState): ShotTarget {
    const fx = this.smoothedFocus.x;
    const fy = this.smoothedFocus.y;
    const fz = this.smoothedFocus.z;
    const dx = wave.dirX;
    const dz = wave.dirZ;
    const rx = -dz;
    const rz = dx;

    let ox = 0;
    let oy = 0;
    let oz = 0;

    if (shot === 'tracking') {
      ox = -dx * 0.15 + rx * 0.275;
      oy = 0.145;
      oz = -dz * 0.15 + rz * 0.275;
    } else {
      ox = dx * 0.125 + rx * 0.1125;
      oy = 0.055;
      oz = dz * 0.125 + rz * 0.1125;
    }

    this.followPos.set(fx + ox, fy + oy, fz + oz);
    this.followLook.set(fx, fy, fz);
    return { position: this.followPos, lookAt: this.followLook };
  }
}
