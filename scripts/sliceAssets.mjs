import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

/**
 * Slices a 2x2 sprite sheet on a white background into 4 transparent trimmed PNGs
 * using edge-connected BFS flood-fill + anti-aliased white-fringe cleanup.
 */
async function sliceQuadSheet(inputPath, outputs, targetSize = 256) {
  const img = sharp(inputPath).ensureAlpha();
  const meta = await img.metadata();
  const W = meta.width;
  const H = meta.height;
  const halfW = Math.floor(W / 2);
  const halfH = Math.floor(H / 2);

  const coords = [
    { left: 0, top: 0 },
    { left: halfW, top: 0 },
    { left: 0, top: halfH },
    { left: halfW, top: halfH },
  ];

  for (let i = 0; i < 4; i++) {
    const outPath = outputs[i];
    if (!outPath) continue;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });

    const { data, info } = await sharp(inputPath)
      .extract({ left: coords[i].left, top: coords[i].top, width: halfW, height: halfH })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const w = info.width;
    const h = info.height;
    const pixels = new Uint8Array(data);
    const visited = new Uint8Array(w * h);
    const isBg = new Uint8Array(w * h);

    const isNearWhite = (idx) => {
      const p = idx * 4;
      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      return min >= 224 && max - min <= 28;
    };

    // BFS flood-fill from all 4 outer borders of the quadrant
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const enqueue = (x, y) => {
      const idx = y * w + x;
      if (visited[idx]) return;
      if (!isNearWhite(idx)) return;
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[tail++] = idx;
    };

    for (let x = 0; x < w; x++) {
      enqueue(x, 0);
      enqueue(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      enqueue(0, y);
      enqueue(w - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) enqueue(x - 1, y);
      if (x < w - 1) enqueue(x + 1, y);
      if (y > 0) enqueue(x, y - 1);
      if (y < h - 1) enqueue(x, y + 1);
    }

    // Apply transparency to background
    for (let idx = 0; idx < w * h; idx++) {
      if (isBg[idx]) {
        pixels[idx * 4 + 3] = 0;
      }
    }

    // Anti-alias soft fringe pass (2 iterations for silky-smooth edges)
    for (let pass = 0; pass < 2; pass++) {
      const toFade = [];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = y * w + x;
          if (pixels[idx * 4 + 3] === 0) continue;
          const touchesTransparent =
            pixels[(idx - 1) * 4 + 3] === 0 ||
            pixels[(idx + 1) * 4 + 3] === 0 ||
            pixels[(idx - w) * 4 + 3] === 0 ||
            pixels[(idx + w) * 4 + 3] === 0;
          if (!touchesTransparent) continue;
          const r = pixels[idx * 4];
          const g = pixels[idx * 4 + 1];
          const b = pixels[idx * 4 + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          if (lum > 205 && sat < 38) {
            toFade.push(idx);
          }
        }
      }
      for (const idx of toFade) {
        pixels[idx * 4 + 3] = pass === 0 ? 0 : Math.round(pixels[idx * 4 + 3] * 0.35);
      }
    }

    // Compute tight bounding box
    let minX = w, minY = h, maxX = 0, maxY = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (pixels[(y * w + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const pad = 4;
    const cropLeft = Math.max(0, minX - pad);
    const cropTop = Math.max(0, minY - pad);
    const cropW = Math.max(1, Math.min(w - cropLeft, maxX - minX + 1 + pad * 2));
    const cropH = Math.max(1, Math.min(h - cropTop, maxY - minY + 1 + pad * 2));

    await sharp(Buffer.from(pixels), { raw: { width: w, height: h, channels: 4 } })
      .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
      .resize(targetSize, targetSize, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png({ compressionLevel: 8 })
      .toFile(outPath);

    console.log('✓', path.relative(process.cwd(), outPath));
  }
}

const manifestPath = process.argv[2];
if (!manifestPath) {
  console.error('Usage: node scripts/sliceAssets.mjs <manifest.json>');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
for (const job of manifest) {
  await sliceQuadSheet(job.input, job.outputs, job.size ?? 256);
}
console.log('All sprites sliced successfully!');
