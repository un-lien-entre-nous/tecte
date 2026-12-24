import { compileCursiveWordDots } from './glyphs.js';
import { clamp } from './modes/utils.js';
import { sampleInks } from './palettes.js';
import { PosterRenderer } from './renderer.js';

/**
 * Coreografía del Hero de la landing:
 * - Firma Tecté (51×21) anclada abajo a la izquierda sobre papel blanco halftone.
 * - Relevo cromático continuo estilo Molnár 1% en la paleta ganadora Munari Cielo
 *   (Rosa Frambuesa → Amarillo Sol → Verde Hoja → Azul Piscina).
 */
class HeroFirmaChoreographer {
  constructor() {
    this.word = compileCursiveWordDots('firma');
    this.cols = 75;
    this.rows = 45;
  }

  setGridDimensions(cols, rows) {
    this.cols = cols;
    this.rows = rows;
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

  writeGrid(gridBytes, time) {
    gridBytes.fill(0);

    const dots = this.word.dots;
    const N = dots.length;

    // Anclado abajo a la izquierda con margen óptico limpio
    const marginLeft = Math.max(2, Math.round(this.cols * 0.05));
    const marginBottom = Math.max(2, Math.round(this.rows * 0.08));
    const homeColBase = clamp(
      marginLeft,
      1,
      Math.max(1, this.cols - this.word.width - 2)
    );
    const homeRowBase = clamp(
      this.rows - this.word.height - marginBottom,
      1,
      Math.max(1, this.rows - this.word.height - 1)
    );

    const pos = time * (N / 22.5);
    const halfWindow = Math.max(4.0, N * 0.042);
    const ampScale = Math.max(1.0, this.word.height / 9.0);

    for (let i = 0; i < N; i++) {
      const d = dots[i];
      const homeR = homeRowBase + d.dr;
      const homeC = homeColBase + d.dc;

      const visitFloat = (pos - i) / N;
      const m = Math.round(visitFloat);
      const delta = pos - (i + m * N);

      const plateBefore = ((m % 4) + 4) % 4;
      const plateAfter = (((m + 1) % 4) + 4) % 4;

      if (delta <= -halfWindow) {
        this.depositHole(gridBytes, homeR, homeC, plateBefore, 0.98);
        continue;
      }

      if (delta >= halfWindow) {
        this.depositHole(gridBytes, homeR, homeC, plateAfter, 0.98);
        continue;
      }

      const u = (delta + halfWindow) / (2.0 * halfWindow);
      const excursion = 0.5 - 0.5 * Math.cos(u * Math.PI * 2.0);
      const angle = i * 2.39996 + m * 1.17;

      const rf = clamp(
        homeR + Math.sin(angle) * 2.6 * ampScale * excursion,
        1,
        this.rows - 2
      );
      const cf = clamp(
        homeC + Math.cos(angle) * 3.0 * ampScale * excursion,
        1,
        this.cols - 2
      );

      const activePlate = u < 0.28 ? plateBefore : plateAfter;
      this.depositHole(gridBytes, rf, cf, activePlate, 0.97);
    }
  }
}

const heroSection = document.getElementById('hero');
const canvas = document.getElementById('poster');

if (heroSection && canvas) {
  const reducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;
  const inks = sampleInks('munari-cielo');
  const choreographer = new HeroFirmaChoreographer();
  const renderer = new PosterRenderer(canvas, choreographer);

  let elapsed = 0;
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
