import { FIGHTERS } from '../data/fighters';

export type SpritePose = 'idle' | 'windup' | 'slap' | 'hurt';

const POSES: SpritePose[] = ['idle', 'windup', 'slap', 'hurt'];
const cache = new Map<string, HTMLImageElement>();

export function getSpriteUrl(fighterId: string, pose: SpritePose = 'idle'): string {
  return `/assets/sprites/${fighterId}/${pose}.png`;
}

export function getSpriteImage(fighterId: string, pose: SpritePose): HTMLImageElement | null {
  const key = `${fighterId}:${pose}`;
  const existing = cache.get(key);
  if (existing) {
    return existing.complete && existing.naturalWidth > 0 ? existing : null;
  }

  const img = new Image();
  img.src = getSpriteUrl(fighterId, pose);
  cache.set(key, img);
  return null;
}

export function preloadAllSprites(): void {
  FIGHTERS.forEach((f) => {
    POSES.forEach((pose) => {
      getSpriteImage(f.id, pose);
    });
  });
}
