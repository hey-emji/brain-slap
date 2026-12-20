import React, { useEffect, useState } from 'react';
import { ArenaView } from './components/ArenaView';
import { DiscoveryDexModal } from './components/DiscoveryDexModal';
import { LobbyView, type StartDuelOptions } from './components/LobbyView';
import { LockerModal } from './components/LockerModal';
import { StoreModal } from './components/StoreModal';
import { TopHud } from './components/TopHud';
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
    <main className="min-h-screen py-3 px-3">
      <div className="max-w-md mx-auto space-y-3">
        <TopHud
          profile={profile}
          soundOn={soundOn}
          onToggleSound={handleToggleSound}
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
        />

        {duelOptions ? (
          <ArenaView
            key={`${duelOptions.mode}-${duelOptions.seed ?? 'quick'}`}
            options={duelOptions}
            profile={profile}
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
    </main>
  );
};

export default App;
