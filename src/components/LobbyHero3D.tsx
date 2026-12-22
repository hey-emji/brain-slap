import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { FighterSkin } from '../data/fighters';
import type { LobbyEmoteSfx } from '../engine/audioEngine';
import {
  applyInterpolatedPose,
  applyPersonalityIdle,
  disposeVrm,
  easeInOutCubic,
  easeInQuart,
  easeOutCubic,
  loadVrmModel,
  POSE_CHALK_CLAP_OPEN,
  POSE_CHALK_CLAP_SHUT,
  POSE_CHALK_DIP,
  POSE_SLAP_FOLLOW,
  POSE_STANDOFF,
  POSE_STRETCH_ROLL,
  POSE_TAUNT_BECKON,
  POSE_VICTORY,
  POSE_WINDUP_HEAVY,
  setVrmExpression,
} from '../engine/vrmPoses';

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
  const emoteRuntimeRef = useRef<{ kind: LobbyEmoteSfx; startMs: number } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (emote && emote.id > 0) {
      emoteRuntimeRef.current = { kind: emote.kind, startMs: performance.now() };
    }
  }, [emote]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let rafId = 0;
    let vrm: VRM | null = null;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      34,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      50
    );
    camera.position.set(0, 1.12, 2.7);
    camera.lookAt(0, 0.96, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Official Pixiv MToon recommendation: NoToneMapping prevents blown-out white anime faces!
    renderer.toneMapping = THREE.NoToneMapping;
    mount.appendChild(renderer.domElement);

    // Balanced cel-shaded anime studio lighting (keeps eyes, blush & linework sharp!)
    scene.add(new THREE.HemisphereLight(0xf1f5f9, 0x334155, 0.88));
    const key = new THREE.DirectionalLight(0xfffaf0, 1.12);
    key.position.set(1.8, 3.6, 3.2);
    scene.add(key);

    const rim = new THREE.DirectionalLight(fighter.rimHex, 1.35);
    rim.position.set(-2.8, 2.2, -2.2);
    scene.add(rim);

    // Championship glowing floor ring under hero
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.024, 12, 48),
      new THREE.MeshBasicMaterial({ color: fighter.auraHex, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    scene.add(ring);

    // 3D Chalk Powder Cloud for the Lobby 'chalk' clap emote!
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

    setLoading(true);
    void loadVrmModel(fighter.vrmUrl)
      .then((loaded) => {
        if (disposed) {
          disposeVrm(loaded);
          return;
        }
        vrm = loaded;
        vrm.scene.rotation.set(0, Math.PI + 0.18, 0);
        scene.add(vrm.scene);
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

      if (vrm) {
        const em = emoteRuntimeRef.current;
        const sinceTap = em ? (now - em.startMs) / 1000 : -1;

        if (em && sinceTap >= 0 && sinceTap < 1.35) {
          vrm.scene.position.y = 0;
          vrm.scene.rotation.y = Math.PI + 0.16;

          if (em.kind === 'chalk') {
            // Dip hands -> Clap chalk powder cloud!
            if (sinceTap < 0.34) {
              applyInterpolatedPose(vrm, POSE_STANDOFF, POSE_CHALK_DIP, easeInOutCubic(sinceTap / 0.34));
              setVrmExpression(vrm, { angry: 0.55 });
            } else if (sinceTap < 0.54) {
              applyInterpolatedPose(
                vrm,
                POSE_CHALK_DIP,
                POSE_CHALK_CLAP_OPEN,
                easeOutCubic((sinceTap - 0.34) / 0.2)
              );
              setVrmExpression(vrm, { angry: 0.75 });
            } else if (sinceTap < 0.7) {
              applyInterpolatedPose(
                vrm,
                POSE_CHALK_CLAP_OPEN,
                POSE_CHALK_CLAP_SHUT,
                easeInQuart((sinceTap - 0.54) / 0.16)
              );
              setVrmExpression(vrm, { angry: 0.9, aa: 0.35 });
            } else {
              const e = sinceTap - 0.7;
              applyInterpolatedPose(vrm, POSE_CHALK_CLAP_SHUT, POSE_STANDOFF, easeOutCubic(e / 0.65));
              setVrmExpression(vrm, { happy: 0.75 });
              // Burst white chalk dust from palms!
              const fade = Math.max(0, 1 - e / 0.62);
              for (const p of chalkPuffs) {
                p.mesh.visible = fade > 0.05;
                p.mesh.position.set(p.vx * e * 1.4, 1.12 + p.vy * e * 1.2, 0.36 + p.vz * e * 1.2);
                p.mesh.scale.setScalar(p.s0 * (0.8 + e * 2.8));
                p.mat.opacity = 0.78 * fade;
              }
            }
          } else if (em.kind === 'taunt') {
            // Cocky "Bring It On" beckon!
            const wave = Math.sin(sinceTap * 18) * 0.25;
            if (sinceTap < 0.32) {
              applyInterpolatedPose(vrm, POSE_STANDOFF, POSE_TAUNT_BECKON, easeOutCubic(sinceTap / 0.32));
            } else if (sinceTap < 1.0) {
              applyInterpolatedPose(vrm, POSE_TAUNT_BECKON, POSE_TAUNT_BECKON, 1);
              const rLow = vrm.humanoid?.getNormalizedBoneNode('rightLowerArm' as never);
              if (rLow) rLow.rotation.y = 1.25 + wave;
            } else {
              applyInterpolatedPose(
                vrm,
                POSE_TAUNT_BECKON,
                POSE_STANDOFF,
                easeInOutCubic((sinceTap - 1.0) / 0.35)
              );
            }
            setVrmExpression(vrm, { happy: 0.65, angry: 0.35 });
          } else if (em.kind === 'combo') {
            // Fast 1-2 Shadow Slap Combo!
            if (sinceTap < 0.22) {
              applyInterpolatedPose(vrm, POSE_STANDOFF, POSE_WINDUP_HEAVY, easeInOutCubic(sinceTap / 0.22));
            } else if (sinceTap < 0.36) {
              applyInterpolatedPose(vrm, POSE_WINDUP_HEAVY, POSE_SLAP_FOLLOW, easeInQuart((sinceTap - 0.22) / 0.14));
            } else if (sinceTap < 0.56) {
              applyInterpolatedPose(vrm, POSE_SLAP_FOLLOW, POSE_WINDUP_HEAVY, easeInOutCubic((sinceTap - 0.36) / 0.2));
            } else if (sinceTap < 0.72) {
              applyInterpolatedPose(vrm, POSE_WINDUP_HEAVY, POSE_SLAP_FOLLOW, easeInQuart((sinceTap - 0.56) / 0.16));
            } else {
              applyInterpolatedPose(vrm, POSE_SLAP_FOLLOW, POSE_STANDOFF, easeOutCubic((sinceTap - 0.72) / 0.63));
            }
            setVrmExpression(vrm, { angry: 0.95, aa: sinceTap > 0.22 && sinceTap < 0.75 ? 0.65 : 0 });
          } else if (em.kind === 'victory') {
            // Champion Pose + Big Wink/Smile!
            if (sinceTap < 0.3) {
              applyInterpolatedPose(vrm, POSE_STANDOFF, POSE_VICTORY, easeOutCubic(sinceTap / 0.3));
            } else if (sinceTap < 1.0) {
              applyInterpolatedPose(vrm, POSE_VICTORY, POSE_VICTORY, 1);
              vrm.scene.position.y = Math.sin(((sinceTap - 0.3) / 0.7) * Math.PI) * 0.06;
            } else {
              applyInterpolatedPose(vrm, POSE_VICTORY, POSE_STANDOFF, easeInOutCubic((sinceTap - 1.0) / 0.35));
            }
            setVrmExpression(vrm, { happy: 1.0, blink: sinceTap > 0.45 && sinceTap < 0.75 ? 0.85 : 0 });
          } else {
            // Warm-up Shoulder Roll & Neck Crack Stretch!
            if (sinceTap < 0.35) {
              applyInterpolatedPose(vrm, POSE_STANDOFF, POSE_STRETCH_ROLL, easeInOutCubic(sinceTap / 0.35));
            } else if (sinceTap < 0.95) {
              applyInterpolatedPose(vrm, POSE_STRETCH_ROLL, POSE_STRETCH_ROLL, 1);
              const head = vrm.humanoid?.getNormalizedBoneNode('head' as never);
              if (head) head.rotation.z = Math.sin((sinceTap - 0.35) * 9.5) * 0.34;
            } else {
              applyInterpolatedPose(vrm, POSE_STRETCH_ROLL, POSE_STANDOFF, easeOutCubic((sinceTap - 0.95) / 0.4));
            }
            setVrmExpression(vrm, { angry: 0.5, relaxed: 0.35 });
          }
        } else {
          // Alive Character-Specific Personality Idle!
          const bounceY = applyPersonalityIdle(vrm, fighter.personality, elapsed, 'lobby');
          vrm.scene.position.y = bounceY;
          vrm.scene.rotation.y = Math.PI + 0.16 + Math.sin(elapsed * 0.75) * 0.12;
        }

        ring.rotation.z = elapsed * 0.65;
        vrm.update(dt);
      }
      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      disposeVrm(vrm);
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [fighter.vrmUrl, fighter.personality, fighter.auraHex, fighter.rimHex]);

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
