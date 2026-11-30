// Artwork utilities inspired by Mochy's YouTubeUtils.kt, VideoLetterbox.kt & PlaylistCovers.kt

export function upgradeArtworkUrl(url = '', size = 544): string {
  if (!url || typeof url !== 'string') return '';
  if (url.includes('googleusercontent.com')) {
    if (url.includes('=w')) return `${url.split('=w')[0]}=w${size}-h${size}-p-l90-rj`;
    return `${url.split('=')[0]}=w${size}-h${size}-p-l90-rj`;
  }
  if (url.includes('yt3.ggpht.com')) {
    return `${url.split('=')[0]}=s${size}`;
  }
  return url;
}

export function isLetterboxedYtimg(url = ''): boolean {
  return /i\.ytimg\.com\/vi\/[\w-]{11}\/(?:hqdefault|sddefault|default)\.jpg(?:\?|$)/i.test(url);
}

export type TrimResult = {
  dataUrl: string;
  trimmed: boolean;
  insetX: number;
  insetY: number;
};

/**
 * Detects and removes black letterbox bars (top/bottom) and uniform/dark pillarbox bars
 * (left/right) from uploaded thumbnails — inspired by Mochy's VideoLetterbox pixel analyzer.
 * Crops cleanly to a crisp square thumbnail with zero black borders.
 */
export async function trimThumbnailBars(
  source: File | string,
  options: { autoTrim?: boolean; size?: number } = {}
): Promise<TrimResult> {
  const { autoTrim = true, size = 512 } = options;
  const img = await loadImage(source);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  // Sample on a small offscreen canvas for fast, deterministic border analysis
  const sampleW = Math.min(240, natW);
  const sampleH = Math.max(1, Math.round((natH / natW) * sampleW));
  const probe = document.createElement('canvas');
  probe.width = sampleW;
  probe.height = sampleH;
  const pctx = probe.getContext('2d', { willReadFrequently: true });

  let cropLeft = 0;
  let cropRight = natW;
  let cropTop = 0;
  let cropBottom = natH;
  let trimmed = false;

  if (autoTrim && pctx && sampleW >= 16 && sampleH >= 16) {
    pctx.drawImage(img, 0, 0, sampleW, sampleH);
    const { data } = pctx.getImageData(0, 0, sampleW, sampleH);

    // Measure a row or column: returns whether it's a black/dark bar OR a flat solid-color pillarbox
    const scanLine = (length: number, getPixel: (i: number) => [number, number, number]) => {
      let darkCount = 0;
      let rSum = 0, gSum = 0, bSum = 0;
      let rSq = 0, gSq = 0, bSq = 0;
      for (let i = 0; i < length; i++) {
        const [r, g, b] = getPixel(i);
        const luma = (r * 77 + g * 150 + b * 29) >> 8;
        if (luma <= 28) darkCount++;
        rSum += r; gSum += g; bSum += b;
        rSq += r * r; gSq += g * g; bSq += b * b;
      }
      const meanR = rSum / length, meanG = gSum / length, meanB = bSum / length;
      const meanLuma = (meanR * 77 + meanG * 150 + meanB * 29) / 256;
      const variance = Math.max(
        rSq / length - meanR * meanR,
        gSq / length - meanG * meanG,
        bSq / length - meanB * meanB,
        0
      );
      const stdDev = Math.sqrt(variance);
      const isBlackBar = darkCount / length >= 0.92 && meanLuma <= 24;
      const isFlatBorder = stdDev <= 14;
      return { isBlackBar, isFlatBorder, meanR, meanG, meanB, meanLuma };
    };

    const colorClose = (a: { meanR: number; meanG: number; meanB: number }, b: { meanR: number; meanG: number; meanB: number }) =>
      Math.abs(a.meanR - b.meanR) + Math.abs(a.meanG - b.meanG) + Math.abs(a.meanB - b.meanB) < 42;

    // 1. Detect top/bottom letterbox bars first
    const maxY = Math.floor(sampleH * 0.36);
    let topEdge = 0;
    const firstRow = scanLine(sampleW, (x) => {
      const idx = x * 4;
      return [data[idx], data[idx + 1], data[idx + 2]];
    });
    if (firstRow.isBlackBar || firstRow.isFlatBorder) {
      for (let y = 0; y < maxY; y++) {
        const row = scanLine(sampleW, (x) => {
          const idx = (y * sampleW + x) * 4;
          return [data[idx], data[idx + 1], data[idx + 2]];
        });
        if (row.isBlackBar || (row.isFlatBorder && colorClose(row, firstRow))) topEdge = y + 1;
        else break;
      }
    }

    let bottomEdge = 0;
    const lastRow = scanLine(sampleW, (x) => {
      const idx = ((sampleH - 1) * sampleW + x) * 4;
      return [data[idx], data[idx + 1], data[idx + 2]];
    });
    if (lastRow.isBlackBar || lastRow.isFlatBorder) {
      for (let y = 0; y < maxY; y++) {
        const row = scanLine(sampleW, (x) => {
          const idx = ((sampleH - 1 - y) * sampleW + x) * 4;
          return [data[idx], data[idx + 1], data[idx + 2]];
        });
        if (row.isBlackBar || (row.isFlatBorder && colorClose(row, lastRow))) bottomEdge = y + 1;
        else break;
      }
    }

    // Apply small safety margin past edge anti-aliasing if bars found
    const innerTop = topEdge >= 2 ? Math.min(maxY, topEdge + 1) : 0;
    const innerBottom = bottomEdge >= 2 ? Math.min(maxY, bottomEdge + 1) : 0;
    const scanStartY = innerTop;
    const scanEndY = Math.max(scanStartY + 8, sampleH - innerBottom);
    const activeH = scanEndY - scanStartY;

    // 2. Now detect left/right pillarbox bars inside the non-letterboxed vertical band
    const maxX = Math.floor(sampleW * 0.36);
    let leftEdge = 0;
    const firstCol = scanLine(activeH, (i) => {
      const idx = ((scanStartY + i) * sampleW) * 4;
      return [data[idx], data[idx + 1], data[idx + 2]];
    });
    if (firstCol.isBlackBar || firstCol.isFlatBorder) {
      for (let x = 0; x < maxX; x++) {
        const col = scanLine(activeH, (i) => {
          const idx = ((scanStartY + i) * sampleW + x) * 4;
          return [data[idx], data[idx + 1], data[idx + 2]];
        });
        if (col.isBlackBar || (col.isFlatBorder && colorClose(col, firstCol))) leftEdge = x + 1;
        else break;
      }
    }

    let rightEdge = 0;
    const lastCol = scanLine(activeH, (i) => {
      const idx = ((scanStartY + i) * sampleW + (sampleW - 1)) * 4;
      return [data[idx], data[idx + 1], data[idx + 2]];
    });
    if (lastCol.isBlackBar || lastCol.isFlatBorder) {
      for (let x = 0; x < maxX; x++) {
        const col = scanLine(activeH, (i) => {
          const idx = ((scanStartY + i) * sampleW + (sampleW - 1 - x)) * 4;
          return [data[idx], data[idx + 1], data[idx + 2]];
        });
        if (col.isBlackBar || (col.isFlatBorder && colorClose(col, lastCol))) rightEdge = x + 1;
        else break;
      }
    }

    const innerLeft = leftEdge >= 2 ? Math.min(maxX, leftEdge + 1) : 0;
    const innerRight = rightEdge >= 2 ? Math.min(maxX, rightEdge + 1) : 0;

    if (innerTop > 0 || innerBottom > 0 || innerLeft > 0 || innerRight > 0) {
      cropLeft = Math.round((innerLeft / sampleW) * natW);
      cropRight = Math.round(((sampleW - innerRight) / sampleW) * natW);
      cropTop = Math.round((innerTop / sampleH) * natH);
      cropBottom = Math.round(((sampleH - innerBottom) / sampleH) * natH);
      trimmed = true;
    }
  }

  // Center-crop the remaining clean rectangle into a crisp square
  const cleanW = Math.max(16, cropRight - cropLeft);
  const cleanH = Math.max(16, cropBottom - cropTop);
  const squareSide = Math.min(cleanW, cleanH);
  const sx = cropLeft + Math.floor((cleanW - squareSide) / 2);
  const sy = cropTop + Math.floor((cleanH - squareSide) / 2);

  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const octx = out.getContext('2d');
  if (!octx) throw new Error('Could not process thumbnail image.');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(img, sx, sy, squareSide, squareSide, 0, 0, size, size);

  return {
    dataUrl: out.toDataURL('image/jpeg', 0.88),
    trimmed,
    insetX: (natW - cleanW) / (2 * natW),
    insetY: (natH - cleanH) / (2 * natH),
  };
}

function loadImage(source: File | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let revoke = '';
    img.onload = () => {
      if (revoke) URL.revokeObjectURL(revoke);
      resolve(img);
    };
    img.onerror = () => {
      if (revoke) URL.revokeObjectURL(revoke);
      reject(new Error('Could not read the selected image.'));
    };
    if (typeof source === 'string') {
      img.src = source;
    } else {
      revoke = URL.createObjectURL(source);
      img.src = revoke;
    }
  });
}

export type CoverStyle = { id: string; label: string; bg: [string, string, string]; accent: string };

export const COVER_STYLES: CoverStyle[] = [
  { id: 'violet-dusk', label: 'Violet Dusk', bg: ['#2c1846', '#160d24', '#0b0812'], accent: '#d8b4fe' },
  { id: 'sunset-amber', label: 'Warm Ember', bg: ['#4d2219', '#231012', '#10090c'], accent: '#fdba74' },
  { id: 'midnight-ocean', label: 'Deep Tide', bg: ['#112d42', '#0b1826', '#080d14'], accent: '#7dd3fc' },
  { id: 'emerald-mist', label: 'Forest Haze', bg: ['#12382c', '#0b1e1a', '#07100e'], accent: '#6ee7b7' },
];

export function renderGeneratedCover(style: CoverStyle, title: string): string {
  const safeTitle = (title.trim() || 'Untitled Mix').slice(0, 28);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, style.bg[0]);
  grad.addColorStop(0.55, style.bg[1]);
  grad.addColorStop(1, style.bg[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft Mochy-like radial glow
  const glow = ctx.createRadialGradient(380, 120, 10, 380, 120, 290);
  glow.addColorStop(0, style.accent + '44');
  glow.addColorStop(1, style.accent + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle vinyl rings
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  for (const r of [95, 138, 185]) {
    ctx.beginPath();
    ctx.arc(385, 135, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Editorial label
  ctx.fillStyle = style.accent;
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('ADU PLAYLIST', 42, 372);

  // Playlist title wrapped to 2 lines max
  ctx.fillStyle = '#f8f5fc';
  ctx.font = '700 44px system-ui, -apple-system, sans-serif';
  const words = safeTitle.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > 420 && current) {
      lines.push(current);
      current = word;
      if (lines.length === 1) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < 2) lines.push(current);
  lines.forEach((line, i) => ctx.fillText(line, 42, 428 + i * 50));

  return canvas.toDataURL('image/jpeg', 0.88);
}
