import { WordChoreographer } from './choreography.js';
import { compileCursiveWordDots } from './glyphs.js';
import { mode10MolnarOnePercent } from './modes/concrete.js';
import { mode21JacquardLoom } from './modes/mechanical.js';
import { clamp, easeInOutCubic, hash01, smoothstep } from './modes/utils.js';
import { sampleInks } from './palettes.js';
import { PosterRenderer } from './renderer.js';

/**
 * Coreografía 100% idéntica byte a byte al Laboratorio:
 * - En scroll = 0 (Hero): ejecuta directamente `mode21JacquardLoom` sobre
 *   coordenadas enteras exactas (mismos radios SDF, mismos puentes líquidos
 *   smin y mismos anillos Martens de centro blanco que en el Lab), con zoom
 *   gigante abajo a la izquierda sobre el periódico de 1922.
 * - En scroll = 1 (Centro superior sin fondo): ejecuta directamente
 *   `mode10MolnarOnePercent` sobre coordenadas enteras exactas.
 * - En 0 < scroll < 1: cada bola viaja suavemente en espacio SDF entre su
 *   estado exacto de Jacquard y su estado exacto de 1% Molnár mientras
 *   `u_gridFrame` hace zoom continuo hacia el hueco central superior.
 */
export class LandingExactChoreographer extends WordChoreographer {
  constructor(firmaWord) {
    super();
    this.setWord(firmaWord);
    this.cols = 60;
    this.rows = 36;

    this.scrollT = 0;
    this.heroRow = 13;
    this.heroCol = 2;
    this.navRow = 8;
    this.navCol = 4;
    this.waypointMode = 'hero';

    this.flightMeta = this.word.dots.map((d, i) => {
      const h1 = hash01(i * 13.7 + 1.3);
      const h2 = hash01(i * 29.1 + 4.7);
      return {
        lag: (d.dc / this.word.width) * 0.24 + h1 * 0.14,
        arcR: (h1 - 0.5) * 7.5 - (i % 2 === 0 ? 3.2 : -2.4),
        arcC: (h2 - 0.5) * 10.0,
      };
    });
  }

  setGridDimensions(cols, rows) {
    super.setGridDimensions(cols, rows);
    this.heroCol = 2;
    this.heroRow = Math.max(2, rows - this.word.height - 2);
    this.navCol = Math.max(1, Math.round((cols - this.word.width) * 0.5));
    this.navRow = Math.max(1, Math.round((rows - this.word.height) * 0.5));
  }

  setScrollProgress(scrollT) {
    this.scrollT = scrollT;
  }

  getCenteredWaypoint(k) {
    const plate = ((k % 4) + 4) % 4;
    if (this.waypointMode === 'nav') {
      return { row: this.navRow, col: this.navCol, plate };
    }
    return { row: this.heroRow, col: this.heroCol, plate };
  }

  writeGrid(gridBytes, time) {
    gridBytes.fill(0);

    // Extremos exactos: ejecuta las funciones originales del Lab sin alterar 1 solo bit
    if (this.scrollT <= 0.0005) {
      this.waypointMode = 'hero';
      mode21JacquardLoom(this, gridBytes, time);
      return;
    }

    if (this.scrollT >= 0.9995) {
      this.waypointMode = 'nav';
      mode10MolnarOnePercent(this, gridBytes, time);
      return;
    }

    // Vuelo intermedio continuo entre el estado exacto de Jacquard y el de 1% Molnár
    const dots = this.word.dots;
    const N = dots.length;
    const sT = this.scrollT;

    const jPeriod = 18.0;
    const jCycle = time / jPeriod + 0.25;

    const mPos = time * (N / 22.5);
    const mHalfWindow = Math.max(4.0, N * 0.042);
    const mAmpScale = Math.max(1.0, this.word.height / 9.0);

    for (let i = 0; i < N; i++) {
      const d = dots[i];
      const fm = this.flightMeta[i];

      const localT = clamp((sT * 1.38 - fm.lag) / (1.38 - 0.38), 0, 1);
      const u = easeInOutCubic(localT);

      // 1. Posición y color exactos de mode21JacquardLoom
      const isWarp = i % 2 === 0;
      const jLag =
        (isWarp ? d.dc / this.word.width : d.dr / this.word.height) * 0.16;
      const lCycle = Math.max(0, jCycle - jLag);
      const jk = Math.floor(lCycle);
      const jlf = lCycle - jk;
      const jWpPlate = ((jk % 4) + 4) % 4;

      const jTargetR = this.heroRow + d.dr;
      const jTargetC = this.heroCol + d.dc;

      let jOffset = 0;
      if (jlf < 0.36) {
        jOffset = -(1.0 - easeInOutCubic(jlf / 0.36));
      } else if (jlf > 0.64) {
        jOffset = easeInOutCubic((jlf - 0.64) / 0.36);
      }

      const jBaseP = jlf < 0.85 ? jWpPlate : (jWpPlate + 1) % 4;
      const jWeftP = (jBaseP + 1) % 4;
      const isAccentDetail =
        (d.letterIndex === 4 && d.localR <= 1) ||
        (d.letterIndex === 3 &&
          d.localR === 3 &&
          (d.localC === 0 || d.localC === 3));

      let jR = jTargetR;
      let jC = jTargetC;
      if (isWarp) {
        const rawR = jTargetR + jOffset * this.rows;
        jR = ((rawR % this.rows) + this.rows) % this.rows;
      } else {
        const rawC = jTargetC + jOffset * this.cols;
        jC = ((rawC % this.cols) + this.cols) % this.cols;
      }

      // 2. Posición y color exactos de mode10MolnarOnePercent
      const mHomeR = this.navRow + d.dr;
      const mHomeC = this.navCol + d.dc;
      const visitFloat = (mPos - i) / N;
      const m = Math.round(visitFloat);
      const delta = mPos - (i + m * N);
      const mBefore = ((m % 4) + 4) % 4;
      const mAfter = (((m + 1) % 4) + 4) % 4;

      let mR = mHomeR;
      let mC = mHomeC;
      let mPlate = delta <= 0 ? mBefore : mAfter;

      if (delta > -mHalfWindow && delta < mHalfWindow) {
        const wU = (delta + mHalfWindow) / (2.0 * mHalfWindow);
        const excursion = 0.5 - 0.5 * Math.cos(wU * Math.PI * 2.0);
        const angle = i * 2.39996 + m * 1.17;
        mR = clamp(
          mHomeR + Math.sin(angle) * 3.0 * mAmpScale * excursion,
          1,
          this.rows - 2
        );
        mC = clamp(
          mHomeC + Math.cos(angle) * 3.4 * mAmpScale * excursion,
          1,
          this.cols - 2
        );
        mPlate = wU < 0.28 ? mBefore : mAfter;
      }

      // 3. Interpolación curva en cinta de bolas entre ambos estados exactos
      const pulse = Math.sin(u * Math.PI);
      const rf = jR + (mR - jR) * u + fm.arcR * pulse;
      const cf = clamp(jC + (mC - jC) * u + fm.arcC * pulse, 0, this.cols - 1);

      if (u < 0.5) {
        if (isWarp) {
          this.depositVerticalWrapHole(gridBytes, rf, cf, jBaseP, 0.96);
        } else {
          const lockMix = isAccentDetail
            ? 0.0
            : 1.0 - smoothstep(0.015, 0.14, Math.abs(jOffset));
          if (lockMix < 0.98) {
            this.depositHole(
              gridBytes,
              clamp(rf, 0, this.rows - 1),
              cf,
              jWeftP,
              (1.0 - lockMix) * 0.96
            );
          }
          if (lockMix > 0.02) {
            this.depositHole(
              gridBytes,
              clamp(rf, 0, this.rows - 1),
              cf,
              jBaseP,
              lockMix * 0.96
            );
          }
        }
      } else {
        this.depositHole(
          gridBytes,
          clamp(rf, 0, this.rows - 1),
          cf,
          mPlate,
          0.98
        );
      }
    }
  }
}

const hasDOM = typeof document !== 'undefined';
const flightCanvas = hasDOM ? document.getElementById('tecte-flight') : null;
const heroSection = hasDOM ? document.getElementById('hero') : null;
const stickyNav = hasDOM ? document.getElementById('sticky-nav') : null;
const brandSlot = hasDOM ? document.getElementById('nav-brand-slot') : null;
const navLinks = hasDOM
  ? Array.from(document.querySelectorAll('[data-nav]'))
  : [];
const sections = hasDOM
  ? Array.from(document.querySelectorAll('section[id]'))
  : [];

if (flightCanvas && heroSection) {
  const reducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;

  const baseInks = sampleInks('munari-cielo');
  const liveInks = {
    ...baseInks,
    dot: [...baseInks.dot],
  };

  const firma = compileCursiveWordDots('firma');
  const choreographer = new LandingExactChoreographer(firma);
  const renderer = new PosterRenderer(flightCanvas, choreographer);

  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let dpr = 1;
  let gridCols = 60;
  let gridRows = 36;
  let cellCssHero = 24;
  let offXHero = 0;
  let offYHero = 0;

  let navRect = { left: vw * 0.5 - 126, top: 18, width: 252, height: 99 };
  let targetScrollT = 0;
  let smoothScrollT = 0;
  let navVisible = false;

  let time = 4.2;
  let lastFrame = performance.now();
  let rafId = 0;

  function measureLayout() {
    vw = Math.max(1, window.innerWidth);
    vh = Math.max(1, window.innerHeight);
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    renderer.resizeViewport(vw, vh, dpr);

    // Retícula entera exacta a pantalla completa con zoom gigante (~86% de ancho para Firma 51×21)
    const idealCell = Math.min(
      (vw * 0.86) / firma.width,
      (vh * 0.62) / firma.height
    );
    const minCols = firma.width + 6;
    const minRows = firma.height + 6;
    const maxCell = Math.min(vw / minCols, vh / minRows);
    cellCssHero = Math.max(6, Math.min(idealCell, maxCell));

    gridCols = Math.max(minCols, Math.floor(vw / cellCssHero));
    gridRows = Math.max(minRows, Math.floor(vh / cellCssHero));

    offXHero = (vw - gridCols * cellCssHero) * 0.5;
    offYHero = (vh - gridRows * cellCssHero) * 0.5;

    choreographer.setGridDimensions(gridCols, gridRows);

    if (brandSlot) {
      const r = brandSlot.getBoundingClientRect();
      if (r.width > 20 && r.height > 10) {
        navRect = {
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
        };
      } else {
        navRect = { left: vw * 0.5 - 126, top: 18, width: 252, height: 99 };
      }
    }
    syncScrollTarget();
  }

  function syncScrollTarget() {
    const heroH = Math.max(1, heroSection.offsetHeight || vh);
    const y = window.scrollY || window.pageYOffset || 0;
    targetScrollT = clamp(y / (heroH * 0.82), 0, 1);
  }

  function renderAtScroll(t, scrollT) {
    const camU = easeInOutCubic(scrollT);

    // Escala destino del logo compacto en el centro superior sin fondo
    const cellCssNav = Math.min(
      (navRect.width - 8) / firma.width,
      (navRect.height - 6) / firma.height
    );
    const navCenterX = navRect.left + navRect.width * 0.5;
    const navCenterY = navRect.top + navRect.height * 0.5;

    const offXNav =
      navCenterX - (choreographer.navCol + firma.width * 0.5) * cellCssNav;
    const offYNav =
      navCenterY - (choreographer.navRow + firma.height * 0.5) * cellCssNav;

    // Centro de la firma en el Hero (abajo a la izquierda)
    const heroCenterX =
      offXHero + (choreographer.heroCol + firma.width * 0.5) * cellCssHero;
    const heroCenterY =
      offYHero + (choreographer.heroRow + firma.height * 0.5) * cellCssHero;

    // Zoom óptico logarítmico continuo entre la retícula gigante y el logo compacto
    const cellCss =
      cellCssHero * Math.pow(cellCssNav / cellCssHero, camU);

    // Interpola el punto focal en pantalla con una ligera elevación curva
    const focusWordCol =
      choreographer.heroCol +
      (choreographer.navCol - choreographer.heroCol) * camU +
      firma.width * 0.5;
    const focusWordRow =
      choreographer.heroRow +
      (choreographer.navRow - choreographer.heroRow) * camU +
      firma.height * 0.5;

    const focusScreenX = heroCenterX + (navCenterX - heroCenterX) * camU;
    const focusScreenY =
      heroCenterY +
      (navCenterY - heroCenterY) * camU -
      Math.sin(camU * Math.PI) * vh * 0.045;

    const offXCss =
      scrollT <= 0.0005
        ? offXHero
        : scrollT >= 0.9995
          ? offXNav
          : focusScreenX - focusWordCol * cellCss;
    const offYCss =
      scrollT <= 0.0005
        ? offYHero
        : scrollT >= 0.9995
          ? offYNav
          : focusScreenY - focusWordRow * cellCss;

    // Desvanece los puntitos grises de fondo fuera del Hero para que arriba no exista ningún fondo
    const dotFade = smoothstep(0.04, 0.45, scrollT);
    liveInks.dot[0] = baseInks.dot[0] + (1.0 - baseInks.dot[0]) * dotFade;
    liveInks.dot[1] = baseInks.dot[1] + (1.0 - baseInks.dot[1]) * dotFade;
    liveInks.dot[2] = baseInks.dot[2] + (1.0 - baseInks.dot[2]) * dotFade;

    choreographer.setScrollProgress(scrollT);

    renderer.setCustomGridFrame(
      gridCols,
      gridRows,
      Math.floor(offXCss * dpr),
      Math.floor(offYCss * dpr),
      cellCss * dpr
    );

    renderer.render(liveInks, t);
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    if (!reducedMotion) {
      time += dt;
      const alpha = 1.0 - Math.exp(-dt * 10.5);
      smoothScrollT += (targetScrollT - smoothScrollT) * alpha;
      if (Math.abs(targetScrollT - smoothScrollT) < 0.0004) {
        smoothScrollT = targetScrollT;
      }
    } else {
      smoothScrollT = targetScrollT;
    }

    const shouldShowNav = smoothScrollT > 0.72;
    if (shouldShowNav !== navVisible) {
      navVisible = shouldShowNav;
      if (stickyNav) {
        stickyNav.dataset.visible = navVisible ? 'true' : 'false';
      }
    }

    renderAtScroll(time, smoothScrollT);
    rafId = requestAnimationFrame(tick);
  }

  if ('IntersectionObserver' in window) {
    const secObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = entry.target.id;
          for (const link of navLinks) {
            link.classList.toggle('is-active', link.dataset.nav === id);
          }
        }
      },
      { rootMargin: '-40% 0px -45% 0px', threshold: 0.01 }
    );
    for (const sec of sections) {
      if (sec.id !== 'hero') secObs.observe(sec);
    }
  }

  window.addEventListener('scroll', syncScrollTarget, { passive: true });
  window.addEventListener('resize', measureLayout, { passive: true });

  measureLayout();
  smoothScrollT = targetScrollT;
  renderAtScroll(time, smoothScrollT);
  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
  });
}
