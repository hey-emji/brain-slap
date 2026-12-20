import type { FighterSkin } from '../data/fighters';
import { getSpriteImage, type SpritePose } from './spriteLoader';

export type FighterPose = 'idle' | 'windup' | 'slap' | 'pat' | 'clash';

export interface DrawFighterConfig {
  x: number;
  y: number;
  dir: 1 | -1;
  fighter: FighterSkin;
  pose?: FighterPose;
  slapT?: number;
  recoil?: number;
  hurt?: number;
  dizzy?: boolean;
  smug?: boolean;
  scale?: number;
  ultGlow?: boolean;
  tick?: number;
}

export function drawSketchPaper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  darkCutin = false
): void {
  if (darkCutin) {
    ctx.fillStyle = '#111113';
    ctx.fillRect(0, 0, w, h);
    return;
  }
  ctx.fillStyle = '#faf5e8';
  ctx.fillRect(0, 0, w, h);

  // Notebook horizontal ruled lines
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.12)';
  ctx.lineWidth = 1;
  for (let y = 24; y < h; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Red vertical sketchbook margin line
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.14)';
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.lineTo(34, h);
  ctx.stroke();

  // Subtle binder punch holes on left margin
  ctx.fillStyle = 'rgba(20, 20, 20, 0.08)';
  for (let y = 52; y < h; y += 110) {
    ctx.beginPath();
    ctx.arc(15, y, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint coffee cup ring stain
  ctx.strokeStyle = 'rgba(146, 108, 66, 0.08)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(w - 38, 42, 32, 0, Math.PI * 2);
  ctx.stroke();
}

export function drawSlapTable(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  cracked = false
): void {
  ctx.save();
  // Table ground shadow
  ctx.fillStyle = 'rgba(20, 20, 20, 0.14)';
  ctx.beginPath();
  ctx.ellipse(cx, topY + 72, 78, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs with cross-bracing
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.fillStyle = '#c8b28e';

  // Back legs
  ctx.fillRect(cx - 50, topY + 24, 9, 44);
  ctx.strokeRect(cx - 50, topY + 24, 9, 44);
  ctx.fillRect(cx + 41, topY + 24, 9, 44);
  ctx.strokeRect(cx + 41, topY + 24, 9, 44);

  // Front legs
  ctx.fillStyle = '#dec9a4';
  ctx.fillRect(cx - 64, topY + 24, 11, 48);
  ctx.strokeRect(cx - 64, topY + 24, 11, 48);
  ctx.fillRect(cx + 53, topY + 24, 11, 48);
  ctx.strokeRect(cx + 53, topY + 24, 11, 48);

  // Wooden perspective tabletop
  ctx.fillStyle = '#e7d5b5';
  ctx.beginPath();
  ctx.moveTo(cx - 60, topY);
  ctx.lineTo(cx + 60, topY);
  ctx.lineTo(cx + 74, topY + 24);
  ctx.lineTo(cx - 74, topY + 24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front thickness lip
  ctx.fillStyle = '#cdb58d';
  ctx.fillRect(cx - 74, topY + 24, 148, 8);
  ctx.strokeRect(cx - 74, topY + 24, 148, 8);

  // Hand-drawn wood grain sketch strokes
  ctx.strokeStyle = 'rgba(20, 20, 20, 0.22)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 50, topY + 7);
  ctx.lineTo(cx + 44, topY + 7);
  ctx.moveTo(cx - 58, topY + 18);
  ctx.lineTo(cx + 52, topY + 18);
  ctx.stroke();

  // Impact crack on heavy/mythic rounds
  if (cracked) {
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 4, topY + 2);
    ctx.lineTo(cx + 6, topY + 12);
    ctx.lineTo(cx - 2, topY + 22);
    ctx.stroke();
  }

  // Hand-lettered table label
  ctx.fillStyle = '#141414';
  ctx.font = '900 11px "Comic Sans MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('→ SLAP TABLE ←', cx, topY + 16);
  ctx.restore();
}

export function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string
): void {
  if (!text) return;
  ctx.save();
  ctx.font = 'bold 11px "Comic Sans MS", sans-serif';
  const tw = Math.max(30, ctx.measureText(text).width + 14);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x - tw / 2, y - 22, tw, 22, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#141414';
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y - 7);
  ctx.restore();
}

export function drawJaggedBurst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  title: string,
  sub: string,
  tier: 'MISS' | 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'MYTHIC'
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.04);

  const isMythic = tier === 'MYTHIC';
  const isEpic = tier === 'EPIC';
  const isRare = tier === 'RARE';

  const spikes = isMythic ? 16 : isEpic ? 14 : 12;
  const rx = isMythic ? 154 : isEpic ? 138 : 118;
  const ry = isMythic ? 56 : isEpic ? 48 : 42;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const mult = i % 2 === 0 ? 1.15 : 0.82;
    const px = Math.cos(a) * rx * mult;
    const py = Math.sin(a) * ry * mult;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  ctx.fillStyle = isMythic
    ? '#fde047'
    : isEpic
    ? '#fb923c'
    : isRare
    ? '#bae6fd'
    : tier === 'UNCOMMON'
    ? '#ecfeff'
    : '#f5f5f4';
  ctx.strokeStyle = isMythic || isEpic ? '#ff2e4c' : '#141414';
  ctx.lineWidth = isMythic ? 5.5 : isEpic ? 4.5 : 3.5;
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#141414';
  ctx.font = isMythic
    ? '900 22px "Comic Sans MS", sans-serif'
    : isEpic
    ? '900 20px "Comic Sans MS", sans-serif'
    : '900 18px "Comic Sans MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 0, -2);

  ctx.font = 'bold 12px "Comic Sans MS", sans-serif';
  ctx.fillStyle = isMythic || isEpic ? '#991b1b' : '#44403c';
  ctx.fillText(sub, 0, 18);
  ctx.restore();
}

/**
 * Renders the illustrated Concept H Sketchbook fighter sprite with
 * WarioWare-style sketch-boil breathing, lunge motion, neon highlighter smears,
 * and comedic recoil squash-and-stretch!
 */
export function drawSketchFighter(ctx: CanvasRenderingContext2D, cfg: DrawFighterConfig): void {
  const {
    x,
    y,
    dir,
    fighter,
    pose = 'idle',
    slapT = 0,
    recoil = 0,
    hurt = 0,
    dizzy = false,
    smug = false,
    scale = 1,
    ultGlow = false,
    tick = 0
  } = cfg;

  // Map combat pose -> illustrated keyframe sprite
  let spritePose: SpritePose = 'idle';
  if (hurt > 0.12 || dizzy) spritePose = 'hurt';
  else if (pose === 'windup') spritePose = 'windup';
  else if (pose === 'slap' || pose === 'pat' || pose === 'clash') spritePose = 'slap';

  const img = getSpriteImage(fighter.id, spritePose);

  // Dynamic position offsets (lunge forward on slap, knock back on recoil!)
  let lungeX = 0;
  if (pose === 'slap') lungeX = dir * (28 + slapT * 42);
  else if (pose === 'pat') lungeX = dir * (16 + Math.sin(slapT * Math.PI * 4) * 10);
  else if (pose === 'clash') lungeX = dir * 34;
  else if (pose === 'windup') lungeX = -dir * 12;

  const knockX = recoil * -dir * 46;

  // WarioWare-style rhythmic sketch-boil squash & stretch (snaps every 6 frames for hand-drawn feel!)
  const boilStep = Math.floor(tick / 6);
  const breathe = Math.sin(tick * 0.11);
  let sx = 1 + (pose === 'idle' ? breathe * 0.025 : 0);
  let sy = 1 - (pose === 'idle' ? breathe * 0.025 : 0);
  let rot = pose === 'idle' ? ((boilStep % 2 === 0 ? 1 : -1) * 0.012) : 0;

  if (pose === 'windup') {
    sx = 1.04;
    sy = 0.96;
    rot = -0.05;
  } else if (pose === 'slap') {
    sx = 1.12;
    sy = 0.94;
    rot = 0.04;
  } else if (pose === 'pat') {
    sx = 0.92;
    sy = 0.96;
  } else if (hurt > 0.08) {
    sx = 1 + hurt * 0.16;
    sy = 1 - hurt * 0.14;
    rot = -hurt * 0.22;
  } else if (dizzy) {
    rot = -0.28 + Math.sin(tick * 0.12) * 0.06;
  } else if (smug) {
    rot = -0.04;
  }

  ctx.save();
  // Anchor at character's feet (y + 56 matches ground plane)
  const footY = y + 58;
  ctx.translate(x + lungeX + knockX, footY);

  // Floor ink shadow
  ctx.fillStyle = 'rgba(20, 20, 20, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0, -2, 36 * scale, 8 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Golden/Crimson Mythic aura pulse behind fighter during windup/slap
  if (ultGlow && (pose === 'windup' || pose === 'slap')) {
    const auraR = (68 + Math.sin(tick * 0.5) * 9) * scale;
    const grad = ctx.createRadialGradient(0, -68 * scale, 10, 0, -68 * scale, auraR);
    grad.addColorStop(0, 'rgba(253, 224, 71, 0.85)');
    grad.addColorStop(0.55, 'rgba(255, 46, 76, 0.42)');
    grad.addColorStop(1, 'rgba(255, 46, 76, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -68 * scale, auraR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Flip horizontally for right-side fighter & apply squash/stretch from feet
  ctx.scale(dir * scale * sx, scale * sy);
  ctx.rotate(rot);

  // Explosive additive highlighter smear arc on slap!
  if (pose === 'slap' && slapT > 0.15) {
    ctx.save();
    ctx.strokeStyle = ultGlow ? 'rgba(255, 46, 76, 0.72)' : 'rgba(253, 224, 71, 0.78)';
    ctx.lineWidth = ultGlow ? 22 : 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-48, -74);
    ctx.quadraticCurveTo(22, -124, 88, -78);
    ctx.stroke();
    ctx.restore();
  }

  const drawSize = 152;
  if (img) {
    // Draw foot-anchored illustrated transparent sprite!
    ctx.drawImage(img, -drawSize / 2, -drawSize + 6, drawSize, drawSize);
  } else {
    // Ultra-brief fallback silhouette while sprite loads (<50ms)
    ctx.fillStyle = fighter.shirt;
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-24, -108, 48, 98, 18);
    ctx.fill();
    ctx.stroke();
  }

  // Orbiting dizzy stars when K.O.'d
  if (dizzy) {
    for (let i = 0; i < 3; i++) {
      const a = tick * 0.14 + (i * Math.PI * 2) / 3;
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 28, -138 + Math.sin(a) * 8, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}
