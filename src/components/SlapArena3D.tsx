import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { FighterSkin } from '../data/fighters';
import type { RarityTier } from '../engine/answerValidator';
import { STAGE_BG_URL } from '../engine/spriteLoader';
import {
  applyInterpolatedPose,
  buildSlapPodium,
  disposeVrm,
  easeInOutCubic,
  easeInQuart,
  easeOutCubic,
  lerpNum,
  loadVrmModel,
  POSE_AIRBORNE_KO,
  POSE_DEFEND_NERVOUS,
  POSE_DEFEND_READY,
  POSE_HIT_HEAVY,
  POSE_HIT_LIGHT,
  POSE_KO_DOWN,
  POSE_MEASURE,
  POSE_MEASURE_TAP,
  POSE_SLAP_FOLLOW,
  POSE_STANDOFF,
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
  activeSlap: SlapSequenceEvent | null;
  p1KO: boolean;
  p2KO: boolean;
  isKeyboardOpen: boolean;
}

interface ActiveAnimRuntime {
  event: SlapSequenceEvent;
  elapsed: number;
  impactFired: boolean;
  completed: boolean;
  duration: number;
}

const TIER_CALLOUT: Record<RarityTier, { title: string; color: string; stroke: string }> = {
  MISS:     { title: 'WHIFFED!!',      color: '#cbd5e1', stroke: '#334155' },
  COMMON:   { title: 'COMMON TAP',     color: '#e2e8f0', stroke: '#334155' },
  UNCOMMON: { title: 'UNCOMMON SMACK!', color: '#5eead4', stroke: '#115e59' },
  RARE:     { title: 'RARE SLAP!!',    color: '#7dd3fc', stroke: '#075985' },
  EPIC:     { title: 'EPIC SLAP!!',    color: '#fdba74', stroke: '#9a3412' },
  MYTHIC:   { title: 'MYTHIC K.O.!!',  color: '#fef08a', stroke: '#991b1b' },
};

export const SlapArena3D: React.FC<SlapArena3DProps> = ({
  p1Fighter,
  p2Fighter,
  activeSlap,
  p1KO,
  p2KO,
  isKeyboardOpen,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const speedLinesRef = useRef<HTMLDivElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    title: string;
    sub: string;
    color: string;
    stroke: string;
    visible: boolean;
  }>({ title: '', sub: '', color: '#fef08a', stroke: '#991b1b', visible: false });

  const animRef = useRef<ActiveAnimRuntime | null>(null);
  const stateRef = useRef({ p1KO, p2KO, isKeyboardOpen });
  stateRef.current = { p1KO, p2KO, isKeyboardOpen };

  // Trigger a new slap animation sequence whenever activeSlap.id changes
  useEffect(() => {
    if (!activeSlap) {
      animRef.current = null;
      setBanner((b) => (b.visible ? { ...b, visible: false } : b));
      return;
    }
    const isHeavy = activeSlap.tier === 'MYTHIC' || activeSlap.tier === 'EPIC' || activeSlap.isKO;
    const duration =
      activeSlap.attacker === 'clash' ? 1.85 : isHeavy ? 3.55 : 2.25;
    animRef.current = {
      event: activeSlap,
      elapsed: 0,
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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    mount.appendChild(renderer.domElement);

    // Crisp anime 3-point + fighter rim lighting
    scene.add(new THREE.HemisphereLight(0xf8fafc, 0x312e81, 1.35));

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.9);
    keyLight.position.set(1.5, 4.5, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const rimLeft = new THREE.DirectionalLight(p1Fighter.rimHex, 2.3);
    rimLeft.position.set(-3.5, 2.5, -2.0);
    scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight(p2Fighter.rimHex, 2.3);
    rimRight.position.set(3.5, 2.5, -2.0);
    scene.add(rimRight);

    // Arena ring floor & Championship Slap Podium
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.4, 0.08, 48),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.35,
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
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.01;
    scene.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.022, 12, 56),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9 })
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.012;
    scene.add(innerRing);

    const podium = buildSlapPodium();
    scene.add(podium);

    // 3D VFX: Hand Charge Aura, Shockwave Rings, Chalk Dust Explosion, Sparks
    const chargeGroup = new THREE.Group();
    const handOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 16, 16),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const handHalo1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.018, 10, 32),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const handHalo2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.25, 0.012, 10, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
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
        color: 0xfef08a,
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
        color: 0xf43f5e,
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

    const chalkPuffs: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      vx: number;
      vy: number;
      vz: number;
      scale0: number;
    }> = [];
    const puffGeo = new THREE.SphereGeometry(0.055, 10, 10);
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 4 === 0 ? 0xfef08a : 0xffffff,
        transparent: true,
        opacity: 0.75,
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
          color: i % 2 === 0 ? 0xfef08a : 0xf43f5e,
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

    // Resize observer keeps aspect & framing crisp even when Android soft keyboard pops up!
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

    // Load both 3D anime fighters in parallel
    setLoading(true);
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
        setLoading(false);
      })
      .catch((err) => {
        console.error('VRM load failed:', err);
        setLoading(false);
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

      // Compute aspect-adaptive camera distance so BOTH fighters + podium stay nicely framed
      // on narrow portrait phones (aspect ~0.46) AND keyboard-open short viewports (aspect ~0.95)!
      const aspect = Math.max(0.42, camera.aspect);
      const portraitBoost = aspect < 0.85 ? 2.18 / aspect : 2.65;
      const baseZ = Math.min(4.75, Math.max(2.85, portraitBoost));
      const baseY = stateRef.current.isKeyboardOpen ? 1.38 : 1.24;
      const lookY = stateRef.current.isKeyboardOpen ? 1.18 : 1.02;

      const camPos = new THREE.Vector3(0, baseY, baseZ);
      const camLook = new THREE.Vector3(0, lookY, 0);

      // Default visuals reset
      chargeGroup.visible = false;
      shockGroup.visible = false;
      for (const p of chalkPuffs) p.mesh.visible = false;
      for (const s of sparks) s.mesh.visible = false;
      if (flashRef.current) flashRef.current.style.opacity = '0';
      if (speedLinesRef.current) speedLinesRef.current.style.opacity = '0';

      // Default base orientation facing across the slap podium
      p1Vrm.scene.rotation.set(0, -Math.PI / 2 - 0.16, 0);
      p2Vrm.scene.rotation.set(0, Math.PI / 2 + 0.16, 0);

      const rt = animRef.current;

      if (!rt) {
        // IDLE / TYPING FACE-OFF ACROSS THE CHALK PODIUM
        const breath = Math.sin(idleClock * 2.6) * 0.04;
        const blink1 = idleClock % 4.3 > 4.18 ? 1 : 0;
        const blink2 = (idleClock + 1.8) % 4.7 > 4.58 ? 1 : 0;

        p1Vrm.scene.position.set(-0.56, 0, 0);
        p2Vrm.scene.position.set(0.56, 0, 0);

        if (stateRef.current.p1KO) {
          p1Vrm.scene.position.set(-1.55, 0.05, -0.22);
          p1Vrm.scene.rotation.set(0, -Math.PI / 2 + 0.25, 0.32);
          applyInterpolatedPose(p1Vrm, POSE_KO_DOWN, POSE_KO_DOWN, 1);
          setVrmExpression(p1Vrm, { sad: 1, blink: 1 });
        } else if (stateRef.current.p2KO) {
          applyInterpolatedPose(p1Vrm, POSE_VICTORY, POSE_VICTORY, 1, breath);
          setVrmExpression(p1Vrm, { happy: 0.9, blink: blink1 });
        } else {
          applyInterpolatedPose(p1Vrm, POSE_STANDOFF, POSE_STANDOFF, 1, breath);
          setVrmExpression(p1Vrm, { angry: 0.55, blink: blink1 });
        }

        if (stateRef.current.p2KO) {
          p2Vrm.scene.position.set(1.55, 0.05, -0.22);
          p2Vrm.scene.rotation.set(0, Math.PI / 2 - 0.25, -0.32);
          applyInterpolatedPose(p2Vrm, POSE_KO_DOWN, POSE_KO_DOWN, 1);
          setVrmExpression(p2Vrm, { sad: 1, blink: 1 });
        } else if (stateRef.current.p1KO) {
          applyInterpolatedPose(p2Vrm, POSE_VICTORY, POSE_VICTORY, 1, -breath);
          setVrmExpression(p2Vrm, { happy: 0.9, blink: blink2 });
        } else {
          applyInterpolatedPose(p2Vrm, POSE_STANDOFF, POSE_STANDOFF, 1, -breath);
          setVrmExpression(p2Vrm, { angry: 0.55, blink: blink2 });
        }

        // Gentle broadcast camera sway
        camPos.x = Math.sin(idleClock * 0.7) * 0.14;
      } else {
        // ACTIVE SLAP COMPETITION ANIMATION SEQUENCE!
        rt.elapsed += dt;
        const t = rt.elapsed;
        const ev = rt.event;

        if (ev.attacker === 'clash') {
          // TIE ROUND: BOTH FIGHTERS SLAP PALMS OVER THE CHALK BOWL!
          p1Vrm.scene.position.set(-0.52, 0, 0);
          p2Vrm.scene.position.set(0.52, 0, 0);
          if (t < 0.65) {
            const k = easeInOutCubic(t / 0.65);
            applyInterpolatedPose(p1Vrm, POSE_STANDOFF, POSE_WINDUP_LIGHT, k);
            applyInterpolatedPose(p2Vrm, POSE_STANDOFF, POSE_WINDUP_LIGHT, k);
            setVrmExpression(p1Vrm, { angry: 0.9 });
            setVrmExpression(p2Vrm, { angry: 0.9 });
          } else if (t < 0.85) {
            const k = easeInQuart((t - 0.65) / 0.2);
            applyInterpolatedPose(p1Vrm, POSE_WINDUP_LIGHT, POSE_SLAP_FOLLOW, k);
            applyInterpolatedPose(p2Vrm, POSE_WINDUP_LIGHT, POSE_SLAP_FOLLOW, k);
          } else {
            if (!rt.impactFired) {
              rt.impactFired = true;
              ev.onImpact?.();
              setBanner({
                title: 'CLASH!! TIE!',
                sub: `${ev.word} • ${ev.power} PWR`,
                color: '#7dd3fc',
                stroke: '#0c4a6e',
                visible: true,
              });
            }
            const e = t - 0.85;
            applyInterpolatedPose(p1Vrm, POSE_SLAP_FOLLOW, POSE_STANDOFF, easeOutCubic(e / 0.85));
            applyInterpolatedPose(p2Vrm, POSE_SLAP_FOLLOW, POSE_STANDOFF, easeOutCubic(e / 0.85));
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
          // P1 OR P2 SLAP SEQUENCE (100% symmetric!)
          const isP1 = ev.attacker === 'p1';
          const sign = isP1 ? 1 : -1;
          const attacker = isP1 ? p1Vrm : p2Vrm;
          const defender = isP1 ? p2Vrm : p1Vrm;
          const attackerSkin = isP1 ? p1Fighter : p2Fighter;
          const isHeavy = ev.tier === 'MYTHIC' || ev.tier === 'EPIC' || ev.isKO;
          const isCommon = ev.tier === 'COMMON';
          const windPose = isCommon ? POSE_WINDUP_LIGHT : POSE_WINDUP_HEAVY;

          // Update energy aura color to match attacker fighter!
          (handOrb.material as THREE.MeshBasicMaterial).color.setHex(attackerSkin.auraHex);

          // Phase 1 (0.0 -> 0.48s): Measure-Up across chalk table
          if (t < 0.48) {
            attacker.scene.position.set(-0.56 * sign, 0, 0);
            defender.scene.position.set(0.56 * sign, 0, 0);
            const tap = Math.sin((t / 0.48) * Math.PI * 2) * 0.5 + 0.5;
            applyInterpolatedPose(attacker, POSE_MEASURE, POSE_MEASURE_TAP, tap);
            applyInterpolatedPose(defender, POSE_DEFEND_READY, POSE_DEFEND_NERVOUS, tap * 0.25);
            setVrmExpression(attacker, { angry: 0.75 });
            setVrmExpression(defender, { surprised: 0.35 });
            camPos.set(-0.12 * sign, baseY, baseZ * 0.94);
          }
          // Phase 2 (0.48 -> 1.18s): Wind-Up & Energy Charge
          else if (t < 1.18) {
            const k = easeInOutCubic((t - 0.48) / 0.58);
            attacker.scene.position.set(lerpNum(-0.56, -0.48, k) * sign, 0, 0.04 * k);
            defender.scene.position.set(0.56 * sign, 0, 0);
            applyInterpolatedPose(attacker, POSE_MEASURE, windPose, k);
            applyInterpolatedPose(defender, POSE_DEFEND_READY, POSE_DEFEND_NERVOUS, k);
            setVrmExpression(attacker, { angry: 1.0, aa: isHeavy ? 0.45 * k : 0 });
            setVrmExpression(defender, { surprised: lerpNum(0.35, 1.0, k), oh: isHeavy ? 0.65 * k : 0.25 * k });

            if (ev.tier === 'RARE' || isHeavy) {
              const rHand = attacker.humanoid?.getNormalizedBoneNode('rightHand' as never);
              if (rHand) {
                const hp = new THREE.Vector3();
                rHand.getWorldPosition(hp);
                chargeGroup.position.copy(hp);
                const pulse = 0.72 + Math.sin(t * 26) * 0.18;
                chargeGroup.scale.setScalar((isHeavy ? 1.05 : 0.65) * k * pulse);
                handHalo1.rotation.set(t * 6, t * 8, 0);
                handHalo2.rotation.set(-t * 5, t * 7, t * 3);
                chargeGroup.visible = k > 0.15;
              }
            }

            const pushScale = isHeavy ? 0.78 : 0.88;
            camPos.set(lerpNum(-0.12, -0.42, k) * sign, baseY + 0.04 * k, lerpNum(baseZ * 0.94, baseZ * pushScale, k));
            camLook.set(0.08 * sign * k, lookY + 0.12 * k, 0);
          }
          // Phase 3 (1.18 -> 1.36s): Lightning Whip Slap Swing!
          else if (t < 1.36) {
            const k = easeInQuart((t - 1.18) / 0.18);
            attacker.scene.position.set(lerpNum(-0.48, -0.34, k) * sign, 0, 0.04);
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
              speedLinesRef.current.style.opacity = String(k * 0.7);
            }
            camPos.set(lerpNum(-0.42, 0.06, k) * sign, baseY + 0.04, baseZ * (isHeavy ? 0.74 : 0.84));
            camLook.set(0.16 * sign, lookY + 0.14, 0);
          }
          // Phase 4 (1.36 -> 1.62s): Impact Hitstop + Chalk Burst!
          else if (t < 1.62) {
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
            const e = t - 1.36;
            const shakeAmp = isHeavy ? 0.065 : ev.tier === 'RARE' ? 0.035 : 0.016;
            const shake = (1 - e / 0.26) * shakeAmp;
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
            shockGroup.scale.setScalar((isHeavy ? 0.72 : 0.42) + easeOutCubic(e / 0.26) * (isHeavy ? 1.15 : 0.55));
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
          // Phase 5 (1.62 -> end): Follow-through OR Tekken 3D Orbit Airborne Launch!
          else {
            const remDur = Math.max(0.4, rt.duration - 1.62);
            const k = Math.min(1, (t - 1.62) / remDur);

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
                // Big non-KO Mythic/Epic stagger & bounce recovery back to podium!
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

              // Lingering white chalk cloud drifting through arena
              const sinceHit = t - 1.36;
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

              // Tekken-style 3D orbit camera sweeping smoothly around the podium!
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
              // Normal Common/Uncommon/Rare smooth return to standoff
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
  }, [p1Fighter.vrmUrl, p1Fighter.rimHex, p2Fighter.vrmUrl, p2Fighter.rimHex]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
      {/* Crisp aspect-preserving HD anime stadium backdrop (never stretches on portrait or keyboard open) */}
      <img
        src={STAGE_BG_URL}
        alt="Tournament Arena"
        className="absolute inset-0 w-full h-full object-cover object-center"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-transparent to-slate-950/85" />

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
          background: 'radial-gradient(circle at 50% 45%, #ffffff, #fef08a 45%, rgba(244,63,94,0.85))',
        }}
      />

      {/* Arcade Slap Impact Callout Banner */}
      {banner.visible && (
        <div className="absolute inset-x-3 top-[17%] flex flex-col items-center text-center slam-in">
          <div
            className="font-black italic uppercase tracking-wider text-3xl sm:text-4xl leading-none"
            style={{
              color: banner.color,
              WebkitTextStroke: `2px ${banner.stroke}`,
              textShadow: '0 6px 22px rgba(0,0,0,0.85), 0 0 28px rgba(250,204,21,0.65)',
              transform: 'rotate(-5deg)',
            }}
          >
            {banner.title}
          </div>
          <div className="mt-1.5 px-3 py-0.5 rounded-full bg-slate-950/85 border border-amber-300/70 text-[11px] font-black uppercase tracking-wider text-amber-200 shadow-lg">
            {banner.sub}
          </div>
        </div>
      )}

      {/* Subtle Loading Indicator while 3D VRM fighters initialize */}
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="glass-hud px-4 py-2 rounded-full text-xs font-black uppercase tracking-wider text-amber-300 animate-pulse">
            ⚡ Loading 3D Anime Fighters...
          </div>
        </div>
      )}
    </div>
  );
};
