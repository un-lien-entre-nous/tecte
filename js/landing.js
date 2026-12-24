import { compileCursiveWordDots } from './glyphs.js';
import { clamp, easeInOutCubic, hash01, smoothstep } from './modes/utils.js';
import { sampleInks } from './palettes.js';
import { PosterRenderer } from './renderer.js';

const GRID_COLS = 150;
const GRID_ROWS = 90;

/**
 * Coreografía 100% WebGL2 SDF original (PosterRenderer con smin, puentes
 * líquidos y anillos Martens de centro blanco en los cruces):
 * - En scroll = 0 (Hero): Firma Tecté GIGANTE abajo a la izquierda con
 *   21 · Telar de Jacquard auténtico sobre el periódico de 1922.
 * - Mientras scrolleas (0 < scroll < 1): las bolas de tinta se desprenden en
 *   cinta escalonada, se separan y vuelven a fusionarse en vuelo curvo hacia
 *   el centro superior mientras la lente hace zoom continuo.
 * - En scroll = 1 (Barra superior sin fondo): Firma Tecté compacta al centro
 *   ejecutando 10 · Desorden 1% (Molnár) con calidad WebGL2 SDF intacta.
 */
class LandingWebGLChoreographer {
  constructor(firmaWord) {
    this.word = firmaWord;
    this.cols = GRID_COLS;
    this.rows = GRID_ROWS;

    this.scrollT = 0;
    this.visCols = 64;
    this.visRows = 40;
    this.wordColBase = 2;
    this.wordRowBase = 15;

    const N = this.word.dots.length;
    this.flightMeta = this.word.dots.map((d, i) => {
      const h1 = hash01(i * 13.7 + 1.3);
      const h2 = hash01(i * 29.1 + 4.7);
      return {
        lag: (d.dc / this.word.width) * 0.24 + h1 * 0.14,
        swirlR: (h1 - 0.5) * 15.0,
        swirlC: (h2 - 0.5) * 22.0,
        arcSign: i % 2 === 0 ? 1 : -1,
      };
    });
    this.dotCount = N;
  }

  setGridDimensions(cols, rows) {
    this.cols = cols;
    this.rows = rows;
  }

  setFrameState(scrollT, visCols, visRows, wordColBase, wordRowBase) {
    this.scrollT = scrollT;
    this.visCols = visCols;
    this.visRows = visRows;
    this.wordColBase = wordColBase;
    this.wordRowBase = wordRowBase;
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
    const N = this.dotCount;
    const sT = this.scrollT;

    const jPeriod = 18.0;
    const jCycle = time / jPeriod + 0.25;

    const mPos = time * (N / 20.0);
    const mHalfWindow = Math.max(4.0, N * 0.042);
    const mAmpScale = Math.max(1.0, this.word.height / 9.0);

    const wrapCols = Math.max(this.word.width + 6, this.visCols);
    const wrapRows = Math.max(this.word.height + 6, this.visRows);

    for (let i = 0; i < N; i++) {
      const d = dots[i];
      const fm = this.flightMeta[i];

      const baseR = this.wordRowBase + d.dr;
      const baseC = this.wordColBase + d.dc;

      // Progreso escalonado por bola durante el scroll (0 = Hero Jacquard, 1 = Nav Molnár)
      const localT = clamp((sT * 1.38 - fm.lag) / (1.38 - 0.38), 0, 1);
      const u = easeInOutCubic(localT);
      const jacquardAmt = 1.0 - smoothstep(0.0, 0.42, localT);
      const molnarAmt = smoothstep(0.68, 1.0, localT);

      // --- 1. Desplazamiento 21 · Telar de Jacquard auténtico en el Hero ---
      let jDeltaR = 0;
      let jDeltaC = 0;
      const isWarp = i % 2 === 0;
      const jLag =
        (isWarp ? d.dc / this.word.width : d.dr / this.word.height) * 0.16;
      const lCycle = Math.max(0, jCycle - jLag);
      const jk = Math.floor(lCycle);
      const jlf = lCycle - jk;

      let jOffset = 0;
      if (jlf < 0.36) {
        jOffset = -(1.0 - easeInOutCubic(jlf / 0.36));
      } else if (jlf > 0.64) {
        jOffset = easeInOutCubic((jlf - 0.64) / 0.36);
      }

      const jBaseP = ((jk % 4) + 4) % 4;
      const jPlate = jlf < 0.85 ? jBaseP : (jBaseP + 1) % 4;
      const jWeftP = (jPlate + 1) % 4;

      if (jacquardAmt > 0.001) {
        if (isWarp) {
          const wrappedR =
            (((baseR + jOffset * wrapRows * jacquardAmt) % wrapRows) +
              wrapRows) %
            wrapRows;
          jDeltaR = wrappedR - baseR;
        } else {
          const wrappedC =
            (((baseC + jOffset * wrapCols * jacquardAmt) % wrapCols) +
              wrapCols) %
            wrapCols;
          jDeltaC = wrappedC - baseC;
        }
      }

      // --- 2. Desplazamiento 10 · Desorden 1% (Molnár) en el logo central ---
      const visitFloat = (mPos - i) / N;
      const m = Math.round(visitFloat);
      const delta = mPos - (i + m * N);
      const mBefore = ((m % 4) + 4) % 4;
      const mAfter = (((m + 1) % 4) + 4) % 4;
      let mPlate = delta <= 0 ? mBefore : mAfter;
      let mDeltaR = 0;
      let mDeltaC = 0;

      if (delta > -mHalfWindow && delta < mHalfWindow) {
        const wU = (delta + mHalfWindow) / (2.0 * mHalfWindow);
        const excursion = 0.5 - 0.5 * Math.cos(wU * Math.PI * 2.0);
        const angle = i * 2.39996 + m * 1.17;
        mDeltaR = Math.sin(angle) * 2.5 * mAmpScale * excursion * molnarAmt;
        mDeltaC = Math.cos(angle) * 2.9 * mAmpScale * excursion * molnarAmt;
        mPlate = wU < 0.28 ? mBefore : mAfter;
      }

      // --- 3. Vuelo orgánico de las bolas en espacio de retícula SDF al scrollear ---
      const flightPulse = Math.sin(u * Math.PI);
      const flightR =
        fm.swirlR * flightPulse - fm.arcSign * 5.5 * flightPulse;
      const flightC = fm.swirlC * flightPulse;

      const rf = clamp(
        baseR + jDeltaR + mDeltaR + flightR,
        0.0,
        this.rows - 1.0
      );
      const cf = clamp(
        baseC + jDeltaC + mDeltaC + flightC,
        0.0,
        this.cols - 1.0
      );

      // En reposo Hero usa la bicromía auténtica del Telar de Jacquard (con cruces Martens!);
      // al viajar hacia arriba transiciona suavemente al relevo cromático 1% Molnár.
      if (u < 0.48) {
        if (isWarp) {
          this.depositHole(gridBytes, rf, cf, jPlate, 0.96);
        } else {
          const isAccent = d.letterIndex === 4 && d.localR <= 1;
          const lockMix = isAccent
            ? 0.0
            : 1.0 - smoothstep(0.015, 0.14, Math.abs(jOffset));
          if (lockMix < 0.98) {
            this.depositHole(
              gridBytes,
              rf,
              cf,
              jWeftP,
              (1.0 - lockMix) * 0.96
            );
          }
          if (lockMix > 0.02) {
            this.depositHole(gridBytes, rf, cf, jPlate, lockMix * 0.96);
          }
        }
      } else {
        this.depositHole(gridBytes, rf, cf, mPlate, 0.98);
      }
    }
  }
}

const flightCanvas = document.getElementById('tecte-flight');
const heroSection = document.getElementById('hero');
const stickyNav = document.getElementById('sticky-nav');
const brandSlot = document.getElementById('nav-brand-slot');
const navLinks = Array.from(document.querySelectorAll('[data-nav]'));
const sections = Array.from(document.querySelectorAll('section[id]'));

if (flightCanvas && heroSection) {
  const reducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;

  const baseInks = sampleInks('munari-cielo');
  // Clon dinámico para desvanecer los puntitos grises del fondo cuando el logo
  // flota sin fondo sobre las secciones editoriales (multiply con [1,1,1] = 100% transparente)
  const liveInks = {
    ...baseInks,
    dot: [...baseInks.dot],
  };

  const firma = compileCursiveWordDots('firma');
  const choreographer = new LandingWebGLChoreographer(firma);
  const renderer = new PosterRenderer(flightCanvas, choreographer);

  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let dpr = 1;
  let navRect = { left: vw * 0.5 - 69, top: 14, width: 138, height: 54 };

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
        navRect = { left: vw * 0.5 - 69, top: 14, width: 138, height: 54 };
      }
    }
    syncScrollTarget();
  }

  function syncScrollTarget() {
    const heroH = Math.max(1, heroSection.offsetHeight || vh);
    const y = window.scrollY || window.pageYOffset || 0;
    targetScrollT = clamp(y / (heroH * 0.82), 0, 1);
  }

  function updateCameraAndRender(t, scrollT) {
    const camU = easeInOutCubic(scrollT);

    // 1. Escala de celda GIGANTE en el Hero (~86% del ancho de pantalla)
    const cellCssHero = Math.min(
      (vw * 0.86) / firma.width,
      (vh * 0.62) / firma.height
    );
    const visColsHero = vw / cellCssHero;
    const visRowsHero = vh / cellCssHero;

    const heroCol0 = Math.max(1.6, visColsHero * 0.035);
    const heroRow0 = Math.max(
      1.6,
      visRowsHero - firma.height - Math.max(1.8, visRowsHero * 0.065)
    );
    const heroCenterX = (heroCol0 + firma.width * 0.5) * cellCssHero;
    const heroCenterY = (heroRow0 + firma.height * 0.5) * cellCssHero;

    // 2. Escala compacta en el hueco central de la barra superior sin fondo
    const cellCssNav = Math.min(
      (navRect.width - 8) / firma.width,
      (navRect.height - 6) / firma.height
    );
    const navCenterX = navRect.left + navRect.width * 0.5;
    const navCenterY = navRect.top + navRect.height * 0.5;
    const navCol1 = (GRID_COLS - firma.width) * 0.5;
    const navRow1 = 26.0;

    // 3. Zoom óptico logarítmico continuo + trayectoria curva hacia el centro superior
    const cellCss =
      cellCssHero * Math.pow(cellCssNav / cellCssHero, camU);

    const wordCenterX = heroCenterX + (navCenterX - heroCenterX) * camU;
    const wordCenterY =
      heroCenterY +
      (navCenterY - heroCenterY) * camU -
      Math.sin(camU * Math.PI) * vh * 0.055;

    const wordColBase = heroCol0 + (navCol1 - heroCol0) * camU;
    const wordRowBase = heroRow0 + (navRow1 - heroRow0) * camU;

    const offXCss = wordCenterX - (wordColBase + firma.width * 0.5) * cellCss;
    const offYCss = wordCenterY - (wordRowBase + firma.height * 0.5) * cellCss;

    // Desvanece la trama gris de fondo fuera del Hero para que la barra no tenga ningún fondo
    const dotFade = smoothstep(0.05, 0.48, scrollT);
    liveInks.dot[0] = baseInks.dot[0] + (1.0 - baseInks.dot[0]) * dotFade;
    liveInks.dot[1] = baseInks.dot[1] + (1.0 - baseInks.dot[1]) * dotFade;
    liveInks.dot[2] = baseInks.dot[2] + (1.0 - baseInks.dot[2]) * dotFade;

    choreographer.setFrameState(
      scrollT,
      vw / cellCss,
      vh / cellCss,
      wordColBase,
      wordRowBase
    );

    renderer.setCustomGridFrame(
      GRID_COLS,
      GRID_ROWS,
      offXCss * dpr,
      offYCss * dpr,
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

    updateCameraAndRender(time, smoothScrollT);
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
  updateCameraAndRender(time, smoothScrollT);
  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
  });
}
