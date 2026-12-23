import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { AvatarConfig, SlapMoveId, TauntMoveId, VoicePackId } from '../data/avatar';
import type { UltimateId } from '../data/fighters';
import type { RarityTier } from '../engine/answerValidator';
import { audioEngine } from '../engine/audioEngine';
import { CC0HumanAvatar, loadCC0HumanBundle } from '../engine/cc0HumanAvatar';
import { createVinylStudioEnv, type M2MClipName } from '../engine/m2mLibrary';
import { buildSlapRingStage } from '../engine/slapRingStage';
import {
  createDimensionSlashes,
  createSlapArcMesh,
  damp,
  dampAngle,
  dampVec3,
} from '../engine/vrmEffects';
import { easeInOutCubic, easeOutCubic, lerpNum } from '../engine/vrmPoses';
import { createContactShadow } from '../engine/vrmRetargeter';
import { voiceEngine, type ReactionType } from '../engine/voiceEngine';

export interface SlapSequenceEvent {
  id: number;
  attacker: 'p1' | 'p2' | 'clash';
  tier: RarityTier;
  word: string;
  power: number;
  damage: number;
  isKO: boolean;
  ultId?: UltimateId;
  ultName?: string;
  slapMoveId?: SlapMoveId;
  tauntId?: TauntMoveId;
  onImpact?: () => void;
  onComplete?: () => void;
}

export interface ArenaFighterInfo {
  name: string;
  title: string;
  avatar: AvatarConfig;
  voiceId: VoicePackId;
  accent: string;
  slapMoveId: SlapMoveId;
  tauntId: TauntMoveId;
}

interface SlapArena3DProps {
  p1: ArenaFighterInfo;
  p2: ArenaFighterInfo;
  p1Hp: number;
  p2Hp: number;
  maxHp: number;
  activeSlap: SlapSequenceEvent | null;
  playIntro: boolean;
  p1KO: boolean;
  p2KO: boolean;
  isKeyboardOpen: boolean;
  onModelsReady?: () => void;
  onIntroComplete?: () => void;
}

interface SlapClipSpec {
  clip: M2MClipName;
  timeScale: number;
  impactDelay: number;
  whooshDelay: number;
  label: string;
  isBackhand?: boolean;
}

interface ActiveAnimRuntime {
  event: SlapSequenceEvent;
  slapSpec: SlapClipSpec;
  tauntId: TauntMoveId;
  reaction: ReactionType;
  ultId: UltimateId;
  elapsed: number;
  stage: number;
  prepFired: boolean;
  podiumFired: boolean;
  walkFired: boolean;
  step1Fired: boolean;
  step2Fired: boolean;
  chargeFired: boolean;
  whooshFired: boolean;
  impactFired: boolean;
  retreatFired: boolean;
  flurryHitsFired: number;
  slamFired: boolean;
  completed: boolean;
  duration: number;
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

const TAUNT_LABELS: Record<TauntMoveId, string> = {
  clap: 'CHALKING PALMS...',
  power: 'HYPE FLEX...',
  backflip: 'SHOWOFF FLIP!!',
  dance: 'GROOVE TAUNT...',
};

const TIER_CALLOUT: Record<RarityTier, { title: string; color: string; stroke: string }> = {
  MISS:     { title: 'WHIFFED!!',      color: '#cbd5e1', stroke: '#1e293b' },
  COMMON:   { title: 'COMMON SLAP',    color: '#e2e8f0', stroke: '#1e293b' },
  UNCOMMON: { title: 'UNCOMMON SLAP',  color: '#5eead4', stroke: '#115e59' },
  RARE:     { title: 'RARE SLAP!',     color: '#00e5ff', stroke: '#0c4a6e' },
  EPIC:     { title: 'EPIC SLAP!!',    color: '#ff9d00', stroke: '#7c2d12' },
  MYTHIC:   { title: 'MYTHIC SLAP!!',  color: '#ffe53b', stroke: '#991b1b' },
};

const ULT_TITLES: Record<UltimateId, { title: string; color: string; stroke: string }> = {
  giga:   { title: 'SOLAR PALM OVERDRIVE!!', color: '#ffe53b', stroke: '#991b1b' },
  flurry: { title: '100-PALM METEOR RUSH!!', color: '#00e5ff', stroke: '#0c4a6e' },
  eraser: { title: 'CRIMSON DIMENSION CUT!!', color: '#ff2a55', stroke: '#4c0519' },
  meteor: { title: 'SKYBREAKER IMPACT!!',    color: '#ff9d00', stroke: '#7c2d12' },
};

function pickSlapSpec(tier: RarityTier, customMove?: SlapMoveId): SlapClipSpec {
  // Mythic/Epic always escalate cleanly, while custom equipped slap moves personalize everyday slaps!
  const chosen: SlapMoveId =
    tier === 'MYTHIC'
      ? 'cross'
      : tier === 'EPIC'
      ? 'power'
      : customMove ?? (tier === 'RARE' ? 'backhand' : 'forehand');

  if (chosen === 'cross') {
    return { clip: 'Slap_Cross', timeScale: 1.05, whooshDelay: 0.3, impactDelay: 0.46, label: 'OVERDRIVE CROSS' };
  }
  if (chosen === 'power') {
    return { clip: 'Slap_Power', timeScale: 1.12, whooshDelay: 0.28, impactDelay: 0.46, label: 'HEAVYWEIGHT SWING' };
  }
  if (chosen === 'backhand') {
    return { clip: 'Slap_Backhand', timeScale: 1.0, whooshDelay: 0.14, impactDelay: 0.28, label: 'WHIP BACKHAND', isBackhand: true };
  }
  return {
    clip: 'Slap_Forehand',
    timeScale: tier === 'COMMON' ? 1.24 : 1.05,
    whooshDelay: tier === 'COMMON' ? 0.2 : 0.26,
    impactDelay: tier === 'COMMON' ? 0.36 : 0.43,
    label: 'CLASSIC FOREHAND',
  };
}

function pickEnemyReaction(
  tier: RarityTier,
  isKO: boolean,
  defenderHpRatio: number,
  eventId: number
): ReactionType {
  if (isKO) return 'ko';
  if (tier === 'COMMON') {
    return eventId % 2 === 0 && defenderHpRatio > 0.45 ? 'brush' : 'taunt';
  }
  if (tier === 'UNCOMMON') {
    return defenderHpRatio > 0.72 && eventId % 3 === 0 ? 'taunt' : 'stung';
  }
  if (tier === 'RARE') return 'dizzy';
  return 'stagger';
}

export const SlapArena3D: React.FC<SlapArena3DProps> = ({
  p1,
  p2,
  p1Hp,
  p2Hp,
  maxHp,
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
  const stageDimRef = useRef<HTMLDivElement | null>(null);
  const speedLinesRef = useRef<HTMLDivElement | null>(null);

  const [introBeat, setIntroBeat] = useState<'none' | 'p1' | 'p2' | 'fight'>('none');
  const [prepBadge, setPrepBadge] = useState<string>('');
  const [ultCutIn, setUltCutIn] = useState<{ title: string; fighterName: string; color: string } | null>(null);
  const [reactionBubble, setReactionBubble] = useState<{
    text: string;
    side: 'left' | 'right';
    mood: ReactionType;
  } | null>(null);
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

  const stateRef = useRef({ p1KO, p2KO, p1Hp, p2Hp, maxHp, isKeyboardOpen, playIntro });
  stateRef.current = { p1KO, p2KO, p1Hp, p2Hp, maxHp, isKeyboardOpen, playIntro };

  const fighterKeys = useMemo(
    () => `${JSON.stringify(p1.avatar)}|${JSON.stringify(p2.avatar)}`,
    [p1.avatar, p2.avatar]
  );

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
      setPrepBadge('');
      setUltCutIn(null);
      setReactionBubble(null);
      setBanner((b) => (b.visible ? { ...b, visible: false } : b));
      return;
    }
    const ultId: UltimateId = activeSlap.ultId ?? 'giga';
    const isP1 = activeSlap.attacker === 'p1';
    const sign = isP1 ? 1 : -1;
    const defHpNow = isP1 ? stateRef.current.p2Hp : stateRef.current.p1Hp;
    const defRatio = Math.max(0, defHpNow / Math.max(1, stateRef.current.maxHp));
    const slapSpec = pickSlapSpec(activeSlap.tier, activeSlap.slapMoveId ?? (isP1 ? p1.slapMoveId : p2.slapMoveId));
    const isHeavy = activeSlap.tier === 'MYTHIC' || activeSlap.tier === 'EPIC' || activeSlap.isKO;
    const tauntId: TauntMoveId = activeSlap.tauntId ?? (isP1 ? p1.tauntId : p2.tauntId);
    const reaction = pickEnemyReaction(activeSlap.tier, activeSlap.isKO, defRatio, activeSlap.id);

    const prepDur = tauntId === 'backflip' || tauntId === 'dance' ? 1.1 : 0.72;
    const walkDur = 0.56;
    const strikeStart = prepDur + walkDur;
    const normalImpactAt = strikeStart + slapSpec.impactDelay;
    const duration =
      activeSlap.attacker === 'clash'
        ? 2.1
        : activeSlap.isKO
        ? strikeStart + 3.6
        : normalImpactAt + (isHeavy ? 2.1 : 1.75);

    animRef.current = {
      event: activeSlap,
      slapSpec,
      tauntId,
      reaction,
      ultId,
      elapsed: 0,
      stage: 0,
      prepFired: false,
      podiumFired: false,
      walkFired: false,
      step1Fired: false,
      step2Fired: false,
      chargeFired: false,
      whooshFired: false,
      impactFired: false,
      retreatFired: false,
      flurryHitsFired: 0,
      slamFired: false,
      completed: false,
      duration,
      defX: 0.72 * sign,
      defY: 0,
      defZ: 0,
      defVx: 0,
      defVy: 0,
      defVz: 0,
    };
  }, [activeSlap, p1.slapMoveId, p1.tauntId, p2.slapMoveId, p2.tauntId]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    voiceEngine.preloadFighter(p1.voiceId);
    voiceEngine.preloadFighter(p2.voiceId);

    let disposed = false;
    let rafId = 0;
    let p1Av: CC0HumanAvatar | null = null;
    let p2Av: CC0HumanAvatar | null = null;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x131827);
    scene.fog = new THREE.Fog(0x131827, 8.0, 17.5);

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      60
    );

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

    scene.add(new THREE.HemisphereLight(0xf3f7ff, 0x26314a, 0.75));
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.0);
    keyLight.position.set(1.8, 5.2, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const rimLeft = new THREE.DirectionalLight(0x6bb8ff, 0.9);
    rimLeft.position.set(-3.6, 2.6, 1.8);
    scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight(0xffa94d, 1.0);
    rimRight.position.set(3.6, 2.6, -2.4);
    scene.add(rimRight);

    // REAL 3D WRESTLING / SLAP STADIUM RING!
    const stage = buildSlapRingStage({ includePodium: true });
    scene.add(stage.group);

    const p1Shadow = createContactShadow(0.42);
    const p2Shadow = createContactShadow(0.42);
    p1Shadow.position.y = 0.008;
    p2Shadow.position.y = 0.008;
    scene.add(p1Shadow, p2Shadow);

    // 3D Impact VFX
    const chargeGroup = new THREE.Group();
    const handOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 14, 14),
      new THREE.MeshBasicMaterial({
        color: 0xffc400,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const handHalo1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.018, 10, 28),
      new THREE.MeshBasicMaterial({
        color: 0xff8800,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    chargeGroup.add(handOrb, handHalo1);
    chargeGroup.visible = false;
    scene.add(chargeGroup);

    const slapArc = createSlapArcMesh(0x00e5ff);
    scene.add(slapArc);

    const dimensionSlashes = createDimensionSlashes();
    scene.add(dimensionSlashes);

    const floorShockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.52, 36),
      new THREE.MeshBasicMaterial({
        color: 0xff9d00,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    floorShockRing.rotation.x = -Math.PI / 2;
    floorShockRing.position.y = 0.02;
    floorShockRing.visible = false;
    scene.add(floorShockRing);

    const shockGroup = new THREE.Group();
    const shockRing1 = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.145, 32),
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
      new THREE.RingGeometry(0.2, 0.245, 32),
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
      new THREE.SphereGeometry(0.05, 12, 12),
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

    const puffGeo = new THREE.SphereGeometry(0.045, 10, 10);
    const preChalkPuffs = Array.from({ length: 14 }, (_, i) => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78, depthWrite: false });
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.visible = false;
      const a = (i / 14) * Math.PI * 2;
      scene.add(mesh);
      return { mesh, mat, vx: Math.cos(a) * (0.35 + (i % 3) * 0.2), vy: 0.35 + (i % 4) * 0.2, vz: Math.sin(a) * 0.3, scale0: 0.55 + (i % 3) * 0.24 };
    });

    const chalkPuffs = Array.from({ length: 18 }, (_, i) => {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 4 === 0 ? 0xffe53b : 0xffffff,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.visible = false;
      const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.4;
      const spd = 0.65 + (i % 5) * 0.28;
      scene.add(mesh);
      return {
        mesh,
        mat,
        vx: 0.95 + Math.cos(a) * spd * 0.5,
        vy: ((i % 7) - 3) * 0.22 + 0.28,
        vz: ((i % 5) - 2) * 0.2,
        scale0: 0.6 + (i % 4) * 0.26,
      };
    });

    const sparkGeo = new THREE.ConeGeometry(0.016, 0.26, 5);
    const sparks = Array.from({ length: 12 }, (_, i) => {
      const mesh = new THREE.Mesh(
        sparkGeo,
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xffe53b : 0xff2a55,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, angle: (i / 12) * Math.PI * 2, speed: 0.8 + (i % 3) * 0.38 };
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

    void loadCC0HumanBundle()
      .then(async (bundle) => {
        if (disposed) return;
        const a1 = new CC0HumanAvatar(p1.avatar, bundle, 1);
        const a2 = new CC0HumanAvatar(p2.avatar, bundle, -1);
        await Promise.all([a1.waitUntilReady(), a2.waitUntilReady()]);
        if (disposed) {
          a1.dispose();
          a2.dispose();
          return;
        }
        p1Av = a1;
        p2Av = a2;

        // Native rig faces +Z: rotate +PI/2 to face right (+X) and -PI/2 to face left (-X)!
        p1Av.root.position.set(-0.72, 0, 0);
        p2Av.root.position.set(0.72, 0, 0);
        p1Av.root.rotation.set(0, Math.PI / 2 - 0.18, 0);
        p2Av.root.rotation.set(0, -Math.PI / 2 + 0.18, 0);

        p1Av.play('Idle_Relaxed', { loop: true, fadeIn: 0 });
        p2Av.play('Idle_Fighter', { loop: true, fadeIn: 0 });
        p1Av.update(0.016, { ground: true, floorY: 0 });
        p2Av.update(0.016, { ground: true, floorY: 0 });

        scene.add(p1Av.root, p2Av.root);
        callbacksRef.current.onModelsReady?.();
      })
      .catch((err) => {
        console.error('Arena CC0 Fighter load failed:', err);
        callbacksRef.current.onModelsReady?.();
      });

    // Smaller, cleanly framed fighters in the UPPER HALF of the screen (leaving huge room for Question card!)
    const smoothCamPos = new THREE.Vector3(0, 1.55, 5.2);
    const smoothCamLook = new THREE.Vector3(0, 0.65, 0);
    let camInitialized = false;
    let p1Yaw = Math.PI / 2 - 0.18;
    let p2Yaw = -Math.PI / 2 + 0.18;
    let podiumY = 0;
    let p1FreshFlash = 0;
    let p2FreshFlash = 0;
    const lastContactCheek = new THREE.Vector3(0.55, 1.35, 0.08);

    let lastNow = performance.now();
    let idleClock = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      idleClock += dt;

      if (!p1Av || !p2Av) {
        renderer.render(scene, camera);
        return;
      }

      const maxHpSafe = Math.max(1, stateRef.current.maxHp);
      const p1Ratio = stateRef.current.p1Hp / maxHpSafe;
      const p2Ratio = stateRef.current.p2Hp / maxHpSafe;
      const p1IdleClip: M2MClipName = p1Ratio > 0 && p1Ratio < 0.34 ? 'Idle_Hurt' : 'Idle_Relaxed';
      const p2IdleClip: M2MClipName = p2Ratio > 0 && p2Ratio < 0.34 ? 'Idle_Hurt' : 'Idle_Fighter';

      // Compact upper-half framing: BOTH fighters sit 100% inside frame with generous side margin & big room below for Question!
      const aspect = Math.max(0.42, camera.aspect);
      const portraitZ = aspect < 0.85 ? 2.95 / aspect : 3.55;
      const baseZ = Math.min(6.4, Math.max(3.8, portraitZ));
      const baseY = stateRef.current.isKeyboardOpen ? 1.56 : 1.52;
      const lookY = stateRef.current.isKeyboardOpen ? 0.9 : 0.62;

      const targetCamPos = new THREE.Vector3(0, baseY, baseZ);
      const targetCamLook = new THREE.Vector3(0, lookY, 0);
      let camLambda = 8.5;
      let camShakeX = 0;
      let camShakeY = 0;
      let targetPodiumY = 0;
      let crowdExcitement = 0.15;

      chargeGroup.visible = false;
      slapArc.visible = false;
      dimensionSlashes.visible = false;
      floorShockRing.visible = false;
      shockGroup.visible = false;
      for (const p of preChalkPuffs) p.mesh.visible = false;
      for (const p of chalkPuffs) p.mesh.visible = false;
      for (const s of sparks) s.mesh.visible = false;
      if (flashRef.current) flashRef.current.style.opacity = '0';
      if (stageDimRef.current) stageDimRef.current.style.opacity = '0';
      if (speedLinesRef.current) speedLinesRef.current.style.opacity = '0';

      const baseYaw1 = Math.PI / 2 - 0.18;
      const baseYaw2 = -Math.PI / 2 + 0.18;
      let targetYaw1 = baseYaw1;
      let targetYaw2 = baseYaw2;

      let p1AllowLift = false;
      let p2AllowLift = false;
      let p1TimeMul = 1;
      let p2TimeMul = 1;
      let p1Dizzy = false;
      let p2Dizzy = false;
      let p1Sweating = false;
      let p2Sweating = false;
      let p1PostPose: (() => void) | undefined;
      let p2PostPose: (() => void) | undefined;

      p1FreshFlash = Math.max(0, p1FreshFlash - dt * 1.4);
      p2FreshFlash = Math.max(0, p2FreshFlash - dt * 1.4);

      const intro = introRef.current;
      const rt = animRef.current;

      // =====================================================
      // 1. CINEMATIC 3D FIGHTER INTRO
      // =====================================================
      if (intro && !intro.completed) {
        intro.elapsed += dt;
        const it = intro.elapsed;
        crowdExcitement = 0.7;

        p1Av.root.position.set(damp(p1Av.root.position.x, -0.72, 10, dt), 0, 0);
        p2Av.root.position.set(damp(p2Av.root.position.x, 0.72, 10, dt), 0, 0);

        if (it < 1.35) {
          if (!intro.p1SlamFired) {
            intro.p1SlamFired = true;
            setIntroBeat('p1');
            audioEngine.introSlam(1.0);
            voiceEngine.speakIntro(p1.voiceId);
            p1Av.play('Idle_Talking', { loop: true, fadeIn: 0.22, timeScale: 1.05 });
            p2Av.play(p2IdleClip, { loop: true, fadeIn: 0.22 });
          }
          const k = easeOutCubic(it / 0.55);
          targetYaw1 = 0.18;
          p1Av.setExpression('happy');
          p2Av.setExpression('angry');
          targetCamPos.set(lerpNum(-1.05, -0.72, k), 1.32, lerpNum(2.75, 2.35, k));
          targetCamLook.set(-0.72, 1.08, 0);
          camLambda = 11;
        } else if (it < 2.7) {
          if (!intro.p2SlamFired) {
            intro.p2SlamFired = true;
            setIntroBeat('p2');
            audioEngine.introSlam(0.86);
            voiceEngine.speakIntro(p2.voiceId);
            p1Av.play(p1IdleClip, { loop: true, fadeIn: 0.26 });
            p2Av.play('Idle_Talking', { loop: true, fadeIn: 0.22, timeScale: 1.08 });
          }
          const k = easeOutCubic((it - 1.35) / 0.55);
          targetYaw2 = -0.18;
          p1Av.setExpression('angry');
          p2Av.setExpression('smug');
          targetCamPos.set(lerpNum(1.05, 0.72, k), 1.32, lerpNum(2.75, 2.35, k));
          targetCamLook.set(0.72, 1.08, 0);
          camLambda = 11;
        } else if (it < 3.35) {
          if (!intro.gongFired) {
            intro.gongFired = true;
            setIntroBeat('fight');
            audioEngine.roundGong();
            p1Av.play(p1IdleClip, { loop: true, fadeIn: 0.26 });
            p2Av.play(p2IdleClip, { loop: true, fadeIn: 0.26 });
          }
          const k = easeInOutCubic((it - 2.7) / 0.65);
          targetCamPos.set(lerpNum(0.45, 0, k), lerpNum(1.34, baseY, k), lerpNum(2.55, baseZ, k));
          targetCamLook.set(lerpNum(0.3, 0, k), lerpNum(1.05, lookY, k), 0);
          camLambda = 9;
        } else {
          intro.completed = true;
          setIntroBeat('none');
          callbacksRef.current.onIntroComplete?.();
        }
      }
      // =====================================================
      // 2. GROUNDED NATURAL IDLES (UPPER-HALF COMPACT FRAMING!)
      // =====================================================
      else if (!rt) {
        targetPodiumY = 0;

        if (stateRef.current.p1KO) {
          p1Av.root.position.x = damp(p1Av.root.position.x, -1.35, 8, dt);
          p1Av.root.position.z = damp(p1Av.root.position.z, -0.15, 8, dt);
          p1AllowLift = true;
          if (p1Av.activeClip !== 'KO_Fall' && p1Av.activeClip !== 'KO_Spin') {
            p1Av.play('KO_Fall', { loop: false, fadeIn: 0.18, clampWhenFinished: true });
          }
          p1Av.setExpression('ko');
        } else if (stateRef.current.p2KO) {
          p1Av.root.position.set(damp(p1Av.root.position.x, -0.72, 6, dt), 0, damp(p1Av.root.position.z, 0, 6, dt));
          if (p1Av.activeClip !== 'Victory') {
            p1Av.play('Victory', { loop: true, fadeIn: 0.3 });
          }
          p1Av.setExpression('happy');
          crowdExcitement = 1.0;
        } else {
          p1Av.root.position.set(damp(p1Av.root.position.x, -0.72, 6, dt), 0, damp(p1Av.root.position.z, 0, 6, dt));
          if (p1Av.activeClip !== p1IdleClip) {
            p1Av.play(p1IdleClip, { loop: true, fadeIn: 0.34 });
          }
          p1Av.setExpression(p1Ratio < 0.34 ? 'stung' : 'neutral');
          p1Sweating = p1Ratio > 0 && p1Ratio < 0.34;
        }

        if (stateRef.current.p2KO) {
          p2Av.root.position.x = damp(p2Av.root.position.x, 1.35, 8, dt);
          p2Av.root.position.z = damp(p2Av.root.position.z, -0.15, 8, dt);
          p2AllowLift = true;
          if (p2Av.activeClip !== 'KO_Fall' && p2Av.activeClip !== 'KO_Spin') {
            p2Av.play('KO_Fall', { loop: false, fadeIn: 0.18, clampWhenFinished: true });
          }
          p2Av.setExpression('ko');
        } else if (stateRef.current.p1KO) {
          p2Av.root.position.set(damp(p2Av.root.position.x, 0.72, 6, dt), 0, damp(p2Av.root.position.z, 0, 6, dt));
          if (p2Av.activeClip !== 'Victory') {
            p2Av.play('Victory', { loop: true, fadeIn: 0.3 });
          }
          p2Av.setExpression('happy');
          crowdExcitement = 1.0;
        } else {
          p2Av.root.position.set(damp(p2Av.root.position.x, 0.72, 6, dt), 0, damp(p2Av.root.position.z, 0, 6, dt));
          if (p2Av.activeClip !== p2IdleClip) {
            p2Av.play(p2IdleClip, { loop: true, fadeIn: 0.34 });
          }
          p2Av.setExpression(p2Ratio < 0.34 ? 'stung' : 'neutral');
          p2Sweating = p2Ratio > 0 && p2Ratio < 0.34;
        }

        targetCamPos.x = Math.sin(idleClock * 0.45) * 0.12;
        camLambda = 6.5;
      }
      // =====================================================
      // 3. CUSTOM TAUNT -> PODIUM DROP -> WALK-UP -> BIG-HAND SLAP!
      // =====================================================
      else {
        rt.elapsed += dt;
        const t = rt.elapsed;
        const ev = rt.event;
        crowdExcitement = 0.85;

        if (ev.attacker === 'clash') {
          targetPodiumY = -1.18;
          if (rt.stage === 0) {
            rt.stage = 1;
            audioEngine.podiumCollapse();
            p1Av.play('Walk', { loop: true, fadeIn: 0.14, timeScale: 1.25 });
            p2Av.play('Walk', { loop: true, fadeIn: 0.14, timeScale: 1.25 });
          }
          const walkK = easeInOutCubic(Math.min(1, t / 0.52));
          p1Av.root.position.set(lerpNum(-0.72, -0.34, walkK), 0, 0);
          p2Av.root.position.set(lerpNum(0.72, 0.34, walkK), 0, 0);

          if (t >= 0.52 && rt.stage === 1) {
            rt.stage = 2;
            p1Av.play('Slap_Forehand', { loop: false, fadeIn: 0.1, timeScale: 1.15, clampWhenFinished: true });
            p2Av.play('Slap_Forehand', { loop: false, fadeIn: 0.1, timeScale: 1.15, clampWhenFinished: true });
          }
          if (t >= 0.52 && t < 1.35) {
            p1PostPose = () => p1Av?.applyOpenPalm('both', 1.0);
            p2PostPose = () => p2Av?.applyOpenPalm('both', 1.0);
          }
          if (t >= 0.92 && !rt.impactFired) {
            rt.impactFired = true;
            ev.onImpact?.();
            p1Av.triggerImpactSquash(0.5, -1);
            p2Av.triggerImpactSquash(0.5, 1);
            setBanner({
              title: 'PALM CLASH!! TIE!',
              sub: `${ev.word} • ${ev.power} PWR`,
              color: '#00e5ff',
              stroke: '#0c4a6e',
              visible: true,
            });
          }
          if (t >= 0.92 && t < 1.45) {
            const e = t - 0.92;
            shockGroup.position.set(0, 1.25, 0.12);
            shockGroup.scale.setScalar(0.45 + easeOutCubic(e / 0.45) * 1.1);
            shockGroup.visible = true;
          }
          if (t >= rt.duration && !rt.completed) {
            rt.completed = true;
            setBanner((b) => ({ ...b, visible: false }));
            ev.onComplete?.();
          }
        } else {
          const isP1 = ev.attacker === 'p1';
          const sign = isP1 ? 1 : -1;
          const defCamSide: 1 | -1 = isP1 ? -1 : 1;
          const att = isP1 ? p1Av : p2Av;
          const def = isP1 ? p2Av : p1Av;
          const attInfo = isP1 ? p1 : p2;
          const defInfo = isP1 ? p2 : p1;
          const isHeavy = ev.tier === 'MYTHIC' || ev.tier === 'EPIC' || ev.isKO;
          const isTekkenKO = ev.isKO;
          const ultId = rt.ultId;

          const strikeStandX = 0.02 * sign;
          const defenderBaseX = 0.72 * sign;

          const prepEnd = rt.tauntId === 'backflip' || rt.tauntId === 'dance' ? 1.1 : 0.72;
          const walkEnd = prepEnd + 0.56;
          const impactAt = walkEnd + rt.slapSpec.impactDelay;

          (slapArc.material as THREE.MeshBasicMaterial).color.setHex(
            ev.tier === 'MYTHIC' || isTekkenKO ? 0xffe53b : ev.tier === 'EPIC' ? 0xff9d00 : 0x00e5ff
          );

          const setAttPost = (fn: () => void) => {
            if (isP1) p1PostPose = fn;
            else p2PostPose = fn;
          };
          const triggerFreshCheekFlash = () => {
            if (isP1) p2FreshFlash = 1.0;
            else p1FreshFlash = 1.0;
          };

          // --- STAGE 1: EQUIPPED CUSTOM PRE-SLAP TAUNT + PODIUM COLLAPSE ---
          if (t < prepEnd) {
            if (!rt.prepFired) {
              rt.prepFired = true;
              setPrepBadge(TAUNT_LABELS[rt.tauntId]);
              voiceEngine.speakPrep(attInfo.voiceId);
              if (rt.tauntId === 'backflip') {
                audioEngine.whoosh();
                att.play('Backflip', { loop: false, fadeIn: 0.12, timeScale: 1.45, clampWhenFinished: true });
              } else if (rt.tauntId === 'dance') {
                audioEngine.emote('victory');
                att.play('Dance', { loop: true, fadeIn: 0.16, timeScale: 1.25 });
              } else if (rt.tauntId === 'power') {
                audioEngine.ultCharge();
                att.play('Prep_PowerUp', { loop: false, fadeIn: 0.14, timeScale: 1.05, clampWhenFinished: true });
              } else {
                audioEngine.chalkDip();
                att.play('Prep_Clap', { loop: true, fadeIn: 0.14, timeScale: 1.22 });
              }
              def.play(isP1 ? p2IdleClip : p1IdleClip, { loop: true, fadeIn: 0.2 });
            }
            if (rt.tauntId === 'backflip') {
              if (isP1) p1AllowLift = true;
              else p2AllowLift = true;
            }
            if (t >= 0.2 && !rt.podiumFired) {
              rt.podiumFired = true;
              audioEngine.podiumCollapse();
            }
            if (t >= 0.2) targetPodiumY = -1.18;

            if (rt.tauntId === 'clap') {
              setAttPost(() => att.applyOpenPalm('both', 1.0));
              if (t > 0.14 && t < 0.68) {
                const e = t - 0.14;
                const fade = Math.max(0, 1 - e / 0.54);
                for (const p of preChalkPuffs) {
                  p.mesh.visible = fade > 0.05;
                  p.mesh.position.set(-0.42 * sign + p.vx * e * 1.0, 1.06 + p.vy * e * 0.9, 0.12 + p.vz * e * 0.9);
                  p.mesh.scale.setScalar(p.scale0 * (0.65 + e * 2.2));
                  p.mat.opacity = 0.68 * fade;
                }
              }
            }

            att.root.position.set(-0.72 * sign, 0, 0);
            def.root.position.set(defenderBaseX, 0, 0);
            att.setExpression(rt.tauntId === 'dance' ? 'smug' : 'angry');
            def.setExpression('surprised');

            targetCamPos.set(-0.24 * sign, 1.38, baseZ * 0.82);
            targetCamLook.set(-0.14 * sign, 0.92, 0);
          }
          // --- STAGE 2: REAL MOCAP WALK/JOG APPROACH ---
          else if (t < walkEnd) {
            targetPodiumY = -1.18;
            const e = t - prepEnd;
            const walkP = Math.min(1, e / (walkEnd - prepEnd));
            if (!rt.walkFired) {
              rt.walkFired = true;
              setPrepBadge('');
              att.play(isHeavy ? 'Jog' : 'Walk', { loop: true, fadeIn: 0.14, timeScale: isHeavy ? 1.15 : 1.32 });
            }
            if (e > 0.15 && !rt.step1Fired) {
              rt.step1Fired = true;
              audioEngine.footstep();
            }
            if (e > 0.38 && !rt.step2Fired) {
              rt.step2Fired = true;
              audioEngine.footstep();
            }

            const curAttX = lerpNum(-0.72 * sign, strikeStandX, easeInOutCubic(walkP));
            att.root.position.set(curAttX, 0, 0);
            def.root.position.set(defenderBaseX, 0, 0);
            att.setExpression('angry');
            def.setExpression('surprised');
            if (isHeavy) {
              if (isP1) p2Sweating = true;
              else p1Sweating = true;
            }

            targetCamPos.set(lerpNum(-0.15, 0.3, walkP) * sign, 1.36, lerpNum(baseZ * 0.82, Math.min(3.05, baseZ * 0.66), walkP));
            targetCamLook.set(lerpNum(0.1, 0.42, walkP) * sign, 1.02, 0);
            camLambda = 10;
          }
          // =========================================================
          // STAGE 3 & 4A: 4 TEKKEN-STYLE K.O. FINISHERS
          // =========================================================
          else if (isTekkenKO) {
            targetPodiumY = -1.18;
            crowdExcitement = 1.4;
            const kt = t - walkEnd;
            if (rt.stage < 3) {
              rt.stage = 3;
              const meta = ULT_TITLES[ultId];
              setUltCutIn({ title: meta.title, fighterName: attInfo.name, color: meta.color });
              audioEngine.ultCharge();
              voiceEngine.speakUltimate(attInfo.voiceId, ultId);
              if (ultId === 'giga') att.play('Prep_PowerUp', { loop: false, fadeIn: 0.12, timeScale: 1.1, clampWhenFinished: true });
              else if (ultId === 'flurry') att.play('Slap_Flurry', { loop: false, fadeIn: 0.1, timeScale: 1.28, clampWhenFinished: true });
              else if (ultId === 'eraser') att.play('Prep_PowerUp', { loop: false, fadeIn: 0.12, timeScale: 1.25, clampWhenFinished: true });
              else att.play('Slap_Skybreaker', { loop: false, fadeIn: 0.12, timeScale: 1.15, clampWhenFinished: true });
              def.play(isP1 ? p2IdleClip : p1IdleClip, { loop: true, fadeIn: 0.16 });
            }

            const liveCheek = def.getCheekWorldPos(defCamSide);

            if (ultId === 'giga') {
              const swingAt = 0.46;
              const koImpactAt = 0.94;
              if (kt >= swingAt && rt.stage < 4) {
                rt.stage = 4;
                att.play('Slap_Cross', { loop: false, fadeIn: 0.08, timeScale: 1.05, clampWhenFinished: true });
                audioEngine.whoosh();
              }
              if (kt < koImpactAt) {
                const p01 = Math.min(1, kt / koImpactAt);
                if (stageDimRef.current) stageDimRef.current.style.opacity = String(0.5 * easeOutCubic(p01));
                if (speedLinesRef.current && kt > 0.35) speedLinesRef.current.style.opacity = String(0.84 * easeOutCubic((kt - 0.35) / 0.45));
                att.root.position.set(strikeStandX, 0, 0);
                def.root.position.set(defenderBaseX, 0, 0);
                setAttPost(() => {
                  att.aimSlapAtCheekHeight('r', liveCheek.y, 0.9);
                  att.applyOpenPalm('both', 1.0);
                });
                att.setExpression('angry');
                def.setExpression('surprised');
                if (isP1) p2Sweating = true;
                else p1Sweating = true;

                chargeGroup.position.copy(att.getHandWorldPos('r'));
                chargeGroup.scale.setScalar(1.25 + Math.sin(t * 32) * 0.2);
                handHalo1.rotation.set(t * 8, t * 10, 0);
                chargeGroup.visible = true;

                targetCamPos.set(0.2 * sign, 1.32, 2.5);
                targetCamLook.set(0.36 * sign, 1.1, 0);
                camLambda = 12;
              } else {
                const sinceHit = kt - koImpactAt;
                if (!rt.impactFired) {
                  rt.impactFired = true;
                  lastContactCheek.copy(liveCheek);
                  setUltCutIn(null);
                  ev.onImpact?.();
                  triggerFreshCheekFlash();
                  def.triggerImpactSquash(1.55, sign);
                  const line = voiceEngine.speakReaction(defInfo.voiceId, 'ko');
                  setReactionBubble({ text: line, side: isP1 ? 'right' : 'left', mood: 'ko' });
                  setBanner({
                    title: ULT_TITLES.giga.title,
                    sub: `${ev.word} • ${ev.power} PWR (-${ev.damage} HP)`,
                    color: ULT_TITLES.giga.color,
                    stroke: ULT_TITLES.giga.stroke,
                    visible: true,
                  });
                  def.play('KO_Spin', { loop: false, fadeIn: 0.06, timeScale: 0.95, clampWhenFinished: true });
                  rt.defVx = 1.65 * sign;
                  rt.defVy = 1.45;
                  rt.defVz = -0.2;
                }
                const inFreeze = sinceHit < 0.11;
                const physDt = inFreeze ? 0 : sinceHit < 0.85 ? dt * 0.55 : dt;
                if (inFreeze) { p1TimeMul = 0.1; p2TimeMul = 0.1; }
                else if (sinceHit < 0.85) { p1TimeMul = 0.6; p2TimeMul = 0.6; }
                if (sinceHit < 0.8) setAttPost(() => att.applyOpenPalm('both', 1.0));

                rt.defX += rt.defVx * physDt;
                rt.defY += rt.defVy * physDt;
                rt.defZ += rt.defVz * physDt;
                rt.defVy -= 6.8 * physDt;
                if (rt.defY <= 0) {
                  rt.defY = 0; rt.defVy = 0;
                  rt.defVx *= Math.pow(0.06, physDt);
                  rt.defVz *= Math.pow(0.06, physDt);
                }
                rt.defX = Math.max(-2.1, Math.min(2.1, rt.defX));
                def.root.position.set(rt.defX, rt.defY, rt.defZ);
                if (isP1) p2AllowLift = true;
                else p1AllowLift = true;
                def.setExpression('ko');

                if (flashRef.current && sinceHit < 0.22) flashRef.current.style.opacity = String(0.9 * (1 - sinceHit / 0.22));
                if (sinceHit < 0.88) {
                  shockGroup.position.copy(lastContactCheek);
                  shockGroup.scale.setScalar(0.55 + easeOutCubic(sinceHit / 0.85) * 2.1);
                  shockGroup.rotation.z = sinceHit * 6;
                  shockGroup.visible = true;
                }
                // TRUE 3D STADIUM CAMERA ORBIT!
                const orbitAngle = easeOutCubic(Math.min(1, sinceHit / 2.0)) * Math.PI * 1.15 * sign;
                const orbitR = 3.2;
                targetCamPos.set(Math.sin(orbitAngle) * orbitR * 0.72 + rt.defX * 0.25, 1.55, Math.cos(orbitAngle) * orbitR * 0.85 + 1.35);
                targetCamLook.set(rt.defX * 0.45, 0.95 + rt.defY * 0.35, 0);
                camLambda = 10;
                if (sinceHit < 0.42) {
                  const amp = 0.095 * (1 - sinceHit / 0.42);
                  camShakeX = Math.sin(t * 74) * amp;
                  camShakeY = Math.cos(t * 62) * amp;
                }
              }
            } else if (ultId === 'flurry') {
              const hitTimes = [0.35, 0.68, 1.0, 1.28];
              const barrageDur = 1.48;
              if (kt < barrageDur) {
                if (stageDimRef.current) stageDimRef.current.style.opacity = '0.38';
                if (speedLinesRef.current) speedLinesRef.current.style.opacity = '0.8';
                setAttPost(() => {
                  att.aimSlapAtCheekHeight('r', liveCheek.y, 0.8);
                  att.aimSlapAtCheekHeight('l', liveCheek.y, 0.8);
                  att.applyOpenPalm('both', 1.0);
                });
                const nextIdx = rt.flurryHitsFired;
                if (nextIdx < hitTimes.length && kt >= hitTimes[nextIdx]) {
                  rt.flurryHitsFired = nextIdx + 1;
                  const isRightHit = nextIdx % 2 === 0;
                  audioEngine.smack();
                  triggerFreshCheekFlash();
                  def.triggerImpactSquash(0.95, isRightHit ? sign : -sign);
                  voiceEngine.playGrunt(isRightHit ? 'kiai' : 'hurt', isRightHit ? attInfo.voiceId : defInfo.voiceId);
                  def.play('React_Stung', { loop: false, fadeIn: 0.04, timeScale: 1.5, forceRestart: true });
                }
                att.root.position.set(strikeStandX, 0, 0);
                def.root.position.set(defenderBaseX, 0, 0);
                att.setExpression('angry');
                def.setExpression('dizzy');
                if (isP1) p2Dizzy = true; else p1Dizzy = true;
                targetCamPos.set((rt.flurryHitsFired % 2 === 0 ? -0.15 : 0.6) * sign, 1.35, 2.35);
                targetCamLook.set(0.42 * sign, 1.12, 0);
                camLambda = 16;
                camShakeX = Math.sin(t * 95) * 0.04;
                camShakeY = Math.cos(t * 88) * 0.035;
              } else {
                const sinceHit = kt - barrageDur;
                if (!rt.impactFired) {
                  rt.impactFired = true;
                  setUltCutIn(null);
                  ev.onImpact?.();
                  triggerFreshCheekFlash();
                  def.triggerImpactSquash(1.4, sign);
                  const line = voiceEngine.speakReaction(defInfo.voiceId, 'ko');
                  setReactionBubble({ text: line, side: isP1 ? 'right' : 'left', mood: 'ko' });
                  setBanner({
                    title: ULT_TITLES.flurry.title,
                    sub: `MULTI-PALM BARRAGE • ${ev.word} (-${ev.damage} HP)`,
                    color: ULT_TITLES.flurry.color,
                    stroke: ULT_TITLES.flurry.stroke,
                    visible: true,
                  });
                  def.play('KO_Fall', { loop: false, fadeIn: 0.06, timeScale: 1.0, clampWhenFinished: true });
                  rt.defVx = 1.75 * sign; rt.defVy = 1.1; rt.defVz = -0.18;
                }
                rt.defX += rt.defVx * dt; rt.defY += rt.defVy * dt; rt.defZ += rt.defVz * dt;
                rt.defVy -= 7.2 * dt;
                if (rt.defY <= 0) { rt.defY = 0; rt.defVy = 0; rt.defVx *= Math.pow(0.06, dt); }
                rt.defX = Math.max(-2.1, Math.min(2.1, rt.defX));
                def.root.position.set(rt.defX, rt.defY, rt.defZ);
                def.setExpression('ko');
                if (isP1) p2AllowLift = true; else p1AllowLift = true;
                if (flashRef.current && sinceHit < 0.2) flashRef.current.style.opacity = String(0.88 * (1 - sinceHit / 0.2));
                targetCamPos.set(rt.defX * 0.25, baseY, baseZ * 0.85);
                targetCamLook.set(rt.defX * 0.35, 0.9, 0);
              }
            } else if (ultId === 'eraser') {
              const blitzAt = 0.56;
              const detonateAt = 1.28;
              if (kt < blitzAt) {
                if (stageDimRef.current) stageDimRef.current.style.opacity = String(0.65 * easeOutCubic(kt / blitzAt));
                att.root.position.set(strikeStandX, 0, 0);
                def.root.position.set(defenderBaseX, 0, 0);
                setAttPost(() => att.applyOpenPalm('both', 1.0));
                att.setExpression('angry'); def.setExpression('surprised');
                targetCamPos.set(0.2 * sign, 1.32, 2.5);
                targetCamLook.set(0.4 * sign, 1.1, 0);
                camLambda = 12;
              } else if (kt < detonateAt) {
                const e = kt - blitzAt;
                if (!rt.whooshFired) {
                  rt.whooshFired = true;
                  att.play('Slap_Backhand', { loop: false, fadeIn: 0.06, timeScale: 1.15, clampWhenFinished: true });
                  audioEngine.whoosh();
                  audioEngine.heavySmack();
                }
                setAttPost(() => att.applyOpenPalm('both', 1.0));
                if (stageDimRef.current) stageDimRef.current.style.opacity = '0.72';
                if (speedLinesRef.current) speedLinesRef.current.style.opacity = '0.88';
                att.root.position.set(lerpNum(strikeStandX, 1.32 * sign, easeOutCubic(Math.min(1, e / 0.2))), 0, -0.1);
                def.root.position.set(defenderBaseX, 0, 0);
                dimensionSlashes.visible = true;
                dimensionSlashes.position.set(defenderBaseX, 1.22, 0.16);
                dimensionSlashes.scale.set(easeOutCubic(Math.min(1, e / 0.24)), 1, 1);
                targetCamPos.set(0.32 * sign, 1.3, 2.8);
                targetCamLook.set(0.55 * sign, 1.1, 0);
                camLambda = 14;
              } else {
                const sinceHit = kt - detonateAt;
                if (!rt.impactFired) {
                  rt.impactFired = true;
                  setUltCutIn(null);
                  ev.onImpact?.();
                  triggerFreshCheekFlash();
                  def.triggerImpactSquash(1.5, sign);
                  const line = voiceEngine.speakReaction(defInfo.voiceId, 'ko');
                  setReactionBubble({ text: line, side: isP1 ? 'right' : 'left', mood: 'ko' });
                  setBanner({
                    title: ULT_TITLES.eraser.title,
                    sub: `${ev.word} • ${ev.power} PWR (-${ev.damage} HP)`,
                    color: ULT_TITLES.eraser.color,
                    stroke: ULT_TITLES.eraser.stroke,
                    visible: true,
                  });
                  def.play('KO_Spin', { loop: false, fadeIn: 0.06, timeScale: 1.0, clampWhenFinished: true });
                  rt.defVx = 1.25 * sign; rt.defVy = 1.2; rt.defVz = -0.18;
                }
                if (flashRef.current && sinceHit < 0.24) flashRef.current.style.opacity = String(0.92 * (1 - sinceHit / 0.24));
                if (sinceHit < 0.38) {
                  dimensionSlashes.visible = true;
                  dimensionSlashes.position.set(defenderBaseX, 1.22, 0.16);
                  dimensionSlashes.scale.setScalar(1 + sinceHit * 2.4);
                }
                att.root.position.set(damp(att.root.position.x, -0.68 * sign, 4, dt), 0, 0);
                rt.defX += rt.defVx * dt; rt.defY += rt.defVy * dt; rt.defZ += rt.defVz * dt;
                rt.defVy -= 6.8 * dt;
                if (rt.defY <= 0) { rt.defY = 0; rt.defVy = 0; rt.defVx *= Math.pow(0.06, dt); }
                rt.defX = Math.max(-2.1, Math.min(2.1, rt.defX));
                def.root.position.set(rt.defX, rt.defY, rt.defZ);
                def.setExpression('ko');
                if (isP1) p2AllowLift = true; else p1AllowLift = true;
                targetCamPos.set(0, baseY, baseZ * 0.9);
                targetCamLook.set(rt.defX * 0.35, 0.9, 0);
              }
            } else {
              const launchAt = 1.12;
              if (isP1) p1AllowLift = true; else p2AllowLift = true;
              setAttPost(() => att.applyOpenPalm('both', 1.0));
              if (kt < launchAt) {
                if (stageDimRef.current) stageDimRef.current.style.opacity = String(0.48 * easeOutCubic(kt / launchAt));
                if (kt > 0.72 && !rt.whooshFired) { rt.whooshFired = true; audioEngine.whoosh(); }
                att.root.position.set(strikeStandX, 0, 0);
                def.root.position.set(defenderBaseX, 0, 0);
                att.setExpression('angry'); def.setExpression('surprised');
                targetCamPos.set(0.22 * sign, 1.05, 2.8);
                targetCamLook.set(0.42 * sign, 1.15, 0);
                camLambda = 11;
              } else {
                const sinceHit = kt - launchAt;
                if (!rt.impactFired) {
                  rt.impactFired = true;
                  setUltCutIn(null);
                  ev.onImpact?.();
                  triggerFreshCheekFlash();
                  def.triggerImpactSquash(1.5, sign);
                  const line = voiceEngine.speakReaction(defInfo.voiceId, 'ko');
                  setReactionBubble({ text: line, side: isP1 ? 'right' : 'left', mood: 'ko' });
                  setBanner({
                    title: ULT_TITLES.meteor.title,
                    sub: `${ev.word} • ${ev.power} PWR (-${ev.damage} HP)`,
                    color: ULT_TITLES.meteor.color,
                    stroke: ULT_TITLES.meteor.stroke,
                    visible: true,
                  });
                  def.play('KO_Fall', { loop: false, fadeIn: 0.06, timeScale: 0.95, clampWhenFinished: true });
                  rt.defVx = 0.85 * sign; rt.defVy = 4.4; rt.defVz = -0.18;
                }
                const prevY = rt.defY;
                rt.defX += rt.defVx * dt; rt.defY += rt.defVy * dt; rt.defZ += rt.defVz * dt;
                rt.defVy -= 8.6 * dt;
                if (rt.defY <= 0) {
                  if (prevY > 0.15 && !rt.slamFired) { rt.slamFired = true; audioEngine.heavySmack(); }
                  rt.defY = 0; rt.defVy = 0; rt.defVx *= Math.pow(0.05, dt);
                }
                rt.defX = Math.max(-2.1, Math.min(2.1, rt.defX));
                def.root.position.set(rt.defX, rt.defY, rt.defZ);
                def.setExpression('ko');
                if (isP1) p2AllowLift = true; else p1AllowLift = true;
                if (rt.slamFired) {
                  const slamAge = Math.max(0, sinceHit - 1.05);
                  if (slamAge < 0.72) {
                    floorShockRing.visible = true;
                    floorShockRing.position.set(rt.defX, 0.02, rt.defZ);
                    floorShockRing.scale.setScalar(0.6 + easeOutCubic(slamAge / 0.68) * 3.1);
                    (floorShockRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - slamAge / 0.68);
                  }
                }
                if (flashRef.current && sinceHit < 0.2) flashRef.current.style.opacity = String(0.9 * (1 - sinceHit / 0.2));
                targetCamPos.set(0.24 * sign, 1.15 + rt.defY * 0.24, baseZ * 0.9);
                targetCamLook.set(rt.defX * 0.55, 1.05 + rt.defY * 0.7, 0);
              }
            }

            if (t >= rt.duration && !rt.completed) {
              rt.completed = true;
              setUltCutIn(null);
              setBanner((b) => ({ ...b, visible: false }));
              ev.onComplete?.();
            }
          }
          // =========================================================
          // STAGE 3B: REAL ARTIST-AUTHORED BIG-PALM SLAP SWING!
          // =========================================================
          else if (t < impactAt) {
            targetPodiumY = -1.18;
            const e = t - walkEnd;
            const p01 = Math.min(1, e / Math.max(0.15, rt.slapSpec.impactDelay));
            if (rt.stage < 3) {
              rt.stage = 3;
              if (isHeavy && !rt.chargeFired) { rt.chargeFired = true; audioEngine.ultCharge(); }
              voiceEngine.speakSlap(attInfo.voiceId, isHeavy);
              att.play(rt.slapSpec.clip, {
                loop: false,
                fadeIn: 0.08,
                timeScale: rt.slapSpec.timeScale,
                clampWhenFinished: true,
              });
            }
            if (e >= rt.slapSpec.whooshDelay && !rt.whooshFired) {
              rt.whooshFired = true;
              audioEngine.whoosh();
              att.addMotionImpulse(3.2 * sign, 0.5);
            }

            const liveCheek = def.getCheekWorldPos(defCamSide);
            att.root.position.set(strikeStandX, 0, 0);
            def.root.position.set(defenderBaseX, 0, 0);

            const aimW = Math.min(1, p01 * 1.65);
            setAttPost(() => {
              att.aimSlapAtCheekHeight('r', liveCheek.y, aimW);
              att.applyOpenPalm('both', 1.0);
            });
            att.setExpression('angry');
            def.setExpression('surprised');

            if (p01 > 0.55 && ev.tier !== 'COMMON') {
              const arcP = (p01 - 0.55) / 0.45;
              slapArc.visible = true;
              slapArc.position.copy(liveCheek).add(new THREE.Vector3(-0.18 * sign, -0.04, 0.12));
              slapArc.rotation.set(Math.PI * 0.48, 0, (rt.slapSpec.isBackhand ? -1 : 1) * arcP * 2.2 * sign);
              slapArc.scale.setScalar(0.75 + arcP * 0.42);
              (slapArc.material as THREE.MeshBasicMaterial).opacity = Math.sin(arcP * Math.PI) * 0.84;
            }
            if (ev.tier === 'RARE' || isHeavy) {
              chargeGroup.position.copy(att.getHandWorldPos('r'));
              chargeGroup.scale.setScalar((isHeavy ? 1.0 : 0.65) * (0.78 + Math.sin(t * 28) * 0.16));
              handHalo1.rotation.set(t * 6, t * 8, 0);
              chargeGroup.visible = true;
            }
            if (isHeavy && p01 > 0.5 && speedLinesRef.current) {
              speedLinesRef.current.style.opacity = String(easeOutCubic((p01 - 0.5) / 0.5) * 0.72);
            }

            targetCamPos.set(0.32 * sign, 1.38, Math.min(2.95, baseZ * 0.64));
            targetCamLook.set(0.42 * sign, 1.08, 0);
            camLambda = 11;
          }
          // =========================================================
          // STAGE 4B: HIT-STOP + SQUASH-STRETCH + REAL HUMAN REACTION!
          // =========================================================
          else {
            targetPodiumY = -1.18;
            const sinceHit = t - impactAt;
            const inContactHold = sinceHit < 0.075;

            if (!rt.impactFired) {
              rt.impactFired = true;
              lastContactCheek.copy(def.getCheekWorldPos(defCamSide));
              ev.onImpact?.();
              triggerFreshCheekFlash();
              def.triggerImpactSquash(isHeavy ? 1.45 : rt.reaction === 'brush' ? 0.45 : 0.95, sign);

              const styleMeta = TIER_CALLOUT[ev.tier];
              setBanner({
                title: styleMeta.title,
                sub: `${rt.slapSpec.label} • ${ev.word} (-${ev.damage} HP)`,
                color: styleMeta.color,
                stroke: styleMeta.stroke,
                visible: true,
              });

              const spokenLine = voiceEngine.speakReaction(defInfo.voiceId, rt.reaction);
              setReactionBubble({ text: spokenLine, side: isP1 ? 'right' : 'left', mood: rt.reaction });

              if (rt.reaction === 'brush') {
                def.play('React_Brush', { loop: false, fadeIn: 0.08, timeScale: 1.15, clampWhenFinished: true });
                rt.defVx = 0.16 * sign;
              } else if (rt.reaction === 'taunt') {
                def.play(ev.id % 2 === 0 ? 'React_Taunt' : 'React_Insult', { loop: false, fadeIn: 0.08, timeScale: 1.25, clampWhenFinished: true });
                rt.defVx = 0.2 * sign;
              } else if (rt.reaction === 'stung') {
                def.play('React_Stung', { loop: false, fadeIn: 0.06, timeScale: 0.92, clampWhenFinished: true });
                rt.defVx = 0.52 * sign;
              } else if (rt.reaction === 'dizzy') {
                def.play('React_Dizzy', { loop: false, fadeIn: 0.06, timeScale: 1.05, clampWhenFinished: true });
                rt.defVx = 0.85 * sign;
              } else {
                def.play('React_Stagger', { loop: false, fadeIn: 0.06, timeScale: 0.95, clampWhenFinished: true });
                rt.defVx = 1.25 * sign;
                rt.defVy = 0.45;
              }
            }

            if (inContactHold) { p1TimeMul = 0.14; p2TimeMul = 0.14; }
            if (sinceHit < 0.6) {
              const followAimW = sinceHit < 0.24 ? 1.0 : Math.max(0, 1 - (sinceHit - 0.24) / 0.36);
              setAttPost(() => {
                att.aimSlapAtCheekHeight('r', lastContactCheek.y, followAimW);
                att.applyOpenPalm('both', 1.0);
              });
            }

            if (sinceHit > 0.72 && !rt.retreatFired) {
              rt.retreatFired = true;
              att.play('Walk', { loop: true, fadeIn: 0.18, timeScale: 1.1 });
            }
            const walkBack = sinceHit > 0.72 ? easeInOutCubic(Math.min(1, (sinceHit - 0.72) / 0.68)) : 0;
            att.root.position.set(lerpNum(strikeStandX, -0.72 * sign, walkBack), 0, 0);
            if (walkBack >= 0.98 && att.activeClip !== (isP1 ? p1IdleClip : p2IdleClip)) {
              att.play(isP1 ? p1IdleClip : p2IdleClip, { loop: true, fadeIn: 0.24 });
            }

            const pDt = inContactHold ? 0 : dt;
            rt.defX += rt.defVx * pDt; rt.defY += rt.defVy * pDt; rt.defZ += rt.defVz * pDt;
            if (rt.defY > 0 || rt.defVy !== 0) {
              rt.defVy -= 6.5 * pDt;
              if (rt.defY <= 0) { rt.defY = 0; rt.defVy = 0; }
            }
            rt.defVx *= Math.pow(0.05, pDt);
            rt.defX = Math.max(-1.85, Math.min(1.85, rt.defX));
            const settleBack = sinceHit > 1.25 ? easeInOutCubic(Math.min(1, (sinceHit - 1.25) / 0.55)) : 0;
            const curDefX = lerpNum(rt.defX, defenderBaseX, settleBack);
            def.root.position.set(curDefX, rt.defY, rt.defZ);

            if (rt.defY > 0.01) { if (isP1) p2AllowLift = true; else p1AllowLift = true; }
            if (rt.reaction === 'dizzy') { if (isP1) p2Dizzy = true; else p1Dizzy = true; }
            if (rt.reaction === 'stagger') { if (isP1) p2Sweating = true; else p1Sweating = true; }

            def.setExpression(
              rt.reaction === 'brush'
                ? 'smug'
                : rt.reaction === 'taunt'
                ? 'angry'
                : rt.reaction === 'dizzy'
                ? 'dizzy'
                : 'stung'
            );
            att.setExpression('happy');

            if (flashRef.current && sinceHit < 0.14) {
              flashRef.current.style.opacity = String((isHeavy ? 0.65 : 0.3) * (1 - sinceHit / 0.14));
            }
            if (sinceHit < 0.66) {
              shockGroup.position.copy(lastContactCheek);
              shockGroup.scale.setScalar(0.38 + easeOutCubic(sinceHit / 0.62) * (isHeavy ? 1.4 : 0.75));
              shockGroup.rotation.z = sinceHit * 5;
              shockGroup.visible = true;
              for (const s of sparks) {
                s.mesh.visible = true;
                const dist = 0.08 + sinceHit * s.speed * (isHeavy ? 1.65 : 1.0);
                s.mesh.position.set(lastContactCheek.x + Math.cos(s.angle) * dist, lastContactCheek.y + Math.sin(s.angle) * dist, lastContactCheek.z + 0.06);
                s.mesh.rotation.z = s.angle - Math.PI / 2;
                s.mesh.scale.setScalar(Math.max(0.05, 0.95 - sinceHit * 1.4));
              }
            }
            if (sinceHit < 0.86 && rt.reaction !== 'brush') {
              const fade = Math.max(0, 1 - sinceHit / 0.85);
              for (const p of chalkPuffs) {
                p.mesh.visible = true;
                p.mesh.position.set(lastContactCheek.x + p.vx * sinceHit * (isHeavy ? 1.3 : 0.85) * sign, lastContactCheek.y + p.vy * sinceHit * 0.9, lastContactCheek.z + p.vz * sinceHit);
                p.mesh.scale.setScalar(p.scale0 * (0.65 + sinceHit * 2.1));
                p.mat.opacity = 0.65 * fade;
              }
            }

            targetCamPos.set(0.45 * sign, 1.36, Math.min(3.15, baseZ * 0.7));
            targetCamLook.set(curDefX * 0.75, 1.02, 0);
            camLambda = 9.5;
            if (sinceHit < 0.3) {
              const amp = (isHeavy ? 0.08 : 0.032) * (1 - sinceHit / 0.3);
              camShakeX = Math.sin(t * 72) * amp;
              camShakeY = Math.cos(t * 60) * amp;
            }

            if (t >= rt.duration && !rt.completed) {
              rt.completed = true;
              setBanner((b) => ({ ...b, visible: false }));
              setReactionBubble(null);
              ev.onComplete?.();
            }
          }
        }
      }

      // Smooth hydraulic podium drop into ring floor!
      podiumY = damp(podiumY, targetPodiumY, 9.5, dt);
      stage.podium.position.y = podiumY;
      stage.podium.visible = podiumY > -1.08;
      (stage.hatchRing.material as THREE.MeshBasicMaterial).opacity = podiumY < -0.1 ? 0.92 : 0.35;
      stage.update(idleClock, crowdExcitement);

      p1Yaw = dampAngle(p1Yaw, targetYaw1, 10, dt);
      p2Yaw = dampAngle(p2Yaw, targetYaw2, 10, dt);
      p1Av.root.rotation.set(0, p1Yaw, 0);
      p2Av.root.rotation.set(0, p2Yaw, 0);

      p1Av.update(dt * p1TimeMul, {
        ground: true,
        allowLift: p1AllowLift,
        floorY: 0,
        hpRatio: p1Ratio,
        freshSlapFlash: p1FreshFlash,
        dizzy: p1Dizzy,
        sweating: p1Sweating,
        postMixerPose: p1PostPose,
      });
      p2Av.update(dt * p2TimeMul, {
        ground: true,
        allowLift: p2AllowLift,
        floorY: 0,
        hpRatio: p2Ratio,
        freshSlapFlash: p2FreshFlash,
        dizzy: p2Dizzy,
        sweating: p2Sweating,
        postMixerPose: p2PostPose,
      });

      p1Shadow.position.set(p1Av.root.position.x, 0.008, p1Av.root.position.z);
      p1Shadow.scale.setScalar(Math.max(0.35, 1 - p1Av.root.position.y * 0.28));
      p2Shadow.position.set(p2Av.root.position.x, 0.008, p2Av.root.position.z);
      p2Shadow.scale.setScalar(Math.max(0.35, 1 - p2Av.root.position.y * 0.28));

      if (!camInitialized) {
        smoothCamPos.copy(targetCamPos);
        smoothCamLook.copy(targetCamLook);
        camInitialized = true;
      } else {
        dampVec3(smoothCamPos, targetCamPos, camLambda, dt);
        dampVec3(smoothCamLook, targetCamLook, camLambda, dt);
      }
      camera.position.set(smoothCamPos.x + camShakeX, smoothCamPos.y + camShakeY, smoothCamPos.z);
      camera.lookAt(smoothCamLook);

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      voiceEngine.stop();
      if (p1Av) { scene.remove(p1Av.root); p1Av.dispose(); }
      if (p2Av) { scene.remove(p2Av.root); p2Av.dispose(); }
      stage.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [fighterKeys, p1.voiceId, p2.voiceId]);

  return (
    <div className="absolute inset-0 overflow-hidden select-none bg-[#131827]">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Subtle top & bottom readability vignette (clean dark bottom space for big Question UI!) */}
      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#070b15]/85 via-[#070b15]/30 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#070b15]/96 via-[#070b15]/68 to-transparent pointer-events-none" />

      <div
        ref={stageDimRef}
        className="absolute inset-0 bg-[#050814] opacity-0 pointer-events-none transition-opacity duration-100"
      />
      <div
        ref={speedLinesRef}
        className="absolute inset-0 opacity-0 pointer-events-none transition-opacity duration-75"
        style={{
          background:
            'repeating-conic-gradient(from 0deg at 50% 40%, rgba(255,229,59,0.42) 0deg 2deg, transparent 2deg 9deg)',
          maskImage: 'radial-gradient(circle at 50% 40%, transparent 22%, black 66%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 40%, transparent 22%, black 66%)',
        }}
      />
      <div ref={flashRef} className="absolute inset-0 bg-white opacity-0 pointer-events-none" />

      {ultCutIn && (
        <div className="absolute inset-x-0 top-14 z-30 pointer-events-none flex justify-center px-3 slam-in">
          <div className="w-full max-w-sm bg-gradient-to-r from-rose-950/95 via-[#090d18]/96 to-amber-950/95 border-y-2 border-amber-400 px-4 py-2 text-center shadow-[0_0_32px_rgba(255,42,85,0.55)]">
            <div className="text-[10px] font-bold tracking-[0.3em] uppercase text-amber-300">
              FINISHER ARTS // {ultCutIn.fighterName}
            </div>
            <div
              className="font-display italic text-2xl tracking-wider uppercase leading-tight"
              style={{ color: ultCutIn.color, textShadow: '0 3px 0 #090d18' }}
            >
              {ultCutIn.title}
            </div>
          </div>
        </div>
      )}

      {reactionBubble && (
        <div
          className={`absolute top-[148px] z-25 pointer-events-none slam-in ${
            reactionBubble.side === 'right' ? 'right-3' : 'left-3'
          }`}
        >
          <div
            className={`chamfer-sm px-3 py-1.5 border-2 shadow-xl max-w-[180px] ${
              reactionBubble.mood === 'brush' || reactionBubble.mood === 'taunt'
                ? 'bg-slate-950/92 border-cyan-400 text-cyan-200'
                : reactionBubble.mood === 'dizzy'
                ? 'bg-amber-950/92 border-amber-400 text-amber-200'
                : 'bg-rose-950/92 border-rose-400 text-rose-100'
            }`}
          >
            <div className="text-[9px] font-bold uppercase tracking-[0.2em] opacity-80">
              {reactionBubble.mood === 'brush'
                ? 'UNFAZED'
                : reactionBubble.mood === 'taunt'
                ? 'DEFIANT'
                : reactionBubble.mood === 'stung'
                ? 'STUNG!'
                : reactionBubble.mood === 'dizzy'
                ? 'DIZZY!'
                : reactionBubble.mood === 'stagger'
                ? 'STAGGERED!'
                : 'KNOCKED OUT!'}
            </div>
            <div className="font-display italic text-sm text-white leading-tight mt-0.5">
              &ldquo;{reactionBubble.text}&rdquo;
            </div>
          </div>
        </div>
      )}

      {prepBadge && (
        <div className="absolute top-16 inset-x-0 z-20 flex justify-center pointer-events-none slam-in">
          <div className="broadcast-plate chamfer-sm px-4 py-1 border-white/60">
            <span className="font-display italic text-xs tracking-[0.22em] text-white uppercase">
              {prepBadge}
            </span>
          </div>
        </div>
      )}

      {introBeat !== 'none' && (
        <div className="absolute inset-x-0 bottom-8 z-30 px-4 flex flex-col items-center gap-3 pointer-events-none">
          {introBeat === 'p1' && (
            <div className="slam-in w-full max-w-xs broadcast-plate-gold chamfer-md px-4 py-2.5 text-left">
              <div className="text-[10px] font-bold tracking-[0.26em] text-cyan-300 uppercase">
                CHALLENGER // P1
              </div>
              <div className="font-display italic text-2xl text-white leading-tight truncate">
                {p1.name}
              </div>
              <div className="text-xs font-semibold text-amber-300 mt-0.5 truncate">
                {p1.title}
              </div>
            </div>
          )}

          {introBeat === 'p2' && (
            <div className="slam-in w-full max-w-xs broadcast-plate chamfer-md px-4 py-2.5 border-rose-500 text-right">
              <div className="text-[10px] font-bold tracking-[0.26em] text-rose-400 uppercase">
                DEFENDING RIVAL // P2
              </div>
              <div className="font-display italic text-2xl text-white leading-tight truncate">
                {p2.name}
              </div>
              <div className="text-xs font-semibold text-slate-300 mt-0.5 truncate">
                {p2.title}
              </div>
            </div>
          )}

          {introBeat === 'fight' && (
            <div className="slam-in text-center">
              <div className="logo-stroke text-4xl text-[#ffe53b]">READY... SLAP!</div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (introRef.current) {
                introRef.current.completed = true;
                voiceEngine.stop();
                setIntroBeat('none');
                callbacksRef.current.onIntroComplete?.();
              }
            }}
            className="pointer-events-auto broadcast-plate chamfer-sm px-4 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-300 hover:text-white cursor-pointer"
          >
            Skip Intro
          </button>
        </div>
      )}

      {banner.visible && (
        <div className="absolute top-16 inset-x-0 z-20 flex flex-col items-center pointer-events-none px-3 slam-in">
          <div
            className="font-display italic text-3xl tracking-wider uppercase text-center leading-none"
            style={{
              color: banner.color,
              WebkitTextStroke: `2px ${banner.stroke}`,
              textShadow: '0 4px 0 #090d18, 0 0 24px rgba(255,196,0,0.6)',
            }}
          >
            {banner.title}
          </div>
          <div className="mt-1.5 broadcast-plate chamfer-sm px-3 py-0.5 text-[11px] font-bold tracking-wider uppercase text-white">
            {banner.sub}
          </div>
        </div>
      )}
    </div>
  );
};
