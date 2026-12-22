/**
 * Humanoid VRM Animation Retargeter & Foot-Grounding Utility
 *
 * Retargets 29 CC0 artist-authored human motion-capture clips from Mesh2Motion
 * (public/animations/m2m/*.glb, CC0 1.0 Universal) onto any VRM 0.x or VRM 1.0
 * humanoid avatar (full body + all 30 finger bones + grounded hips root motion).
 * Retargeting math adapted from norio/ecctrl-vrm (MIT License).
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {
  VRMHumanBoneParentMap,
  VRMRequiredHumanBoneName,
  type VRM,
  type VRMHumanBoneName,
} from '@pixiv/three-vrm';

const REST_POSE_CLIP_NAME = 'Rest_Pose';
const M2M_BASE = '/animations/m2m/';

/** Map from our clean typed GameClipName -> Mesh2Motion CC0 GLB filename */
const CLIP_FILE_MAP: Record<string, string> = {
  [REST_POSE_CLIP_NAME]: 'rest-pose.glb',
  Idle_Relaxed: 'idle-a.glb',
  Idle_FoldArms: 'idle-foldarms.glb',
  Idle_Fighter: 'fighting-idle.glb',
  Idle_Talking: 'idle-talking.glb',
  Idle_Hurt: 'idle-hurt.glb',
  Walk: 'walk.glb',
  Walk_Formal: 'walk-formal.glb',
  Jog: 'jog.glb',
  Prep_Clap: 'clapping.glb',
  Prep_PowerUp: 'power-up.glb',
  Prep_Hype: 'angry.glb',
  Slap_Double: 'one-hand-slash-combo.glb',
  Slap_Power: 'two-handed-horizontal-swing.glb',
  Slap_Cross: 'dual-wield-cross-slash.glb',
  Slap_Flurry: 'dual-wield-combo.glb',
  Slap_Skybreaker: 'jump-attack.glb',
  React_Stung: 'hit-head.glb',
  React_Stagger: 'hit-knockback.glb',
  React_Dizzy: 'dizzy.glb',
  React_Brush: 'idle-shakeoff.glb',
  React_Taunt: 'reject.glb',
  React_Insult: 'insult.glb',
  KO_Fall: 'death-a.glb',
  KO_Spin: 'death-spin-rm.glb',
  Victory: 'victory.glb',
  Victory_Pump: 'victory-fist-pump.glb',
  Dance: 'dance-body-roll.glb',
  Backflip: 'backflip.glb',
};

export const GAME_CLIP_NAMES = [
  'Idle_Relaxed',
  'Idle_FoldArms',
  'Idle_Fighter',
  'Idle_Talking',
  'Idle_Hurt',
  'Walk',
  'Walk_Formal',
  'Jog',
  'Prep_Clap',
  'Prep_PowerUp',
  'Prep_Hype',
  'Slap_Forehand',
  'Slap_Backhand',
  'Slap_Double',
  'Slap_Power',
  'Slap_Cross',
  'Slap_Flurry',
  'Slap_Skybreaker',
  'React_Stung',
  'React_Stagger',
  'React_Dizzy',
  'React_Brush',
  'React_Taunt',
  'React_Insult',
  'KO_Fall',
  'KO_Spin',
  'Victory',
  'Victory_Pump',
  'Dance',
  'Backflip',
] as const;

export type GameClipName = (typeof GAME_CLIP_NAMES)[number];

export const SOURCE_BONE_TO_HUMAN_BONE: Record<string, VRMHumanBoneName> = {
  pelvis: 'hips',
  spine_01: 'spine',
  spine_02: 'chest',
  spine_03: 'upperChest',
  neck_01: 'neck',
  head: 'head',
  clavicle_l: 'leftShoulder',
  upperarm_l: 'leftUpperArm',
  lowerarm_l: 'leftLowerArm',
  hand_l: 'leftHand',
  clavicle_r: 'rightShoulder',
  upperarm_r: 'rightUpperArm',
  lowerarm_r: 'rightLowerArm',
  hand_r: 'rightHand',
  thigh_l: 'leftUpperLeg',
  calf_l: 'leftLowerLeg',
  foot_l: 'leftFoot',
  ball_l: 'leftToes',
  thigh_r: 'rightUpperLeg',
  calf_r: 'rightLowerLeg',
  foot_r: 'rightFoot',
  ball_r: 'rightToes',
  thumb_01_l: 'leftThumbMetacarpal',
  thumb_02_l: 'leftThumbProximal',
  thumb_03_l: 'leftThumbDistal',
  index_01_l: 'leftIndexProximal',
  index_02_l: 'leftIndexIntermediate',
  index_03_l: 'leftIndexDistal',
  middle_01_l: 'leftMiddleProximal',
  middle_02_l: 'leftMiddleIntermediate',
  middle_03_l: 'leftMiddleDistal',
  ring_01_l: 'leftRingProximal',
  ring_02_l: 'leftRingIntermediate',
  ring_03_l: 'leftRingDistal',
  pinky_01_l: 'leftLittleProximal',
  pinky_02_l: 'leftLittleIntermediate',
  pinky_03_l: 'leftLittleDistal',
  thumb_01_r: 'rightThumbMetacarpal',
  thumb_02_r: 'rightThumbProximal',
  thumb_03_r: 'rightThumbDistal',
  index_01_r: 'rightIndexProximal',
  index_02_r: 'rightIndexIntermediate',
  index_03_r: 'rightIndexDistal',
  middle_01_r: 'rightMiddleProximal',
  middle_02_r: 'rightMiddleIntermediate',
  middle_03_r: 'rightMiddleDistal',
  ring_01_r: 'rightRingProximal',
  ring_02_r: 'rightRingIntermediate',
  ring_03_r: 'rightRingDistal',
  pinky_01_r: 'rightLittleProximal',
  pinky_02_r: 'rightLittleIntermediate',
  pinky_03_r: 'rightLittleDistal',
};

const SOURCE_HIPS_BONE = 'pelvis';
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

/**
 * Loads all 29 Mesh2Motion CC0 animation GLBs in parallel (~1.9 MB total),
 * using Three.js's built-in MeshoptDecoder, and slices crisp standalone
 * Slap_Forehand and Slap_Backhand clips from the upright 1-hand slash combo.
 */
export function loadSharedAnimationLibrary(): Promise<THREE.AnimationClip[]> {
  if (!sharedClipsPromise) {
    sharedClipsPromise = (async () => {
      await MeshoptDecoder.ready;
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);

      const entries = Object.entries(CLIP_FILE_MAP);
      const loaded = await Promise.all(
        entries.map(async ([clipName, file]) => {
          const gltf = await loader.loadAsync(`${M2M_BASE}${file}`);
          const srcClip = gltf.animations[0];
          if (!srcClip) return null;
          const cloned = srcClip.clone();
          cloned.name = clipName;
          return cloned;
        })
      );

      const clips = loaded.filter((c): c is THREE.AnimationClip => Boolean(c));

      // Slice crisp standalone upright Forehand & Backhand slaps from Slap_Double (1.75s)
      const doubleClip = clips.find((c) => c.name === 'Slap_Double');
      if (doubleClip) {
        // Forehand sweep: 0.00s -> 0.78s (peak cheek contact at ~0.46s)
        const forehand = THREE.AnimationUtils.subclip(doubleClip, 'Slap_Forehand', 0, 19, 24);
        // Backhand sweep: 0.75s -> 1.54s (peak cheek contact at ~0.28s)
        const backhand = THREE.AnimationUtils.subclip(doubleClip, 'Slap_Backhand', 18, 37, 24);
        clips.push(forehand, backhand);
      }

      return clips;
    })();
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
    rootQuaternion: new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2),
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
    // Note: in Blender Z-up pelvis rest pos, height is Z (~0.917m); rotate by rootQuat to read world Y!
    const srcHipsWorldY = srcHipsPos
      ? Math.abs(srcHipsPos.clone().applyQuaternion(restPose.rootQuaternion).y) || 0.92
      : 0.92;
    const tgtHipsH = tgtHipsNode ? Math.abs(tgtHipsNode.position.y) || 0.85 : 0.85;
    const hipsHeightScale = Math.min(1.3, Math.max(0.55, tgtHipsH / srcHipsWorldY));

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
        .normalize();

      const outArr = outputValues.get(sb.sourceName)!;
      // Hemisphere continuity guard: guarantee shortest-arc slerp with zero 360° flips!
      if (f > 0) {
        const prevOff = (f - 1) * 4;
        const dot =
          outArr[prevOff] * targetNormalized.x +
          outArr[prevOff + 1] * targetNormalized.y +
          outArr[prevOff + 2] * targetNormalized.z +
          outArr[prevOff + 3] * targetNormalized.w;
        if (dot < 0) {
          targetNormalized.set(
            -targetNormalized.x,
            -targetNormalized.y,
            -targetNormalized.z,
            -targetNormalized.w
          );
        }
      }
      targetNormalized.toArray(outArr, f * 4);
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

  // Carry over vertical + subtle lateral hips root motion (gives genuine human weight transfer!)
  if (hipsPosTrack) {
    const hipsTarget = ctx.targetMap.get(SOURCE_HIPS_BONE);
    const srcRestPos = ctx.restPose.positions.get(SOURCE_HIPS_BONE);
    if (hipsTarget && srcRestPos) {
      const posVals = new Float32Array(hipsPosTrack.values.length);
      const delta = new THREE.Vector3();
      const outPos = new THREE.Vector3();
      // Preserve natural lunge/recoil lean without letting root-motion clips walk off stage
      const isRootMotion = clip.name === 'KO_Spin' || clip.name === 'React_Stagger';
      const xzScale = isRootMotion ? 0.35 : 0.55;
      for (let i = 0; i < hipsPosTrack.values.length; i += 3) {
        delta
          .fromArray(hipsPosTrack.values, i)
          .sub(srcRestPos)
          .applyQuaternion(ctx.restPose.rootQuaternion)
          .applyQuaternion(ctx.targetSceneRotationInverse)
          .multiplyScalar(ctx.hipsHeightScale);
        delta.x = THREE.MathUtils.clamp(delta.x * xzScale, -0.45, 0.45);
        delta.z = THREE.MathUtils.clamp(delta.z * xzScale, -0.45, 0.45);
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
    if (currentSoleY < floorY) {
      vrm.scene.position.y += floorY - currentSoleY;
    }
  } else {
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
