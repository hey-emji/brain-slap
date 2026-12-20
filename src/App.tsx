import React, { useEffect, useState } from 'react';
import { ArenaView } from './components/ArenaView';
import { DiscoveryDexModal } from './components/DiscoveryDexModal';
import { LobbyView, type StartDuelOptions } from './components/LobbyView';
import { LockerModal } from './components/LockerModal';
import { StoreModal } from './components/StoreModal';
import { audioEngine } from './engine/audioEngine';
import { preloadAllSprites } from './engine/spriteLoader';
import { loadProfile, saveProfile, type PlayerProfile } from './services/storage';

export const App: React.FC = () => {
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [soundOn, setSoundOn] = useState(true);
  const [duelOptions, setDuelOptions] = useState<StartDuelOptions | null>(null);
  const [activeModal, setActiveModal] = useState<'none' | 'locker' | 'dex' | 'store'>('none');

  useEffect(() => {
    preloadAllSprites();
  }, []);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  const handleToggleSound = () => {
    const next = !soundOn;
    audioEngine.enabled = next;
    setSoundOn(next);
    if (next) audioEngine.pop();
  };

  const handleUpdateProfile = (updater: (prev: PlayerProfile) => PlayerProfile) => {
    setProfile((prev) => updater(prev));
  };

  return (
    <div className="h-[100dvh] w-full bg-[#050811] flex justify-center overflow-hidden">
      {/* Full-bleed mobile viewport shell (edge-to-edge on phone, crisp 9:16 max-w-md on desktop) */}
      <div className="relative w-full max-w-[460px] h-full overflow-hidden shadow-2xl bg-[#070b14]">
        {duelOptions ? (
          <ArenaView
            key={`${duelOptions.mode}-${duelOptions.seed ?? 'quick'}`}
            options={duelOptions}
            profile={profile}
            soundOn={soundOn}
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
            onToggleSound={handleToggleSound}
            onUpdateProfile={handleUpdateProfile}
            onOpenLocker={() => {
              audioEngine.pop();
              setActiveModal('locker');
            }}
            onOpenDex={() => {
              audioEngine.pop();
              setActiveModal('dex');
            }}
            onOpenStore={() => {
              audioEngine.pop();
              setActiveModal('store');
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
            onClose={() => setActiveModal('none')}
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
      </div>
    </div>
  );
};

export default App;
