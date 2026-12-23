import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArenaView } from './components/ArenaView';
import { AvatarCreatorModal } from './components/AvatarCreatorModal';
import { BootIntroOverlay } from './components/BootIntroOverlay';
import { DiscoveryDexModal } from './components/DiscoveryDexModal';
import { LobbyView, type StartDuelOptions } from './components/LobbyView';
import { LockerModal } from './components/LockerModal';
import { StoreModal } from './components/StoreModal';
import type { AvatarConfig, VoicePackId } from './data/avatar';
import { audioEngine } from './engine/audioEngine';
import { preloadCC0HumanBundle } from './engine/cc0HumanAvatar';
import { voiceEngine } from './engine/voiceEngine';
import { exitNativeApp, useAndroidBackButton } from './hooks/useAndroidBackButton';
import { useViewportMetrics } from './hooks/useViewportMetrics';
import { loadProfile, saveProfile, type PlayerProfile } from './services/storage';

export const App: React.FC = () => {
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [soundOn, setSoundOn] = useState(true);
  const [bootState, setBootState] = useState<'boot' | 'guide' | 'creator_onboard' | 'done'>('boot');
  const [duelOptions, setDuelOptions] = useState<StartDuelOptions | null>(null);
  const [activeModal, setActiveModal] = useState<'none' | 'locker' | 'creator' | 'dex' | 'store'>('none');
  const [exitToastVisible, setExitToastVisible] = useState(false);

  const lobbyBackInterceptorRef = useRef<(() => boolean) | null>(null);
  const arenaBackInterceptorRef = useRef<(() => boolean) | null>(null);
  const lastBackPressRef = useRef<number>(0);
  const exitToastTimerRef = useRef<number | null>(null);

  const viewport = useViewportMetrics();

  // Preload native CC0 Mesh2Motion animation pack + player's active neural voice pack right at boot!
  useEffect(() => {
    preloadCC0HumanBundle();
    voiceEngine.preloadFighter(profile.voiceId);
  }, [profile.voiceId]);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  const handleBackAction = useCallback(() => {
    if (bootState === 'guide') {
      audioEngine.back();
      setBootState('done');
      return;
    }
    if (bootState === 'creator_onboard') {
      return;
    }

    if (activeModal !== 'none') {
      audioEngine.pop();
      setActiveModal('none');
      return;
    }

    if (duelOptions) {
      if (arenaBackInterceptorRef.current?.()) {
        return;
      }
      setDuelOptions(null);
      return;
    }

    if (lobbyBackInterceptorRef.current?.()) {
      return;
    }

    const now = Date.now();
    if (now - lastBackPressRef.current < 2200) {
      void exitNativeApp();
      return;
    }
    lastBackPressRef.current = now;
    setExitToastVisible(true);
    if (exitToastTimerRef.current) window.clearTimeout(exitToastTimerRef.current);
    exitToastTimerRef.current = window.setTimeout(() => {
      setExitToastVisible(false);
    }, 2200);
  }, [activeModal, bootState, duelOptions]);

  useAndroidBackButton(handleBackAction);

  const handleToggleSound = () => {
    const next = !soundOn;
    audioEngine.enabled = next;
    if (!next) voiceEngine.stop();
    setSoundOn(next);
    if (next) audioEngine.pop();
  };

  const handleUpdateProfile = (updater: (prev: PlayerProfile) => PlayerProfile) => {
    setProfile((prev) => updater(prev));
  };

  const handleBootFinish = useCallback(
    (completedOnboarding: boolean) => {
      if (completedOnboarding) {
        setProfile((prev) => ({ ...prev, hasSeenOnboarding: true }));
      }
      if (!profile.hasCreatedAvatar && bootState !== 'guide') {
        setBootState('creator_onboard');
      } else {
        setBootState('done');
      }
    },
    [bootState, profile.hasCreatedAvatar]
  );

  const handleSaveAvatar = useCallback(
    (avatar: AvatarConfig, voiceId: VoicePackId) => {
      setProfile((prev) => ({
        ...prev,
        avatar,
        voiceId,
        hasCreatedAvatar: true,
        hasSeenOnboarding: true,
      }));
      if (bootState === 'creator_onboard') {
        setBootState('done');
      } else {
        setActiveModal('none');
      }
    },
    [bootState]
  );

  return (
    <div
      className="fixed inset-x-0 top-0 w-full bg-[#050811] flex justify-center overflow-hidden"
      style={{ height: `${viewport.height}px` }}
    >
      <div className="relative w-full max-w-[460px] h-full overflow-hidden shadow-2xl bg-[#070b14]">
        {duelOptions ? (
          <ArenaView
            key={`${duelOptions.mode}-${duelOptions.seed ?? 'quick'}`}
            options={duelOptions}
            profile={profile}
            soundOn={soundOn}
            viewport={viewport}
            backInterceptorRef={arenaBackInterceptorRef}
            onToggleSound={handleToggleSound}
            onUpdateProfile={handleUpdateProfile}
            onExit={() => {
              audioEngine.pop();
              setDuelOptions(null);
            }}
            onOpenStore={() => {
              setDuelOptions(null);
              setActiveModal('store');
            }}
          />
        ) : (
          <LobbyView
            profile={profile}
            soundOn={soundOn}
            backInterceptorRef={lobbyBackInterceptorRef}
            onToggleSound={handleToggleSound}
            onUpdateProfile={handleUpdateProfile}
            onOpenLocker={() => {
              audioEngine.pop();
              setActiveModal('locker');
            }}
            onOpenCreator={() => {
              audioEngine.pop();
              setActiveModal('creator');
            }}
            onOpenDex={() => {
              audioEngine.pop();
              setActiveModal('dex');
            }}
            onOpenStore={() => {
              audioEngine.pop();
              setActiveModal('store');
            }}
            onOpenGuide={() => {
              audioEngine.pop();
              setBootState('guide');
            }}
            onStartDuel={(opts) => {
              audioEngine.pop();
              setDuelOptions(opts);
            }}
          />
        )}

        {activeModal === 'locker' && (
          <LockerModal
            profile={profile}
            onUpdateProfile={handleUpdateProfile}
            onOpenCreator={() => setActiveModal('creator')}
            onClose={() => setActiveModal('none')}
          />
        )}

        {activeModal === 'creator' && (
          <AvatarCreatorModal
            initialAvatar={profile.avatar}
            initialVoiceId={profile.voiceId}
            ownedVoices={profile.ownedVoices}
            onSave={handleSaveAvatar}
            onCancel={() => setActiveModal('none')}
          />
        )}

        {activeModal === 'dex' && (
          <DiscoveryDexModal profile={profile} onClose={() => setActiveModal('none')} />
        )}

        {activeModal === 'store' && (
          <StoreModal
            profile={profile}
            onUpdateProfile={handleUpdateProfile}
            onClose={() => setActiveModal('none')}
          />
        )}

        {(bootState === 'boot' || bootState === 'guide') && (
          <BootIntroOverlay
            showOnboardingAfter={!profile.hasSeenOnboarding}
            startAtOnboarding={bootState === 'guide'}
            onFinish={handleBootFinish}
          />
        )}

        {bootState === 'creator_onboard' && (
          <AvatarCreatorModal
            initialAvatar={profile.avatar}
            initialVoiceId={profile.voiceId}
            ownedVoices={profile.ownedVoices}
            isOnboarding
            onSave={handleSaveAvatar}
          />
        )}

        {exitToastVisible && (
          <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[100] pointer-events-none slam-in">
            <div className="glass-hud px-4 py-2 rounded-full border-amber-400/60 text-xs font-black tracking-wide text-amber-200 whitespace-nowrap shadow-xl">
              Press Back again to exit Brain Slap
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;
