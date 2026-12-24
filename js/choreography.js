import { compileWordDots } from './glyphs.js';
import {
  mode01Misregistration,
  mode02RotaryRoller,
  mode03MartensClock,
  mode04MonoprintStamp,
} from './modes/printmaking.js';
import {
  mode00Constellation,
  mode05BrownianSuspension,
  mode06ParallaxPlanes,
  mode07TidalShore,
  mode08RadialBreath,
} from './modes/spatial.js';
import {
  mode09CellularGliders,
  mode10MolnarOnePercent,
  mode11LetterPermutation,
  mode12LeWittPerimeter,
} from './modes/concrete.js';
import {
  mode13PoemToWord,
  mode14OrigamiFold,
  mode15MarginSilence,
  mode16Palimpsest,
} from './modes/editorial.js';
import {
  mode17DualMoire,
  mode18ReichPendulums,
  mode19VenetianBlind,
  mode20SunShadow,
} from './modes/optical.js';
import {
  mode21JacquardLoom,
  mode22AbacusRails,
  mode23DendriticFrost,
  mode24BauhausBlocks,
} from './modes/mechanical.js?v=14';
import { clamp, hash01, smoothstep } from './modes/utils.js';

export const MODE_CATALOG = [
  { id: 0, code: '00', group: 'Base', title: 'Constelación', fn: mode00Constellation },

  { id: 1, code: '01', group: 'I · Imprenta', title: 'Descalce CMYK', fn: mode01Misregistration },
  { id: 2, code: '02', group: 'I · Imprenta', title: 'Rodillo Rotativo', fn: mode02RotaryRoller },
  { id: 3, code: '03', group: 'I · Imprenta', title: 'Reloj Martens', fn: mode03MartensClock },
  { id: 4, code: '04', group: 'I · Imprenta', title: 'Sello Monoprint', fn: mode04MonoprintStamp },

  { id: 5, code: '05', group: 'II · Espacio', title: 'Deriva en Suspensión', fn: mode05BrownianSuspension },
  { id: 6, code: '06', group: 'II · Espacio', title: 'Paralaje 3 Planos', fn: mode06ParallaxPlanes },
  { id: 7, code: '07', group: 'II · Espacio', title: 'Marea y Orilla', fn: mode07TidalShore },
  { id: 8, code: '08', group: 'II · Espacio', title: 'Respiración Radial', fn: mode08RadialBreath },

  { id: 9, code: '09', group: 'III · Concreto', title: 'Autómata Celular', fn: mode09CellularGliders },
  { id: 10, code: '10', group: 'III · Concreto', title: 'Desorden 1% (Molnár)', fn: mode10MolnarOnePercent },
  { id: 11, code: '11', group: 'III · Concreto', title: 'Permutación Interna', fn: mode11LetterPermutation },
  { id: 12, code: '12', group: 'III · Concreto', title: 'Circuito LeWitt', fn: mode12LeWittPerimeter },

  { id: 13, code: '13', group: 'IV · Libro', title: 'Párrafo → Palabra', fn: mode13PoemToWord },
  { id: 14, code: '14', group: 'IV · Libro', title: 'Pliegue Origami', fn: mode14OrigamiFold },
  { id: 15, code: '15', group: 'IV · Libro', title: 'Margen y Silencio', fn: mode15MarginSilence },
  { id: 16, code: '16', group: 'IV · Libro', title: 'Palimpsesto', fn: mode16Palimpsest },

  { id: 17, code: '17', group: 'V · Óptica', title: 'Moiré de Dos Rejillas', fn: mode17DualMoire },
  { id: 18, code: '18', group: 'V · Óptica', title: 'Péndulos de Reich', fn: mode18ReichPendulums },
  { id: 19, code: '19', group: 'V · Óptica', title: 'Persiana / Celosía', fn: mode19VenetianBlind },
  { id: 20, code: '20', group: 'V · Óptica', title: 'Sombra Solar', fn: mode20SunShadow },

  { id: 21, code: '21', group: 'VI · Mecánico', title: 'Telar de Jacquard', fn: mode21JacquardLoom },
  { id: 22, code: '22', group: 'VI · Mecánico', title: 'Ábaco de 9 Rieles', fn: mode22AbacusRails },
  { id: 23, code: '23', group: 'VI · Mecánico', title: 'Cristalización', fn: mode23DendriticFrost },
  { id: 24, code: '24', group: 'VI · Mecánico', title: 'Bloques Bauhaus', fn: mode24BauhausBlocks },
];

function buildConnectedGrowthOrder(dots, startIndex) {
  const n = dots.length;
  if (n === 0) return [];

  // Algoritmo de Prim en O(N²) (antes O(N³)) para cambio instantáneo de tipografía
  const visited = new Uint8Array(n);
  const minDist = new Float32Array(n);
  minDist.fill(Infinity);

  const order = new Array(n);
  let current = Math.max(0, Math.min(n - 1, startIndex));

  for (let step = 0; step < n; step++) {
    visited[current] = 1;
    order[step] = dots[current];

    const a = dots[current];
    let bestNext = -1;
    let bestDist = Infinity;

    for (let u = 0; u < n; u++) {
      if (visited[u]) continue;
      const b = dots[u];
      const dr = a.dr - b.dr;
      const dc = a.dc - b.dc;
      const d2 = dr * dr + dc * dc;
      if (d2 < minDist[u]) {
        minDist[u] = d2;
      }
      if (minDist[u] < bestDist) {
        bestDist = minDist[u];
        bestNext = u;
      }
    }

    if (bestNext === -1) break;
    current = bestNext;
  }

  return order;
}

function buildAbacusSlots(word) {
  const byRow = Array.from({ length: word.height }, () => []);
  for (const d of word.dots) {
    byRow[d.dr].push(d);
  }

  const midCol = word.width * 0.5;
  const slots = [];

  for (let r = 0; r < byRow.length; r++) {
    const rowDots = byRow[r].slice().sort((a, b) => a.dc - b.dc);
    const leftSide = rowDots.filter((d) => d.dc < midCol);
    const rightSide = rowDots.filter((d) => d.dc >= midCol);

    leftSide.forEach((dot, idx) => {
      slots.push({
        dot,
        goRight: false,
        edgeRank: idx,
        orderFromCenter: leftSide.length - 1 - idx,
      });
    });

    const rightRev = rightSide.slice().reverse();
    rightRev.forEach((dot, idx) => {
      slots.push({
        dot,
        goRight: true,
        edgeRank: idx,
        orderFromCenter: rightRev.length - 1 - idx,
      });
    });
  }

  return slots;
}

export class WordChoreographer {
  constructor() {
    this.cols = 45;
    this.rows = 25;
    this.modeId = 10;
    this.setWord(compileWordDots());
  }

  setWord(wordData) {
    this.word = wordData;

    this.dotThresholds = this.word.dots.map((d, idx) => {
      const wave =
        Math.sin(d.dc * 0.35 + d.dr * 0.45) * 0.5 +
        Math.cos(d.dc * 0.22 - d.dr * 0.52) * 0.5;
      return clamp(
        (wave * 0.5 + 0.5) * 0.36 + hash01(idx * 7.13) * 0.12,
        0,
        0.48
      );
    });

    this.orbits = this.word.dots.map((_, idx) => ({
      freqR: 0.085 + hash01(idx * 3.1 + 1.2) * 0.09,
      freqC: 0.07 + hash01(idx * 5.7 + 2.9) * 0.085,
      phaseR: hash01(idx * 11.3) * Math.PI * 2,
      phaseC: hash01(idx * 17.9) * Math.PI * 2,
    }));

    this.bfsFromLeft = buildConnectedGrowthOrder(this.word.dots, 0);
    this.bfsFromRight = buildConnectedGrowthOrder(
      this.word.dots,
      this.word.dots.length - 1
    );
    this.abacusSlots = buildAbacusSlots(this.word);
  }

  setMode(id) {
    const found = MODE_CATALOG.find((m) => m.id === id);
    if (found) {
      this.modeId = found.id;
    }
  }

  getCurrentModeMeta() {
    return MODE_CATALOG.find((m) => m.id === this.modeId) ?? MODE_CATALOG[0];
  }

  setGridDimensions(cols, rows) {
    this.cols = cols;
    this.rows = rows;
  }

  step() {}

  getBounds() {
    const minR = 2;
    const maxR = Math.max(minR, this.rows - this.word.height - 2);
    const minC = 2;
    const maxC = Math.max(minC, this.cols - this.word.width - 2);
    return { minR, maxR, minC, maxC };
  }

  getZoneWaypoint(k) {
    const { minR, maxR, minC, maxC } = this.getBounds();
    if (k <= 0) {
      return { row: maxR, col: minC, plate: 0 };
    }
    const zones = [
      [0.14, 0.88],
      [0.50, 0.12],
      [0.86, 0.86],
      [0.16, 0.14],
      [0.48, 0.52],
      [0.88, 0.08],
    ];
    const z = zones[(k - 1) % zones.length];
    return {
      row: clamp(Math.round(minR + (maxR - minR) * z[0]), minR, maxR),
      col: clamp(Math.round(minC + (maxC - minC) * z[1]), minC, maxC),
      plate: ((k % 4) + 4) % 4,
    };
  }

  getCenteredWaypoint(k) {
    const { minR, maxR, minC, maxC } = this.getBounds();
    return {
      row: Math.round((minR + maxR) * 0.5),
      col: Math.round((minC + maxC) * 0.5),
      plate: ((k % 4) + 4) % 4,
    };
  }

  getStarPosition(dotIndex, k) {
    const golden = 0.61803398875;
    const rx = (dotIndex * golden + k * 0.29) % 1.0;
    const ry =
      (dotIndex * 0.381966 + k * 0.47 + Math.floor(dotIndex / 11) * 0.17) % 1.0;

    const r = clamp(Math.round(1 + ry * (this.rows - 3)), 1, this.rows - 2);
    const c = clamp(Math.round(1 + rx * (this.cols - 3)), 1, this.cols - 2);
    return [r, c];
  }

  depositHole(gridBytes, rf, cf, plate, strength) {
    if (strength <= 0.008) return;
    const cols = this.cols;
    const rows = this.rows;
    const baseR = Math.round(rf);
    const baseC = Math.round(cf);
    const p = plate & 3;

    for (let dr = -1; dr <= 1; dr++) {
      const r = baseR + dr;
      if (r < 0 || r >= rows) continue;
      const dy = r - rf;

      for (let dc = -1; dc <= 1; dc++) {
        const c = baseC + dc;
        if (c < 0 || c >= cols) continue;
        const dx = c - cf;

        const dist = Math.hypot(dx, dy);
        if (dist >= 0.91) continue;

        const kernel = smoothstep(0.91, 0.08, dist) * strength;
        const byteVal = Math.min(255, Math.round(kernel * 255));
        const idx = (r * cols + c) * 4 + p;
        if (byteVal > gridBytes[idx]) {
          gridBytes[idx] = byteVal;
        }
      }
    }
  }

  setExactHole(gridBytes, r, c, plate, strength) {
    if (r < 0 || r >= this.rows || c < 0 || c >= this.cols || strength <= 0.01) {
      return;
    }
    const byteVal = Math.min(255, Math.round(strength * 255));
    const idx = (r * this.cols + c) * 4 + (plate & 3);
    if (byteVal > gridBytes[idx]) {
      gridBytes[idx] = byteVal;
    }
  }

  depositVerticalWrapHole(gridBytes, rfUnwrapped, cf, plate, strength) {
    if (strength <= 0.008) return;
    const cols = this.cols;
    const rows = this.rows;
    const rf = ((rfUnwrapped % rows) + rows) % rows;
    const baseR = Math.floor(rf);
    const baseC = Math.round(cf);
    const p = plate & 3;

    for (let dr = -1; dr <= 2; dr++) {
      const rawR = baseR + dr;
      const dy = rawR - rf;
      if (Math.abs(dy) >= 0.91) continue;
      const r = ((rawR % rows) + rows) % rows;

      for (let dc = -1; dc <= 1; dc++) {
        const c = baseC + dc;
        if (c < 0 || c >= cols) continue;
        const dx = c - cf;

        const dist = Math.hypot(dx, dy);
        if (dist >= 0.91) continue;

        const kernel = smoothstep(0.91, 0.08, dist) * strength;
        const byteVal = Math.min(255, Math.round(kernel * 255));
        const idx = (r * cols + c) * 4 + p;
        if (byteVal > gridBytes[idx]) {
          gridBytes[idx] = byteVal;
        }
      }
    }
  }

  writeGrid(gridBytes, time) {
    gridBytes.fill(0);
    const current = this.getCurrentModeMeta();
    current.fn(this, gridBytes, time);
  }
}
