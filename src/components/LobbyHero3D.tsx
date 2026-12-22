import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { FighterSkin } from '../data/fighters';
import type { LobbyEmoteSfx } from '../engine/audioEngine';
import { VrmAnimator } from '../engine/VrmAnimator';
import {
  applyContactSlapIK,
  applyHandPrepIK,
  applyReactionIK,
  createSlapArcMesh,
  damp,
  getVrmBasis,
} from '../engine/vrmEffects';
import { disposeVrm, loadVrmModel } from '../engine/vrmPoses';
import {
  createContactShadow,
  loadSharedAnimationLibrary,
} from '../engine/vrmRetargeter';
import { voiceEngine } from '../engine/voiceEngine';

export interface LobbyEmoteEvent {
  id: number;
  kind: LobbyEmoteSfx;
}

interface LobbyHero3DProps {
  fighter: FighterSkin;
  emote: LobbyEmoteEvent | null;
  onTap: () => void;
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
        emote.kind === 'victory' ? 2.15 : emote.kind === 'combo' ? 1.6 : 1.55;
      emoteRuntimeRef.current = { kind: emote.kind, elapsed: 0, stage: 0, duration };
    }
  }, [emote]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    voiceEngine.preloadFighter(fighter);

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
    camera.position.set(0, 1.1, 2.72);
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

    // Warm cel-shaded studio lighting + back-only rim (natural anime skin!)
    scene.add(new THREE.HemisphereLight(0xfffaf5, 0x334155, 0.88));
    const key = new THREE.DirectionalLight(0xfff7ee, 1.08);
    key.position.set(1.6, 3.5, 3.4);
    scene.add(key);

    const rim = new THREE.DirectionalLight(fighter.rimHex, 0.88);
    rim.position.set(-2.4, 2.3, -3.2);
    scene.add(rim);

    const shadow = createContactShadow(0.46);
    scene.add(shadow);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.022, 12, 48),
      new THREE.MeshBasicMaterial({ color: fighter.auraHex, transparent: true, opacity: 0.82 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.012;
    scene.add(ring);

    const slapArc = createSlapArcMesh(fighter.auraHex);
    scene.add(slapArc);

    const chalkPuffs: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      vx: number;
      vy: number;
      vz: number;
      s0: number;
    }> = [];
    const puffGeo = new THREE.SphereGeometry(0.044, 10, 10);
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
        vx: Math.cos(a) * (0.35 + (i % 3) * 0.2),
        vy: 0.28 + (i % 4) * 0.18,
        vz: 0.22 + Math.sin(a) * 0.25,
        s0: 0.5 + (i % 3) * 0.24,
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
        // Subtle athletic 3/4 turn — natural relaxed Idle_Loop (ZERO stretched spell/sword arms!)
        loadedVrm.scene.rotation.set(0, Math.PI + (fighter.personality === 'akira' ? -0.14 : 0.14), 0);
        scene.add(loadedVrm.scene);
        animator = new VrmAnimator(loadedVrm, libraryClips, 0.5);
        animator.play('Idle_Loop', { loop: true, fadeIn: 0 });
        animator.update(0.016, { ground: true });
        setLoading(false);
      })
      .catch((err) => {
        console.error('Lobby VRM load error:', err);
        setLoading(false);
      });

    let lastNow = performance.now();
    let elapsed = 0;
    let ikWeight = 0;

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
        let postPose: ((v: typeof vrm) => void) | undefined;

        if (em) {
          em.elapsed += dt;
          const t = em.elapsed;
          const phase = Math.min(1, t / em.duration);
          const fadeOut = phase < 0.8 ? 1 : Math.max(0, (1 - phase) / 0.2);

          if (em.kind === 'chalk') {
            // Natural brisk palm rubbing together with white chalk dust!
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Idle_Loop', { loop: true, fadeIn: 0.25 });
              animator.addHairWindImpulse(0, 0.5, 0.7);
            }
            ikWeight = damp(ikWeight, fadeOut, 12, dt);
            postPose = (v) => applyHandPrepIK(v, 'rub', phase, ikWeight);
            if (t > 0.2 && t < 1.25) {
              const e = t - 0.2;
              const fade = Math.max(0, 1 - e / 1.0);
              for (const p of chalkPuffs) {
                p.mesh.visible = fade > 0.05;
                p.mesh.position.set(p.vx * e * 1.1, 1.08 + p.vy * e * 0.9, 0.34 + p.vz * e * 0.9);
                p.mesh.scale.setScalar(p.s0 * (0.7 + e * 2.1));
                p.mat.opacity = 0.65 * fade;
              }
            }
            animator.setExpression({ angry: 0.4, happy: 0.35, blink });
          } else if (em.kind === 'stretch') {
            // Believable cracking knuckles in front of chest!
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Idle_Loop', { loop: true, fadeIn: 0.25 });
              animator.addHairWindImpulse(0.4, 0.4, 0.5);
            }
            ikWeight = damp(ikWeight, fadeOut, 12, dt);
            postPose = (v) => applyHandPrepIK(v, 'knuckles', phase, ikWeight);
            animator.setExpression({ angry: 0.45, happy: 0.25, blink });
          } else if (em.kind === 'taunt') {
            // Confident hand-on-hip "bring it on" beckon wave!
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Idle_Loop', { loop: true, fadeIn: 0.25 });
              animator.addHairWindImpulse(0.9, 0.3, 0.4);
            }
            ikWeight = damp(ikWeight, fadeOut, 12, dt);
            postPose = (v) => applyReactionIK(v, 'taunt', 1, phase, ikWeight);
            animator.setExpression({ happy: 0.62, angry: 0.28, blink });
          } else if (em.kind === 'combo') {
            // Crisp 2-Bone IK open-palm forehand -> backhand shadow slap!
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Idle_Loop', { loop: true, fadeIn: 0.2 });
              animator.addHairWindImpulse(-1.4, 0.4, 0.5);
            } else if (em.stage === 1 && t >= 0.78) {
              em.stage = 2;
              animator.addHairWindImpulse(1.8, 0.5, 0.6);
            }
            const isSecond = t >= 0.78;
            const localP = isSecond ? Math.min(1, (t - 0.78) / 0.78) : Math.min(1, t / 0.78);
            ikWeight = damp(ikWeight, fadeOut, 14, dt);
            postPose = (v) => {
              const { forward, up, chestPos } = getVrmBasis(v);
              const targetPoint = chestPos.clone().addScaledVector(forward, 0.46).addScaledVector(up, 0.14);
              applyContactSlapIK(v, isSecond ? 'backhand' : 'forehand', targetPoint, localP, ikWeight);
            };
            if (localP > 0.48 && localP < 0.85) {
              const arcP = (localP - 0.48) / 0.37;
              slapArc.visible = true;
              slapArc.position.set(0, 1.24, 0.38);
              slapArc.rotation.set(Math.PI * 0.48, 0, isSecond ? -arcP * 2.2 : arcP * 2.2);
              slapArc.scale.setScalar(0.8 + arcP * 0.3);
              (slapArc.material as THREE.MeshBasicMaterial).opacity = Math.sin(arcP * Math.PI) * 0.78;
            }
            animator.setExpression({ angry: 0.82, aa: localP > 0.48 && localP < 0.78 ? 0.5 : 0, blink });
          } else {
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Dance_Loop', { loop: true, fadeIn: 0.25, timeScale: 1.05 });
              animator.addHairWindImpulse(0, 1.0, 0.6);
            }
            animator.setExpression({ happy: 0.92, blink });
          }

          if (t >= em.duration) {
            emoteRuntimeRef.current = null;
            ikWeight = 0;
            animator.play('Idle_Loop', { loop: true, fadeIn: 0.36 });
          }
        } else {
          ikWeight = damp(ikWeight, 0, 10, dt);
          if (animator.activeClip !== 'Idle_Loop') {
            animator.play('Idle_Loop', { loop: true, fadeIn: 0.36 });
          }
          // Subtle living periodic wrist-massage / idle breathing personality without weird stretched arms!
          const idleCycle = elapsed % 9.5;
          if (idleCycle > 6.6 && idleCycle < 8.8) {
            const p = (idleCycle - 6.6) / 2.2;
            const w = Math.sin(p * Math.PI) * 0.85;
            postPose = (v) =>
              applyHandPrepIK(
                v,
                fighter.personality === 'ryo'
                  ? 'knuckles'
                  : fighter.personality === 'kira'
                  ? 'rub'
                  : 'massage',
                p,
                w
              );
          }

          animator.setExpression({
            happy: fighter.personality === 'kira' ? 0.52 : 0.24,
            angry: fighter.personality === 'akira' ? 0.28 : 0.12,
            blink,
          });
        }

        animator.update(dt, {
          ground: true,
          allowLift: false,
          floorY: 0,
          ambientWind: em ? 1.45 : 0.95,
          postMixerPose: postPose,
        });
        ring.rotation.z = elapsed * 0.45;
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
      aria-label={`Tap ${fighter.name} to interact`}
    >
      <div ref={mountRef} className="w-full h-full pointer-events-none" />
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="broadcast-plate chamfer-sm px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-amber-300 animate-pulse">
            Loading Fighter...
          </div>
        </div>
      )}
    </button>
  );
};
