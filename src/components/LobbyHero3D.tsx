import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { AvatarConfig, VoicePackId } from '../data/avatar';
import type { LobbyEmoteSfx } from '../engine/audioEngine';
import { CC0HumanAvatar, loadCC0HumanBundle } from '../engine/cc0HumanAvatar';
import { createVinylStudioEnv } from '../engine/m2mLibrary';
import { buildSlapRingStage } from '../engine/slapRingStage';
import { voiceEngine } from '../engine/voiceEngine';
import { createContactShadow } from '../engine/vrmRetargeter';

export interface LobbyEmoteEvent {
  id: number;
  kind: LobbyEmoteSfx;
}

interface LobbyHero3DProps {
  avatar: AvatarConfig;
  voiceId: VoicePackId;
  emote: LobbyEmoteEvent | null;
  onTap: () => void;
}

export const LobbyHero3D: React.FC<LobbyHero3DProps> = ({ avatar, voiceId, emote, onTap }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const emoteRuntimeRef = useRef<{
    kind: LobbyEmoteSfx;
    elapsed: number;
    stage: number;
    duration: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const avatarKey = useMemo(() => JSON.stringify(avatar), [avatar]);

  useEffect(() => {
    if (emote && emote.id > 0) {
      const duration =
        emote.kind === 'victory'
          ? 2.4
          : emote.kind === 'taunt'
          ? 2.1
          : emote.kind === 'combo'
          ? 2.0
          : emote.kind === 'chalk'
          ? 1.55
          : 1.8;
      emoteRuntimeRef.current = { kind: emote.kind, elapsed: 0, stage: 0, duration };
    }
  }, [emote]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    voiceEngine.preloadFighter(voiceId);

    let disposed = false;
    let rafId = 0;
    let fighter: CC0HumanAvatar | null = null;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x131827);
    scene.fog = new THREE.Fog(0x131827, 7.5, 16);

    const camera = new THREE.PerspectiveCamera(
      34,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      50
    );
    camera.position.set(0, 1.32, 3.85);
    camera.lookAt(0, 0.92, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    mount.appendChild(renderer.domElement);

    const envTex = createVinylStudioEnv(renderer);
    scene.environment = envTex;
    scene.environmentIntensity = 0.55;

    scene.add(new THREE.HemisphereLight(0xf3f7ff, 0x26314a, 0.72));
    const key = new THREE.DirectionalLight(0xfff4e6, 2.05);
    key.position.set(2.2, 4.8, 3.8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);

    const rimL = new THREE.DirectionalLight(0x6bb8ff, 0.85);
    rimL.position.set(-3.4, 2.5, 2.2);
    scene.add(rimL);

    const rimR = new THREE.DirectionalLight(0xffb858, 1.05);
    rimR.position.set(3.4, 2.5, -2.8);
    scene.add(rimR);

    const stage = buildSlapRingStage({ includePodium: false });
    scene.add(stage.group);

    const shadow = createContactShadow(0.48);
    shadow.position.y = 0.008;
    scene.add(shadow);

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
    void loadCC0HumanBundle()
      .then(async (bundle) => {
        if (disposed) return;
        const av = new CC0HumanAvatar(avatar, bundle, 1);
        await av.waitUntilReady();
        if (disposed) {
          av.dispose();
          return;
        }
        fighter = av;
        fighter.root.rotation.y = 0.14;
        fighter.play('Idle_Relaxed', { loop: true, fadeIn: 0 });
        fighter.setExpression('happy');
        fighter.update(0.016, { ground: true, floorY: 0 });
        scene.add(fighter.root);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Lobby CC0 Fighter load error:', err);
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
      stage.update(elapsed, emoteRuntimeRef.current ? 0.85 : 0.2);

      if (fighter) {
        const em = emoteRuntimeRef.current;
        let allowLift = false;
        let postPose: (() => void) | undefined;

        if (em) {
          em.elapsed += dt;
          const t = em.elapsed;

          if (em.kind === 'victory') {
            if (em.stage === 0) {
              em.stage = 1;
              fighter.play('Dance', { loop: true, fadeIn: 0.22, timeScale: 1.05 });
              fighter.addMotionImpulse(2.2, 1.0);
            }
            fighter.setExpression('happy');
          } else if (em.kind === 'taunt') {
            if (em.stage === 0) {
              em.stage = 1;
              fighter.play('Idle_Talking', { loop: true, fadeIn: 0.22, timeScale: 1.08 });
            }
            fighter.setExpression('smug');
          } else if (em.kind === 'chalk') {
            if (em.stage === 0) {
              em.stage = 1;
              fighter.play('Prep_Clap', { loop: true, fadeIn: 0.16, timeScale: 1.18 });
            }
            postPose = () => fighter?.applyOpenPalm('both', 0.95);
            if (t >= 0.24 && t < 1.35) {
              const e = (t - 0.24) % 0.5;
              const fade = Math.max(0, 1 - e / 0.48);
              for (const p of chalkPuffs) {
                p.mesh.visible = fade > 0.05;
                p.mesh.position.set(p.vx * e * 1.15, 1.05 + p.vy * e * 0.95, 0.34 + p.vz * e * 0.95);
                p.mesh.scale.setScalar(p.s0 * (0.75 + e * 2.2));
                p.mat.opacity = 0.72 * fade;
              }
            }
            fighter.setExpression('angry');
          } else if (em.kind === 'combo') {
            allowLift = true;
            if (em.stage === 0) {
              em.stage = 1;
              fighter.play('Backflip', { loop: false, fadeIn: 0.14, timeScale: 1.15, clampWhenFinished: true });
              fighter.triggerImpactSquash(0.35, 1);
            }
            fighter.setExpression('angry');
          } else {
            if (em.stage === 0) {
              em.stage = 1;
              fighter.play('Victory_Pump', { loop: false, fadeIn: 0.18, timeScale: 1.1, clampWhenFinished: true });
              fighter.triggerImpactSquash(0.3, -1);
            }
            fighter.setExpression('happy');
          }

          if (t >= em.duration) {
            emoteRuntimeRef.current = null;
            fighter.root.position.y = 0;
            fighter.play('Idle_Relaxed', { loop: true, fadeIn: 0.34 });
            fighter.setExpression('happy');
          }
        } else {
          if (fighter.activeClip !== 'Idle_Relaxed') {
            fighter.play('Idle_Relaxed', { loop: true, fadeIn: 0.34 });
          }
          fighter.setExpression('happy');
        }

        fighter.update(dt, {
          ground: true,
          allowLift,
          floorY: 0,
          postMixerPose: postPose,
        });
        shadow.position.set(fighter.root.position.x, 0.008, fighter.root.position.z);
        shadow.scale.setScalar(Math.max(0.45, 1 - fighter.root.position.y * 0.35));
      }

      camera.position.x = Math.sin(elapsed * 0.45) * 0.16;
      camera.lookAt(0, 0.88, 0);
      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      if (fighter) {
        scene.remove(fighter.root);
        fighter.dispose();
      }
      stage.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [avatarKey, voiceId]);

  return (
    <button
      type="button"
      onClick={onTap}
      className="relative w-full h-full cursor-pointer focus:outline-none"
      aria-label={`Tap ${avatar.name} to animate`}
    >
      <div ref={mountRef} className="w-full h-full pointer-events-none" />
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="broadcast-plate chamfer-sm px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-amber-300 animate-pulse">
            Entering Ring...
          </div>
        </div>
      )}
    </button>
  );
};
