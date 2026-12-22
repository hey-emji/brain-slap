import React, { useEffect, useState } from 'react';
import { audioEngine } from '../engine/audioEngine';
import { BoltIcon, RosterIcon, SlapHandIcon } from './GameIcons';

interface BootIntroOverlayProps {
  showOnboardingAfter: boolean;
  startAtOnboarding?: boolean;
  onFinish: (completedOnboarding: boolean) => void;
}

const SLIDES = [
  {
    eyebrow: 'HOW TO PLAY · 1 / 3',
    title: 'OUT-WEIRD YOUR RIVAL',
    body: 'Both fighters get the same everyday prompt—like "Name a Volcano" or "Name a Car Brand." Common answers barely tap. Rare answers deal massive damage!',
    badge: 'RARER WORD = HEAVIER SLAP',
    accent: '#ffc400',
    icon: 'slap' as const,
  },
  {
    eyebrow: 'HOW TO PLAY · 2 / 3',
    title: 'DROP THE PODIUM. SLAP!',
    body: 'Beat your rival\'s rarity score in 10 seconds. The center podium drops into the floor, your fighter walks right up, and lands an open-palm slap.',
    badge: '5 SLAP STYLES · 6 REACTIONS',
    accent: '#00e5ff',
    icon: 'bolt' as const,
  },
  {
    eyebrow: 'HOW TO PLAY · 3 / 3',
    title: 'UNLEASH K.O. FINISHERS',
    body: 'Drop rival HP to zero to trigger a cinematic Special K.O. Finisher! Unlock all 6 voiced fighters, each with their own personality sheet and voice.',
    badge: '6 VOICED FIGHTERS · 4 FINISHERS',
    accent: '#ff2a55',
    icon: 'roster' as const,
  },
];

export const BootIntroOverlay: React.FC<BootIntroOverlayProps> = ({
  showOnboardingAfter,
  startAtOnboarding = false,
  onFinish,
}) => {
  const [stage, setStage] = useState<'studio' | 'title' | 'onboarding'>(
    startAtOnboarding ? 'onboarding' : 'studio'
  );
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    if (stage === 'studio') {
      const id = window.setTimeout(() => setStage('title'), 2350);
      return () => window.clearTimeout(id);
    }
    if (stage === 'title') {
      const id = window.setTimeout(() => {
        if (showOnboardingAfter) {
          setStage('onboarding');
        } else {
          onFinish(false);
        }
      }, 1750);
      return () => window.clearTimeout(id);
    }
  }, [stage, showOnboardingAfter, onFinish]);

  if (stage === 'studio') {
    return (
      <button
        type="button"
        onClick={() => {
          audioEngine.pop();
          setStage('title');
        }}
        className="fixed inset-0 z-[90] bg-[#050812] flex flex-col items-center justify-center p-8 cursor-pointer select-none overflow-hidden"
        aria-label="Studio splash intro"
      >
        {/* Subtle warm studio spotlight */}
        <div
          className="absolute w-72 h-72 rounded-full blur-3xl opacity-25 pointer-events-none"
          style={{ background: 'radial-gradient(circle, #ff6b2b 0%, transparent 72%)' }}
        />

        <div className="relative z-10 flex flex-col items-center gap-5 slam-in">
          <img
            src="/assets/studio-logo.png"
            alt="HEY EMJI"
            className="w-52 max-w-[66vw] h-auto object-contain drop-shadow-[0_0_28px_rgba(255,255,255,0.28)]"
          />
          <div className="text-[11px] font-bold tracking-[0.42em] uppercase text-slate-400">
            PRESENTS
          </div>
        </div>

        <span className="absolute bottom-6 text-[10px] font-bold tracking-[0.25em] uppercase text-slate-500">
          TAP TO SKIP
        </span>
      </button>
    );
  }

  if (stage === 'title') {
    return (
      <button
        type="button"
        onClick={() => {
          audioEngine.confirm();
          if (showOnboardingAfter) setStage('onboarding');
          else onFinish(false);
        }}
        className="fixed inset-0 z-[90] bg-[#060913] flex flex-col items-center justify-center p-6 cursor-pointer select-none overflow-hidden"
        aria-label="Brain Slap title intro"
      >
        <div
          className="absolute inset-0 opacity-30 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(255,196,0,0.45) 0%, rgba(255,42,85,0.16) 42%, transparent 72%)',
          }}
        />
        <div className="relative z-10 text-center space-y-3 slam-in">
          <div className="inline-flex items-center justify-center w-16 h-16 chamfer-md bg-gradient-to-br from-[#ffe53b] to-[#ff6b00] text-[#090d18] shadow-[0_0_32px_rgba(255,196,0,0.55)]">
            <SlapHandIcon className="w-9 h-9" />
          </div>
          <h1 className="logo-stroke text-5xl text-white leading-none">
            BRAIN <span className="text-[#ffc400]">SLAP!</span>
          </h1>
          <div className="text-xs font-bold tracking-[0.32em] uppercase text-cyan-300">
            RARE-WORD SLAP ARENA
          </div>
        </div>

        <span className="absolute bottom-6 text-[10px] font-bold tracking-[0.25em] uppercase text-slate-500">
          TAP TO CONTINUE
        </span>
      </button>
    );
  }

  const slide = SLIDES[slideIdx];
  const isLast = slideIdx === SLIDES.length - 1;

  return (
    <div className="fixed inset-0 z-[90] bg-[#050812]/96 backdrop-blur-md flex flex-col items-center justify-between p-5 select-none">
      {/* Top skip row */}
      <div className="w-full max-w-sm flex items-center justify-between pt-2">
        <img
          src="/assets/studio-logo.png"
          alt="HEY EMJI"
          className="h-6 w-auto opacity-80"
        />
        <button
          type="button"
          onClick={() => {
            audioEngine.back();
            onFinish(true);
          }}
          className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400 hover:text-white cursor-pointer"
        >
          Skip
        </button>
      </div>

      {/* Main Onboarding Card */}
      <div key={slideIdx} className="w-full max-w-sm broadcast-plate-gold chamfer-md p-6 space-y-5 text-center slam-in">
        <div className="text-[10px] font-bold tracking-[0.28em] uppercase text-amber-300">
          {slide.eyebrow}
        </div>

        <div
          className="mx-auto w-20 h-20 chamfer-md border-2 flex items-center justify-center shadow-xl"
          style={{
            borderColor: slide.accent,
            background: `linear-gradient(135deg, ${slide.accent}28, #090d18)`,
            color: slide.accent,
          }}
        >
          {slide.icon === 'slap' && <SlapHandIcon className="w-10 h-10" />}
          {slide.icon === 'bolt' && <BoltIcon className="w-10 h-10" />}
          {slide.icon === 'roster' && <RosterIcon className="w-10 h-10" />}
        </div>

        <div className="space-y-2.5">
          <h2 className="font-display italic text-2xl text-white leading-tight">
            {slide.title}
          </h2>
          <p className="text-sm text-slate-200 leading-relaxed font-medium">
            {slide.body}
          </p>
        </div>

        {slideIdx === 0 && (
          <div className="grid grid-cols-5 gap-1 pt-1 text-[9px] font-bold uppercase tracking-wider">
            <div className="py-1.5 bg-slate-800 text-slate-300">Common</div>
            <div className="py-1.5 bg-teal-900/80 text-teal-200">Uncommon</div>
            <div className="py-1.5 bg-cyan-900/80 text-cyan-200">Rare</div>
            <div className="py-1.5 bg-orange-900/80 text-orange-200">Epic</div>
            <div className="py-1.5 bg-amber-500 text-slate-950">Mythic!</div>
          </div>
        )}

        <div
          className="inline-block px-3 py-1 bg-slate-950 border text-[10px] font-bold uppercase tracking-[0.2em]"
          style={{ borderColor: `${slide.accent}80`, color: slide.accent }}
        >
          {slide.badge}
        </div>
      </div>

      {/* Bottom Progress Dots + CTA */}
      <div className="w-full max-w-sm space-y-4 pb-3">
        <div className="flex items-center justify-center gap-2">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                audioEngine.pop();
                setSlideIdx(i);
              }}
              aria-label={`Go to slide ${i + 1}`}
              className={`h-2 transition-all cursor-pointer ${
                i === slideIdx ? 'w-8 bg-amber-400' : 'w-2 bg-slate-600'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            if (isLast) {
              audioEngine.confirm();
              onFinish(true);
            } else {
              audioEngine.pop();
              setSlideIdx((i) => i + 1);
            }
          }}
          className="arcade-btn-strike w-full py-3.5 text-sm"
        >
          {isLast ? "LET'S SLAP!" : 'NEXT ▸'}
        </button>
      </div>
    </div>
  );
};
