import { compileCursiveWordDots } from './glyphs.js';
import { mode21JacquardLoom } from './modes/mechanical.js';
import { clamp } from './modes/utils.js';
import { sampleInks } from './palettes.js';
import { PosterRenderer } from './renderer.js';

/**
 * Coreografía del Hero de la landing:
 * - Usa 21 · Telar de Jacquard directamente sobre Firma Tecté (51×21),
 *   anclado abajo a la izquierda en la paleta Munari Cielo.
 */
class HeroJacquardChoreographer {
  constructor() {
    this.word = compileCursiveWordDots('firma');
    this.cols = 75;
    this.rows = 45;
  }

  setGridDimensions(cols, rows) {
    this.cols = cols;
    this.rows = rows;
  }

  getCenteredWaypoint(k) {
    const marginLeft = Math.max(2, Math.round(this.cols * 0.05));
    const marginBottom = Math.max(2, Math.round(this.rows * 0.08));
    const col = clamp(
      marginLeft,
      1,
      Math.max(1, this.cols - this.word.width - 2)
    );
    const row = clamp(
      this.rows - this.word.height - marginBottom,
      1,
      Math.max(1, this.rows - this.word.height - 1)
    );
    return {
      row,
      col,
      plate: ((k % 4) + 4) % 4,
    };
  }

  depositHole(gridBytes, rf, cf, plate, weight) {
    const r0 = Math.floor(rf);
    const c0 = Math.floor(cf);
    const fr = rf - r0;
    const fc = cf - c0;

    const corners = [
      [r0, c0, (1 - fr) * (1 - fc)],
      [r0, c0 + 1, (1 - fr) * fc],
      [r0 + 1, c0, fr * (1 - fc)],
      [r0 + 1, c0 + 1, fr * fc],
    ];

    for (let k = 0; k < 4; k++) {
      const r = corners[k][0];
      const c = corners[k][1];
      const w = corners[k][2] * weight;
      if (r < 0 || r >= this.rows || c < 0 || c >= this.cols || w <= 0.005) {
        continue;
      }
      const idx = (r * this.cols + c) * 4 + plate;
      const v = Math.min(255, Math.round(w * 255));
      if (v > gridBytes[idx]) {
        gridBytes[idx] = v;
      }
    }
  }

  depositVerticalWrapHole(gridBytes, rf, cf, plate, weight) {
    const r0 = Math.floor(rf);
    const c0 = Math.floor(cf);
    const fr = rf - r0;
    const fc = cf - c0;

    const corners = [
      [r0, c0, (1 - fr) * (1 - fc)],
      [r0, c0 + 1, (1 - fr) * fc],
      [r0 + 1, c0, fr * (1 - fc)],
      [r0 + 1, c0 + 1, fr * fc],
    ];

    for (let k = 0; k < 4; k++) {
      const r = ((corners[k][0] % this.rows) + this.rows) % this.rows;
      const c = corners[k][1];
      const w = corners[k][2] * weight;
      if (c < 0 || c >= this.cols || w <= 0.005) {
        continue;
      }
      const idx = (r * this.cols + c) * 4 + plate;
      const v = Math.min(255, Math.round(w * 255));
      if (v > gridBytes[idx]) {
        gridBytes[idx] = v;
      }
    }
  }

  writeGrid(gridBytes, time) {
    gridBytes.fill(0);
    mode21JacquardLoom(this, gridBytes, time);
  }
}

const heroSection = document.getElementById('hero');
const canvas = document.getElementById('poster');

if (heroSection && canvas) {
  const reducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;
  const inks = sampleInks('munari-cielo');
  const choreographer = new HeroJacquardChoreographer();
  const renderer = new PosterRenderer(canvas, choreographer);

  // Empieza ya en el instante donde la firma se teje y aparece nítida
  let elapsed = 4.2;
  let lastFrame = performance.now();
  let heroVisible = true;
  let rafId = 0;

  function updateSize() {
    const rect = heroSection.getBoundingClientRect();
    renderer.resize(
      Math.max(1, rect.width || window.innerWidth),
      Math.max(1, rect.height || window.innerHeight),
      window.devicePixelRatio
    );
    renderer.render(inks, elapsed);
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    if (heroVisible && !reducedMotion) {
      elapsed += dt;
      renderer.render(inks, elapsed);
    }
    rafId = requestAnimationFrame(tick);
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        heroVisible = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0.01 }
    );
    observer.observe(heroSection);
  }

  window.addEventListener('resize', updateSize, { passive: true });
  updateSize();
  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
  });
}
