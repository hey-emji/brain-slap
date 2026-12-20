import type { FighterSkin } from '../data/fighters';
import { getSpriteImage, getStageImage, type SpritePose } from './spriteLoader';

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

/**
 * Draws the full-bleed HD painted anime rooftop tournament stage with subtle atmospheric shine.
 */
export function drawAnimeStage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  darkCutin = false
): void {
  if (darkCutin) {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.7);
    grad.addColorStop(0, '#1e1b4b');
    grad.addColorStop(0.55, '#090d1a');
    grad.addColorStop(1, '#02040a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  const stage = getStageImage();
  if (stage) {
    // Cover-fit the 9:16 painted stage cleanly across any phone aspect ratio
    const imgRatio = stage.naturalWidth / stage.naturalHeight;
    const canvasRatio = w / h;
    let dw = w;
    let dh = h;
    let dx = 0;
    let dy = 0;
    if (canvasRatio > imgRatio) {
      dh = w / imgRatio;
      dy = (h - dh) * 0.52;
    } else {
      dw = h * imgRatio;
      dx = (w - dw) / 2;
    }
    ctx.drawImage(stage, dx, dy, dw, dh);

    // Subtle top & bottom readability vignettes for floating arcade HUD
    const topVig = ctx.createLinearGradient(0, 0, 0, h * 0.24);
    topVig.addColorStop(0, 'rgba(6, 11, 24, 0.62)');
    topVig.addColorStop(1, 'rgba(6, 11, 24, 0)');
    ctx.fillStyle = topVig;
    ctx.fillRect(0, 0, w, h * 0.24);

    const botVig = ctx.createLinearGradient(0, h * 0.74, 0, h);
    botVig.addColorStop(0, 'rgba(6, 11, 24, 0)');
    botVig.addColorStop(1, 'rgba(6, 11, 24, 0.76)');
    ctx.fillStyle = botVig;
    ctx.fillRect(0, h * 0.74, w, h * 0.26);
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0c4a6e');
    sky.addColorStop(0.5, '#38bdf8');
    sky.addColorStop(1, '#1e293b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
  }
}

/**
 * Sleek metallic & neon-trimmed Championship Slap Table centered in the anime ring.
 */
export function drawSlapTable(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  cracked = false
): void {
  ctx.save();
  // Ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.ellipse(cx, topY + 82, 74, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Dark steel support pillars
  const legGrad = ctx.createLinearGradient(cx - 50, topY, cx + 50, topY + 75);
  legGrad.addColorStop(0, '#475569');
  legGrad.addColorStop(0.5, '#1e293b');
  legGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = legGrad;
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 2.5;

  // Back & front sleek pedestals
  ctx.fillRect(cx - 46, topY + 24, 14, 54);
  ctx.strokeRect(cx - 46, topY + 24, 14, 54);
  ctx.fillRect(cx + 32, topY + 24, 14, 54);
  ctx.strokeRect(cx + 32, topY + 24, 14, 54);

  // Center crossbar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(cx - 32, topY + 48, 64, 10);
  ctx.strokeRect(cx - 32, topY + 48, 64, 10);

  // Perspective chrome tabletop
  const topGrad = ctx.createLinearGradient(cx - 64, topY, cx + 64, topY + 28);
  topGrad.addColorStop(0, '#cbd5e1');
  topGrad.addColorStop(0.5, '#94a3b8');
  topGrad.addColorStop(1, '#475569');
  ctx.fillStyle = topGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 54, topY);
  ctx.lineTo(cx + 54, topY);
  ctx.lineTo(cx + 68, topY + 24);
  ctx.lineTo(cx - 68, topY + 24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing dual energy strips on tabletop (Cyan vs Gold!)
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 34, topY + 5);
  ctx.lineTo(cx - 42, topY + 19);
  ctx.stroke();

  ctx.strokeStyle = '#fbbf24';
  ctx.beginPath();
  ctx.moveTo(cx + 34, topY + 5);
  ctx.lineTo(cx + 42, topY + 19);
  ctx.stroke();

  // Front armored metallic bevel
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - 68, topY + 24, 136, 9);
  ctx.strokeRect(cx - 68, topY + 24, 136, 9);

  // Center gold emblem dot
  ctx.fillStyle = cracked ? '#f43f5e' : '#fbbf24';
  ctx.beginPath();
  ctx.arc(cx, topY + 12, 5, 0, Math.PI * 2);
  ctx.fill();

  if (cracked) {
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 12, topY + 4);
    ctx.lineTo(cx + 4, topY + 12);
    ctx.lineTo(cx - 5, topY + 22);
    ctx.stroke();
  }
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
  ctx.font = '800 12px Inter, system-ui, sans-serif';
  const tw = Math.max(40, ctx.measureText(text).width + 20);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x - tw / 2, y - 26, tw, 26, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y - 9);
  ctx.restore();
}

/**
 * Bold Street Fighter / Anime Arcade impact graphic callout styled across all 5 Rarity Tiers.
 */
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
  ctx.rotate(-0.045);

  const isMythic = tier === 'MYTHIC';
  const isEpic = tier === 'EPIC';
  const isRare = tier === 'RARE';

  const spikes = isMythic ? 18 : isEpic ? 14 : 12;
  const rx = isMythic ? 172 : isEpic ? 152 : 132;
  const ry = isMythic ? 54 : isEpic ? 46 : 40;

  // Outer glow shadow
  ctx.shadowColor = isMythic
    ? 'rgba(251, 191, 36, 0.85)'
    : isEpic
    ? 'rgba(244, 63, 94, 0.75)'
    : isRare
    ? 'rgba(56, 189, 248, 0.7)'
    : 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = isMythic ? 24 : 14;

  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const mult = i % 2 === 0 ? 1.14 : 0.84;
    const px = Math.cos(a) * rx * mult;
    const py = Math.sin(a) * ry * mult;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  const fillGrad = ctx.createLinearGradient(0, -ry, 0, ry);
  if (isMythic) {
    fillGrad.addColorStop(0, '#fef08a');
    fillGrad.addColorStop(0.55, '#f59e0b');
    fillGrad.addColorStop(1, '#ea580c');
  } else if (isEpic) {
    fillGrad.addColorStop(0, '#fb923c');
    fillGrad.addColorStop(1, '#e11d48');
  } else if (isRare) {
    fillGrad.addColorStop(0, '#38bdf8');
    fillGrad.addColorStop(1, '#2563eb');
  } else if (tier === 'UNCOMMON') {
    fillGrad.addColorStop(0, '#2dd4bf');
    fillGrad.addColorStop(1, '#0d9488');
  } else {
    fillGrad.addColorStop(0, '#334155');
    fillGrad.addColorStop(1, '#0f172a');
  }

  ctx.fillStyle = fillGrad;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = isMythic ? 4 : 3;
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';

  // Bold italicized fighting-game impact headline
  ctx.font = isMythic
    ? 'italic 900 24px Inter, system-ui, sans-serif'
    : isEpic
    ? 'italic 900 21px Inter, system-ui, sans-serif'
    : 'italic 900 18px Inter, system-ui, sans-serif';

  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 5;
  ctx.strokeText(title, 0, -1);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(title, 0, -1);

  ctx.font = '800 12px Inter, system-ui, sans-serif';
  ctx.lineWidth = 3.5;
  ctx.strokeText(sub, 0, 18);
  ctx.fillStyle = isMythic ? '#fef9c3' : '#f8fafc';
  ctx.fillText(sub, 0, 18);
  ctx.restore();
}

/**
 * Renders an HD cel-shaded Anime Fighter sprite with breathing, dynamic attack lunge,
 * glowing energy shockwaves, and knockback physics.
 */
export function drawAnimeFighter(ctx: CanvasRenderingContext2D, cfg: DrawFighterConfig): void {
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

  let spritePose: SpritePose = 'idle';
  if (hurt > 0.12 || dizzy) spritePose = 'hurt';
  else if (pose === 'windup') spritePose = 'windup';
  else if (pose === 'slap' || pose === 'pat' || pose === 'clash') spritePose = 'slap';

  const img = getSpriteImage(fighter.id, spritePose);

  let lungeX = 0;
  if (pose === 'slap') lungeX = dir * (28 + slapT * 52);
  else if (pose === 'pat') lungeX = dir * (16 + Math.sin(slapT * Math.PI * 4) * 10);
  else if (pose === 'clash') lungeX = dir * 38;
  else if (pose === 'windup') lungeX = -dir * 16;

  const knockX = recoil * -dir * 52;
  const breathe = Math.sin(tick * 0.09);

  let sx = 1 + (pose === 'idle' ? breathe * 0.018 : 0);
  let sy = 1 - (pose === 'idle' ? breathe * 0.018 : 0);
  let rot = 0;

  if (pose === 'windup') {
    sx = 1.03;
    sy = 0.97;
    rot = -0.04;
  } else if (pose === 'slap') {
    sx = 1.1;
    sy = 0.95;
    rot = 0.03;
  } else if (pose === 'pat') {
    sx = 0.9;
    sy = 0.95;
  } else if (hurt > 0.08) {
    sx = 1 + hurt * 0.14;
    sy = 1 - hurt * 0.12;
    rot = -hurt * 0.2;
  } else if (dizzy) {
    rot = -0.22 + Math.sin(tick * 0.11) * 0.05;
  } else if (smug) {
    rot = -0.03;
  }

  ctx.save();
  const footY = y + 72;
  ctx.translate(x + lungeX + knockX, footY);

  // Soft stage contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0, -4, 48 * scale, 11 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Blazing anime aura ring on Mythic/Epic charge & slap
  if (ultGlow && (pose === 'windup' || pose === 'slap')) {
    const auraR = (92 + Math.sin(tick * 0.45) * 10) * scale;
    const grad = ctx.createRadialGradient(0, -96 * scale, 12, 0, -96 * scale, auraR);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
    grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.42)');
    grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -96 * scale, auraR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.scale(dir * scale * sx, scale * sy);
  ctx.rotate(rot);

  const drawSize = 210;
  if (img) {
    ctx.drawImage(img, -drawSize / 2, -drawSize + 8, drawSize, drawSize);
  }

  // Glowing golden anime dizzy stars on K.O.
  if (dizzy) {
    for (let i = 0; i < 3; i++) {
      const a = tick * 0.14 + (i * Math.PI * 2) / 3;
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 34, -182 + Math.sin(a) * 9, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}
