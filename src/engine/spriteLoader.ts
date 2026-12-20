import { FIGHTERS } from '../data/fighters';

export type SpritePose = 'idle' | 'windup' | 'slap' | 'hurt';

const POSES: SpritePose[] = ['idle', 'windup', 'slap', 'hurt'];
const spriteCache = new Map<string, HTMLImageElement>();
let stageImage: HTMLImageElement | null = null;

export const STAGE_BG_URL = '/assets/stage_rooftop_hd.jpg';

export function getSpriteUrl(fighterId: string, pose: SpritePose = 'idle'): string {
  return `/assets/sprites/${fighterId}/${pose}.png`;
}

export function getStageImage(): HTMLImageElement | null {
  if (!stageImage) {
    stageImage = new Image();
    stageImage.src = STAGE_BG_URL;
  }
  return stageImage.complete && stageImage.naturalWidth > 0 ? stageImage : null;
}

export function getSpriteImage(fighterId: string, pose: SpritePose): HTMLImageElement | null {
  const key = `${fighterId}:${pose}`;
  const existing = spriteCache.get(key);
  if (existing) {
    return existing.complete && existing.naturalWidth > 0 ? existing : null;
  }
  const img = new Image();
  img.src = getSpriteUrl(fighterId, pose);
  spriteCache.set(key, img);
  return null;
}

export function preloadAllSprites(): void {
  getStageImage();
  FIGHTERS.forEach((f) => {
    POSES.forEach((pose) => {
      getSpriteImage(f.id, pose);
    });
  });
}
