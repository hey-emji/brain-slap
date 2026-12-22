import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { FighterSkin } from '../data/fighters';
import type { RarityTier } from '../engine/answerValidator';
import { audioEngine } from '../engine/audioEngine';
import { STAGE_BG_URL } from '../engine/spriteLoader';
import {
  applyInterpolatedPose,
  applyPersonalityIdle,
  buildSlapPodium,
  disposeVrm,
  easeInOutCubic,
  easeInQuart,
  easeOutCubic,
  lerpNum,
  loadVrmModel,
  POSE_AIRBORNE_KO,
  POSE_CHALK_CLAP_OPEN,
  POSE_CHALK_CLAP_SHUT,
  POSE_CHALK_DIP,
  POSE_DEFEND_NERVOUS,
  POSE_DEFEND_READY,
  POSE_HIT_HEAVY,
  POSE_HIT_LIGHT,
  POSE_KO_DOWN,
  POSE_MEASURE,
  POSE_MEASURE_TAP,
  POSE_SLAP_FOLLOW,
  POSE_STANDOFF,
  POSE_TAUNT_BECKON,
  POSE_VICTORY,
  POSE_WINDUP_HEAVY,
  POSE_WINDUP_LIGHT,
  setVrmExpression,
} from '../engine/vrmPoses';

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
  chalkDipFired: boolean;
  chalkClapFired: boolean;
  chargeFired: boolean;
  whooshFired: boolean;
  impactFired: boolean;
  completed: boolean;
  duration: number;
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

  // Start / skip cinematic 3D fighter intro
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

  // Trigger a new slap animation sequence (with Pre-Slap Chalk Powder Ritual!)
  useEffect(() => {
    if (!activeSlap) {
      animRef.current = null;
      setChalkBadge('');
      setBanner((b) => (b.visible ? { ...b, visible: false } : b));
      return;
    }
    const isHeavy = activeSlap.tier === 'MYTHIC' || activeSlap.tier === 'EPIC' || activeSlap.isKO;
    // Chalk ritual adds ~0.78s of pure Power Slap hype before Measure -> Windup -> Impact!
    const duration =
      activeSlap.attacker === 'clash' ? 2.1 : isHeavy ? 4.25 : 2.95;
    animRef.current = {
      event: activeSlap,
      elapsed: 0,
      chalkDipFired: false,
      chalkClapFired: false,
      chargeFired: false,
      whooshFired: false,
      impactFired: false,
      completed: false,
      duration,
    };
  }, [activeSlap]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let rafId = 0;
    let p1Vrm: VRM | null = null;
    let p2Vrm: VRM | null = null;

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
    // Official Pixiv MToon setting: crisp anime skin & eyes without washed-out highlights!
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

    // Arena ring floor & Championship Slap Podium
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

    // 3D VFX: Hand Charge Aura, Shockwave Rings, Chalk Dust Puffs (both pre-slap clap & cheek explosion!), Sparks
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

    // Pre-slap chalk clap dust puffs (pure white powder burst over the bowl!)
    const preChalkPuffs: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      vx: number;
      vy: number;
      vz: number;
      scale0: number;
    }> = [];
    const puffGeo = new THREE.SphereGeometry(0.05, 10, 10);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.visible = false;
      const a = (i / 14) * Math.PI * 2;
      preChalkPuffs.push({
        mesh,
        mat,
        vx: Math.cos(a) * (0.45 + (i % 3) * 0.22),
        vy: 0.45 + (i % 4) * 0.25,
        vz: Math.sin(a) * 0.38,
        scale0: 0.55 + (i % 3) * 0.28,
      });
      scene.add(mesh);
    }

    // Cheek impact chalk explosion puffs
    const chalkPuffs: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      vx: number;
      vy: number;
      vz: number;
      scale0: number;
    }> = [];
    for (let i = 0; i < 20; i++) {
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
      chalkPuffs.push({
        mesh,
        mat,
        vx: 1.1 + Math.cos(a) * spd * 0.55,
        vy: ((i % 7) - 3) * 0.25 + 0.35,
        vz: ((i % 5) - 2) * 0.22,
        scale0: 0.65 + (i % 4) * 0.3,
      });
      scene.add(mesh);
    }

    const sparks: Array<{ mesh: THREE.Mesh; angle: number; speed: number }> = [];
    const sparkGeo = new THREE.ConeGeometry(0.016, 0.28, 5);
    for (let i = 0; i < 12; i++) {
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
      sparks.push({ mesh, angle: (i / 12) * Math.PI * 2, speed: 0.85 + (i % 3) * 0.42 });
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

    void Promise.all([
      loadVrmModel(p1Fighter.vrmUrl),
      loadVrmModel(p2Fighter.vrmUrl),
    ])
      .then(([v1, v2]) => {
        if (disposed) {
          disposeVrm(v1);
          disposeVrm(v2);
          return;
        }
        p1Vrm = v1;
        p2Vrm = v2;
        scene.add(v1.scene);
        scene.add(v2.scene);
        callbacksRef.current.onModelsReady?.();
      })
      .catch((err) => {
        console.error('VRM load failed:', err);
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

      if (!p1Vrm || !p2Vrm) {
        renderer.render(scene, camera);
        return;
      }

      const aspect = Math.max(0.42, camera.aspect);
      const portraitBoost = aspect < 0.85 ? 2.18 / aspect : 2.65;
      const baseZ = Math.min(4.75, Math.max(2.85, portraitBoost));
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

      p1Vrm.scene.rotation.set(0, -Math.PI / 2 - 0.16, 0);
      p2Vrm.scene.rotation.set(0, Math.PI / 2 + 0.16, 0);

      const intro = introRef.current;
      const rt = animRef.current;

      // =====================================================
      // 1. CINEMATIC 3D FIGHTER INTRO (P1 -> P2 -> READY SLAP!)
      // =====================================================
      if (intro && !intro.completed) {
        intro.elapsed += dt;
        const it = intro.elapsed;

        p1Vrm.scene.position.set(-0.56, 0, 0);
        p2Vrm.scene.position.set(0.56, 0, 0);

        if (it < 1.25) {
          if (!intro.p1SlamFired) {
            intro.p1SlamFired = true;
            setIntroBeat('p1');
            audioEngine.introSlam(1.0);
          }
          const k = easeOutCubic(it / 0.5);
          // Turn smoothly from facing right (-PI/2) to facing camera (-PI + 0.22)!
          p1Vrm.scene.rotation.set(0, lerpNum(-Math.PI / 2 - 0.16, -Math.PI + 0.22, k), 0);
          applyInterpolatedPose(p1Vrm, POSE_STANDOFF, POSE_VICTORY, k);
          setVrmExpression(p1Vrm, { angry: 0.45, happy: 0.5 });
          applyPersonalityIdle(p2Vrm, p2Fighter.personality, idleClock, 'arena');

          camPos.set(lerpNum(-0.92, -0.58, k), 1.32, lerpNum(2.2, 1.85, k));
          camLook.set(-0.56, 1.24, 0);
        } else if (it < 2.5) {
          if (!intro.p2SlamFired) {
            intro.p2SlamFired = true;
            setIntroBeat('p2');
            audioEngine.introSlam(0.86);
          }
          const k = easeOutCubic((it - 1.25) / 0.5);
          applyPersonalityIdle(p1Vrm, p1Fighter.personality, idleClock, 'arena');
          // Turn smoothly from facing left (+PI/2) to facing camera (+PI - 0.22)!
          p2Vrm.scene.rotation.set(0, lerpNum(Math.PI / 2 + 0.16, Math.PI - 0.22, k), 0);
          applyInterpolatedPose(p2Vrm, POSE_STANDOFF, POSE_TAUNT_BECKON, k);
          setVrmExpression(p2Vrm, { angry: 0.55, happy: 0.45 });

          camPos.set(lerpNum(0.92, 0.58, k), 1.32, lerpNum(2.2, 1.85, k));
          camLook.set(0.56, 1.24, 0);
        } else if (it < 3.15) {
          if (!intro.gongFired) {
            intro.gongFired = true;
            setIntroBeat('fight');
            audioEngine.roundGong();
          }
          const k = easeInOutCubic((it - 2.5) / 0.65);
          const b1 = applyPersonalityIdle(p1Vrm, p1Fighter.personality, idleClock, 'arena');
          const b2 = applyPersonalityIdle(p2Vrm, p2Fighter.personality, idleClock + 1.1, 'arena');
          p1Vrm.scene.position.y = b1;
          p2Vrm.scene.position.y = b2;

          camPos.set(lerpNum(0.45, 0, k), lerpNum(1.36, baseY, k), lerpNum(2.15, baseZ, k));
          camLook.set(lerpNum(0.3, 0, k), lerpNum(1.18, lookY, k), 0);
        } else {
          intro.completed = true;
          setIntroBeat('none');
          callbacksRef.current.onIntroComplete?.();
        }
      }
      // =====================================================
      // 2. ALIVE CHARACTER PERSONALITY IDLES AT THE CHALK TABLE
      // =====================================================
      else if (!rt) {
        p1Vrm.scene.position.set(-0.56, 0, 0);
        p2Vrm.scene.position.set(0.56, 0, 0);

        if (stateRef.current.p1KO) {
          p1Vrm.scene.position.set(-1.55, 0.05, -0.22);
          p1Vrm.scene.rotation.set(0, -Math.PI / 2 + 0.25, 0.32);
          applyInterpolatedPose(p1Vrm, POSE_KO_DOWN, POSE_KO_DOWN, 1);
          setVrmExpression(p1Vrm, { sad: 1, blink: 1 });
        } else if (stateRef.current.p2KO) {
          applyInterpolatedPose(p1Vrm, POSE_VICTORY, POSE_VICTORY, 1, Math.sin(idleClock * 2.8) * 0.04);
          setVrmExpression(p1Vrm, { happy: 0.92 });
        } else {
          const b1 = applyPersonalityIdle(p1Vrm, p1Fighter.personality, idleClock, 'arena');
          p1Vrm.scene.position.y = b1;
        }

        if (stateRef.current.p2KO) {
          p2Vrm.scene.position.set(1.55, 0.05, -0.22);
          p2Vrm.scene.rotation.set(0, Math.PI / 2 - 0.25, -0.32);
          applyInterpolatedPose(p2Vrm, POSE_KO_DOWN, POSE_KO_DOWN, 1);
          setVrmExpression(p2Vrm, { sad: 1, blink: 1 });
        } else if (stateRef.current.p1KO) {
          applyInterpolatedPose(p2Vrm, POSE_VICTORY, POSE_VICTORY, 1, Math.sin(idleClock * 2.8) * 0.04);
          setVrmExpression(p2Vrm, { happy: 0.92 });
        } else {
          const b2 = applyPersonalityIdle(p2Vrm, p2Fighter.personality, idleClock + 1.35, 'arena');
          p2Vrm.scene.position.y = b2;
        }

        camPos.x = Math.sin(idleClock * 0.65) * 0.12;
      }
      // =====================================================
      // 3. ACTIVE SLAP COMPETITION SEQUENCE (CHALK -> MEASURE -> WINDUP -> IMPACT -> KO)
      // =====================================================
      else {
        rt.elapsed += dt;
        const t = rt.elapsed;
        const ev = rt.event;

        if (ev.attacker === 'clash') {
          p1Vrm.scene.position.set(-0.52, 0, 0);
          p2Vrm.scene.position.set(0.52, 0, 0);
          if (t < 0.72) {
            const k = easeInOutCubic(t / 0.72);
            applyInterpolatedPose(p1Vrm, POSE_STANDOFF, POSE_WINDUP_LIGHT, k);
            applyInterpolatedPose(p2Vrm, POSE_STANDOFF, POSE_WINDUP_LIGHT, k);
            setVrmExpression(p1Vrm, { angry: 0.9 });
            setVrmExpression(p2Vrm, { angry: 0.9 });
          } else if (t < 0.92) {
            const k = easeInQuart((t - 0.72) / 0.2);
            applyInterpolatedPose(p1Vrm, POSE_WINDUP_LIGHT, POSE_SLAP_FOLLOW, k);
            applyInterpolatedPose(p2Vrm, POSE_WINDUP_LIGHT, POSE_SLAP_FOLLOW, k);
          } else {
            if (!rt.impactFired) {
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
            const e = t - 0.92;
            applyInterpolatedPose(p1Vrm, POSE_SLAP_FOLLOW, POSE_STANDOFF, easeOutCubic(e / 0.95));
            applyInterpolatedPose(p2Vrm, POSE_SLAP_FOLLOW, POSE_STANDOFF, easeOutCubic(e / 0.95));
            shockGroup.position.set(0, 1.32, 0.12);
            shockGroup.scale.setScalar(0.5 + easeOutCubic(e / 0.5) * 1.1);
            shockGroup.visible = e < 0.45;
          }
          if (t >= rt.duration && !rt.completed) {
            rt.completed = true;
            setBanner((b) => ({ ...b, visible: false }));
            ev.onComplete?.();
          }
        } else {
          const isP1 = ev.attacker === 'p1';
          const sign = isP1 ? 1 : -1;
          const attacker = isP1 ? p1Vrm : p2Vrm;
          const defender = isP1 ? p2Vrm : p1Vrm;
          const attackerSkin = isP1 ? p1Fighter : p2Fighter;
          const isHeavy = ev.tier === 'MYTHIC' || ev.tier === 'EPIC' || ev.isKO;
          const isCommon = ev.tier === 'COMMON';
          const windPose = isCommon ? POSE_WINDUP_LIGHT : POSE_WINDUP_HEAVY;

          (handOrb.material as THREE.MeshBasicMaterial).color.setHex(attackerSkin.auraHex);

          // --- PHASE 0A (0.00s -> 0.42s): CHALK BOWL DIP! ---
          if (t < 0.42) {
            if (!rt.chalkDipFired) {
              rt.chalkDipFired = true;
              setChalkBadge('CHALKING UP...');
              audioEngine.chalkDip();
            }
            const k = easeInOutCubic(t / 0.42);
            attacker.scene.position.set(lerpNum(-0.56, -0.48, k) * sign, 0, 0.04 * k);
            defender.scene.position.set(0.56 * sign, 0, 0);
            applyInterpolatedPose(attacker, POSE_STANDOFF, POSE_CHALK_DIP, k);
            applyInterpolatedPose(defender, POSE_STANDOFF, POSE_DEFEND_READY, k);
            setVrmExpression(attacker, { angry: 0.65 });
            setVrmExpression(defender, { surprised: 0.25 * k });
            camPos.set(-0.14 * sign, baseY - 0.04, baseZ * 0.92);
            camLook.set(0, lookY - 0.02, 0.08);
          }
          // --- PHASE 0B (0.42s -> 0.80s): ICONIC CHALK POWDER CLAP! ---
          else if (t < 0.8) {
            const e = t - 0.42;
            attacker.scene.position.set(-0.48 * sign, 0, 0.04);
            defender.scene.position.set(0.56 * sign, 0, 0);
            if (e < 0.16) {
              applyInterpolatedPose(attacker, POSE_CHALK_DIP, POSE_CHALK_CLAP_OPEN, easeOutCubic(e / 0.16));
            } else {
              if (!rt.chalkClapFired) {
                rt.chalkClapFired = true;
                audioEngine.chalkClap();
              }
              const clapK = easeInQuart(Math.min(1, (e - 0.16) / 0.1));
              applyInterpolatedPose(attacker, POSE_CHALK_CLAP_OPEN, POSE_CHALK_CLAP_SHUT, clapK);
              // Burst white powder cloud from attacker's palms right over the chalk table!
              const burstT = Math.max(0, e - 0.22);
              if (burstT > 0) {
                const fade = Math.max(0, 1 - burstT / 0.55);
                for (const p of preChalkPuffs) {
                  p.mesh.visible = fade > 0.04;
                  p.mesh.position.set(
                    -0.16 * sign + p.vx * burstT * 1.4,
                    1.18 + p.vy * burstT * 1.15,
                    0.16 + p.vz * burstT * 1.2
                  );
                  p.mesh.scale.setScalar(p.scale0 * (0.75 + burstT * 3.0));
                  p.mat.opacity = 0.8 * fade;
                }
              }
            }
            applyInterpolatedPose(defender, POSE_DEFEND_READY, POSE_DEFEND_NERVOUS, easeOutCubic(e / 0.38));
            setVrmExpression(attacker, { angry: 0.85 });
            setVrmExpression(defender, { surprised: 0.5 });
            camPos.set(-0.16 * sign, baseY, baseZ * 0.9);
          }
          // --- PHASE 1 (0.80s -> 1.12s): MEASURE-UP ACROSS PODIUM ---
          else if (t < 1.12) {
            const e = t - 0.8;
            if (e < 0.05) setChalkBadge('');
            attacker.scene.position.set(-0.52 * sign, 0, 0.02);
            defender.scene.position.set(0.56 * sign, 0, 0);
            const tap = Math.sin((e / 0.32) * Math.PI) * 0.5 + 0.5;
            applyInterpolatedPose(attacker, POSE_MEASURE, POSE_MEASURE_TAP, tap);
            applyInterpolatedPose(defender, POSE_DEFEND_READY, POSE_DEFEND_NERVOUS, 0.5);
            setVrmExpression(attacker, { angry: 0.85 });
            setVrmExpression(defender, { surprised: 0.65 });
            // Keep fading chalk cloud floating gently in the air!
            const burstT = t - 0.64;
            const fade = Math.max(0, 1 - burstT / 0.62);
            if (fade > 0.04) {
              for (const p of preChalkPuffs) {
                p.mesh.visible = true;
                p.mesh.position.set(
                  -0.16 * sign + p.vx * burstT * 1.25,
                  1.18 + p.vy * burstT * 0.95,
                  0.16 + p.vz * burstT * 1.1
                );
                p.mesh.scale.setScalar(p.scale0 * (0.85 + burstT * 2.4));
                p.mat.opacity = 0.68 * fade;
              }
            }
            camPos.set(-0.16 * sign, baseY, baseZ * 0.9);
          }
          // --- PHASE 2 (1.12s -> 1.78s): FULL-BODY WIND-UP & ENERGY CHARGE ---
          else if (t < 1.78) {
            if (!rt.chargeFired && isHeavy) {
              rt.chargeFired = true;
              audioEngine.ultCharge();
            }
            const k = easeInOutCubic((t - 1.12) / 0.56);
            attacker.scene.position.set(lerpNum(-0.52, -0.46, k) * sign, 0, 0.04 * k);
            defender.scene.position.set(0.56 * sign, 0, 0);
            applyInterpolatedPose(attacker, POSE_MEASURE, windPose, k);
            applyInterpolatedPose(defender, POSE_DEFEND_READY, POSE_DEFEND_NERVOUS, k);
            setVrmExpression(attacker, { angry: 1.0, aa: isHeavy ? 0.45 * k : 0 });
            setVrmExpression(defender, { surprised: lerpNum(0.6, 1.0, k), oh: isHeavy ? 0.7 * k : 0.3 * k });

            if (ev.tier === 'RARE' || isHeavy) {
              const rHand = attacker.humanoid?.getNormalizedBoneNode('rightHand' as never);
              if (rHand) {
                const hp = new THREE.Vector3();
                rHand.getWorldPosition(hp);
                chargeGroup.position.copy(hp);
                const pulse = 0.72 + Math.sin(t * 26) * 0.18;
                chargeGroup.scale.setScalar((isHeavy ? 1.08 : 0.65) * k * pulse);
                handHalo1.rotation.set(t * 6, t * 8, 0);
                handHalo2.rotation.set(-t * 5, t * 7, t * 3);
                chargeGroup.visible = k > 0.15;
              }
            }

            const pushScale = isHeavy ? 0.78 : 0.88;
            camPos.set(
              lerpNum(-0.16, -0.42, k) * sign,
              baseY + 0.04 * k,
              lerpNum(baseZ * 0.9, baseZ * pushScale, k)
            );
            camLook.set(0.08 * sign * k, lookY + 0.12 * k, 0);
          }
          // --- PHASE 3 (1.78s -> 1.95s): LIGHTNING WHIP SLAP SWING! ---
          else if (t < 1.95) {
            if (!rt.whooshFired) {
              rt.whooshFired = true;
              audioEngine.whoosh();
            }
            const k = easeInQuart((t - 1.78) / 0.17);
            attacker.scene.position.set(lerpNum(-0.46, -0.34, k) * sign, 0, 0.04);
            defender.scene.position.set(0.56 * sign, 0, 0);
            applyInterpolatedPose(attacker, windPose, POSE_SLAP_FOLLOW, k);
            applyInterpolatedPose(
              defender,
              POSE_DEFEND_NERVOUS,
              isCommon ? POSE_HIT_LIGHT : POSE_HIT_HEAVY,
              Math.max(0, (k - 0.7) / 0.3)
            );
            setVrmExpression(attacker, { angry: 1.0, aa: 0.85 });
            setVrmExpression(defender, { surprised: 1.0, oh: 0.85 });

            if (isHeavy && speedLinesRef.current) {
              speedLinesRef.current.style.opacity = String(k * 0.75);
            }
            camPos.set(lerpNum(-0.42, 0.06, k) * sign, baseY + 0.04, baseZ * (isHeavy ? 0.74 : 0.84));
            camLook.set(0.16 * sign, lookY + 0.14, 0);
          }
          // --- PHASE 4 (1.95s -> 2.22s): IMPACT HITSTOP + CHEEK CHALK EXPLOSION! ---
          else if (t < 2.22) {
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
            }
            const e = t - 1.95;
            const shakeAmp = isHeavy ? 0.065 : ev.tier === 'RARE' ? 0.035 : 0.016;
            const shake = (1 - e / 0.27) * shakeAmp;
            const sx = Math.sin(e * 190) * shake;
            const sy = Math.cos(e * 220) * shake;

            attacker.scene.position.set(-0.34 * sign, 0, 0.04);
            defender.scene.position.set((0.56 + e * (isHeavy ? 0.38 : 0.14)) * sign, 0, -0.02);

            applyInterpolatedPose(attacker, POSE_SLAP_FOLLOW, POSE_SLAP_FOLLOW, 1);
            applyInterpolatedPose(
              defender,
              isCommon ? POSE_HIT_LIGHT : POSE_HIT_HEAVY,
              isCommon ? POSE_HIT_LIGHT : POSE_HIT_HEAVY,
              1
            );

            setVrmExpression(attacker, { angry: 1.0, aa: 0.85 });
            setVrmExpression(defender, isCommon ? { happy: 0.55 } : { sad: 1.0, blink: 1.0, aa: 0.85 });

            if (flashRef.current && e < 0.09) {
              flashRef.current.style.opacity = String((isHeavy ? 0.85 : 0.42) * (1 - e / 0.09));
            }
            if (speedLinesRef.current && (isHeavy || ev.tier === 'RARE')) {
              speedLinesRef.current.style.opacity = isHeavy ? '0.92' : '0.45';
            }

            const impactPos = new THREE.Vector3(0.42 * sign, 1.34, 0.14);
            shockGroup.position.copy(impactPos);
            shockGroup.rotation.set(0.1, -0.35 * sign, 0);
            shockGroup.scale.setScalar((isHeavy ? 0.72 : 0.42) + easeOutCubic(e / 0.27) * (isHeavy ? 1.15 : 0.55));
            shockGroup.visible = true;

            if (!isCommon) {
              const count = isHeavy ? chalkPuffs.length : 10;
              for (let i = 0; i < count; i++) {
                const p = chalkPuffs[i];
                p.mesh.visible = true;
                p.mesh.position.set(
                  impactPos.x + p.vx * sign * e * 2.2,
                  impactPos.y + p.vy * e * 1.7,
                  impactPos.z + p.vz * e * 1.6
                );
                p.mesh.scale.setScalar(p.scale0 * (0.7 + e * 4.2));
                p.mat.opacity = 0.85 * (1 - e * 1.5);
              }
            }
            for (const s of sparks) {
              s.mesh.visible = true;
              const r = 0.16 + e * 2.6 * s.speed;
              s.mesh.position.set(
                impactPos.x + Math.cos(s.angle) * r,
                impactPos.y + Math.sin(s.angle) * r,
                impactPos.z + 0.05
              );
              s.mesh.rotation.z = s.angle - Math.PI / 2;
            }

            camPos.set(0.06 * sign + sx, baseY + 0.04 + sy, baseZ * (isHeavy ? 0.72 : 0.84));
            camLook.set(0.22 * sign + sx * 0.5, lookY + 0.16 + sy * 0.5, 0);
          }
          // --- PHASE 5 (2.22s -> end): FOLLOW-THROUGH OR TEKKEN 3D ORBIT K.O. LAUNCH! ---
          else {
            const remDur = Math.max(0.4, rt.duration - 2.22);
            const k = Math.min(1, (t - 2.22) / remDur);

            if (isHeavy || ev.isKO) {
              const launch = easeOutCubic(Math.min(1, k * 1.18));
              const arcY = Math.sin(Math.min(1, k * 1.2) * Math.PI) * (ev.isKO || ev.tier === 'MYTHIC' ? 0.62 : 0.25);
              const landK = k > 0.68 ? easeInOutCubic((k - 0.68) / 0.32) : 0;

              attacker.scene.position.set(-0.34 * sign, 0, 0.04);
              if (ev.isKO) {
                defender.scene.position.set(
                  lerpNum(0.65, 1.58, launch) * sign,
                  Math.max(0.05, arcY * (1 - landK * 0.85)),
                  lerpNum(-0.02, -0.24, launch)
                );
                defender.scene.rotation.set(
                  0,
                  (isP1 ? Math.PI / 2 + 0.16 : -Math.PI / 2 - 0.16) - launch * 0.4 * sign,
                  -launch * 0.32 * sign
                );
                if (k < 0.68) {
                  applyInterpolatedPose(defender, POSE_HIT_HEAVY, POSE_AIRBORNE_KO, easeOutCubic(k / 0.42));
                } else {
                  applyInterpolatedPose(defender, POSE_AIRBORNE_KO, POSE_KO_DOWN, landK);
                }
              } else {
                const rec = k > 0.55 ? easeInOutCubic((k - 0.55) / 0.45) : 0;
                defender.scene.position.set(
                  lerpNum(0.65, lerpNum(1.22, 0.56, rec), launch) * sign,
                  arcY * (1 - rec),
                  -0.1 * (1 - rec)
                );
                applyInterpolatedPose(
                  defender,
                  POSE_HIT_HEAVY,
                  k < 0.55 ? POSE_AIRBORNE_KO : POSE_STANDOFF,
                  k < 0.55 ? easeOutCubic(k / 0.55) * 0.65 : rec
                );
              }

              applyInterpolatedPose(
                attacker,
                POSE_SLAP_FOLLOW,
                ev.isKO ? POSE_VICTORY : POSE_STANDOFF,
                Math.max(0, (k - 0.42) / 0.58)
              );
              setVrmExpression(attacker, k > 0.5 ? { happy: 0.85 } : { angry: 0.9 });
              setVrmExpression(defender, { sad: 1.0, blink: ev.isKO ? 1.0 : 0.4 });

              if (speedLinesRef.current) {
                speedLinesRef.current.style.opacity = String(Math.max(0, 0.82 * (1 - k * 1.4)));
              }

              const sinceHit = t - 1.95;
              if (sinceHit < 1.15) {
                const fade = 1 - sinceHit / 1.15;
                for (const p of chalkPuffs) {
                  p.mesh.visible = true;
                  p.mesh.position.set(
                    0.42 * sign + p.vx * sign * sinceHit * 1.3,
                    1.34 + p.vy * sinceHit * 0.8 - sinceHit * sinceHit * 0.35,
                    0.14 + p.vz * sinceHit * 1.05
                  );
                  p.mesh.scale.setScalar(p.scale0 * (1.2 + sinceHit * 1.6));
                  p.mat.opacity = 0.52 * fade;
                }
              }

              const orbit = easeInOutCubic(k);
              const orbitAngle = lerpNum(0.08, -0.62, orbit) * sign;
              const radius = lerpNum(baseZ * 0.76, baseZ * 0.98, orbit);
              camPos.set(
                Math.sin(orbitAngle) * radius + 0.16 * sign,
                lerpNum(baseY + 0.02, baseY - 0.18, orbit),
                Math.cos(orbitAngle) * radius
              );
              camLook.set(lerpNum(0.22, 0.42, orbit) * sign, lerpNum(lookY + 0.14, lookY, orbit), -0.06);
            } else {
              const rec = easeInOutCubic(k);
              attacker.scene.position.set(lerpNum(-0.34, -0.56, rec) * sign, 0, 0.04 * (1 - rec));
              defender.scene.position.set(lerpNum(0.62, 0.56, rec) * sign, 0, 0);
              applyInterpolatedPose(attacker, POSE_SLAP_FOLLOW, POSE_STANDOFF, rec);
              applyInterpolatedPose(defender, isCommon ? POSE_HIT_LIGHT : POSE_HIT_HEAVY, POSE_STANDOFF, rec);
              setVrmExpression(attacker, { angry: 0.65 });
              setVrmExpression(defender, isCommon ? { happy: 0.85 } : { angry: 0.7 });
              camPos.set(lerpNum(0.06, 0, rec) * sign, baseY, lerpNum(baseZ * 0.84, baseZ, rec));
              camLook.set(lerpNum(0.18, 0, rec) * sign, lookY, 0);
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

      p1Vrm.update(dt);
      p2Vrm.update(dt);
      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      disposeVrm(p1Vrm);
      disposeVrm(p2Vrm);
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [p1Fighter.vrmUrl, p1Fighter.personality, p1Fighter.rimHex, p2Fighter.vrmUrl, p2Fighter.personality, p2Fighter.rimHex]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
      {/* Crisp aspect-preserving HD anime stadium backdrop */}
      <img
        src={STAGE_BG_URL}
        alt="Tournament Arena"
        className="absolute inset-0 w-full h-full object-cover object-center"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-transparent to-slate-950/88" />

      {/* Live 60fps Three.js + @pixiv/three-vrm 3D Slap Competition Canvas */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Anime Radial Speed Lines Overlay */}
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

      {/* Impact White-Gold Hitstop Flash */}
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

      {/* Pre-Slap Chalk Powder Ritual Callout */}
      {chalkBadge && !banner.visible && (
        <div className="absolute inset-x-0 top-[18%] flex justify-center z-20">
          <div className="slam-in broadcast-plate-gold chamfer-sm px-4 py-1 text-xs font-bold tracking-[0.22em] uppercase text-amber-300">
            {chalkBadge}
          </div>
        </div>
      )}

      {/* Arcade Slap Impact Callout Banner */}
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
