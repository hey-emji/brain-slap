import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { FighterSkin, UltimateId } from '../data/fighters';
import type { RarityTier } from '../engine/answerValidator';
import { audioEngine } from '../engine/audioEngine';
import { STAGE_BG_URL } from '../engine/spriteLoader';
import { VrmAnimator } from '../engine/VrmAnimator';
import {
  applyContactSlapIK,
  applyHandPrepIK,
  applyOpenPalmHand,
  applyReactionIK,
  createDimensionSlashes,
  createSlapArcMesh,
  damp,
  dampAngle,
  dampVec3,
  FighterDamageRig,
  getDefenderCheekWorldPos,
  type HandPrepStyle,
  type SlapStyle,
} from '../engine/vrmEffects';
import {
  buildSlapPodium,
  disposeVrm,
  easeInOutCubic,
  easeOutCubic,
  lerpNum,
  loadVrmModel,
} from '../engine/vrmPoses';
import {
  createContactShadow,
  loadSharedAnimationLibrary,
} from '../engine/vrmRetargeter';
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
  onImpact?: () => void;
  onComplete?: () => void;
}

interface SlapArena3DProps {
  p1Fighter: FighterSkin;
  p2Fighter: FighterSkin;
  p2Name: string;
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

interface ActiveAnimRuntime {
  event: SlapSequenceEvent;
  style: SlapStyle;
  prepStyle: HandPrepStyle;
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
  flurryHitsFired: number;
  slamFired: boolean;
  completed: boolean;
  duration: number;
  // Real physics knockback body state for defender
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

const PREP_LABELS: Record<HandPrepStyle, string> = {
  rub: 'RUBBING PALMS...',
  knuckles: 'CRACKING KNUCKLES...',
  massage: 'WARMING UP HAND...',
};

const TIER_CALLOUT: Record<RarityTier, { title: string; styleLabel: string; color: string; stroke: string }> = {
  MISS:     { title: 'WHIFFED!!',      styleLabel: 'OPEN-PALM MISS',      color: '#cbd5e1', stroke: '#1e293b' },
  COMMON:   { title: 'COMMON FLICK',   styleLabel: 'CHEEKY FLICK',        color: '#e2e8f0', stroke: '#1e293b' },
  UNCOMMON: { title: 'UNCOMMON SLAP',  styleLabel: 'FOREHAND SLAP',       color: '#5eead4', stroke: '#115e59' },
  RARE:     { title: 'RARE BACKHAND!', styleLabel: 'WHIPPING BACKHAND',   color: '#00e5ff', stroke: '#0c4a6e' },
  EPIC:     { title: 'TORNADO SLAP!!', styleLabel: '360° TORNADO SLAP',   color: '#ff9d00', stroke: '#7c2d12' },
  MYTHIC:   { title: 'MYTHIC SLAP!!',  styleLabel: 'WINDMILL POWER SLAP', color: '#ffe53b', stroke: '#991b1b' },
};

const ULT_TITLES: Record<UltimateId, { title: string; color: string; stroke: string }> = {
  giga:   { title: 'SOLAR PALM OVERDRIVE!!', color: '#ffe53b', stroke: '#991b1b' },
  flurry: { title: '100-PALM METEOR RUSH!!', color: '#00e5ff', stroke: '#0c4a6e' },
  eraser: { title: 'CRIMSON DIMENSION CUT!!', color: '#ff2a55', stroke: '#4c0519' },
  meteor: { title: 'SKYBREAKER IMPACT!!',    color: '#ff9d00', stroke: '#7c2d12' },
};

function pickSlapStyle(tier: RarityTier, isKO: boolean, ultId: UltimateId): SlapStyle {
  if (isKO) {
    if (ultId === 'meteor') return 'rising';
    if (ultId === 'eraser') return 'backhand';
    if (ultId === 'flurry') return 'flurry_r';
    return 'windmill';
  }
  if (tier === 'MYTHIC') return 'windmill';
  if (tier === 'EPIC') return 'tornado';
  if (tier === 'RARE') return 'backhand';
  if (tier === 'UNCOMMON') return 'forehand';
  return 'flick';
}

function pickPrepStyle(eventId: number): HandPrepStyle {
  const styles: HandPrepStyle[] = ['rub', 'knuckles', 'massage'];
  return styles[eventId % styles.length];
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
  p1Fighter,
  p2Fighter,
  p2Name,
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
    const style = pickSlapStyle(activeSlap.tier, activeSlap.isKO, ultId);
    const prepStyle = pickPrepStyle(activeSlap.id);
    const reaction = pickEnemyReaction(activeSlap.tier, activeSlap.isKO, defRatio, activeSlap.id);
    const isHeavy = activeSlap.tier === 'MYTHIC' || activeSlap.tier === 'EPIC' || activeSlap.isKO;
    const duration =
      activeSlap.attacker === 'clash'
        ? 2.2
        : activeSlap.isKO
        ? 5.05
        : isHeavy
        ? 4.25
        : 3.55;

    animRef.current = {
      event: activeSlap,
      style,
      prepStyle,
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
      flurryHitsFired: 0,
      slamFired: false,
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

    // Preload neural MP3 voiceovers for both fighters immediately!
    voiceEngine.preloadFighter(p1Fighter);
    voiceEngine.preloadFighter(p2Fighter);

    let disposed = false;
    let rafId = 0;
    let p1Anim: VrmAnimator | null = null;
    let p2Anim: VrmAnimator | null = null;
    let p1DamageRig: FighterDamageRig | null = null;
    let p2DamageRig: FighterDamageRig | null = null;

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

    // Warm cel-shaded studio lighting + back-only rim lights
    scene.add(new THREE.HemisphereLight(0xfffaf5, 0x334155, 0.88));

    const keyLight = new THREE.DirectionalLight(0xfff8f0, 1.12);
    keyLight.position.set(1.5, 4.2, 3.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const rimLeft = new THREE.DirectionalLight(p1Fighter.rimHex, 0.9);
    rimLeft.position.set(-3.4, 2.5, -2.8);
    scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight(p2Fighter.rimHex, 0.9);
    rimRight.position.set(3.4, 2.5, -2.8);
    scene.add(rimRight);

    // Arena floor with hydraulic hatch ring for the collapsible center podium!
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

    const hatchRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.5, 36),
      new THREE.MeshBasicMaterial({
        color: 0xffc400,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      })
    );
    hatchRing.rotation.x = -Math.PI / 2;
    hatchRing.position.y = 0.014;
    scene.add(hatchRing);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.35, 0.03, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.85 })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.01;
    scene.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.02, 12, 56),
      new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.9 })
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.012;
    scene.add(innerRing);

    const podium = buildSlapPodium();
    scene.add(podium);

    const p1Shadow = createContactShadow(0.42);
    const p2Shadow = createContactShadow(0.42);
    scene.add(p1Shadow, p2Shadow);

    // 3D VFX
    const chargeGroup = new THREE.Group();
    const handOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 16, 16),
      new THREE.MeshBasicMaterial({
        color: 0xffc400,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const handHalo1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.016, 10, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff8800,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const handHalo2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.012, 10, 32),
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    chargeGroup.add(handOrb, handHalo1, handHalo2);
    chargeGroup.visible = false;
    scene.add(chargeGroup);

    const slapArc = createSlapArcMesh(0x00e5ff);
    scene.add(slapArc);

    const dimensionSlashes = createDimensionSlashes();
    scene.add(dimensionSlashes);

    const floorShockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.52, 42),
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
    floorShockRing.position.y = 0.04;
    floorShockRing.visible = false;
    scene.add(floorShockRing);

    const shockGroup = new THREE.Group();
    const shockRing1 = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.145, 36),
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
      new THREE.RingGeometry(0.2, 0.245, 36),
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
      new THREE.SphereGeometry(0.045, 14, 14),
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

    const puffGeo = new THREE.SphereGeometry(0.042, 10, 10);
    const preChalkPuffs = Array.from({ length: 14 }, (_, i) => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.visible = false;
      const a = (i / 14) * Math.PI * 2;
      scene.add(mesh);
      return {
        mesh,
        mat,
        vx: Math.cos(a) * (0.35 + (i % 3) * 0.2),
        vy: 0.35 + (i % 4) * 0.2,
        vz: Math.sin(a) * 0.3,
        scale0: 0.5 + (i % 3) * 0.24,
      };
    });

    const chalkPuffs = Array.from({ length: 18 }, (_, i) => {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 4 === 0 ? 0xffe53b : 0xffffff,
        transparent: true,
        opacity: 0.72,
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
        scale0: 0.55 + (i % 4) * 0.26,
      };
    });

    const sparkGeo = new THREE.ConeGeometry(0.014, 0.24, 5);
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

    void Promise.all([
      loadVrmModel(p1Fighter.vrmUrl, p1Fighter.variantTint),
      loadVrmModel(p2Fighter.vrmUrl, p2Fighter.variantTint),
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
        p1Anim = new VrmAnimator(v1, libraryClips, 0.2);
        p2Anim = new VrmAnimator(v2, libraryClips, 2.7);
        p1DamageRig = new FighterDamageRig(v1, 1);
        p2DamageRig = new FighterDamageRig(v2, -1);

        // 100% natural relaxed human idle (NO stretched spell/sword arms!)
        p1Anim.play('Idle_Loop', { loop: true, fadeIn: 0 });
        p2Anim.play('Idle_Loop', { loop: true, fadeIn: 0 });
        v1.scene.position.set(-0.62, 0, 0);
        v2.scene.position.set(0.62, 0, 0);
        v1.scene.rotation.set(0, -Math.PI / 2 - 0.08, 0);
        v2.scene.rotation.set(0, Math.PI / 2 + 0.08, 0);
        p1Anim.update(0.016, { ground: true });
        p2Anim.update(0.016, { ground: true });
        callbacksRef.current.onModelsReady?.();
      })
      .catch((err) => {
        console.error('VRM / Animation library load failed:', err);
        callbacksRef.current.onModelsReady?.();
      });

    const smoothCamPos = new THREE.Vector3(0, 1.24, 4.1);
    const smoothCamLook = new THREE.Vector3(0, 1.02, 0);
    let camInitialized = false;
    let p1Yaw = -Math.PI / 2 - 0.08;
    let p2Yaw = Math.PI / 2 + 0.08;
    let podiumY = 0;
    let p1FreshFlash = 0;
    let p2FreshFlash = 0;
    const lastContactCheek = new THREE.Vector3(0.45, 1.38, 0.08);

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

      const targetCamPos = new THREE.Vector3(0, baseY, baseZ);
      const targetCamLook = new THREE.Vector3(0, lookY, 0);
      let camLambda = 8.5;
      let camShakeX = 0;
      let camShakeY = 0;
      let targetPodiumY = 0;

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

      const baseYaw1 = -Math.PI / 2 - 0.08;
      const baseYaw2 = Math.PI / 2 + 0.08;
      let targetYaw1 = baseYaw1;
      let targetYaw2 = baseYaw2;
      let directYaw1: number | null = null;
      let directYaw2: number | null = null;

      let p1AllowLift = false;
      let p2AllowLift = false;
      let p1TimeMul = 1;
      let p2TimeMul = 1;
      let p1Wind = 0.95;
      let p2Wind = 0.95;
      let p1Dizzy = false;
      let p2Dizzy = false;
      let p1Sweating = false;
      let p2Sweating = false;
      let p1PostPose: ((v: typeof p1Vrm) => void) | undefined;
      let p2PostPose: ((v: typeof p2Vrm) => void) | undefined;

      const blink1 = idleClock % 4.1 > 3.98 ? 1 : 0;
      const blink2 = (idleClock + 1.9) % 4.5 > 4.38 ? 1 : 0;
      p1FreshFlash = Math.max(0, p1FreshFlash - dt * 1.4);
      p2FreshFlash = Math.max(0, p2FreshFlash - dt * 1.4);

      const intro = introRef.current;
      const rt = animRef.current;

      // =====================================================
      // 1. CINEMATIC 3D FIGHTER INTRO (WITH ANDROID MP3 VOICES!)
      // =====================================================
      if (intro && !intro.completed) {
        intro.elapsed += dt;
        const it = intro.elapsed;

        p1Vrm.scene.position.set(damp(p1Vrm.scene.position.x, -0.62, 10, dt), 0, 0);
        p2Vrm.scene.position.set(damp(p2Vrm.scene.position.x, 0.62, 10, dt), 0, 0);

        if (it < 1.35) {
          if (!intro.p1SlamFired) {
            intro.p1SlamFired = true;
            setIntroBeat('p1');
            audioEngine.introSlam(1.0);
            voiceEngine.speakIntro(p1Fighter);
            p1Anim.play('Idle_Talking_Loop', { loop: true, fadeIn: 0.24, timeScale: 1.05 });
            p1Anim.addHairWindImpulse(1.2, 0.3, 0.6);
            p2Anim.play('Idle_Loop', { loop: true, fadeIn: 0.24 });
          }
          const k = easeOutCubic(it / 0.55);
          targetYaw1 = -Math.PI + 0.2;
          p1Anim.setExpression({ angry: 0.3, happy: 0.45, blink: blink1 });
          p2Anim.setExpression({ angry: 0.35, blink: blink2 });

          targetCamPos.set(lerpNum(-0.98, -0.62, k), 1.32, lerpNum(2.25, 1.88, k));
          targetCamLook.set(-0.62, 1.22, 0);
          camLambda = 11;
        } else if (it < 2.7) {
          if (!intro.p2SlamFired) {
            intro.p2SlamFired = true;
            setIntroBeat('p2');
            audioEngine.introSlam(0.86);
            voiceEngine.speakIntro(p2Fighter);
            p1Anim.play('Idle_Loop', { loop: true, fadeIn: 0.3 });
            p2Anim.play('Idle_Talking_Loop', { loop: true, fadeIn: 0.24, timeScale: 1.08 });
            p2Anim.addHairWindImpulse(-1.2, 0.3, 0.6);
          }
          const k = easeOutCubic((it - 1.35) / 0.55);
          targetYaw2 = Math.PI - 0.2;
          p1Anim.setExpression({ angry: 0.35, blink: blink1 });
          p2Anim.setExpression({ angry: 0.4, happy: 0.35, blink: blink2 });

          targetCamPos.set(lerpNum(0.98, 0.62, k), 1.32, lerpNum(2.25, 1.88, k));
          targetCamLook.set(0.62, 1.22, 0);
          camLambda = 11;
        } else if (it < 3.35) {
          if (!intro.gongFired) {
            intro.gongFired = true;
            setIntroBeat('fight');
            audioEngine.roundGong();
            p1Anim.play('Idle_Loop', { loop: true, fadeIn: 0.3 });
            p2Anim.play('Idle_Loop', { loop: true, fadeIn: 0.3 });
          }
          const k = easeInOutCubic((it - 2.7) / 0.65);
          targetCamPos.set(lerpNum(0.45, 0, k), lerpNum(1.34, baseY, k), lerpNum(2.15, baseZ, k));
          targetCamLook.set(lerpNum(0.3, 0, k), lerpNum(1.18, lookY, k), 0);
          camLambda = 9;
        } else {
          intro.completed = true;
          setIntroBeat('none');
          callbacksRef.current.onIntroComplete?.();
        }
      }
      // =====================================================
      // 2. NATURAL RELAXED HUMAN IDLES + SUBTLE HAND WARM-UP
      // =====================================================
      else if (!rt) {
        targetPodiumY = 0; // Podium smoothly rises back up for next trivia prompt!

        if (stateRef.current.p1KO) {
          p1Vrm.scene.position.x = damp(p1Vrm.scene.position.x, -1.35, 8, dt);
          p1Vrm.scene.position.z = damp(p1Vrm.scene.position.z, -0.18, 8, dt);
          p1AllowLift = true;
          if (p1Anim.activeClip !== 'Death01') {
            p1Anim.play('Death01', { loop: false, fadeIn: 0.18, clampWhenFinished: true });
          }
          p1Anim.setExpression({ sad: 1, blink: 1 });
        } else if (stateRef.current.p2KO) {
          p1Vrm.scene.position.set(damp(p1Vrm.scene.position.x, -0.62, 6, dt), 0, damp(p1Vrm.scene.position.z, 0, 6, dt));
          if (p1Anim.activeClip !== 'Dance_Loop') {
            p1Anim.play('Dance_Loop', { loop: true, fadeIn: 0.35 });
          }
          p1Anim.setExpression({ happy: 0.92, blink: blink1 });
        } else {
          p1Vrm.scene.position.set(damp(p1Vrm.scene.position.x, -0.62, 6, dt), 0, damp(p1Vrm.scene.position.z, 0, 6, dt));
          if (p1Anim.activeClip !== 'Idle_Loop') {
            p1Anim.play('Idle_Loop', { loop: true, fadeIn: 0.36 });
          }
          p1Anim.setExpression({ angry: 0.32, blink: blink1 });
          p1Sweating = stateRef.current.p1Hp > 0 && stateRef.current.p1Hp / Math.max(1, stateRef.current.maxHp) < 0.32;
          // Natural periodic hand-prep fidget while thinking!
          const c1 = idleClock % 8.5;
          if (c1 > 5.8 && c1 < 7.8) {
            const p = (c1 - 5.8) / 2.0;
            p1PostPose = (v) => applyHandPrepIK(v, 'rub', p, Math.sin(p * Math.PI) * 0.78);
          }
        }

        if (stateRef.current.p2KO) {
          p2Vrm.scene.position.x = damp(p2Vrm.scene.position.x, 1.35, 8, dt);
          p2Vrm.scene.position.z = damp(p2Vrm.scene.position.z, -0.18, 8, dt);
          p2AllowLift = true;
          if (p2Anim.activeClip !== 'Death01') {
            p2Anim.play('Death01', { loop: false, fadeIn: 0.18, clampWhenFinished: true });
          }
          p2Anim.setExpression({ sad: 1, blink: 1 });
        } else if (stateRef.current.p1KO) {
          p2Vrm.scene.position.set(damp(p2Vrm.scene.position.x, 0.62, 6, dt), 0, damp(p2Vrm.scene.position.z, 0, 6, dt));
          if (p2Anim.activeClip !== 'Dance_Loop') {
            p2Anim.play('Dance_Loop', { loop: true, fadeIn: 0.35 });
          }
          p2Anim.setExpression({ happy: 0.92, blink: blink2 });
        } else {
          p2Vrm.scene.position.set(damp(p2Vrm.scene.position.x, 0.62, 6, dt), 0, damp(p2Vrm.scene.position.z, 0, 6, dt));
          if (p2Anim.activeClip !== 'Idle_Loop') {
            p2Anim.play('Idle_Loop', { loop: true, fadeIn: 0.36 });
          }
          p2Anim.setExpression({ angry: 0.32, blink: blink2 });
          p2Sweating = stateRef.current.p2Hp > 0 && stateRef.current.p2Hp / Math.max(1, stateRef.current.maxHp) < 0.32;
          const c2 = (idleClock + 4.1) % 9.0;
          if (c2 > 6.2 && c2 < 8.2) {
            const p = (c2 - 6.2) / 2.0;
            p2PostPose = (v) => applyHandPrepIK(v, 'knuckles', p, Math.sin(p * Math.PI) * 0.78);
          }
        }

        targetCamPos.x = Math.sin(idleClock * 0.5) * 0.09;
        camLambda = 6.5;
      }
      // =====================================================
      // 3. COLLAPSIBLE PODIUM -> HAND PREP -> WALK-UP -> TRUE FACE-CONTACT SLAP!
      // =====================================================
      else {
        rt.elapsed += dt;
        const t = rt.elapsed;
        const ev = rt.event;

        // ----- CLASH TIE (PODIUM RETRACTS, BOTH WALK IN & OPEN-PALM CLASH!) -----
        if (ev.attacker === 'clash') {
          targetPodiumY = -1.15;
          if (rt.stage === 0) {
            rt.stage = 1;
            audioEngine.podiumCollapse();
            p1Anim.play('Walk_Loop', { loop: true, fadeIn: 0.16, timeScale: 1.25 });
            p2Anim.play('Walk_Loop', { loop: true, fadeIn: 0.16, timeScale: 1.25 });
          }
          const walkK = easeInOutCubic(Math.min(1, t / 0.55));
          p1Vrm.scene.position.set(lerpNum(-0.62, -0.32, walkK), 0, 0);
          p2Vrm.scene.position.set(lerpNum(0.62, 0.32, walkK), 0, 0);

          if (t >= 0.55 && rt.stage === 1) {
            rt.stage = 2;
            p1Anim.play('Idle_Loop', { loop: true, fadeIn: 0.14 });
            p2Anim.play('Idle_Loop', { loop: true, fadeIn: 0.14 });
          }
          if (t >= 0.55) {
            const sp = Math.min(1, (t - 0.55) / 0.65);
            const w = t < 1.35 ? 1 : Math.max(0, 1 - (t - 1.35) / 0.35);
            const midPt = new THREE.Vector3(0, 1.32, 0.08);
            p1PostPose = (v) => applyContactSlapIK(v, 'forehand', midPt, sp, w);
            p2PostPose = (v) => applyContactSlapIK(v, 'forehand', midPt, sp, w);
          }
          if (t >= 0.96 && !rt.impactFired) {
            rt.impactFired = true;
            ev.onImpact?.();
            setBanner({
              title: 'PALM CLASH!! TIE!',
              sub: `${ev.word} • ${ev.power} PWR`,
              color: '#00e5ff',
              stroke: '#0c4a6e',
              visible: true,
            });
          }
          if (t >= 0.96 && t < 1.45) {
            const e = t - 0.96;
            shockGroup.position.set(0, 1.32, 0.12);
            shockGroup.scale.setScalar(0.45 + easeOutCubic(e / 0.45) * 1.1);
            shockGroup.visible = true;
          }
          if (t >= rt.duration && !rt.completed) {
            rt.completed = true;
            setBanner((b) => ({ ...b, visible: false }));
            ev.onComplete?.();
          }
        }
        // ----- FULL CONTACT SLAP DUEL SEQUENCE -----
        else {
          const isP1 = ev.attacker === 'p1';
          const sign = isP1 ? 1 : -1;
          const defCamSide: 1 | -1 = isP1 ? -1 : 1;
          const attackerAnim = isP1 ? p1Anim : p2Anim;
          const defenderAnim = isP1 ? p2Anim : p1Anim;
          const attackerVrm = attackerAnim.vrm;
          const defenderVrm = defenderAnim.vrm;
          const attackerSkin = isP1 ? p1Fighter : p2Fighter;
          const defenderSkin = isP1 ? p2Fighter : p1Fighter;
          const isHeavy = ev.tier === 'MYTHIC' || ev.tier === 'EPIC' || ev.isKO;
          const isTekkenKO = ev.isKO;
          const ultId = rt.ultId;

          // Attacker walks right up to 0.42m in front of defender so open palm hits cheek with a natural bent elbow!
          const strikeStandX = 0.2 * sign;
          const defenderBaseX = 0.62 * sign;

          (handOrb.material as THREE.MeshBasicMaterial).color.setHex(attackerSkin.auraHex);
          (slapArc.material as THREE.MeshBasicMaterial).color.setHex(
            ev.tier === 'MYTHIC' || isTekkenKO ? 0xffe53b : ev.tier === 'EPIC' ? 0xff9d00 : 0x00e5ff
          );

          const setAttackerPost = (fn: (v: typeof p1Vrm) => void) => {
            if (isP1) p1PostPose = fn;
            else p2PostPose = fn;
          };
          const setDefenderPost = (fn: (v: typeof p1Vrm) => void) => {
            if (isP1) p2PostPose = fn;
            else p1PostPose = fn;
          };
          const setAttackerDirectYaw = (y: number) => {
            if (isP1) directYaw1 = y;
            else directYaw2 = y;
          };
          const setDefenderDirectYaw = (y: number) => {
            if (isP1) directYaw2 = y;
            else directYaw1 = y;
          };
          const triggerFreshCheekFlash = () => {
            if (isP1) p2FreshFlash = 1.0;
            else p1FreshFlash = 1.0;
          };

          // --- STAGE 1 (0.00s -> 0.80s): BELIEVABLE HAND-PREP + HYDRAULIC PODIUM COLLAPSE! ---
          if (t < 0.8) {
            const p01 = t / 0.8;
            if (!rt.prepFired) {
              rt.prepFired = true;
              setPrepBadge(PREP_LABELS[rt.prepStyle]);
              voiceEngine.speakPrep(attackerSkin);
              if (rt.prepStyle === 'knuckles') audioEngine.knucklePop();
              else if (rt.prepStyle === 'rub') audioEngine.handRub();
              else audioEngine.chalkDip();
              attackerAnim.play('Idle_Loop', { loop: true, fadeIn: 0.2 });
              defenderAnim.play('Idle_Loop', { loop: true, fadeIn: 0.2 });
            }
            if (t >= 0.24 && !rt.podiumFired) {
              rt.podiumFired = true;
              audioEngine.podiumCollapse();
            }
            if (t >= 0.24) {
              targetPodiumY = -1.18; // Podium smoothly collapses straight into the floor!
            }

            attackerVrm.scene.position.set(-0.62 * sign, 0, 0);
            defenderVrm.scene.position.set(defenderBaseX, 0, 0);
            const prepW = p01 < 0.82 ? Math.min(1, p01 / 0.16) : Math.max(0, (1 - p01) / 0.18);
            setAttackerPost((v) => applyHandPrepIK(v, rt.prepStyle, p01, prepW));
            attackerAnim.setExpression({ angry: 0.55, happy: rt.prepStyle === 'rub' ? 0.25 : 0 });
            defenderAnim.setExpression({ surprised: 0.35 });

            // Dust puff when rubbing chalked hands
            if (rt.prepStyle === 'rub' && t > 0.15 && t < 0.72) {
              const e = t - 0.15;
              const fade = Math.max(0, 1 - e / 0.55);
              for (const p of preChalkPuffs) {
                p.mesh.visible = fade > 0.05;
                p.mesh.position.set(
                  -0.36 * sign + p.vx * e * 1.0,
                  1.12 + p.vy * e * 0.9,
                  0.12 + p.vz * e * 0.9
                );
                p.mesh.scale.setScalar(p.scale0 * (0.65 + e * 2.2));
                p.mat.opacity = 0.68 * fade;
              }
            }

            targetCamPos.set(-0.26 * sign, baseY - 0.02, baseZ * 0.88);
            targetCamLook.set(-0.18 * sign, lookY + 0.08, 0);
          }
          // --- STAGE 2 (0.80s -> 1.46s): REAL MOCAP WALK-UP APPROACH ACROSS CLEARED FLOOR! ---
          else if (t < 1.46) {
            targetPodiumY = -1.18;
            const e = t - 0.8;
            const walkP = Math.min(1, e / 0.66);
            if (!rt.walkFired) {
              rt.walkFired = true;
              setPrepBadge('');
              attackerAnim.play(isHeavy ? 'Jog_Fwd_Loop' : 'Walk_Loop', {
                loop: true,
                fadeIn: 0.16,
                timeScale: isHeavy ? 1.15 : 1.35,
              });
              attackerAnim.addHairWindImpulse(-1.6 * sign, 0.3, 0.4);
            }
            if (e > 0.18 && !rt.step1Fired) {
              rt.step1Fired = true;
              audioEngine.footstep();
            }
            if (e > 0.46 && !rt.step2Fired) {
              rt.step2Fired = true;
              audioEngine.footstep();
            }

            // Smooth physical stride from -0.62 right up to 0.12 (0.50m chest-to-chest!)
            const curAttX = lerpNum(-0.62 * sign, strikeStandX, easeInOutCubic(walkP));
            attackerVrm.scene.position.set(curAttX, 0, 0);
            defenderVrm.scene.position.set(defenderBaseX, 0, 0);
            attackerAnim.setExpression({ angry: 0.82 });
            defenderAnim.setExpression({ surprised: 0.72 });
            if (isHeavy) {
              if (isP1) p2Sweating = true;
              else p1Sweating = true;
            }

            // Intimate close fighting camera tracking attacker walking right into rival's face!
            targetCamPos.set(lerpNum(-0.15, 0.34, walkP) * sign, baseY + 0.02, lerpNum(baseZ * 0.88, Math.min(2.75, baseZ * 0.72), walkP));
            targetCamLook.set(lerpNum(0.1, 0.38, walkP) * sign, lookY + 0.16, 0);
            camLambda = 10;
          }
          // =========================================================
          // STAGE 3 & 4A: 4 TEKKEN-STYLE SPECIAL K.O. FINISHERS!!
          // =========================================================
          else if (isTekkenKO) {
            targetPodiumY = -1.18;
            const kt = t - 1.46;
            if (rt.stage < 3) {
              rt.stage = 3;
              const meta = ULT_TITLES[ultId];
              setUltCutIn({ title: meta.title, fighterName: attackerSkin.name, color: meta.color });
              audioEngine.ultCharge();
              voiceEngine.speakUltimate(attackerSkin, ultId);
              attackerAnim.play(ultId === 'meteor' ? 'Crouch_Idle_Loop' : 'Idle_Loop', { loop: true, fadeIn: 0.16 });
              defenderAnim.play('Idle_Loop', { loop: true, fadeIn: 0.2 });
              attackerAnim.addHairWindImpulse(-2.2 * sign, 1.3, 0.8);
            }
            if (isP1) p1Wind = 2.5;
            else p2Wind = 2.5;

            const liveCheek = getDefenderCheekWorldPos(defenderVrm, defCamSide);

            // --- FINISHER 1: SOLAR PALM OVERDRIVE (giga) — Close-Up + Contact Hit-Stop + 360° Orbit ---
            if (ultId === 'giga') {
              const impactAt = 0.92;
              if (kt < impactAt) {
                const p01 = Math.min(1, kt / impactAt);
                if (stageDimRef.current) stageDimRef.current.style.opacity = String(0.56 * easeOutCubic(p01));
                if (speedLinesRef.current && kt > 0.38) {
                  speedLinesRef.current.style.opacity = String(0.84 * easeOutCubic((kt - 0.38) / 0.45));
                }
                if (kt > 0.62 && !rt.whooshFired) {
                  rt.whooshFired = true;
                  audioEngine.whoosh();
                  attackerAnim.addHairWindImpulse(3.6 * sign, 0.8, 0.8);
                }
                attackerVrm.scene.position.set(strikeStandX, 0, 0);
                defenderVrm.scene.position.set(defenderBaseX, 0, 0);
                // Reaches exact contact (0.66) right at kt = impactAt!
                setAttackerPost((v) => applyContactSlapIK(v, 'windmill', liveCheek, p01 * 0.66, 1.0));
                attackerAnim.setExpression({ angry: 1, aa: 0.8 });
                defenderAnim.setExpression({ surprised: 1, oh: 0.9 });
                if (isP1) p2Sweating = true;
                else p1Sweating = true;

                const rHand = attackerVrm.humanoid.getRawBoneNode('rightHand');
                if (rHand) {
                  const hp = new THREE.Vector3();
                  rHand.getWorldPosition(hp);
                  chargeGroup.position.copy(hp);
                  chargeGroup.scale.setScalar(1.25 + Math.sin(t * 32) * 0.2);
                  handHalo1.rotation.set(t * 8, t * 10, 0);
                  handHalo2.rotation.set(-t * 6, t * 9, t * 4);
                  chargeGroup.visible = true;
                }

                targetCamPos.set(0.16 * sign, 1.38, 2.28);
                targetCamLook.set(0.32 * sign, 1.28, 0);
                camLambda = 12;
              } else {
                const sinceHit = kt - impactAt;
                if (!rt.impactFired) {
                  rt.impactFired = true;
                  lastContactCheek.copy(liveCheek);
                  setUltCutIn(null);
                  ev.onImpact?.();
                  triggerFreshCheekFlash();
                  const line = voiceEngine.speakReaction(defenderSkin, 'ko');
                  setReactionBubble({ text: line, side: isP1 ? 'right' : 'left', mood: 'ko' });
                  setBanner({
                    title: ULT_TITLES.giga.title,
                    sub: `${ev.word} • ${ev.power} PWR (-${ev.damage} HP)`,
                    color: ULT_TITLES.giga.color,
                    stroke: ULT_TITLES.giga.stroke,
                    visible: true,
                  });
                  defenderAnim.play('Death01', { loop: false, fadeIn: 0.08, timeScale: 0.72, clampWhenFinished: true });
                  attackerAnim.addHairWindImpulse(4.2 * sign, 1.2, 0.9);
                  defenderAnim.addHairWindImpulse(5.4 * sign, 2.2, -1.2);
                  rt.defVx = 2.05 * sign;
                  rt.defVy = 2.15;
                  rt.defVz = -0.24;
                }

                // 0.14s Tekken Hit-Stop freeze-frame right with palm ON cheek!
                const inFreeze = sinceHit < 0.14;
                const physDt = inFreeze ? 0 : sinceHit < 1.1 ? dt * 0.45 : dt;
                if (inFreeze) {
                  p1TimeMul = 0.08;
                  p2TimeMul = 0.08;
                } else if (sinceHit < 1.1) {
                  p1TimeMul = 0.45;
                  p2TimeMul = 0.45;
                }

                const followW = Math.max(0, 1 - Math.max(0, sinceHit - 0.85) / 0.55);
                const contactPhase = inFreeze ? 0.66 : Math.min(1, 0.66 + (sinceHit - 0.14) * 0.55);
                setAttackerPost((v) => applyContactSlapIK(v, 'windmill', lastContactCheek, contactPhase, followW));

                rt.defX += rt.defVx * physDt;
                rt.defY += rt.defVy * physDt;
                rt.defZ += rt.defVz * physDt;
                rt.defVy -= 6.8 * physDt;
                if (rt.defY <= 0) {
                  rt.defY = 0;
                  rt.defVy = 0;
                  rt.defVx *= Math.pow(0.06, physDt);
                  rt.defVz *= Math.pow(0.06, physDt);
                }
                rt.defX = Math.max(-2.15, Math.min(2.15, rt.defX));
                defenderVrm.scene.position.set(rt.defX, rt.defY, rt.defZ);
                if (isP1) p2AllowLift = true;
                else p1AllowLift = true;
                defenderAnim.setExpression({ sad: 1, blink: sinceHit > 0.45 ? 1 : 0, oh: sinceHit < 0.45 ? 1 : 0 });

                if (flashRef.current && sinceHit < 0.22) {
                  flashRef.current.style.opacity = String(0.92 * (1 - sinceHit / 0.22));
                }
                if (sinceHit < 0.9) {
                  shockGroup.position.copy(lastContactCheek);
                  shockGroup.scale.setScalar(0.55 + easeOutCubic(sinceHit / 0.85) * 2.1);
                  shockGroup.rotation.z = sinceHit * 6;
                  shockGroup.visible = true;
                  for (const s of sparks) {
                    s.mesh.visible = true;
                    const dist = 0.1 + sinceHit * s.speed * 2.1;
                    s.mesh.position.set(
                      lastContactCheek.x + Math.cos(s.angle) * dist,
                      lastContactCheek.y + Math.sin(s.angle) * dist,
                      lastContactCheek.z + 0.08
                    );
                    s.mesh.rotation.z = s.angle - Math.PI / 2;
                    s.mesh.scale.setScalar(Math.max(0.05, 1.2 - sinceHit * 1.4));
                  }
                }

                // 360° Tekken Rage-Art Camera Orbit!
                const orbitAngle = easeOutCubic(Math.min(1, sinceHit / 2.1)) * Math.PI * 1.3 * sign;
                const orbitR = Math.min(3.3, baseZ * 0.85);
                targetCamPos.set(
                  Math.sin(orbitAngle) * orbitR * 0.72 + rt.defX * 0.25,
                  baseY + 0.16,
                  Math.cos(orbitAngle) * orbitR * 0.85 + 1.35
                );
                targetCamLook.set(rt.defX * 0.45, 1.05 + rt.defY * 0.35, 0);
                camLambda = 10;
                if (sinceHit < 0.45) {
                  const amp = 0.1 * (1 - sinceHit / 0.45);
                  camShakeX = Math.sin(t * 74) * amp;
                  camShakeY = Math.cos(t * 62) * amp;
                }
              }
            }
            // --- FINISHER 2: 100-PALM METEOR RUSH (flurry) — 5-Hit Direct Face-Contact Barrage! ---
            else if (ultId === 'flurry') {
              const barrageDur = 1.3;
              if (kt < barrageDur) {
                const hitSlot = Math.floor(kt / 0.24);
                const localP = (kt % 0.24) / 0.24;
                const isRightHit = hitSlot % 2 === 0;
                if (stageDimRef.current) stageDimRef.current.style.opacity = '0.42';
                if (speedLinesRef.current) speedLinesRef.current.style.opacity = '0.85';

                if (hitSlot + 1 > rt.flurryHitsFired && localP > 0.56) {
                  rt.flurryHitsFired = hitSlot + 1;
                  audioEngine.smack();
                  triggerFreshCheekFlash();
                  voiceEngine.playGrunt(isRightHit ? 'kiai' : 'hurt', isRightHit ? attackerSkin : defenderSkin);
                  defenderAnim.play('Hit_Head', { loop: false, fadeIn: 0.04, timeScale: 1.55, forceRestart: true });
                  attackerAnim.addHairWindImpulse(2.6 * sign * (isRightHit ? 1 : -1), 0.6, 0.5);
                  defenderAnim.addHairWindImpulse(3.0 * sign, 0.8, isRightHit ? 1.4 : -1.4);
                }

                attackerVrm.scene.position.set(strikeStandX, 0, 0);
                defenderVrm.scene.position.set(defenderBaseX, 0, 0);
                setAttackerPost((v) =>
                  applyContactSlapIK(v, isRightHit ? 'flurry_r' : 'flurry_l', liveCheek, localP, 1.0)
                );
                attackerAnim.setExpression({ angry: 1, aa: 0.75 });
                defenderAnim.setExpression({ surprised: 1, oh: 0.8 });
                if (isP1) p2Dizzy = true;
                else p1Dizzy = true;

                if (localP > 0.52 && localP < 0.88) {
                  shockGroup.position.copy(liveCheek);
                  shockGroup.scale.setScalar(0.35 + localP * 0.5);
                  shockGroup.visible = true;
                }

                const cutSide = isRightHit ? -0.15 : 0.65;
                targetCamPos.set(cutSide * sign, 1.36 + (hitSlot % 2) * 0.08, 2.05);
                targetCamLook.set(0.38 * sign, 1.3, 0);
                camLambda = 18;
                camShakeX = Math.sin(t * 95) * 0.045;
                camShakeY = Math.cos(t * 88) * 0.04;
              } else {
                const sinceHit = kt - barrageDur;
                if (!rt.impactFired) {
                  rt.impactFired = true;
                  lastContactCheek.copy(liveCheek);
                  setUltCutIn(null);
                  ev.onImpact?.();
                  triggerFreshCheekFlash();
                  const line = voiceEngine.speakReaction(defenderSkin, 'ko');
                  setReactionBubble({ text: line, side: isP1 ? 'right' : 'left', mood: 'ko' });
                  setBanner({
                    title: ULT_TITLES.flurry.title,
                    sub: `5-HIT BARRAGE • ${ev.word} (-${ev.damage} HP)`,
                    color: ULT_TITLES.flurry.color,
                    stroke: ULT_TITLES.flurry.stroke,
                    visible: true,
                  });
                  defenderAnim.play('Death01', { loop: false, fadeIn: 0.06, timeScale: 0.9, clampWhenFinished: true });
                  rt.defVx = 2.2 * sign;
                  rt.defVy = 1.9;
                  rt.defVz = -0.2;
                }
                const followW = Math.max(0, 1 - sinceHit / 0.55);
                setAttackerPost((v) => applyContactSlapIK(v, 'forehand', lastContactCheek, 0.9, followW));
                rt.defX += rt.defVx * dt;
                rt.defY += rt.defVy * dt;
                rt.defZ += rt.defVz * dt;
                rt.defVy -= 7.2 * dt;
                if (rt.defY <= 0) {
                  rt.defY = 0;
                  rt.defVy = 0;
                  rt.defVx *= Math.pow(0.06, dt);
                }
                rt.defX = Math.max(-2.15, Math.min(2.15, rt.defX));
                defenderVrm.scene.position.set(rt.defX, rt.defY, rt.defZ);
                if (isP1) p2AllowLift = true;
                else p1AllowLift = true;
                if (flashRef.current && sinceHit < 0.2) {
                  flashRef.current.style.opacity = String(0.88 * (1 - sinceHit / 0.2));
                }
                targetCamPos.set(rt.defX * 0.25, baseY, baseZ * 0.92);
                targetCamLook.set(rt.defX * 0.35, 1.0, 0);
              }
            }
            // --- FINISHER 3: CRIMSON DIMENSION CUT (eraser) ---
            else if (ultId === 'eraser') {
              const blitzAt = 0.68;
              const detonateAt = 1.42;
              if (kt < blitzAt) {
                const p01 = kt / blitzAt;
                if (stageDimRef.current) stageDimRef.current.style.opacity = String(0.7 * easeOutCubic(p01));
                attackerVrm.scene.position.set(strikeStandX, 0, 0);
                defenderVrm.scene.position.set(defenderBaseX, 0, 0);
                setAttackerPost((v) => applyContactSlapIK(v, 'backhand', liveCheek, p01 * 0.5, 1.0));
                attackerAnim.setExpression({ angry: 1 });
                defenderAnim.setExpression({ surprised: 0.95 });
                targetCamPos.set(0.18 * sign, 1.32, 2.2);
                targetCamLook.set(0.36 * sign, 1.24, 0);
                camLambda = 12;
              } else if (kt < detonateAt) {
                const e = kt - blitzAt;
                if (!rt.whooshFired) {
                  rt.whooshFired = true;
                  audioEngine.whoosh();
                  audioEngine.heavySmack();
                  attackerAnim.addHairWindImpulse(-4.8 * sign, 1.2, 0.8);
                  defenderAnim.addHairWindImpulse(4.2 * sign, 1.0, 0.4);
                }
                if (stageDimRef.current) stageDimRef.current.style.opacity = '0.76';
                if (speedLinesRef.current) speedLinesRef.current.style.opacity = '0.9';
                attackerVrm.scene.position.set(lerpNum(strikeStandX, 1.25 * sign, easeOutCubic(Math.min(1, e / 0.18))), 0, -0.1);
                setAttackerPost((v) => applyContactSlapIK(v, 'backhand', liveCheek, 0.92, 1.0));
                defenderVrm.scene.position.set(defenderBaseX, 0, 0);
                defenderAnim.setExpression({ surprised: 1, oh: 1 });
                if (isP1) p2Sweating = true;
                else p1Sweating = true;

                dimensionSlashes.visible = true;
                dimensionSlashes.position.set(defenderBaseX, 1.28, 0.16);
                dimensionSlashes.scale.set(easeOutCubic(Math.min(1, e / 0.24)), 1, 1);

                targetCamPos.set(0.32 * sign, 1.28, 2.55);
                targetCamLook.set(0.55 * sign, 1.22, 0);
                camLambda = 14;
              } else {
                const sinceHit = kt - detonateAt;
                if (!rt.impactFired) {
                  rt.impactFired = true;
                  setUltCutIn(null);
                  ev.onImpact?.();
                  triggerFreshCheekFlash();
                  const line = voiceEngine.speakReaction(defenderSkin, 'ko');
                  setReactionBubble({ text: line, side: isP1 ? 'right' : 'left', mood: 'ko' });
                  setBanner({
                    title: ULT_TITLES.eraser.title,
                    sub: `${ev.word} • ${ev.power} PWR (-${ev.damage} HP)`,
                    color: ULT_TITLES.eraser.color,
                    stroke: ULT_TITLES.eraser.stroke,
                    visible: true,
                  });
                  defenderAnim.play('Death01', { loop: false, fadeIn: 0.06, timeScale: 0.85, clampWhenFinished: true });
                  rt.defVx = 1.45 * sign;
                  rt.defVy = 1.6;
                  rt.defVz = -0.2;
                }
                if (flashRef.current && sinceHit < 0.24) {
                  flashRef.current.style.opacity = String(0.92 * (1 - sinceHit / 0.24));
                }
                if (sinceHit < 0.38) {
                  dimensionSlashes.visible = true;
                  dimensionSlashes.position.set(defenderBaseX, 1.28, 0.16);
                  dimensionSlashes.scale.setScalar(1 + sinceHit * 2.4);
                }
                attackerVrm.scene.position.set(damp(attackerVrm.scene.position.x, -0.58 * sign, 4, dt), 0, 0);
                rt.defX += rt.defVx * dt;
                rt.defY += rt.defVy * dt;
                rt.defZ += rt.defVz * dt;
                rt.defVy -= 6.8 * dt;
                if (rt.defY <= 0) {
                  rt.defY = 0;
                  rt.defVy = 0;
                  rt.defVx *= Math.pow(0.06, dt);
                }
                rt.defX = Math.max(-2.15, Math.min(2.15, rt.defX));
                defenderVrm.scene.position.set(rt.defX, rt.defY, rt.defZ);
                if (isP1) p2AllowLift = true;
                else p1AllowLift = true;
                targetCamPos.set(0, baseY, baseZ);
                targetCamLook.set(rt.defX * 0.35, 1.0, 0);
                if (sinceHit < 0.4) {
                  camShakeX = Math.sin(t * 78) * 0.095 * (1 - sinceHit / 0.4);
                  camShakeY = Math.cos(t * 68) * 0.085 * (1 - sinceHit / 0.4);
                }
              }
            }
            // --- FINISHER 4: SKYBREAKER IMPACT (meteor) — Rising Face-Contact Slap + Sky Launch! ---
            else {
              const launchAt = 0.72;
              if (kt < launchAt) {
                const p01 = kt / launchAt;
                if (stageDimRef.current) stageDimRef.current.style.opacity = String(0.52 * easeOutCubic(p01));
                if (kt > 0.48 && !rt.whooshFired) {
                  rt.whooshFired = true;
                  audioEngine.whoosh();
                  attackerAnim.addHairWindImpulse(0, -3.2, 0.6);
                }
                attackerVrm.scene.position.set(strikeStandX, 0, 0);
                defenderVrm.scene.position.set(defenderBaseX, 0, 0);
                setAttackerPost((v) => applyContactSlapIK(v, 'rising', liveCheek, p01 * 0.66, 1.0));
                attackerAnim.setExpression({ angry: 1, aa: 0.7 });
                defenderAnim.setExpression({ surprised: 1, oh: 0.85 });
                targetCamPos.set(0.18 * sign, 0.78, 2.3);
                targetCamLook.set(0.4 * sign, 1.24, 0);
                camLambda = 11;
              } else {
                const sinceHit = kt - launchAt;
                if (!rt.impactFired) {
                  rt.impactFired = true;
                  lastContactCheek.copy(liveCheek);
                  setUltCutIn(null);
                  ev.onImpact?.();
                  triggerFreshCheekFlash();
                  const line = voiceEngine.speakReaction(defenderSkin, 'ko');
                  setReactionBubble({ text: line, side: isP1 ? 'right' : 'left', mood: 'ko' });
                  setBanner({
                    title: ULT_TITLES.meteor.title,
                    sub: `${ev.word} • ${ev.power} PWR (-${ev.damage} HP)`,
                    color: ULT_TITLES.meteor.color,
                    stroke: ULT_TITLES.meteor.stroke,
                    visible: true,
                  });
                  attackerAnim.play('Idle_Loop', { loop: true, fadeIn: 0.14 });
                  defenderAnim.play('Death01', { loop: false, fadeIn: 0.06, timeScale: 0.85, clampWhenFinished: true });
                  attackerAnim.addHairWindImpulse(1.5 * sign, 4.2, 0.6);
                  defenderAnim.addHairWindImpulse(2.0 * sign, -5.2, 0.4);
                  rt.defVx = 0.82 * sign;
                  rt.defVy = 5.4;
                  rt.defVz = -0.18;
                }
                const followW = Math.max(0, 1 - Math.max(0, sinceHit - 0.65) / 0.5);
                setAttackerPost((v) => applyContactSlapIK(v, 'rising', lastContactCheek, Math.min(1, 0.66 + sinceHit * 0.55), followW));

                const prevY = rt.defY;
                rt.defX += rt.defVx * dt;
                rt.defY += rt.defVy * dt;
                rt.defZ += rt.defVz * dt;
                rt.defVy -= 8.6 * dt;
                if (rt.defY <= 0) {
                  if (prevY > 0.15 && !rt.slamFired) {
                    rt.slamFired = true;
                    audioEngine.heavySmack();
                    defenderAnim.addHairWindImpulse(0, 5.0, 0.8);
                  }
                  rt.defY = 0;
                  rt.defVy = 0;
                  rt.defVx *= Math.pow(0.05, dt);
                }
                rt.defX = Math.max(-2.15, Math.min(2.15, rt.defX));
                defenderVrm.scene.position.set(rt.defX, rt.defY, rt.defZ);
                if (isP1) p2AllowLift = true;
                else p1AllowLift = true;

                if (rt.slamFired) {
                  const slamAge = Math.max(0, sinceHit - 1.2);
                  if (slamAge < 0.72) {
                    floorShockRing.visible = true;
                    floorShockRing.position.set(rt.defX, 0.04, rt.defZ);
                    floorShockRing.scale.setScalar(0.6 + easeOutCubic(slamAge / 0.68) * 3.1);
                    (floorShockRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - slamAge / 0.68);
                    camShakeX = Math.sin(t * 74) * 0.11 * (1 - slamAge / 0.72);
                    camShakeY = Math.cos(t * 68) * 0.11 * (1 - slamAge / 0.72);
                  }
                }
                if (flashRef.current && sinceHit < 0.2) {
                  flashRef.current.style.opacity = String(0.9 * (1 - sinceHit / 0.2));
                }
                targetCamPos.set(0.24 * sign, 1.05 + rt.defY * 0.24, baseZ * 0.94);
                targetCamLook.set(rt.defX * 0.55, 1.15 + rt.defY * 0.74, 0);
                camLambda = 11;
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
          // STAGE 3B (1.46s -> 2.04s): TRUE FACE-CONTACT OPEN-PALM SLAP!
          // =========================================================
          else if (t < 2.04) {
            targetPodiumY = -1.18;
            const e = t - 1.46;
            const p01 = Math.min(1, e / 0.58);
            if (rt.stage < 3) {
              rt.stage = 3;
              if (isHeavy && !rt.chargeFired) {
                rt.chargeFired = true;
                audioEngine.ultCharge();
              }
              voiceEngine.speakSlap(attackerSkin, isHeavy);
              attackerAnim.play('Idle_Loop', { loop: true, fadeIn: 0.12 });
              attackerAnim.addHairWindImpulse(-1.8 * sign, 0.5, 0.4);
            }
            if (e > 0.34 && !rt.whooshFired) {
              rt.whooshFired = true;
              audioEngine.whoosh();
              attackerAnim.addHairWindImpulse(3.2 * sign, 0.7, 0.7);
            }

            attackerVrm.scene.position.set(strikeStandX, 0, 0);
            defenderVrm.scene.position.set(defenderBaseX, 0, 0);

            // 360° Spinning Tornado Slap spins cleanly on planted feet before driving palm onto cheek!
            if (rt.style === 'tornado') {
              const spinP = easeInOutCubic(Math.min(1, p01 / 0.85));
              const baseYRot = isP1 ? baseYaw1 : baseYaw2;
              setAttackerDirectYaw(baseYRot + spinP * Math.PI * 2 * sign);
              if (isP1) p1Wind = 3.0;
              else p2Wind = 3.0;
            }

            const liveCheek = getDefenderCheekWorldPos(defenderVrm, defCamSide);
            // Sweeps smoothly onto liveCheek reaching exact palm-on-face contact (0.66) at t = 2.04s!
            setAttackerPost((v) => applyContactSlapIK(v, rt.style, liveCheek, p01 * 0.66, 1.0));
            attackerAnim.setExpression({ angry: 1.0, aa: isHeavy ? 0.65 : 0.35 });
            defenderAnim.setExpression({ surprised: 0.95, oh: isHeavy ? 0.7 : 0.3 });

            if (p01 > 0.52 && rt.style !== 'flick') {
              const arcP = (p01 - 0.52) / 0.48;
              slapArc.visible = true;
              slapArc.position.copy(liveCheek).add(new THREE.Vector3(-0.18 * sign, -0.04, 0.12));
              slapArc.rotation.set(Math.PI * 0.48, 0, (rt.style === 'backhand' ? -1 : 1) * arcP * 2.2 * sign);
              slapArc.scale.setScalar(0.75 + arcP * 0.4);
              (slapArc.material as THREE.MeshBasicMaterial).opacity = Math.sin(arcP * Math.PI) * 0.82;
            }

            if (ev.tier === 'RARE' || isHeavy) {
              const rHand = attackerVrm.humanoid.getRawBoneNode('rightHand');
              if (rHand) {
                const hp = new THREE.Vector3();
                rHand.getWorldPosition(hp);
                chargeGroup.position.copy(hp);
                chargeGroup.scale.setScalar((isHeavy ? 1.0 : 0.65) * (0.78 + Math.sin(t * 28) * 0.16));
                handHalo1.rotation.set(t * 6, t * 8, 0);
                handHalo2.rotation.set(-t * 5, t * 7, t * 3);
                chargeGroup.visible = true;
              }
            }

            if (isHeavy && e > 0.32 && speedLinesRef.current) {
              speedLinesRef.current.style.opacity = String(easeOutCubic((e - 0.32) / 0.24) * 0.75);
            }

            // Close fighting angle centered right on the palm-to-cheek contact zone!
            targetCamPos.set(0.36 * sign, baseY + 0.06, Math.min(2.65, baseZ * 0.68));
            targetCamLook.set(0.42 * sign, lookY + 0.22, 0);
            camLambda = 11;
          }
          // =========================================================
          // STAGE 4B (2.04s -> end): EXACT CONTACT HIT-STOP + 6 REACTIONS!
          // =========================================================
          else {
            targetPodiumY = -1.18;
            const sinceHit = t - 2.04;
            const reactDur = Math.max(1.0, rt.duration - 2.04);
            const reactPhase = Math.min(1, sinceHit / reactDur);
            const inContactHold = sinceHit < 0.09; // 90ms anime hit-stop so player CLEARLY SEES palm touching cheek!

            if (!rt.impactFired) {
              rt.impactFired = true;
              lastContactCheek.copy(getDefenderCheekWorldPos(defenderVrm, defCamSide));
              ev.onImpact?.();
              triggerFreshCheekFlash();
              const styleMeta = TIER_CALLOUT[ev.tier];
              setBanner({
                title: styleMeta.title,
                sub: `${styleMeta.styleLabel} • ${ev.word} (-${ev.damage} HP)`,
                color: styleMeta.color,
                stroke: styleMeta.stroke,
                visible: true,
              });

              const spokenLine = voiceEngine.speakReaction(defenderSkin, rt.reaction);
              setReactionBubble({
                text: spokenLine,
                side: isP1 ? 'right' : 'left',
                mood: rt.reaction,
              });

              attackerAnim.addHairWindImpulse(2.6 * sign, 0.6, 0.5);
              defenderAnim.addHairWindImpulse((isHeavy ? 4.4 : 2.5) * sign, 1.1, 0.6);

              if (rt.reaction === 'brush' || rt.reaction === 'taunt') {
                defenderAnim.play('Idle_Loop', { loop: true, fadeIn: 0.12 });
                rt.defVx = 0.22 * sign;
              } else if (rt.reaction === 'stung') {
                defenderAnim.play('Hit_Head', { loop: false, fadeIn: 0.07, timeScale: 1.1 });
                rt.defVx = 0.58 * sign;
              } else if (rt.reaction === 'dizzy') {
                defenderAnim.play('Hit_Head', { loop: false, fadeIn: 0.06, timeScale: 0.92 });
                rt.defVx = 0.95 * sign;
              } else {
                defenderAnim.play('Hit_Head', { loop: false, fadeIn: 0.06, timeScale: 0.82 });
                rt.defVx = 1.38 * sign;
                rt.defVy = 0.68;
              }
            }

            if (inContactHold) {
              p1TimeMul = 0.12;
              p2TimeMul = 0.12;
            }

            // Attacker holds palm right on cheek during 90ms hit-stop, then follows through cleanly!
            const attFollowW = Math.max(0, 1 - Math.max(0, sinceHit - 0.42) / 0.42);
            const followPhase = inContactHold ? 0.66 : Math.min(1, 0.66 + (sinceHit - 0.09) * 0.72);
            if (attFollowW > 0.01) {
              setAttackerPost((v) => applyContactSlapIK(v, rt.style, lastContactCheek, followPhase, attFollowW));
            }

            // Attacker smoothly steps back after follow-through
            const walkBack = sinceHit > 0.85 ? easeInOutCubic((sinceHit - 0.85) / 0.65) : 0;
            attackerVrm.scene.position.set(lerpNum(strikeStandX, -0.58 * sign, walkBack), 0, 0);

            // Defender physics recoil + floor friction
            const pDt = inContactHold ? 0 : dt;
            rt.defX += rt.defVx * pDt;
            rt.defY += rt.defVy * pDt;
            rt.defZ += rt.defVz * pDt;
            if (rt.defY > 0 || rt.defVy !== 0) {
              rt.defVy -= 6.5 * pDt;
              if (rt.defY <= 0) {
                rt.defY = 0;
                rt.defVy = 0;
              }
            }
            rt.defVx *= Math.pow(0.06, pDt);
            rt.defX = Math.max(-1.85, Math.min(1.85, rt.defX));
            const settleBack = sinceHit > 1.1 ? easeInOutCubic((sinceHit - 1.1) / 0.55) : 0;
            const curDefX = lerpNum(rt.defX, defenderBaseX, settleBack);
            defenderVrm.scene.position.set(curDefX, rt.defY, rt.defZ);

            if (rt.defY > 0.01) {
              if (isP1) p2AllowLift = true;
              else p1AllowLift = true;
            }

            if (rt.reaction === 'dizzy') {
              const defSpinP = easeOutCubic(Math.min(1, Math.max(0, sinceHit - 0.08) / 0.72));
              const defBaseY = isP1 ? baseYaw2 : baseYaw1;
              setDefenderDirectYaw(defBaseY + defSpinP * Math.PI * 2 * sign);
              if (isP1) p2Dizzy = true;
              else p1Dizzy = true;
            }
            if (rt.reaction === 'stagger') {
              if (isP1) p2Sweating = true;
              else p1Sweating = true;
            }

            // Realistic IK Enemy Reaction (cheek-hold, taunt, brush, dizzy!)
            const reactWeight =
              sinceHit < reactDur - 0.28
                ? Math.min(1, Math.max(0, sinceHit - 0.06) / 0.14)
                : Math.max(0, (reactDur - sinceHit) / 0.28);
            if (reactWeight > 0.01) {
              setDefenderPost((v) => applyReactionIK(v, rt.reaction, defCamSide, reactPhase, reactWeight));
            }

            if (rt.reaction === 'brush') {
              defenderAnim.setExpression({ happy: 0.72, relaxed: 0.55 });
            } else if (rt.reaction === 'taunt') {
              defenderAnim.setExpression({ angry: 0.75, happy: 0.45 });
            } else if (rt.reaction === 'stung') {
              defenderAnim.setExpression({ sad: 0.68, angry: 0.45, blink: sinceHit < 0.35 ? 0.9 : 0 });
            } else if (rt.reaction === 'dizzy') {
              defenderAnim.setExpression({ surprised: 0.85, oh: 0.6 });
            } else {
              defenderAnim.setExpression({ sad: 0.88, surprised: 0.5, oh: sinceHit < 0.45 ? 0.75 : 0.25 });
            }
            attackerAnim.setExpression({ happy: 0.55, angry: 0.25 });

            if (sinceHit > 0.95 && defenderAnim.activeClip !== 'Idle_Loop') {
              defenderAnim.play('Idle_Loop', { loop: true, fadeIn: 0.32 });
            }

            // Subtle crisp flash + shockwave right at cheek contact point!
            if (flashRef.current && sinceHit < 0.14) {
              flashRef.current.style.opacity = String((isHeavy ? 0.68 : 0.32) * (1 - sinceHit / 0.14));
            }
            if (sinceHit < 0.68) {
              const sc = 0.38 + easeOutCubic(sinceHit / 0.62) * (isHeavy ? 1.4 : 0.75);
              shockGroup.position.copy(lastContactCheek);
              shockGroup.scale.setScalar(sc);
              shockGroup.rotation.z = sinceHit * 5;
              shockGroup.visible = true;

              for (const s of sparks) {
                s.mesh.visible = true;
                const dist = 0.08 + sinceHit * s.speed * (isHeavy ? 1.65 : 1.0);
                s.mesh.position.set(
                  lastContactCheek.x + Math.cos(s.angle) * dist,
                  lastContactCheek.y + Math.sin(s.angle) * dist,
                  lastContactCheek.z + 0.06
                );
                s.mesh.rotation.z = s.angle - Math.PI / 2;
                s.mesh.scale.setScalar(Math.max(0.05, 0.95 - sinceHit * 1.4));
              }
            }
            if (sinceHit < 0.88 && rt.reaction !== 'brush') {
              const fade = Math.max(0, 1 - sinceHit / 0.85);
              for (const p of chalkPuffs) {
                p.mesh.visible = true;
                p.mesh.position.set(
                  lastContactCheek.x + p.vx * sinceHit * (isHeavy ? 1.3 : 0.85) * sign,
                  lastContactCheek.y + p.vy * sinceHit * 0.9,
                  lastContactCheek.z + p.vz * sinceHit
                );
                p.mesh.scale.setScalar(p.scale0 * (0.65 + sinceHit * 2.1));
                p.mat.opacity = 0.65 * fade;
              }
            }

            // Reaction camera cleanly framing the slapped defender!
            targetCamPos.set(0.45 * sign, baseY + 0.06, Math.min(2.8, baseZ * 0.74));
            targetCamLook.set(curDefX * 0.78, lookY + 0.2, 0);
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

      // Smoothly retract/raise the hydraulic center podium!
      podiumY = damp(podiumY, targetPodiumY, 9.5, dt);
      podium.position.y = podiumY;
      podium.visible = podiumY > -1.1;
      (hatchRing.material as THREE.MeshBasicMaterial).opacity = podiumY < -0.1 ? 0.95 : 0.35;

      // Smooth character Y-rotations
      p1Yaw = directYaw1 !== null ? directYaw1 : dampAngle(p1Yaw, targetYaw1, 10, dt);
      p2Yaw = directYaw2 !== null ? directYaw2 : dampAngle(p2Yaw, targetYaw2, 10, dt);
      p1Vrm.scene.rotation.set(0, p1Yaw, 0);
      p2Vrm.scene.rotation.set(0, p2Yaw, 0);

      // Update animators (mocap + 2-Bone Arm IK + Genshin hair/cloth physics + foot grounding!)
      p1Anim.update(dt * p1TimeMul, {
        ground: true,
        allowLift: p1AllowLift,
        floorY: 0,
        ambientWind: p1Wind,
        postMixerPose: p1PostPose,
      });
      p2Anim.update(dt * p2TimeMul, {
        ground: true,
        allowLift: p2AllowLift,
        floorY: 0,
        ambientWind: p2Wind,
        postMixerPose: p2PostPose,
      });

      const maxHpSafe = Math.max(1, stateRef.current.maxHp);
      p1DamageRig?.update(dt, {
        hpRatio: stateRef.current.p1Hp / maxHpSafe,
        freshSlapFlash: p1FreshFlash,
        dizzy: p1Dizzy,
        sweating: p1Sweating,
      });
      p2DamageRig?.update(dt, {
        hpRatio: stateRef.current.p2Hp / maxHpSafe,
        freshSlapFlash: p2FreshFlash,
        dizzy: p2Dizzy,
        sweating: p2Sweating,
      });

      p1Shadow.position.x = p1Vrm.scene.position.x;
      p1Shadow.position.z = p1Vrm.scene.position.z;
      p1Shadow.scale.setScalar(Math.max(0.35, 1 - p1Vrm.scene.position.y * 0.28));

      p2Shadow.position.x = p2Vrm.scene.position.x;
      p2Shadow.position.z = p2Vrm.scene.position.z;
      p2Shadow.scale.setScalar(Math.max(0.35, 1 - p2Vrm.scene.position.y * 0.28));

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

      outerRing.rotation.z = idleClock * 0.25;
      innerRing.rotation.z = -idleClock * 0.45;
      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      voiceEngine.stop();
      p1DamageRig?.dispose();
      p2DamageRig?.dispose();
      if (p1Anim) {
        const v = p1Anim.vrm;
        p1Anim.dispose();
        disposeVrm(v);
      }
      if (p2Anim) {
        const v = p2Anim.vrm;
        p2Anim.dispose();
        disposeVrm(v);
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [
    p1Fighter.id,
    p1Fighter.vrmUrl,
    p1Fighter.personality,
    p1Fighter.rimHex,
    p1Fighter.auraHex,
    p1Fighter.variantTint,
    p2Fighter.id,
    p2Fighter.vrmUrl,
    p2Fighter.personality,
    p2Fighter.rimHex,
    p2Fighter.auraHex,
    p2Fighter.variantTint,
  ]);

  return (
    <div className="absolute inset-0 overflow-hidden select-none">
      <img
        src={STAGE_BG_URL}
        alt="Tournament Arena"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
      />
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#060913]/85 via-[#060913]/35 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#060913]/92 via-[#060913]/50 to-transparent pointer-events-none" />

      <div
        ref={stageDimRef}
        className="absolute inset-0 bg-[#050814] opacity-0 pointer-events-none transition-opacity duration-100"
      />

      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div
        ref={speedLinesRef}
        className="absolute inset-0 opacity-0 pointer-events-none transition-opacity duration-75"
        style={{
          background:
            'repeating-conic-gradient(from 0deg at 50% 45%, rgba(255,229,59,0.42) 0deg 2deg, transparent 2deg 9deg)',
          maskImage: 'radial-gradient(circle at 50% 45%, transparent 22%, black 66%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 45%, transparent 22%, black 66%)',
        }}
      />

      <div ref={flashRef} className="absolute inset-0 bg-white opacity-0 pointer-events-none" />

      {/* TEKKEN SPECIAL K.O. FINISHER CUT-IN OVERLAY */}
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

      {/* ANIME ENEMY SLAP REACTION SPEECH BUBBLE */}
      {reactionBubble && (
        <div
          className={`absolute top-[162px] z-25 pointer-events-none slam-in ${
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

      {/* PRE-SLAP HAND PREP BADGE */}
      {prepBadge && (
        <div className="absolute top-20 inset-x-0 z-20 flex justify-center pointer-events-none slam-in">
          <div className="broadcast-plate chamfer-sm px-4 py-1 border-white/60">
            <span className="font-display italic text-xs tracking-[0.22em] text-white uppercase">
              {prepBadge}
            </span>
          </div>
        </div>
      )}

      {/* CINEMATIC 3D FIGHTER INTRO LOWER-THIRD NAMEPLATES + SKIP */}
      {introBeat !== 'none' && (
        <div className="absolute inset-x-0 bottom-8 z-30 px-4 flex flex-col items-center gap-3 pointer-events-none">
          {introBeat === 'p1' && (
            <div className="slam-in w-full max-w-xs broadcast-plate-gold chamfer-md px-4 py-2.5 flex items-center gap-3">
              <img
                src={p1Fighter.portraitUrl}
                alt={p1Fighter.name}
                className="w-12 h-12 chamfer-sm object-cover border-2 border-cyan-400 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-[10px] font-bold tracking-[0.26em] text-cyan-300 uppercase">
                  CHALLENGER // P1
                </div>
                <div className="font-display italic text-2xl text-white leading-tight truncate">
                  {p1Fighter.name}
                </div>
                <div className="text-xs font-semibold text-amber-300 mt-0.5 truncate">
                  {p1Fighter.title}
                </div>
              </div>
            </div>
          )}

          {introBeat === 'p2' && (
            <div className="slam-in w-full max-w-xs broadcast-plate chamfer-md px-4 py-2.5 border-rose-500 flex items-center justify-end gap-3 text-right">
              <div className="min-w-0">
                <div className="text-[10px] font-bold tracking-[0.26em] text-rose-400 uppercase">
                  DEFENDING RIVAL // P2
                </div>
                <div className="font-display italic text-2xl text-white leading-tight truncate">
                  {p2Name}
                </div>
                <div className="text-xs font-semibold text-slate-300 mt-0.5 truncate">
                  {p2Fighter.title}
                </div>
              </div>
              <img
                src={p2Fighter.portraitUrl}
                alt={p2Name}
                className="w-12 h-12 chamfer-sm object-cover border-2 border-rose-400 shrink-0"
              />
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

      {/* SLAP IMPACT CALLOUT BANNER */}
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
