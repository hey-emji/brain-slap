import * as THREE from 'three';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import type { ReactionType } from './voiceEngine';

// ======================================================
// 1. GENSHIN-STYLE SMOOTH DAMPING UTILITIES
// ======================================================

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export function dampVec3(current: THREE.Vector3, target: THREE.Vector3, lambda: number, dt: number): THREE.Vector3 {
  const f = 1 - Math.exp(-lambda * dt);
  current.lerp(target, f);
  return current;
}

// ======================================================
// 2. SMOOTH FACIAL EXPRESSION BLENDER (NO SNAPPING!)
// ======================================================

const EXP_KEYS = ['angry', 'happy', 'sad', 'surprised', 'relaxed', 'blink', 'aa', 'oh'] as const;
export type ExpressionKey = (typeof EXP_KEYS)[number];
export type ExpressionMap = Partial<Record<ExpressionKey, number>>;

export class VrmExpressionBlender {
  private readonly current: Record<ExpressionKey, number> = {
    angry: 0, happy: 0, sad: 0, surprised: 0, relaxed: 0, blink: 0, aa: 0, oh: 0,
  };
  private readonly target: Record<ExpressionKey, number> = {
    angry: 0, happy: 0, sad: 0, surprised: 0, relaxed: 0, blink: 0, aa: 0, oh: 0,
  };

  public setTarget(values: ExpressionMap): void {
    for (const k of EXP_KEYS) {
      this.target[k] = values[k] ?? 0;
    }
  }

  public update(vrm: VRM, dt: number, speed = 14): void {
    const em = vrm.expressionManager;
    if (!em) return;
    for (const k of EXP_KEYS) {
      const rate = k === 'blink' ? 28 : speed;
      this.current[k] = damp(this.current[k], this.target[k], rate, dt);
      try {
        em.setValue(k, this.current[k]);
      } catch {
        // Optional blendshape not present on every VRM
      }
    }
  }
}

// ======================================================
// 3. GENSHIN-GRADE DYNAMIC HAIR & CLOTH SPRING PHYSICS
// ======================================================

interface JointBaseline {
  joint: {
    settings: {
      gravityDir: THREE.Vector3;
      gravityPower: number;
      stiffness: number;
      dragForce: number;
    };
  };
  baseDir: THREE.Vector3;
  basePower: number;
  baseStiffness: number;
  baseDrag: number;
  phaseOffset: number;
}

/**
 * Drives VRM SpringBones (hair bangs, ponytails, jacket hems, ribbons, skirts) with:
 * 1) Subtle living stadium air currents during idle so hair & cloth gently breathe and sway
 * 2) Reactive directional wind & G-force impulses during slap windups, 360° spins, impacts & KOs!
 */
export class VrmSpringPhysicsDriver {
  private readonly joints: JointBaseline[] = [];
  private readonly impulse = new THREE.Vector3();
  private clock = 0;

  constructor(vrm: VRM, phaseSeed = 0) {
    const mgr = vrm.springBoneManager;
    if (!mgr) return;
    let idx = 0;
    for (const joint of mgr.joints) {
      const s = joint.settings as unknown as JointBaseline['joint']['settings'];
      if (!s || !s.gravityDir) continue;
      // Slightly loosen overly stiff default spring joints so hair & clothes visibly flow like Genshin!
      const tunedStiffness = Math.max(0.22, s.stiffness * 0.72);
      const tunedDrag = Math.max(0.18, Math.min(0.42, s.dragForce * 0.8));
      s.stiffness = tunedStiffness;
      s.dragForce = tunedDrag;

      this.joints.push({
        joint: { settings: s },
        baseDir: s.gravityDir.clone(),
        basePower: Math.max(0.35, s.gravityPower),
        baseStiffness: tunedStiffness,
        baseDrag: tunedDrag,
        phaseOffset: phaseSeed + idx * 0.43,
      });
      idx += 1;
    }
  }

  /** Fires a directional physics gust onto hair & clothing (world-space direction & intensity) */
  public addImpulse(x: number, y: number, z: number): void {
    this.impulse.x = THREE.MathUtils.clamp(this.impulse.x + x, -6, 6);
    this.impulse.y = THREE.MathUtils.clamp(this.impulse.y + y, -4, 5);
    this.impulse.z = THREE.MathUtils.clamp(this.impulse.z + z, -6, 6);
  }

  public update(dt: number, ambientWind = 1.0): void {
    this.clock += dt;
    // Decay dynamic impulse smoothly
    const decay = Math.exp(-5.2 * dt);
    this.impulse.multiplyScalar(decay);

    const tmpDir = new THREE.Vector3();
    for (const item of this.joints) {
      // Gentle living stadium breeze (multi-harmonic so strands flow organically, never rigidly!)
      const p = this.clock * 2.1 + item.phaseOffset;
      const breezeX = (Math.sin(p) * 0.24 + Math.sin(p * 2.3) * 0.1) * ambientWind;
      const breezeZ = (Math.cos(p * 0.85) * 0.18 + Math.sin(p * 1.7) * 0.08) * ambientWind;
      const breezeY = Math.sin(p * 1.4) * 0.06 * ambientWind;

      tmpDir
        .copy(item.baseDir)
        .multiplyScalar(item.basePower)
        .add(new THREE.Vector3(breezeX + this.impulse.x, breezeY + this.impulse.y, breezeZ + this.impulse.z));

      const mag = tmpDir.length();
      if (mag > 0.001) {
        item.joint.settings.gravityDir.copy(tmpDir).divideScalar(mag);
        item.joint.settings.gravityPower = Math.min(4.8, mag);
      }
    }
  }
}

// ======================================================
// 4. OPEN-HAND SLAP PALM & 5 SLAP VARIATION OVERLAYS
//    (100% OPEN-HAND SLAPPING — ZERO PUNCHING!)
// ======================================================

const RIGHT_FINGERS: VRMHumanBoneName[] = [
  'rightThumbMetacarpal', 'rightThumbProximal', 'rightThumbDistal',
  'rightIndexProximal', 'rightIndexIntermediate', 'rightIndexDistal',
  'rightMiddleProximal', 'rightMiddleIntermediate', 'rightMiddleDistal',
  'rightRingProximal', 'rightRingIntermediate', 'rightRingDistal',
  'rightLittleProximal', 'rightLittleIntermediate', 'rightLittleDistal',
];

const LEFT_FINGERS: VRMHumanBoneName[] = [
  'leftThumbMetacarpal', 'leftThumbProximal', 'leftThumbDistal',
  'leftIndexProximal', 'leftIndexIntermediate', 'leftIndexDistal',
  'leftMiddleProximal', 'leftMiddleIntermediate', 'leftMiddleDistal',
  'leftRingProximal', 'leftRingIntermediate', 'leftRingDistal',
  'leftLittleProximal', 'leftLittleIntermediate', 'leftLittleDistal',
];

const _qId = new THREE.Quaternion();
const _qTmp = new THREE.Quaternion();
const _eTmp = new THREE.Euler();

/**
 * Smoothly opens all 5 fingers into a flat, fanned slapping palm (never a closed punch fist!).
 * Call AFTER mixer.update(dt) and BEFORE vrm.update(dt).
 */
export function applyOpenPalmHand(vrm: VRM, side: 'right' | 'left' | 'both', weight = 1): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0.001) return;

  const openList = (bones: VRMHumanBoneName[], isRight: boolean) => {
    const s = isRight ? 1 : -1;
    for (const name of bones) {
      const node = vrm.humanoid.getNormalizedBoneNode(name);
      if (!node) continue;
      // Flat open hand with very slight natural finger spread
      if (name.includes('ThumbMetacarpal')) {
        _eTmp.set(0.08, -0.22 * s, 0.25 * s);
        _qTmp.setFromEuler(_eTmp);
      } else if (name.includes('IndexProximal')) {
        _eTmp.set(0, 0.08 * s, 0);
        _qTmp.setFromEuler(_eTmp);
      } else if (name.includes('LittleProximal')) {
        _eTmp.set(0, -0.1 * s, 0);
        _qTmp.setFromEuler(_eTmp);
      } else {
        _qTmp.copy(_qId);
      }
      node.quaternion.slerp(_qTmp, w);
    }
  };

  if (side === 'right' || side === 'both') openList(RIGHT_FINGERS, true);
  if (side === 'left' || side === 'both') openList(LEFT_FINGERS, false);
}

function blendBoneEuler(
  vrm: VRM,
  bone: VRMHumanBoneName,
  rx: number,
  ry: number,
  rz: number,
  weight: number
): void {
  const node = vrm.humanoid.getNormalizedBoneNode(bone);
  if (!node || weight <= 0.001) return;
  _eTmp.set(rx, ry, rz, 'XYZ');
  _qTmp.setFromEuler(_eTmp);
  node.quaternion.slerp(_qTmp, THREE.MathUtils.clamp(weight, 0, 1));
}

export type SlapStyle =
  | 'flick'       // COMMON: Cheeky quick open-hand flick
  | 'forehand'    // UNCOMMON: Classic pro-league wide forehand open-palm slap
  | 'backhand'    // RARE: Whipping reverse backhand slap
  | 'tornado'     // EPIC: 360° Spinning tornado open-palm slap
  | 'windmill'    // MYTHIC / Solar Palm: Huge coiled windmill power-slap
  | 'flurry_r'    // Tekken 100-Palm Rush right-hand slap
  | 'flurry_l'    // Tekken 100-Palm Rush left-hand slap
  | 'rising';     // Tekken Skybreaker Impact low-to-sky rising uppercut open-palm slap!

function smoothBell(x: number): number {
  const c = THREE.MathUtils.clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Applies a silky, high-impact open-hand slap pose overlay onto the upper body & arms
 * while preserving the grounded mocap legs/hips weight below!
 *
 * phase01: 0.0 -> 0.50 = dramatic wind-up coil; 0.50 -> 0.72 = lightning open-palm whip to contact;
 *          0.72 -> 1.00 = powerful follow-through!
 */
export function applyOpenHandSlapOverlay(
  vrm: VRM,
  style: SlapStyle,
  phase01: number,
  weight: number
): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0.001) return;

  const p = THREE.MathUtils.clamp(phase01, 0, 1);
  // Keyframe curve: wind (0 -> 0.48), strike whip (0.48 -> 0.70), follow-through hold (0.70 -> 1.0)
  const strikeK = p < 0.48 ? 0 : smoothBell((p - 0.48) / 0.22);
  const windK = p < 0.48 ? smoothBell(p / 0.48) : 1 - strikeK;

  if (style === 'flick') {
    // Cheeky casual wrist flick: arm raised casually, wrist snaps across cheek!
    const torsoY = THREE.MathUtils.lerp(-0.18 * windK, 0.24, strikeK);
    blendBoneEuler(vrm, 'spine', 0.05, torsoY * 0.5, 0, w * 0.7);
    blendBoneEuler(vrm, 'chest', 0.04, torsoY, 0, w * 0.75);
    blendBoneEuler(vrm, 'head', -0.02, -torsoY * 0.65, 0.08 * windK, w * 0.65);

    blendBoneEuler(
      vrm,
      'rightUpperArm',
      THREE.MathUtils.lerp(0.12, -0.08, strikeK),
      THREE.MathUtils.lerp(-0.22, 1.18, strikeK),
      THREE.MathUtils.lerp(-0.42, -0.22, strikeK),
      w
    );
    blendBoneEuler(
      vrm,
      'rightLowerArm',
      0.08,
      THREE.MathUtils.lerp(0.85, 0.12, strikeK),
      0,
      w
    );
    // Open palm faces target + snappy wrist flick!
    blendBoneEuler(vrm, 'rightHand', 0.28, THREE.MathUtils.lerp(-0.35, 0.48, strikeK), 0.22, w);
    applyOpenPalmHand(vrm, 'right', w);
    return;
  }

  if (style === 'forehand') {
    // Crisp Championship Forehand Open-Palm Slap: clean wide coil back -> sweeping arc across!
    const torsoY = THREE.MathUtils.lerp(-0.48 * windK, 0.52, strikeK);
    blendBoneEuler(vrm, 'spine', 0.06 + strikeK * 0.08, torsoY * 0.55, 0, w * 0.82);
    blendBoneEuler(vrm, 'chest', 0.05 + strikeK * 0.06, torsoY, 0, w * 0.88);
    blendBoneEuler(vrm, 'head', -0.05, -torsoY * 0.78, 0, w * 0.75);

    // Left arm balances forward then pulls back on impact
    blendBoneEuler(vrm, 'leftUpperArm', 0.16, THREE.MathUtils.lerp(-0.85, 0.45, strikeK), 0.78, w * 0.8);
    blendBoneEuler(vrm, 'leftLowerArm', 0.1, -0.82, 0, w * 0.75);

    // Right slapping arm swings wide horizontally at cheek height!
    blendBoneEuler(
      vrm,
      'rightUpperArm',
      THREE.MathUtils.lerp(0.08, -0.14, strikeK),
      THREE.MathUtils.lerp(-0.82, 1.48, strikeK),
      THREE.MathUtils.lerp(-0.22, -0.16, strikeK),
      w
    );
    blendBoneEuler(vrm, 'rightLowerArm', 0.05, THREE.MathUtils.lerp(0.32, 0.08, strikeK), 0, w);
    // Rotate forearm/hand so broad open palm faces forward into the cheek!
    blendBoneEuler(vrm, 'rightHand', 0.35, 0.2, 0.3, w);
    applyOpenPalmHand(vrm, 'right', w);
    return;
  }

  if (style === 'backhand') {
    // Whipping Reverse Backhand Slap: right arm folds across left shoulder -> whips outward!
    const torsoY = THREE.MathUtils.lerp(0.58 * windK, -0.45, strikeK);
    blendBoneEuler(vrm, 'spine', 0.06, torsoY * 0.5, 0, w * 0.85);
    blendBoneEuler(vrm, 'chest', 0.05, torsoY, 0, w * 0.9);
    blendBoneEuler(vrm, 'head', -0.04, -torsoY * 0.75, -0.08 * strikeK, w * 0.75);

    // Left arm drops out of the way
    blendBoneEuler(vrm, 'leftUpperArm', 0.2, 0.32, 1.12, w * 0.75);
    blendBoneEuler(vrm, 'leftLowerArm', 0.1, -0.65, 0, w * 0.75);

    // Right arm crosses IN FRONT of chest (y = +1.35) then whips OUTSIDE (y = -0.75) with back of flat palm!
    blendBoneEuler(
      vrm,
      'rightUpperArm',
      THREE.MathUtils.lerp(0.18, -0.1, strikeK),
      THREE.MathUtils.lerp(1.38, -0.78, strikeK),
      THREE.MathUtils.lerp(-0.35, -0.14, strikeK),
      w
    );
    blendBoneEuler(
      vrm,
      'rightLowerArm',
      0.06,
      THREE.MathUtils.lerp(1.15, 0.05, strikeK),
      0,
      w
    );
    blendBoneEuler(vrm, 'rightHand', -0.42, -0.25, -0.28, w);
    applyOpenPalmHand(vrm, 'right', w);
    return;
  }

  if (style === 'tornado') {
    // 360° Spinning Tornado Open-Palm Slap: full athletic extension during spin -> monster wide sweep!
    const torsoY = THREE.MathUtils.lerp(-0.35, 0.58, strikeK);
    blendBoneEuler(vrm, 'spine', 0.1, torsoY * 0.55, 0.06, w * 0.88);
    blendBoneEuler(vrm, 'chest', 0.08, torsoY, 0.05, w * 0.92);
    blendBoneEuler(vrm, 'head', -0.06, -torsoY * 0.68, 0, w * 0.78);

    // Left arm tucked tight for faster spin angular momentum, then flares out
    blendBoneEuler(vrm, 'leftUpperArm', 0.12, THREE.MathUtils.lerp(-0.9, 0.6, strikeK), 0.72, w * 0.85);
    blendBoneEuler(vrm, 'leftLowerArm', 0.1, -1.1, 0, w * 0.85);

    // Right arm extended wide like a tornado blade!
    blendBoneEuler(
      vrm,
      'rightUpperArm',
      THREE.MathUtils.lerp(0.04, -0.16, strikeK),
      THREE.MathUtils.lerp(-0.95, 1.52, strikeK),
      THREE.MathUtils.lerp(-0.12, -0.14, strikeK),
      w
    );
    blendBoneEuler(vrm, 'rightLowerArm', 0.02, THREE.MathUtils.lerp(0.18, 0.05, strikeK), 0, w);
    blendBoneEuler(vrm, 'rightHand', 0.4, 0.15, 0.35, w);
    applyOpenPalmHand(vrm, 'right', w);
    return;
  }

  if (style === 'windmill') {
    // Power-Slap Windmill Haymaker (MYTHIC / Solar Palm Overdrive): huge deep back-coil -> solar slam!
    const torsoY = THREE.MathUtils.lerp(-0.72 * windK, 0.68, strikeK);
    blendBoneEuler(vrm, 'spine', THREE.MathUtils.lerp(-0.08, 0.18, strikeK), torsoY * 0.58, 0, w * 0.92);
    blendBoneEuler(vrm, 'chest', THREE.MathUtils.lerp(-0.06, 0.16, strikeK), torsoY, 0, w * 0.95);
    blendBoneEuler(vrm, 'head', -0.08, -torsoY * 0.82, 0, w * 0.82);

    blendBoneEuler(vrm, 'leftUpperArm', 0.08, THREE.MathUtils.lerp(-1.18, 0.72, strikeK), 0.58, w * 0.88);
    blendBoneEuler(vrm, 'leftLowerArm', 0.08, -0.68, 0, w * 0.85);

    // Dramatic windmill overhead-to-horizontal open-palm arc!
    const windmillArcZ = p < 0.48
      ? THREE.MathUtils.lerp(-0.45, 0.25, windK) // Raises slapping palm sky-high during charge!
      : THREE.MathUtils.lerp(0.25, -0.18, strikeK); // Crashes horizontally across cheek!
    blendBoneEuler(
      vrm,
      'rightUpperArm',
      THREE.MathUtils.lerp(0.14, -0.18, strikeK),
      THREE.MathUtils.lerp(-1.05, 1.56, strikeK),
      windmillArcZ,
      w
    );
    blendBoneEuler(vrm, 'rightLowerArm', 0.04, THREE.MathUtils.lerp(0.26, 0.06, strikeK), 0, w);
    blendBoneEuler(vrm, 'rightHand', 0.42, 0.22, 0.36, w);
    applyOpenPalmHand(vrm, 'right', w);
    return;
  }

  if (style === 'flurry_r' || style === 'flurry_l') {
    // Alternating hyper-speed left/right open-palm slaps!
    const isRight = style === 'flurry_r';
    const s = isRight ? 1 : -1;
    const swing = smoothBell(p);
    const torsoY = THREE.MathUtils.lerp(-0.38 * s, 0.45 * s, swing);

    blendBoneEuler(vrm, 'spine', 0.1, torsoY * 0.5, 0, w * 0.85);
    blendBoneEuler(vrm, 'chest', 0.08, torsoY, 0, w * 0.9);
    blendBoneEuler(vrm, 'head', -0.05, -torsoY * 0.65, 0, w * 0.75);

    if (isRight) {
      blendBoneEuler(vrm, 'rightUpperArm', -0.1, THREE.MathUtils.lerp(-0.72, 1.42, swing), -0.18, w);
      blendBoneEuler(vrm, 'rightLowerArm', 0.05, THREE.MathUtils.lerp(0.45, 0.1, swing), 0, w);
      blendBoneEuler(vrm, 'rightHand', 0.36, 0.18, 0.28, w);
      blendBoneEuler(vrm, 'leftUpperArm', 0.2, 0.35, 0.92, w * 0.8);
      blendBoneEuler(vrm, 'leftLowerArm', 0.1, -0.95, 0, w * 0.8);
    } else {
      blendBoneEuler(vrm, 'leftUpperArm', -0.1, THREE.MathUtils.lerp(0.72, -1.42, swing), 0.18, w);
      blendBoneEuler(vrm, 'leftLowerArm', 0.05, THREE.MathUtils.lerp(-0.45, -0.1, swing), 0, w);
      blendBoneEuler(vrm, 'leftHand', 0.36, -0.18, -0.28, w);
      blendBoneEuler(vrm, 'rightUpperArm', 0.2, -0.35, -0.92, w * 0.8);
      blendBoneEuler(vrm, 'rightLowerArm', 0.1, 0.95, 0, w * 0.8);
    }
    applyOpenPalmHand(vrm, 'both', w);
    return;
  }

  // 'rising': Skybreaker Impact low-to-sky rising open-palm uppercut slap!
  const torsoX = THREE.MathUtils.lerp(0.28 * windK, -0.24, strikeK);
  const torsoY = THREE.MathUtils.lerp(-0.45 * windK, 0.5, strikeK);
  blendBoneEuler(vrm, 'spine', torsoX * 0.6, torsoY * 0.5, 0, w * 0.9);
  blendBoneEuler(vrm, 'chest', torsoX, torsoY, 0, w * 0.95);
  blendBoneEuler(vrm, 'head', THREE.MathUtils.lerp(0.1, -0.28, strikeK), -torsoY * 0.65, 0, w * 0.8);
  blendBoneEuler(vrm, 'leftUpperArm', 0.2, THREE.MathUtils.lerp(-0.5, 0.65, strikeK), 0.88, w * 0.8);
  blendBoneEuler(
    vrm,
    'rightUpperArm',
    THREE.MathUtils.lerp(0.45, -0.78, strikeK),
    THREE.MathUtils.lerp(-0.45, 0.95, strikeK),
    THREE.MathUtils.lerp(-0.98, 0.72, strikeK), // Sweeps from knee height straight up to the sky!
    w
  );
  blendBoneEuler(vrm, 'rightLowerArm', 0.06, THREE.MathUtils.lerp(0.65, 0.12, strikeK), 0, w);
  blendBoneEuler(vrm, 'rightHand', 0.45, 0.2, 0.35, w);
  applyOpenPalmHand(vrm, 'right', w);
}

// ======================================================
// 5. DISTINCT ENEMY SLAP REACTION OVERLAYS (6 CHOICES!)
// ======================================================

/**
 * Adds unmistakable anime character personality to the slapped defender on top of grounded mocap!
 * `hitFromSign`: +1 if hit came from P1 (-X -> +X), -1 if hit came from P2 (+X -> -X).
 */
export function applyReactionOverlay(
  vrm: VRM,
  reaction: ReactionType,
  phase01: number,
  weight: number
): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0.001) return;
  const p = THREE.MathUtils.clamp(phase01, 0, 1);

  if (reaction === 'brush') {
    // 1. BRUSH IT OFF ("Was that a breeze?"): tiny flinch -> smug head shake + shoulder brush wave!
    const shake = p > 0.22 ? Math.sin((p - 0.22) * Math.PI * 5) * 0.24 * (1 - p * 0.4) : -0.22;
    const wave = p > 0.25 ? Math.sin((p - 0.25) * Math.PI * 4) * 0.26 : 0;
    blendBoneEuler(vrm, 'chest', -0.04, 0.14, 0, w * 0.7);
    blendBoneEuler(vrm, 'head', 0.06, shake, -0.08, w * 0.85);
    blendBoneEuler(vrm, 'rightUpperArm', 0.05, 0.65, -0.68, w * 0.85);
    blendBoneEuler(vrm, 'rightLowerArm', 0.1, 1.12 + wave, 0, w * 0.85);
    blendBoneEuler(vrm, 'rightHand', 0, 0, wave * 1.4, w * 0.85);
    applyOpenPalmHand(vrm, 'right', w);
    return;
  }

  if (reaction === 'taunt') {
    // 2. DEFIANT TAUNT ("Hit harder!"): snaps chin right back forward + cocky "bring it" beckon!
    const snapBack = p < 0.2 ? -0.45 * (1 - p / 0.2) : 0.06;
    const beckon = p > 0.24 ? Math.sin((p - 0.24) * Math.PI * 5) * 0.34 : 0;
    blendBoneEuler(vrm, 'spine', 0.08, -0.15, 0, w * 0.75);
    blendBoneEuler(vrm, 'head', -0.06, snapBack, 0.08, w * 0.9);
    // Left hand on hip, right hand waves "come on!"
    blendBoneEuler(vrm, 'leftUpperArm', 0.16, 0.28, 0.95, w * 0.85);
    blendBoneEuler(vrm, 'leftLowerArm', 0.16, -1.25, 0, w * 0.85);
    blendBoneEuler(vrm, 'rightUpperArm', -0.12, 1.08, -0.44, w * 0.9);
    blendBoneEuler(vrm, 'rightLowerArm', 0.06, 0.85 + beckon, 0, w * 0.9);
    blendBoneEuler(vrm, 'rightHand', 0, 0, beckon * 1.2, w * 0.9);
    applyOpenPalmHand(vrm, 'right', w);
    return;
  }

  if (reaction === 'stung') {
    // 3. STUNG & RUBBING CHEEK ("Ow! Hey!"): head whipped away, raises hand up to hold stinging cheek!
    const holdK = smoothBell(Math.min(1, p / 0.35));
    const rub = Math.sin(p * Math.PI * 6) * 0.08 * holdK;
    blendBoneEuler(vrm, 'chest', -0.1, -0.22 * (1 - p * 0.4), -0.06, w * 0.8);
    blendBoneEuler(vrm, 'head', -0.08, -0.48 * (1 - p * 0.35), -0.18, w * 0.92);
    // Raise right palm gently onto cheek!
    blendBoneEuler(vrm, 'rightUpperArm', -0.35 * holdK, 0.88 * holdK, -0.42 * holdK, w * 0.92);
    blendBoneEuler(vrm, 'rightLowerArm', 0.22 * holdK, 1.72 * holdK + rub, 0, w * 0.95);
    blendBoneEuler(vrm, 'rightHand', 0.15, 0.2, 0.25, w * 0.85);
    applyOpenPalmHand(vrm, 'right', w);
    return;
  }

  if (reaction === 'dizzy') {
    // 4. SPUN DIZZY ("Whoa, spinning!"): wobbling head circles & arms splayed for balance!
    const wobX = Math.sin(p * Math.PI * 5) * 0.22;
    const wobZ = Math.cos(p * Math.PI * 5) * 0.24;
    blendBoneEuler(vrm, 'spine', wobX * 0.45, Math.sin(p * Math.PI * 3) * 0.22, wobZ * 0.55, w * 0.85);
    blendBoneEuler(vrm, 'head', wobX, Math.sin(p * Math.PI * 4) * 0.32, wobZ, w * 0.95);
    blendBoneEuler(vrm, 'leftUpperArm', 0.05, 0.15, 0.42 + wobZ * 0.4, w * 0.85);
    blendBoneEuler(vrm, 'leftLowerArm', 0, -0.35, 0, w * 0.8);
    blendBoneEuler(vrm, 'rightUpperArm', 0.05, -0.15, -0.42 + wobZ * 0.4, w * 0.85);
    blendBoneEuler(vrm, 'rightLowerArm', 0, 0.35, 0, w * 0.8);
    applyOpenPalmHand(vrm, 'both', w * 0.8);
    return;
  }

  if (reaction === 'stagger') {
    // 5. HEAVY STAGGER & PANTING ("No way...!"): violent whiplash -> hunched catching breath!
    const snap = p < 0.3 ? 1 - p / 0.3 : 0;
    const hunch = p >= 0.3 ? smoothBell((p - 0.3) / 0.35) : 0;
    const pant = Math.sin(p * Math.PI * 8) * 0.06 * hunch;
    blendBoneEuler(vrm, 'spine', -0.28 * snap + 0.26 * hunch + pant, -0.35 * snap, -0.1 * snap, w * 0.9);
    blendBoneEuler(vrm, 'chest', -0.25 * snap + 0.2 * hunch + pant, -0.4 * snap, -0.12 * snap, w * 0.9);
    blendBoneEuler(vrm, 'head', -0.32 * snap + 0.22 * hunch, -0.72 * snap, -0.22 * snap, w * 0.95);
    if (hunch > 0.1) {
      blendBoneEuler(vrm, 'leftUpperArm', 0.35, -0.35, 0.92, w * hunch * 0.8);
      blendBoneEuler(vrm, 'rightUpperArm', 0.35, 0.35, -0.92, w * hunch * 0.8);
    }
  }
}

// ======================================================
// 6. 3D CHEEK BRUISE, HANDPRINT, BAND-AID, DIZZY STARS & SWEAT DROPS
// ======================================================

function createSlapMarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Swollen rosy-crimson anime cheek bruise + distinct red handprint fingers!
    const g = ctx.createRadialGradient(64, 68, 8, 64, 66, 54);
    g.addColorStop(0, 'rgba(255, 42, 85, 0.88)');
    g.addColorStop(0.55, 'rgba(244, 63, 94, 0.48)');
    g.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    // Subtle crimson anime handprint stripes across cheek
    ctx.fillStyle = 'rgba(225, 29, 72, 0.72)';
    const fingers = [
      { x: 36, y: 26, w: 11, h: 40, r: -0.22 },
      { x: 52, y: 18, w: 11, h: 46, r: -0.08 },
      { x: 68, y: 20, w: 11, h: 44, r: 0.08 },
      { x: 84, y: 28, w: 10, h: 38, r: 0.22 },
    ];
    for (const f of fingers) {
      ctx.save();
      ctx.translate(f.x, f.y + f.h * 0.5);
      ctx.rotate(f.r);
      ctx.beginPath();
      ctx.roundRect(-f.w * 0.5, -f.h * 0.5, f.w, f.h, 5);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(62, 80, 26, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBandAidTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Purple bruise glow underneath
    const bg = ctx.createRadialGradient(64, 64, 10, 64, 64, 54);
    bg.addColorStop(0, 'rgba(126, 34, 206, 0.55)');
    bg.addColorStop(0.65, 'rgba(225, 29, 72, 0.32)');
    bg.addColorStop(1, 'rgba(126, 34, 206, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 128, 128);

    // Iconic anime criss-cross white/peach cheek Band-Aid!
    const drawStrip = (angle: number) => {
      ctx.save();
      ctx.translate(64, 64);
      ctx.rotate(angle);
      ctx.fillStyle = '#fffbeb';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-42, -13, 84, 26, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(-14, -9, 28, 18);
      ctx.restore();
    };
    drawStrip(Math.PI / 4);
    drawStrip(-Math.PI / 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarShape(): THREE.Shape {
  const shape = new THREE.Shape();
  const pts = 5;
  for (let i = 0; i < pts * 2; i++) {
    const r = i % 2 === 0 ? 0.042 : 0.018;
    const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

/**
 * Attaches persistent 3D cheek damage decals (red slap handprint, criss-cross Band-Aid + bruise),
 * orbiting golden dizzy stars, and anime sweat drops directly to the VRM's 3D head bone!
 */
export class FighterDamageRig {
  private readonly root = new THREE.Group();
  private readonly slapMarkMat: THREE.MeshBasicMaterial;
  private readonly bandAidMat: THREE.MeshBasicMaterial;
  private readonly slapMarkMesh: THREE.Mesh;
  private readonly bandAidMesh: THREE.Mesh;
  private readonly starGroup = new THREE.Group();
  private readonly sweatDrops: Array<{ mesh: THREE.Mesh; phase: number; baseX: number }> = [];
  private clock = 0;

  /**
   * @param vrm The VRM character
   * @param cheekSide +1 places decals on character's left cheek (camera-facing for P1),
   *                  -1 places decals on character's right cheek (camera-facing for P2)
   */
  constructor(vrm: VRM, cheekSide: 1 | -1) {
    const headBone = vrm.humanoid.getRawBoneNode('head');
    const slapTex = createSlapMarkTexture();
    const bandTex = createBandAidTexture();

    this.slapMarkMat = new THREE.MeshBasicMaterial({
      map: slapTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.bandAidMat = new THREE.MeshBasicMaterial({
      map: bandTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
    });

    // In VRM 0.0 raw head bone space (after rotateVRM0), face front is -Z (toward nose)
    // and camera-facing cheek is -cheekSide along local X!
    const localSide = -cheekSide;
    const cheekX = 0.062 * localSide;
    const cheekY = 0.044;
    const cheekZ = -0.084;

    this.slapMarkMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.078, 0.078), this.slapMarkMat);
    this.slapMarkMesh.position.set(cheekX, cheekY, cheekZ);
    this.slapMarkMesh.rotation.y = Math.PI - 0.52 * localSide;
    this.slapMarkMesh.visible = false;
    this.root.add(this.slapMarkMesh);

    this.bandAidMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.068), this.bandAidMat);
    this.bandAidMesh.position.set(cheekX * 1.03, cheekY + 0.008, cheekZ - 0.004);
    this.bandAidMesh.rotation.y = Math.PI - 0.52 * localSide;
    this.bandAidMesh.visible = false;
    this.root.add(this.bandAidMesh);

    // 3 Orbiting Golden Dizzy Stars floating above crown of head!
    const starGeo = new THREE.ShapeGeometry(createStarShape());
    const starMat = new THREE.MeshBasicMaterial({
      color: 0xffe53b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
    });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16);
      this.starGroup.add(star);
    }
    this.starGroup.position.set(0, 0.25, 0);
    this.starGroup.visible = false;
    this.root.add(this.starGroup);

    // 3 Cartoon Blue Sweat Drops popping off the temple on shock/stagger!
    const dropGeo = new THREE.SphereGeometry(0.016, 8, 8);
    const dropMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
    });
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(dropGeo, dropMat);
      mesh.scale.set(0.75, 1.45, 0.75);
      mesh.visible = false;
      this.root.add(mesh);
      this.sweatDrops.push({ mesh, phase: i * 0.33, baseX: (0.11 + i * 0.025) * cheekSide });
    }

    if (headBone) {
      headBone.add(this.root);
    }
  }

  public update(
    dt: number,
    opts: {
      hpRatio: number;
      freshSlapFlash: number; // 0..1 spike right after getting slapped
      dizzy: boolean;
      sweating: boolean;
    }
  ): void {
    this.clock += dt;
    const damageRatio = THREE.MathUtils.clamp(1 - opts.hpRatio, 0, 1);

    // Red swollen cheek mark appears as soon as fighter takes ANY damage, pulsing bright on fresh slap!
    const markAlpha = Math.min(0.95, Math.max(opts.freshSlapFlash * 0.95, damageRatio > 0.06 ? 0.38 + damageRatio * 0.58 : 0));
    this.slapMarkMesh.visible = markAlpha > 0.04;
    this.slapMarkMat.opacity = markAlpha;
    this.slapMarkMesh.scale.setScalar(1 + opts.freshSlapFlash * 0.22);

    // Criss-cross Band-Aid + purple bruise appears once fighter is battered (< 55% HP)!
    const bandAlpha = opts.hpRatio < 0.55 ? THREE.MathUtils.clamp((0.55 - opts.hpRatio) * 3.2, 0, 0.96) : 0;
    this.bandAidMesh.visible = bandAlpha > 0.04;
    this.bandAidMat.opacity = bandAlpha;

    // Orbiting dizzy stars when spun dizzy or critically low HP (< 22%)!
    const showStars = opts.dizzy || (opts.hpRatio > 0 && opts.hpRatio < 0.22);
    this.starGroup.visible = showStars;
    if (showStars) {
      this.starGroup.rotation.y = this.clock * 5.2;
      this.starGroup.position.y = 0.24 + Math.sin(this.clock * 6) * 0.015;
      for (const child of this.starGroup.children) {
        child.rotation.y = -this.starGroup.rotation.y;
        child.rotation.z = this.clock * 4;
      }
    }

    // Popping anime sweat drops when stunned, nervous, or staggered
    for (const d of this.sweatDrops) {
      if (!opts.sweating) {
        d.mesh.visible = false;
        continue;
      }
      const cyc = (this.clock * 2.1 + d.phase) % 1;
      d.mesh.visible = true;
      d.mesh.position.set(
        d.baseX + Math.sin(cyc * Math.PI) * 0.03 * Math.sign(d.baseX),
        0.14 + Math.sin(cyc * Math.PI) * 0.07 - cyc * 0.06,
        0.04
      );
      const sc = Math.sin(cyc * Math.PI);
      d.mesh.scale.set(0.7 * sc, 1.45 * sc, 0.7 * sc);
    }
  }

  public dispose(): void {
    this.slapMarkMat.map?.dispose();
    this.slapMarkMat.dispose();
    this.bandAidMat.map?.dispose();
    this.bandAidMat.dispose();
    this.root.parent?.remove(this.root);
  }
}

// ======================================================
// 7. 3D WIND-ARC SLAP RIBBON & CRIMSON DIMENSION SLASH VFX
// ======================================================

/** Creates a dynamic glowing anime slap-arc crescent mesh (visible during forehand/backhand/tornado swings!) */
export function createSlapArcMesh(colorHex = 0x00e5ff): THREE.Mesh {
  const geo = new THREE.RingGeometry(0.32, 0.56, 28, 1, -Math.PI * 0.35, Math.PI * 0.9);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  return mesh;
}

/** Creates 3 glowing crimson anime dimension slash ribbons for the 'eraser' Tekken K.O. finisher */
export function createDimensionSlashes(): THREE.Group {
  const group = new THREE.Group();
  const angles = [0.38, -0.46, 0.12];
  const yOffsets = [0.22, -0.04, -0.24];
  for (let i = 0; i < 3; i++) {
    const slash = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.075),
      new THREE.MeshBasicMaterial({
        color: i === 1 ? 0xffe53b : 0xff2a55,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    slash.position.set(0, yOffsets[i], 0.15 + i * 0.04);
    slash.rotation.z = angles[i];
    group.add(slash);
  }
  group.visible = false;
  return group;
}
