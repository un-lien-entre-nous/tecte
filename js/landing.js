import { compileCursiveWordDots } from './glyphs.js';
import { clamp, easeInOutCubic, hash01, smoothstep } from './modes/utils.js';
import { sampleInks, toCssRgb } from './palettes.js';

const flightCanvas = document.getElementById('tecte-flight');
const heroSection = document.getElementById('hero');
const stickyNav = document.getElementById('sticky-nav');
const brandSlot = document.getElementById('nav-brand-slot');
const navLinks = Array.from(document.querySelectorAll('[data-nav]'));
const sections = Array.from(document.querySelectorAll('section[id]'));

if (flightCanvas && heroSection) {
  const ctx = flightCanvas.getContext('2d');
  const reducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;

  const inks = sampleInks('munari-cielo');
  const plateCss = inks.plates.map(toCssRgb);
  const firma = compileCursiveWordDots('firma');
  const dots = firma.dots;
  const N = dots.length;

  // Metadatos orgánicos precalculados para el vuelo de las 478 bolas al scrollear
  const flightMeta = dots.map((d, i) => {
    const h1 = hash01(i * 13.7 + 1.3);
    const h2 = hash01(i * 29.1 + 4.7);
    const letterLead = (d.dc / firma.width) * 0.24;
    return {
      // T despega primero y le siguen e · c · t · é en cinta fluida
      lag: letterLead + h1 * 0.14,
      // Arco curvo orgánico hacia arriba y al centro con ligero abanico individual
      arcAngle: (h2 - 0.5) * 1.45,
      arcLift: 0.18 + h1 * 0.22,
      swirlSign: i % 2 === 0 ? 1 : -1,
    };
  });

  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let dpr = 1;

  // Geometría destino (hueco central de la barra superior sin fondo)
  let navRect = { left: vw * 0.5 - 69, top: 14, width: 138, height: 54 };

  // Estado de scroll suavizado para que las bolas tengan inercia física
  let targetScrollT = 0;
  let smoothScrollT = 0;
  let navVisible = false;

  // Empieza justo cuando el Telar de Jacquard teje la firma gigante
  let time = 4.2;
  let lastFrame = performance.now();
  let rafId = 0;

  function measureLayout() {
    vw = Math.max(1, window.innerWidth);
    vh = Math.max(1, window.innerHeight);
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    flightCanvas.width = Math.round(vw * dpr);
    flightCanvas.height = Math.round(vh * dpr);
    flightCanvas.style.width = `${vw}px`;
    flightCanvas.style.height = `${vh}px`;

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

  function renderFrame(t, scrollT) {
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    // 1. Geometría GIGANTE del Hero (abajo a la izquierda, sin miedo al zoom!)
    const heroCell = Math.min(
      (vw * 0.88) / firma.width,
      (vh * 0.62) / firma.height
    );
    const heroWordW = firma.width * heroCell;
    const heroWordH = firma.height * heroCell;
    const heroOriginX = Math.max(16, vw * 0.035);
    const heroOriginY = vh - heroWordH - Math.max(18, vh * 0.045);
    const heroRadius = heroCell * 0.64;

    // 2. Geometría compacta del logo central en la barra superior
    const navPadX = 6;
    const navPadY = 5;
    const navCell = Math.min(
      (navRect.width - navPadX * 2) / firma.width,
      (navRect.height - navPadY * 2) / firma.height
    );
    const navOriginX =
      navRect.left + (navRect.width - firma.width * navCell) * 0.5;
    const navOriginY =
      navRect.top + (navRect.height - firma.height * navCell) * 0.5;
    const navRadius = navCell * 0.64;

    // Parámetros de 21 · Telar de Jacquard (Hero)
    const jPeriod = 18.0;
    const jCycle = t / jPeriod + 0.25;

    // Parámetros de 10 · Desorden 1% (Molnár) (Centro superior)
    const mPos = t * (N / 18.5);
    const mHalfWindow = Math.max(4.0, N * 0.045);

    // Batched por las 4 tintas planas de Munari Cielo
    const buckets = [[], [], [], []];

    for (let i = 0; i < N; i++) {
      const d = dots[i];
      const fm = flightMeta[i];

      // Progreso individual escalonado de esta bola (0 = Hero gigante, 1 = Centro arriba)
      const localT = clamp(
        (scrollT * 1.38 - fm.lag) / (1.38 - 0.38),
        0,
        1
      );
      const u = easeInOutCubic(localT);
      const heroWeight = 1.0 - smoothstep(0.02, 0.38, localT);
      const navWeight = smoothstep(0.72, 0.98, localT);

      // --- Posición Hero (21 · Telar de Jacquard GIGANTE abajo a la izquierda) ---
      const baseHeroX = heroOriginX + (d.dc + 0.5) * heroCell;
      const baseHeroY = heroOriginY + (d.dr + 0.5) * heroCell;
      let hx = baseHeroX;
      let hy = baseHeroY;
      let heroPlate = 0;

      if (heroWeight > 0.001) {
        const isWarp = i % 2 === 0;
        const jLag =
          (isWarp ? d.dc / firma.width : d.dr / firma.height) * 0.16;
        const lCycle = Math.max(0, jCycle - jLag);
        const jk = Math.floor(lCycle);
        const jlf = lCycle - jk;

        let offset = 0;
        if (jlf < 0.36) {
          offset = -(1.0 - easeInOutCubic(jlf / 0.36));
        } else if (jlf > 0.64) {
          offset = easeInOutCubic((jlf - 0.64) / 0.36);
        }

        const baseP = ((jk % 4) + 4) % 4;
        const nextP = (baseP + 1) % 4;
        const jPlate = jlf < 0.85 ? baseP : nextP;
        const weftP = (jPlate + 1) % 4;

        if (isWarp) {
          const rawY = baseHeroY + offset * vh * heroWeight;
          hy = ((rawY % vh) + vh) % vh;
          heroPlate = jPlate;
        } else {
          const rawX = baseHeroX + offset * vw * heroWeight;
          hx = ((rawX % vw) + vw) % vw;
          const isAccent = d.letterIndex === 4 && d.localR <= 1;
          const locked = !isAccent && Math.abs(offset) < 0.06;
          heroPlate = locked ? jPlate : weftP;
        }
      }

      // --- Posición Destino (Centro arriba con efecto 1% Molnár) ---
      const baseNavX = navOriginX + (d.dc + 0.5) * navCell;
      const baseNavY = navOriginY + (d.dr + 0.5) * navCell;
      let nx = baseNavX;
      let ny = baseNavY;

      const visitFloat = (mPos - i) / N;
      const m = Math.round(visitFloat);
      const delta = mPos - (i + m * N);
      const pBefore = ((m % 4) + 4) % 4;
      const pAfter = (((m + 1) % 4) + 4) % 4;
      let navPlate = delta <= 0 ? pBefore : pAfter;

      if (navWeight > 0.001 && delta > -mHalfWindow && delta < mHalfWindow) {
        const wU = (delta + mHalfWindow) / (2.0 * mHalfWindow);
        const excursion = 0.5 - 0.5 * Math.cos(wU * Math.PI * 2.0);
        const angle = i * 2.39996 + m * 1.17;
        nx =
          baseNavX +
          Math.cos(angle) * navCell * 2.5 * excursion * navWeight;
        ny =
          baseNavY +
          Math.sin(angle) * navCell * 2.3 * excursion * navWeight;
        navPlate = wU < 0.28 ? pBefore : pAfter;
      }

      // --- Vuelo curvo en abanico mientras el usuario scrollea ---
      const midLift = Math.sin(u * Math.PI);
      const dx = nx - hx;
      const dy = ny - hy;
      const dist = Math.hypot(dx, dy);

      // Vector perpendicular + elevación en cinta fluida hacia el centro
      const perpX = dist > 1 ? -dy / dist : 0;
      const perpY = dist > 1 ? dx / dist : -1;
      const swirl = midLift * dist * fm.arcLift * fm.swirlSign * 0.42;
      const fanX = Math.sin(fm.arcAngle) * midLift * Math.min(vw, vh) * 0.07;

      const x = hx + dx * u + perpX * swirl + fanX;
      const y = hy + dy * u + perpY * swirl - midLift * vh * 0.06;

      // Radio se reduce con gracia del gigante Hero al logo compacto (+ ligera respiración en vuelo)
      const r =
        heroRadius +
        (navRadius - heroRadius) * u +
        midLift * heroRadius * 0.08;

      const plate = u < 0.45 ? heroPlate : navPlate;
      buckets[plate].push(x, y, r);
    }

    for (let p = 0; p < 4; p++) {
      const list = buckets[p];
      if (!list.length) continue;
      ctx.fillStyle = plateCss[p];
      ctx.beginPath();
      for (let j = 0; j < list.length; j += 3) {
        const x = list[j];
        const y = list[j + 1];
        const r = list[j + 2];
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    if (!reducedMotion) {
      time += dt;
      // Seguimiento suave e interrumpible del scroll
      const alpha = 1.0 - Math.exp(-dt * 11.0);
      smoothScrollT += (targetScrollT - smoothScrollT) * alpha;
      if (Math.abs(targetScrollT - smoothScrollT) < 0.0005) {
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

    renderFrame(time, smoothScrollT);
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
  renderFrame(time, smoothScrollT);
  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
  });
}
