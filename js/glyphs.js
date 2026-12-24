/**
 * Glifos modulares exactos de "Tecté" siguiendo las proporciones de mayúsculas
 * y minúsculas de la matriz original de la portada (30 columnas × 9 filas),
 * más compilador halftone para tipografías cursivas caligráficas integradas
 * directamente al motor WebGL2 de los 25 estudios.
 */
export const GLYPHS = {
  T: [
    '......',
    '######',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
  ],
  t: [
    '....',
    '.##.',
    '.##.',
    '####',
    '.##.',
    '.##.',
    '.##.',
    '.##.',
    '.##.',
  ],
  e: [
    '......',
    '......',
    '......',
    '.####.',
    '##..##',
    '##.##.',
    '###...',
    '##...#',
    '.####.',
  ],
  c: [
    '.....',
    '.....',
    '.....',
    '.####',
    '##..#',
    '##...',
    '##...',
    '##..#',
    '.####',
  ],
  é: [
    '....#.',
    '...#..',
    '......',
    '.####.',
    '##..##',
    '##.##.',
    '###...',
    '##...#',
    '.####.',
  ],
};

const FIRMA_SVG = {
  width: 423,
  height: 143,
  strokeWidth: 13,
  letterStops: [0.272, 0.444, 0.596, 0.771, 1.0],
  fillPath:
    'M198.526 97.6088C197.703 98.6966 197.104 100.039 196.696 101.549C197.42 100.741 198.165 99.9063 198.934 99.0451L199.864 98.0041C200.064 97.7808 200.265 97.5559 200.467 97.3291C200.626 97.1513 200.786 96.9725 200.947 96.7925C204.413 92.9175 209.956 89.5635 214.828 86.6159L214.829 86.6152C215.74 86.0642 216.627 85.5274 217.473 85.0041C228.233 78.3455 201.036 94.2927 198.526 97.6088ZM253.277 54.9935C255.532 56.7609 260.481 57.9584 270.024 58.7366C270.506 58.7759 271 58.8142 271.506 58.8514C272.263 62.5011 273.201 67.1224 273.161 69.4818C273.144 69.8125 273.137 69.9564 273.143 69.8856C273.152 69.7598 273.159 69.625 273.161 69.4818L273.179 69.1366L273.199 68.757C273.289 67.0177 273.476 63.4396 273.68 59.0001C274.478 41.6945 275.549 11.2988 272.288 25.6981C271.983 27.0459 271.499 34.9614 270.907 44.6431L270.907 44.6499C270.727 47.5917 270.537 50.6963 270.339 53.8293C269.717 52.1742 268.796 51.755 266.472 51.6361C263.22 51.4697 257.237 51.9135 254.419 52.5731C251.601 53.2326 252.13 54.0945 253.277 54.9935Z',
  strokePaths: [
    'M6.5 40.7108C6.61808 40.7108 15.3037 46.3058 30.7445 55.3689C41.4814 61.6711 50.057 61.5592 55.6851 62.0787C57.3903 62.2361 59.7342 62.1378 62.6279 61.8281M62.6279 61.8281C68.7843 61.1693 77.4293 59.5539 87.7061 57.409C101.906 54.4453 105.375 50.5228 108.586 45.9409C112.45 40.4275 111.305 35.415 108.933 25.0262C108.903 24.8974 108.874 24.7678 108.844 24.6374C107.393 18.2785 102.862 14.3896 98.582 11.4387C92.7559 7.42177 83.0116 6.28817 74.0095 6.53121C70.6169 6.62281 69.642 7.26506 67.6628 9.44179C56.8967 21.2824 59.0529 34.1606 60.5422 43.0554C60.5875 43.3259 60.6322 43.5927 60.6758 43.8557C61.7375 50.2484 62.2859 56.4208 62.6279 61.8281ZM108.844 24.6374L108.933 25.0262M413.902 94.1896C415.076 97.7027 416.216 101.113 416.454 104.344C416.692 107.575 416.049 110.537 413.392 113.52C406.204 119.419 399.327 124.165 392.789 125.856C383.818 128.177 372.903 129.434 361.725 126.989C354.677 125.448 348.524 124.153 343.973 122.563M62.6279 61.8281C62.9373 66.7196 63.0778 70.985 63.2766 74.2212C63.6982 81.0823 65.7776 89.1686 67.0635 99.5933C69.7728 121.559 75.3959 129.532 80.7225 134.068C84.61 137.379 93.5553 136.214 103.106 136.492C110.131 136.696 119.939 132.93 131.01 126.892M131.01 126.892C130.511 126.312 130.034 125.663 129.581 124.94C127.096 120.965 124.78 117.143 124.588 112.32C124.105 100.158 124.117 93.4896 129.151 87.9189C130.995 85.8785 133.219 84.0109 137.586 83.9831C144.931 83.9363 151.351 84.2565 153.044 87.106C155.262 90.8388 157.284 94.9953 156.437 98.5074C154.66 105.876 152.115 114.293 139.608 121.915C136.678 123.701 133.804 125.369 131.01 126.892ZM131.01 126.892C133.326 129.585 136.116 130.809 139.053 131.122C149.939 132.282 160.821 127.109 171.255 123.234C179.781 120.068 185.731 113.8 196.696 101.549M198.934 99.0451C199.24 98.7024 199.55 98.3554 199.864 98.0041C200.064 97.7808 200.265 97.5559 200.467 97.3291C200.626 97.1513 200.786 96.9725 200.947 96.7925C204.413 92.9175 209.956 89.5635 214.828 86.6159L214.829 86.6152C215.74 86.0642 216.627 85.5274 217.473 85.0041C228.233 78.3455 201.036 94.2927 198.526 97.6088C197.703 98.6966 197.104 100.039 196.696 101.549M196.696 101.549C194.956 107.988 196.67 117.489 199.104 123.419C200.986 128.007 207.116 128.65 214.406 129.164C229.483 130.227 243.778 127.111 251.042 124.966C255.421 123.674 258.63 114.8 263.794 102.419C266.382 96.2132 267.586 89.6606 269.008 72.6685C269.359 68.4794 269.7 63.66 270.024 58.7366M196.696 101.549C197.42 100.741 198.165 99.9063 198.934 99.0451M270.024 58.7366C260.481 57.9584 255.532 56.7609 253.277 54.9935C252.13 54.0945 251.601 53.2326 254.419 52.5731C257.237 51.9135 263.22 51.4697 266.472 51.6361C268.796 51.755 269.717 52.1742 270.339 53.8293M270.024 58.7366C270.506 58.7759 271 58.8142 271.506 58.8514M270.024 58.7366C270.131 57.1059 270.236 55.4637 270.339 53.8293M270.339 53.8293C270.588 54.4894 270.789 55.346 271.013 56.4585C271.157 57.1724 271.326 57.9845 271.506 58.8514M273.68 59.0001C274.478 41.6945 275.549 11.2988 272.288 25.6981C271.983 27.0459 271.499 34.9614 270.907 44.6431C270.907 44.6454 270.907 44.6477 270.907 44.6499C270.727 47.5917 270.537 50.6963 270.339 53.8293M273.68 59.0001C274.433 59.048 275.209 59.0939 276.011 59.1378C298.483 60.3703 314.802 57.7905 315.641 57.8417C332.152 58.8488 287.6 68.1283 280.878 74.7757C273.966 81.6106 276.511 93.4741 277.3 99.4399C277.839 103.524 279.832 106.804 282.353 109.912C286.294 114.769 298.463 118.031 320.192 121.77C330.123 123.479 338.238 123.249 343.973 122.563M273.68 59.0001C273.476 63.4396 273.289 67.0177 273.199 68.757M273.68 59.0001C272.932 58.9525 272.207 58.903 271.506 58.8514M343.973 122.563C340.936 121.502 338.612 120.31 337.211 118.826C334.251 115.694 332.579 112.908 332.472 110.334C332.346 107.276 331.571 103.517 333.792 100.599C340.397 91.9223 350.381 81.7574 358.713 81.3083C361.292 81.1693 364.033 81.4844 366.415 82.9039C368.474 84.1313 371.204 86.4212 371.753 90.1631C372.223 93.3687 373.402 98.8235 370.737 104.165C367.066 111.524 361.998 118.134 352.741 120.842C351.411 121.232 348.401 122.033 343.973 122.563ZM273.161 69.4818C273.159 69.625 273.153 69.7598 273.143 69.8856C273.137 69.9564 273.144 69.8125 273.161 69.4818ZM273.161 69.4818C273.201 67.1224 272.263 62.5011 271.506 58.8514M273.161 69.4818C273.166 69.3832 273.172 69.2678 273.179 69.1366M273.161 69.4818L273.179 69.1366M198.934 99.0451L199.864 98.0041M273.199 68.757L273.179 69.1366M273.199 68.757C273.191 68.8953 273.185 69.0221 273.179 69.1366M270.907 44.6431L270.907 44.6499',
    'M362.5 52.5L376.5 35.5',
  ],
};

export const TYPOGRAPHY_STYLES = [
  {
    id: 'firma',
    label: 'Cursiva · Firma Tecté',
    shortLabel: 'Firma',
    isSvg: true,
    targetRows: 19,
    threshold: 0.24,
  },
  {
    id: 'parisienne',
    label: 'Cursiva · Parisienne',
    shortLabel: 'Parisienne',
    fontFamily: '"Parisienne", Georgia, serif',
    fontLoadSpec: '400 64px "Parisienne"',
    fontWeight: '400',
    fontStyle: 'normal',
    targetRows: 19,
    strokeRatio: 0.028,
    threshold: 0.24,
  },
  {
    id: 'allura',
    label: 'Cursiva · Allura',
    shortLabel: 'Allura',
    fontFamily: '"Allura", Georgia, serif',
    fontLoadSpec: '400 64px "Allura"',
    fontWeight: '400',
    fontStyle: 'normal',
    targetRows: 20,
    strokeRatio: 0.030,
    threshold: 0.23,
  },
  {
    id: 'pinyon',
    label: 'Cursiva · Pinyon',
    shortLabel: 'Pinyon',
    fontFamily: '"Pinyon Script", Georgia, serif',
    fontLoadSpec: '400 64px "Pinyon Script"',
    fontWeight: '400',
    fontStyle: 'normal',
    targetRows: 20,
    strokeRatio: 0.036,
    threshold: 0.21,
  },
  {
    id: 'cormorant',
    label: 'Cursiva · Cormorant',
    shortLabel: 'Cormorant',
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontLoadSpec: 'italic 600 64px "Cormorant Garamond"',
    fontWeight: '600',
    fontStyle: 'italic',
    targetRows: 18,
    strokeRatio: 0.020,
    threshold: 0.26,
  },
  {
    id: 'modular',
    label: 'Modular · Portada',
    shortLabel: 'Modular',
  },
];

const compiledWordCache = new Map();

export function invalidateTypographyCache(styleId) {
  if (styleId) {
    compiledWordCache.delete(styleId);
  } else {
    compiledWordCache.clear();
  }
}

const KERN = {
  'T:e': 0, // la 'e' entra ópticamente bajo el ala derecha de la 'T' (2 huecos al tallo)
  'e:c': 1,
  'c:t': 1,
  't:é': 1,
};

export const WORD_HEIGHT = 9;

/**
 * Compila los puntos relativos (dr, dc) que forman la palabra "Tecté" modular,
 * ordenados con metadatos por letra para coreografiar el flujo continuo.
 */
export function compileWordDots() {
  const word = 'Tecté';
  const dots = [];
  let cursorC = 0;

  for (let lIdx = 0; lIdx < word.length; lIdx++) {
    const ch = word[lIdx];
    const g = GLYPHS[ch];
    for (let r = 0; r < g.length; r++) {
      for (let c = 0; c < g[r].length; c++) {
        if (g[r][c] === '#') {
          dots.push({
            id: dots.length,
            dr: r,
            dc: cursorC + c,
            letterIndex: lIdx,
            localR: r,
            localC: c,
          });
        }
      }
    }
    if (lIdx < word.length - 1) {
      cursorC += g[0].length + (KERN[`${ch}:${word[lIdx + 1]}`] ?? 1);
    } else {
      cursorC += g[0].length;
    }
  }

  return {
    dots,
    width: cursorC, // 30 columnas
    height: WORD_HEIGHT, // 9 filas
  };
}

/**
 * Rasteriza una tipografía cursiva elegante ("Tecté") a una retícula halftone
 * limpia y continua (supermuestreo 4× + refuerzo mínimo de trazos finos) para
 * que corra nativamente en el shader WebGL2 y en los 25 modos de movimiento.
 */
export function compileCursiveWordDots(styleId = 'parisienne') {
  const style = TYPOGRAPHY_STYLES.find((s) => s.id === styleId);
  if (!style || style.id === 'modular' || typeof document === 'undefined') {
    return compileWordDots();
  }

  if (compiledWordCache.has(styleId)) {
    return compiledWordCache.get(styleId);
  }

  const word = 'Tecté';
  const targetRows = style.targetRows || 19;

  // Lienzo amplio para no recortar nunca florituras, ascendentes ni tilde
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return compileWordDots();

  let letterStops = [0.22, 0.42, 0.60, 0.78, 1.0];

  if (style.isSvg) {
    const scale = 2;
    canvas.width = Math.ceil(FIRMA_SVG.width * scale);
    canvas.height = Math.ceil(FIRMA_SVG.height * scale);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(scale, scale);
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = FIRMA_SVG.strokeWidth;
    ctx.fill(new Path2D(FIRMA_SVG.fillPath), 'evenodd');
    for (const d of FIRMA_SVG.strokePaths) {
      ctx.stroke(new Path2D(d));
    }
    ctx.restore();
    letterStops = FIRMA_SVG.letterStops;
  } else {
    canvas.width = 960;
    canvas.height = 360;
    const probeSize = 148;
    const makeFont = (px) => `${style.fontStyle} ${style.fontWeight} ${px}px ${style.fontFamily}`;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = makeFont(probeSize);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    const baseX = 120;
    const baseY = 235;
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.5, probeSize * style.strokeRatio);
    ctx.strokeText(word, baseX, baseY);
    ctx.fillText(word, baseX, baseY);

    const totalAdv = Math.max(1, ctx.measureText(word).width);
    letterStops = [];
    for (let l = 1; l <= word.length; l++) {
      letterStops.push(ctx.measureText(word.slice(0, l)).width / totalAdv);
    }
  }

  // Encontrar bounding box exacto de tinta en píxeles supermuestreados
  const raw = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let minPxX = canvas.width;
  let maxPxX = -1;
  let minPxY = canvas.height;
  let maxPxY = -1;

  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (raw[(y * canvas.width + x) * 4 + 3] > 28) {
        if (x < minPxX) minPxX = x;
        if (x > maxPxX) maxPxX = x;
        if (y < minPxY) minPxY = y;
        if (y > maxPxY) maxPxY = y;
      }
    }
  }

  if (maxPxX <= minPxX || maxPxY <= minPxY) {
    return compileWordDots();
  }

  const inkH = maxPxY - minPxY + 1;
  const inkW = maxPxX - minPxX + 1;
  const cellPx = inkH / targetRows;
  const gridCols = Math.max(36, Math.min(82, Math.ceil(inkW / cellPx)));
  const gridRows = targetRows;

  const rawDots = [];
  const thresh = style.threshold ?? 0.22;

  for (let r = 0; r < gridRows; r++) {
    const y0 = Math.floor(minPxY + r * cellPx);
    const y1 = Math.min(canvas.height - 1, Math.ceil(minPxY + (r + 1) * cellPx));

    for (let c = 0; c < gridCols; c++) {
      const x0 = Math.floor(minPxX + c * cellPx);
      const x1 = Math.min(canvas.width - 1, Math.ceil(minPxX + (c + 1) * cellPx));

      let sumA = 0;
      let peakA = 0;
      let count = 0;
      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          const a = raw[(py * canvas.width + px) * 4 + 3] / 255;
          sumA += a;
          if (a > peakA) peakA = a;
          count++;
        }
      }

      const avgA = count > 0 ? sumA / count : 0;
      // Preserva trazos finos caligráficos (peakA alto) sin engrosar en exceso los óvalos
      const score = avgA * 0.72 + peakA * 0.28;
      if (score >= thresh) {
        const uX = (c + 0.5) / gridCols;
        let letterIndex = 4;
        for (let l = 0; l < letterStops.length; l++) {
          if (uX <= letterStops[l]) {
            letterIndex = l;
            break;
          }
        }
        const prevStop = letterIndex === 0 ? 0 : letterStops[letterIndex - 1];
        const currStop = letterStops[letterIndex];
        const localU =
          currStop > prevStop
            ? Math.max(0, Math.min(1, (uX - prevStop) / (currStop - prevStop)))
            : 0.5;

        rawDots.push({
          dr: r,
          dc: c,
          letterIndex,
          localR: Math.round((r / Math.max(1, gridRows - 1)) * 8),
          localC: Math.round(localU * 5),
        });
      }
    }
  }

  if (rawDots.length < 40) {
    return compileWordDots();
  }

  // Recortar márgenes vacíos y ordenar siguiendo el flujo caligráfico T -> e -> c -> t -> é
  let minR = Infinity;
  let maxR = -Infinity;
  let minC = Infinity;
  let maxC = -Infinity;
  for (const d of rawDots) {
    if (d.dr < minR) minR = d.dr;
    if (d.dr > maxR) maxR = d.dr;
    if (d.dc < minC) minC = d.dc;
    if (d.dc > maxC) maxC = d.dc;
  }

  const trimmed = rawDots.map((d) => ({
    dr: d.dr - minR,
    dc: d.dc - minC,
    letterIndex: d.letterIndex,
    localR: d.localR,
    localC: d.localC,
  }));

  trimmed.sort((a, b) => {
    if (a.letterIndex !== b.letterIndex) return a.letterIndex - b.letterIndex;
    const flowA = a.dc * 1.45 + a.dr * 0.3;
    const flowB = b.dc * 1.45 + b.dr * 0.3;
    return flowA - flowB;
  });

  const dots = trimmed.map((d, id) => ({ id, ...d }));
  const result = {
    dots,
    width: maxC - minC + 1,
    height: maxR - minR + 1,
  };
  compiledWordCache.set(styleId, result);
  return result;
}
