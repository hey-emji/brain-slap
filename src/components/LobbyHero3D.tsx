import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { FighterPersonality, FighterSkin } from '../data/fighters';
import type { LobbyEmoteSfx } from '../engine/audioEngine';
import { VrmAnimator } from '../engine/VrmAnimator';
import {
  applyOpenHandSlapOverlay,
  applyOpenPalmHand,
  applyReactionOverlay,
  createSlapArcMesh,
  damp,
} from '../engine/vrmEffects';
import { disposeVrm, loadVrmModel } from '../engine/vrmPoses';
import {
  createContactShadow,
  loadSharedAnimationLibrary,
  type GameClipName,
} from '../engine/vrmRetargeter';

export interface LobbyEmoteEvent {
  id: number;
  kind: LobbyEmoteSfx;
}

interface LobbyHero3DProps {
  fighter: FighterSkin;
  emote: LobbyEmoteEvent | null;
  onTap: () => void;
}

function getPersonalityIdleClip(p: FighterPersonality): GameClipName {
  if (p === 'ryo') return 'Sword_Idle';
  if (p === 'kira') return 'Idle_Talking_Loop';
  return 'Spell_Simple_Idle_Loop';
}

export const LobbyHero3D: React.FC<LobbyHero3DProps> = ({ fighter, emote, onTap }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const emoteRuntimeRef = useRef<{
    kind: LobbyEmoteSfx;
    elapsed: number;
    stage: number;
    duration: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (emote && emote.id > 0) {
      const duration =
        emote.kind === 'victory' ? 2.15 : emote.kind === 'combo' ? 1.55 : 1.5;
      emoteRuntimeRef.current = { kind: emote.kind, elapsed: 0, stage: 0, duration };
    }
  }, [emote]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let rafId = 0;
    let animator: VrmAnimator | null = null;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      34,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      50
    );
    camera.position.set(0, 1.12, 2.75);
    camera.lookAt(0, 0.94, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    mount.appendChild(renderer.domElement);

    // Warm cel-shaded studio lighting + back-only colored rim (keeps skin warm & crisp!)
    scene.add(new THREE.HemisphereLight(0xfffaf5, 0x334155, 0.88));
    const key = new THREE.DirectionalLight(0xfff7ee, 1.08);
    key.position.set(1.6, 3.5, 3.4);
    scene.add(key);

    const rim = new THREE.DirectionalLight(fighter.rimHex, 0.9);
    rim.position.set(-2.4, 2.3, -3.2);
    scene.add(rim);

    // Grounded contact shadow + glowing championship floor ring
    const shadow = createContactShadow(0.46);
    scene.add(shadow);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.024, 12, 48),
      new THREE.MeshBasicMaterial({ color: fighter.auraHex, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.012;
    scene.add(ring);

    // Glowing open-hand slap wind ribbon for Shadow Slap emote
    const slapArc = createSlapArcMesh(fighter.auraHex);
    scene.add(slapArc);

    // 3D Chalk Powder Cloud for the 'chalk' tap emote
    const chalkPuffs: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      vx: number;
      vy: number;
      vz: number;
      s0: number;
    }> = [];
    const puffGeo = new THREE.SphereGeometry(0.048, 10, 10);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.visible = false;
      const a = (i / 14) * Math.PI * 2;
      chalkPuffs.push({
        mesh,
        mat,
        vx: Math.cos(a) * (0.45 + (i % 3) * 0.25),
        vy: 0.35 + (i % 4) * 0.22,
        vz: 0.25 + Math.sin(a) * 0.3,
        s0: 0.55 + (i % 3) * 0.28,
      });
      scene.add(mesh);
    }

    const handleResize = () => {
      if (!mount || disposed) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(mount);

    const idleClip = getPersonalityIdleClip(fighter.personality);

    setLoading(true);
    void Promise.all([
      loadVrmModel(fighter.vrmUrl, fighter.variantTint),
      loadSharedAnimationLibrary(),
    ])
      .then(([loadedVrm, libraryClips]) => {
        if (disposed) {
          disposeVrm(loadedVrm);
          return;
        }
        loadedVrm.scene.rotation.set(0, Math.PI + 0.12, 0);
        scene.add(loadedVrm.scene);
        animator = new VrmAnimator(loadedVrm, libraryClips, 0.5);
        animator.play(idleClip, { loop: true, fadeIn: 0 });
        animator.update(0.016, { ground: true });
        setLoading(false);
      })
      .catch((err) => {
        console.error('Lobby VRM load error:', err);
        setLoading(false);
      });

    let lastNow = performance.now();
    let elapsed = 0;
    let overlayWeight = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      elapsed += dt;

      for (const p of chalkPuffs) p.mesh.visible = false;
      slapArc.visible = false;

      if (animator) {
        const vrm = animator.vrm;
        const blink = elapsed % 4.0 > 3.88 ? 1 : 0;
        const em = emoteRuntimeRef.current;
        let allowLift = false;
        let postPose: ((v: typeof vrm) => void) | undefined;

        if (em) {
          em.elapsed += dt;
          const t = em.elapsed;

          if (em.kind === 'chalk') {
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('PickUp_Table', { loop: false, fadeIn: 0.22, timeScale: 1.45, clampWhenFinished: true });
              animator.addHairWindImpulse(0, 0.5, 0.8);
            } else if (em.stage === 1 && t >= 0.45) {
              em.stage = 2;
              animator.play('Interact', { loop: false, fadeIn: 0.18, timeScale: 1.35, clampWhenFinished: true });
              animator.addHairWindImpulse(0, 0.9, -1.6);
            }
            if (t >= 0.62 && t < 1.38) {
              const e = t - 0.62;
              const fade = Math.max(0, 1 - e / 0.72);
              for (const p of chalkPuffs) {
                p.mesh.visible = fade > 0.05;
                p.mesh.position.set(p.vx * e * 1.35, 1.08 + p.vy * e * 1.1, 0.35 + p.vz * e * 1.15);
                p.mesh.scale.setScalar(p.s0 * (0.8 + e * 2.6));
                p.mat.opacity = 0.78 * fade;
              }
            }
            postPose = (v) => applyOpenPalmHand(v, 'both', 0.95);
            animator.setExpression({ angry: 0.48, happy: t > 0.7 ? 0.5 : 0, blink });
          } else if (em.kind === 'taunt') {
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Idle_Loop', { loop: true, fadeIn: 0.24 });
              animator.addHairWindImpulse(1.2, 0.4, 0.5);
            }
            const phase = Math.min(1, t / em.duration);
            const targetW = phase < 0.82 ? 1 : Math.max(0, (1 - phase) / 0.18);
            overlayWeight = damp(overlayWeight, targetW, 12, dt);
            postPose = (v) => applyReactionOverlay(v, 'taunt', phase, overlayWeight);
            animator.setExpression({ happy: 0.65, angry: 0.32, blink });
          } else if (em.kind === 'combo') {
            // 100% OPEN-HAND TWO-HIT SHADOW SLAP (Forehand -> Reverse Backhand, ZERO PUNCHING!)
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Sword_Idle', { loop: true, fadeIn: 0.18 });
              animator.addHairWindImpulse(-1.6, 0.4, 0.6);
            } else if (em.stage === 1 && t >= 0.72) {
              em.stage = 2;
              animator.addHairWindImpulse(2.4, 0.6, 0.8);
            }
            const isSecond = t >= 0.72;
            const localPhase = isSecond ? Math.min(1, (t - 0.72) / 0.72) : Math.min(1, t / 0.72);
            const targetW = t < em.duration - 0.22 ? 1 : Math.max(0, (em.duration - t) / 0.22);
            overlayWeight = damp(overlayWeight, targetW, 14, dt);
            postPose = (v) =>
              applyOpenHandSlapOverlay(v, isSecond ? 'backhand' : 'forehand', localPhase, overlayWeight);

            // Show glowing slap wind ribbon during the fast whip window
            if (localPhase > 0.45 && localPhase < 0.86) {
              const arcP = (localPhase - 0.45) / 0.41;
              slapArc.visible = true;
              slapArc.position.set(0, 1.18, 0.34);
              slapArc.rotation.set(Math.PI * 0.48, 0, isSecond ? -arcP * 2.2 : arcP * 2.2);
              slapArc.scale.setScalar(0.85 + arcP * 0.35);
              (slapArc.material as THREE.MeshBasicMaterial).opacity = Math.sin(arcP * Math.PI) * 0.82;
            }
            animator.setExpression({ angry: 0.88, aa: localPhase > 0.45 && localPhase < 0.82 ? 0.55 : 0, blink });
          } else if (em.kind === 'victory') {
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Dance_Loop', { loop: true, fadeIn: 0.25, timeScale: 1.06 });
              animator.addHairWindImpulse(0, 1.2, 0.8);
            }
            animator.setExpression({ happy: 0.95, blink });
          } else {
            // Athletic warm-up jump hop with real gravity landing + hair bounce!
            allowLift = true;
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Jump_Start', { loop: false, fadeIn: 0.16, timeScale: 1.15, clampWhenFinished: true });
              animator.addHairWindImpulse(0, -1.8, 0.5);
            } else if (em.stage === 1 && t >= 0.55) {
              em.stage = 2;
              animator.play('Jump_Land', { loop: false, fadeIn: 0.14, timeScale: 1.1, clampWhenFinished: true });
              animator.addHairWindImpulse(0, 2.2, 0.6);
            }
            const hopPhase = Math.max(0, Math.min(1, (t - 0.14) / 0.52));
            const hopY = t > 0.14 && t < 0.66 ? Math.sin(hopPhase * Math.PI) * 0.28 : 0;
            vrm.scene.position.y = hopY;
            shadow.scale.setScalar(1 - hopY * 0.7);
            animator.setExpression({ happy: 0.55, angry: 0.22, blink });
          }

          if (t >= em.duration) {
            emoteRuntimeRef.current = null;
            overlayWeight = 0;
            shadow.scale.setScalar(1);
            animator.play(idleClip, { loop: true, fadeIn: 0.34 });
          }
        } else {
          overlayWeight = damp(overlayWeight, 0, 10, dt);
          if (animator.activeClip !== idleClip) {
            animator.play(idleClip, { loop: true, fadeIn: 0.34 });
          }
          shadow.scale.setScalar(1);
          animator.setExpression({
            happy: fighter.personality === 'kira' ? 0.55 : 0.25,
            angry: fighter.personality === 'akira' ? 0.35 : 0.15,
            blink,
          });
        }

        // Genshin-grade hair/cloth gentle breeze + mathematical foot grounding!
        animator.update(dt, {
          ground: true,
          allowLift,
          floorY: 0,
          ambientWind: em ? 1.55 : 1.05,
          postMixerPose: postPose,
        });
        ring.rotation.z = elapsed * 0.55;
      }

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      if (animator) {
        const vrm = animator.vrm;
        animator.dispose();
        disposeVrm(vrm);
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [fighter.id, fighter.vrmUrl, fighter.personality, fighter.auraHex, fighter.rimHex, fighter.variantTint]);

  return (
    <button
      type="button"
      onClick={onTap}
      className="relative w-full h-full cursor-pointer focus:outline-none"
      aria-label={`Tap ${fighter.name} for random animation`}
    >
      <div ref={mountRef} className="w-full h-full pointer-events-none" />
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="broadcast-plate chamfer-sm px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-amber-300 animate-pulse">
            Loading 3D Fighter...
          </div>
        </div>
      )}
    </button>
  );
};
