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

const FIRMA_BITMAP = {
  letterStops: [0.216, 0.392, 0.569, 0.765, 1.0],
  rows: [
    '......#####........................................',
    '.....#######.................................#####.',
    '.....#######.................................#####.',
    '....###..####....................##..........#####.',
    '....###..####...................###.........#####..',
    '.#..###.#####...................###.........####...',
    '############....................###.........###....',
    '###########.....................####........##.....',
    '..########...................#########.............',
    '....###......................##########....####....',
    '....###......#####.....####..#########....######...',
    '....###....########...#######...###......###.####..',
    '....###....###.####..########...###.....###..####..',
    '....###...###..####.####..###...###.....###.####...',
    '....###...########..###........####.....########...',
    '....####..#######...###........####.....######...#.',
    '....#####.######...#####......######...######..####',
    '....###############################################',
    '.....#############################################.',
    '......##############..#########..#######..#######..',
    '..............####.....######......##........#.....',
  ],
};

export const TYPOGRAPHY_STYLES = [
  {
    id: 'firma',
    label: 'Cursiva · Firma Tecté',
    shortLabel: 'Firma',
    isBitmap: true,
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
function compileBitmapWord(bitmap) {
  const rows = bitmap.rows;
  const gridRows = rows.length;
  const gridCols = rows[0].length;
  const stops = bitmap.letterStops;
  const rawDots = [];

  for (let r = 0; r < gridRows; r++) {
    const line = rows[r];
    for (let c = 0; c < gridCols; c++) {
      if (line[c] !== '#') continue;
      const uX = (c + 0.5) / gridCols;
      let letterIndex = 4;
      for (let l = 0; l < stops.length; l++) {
        if (uX <= stops[l]) {
          letterIndex = l;
          break;
        }
      }
      const prevStop = letterIndex === 0 ? 0 : stops[letterIndex - 1];
      const currStop = stops[letterIndex];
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

  rawDots.sort((a, b) => {
    if (a.letterIndex !== b.letterIndex) return a.letterIndex - b.letterIndex;
    return a.dc * 1.45 + a.dr * 0.3 - (b.dc * 1.45 + b.dr * 0.3);
  });

  return {
    dots: rawDots.map((d, id) => ({ id, ...d })),
    width: gridCols,
    height: gridRows,
  };
}

export function compileCursiveWordDots(styleId = 'parisienne') {
  const style = TYPOGRAPHY_STYLES.find((s) => s.id === styleId);
  if (!style || style.id === 'modular') {
    return compileWordDots();
  }

  if (compiledWordCache.has(styleId)) {
    return compiledWordCache.get(styleId);
  }

  if (style.isBitmap) {
    const result = compileBitmapWord(FIRMA_BITMAP);
    compiledWordCache.set(styleId, result);
    return result;
  }

  if (typeof document === 'undefined') {
    return compileWordDots();
  }

  const word = 'Tecté';
  const targetRows = style.targetRows || 19;

  // Lienzo amplio para no recortar nunca florituras, ascendentes ni tilde
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 360;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return compileWordDots();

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
  const letterStops = [];
  for (let l = 1; l <= word.length; l++) {
    letterStops.push(ctx.measureText(word.slice(0, l)).width / totalAdv);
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
