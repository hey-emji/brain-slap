/**
 * CC0 3D Human Likeness Engine for BRAIN SLAP!
 *
 * Original runtime loader & animation retargeter driving the CC0-1.0 MakeHuman/MPFB2
 * rigged base mesh (92 body + facial likeness morphs, per-morph joint offsets,
 * _CCZONE body-zone garment masking, 8 hairstyles, 13 garments) with our 29 CC0
 * Mesh2Motion human fighting/slapping/reaction animation clips.
 */

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeletonScene } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AvatarConfig } from '../data/avatar';
import { loadM2MLibrary, type M2MClipName, type M2MLibraryBundle } from './m2mLibrary';

const CC0_BASE = '/models/cc0/';

export type HumanExpression =
  | 'neutral'
  | 'happy'
  | 'smug'
  | 'angry'
  | 'hurt'
  | 'stung'
  | 'dizzy'
  | 'surprised'
  | 'ko';

export interface PlayHumanClipOptions {
  loop?: boolean;
  fadeIn?: number;
  timeScale?: number;
  forceRestart?: boolean;
  clampWhenFinished?: boolean;
}

export interface HumanFaceState {
  expression: HumanExpression;
  bruiseLevel: number;
}

interface JointsData {
  version: number;
  rig: string;
  bones: Record<string, [number, number, number]>;
  morphs: Record<string, Record<string, [number, number, number]>>;
}

interface ClothingItemMeta {
  id: string;
  file: string;
  slot: string;
  hidesBodyZones?: string[];
  colors?: { primary?: string; secondary?: string };
}

interface ClothingMeta {
  bodyZones: Record<string, number>;
  items: ClothingItemMeta[];
}

export interface CC0HumanBundle {
  baseGltf: GLTF;
  joints: JointsData;
  clothingMeta: ClothingMeta;
  m2mBundle: M2MLibraryBundle;
  retargetedClips: Map<M2MClipName, THREE.AnimationClip>;
}

/**
 * Only the 23 core body/limb/head bones are retargeted from Mesh2Motion.
 * The 30 finger bones are driven natively in MakeHuman finger space so hands
 * never splay or twist into awkward claws.
 */
const CORE_RETARGET_BONES = new Set([
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'neck_01',
  'head',
  'clavicle_l',
  'upperarm_l',
  'lowerarm_l',
  'hand_l',
  'clavicle_r',
  'upperarm_r',
  'lowerarm_r',
  'hand_r',
  'thigh_l',
  'calf_l',
  'foot_l',
  'ball_l',
  'thigh_r',
  'calf_r',
  'foot_r',
  'ball_r',
]);

const FINGER_NAMES_BASE = ['index', 'middle', 'ring', 'pinky'] as const;

let cc0BundlePromise: Promise<CC0HumanBundle> | null = null;
const partGltfCache = new Map<string, Promise<GLTF>>();
const sharedGltfLoader = new GLTFLoader();

function loadCachedPart(filename: string): Promise<GLTF> {
  let p = partGltfCache.get(filename);
  if (!p) {
    p = sharedGltfLoader.loadAsync(`${CC0_BASE}${filename}`);
    partGltfCache.set(filename, p);
  }
  return p;
}

function captureWorldQuats(rootObj: THREE.Object3D): Map<string, THREE.Quaternion> {
  rootObj.updateMatrixWorld(true);
  const out = new Map<string, THREE.Quaternion>();
  const q = new THREE.Quaternion();
  rootObj.traverse((o) => {
    if (o.name) {
      o.getWorldQuaternion(q);
      out.set(o.name, q.clone());
    }
  });
  return out;
}

/**
 * Aligns MakeHuman's relaxed A-pose arms and legs to match Mesh2Motion's T-pose
 * rest limb directions so retargeted shoulders, elbows, wrists, hips, knees, and
 * ankles track the artist-authored mocap with exact anatomical alignment.
 */
function computeAlignedTargetRestWorldQuats(
  srcRestRoot: THREE.Object3D,
  tgtBaseScene: THREE.Object3D
): { alignedRestWorld: Map<string, THREE.Quaternion>; depthOrder: string[]; parentNames: Map<string, string> } {
  const tmpTgt = cloneSkeletonScene(tgtBaseScene);
  srcRestRoot.updateMatrixWorld(true);
  tmpTgt.updateMatrixWorld(true);

  const srcBones = new Map<string, THREE.Object3D>();
  const tgtBones = new Map<string, THREE.Object3D>();
  srcRestRoot.traverse((o) => {
    if (o.name) srcBones.set(o.name, o);
  });
  tmpTgt.traverse((o) => {
    if ((o as THREE.Bone).isBone) tgtBones.set(o.name, o);
  });

  const alignLimb = (boneName: string, childName: string) => {
    const sb = srcBones.get(boneName);
    const sc = srcBones.get(childName);
    const tb = tgtBones.get(boneName);
    const tc = tgtBones.get(childName);
    if (!sb || !sc || !tb || !tc || !tb.parent) return;

    srcRestRoot.updateMatrixWorld(true);
    tmpTgt.updateMatrixWorld(true);

    const sp = new THREE.Vector3();
    const scp = new THREE.Vector3();
    const tp = new THREE.Vector3();
    const tcp = new THREE.Vector3();
    sb.getWorldPosition(sp);
    sc.getWorldPosition(scp);
    tb.getWorldPosition(tp);
    tc.getWorldPosition(tcp);

    const sDir = scp.sub(sp).normalize();
    const tDir = tcp.sub(tp).normalize();
    if (sDir.lengthSq() < 1e-6 || tDir.lengthSq() < 1e-6) return;

    const qAlignWorld = new THREE.Quaternion().setFromUnitVectors(tDir, sDir);
    const qParent = new THREE.Quaternion();
    const qCurWorld = new THREE.Quaternion();
    tb.parent.getWorldQuaternion(qParent);
    tb.getWorldQuaternion(qCurWorld);

    const qNewWorld = qAlignWorld.multiply(qCurWorld);
    tb.quaternion.copy(qParent.invert().multiply(qNewWorld)).normalize();
    tmpTgt.updateMatrixWorld(true);
  };

  alignLimb('upperarm_l', 'lowerarm_l');
  alignLimb('lowerarm_l', 'hand_l');
  alignLimb('hand_l', 'middle_01_l');
  alignLimb('upperarm_r', 'lowerarm_r');
  alignLimb('lowerarm_r', 'hand_r');
  alignLimb('hand_r', 'middle_01_r');
  alignLimb('thigh_l', 'calf_l');
  alignLimb('calf_l', 'foot_l');
  alignLimb('foot_l', 'ball_l');
  alignLimb('thigh_r', 'calf_r');
  alignLimb('calf_r', 'foot_r');
  alignLimb('foot_r', 'ball_r');

  const alignedRestWorld = captureWorldQuats(tmpTgt);

  const depthOf = (obj: THREE.Object3D): number => {
    let d = 0;
    let p = obj.parent;
    while (p) {
      d++;
      p = p.parent;
    }
    return d;
  };

  const shared = Array.from(CORE_RETARGET_BONES).filter((n) => tgtBones.has(n) && srcBones.has(n));
  shared.sort((a, b) => depthOf(tgtBones.get(a)!) - depthOf(tgtBones.get(b)!));

  const parentNames = new Map<string, string>();
  for (const n of shared) {
    const pName = tgtBones.get(n)?.parent?.name;
    if (pName) parentNames.set(n, pName);
  }

  return { alignedRestWorld, depthOrder: shared, parentNames };
}

/**
 * Pre-retargets all 29 Mesh2Motion clips once onto MakeHuman's 53-bone rig.
 */
function buildRetargetedClipLibrary(
  m2mBundle: M2MLibraryBundle,
  baseScene: THREE.Object3D
): Map<M2MClipName, THREE.AnimationClip> {
  const srcRestRoot = cloneSkeletonScene(m2mBundle.restScene);
  const srcRestWorld = captureWorldQuats(srcRestRoot);
  const { alignedRestWorld, depthOrder, parentNames } = computeAlignedTargetRestWorldQuats(
    srcRestRoot,
    baseScene
  );

  // Measure pelvis rest local height on source for clean relative vertical motion transfer
  const srcPelvisRest = new THREE.Vector3();
  srcRestRoot.traverse((o) => {
    if (o.name === 'pelvis') srcPelvisRest.copy(o.position);
  });

  // Capture pristine target local rest quaternions so EVERY clip's frame-0 aligns
  // to the exact same quaternion hemisphere (prevents 180-deg limb twisting during crossFadeTo!)
  const tgtRestLocalQuats = new Map<string, THREE.Quaternion>();
  baseScene.traverse((o) => {
    if ((o as THREE.Bone).isBone) {
      tgtRestLocalQuats.set(o.name, o.quaternion.clone());
    }
  });

  // Base static world quats for non-animated ancestors (Root, etc.)
  const baseAncestorWorld = captureWorldQuats(baseScene);

  const qSrcWorld = new THREE.Quaternion();
  const qSrcRestInv = new THREE.Quaternion();
  const qDeltaWorld = new THREE.Quaternion();
  const qTgtDesiredWorld = new THREE.Quaternion();
  const qParentWorld = new THREE.Quaternion();
  const qLocal = new THREE.Quaternion();
  const tgtAnimWorld = new Map<string, THREE.Quaternion>();

  const outClips = new Map<M2MClipName, THREE.AnimationClip>();

  for (const [clipName, srcClip] of m2mBundle.clips.entries()) {
    // Use a pristine fresh clone of srcRestRoot per clip so zero transforms leak across clips
    const clipSrcRoot = cloneSkeletonScene(m2mBundle.restScene);
    const srcBones = new Map<string, THREE.Object3D>();
    clipSrcRoot.traverse((o) => {
      if ((o as THREE.Bone).isBone) srcBones.set(o.name, o);
    });

    const duration = Math.max(0.05, srcClip.duration);
    const fps = 24;
    const frames = Math.max(2, Math.ceil(duration * fps) + 1);
    const times = new Float32Array(frames);

    const quatBuffers = new Map<string, Float32Array>();
    for (const n of depthOrder) {
      quatBuffers.set(n, new Float32Array(frames * 4));
    }
    const pelvisDeltaBuf = new Float32Array(frames * 3);

    const mixer = new THREE.AnimationMixer(clipSrcRoot);
    const action = mixer.clipAction(srcClip);
    action.play();

    // Determine pelvis local-position delta scale (MakeHuman pelvis ~0.874m vs M2M ~0.917m)
    const pelvisScale = 0.94;
    const pelvisBoneSrc = srcBones.get('pelvis');

    for (let f = 0; f < frames; f++) {
      const t = Math.min(duration, (f / (frames - 1)) * duration);
      times[f] = t;
      mixer.setTime(t);
      clipSrcRoot.updateMatrixWorld(true);

      // Pelvis local displacement delta (stored in a custom track applied relative to morphed rest pelvis)
      if (pelvisBoneSrc) {
        pelvisDeltaBuf[f * 3 + 0] = (pelvisBoneSrc.position.x - srcPelvisRest.x) * pelvisScale;
        pelvisDeltaBuf[f * 3 + 1] = (pelvisBoneSrc.position.y - srcPelvisRest.y) * pelvisScale;
        pelvisDeltaBuf[f * 3 + 2] = (pelvisBoneSrc.position.z - srcPelvisRest.z) * pelvisScale;
      }

      tgtAnimWorld.clear();
      for (const [k, v] of baseAncestorWorld.entries()) {
        if (!CORE_RETARGET_BONES.has(k)) tgtAnimWorld.set(k, v);
      }

      for (const name of depthOrder) {
        const sb = srcBones.get(name)!;
        sb.getWorldQuaternion(qSrcWorld);
        const qSrcRest = srcRestWorld.get(name);
        const qTgtRest = alignedRestWorld.get(name);
        if (!qSrcRest || !qTgtRest) continue;

        qSrcRestInv.copy(qSrcRest).invert();
        qDeltaWorld.copy(qSrcWorld).multiply(qSrcRestInv);
        qTgtDesiredWorld.copy(qDeltaWorld).multiply(qTgtRest);

        const pName = parentNames.get(name);
        if (pName && tgtAnimWorld.has(pName)) {
          qParentWorld.copy(tgtAnimWorld.get(pName)!);
        } else {
          qParentWorld.identity();
        }

        qLocal.copy(qParentWorld).invert().multiply(qTgtDesiredWorld).normalize();
        const arr = quatBuffers.get(name)!;

        // Align frame 0 against pristine target rest quat (canonical hemisphere across ALL 29 clips!)
        // and align subsequent frames continuously against previous frame for smooth SLERP.
        if (f === 0) {
          const restQ = tgtRestLocalQuats.get(name);
          if (restQ && qLocal.dot(restQ) < 0) {
            qLocal.x = -qLocal.x;
            qLocal.y = -qLocal.y;
            qLocal.z = -qLocal.z;
            qLocal.w = -qLocal.w;
          }
        } else {
          const dot =
            arr[(f - 1) * 4 + 0] * qLocal.x +
            arr[(f - 1) * 4 + 1] * qLocal.y +
            arr[(f - 1) * 4 + 2] * qLocal.z +
            arr[(f - 1) * 4 + 3] * qLocal.w;
          if (dot < 0) {
            qLocal.x = -qLocal.x;
            qLocal.y = -qLocal.y;
            qLocal.z = -qLocal.z;
            qLocal.w = -qLocal.w;
          }
        }
        arr[f * 4 + 0] = qLocal.x;
        arr[f * 4 + 1] = qLocal.y;
        arr[f * 4 + 2] = qLocal.z;
        arr[f * 4 + 3] = qLocal.w;

        tgtAnimWorld.set(name, qTgtDesiredWorld.clone());
      }
    }

    mixer.stopAllAction();

    const tracks: THREE.KeyframeTrack[] = [];
    for (const name of depthOrder) {
      tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, quatBuffers.get(name)!));
    }
    // Store pelvis displacement delta on a lightweight helper node `PelvisDelta` so it
    // never overwrites morphed tall/short pelvis rest height!
    tracks.push(new THREE.VectorKeyframeTrack('PelvisDelta.position', times, pelvisDeltaBuf));

    outClips.set(clipName, new THREE.AnimationClip(clipName, duration, tracks));
  }

  return outClips;
}

export function loadCC0HumanBundle(): Promise<CC0HumanBundle> {
  if (!cc0BundlePromise) {
    cc0BundlePromise = (async () => {
      const [baseGltf, joints, clothingMeta, m2mBundle] = await Promise.all([
        sharedGltfLoader.loadAsync(`${CC0_BASE}base_body.glb`),
        fetch(`${CC0_BASE}base_body.joints.json`).then((r) => r.json() as Promise<JointsData>),
        fetch(`${CC0_BASE}clothing.json`).then((r) => r.json() as Promise<ClothingMeta>),
        loadM2MLibrary(),
      ]);

      const retargetedClips = buildRetargetedClipLibrary(m2mBundle, baseGltf.scene);
      return { baseGltf, joints, clothingMeta, m2mBundle, retargetedClips };
    })();
  }
  return cc0BundlePromise;
}

export function preloadCC0HumanBundle(): void {
  void loadCC0HumanBundle().catch(() => {});
}

function applyMaterialTint(mat: THREE.Material, hex: string): void {
  const std = mat as THREE.MeshStandardMaterial;
  if (!std.color) return;
  const gain = (mat.userData?.tint?.gain as number | undefined) ?? 1.0;
  const c = new THREE.Color(hex);
  c.multiplyScalar(gain);
  std.color.copy(c);
  std.needsUpdate = true;
}

/**
 * Computes the complete 92-target MakeHuman morph weight map (including all
 * pairwise corrective morphs!) from our player-friendly AvatarConfig sliders.
 */
function computeMorphWeights(cfg: AvatarConfig): Record<string, number> {
  const w: Record<string, number> = {};

  const gMale = cfg.gender === 'masculine' ? 1.0 : 0.0;
  const gFemale = cfg.gender === 'feminine' ? 1.0 : 0.0;
  if (gMale > 0) w.gender_male = gMale;
  if (gFemale > 0) w.gender_female = gFemale;

  const weightNorm = THREE.MathUtils.clamp(cfg.weight / 100, 0, 1);
  const wMin = weightNorm < 0.5 ? (0.5 - weightNorm) * 2 : 0;
  const wMax = weightNorm > 0.5 ? (weightNorm - 0.5) * 2 : 0;
  if (wMin > 0) w.weight_min = wMin;
  if (wMax > 0) w.weight_max = wMax;

  const muscleNorm = THREE.MathUtils.clamp(cfg.muscle / 100, 0, 1);
  const mMin = muscleNorm < 0.5 ? (0.5 - muscleNorm) * 2 : 0;
  const mMax = muscleNorm > 0.5 ? (muscleNorm - 0.5) * 2 : 0;
  if (mMin > 0) w.muscle_min = mMin;
  if (mMax > 0) w.muscle_max = mMax;

  const heightNorm = THREE.MathUtils.clamp(cfg.height / 100, 0, 1);
  const hShort = heightNorm < 0.5 ? (0.5 - heightNorm) * 2 * 0.85 : 0;
  const hTall = heightNorm > 0.5 ? (heightNorm - 0.5) * 2 * 0.85 : 0;
  if (hShort > 0) w.height_short = hShort;
  if (hTall > 0) w.height_tall = hTall;

  const ageOld = THREE.MathUtils.clamp((cfg.age - 15) / 85, 0, 0.85);
  if (ageOld > 0) w.age_old = ageOld;

  // Pairwise MakeHuman corrective morphs (prevents pinching/ballooning at extremes!)
  if (gMale * wMin > 0) w.corr_gender_male__weight_min = gMale * wMin;
  if (gMale * wMax > 0) w.corr_gender_male__weight_max = gMale * wMax;
  if (gMale * mMin > 0) w.corr_gender_male__muscle_min = gMale * mMin;
  if (gMale * mMax > 0) w.corr_gender_male__muscle_max = gMale * mMax;
  if (gMale * ageOld > 0) w.corr_gender_male__age_old = gMale * ageOld;

  if (gFemale * wMin > 0) w.corr_gender_female__weight_min = gFemale * wMin;
  if (gFemale * wMax > 0) w.corr_gender_female__weight_max = gFemale * wMax;
  if (gFemale * mMin > 0) w.corr_gender_female__muscle_min = gFemale * mMin;
  if (gFemale * mMax > 0) w.corr_gender_female__muscle_max = gFemale * mMax;
  if (gFemale * ageOld > 0) w.corr_gender_female__age_old = gFemale * ageOld;

  if (wMax * mMax > 0) w.corr_weight_max__muscle_max = wMax * mMax;
  if (wMax * mMin > 0) w.corr_weight_max__muscle_min = wMax * mMin;
  if (wMin * mMax > 0) w.corr_weight_min__muscle_max = wMin * mMax;
  if (wMin * mMin > 0) w.corr_weight_min__muscle_min = wMin * mMin;

  // Real sculpted facial likeness morph pairs (0..100, 50 = neutral)
  const addPair = (val: number, decrKey: string, incrKey: string, strength = 0.95) => {
    const n = THREE.MathUtils.clamp(val / 100, 0, 1);
    if (n < 0.5) w[decrKey] = (0.5 - n) * 2 * strength;
    else if (n > 0.5) w[incrKey] = (n - 0.5) * 2 * strength;
  };

  addPair(cfg.jawWidth, 'face_jaw_width_decr', 'face_jaw_width_incr');
  addPair(cfg.chinShape, 'face_chin_decr', 'face_chin_incr');
  addPair(cfg.cheekbones, 'face_cheekbones_decr', 'face_cheekbones_incr');
  addPair(cfg.eyeSize, 'face_eye_size_decr', 'face_eye_size_incr', 0.85);
  addPair(cfg.eyeTilt, 'face_eye_tilt_decr', 'face_eye_tilt_incr', 0.85);
  addPair(cfg.noseWidth, 'face_nose_width_decr', 'face_nose_width_incr');
  addPair(cfg.noseLength, 'face_nose_length_decr', 'face_nose_length_incr');
  addPair(cfg.lipFullness, 'face_lips_decr', 'face_lips_incr');
  addPair(cfg.mouthWidth, 'face_mouth_width_decr', 'face_mouth_width_incr');

  return w;
}

export class CC0HumanAvatar {
  public readonly root = new THREE.Group();
  public readonly rig: THREE.Group;
  public readonly skeleton: THREE.Skeleton;
  public readonly bones = new Map<string, THREE.Bone>();
  public readonly mixer: THREE.AnimationMixer;
  public config: AvatarConfig;
  public readonly face: HumanFaceState = { expression: 'neutral', bruiseLevel: 0 };

  private readonly bundle: CC0HumanBundle;
  private readonly pelvisDeltaNode = new THREE.Object3D();
  private readonly bodyMeshes: THREE.SkinnedMesh[] = [];
  private readonly attachedParts = new Map<string, THREE.SkinnedMesh[]>();
  private bodyBaseMesh: THREE.SkinnedMesh | null = null;
  private originalBodyIndex: Uint16Array | Uint32Array | null = null;

  // Rest-pose snapshots for exact joint offset solving & native finger posing
  private readonly restLocalQuats = new Map<string, THREE.Quaternion>();
  private readonly restLocalPositions = new Map<string, THREE.Vector3>();
  private readonly restWorldQuats = new Map<string, THREE.Quaternion>();
  private readonly boneDepthOrder: THREE.Bone[] = [];
  private morphedPelvisRestLocal = new THREE.Vector3();

  private readonly actions = new Map<M2MClipName, THREE.AnimationAction>();
  private currentAction: THREE.AnimationAction | null = null;
  private currentClipName: M2MClipName | null = null;

  private readonly cheekBruiseLeft: THREE.Mesh;
  private readonly cheekBruiseRight: THREE.Mesh;
  private readonly cheekBruiseMatL: THREE.MeshBasicMaterial;
  private readonly cheekBruiseMatR: THREE.MeshBasicMaterial;
  private readonly bruiseSide: 1 | -1;

  private blinkTimer = 2.6 + Math.random() * 2.2;
  private blinkValue = 0;
  private squashAmt = 0;
  private squashDir = 1;
  private impulseVelX = 0;
  private impulseVelZ = 0;
  private leanX = 0;
  private leanZ = 0;
  private currentPartKey = '';
  private partLoadSeq = 0;
  private pendingSyncPromise: Promise<void> = Promise.resolve();
  private disposed = false;

  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpQuatA = new THREE.Quaternion();
  private readonly tmpQuatB = new THREE.Quaternion();

  constructor(config: AvatarConfig, bundle: CC0HumanBundle, facingSign: 1 | -1 = 1) {
    this.config = { ...config };
    this.bundle = bundle;
    this.bruiseSide = facingSign;

    this.rig = cloneSkeletonScene(bundle.baseGltf.scene) as THREE.Group;
    this.root.add(this.rig);

    this.pelvisDeltaNode.name = 'PelvisDelta';
    this.rig.add(this.pelvisDeltaNode);

    let mainSkeleton: THREE.Skeleton | null = null;
    this.rig.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = o as THREE.SkinnedMesh;
        sm.material = Array.isArray(sm.material)
          ? sm.material.map((m) => m.clone())
          : sm.material.clone();
        sm.castShadow = false;
        sm.receiveShadow = false;
        sm.frustumCulled = false;
        if (!mainSkeleton) mainSkeleton = sm.skeleton;
        if (sm.name === 'base') {
          this.bodyBaseMesh = sm;
          const idx = sm.geometry.getIndex();
          if (idx) {
            this.originalBodyIndex =
              idx.array instanceof Uint32Array
                ? new Uint32Array(idx.array)
                : new Uint16Array(idx.array);
          }
          // Clone geometry so per-instance _CCZONE triangle hiding never mutates cached base
          sm.geometry = sm.geometry.clone();
        }
        this.bodyMeshes.push(sm);
      }
    });

    if (!mainSkeleton) {
      throw new Error('CC0 base_body.glb missing SkinnedMesh skeleton');
    }
    this.skeleton = mainSkeleton;

    // Unify all body sub-meshes (Body, Eyebrows, Eyelashes, Eyes, Teeth, Tongue) onto ONE shared skeleton!
    for (const sm of this.bodyMeshes) {
      if (sm.skeleton !== this.skeleton) {
        sm.bind(this.skeleton, new THREE.Matrix4());
      }
    }

    for (const b of this.skeleton.bones) {
      this.bones.set(b.name, b);
    }

    // Snapshot pristine rest transforms in hierarchy order
    this.rig.updateMatrixWorld(true);
    const depthOf = (obj: THREE.Object3D): number => {
      let d = 0;
      let p = obj.parent;
      while (p) {
        d++;
        p = p.parent;
      }
      return d;
    };
    this.boneDepthOrder = [...this.skeleton.bones].sort((a, b) => depthOf(a) - depthOf(b));
    for (const b of this.boneDepthOrder) {
      this.restLocalQuats.set(b.name, b.quaternion.clone());
      this.restLocalPositions.set(b.name, b.position.clone());
      const wq = new THREE.Quaternion();
      b.getWorldQuaternion(wq);
      this.restWorldQuats.set(b.name, wq);
    }
    const pelvisBone = this.bones.get('pelvis');
    if (pelvisBone) this.morphedPelvisRestLocal.copy(pelvisBone.position);

    // Subtle anatomical cheek slap redness / bruise overlay attached to head bone
    const bruiseTex = this.createSoftBruiseTexture();
    const bruiseGeo = new THREE.CircleGeometry(0.036, 20);
    this.cheekBruiseMatL = new THREE.MeshBasicMaterial({
      map: bruiseTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.cheekBruiseMatR = this.cheekBruiseMatL.clone();
    this.cheekBruiseLeft = new THREE.Mesh(bruiseGeo, this.cheekBruiseMatL);
    this.cheekBruiseRight = new THREE.Mesh(bruiseGeo, this.cheekBruiseMatR);

    const headBone = this.bones.get('head');
    if (headBone) {
      this.cheekBruiseLeft.position.set(0.056, 0.052, 0.068);
      this.cheekBruiseLeft.rotation.y = 0.65;
      this.cheekBruiseRight.position.set(-0.056, 0.052, 0.068);
      this.cheekBruiseRight.rotation.y = -0.65;
      headBone.add(this.cheekBruiseLeft);
      headBone.add(this.cheekBruiseRight);
    }

    this.mixer = new THREE.AnimationMixer(this.rig);
    for (const [name, clip] of bundle.retargetedClips.entries()) {
      this.actions.set(name, this.mixer.clipAction(clip));
    }

    // Apply morphs, joint offsets, skin/eye colors, and start async attachment of hair + clothing
    this.applyMorphsAndTints();
    this.pendingSyncPromise = this.syncEquipmentMeshes();
  }

  private createSoftBruiseTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(220, 38, 62, 0.85)');
    g.addColorStop(0.55, 'rgba(180, 34, 88, 0.45)');
    g.addColorStop(1, 'rgba(140, 24, 96, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Returns active garment IDs (including automatic matching underwear so there
   * are never gaps under shorts/skirts/collars).
   */
  private getActiveClothingIds(): string[] {
    const ids: string[] = [];
    if (this.config.gender === 'feminine') {
      ids.push('panties');
    } else {
      ids.push('briefs');
    }

    const top = this.config.topStyle;
    ids.push(top);

    // Dress covers torso + legs cleanly; skip separate jeans/shorts under dress
    if (top !== 'dress') {
      ids.push(this.config.bottomStyle);
    }
    ids.push(this.config.shoeStyle);
    return ids;
  }

  /**
   * Live update called when user drags sliders or changes colors/clothes in the Creator Studio.
   * Morphs, joint offsets, and tints update in <1ms with zero flicker; only mesh swaps load async.
   */
  public applyConfig(nextConfig: AvatarConfig): Promise<void> {
    this.config = { ...nextConfig };
    this.applyMorphsAndTints();
    const partKey = `${this.config.gender}|${this.config.hairStyle}|${this.config.topStyle}|${this.config.bottomStyle}|${this.config.shoeStyle}`;
    if (partKey !== this.currentPartKey) {
      this.pendingSyncPromise = this.syncEquipmentMeshes();
      return this.pendingSyncPromise;
    }
    return this.pendingSyncPromise;
  }

  /**
   * Ensures hair + garments are loaded and bound cleanly to the shared skeleton.
   * Await this before taking a screenshot or starting an arena intro if needed.
   */
  public async waitUntilReady(): Promise<void> {
    await this.pendingSyncPromise;
  }

  private async syncEquipmentMeshes(): Promise<void> {
    const seq = ++this.partLoadSeq;
    const partKey = `${this.config.gender}|${this.config.hairStyle}|${this.config.topStyle}|${this.config.bottomStyle}|${this.config.shoeStyle}`;
    this.currentPartKey = partKey;

    const desired: Array<{ slot: string; file: string; color?: string; isHair?: boolean }> = [];
    if (this.config.hairStyle !== 'bald') {
      desired.push({
        slot: 'hair',
        file: `hair_${this.config.hairStyle}.glb`,
        color: this.config.hairColor,
        isHair: true,
      });
    }

    const clothIds = this.getActiveClothingIds();
    for (const id of clothIds) {
      let color: string | undefined;
      if (id === this.config.topStyle) color = this.config.topColor;
      else if (id === this.config.bottomStyle) color = this.config.bottomColor;
      else if (id === this.config.shoeStyle) color = this.config.shoeColor;
      else if (id === 'briefs' || id === 'panties' || id === 'bra') color = '#262934';

      desired.push({
        slot: `cloth_${id}`,
        file: `clothing_${id}.glb`,
        color,
        isHair: false,
      });
    }

    const loaded = await Promise.all(
      desired.map(async (item) => ({
        item,
        gltf: await loadCachedPart(item.file),
      }))
    );

    if (this.disposed || seq !== this.partLoadSeq) return;

    // Remove old attached meshes cleanly
    for (const meshes of this.attachedParts.values()) {
      for (const m of meshes) {
        this.rig.remove(m);
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mt of mats) mt.dispose();
      }
    }
    this.attachedParts.clear();

    // Attach new hair & clothing meshes directly bound to the base skeleton
    for (const { item, gltf } of loaded) {
      const cloned = cloneSkeletonScene(gltf.scene);
      const added: THREE.SkinnedMesh[] = [];
      cloned.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
          added.push(o as THREE.SkinnedMesh);
        }
      });

      for (const sm of added) {
        sm.material = Array.isArray(sm.material)
          ? sm.material.map((m) => m.clone())
          : sm.material.clone();
        const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
        for (const mt of mats) {
          const std = mt as THREE.MeshStandardMaterial;
          if (item.color) applyMaterialTint(mt, item.color);
          if (item.isHair) {
            std.side = THREE.DoubleSide;
            std.alphaTest = 0.38;
            std.roughness = 0.68;
            std.metalness = 0.04;
          } else {
            std.roughness = item.slot.includes('shoes') || item.slot.includes('boots') ? 0.52 : 0.82;
            std.metalness = 0.04;
          }
        }
        sm.bind(this.skeleton, new THREE.Matrix4());
        sm.castShadow = false;
        sm.receiveShadow = false;
        sm.frustumCulled = false;
        this.rig.add(sm);
      }
      this.attachedParts.set(item.slot, added);
    }

    // Re-apply _CCZONE hiding + morph weights + tints onto the newly attached meshes!
    this.applyBodyZoneMasking(clothIds);
    this.applyMorphsAndTints();
  }

  /**
   * Hides body triangles covered by worn clothing using the CC0 `_CCZONE` vertex
   * bitmask so zero skin pokes through jeans, shirts, sleeves, or shoes on any build.
   */
  private applyBodyZoneMasking(clothIds: string[]): void {
    if (!this.bodyBaseMesh || !this.originalBodyIndex) return;
    const meta = this.bundle.clothingMeta;
    let hideMask = 0;

    for (const id of clothIds) {
      const item = meta.items.find((x) => x.id === id);
      if (!item?.hidesBodyZones) continue;
      for (const z of item.hidesBodyZones) {
        hideMask |= meta.bodyZones[z] ?? 0;
      }
    }

    const geom = this.bodyBaseMesh.geometry;
    const zoneAttr = geom.getAttribute('_cczone') || geom.getAttribute('_CCZONE');
    if (!zoneAttr) return;

    if (!hideMask) {
      geom.setIndex(Array.from(this.originalBodyIndex));
      return;
    }

    const src = this.originalBodyIndex;
    const visible: number[] = [];
    for (let i = 0; i < src.length; i += 3) {
      const a = src[i];
      const b = src[i + 1];
      const c = src[i + 2];
      const inA = (zoneAttr.getX(a) & hideMask) !== 0 ? 1 : 0;
      const inB = (zoneAttr.getX(b) & hideMask) !== 0 ? 1 : 0;
      const inC = (zoneAttr.getX(c) & hideMask) !== 0 ? 1 : 0;
      // Hide triangles with 2+ covered vertices to eliminate hem/knee/shin poke-through cleanly
      if (inA + inB + inC >= 2) continue;
      visible.push(a, b, c);
    }
    geom.setIndex(visible);
  }

  /**
   * Applies all 92 MakeHuman morph targets, updates exact per-morph joint offsets
   * from `base_body.joints.json`, recalculates skeleton bind inverses, and updates
   * skin/eye/hair/clothing material colors.
   */
  private applyMorphsAndTints(): void {
    const weights = computeMorphWeights(this.config);

    // 1. Apply morph weights to body + all attached hair/clothing meshes
    const allMeshes: THREE.SkinnedMesh[] = [...this.bodyMeshes];
    for (const arr of this.attachedParts.values()) {
      for (const m of arr) allMeshes.push(m);
    }

    for (const mesh of allMeshes) {
      const dict = mesh.morphTargetDictionary;
      const infl = mesh.morphTargetInfluences;
      if (!dict || !infl) continue;
      infl.fill(0);
      for (const [k, v] of Object.entries(weights)) {
        if (k in dict) infl[dict[k]] = v;
      }
    }

    // 2. Apply exact per-morph joint offsets from base_body.joints.json so joints stay
    // anatomically locked to shoulders, elbows, knees, ankles, and head across all builds!
    this.solveMorphedJointPositions(weights);

    // 3. Apply natural skin, iris, brow, hair, and clothing tints
    for (const mesh of this.bodyMeshes) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (m.name === 'Skin') {
          applyMaterialTint(m, this.config.skinTone);
          std.roughness = 0.56;
          std.metalness = 0.02;
          // Subtle polygonOffset pushes skin slightly behind garments at close seams
          std.polygonOffset = true;
          std.polygonOffsetFactor = 1;
          std.polygonOffsetUnits = 1;
        } else if (m.name === 'Iris') {
          applyMaterialTint(m, this.config.eyeColor);
        } else if (m.name === 'Eyebrow' || m.name === 'Eyelash') {
          applyMaterialTint(m, this.config.hairColor);
        }
      }
    }

    // Re-tint attached hair & clothes live
    for (const [slot, meshes] of this.attachedParts.entries()) {
      let hex: string | null = null;
      if (slot === 'hair') hex = this.config.hairColor;
      else if (slot === `cloth_${this.config.topStyle}`) hex = this.config.topColor;
      else if (slot === `cloth_${this.config.bottomStyle}`) hex = this.config.bottomColor;
      else if (slot === `cloth_${this.config.shoeStyle}`) hex = this.config.shoeColor;
      if (!hex) continue;

      for (const sm of meshes) {
        const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
        for (const mt of mats) applyMaterialTint(mt, hex);
      }
    }

    // 4. Anatomically accurate subtle hand scaling (0.98x - 1.12x)
    const handScale = 0.98 + THREE.MathUtils.clamp(this.config.handSize / 100, 0, 1) * 0.14;
    const handL = this.bones.get('hand_l');
    const handR = this.bones.get('hand_r');
    if (handL) handL.scale.setScalar(handScale);
    if (handR) handR.scale.setScalar(handScale);
  }

  private solveMorphedJointPositions(weights: Record<string, number>): void {
    const jData = this.bundle.joints;
    if (!jData?.bones) return;

    // Save root & rig world transforms AND current animated bone quaternions!
    // Bone inverses MUST be calculated in pure local identity space (never with Arena X/yaw baked in).
    const savedRootPos = this.root.position.clone();
    const savedRootQuat = this.root.quaternion.clone();
    const savedRootScale = this.root.scale.clone();
    const savedRigPos = this.rig.position.clone();
    const savedRigQuat = this.rig.quaternion.clone();
    const savedRigScale = this.rig.scale.clone();

    this.root.position.set(0, 0, 0);
    this.root.quaternion.identity();
    this.root.scale.set(1, 1, 1);
    this.rig.position.set(0, 0, 0);
    this.rig.quaternion.identity();
    this.rig.scale.set(1, 1, 1);

    const savedQuats = new Map<string, THREE.Quaternion>();
    for (const b of this.boneDepthOrder) {
      savedQuats.set(b.name, b.quaternion.clone());
      const rq = this.restLocalQuats.get(b.name);
      if (rq) b.quaternion.copy(rq);
    }

    // Compute morphed world position for every bone
    const worldPos = new Map<string, THREE.Vector3>();
    for (const [bName, baseCoords] of Object.entries(jData.bones)) {
      let x = baseCoords[0];
      let y = baseCoords[1];
      let z = baseCoords[2];
      for (const [mName, w] of Object.entries(weights)) {
        if (w <= 1e-4) continue;
        const mDeltas = jData.morphs[mName];
        const d = mDeltas?.[bName];
        if (!d) continue;
        x += w * d[0];
        y += w * d[1];
        z += w * d[2];
      }
      worldPos.set(bName, new THREE.Vector3(x, y, z));
    }

    // Convert morphed world positions into each bone's local translation relative to parent rest world quat
    const invParentQ = new THREE.Quaternion();
    const diff = new THREE.Vector3();
    for (const b of this.boneDepthOrder) {
      if (b.name === 'Root') {
        const orig = this.restLocalPositions.get('Root');
        if (orig) b.position.copy(orig);
        continue;
      }
      const pName = b.parent?.name;
      const wp = worldPos.get(b.name);
      const pWp = pName ? worldPos.get(pName) : undefined;
      const pRestQ = pName ? this.restWorldQuats.get(pName) : undefined;
      if (wp && pWp && pRestQ) {
        diff.copy(wp).sub(pWp);
        invParentQ.copy(pRestQ).invert();
        diff.applyQuaternion(invParentQ);
        b.position.copy(diff);
      }
    }

    const pelvisBone = this.bones.get('pelvis');
    if (pelvisBone) {
      this.morphedPelvisRestLocal.copy(pelvisBone.position);
    }

    // Recompute skinning bind inverses cleanly in identity local space!
    const savedParent = this.root.parent;
    if (savedParent) savedParent.remove(this.root);
    this.root.updateMatrixWorld(true);
    this.skeleton.calculateInverses();
    for (const sm of this.bodyMeshes) sm.bindMatrix.identity();
    for (const arr of this.attachedParts.values()) {
      for (const sm of arr) sm.bindMatrix.identity();
    }
    if (savedParent) savedParent.add(this.root);

    // Restore root, rig, and animated pose quaternions
    this.root.position.copy(savedRootPos);
    this.root.quaternion.copy(savedRootQuat);
    this.root.scale.copy(savedRootScale);
    this.rig.position.copy(savedRigPos);
    this.rig.quaternion.copy(savedRigQuat);
    this.rig.scale.copy(savedRigScale);

    for (const b of this.boneDepthOrder) {
      const sq = savedQuats.get(b.name);
      if (sq) b.quaternion.copy(sq);
    }
    this.root.updateMatrixWorld(true);
  }

  public get activeClip(): M2MClipName | null {
    return this.currentClipName;
  }

  public play(name: M2MClipName, opts: PlayHumanClipOptions = {}): THREE.AnimationAction | null {
    const next = this.actions.get(name);
    if (!next) return null;

    const {
      loop = true,
      fadeIn = 0.18,
      timeScale = 1,
      forceRestart = false,
      clampWhenFinished = false,
    } = opts;

    if (this.currentAction === next && !forceRestart && next.isRunning()) {
      next.timeScale = timeScale;
      return next;
    }

    next.enabled = true;
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = clampWhenFinished;
    next.timeScale = timeScale;
    next.reset();

    if (this.currentAction && this.currentAction !== next && fadeIn > 0) {
      this.currentAction.crossFadeTo(next, fadeIn, false);
      next.play();
    } else {
      if (this.currentAction && this.currentAction !== next) {
        this.currentAction.stop();
      }
      next.fadeIn(fadeIn);
      next.play();
    }

    this.currentAction = next;
    this.currentClipName = name;
    return next;
  }

  public setExpression(exp: HumanExpression): void {
    this.face.expression = exp;
  }

  public triggerImpactSquash(intensity = 1.0, dirSign = 1): void {
    this.squashAmt = Math.max(this.squashAmt, Math.min(1.2, intensity * 0.45));
    this.squashDir = dirSign;
  }

  public addMotionImpulse(vx: number, vz: number): void {
    this.impulseVelX = THREE.MathUtils.clamp(this.impulseVelX + vx, -4, 4);
    this.impulseVelZ = THREE.MathUtils.clamp(this.impulseVelZ + vz, -4, 4);
  }

  public getCheekWorldPos(cameraFacingSide: 1 | -1): THREE.Vector3 {
    const head = this.bones.get('head');
    if (!head) return new THREE.Vector3(this.root.position.x, 1.5, this.root.position.z);
    const localCheek = new THREE.Vector3(cameraFacingSide * 0.06, 0.06, 0.085);
    return head.localToWorld(localCheek);
  }

  public getHandWorldPos(side: 'r' | 'l' = 'r'): THREE.Vector3 {
    const hand = this.bones.get(side === 'r' ? 'hand_r' : 'hand_l');
    if (!hand) return new THREE.Vector3(this.root.position.x, 1.2, this.root.position.z);
    const p = new THREE.Vector3();
    hand.getWorldPosition(p);
    return p;
  }

  /**
   * Poses MakeHuman's native fingers cleanly along their anatomical curl axis (local X):
   * - `openPalm` (curl = -0.05): crisp flat open slapping palm with aligned fingers
   * - `relaxed` (curl = +0.18): natural human resting finger curve
   * - `guard` (curl = +0.72): clean tucked fighting-stance hand
   */
  private applyFingerCurl(side: 'r' | 'l', curlAmount: number): void {
    const s = side;
    const curls = [curlAmount * 0.85, curlAmount * 1.1, curlAmount * 0.78];
    for (const fName of FINGER_NAMES_BASE) {
      for (let seg = 1; seg <= 3; seg++) {
        const bName = `${fName}_0${seg}_${s}`;
        const bone = this.bones.get(bName);
        const restQ = this.restLocalQuats.get(bName);
        if (!bone || !restQ) continue;
        this.tmpQuatA.setFromAxisAngle(new THREE.Vector3(1, 0, 0), curls[seg - 1]);
        bone.quaternion.copy(restQ).multiply(this.tmpQuatA);
      }
    }
    // Natural thumb alignment (slightly tucked in guard, neatly open on slap)
    const thumb2 = this.bones.get(`thumb_02_${s}`);
    const thumb2Rest = this.restLocalQuats.get(`thumb_02_${s}`);
    if (thumb2 && thumb2Rest) {
      this.tmpQuatA.setFromAxisAngle(new THREE.Vector3(1, 0, 0), curlAmount * 0.45);
      thumb2.quaternion.copy(thumb2Rest).multiply(this.tmpQuatA);
    }
  }

  public applyOpenPalm(side: 'r' | 'l' | 'both' = 'both', weight = 1): void {
    const curl = THREE.MathUtils.lerp(0.16, -0.06, THREE.MathUtils.clamp(weight, 0, 1));
    if (side === 'r' || side === 'both') this.applyFingerCurl('r', curl);
    if (side === 'l' || side === 'both') this.applyFingerCurl('l', curl);
  }

  /**
   * Gently nudges the slapping arm's shoulder pitch so the open palm meets the
   * opponent's exact cheek height across tall vs short fighters.
   */
  public aimSlapAtCheekHeight(side: 'r' | 'l', targetCheekY: number, weight = 1): void {
    const upper = this.bones.get(side === 'r' ? 'upperarm_r' : 'upperarm_l');
    const hand = this.bones.get(side === 'r' ? 'hand_r' : 'hand_l');
    if (!upper || !hand || weight <= 0.01) return;

    this.root.updateMatrixWorld(true);
    upper.getWorldPosition(this.tmpVecA);
    hand.getWorldPosition(this.tmpVecB);
    const armLen = Math.max(0.32, this.tmpVecB.distanceTo(this.tmpVecA));
    const dy = THREE.MathUtils.clamp(targetCheekY - this.tmpVecB.y, -0.26, 0.26);
    const pitchAngle = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dy / armLen, -0.5, 0.5)), -0.34, 0.34) * weight;

    const zAxis = new THREE.Vector3(0, 0, side === 'r' ? -1 : 1);
    this.tmpQuatB.setFromAxisAngle(zAxis, pitchAngle);
    upper.quaternion.multiply(this.tmpQuatB);
  }

  private updateBlinksAndBruise(dt: number, hpRatio?: number, freshSlapFlash?: number): void {
    const exp = this.face.expression;
    let targetBlink = 0;

    if (exp === 'ko' || exp === 'hurt' || exp === 'stung') {
      targetBlink = 0.95;
    } else if (exp === 'dizzy') {
      targetBlink = 0.55;
    } else {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkTimer = 2.8 + Math.random() * 2.8;
      }
      if (this.blinkTimer < 0.14) {
        targetBlink = Math.sin((this.blinkTimer / 0.14) * Math.PI);
      }
    }

    this.blinkValue = THREE.MathUtils.lerp(this.blinkValue, targetBlink, Math.min(1, dt * 22));

    for (const mesh of this.bodyMeshes) {
      const dict = mesh.morphTargetDictionary;
      const infl = mesh.morphTargetInfluences;
      if (!dict || !infl) continue;
      if ('blink_left' in dict) infl[dict.blink_left] = this.blinkValue;
      if ('blink_right' in dict) infl[dict.blink_right] = this.blinkValue;
    }

    // Cheek slap redness / bruise visibility (combines active slap bruise + low-HP damage wear + fresh hit flash)
    const hpWear = hpRatio !== undefined ? THREE.MathUtils.clamp((0.7 - hpRatio) * 0.9, 0, 0.55) : 0;
    const fresh = freshSlapFlash ? THREE.MathUtils.clamp(freshSlapFlash, 0, 1) : 0;
    const b = THREE.MathUtils.clamp(Math.max(this.face.bruiseLevel, hpWear, fresh), 0, 1);
    const showL = this.bruiseSide === 1 ? b * 0.85 : b * 0.28;
    const showR = this.bruiseSide === -1 ? b * 0.85 : b * 0.28;
    this.cheekBruiseMatL.opacity = showL;
    this.cheekBruiseMatR.opacity = showR;
  }

  public update(
    dt: number,
    opts: {
      ground?: boolean;
      allowLift?: boolean;
      floorY?: number;
      hpRatio?: number;
      freshSlapFlash?: number;
      dizzy?: boolean;
      sweating?: boolean;
      postMixerPose?: () => void;
    } = {}
  ): void {
    const { ground = true, allowLift = false, floorY = 0, hpRatio, freshSlapFlash, dizzy, postMixerPose } = opts;
    if (dizzy && this.face.expression === 'neutral') {
      this.face.expression = 'dizzy';
    }

    // 1. Advance artist-authored retargeted Mesh2Motion clip
    this.mixer.update(dt);

    // 2. Apply relative pelvis vertical/bounce displacement cleanly onto the morphed pelvis rest position
    const pelvis = this.bones.get('pelvis');
    if (pelvis) {
      pelvis.position.copy(this.morphedPelvisRestLocal).add(this.pelvisDeltaNode.position);
    }

    // 3. Apply anatomically clean native MakeHuman finger pose based on active clip
    const isGuardClip =
      this.currentClipName === 'Idle_Fighter' ||
      this.currentClipName === 'Prep_PowerUp' ||
      this.currentClipName === 'Victory_Pump';
    const baseFingerCurl = isGuardClip ? 0.68 : 0.16;
    this.applyFingerCurl('l', baseFingerCurl);
    this.applyFingerCurl('r', baseFingerCurl);

    // 4. Optional caller post-pose (e.g. flat open slap palm + cheek height aiming)
    if (postMixerPose) postMixerPose();

    // 5. Subtle spring lean & impact impulse (clean, non-cartoony weight reaction)
    const dampK = Math.exp(-9 * dt);
    this.squashAmt *= Math.exp(-12 * dt);
    this.impulseVelX *= dampK;
    this.impulseVelZ *= dampK;
    this.leanX = THREE.MathUtils.lerp(this.leanX, this.impulseVelX * 0.035, Math.min(1, dt * 10));
    this.leanZ = THREE.MathUtils.lerp(this.leanZ, this.impulseVelZ * 0.035, Math.min(1, dt * 10));

    const squashY = 1 - this.squashAmt * 0.055;
    const squashXZ = 1 + this.squashAmt * 0.035;
    this.rig.scale.set(squashXZ, squashY, squashXZ);
    this.rig.rotation.z = THREE.MathUtils.clamp(-this.leanX + this.squashDir * this.squashAmt * 0.04, -0.14, 0.14);
    this.rig.rotation.x = THREE.MathUtils.clamp(this.leanZ, -0.14, 0.14);

    // 6. Natural blinks & cheek bruise
    this.updateBlinksAndBruise(dt, hpRatio, freshSlapFlash);

    // 7. Exact y = floorY shoe-sole grounding (ZERO floating!)
    if (ground) {
      this.root.updateMatrixWorld(true);
      const footL = this.bones.get('foot_l');
      const footR = this.bones.get('foot_r');
      const ballL = this.bones.get('ball_l');
      const ballR = this.bones.get('ball_r');

      if (footL && footR) {
        let minSoleY = Infinity;
        const p = this.tmpVecA;

        footL.getWorldPosition(p);
        minSoleY = Math.min(minSoleY, p.y - 0.092);
        footR.getWorldPosition(p);
        minSoleY = Math.min(minSoleY, p.y - 0.092);

        if (ballL) {
          ballL.getWorldPosition(p);
          minSoleY = Math.min(minSoleY, p.y - 0.042);
        }
        if (ballR) {
          ballR.getWorldPosition(p);
          minSoleY = Math.min(minSoleY, p.y - 0.042);
        }

        if (Number.isFinite(minSoleY)) {
          const deltaY = floorY - minSoleY;
          if (allowLift) {
            if (deltaY > 0) this.root.position.y += deltaY;
          } else {
            this.root.position.y += deltaY;
          }
        }
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.mixer.stopAllAction();
    this.cheekBruiseLeft.geometry.dispose();
    this.cheekBruiseMatL.map?.dispose();
    this.cheekBruiseMatL.dispose();
    this.cheekBruiseMatR.dispose();

    for (const sm of this.bodyMeshes) {
      if (sm === this.bodyBaseMesh) sm.geometry.dispose();
      const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
      for (const m of mats) m.dispose();
    }
    for (const meshes of this.attachedParts.values()) {
      for (const sm of meshes) {
        const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
        for (const m of mats) m.dispose();
      }
    }
    this.attachedParts.clear();
  }
}
