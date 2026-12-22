import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { FighterPersonality, FighterSkin } from '../data/fighters';
import type { RarityTier } from '../engine/answerValidator';
import { audioEngine } from '../engine/audioEngine';
import { STAGE_BG_URL } from '../engine/spriteLoader';
import { VrmAnimator } from '../engine/VrmAnimator';
import {
  buildSlapPodium,
  disposeVrm,
  easeInOutCubic,
  easeOutCubic,
  lerpNum,
  loadVrmModel,
  setVrmExpression,
} from '../engine/vrmPoses';
import {
  createContactShadow,
  loadSharedAnimationLibrary,
  type GameClipName,
} from '../engine/vrmRetargeter';

export interface SlapSequenceEvent {
  id: number;
  attacker: 'p1' | 'p2' | 'clash';
  tier: RarityTier;
  word: string;
  power: number;
  damage: number;
  isKO: boolean;
  ultName?: string;
  onImpact?: () => void;
  onComplete?: () => void;
}

interface SlapArena3DProps {
  p1Fighter: FighterSkin;
  p2Fighter: FighterSkin;
  p2Name: string;
  activeSlap: SlapSequenceEvent | null;
  playIntro: boolean;
  p1KO: boolean;
  p2KO: boolean;
  isKeyboardOpen: boolean;
  onModelsReady?: () => void;
  onIntroComplete?: () => void;
}

interface ActiveAnimRuntime {
  event: SlapSequenceEvent;
  elapsed: number;
  stage: number;
  chalkDipFired: boolean;
  chalkClapFired: boolean;
  chargeFired: boolean;
  whooshFired: boolean;
  impactFired: boolean;
  completed: boolean;
  duration: number;
  // Real physics knockback body state for defender (velocity + gravity + floor friction!)
  defX: number;
  defY: number;
  defZ: number;
  defVx: number;
  defVy: number;
  defVz: number;
}

interface IntroRuntime {
  elapsed: number;
  p1SlamFired: boolean;
  p2SlamFired: boolean;
  gongFired: boolean;
  completed: boolean;
}

const TIER_CALLOUT: Record<RarityTier, { title: string; color: string; stroke: string }> = {
  MISS:     { title: 'WHIFFED!!',      color: '#cbd5e1', stroke: '#1e293b' },
  COMMON:   { title: 'COMMON TAP',     color: '#e2e8f0', stroke: '#1e293b' },
  UNCOMMON: { title: 'UNCOMMON SMACK', color: '#5eead4', stroke: '#115e59' },
  RARE:     { title: 'RARE SLAP!!',    color: '#00e5ff', stroke: '#0c4a6e' },
  EPIC:     { title: 'EPIC SLAP!!',    color: '#ff9d00', stroke: '#7c2d12' },
  MYTHIC:   { title: 'MYTHIC K.O.!!',  color: '#ffe53b', stroke: '#991b1b' },
};

function getArenaIdleClip(p: FighterPersonality): GameClipName {
  if (p === 'ryo') return 'Sword_Idle';
  if (p === 'kira') return 'Idle_Talking_Loop';
  return 'Spell_Simple_Idle_Loop';
}

export const SlapArena3D: React.FC<SlapArena3DProps> = ({
  p1Fighter,
  p2Fighter,
  p2Name,
  activeSlap,
  playIntro,
  p1KO,
  p2KO,
  isKeyboardOpen,
  onModelsReady,
  onIntroComplete,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const speedLinesRef = useRef<HTMLDivElement | null>(null);

  const [introBeat, setIntroBeat] = useState<'none' | 'p1' | 'p2' | 'fight'>('none');
  const [chalkBadge, setChalkBadge] = useState<string>('');
  const [banner, setBanner] = useState<{
    title: string;
    sub: string;
    color: string;
    stroke: string;
    visible: boolean;
  }>({ title: '', sub: '', color: '#ffe53b', stroke: '#991b1b', visible: false });

  const animRef = useRef<ActiveAnimRuntime | null>(null);
  const introRef = useRef<IntroRuntime | null>(null);
  const callbacksRef = useRef({ onModelsReady, onIntroComplete });
  callbacksRef.current = { onModelsReady, onIntroComplete };

  const stateRef = useRef({ p1KO, p2KO, isKeyboardOpen, playIntro });
  stateRef.current = { p1KO, p2KO, isKeyboardOpen, playIntro };

  useEffect(() => {
    if (playIntro) {
      introRef.current = {
        elapsed: 0,
        p1SlamFired: false,
        p2SlamFired: false,
        gongFired: false,
        completed: false,
      };
    } else {
      introRef.current = null;
      setIntroBeat('none');
    }
  }, [playIntro]);

  useEffect(() => {
    if (!activeSlap) {
      animRef.current = null;
      setChalkBadge('');
      setBanner((b) => (b.visible ? { ...b, visible: false } : b));
      return;
    }
    const isHeavy = activeSlap.tier === 'MYTHIC' || activeSlap.tier === 'EPIC' || activeSlap.isKO;
    const sign = activeSlap.attacker === 'p1' ? 1 : -1;
    const duration = activeSlap.attacker === 'clash' ? 2.0 : isHeavy ? 3.85 : 2.75;
    animRef.current = {
      event: activeSlap,
      elapsed: 0,
      stage: 0,
      chalkDipFired: false,
      chalkClapFired: false,
      chargeFired: false,
      whooshFired: false,
      impactFired: false,
      completed: false,
      duration,
      defX: 0.62 * sign,
      defY: 0,
      defZ: 0,
      defVx: 0,
      defVy: 0,
      defVz: 0,
    };
  }, [activeSlap]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let rafId = 0;
    let p1Anim: VrmAnimator | null = null;
    let p2Anim: VrmAnimator | null = null;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      100
    );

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
    renderer.shadowMap.enabled = true;
    mount.appendChild(renderer.domElement);

    // Balanced cel-shaded anime arena lighting
    scene.add(new THREE.HemisphereLight(0xf1f5f9, 0x334155, 0.9));

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.15);
    keyLight.position.set(1.5, 4.2, 3.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const rimLeft = new THREE.DirectionalLight(p1Fighter.rimHex, 1.45);
    rimLeft.position.set(-3.5, 2.4, -2.0);
    scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight(p2Fighter.rimHex, 1.45);
    rimRight.position.set(3.5, 2.4, -2.0);
    scene.add(rimRight);

    // Arena floor & Championship Slap Podium
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.4, 0.08, 48),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.38,
        metalness: 0.35,
        transparent: true,
        opacity: 0.56,
      })
    );
    floor.position.y = -0.04;
    floor.receiveShadow = true;
    scene.add(floor);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.35, 0.032, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.85 })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.01;
    scene.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.022, 12, 56),
      new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.9 })
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.012;
    scene.add(innerRing);

    const podium = buildSlapPodium();
    scene.add(podium);

    // Real soft contact shadows directly under P1 & P2 boots (instantly grounds characters!)
    const p1Shadow = createContactShadow(0.42);
    const p2Shadow = createContactShadow(0.42);
    scene.add(p1Shadow, p2Shadow);

    // 3D VFX: Hand Charge Aura, Shockwave Rings, Pre-Slap Chalk Puff, Cheek Impact Chalk Cloud, Sparks
    const chargeGroup = new THREE.Group();
    const handOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 16, 16),
      new THREE.MeshBasicMaterial({
        color: 0xffc400,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const handHalo1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.018, 10, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff8800,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const handHalo2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.25, 0.012, 10, 32),
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    chargeGroup.add(handOrb, handHalo1, handHalo2);
    chargeGroup.visible = false;
    scene.add(chargeGroup);

    const shockGroup = new THREE.Group();
    const shockRing1 = new THREE.Mesh(
      new THREE.RingGeometry(0.13, 0.18, 36),
      new THREE.MeshBasicMaterial({
        color: 0xffe53b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const shockRing2 = new THREE.Mesh(
      new THREE.RingGeometry(0.26, 0.31, 36),
      new THREE.MeshBasicMaterial({
        color: 0xff2a55,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const shockCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 14, 14),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shockGroup.add(shockRing1, shockRing2, shockCore);
    shockGroup.visible = false;
    scene.add(shockGroup);

    const puffGeo = new THREE.SphereGeometry(0.05, 10, 10);
    const preChalkPuffs = Array.from({ length: 14 }, (_, i) => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.visible = false;
      const a = (i / 14) * Math.PI * 2;
      scene.add(mesh);
      return {
        mesh,
        mat,
        vx: Math.cos(a) * (0.45 + (i % 3) * 0.22),
        vy: 0.45 + (i % 4) * 0.25,
        vz: Math.sin(a) * 0.38,
        scale0: 0.55 + (i % 3) * 0.28,
      };
    });

    const chalkPuffs = Array.from({ length: 20 }, (_, i) => {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 4 === 0 ? 0xffe53b : 0xffffff,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.visible = false;
      const a = (i / 20) * Math.PI * 2 + (i % 3) * 0.4;
      const spd = 0.7 + (i % 5) * 0.32;
      scene.add(mesh);
      return {
        mesh,
        mat,
        vx: 1.1 + Math.cos(a) * spd * 0.55,
        vy: ((i % 7) - 3) * 0.25 + 0.35,
        vz: ((i % 5) - 2) * 0.22,
        scale0: 0.65 + (i % 4) * 0.3,
      };
    });

    const sparkGeo = new THREE.ConeGeometry(0.016, 0.28, 5);
    const sparks = Array.from({ length: 12 }, (_, i) => {
      const mesh = new THREE.Mesh(
        sparkGeo,
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xffe53b : 0xff2a55,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, angle: (i / 12) * Math.PI * 2, speed: 0.85 + (i % 3) * 0.42 };
    });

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

    const p1IdleClip = getArenaIdleClip(p1Fighter.personality);
    const p2IdleClip = getArenaIdleClip(p2Fighter.personality);

    void Promise.all([
      loadVrmModel(p1Fighter.vrmUrl),
      loadVrmModel(p2Fighter.vrmUrl),
      loadSharedAnimationLibrary(),
    ])
      .then(([v1, v2, libraryClips]) => {
        if (disposed) {
          disposeVrm(v1);
          disposeVrm(v2);
          return;
        }
        scene.add(v1.scene);
        scene.add(v2.scene);
        p1Anim = new VrmAnimator(v1, libraryClips);
        p2Anim = new VrmAnimator(v2, libraryClips);
        p1Anim.play(p1IdleClip, { loop: true, fadeIn: 0 });
        p2Anim.play(p2IdleClip, { loop: true, fadeIn: 0 });
        v1.scene.position.set(-0.62, 0, 0);
        v2.scene.position.set(0.62, 0, 0);
        p1Anim.update(0.016, { ground: true });
        p2Anim.update(0.016, { ground: true });
        callbacksRef.current.onModelsReady?.();
      })
      .catch((err) => {
        console.error('VRM / Animation library load failed:', err);
        callbacksRef.current.onModelsReady?.();
      });

    let lastNow = performance.now();
    let idleClock = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      idleClock += dt;

      if (!p1Anim || !p2Anim) {
        renderer.render(scene, camera);
        return;
      }

      const p1Vrm = p1Anim.vrm;
      const p2Vrm = p2Anim.vrm;

      const aspect = Math.max(0.42, camera.aspect);
      const portraitBoost = aspect < 0.85 ? 2.22 / aspect : 2.7;
      const baseZ = Math.min(4.85, Math.max(2.9, portraitBoost));
      const baseY = stateRef.current.isKeyboardOpen ? 1.38 : 1.24;
      const lookY = stateRef.current.isKeyboardOpen ? 1.18 : 1.02;

      const camPos = new THREE.Vector3(0, baseY, baseZ);
      const camLook = new THREE.Vector3(0, lookY, 0);

      chargeGroup.visible = false;
      shockGroup.visible = false;
      for (const p of preChalkPuffs) p.mesh.visible = false;
      for (const p of chalkPuffs) p.mesh.visible = false;
      for (const s of sparks) s.mesh.visible = false;
      if (flashRef.current) flashRef.current.style.opacity = '0';
      if (speedLinesRef.current) speedLinesRef.current.style.opacity = '0';

      // Default base facing across podium
      p1Vrm.scene.rotation.set(0, -Math.PI / 2 - 0.14, 0);
      p2Vrm.scene.rotation.set(0, Math.PI / 2 + 0.14, 0);

      let p1AllowLift = false;
      let p2AllowLift = false;
      let p1Ground = true;
      let p2Ground = true;

      const blink1 = idleClock % 4.1 > 3.98 ? 1 : 0;
      const blink2 = (idleClock + 1.9) % 4.5 > 4.38 ? 1 : 0;

      const intro = introRef.current;
      const rt = animRef.current;

      // =====================================================
      // 1. CINEMATIC 3D FIGHTER INTRO (REAL GROUNDED MOCAP)
      // =====================================================
      if (intro && !intro.completed) {
        intro.elapsed += dt;
        const it = intro.elapsed;

        p1Vrm.scene.position.set(-0.62, 0, 0);
        p2Vrm.scene.position.set(0.62, 0, 0);

        if (it < 1.25) {
          if (!intro.p1SlamFired) {
            intro.p1SlamFired = true;
            setIntroBeat('p1');
            audioEngine.introSlam(1.0);
            p1Anim.play('Punch_Enter', { loop: false, fadeIn: 0.18, clampWhenFinished: true });
            p2Anim.play(p2IdleClip, { loop: true, fadeIn: 0.2 });
          }
          const k = easeOutCubic(it / 0.5);
          p1Vrm.scene.rotation.set(0, lerpNum(-Math.PI / 2 - 0.14, -Math.PI + 0.22, k), 0);
          setVrmExpression(p1Vrm, { angry: 0.45, happy: 0.45, blink: blink1 });
          setVrmExpression(p2Vrm, { angry: 0.4, blink: blink2 });

          camPos.set(lerpNum(-0.98, -0.62, k), 1.32, lerpNum(2.25, 1.88, k));
          camLook.set(-0.62, 1.22, 0);
        } else if (it < 2.5) {
          if (!intro.p2SlamFired) {
            intro.p2SlamFired = true;
            setIntroBeat('p2');
            audioEngine.introSlam(0.86);
            p1Anim.play(p1IdleClip, { loop: true, fadeIn: 0.25 });
            p2Anim.play('Idle_Talking_Loop', { loop: true, fadeIn: 0.18, timeScale: 1.15 });
          }
          const k = easeOutCubic((it - 1.25) / 0.5);
          p2Vrm.scene.rotation.set(0, lerpNum(Math.PI / 2 + 0.14, Math.PI - 0.22, k), 0);
          setVrmExpression(p1Vrm, { angry: 0.45, blink: blink1 });
          setVrmExpression(p2Vrm, { angry: 0.5, happy: 0.4, blink: blink2 });

          camPos.set(lerpNum(0.98, 0.62, k), 1.32, lerpNum(2.25, 1.88, k));
          camLook.set(0.62, 1.22, 0);
        } else if (it < 3.15) {
          if (!intro.gongFired) {
            intro.gongFired = true;
            setIntroBeat('fight');
            audioEngine.roundGong();
            p1Anim.play(p1IdleClip, { loop: true, fadeIn: 0.25 });
            p2Anim.play(p2IdleClip, { loop: true, fadeIn: 0.25 });
          }
          const k = easeInOutCubic((it - 2.5) / 0.65);
          camPos.set(lerpNum(0.45, 0, k), lerpNum(1.34, baseY, k), lerpNum(2.15, baseZ, k));
          camLook.set(lerpNum(0.3, 0, k), lerpNum(1.18, lookY, k), 0);
        } else {
          intro.completed = true;
          setIntroBeat('none');
          callbacksRef.current.onIntroComplete?.();
        }
      }
      // =====================================================
      // 2. GROUNDED CHARACTER PERSONALITY IDLES AT THE TABLE
      // =====================================================
      else if (!rt) {
        if (stateRef.current.p1KO) {
          p1Vrm.scene.position.x = -1.35;
          p1Vrm.scene.position.z = -0.18;
          p1AllowLift = true;
          if (p1Anim.activeClip !== 'Death01') {
            p1Anim.play('Death01', { loop: false, fadeIn: 0.15, clampWhenFinished: true });
          }
          setVrmExpression(p1Vrm, { sad: 1, blink: 1 });
        } else if (stateRef.current.p2KO) {
          p1Vrm.scene.position.set(-0.62, 0, 0);
          if (p1Anim.activeClip !== 'Dance_Loop') {
            p1Anim.play('Dance_Loop', { loop: true, fadeIn: 0.3 });
          }
          setVrmExpression(p1Vrm, { happy: 0.92, blink: blink1 });
        } else {
          p1Vrm.scene.position.set(-0.62, 0, 0);
          if (p1Anim.activeClip !== p1IdleClip) {
            p1Anim.play(p1IdleClip, { loop: true, fadeIn: 0.3 });
          }
          setVrmExpression(p1Vrm, { angry: 0.45, blink: blink1 });
        }

        if (stateRef.current.p2KO) {
          p2Vrm.scene.position.x = 1.35;
          p2Vrm.scene.position.z = -0.18;
          p2AllowLift = true;
          if (p2Anim.activeClip !== 'Death01') {
            p2Anim.play('Death01', { loop: false, fadeIn: 0.15, clampWhenFinished: true });
          }
          setVrmExpression(p2Vrm, { sad: 1, blink: 1 });
        } else if (stateRef.current.p1KO) {
          p2Vrm.scene.position.set(0.62, 0, 0);
          if (p2Anim.activeClip !== 'Dance_Loop') {
            p2Anim.play('Dance_Loop', { loop: true, fadeIn: 0.3 });
          }
          setVrmExpression(p2Vrm, { happy: 0.92, blink: blink2 });
        } else {
          p2Vrm.scene.position.set(0.62, 0, 0);
          if (p2Anim.activeClip !== p2IdleClip) {
            p2Anim.play(p2IdleClip, { loop: true, fadeIn: 0.3 });
          }
          setVrmExpression(p2Vrm, { angry: 0.45, blink: blink2 });
        }

        camPos.x = Math.sin(idleClock * 0.55) * 0.1;
      }
      // =====================================================
      // 3. REAL MOCAP SLAP COMPETITION SEQUENCE + PHYSICS KO
      // =====================================================
      else {
        rt.elapsed += dt;
        const t = rt.elapsed;
        const ev = rt.event;

        if (ev.attacker === 'clash') {
          p1Vrm.scene.position.set(-0.54, 0, 0);
          p2Vrm.scene.position.set(0.54, 0, 0);
          if (rt.stage === 0) {
            rt.stage = 1;
            p1Anim.play('Punch_Jab', { loop: false, fadeIn: 0.12, timeScale: 1.05 });
            p2Anim.play('Punch_Jab', { loop: false, fadeIn: 0.12, timeScale: 1.05 });
          }
          if (t >= 0.48 && !rt.impactFired) {
            rt.impactFired = true;
            ev.onImpact?.();
            setBanner({
              title: 'CLASH!! TIE!',
              sub: `${ev.word} • ${ev.power} PWR`,
              color: '#00e5ff',
              stroke: '#0c4a6e',
              visible: true,
            });
          }
          if (t >= 0.48 && t < 0.95) {
            const e = t - 0.48;
            shockGroup.position.set(0, 1.32, 0.12);
            shockGroup.scale.setScalar(0.5 + easeOutCubic(e / 0.45) * 1.1);
            shockGroup.visible = true;
          }
          if (t >= 1.1 && rt.stage === 1) {
            rt.stage = 2;
            p1Anim.play(p1IdleClip, { loop: true, fadeIn: 0.25 });
            p2Anim.play(p2IdleClip, { loop: true, fadeIn: 0.25 });
          }
          if (t >= rt.duration && !rt.completed) {
            rt.completed = true;
            setBanner((b) => ({ ...b, visible: false }));
            ev.onComplete?.();
          }
        } else {
          const isP1 = ev.attacker === 'p1';
          const sign = isP1 ? 1 : -1;
          const attackerAnim = isP1 ? p1Anim : p2Anim;
          const defenderAnim = isP1 ? p2Anim : p1Anim;
          const attackerVrm = attackerAnim.vrm;
          const defenderVrm = defenderAnim.vrm;
          const attackerSkin = isP1 ? p1Fighter : p2Fighter;
          const attackerIdle = isP1 ? p1IdleClip : p2IdleClip;
          const defenderIdle = isP1 ? p2IdleClip : p1IdleClip;
          const isHeavy = ev.tier === 'MYTHIC' || ev.tier === 'EPIC' || ev.isKO;
          const isCommon = ev.tier === 'COMMON';

          (handOrb.material as THREE.MeshBasicMaterial).color.setHex(attackerSkin.auraHex);

          // --- STAGE 1 (0.00s -> 0.50s): REAL CHALK BOWL DIP (PickUp_Table) ---
          if (t < 0.5) {
            if (!rt.chalkDipFired) {
              rt.chalkDipFired = true;
              setChalkBadge('CHALKING UP...');
              audioEngine.chalkDip();
              attackerAnim.play('PickUp_Table', {
                loop: false,
                fadeIn: 0.16,
                timeScale: 1.55,
                clampWhenFinished: true,
              });
              defenderAnim.play('Idle_Loop', { loop: true, fadeIn: 0.2 });
            }
            attackerVrm.scene.position.set(lerpNum(-0.62, -0.5, easeOutCubic(t / 0.4)) * sign, 0, 0.03);
            defenderVrm.scene.position.set(0.62 * sign, 0, 0);
            setVrmExpression(attackerVrm, { angry: 0.7 });
            setVrmExpression(defenderVrm, { surprised: 0.3 });
            camPos.set(-0.14 * sign, baseY - 0.04, baseZ * 0.92);
            camLook.set(0, lookY, 0.05);
          }
          // --- STAGE 2 (0.50s -> 0.94s): ICONIC CHALK POWDER CLAP (Interact) ---
          else if (t < 0.94) {
            const e = t - 0.5;
            if (!rt.chalkClapFired) {
              rt.chalkClapFired = true;
              audioEngine.chalkClap();
              attackerAnim.play('Interact', {
                loop: false,
                fadeIn: 0.14,
                timeScale: 1.5,
                clampWhenFinished: true,
              });
            }
            attackerVrm.scene.position.set(-0.5 * sign, 0, 0.03);
            defenderVrm.scene.position.set(0.62 * sign, 0, 0);
            setVrmExpression(attackerVrm, { angry: 0.85 });
            setVrmExpression(defenderVrm, { surprised: 0.55 });

            // Burst real 3D white chalk powder puff above the chalk bowl!
            const burstT = Math.max(0, e - 0.08);
            const fade = Math.max(0, 1 - burstT / 0.52);
            if (fade > 0.04) {
              for (const p of preChalkPuffs) {
                p.mesh.visible = true;
                p.mesh.position.set(
                  -0.14 * sign + p.vx * burstT * 1.4,
                  1.16 + p.vy * burstT * 1.15,
                  0.16 + p.vz * burstT * 1.15
                );
                p.mesh.scale.setScalar(p.scale0 * (0.75 + burstT * 2.8));
                p.mat.opacity = 0.8 * fade;
              }
            }
            camPos.set(-0.18 * sign, baseY, baseZ * 0.88);
          }
          // --- STAGE 3 (0.94s -> 1.42s): REAL MOCAP SLAP WIND-UP & SWING ---
          else if (t < 1.42) {
            const e = t - 0.94;
            if (rt.stage < 3) {
              rt.stage = 3;
              setChalkBadge('');
              if (isHeavy && !rt.chargeFired) {
                rt.chargeFired = true;
                audioEngine.ultCharge();
              }
              const attackClip: GameClipName =
                ev.tier === 'MYTHIC' || ev.isKO
                  ? 'Sword_Attack'
                  : ev.tier === 'EPIC' || ev.tier === 'RARE'
                  ? 'Punch_Cross'
                  : 'Punch_Jab';
              attackerAnim.play(attackClip, {
                loop: false,
                fadeIn: 0.14,
                timeScale: isHeavy ? 1.05 : 1.15,
                clampWhenFinished: true,
              });
            }
            if (e > 0.24 && !rt.whooshFired) {
              rt.whooshFired = true;
              audioEngine.whoosh();
            }

            const stepK = easeInOutCubic(e / 0.48);
            attackerVrm.scene.position.set(lerpNum(-0.5, -0.4, stepK) * sign, 0, 0.04);
            defenderVrm.scene.position.set(0.62 * sign, 0, 0);
            setVrmExpression(attackerVrm, { angry: 1.0, aa: isHeavy ? 0.65 : 0.25 });
            setVrmExpression(defenderVrm, { surprised: 1.0, oh: isHeavy ? 0.8 : 0.35 });

            // Glowing energy aura attached to the attacker's actual 3D slapping hand bone!
            if (ev.tier === 'RARE' || isHeavy) {
              const rHand = attackerVrm.humanoid.getRawBoneNode('rightHand');
              if (rHand) {
                const hp = new THREE.Vector3();
                rHand.getWorldPosition(hp);
                chargeGroup.position.copy(hp);
                chargeGroup.scale.setScalar((isHeavy ? 1.05 : 0.65) * (0.75 + Math.sin(t * 28) * 0.18));
                handHalo1.rotation.set(t * 6, t * 8, 0);
                handHalo2.rotation.set(-t * 5, t * 7, t * 3);
                chargeGroup.visible = true;
              }
            }

            if (isHeavy && e > 0.26 && speedLinesRef.current) {
              speedLinesRef.current.style.opacity = String(easeOutCubic((e - 0.26) / 0.22) * 0.78);
            }

            const pushScale = isHeavy ? 0.78 : 0.86;
            camPos.set(
              lerpNum(-0.18, 0.06, stepK) * sign,
              baseY + 0.04,
              lerpNum(baseZ * 0.88, baseZ * pushScale, stepK)
            );
            camLook.set(0.14 * sign, lookY + 0.14, 0);
          }
          // --- STAGE 4 (1.42s -> end): EXACT IMPACT, REAL HIT-REACT & BALLISTIC GRAVITY PHYSICS! ---
          else {
            const sinceHit = t - 1.42;

            if (!rt.impactFired) {
              rt.impactFired = true;
              ev.onImpact?.();
              const style = TIER_CALLOUT[ev.tier];
              setBanner({
                title: ev.isKO ? 'MYTHIC K.O.!!' : style.title,
                sub: `${ev.word} • ${ev.power} PWR (-${ev.damage} HP)`,
                color: style.color,
                stroke: style.stroke,
                visible: true,
              });

              // Trigger real human mocap reaction + real physical knockback velocity!
              if (ev.isKO) {
                defenderAnim.play('Death01', {
                  loop: false,
                  fadeIn: 0.08,
                  timeScale: 0.95,
                  clampWhenFinished: true,
                });
                rt.defVx = 1.65 * sign;
                rt.defVy = 1.85;
                rt.defVz = -0.22;
              } else if (isCommon) {
                defenderAnim.play('Hit_Chest', { loop: false, fadeIn: 0.08, timeScale: 1.25 });
                rt.defVx = 0.22 * sign;
              } else {
                defenderAnim.play('Hit_Head', {
                  loop: false,
                  fadeIn: 0.06,
                  timeScale: isHeavy ? 0.85 : 1.05,
                });
                rt.defVx = (isHeavy ? 1.45 : 0.78) * sign;
                rt.defVy = isHeavy ? 0.65 : 0;
              }
            }

            // Integrate real physics (gravity + horizontal floor friction!) on defender
            const gravity = -10.5;
            if (rt.defY > 0 || rt.defVy > 0) {
              rt.defVy += gravity * dt;
              rt.defY += rt.defVy * dt;
              if (rt.defY <= 0) {
                rt.defY = 0;
                rt.defVy = 0;
              }
            }
            const friction = rt.defY > 0.01 ? 0.985 : 0.86;
            rt.defX += rt.defVx * dt;
            rt.defZ += rt.defVz * dt;
            rt.defVx *= Math.pow(friction, dt * 60);
            rt.defVz *= Math.pow(friction, dt * 60);

            // Smoothly step back into stance if NOT knocked out!
            if (!ev.isKO && sinceHit > 0.95) {
              const rec = easeInOutCubic((sinceHit - 0.95) / Math.max(0.4, rt.duration - 2.37));
              rt.defX = lerpNum(rt.defX, 0.62 * sign, rec * 0.14);
              rt.defZ = lerpNum(rt.defZ, 0, rec * 0.14);
              if (rt.stage < 4) {
                rt.stage = 4;
                attackerAnim.play(attackerIdle, { loop: true, fadeIn: 0.3 });
                defenderAnim.play(defenderIdle, { loop: true, fadeIn: 0.3 });
              }
            } else if (ev.isKO && sinceHit > 0.9 && rt.stage < 4) {
              rt.stage = 4;
              attackerAnim.play('Dance_Loop', { loop: true, fadeIn: 0.35 });
            }

            attackerVrm.scene.position.set(
              lerpNum(-0.4, -0.62, easeOutCubic(Math.max(0, (sinceHit - 0.7) / 0.8))) * sign,
              0,
              0.04 * Math.max(0, 1 - sinceHit)
            );
            defenderVrm.scene.position.set(rt.defX, rt.defY, rt.defZ);

            // Allow lift ONLY while physically airborne from knockback impulse (floor clamps at y=0!)
            if (isP1) {
              p2AllowLift = rt.defY > 0.01 || ev.isKO;
            } else {
              p1AllowLift = rt.defY > 0.01 || ev.isKO;
            }

            setVrmExpression(attackerVrm, sinceHit > 0.7 ? { happy: 0.85 } : { angry: 1.0, aa: 0.65 });
            setVrmExpression(
              defenderVrm,
              isCommon ? { happy: 0.7 } : { sad: 1.0, blink: ev.isKO ? 1.0 : sinceHit < 0.4 ? 0.9 : 0.2 }
            );

            // Impact Flash + Shockwave + Sparks + Chalk Cloud off Cheek
            if (sinceHit < 0.1 && flashRef.current) {
              flashRef.current.style.opacity = String((isHeavy ? 0.85 : 0.42) * (1 - sinceHit / 0.1));
            }
            if (speedLinesRef.current && (isHeavy || ev.tier === 'RARE')) {
              speedLinesRef.current.style.opacity = String(Math.max(0, (isHeavy ? 0.9 : 0.45) * (1 - sinceHit / 1.1)));
            }

            const impactPos = new THREE.Vector3(0.45 * sign, 1.34, 0.14);
            if (sinceHit < 0.32) {
              shockGroup.position.copy(impactPos);
              shockGroup.rotation.set(0.1, -0.35 * sign, 0);
              shockGroup.scale.setScalar((isHeavy ? 0.7 : 0.4) + easeOutCubic(sinceHit / 0.32) * (isHeavy ? 1.15 : 0.55));
              shockGroup.visible = true;

              for (const s of sparks) {
                s.mesh.visible = true;
                const r = 0.16 + sinceHit * 2.5 * s.speed;
                s.mesh.position.set(
                  impactPos.x + Math.cos(s.angle) * r,
                  impactPos.y + Math.sin(s.angle) * r,
                  impactPos.z + 0.05
                );
                s.mesh.rotation.z = s.angle - Math.PI / 2;
              }
            }

            if (!isCommon && sinceHit < 1.15) {
              const fade = 1 - sinceHit / 1.15;
              const count = isHeavy ? chalkPuffs.length : 10;
              for (let i = 0; i < count; i++) {
                const p = chalkPuffs[i];
                p.mesh.visible = true;
                p.mesh.position.set(
                  impactPos.x + p.vx * sign * sinceHit * 1.35,
                  impactPos.y + p.vy * sinceHit * 0.85 - sinceHit * sinceHit * 0.35,
                  impactPos.z + p.vz * sinceHit * 1.05
                );
                p.mesh.scale.setScalar(p.scale0 * (0.95 + sinceHit * 2.0));
                p.mat.opacity = 0.65 * fade;
              }
            }

            // Camera punch-shake + Tekken 3D Orbit Camera on Epic/Mythic/K.O.!
            const shakeAmp = sinceHit < 0.24 ? (1 - sinceHit / 0.24) * (isHeavy ? 0.06 : 0.025) : 0;
            const sx = Math.sin(sinceHit * 190) * shakeAmp;
            const sy = Math.cos(sinceHit * 220) * shakeAmp;

            if (isHeavy || ev.isKO) {
              const orbit = easeInOutCubic(Math.min(1, sinceHit / Math.max(0.8, rt.duration - 1.42)));
              const angle = lerpNum(0.08, -0.58, orbit) * sign;
              const radius = lerpNum(baseZ * 0.78, baseZ * 0.98, orbit);
              camPos.set(
                Math.sin(angle) * radius + 0.14 * sign + sx,
                lerpNum(baseY + 0.04, baseY - 0.16, orbit) + sy,
                Math.cos(angle) * radius
              );
              camLook.set(lerpNum(0.2, 0.38, orbit) * sign, lerpNum(lookY + 0.12, lookY - 0.04, orbit), -0.05);
            } else {
              const rec = easeInOutCubic(Math.min(1, sinceHit / Math.max(0.6, rt.duration - 1.42)));
              camPos.set(lerpNum(0.06, 0, rec) * sign + sx, baseY + sy, lerpNum(baseZ * 0.86, baseZ, rec));
              camLook.set(lerpNum(0.16, 0, rec) * sign, lookY, 0);
            }

            if (t >= rt.duration && !rt.completed) {
              rt.completed = true;
              setBanner((b) => ({ ...b, visible: false }));
              ev.onComplete?.();
            }
          }
        }
      }

      camera.position.copy(camPos);
      camera.lookAt(camLook);

      // Update AnimationMixers + VRM Spring Bones + Real-time Foot Grounding!
      p1Anim.update(dt, { ground: p1Ground, allowLift: p1AllowLift, floorY: 0 });
      p2Anim.update(dt, { ground: p2Ground, allowLift: p2AllowLift, floorY: 0 });

      // Track grounded contact shadows right underneath each fighter's hips/feet on the floor!
      p1Shadow.position.set(p1Vrm.scene.position.x, 0.016, p1Vrm.scene.position.z);
      p1Shadow.scale.setScalar(Math.max(0.45, 1 - p1Vrm.scene.position.y * 0.45));
      p2Shadow.position.set(p2Vrm.scene.position.x, 0.016, p2Vrm.scene.position.z);
      p2Shadow.scale.setScalar(Math.max(0.45, 1 - p2Vrm.scene.position.y * 0.45));

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      if (p1Anim) {
        const v1 = p1Anim.vrm;
        p1Anim.dispose();
        disposeVrm(v1);
      }
      if (p2Anim) {
        const v2 = p2Anim.vrm;
        p2Anim.dispose();
        disposeVrm(v2);
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [p1Fighter.vrmUrl, p1Fighter.personality, p1Fighter.rimHex, p2Fighter.vrmUrl, p2Fighter.personality, p2Fighter.rimHex]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
      <img
        src={STAGE_BG_URL}
        alt="Tournament Arena"
        className="absolute inset-0 w-full h-full object-cover object-center"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-transparent to-slate-950/88" />

      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div
        ref={speedLinesRef}
        className="absolute inset-0 opacity-0 transition-opacity duration-75"
        style={{
          background:
            'repeating-conic-gradient(from 0deg at 50% 45%, rgba(255,255,255,0.26) 0deg 1.5deg, transparent 1.5deg 8deg)',
          maskImage: 'radial-gradient(circle at 50% 45%, transparent 24%, black 66%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 45%, transparent 24%, black 66%)',
        }}
      />

      <div
        ref={flashRef}
        className="absolute inset-0 opacity-0"
        style={{
          background: 'radial-gradient(circle at 50% 45%, #ffffff, #ffe53b 45%, rgba(255,42,85,0.85))',
        }}
      />

      {/* Cinematic 3D Fighter Intro Broadcast Nameplates */}
      {introBeat === 'p1' && (
        <div className="absolute inset-x-0 bottom-[18%] px-4 z-20">
          <div className="intro-banner-left broadcast-plate chamfer-md border-l-4 border-l-cyan-400 px-5 py-3 max-w-[300px]">
            <div className="text-[10px] font-bold tracking-[0.22em] text-cyan-300 uppercase">
              CHALLENGER // P1
            </div>
            <div className="logo-stroke text-3xl text-white leading-none mt-0.5">
              {p1Fighter.name}
            </div>
            <div className="text-xs font-bold uppercase tracking-wider text-amber-300 mt-1">
              {p1Fighter.title} — {p1Fighter.tagline}
            </div>
          </div>
        </div>
      )}

      {introBeat === 'p2' && (
        <div className="absolute inset-x-0 bottom-[18%] px-4 flex justify-end z-20">
          <div className="intro-banner-right broadcast-plate chamfer-md border-r-4 border-r-rose-500 px-5 py-3 max-w-[300px] text-right">
            <div className="text-[10px] font-bold tracking-[0.22em] text-rose-400 uppercase">
              DEFENDING RIVAL // P2
            </div>
            <div className="logo-stroke text-3xl text-white leading-none mt-0.5">
              {p2Name}
            </div>
            <div className="text-xs font-bold uppercase tracking-wider text-amber-300 mt-1">
              {p2Fighter.title} — {p2Fighter.tagline}
            </div>
          </div>
        </div>
      )}

      {introBeat === 'fight' && (
        <div className="absolute inset-0 flex items-center justify-center z-20">
          <div className="slam-in text-center">
            <div className="text-xs font-bold tracking-[0.35em] text-cyan-300 uppercase">
              STEP TO THE TABLE
            </div>
            <div
              className="logo-stroke text-5xl text-amber-300 leading-none mt-1"
              style={{ transform: 'rotate(-5deg)' }}
            >
              READY... SLAP!
            </div>
          </div>
        </div>
      )}

      {chalkBadge && !banner.visible && (
        <div className="absolute inset-x-0 top-[18%] flex justify-center z-20">
          <div className="slam-in broadcast-plate-gold chamfer-sm px-4 py-1 text-xs font-bold tracking-[0.22em] uppercase text-amber-300">
            {chalkBadge}
          </div>
        </div>
      )}

      {banner.visible && (
        <div className="absolute inset-x-3 top-[16%] flex flex-col items-center text-center slam-in z-20">
          <div
            className="font-display italic uppercase tracking-wider text-3xl sm:text-4xl leading-none"
            style={{
              color: banner.color,
              WebkitTextStroke: `2.5px ${banner.stroke}`,
              paintOrder: 'stroke fill',
              textShadow: '0 6px 22px rgba(0,0,0,0.88), 0 0 28px rgba(255,214,0,0.6)',
              transform: 'rotate(-5deg)',
            }}
          >
            {banner.title}
          </div>
          <div className="mt-2 broadcast-plate-gold chamfer-sm px-3.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-200">
            {banner.sub}
          </div>
        </div>
      )}
    </div>
  );
};
