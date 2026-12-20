import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { EvaluatedAnswer } from '../engine/answerValidator';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      realtime: { params: { eventsPerSecond: 10 } }
    });
  }
  return cachedClient;
}

export interface RoomPeer {
  playerId: string;
  name: string;
  fighterId: string;
  ultId: string;
  isHost: boolean;
}

export interface RoundSubmissionPayload {
  playerId: string;
  round: number;
  answer: EvaluatedAnswer;
}

export interface LiveRoomHandle {
  roomCode: string;
  playerId: string;
  setArenaListeners: (listeners: Partial<LiveRoomCallbacks>) => void;
  sendReady: (peer: RoomPeer) => void;
  sendStartMatch: (seed: string) => void;
  sendSubmission: (payload: RoundSubmissionPayload) => void;
  sendNextRound: (round: number) => void;
  sendRematch: (seed: string) => void;
  leave: () => void;
}

export interface LiveRoomCallbacks {
  onPeerUpdate: (peers: RoomPeer[]) => void;
  onMatchStart: (seed: string) => void;
  onOpponentSubmission: (payload: RoundSubmissionPayload) => void;
  onNextRound: (round: number) => void;
  onRematch: (seed: string) => void;
  onStatusChange?: (status: string) => void;
}

/**
 * Joins a live 2-phone Realtime Broadcast + Presence room via Supabase.
 * Works across separate phones with zero custom game server!
 */
export function joinLiveRoom(
  roomCode: string,
  localPeer: RoomPeer,
  callbacks: LiveRoomCallbacks
): LiveRoomHandle | null {
  const client = getSupabaseClient();
  if (!client) return null;

  const activeCallbacks: LiveRoomCallbacks = { ...callbacks };
  const cleanCode = roomCode.trim().toUpperCase();
  const channel: RealtimeChannel = client.channel(`brainslap-room-${cleanCode}`, {
    config: {
      broadcast: { self: false },
      presence: { key: localPeer.playerId }
    }
  });

  const syncPresence = () => {
    const state = channel.presenceState<RoomPeer>();
    const peers: RoomPeer[] = [];
    Object.values(state).forEach((entries) => {
      if (entries[0]) peers.push(entries[0]);
    });
    activeCallbacks.onPeerUpdate(peers);
  };

  channel
    .on('presence', { event: 'sync' }, syncPresence)
    .on('broadcast', { event: 'start_match' }, ({ payload }) => {
      if (payload?.seed) activeCallbacks.onMatchStart(String(payload.seed));
    })
    .on('broadcast', { event: 'submit_answer' }, ({ payload }) => {
      if (payload) activeCallbacks.onOpponentSubmission(payload as RoundSubmissionPayload);
    })
    .on('broadcast', { event: 'next_round' }, ({ payload }) => {
      if (typeof payload?.round === 'number') activeCallbacks.onNextRound(payload.round);
    })
    .on('broadcast', { event: 'rematch' }, ({ payload }) => {
      if (payload?.seed) activeCallbacks.onRematch(String(payload.seed));
    })
    .subscribe(async (status) => {
      activeCallbacks.onStatusChange?.(status);
      if (status === 'SUBSCRIBED') {
        await channel.track(localPeer);
      }
    });

  return {
    roomCode: cleanCode,
    playerId: localPeer.playerId,
    setArenaListeners: (listeners) => {
      Object.assign(activeCallbacks, listeners);
    },
    sendReady: (peer) => {
      void channel.track(peer);
    },
    sendStartMatch: (seed) => {
      void channel.send({ type: 'broadcast', event: 'start_match', payload: { seed } });
    },
    sendSubmission: (payload) => {
      void channel.send({ type: 'broadcast', event: 'submit_answer', payload });
    },
    sendNextRound: (round) => {
      void channel.send({ type: 'broadcast', event: 'next_round', payload: { round } });
    },
    sendRematch: (seed) => {
      void channel.send({ type: 'broadcast', event: 'rematch', payload: { seed } });
    },
    leave: () => {
      void client.removeChannel(channel);
    }
  };
}

/**
 * Crowd-Sourced Live Rarity Engine:
 * Records every valid answer in Supabase Postgres (`word_stats`) so the game dynamically
 * adjusts answer rarity as thousands of players play!
 */
export async function recordCrowdWordSubmission(
  categoryId: string,
  wordKey: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.rpc('increment_word_stat', {
      p_category_id: categoryId,
      p_word_key: wordKey
    });
  } catch {
    // Non-blocking telemetry; ignore network errors
  }
}

/**
 * Fetches dynamic rarity overrides (10..99) for a category from real crowd frequency.
 * Returns empty map if Supabase is not configured or has < 20 submissions in that category.
 */
export async function fetchCrowdRarityOverrides(
  categoryId: string
): Promise<Record<string, number>> {
  const client = getSupabaseClient();
  if (!client) return {};
  try {
    const { data, error } = await client
      .from('word_stats')
      .select('word_key, count')
      .eq('category_id', categoryId);

    if (error || !data || data.length === 0) return {};

    const total = data.reduce((sum, row) => sum + (Number(row.count) || 0), 0);
    if (total < 20) return {};

    const overrides: Record<string, number> = {};
    for (const row of data) {
      const freq = (Number(row.count) || 0) / total;
      // Convert real player pick share -> 10..99 rarity score (more picked = lower power)
      const dynamicPower = Math.max(10, Math.min(99, Math.round(99 - Math.sqrt(freq) * 115)));
      overrides[String(row.word_key)] = dynamicPower;
    }
    return overrides;
  } catch {
    return {};
  }
}
