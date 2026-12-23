import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  AVATAR_PRESETS,
  BOTTOM_STYLES,
  EYE_COLORS,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  randomizeAvatar,
  SHOE_STYLES,
  SKIN_TONES,
  TOP_STYLES,
  VOICE_PACKS,
  type AvatarConfig,
  type GenderBody,
  type VoicePackId,
} from '../data/avatar';
import { audioEngine } from '../engine/audioEngine';
import {
  CC0HumanAvatar,
  loadCC0HumanBundle,
  type CC0HumanBundle,
} from '../engine/cc0HumanAvatar';
import { createVinylStudioEnv } from '../engine/m2mLibrary';
import { buildSlapRingStage } from '../engine/slapRingStage';
import { voiceEngine } from '../engine/voiceEngine';
import { createContactShadow } from '../engine/vrmRetargeter';
import { RefreshIcon, SlapHandIcon, SoundOnIcon } from './GameIcons';

interface AvatarCreatorModalProps {
  initialAvatar: AvatarConfig;
  initialVoiceId: VoicePackId;
  ownedVoices: VoicePackId[];
  isOnboarding?: boolean;
  onSave: (avatar: AvatarConfig, voiceId: VoicePackId) => void;
  onCancel?: () => void;
}

type CreatorTab = 'body' | 'face' | 'outfit' | 'voice';

export const AvatarCreatorModal: React.FC<AvatarCreatorModalProps> = ({
  initialAvatar,
  initialVoiceId,
  ownedVoices,
  isOnboarding = false,
  onSave,
  onCancel,
}) => {
  const [draft, setDraft] = useState<AvatarConfig>(() => ({ ...initialAvatar }));
  const [voiceId, setVoiceId] = useState<VoicePackId>(initialVoiceId);
  const [tab, setTab] = useState<CreatorTab>('body');
  const [bundleReady, setBundleReady] = useState(false);
  const [zoomMode, setZoomMode] = useState<'auto' | 'face' | 'body'>('auto');

  const mountRef = useRef<HTMLDivElement | null>(null);
  const bundleRef = useRef<CC0HumanBundle | null>(null);
  const avatarRef = useRef<CC0HumanAvatar | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const yawRef = useRef(0.18);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });
  const slapTestTimerRef = useRef(0);
  const focusFaceRef = useRef(false);

  const isFaceView = zoomMode === 'face' || (zoomMode === 'auto' && tab === 'face');
  focusFaceRef.current = isFaceView;

  // 1. Mount persistent 3D Studio Preview Scene
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    let rafId = 0;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x131827);
    scene.fog = new THREE.Fog(0x131827, 7.5, 16);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      32,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.08,
      40
    );
    camera.position.set(0, 1.12, 3.85);
    const camLookTarget = new THREE.Vector3(0, 0.94, 0);
    const desiredCamPos = new THREE.Vector3(0, 1.12, 3.85);
    const desiredLook = new THREE.Vector3(0, 0.94, 0);
    const headPos = new THREE.Vector3(0, 1.56, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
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
    const key = new THREE.DirectionalLight(0xfff4e6, 2.0);
    key.position.set(2.0, 4.2, 3.8);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0x88b8ff, 0.75);
    fill.position.set(-3.2, 2.2, 2.6);
    scene.add(fill);

    const rimR = new THREE.DirectionalLight(0xffb860, 1.05);
    rimR.position.set(2.4, 2.6, -3.0);
    scene.add(rimR);

    const stage = buildSlapRingStage({ includePodium: false });
    scene.add(stage.group);

    const shadow = createContactShadow(0.45);
    scene.add(shadow);

    const handleResize = () => {
      if (!mount || disposed) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const obs = new ResizeObserver(handleResize);
    obs.observe(mount);

    void loadCC0HumanBundle().then((b) => {
      if (disposed) return;
      bundleRef.current = b;
      const initialAv = new CC0HumanAvatar(initialAvatar, b, 1);
      initialAv.root.rotation.y = yawRef.current;
      initialAv.play('Idle_Relaxed', { loop: true, fadeIn: 0 });
      initialAv.setExpression('neutral');
      initialAv.update(0.016, { ground: true, floorY: 0 });
      scene.add(initialAv.root);
      avatarRef.current = initialAv;
      void initialAv.waitUntilReady().then(() => {
        if (!disposed) setBundleReady(true);
      });
    });

    let lastNow = performance.now();
    let elapsed = 0;
    const animate = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      elapsed += dt;

      stage.update(elapsed, 0.12);

      const av = avatarRef.current;
      if (av) {
        av.root.rotation.y = yawRef.current;
        if (slapTestTimerRef.current > 0) {
          slapTestTimerRef.current = Math.max(0, slapTestTimerRef.current - dt);
          av.setExpression('angry');
          av.update(dt, {
            ground: true,
            floorY: 0,
            postMixerPose: () => av.applyOpenPalm('both', 1.0),
          });
          if (slapTestTimerRef.current === 0) {
            av.play('Idle_Relaxed', { loop: true, fadeIn: 0.25 });
            av.setExpression('neutral');
          }
        } else {
          av.setExpression('neutral');
          av.update(dt, { ground: true, floorY: 0 });
        }

        // Smooth camera zoom between Face Portrait & Full Body (scales dynamically with fighter height!)
        const headBone = av.bones.get('head');
        if (headBone) headBone.getWorldPosition(headPos);
        if (focusFaceRef.current && slapTestTimerRef.current <= 0) {
          desiredCamPos.set(0.03, headPos.y + 0.09, 0.82);
          desiredLook.set(0, headPos.y + 0.09, 0);
        } else {
          const totalH = headPos.y + 0.24;
          const midY = totalH * 0.52;
          const dist = Math.max(4.25, totalH * 2.55);
          desiredCamPos.set(0, midY + 0.14, dist);
          desiredLook.set(0, midY + 0.04, 0);
        }
      }

      const camLerp = 1 - Math.exp(-12 * dt);
      camera.position.lerp(desiredCamPos, camLerp);
      camLookTarget.lerp(desiredLook, camLerp);
      camera.lookAt(camLookTarget);
      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      obs.disconnect();
      if (avatarRef.current) {
        scene.remove(avatarRef.current.root);
        avatarRef.current.dispose();
        avatarRef.current = null;
      }
      stage.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  // 2. Zero-flicker real-time morph, joint, color & outfit sync (<1ms for sliders!)
  useEffect(() => {
    const av = avatarRef.current;
    if (!av) return;
    void av.applyConfig(draft);
  }, [bundleReady, draft]);

  const patch = <K extends keyof AvatarConfig>(key: K, val: AvatarConfig[K]) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
  };

  const handleSlapTest = () => {
    audioEngine.whoosh();
    voiceEngine.speakSlap(voiceId, true);
    const av = avatarRef.current;
    if (av) {
      slapTestTimerRef.current = 0.88;
      av.play('Slap_Forehand', {
        loop: false,
        fadeIn: 0.08,
        timeScale: 1.05,
        forceRestart: true,
        clampWhenFinished: true,
      });
      av.triggerImpactSquash(0.4, 1);
    }
  };

  const handleRandomize = () => {
    audioEngine.pop();
    setDraft((prev) => randomizeAvatar(prev.name));
  };

  return (
    <div className="fixed inset-0 z-[95] bg-[#080c17] flex flex-col overflow-hidden select-none">
      {/* TOP LIVE 3D LIKENESS STAGE (44% height, drag to spin 360°, auto-zooms to Face!) */}
      <div
        className="relative w-full h-[43%] min-h-[250px] shrink-0 overflow-hidden border-b-2 border-amber-400/50"
        onPointerDown={(e) => {
          dragRef.current = { active: true, lastX: e.clientX };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.lastX;
          dragRef.current.lastX = e.clientX;
          yawRef.current += dx * 0.012;
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
        onPointerLeave={() => {
          dragRef.current.active = false;
        }}
      >
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {!bundleReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 pointer-events-none">
            <div className="broadcast-plate chamfer-sm px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-amber-300 animate-pulse">
              Loading 3D Likeness Studio...
            </div>
          </div>
        )}

        {/* Header Bar */}
        <div className="absolute inset-x-0 top-0 p-3 flex items-center justify-between pointer-events-none">
          <div className="broadcast-plate-gold chamfer-sm px-3 py-1">
            <div className="font-display italic text-xs tracking-wider text-amber-300 uppercase">
              {isOnboarding ? 'STEP 1 // BUILD YOUR LIKENESS' : '3D FIGHTER STUDIO'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={() => {
                audioEngine.pop();
                setZoomMode((z) => (z === 'face' || (z === 'auto' && tab === 'face') ? 'body' : 'face'));
              }}
              className="broadcast-plate chamfer-sm px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-200 hover:text-white cursor-pointer"
            >
              {isFaceView ? 'Full Body' : 'Zoom Face'}
            </button>
            <button
              type="button"
              onClick={handleRandomize}
              className="broadcast-plate chamfer-sm px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshIcon className="w-3.5 h-3.5" />
              <span>Random</span>
            </button>
            <button
              type="button"
              onClick={handleSlapTest}
              className="arcade-btn-strike px-2.5 py-1.5 text-[10px] inline-flex items-center gap-1"
            >
              <SlapHandIcon className="w-3.5 h-3.5" />
              <span>Slap</span>
            </button>
          </div>
        </div>

        {/* Starter Preset Pills + Drag Hint */}
        <div className="absolute inset-x-0 bottom-2 px-3 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {AVATAR_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  audioEngine.pop();
                  setDraft({ ...preset.config, name: draft.name || preset.config.name });
                  if (ownedVoices.includes(preset.voiceId)) setVoiceId(preset.voiceId);
                }}
                className="px-2 py-1 bg-slate-950/85 border border-white/25 hover:border-amber-400 text-[10px] font-bold uppercase tracking-wider text-slate-200 shrink-0 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
          <span className="text-[9px] font-bold uppercase tracking-widest text-slate-300/80 shrink-0 hidden sm:inline">
            Drag to spin
          </span>
        </div>
      </div>

      {/* CATEGORY TABS */}
      <div className="grid grid-cols-4 bg-[#0d1324] border-b border-white/15 shrink-0">
        {(
          [
            ['body', 'BODY'],
            ['face', 'FACE & HAIR'],
            ['outfit', 'OUTFIT'],
            ['voice', 'VOICE'],
          ] as Array<[CreatorTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              audioEngine.pop();
              setZoomMode('auto');
              setTab(id);
            }}
            className={`py-2.5 text-[11px] font-display italic tracking-wider uppercase transition cursor-pointer ${
              tab === id
                ? 'bg-amber-400 text-[#090d18] shadow-inner'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* SCROLLABLE CONTROLS */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 bg-[#090d18]">
        {tab === 'body' && (
          <>
            {/* Fighter Name */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
                Fighter Name
              </label>
              <input
                type="text"
                maxLength={14}
                value={draft.name}
                onChange={(e) => patch('name', e.target.value.toUpperCase())}
                placeholder="ENTER NAME..."
                className="w-full px-3 py-2 bg-slate-950 border-2 border-white/20 text-white font-display italic text-sm tracking-wider uppercase focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* Gender / Frame */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                Frame / Gender
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['masculine', 'feminine', 'neutral'] as GenderBody[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      audioEngine.pop();
                      patch('gender', g);
                    }}
                    className={`py-2 text-xs font-bold uppercase tracking-wider border-2 cursor-pointer ${
                      draft.gender === g
                        ? 'bg-cyan-400/20 border-cyan-400 text-white'
                        : 'bg-slate-950 border-white/15 text-slate-400'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            {/* REAL-TIME SCULPTED BODY SLIDERS */}
            <div className="grid grid-cols-1 gap-3 bg-slate-950/75 border border-white/10 p-3">
              {[
                { key: 'weight' as const, label: 'Body Weight', left: 'Skinny', right: 'Heavy' },
                { key: 'muscle' as const, label: 'Muscle Build', left: '0 Muscle', right: 'Jacked' },
                { key: 'height' as const, label: 'Height', left: 'Short', right: 'Tall' },
                { key: 'age' as const, label: 'Age', left: 'Young', right: 'Mature' },
                { key: 'handSize' as const, label: 'Slap Hand Size', left: 'Natural', right: 'Heavy Palm' },
              ].map((sl) => (
                <div key={sl.key} className="space-y-1">
                  <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider">
                    <span className="text-white">{sl.label}</span>
                    <span className="text-amber-300 tabular-nums">{draft[sl.key]}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draft[sl.key]}
                    onChange={(e) => patch(sl.key, Number(e.target.value))}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                  <div className="flex justify-between text-[9px] font-semibold text-slate-400 uppercase">
                    <span>{sl.left}</span>
                    <span>{sl.right}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Skin Tone */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                Skin Tone
              </div>
              <div className="flex flex-wrap gap-2">
                {SKIN_TONES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      audioEngine.pop();
                      patch('skinTone', hex);
                    }}
                    className={`w-8 h-8 rounded-full border-2 cursor-pointer transition-transform ${
                      draft.skinTone === hex ? 'border-amber-400 scale-115 shadow-lg' : 'border-white/25'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Skin tone ${hex}`}
                  />
                ))}
              </div>
            </div>
          </>
        )}

        {tab === 'face' && (
          <>
            {/* Hair Style */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                Hairstyle
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {HAIR_STYLES.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      audioEngine.pop();
                      patch('hairStyle', h.id);
                    }}
                    className={`py-2 text-[10px] font-bold uppercase tracking-wider border cursor-pointer ${
                      draft.hairStyle === h.id
                        ? 'bg-amber-400/20 border-amber-400 text-white'
                        : 'bg-slate-950 border-white/15 text-slate-300'
                    }`}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Hair Color & Eye Color */}
            <div className="grid grid-cols-1 gap-3">
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                  Hair &amp; Brow Color
                </div>
                <div className="flex flex-wrap gap-2">
                  {HAIR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => {
                        audioEngine.pop();
                        patch('hairColor', hex);
                      }}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                        draft.hairColor === hex ? 'border-amber-400 scale-115' : 'border-white/25'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                  Eye Color
                </div>
                <div className="flex flex-wrap gap-2">
                  {EYE_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => {
                        audioEngine.pop();
                        patch('eyeColor', hex);
                      }}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                        draft.eyeColor === hex ? 'border-amber-400 scale-115' : 'border-white/25'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* REAL SCULPTED FACIAL LIKENESS MORPHS */}
            <div className="grid grid-cols-1 gap-3 bg-slate-950/75 border border-white/10 p-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
                Sculpt Your Face Likeness
              </div>
              {[
                { key: 'jawWidth' as const, label: 'Jaw Width', left: 'Narrow', right: 'Strong' },
                { key: 'chinShape' as const, label: 'Chin', left: 'Soft', right: 'Prominent' },
                { key: 'cheekbones' as const, label: 'Cheekbones', left: 'Flat', right: 'Defined' },
                { key: 'eyeSize' as const, label: 'Eye Size', left: 'Smaller', right: 'Larger' },
                { key: 'eyeTilt' as const, label: 'Eye Tilt', left: 'Down', right: 'Upturned' },
                { key: 'noseWidth' as const, label: 'Nose Width', left: 'Slim', right: 'Broad' },
                { key: 'noseLength' as const, label: 'Nose Length', left: 'Short', right: 'Long' },
                { key: 'lipFullness' as const, label: 'Lips', left: 'Thin', right: 'Full' },
                { key: 'mouthWidth' as const, label: 'Mouth Width', left: 'Narrow', right: 'Wide' },
              ].map((sl) => (
                <div key={sl.key} className="space-y-0.5">
                  <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider">
                    <span className="text-white">{sl.label}</span>
                    <span className="text-cyan-300 tabular-nums">{draft[sl.key]}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draft[sl.key]}
                    onChange={(e) => patch(sl.key, Number(e.target.value))}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                  <div className="flex justify-between text-[9px] font-semibold text-slate-500 uppercase">
                    <span>{sl.left}</span>
                    <span>{sl.right}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'outfit' && (
          <>
            {/* Top */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                Top Style
              </div>
              <div className="grid grid-cols-5 gap-1">
                {TOP_STYLES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      audioEngine.pop();
                      patch('topStyle', t.id);
                    }}
                    className={`py-2 text-[9px] font-bold uppercase border cursor-pointer ${
                      draft.topStyle === t.id
                        ? 'bg-amber-400/20 border-amber-400 text-white'
                        : 'bg-slate-950 border-white/15 text-slate-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {OUTFIT_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      audioEngine.pop();
                      patch('topColor', hex);
                    }}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                      draft.topColor === hex ? 'border-amber-400 scale-115' : 'border-white/25'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {/* Bottoms */}
            <div className={`space-y-1.5 ${draft.topStyle === 'dress' ? 'opacity-40 pointer-events-none' : ''}`}>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                Bottoms {draft.topStyle === 'dress' ? '(Covered by Dress)' : ''}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {BOTTOM_STYLES.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      audioEngine.pop();
                      patch('bottomStyle', b.id);
                    }}
                    className={`py-2 text-[10px] font-bold uppercase border cursor-pointer ${
                      draft.bottomStyle === b.id
                        ? 'bg-cyan-400/20 border-cyan-400 text-white'
                        : 'bg-slate-950 border-white/15 text-slate-300'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {OUTFIT_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      audioEngine.pop();
                      patch('bottomColor', hex);
                    }}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                      draft.bottomColor === hex ? 'border-amber-400 scale-115' : 'border-white/25'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {/* Shoes */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                Footwear
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {SHOE_STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      audioEngine.pop();
                      patch('shoeStyle', s.id);
                    }}
                    className={`py-2 text-[10px] font-bold uppercase border cursor-pointer ${
                      draft.shoeStyle === s.id
                        ? 'bg-amber-400/20 border-amber-400 text-white'
                        : 'bg-slate-950 border-white/15 text-slate-300'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {OUTFIT_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      audioEngine.pop();
                      patch('shoeColor', hex);
                    }}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                      draft.shoeColor === hex ? 'border-amber-400 scale-115' : 'border-white/25'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </>
        )}

        {tab === 'voice' && (
          <div className="space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
              Choose Fighter Voice (Unlock More in Shop!)
            </div>
            {VOICE_PACKS.map((vp) => {
              const owned = ownedVoices.includes(vp.id);
              const selected = voiceId === vp.id;
              return (
                <div
                  key={vp.id}
                  className={`p-2.5 border-2 flex items-center justify-between gap-2 ${
                    selected
                      ? 'bg-amber-400/15 border-amber-400'
                      : owned
                      ? 'bg-slate-950 border-white/15'
                      : 'bg-slate-950/60 border-white/10 opacity-75'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display italic text-sm text-white leading-tight">
                      {vp.name}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-400">
                      {vp.tone}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => voiceEngine.speakIntro(vp.id)}
                      className="px-2 py-1 bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 text-[10px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                    >
                      <SoundOnIcon className="w-3 h-3" />
                      <span>Test</span>
                    </button>
                    {owned ? (
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.pop();
                          setVoiceId(vp.id);
                          voiceEngine.speakIntro(vp.id);
                        }}
                        className={`px-2.5 py-1 text-[10px] font-bold uppercase cursor-pointer ${
                          selected ? 'bg-amber-400 text-[#090d18]' : 'arcade-btn-steel'
                        }`}
                      >
                        {selected ? 'Active' : 'Use'}
                      </button>
                    ) : (
                      <span className="px-2 py-1 text-[9px] font-bold uppercase text-amber-300 bg-slate-900 border border-amber-400/30">
                        Shop · {vp.price}c
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* FOOTER ACTION BAR */}
      <div className="p-3 bg-[#0d1324] border-t border-white/15 flex items-center gap-2 shrink-0">
        {!isOnboarding && onCancel && (
          <button
            type="button"
            onClick={() => {
              audioEngine.pop();
              onCancel();
            }}
            className="arcade-btn-steel px-4 py-3 text-xs"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            audioEngine.confirm();
            onSave({ ...draft, name: draft.name.trim() || 'STRIKER' }, voiceId);
          }}
          className="flex-1 arcade-btn-primary py-3 text-sm tracking-wider"
        >
          {isOnboarding ? 'ENTER THE SLAP RING!' : 'SAVE FIGHTER'}
        </button>
      </div>
    </div>
  );
};
