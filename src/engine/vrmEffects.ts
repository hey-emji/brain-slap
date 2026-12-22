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

function smoothBell(x: number): number {
  const c = THREE.MathUtils.clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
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
  phaseOffset: number;
}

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
      // Tuned for natural Genshin-like hair & cloth physics that ALWAYS obey downward gravity!
      s.stiffness = Math.max(0.32, s.stiffness * 0.84);
      s.dragForce = Math.max(0.28, Math.min(0.48, s.dragForce * 0.9));

      this.joints.push({
        joint: { settings: s },
        baseDir: s.gravityDir.clone(),
        basePower: Math.max(0.95, s.gravityPower),
        phaseOffset: phaseSeed + idx * 0.43,
      });
      idx += 1;
    }
  }

  public addImpulse(x: number, y: number, z: number): void {
    this.impulse.x = THREE.MathUtils.clamp(this.impulse.x + x * 0.65, -3.5, 3.5);
    this.impulse.y = THREE.MathUtils.clamp(this.impulse.y + y * 0.25, -2.5, 0.45);
    this.impulse.z = THREE.MathUtils.clamp(this.impulse.z + z * 0.65, -3.5, 3.5);
  }

  public update(dt: number, ambientWind = 1.0): void {
    this.clock += dt;
    const decay = Math.exp(-6.0 * dt);
    this.impulse.multiplyScalar(decay);

    const tmpDir = new THREE.Vector3();
    for (const item of this.joints) {
      const p = this.clock * 1.9 + item.phaseOffset;
      const breezeX = (Math.sin(p) * 0.16 + Math.sin(p * 2.1) * 0.06) * ambientWind;
      const breezeZ = (Math.cos(p * 0.85) * 0.12 + Math.sin(p * 1.5) * 0.05) * ambientWind;

      tmpDir
        .copy(item.baseDir)
        .multiplyScalar(item.basePower)
        .add(new THREE.Vector3(breezeX + this.impulse.x, this.impulse.y, breezeZ + this.impulse.z));

      // Real gravity guard: hair & clothes always hang downward, flowing naturally sideways/back on motion!
      tmpDir.y = Math.min(-0.55, tmpDir.y);

      const mag = tmpDir.length();
      if (mag > 0.001) {
        item.joint.settings.gravityDir.copy(tmpDir).divideScalar(mag);
        item.joint.settings.gravityPower = Math.min(3.2, mag);
      }
    }
  }
}

// ======================================================
// 4. EXACT 2-BONE ANALYTICAL ARM IK (TRUE PHYSICAL CONTACT!)
//    Zero awkward sideways T-pose stretching — natural bent elbows!
// ======================================================

const _vS = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vW = new THREE.Vector3();
const _vU = new THREE.Vector3();
const _vPole = new THREE.Vector3();
const _vESolved = new THREE.Vector3();
const _vWSolved = new THREE.Vector3();
const _vCur = new THREE.Vector3();
const _vTgt = new THREE.Vector3();
const _qParent = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qDeltaW = new THREE.Quaternion();
const _qLocalNew = new THREE.Quaternion();
const _qId = new THREE.Quaternion();
const _qTmp = new THREE.Quaternion();
const _eTmp = new THREE.Euler();

/**
 * Solves exact 2-bone analytical arm Inverse Kinematics (upperArm -> lowerArm -> hand)
 * in world space so the character's open palm reaches ANY exact 3D world point
 * (such as the opponent's actual 3D cheek, their own cheek, or their other hand!)
 * with a natural human elbow bend controlled by `poleTargetWorld`.
 */
export function solveTwoBoneArmIK(
  vrm: VRM,
  side: 'right' | 'left',
  targetWorld: THREE.Vector3,
  poleTargetWorld: THREE.Vector3,
  weight = 1
): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0.001) return;

  const upper = vrm.humanoid.getNormalizedBoneNode(side === 'right' ? 'rightUpperArm' : 'leftUpperArm');
  const lower = vrm.humanoid.getNormalizedBoneNode(side === 'right' ? 'rightLowerArm' : 'leftLowerArm');
  const hand = vrm.humanoid.getNormalizedBoneNode(side === 'right' ? 'rightHand' : 'leftHand');
  if (!upper || !lower || !hand || !upper.parent || !lower.parent) return;

  vrm.scene.updateWorldMatrix(true, true);
  upper.getWorldPosition(_vS);
  lower.getWorldPosition(_vE);
  hand.getWorldPosition(_vW);

  const L1 = _vS.distanceTo(_vE);
  const L2 = _vE.distanceTo(_vW);
  if (L1 < 0.02 || L2 < 0.02) return;

  _vU.subVectors(targetWorld, _vS);
  const rawDist = _vU.length();
  if (rawDist < 0.001) return;
  _vU.divideScalar(rawDist);

  // Clamp within anatomical reach (keep 11% organic elbow bend so arms NEVER lock stiffly like a board!)
  const minD = Math.abs(L1 - L2) + 0.05;
  const maxD = (L1 + L2) * 0.89;
  const d = THREE.MathUtils.clamp(rawDist, minD, maxD);

  // Law of cosines for exact elbow bend angle
  const cosA = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  // Project pole vector perpendicular to shoulder->target axis
  _vPole.subVectors(poleTargetWorld, _vS);
  _vPole.addScaledVector(_vU, -_vPole.dot(_vU));
  if (_vPole.lengthSq() < 1e-5) {
    _vPole.set(0, -1, 0);
    _vPole.addScaledVector(_vU, -_vPole.dot(_vU));
  }
  _vPole.normalize();

  _vESolved.copy(_vS).addScaledVector(_vU, L1 * cosA).addScaledVector(_vPole, L1 * sinA);
  _vWSolved.copy(_vS).addScaledVector(_vU, d);

  // 1. Rotate upperArm so shoulder->elbow aligns with shoulder->E_solved
  _vCur.subVectors(_vE, _vS).normalize();
  _vTgt.subVectors(_vESolved, _vS).normalize();
  _qDeltaW.setFromUnitVectors(_vCur, _vTgt);
  upper.parent.getWorldQuaternion(_qParent);
  _qParentInv.copy(_qParent).invert();
  _qLocalNew.copy(_qParentInv).multiply(_qDeltaW).multiply(_qParent).multiply(upper.quaternion);
  upper.quaternion.slerp(_qLocalNew, w);
  upper.updateWorldMatrix(true, true);

  // 2. Rotate lowerArm so elbow->wrist aligns with elbow->W_solved
  lower.getWorldPosition(_vE);
  hand.getWorldPosition(_vW);
  _vCur.subVectors(_vW, _vE).normalize();
  _vTgt.subVectors(_vWSolved, _vE).normalize();
  _qDeltaW.setFromUnitVectors(_vCur, _vTgt);
  lower.parent.getWorldQuaternion(_qParent);
  _qParentInv.copy(_qParent).invert();
  _qLocalNew.copy(_qParentInv).multiply(_qDeltaW).multiply(_qParent).multiply(lower.quaternion);
  lower.quaternion.slerp(_qLocalNew, w);
  lower.updateWorldMatrix(true, true);
}

/** Helper to read the fighter's world-space Forward, Right, and Up basis vectors (VRM 0.0 faces -Z locally) */
export function getVrmBasis(vrm: VRM): {
  forward: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  chestPos: THREE.Vector3;
  headPos: THREE.Vector3;
} {
  vrm.scene.updateWorldMatrix(true, true);
  const q = new THREE.Quaternion();
  vrm.scene.getWorldQuaternion(q);
  // After VRMUtils.rotateVRM0(vrm), scene local -Z is the character's forward facing direction!
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(forward, up).normalize();

  const chestNode = vrm.humanoid.getRawBoneNode('upperChest') ?? vrm.humanoid.getRawBoneNode('chest') ?? vrm.humanoid.getRawBoneNode('spine');
  const headNode = vrm.humanoid.getRawBoneNode('head');
  const chestPos = new THREE.Vector3();
  const headPos = new THREE.Vector3();
  if (chestNode) chestNode.getWorldPosition(chestPos);
  else chestPos.copy(vrm.scene.position).add(new THREE.Vector3(0, 1.15, 0));
  if (headNode) headNode.getWorldPosition(headPos);
  else headPos.copy(vrm.scene.position).add(new THREE.Vector3(0, 1.45, 0));

  return { forward, right, up, chestPos, headPos };
}

/**
 * Returns the exact world-space 3D position of a fighter's cheek so slapping palms
 * and cheek-holding hands can make genuine millimeter-accurate physical face contact!
 * @param cameraFacingSide +1 for camera-facing cheek on P1, -1 for camera-facing cheek on P2
 */
export function getDefenderCheekWorldPos(vrm: VRM, cameraFacingSide: 1 | -1): THREE.Vector3 {
  const { forward, right, headPos } = getVrmBasis(vrm);
  return headPos
    .clone()
    .addScaledVector(forward, 0.095)
    .addScaledVector(right, -0.062 * cameraFacingSide)
    .add(new THREE.Vector3(0, 0.045, 0));
}

// ======================================================
// 5. OPEN-PALM FINGER CONTROLLER (100% OPEN-HAND SLAPPING!)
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

export function applyOpenPalmHand(vrm: VRM, side: 'right' | 'left' | 'both', weight = 1): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0.001) return;

  const openList = (bones: VRMHumanBoneName[], isRight: boolean) => {
    const s = isRight ? 1 : -1;
    for (const name of bones) {
      const node = vrm.humanoid.getNormalizedBoneNode(name);
      if (!node) continue;
      if (name.includes('ThumbMetacarpal')) {
        _eTmp.set(0.08, -0.2 * s, 0.22 * s);
        _qTmp.setFromEuler(_eTmp);
      } else if (name.includes('IndexProximal')) {
        _eTmp.set(0, 0.06 * s, 0);
        _qTmp.setFromEuler(_eTmp);
      } else if (name.includes('LittleProximal')) {
        _eTmp.set(0, -0.08 * s, 0);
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

function addBoneEulerOffset(
  vrm: VRM,
  bone: VRMHumanBoneName,
  rx: number,
  ry: number,
  rz: number,
  weight: number
): void {
  const node = vrm.humanoid.getNormalizedBoneNode(bone);
  if (!node || weight <= 0.001) return;
  _eTmp.set(rx * weight, ry * weight, rz * weight, 'XYZ');
  _qTmp.setFromEuler(_eTmp);
  node.quaternion.multiply(_qTmp);
}

// ======================================================
// 6. BELIEVABLE HUMAN HAND-PREP RITUALS (IK-DRIVEN!)
//    Rub palms together | Pop knuckles | Massage wrist
// ======================================================

export type HandPrepStyle = 'rub' | 'knuckles' | 'massage';

/**
 * Animates realistic, believable pre-slap hand preparation using exact 2-Bone Arm IK
 * so both hands meet cleanly in front of the chest with elbows relaxed down!
 */
export function applyHandPrepIK(
  vrm: VRM,
  style: HandPrepStyle,
  phase01: number,
  weight: number
): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0.001) return;
  const p = THREE.MathUtils.clamp(phase01, 0, 1);

  // Subtle natural head glance down toward hands + confident shoulder roll
  addBoneEulerOffset(vrm, 'head', 0.18, Math.sin(p * Math.PI * 2) * 0.06, 0, w * 0.8);
  addBoneEulerOffset(vrm, 'spine', 0.06, 0, 0, w * 0.6);

  const { forward, right, up, chestPos } = getVrmBasis(vrm);

  // Natural elbow poles pointing DOWN and slightly OUT/BACK so arms look 100% human!
  const poleR = chestPos.clone().addScaledVector(right, 0.42).addScaledVector(up, -0.42).addScaledVector(forward, -0.14);
  const poleL = chestPos.clone().addScaledVector(right, -0.42).addScaledVector(up, -0.42).addScaledVector(forward, -0.14);

  if (style === 'rub') {
    // 1. RUBBING HANDS TOGETHER BRISKLY (warming up / spreading chalk dust!)
    const rub = Math.sin(p * Math.PI * 10);
    const center = chestPos.clone().addScaledVector(forward, 0.29).addScaledVector(up, -0.05);
    const tgtR = center.clone().addScaledVector(right, 0.025).addScaledVector(forward, rub * 0.032).addScaledVector(up, rub * 0.022);
    const tgtL = center.clone().addScaledVector(right, -0.025).addScaledVector(forward, -rub * 0.032).addScaledVector(up, -rub * 0.022);

    solveTwoBoneArmIK(vrm, 'right', tgtR, poleR, w);
    solveTwoBoneArmIK(vrm, 'left', tgtL, poleL, w);
    applyOpenPalmHand(vrm, 'both', w);
    return;
  }

  if (style === 'knuckles') {
    // 2. INTERLACING FINGERS & POPPING KNUCKLES FORWARD!
    const push = smoothBell(p < 0.35 ? p / 0.35 : p < 0.72 ? 1 : (1 - p) / 0.28);
    const pulse = p > 0.32 && p < 0.72 ? Math.sin((p - 0.32) * Math.PI * 6) * 0.022 : 0;
    const fwdDist = 0.24 + push * 0.19 + pulse;
    const center = chestPos.clone().addScaledVector(forward, fwdDist).addScaledVector(up, -0.04);
    const tgtR = center.clone().addScaledVector(right, 0.035);
    const tgtL = center.clone().addScaledVector(right, -0.035);

    solveTwoBoneArmIK(vrm, 'right', tgtR, poleR, w);
    solveTwoBoneArmIK(vrm, 'left', tgtL, poleL, w);
    return;
  }

  // 3. MASSAGING / SHAKING OUT SLAPPING WRIST & PALM!
  const center = chestPos.clone().addScaledVector(forward, 0.28).addScaledVector(up, -0.06);
  const rubCircle = Math.sin(p * Math.PI * 8) * 0.028;
  if (p < 0.68) {
    // Left hand cradles & massages right wrist/palm!
    const tgtR = center.clone().addScaledVector(right, 0.05);
    const tgtL = center.clone().addScaledVector(right, 0.015).addScaledVector(forward, -0.03 + rubCircle).addScaledVector(up, 0.02);
    solveTwoBoneArmIK(vrm, 'right', tgtR, poleR, w);
    solveTwoBoneArmIK(vrm, 'left', tgtL, poleL, w);
    applyOpenPalmHand(vrm, 'right', w);
  } else {
    // Crisp loose wrist shake-out of the slapping hand!
    const shake = Math.sin((p - 0.68) * Math.PI * 18) * 0.055;
    const tgtR = center.clone().addScaledVector(right, 0.16 + shake).addScaledVector(up, -0.04 + Math.abs(shake) * 0.5);
    solveTwoBoneArmIK(vrm, 'right', tgtR, poleR, w);
    applyOpenPalmHand(vrm, 'right', w);
  }
}

// ======================================================
// 7. TRUE FACE-CONTACT OPEN-PALM SLAP IK SOLVER
//    Hand literally swings smoothly onto the rival's 3D cheek!
// ======================================================

export type SlapStyle =
  | 'flick'       // COMMON: Cheeky quick wrist flick onto cheek
  | 'forehand'    // UNCOMMON: Pro-league wide-arc forehand palm slap
  | 'backhand'    // RARE: Cross-chest whipping reverse backhand slap
  | 'tornado'     // EPIC: 360° spinning open-palm tornado slap
  | 'windmill'    // MYTHIC / Solar Palm: Deep coiled full-weight power slap
  | 'flurry_r'    // Tekken 100-Palm Rush right-hand face slap
  | 'flurry_l'    // Tekken 100-Palm Rush left-hand face slap
  | 'rising';     // Tekken Skybreaker Impact low-to-sky rising uppercut slap!

/** Quadratic Bezier interpolation through exact mid-contact point `B` */
function evalArc3(
  A: THREE.Vector3,
  B: THREE.Vector3,
  C: THREE.Vector3,
  u: number
): THREE.Vector3 {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  if (t <= 0.5) {
    return new THREE.Vector3().lerpVectors(A, B, smoothBell(t * 2));
  }
  return new THREE.Vector3().lerpVectors(B, C, smoothBell((t - 0.5) * 2));
}

/**
 * Drives the attacker's slapping arm via exact 2-Bone Analytical IK so the open palm:
 *   phase 0.00 -> 0.48: coils back naturally with torso rotation (no stiff T-pose!)
 *   phase 0.48 -> 0.66: accelerates cleanly onto `targetCheekWorld` (DIRECT FACE CONTACT at 0.66!)
 *   phase 0.66 -> 1.00: follows through naturally across the body!
 */
export function applyContactSlapIK(
  vrm: VRM,
  style: SlapStyle,
  targetCheekWorld: THREE.Vector3,
  phase01: number,
  weight: number
): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0.001) return;

  const p = THREE.MathUtils.clamp(phase01, 0, 1);
  const windK = p < 0.48 ? smoothBell(p / 0.48) : 1 - smoothBell((p - 0.48) / 0.18);
  const strikeK = p < 0.48 ? 0 : smoothBell((p - 0.48) / 0.18);
  const followK = p < 0.66 ? 0 : smoothBell((p - 0.66) / 0.34);

  const isLeft = style === 'flurry_l';
  const side: 'right' | 'left' = isLeft ? 'left' : 'right';
  const s = isLeft ? -1 : 1;

  // Full-body athletic kinetic chain: hips -> spine -> chest -> clavicle shoulder!
  const coilYaw =
    style === 'backhand'
      ? 0.44
      : style === 'flick'
      ? -0.24
      : style === 'windmill'
      ? -0.66
      : -0.48;
  const followYaw = style === 'backhand' ? -0.48 : style === 'flick' ? 0.26 : 0.54;
  const curTorsoY = THREE.MathUtils.lerp(coilYaw * windK, followYaw, strikeK) * s;

  addBoneEulerOffset(vrm, 'hips', 0.04 * strikeK, curTorsoY * 0.28, 0, w * 0.85);
  addBoneEulerOffset(vrm, 'spine', style === 'rising' ? 0.16 * windK - 0.14 * strikeK : 0.08 * strikeK, curTorsoY * 0.4, 0, w);
  addBoneEulerOffset(vrm, 'chest', style === 'rising' ? 0.12 * windK - 0.12 * strikeK : 0.06 * strikeK, curTorsoY * 0.5, 0, w);
  addBoneEulerOffset(vrm, isLeft ? 'leftShoulder' : 'rightShoulder', 0, curTorsoY * 0.26, 0, w * 0.8);
  // Eyes stay locked onto rival's cheek!
  addBoneEulerOffset(vrm, 'head', -0.04, -curTorsoY * 0.78, 0, w * 0.85);

  const { forward, right, up, chestPos } = getVrmBasis(vrm);

  // Compute exact 3 keyframe 3D waypoints: WINDUP -> EXACT CHEEK CONTACT -> FOLLOW-THROUGH!
  let windPos: THREE.Vector3;
  let followPos: THREE.Vector3;
  const contactPos = targetCheekWorld.clone();

  if (style === 'flick') {
    windPos = chestPos.clone().addScaledVector(right, 0.34).addScaledVector(forward, 0.18).addScaledVector(up, 0.1);
    followPos = contactPos.clone().addScaledVector(right, -0.2).addScaledVector(forward, 0.04);
  } else if (style === 'backhand') {
    // Crosses tucked across left shoulder -> whips outward back-of-palm RIGHT across rival's cheek!
    windPos = chestPos.clone().addScaledVector(right, -0.24).addScaledVector(forward, 0.24).addScaledVector(up, 0.08);
    followPos = contactPos.clone().addScaledVector(right, 0.34).addScaledVector(forward, -0.04).addScaledVector(up, 0.06);
  } else if (style === 'rising') {
    // Low near knee -> uppercut open palm straight UP through rival's cheek into the sky!
    windPos = chestPos.clone().addScaledVector(right, 0.26).addScaledVector(forward, 0.06).addScaledVector(up, -0.38);
    followPos = contactPos.clone().addScaledVector(up, 0.44).addScaledVector(forward, 0.08);
  } else if (style === 'windmill') {
    // Deep dramatic coil back-and-up -> full-body sweeping palm right across cheek!
    windPos = chestPos.clone().addScaledVector(right, 0.44).addScaledVector(forward, -0.18).addScaledVector(up, 0.18);
    followPos = contactPos.clone().addScaledVector(right, -0.34).addScaledVector(forward, -0.04).addScaledVector(up, -0.06);
  } else if (style === 'flurry_r' || style === 'flurry_l') {
    windPos = chestPos.clone().addScaledVector(right, 0.36 * s).addScaledVector(forward, 0.06).addScaledVector(up, 0.1);
    followPos = contactPos.clone().addScaledVector(right, -0.24 * s).addScaledVector(forward, 0.02);
  } else {
    // Classic Forehand & Tornado: coiled athletic stance -> sweeping arc directly across rival's cheek!
    windPos = chestPos.clone().addScaledVector(right, 0.42).addScaledVector(forward, -0.12).addScaledVector(up, 0.06);
    followPos = contactPos.clone().addScaledVector(right, -0.3).addScaledVector(forward, 0.02).addScaledVector(up, -0.04);
  }

  // Smoothly interpolate the 3D hand target along the exact trajectory passing THROUGH contactPos at p = 0.66!
  const handTarget = new THREE.Vector3();
  if (p < 0.48) {
    const startReady = chestPos.clone().addScaledVector(right, 0.22 * s).addScaledVector(forward, 0.14).addScaledVector(up, -0.08);
    handTarget.lerpVectors(startReady, windPos, windK);
  } else if (p < 0.66) {
    // Mid-arc sweeps slightly wide out along the slap curve so the hand visibly arcs into the cheek (never straight-line punch!)
    const u = (p - 0.48) / 0.18;
    const arcMid = new THREE.Vector3()
      .lerpVectors(windPos, contactPos, 0.5)
      .addScaledVector(right, (style === 'backhand' ? -0.14 : 0.16) * s)
      .addScaledVector(forward, 0.06);
    handTarget.copy(evalArc3(windPos, arcMid, contactPos, u));
  } else {
    handTarget.lerpVectors(contactPos, followPos, followK);
  }

  // Natural anatomical elbow pole (downward + slightly outward so arm NEVER locks out sideways!)
  const elbowPole = chestPos
    .clone()
    .addScaledVector(right, (style === 'backhand' ? 0.18 : 0.45) * s)
    .addScaledVector(up, style === 'rising' ? -0.55 : -0.36)
    .addScaledVector(forward, -0.16);

  solveTwoBoneArmIK(vrm, side, handTarget, elbowPole, w);

  // Subtle counterbalance guard for the non-slapping hand (tucked naturally near ribs, NEVER outstretched!)
  const offSide: 'right' | 'left' = isLeft ? 'right' : 'left';
  const offTarget = chestPos
    .clone()
    .addScaledVector(right, -0.22 * s)
    .addScaledVector(forward, 0.16)
    .addScaledVector(up, -0.12);
  const offPole = chestPos
    .clone()
    .addScaledVector(right, -0.4 * s)
    .addScaledVector(up, -0.45)
    .addScaledVector(forward, -0.18);
  solveTwoBoneArmIK(vrm, offSide, offTarget, offPole, w * 0.72);

  // Ensure crisp flat open palm on the slapping hand!
  applyOpenPalmHand(vrm, side, w);
}

// ======================================================
// 8. REALISTIC ENEMY SLAP REACTIONS (IK CHEEK-HOLD, TAUNT, BRUSH, DIZZY!)
// ======================================================

/**
 * Applies natural human reactions on top of grounded mocap using real 2-Bone IK
 * (e.g. literally placing their hand on their stinging cheek!) without stiff outstretched arms.
 */
export function applyReactionIK(
  vrm: VRM,
  reaction: ReactionType,
  cameraFacingSide: 1 | -1,
  phase01: number,
  weight: number
): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0.001) return;
  const p = THREE.MathUtils.clamp(phase01, 0, 1);
  const { forward, right, up, chestPos } = getVrmBasis(vrm);

  const poleR = chestPos.clone().addScaledVector(right, 0.42).addScaledVector(up, -0.45).addScaledVector(forward, -0.16);
  const poleL = chestPos.clone().addScaledVector(right, -0.42).addScaledVector(up, -0.45).addScaledVector(forward, -0.16);

  if (reaction === 'brush') {
    // 1. BRUSH IT OFF: subtle smug head shake + casual shoulder brush-off with right hand!
    const shake = p > 0.18 ? Math.sin((p - 0.18) * Math.PI * 4) * 0.2 * (1 - p * 0.4) : -0.16;
    addBoneEulerOffset(vrm, 'head', 0.04, shake, -0.06, w);
    const brushSweep = Math.sin(p * Math.PI * 5) * 0.055;
    const tgtR = chestPos.clone().addScaledVector(right, -0.1 + brushSweep).addScaledVector(forward, 0.18).addScaledVector(up, 0.06);
    solveTwoBoneArmIK(vrm, 'right', tgtR, poleR, w * 0.88);
    applyOpenPalmHand(vrm, 'right', w);
    return;
  }

  if (reaction === 'taunt') {
    // 2. DEFIANT TAUNT: snaps chin forward fiercely + natural "bring it on" beckon wave!
    const snap = p < 0.18 ? -0.35 * (1 - p / 0.18) : 0.05;
    addBoneEulerOffset(vrm, 'head', -0.06, snap, 0.07, w);
    addBoneEulerOffset(vrm, 'spine', 0.06, -0.12, 0, w * 0.7);
    const wave = Math.sin(p * Math.PI * 6) * 0.06;
    const tgtR = chestPos.clone().addScaledVector(right, 0.18).addScaledVector(forward, 0.34 - wave).addScaledVector(up, 0.12 + wave * 0.5);
    const tgtL = chestPos.clone().addScaledVector(right, -0.22).addScaledVector(forward, 0.02).addScaledVector(up, -0.22); // hand on hip!
    solveTwoBoneArmIK(vrm, 'right', tgtR, poleR, w * 0.9);
    solveTwoBoneArmIK(vrm, 'left', tgtL, poleL, w * 0.85);
    applyOpenPalmHand(vrm, 'right', w);
    return;
  }

  if (reaction === 'stung') {
    // 3. STUNG & HOLDING CHEEK: head turns away from slap, open palm rises right onto stinging cheek!
    const holdK = smoothBell(Math.min(1, p / 0.28));
    addBoneEulerOffset(vrm, 'head', -0.08, -0.42 * (1 - p * 0.3), -0.16, w);
    addBoneEulerOffset(vrm, 'chest', -0.06, -0.18 * (1 - p * 0.35), 0, w * 0.8);
    const cheek = getDefenderCheekWorldPos(vrm, cameraFacingSide);
    const rub = Math.sin(p * Math.PI * 6) * 0.015;
    const palmOnCheek = cheek.clone().add(new THREE.Vector3(0, rub - 0.02, 0)).addScaledVector(forward, 0.025);
    const handSide: 'right' | 'left' = cameraFacingSide === 1 ? 'left' : 'right';
    solveTwoBoneArmIK(vrm, handSide, palmOnCheek, handSide === 'right' ? poleR : poleL, w * holdK);
    applyOpenPalmHand(vrm, handSide, w * holdK);
    return;
  }

  if (reaction === 'dizzy') {
    // 4. SPUN DIZZY: wobbling head + hand gently up to forehead!
    const wobX = Math.sin(p * Math.PI * 5) * 0.18;
    const wobZ = Math.cos(p * Math.PI * 5) * 0.2;
    addBoneEulerOffset(vrm, 'spine', wobX * 0.35, Math.sin(p * Math.PI * 3) * 0.16, wobZ * 0.4, w * 0.8);
    addBoneEulerOffset(vrm, 'head', wobX, Math.sin(p * Math.PI * 4) * 0.25, wobZ, w * 0.9);
    const forehead = chestPos.clone().addScaledVector(up, 0.34).addScaledVector(forward, 0.16).addScaledVector(right, 0.06);
    solveTwoBoneArmIK(vrm, 'right', forehead, poleR, w * 0.78);
    applyOpenPalmHand(vrm, 'right', w * 0.8);
    return;
  }

  if (reaction === 'stagger') {
    // 5. HEAVY STAGGER: sharp whiplash recoil -> hunched forward catching breath!
    const snap = p < 0.28 ? 1 - p / 0.28 : 0;
    const hunch = p >= 0.28 ? smoothBell((p - 0.28) / 0.32) : 0;
    const pant = Math.sin(p * Math.PI * 8) * 0.045 * hunch;
    addBoneEulerOffset(vrm, 'spine', -0.24 * snap + 0.22 * hunch + pant, -0.28 * snap, 0, w * 0.88);
    addBoneEulerOffset(vrm, 'chest', -0.22 * snap + 0.18 * hunch + pant, -0.34 * snap, 0, w * 0.88);
    addBoneEulerOffset(vrm, 'head', -0.28 * snap + 0.18 * hunch, -0.62 * snap, -0.18 * snap, w * 0.95);
  }
}

// ======================================================
// 9. 3D CHEEK BRUISE, HANDPRINT, BAND-AID, DIZZY STARS & SWEAT DROPS
// ======================================================

function createSlapMarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 68, 8, 64, 66, 54);
    g.addColorStop(0, 'rgba(255, 42, 85, 0.9)');
    g.addColorStop(0.55, 'rgba(244, 63, 94, 0.5)');
    g.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    ctx.fillStyle = 'rgba(225, 29, 72, 0.76)';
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
    const bg = ctx.createRadialGradient(64, 64, 10, 64, 64, 54);
    bg.addColorStop(0, 'rgba(126, 34, 206, 0.55)');
    bg.addColorStop(0.65, 'rgba(225, 29, 72, 0.34)');
    bg.addColorStop(1, 'rgba(126, 34, 206, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 128, 128);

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

export class FighterDamageRig {
  private readonly root = new THREE.Group();
  private readonly slapMarkMat: THREE.MeshBasicMaterial;
  private readonly bandAidMat: THREE.MeshBasicMaterial;
  private readonly slapMarkMesh: THREE.Mesh;
  private readonly bandAidMesh: THREE.Mesh;
  private readonly starGroup = new THREE.Group();
  private readonly sweatDrops: Array<{ mesh: THREE.Mesh; phase: number; baseX: number }> = [];
  private clock = 0;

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
      this.sweatDrops.push({ mesh, phase: i * 0.33, baseX: (0.11 + i * 0.025) * localSide });
    }

    if (headBone) {
      headBone.add(this.root);
    }
  }

  public update(
    dt: number,
    opts: {
      hpRatio: number;
      freshSlapFlash: number;
      dizzy: boolean;
      sweating: boolean;
    }
  ): void {
    this.clock += dt;
    const damageRatio = THREE.MathUtils.clamp(1 - opts.hpRatio, 0, 1);

    const markAlpha = Math.min(0.95, Math.max(opts.freshSlapFlash * 0.95, damageRatio > 0.06 ? 0.4 + damageRatio * 0.56 : 0));
    this.slapMarkMesh.visible = markAlpha > 0.04;
    this.slapMarkMat.opacity = markAlpha;
    this.slapMarkMesh.scale.setScalar(1 + opts.freshSlapFlash * 0.22);

    const bandAlpha = opts.hpRatio < 0.55 ? THREE.MathUtils.clamp((0.55 - opts.hpRatio) * 3.2, 0, 0.96) : 0;
    this.bandAidMesh.visible = bandAlpha > 0.04;
    this.bandAidMat.opacity = bandAlpha;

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
        -0.04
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

export function createSlapArcMesh(colorHex = 0x00e5ff): THREE.Mesh {
  const geo = new THREE.RingGeometry(0.28, 0.48, 28, 1, -Math.PI * 0.35, Math.PI * 0.9);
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
