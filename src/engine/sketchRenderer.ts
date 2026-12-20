import type { FighterSkin } from '../data/fighters';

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

  // Ruled sketchbook paper lines
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.11)';
  ctx.lineWidth = 1;
  for (let y = 24; y < h; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Subtle vertical margin line (classic notebook vibe)
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.12)';
  ctx.beginPath();
  ctx.moveTo(36, 0);
  ctx.lineTo(36, h);
  ctx.stroke();

  // Faint coffee cup ring stain
  ctx.strokeStyle = 'rgba(146, 108, 66, 0.08)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(w - 38, 42, 32, 0, Math.PI * 2);
  ctx.stroke();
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
  const rx = isMythic ? 152 : isEpic ? 136 : 116;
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

  ctx.save();
  ctx.translate(x + recoil * -dir * 45, y);
  ctx.scale(dir * scale, scale);

  // Floor ink shadow
  ctx.fillStyle = 'rgba(20, 20, 20, 0.14)';
  ctx.beginPath();
  ctx.ellipse(0, 56, 30, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  let bodyTilt = Math.sin(tick * 0.1) * 0.03;
  if (pose === 'windup') bodyTilt = -0.26;
  else if (pose === 'slap') bodyTilt = 0.24;
  else if (hurt > 0.1) bodyTilt = -0.36 * hurt;
  else if (dizzy) bodyTilt = -0.52;
  ctx.rotate(bodyTilt);

  // Legs & Sneakers
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, 22);
  ctx.lineTo(-16, 52);
  ctx.moveTo(10, 22);
  ctx.lineTo(16, 52);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-24, 46, 18, 9, 4);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(8, 46, 18, 9, 4);
  ctx.fill();
  ctx.stroke();

  // Torso
  ctx.fillStyle = fighter.shirt;
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-16, -14);
  ctx.lineTo(16, -14);
  ctx.lineTo(19, 25);
  ctx.lineTo(-19, 25);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fighter.accent;
  ctx.fillRect(-15, 2, 30, 7);

  // Back arm
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-14, -8);
  ctx.lineTo(-28, 12);
  ctx.stroke();

  // HEAD (squash & stretch cheek recoil!)
  ctx.save();
  ctx.translate(0, -34);
  if (hurt > 0.05) {
    ctx.scale(1 + hurt * 0.34, 1 - hurt * 0.22);
    ctx.rotate(-hurt * 0.45);
  }

  ctx.fillStyle = '#fffaf0';
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (hurt > 0.1 || dizzy) {
    ctx.fillStyle = 'rgba(255, 46, 76, 0.55)';
    ctx.beginPath();
    ctx.ellipse(7, 4, 8, 6, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hair / Headgear variations (6 styles)
  ctx.fillStyle = '#141414';
  if (fighter.hair === 'spiky') {
    ctx.beginPath();
    ctx.moveTo(-21, -6);
    ctx.lineTo(-27, -20);
    ctx.lineTo(-12, -16);
    ctx.lineTo(-10, -31);
    ctx.lineTo(2, -19);
    ctx.lineTo(13, -30);
    ctx.lineTo(15, -15);
    ctx.lineTo(25, -18);
    ctx.lineTo(20, -4);
    ctx.closePath();
    ctx.fill();
  } else if (fighter.hair === 'cap') {
    ctx.fillStyle = fighter.accent;
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -8, 20, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-24, -12, 34, 7, 3);
    ctx.fill();
    ctx.stroke();
  } else if (fighter.hair === 'band') {
    ctx.fillStyle = '#ff2e4c';
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 2;
    ctx.fillRect(-21, -14, 42, 8);
    ctx.strokeRect(-21, -14, 42, 8);
    ctx.beginPath();
    ctx.moveTo(-21, -10);
    ctx.lineTo(-36, -15 + Math.sin(tick * 0.25) * 4);
    ctx.lineTo(-34, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (fighter.hair === 'bun') {
    ctx.beginPath();
    ctx.arc(0, -10, 19, Math.PI * 1.05, -0.05 * Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-10, -25, 9, 0, Math.PI * 2);
    ctx.fill();
  } else if (fighter.hair === 'mohawk') {
    ctx.fillStyle = fighter.accent;
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-12, -18);
    ctx.lineTo(-6, -34);
    ctx.lineTo(4, -36);
    ctx.lineTo(14, -28);
    ctx.lineTo(12, -16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, -10, 19, Math.PI * 1.05, -0.05 * Math.PI);
    ctx.fill();
  }

  // Facial expressions
  ctx.strokeStyle = '#141414';
  ctx.fillStyle = '#141414';
  ctx.lineWidth = 2.2;

  if (hurt > 0.2 || dizzy) {
    ctx.beginPath();
    ctx.moveTo(-1, -7);
    ctx.lineTo(5, -1);
    ctx.moveTo(5, -7);
    ctx.lineTo(-1, -1);
    ctx.moveTo(9, -7);
    ctx.lineTo(15, -1);
    ctx.moveTo(15, -7);
    ctx.lineTo(9, -1);
    ctx.stroke();

    ctx.fillStyle = '#141414';
    ctx.beginPath();
    ctx.ellipse(7, 9, 9, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff4d6d';
    ctx.beginPath();
    ctx.ellipse(11, 13, 6, 4, 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (smug) {
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(7, -4);
    ctx.moveTo(10, -4);
    ctx.lineTo(16, -4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(8, 7, 5, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3, -3, 4.5, 0, Math.PI * 2);
    ctx.arc(13, -3, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#141414';
    ctx.beginPath();
    ctx.arc(4.5, -3, 2, 0, Math.PI * 2);
    ctx.arc(14.5, -3, 2, 0, Math.PI * 2);
    ctx.fill();

    if (pose === 'windup' || pose === 'slap') {
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-2, -10);
      ctx.lineTo(8, -7);
      ctx.moveTo(18, -10);
      ctx.lineTo(9, -7);
      ctx.stroke();
      ctx.fillStyle = '#141414';
      ctx.beginPath();
      ctx.arc(8, 8, 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(8, 5, 6, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  }

  // Props (fly off when hurt > 0.25)
  if (hurt < 0.25 && !dizzy) {
    if (fighter.prop === 'glasses') {
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-2, -8, 10, 9);
      ctx.strokeRect(9, -8, 10, 9);
    } else if (fighter.prop === 'shades') {
      ctx.fillStyle = '#141414';
      ctx.fillRect(-2, -8, 10, 8);
      ctx.fillRect(9, -8, 10, 8);
    } else if (fighter.prop === 'headphones') {
      ctx.fillStyle = fighter.accent;
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-24, -7, 7, 14, 3);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Orbiting dizzy stars on K.O.
  if (dizzy) {
    for (let i = 0; i < 3; i++) {
      const a = tick * 0.14 + (i * Math.PI * 2) / 3;
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 24, -26 + Math.sin(a) * 7, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();

  // SLAPPING ARM + HIGHLIGHTER SMEAR ARC
  let handX = 24;
  let handY = 4;
  let handScale = 1;

  if (pose === 'windup') {
    handX = -46;
    handY = -12;
    handScale = ultGlow ? 1.95 : 1.25;
  } else if (pose === 'slap') {
    const arcAngle = Math.PI * (1 - slapT);
    const reach = ultGlow ? 132 : 108;
    handX = Math.cos(arcAngle) * reach + 18;
    handY = -Math.sin(arcAngle) * 32 - 14;
    handScale = ultGlow ? 2.25 : 1.4;

    ctx.save();
    ctx.strokeStyle = ultGlow ? 'rgba(255, 46, 76, 0.85)' : 'rgba(253, 224, 71, 0.88)';
    ctx.lineWidth = ultGlow ? 26 : 16;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-42, -10);
    ctx.quadraticCurveTo(22, -52, handX, handY);
    ctx.stroke();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = ultGlow ? 13 : 7;
    ctx.beginPath();
    ctx.moveTo(-36, -10);
    ctx.quadraticCurveTo(22, -46, handX, handY);
    ctx.stroke();
    ctx.restore();
  } else if (pose === 'pat') {
    handX = 48 + Math.sin(slapT * Math.PI * 4) * 14;
    handY = -12;
    handScale = 0.78;
  } else if (pose === 'clash') {
    handX = 72;
    handY = -16;
    handScale = 1.2;
  }

  ctx.strokeStyle = '#141414';
  ctx.lineWidth = ultGlow ? 6 : 4.5;
  ctx.beginPath();
  ctx.moveTo(12, -8);
  ctx.quadraticCurveTo(handX * 0.4, handY + 14, handX, handY);
  ctx.stroke();

  // Splayed Slap Hand
  ctx.save();
  ctx.translate(handX, handY);
  ctx.scale(handScale, handScale);
  if (ultGlow) {
    ctx.fillStyle = 'rgba(253, 224, 71, 0.55)';
    ctx.beginPath();
    ctx.arc(0, 0, 22 + Math.sin(tick * 0.6) * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = ultGlow ? '#fde047' : '#fffaf0';
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-8, -9, 16, 17, 6);
  ctx.fill();
  ctx.stroke();
  [
    [-8, -16],
    [-3, -19],
    [2, -19],
    [7, -16]
  ].forEach(([fx, fy]) => {
    ctx.beginPath();
    ctx.roundRect(fx, fy, 4.5, 11, 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.beginPath();
  ctx.roundRect(-14, -4, 8, 4.5, 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}
