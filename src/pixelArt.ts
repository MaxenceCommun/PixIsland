import type { AvatarConfig, Direction } from '../shared/types.js';

// Smooth HD 2D Illustrated Asset Loader + Chibi Character Renderer (Animal Crossing / Dofus style)

const imageCache = new Map<string, HTMLImageElement>();

function loadCachedImage(url: string): HTMLImageElement {
  const existing = imageCache.get(url);
  if (existing) return existing;
  const img = new Image();
  img.src = url;
  imageCache.set(url, img);
  return img;
}

export function getCreatureDataUrl(speciesId: string): string {
  return `/assets/creatures/${speciesId}.png`;
}

export function getFurnitureDataUrl(furnitureId: string): string {
  return `/assets/furniture/${furnitureId}.png`;
}

export function getCreatureSpriteImage(speciesId: string): HTMLImageElement {
  return loadCachedImage(getCreatureDataUrl(speciesId));
}

export function getFurnitureSpriteImage(furnitureId: string): HTMLImageElement {
  return loadCachedImage(getFurnitureDataUrl(furnitureId));
}

export function getPropImage(propName: string): HTMLImageElement {
  return loadCachedImage(`/assets/props/${propName}.png`);
}

function adjustHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (num & 255) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/**
 * Draws a smooth, hand-painted style 2D Chibi character (Animal Crossing / Dofus proportions)
 * with rounded curves, soft cel-shading, expressive glossy eyes, and customizable hair/outfit/hats.
 */
export function drawCharacterSprite(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  size: number,
  avatar: AvatarConfig,
  dir: Direction,
  walkPhase: number,
  accessory?: 'shop' | 'arena' | 'houses' | 'healer'
): void {
  // Use the AI-illustrated NPC Mina directly for the Houses NPC!
  if (accessory === 'houses') {
    const minaImg = getPropImage('npc_mina');
    if (minaImg.complete && minaImg.naturalWidth > 0) {
      const bob = Math.sin(walkPhase) * 1.4;
      ctx.save();
      ctx.fillStyle = 'rgba(26, 40, 28, 0.22)';
      ctx.beginPath();
      ctx.ellipse(px, py + 4, size * 0.36, size * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      const drawS = size * 1.48;
      ctx.drawImage(minaImg, px - drawS / 2, py - drawS + 9 + bob, drawS, drawS);
      ctx.restore();
      return;
    }
  }

  const s = size / 34;
  const wave = Math.sin(walkPhase);
  const bob = Math.abs(wave) * -2.6 * s;
  const cx = px;
  const baseY = py + 3 * s;

  const outline = '#3e271d';
  const hairLight = adjustHex(avatar.hairColor, 34);
  const hairDark = adjustHex(avatar.hairColor, -26);
  const outfitLight = adjustHex(avatar.outfitColor, 28);
  const outfitDark = adjustHex(avatar.outfitColor, -26);
  const skinLight = adjustHex(avatar.skinColor, 12);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Ground shadow
  ctx.fillStyle = 'rgba(24, 38, 28, 0.24)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 1 * s, 11.5 * s, 4.2 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Animated rounded boots
  const leftStep = wave * 2.2 * s;
  const rightStep = -wave * 2.2 * s;
  const drawBoot = (bx: number, by: number) => {
    ctx.fillStyle = '#5a3928';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.ellipse(bx, by, 4.2 * s, 3.2 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#85573f';
    ctx.beginPath();
    ctx.ellipse(bx - 0.8 * s, by - 0.9 * s, 1.8 * s, 1 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBoot(cx - 4.5 * s, baseY - 2.2 * s + Math.min(0, leftStep));
  drawBoot(cx + 4.5 * s, baseY - 2.2 * s + Math.min(0, rightStep));

  const bodyY = baseY - 12 * s + bob;

  // Back cloak for Arena Master
  if (accessory === 'arena') {
    ctx.fillStyle = '#6d28d9';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 8 * s, bodyY - 2 * s);
    ctx.quadraticCurveTo(cx - 12 * s, bodyY + 9 * s, cx - 7 * s, bodyY + 11 * s);
    ctx.lineTo(cx + 7 * s, bodyY + 11 * s);
    ctx.quadraticCurveTo(cx + 12 * s, bodyY + 9 * s, cx + 8 * s, bodyY - 2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Swinging rounded arms
  const drawArm = (ax: number, ay: number, angle: number) => {
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.fillStyle = avatar.outfitColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.7 * s;
    ctx.beginPath();
    ctx.ellipse(0, 3.2 * s, 3.1 * s, 4.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Cute round hand
    ctx.fillStyle = avatar.skinColor;
    ctx.beginPath();
    ctx.arc(0, 6.8 * s, 2.4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  drawArm(cx - 8.2 * s, bodyY - 1 * s, wave * 0.35 + 0.15);
  drawArm(cx + 8.2 * s, bodyY - 1 * s, -wave * 0.35 - 0.15);

  // Cute rounded tunic / dress torso with gradient shading
  const bodyGrad = ctx.createLinearGradient(cx - 8 * s, bodyY - 5 * s, cx + 8 * s, bodyY + 10 * s);
  bodyGrad.addColorStop(0, outfitLight);
  bodyGrad.addColorStop(0.6, avatar.outfitColor);
  bodyGrad.addColorStop(1, outfitDark);
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.9 * s;
  ctx.beginPath();
  ctx.moveTo(cx - 6.8 * s, bodyY - 4 * s);
  ctx.quadraticCurveTo(cx - 9.5 * s, bodyY + 6 * s, cx - 7.5 * s, bodyY + 9.2 * s);
  ctx.quadraticCurveTo(cx, bodyY + 11.2 * s, cx + 7.5 * s, bodyY + 9.2 * s);
  ctx.quadraticCurveTo(cx + 9.5 * s, bodyY + 6 * s, cx + 6.8 * s, bodyY - 4 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cozy apron (shop) or explorer scarf & belt
  if (accessory === 'shop') {
    ctx.fillStyle = '#fff9ee';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.roundRect(cx - 5.2 * s, bodyY - 0.5 * s, 10.4 * s, 9.2 * s, 3 * s);
    ctx.fill();
    ctx.stroke();
  } else {
    // Cozy cream scarf collar
    ctx.fillStyle = '#fff3d4';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.ellipse(cx, bodyY - 3 * s, 7.6 * s, 3.2 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Golden buckle / scarf knot
    ctx.fillStyle = '#f5b841';
    ctx.beginPath();
    ctx.arc(cx, bodyY - 1.5 * s, 2.1 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Big adorable Animal Crossing Chibi Head
  const headY = bodyY - 12.2 * s;
  const headR = 11.2 * s;

  // Back hair volume
  ctx.fillStyle = hairDark;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.9 * s;
  ctx.beginPath();
  ctx.ellipse(cx, headY - 0.5 * s, headR * 1.07, headR * 1.03, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (dir !== 'up') {
    // Soft shaded face oval
    const faceGrad = ctx.createRadialGradient(
      cx - 2 * s,
      headY - 2 * s,
      2 * s,
      cx,
      headY + 1 * s,
      headR
    );
    faceGrad.addColorStop(0, skinLight);
    faceGrad.addColorStop(1, avatar.skinColor);
    ctx.fillStyle = faceGrad;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.9 * s;
    ctx.beginPath();
    ctx.ellipse(cx, headY + 1 * s, headR * 0.96, headR * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft glossy chibi eyes + rosy blush + tiny happy smile
    const shiftX = dir === 'left' ? -2.4 * s : dir === 'right' ? 2.4 * s : 0;
    const eyeY = headY + 1.6 * s;

    // Rosy cheek blushes
    ctx.fillStyle = 'rgba(255, 130, 152, 0.45)';
    ctx.beginPath();
    ctx.ellipse(cx - 5.6 * s + shiftX * 0.7, eyeY + 3.2 * s, 2.4 * s, 1.4 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 5.6 * s + shiftX * 0.7, eyeY + 3.2 * s, 2.4 * s, 1.4 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    const drawEye = (ex: number) => {
      ctx.fillStyle = '#251c22';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 2 * s, 2.6 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 0.6 * s, eyeY - 0.9 * s, 0.95 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 0.6 * s, eyeY + 0.9 * s, 0.45 * s, 0, Math.PI * 2);
      ctx.fill();
    };
    drawEye(cx - 3.8 * s + shiftX);
    drawEye(cx + 3.8 * s + shiftX);

    // Cute smile
    ctx.strokeStyle = '#5c3329';
    ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.arc(cx + shiftX * 0.8, eyeY + 2.4 * s, 2.1 * s, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // Layered sculpted hair cap & bangs
    const hairGrad = ctx.createLinearGradient(cx, headY - headR, cx, headY + 2 * s);
    hairGrad.addColorStop(0, hairLight);
    hairGrad.addColorStop(0.6, avatar.hairColor);
    hairGrad.addColorStop(1, hairDark);
    ctx.fillStyle = hairGrad;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.arc(cx, headY - 1.2 * s, headR * 1.02, Math.PI * 0.98, Math.PI * 2.02);
    ctx.quadraticCurveTo(cx + 7 * s, headY - 1 * s, cx + 3.5 * s, headY - 4.2 * s);
    ctx.quadraticCurveTo(cx, headY - 0.8 * s, cx - 3.5 * s, headY - 4.2 * s);
    ctx.quadraticCurveTo(cx - 7 * s, headY - 1 * s, cx - headR * 1.02, headY - 1.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hair specular shine arc
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.arc(cx - 1 * s, headY - 2.5 * s, headR * 0.7, Math.PI * 1.15, Math.PI * 1.65);
    ctx.stroke();
  } else {
    // Full smooth back of hair
    const hairGrad = ctx.createRadialGradient(
      cx - 2 * s,
      headY - 4 * s,
      2 * s,
      cx,
      headY,
      headR * 1.05
    );
    hairGrad.addColorStop(0, hairLight);
    hairGrad.addColorStop(0.7, avatar.hairColor);
    hairGrad.addColorStop(1, hairDark);
    ctx.fillStyle = hairGrad;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.9 * s;
    ctx.beginPath();
    ctx.arc(cx, headY - 0.5 * s, headR * 1.03, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Equipped Hats & NPC Accessories (smooth illustrated vectors!)
  const hat = avatar.hat;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.7 * s;

  if (hat === 'chapeau_paille') {
    ctx.fillStyle = '#e8ba58';
    ctx.beginPath();
    ctx.ellipse(cx, headY - 7.5 * s, 15.5 * s, 4.4 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f5cf7a';
    ctx.beginPath();
    ctx.ellipse(cx, headY - 11.2 * s, 9.2 * s, 5.4 * s, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2a9d8f';
    ctx.fillRect(cx - 9 * s, headY - 11.2 * s, 18 * s, 2.4 * s);
  } else if (hat === 'couronne_fleurs' || accessory === 'healer') {
    const flowers = [
      { fx: -7, fy: -8.5, col: '#ff7eb3' },
      { fx: 0, fy: -10.5, col: '#ffe066' },
      { fx: 7, fy: -8.5, col: '#c084fc' },
    ];
    ctx.strokeStyle = '#3b8c47';
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.arc(cx, headY - 3 * s, 10 * s, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.3 * s;
    for (const f of flowers) {
      ctx.fillStyle = f.col;
      ctx.beginPath();
      ctx.arc(cx + f.fx * s, headY + f.fy * s, 3.6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff9d6';
      ctx.beginPath();
      ctx.arc(cx + f.fx * s, headY + f.fy * s, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (hat === 'bonnet_renard') {
    const drawEar = (sign: number) => {
      ctx.fillStyle = '#f2783d';
      ctx.beginPath();
      ctx.moveTo(cx + sign * 3.5 * s, headY - 9 * s);
      ctx.quadraticCurveTo(cx + sign * 9 * s, headY - 19 * s, cx + sign * 11 * s, headY - 8 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff0cc';
      ctx.beginPath();
      ctx.moveTo(cx + sign * 5 * s, headY - 9.5 * s);
      ctx.quadraticCurveTo(cx + sign * 8.4 * s, headY - 15.2 * s, cx + sign * 9.5 * s, headY - 9 * s);
      ctx.closePath();
      ctx.fill();
    };
    drawEar(-1);
    drawEar(1);
  } else if (hat === 'bandeau_arene' || accessory === 'arena') {
    ctx.fillStyle = '#8b5cf6';
    ctx.beginPath();
    ctx.roundRect(cx - 10.5 * s, headY - 7.5 * s, 21 * s, 3.6 * s, 2 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx, headY - 5.7 * s, 2.3 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (hat === 'couronne_etoile') {
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(cx - 7.5 * s, headY - 9.5 * s);
    ctx.lineTo(cx - 8.5 * s, headY - 16.5 * s);
    ctx.lineTo(cx - 3.5 * s, headY - 12.5 * s);
    ctx.lineTo(cx, headY - 18.5 * s);
    ctx.lineTo(cx + 3.5 * s, headY - 12.5 * s);
    ctx.lineTo(cx + 8.5 * s, headY - 16.5 * s);
    ctx.lineTo(cx + 7.5 * s, headY - 9.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e879f9';
    ctx.beginPath();
    ctx.arc(cx, headY - 12 * s, 2 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
