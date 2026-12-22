import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { FighterSkin } from '../data/fighters';
import {
  applyInterpolatedPose,
  disposeVrm,
  easeInOutCubic,
  easeInQuart,
  easeOutCubic,
  loadVrmModel,
  POSE_LOBBY_HERO,
  POSE_SLAP_FOLLOW,
  POSE_WINDUP_HEAVY,
  setVrmExpression,
} from '../engine/vrmPoses';

interface LobbyHero3DProps {
  fighter: FighterSkin;
  slapPulse: number;
  onTap: () => void;
}

export const LobbyHero3D: React.FC<LobbyHero3DProps> = ({ fighter, slapPulse, onTap }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pulseStartRef = useRef<number>(-10);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (slapPulse > 0) {
      pulseStartRef.current = performance.now();
    }
  }, [slapPulse]);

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
    camera.position.set(0, 1.15, 2.65);
    camera.lookAt(0, 0.98, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xf8fafc, 0x312e81, 1.4));
    const key = new THREE.DirectionalLight(0xfffbeb, 1.9);
    key.position.set(2, 4, 3.5);
    scene.add(key);

    const rim = new THREE.DirectionalLight(fighter.rimHex, 2.4);
    rim.position.set(-3, 2.2, -2);
    scene.add(rim);

    // Glowing tournament pedestal ring under hero's feet
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.024, 12, 48),
      new THREE.MeshBasicMaterial({ color: fighter.auraHex, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    scene.add(ring);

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
        // Face directly toward camera (remember VRM0 rotated faces -Z, so Math.PI faces +Z!)
        vrm.scene.rotation.set(0, Math.PI + 0.22, 0);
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

      if (vrm) {
        const sinceTap = (now - pulseStartRef.current) / 1000;
        const breath = Math.sin(elapsed * 2.4) * 0.04;
        const blink = elapsed % 4.1 > 3.98 ? 1 : 0;

        if (sinceTap >= 0 && sinceTap < 0.95) {
          if (sinceTap < 0.3) {
            const k = easeInOutCubic(sinceTap / 0.3);
            applyInterpolatedPose(vrm, POSE_LOBBY_HERO, POSE_WINDUP_HEAVY, k);
            setVrmExpression(vrm, { angry: 0.95 });
          } else if (sinceTap < 0.46) {
            const k = easeInQuart((sinceTap - 0.3) / 0.16);
            applyInterpolatedPose(vrm, POSE_WINDUP_HEAVY, POSE_SLAP_FOLLOW, k);
            setVrmExpression(vrm, { angry: 1.0, aa: 0.7 });
          } else {
            const k = easeOutCubic((sinceTap - 0.46) / 0.49);
            applyInterpolatedPose(vrm, POSE_SLAP_FOLLOW, POSE_LOBBY_HERO, k);
            setVrmExpression(vrm, { happy: 0.8 });
          }
        } else {
          applyInterpolatedPose(vrm, POSE_LOBBY_HERO, POSE_LOBBY_HERO, 1, breath);
          setVrmExpression(vrm, { happy: 0.35, blink });
          vrm.scene.rotation.y = Math.PI + 0.18 + Math.sin(elapsed * 0.85) * 0.14;
        }

        ring.rotation.z = elapsed * 0.6;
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
  }, [fighter.vrmUrl, fighter.auraHex, fighter.rimHex]);

  return (
    <button
      type="button"
      onClick={onTap}
      className="relative w-full h-full cursor-pointer focus:outline-none"
      aria-label={`Tap ${fighter.name} to preview slap`}
    >
      <div ref={mountRef} className="w-full h-full pointer-events-none" />
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="glass-hud px-3.5 py-1.5 rounded-full text-[11px] font-black uppercase tracking-wider text-amber-300 animate-pulse">
            Loading 3D Fighter...
          </div>
        </div>
      )}
    </button>
  );
};
