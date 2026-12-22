import React, { useState } from 'react';
import {
  SLAP_MOVES,
  TAUNT_MOVES,
  VOICE_PACKS,
  type SlapMoveId,
  type TauntMoveId,
  type VoicePackId,
} from '../data/avatar';
import { ULTIMATES, type UltimateId } from '../data/fighters';
import { audioEngine } from '../engine/audioEngine';
import { voiceEngine } from '../engine/voiceEngine';
import type { PlayerProfile } from '../services/storage';
import { BoltIcon, CoinIcon, RosterIcon, SlapHandIcon, SoundOnIcon } from './GameIcons';

interface LockerModalProps {
  profile: PlayerProfile;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onOpenCreator: () => void;
  onClose: () => void;
}

type ShopTab = 'slaps' | 'taunts' | 'voices' | 'finishers';

export const LockerModal: React.FC<LockerModalProps> = ({
  profile,
  onUpdateProfile,
  onOpenCreator,
  onClose,
}) => {
  const [tab, setTab] = useState<ShopTab>('slaps');

  const buyOrEquipSlap = (id: SlapMoveId, price: number) => {
    if (profile.ownedSlapMoves.includes(id)) {
      audioEngine.pop();
      onUpdateProfile((prev) => ({ ...prev, slapMoveId: id }));
    } else if (profile.coins >= price) {
      audioEngine.confirm();
      onUpdateProfile((prev) => ({
        ...prev,
        coins: prev.coins - price,
        ownedSlapMoves: [...prev.ownedSlapMoves, id],
        slapMoveId: id,
      }));
    } else {
      audioEngine.back();
    }
  };

  const buyOrEquipTaunt = (id: TauntMoveId, price: number) => {
    if (profile.ownedTaunts.includes(id)) {
      audioEngine.pop();
      onUpdateProfile((prev) => ({ ...prev, tauntId: id }));
    } else if (profile.coins >= price) {
      audioEngine.confirm();
      onUpdateProfile((prev) => ({
        ...prev,
        coins: prev.coins - price,
        ownedTaunts: [...prev.ownedTaunts, id],
        tauntId: id,
      }));
    } else {
      audioEngine.back();
    }
  };

  const buyOrEquipVoice = (id: VoicePackId, price: number) => {
    voiceEngine.speakIntro(id);
    if (profile.ownedVoices.includes(id)) {
      audioEngine.pop();
      onUpdateProfile((prev) => ({ ...prev, voiceId: id }));
    } else if (profile.coins >= price) {
      audioEngine.confirm();
      onUpdateProfile((prev) => ({
        ...prev,
        coins: prev.coins - price,
        ownedVoices: [...prev.ownedVoices, id],
        voiceId: id,
      }));
    } else {
      audioEngine.back();
    }
  };

  const buyOrEquipUlt = (id: UltimateId, price: number) => {
    voiceEngine.speakUltimate(profile.voiceId, id);
    if (profile.ownedUlts.includes(id)) {
      audioEngine.pop();
      onUpdateProfile((prev) => ({ ...prev, ultId: id }));
    } else if (profile.coins >= price) {
      audioEngine.confirm();
      onUpdateProfile((prev) => ({
        ...prev,
        coins: prev.coins - price,
        ownedUlts: [...prev.ownedUlts, id],
        ultId: id,
      }));
    } else {
      audioEngine.back();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/88 backdrop-blur-sm flex items-center justify-center p-3.5">
      <div className="broadcast-plate chamfer-md max-w-sm w-full p-4 space-y-3.5 max-h-[90dvh] flex flex-col slam-in">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <RosterIcon className="w-5 h-5 text-amber-400" />
            <h2 className="anime-title text-xl text-white">Fighter &amp; Moves</h2>
          </div>
          <span className="broadcast-plate chamfer-sm px-2.5 py-1 text-xs font-bold text-amber-300 border-amber-400/50 inline-flex items-center gap-1">
            <CoinIcon className="w-3.5 h-3.5 text-amber-400" />
            <span className="tabular-nums">{profile.coins}</span>
          </span>
        </div>

        {/* Custom Fighter Card -> Opens full 3D Creator */}
        <div className="bg-slate-950/90 border-2 border-amber-400/50 chamfer-sm p-3 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">
              CUSTOM FIGHTER
            </div>
            <div className="font-display italic text-lg text-white leading-tight truncate">
              {profile.avatar.name}
            </div>
            <div className="text-[10px] font-semibold text-slate-400 uppercase mt-0.5">
              Weight {profile.avatar.weight}% · Muscle {profile.avatar.muscle}%
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              audioEngine.confirm();
              onOpenCreator();
            }}
            className="arcade-btn-strike px-3.5 py-2 text-xs shrink-0"
          >
            EDIT BODY
          </button>
        </div>

        {/* Unified Action / Voice / Finisher Shop Tabs */}
        <div className="grid grid-cols-4 gap-1 shrink-0">
          {(
            [
              ['slaps', 'Slaps'],
              ['taunts', 'Taunts'],
              ['voices', 'Voices'],
              ['finishers', 'K.O.s'],
            ] as Array<[ShopTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                audioEngine.pop();
                setTab(id);
              }}
              className={`py-2 text-[10px] font-display italic uppercase tracking-wider border cursor-pointer ${
                tab === id
                  ? 'bg-amber-400 border-amber-300 text-[#090d18]'
                  : 'bg-slate-950 border-white/15 text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Shop List */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
          {tab === 'slaps' &&
            SLAP_MOVES.map((m) => {
              const owned = profile.ownedSlapMoves.includes(m.id);
              const active = profile.slapMoveId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => buyOrEquipSlap(m.id, m.price)}
                  className={`w-full p-2.5 chamfer-sm border-2 text-left flex items-center justify-between gap-2 cursor-pointer ${
                    active
                      ? 'bg-amber-400/15 border-amber-400'
                      : 'bg-slate-950/90 border-white/15 hover:border-white/35'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display italic text-sm text-white flex items-center gap-1.5">
                      <SlapHandIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{m.name}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 leading-snug mt-0.5">{m.desc}</div>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-[10px] font-bold uppercase shrink-0 inline-flex items-center gap-1 ${
                      active
                        ? 'bg-amber-400 text-[#090d18]'
                        : owned
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                        : 'bg-rose-500/20 text-amber-300 border border-amber-400/40'
                    }`}
                  >
                    {active ? 'ACTIVE' : owned ? 'EQUIP' : <><CoinIcon className="w-3 h-3" />{m.price}</>}
                  </span>
                </button>
              );
            })}

          {tab === 'taunts' &&
            TAUNT_MOVES.map((t) => {
              const owned = profile.ownedTaunts.includes(t.id);
              const active = profile.tauntId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => buyOrEquipTaunt(t.id, t.price)}
                  className={`w-full p-2.5 chamfer-sm border-2 text-left flex items-center justify-between gap-2 cursor-pointer ${
                    active
                      ? 'bg-cyan-400/15 border-cyan-400'
                      : 'bg-slate-950/90 border-white/15 hover:border-white/35'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display italic text-sm text-white">{t.name}</div>
                    <div className="text-[10px] text-slate-400 leading-snug mt-0.5">{t.desc}</div>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-[10px] font-bold uppercase shrink-0 inline-flex items-center gap-1 ${
                      active
                        ? 'bg-cyan-400 text-[#090d18]'
                        : owned
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                        : 'bg-rose-500/20 text-amber-300 border border-amber-400/40'
                    }`}
                  >
                    {active ? 'ACTIVE' : owned ? 'EQUIP' : <><CoinIcon className="w-3 h-3" />{t.price}</>}
                  </span>
                </button>
              );
            })}

          {tab === 'voices' &&
            VOICE_PACKS.map((vp) => {
              const owned = profile.ownedVoices.includes(vp.id);
              const active = profile.voiceId === vp.id;
              return (
                <div
                  key={vp.id}
                  className={`p-2.5 chamfer-sm border-2 flex items-center justify-between gap-2 ${
                    active ? 'bg-amber-400/15 border-amber-400' : 'bg-slate-950/90 border-white/15'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display italic text-sm text-white">{vp.name}</div>
                    <div className="text-[10px] text-slate-400">{vp.tone}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => voiceEngine.speakIntro(vp.id)}
                      className="p-1.5 bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 cursor-pointer"
                      aria-label={`Test ${vp.name}`}
                    >
                      <SoundOnIcon className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => buyOrEquipVoice(vp.id, vp.price)}
                      className={`px-2.5 py-1 text-[10px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer ${
                        active
                          ? 'bg-amber-400 text-[#090d18]'
                          : owned
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                          : 'bg-rose-500/20 text-amber-300 border border-amber-400/40'
                      }`}
                    >
                      {active ? 'ACTIVE' : owned ? 'EQUIP' : <><CoinIcon className="w-3 h-3" />{vp.price}</>}
                    </button>
                  </div>
                </div>
              );
            })}

          {tab === 'finishers' &&
            ULTIMATES.map((u) => {
              const owned = profile.ownedUlts.includes(u.id);
              const active = profile.ultId === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => buyOrEquipUlt(u.id, u.price)}
                  className={`w-full p-2.5 chamfer-sm border-2 text-left flex items-center justify-between gap-2 cursor-pointer ${
                    active
                      ? 'bg-amber-400/15 border-amber-400'
                      : 'bg-slate-950/90 border-white/15 hover:border-white/35'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display italic text-sm text-white flex items-center gap-1.5">
                      <BoltIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{u.name}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 leading-snug mt-0.5">{u.desc}</div>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-[10px] font-bold uppercase shrink-0 inline-flex items-center gap-1 ${
                      active
                        ? 'bg-amber-400 text-[#090d18]'
                        : owned
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                        : 'bg-rose-500/20 text-amber-300 border border-amber-400/40'
                    }`}
                  >
                    {active ? 'ACTIVE' : owned ? 'EQUIP' : <><CoinIcon className="w-3 h-3" />{u.price}</>}
                  </span>
                </button>
              );
            })}
        </div>

        <button
          type="button"
          onClick={() => {
            audioEngine.pop();
            onClose();
          }}
          className="arcade-btn-steel w-full py-2.5 text-xs shrink-0"
        >
          DONE
        </button>
      </div>
    </div>
  );
};
