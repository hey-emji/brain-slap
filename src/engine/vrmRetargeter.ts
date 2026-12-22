/**
 * Humanoid VRM Animation Retargeter & Foot-Grounding Utility
 *
 * Retargets the CC0 Quaternius Universal Animation Library (AnimationLibrary.glb)
 * onto any VRM 0.x or VRM 1.0 humanoid avatar (full body + all fingers + hips root motion).
 * Retargeting math adapted from norio/ecctrl-vrm (MIT License).
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  VRMHumanBoneParentMap,
  VRMRequiredHumanBoneName,
  type VRM,
  type VRMHumanBoneName,
} from '@pixiv/three-vrm';

export const ANIMATION_LIBRARY_URL = '/animations/AnimationLibrary.glb';
const REST_POSE_CLIP_NAME = 'A_TPose';

export const SOURCE_BONE_TO_HUMAN_BONE: Record<string, VRMHumanBoneName> = {
  'DEF-hips': 'hips',
  'DEF-spine001': 'spine',
  'DEF-spine002': 'chest',
  'DEF-spine003': 'upperChest',
  'DEF-neck': 'neck',
  'DEF-head': 'head',
  'DEF-shoulderL': 'leftShoulder',
  'DEF-upper_armL': 'leftUpperArm',
  'DEF-forearmL': 'leftLowerArm',
  'DEF-handL': 'leftHand',
  'DEF-shoulderR': 'rightShoulder',
  'DEF-upper_armR': 'rightUpperArm',
  'DEF-forearmR': 'rightLowerArm',
  'DEF-handR': 'rightHand',
  'DEF-thighL': 'leftUpperLeg',
  'DEF-shinL': 'leftLowerLeg',
  'DEF-footL': 'leftFoot',
  'DEF-toeL': 'leftToes',
  'DEF-thighR': 'rightUpperLeg',
  'DEF-shinR': 'rightLowerLeg',
  'DEF-footR': 'rightFoot',
  'DEF-toeR': 'rightToes',
  'DEF-thumb01L': 'leftThumbMetacarpal',
  'DEF-thumb02L': 'leftThumbProximal',
  'DEF-thumb03L': 'leftThumbDistal',
  'DEF-f_index01L': 'leftIndexProximal',
  'DEF-f_index02L': 'leftIndexIntermediate',
  'DEF-f_index03L': 'leftIndexDistal',
  'DEF-f_middle01L': 'leftMiddleProximal',
  'DEF-f_middle02L': 'leftMiddleIntermediate',
  'DEF-f_middle03L': 'leftMiddleDistal',
  'DEF-f_ring01L': 'leftRingProximal',
  'DEF-f_ring02L': 'leftRingIntermediate',
  'DEF-f_ring03L': 'leftRingDistal',
  'DEF-f_pinky01L': 'leftLittleProximal',
  'DEF-f_pinky02L': 'leftLittleIntermediate',
  'DEF-f_pinky03L': 'leftLittleDistal',
  'DEF-thumb01R': 'rightThumbMetacarpal',
  'DEF-thumb02R': 'rightThumbProximal',
  'DEF-thumb03R': 'rightThumbDistal',
  'DEF-f_index01R': 'rightIndexProximal',
  'DEF-f_index02R': 'rightIndexIntermediate',
  'DEF-f_index03R': 'rightIndexDistal',
  'DEF-f_middle01R': 'rightMiddleProximal',
  'DEF-f_middle02R': 'rightMiddleIntermediate',
  'DEF-f_middle03R': 'rightMiddleDistal',
  'DEF-f_ring01R': 'rightRingProximal',
  'DEF-f_ring02R': 'rightRingIntermediate',
  'DEF-f_ring03R': 'rightRingDistal',
  'DEF-f_pinky01R': 'rightLittleProximal',
  'DEF-f_pinky02R': 'rightLittleIntermediate',
  'DEF-f_pinky03R': 'rightLittleDistal',
};

export const GAME_CLIP_NAMES = [
  'Idle_Loop',
  'Idle_Talking_Loop',
  'Spell_Simple_Idle_Loop',
  'Sword_Idle',
  'PickUp_Table',
  'Interact',
  'Punch_Enter',
  'Punch_Jab',
  'Punch_Cross',
  'Sword_Attack',
  'Hit_Head',
  'Hit_Chest',
  'Death01',
  'Dance_Loop',
  'Jump_Start',
  'Jump_Land',
  'Roll',
] as const;

export type GameClipName = (typeof GAME_CLIP_NAMES)[number];

const SOURCE_HIPS_BONE = 'DEF-hips';
const REQUIRED_BONES = new Set<VRMHumanBoneName>(Object.values(VRMRequiredHumanBoneName));

interface RetargetTarget {
  node: THREE.Object3D;
  rawNode: THREE.Object3D;
  trackName: string;
  humanBoneName: VRMHumanBoneName;
}

interface SourceRestPose {
  hasRootQuaternion: boolean;
  positions: Map<string, THREE.Vector3>;
  quaternions: Map<string, THREE.Quaternion>;
  rootQuaternion: THREE.Quaternion;
}

interface SourceBone {
  humanBoneName: VRMHumanBoneName;
  parentSourceName: string | null;
  sourceName: string;
}

interface TargetRestPose {
  parentRawWorld: Map<string, THREE.Quaternion>;
  rawLocal: Map<string, THREE.Quaternion>;
  rawWorld: Map<string, THREE.Quaternion>;
}

interface RetargetContext {
  restPose: SourceRestPose;
  sourceBones: SourceBone[];
  sourceRestWorld: Map<string, THREE.Quaternion>;
  targetMap: Map<string, RetargetTarget>;
  targetRestPose: TargetRestPose;
  targetSceneRotation: THREE.Quaternion;
  targetSceneRotationInverse: THREE.Quaternion;
  hipsHeightScale: number;
}

let sharedClipsPromise: Promise<THREE.AnimationClip[]> | null = null;

export function loadSharedAnimationLibrary(): Promise<THREE.AnimationClip[]> {
  if (!sharedClipsPromise) {
    const loader = new GLTFLoader();
    sharedClipsPromise = loader.loadAsync(ANIMATION_LIBRARY_URL).then((gltf) => gltf.animations);
  }
  return sharedClipsPromise;
}

export function preloadAnimationLibrary(): void {
  void loadSharedAnimationLibrary().catch(() => {});
}

function isVrm0(vrm: VRM): boolean {
  return (vrm.meta as { metaVersion?: string } | null | undefined)?.metaVersion === '0';
}

function getHumanBoneDepth(bone: VRMHumanBoneName): number {
  let depth = 0;
  let parent = VRMHumanBoneParentMap[bone];
  while (parent) {
    depth += 1;
    parent = VRMHumanBoneParentMap[parent];
  }
  return depth;
}

function createSourceRestPoseMap(clips: THREE.AnimationClip[]): SourceRestPose {
  const clip = clips.find((c) => c.name === REST_POSE_CLIP_NAME);
  if (!clip) throw new Error(`Missing rest pose clip: ${REST_POSE_CLIP_NAME}`);

  const restPose: SourceRestPose = {
    hasRootQuaternion: false,
    positions: new Map(),
    quaternions: new Map(),
    rootQuaternion: new THREE.Quaternion(),
  };

  for (const track of clip.tracks) {
    const parsed = THREE.PropertyBinding.parseTrackName(track.name);
    if (parsed.nodeName === 'root' && parsed.propertyName === 'quaternion') {
      restPose.hasRootQuaternion = true;
      restPose.rootQuaternion.fromArray(track.values, 0);
      continue;
    }
    if (!parsed.nodeName || !(parsed.nodeName in SOURCE_BONE_TO_HUMAN_BONE)) continue;
    if (parsed.propertyName === 'quaternion') {
      restPose.quaternions.set(parsed.nodeName, new THREE.Quaternion().fromArray(track.values, 0));
    } else if (parsed.propertyName === 'position') {
      restPose.positions.set(parsed.nodeName, new THREE.Vector3().fromArray(track.values, 0));
    }
  }
  return restPose;
}

function createTargetMap(vrm: VRM): Map<string, RetargetTarget> {
  const map = new Map<string, RetargetTarget>();
  for (const [sourceName, humanBoneName] of Object.entries(SOURCE_BONE_TO_HUMAN_BONE)) {
    const node = vrm.humanoid.getNormalizedBoneNode(humanBoneName);
    const rawNode = vrm.humanoid.getRawBoneNode(humanBoneName);
    if (!node || !rawNode) {
      if (REQUIRED_BONES.has(humanBoneName)) {
        console.warn(`VRM missing required bone ${humanBoneName}`);
      }
      continue;
    }
    map.set(sourceName, { humanBoneName, node, rawNode, trackName: node.uuid });
  }
  return map;
}

function createTargetRestPoseMap(
  vrm: VRM,
  sourceBones: SourceBone[],
  targetMap: Map<string, RetargetTarget>
): TargetRestPose {
  const prevRotY = vrm.scene.rotation.y;
  if (isVrm0(vrm)) vrm.scene.rotation.y = 0;
  vrm.scene.updateWorldMatrix(true, true);

  const restPose: TargetRestPose = {
    parentRawWorld: new Map(),
    rawLocal: new Map(),
    rawWorld: new Map(),
  };
  const pos = new THREE.Vector3();
  const rot = new THREE.Quaternion();
  const scl = new THREE.Vector3();

  try {
    for (const sb of sourceBones) {
      const rawNode = targetMap.get(sb.sourceName)!.rawNode;
      rawNode.matrixWorld.decompose(pos, rot, scl);
      restPose.rawLocal.set(sb.sourceName, rawNode.quaternion.clone());
      restPose.rawWorld.set(sb.sourceName, rot.clone());
      if (rawNode.parent) {
        rawNode.parent.matrixWorld.decompose(pos, rot, scl);
        restPose.parentRawWorld.set(sb.sourceName, rot.clone());
      } else {
        restPose.parentRawWorld.set(sb.sourceName, new THREE.Quaternion());
      }
    }
  } finally {
    vrm.scene.rotation.y = prevRotY;
    vrm.scene.updateWorldMatrix(true, true);
  }
  return restPose;
}

export function retargetVrmClips(
  libraryClips: THREE.AnimationClip[],
  vrm: VRM,
  clipNames: readonly string[] = GAME_CLIP_NAMES
): Map<string, THREE.AnimationClip> {
  // Temporarily ensure VRM0 sits at its standard rotateVRM0 orientation (rotation.y = Math.PI)
  const savedRot = vrm.scene.rotation.clone();
  const savedPos = vrm.scene.position.clone();
  vrm.scene.position.set(0, 0, 0);
  vrm.scene.rotation.set(0, isVrm0(vrm) ? Math.PI : 0, 0);
  vrm.scene.updateWorldMatrix(true, true);

  try {
    const targetMap = createTargetMap(vrm);
    const restPose = createSourceRestPoseMap(libraryClips);

    const sourceNameByHumanBone = new Map<VRMHumanBoneName, string>();
    for (const [s, h] of Object.entries(SOURCE_BONE_TO_HUMAN_BONE)) {
      sourceNameByHumanBone.set(h, s);
    }

    const sourceBones: SourceBone[] = [];
    for (const [sourceName, target] of targetMap) {
      if (!restPose.quaternions.has(sourceName)) continue;
      let parent = VRMHumanBoneParentMap[target.humanBoneName];
      let parentSourceName: string | null = null;
      while (parent) {
        const candidate = sourceNameByHumanBone.get(parent);
        if (candidate && targetMap.has(candidate) && restPose.quaternions.has(candidate)) {
          parentSourceName = candidate;
          break;
        }
        parent = VRMHumanBoneParentMap[parent];
      }
      sourceBones.push({ humanBoneName: target.humanBoneName, parentSourceName, sourceName });
    }
    sourceBones.sort((a, b) => getHumanBoneDepth(a.humanBoneName) - getHumanBoneDepth(b.humanBoneName));

    const sourceRestWorld = new Map<string, THREE.Quaternion>();
    for (const sb of sourceBones) {
      const restLocal = restPose.quaternions.get(sb.sourceName)!;
      const parentWorld = sb.parentSourceName
        ? sourceRestWorld.get(sb.parentSourceName)
        : restPose.rootQuaternion;
      sourceRestWorld.set(
        sb.sourceName,
        new THREE.Quaternion().copy(parentWorld ?? restPose.rootQuaternion).multiply(restLocal)
      );
    }

    const targetSceneRotation = isVrm0(vrm) ? vrm.scene.quaternion.clone() : new THREE.Quaternion();
    const targetSceneRotationInverse = targetSceneRotation.clone().invert();
    const targetRestPose = createTargetRestPoseMap(vrm, sourceBones, targetMap);

    // Scale hip translation proportionally to this VRM's leg/hips height!
    const srcHipsPos = restPose.positions.get(SOURCE_HIPS_BONE);
    const tgtHipsNode = targetMap.get(SOURCE_HIPS_BONE)?.node;
    const srcHipsH = srcHipsPos ? Math.abs(srcHipsPos.y) || 0.95 : 0.95;
    const tgtHipsH = tgtHipsNode ? Math.abs(tgtHipsNode.position.y) || 0.85 : 0.85;
    const hipsHeightScale = Math.min(1.3, Math.max(0.55, tgtHipsH / srcHipsH));

    const ctx: RetargetContext = {
      restPose,
      sourceBones,
      sourceRestWorld,
      targetMap,
      targetRestPose,
      targetSceneRotation,
      targetSceneRotationInverse,
      hipsHeightScale,
    };

    const wanted = new Set(clipNames);
    const result = new Map<string, THREE.AnimationClip>();
    for (const clip of libraryClips) {
      if (!wanted.has(clip.name)) continue;
      const retargeted = retargetSingleClip(clip, ctx);
      if (retargeted) result.set(clip.name, retargeted);
    }
    return result;
  } finally {
    vrm.scene.position.copy(savedPos);
    vrm.scene.rotation.copy(savedRot);
    vrm.scene.updateWorldMatrix(true, true);
  }
}

function retargetSingleClip(clip: THREE.AnimationClip, ctx: RetargetContext): THREE.AnimationClip | null {
  const quatTracks = new Map<string, THREE.KeyframeTrack>();
  let rootQuatTrack: THREE.KeyframeTrack | null = null;
  let hipsPosTrack: THREE.KeyframeTrack | null = null;

  for (const track of clip.tracks) {
    const parsed = THREE.PropertyBinding.parseTrackName(track.name);
    if (!parsed.nodeName) continue;
    if (parsed.nodeName === 'root' && parsed.propertyName === 'quaternion') {
      rootQuatTrack = track;
    } else if (parsed.propertyName === 'quaternion' && ctx.targetMap.has(parsed.nodeName)) {
      quatTracks.set(parsed.nodeName, track);
    } else if (parsed.propertyName === 'position' && parsed.nodeName === SOURCE_HIPS_BONE) {
      hipsPosTrack = track;
    }
  }

  const firstTrack = quatTracks.values().next().value;
  if (!firstTrack) return null;

  const times = firstTrack.times;
  const frameCount = times.length;
  const sourceFrameWorld = new Map<string, THREE.Quaternion>();
  const targetFrameWorld = new Map<string, THREE.Quaternion>();
  const outputValues = new Map<string, Float32Array>();

  const activeBones = ctx.sourceBones.filter((sb) => quatTracks.has(sb.sourceName));
  for (const sb of activeBones) {
    sourceFrameWorld.set(sb.sourceName, new THREE.Quaternion());
    targetFrameWorld.set(sb.sourceName, new THREE.Quaternion());
    outputValues.set(sb.sourceName, new Float32Array(frameCount * 4));
  }

  const frameRootQuat = new THREE.Quaternion();
  const frameLocal = new THREE.Quaternion();
  const sourceDeltaWorld = new THREE.Quaternion();
  const sourceRestInverse = new THREE.Quaternion();
  const targetFrameLocal = new THREE.Quaternion();
  const targetNormalized = new THREE.Quaternion();
  const targetParentFrameInv = new THREE.Quaternion();
  const targetRawLocalInv = new THREE.Quaternion();
  const targetParentRestInv = new THREE.Quaternion();

  for (let f = 0; f < frameCount; f += 1) {
    if (rootQuatTrack && rootQuatTrack.times.length === frameCount) {
      frameRootQuat.fromArray(rootQuatTrack.values, f * 4);
    } else {
      frameRootQuat.copy(ctx.restPose.rootQuaternion);
    }

    for (const sb of activeBones) {
      const restWorld = ctx.sourceRestWorld.get(sb.sourceName)!;
      const sourceParentFrame = sb.parentSourceName
        ? sourceFrameWorld.get(sb.parentSourceName)
        : frameRootQuat;
      const track = quatTracks.get(sb.sourceName)!;
      const idx = Math.min(f, track.times.length - 1) * 4;
      frameLocal.fromArray(track.values, idx);

      const frameWorld = sourceFrameWorld
        .get(sb.sourceName)!
        .copy(sourceParentFrame ?? frameRootQuat)
        .multiply(frameLocal);

      sourceDeltaWorld
        .copy(frameWorld)
        .multiply(sourceRestInverse.copy(restWorld).invert())
        .premultiply(ctx.targetSceneRotationInverse)
        .multiply(ctx.targetSceneRotation);

      const targetRestWorld = ctx.targetRestPose.rawWorld.get(sb.sourceName)!;
      const targetParentRestWorld = ctx.targetRestPose.parentRawWorld.get(sb.sourceName)!;
      const targetRawRestLocal = ctx.targetRestPose.rawLocal.get(sb.sourceName)!;
      const targetParentFrame = sb.parentSourceName
        ? targetFrameWorld.get(sb.parentSourceName)
        : targetParentRestWorld;

      const targetWorld = targetFrameWorld
        .get(sb.sourceName)!
        .copy(sourceDeltaWorld)
        .multiply(targetRestWorld);

      targetFrameLocal
        .copy(targetParentFrameInv.copy(targetParentFrame ?? targetParentRestWorld).invert())
        .multiply(targetWorld);

      targetNormalized
        .copy(targetParentRestWorld)
        .multiply(targetFrameLocal)
        .multiply(targetRawLocalInv.copy(targetRawRestLocal).invert())
        .multiply(targetParentRestInv.copy(targetParentRestWorld).invert())
        .toArray(outputValues.get(sb.sourceName)!, f * 4);
    }
  }

  const outTracks: THREE.KeyframeTrack[] = [];
  for (const [sourceName, values] of outputValues) {
    const target = ctx.targetMap.get(sourceName);
    const srcTrack = quatTracks.get(sourceName);
    if (!target || !srcTrack) continue;
    const t = new THREE.QuaternionKeyframeTrack(`${target.trackName}.quaternion`, times, values);
    t.setInterpolation(srcTrack.getInterpolation());
    outTracks.push(t);
  }

  // Carry over vertical + subtle lateral hips root motion (gives real human weight transfer!)
  if (hipsPosTrack) {
    const hipsTarget = ctx.targetMap.get(SOURCE_HIPS_BONE);
    const srcRestPos = ctx.restPose.positions.get(SOURCE_HIPS_BONE);
    if (hipsTarget && srcRestPos) {
      const posVals = new Float32Array(hipsPosTrack.values.length);
      const delta = new THREE.Vector3();
      const outPos = new THREE.Vector3();
      for (let i = 0; i < hipsPosTrack.values.length; i += 3) {
        delta
          .fromArray(hipsPosTrack.values, i)
          .sub(srcRestPos)
          .applyQuaternion(ctx.restPose.rootQuaternion)
          .applyQuaternion(ctx.targetSceneRotationInverse)
          .multiplyScalar(ctx.hipsHeightScale);
        // Keep root motion centered near the slap table (preserve natural Y crouch/weight shift & subtle X/Z lean)
        delta.x *= 0.45;
        delta.z *= 0.45;
        outPos.copy(hipsTarget.node.position).add(delta).toArray(posVals, i);
      }
      const pTrack = new THREE.VectorKeyframeTrack(`${hipsTarget.trackName}.position`, hipsPosTrack.times, posVals);
      pTrack.setInterpolation(hipsPosTrack.getInterpolation());
      outTracks.push(pTrack);
    }
  }

  return new THREE.AnimationClip(clip.name, clip.duration, outTracks);
}

/**
 * Measures the distance from the avatar's lowest foot/toe bone down to the actual shoe sole
 * in rest T-pose so we can mathematically plant shoes solidly on y=0 with ZERO floating!
 */
export function measureFootSoleOffset(vrm: VRM): number {
  vrm.scene.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(vrm.scene);
  const footNodes = ['leftToes', 'rightToes', 'leftFoot', 'rightFoot']
    .map((n) => vrm.humanoid.getRawBoneNode(n as VRMHumanBoneName))
    .filter((n): n is THREE.Object3D => Boolean(n));

  if (footNodes.length === 0 || !Number.isFinite(box.min.y)) return 0.06;
  const wp = new THREE.Vector3();
  let minBoneY = Infinity;
  for (const node of footNodes) {
    node.getWorldPosition(wp);
    if (wp.y < minBoneY) minBoneY = wp.y;
  }
  const offset = minBoneY - box.min.y;
  return Number.isFinite(offset) && offset > 0 && offset < 0.25 ? offset : 0.06;
}

const _footPos = new THREE.Vector3();

/**
 * Real-time Foot Grounding: shifts vrm.scene.position.y so the lowest shoe sole stays
 * solidly planted on floorY (zero sliding/floating feet during idle, crouch, or strikes!).
 */
export function groundVrmFeet(vrm: VRM, soleOffset: number, floorY = 0, allowLift = false): void {
  vrm.scene.updateWorldMatrix(true, true);
  const names: VRMHumanBoneName[] = ['leftToes', 'rightToes', 'leftFoot', 'rightFoot'];
  let lowestY = Infinity;
  for (const name of names) {
    const node = vrm.humanoid.getRawBoneNode(name);
    if (!node) continue;
    node.getWorldPosition(_footPos);
    if (_footPos.y < lowestY) lowestY = _footPos.y;
  }
  if (!Number.isFinite(lowestY)) return;
  const currentSoleY = lowestY - soleOffset;
  if (allowLift) {
    // Only prevent sinking below the floor (e.g., during jumps or airborne K.O.)
    if (currentSoleY < floorY) {
      vrm.scene.position.y += floorY - currentSoleY;
    }
  } else {
    // Plant lowest shoe directly onto the floor!
    vrm.scene.position.y += floorY - currentSoleY;
  }
}

/** Creates a soft realistic radial contact shadow disc under a character's shoes */
export function createContactShadow(radius = 0.42): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.016;
  return mesh;
}
