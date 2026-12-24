import { compileCursiveWordDots } from './glyphs.js';
import { mode21JacquardLoom } from './modes/mechanical.js';
import { clamp } from './modes/utils.js';
import { sampleInks, toCssRgb } from './palettes.js';
import { PosterRenderer } from './renderer.js';

/**
 * Coreografía del Hero:
 * - 21 · Telar de Jacquard directamente sobre Firma Tecté (51×21),
 *   anclada abajo a la izquierda sobreimpresa en el periódico de 1922.
 */
class HeroJacquardChoreographer {
  constructor(firmaWord) {
    this.word = firmaWord;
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

/**
 * Logo compacto de la barra superior:
 * - Renderiza Firma Tecté (51×21) en escala pequeña con el efecto continuo
 *   10 · Desorden 1% (Molnár) en Munari Cielo (relevo cromático por barrido).
 */
class NavMolnarLogo {
  constructor(canvas, firmaWord, inks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.word = firmaWord;
    this.plateCss = inks.plates.map(toCssRgb);
    this.cssW = 124;
    this.cssH = 50;
    this.dpr = 1;
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.cssW = Math.max(84, Math.round(rect.width || 124));
    this.cssH = Math.max(34, Math.round(rect.height || 50));
    this.dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
  }

  render(time) {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);

    const dots = this.word.dots;
    const N = dots.length;

    const padX = 8;
    const padY = 6;
    const cell = Math.min(
      (this.cssW - padX * 2) / this.word.width,
      (this.cssH - padY * 2) / this.word.height
    );
    const originX = (this.cssW - this.word.width * cell) * 0.5;
    const originY = (this.cssH - this.word.height * cell) * 0.5;
    const radius = cell * 0.62;

    // Relevo cromático continuo 1% Molnár (Munari Cielo)
    const pos = time * (N / 18.0);
    const halfWindow = Math.max(4.0, N * 0.045);

    const buckets = [[], [], [], []];

    for (let i = 0; i < N; i++) {
      const d = dots[i];
      const homeX = originX + (d.dc + 0.5) * cell;
      const homeY = originY + (d.dr + 0.5) * cell;

      const visitFloat = (pos - i) / N;
      const m = Math.round(visitFloat);
      const delta = pos - (i + m * N);

      const plateBefore = ((m % 4) + 4) % 4;
      const plateAfter = (((m + 1) % 4) + 4) % 4;

      if (delta <= -halfWindow) {
        buckets[plateBefore].push(homeX, homeY);
        continue;
      }
      if (delta >= halfWindow) {
        buckets[plateAfter].push(homeX, homeY);
        continue;
      }

      const u = (delta + halfWindow) / (2.0 * halfWindow);
      const excursion = 0.5 - 0.5 * Math.cos(u * Math.PI * 2.0);
      const angle = i * 2.39996 + m * 1.17;

      const x = clamp(
        homeX + Math.cos(angle) * cell * 2.4 * excursion,
        radius,
        this.cssW - radius
      );
      const y = clamp(
        homeY + Math.sin(angle) * cell * 2.2 * excursion,
        radius,
        this.cssH - radius
      );

      const activePlate = u < 0.28 ? plateBefore : plateAfter;
      buckets[activePlate].push(x, y);
    }

    for (let p = 0; p < 4; p++) {
      const pts = buckets[p];
      if (!pts.length) continue;
      ctx.fillStyle = this.plateCss[p];
      ctx.beginPath();
      for (let j = 0; j < pts.length; j += 2) {
        const x = pts[j];
        const y = pts[j + 1];
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
}

const heroSection = document.getElementById('hero');
const posterCanvas = document.getElementById('poster');
const stickyNav = document.getElementById('sticky-nav');
const navLogoCanvas = document.getElementById('nav-logo');
const navLinks = Array.from(document.querySelectorAll('[data-nav]'));
const sections = Array.from(document.querySelectorAll('section[id]'));

if (heroSection && posterCanvas) {
  const reducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;
  const inks = sampleInks('munari-cielo');
  const firmaWord = compileCursiveWordDots('firma');

  const heroChoreographer = new HeroJacquardChoreographer(firmaWord);
  const heroRenderer = new PosterRenderer(posterCanvas, heroChoreographer);
  const navLogo = navLogoCanvas
    ? new NavMolnarLogo(navLogoCanvas, firmaWord, inks)
    : null;

  let heroElapsed = 4.2;
  let navElapsed = 0;
  let lastFrame = performance.now();
  let heroVisible = true;
  let navVisible = false;
  let rafId = 0;

  function syncScrollState() {
    const heroH = Math.max(1, heroSection.offsetHeight || window.innerHeight);
    const y = window.scrollY || window.pageYOffset || 0;
    const progress = clamp(y / (heroH * 0.72), 0, 1);

    // Mientras scrolleas, el Tecté grande se encoge y sube suavemente hacia la barra
    if (!reducedMotion) {
      const scale = 1.0 - progress * 0.22;
      const shiftY = -progress * 42;
      posterCanvas.style.transform = `translate3d(0, ${shiftY.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      posterCanvas.style.opacity = String((1.0 - progress * 0.55).toFixed(3));
    }

    const shouldShowNav = y > heroH * 0.58;
    if (shouldShowNav !== navVisible) {
      navVisible = shouldShowNav;
      if (stickyNav) {
        stickyNav.dataset.visible = navVisible ? 'true' : 'false';
      }
      if (navVisible && navLogo) {
        navLogo.render(navElapsed);
      }
    }
  }

  function updateSize() {
    const rect = heroSection.getBoundingClientRect();
    heroRenderer.resize(
      Math.max(1, rect.width || window.innerWidth),
      Math.max(1, rect.height || window.innerHeight),
      window.devicePixelRatio
    );
    heroRenderer.render(inks, heroElapsed);

    if (navLogo) {
      navLogo.resize();
      navLogo.render(navElapsed);
    }
    syncScrollState();
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    if (!reducedMotion) {
      if (heroVisible) {
        heroElapsed += dt;
        heroRenderer.render(inks, heroElapsed);
      }
      if (navVisible && navLogo) {
        navElapsed += dt;
        navLogo.render(navElapsed);
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  if ('IntersectionObserver' in window) {
    const heroObs = new IntersectionObserver(
      (entries) => {
        heroVisible = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0.01 }
    );
    heroObs.observe(heroSection);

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

  window.addEventListener('scroll', syncScrollState, { passive: true });
  window.addEventListener('resize', updateSize, { passive: true });

  updateSize();
  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
  });
}
