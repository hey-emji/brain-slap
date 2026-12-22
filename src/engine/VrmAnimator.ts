import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import {
  groundVrmFeet,
  measureFootSoleOffset,
  retargetVrmClips,
  type GameClipName,
} from './vrmRetargeter';
import {
  VrmExpressionBlender,
  VrmSpringPhysicsDriver,
  type ExpressionMap,
} from './vrmEffects';

export interface PlayClipOptions {
  loop?: boolean;
  fadeIn?: number;
  timeScale?: number;
  clampWhenFinished?: boolean;
  startAt?: number;
  forceRestart?: boolean;
}

export interface AnimatorUpdateOptions {
  ground?: boolean;
  allowLift?: boolean;
  floorY?: number;
  ambientWind?: number;
  /** Optional post-mixer bone overlay (e.g. open-hand slap arcs & enemy reaction overlays) applied BEFORE vrm.update(dt) */
  postMixerPose?: (vrm: VRM) => void;
}

/**
 * Drives a VRM avatar with real retargeted motion-capture clips via THREE.AnimationMixer,
 * silky crossfading, smooth expression damping, Genshin-style dynamic hair/cloth spring physics,
 * post-mixer open-hand slap overlays, and mathematical foot-sole grounding.
 */
export class VrmAnimator {
  public readonly vrm: VRM;
  public readonly mixer: THREE.AnimationMixer;
  public readonly soleOffset: number;
  public readonly springs: VrmSpringPhysicsDriver;
  public readonly expressions: VrmExpressionBlender;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private currentName: string | null = null;
  private currentAction: THREE.AnimationAction | null = null;

  constructor(vrm: VRM, libraryClips: THREE.AnimationClip[], phaseSeed = 0) {
    this.vrm = vrm;
    this.soleOffset = measureFootSoleOffset(vrm);
    this.mixer = new THREE.AnimationMixer(vrm.scene);
    this.springs = new VrmSpringPhysicsDriver(vrm, phaseSeed);
    this.expressions = new VrmExpressionBlender();

    const retargeted = retargetVrmClips(libraryClips, vrm);
    for (const [name, clip] of retargeted) {
      this.actions.set(name, this.mixer.clipAction(clip));
    }
  }

  public get activeClip(): string | null {
    return this.currentName;
  }

  public setExpression(values: ExpressionMap): void {
    this.expressions.setTarget(values);
  }

  public addHairWindImpulse(x: number, y: number, z: number): void {
    this.springs.addImpulse(x, y, z);
  }

  public play(name: GameClipName, opts: PlayClipOptions = {}): THREE.AnimationAction | null {
    const next = this.actions.get(name);
    if (!next) return null;

    const {
      loop = true,
      fadeIn = 0.28,
      timeScale = 1,
      clampWhenFinished = false,
      startAt = 0,
      forceRestart = false,
    } = opts;

    if (this.currentName === name && !forceRestart) {
      next.timeScale = timeScale;
      return next;
    }

    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = clampWhenFinished;
    next.timeScale = timeScale;
    if (startAt > 0) next.time = startAt;
    next.enabled = true;
    next.setEffectiveWeight(1);

    if (this.currentAction && this.currentAction !== next && fadeIn > 0) {
      next.play();
      this.currentAction.crossFadeTo(next, fadeIn, false);
    } else {
      this.mixer.stopAllAction();
      next.play();
    }

    this.currentName = name;
    this.currentAction = next;
    return next;
  }

  public update(dt: number, options: AnimatorUpdateOptions = {}): void {
    const {
      ground = true,
      allowLift = false,
      floorY = 0,
      ambientWind = 1.0,
      postMixerPose,
    } = options;

    this.mixer.update(dt);
    if (postMixerPose) {
      postMixerPose(this.vrm);
    }
    this.expressions.update(this.vrm, dt);
    this.springs.update(dt, ambientWind);
    this.vrm.update(dt);
    if (ground) {
      groundVrmFeet(this.vrm, this.soleOffset, floorY, allowLift);
    }
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.vrm.scene);
  }
}
