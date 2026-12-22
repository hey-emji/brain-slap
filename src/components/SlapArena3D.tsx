import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { FighterPersonality, FighterSkin, UltimateId } from '../data/fighters';
import type { RarityTier } from '../engine/answerValidator';
import { audioEngine } from '../engine/audioEngine';
import { STAGE_BG_URL } from '../engine/spriteLoader';
import { VrmAnimator } from '../engine/VrmAnimator';
import {
  applyOpenHandSlapOverlay,
  applyOpenPalmHand,
  applyReactionOverlay,
  createDimensionSlashes,
  createSlapArcMesh,
  damp,
  dampAngle,
  dampVec3,
  FighterDamageRig,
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
  type GameClipName,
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
  reaction: ReactionType;
  ultId: UltimateId;
  elapsed: number;
  stage: number;
  chalkDipFired: boolean;
  chalkClapFired: boolean;
  chargeFired: boolean;
  whooshFired: boolean;
  impactFired: boolean;
  flurryHitsFired: number;
  slamFired: boolean;
  completed: boolean;
  duration: number;
  // Real physics knockback body state for defender (velocity + gravity + floor bounce!)
  defX: number;
  defY: number;
  defZ: number;
  defVx: number;
  defVy: number;
  defVz: number;
  freshSlapFlash: number;
  attackerSpinAngle: number;
  defenderSpinAngle: number;
}

interface IntroRuntime {
  elapsed: number;
  p1SlamFired: boolean;
  p2SlamFired: boolean;
  gongFired: boolean;
  completed: boolean;
}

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

function getArenaIdleClip(p: FighterPersonality): GameClipName {
  if (p === 'ryo') return 'Sword_Idle';
  if (p === 'kira') return 'Idle_Talking_Loop';
  return 'Spell_Simple_Idle_Loop';
}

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
  const [chalkBadge, setChalkBadge] = useState<string>('');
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
      setChalkBadge('');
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
    const reaction = pickEnemyReaction(activeSlap.tier, activeSlap.isKO, defRatio, activeSlap.id);
    const isHeavy = activeSlap.tier === 'MYTHIC' || activeSlap.tier === 'EPIC' || activeSlap.isKO;
    const duration =
      activeSlap.attacker === 'clash'
        ? 2.0
        : activeSlap.isKO
        ? 4.45
        : isHeavy
        ? 3.75
        : 2.85;

    animRef.current = {
      event: activeSlap,
      style,
      reaction,
      ultId,
      elapsed: 0,
      stage: 0,
      chalkDipFired: false,
      chalkClapFired: false,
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
      freshSlapFlash: 0,
      attackerSpinAngle: 0,
      defenderSpinAngle: 0,
    };
  }, [activeSlap]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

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

    // Balanced cel-shaded anime arena lighting (warm front key + back-only rim lights so faces never tint!)
    scene.add(new THREE.HemisphereLight(0xfffaf5, 0x334155, 0.88));

    const keyLight = new THREE.DirectionalLight(0xfff8f0, 1.12);
    keyLight.position.set(1.5, 4.2, 3.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const rimLeft = new THREE.DirectionalLight(p1Fighter.rimHex, 0.95);
    rimLeft.position.set(-3.4, 2.5, -2.8);
    scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight(p2Fighter.rimHex, 0.95);
    rimRight.position.set(3.4, 2.5, -2.8);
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

    const p1Shadow = createContactShadow(0.42);
    const p2Shadow = createContactShadow(0.42);
    scene.add(p1Shadow, p2Shadow);

    // 3D VFX: Hand Charge Aura, Slap Wind Ribbon, Dimension Slashes, Shockwave Rings, Floor Slam Ring, Chalk, Sparks
    const chargeGroup = new THREE.Group();
    const handOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 16, 16),
      new THREE.MeshBasicMaterial({
        color: 0xffc400,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const handHalo1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.19, 0.018, 10, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff8800,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const handHalo2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.013, 10, 32),
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.82,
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

        p1Anim.play(p1IdleClip, { loop: true, fadeIn: 0 });
        p2Anim.play(p2IdleClip, { loop: true, fadeIn: 0 });
        v1.scene.position.set(-0.62, 0, 0);
        v2.scene.position.set(0.62, 0, 0);
        v1.scene.rotation.set(0, -Math.PI / 2 - 0.14, 0);
        v2.scene.rotation.set(0, Math.PI / 2 + 0.14, 0);
        p1Anim.update(0.016, { ground: true });
        p2Anim.update(0.016, { ground: true });
        callbacksRef.current.onModelsReady?.();
      })
      .catch((err) => {
        console.error('VRM / Animation library load failed:', err);
        callbacksRef.current.onModelsReady?.();
      });

    // Smooth Genshin-style damped camera & transform states (zero snapping between states!)
    const smoothCamPos = new THREE.Vector3(0, 1.24, 4.1);
    const smoothCamLook = new THREE.Vector3(0, 1.02, 0);
    let camInitialized = false;
    let p1Yaw = -Math.PI / 2 - 0.14;
    let p2Yaw = Math.PI / 2 + 0.14;
    let p1OverlayW = 0;
    let p2OverlayW = 0;
    let p1FreshFlash = 0;
    let p2FreshFlash = 0;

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
      let camLambda = 9.0;
      let camShakeX = 0;
      let camShakeY = 0;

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

      const baseYaw1 = -Math.PI / 2 - 0.14;
      const baseYaw2 = Math.PI / 2 + 0.14;
      let targetYaw1 = baseYaw1;
      let targetYaw2 = baseYaw2;
      let directYaw1: number | null = null;
      let directYaw2: number | null = null;

      let p1AllowLift = false;
      let p2AllowLift = false;
      let p1Ground = true;
      let p2Ground = true;
      let p1TimeMul = 1;
      let p2TimeMul = 1;
      let p1Wind = 1.05;
      let p2Wind = 1.05;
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
      // 1. CINEMATIC 3D FIGHTER INTRO (WITH VOICEOVERS!)
      // =====================================================
      if (intro && !intro.completed) {
        intro.elapsed += dt;
        const it = intro.elapsed;

        p1Vrm.scene.position.set(damp(p1Vrm.scene.position.x, -0.62, 10, dt), 0, damp(p1Vrm.scene.position.z, 0, 10, dt));
        p2Vrm.scene.position.set(damp(p2Vrm.scene.position.x, 0.62, 10, dt), 0, damp(p2Vrm.scene.position.z, 0, 10, dt));

        if (it < 1.35) {
          if (!intro.p1SlamFired) {
            intro.p1SlamFired = true;
            setIntroBeat('p1');
            audioEngine.introSlam(1.0);
            voiceEngine.speakIntro(p1Fighter);
            p1Anim.play('Idle_Talking_Loop', { loop: true, fadeIn: 0.24, timeScale: 1.08 });
            p1Anim.addHairWindImpulse(1.5, 0.4, 0.8);
            p2Anim.play(p2IdleClip, { loop: true, fadeIn: 0.24 });
          }
          const k = easeOutCubic(it / 0.55);
          targetYaw1 = -Math.PI + 0.22;
          p1Anim.setExpression({ angry: 0.35, happy: 0.45, blink: blink1 });
          p2Anim.setExpression({ angry: 0.38, blink: blink2 });

          targetCamPos.set(lerpNum(-0.98, -0.62, k), 1.32, lerpNum(2.25, 1.88, k));
          targetCamLook.set(-0.62, 1.22, 0);
          camLambda = 11;
        } else if (it < 2.7) {
          if (!intro.p2SlamFired) {
            intro.p2SlamFired = true;
            setIntroBeat('p2');
            audioEngine.introSlam(0.86);
            voiceEngine.speakIntro(p2Fighter);
            p1Anim.play(p1IdleClip, { loop: true, fadeIn: 0.3 });
            p2Anim.play('Idle_Talking_Loop', { loop: true, fadeIn: 0.24, timeScale: 1.12 });
            p2Anim.addHairWindImpulse(-1.5, 0.4, 0.8);
          }
          const k = easeOutCubic((it - 1.35) / 0.55);
          targetYaw2 = Math.PI - 0.22;
          p1Anim.setExpression({ angry: 0.42, blink: blink1 });
          p2Anim.setExpression({ angry: 0.48, happy: 0.38, blink: blink2 });

          targetCamPos.set(lerpNum(0.98, 0.62, k), 1.32, lerpNum(2.25, 1.88, k));
          targetCamLook.set(0.62, 1.22, 0);
          camLambda = 11;
        } else if (it < 3.35) {
          if (!intro.gongFired) {
            intro.gongFired = true;
            setIntroBeat('fight');
            audioEngine.roundGong();
            p1Anim.play(p1IdleClip, { loop: true, fadeIn: 0.3 });
            p2Anim.play(p2IdleClip, { loop: true, fadeIn: 0.3 });
            p1Anim.addHairWindImpulse(0.9, 0.5, 0);
            p2Anim.addHairWindImpulse(-0.9, 0.5, 0);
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
      // 2. GROUNDED CHARACTER PERSONALITY IDLES AT THE TABLE
      // =====================================================
      else if (!rt) {
        p1OverlayW = damp(p1OverlayW, 0, 10, dt);
        p2OverlayW = damp(p2OverlayW, 0, 10, dt);

        if (stateRef.current.p1KO) {
          p1Vrm.scene.position.x = damp(p1Vrm.scene.position.x, -1.35, 8, dt);
          p1Vrm.scene.position.z = damp(p1Vrm.scene.position.z, -0.18, 8, dt);
          p1AllowLift = true;
          if (p1Anim.activeClip !== 'Death01') {
            p1Anim.play('Death01', { loop: false, fadeIn: 0.18, clampWhenFinished: true });
          }
          p1Anim.setExpression({ sad: 1, blink: 1 });
        } else if (stateRef.current.p2KO) {
          p1Vrm.scene.position.set(damp(p1Vrm.scene.position.x, -0.62, 8, dt), 0, damp(p1Vrm.scene.position.z, 0, 8, dt));
          if (p1Anim.activeClip !== 'Dance_Loop') {
            p1Anim.play('Dance_Loop', { loop: true, fadeIn: 0.35 });
          }
          p1Anim.setExpression({ happy: 0.92, blink: blink1 });
        } else {
          p1Vrm.scene.position.set(damp(p1Vrm.scene.position.x, -0.62, 8, dt), 0, damp(p1Vrm.scene.position.z, 0, 8, dt));
          if (p1Anim.activeClip !== p1IdleClip) {
            p1Anim.play(p1IdleClip, { loop: true, fadeIn: 0.36 });
          }
          p1Anim.setExpression({ angry: 0.42, blink: blink1 });
          p1Sweating = stateRef.current.p1Hp > 0 && stateRef.current.p1Hp / Math.max(1, stateRef.current.maxHp) < 0.32;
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
          p2Vrm.scene.position.set(damp(p2Vrm.scene.position.x, 0.62, 8, dt), 0, damp(p2Vrm.scene.position.z, 0, 8, dt));
          if (p2Anim.activeClip !== 'Dance_Loop') {
            p2Anim.play('Dance_Loop', { loop: true, fadeIn: 0.35 });
          }
          p2Anim.setExpression({ happy: 0.92, blink: blink2 });
        } else {
          p2Vrm.scene.position.set(damp(p2Vrm.scene.position.x, 0.62, 8, dt), 0, damp(p2Vrm.scene.position.z, 0, 8, dt));
          if (p2Anim.activeClip !== p2IdleClip) {
            p2Anim.play(p2IdleClip, { loop: true, fadeIn: 0.36 });
          }
          p2Anim.setExpression({ angry: 0.42, blink: blink2 });
          p2Sweating = stateRef.current.p2Hp > 0 && stateRef.current.p2Hp / Math.max(1, stateRef.current.maxHp) < 0.32;
        }

        targetCamPos.x = Math.sin(idleClock * 0.55) * 0.11;
        camLambda = 6.5;
      }
      // =====================================================
      // 3. 5 OPEN-HAND SLAPS + 6 REACTIONS + 4 TEKKEN K.O.s
      // =====================================================
      else {
        rt.elapsed += dt;
        const t = rt.elapsed;
        const ev = rt.event;

        // ----- CLASH TIE (OPEN-PALM HIGH-FIVE, ZERO PUNCHING!) -----
        if (ev.attacker === 'clash') {
          p1Vrm.scene.position.set(damp(p1Vrm.scene.position.x, -0.52, 10, dt), 0, 0);
          p2Vrm.scene.position.set(damp(p2Vrm.scene.position.x, 0.52, 10, dt), 0, 0);
          if (rt.stage === 0) {
            rt.stage = 1;
            p1Anim.play('Sword_Idle', { loop: true, fadeIn: 0.16 });
            p2Anim.play('Sword_Idle', { loop: true, fadeIn: 0.16 });
            p1Anim.addHairWindImpulse(1.5, 0.5, 0);
            p2Anim.addHairWindImpulse(-1.5, 0.5, 0);
          }
          const phase = Math.min(1, t / 0.85);
          const w = t < 1.15 ? 1 : Math.max(0, 1 - (t - 1.15) / 0.35);
          p1PostPose = (v) => applyOpenHandSlapOverlay(v, 'forehand', phase, w);
          p2PostPose = (v) => applyOpenHandSlapOverlay(v, 'forehand', phase, w);

          if (t >= 0.52 && !rt.impactFired) {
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
          if (t >= 0.52 && t < 1.0) {
            const e = t - 0.52;
            shockGroup.position.set(0, 1.32, 0.12);
            shockGroup.scale.setScalar(0.5 + easeOutCubic(e / 0.45) * 1.1);
            shockGroup.visible = true;
          }
          if (t >= rt.duration && !rt.completed) {
            rt.completed = true;
            setBanner((b) => ({ ...b, visible: false }));
            ev.onComplete?.();
          }
        }
        // ----- FULL OPEN-HAND SLAP DUEL SEQUENCE -----
        else {
          const isP1 = ev.attacker === 'p1';
          const sign = isP1 ? 1 : -1;
          const attackerAnim = isP1 ? p1Anim : p2Anim;
          const defenderAnim = isP1 ? p2Anim : p1Anim;
          const attackerVrm = attackerAnim.vrm;
          const defenderVrm = defenderAnim.vrm;
          const attackerSkin = isP1 ? p1Fighter : p2Fighter;
          const defenderSkin = isP1 ? p2Fighter : p1Fighter;
          const attackerIdle = isP1 ? p1IdleClip : p2IdleClip;
          const defenderIdle = isP1 ? p2IdleClip : p1IdleClip;
          const isHeavy = ev.tier === 'MYTHIC' || ev.tier === 'EPIC' || ev.isKO;
          const isTekkenKO = ev.isKO;
          const ultId = rt.ultId;

          (handOrb.material as THREE.MeshBasicMaterial).color.setHex(attackerSkin.auraHex);
          (slapArc.material as THREE.MeshBasicMaterial).color.setHex(
            ev.tier === 'MYTHIC' || isTekkenKO ? 0xffe53b : ev.tier === 'EPIC' ? 0xff9d00 : 0x00e5ff
          );

          // Helper to assign post-pose cleanly to attacker or defender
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

          // --- STAGE 1 (0.00s -> 0.48s): CHALK BOWL DIP ---
          if (t < 0.48) {
            if (!rt.chalkDipFired) {
              rt.chalkDipFired = true;
              setChalkBadge('CHALKING UP...');
              audioEngine.chalkDip();
              voiceEngine.speakChalk(attackerSkin);
              attackerAnim.play('PickUp_Table', {
                loop: false,
                fadeIn: 0.2,
                timeScale: 1.55,
                clampWhenFinished: true,
              });
              attackerAnim.addHairWindImpulse(0.9 * sign, 0.3, 0.4);
              defenderAnim.play('Idle_Loop', { loop: true, fadeIn: 0.25 });
            }
            attackerVrm.scene.position.set(damp(attackerVrm.scene.position.x, -0.5 * sign, 10, dt), 0, 0.03);
            defenderVrm.scene.position.set(damp(defenderVrm.scene.position.x, 0.62 * sign, 10, dt), 0, 0);
            attackerAnim.setExpression({ angry: 0.7 });
            defenderAnim.setExpression({ surprised: 0.35 });
            setAttackerPost((v) => applyOpenPalmHand(v, 'both', 0.9));
            targetCamPos.set(-0.14 * sign, baseY - 0.04, baseZ * 0.92);
            targetCamLook.set(0, lookY, 0.05);
          }
          // --- STAGE 2 (0.48s -> 0.90s): CHALK POWDER CLAP ---
          else if (t < 0.9) {
            const e = t - 0.48;
            if (!rt.chalkClapFired) {
              rt.chalkClapFired = true;
              audioEngine.chalkClap();
              attackerAnim.play('Interact', {
                loop: false,
                fadeIn: 0.16,
                timeScale: 1.5,
                clampWhenFinished: true,
              });
              attackerAnim.addHairWindImpulse(-1.2 * sign, 0.9, 0.6);
              defenderAnim.addHairWindImpulse(0.8 * sign, 0.4, 0.3);
            }
            attackerVrm.scene.position.set(-0.5 * sign, 0, 0.03);
            defenderVrm.scene.position.set(0.62 * sign, 0, 0);
            attackerAnim.setExpression({ angry: 0.85 });
            defenderAnim.setExpression({ surprised: 0.6 });
            setAttackerPost((v) => applyOpenPalmHand(v, 'both', 1.0));

            const burstT = Math.max(0, e - 0.06);
            const fade = Math.max(0, 1 - burstT / 0.5);
            if (fade > 0.04) {
              for (const p of preChalkPuffs) {
                p.mesh.visible = true;
                p.mesh.position.set(
                  -0.14 * sign + p.vx * burstT * 1.4,
                  1.16 + p.vy * burstT * 1.15,
                  0.16 + p.vz * burstT * 1.15
                );
                p.mesh.scale.setScalar(p.scale0 * (0.75 + burstT * 2.8));
                p.mat.opacity = 0.82 * fade;
              }
            }
            targetCamPos.set(-0.18 * sign, baseY, baseZ * 0.88);
          }
          // =========================================================
          // STAGE 3 & 4A: 4 TEKKEN-STYLE SPECIAL K.O. FINISHERS!!
          // =========================================================
          else if (isTekkenKO) {
            const kt = t - 0.9; // 0.0 -> 3.55s of pure Tekken Rage-Art cinema!
            if (rt.stage < 3) {
              rt.stage = 3;
              setChalkBadge('');
              const meta = ULT_TITLES[ultId];
              setUltCutIn({ title: meta.title, fighterName: attackerSkin.name, color: meta.color });
              audioEngine.ultCharge();
              voiceEngine.speakUltimate(attackerSkin, ultId);
              attackerAnim.play('Sword_Idle', { loop: true, fadeIn: 0.16 });
              defenderAnim.play('Idle_Loop', { loop: true, fadeIn: 0.2 });
              attackerAnim.addHairWindImpulse(-2.2 * sign, 1.4, 0.8);
            }

            if (isP1) p1Wind = 2.6;
            else p2Wind = 2.6;

            // --- FINISHER 1: SOLAR PALM OVERDRIVE (giga) — Slow-Mo Palm Close-Up + 360° Tekken Orbit ---
            if (ultId === 'giga') {
              const impactAt = 0.95;
              if (kt < impactAt) {
                const p01 = Math.min(1, kt / impactAt);
                if (stageDimRef.current) stageDimRef.current.style.opacity = String(0.58 * easeOutCubic(p01));
                if (speedLinesRef.current && kt > 0.35) {
                  speedLinesRef.current.style.opacity = String(0.85 * easeOutCubic((kt - 0.35) / 0.5));
                }
                if (kt > 0.65 && !rt.whooshFired) {
                  rt.whooshFired = true;
                  audioEngine.whoosh();
                  attackerAnim.addHairWindImpulse(3.6 * sign, 0.8, 0.8);
                }
                attackerVrm.scene.position.set(lerpNum(-0.5, -0.34, easeInOutCubic(p01)) * sign, 0, 0.04);
                defenderVrm.scene.position.set(0.62 * sign, 0, 0);
                setAttackerPost((v) => applyOpenHandSlapOverlay(v, 'windmill', p01 * 0.74, 1.0));
                attackerAnim.setExpression({ angry: 1, aa: 0.8 });
                defenderAnim.setExpression({ surprised: 1, oh: 0.9 });
                if (isP1) p2Sweating = true;
                else p1Sweating = true;

                // Dramatic golden solar orb on open palm!
                const rHand = attackerVrm.humanoid.getRawBoneNode('rightHand');
                if (rHand) {
                  const hp = new THREE.Vector3();
                  rHand.getWorldPosition(hp);
                  chargeGroup.position.copy(hp);
                  chargeGroup.scale.setScalar(1.35 + Math.sin(t * 32) * 0.22);
                  handHalo1.rotation.set(t * 8, t * 10, 0);
                  handHalo2.rotation.set(-t * 6, t * 9, t * 4);
                  chargeGroup.visible = true;
                }

                // Tekken Rage-Art close-up zoom onto attacker's upper body & glowing open palm!
                targetCamPos.set(-0.46 * sign, 1.36, 2.22);
                targetCamLook.set(-0.34 * sign, 1.24, 0);
                camLambda = 12;
              } else {
                const sinceHit = kt - impactAt;
                if (!rt.impactFired) {
                  rt.impactFired = true;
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
                  defenderAnim.addHairWindImpulse(5.5 * sign, 2.2, -1.2);
                  rt.defVx = 2.05 * sign;
                  rt.defVy = 2.2;
                  rt.defVz = -0.26;
                }

                // 0.14s Tekken Hit-Stop freeze-frame!
                const inFreeze = sinceHit < 0.14;
                const physDt = inFreeze ? 0 : sinceHit < 1.1 ? dt * 0.42 : dt;
                if (inFreeze) {
                  p1TimeMul = 0.08;
                  p2TimeMul = 0.08;
                } else if (sinceHit < 1.1) {
                  p1TimeMul = 0.45;
                  p2TimeMul = 0.45;
                }

                const followW = Math.max(0, 1 - Math.max(0, sinceHit - 0.85) / 0.55);
                setAttackerPost((v) => applyOpenHandSlapOverlay(v, 'windmill', Math.min(1, 0.74 + sinceHit * 0.4), followW));

                // Ballistic launch physics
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

                // White flash + shockwave + sparks + chalk cloud
                if (flashRef.current && sinceHit < 0.24) {
                  flashRef.current.style.opacity = String(0.95 * (1 - sinceHit / 0.24));
                }
                if (sinceHit < 0.95) {
                  shockGroup.position.set(0.32 * sign, 1.38, 0.12);
                  shockGroup.scale.setScalar(0.65 + easeOutCubic(sinceHit / 0.85) * 2.4);
                  shockGroup.rotation.z = sinceHit * 6;
                  shockGroup.visible = true;
                  for (const s of sparks) {
                    s.mesh.visible = true;
                    const dist = 0.14 + sinceHit * s.speed * 2.2;
                    s.mesh.position.set(0.32 * sign + Math.cos(s.angle) * dist, 1.38 + Math.sin(s.angle) * dist, 0.18);
                    s.mesh.rotation.z = s.angle - Math.PI / 2;
                    s.mesh.scale.setScalar(Math.max(0.05, 1.3 - sinceHit * 1.4));
                  }
                }

                // 360° Tekken Rage-Art Camera Orbit!!
                const orbitAngle = easeOutCubic(Math.min(1, sinceHit / 2.2)) * Math.PI * 1.35 * sign;
                const orbitR = Math.min(3.4, baseZ * 0.88);
                targetCamPos.set(
                  Math.sin(orbitAngle) * orbitR * 0.72 + rt.defX * 0.25,
                  baseY + 0.18,
                  Math.cos(orbitAngle) * orbitR * 0.85 + 1.4
                );
                targetCamLook.set(rt.defX * 0.45, 1.05 + rt.defY * 0.35, 0);
                camLambda = 10;
                if (sinceHit < 0.48) {
                  const amp = 0.11 * (1 - sinceHit / 0.48);
                  camShakeX = Math.sin(t * 74) * amp;
                  camShakeY = Math.cos(t * 62) * amp;
                }
              }
            }
            // --- FINISHER 2: 100-PALM METEOR RUSH (flurry) — 5-Hit Rapid Open-Palm Barrage! ---
            else if (ultId === 'flurry') {
              const barrageDur = 1.35;
              if (kt < barrageDur) {
                const hitSlot = Math.floor(kt / 0.24); // 5 rapid slaps: 0,1,2,3,4
                const localP = (kt % 0.24) / 0.24;
                const isRightHit = hitSlot % 2 === 0;
                if (stageDimRef.current) stageDimRef.current.style.opacity = '0.45';
                if (speedLinesRef.current) speedLinesRef.current.style.opacity = '0.88';

                if (hitSlot + 1 > rt.flurryHitsFired && localP > 0.42) {
                  rt.flurryHitsFired = hitSlot + 1;
                  audioEngine.smack();
                  triggerFreshCheekFlash();
                  voiceEngine.playGrunt(isRightHit ? 'kiai' : 'hurt', isRightHit ? attackerSkin : defenderSkin);
                  defenderAnim.play('Hit_Head', { loop: false, fadeIn: 0.04, timeScale: 1.55, forceRestart: true });
                  attackerAnim.addHairWindImpulse(2.8 * sign * (isRightHit ? 1 : -1), 0.6, 0.5);
                  defenderAnim.addHairWindImpulse(3.2 * sign, 0.8, isRightHit ? 1.4 : -1.4);
                }

                attackerVrm.scene.position.set(-0.32 * sign, 0, 0.04);
                defenderVrm.scene.position.set(0.56 * sign, 0, 0);
                setAttackerPost((v) =>
                  applyOpenHandSlapOverlay(v, isRightHit ? 'flurry_r' : 'flurry_l', localP, 1.0)
                );
                attackerAnim.setExpression({ angry: 1, aa: 0.75 });
                defenderAnim.setExpression({ surprised: 1, oh: 0.8 });
                if (isP1) p2Dizzy = true;
                else p1Dizzy = true;

                // Rapid alternating glowing palm wind arcs + impact sparks!
                slapArc.visible = true;
                slapArc.position.set(0.18 * sign, 1.34, 0.16);
                slapArc.rotation.set(Math.PI * 0.48, 0, (isRightHit ? 1 : -1) * localP * 2.8);
                slapArc.scale.setScalar(0.95);
                (slapArc.material as THREE.MeshBasicMaterial).opacity = 0.85;

                if (localP > 0.4 && localP < 0.85) {
                  shockGroup.position.set(0.35 * sign, 1.38 + (isRightHit ? 0.05 : -0.05), 0.14);
                  shockGroup.scale.setScalar(0.45 + localP * 0.65);
                  shockGroup.visible = true;
                }

                // Rapid Tekken camera cuts alternating angles per hit!
                const cutSide = isRightHit ? -0.55 : 0.65;
                targetCamPos.set(cutSide * sign, 1.32 + (hitSlot % 2) * 0.12, 2.05);
                targetCamLook.set(0.2 * sign, 1.24, 0);
                camLambda = 18;
                camShakeX = Math.sin(t * 95) * 0.05;
                camShakeY = Math.cos(t * 88) * 0.04;
              } else {
                const sinceHit = kt - barrageDur;
                if (!rt.impactFired) {
                  rt.impactFired = true;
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
                  rt.defVx = 2.25 * sign;
                  rt.defVy = 1.9;
                  rt.defVz = -0.22;
                }
                const followW = Math.max(0, 1 - sinceHit / 0.6);
                setAttackerPost((v) => applyOpenHandSlapOverlay(v, 'forehand', 0.9, followW));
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
                  flashRef.current.style.opacity = String(0.9 * (1 - sinceHit / 0.2));
                }
                targetCamPos.set(rt.defX * 0.25, baseY, baseZ * 0.95);
                targetCamLook.set(rt.defX * 0.35, 1.0, 0);
              }
            }
            // --- FINISHER 3: CRIMSON DIMENSION CUT (eraser) — Anime Blitz-Slap + 3 Glowing Slash Ribbons! ---
            else if (ultId === 'eraser') {
              const blitzAt = 0.72;
              const detonateAt = 1.48;
              if (kt < blitzAt) {
                const p01 = kt / blitzAt;
                if (stageDimRef.current) stageDimRef.current.style.opacity = String(0.72 * easeOutCubic(p01));
                attackerVrm.scene.position.set(-0.52 * sign, 0, 0.04);
                defenderVrm.scene.position.set(0.62 * sign, 0, 0);
                setAttackerPost((v) => applyOpenHandSlapOverlay(v, 'backhand', p01 * 0.45, 1.0));
                attackerAnim.setExpression({ angry: 1 });
                defenderAnim.setExpression({ surprised: 0.95 });
                targetCamPos.set(-0.65 * sign, 1.3, 2.05);
                targetCamLook.set(0.05 * sign, 1.2, 0);
                camLambda = 12;
              } else if (kt < detonateAt) {
                const e = kt - blitzAt;
                if (!rt.whooshFired) {
                  rt.whooshFired = true;
                  audioEngine.whoosh();
                  audioEngine.heavySmack();
                  attackerAnim.addHairWindImpulse(-5.0 * sign, 1.2, 0.8);
                  defenderAnim.addHairWindImpulse(4.5 * sign, 1.0, 0.4);
                }
                if (stageDimRef.current) stageDimRef.current.style.opacity = '0.78';
                if (speedLinesRef.current) speedLinesRef.current.style.opacity = '0.92';
                // Attacker blitzes right past the rival!
                attackerVrm.scene.position.set(lerpNum(-0.5, 1.15, easeOutCubic(Math.min(1, e / 0.2))) * sign, 0, -0.1);
                setAttackerPost((v) => applyOpenHandSlapOverlay(v, 'backhand', 0.92, 1.0));
                // Defender stands frozen in sheer shock while 3 glowing crimson ribbons slash across mid-air!
                defenderVrm.scene.position.set(0.55 * sign, 0, 0);
                defenderAnim.setExpression({ surprised: 1, oh: 1 });
                if (isP1) p2Sweating = true;
                else p1Sweating = true;

                dimensionSlashes.visible = true;
                dimensionSlashes.position.set(0.42 * sign, 1.25, 0.16);
                dimensionSlashes.scale.set(easeOutCubic(Math.min(1, e / 0.25)), 1, 1);

                targetCamPos.set(0.25 * sign, 1.26, 2.55);
                targetCamLook.set(0.45 * sign, 1.2, 0);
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
                if (flashRef.current && sinceHit < 0.26) {
                  flashRef.current.style.opacity = String(0.95 * (1 - sinceHit / 0.26));
                }
                if (sinceHit < 0.4) {
                  dimensionSlashes.visible = true;
                  dimensionSlashes.position.set(0.42 * sign, 1.25, 0.16);
                  dimensionSlashes.scale.setScalar(1 + sinceHit * 2.5);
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
                if (sinceHit < 0.42) {
                  camShakeX = Math.sin(t * 78) * 0.1 * (1 - sinceHit / 0.42);
                  camShakeY = Math.cos(t * 68) * 0.09 * (1 - sinceHit / 0.42);
                }
              }
            }
            // --- FINISHER 4: SKYBREAKER IMPACT (meteor) — Rising Sky-Launch Slap + Gravity Floor Slam! ---
            else {
              const launchAt = 0.78;
              if (kt < launchAt) {
                const p01 = kt / launchAt;
                if (stageDimRef.current) stageDimRef.current.style.opacity = String(0.55 * easeOutCubic(p01));
                if (kt > 0.52 && !rt.whooshFired) {
                  rt.whooshFired = true;
                  audioEngine.whoosh();
                  attackerAnim.addHairWindImpulse(0, -3.5, 0.6);
                }
                attackerVrm.scene.position.set(lerpNum(-0.5, -0.32, easeInOutCubic(p01)) * sign, 0, 0.04);
                defenderVrm.scene.position.set(0.62 * sign, 0, 0);
                setAttackerPost((v) => applyOpenHandSlapOverlay(v, 'rising', p01 * 0.72, 1.0));
                attackerAnim.setExpression({ angry: 1, aa: 0.7 });
                defenderAnim.setExpression({ surprised: 1, oh: 0.85 });
                // Low heroic upward angle!
                targetCamPos.set(-0.35 * sign, 0.68, 2.35);
                targetCamLook.set(0.15 * sign, 1.22, 0);
                camLambda = 11;
              } else {
                const sinceHit = kt - launchAt;
                if (!rt.impactFired) {
                  rt.impactFired = true;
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
                  defenderAnim.play('Death01', { loop: false, fadeIn: 0.06, timeScale: 0.85, clampWhenFinished: true });
                  attackerAnim.addHairWindImpulse(1.5 * sign, 4.5, 0.6);
                  defenderAnim.addHairWindImpulse(2.0 * sign, -5.5, 0.4);
                  // HUGE sky launch upward!
                  rt.defVx = 0.85 * sign;
                  rt.defVy = 5.6;
                  rt.defVz = -0.18;
                }
                const followW = Math.max(0, 1 - Math.max(0, sinceHit - 0.7) / 0.5);
                setAttackerPost((v) => applyOpenHandSlapOverlay(v, 'rising', Math.min(1, 0.72 + sinceHit * 0.5), followW));

                const prevY = rt.defY;
                rt.defX += rt.defVx * dt;
                rt.defY += rt.defVy * dt;
                rt.defZ += rt.defVz * dt;
                rt.defVy -= 8.6 * dt;
                if (rt.defY <= 0) {
                  if (prevY > 0.15 && !rt.slamFired) {
                    rt.slamFired = true;
                    audioEngine.heavySmack();
                    defenderAnim.addHairWindImpulse(0, 5.2, 0.8);
                  }
                  rt.defY = 0;
                  rt.defVy = 0;
                  rt.defVx *= Math.pow(0.05, dt);
                }
                rt.defX = Math.max(-2.15, Math.min(2.15, rt.defX));
                defenderVrm.scene.position.set(rt.defX, rt.defY, rt.defZ);
                if (isP1) p2AllowLift = true;
                else p1AllowLift = true;

                // Floor crater shockwave when slamming back down!
                if (rt.slamFired) {
                  const slamAge = Math.max(0, sinceHit - 1.25);
                  if (slamAge < 0.75) {
                    floorShockRing.visible = true;
                    floorShockRing.position.set(rt.defX, 0.04, rt.defZ);
                    floorShockRing.scale.setScalar(0.6 + easeOutCubic(slamAge / 0.7) * 3.2);
                    (floorShockRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - slamAge / 0.7);
                    camShakeX = Math.sin(t * 74) * 0.12 * (1 - slamAge / 0.75);
                    camShakeY = Math.cos(t * 68) * 0.12 * (1 - slamAge / 0.75);
                  }
                }
                if (flashRef.current && sinceHit < 0.22) {
                  flashRef.current.style.opacity = String(0.92 * (1 - sinceHit / 0.22));
                }
                // Camera tilts up tracking rival soaring into the sky, then tracks slam!
                targetCamPos.set(0.2 * sign, 1.05 + rt.defY * 0.25, baseZ * 0.96);
                targetCamLook.set(rt.defX * 0.55, 1.15 + rt.defY * 0.75, 0);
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
          // STAGE 3B (0.90s -> 1.48s): 5 OPEN-HAND SLAP VARIATIONS
          // =========================================================
          else if (t < 1.48) {
            const e = t - 0.9;
            const p01 = Math.min(1, e / 0.58);
            if (rt.stage < 3) {
              rt.stage = 3;
              setChalkBadge('');
              if (isHeavy && !rt.chargeFired) {
                rt.chargeFired = true;
                audioEngine.ultCharge();
              }
              voiceEngine.speakSlap(attackerSkin, isHeavy);
              attackerAnim.play('Sword_Idle', { loop: true, fadeIn: 0.14 });
              attackerAnim.addHairWindImpulse(-2.0 * sign, 0.6, 0.5);
            }
            if (e > 0.26 && !rt.whooshFired) {
              rt.whooshFired = true;
              audioEngine.whoosh();
              attackerAnim.addHairWindImpulse(3.2 * sign, 0.7, 0.8);
            }

            const stepK = easeInOutCubic(p01);
            attackerVrm.scene.position.set(lerpNum(-0.5, -0.38, stepK) * sign, 0, 0.04);
            defenderVrm.scene.position.set(0.62 * sign, 0, 0);

            // 360° SPINNING TORNADO SLAP rotates the attacker smoothly a full 360° during wind-up!
            if (rt.style === 'tornado') {
              const spinP = easeInOutCubic(Math.min(1, p01 / 0.88));
              const baseYRot = isP1 ? baseYaw1 : baseYaw2;
              setAttackerDirectYaw(baseYRot + spinP * Math.PI * 2 * sign);
              if (isP1) p1Wind = 3.2;
              else p2Wind = 3.2;
              attackerAnim.addHairWindImpulse(Math.cos(spinP * Math.PI * 2) * 0.9, 0.4, Math.sin(spinP * Math.PI * 2) * 0.9);
            }

            // Apply the exact open-hand slap pose overlay (ZERO PUNCHING!)
            setAttackerPost((v) => applyOpenHandSlapOverlay(v, rt.style, p01 * 0.72, 1.0));
            attackerAnim.setExpression({ angry: 1.0, aa: isHeavy ? 0.65 : 0.35 });
            defenderAnim.setExpression({ surprised: 0.95, oh: isHeavy ? 0.7 : 0.3 });
            if (isHeavy) {
              if (isP1) p2Sweating = true;
              else p1Sweating = true;
            }

            // Glowing open-hand slap wind arc ribbon during the fast whip!
            if (p01 > 0.5 && rt.style !== 'flick') {
              const arcP = (p01 - 0.5) / 0.5;
              slapArc.visible = true;
              slapArc.position.set(0.05 * sign, 1.3, 0.14);
              slapArc.rotation.set(Math.PI * 0.48, 0, (rt.style === 'backhand' ? -1 : 1) * arcP * 2.4 * sign);
              slapArc.scale.setScalar(0.85 + arcP * 0.55);
              (slapArc.material as THREE.MeshBasicMaterial).opacity = Math.sin(arcP * Math.PI) * 0.85;
            }

            // Glowing energy aura attached to the attacker's open slapping hand!
            if (ev.tier === 'RARE' || isHeavy) {
              const rHand = attackerVrm.humanoid.getRawBoneNode('rightHand');
              if (rHand) {
                const hp = new THREE.Vector3();
                rHand.getWorldPosition(hp);
                chargeGroup.position.copy(hp);
                chargeGroup.scale.setScalar((isHeavy ? 1.1 : 0.68) * (0.78 + Math.sin(t * 28) * 0.18));
                handHalo1.rotation.set(t * 6, t * 8, 0);
                handHalo2.rotation.set(-t * 5, t * 7, t * 3);
                chargeGroup.visible = true;
              }
            }

            if (isHeavy && e > 0.28 && speedLinesRef.current) {
              speedLinesRef.current.style.opacity = String(easeOutCubic((e - 0.28) / 0.25) * 0.78);
            }

            const pushScale = isHeavy ? 0.78 : 0.86;
            targetCamPos.set(
              lerpNum(-0.18, 0.08, stepK) * sign,
              baseY + 0.04,
              lerpNum(baseZ * 0.88, baseZ * pushScale, stepK)
            );
            targetCamLook.set(0.14 * sign, lookY + 0.14, 0);
            camLambda = 11;
          }
          // =========================================================
          // STAGE 4B (1.48s -> end): IMPACT + 6 ENEMY REACTIONS!
          // =========================================================
          else {
            const sinceHit = t - 1.48;
            const reactDur = Math.max(0.9, rt.duration - 1.48);
            const reactPhase = Math.min(1, sinceHit / reactDur);

            if (!rt.impactFired) {
              rt.impactFired = true;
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

              attackerAnim.addHairWindImpulse(2.8 * sign, 0.7, 0.5);
              defenderAnim.addHairWindImpulse((isHeavy ? 4.6 : 2.6) * sign, 1.2, 0.6);

              if (rt.reaction === 'brush' || rt.reaction === 'taunt') {
                defenderAnim.play('Idle_Loop', { loop: true, fadeIn: 0.12 });
                rt.defVx = 0.24 * sign;
              } else if (rt.reaction === 'stung') {
                defenderAnim.play('Hit_Head', { loop: false, fadeIn: 0.08, timeScale: 1.1 });
                rt.defVx = 0.65 * sign;
              } else if (rt.reaction === 'dizzy') {
                defenderAnim.play('Hit_Head', { loop: false, fadeIn: 0.06, timeScale: 0.92 });
                rt.defVx = 1.05 * sign;
              } else {
                defenderAnim.play('Hit_Head', { loop: false, fadeIn: 0.06, timeScale: 0.82 });
                rt.defVx = 1.48 * sign;
                rt.defVy = 0.75;
              }
            }

            // Smooth follow-through then release attacker back to idle
            const attFollowW = Math.max(0, 1 - Math.max(0, sinceHit - 0.35) / 0.45);
            if (attFollowW > 0.01) {
              setAttackerPost((v) =>
                applyOpenHandSlapOverlay(v, rt.style, Math.min(1, 0.72 + sinceHit * 0.55), attFollowW)
              );
            }
            if (sinceHit > 0.65 && attackerAnim.activeClip !== attackerIdle) {
              attackerAnim.play(attackerIdle, { loop: true, fadeIn: 0.32 });
            }

            // Physics recoil + floor friction
            rt.defX += rt.defVx * dt;
            rt.defY += rt.defVy * dt;
            rt.defZ += rt.defVz * dt;
            if (rt.defY > 0 || rt.defVy !== 0) {
              rt.defVy -= 6.5 * dt;
              if (rt.defY <= 0) {
                rt.defY = 0;
                rt.defVy = 0;
              }
            }
            rt.defVx *= Math.pow(0.06, dt);
            rt.defX = Math.max(-1.85, Math.min(1.85, rt.defX));
            const settleBack = sinceHit > 1.15 ? easeInOutCubic((sinceHit - 1.15) / 0.65) : 0;
            const curDefX = lerpNum(rt.defX, 0.62 * sign, settleBack);
            defenderVrm.scene.position.set(curDefX, rt.defY, rt.defZ);
            attackerVrm.scene.position.set(damp(attackerVrm.scene.position.x, -0.56 * sign, 6, dt), 0, 0);

            if (rt.defY > 0.01) {
              if (isP1) p2AllowLift = true;
              else p1AllowLift = true;
            }

            // Spun Dizzy spins the defender 360° on their heels + golden orbiting stars!
            if (rt.reaction === 'dizzy') {
              const defSpinP = easeOutCubic(Math.min(1, sinceHit / 0.75));
              const defBaseY = isP1 ? baseYaw2 : baseYaw1;
              setDefenderDirectYaw(defBaseY + defSpinP * Math.PI * 2 * sign);
              if (isP1) p2Dizzy = true;
              else p1Dizzy = true;
            }
            if (rt.reaction === 'stagger') {
              if (isP1) p2Sweating = true;
              else p1Sweating = true;
            }

            // Smooth reaction pose overlay + distinct anime facial expression!
            const reactWeight = sinceHit < reactDur - 0.3 ? Math.min(1, sinceHit / 0.14) : Math.max(0, (reactDur - sinceHit) / 0.3);
            setDefenderPost((v) => applyReactionOverlay(v, rt.reaction, reactPhase, reactWeight));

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
            attackerAnim.setExpression({ happy: 0.55, angry: 0.3 });

            if (sinceHit > 0.95 && defenderAnim.activeClip !== defenderIdle) {
              defenderAnim.play(defenderIdle, { loop: true, fadeIn: 0.35 });
            }

            // Impact flash + shockwave + sparks + chalk cloud
            if (flashRef.current && sinceHit < 0.18) {
              flashRef.current.style.opacity = String((isHeavy ? 0.82 : 0.42) * (1 - sinceHit / 0.18));
            }
            if (sinceHit < 0.78) {
              const sc = 0.48 + easeOutCubic(sinceHit / 0.72) * (isHeavy ? 1.85 : 0.95);
              shockGroup.position.set(0.32 * sign, 1.38, 0.12);
              shockGroup.scale.setScalar(sc);
              shockGroup.rotation.z = sinceHit * 5;
              shockGroup.visible = true;

              for (const s of sparks) {
                s.mesh.visible = true;
                const dist = 0.12 + sinceHit * s.speed * (isHeavy ? 1.9 : 1.15);
                s.mesh.position.set(0.32 * sign + Math.cos(s.angle) * dist, 1.38 + Math.sin(s.angle) * dist, 0.16);
                s.mesh.rotation.z = s.angle - Math.PI / 2;
                s.mesh.scale.setScalar(Math.max(0.05, 1 - sinceHit * 1.4));
              }
            }
            if (sinceHit < 1.0 && rt.reaction !== 'brush') {
              const fade = Math.max(0, 1 - sinceHit / 0.95);
              for (const p of chalkPuffs) {
                p.mesh.visible = true;
                p.mesh.position.set(
                  0.32 * sign + p.vx * sinceHit * (isHeavy ? 1.5 : 0.95) * sign,
                  1.38 + p.vy * sinceHit * 1.05,
                  0.1 + p.vz * sinceHit
                );
                p.mesh.scale.setScalar(p.scale0 * (0.7 + sinceHit * 2.4));
                p.mat.opacity = 0.72 * fade;
              }
            }

            // Smooth reaction focus camera + impact shake
            const recCamK = easeOutCubic(Math.min(1, sinceHit / 0.45));
            targetCamPos.set(
              lerpNum(0.2 * sign, 0.34 * sign, recCamK),
              baseY + 0.04,
              baseZ * (rt.reaction === 'brush' || rt.reaction === 'taunt' ? 0.82 : 0.9)
            );
            targetCamLook.set(curDefX * 0.52, lookY + 0.16, 0);
            camLambda = 9.5;
            if (sinceHit < 0.34) {
              const amp = (isHeavy ? 0.095 : 0.04) * (1 - sinceHit / 0.34);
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

      // Smoothly damp character Y-rotations (unless performing an exact 360° spin!)
      p1Yaw = directYaw1 !== null ? directYaw1 : dampAngle(p1Yaw, targetYaw1, 10, dt);
      p2Yaw = directYaw2 !== null ? directYaw2 : dampAngle(p2Yaw, targetYaw2, 10, dt);
      p1Vrm.scene.rotation.set(0, p1Yaw, 0);
      p2Vrm.scene.rotation.set(0, p2Yaw, 0);

      // Advance both real mocap animators + open-hand overlays + Genshin hair/cloth physics + foot grounding!
      p1Anim.update(dt * p1TimeMul, {
        ground: p1Ground,
        allowLift: p1AllowLift,
        floorY: 0,
        ambientWind: p1Wind,
        postMixerPose: p1PostPose,
      });
      p2Anim.update(dt * p2TimeMul, {
        ground: p2Ground,
        allowLift: p2AllowLift,
        floorY: 0,
        ambientWind: p2Wind,
        postMixerPose: p2PostPose,
      });

      // Update persistent 3D cheek bruises, Band-Aids, orbiting dizzy stars & sweat drops!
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

      // Keep realistic contact shadows glued directly under each fighter's feet!
      p1Shadow.position.x = p1Vrm.scene.position.x;
      p1Shadow.position.z = p1Vrm.scene.position.z;
      p1Shadow.scale.setScalar(Math.max(0.35, 1 - p1Vrm.scene.position.y * 0.28));

      p2Shadow.position.x = p2Vrm.scene.position.x;
      p2Shadow.position.z = p2Vrm.scene.position.z;
      p2Shadow.scale.setScalar(Math.max(0.35, 1 - p2Vrm.scene.position.y * 0.28));

      // Smoothly glide camera with exponential damping + impact shake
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
      {/* FULL-BLEED ANIME TOURNAMENT STADIUM BACKDROP */}
      <img
        src={STAGE_BG_URL}
        alt="Tournament Arena"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
      />
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#060913]/85 via-[#060913]/35 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#060913]/92 via-[#060913]/50 to-transparent pointer-events-none" />

      {/* TEKKEN RAGE-ART SPOTLIGHT DIMMER */}
      <div
        ref={stageDimRef}
        className="absolute inset-0 bg-[#050814] opacity-0 pointer-events-none transition-opacity duration-100"
      />

      {/* REAL-TIME 60FPS 3D THREE.JS + VRM CANVAS */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* ANIME RADIAL SPEED LINES */}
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

      {/* WHITE IMPACT FLASH */}
      <div
        ref={flashRef}
        className="absolute inset-0 bg-white opacity-0 pointer-events-none"
      />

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
          className={`absolute top-[158px] z-25 pointer-events-none slam-in ${
            reactionBubble.side === 'right' ? 'right-3' : 'left-3'
          }`}
        >
          <div
            className={`chamfer-sm px-3 py-1.5 border-2 shadow-xl max-w-[175px] ${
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

      {/* PRE-SLAP CHALK RITUAL BADGE */}
      {chalkBadge && (
        <div className="absolute top-20 inset-x-0 z-20 flex justify-center pointer-events-none slam-in">
          <div className="broadcast-plate chamfer-sm px-4 py-1 border-white/60">
            <span className="font-display italic text-xs tracking-[0.22em] text-white uppercase">
              {chalkBadge}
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
