import { WordChoreographer } from './choreography.js';
import { compileCursiveWordDots } from './glyphs.js';
import { mode21JacquardLoom } from './modes/mechanical.js?v=14';
import { clamp, easeInOutCubic, easeInOutSine, hash01, smoothstep } from './modes/utils.js';
import { sampleInks } from './palettes.js';
import { PosterRenderer } from './renderer.js';

const LETTER_STAGGER = [0.0, 0.085, 0.155, 0.215, 0.265];

/**
 * Calcula un orden de contagio orgánico (tipo virus) desde un punto semilla
 * recorriendo los trazos conectados de la palabra mediante Dijkstra con ruido
 * suave, para que la propagación serpenteé por las letras y nunca sea un barrido lineal.
 */
function buildViralContagionOrder(dots, seedIndex, mapId) {
  const N = dots.length;
  const dist = new Float32Array(N);
  const visited = new Uint8Array(N);
  dist.fill(1e9);
  dist[seedIndex] = 0;

  for (let step = 0; step < N; step++) {
    let u = -1;
    let best = 1e9;
    for (let i = 0; i < N; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u === -1) break;
    visited[u] = 1;

    const du = dots[u];
    const baseD = dist[u];
    for (let v = 0; v < N; v++) {
      if (visited[v]) continue;
      const dv = dots[v];
      const dr = dv.dr - du.dr;
      const dc = dv.dc - du.dc;
      const euclid = Math.hypot(dr, dc);
      // Pasos locales a lo largo del trazo son baratos; saltos entre trazos/tilde son más costosos
      const stepCost =
        euclid <= 2.35
          ? euclid * (0.78 + 0.65 * hash01(u * 17.3 + v * 31.7 + mapId * 11.1))
          : euclid * 2.6 + 4.5;
      const nd = baseD + stepCost;
      if (nd < dist[v]) dist[v] = nd;
    }
  }

  let maxD = 0.001;
  for (let i = 0; i < N; i++) {
    if (dist[i] > maxD) maxD = dist[i];
  }
  const norm = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    norm[i] = dist[i] / maxD;
  }
  return norm;
}

/**
 * Coreografía en 3 actos sobre el motor WebGL2 SDF original (WordChoreographer):
 * - Acto 0 (scroll = 0): `mode21JacquardLoom` idéntico byte a byte al Lab,
 *   gigante abajo a la izquierda sobre el periódico de 1922 fijado.
 * - Acto I (0.00 -> 0.32, SIN encoger la cámara): las 478 bolas grandes se
 *   deshilan letra por letra (T -> e -> c -> t -> é -> ´) siguiendo su hilo
 *   de urdimbre vertical o trama horizontal del telar, abriéndose en 4 cintas
 *   cromáticas (Munari Cielo) que se trenzan sobre el periódico provocando
 *   cruces reales con anillos Martens de centro blanco.
 * - Acto II (0.30 -> 0.86): con la palabra ya disuelta en 4 corrientes de bolas
 *   trenzadas (nunca escalando un bloque rígido), el vórtice converge hacia el
 *   hueco central superior mientras la retícula condensa su escala.
 * - Acto III (0.74 -> 1.00): las bolas cristalizan y se funden (smin) letra por
 *   letra en el centro superior para entregar `mode10MolnarOnePercent` idéntico
 *   byte a byte al Lab, justo antes de que el periódico suba al hacer scroll.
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

    const N = this.word.dots.length;
    this.flightMeta = this.word.dots.map((d, i) => {
      const h1 = hash01(i * 13.7 + 1.3);
      const h2 = hash01(i * 29.1 + 4.7);
      const h3 = hash01(i * 43.9 + 9.2);
      const isAcute = d.letterIndex === 4 && d.localR <= 2;

      // Desfase no uniforme: brechas que se acortan de T hacia é, con la tilde al final
      const baseLag = isAcute
        ? 0.315
        : LETTER_STAGGER[d.letterIndex] ?? 0.2;
      const lag =
        baseLag + (d.dc / this.word.width) * 0.045 + h1 * 0.045;

      const streamPlate = (d.letterIndex + (i % 2) * 2 + (h3 > 0.5 ? 1 : 0)) & 3;

      return {
        lag,
        h1,
        h2,
        h3,
        streamPlate,
        orbitPhase: (i / N) * Math.PI * 2.2 + streamPlate * (Math.PI * 0.5),
      };
    });

    // 8 semillas repartidas en distintas letras/zonas para el 1% Molnár viral del logo pequeño
    this.viralSeeds = [0.48, 0.18, 0.78, 0.32, 0.91, 0.07, 0.63, 0.41].map(
      (frac) => Math.min(N - 1, Math.floor(frac * N))
    );
    this.viralMaps = new Array(this.viralSeeds.length).fill(null);
    this.viralSessionOffset = Math.floor(Math.random() * this.viralSeeds.length);
    this._viralScratch = { r: 0, c: 0, plate: 1 };
  }

  getViralMap(mapIdx) {
    if (!this.viralMaps[mapIdx]) {
      this.viralMaps[mapIdx] = buildViralContagionOrder(
        this.word.dots,
        this.viralSeeds[mapIdx],
        mapIdx
      );
    }
    return this.viralMaps[mapIdx];
  }

  /**
   * 1% Molnár viral para el logo pequeño:
   * - Nace en una letra/zona aleatoria distinta en cada ciclo (nunca barrido izq -> der).
   * - Se queda un momento bailando en esa zona mientras cambia de color.
   * - Se propaga como un virus por los trazos conectados, desplazando el foco inquieto
   *   hasta transformar toda la palabra al siguiente color.
   */
  sampleViralMolnarDot(i, time, out) {
    const d = this.word.dots[i];
    const homeR = this.navRow + d.dr;
    const homeC = this.navCol + d.dc;

    const genDuration = 16.0;
    const gen = Math.floor(time / genDuration);
    const g = ((time % genDuration) + genDuration) % genDuration / genDuration;

    const plateBefore = ((gen + 1) % 4 + 4) % 4;
    const plateAfter = ((gen + 2) % 4 + 4) % 4;

    const mapIdx =
      ((gen * 3 + this.viralSessionOffset) % this.viralSeeds.length +
        this.viralSeeds.length) %
      this.viralSeeds.length;
    const normDist = this.getViralMap(mapIdx)[i];

    // Frente de contagio:
    // 0.00..0.05 despierta en la semilla aleatoria
    // 0.05..0.25 se queda bailando y cambiando color en ese primer foco
    // 0.25..0.88 se propaga orgánicamente por las letras sin quedarse quieto
    // 0.88..1.00 respira un instante ya transformada antes de la siguiente semilla
    let front;
    if (g < 0.05) {
      front = -0.025 + 0.08 * easeInOutSine(g / 0.05);
    } else if (g < 0.25) {
      front = 0.055 + 0.045 * ((g - 0.05) / 0.2);
    } else if (g < 0.88) {
      front = 0.1 + 1.05 * easeInOutSine((g - 0.25) / 0.63);
    } else {
      front = 1.15;
    }

    const band = 0.125;
    const lead = 0.02;
    const delta = front - normDist;

    if (delta <= -lead) {
      out.r = homeR;
      out.c = homeC;
      out.plate = plateBefore;
      return;
    }

    if (delta >= band) {
      out.r = homeR;
      out.c = homeC;
      out.plate = plateAfter;
      return;
    }

    const u = (delta + lead) / (band + lead);
    const env = Math.sin(u * Math.PI);
    const ampScale = Math.max(1.0, this.word.height / 9.0);

    // Baile vivo continuo tipo 1% Molnár original mientras el foco viral pasa por este punto
    const phase = time * 4.6 + i * 2.39996 + gen * 1.73;
    const stepR = Math.sin(phase) * 2.5 * ampScale * env;
    const stepC = Math.cos(phase * 0.87 + 1.1) * 2.9 * ampScale * env;

    out.r = clamp(homeR + stepR, 1, this.rows - 2);
    out.c = clamp(homeC + stepC, 1, this.cols - 2);
    out.plate = u < 0.2 ? plateBefore : plateAfter;
  }

  writeViralMolnar(gridBytes, time) {
    const N = this.word.dots.length;
    const out = this._viralScratch;
    for (let i = 0; i < N; i++) {
      this.sampleViralMolnarDot(i, time, out);
      this.depositHole(gridBytes, out.r, out.c, out.plate, 0.98);
    }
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

    // Extremos exactos: 0 bytes de diferencia respecto al Lab
    if (this.scrollT <= 0.0005) {
      this.waypointMode = 'hero';
      mode21JacquardLoom(this, gridBytes, time);
      return;
    }

    if (this.scrollT >= 0.9995) {
      this.waypointMode = 'nav';
      this.writeViralMolnar(gridBytes, time);
      return;
    }

    const dots = this.word.dots;
    const N = dots.length;
    const sT = this.scrollT;

    const jPeriod = 18.0;
    const jCycle = time / jPeriod + 0.25;

    const navMidR = this.navRow + this.word.height * 0.48;
    const navMidC = this.navCol + this.word.width * 0.5;
    const viralOut = this._viralScratch;

    for (let i = 0; i < N; i++) {
      const d = dots[i];
      const fm = this.flightMeta[i];

      const localT = clamp((sT - fm.lag) / (1.0 - 0.39), 0, 1);
      const u = easeInOutCubic(localT);

      // --- 1. Estado origen exacto: 21 · Telar de Jacquard ---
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

      let p0R = jTargetR;
      let p0C = jTargetC;
      if (isWarp) {
        const rawR = jTargetR + jOffset * this.rows;
        p0R = ((rawR % this.rows) + this.rows) % this.rows;
      } else {
        const rawC = jTargetC + jOffset * this.cols;
        p0C = ((rawC % this.cols) + this.cols) % this.cols;
      }

      // --- 2. Estado destino exacto: 1% Molnár viral ---
      this.sampleViralMolnarDot(i, time, viralOut);
      const p3R = viralOut.r;
      const p3C = viralOut.c;
      const mPlate = viralOut.plate;

      // --- 3. Trayectoria Bézier cúbica en 3 actos ---
      // P1 (Deshilado del Telar): la urdimbre sube por su columna del periódico;
      // la trama se desliza horizontalmente abriendo toda la página.
      let p1R;
      let p1C;
      if (isWarp) {
        p1R = 1.5 + fm.h1 * (this.rows * 0.34);
        p1C = clamp(
          p0C + (fm.h2 - 0.35) * 14.0,
          1.5,
          this.cols - 2.5
        );
      } else {
        p1R = clamp(
          p0R - 5.0 - fm.h1 * (this.rows * 0.38),
          1.5,
          this.rows - 2.5
        );
        p1C = clamp(
          this.cols * (0.22 + 0.68 * fm.h2),
          1.5,
          this.cols - 2.5
        );
      }

      // P2 (Trenzado de 4 cintas cromáticas en vórtice alrededor del centro)
      const swirlAng = fm.orbitPhase + time * 0.55;
      const radC = 11.5 + fm.h1 * 11.0;
      const radR = 6.5 + fm.h2 * 6.5;
      const p2R = clamp(
        navMidR + Math.sin(swirlAng) * radR,
        1.5,
        this.rows - 2.5
      );
      const p2C = clamp(
        navMidC + Math.cos(swirlAng) * radC,
        1.5,
        this.cols - 2.5
      );

      const omu = 1.0 - u;
      const b0 = omu * omu * omu;
      const b1 = 3.0 * omu * omu * u;
      const b2 = 3.0 * omu * u * u;
      const b3 = u * u * u;

      const rf = b0 * p0R + b1 * p1R + b2 * p2R + b3 * p3R;
      const cf = clamp(
        b0 * p0C + b1 * p1C + b2 * p2C + b3 * p3C,
        0.0,
        this.cols - 1.0
      );

      // Colorimetría por acto:
      // - Despegue (u < 0.22): conserva las tintas del Telar de Jacquard.
      // - Trenza en vuelo (0.22 <= u < 0.74): las 4 cintas de Munari Cielo se cruzan
      //   generando chispas Martens de centro blanco sobre el periódico.
      // - Cristalización (u >= 0.74): adopta el relevo cromático 1% Molnár al aterrizar.
      if (u < 0.22) {
        if (isWarp) {
          this.depositVerticalWrapHole(gridBytes, rf, cf, jBaseP, 0.96);
        } else {
          const lockMix = 1.0 - smoothstep(0.015, 0.14, Math.abs(jOffset));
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
      } else if (u < 0.74) {
        this.depositHole(
          gridBytes,
          clamp(rf, 0, this.rows - 1),
          cf,
          fm.streamPlate,
          0.95
        );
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
const heroTrack = hasDOM ? document.getElementById('hero') : null;
const stickyNav = hasDOM ? document.getElementById('sticky-nav') : null;
const brandSlot = hasDOM ? document.getElementById('nav-brand-slot') : null;
const navLinks = hasDOM
  ? Array.from(document.querySelectorAll('[data-nav]'))
  : [];
const sections = hasDOM
  ? Array.from(document.querySelectorAll('section[id]'))
  : [];

if (flightCanvas && heroTrack) {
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
  let pinDistance = vh * 1.45;

  let navRect = { left: vw * 0.5 - 170, top: 18, width: 340, height: 132 };
  let targetScrollT = 0;
  let smoothScrollT = 0;
  let navVisible = false;

  // Arranca tejiendo en pleno Telar de Jacquard (cycle = 1.24 -> Amarillo Sol + Verde Hoja)
  // para que la primera "Tecté" se forme en amarillo (y ya formada si reducedMotion está activo)
  let time = reducedMotion ? 23.4 : 17.82;
  let lastFrame = performance.now();
  let rafId = 0;

  function measureLayout() {
    vw = Math.max(1, window.innerWidth);
    vh = Math.max(1, window.innerHeight);
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    renderer.resizeViewport(vw, vh, dpr);

    // Distancia de fijación del periódico: toda la transformación termina ANTES de que el periódico suba
    pinDistance = Math.max(vh * 0.8, (heroTrack.offsetHeight || vh * 2.45) - vh);

    // Retícula entera exacta a pantalla completa con zoom gigante (~86% de ancho)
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
        navRect = { left: vw * 0.5 - 170, top: 18, width: 340, height: 132 };
      }
    }
    syncScrollTarget();
  }

  function syncScrollTarget() {
    const y = window.scrollY || window.pageYOffset || 0;
    // Completa el 100% de la coreografía en el 86% del recorrido fijado, dejando 14% de colchón
    // sobre el periódico antes de que empiece a desplazarse hacia arriba.
    targetScrollT = clamp(y / (pinDistance * 0.86), 0, 1);
  }

  function renderAtScroll(t, scrollT) {
    // La cámara NO encoge durante el primer 30% del scroll: deja ver el deshilado gigante
    // de las bolas sobre todo el periódico, y solo condensa cuando la palabra ya se disolvió en cintas.
    const zoomRaw = clamp((scrollT - 0.28) / 0.60, 0, 1);
    const camU = easeInOutCubic(zoomRaw);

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

    const gridMidXHero = offXHero + gridCols * 0.5 * cellCssHero;
    const gridMidYHero = offYHero + gridRows * 0.5 * cellCssHero;
    const gridMidXNav = offXNav + gridCols * 0.5 * cellCssNav;
    const gridMidYNav = offYNav + gridRows * 0.5 * cellCssNav;

    const cellCss =
      cellCssHero * Math.pow(cellCssNav / cellCssHero, camU);

    const midScreenX = gridMidXHero + (gridMidXNav - gridMidXHero) * camU;
    const midScreenY = gridMidYHero + (gridMidYNav - gridMidYHero) * camU;

    const offXCss =
      scrollT <= 0.0005
        ? offXHero
        : scrollT >= 0.9995
          ? offXNav
          : midScreenX - gridCols * 0.5 * cellCss;
    const offYCss =
      scrollT <= 0.0005
        ? offYHero
        : scrollT >= 0.9995
          ? offYNav
          : midScreenY - gridRows * 0.5 * cellCss;

    // La trama gris de fondo solo vive dentro del periódico y desaparece por completo antes de salir
    const dotFade = smoothstep(0.28, 0.78, scrollT);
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

    const y = window.scrollY || window.pageYOffset || 0;

    if (!reducedMotion) {
      time += dt;
      const alpha = 1.0 - Math.exp(-dt * 11.5);
      smoothScrollT += (targetScrollT - smoothScrollT) * alpha;
      // Garantía física: si el usuario ya scrolleó más allá de la pista fijada del periódico,
      // ninguna bola puede quedar fuera del logo central.
      if (y >= pinDistance) {
        smoothScrollT = 1.0;
      } else if (Math.abs(targetScrollT - smoothScrollT) < 0.0004) {
        smoothScrollT = targetScrollT;
      }
    } else {
      smoothScrollT = targetScrollT;
    }

    // Los 4 botones emergen desde detrás del logo central justo cuando las últimas letras cristalizan
    const shouldShowNav = smoothScrollT > 0.86;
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
      secObs.observe(sec);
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
