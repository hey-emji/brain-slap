/**
 * Native Mesh2Motion CC0 Skeleton & Animation Library Loader + Vinyl Studio Environment
 *
 * Loads the 29 CC0 Mesh2Motion human animation clips (public/animations/m2m/*.glb)
 * directly on their native 65-bone skeleton with ZERO retargeting drift.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkeletonScene } from 'three/examples/jsm/utils/SkeletonUtils.js';

const M2M_BASE = '/animations/m2m/';

const CLIP_FILE_MAP: Record<string, string> = {
  Rest_Pose: 'rest-pose.glb',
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

export type M2MClipName =
  | 'Idle_Relaxed'
  | 'Idle_FoldArms'
  | 'Idle_Fighter'
  | 'Idle_Talking'
  | 'Idle_Hurt'
  | 'Walk'
  | 'Walk_Formal'
  | 'Jog'
  | 'Prep_Clap'
  | 'Prep_PowerUp'
  | 'Slap_Forehand'
  | 'Slap_Backhand'
  | 'Slap_Double'
  | 'Slap_Power'
  | 'Slap_Cross'
  | 'Slap_Flurry'
  | 'Slap_Skybreaker'
  | 'React_Stung'
  | 'React_Stagger'
  | 'React_Dizzy'
  | 'React_Brush'
  | 'React_Taunt'
  | 'React_Insult'
  | 'KO_Fall'
  | 'KO_Spin'
  | 'Victory'
  | 'Victory_Pump'
  | 'Dance'
  | 'Backflip';

export interface M2MLibraryBundle {
  restScene: THREE.Group;
  restClip: THREE.AnimationClip;
  clips: Map<M2MClipName, THREE.AnimationClip>;
}

let bundlePromise: Promise<M2MLibraryBundle> | null = null;

/**
 * Clamps excessive horizontal root-motion drift in clips like KO_Spin / React_Stagger
 * while preserving natural vertical crouch, bounce, and weight shifts.
 */
function sanitizeClipRootMotion(clip: THREE.AnimationClip, name: string): THREE.AnimationClip {
  const cloned = clip.clone();
  cloned.name = name;
  const keepFullXZ = name === 'Backflip';
  if (keepFullXZ) return cloned;

  for (const track of cloned.tracks) {
    if (track.name === 'pelvis.position' && track instanceof THREE.VectorKeyframeTrack) {
      const vals = track.values;
      if (vals.length < 3) continue;
      const x0 = vals[0];
      const y0 = vals[1];
      const scaleXY = name === 'KO_Spin' || name === 'React_Stagger' ? 0.28 : 0.48;
      // Note: pelvis local position is in Blender Z-up space (X=left/right, Y=fwd/back, Z=height!)
      for (let i = 0; i < vals.length; i += 3) {
        vals[i] = x0 + THREE.MathUtils.clamp((vals[i] - x0) * scaleXY, -0.25, 0.25);
        vals[i + 1] = y0 + THREE.MathUtils.clamp((vals[i + 1] - y0) * scaleXY, -0.25, 0.25);
      }
    }
  }
  return cloned;
}

export function loadM2MLibrary(): Promise<M2MLibraryBundle> {
  if (!bundlePromise) {
    bundlePromise = (async () => {
      await MeshoptDecoder.ready;
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);

      const restGltf = await loader.loadAsync(`${M2M_BASE}rest-pose.glb`);
      const restScene = restGltf.scene;
      const restClip = restGltf.animations[0];

      // Put restScene cleanly into exact rest-pose T-pose frame 0 before cloning
      if (restClip) {
        const tmpMixer = new THREE.AnimationMixer(restScene);
        tmpMixer.clipAction(restClip).play();
        tmpMixer.setTime(0);
        restScene.updateMatrixWorld(true);
        tmpMixer.stopAllAction();
      }

      const entries = Object.entries(CLIP_FILE_MAP).filter(([k]) => k !== 'Rest_Pose');
      const loaded = await Promise.all(
        entries.map(async ([clipName, file]) => {
          const gltf = await loader.loadAsync(`${M2M_BASE}${file}`);
          const src = gltf.animations[0];
          if (!src) return null;
          return [clipName, sanitizeClipRootMotion(src, clipName)] as const;
        })
      );

      const clips = new Map<M2MClipName, THREE.AnimationClip>();
      for (const item of loaded) {
        if (!item) continue;
        clips.set(item[0] as M2MClipName, item[1]);
      }

      const doubleClip = clips.get('Slap_Double');
      if (doubleClip) {
        const forehand = THREE.AnimationUtils.subclip(doubleClip, 'Slap_Forehand', 0, 19, 24);
        const backhand = THREE.AnimationUtils.subclip(doubleClip, 'Slap_Backhand', 18, 37, 24);
        clips.set('Slap_Forehand', forehand);
        clips.set('Slap_Backhand', backhand);
      }

      return { restScene, restClip, clips };
    })();
  }
  return bundlePromise;
}

export function preloadM2MLibrary(): void {
  void loadM2MLibrary().catch(() => {});
}

export function cloneM2MRestRig(bundle: M2MLibraryBundle): THREE.Group {
  const rig = cloneSkeletonScene(bundle.restScene) as THREE.Group;
  rig.updateMatrixWorld(true);
  return rig;
}

/**
 * Generates a warm satin studio reflection environment map (PMREM) in memory (~2ms)
 * so our Vinyl Toy Brawler materials have soft Pixar / Brawl Stars specular highlights.
 */
export function createVinylStudioEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1f2538);

  // Overhead warm stadium softbox
  const topBox = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ color: 0xfff4e0, side: THREE.DoubleSide })
  );
  topBox.position.set(0, 7, 0);
  topBox.rotation.x = Math.PI / 2;
  envScene.add(topBox);

  // Left cool-cyan key bounce
  const leftBox = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 8),
    new THREE.MeshBasicMaterial({ color: 0x9bd7ff, side: THREE.DoubleSide })
  );
  leftBox.position.set(-7, 2, 2);
  leftBox.rotation.y = Math.PI / 2;
  envScene.add(leftBox);

  // Right warm-gold rim bounce
  const rightBox = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd29d, side: THREE.DoubleSide })
  );
  rightBox.position.set(7, 2, 2);
  rightBox.rotation.y = -Math.PI / 2;
  envScene.add(rightBox);

  // Warm ring floor bounce below
  const floorBox = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ color: 0x8e867c, side: THREE.DoubleSide })
  );
  floorBox.position.set(0, -5, 0);
  floorBox.rotation.x = -Math.PI / 2;
  envScene.add(floorBox);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}
