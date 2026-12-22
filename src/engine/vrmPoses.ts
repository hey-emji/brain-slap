import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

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

export async function loadVrmModel(url: string): Promise<VRM> {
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

const EXPRESSIONS = ['angry', 'happy', 'sad', 'surprised', 'relaxed', 'blink', 'aa', 'oh'] as const;

export function setVrmExpression(vrm: VRM, values: Partial<Record<(typeof EXPRESSIONS)[number], number>>): void {
  const em = vrm.expressionManager;
  if (!em) return;
  for (const k of EXPRESSIONS) {
    try {
      em.setValue(k, values[k] ?? 0);
    } catch {
      // Some models omit optional expressions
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
// SLAP COMPETITION KEYFRAME POSES (VRM 0.0 normalized)
// +Z lowers LEFT arm, -Z lowers RIGHT arm
// ======================================================

export const POSE_STANDOFF: BoneMap = {
  hips: [0.04, -0.22, 0],
  spine: [0.06, 0.1, 0],
  chest: [0.05, 0.12, 0],
  head: [-0.04, 0.04, 0],
  leftUpperArm: [0.16, -0.42, 1.08],
  leftLowerArm: [0.08, -0.82, 0],
  rightUpperArm: [0.18, 0.45, -1.04],
  rightLowerArm: [0.1, 0.92, 0],
  leftUpperLeg: [-0.14, 0.08, -0.08],
  leftLowerLeg: [0.22, 0, 0],
  rightUpperLeg: [0.1, -0.08, 0.08],
  rightLowerLeg: [0.16, 0, 0],
};

export const POSE_LOBBY_HERO: BoneMap = {
  hips: [0.02, -0.24, 0],
  spine: [-0.02, 0.1, 0],
  chest: [-0.02, 0.12, 0],
  head: [0.02, 0.06, -0.04],
  leftUpperArm: [0.1, 0.08, 1.24],
  leftLowerArm: [0.06, -0.32, 0],
  rightUpperArm: [0.14, 0.55, -0.96],
  rightLowerArm: [0.08, 1.15, 0],
  leftUpperLeg: [-0.1, 0.08, -0.08],
  leftLowerLeg: [0.14, 0, 0],
  rightUpperLeg: [0.08, -0.08, 0.08],
  rightLowerLeg: [0.12, 0, 0],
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
  spine: [-0.04, 0.08, 0],
  chest: [-0.04, 0.1, 0],
  head: [0.02, -0.25, -0.06],
  leftUpperArm: [0.12, 0.25, 1.15],
  leftLowerArm: [0, -0.45, 0],
  rightUpperArm: [0.15, 0.35, -0.98],
  rightLowerArm: [0, 0.95, 0],
  leftUpperLeg: [-0.1, 0.08, -0.08],
  leftLowerLeg: [0.12, 0, 0],
  rightUpperLeg: [0.06, -0.08, 0.08],
  rightLowerLeg: [0.1, 0, 0],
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
    grad.addColorStop(0, '#1e1b4b');
    grad.addColorStop(0.5, '#0f172a');
    grad.addColorStop(1, '#312e81');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 18;
    ctx.strokeRect(20, 20, 472, 472);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '900 92px Impact, Arial Black, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BRAIN', 256, 205);
    ctx.fillStyle = '#f43f5e';
    ctx.font = '900 112px Impact, Arial Black, sans-serif';
    ctx.fillText('SLAP!', 256, 330);
    ctx.fillStyle = '#fef08a';
    ctx.font = '800 32px Inter, Arial, sans-serif';
    ctx.fillText('CHAMPIONSHIP', 256, 412);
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
    new THREE.MeshBasicMaterial({ color: 0xfacc15 })
  );
  neon.position.y = 0.885;
  group.add(neon);

  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.08, 0.06, 24),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.8 })
  );
  bowl.position.set(0, 0.97, 0.18);
  group.add(bowl);

  const chalk = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 })
  );
  chalk.scale.set(1, 0.45, 1);
  chalk.position.set(0, 0.99, 0.18);
  group.add(chalk);

  return group;
}
