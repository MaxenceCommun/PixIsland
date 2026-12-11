import type { AvatarConfig, Direction } from '../shared/types.js';

// Smooth HD 2D Illustrated Asset Loader + Storybook Chibi Character Renderer (matching npc_mina & creatures)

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

export function buildStorybookCharacterSvg(
  avatar: AvatarConfig,
  dir: Direction,
  accessory?: 'shop' | 'arena' | 'houses' | 'healer'
): string {
  const ink = '#5a3825'; // Exact warm storybook brown ink matching Mina & Flammiche
  const hair = avatar.hairColor;
  const hairHi = adjustHex(hair, 38);
  const hairSh = adjustHex(hair, -28);
  const outfit = avatar.outfitColor;
  const outfitHi = adjustHex(outfit, 30);
  const outfitSh = adjustHex(outfit, -28);
  const skin = avatar.skinColor;
  const skinHi = adjustHex(skin, 14);
  const skinSh = adjustHex(skin, -24);
  const hat = avatar.hat ?? 'none';

  const eyeShift = dir === 'left' ? -6 : dir === 'right' ? 6 : 0;
  const isBack = dir === 'up';

  const capeSvg =
    accessory === 'arena'
      ? `<path d="M92 134 Q68 178 76 206 Q128 216 180 206 Q188 178 164 134 Z" fill="url(#capeG)" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`
      : '';

  const backpackSvg =
    !accessory && isBack
      ? `<rect x="94" y="138" width="68" height="54" rx="16" fill="#c78a52" stroke="${ink}" stroke-width="3"/>
         <path d="M96 156 Q128 168 160 156" fill="none" stroke="${ink}" stroke-width="2.8"/>
         <circle cx="128" cy="164" r="5" fill="#f5c451" stroke="${ink}" stroke-width="2.2"/>`
      : '';

  const faceSvg = isBack
    ? `<ellipse cx="128" cy="96" rx="48" ry="43" fill="url(#hairG)" stroke="${ink}" stroke-width="3"/>
       <path d="M96 76 Q128 60 160 76" fill="none" stroke="${hairHi}" stroke-width="5" stroke-linecap="round" opacity="0.5"/>`
    : `
      <!-- Cute side ears -->
      <ellipse cx="82" cy="100" rx="7.5" ry="9.5" fill="${skin}" stroke="${ink}" stroke-width="2.8"/>
      <ellipse cx="174" cy="100" rx="7.5" ry="9.5" fill="${skin}" stroke="${ink}" stroke-width="2.8"/>
      <!-- Soft oval face -->
      <ellipse cx="128" cy="98" rx="44" ry="38" fill="url(#skinG)" stroke="${ink}" stroke-width="3"/>
      <!-- Soft rosy watercolor cheeks -->
      <ellipse cx="${99 + eyeShift * 0.6}" cy="109" rx="10" ry="5.8" fill="#ff8f9e" opacity="0.45"/>
      <ellipse cx="${157 + eyeShift * 0.6}" cy="109" rx="10" ry="5.8" fill="#ff8f9e" opacity="0.45"/>
      <!-- Expressive storybook eyes (matching Mina) -->
      <g transform="translate(${eyeShift},0)">
        <ellipse cx="109" cy="98" rx="8.8" ry="10.2" fill="#ffffff"/>
        <ellipse cx="110" cy="98" rx="7" ry="8.8" fill="#5e3a24"/>
        <ellipse cx="110" cy="99" rx="4.2" ry="5.5" fill="#2e1b12"/>
        <circle cx="106.5" cy="94" r="3" fill="#ffffff"/>
        <circle cx="113" cy="102" r="1.4" fill="#ffffff"/>
        <path d="M99 94 Q109 85 119 93" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M101 82 Q109 78 117 82" fill="none" stroke="${ink}" stroke-width="2.3" stroke-linecap="round"/>

        <ellipse cx="147" cy="98" rx="8.8" ry="10.2" fill="#ffffff"/>
        <ellipse cx="146" cy="98" rx="7" ry="8.8" fill="#5e3a24"/>
        <ellipse cx="146" cy="99" rx="4.2" ry="5.5" fill="#2e1b12"/>
        <circle cx="142.5" cy="94" r="3" fill="#ffffff"/>
        <circle cx="149" cy="102" r="1.4" fill="#ffffff"/>
        <path d="M137 93 Q147 85 157 94" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M139 82 Q147 78 155 82" fill="none" stroke="${ink}" stroke-width="2.3" stroke-linecap="round"/>

        <path d="M121 113 Q128 119 135 113" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>
      </g>
      <!-- Sculpted layered bangs & hair crown -->
      <path d="M79 96 C77 58 102 44 128 44 C154 44 179 58 177 96 C172 84 166 74 158 70 C152 79 144 84 136 84 C139 76 140 69 136 64 C126 78 114 85 100 84 C104 77 104 72 101 68 C92 76 84 85 79 96 Z"
            fill="url(#hairG)" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M97 61 Q128 49 159 61" fill="none" stroke="${hairHi}" stroke-width="5" stroke-linecap="round" opacity="0.5"/>
    `;

  let accessoryPropSvg = '';
  if (accessory === 'shop') {
    accessoryPropSvg = `
      <path d="M107 154 L149 154 L154 202 Q128 208 102 202 Z" fill="#fffaf0" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <rect x="116" y="176" width="24" height="14" rx="4" fill="#f3e6cf" stroke="${ink}" stroke-width="2.2"/>
      <path d="M168 176 Q184 164 200 176 L196 198 Q184 204 172 198 Z" fill="#d9a15b" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M174 174 Q184 156 194 174" fill="none" stroke="${ink}" stroke-width="2.8"/>
    `;
  } else if (accessory === 'arena') {
    accessoryPropSvg = `
      <path d="M104 140 Q128 152 152 140" fill="none" stroke="#fde047" stroke-width="4" stroke-linecap="round"/>
      <path d="M100 176 Q128 184 156 176" fill="none" stroke="#4c1d95" stroke-width="4.5" stroke-linecap="round"/>
      <circle cx="128" cy="180" r="5" fill="#fde047" stroke="${ink}" stroke-width="2.2"/>
    `;
  } else if (accessory === 'healer') {
    accessoryPropSvg = `
      <path d="M98 186 Q128 196 158 186" fill="none" stroke="#fff3f8" stroke-width="3.5" stroke-dasharray="6 6" stroke-linecap="round"/>
      <circle cx="186" cy="176" r="14" fill="#ff85b3" stroke="${ink}" stroke-width="2.8"/>
      <circle cx="182" cy="171" r="4" fill="#ffd9e8"/>
      <rect x="181" y="156" width="10" height="8" rx="3" fill="#d9a15b" stroke="${ink}" stroke-width="2.5"/>
    `;
  } else if (!accessory) {
    accessoryPropSvg = `
      <path d="M100 137 Q128 152 156 137 Q159 149 150 155 Q128 164 106 155 Q97 149 100 137 Z" fill="#fff3d1" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M136 152 L144 173 Q138 178 131 172 L126 154 Z" fill="#ffe7ad" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M100 176 Q128 184 156 176" fill="none" stroke="#8c5835" stroke-width="4.5" stroke-linecap="round"/>
      <circle cx="128" cy="180" r="4.8" fill="#f5c451" stroke="${ink}" stroke-width="2.2"/>
    `;
  }

  let hatSvg = '';
  if (hat === 'chapeau_paille') {
    hatSvg = `
      <ellipse cx="128" cy="60" rx="70" ry="20" fill="#f0c86e" stroke="${ink}" stroke-width="3"/>
      <path d="M84 58 C84 24 172 24 172 58 Z" fill="#f7da8f" stroke="${ink}" stroke-width="3"/>
      <path d="M86 55 Q128 64 170 55" fill="none" stroke="#36a89c" stroke-width="7.5" stroke-linecap="round"/>
      <ellipse cx="96" cy="54" rx="10" ry="6" fill="#4cc4b7" stroke="${ink}" stroke-width="2.5"/>
    `;
  } else if (hat === 'couronne_fleurs' || accessory === 'healer') {
    hatSvg = `
      <path d="M88 64 Q128 46 168 64" fill="none" stroke="#4ca857" stroke-width="7" stroke-linecap="round"/>
      <circle cx="98" cy="58" r="10" fill="#ff85b3" stroke="${ink}" stroke-width="2.5"/><circle cx="98" cy="58" r="3.5" fill="#fff59d"/>
      <circle cx="128" cy="50" r="11" fill="#ffe066" stroke="${ink}" stroke-width="2.5"/><circle cx="128" cy="50" r="3.5" fill="#ff8f66"/>
      <circle cx="158" cy="58" r="10" fill="#c792f7" stroke="${ink}" stroke-width="2.5"/><circle cx="158" cy="58" r="3.5" fill="#ffffff"/>
    `;
  } else if (hat === 'bonnet_renard') {
    hatSvg = `
      <path d="M84 68 Q78 24 114 48 Z" fill="#f27a3d" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M90 62 Q88 38 107 52 Z" fill="#fff0cc"/>
      <path d="M172 68 Q178 24 142 48 Z" fill="#f27a3d" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M166 62 Q168 38 149 52 Z" fill="#fff0cc"/>
    `;
  } else if (hat === 'bandeau_arene' || accessory === 'arena') {
    hatSvg = `
      <path d="M82 68 Q128 54 174 68 L172 79 Q128 66 84 79 Z" fill="#8b5cf6" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <polygon points="128,57 132,65 140,65 134,70 136,78 128,73 120,78 122,70 116,65 124,65" fill="#fde047" stroke="${ink}" stroke-width="2.2"/>
    `;
  } else if (hat === 'couronne_etoile') {
    hatSvg = `
      <path d="M98 56 L94 26 L114 42 L128 18 L142 42 L162 26 L158 56 Z" fill="#fbbf24" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="128" cy="43" r="6" fill="#e879f9" stroke="${ink}" stroke-width="2.2"/>
    `;
  }

  const backHairSvg =
    accessory === 'healer'
      ? `<path d="M78 96 Q68 128 84 142 Q96 144 102 134 L154 134 Q160 144 172 142 Q188 128 178 96 Z" fill="${hairSh}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`
      : `<path d="M82 96 Q78 118 90 128 L166 128 Q178 118 174 96 Z" fill="${hairSh}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <defs>
      <radialGradient id="skinG" cx="42%" cy="35%" r="65%">
        <stop offset="0%" stop-color="${skinHi}"/>
        <stop offset="78%" stop-color="${skin}"/>
        <stop offset="100%" stop-color="${skinSh}"/>
      </radialGradient>
      <linearGradient id="hairG" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${hairHi}"/>
        <stop offset="50%" stop-color="${hair}"/>
        <stop offset="100%" stop-color="${hairSh}"/>
      </linearGradient>
      <linearGradient id="outfitG" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${outfitHi}"/>
        <stop offset="65%" stop-color="${outfit}"/>
        <stop offset="100%" stop-color="${outfitSh}"/>
      </linearGradient>
      <linearGradient id="capeG" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#8b5cf6"/>
        <stop offset="100%" stop-color="#5b21b6"/>
      </linearGradient>
    </defs>

    ${backHairSvg}
    ${capeSvg}

    <!-- Graceful tapered legs & boots -->
    <path d="M107 196 L104 224 Q104 231 112 231 L118 231 Q121 224 119 198 Z" fill="${skin}" stroke="${ink}" stroke-width="2.8"/>
    <path d="M149 196 L152 224 Q152 231 144 231 L138 231 Q135 224 137 198 Z" fill="${skin}" stroke="${ink}" stroke-width="2.8"/>
    <ellipse cx="110" cy="233" rx="13" ry="8" fill="#8f5d38" stroke="${ink}" stroke-width="3"/>
    <ellipse cx="146" cy="233" rx="13" ry="8" fill="#8f5d38" stroke="${ink}" stroke-width="3"/>
    <path d="M102 230 Q110 227 118 230 M138 230 Q146 227 154 230" fill="none" stroke="#c79060" stroke-width="2.4" stroke-linecap="round"/>

    <!-- Graceful arms with cute hands -->
    <path d="M98 145 Q80 164 76 181 Q76 189 84 187 Q92 181 104 158 Z" fill="${skin}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M158 145 Q176 164 180 181 Q180 189 172 187 Q164 181 152 158 Z" fill="${skin}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
    <ellipse cx="96" cy="148" rx="11.5" ry="10.5" fill="${outfitHi}" stroke="${ink}" stroke-width="2.8"/>
    <ellipse cx="160" cy="148" rx="11.5" ry="10.5" fill="${outfitHi}" stroke="${ink}" stroke-width="2.8"/>

    <!-- Flared cozy tunic / dress with painted folds -->
    <path d="M104 138 L152 138 L164 198 Q128 210 92 198 Z" fill="url(#outfitG)" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M114 168 Q112 186 110 198 M142 168 Q144 186 146 198" fill="none" stroke="${outfitSh}" stroke-width="2.8" stroke-linecap="round" opacity="0.55"/>

    <!-- Neck with soft chin shadow -->
    <rect x="119" y="128" width="18" height="14" rx="6" fill="${skin}" stroke="${ink}" stroke-width="2.6"/>
    <path d="M121 134 Q128 139 135 134" fill="none" stroke="${skinSh}" stroke-width="3"/>

    ${accessoryPropSvg}
    ${backpackSvg}
    ${faceSvg}
    ${hatSvg}
  </svg>`;
}

const charSvgImageCache = new Map<string, HTMLImageElement>();

function getStorybookCharacterImage(
  avatar: AvatarConfig,
  dir: Direction,
  accessory?: 'shop' | 'arena' | 'houses' | 'healer'
): HTMLImageElement {
  const key = `${avatar.hairColor}|${avatar.outfitColor}|${avatar.skinColor}|${avatar.hat ?? 'none'}|${dir}|${accessory ?? ''}`;
  const cached = charSvgImageCache.get(key);
  if (cached) return cached;
  const svg = buildStorybookCharacterSvg(avatar, dir, accessory);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  charSvgImageCache.set(key, img);
  return img;
}

/**
 * Draws a storybook 2D illustrated character matching npc_mina & creature sprites.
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
  const isMina = accessory === 'houses';
  const img = isMina
    ? getPropImage('npc_mina')
    : getStorybookCharacterImage(avatar, dir, accessory);

  const wave = Math.sin(walkPhase);
  const hop = Math.abs(wave) * 2.4;
  const tilt = wave * 0.045;
  const drawSize = size * 1.54;

  ctx.save();
  // Soft oval shadow matching Mina & Flammiche
  ctx.fillStyle = 'rgba(24, 38, 28, 0.22)';
  ctx.beginPath();
  ctx.ellipse(px, py + 4, size * 0.36, size * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();

  if (img.complete && img.naturalWidth > 0) {
    ctx.translate(px, py + 8 - hop);
    ctx.rotate(tilt);
    ctx.drawImage(img, -drawSize / 2, -drawSize, drawSize, drawSize);
  }
  ctx.restore();
}
