import { sampleInks, toCssRgb } from './palettes.js';

const FONTS = {
  parisienne: {
    css: '400 {size}px "Parisienne", Georgia, serif',
    scale: 1.0,
    yOffset: 0.04,
  },
  allura: {
    css: '400 {size}px "Allura", Georgia, serif',
    scale: 1.18,
    yOffset: 0.05,
  },
  pinyon: {
    css: '400 {size}px "Pinyon Script", Georgia, serif',
    scale: 1.08,
    yOffset: 0.06,
  },
  cormorant: {
    css: 'italic 600 {size}px "Cormorant Garamond", Georgia, serif',
    scale: 0.96,
    yOffset: 0.02,
  },
};

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const offscreen = document.createElement('canvas');
const offCtx = offscreen.getContext('2d', { willReadFrequently: true });

const fontButtons = Array.from(document.querySelectorAll('[data-font]'));
const renderButtons = Array.from(document.querySelectorAll('[data-render]'));

const inks = sampleInks('munari-cielo');
const dotCss = toCssRgb(inks.dot);
const plateHex = inks.plates.map(toCssRgb);

let activeFontKey = 'parisienne';
let renderMode = 'solid'; // 'solid' | 'halftone'
let width = 1;
let height = 1;
let dpr = 1;

let halftoneSamples = [];
let wordBounds = { minX: 0, maxX: 1 };
let maskDirty = true;

function getFontSpec() {
  const f = FONTS[activeFontKey] ?? FONTS.parisienne;
  const baseSize = Math.min(width * 0.27, height * 0.44, 340);
  const size = Math.round(baseSize * f.scale);
  return {
    font: f.css.replace('{size}', String(size)),
    size,
    centerY: height * 0.5 + size * f.yOffset,
  };
}

function rebuildMaskAndSamples() {
  offscreen.width = Math.max(1, Math.floor(width * dpr));
  offscreen.height = Math.max(1, Math.floor(height * dpr));
  offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  offCtx.clearRect(0, 0, width, height);

  const spec = getFontSpec();
  offCtx.font = spec.font;
  offCtx.textAlign = 'center';
  offCtx.textBaseline = 'middle';
  offCtx.fillStyle = '#000000';
  offCtx.fillText('Tecté', width * 0.5, spec.centerY);

  // Medir extensión horizontal para el barrido continuo Munari Cielo
  const metrics = offCtx.measureText('Tecté');
  const halfW = Math.max(120, metrics.width * 0.54);
  wordBounds = {
    minX: width * 0.5 - halfW,
    maxX: width * 0.5 + halfW,
  };

  // Muestrear los puntos de la retícula halftone que caen sobre la cursiva
  const cell = Math.max(8, Math.min(width / 82, height / 44, 15));
  const data = offCtx.getImageData(0, 0, offscreen.width, offscreen.height).data;
  const strideW = offscreen.width;
  const strideH = offscreen.height;
  const samples = [];

  for (let y = cell * 0.5; y < height; y += cell) {
    for (let x = cell * 0.5; x < width; x += cell) {
      const px = Math.min(strideW - 1, Math.floor(x * dpr));
      const py = Math.min(strideH - 1, Math.floor(y * dpr));
      const alpha = data[(py * strideW + px) * 4 + 3] / 255;
      if (alpha > 0.14) {
        samples.push({ x, y, alpha, rMax: cell * 0.49 });
      }
    }
  }

  halftoneSamples = samples;
  maskDirty = false;
}

function drawPaperGrid() {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const cell = Math.max(18, Math.min(width / 46, height / 25));
  const offX = (width - Math.floor(width / cell) * cell) * 0.5;
  const offY = (height - Math.floor(height / cell) * cell) * 0.5;
  const dotR = cell * 0.185;

  ctx.fillStyle = dotCss;
  ctx.beginPath();
  for (let y = offY + cell * 0.5; y < height; y += cell) {
    for (let x = offX + cell * 0.5; x < width; x += cell) {
      ctx.moveTo(x + dotR, y);
      ctx.arc(x, y, dotR, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}

function drawFrame(timeSec) {
  if (maskDirty) {
    rebuildMaskAndSamples();
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawPaperGrid();

  const span = Math.max(1, wordBounds.maxX - wordBounds.minX);
  // Relevo cromático continuo por barrido en Munari Cielo (sin degradados internos)
  const waveSpeed = 0.085; // ~11.7s por barrido de izquierda a derecha
  const phase = timeSec * waveSpeed;

  if (renderMode === 'solid') {
    const spec = getFontSpec();
    // Dibuja la cursiva nítida y le aplica dos tintas planas en relevo limpio
    const baseIdx = ((Math.floor(phase) % 4) + 4) % 4;
    const nextIdx = (baseIdx + 1) % 4;
    const frac = phase - Math.floor(phase);
    const splitX = wordBounds.minX + frac * span;

    // Suave respiración vertical flotante (nunca totalmente inmóvil)
    const floatY = Math.sin(timeSec * 0.9) * 3.5;

    ctx.save();
    ctx.font = spec.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Mitad derecha (aún con el color anterior)
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, width - splitX, height);
    ctx.clip();
    ctx.fillStyle = plateHex[baseIdx];
    ctx.fillText('Tecté', width * 0.5, spec.centerY + floatY);
    ctx.restore();

    // Mitad izquierda (ya pintada del nuevo color por el barrido)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, height);
    ctx.clip();
    ctx.fillStyle = plateHex[nextIdx];
    ctx.fillText('Tecté', width * 0.5, spec.centerY + floatY);
    ctx.restore();

    ctx.restore();
  } else {
    // Modo Puntos: la cursiva elegante construida con puntos redondos modulares
    const baseIdx = ((Math.floor(phase) % 4) + 4) % 4;
    const nextIdx = (baseIdx + 1) % 4;
    const frac = phase - Math.floor(phase);
    const splitX = wordBounds.minX + frac * span;
    const bandW = span * 0.08;

    const bucketBase = [];
    const bucketNext = [];

    for (let i = 0; i < halftoneSamples.length; i++) {
      const s = halftoneSamples[i];
      const dist = s.x - splitX;
      // Pequeña ola del ~1% en el frente del barrido
      const wave =
        Math.abs(dist) < bandW
          ? Math.cos((dist / bandW) * Math.PI * 0.5)
          : 0;
      const liftY = wave * -6.5 + Math.sin(timeSec * 1.1 + s.x * 0.015) * 1.4;
      const r = s.rMax * (0.55 + s.alpha * 0.48) * (1.0 + wave * 0.16);
      const item = { x: s.x, y: s.y + liftY, r };

      if (s.x < splitX) {
        bucketNext.push(item);
      } else {
        bucketBase.push(item);
      }
    }

    const paintBucket = (list, color) => {
      if (!list.length) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        ctx.moveTo(d.x + d.r, d.y);
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      }
      ctx.fill();
    };

    paintBucket(bucketBase, plateHex[baseIdx]);
    paintBucket(bucketNext, plateHex[nextIdx]);
  }
}

function resize() {
  dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  width = Math.max(1, window.innerWidth);
  height = Math.max(1, window.innerHeight);
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  maskDirty = true;
}

for (const btn of fontButtons) {
  btn.addEventListener('click', () => {
    activeFontKey = btn.dataset.font;
    for (const b of fontButtons) {
      b.classList.toggle('is-active', b === btn);
    }
    maskDirty = true;
  });
}

for (const btn of renderButtons) {
  btn.addEventListener('click', () => {
    renderMode = btn.dataset.render;
    for (const b of renderButtons) {
      b.classList.toggle('is-active', b === btn);
    }
  });
}

window.addEventListener('resize', resize, { passive: true });

resize();

// Reconstruye la máscara en cuanto terminan de cargar las fuentes cursivas
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    maskDirty = true;
  });
}

const start = performance.now();
function tick(now) {
  drawFrame((now - start) / 1000);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
