import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import type { FighterPersonality, FighterVariantTint } from '../data/fighters';

export type BoneMap = Partial<Record<string, [number, number, number]>>;

export const BONE_NAMES = [
  'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
  'leftShoulder', 'leftUpperArm', 'leftLowerArm', 'leftHand',
  'rightShoulder', 'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot',
  'rightUpperLeg', 'rightLowerLeg', 'rightFoot',
] as const;

// Cache raw .vrm binary ArrayBuffers in memory so returning to Lobby or starting a new duel is instant!
const vrmBufferCache = new Map<string, Promise<ArrayBuffer>>();

function fetchVrmBuffer(url: string): Promise<ArrayBuffer> {
  const existing = vrmBufferCache.get(url);
  if (existing) return existing;
  const promise = fetch(url).then((res) => {
    if (!res.ok) throw new Error(`Failed to load 3D fighter model (${res.status})`);
    return res.arrayBuffer();
  });
  vrmBufferCache.set(url, promise);
  return promise;
}

export function preloadVrmModel(url: string): void {
  void fetchVrmBuffer(url).catch(() => {});
}

/**
 * Applies a crisp anime palette swap to clothing (`_CLOTH`) and hair (`_HAIR`) MToon materials
 * while strictly preserving skin, face, eye, eyebrow, and mouth materials untouched.
 */
export function applyFighterVariantTint(vrm: VRM, variantTint?: FighterVariantTint): void {
  if (!variantTint) return;
  const outfitColor = variantTint.outfitTint !== undefined ? new THREE.Color(variantTint.outfitTint) : null;
  const hairColor = variantTint.hairTint !== undefined ? new THREE.Color(variantTint.hairTint) : null;

  const tintMat = (mat: THREE.Material, tint: THREE.Color, strength: number, emissiveBoost: number) => {
    const m = mat as THREE.Material & {
      color?: THREE.Color;
      shadeColorFactor?: THREE.Color;
      emissive?: THREE.Color;
      emissiveIntensity?: number;
      parametricRimColorFactor?: THREE.Color;
    };
    if (m.color && m.color.isColor) {
      // Blend multiplied + tinted white so dark outfits still shift cleanly toward the variant hue
      const mult = m.color.clone().multiply(tint);
      m.color.lerp(mult, strength);
    }
    if (m.shadeColorFactor && m.shadeColorFactor.isColor) {
      const shadeMult = m.shadeColorFactor.clone().multiply(tint);
      m.shadeColorFactor.lerp(shadeMult, strength * 0.85);
    }
    if (m.emissive && m.emissive.isColor && emissiveBoost > 0) {
      m.emissive.copy(tint).multiplyScalar(emissiveBoost);
    }
    if (m.parametricRimColorFactor && m.parametricRimColorFactor.isColor) {
      m.parametricRimColorFactor.copy(tint);
    }
    mat.needsUpdate = true;
  };

  vrm.scene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      const name = (mat.name || '').toLowerCase();
      // Strict guard: NEVER alter skin, eyes, eyebrows, lashes, or mouth!
      if (
        name.includes('skin') ||
        name.includes('face') ||
        name.includes('eye') ||
        name.includes('brow') ||
        name.includes('mouth') ||
        name.includes('body')
      ) {
        continue;
      }
      if (hairColor && name.includes('hair')) {
        tintMat(mat, hairColor, 0.82, 0.08);
      } else if (outfitColor && (name.includes('cloth') || name.includes('tops') || name.includes('bottoms') || name.includes('shoes'))) {
        tintMat(mat, outfitColor, 0.88, 0.14);
      }
    }
  });
}

export async function loadVrmModel(url: string, variantTint?: FighterVariantTint): Promise<VRM> {
  const buffer = await fetchVrmBuffer(url);
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  return new Promise<VRM>((resolve, reject) => {
    loader.parse(
      buffer.slice(0),
      '',
      (gltf) => {
        const vrm = gltf.userData.vrm as VRM | undefined;
        if (!vrm) {
          reject(new Error('Invalid VRM payload'));
          return;
        }
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        VRMUtils.rotateVRM0(vrm);
        vrm.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            obj.frustumCulled = false;
          }
        });
        if (variantTint) {
          applyFighterVariantTint(vrm, variantTint);
        }
        resolve(vrm);
      },
      (err) => reject(err)
    );
  });
}

export function disposeVrm(vrm: VRM | null): void {
  if (!vrm) return;
  VRMUtils.deepDispose(vrm.scene);
}

export function applyInterpolatedPose(
  vrm: VRM,
  poseA: BoneMap,
  poseB: BoneMap,
  alpha: number,
  breathOffset = 0
): void {
  const t = Math.max(0, Math.min(1, alpha));
  for (const name of BONE_NAMES) {
    const node = vrm.humanoid?.getNormalizedBoneNode(name as never);
    if (!node) continue;
    const a = poseA[name] ?? [0, 0, 0];
    const b = poseB[name] ?? [0, 0, 0];
    let rx = a[0] + (b[0] - a[0]) * t;
    const ry = a[1] + (b[1] - a[1]) * t;
    let rz = a[2] + (b[2] - a[2]) * t;

    if (breathOffset !== 0) {
      if (name === 'chest' || name === 'spine') rx += breathOffset * 0.45;
      if (name === 'leftUpperArm') rz += breathOffset * 0.5;
      if (name === 'rightUpperArm') rz -= breathOffset * 0.5;
    }
    node.rotation.set(rx, ry, rz);
  }
}

function setBoneRot(vrm: VRM, name: string, x: number, y: number, z: number): void {
  const node = vrm.humanoid?.getNormalizedBoneNode(name as never);
  if (node) node.rotation.set(x, y, z);
}

const EXPRESSIONS = ['angry', 'happy', 'sad', 'surprised', 'relaxed', 'blink', 'aa', 'oh'] as const;

export function setVrmExpression(vrm: VRM, values: Partial<Record<(typeof EXPRESSIONS)[number], number>>): void {
  const em = vrm.expressionManager;
  if (!em) return;
  for (const k of EXPRESSIONS) {
    try {
      em.setValue(k, values[k] ?? 0);
    } catch {
      // Optional blendshapes may not exist on all models
    }
  }
}

export const easeOutCubic = (x: number): number => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
export const easeInOutCubic = (x: number): number => {
  const c = Math.max(0, Math.min(1, x));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
};
export const easeInQuart = (x: number): number => Math.pow(Math.max(0, Math.min(1, x)), 4);
export const lerpNum = (a: number, b: number, t: number): number => a + (b - a) * Math.max(0, Math.min(1, t));

// ======================================================
// CHARACTER-SPECIFIC ALIVE IDLE PERSONALITIES
// (No stiff mannequins! Each fighter moves uniquely!)
// ======================================================

/**
 * Animates a living, character-specific idle loop with breathing, footwork bounce,
 * head movement, periodic personality fidgets, and expressive blinking.
 * Returns vertical Y-offset for natural footwork bounce.
 */
export function applyPersonalityIdle(
  vrm: VRM,
  personality: FighterPersonality,
  t: number,
  mode: 'lobby' | 'arena'
): number {
  const blink = (t + (personality === 'kira' ? 1.3 : personality === 'akira' ? 2.6 : 0)) % 3.9 > 3.78 ? 1 : 0;

  // Reset unused bones cleanly
  for (const n of BONE_NAMES) setBoneRot(vrm, n, 0, 0, 0);

  if (personality === 'ryo') {
    // RYO — Cool Street Boxer: rhythmic boxer bounce, shoulder roll, periodic neck loosen-up!
    const bounce = Math.sin(t * 4.4);
    const sway = Math.sin(t * 2.2);
    const cycle = t % 4.6;
    // Neck roll fidget between 3.0s and 4.2s
    const neckFidget = cycle > 3.0 && cycle < 4.2 ? Math.sin(((cycle - 3.0) / 1.2) * Math.PI) : 0;

    setBoneRot(vrm, 'hips', 0.05 + bounce * 0.03, -0.26 + sway * 0.08, sway * 0.03);
    setBoneRot(vrm, 'spine', 0.06 + bounce * 0.025, 0.12 - sway * 0.05, 0);
    setBoneRot(vrm, 'chest', 0.04, 0.14 + sway * 0.06, 0);
    setBoneRot(
      vrm,
      'head',
      -0.05 + neckFidget * 0.14,
      (mode === 'lobby' ? 0.06 : 0.02) + Math.sin(cycle * 5.2) * neckFidget * 0.22,
      Math.cos(cycle * 5.2) * neckFidget * 0.16
    );

    // Loose athletic fighter guard (shoulders bobbing smoothly, NOT frozen straight out!)
    setBoneRot(vrm, 'leftUpperArm', 0.22 + bounce * 0.07, -0.35 + sway * 0.08, 1.06 + bounce * 0.04);
    setBoneRot(vrm, 'leftLowerArm', 0.14, -1.15 - bounce * 0.12, 0);
    setBoneRot(vrm, 'rightUpperArm', 0.26 - bounce * 0.07, 0.42 - sway * 0.08, -1.04 - bounce * 0.04);
    setBoneRot(vrm, 'rightLowerArm', 0.16, 1.22 + bounce * 0.12, 0);

    // Subtle boxer knee flex
    const knee = 0.22 + Math.max(0, bounce) * 0.14;
    setBoneRot(vrm, 'leftUpperLeg', -0.18 - Math.max(0, bounce) * 0.08, 0.1, -0.09);
    setBoneRot(vrm, 'leftLowerLeg', knee, 0, 0);
    setBoneRot(vrm, 'rightUpperLeg', 0.12 - Math.max(0, bounce) * 0.06, -0.1, 0.09);
    setBoneRot(vrm, 'rightLowerLeg', knee * 0.85, 0, 0);

    setVrmExpression(vrm, { angry: mode === 'arena' ? 0.48 : 0.22, happy: mode === 'lobby' ? 0.25 : 0, blink });
    return -Math.max(0, bounce) * 0.022;
  }

  if (personality === 'kira') {
    // KIRA — Energetic Volt Prodigy: bouncy side-to-side sway, wrist shake warm-up, playful head tilt!
    const hop = Math.abs(Math.sin(t * 3.8));
    const sway = Math.sin(t * 1.9);
    const cycle = t % 4.0;
    const wristShake = cycle > 2.4 && cycle < 3.5 ? Math.sin((cycle - 2.4) * 26) * 0.26 : 0;
    const headTilt = Math.sin(t * 1.6) * 0.1;

    setBoneRot(vrm, 'hips', 0.04, -0.16 + sway * 0.14, sway * 0.06);
    setBoneRot(vrm, 'spine', 0.05 + hop * 0.03, -sway * 0.08, -sway * 0.04);
    setBoneRot(vrm, 'chest', 0.04, 0.08, 0);
    setBoneRot(vrm, 'head', -0.04 - hop * 0.04, 0.08 - sway * 0.08, headTilt);

    // Lively relaxed arms + energetic slapping-hand wrist shake!
    setBoneRot(vrm, 'leftUpperArm', 0.14, -0.22 + sway * 0.12, 1.12 - hop * 0.08);
    setBoneRot(vrm, 'leftLowerArm', 0.08, -0.78 - hop * 0.15, 0);
    setBoneRot(vrm, 'rightUpperArm', 0.18, 0.48 - sway * 0.1, -0.96 + hop * 0.1);
    setBoneRot(vrm, 'rightLowerArm', 0.12, 1.05 + wristShake, 0);
    setBoneRot(vrm, 'rightHand', 0, 0, wristShake * 1.1);

    setBoneRot(vrm, 'leftUpperLeg', -0.12 - hop * 0.08, 0.08, -0.08 + sway * 0.04);
    setBoneRot(vrm, 'leftLowerLeg', 0.16 + hop * 0.14, 0, 0);
    setBoneRot(vrm, 'rightUpperLeg', 0.08 - hop * 0.06, -0.08, 0.08 + sway * 0.04);
    setBoneRot(vrm, 'rightLowerLeg', 0.14 + hop * 0.12, 0, 0);

    setVrmExpression(vrm, { happy: mode === 'lobby' ? 0.58 : 0.3, angry: mode === 'arena' ? 0.25 : 0, blink });
    return hop * 0.028;
  }

  // AKIRA — Fierce Street Queen: confident hand-on-hip swagger, cocky chin tilt, periodic "bring it" beckon!
  const breath = Math.sin(t * 2.5);
  const swagger = Math.sin(t * 1.25);
  const cycle = t % 4.8;
  const beckonPhase = cycle > 3.1 && cycle < 4.4 ? Math.sin(((cycle - 3.1) / 1.3) * Math.PI) : 0;
  const beckonWave = beckonPhase > 0.1 ? Math.sin(cycle * 14) * 0.28 * beckonPhase : 0;

  setBoneRot(vrm, 'hips', -0.02, -0.32 + swagger * 0.06, -0.07 + swagger * 0.03);
  setBoneRot(vrm, 'spine', 0.02 + breath * 0.025, 0.16, 0.05);
  setBoneRot(vrm, 'chest', -0.02 + breath * 0.02, 0.16, 0.04);
  setBoneRot(vrm, 'head', 0.06 - beckonPhase * 0.08, 0.02 - swagger * 0.06, -0.08 + swagger * 0.04);

  // Left hand confidently resting on hip!
  setBoneRot(vrm, 'leftUpperArm', 0.16, 0.26, 0.96);
  setBoneRot(vrm, 'leftLowerArm', 0.18, -1.28, 0.12);
  // Right hand hangs coolly OR rises for a cocky "bring it on" beckon!
  setBoneRot(
    vrm,
    'rightUpperArm',
    0.12 - beckonPhase * 0.18,
    0.18 + beckonPhase * 0.92,
    -1.15 + beckonPhase * 0.65
  );
  setBoneRot(vrm, 'rightLowerArm', 0.06, 0.42 + beckonPhase * 0.72 + beckonWave, 0);
  setBoneRot(vrm, 'rightHand', 0, 0, beckonWave * 1.3);

  setBoneRot(vrm, 'leftUpperLeg', -0.06, 0.12, -0.1);
  setBoneRot(vrm, 'leftLowerLeg', 0.1, 0, 0);
  setBoneRot(vrm, 'rightUpperLeg', 0.08, -0.14, 0.11);
  setBoneRot(vrm, 'rightLowerLeg', 0.14, 0, 0);

  setVrmExpression(vrm, {
    angry: mode === 'arena' ? 0.45 : 0.25,
    happy: 0.28 + beckonPhase * 0.35,
    blink,
  });
  return breath * 0.008;
}

// ======================================================
// SLAP COMPETITION KEYFRAME POSES (VRM 0.0 normalized)
// +Z lowers LEFT arm, -Z lowers RIGHT arm
// ======================================================

export const POSE_STANDOFF: BoneMap = {
  hips: [0.04, -0.22, 0],
  spine: [0.06, 0.1, 0],
  chest: [0.05, 0.12, 0],
  head: [-0.04, 0.04, 0],
  leftUpperArm: [0.18, -0.32, 1.12],
  leftLowerArm: [0.1, -0.95, 0],
  rightUpperArm: [0.2, 0.38, -1.08],
  rightLowerArm: [0.12, 1.05, 0],
  leftUpperLeg: [-0.14, 0.08, -0.08],
  leftLowerLeg: [0.22, 0, 0],
  rightUpperLeg: [0.1, -0.08, 0.08],
  rightLowerLeg: [0.16, 0, 0],
};

// NEW: Pre-slap Chalk Bowl Dip! Attacker leans forward and dips open palm into chalk bowl on podium!
export const POSE_CHALK_DIP: BoneMap = {
  hips: [0.14, -0.12, 0],
  spine: [0.2, 0.06, 0],
  chest: [0.16, 0.08, 0],
  head: [0.22, 0.04, 0], // glances down at chalk bowl!
  leftUpperArm: [0.24, -0.68, 0.72],
  leftLowerArm: [0.1, -0.75, 0],
  rightUpperArm: [0.26, 0.85, -0.62],
  rightLowerArm: [0.1, 0.65, 0],
  rightHand: [0.15, 0, 0.15],
  leftUpperLeg: [-0.24, 0.08, -0.08],
  leftLowerLeg: [0.34, 0, 0],
  rightUpperLeg: [0.16, -0.08, 0.08],
  rightLowerLeg: [0.24, 0, 0],
};

// NEW: Pre-slap Chalk Powder Clap! Hands raised together at chest height to burst white powder cloud!
export const POSE_CHALK_CLAP_OPEN: BoneMap = {
  hips: [0.04, -0.1, 0],
  spine: [0.05, 0.04, 0],
  chest: [0.04, 0.04, 0],
  head: [-0.06, 0.04, 0],
  leftUpperArm: [0.1, -0.58, 0.74],
  leftLowerArm: [0, -0.82, 0],
  rightUpperArm: [0.1, 0.58, -0.74],
  rightLowerArm: [0, 0.82, 0],
  leftUpperLeg: [-0.14, 0.08, -0.08],
  leftLowerLeg: [0.22, 0, 0],
  rightUpperLeg: [0.1, -0.08, 0.08],
  rightLowerLeg: [0.16, 0, 0],
};

export const POSE_CHALK_CLAP_SHUT: BoneMap = {
  ...POSE_CHALK_CLAP_OPEN,
  leftUpperArm: [0.1, -0.96, 0.68],
  leftLowerArm: [0, -1.28, 0],
  rightUpperArm: [0.1, 0.96, -0.68],
  rightLowerArm: [0, 1.28, 0],
};

export const POSE_MEASURE: BoneMap = {
  hips: [0.06, -0.25, 0],
  spine: [0.1, 0.12, 0],
  chest: [0.08, 0.15, 0],
  head: [-0.08, 0.05, 0],
  leftUpperArm: [0.22, -0.55, 1.05],
  leftLowerArm: [0.1, -0.95, 0],
  rightUpperArm: [-0.05, 1.15, -0.28],
  rightLowerArm: [0, 0.35, 0],
  rightHand: [0, 0, 0.25],
  leftUpperLeg: [-0.18, 0.08, -0.08],
  leftLowerLeg: [0.26, 0, 0],
  rightUpperLeg: [0.12, -0.08, 0.08],
  rightLowerLeg: [0.18, 0, 0],
};

export const POSE_MEASURE_TAP: BoneMap = {
  ...POSE_MEASURE,
  spine: [0.06, 0.04, 0],
  rightUpperArm: [-0.02, 0.85, -0.35],
  rightLowerArm: [0, 0.55, 0],
};

export const POSE_WINDUP_LIGHT: BoneMap = {
  hips: [0.05, -0.32, 0],
  spine: [0.04, -0.15, 0],
  chest: [0.04, -0.18, 0],
  head: [-0.03, 0.45, 0],
  leftUpperArm: [0.15, -0.65, 0.92],
  leftLowerArm: [0, -0.55, 0],
  rightUpperArm: [0.06, -0.28, -0.45],
  rightLowerArm: [0, 0.48, 0],
  leftUpperLeg: [-0.22, 0.08, -0.08],
  leftLowerLeg: [0.3, 0, 0],
  rightUpperLeg: [0.14, -0.08, 0.08],
  rightLowerLeg: [0.2, 0, 0],
};

export const POSE_WINDUP_HEAVY: BoneMap = {
  hips: [0.08, -0.62, 0],
  spine: [0.06, -0.32, 0],
  chest: [0.05, -0.38, 0],
  head: [-0.04, 0.92, 0],
  leftUpperArm: [0.08, -1.15, 0.62],
  leftLowerArm: [0, -0.45, 0],
  rightUpperArm: [0.06, -0.78, -0.22],
  rightLowerArm: [0, 0.28, 0],
  rightHand: [0, 0, -0.25],
  leftUpperLeg: [-0.36, 0.12, -0.1],
  leftLowerLeg: [0.46, 0, 0],
  rightUpperLeg: [0.24, -0.1, 0.12],
  rightLowerLeg: [0.32, 0, 0],
};

export const POSE_SLAP_FOLLOW: BoneMap = {
  hips: [0.15, 0.48, 0],
  spine: [0.14, 0.34, 0],
  chest: [0.12, 0.4, 0],
  head: [-0.1, -0.58, 0],
  leftUpperArm: [0.28, 0.65, 0.92],
  leftLowerArm: [0, -0.75, 0],
  rightUpperArm: [-0.12, 1.48, -0.18],
  rightLowerArm: [0, 0.18, 0],
  rightHand: [0, 0, 0.32],
  leftUpperLeg: [-0.46, 0.1, -0.08],
  leftLowerLeg: [0.54, 0, 0],
  rightUpperLeg: [0.34, -0.1, 0.1],
  rightLowerLeg: [0.22, 0, 0],
};

export const POSE_DEFEND_READY: BoneMap = {
  hips: [0.02, 0.06, 0],
  spine: [0.04, 0, 0],
  chest: [0.04, 0, 0],
  neck: [0.04, 0, 0],
  head: [-0.06, -0.04, 0],
  leftUpperArm: [0.14, 0.38, 1.18],
  leftLowerArm: [0, -0.55, 0],
  rightUpperArm: [0.14, -0.38, -1.18],
  rightLowerArm: [0, 0.55, 0],
  leftUpperLeg: [-0.06, 0.06, -0.07],
  leftLowerLeg: [0.08, 0, 0],
  rightUpperLeg: [0.06, -0.06, 0.07],
  rightLowerLeg: [0.08, 0, 0],
};

export const POSE_DEFEND_NERVOUS: BoneMap = {
  ...POSE_DEFEND_READY,
  spine: [-0.04, 0.08, 0],
  chest: [-0.05, 0.1, 0],
  head: [-0.1, -0.14, 0.08],
  leftUpperLeg: [-0.12, 0.06, -0.09],
  leftLowerLeg: [0.18, 0, 0],
  rightUpperLeg: [0.1, -0.06, 0.09],
  rightLowerLeg: [0.18, 0, 0],
};

export const POSE_HIT_LIGHT: BoneMap = {
  ...POSE_DEFEND_READY,
  spine: [-0.08, -0.12, -0.04],
  neck: [-0.08, -0.25, -0.08],
  head: [-0.1, -0.45, -0.12],
};

export const POSE_HIT_HEAVY: BoneMap = {
  hips: [-0.18, -0.25, -0.1],
  spine: [-0.28, -0.32, -0.14],
  chest: [-0.26, -0.4, -0.16],
  neck: [-0.24, -0.52, -0.2],
  head: [-0.3, -0.88, -0.26],
  leftUpperArm: [0.15, 0.45, 0.65],
  leftLowerArm: [0, -0.45, 0],
  rightUpperArm: [0.15, -0.45, -0.65],
  rightLowerArm: [0, 0.45, 0],
  leftUpperLeg: [-0.28, 0.1, -0.1],
  leftLowerLeg: [0.45, 0, 0],
  rightUpperLeg: [0.22, -0.1, 0.1],
  rightLowerLeg: [0.3, 0, 0],
};

export const POSE_AIRBORNE_KO: BoneMap = {
  hips: [-0.95, -0.4, -0.22],
  spine: [-0.25, -0.28, -0.12],
  chest: [-0.22, -0.32, -0.12],
  head: [-0.35, -0.65, -0.22],
  leftUpperArm: [-0.22, 0.55, 0.35],
  leftLowerArm: [0, -0.35, 0],
  rightUpperArm: [-0.22, -0.55, -0.35],
  rightLowerArm: [0, 0.35, 0],
  leftUpperLeg: [-0.45, 0.12, -0.15],
  leftLowerLeg: [0.9, 0, 0],
  rightUpperLeg: [0.15, -0.12, 0.15],
  rightLowerLeg: [1.0, 0, 0],
};

export const POSE_KO_DOWN: BoneMap = {
  hips: [-1.45, -0.25, -0.12],
  spine: [-0.08, -0.12, 0],
  chest: [-0.06, -0.1, 0],
  head: [0.15, -0.55, -0.18],
  leftUpperArm: [0.1, 0.35, 0.55],
  leftLowerArm: [0, -0.4, 0],
  rightUpperArm: [0.1, -0.35, -0.55],
  rightLowerArm: [0, 0.4, 0],
  leftUpperLeg: [0.08, 0.12, -0.14],
  leftLowerLeg: [0.25, 0, 0],
  rightUpperLeg: [-0.05, -0.12, 0.14],
  rightLowerLeg: [0.35, 0, 0],
};

export const POSE_VICTORY: BoneMap = {
  hips: [0.02, -0.18, 0],
  spine: [-0.06, 0.08, 0],
  chest: [-0.05, 0.1, 0],
  head: [0.02, -0.18, -0.08],
  leftUpperArm: [0.12, 0.25, 1.12],
  leftLowerArm: [0, -0.6, 0],
  rightUpperArm: [-0.25, 0.25, 0.65], // Raised champion fist/palm high!
  rightLowerArm: [0, 0.45, 0],
  leftUpperLeg: [-0.1, 0.08, -0.08],
  leftLowerLeg: [0.12, 0, 0],
  rightUpperLeg: [0.06, -0.08, 0.08],
  rightLowerLeg: [0.1, 0, 0],
};

export const POSE_TAUNT_BECKON: BoneMap = {
  hips: [0.02, -0.28, -0.05],
  spine: [-0.04, 0.16, 0.04],
  chest: [-0.04, 0.18, 0.04],
  head: [0.04, -0.12, -0.1],
  leftUpperArm: [0.16, 0.26, 0.98],
  leftLowerArm: [0.16, -1.26, 0.1],
  rightUpperArm: [-0.08, 1.12, -0.42],
  rightLowerArm: [0, 1.25, 0],
  leftUpperLeg: [-0.1, 0.1, -0.08],
  leftLowerLeg: [0.14, 0, 0],
  rightUpperLeg: [0.08, -0.1, 0.1],
  rightLowerLeg: [0.14, 0, 0],
};

export const POSE_STRETCH_ROLL: BoneMap = {
  hips: [0.04, -0.14, 0],
  spine: [-0.1, 0.06, 0],
  chest: [-0.12, 0.08, 0],
  head: [0.16, -0.25, 0.24],
  leftUpperArm: [0.15, 0.45, 0.88],
  leftLowerArm: [0.1, -1.35, 0],
  rightUpperArm: [0.15, -0.45, -0.88],
  rightLowerArm: [0.1, 1.35, 0],
  leftUpperLeg: [-0.14, 0.08, -0.08],
  leftLowerLeg: [0.2, 0, 0],
  rightUpperLeg: [0.08, -0.08, 0.08],
  rightLowerLeg: [0.16, 0, 0],
};

/** Build the Championship Slap Podium + Chalk Bowl 3D mesh group */
export function buildSlapPodium(): THREE.Group {
  const group = new THREE.Group();

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.08, 0.84),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.6 })
  );
  base.position.y = 0.04;
  base.receiveShadow = true;
  group.add(base);

  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = 512;
  frontCanvas.height = 512;
  const ctx = frontCanvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#141c33');
    grad.addColorStop(0.5, '#090d1a');
    grad.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    // Diagonal racing hazard accent stripes at top & bottom
    ctx.fillStyle = '#ffc400';
    ctx.fillRect(0, 0, 512, 22);
    ctx.fillRect(0, 490, 512, 22);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 34, 476, 444);
    ctx.fillStyle = '#00e5ff';
    ctx.font = 'italic 900 94px Impact, Arial Black, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BRAIN', 256, 210);
    ctx.fillStyle = '#ff2a55';
    ctx.font = 'italic 900 116px Impact, Arial Black, sans-serif';
    ctx.fillText('SLAP!', 256, 332);
    ctx.fillStyle = '#ffe53b';
    ctx.font = '800 32px Arial, sans-serif';
    ctx.fillText('PRO SLAP LEAGUE', 256, 412);
  }
  const frontTex = new THREE.CanvasTexture(frontCanvas);
  frontTex.colorSpace = THREE.SRGBColorSpace;

  const sideMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.55 });
  const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.3, metalness: 0.25 });
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.8, 0.66),
    [sideMat, sideMat, sideMat, sideMat, frontMat, frontMat]
  );
  body.position.y = 0.48;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const top = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.06, 0.76),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.3 })
  );
  top.position.y = 0.91;
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);

  const neon = new THREE.Mesh(
    new THREE.BoxGeometry(0.535, 0.018, 0.775),
    new THREE.MeshBasicMaterial({ color: 0xffc400 })
  );
  neon.position.y = 0.885;
  group.add(neon);

  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.085, 0.065, 24),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.8 })
  );
  bowl.position.set(0, 0.97, 0.16);
  group.add(bowl);

  const chalk = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 })
  );
  chalk.scale.set(1, 0.5, 1);
  chalk.position.set(0, 0.995, 0.16);
  group.add(chalk);

  return group;
}
