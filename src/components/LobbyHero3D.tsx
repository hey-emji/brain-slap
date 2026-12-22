import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { FighterSkin } from '../data/fighters';
import type { LobbyEmoteSfx } from '../engine/audioEngine';
import { VrmAnimator } from '../engine/VrmAnimator';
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
        emote.kind === 'victory'
          ? 2.35
          : emote.kind === 'taunt'
          ? 2.1
          : emote.kind === 'combo'
          ? 1.45
          : 1.6;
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
    camera.position.set(0, 1.1, 2.74);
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
        vx: Math.cos(a) * (0.38 + (i % 3) * 0.2),
        vy: 0.3 + (i % 4) * 0.18,
        vz: 0.24 + Math.sin(a) * 0.25,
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

    const animate = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      elapsed += dt;

      for (const p of chalkPuffs) p.mesh.visible = false;

      if (animator) {
        const vrm = animator.vrm;
        const blink = elapsed % 4.0 > 3.88 ? 1 : 0;
        const em = emoteRuntimeRef.current;
        let allowLift = false;

        if (em) {
          em.elapsed += dt;
          const t = em.elapsed;

          // 100% REAL FULL-BODY MOTION-CAPTURE TAP ANIMATIONS (Natural, fluid, zero robotic twitches!)
          if (em.kind === 'victory') {
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Dance_Loop', { loop: true, fadeIn: 0.24, timeScale: 1.08 });
              animator.addHairWindImpulse(0.9, 0.3, 0.6);
            }
            animator.setExpression({ happy: 0.95, blink });
          } else if (em.kind === 'taunt') {
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Idle_Talking_Loop', { loop: true, fadeIn: 0.24, timeScale: 1.12 });
              animator.addHairWindImpulse(-0.8, 0.2, 0.5);
            }
            animator.setExpression({ happy: 0.62, angry: 0.22, aa: Math.abs(Math.sin(t * 11)) * 0.45, blink });
          } else if (em.kind === 'chalk') {
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('PickUp_Table', { loop: false, fadeIn: 0.2, timeScale: 1.4, clampWhenFinished: true });
              animator.addHairWindImpulse(0, 0.2, 0.8);
            } else if (em.stage === 1 && t >= 0.52) {
              em.stage = 2;
              animator.play('Interact', { loop: false, fadeIn: 0.18, timeScale: 1.35, clampWhenFinished: true });
              animator.addHairWindImpulse(0, 0.3, -1.2);
            }
            if (t >= 0.65 && t < 1.45) {
              const e = t - 0.65;
              const fade = Math.max(0, 1 - e / 0.78);
              for (const p of chalkPuffs) {
                p.mesh.visible = fade > 0.05;
                p.mesh.position.set(p.vx * e * 1.15, 1.06 + p.vy * e * 0.95, 0.34 + p.vz * e * 0.95);
                p.mesh.scale.setScalar(p.s0 * (0.75 + e * 2.2));
                p.mat.opacity = 0.72 * fade;
              }
            }
            animator.setExpression({ angry: 0.45, happy: t > 0.75 ? 0.45 : 0, blink });
          } else if (em.kind === 'combo') {
            // Dynamic full-body anime combat roll flourish!
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Roll', { loop: false, fadeIn: 0.16, timeScale: 1.05, clampWhenFinished: true });
              animator.addHairWindImpulse(1.8, 0.4, 1.2);
            }
            animator.setExpression({ angry: 0.75, happy: t > 0.9 ? 0.5 : 0, blink });
          } else {
            // Full athletic jump hop with natural parabolic gravity arc & landing!
            allowLift = true;
            if (em.stage === 0) {
              em.stage = 1;
              animator.play('Jump_Start', { loop: false, fadeIn: 0.16, timeScale: 1.12, clampWhenFinished: true });
              animator.addHairWindImpulse(0, -1.2, 0.4);
            } else if (em.stage === 1 && t >= 0.62) {
              em.stage = 2;
              animator.play('Jump_Land', { loop: false, fadeIn: 0.14, timeScale: 1.05, clampWhenFinished: true });
              animator.addHairWindImpulse(0.6, 0.4, 0.6);
            }
            const hopPhase = Math.max(0, Math.min(1, (t - 0.16) / 0.56));
            const hopY = t > 0.16 && t < 0.72 ? Math.sin(hopPhase * Math.PI) * 0.32 : 0;
            vrm.scene.position.y = hopY;
            shadow.scale.setScalar(Math.max(0.5, 1 - hopY * 0.7));
            animator.setExpression({ happy: 0.72, blink });
          }

          if (t >= em.duration) {
            emoteRuntimeRef.current = null;
            shadow.scale.setScalar(1);
            vrm.scene.position.y = 0;
            animator.play('Idle_Loop', { loop: true, fadeIn: 0.38 });
          }
        } else {
          if (animator.activeClip !== 'Idle_Loop') {
            animator.play('Idle_Loop', { loop: true, fadeIn: 0.38 });
          }
          shadow.scale.setScalar(1);
          animator.setExpression({
            happy: fighter.personality === 'kira' ? 0.52 : 0.24,
            angry: fighter.personality === 'akira' ? 0.25 : 0.1,
            blink,
          });
        }

        animator.update(dt, {
          ground: true,
          allowLift,
          floorY: 0,
          ambientWind: em ? 1.45 : 0.9,
        });
        ring.rotation.z = elapsed * 0.42;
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
      aria-label={`Tap ${fighter.name} to animate`}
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
