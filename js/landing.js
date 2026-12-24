import { WordChoreographer } from './choreography.js';
import { compileCursiveWordDots } from './glyphs.js';
import { mode21JacquardLoom } from './modes/mechanical.js?v=14';
import { clamp, easeInOutCubic, hash01, smoothstep } from './modes/utils.js';
import { sampleInks } from './palettes.js';
import { PosterRenderer } from './renderer.js';

const LETTER_STAGGER = [0.0, 0.085, 0.155, 0.215, 0.265];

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
 *   letra en el centro superior para entregar `1% Molnár` aleatorio redundante
 *   justo antes de que el periódico suba al hacer scroll.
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

    this.neighbors = this.word.dots.map((di, i) => {
      const list = [];
      for (let j = 0; j < N; j++) {
        if (i === j) continue;
        const dj = this.word.dots[j];
        if (Math.hypot(dj.dr - di.dr, dj.dc - di.dc) <= 3.6) {
          list.push(j);
        }
      }
      if (list.length === 0) list.push(i);
      return list;
    });

    this.dotPlate = new Uint8Array(N);
    this.dotPlate.fill(1);
    this.dotActiveT = new Float32Array(N);
    this.dotOffR = new Float32Array(N);
    this.dotOffC = new Float32Array(N);

    this.viralTargetPlate = 2;
    this.viralFocus = Math.floor(Math.random() * N);
    this.viralPulseAcc = 0;
    this.viralDwellCount = 0;
    this._viralScratch = { r: 0, c: 0, plate: 1 };

    for (let k = 0; k < 4; k++) this._triggerViralPulse();
  }

  _triggerViralPulse() {
    const dots = this.word.dots;
    const N = dots.length;
    const targetP = this.viralTargetPlate;
    const patch = this.neighbors[this.viralFocus];

    const uninfectedLocal = [];
    for (let k = 0; k < patch.length; k++) {
      const idx = patch[k];
      if (this.dotPlate[idx] !== targetP) uninfectedLocal.push(idx);
    }
    if (this.dotPlate[this.viralFocus] !== targetP) {
      uninfectedLocal.push(this.viralFocus);
    }

    let a;
    if (uninfectedLocal.length > 0 && Math.random() < 0.58) {
      a = uninfectedLocal[Math.floor(Math.random() * uninfectedLocal.length)];
    } else {
      a = patch[Math.floor(Math.random() * patch.length)];
    }

    const neighA = this.neighbors[a];
    const b = neighA[Math.floor(Math.random() * neighA.length)];

    const da = dots[a];
    const db = dots[b];
    const rawDr = db.dr - da.dr;
    const rawDc = db.dc - da.dc;
    const dist = Math.hypot(rawDr, rawDc) || 1;
    const scale = Math.min(2.0, Math.max(1.15, dist * 0.72)) / dist;
    const jR = (Math.random() - 0.5) * 0.7;
    const jC = (Math.random() - 0.5) * 0.7;

    this.dotPlate[a] = targetP;
    if (this.dotActiveT[a] <= 0) {
      this.dotActiveT[a] = 0.001;
      this.dotOffR[a] = rawDr * scale + jR;
      this.dotOffC[a] = rawDc * scale + jC;
    }

    if (b !== a && this.dotActiveT[b] <= 0) {
      this.dotActiveT[b] = 0.001;
      this.dotOffR[b] = -rawDr * scale - jR;
      this.dotOffC[b] = -rawDc * scale - jC;
    }

    this.viralDwellCount++;

    const shouldMoveFocus =
      (uninfectedLocal.length <= 1 && this.viralDwellCount >= 10) ||
      this.viralDwellCount >= 22;

    if (shouldMoveFocus) {
      const df = dots[this.viralFocus];
      const nearest = [];
      for (let i = 0; i < N; i++) {
        if (this.dotPlate[i] === targetP) continue;
        const di = dots[i];
        const d2 =
          (di.dr - df.dr) * (di.dr - df.dr) + (di.dc - df.dc) * (di.dc - df.dc);
        if (nearest.length < 5) {
          nearest.push({ i, d2 });
          nearest.sort((x, y) => x.d2 - y.d2);
        } else if (d2 < nearest[4].d2) {
          nearest[4] = { i, d2 };
          nearest.sort((x, y) => x.d2 - y.d2);
        }
      }

      if (nearest.length === 0) {
        this.viralTargetPlate = (this.viralTargetPlate + 1) % 4;
        this.viralFocus = Math.floor(Math.random() * N);
      } else {
        const pick = nearest[Math.floor(Math.random() * nearest.length)];
        this.viralFocus = pick.i;
      }
      this.viralDwellCount = 0;
    }
  }

  stepViralMolnar(dt) {
    const N = this.word.dots.length;
    const excursionSpeed = 1.0 / 0.68;
    for (let i = 0; i < N; i++) {
      if (this.dotActiveT[i] > 0) {
        this.dotActiveT[i] += dt * excursionSpeed;
        if (this.dotActiveT[i] >= 1.0) this.dotActiveT[i] = 0;
      }
    }

    const pulseInterval = 0.095;
    this.viralPulseAcc += dt;
    let guard = 0;
    while (this.viralPulseAcc >= pulseInterval && guard < 4) {
      this.viralPulseAcc -= pulseInterval;
      this._triggerViralPulse();
      guard++;
    }
  }

  sampleViralMolnarDot(i, out) {
    const d = this.word.dots[i];
    const homeR = this.navRow + d.dr;
    const homeC = this.navCol + d.dc;
    const t = this.dotActiveT[i];

    out.plate = this.dotPlate[i];
    if (t <= 0) {
      out.r = homeR;
      out.c = homeC;
      return;
    }

    const env = Math.sin(t * Math.PI);
    out.r = clamp(homeR + this.dotOffR[i] * env, 1, this.rows - 2);
    out.c = clamp(homeC + this.dotOffC[i] * env, 1, this.cols - 2);
  }

  writeViralMolnar(gridBytes) {
    const N = this.word.dots.length;
    const out = this._viralScratch;
    for (let i = 0; i < N; i++) {
      this.sampleViralMolnarDot(i, out);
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

    if (this.scrollT <= 0.0005) {
      this.waypointMode = 'hero';
      mode21JacquardLoom(this, gridBytes, time);
      return;
    }

    if (this.scrollT >= 0.9995) {
      this.waypointMode = 'nav';
      this.writeViralMolnar(gridBytes);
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

      this.sampleViralMolnarDot(i, viralOut);
      const p3R = viralOut.r;
      const p3C = viralOut.c;
      const mPlate = viralOut.plate;

      let p1R;
      let p1C;
      if (isWarp) {
        p1R = 1.5 + fm.h1 * (this.rows * 0.34);
        p1C = clamp(p0C + (fm.h2 - 0.35) * 14.0, 1.5, this.cols - 2.5);
      } else {
        p1R = clamp(
          p0R - 5.0 - fm.h1 * (this.rows * 0.38),
          1.5,
          this.rows - 2.5
        );
        p1C = clamp(this.cols * (0.22 + 0.68 * fm.h2), 1.5, this.cols - 2.5);
      }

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

/* ============================================================================
   Catálogo: 4 ganadores previos (01..04) + 5 paradigmas no lineales (05..09)
   ============================================================================ */
const NAV_STYLES = [
  {
    id: 'rauno',
    code: '01',
    title: 'Cursor Fantasma',
    ref: 'rauno.me · ganador',
  },
  {
    id: 'matuschak',
    code: '02',
    title: 'Notas Apiladas',
    ref: 'andymatuschak.org · ganador',
  },
  {
    id: 'command',
    code: '03',
    title: 'Atajos & Comando ⌘K',
    ref: 'rauno.me / Raycast · ganador',
  },
  {
    id: 'sidenote',
    code: '04',
    title: 'Glosa & Hilo',
    ref: 'Matuschak / Tufte · ganador',
  },
  {
    id: 'telescopic',
    code: '05',
    title: 'Frase Telescópica',
    ref: 'cero botones · prosa plegable viva',
  },
  {
    id: 'vernier',
    code: '06',
    title: 'Sintonizador Vernier',
    ref: 'rauno.me · regla milimétrica + dial 1922',
  },
  {
    id: 'spines',
    code: '07',
    title: 'Lomos en el Canto',
    ref: 'Matuschak · canto de libro al margen derecho',
  },
  {
    id: 'threads',
    code: '08',
    title: 'Red de Hilos Tensados',
    ref: 'grafo espacial · cuerdas de seda elásticas',
  },
  {
    id: 'slips',
    code: '09',
    title: 'Fichas en Mesa Blanca',
    ref: 'objetos arrastrables con inercia sobre papel',
  },
];

const SECTION_KEYS = ['acerca', 'proyectos', 'servicios', 'contacto'];

const MATUSCHAK_NOTES = {
  acerca: {
    num: '1.',
    freq: 88.4,
    sec: '§ 01',
    ink: '#ff2a85',
    short: 'Acerca de',
    title: 'Acerca de Tecté',
    preview:
      'Estudio y taller de software modular: interfaces que respiran sobre papel blanco con la curiosidad del juego.',
    body: 'Construimos herramientas digitales con la calma táctil de la imprenta y geometría viva. Cada pieza evita el ruido visual para que pensar, leer y crear en pantalla vuelva a sentirse ligero.',
    nextId: 'proyectos',
    nextLabel: 'Ver nota relacionada: § 02 Proyectos →',
  },
  proyectos: {
    num: '2.',
    freq: 94.2,
    sec: '§ 02',
    ink: '#ffc400',
    short: 'Proyectos',
    title: 'Proyectos & Obras',
    preview:
      'Sistemas tipográficos en tiempo real, herramientas de lectura enfocada y cuadernos interactivos en la web.',
    body: 'Desde motores WebGL2 de semitono vivo hasta utilidades cotidianas para explorar idiomas y documentos sin fricción. Cada proyecto nace como un experimento jugable antes de volverse producto.',
    nextId: 'servicios',
    nextLabel: 'Ver nota relacionada: § 03 Servicios →',
  },
  servicios: {
    num: '3.',
    freq: 101.8,
    sec: '§ 03',
    ink: '#00c264',
    short: 'Servicios',
    title: 'Servicios de Diseño e Ingeniería',
    preview:
      'Dirección creativa, ingeniería de diseño (WebGL / UI) e identidades interactivas hechas a medida.',
    body: 'Acompañamos a equipos y fundadores desde el concepto visual hasta el código de producción: sistemas de diseño propios, micro-interacciones físicas y páginas con voz propia.',
    nextId: 'contacto',
    nextLabel: 'Ver nota relacionada: § 04 Contacto →',
  },
  contacto: {
    num: '4.',
    freq: 107.6,
    sec: '§ 04',
    ink: '#0099ff',
    short: 'Contacto',
    title: 'Contacto directo',
    preview:
      'Abiertos a colaboraciones, encargos selectos y conversaciones sobre herramientas digitales.',
    body: 'Escríbenos a hola@tecte.example con una nota breve sobre lo que estás construyendo. Respondemos personalmente cada mensaje en menos de 48 horas.',
    nextId: 'acerca',
    nextLabel: 'Volver al origen: § 01 Acerca de →',
  },
};

const hasDOM = typeof document !== 'undefined';
const flightCanvas = hasDOM ? document.getElementById('tecte-flight') : null;
const heroTrack = hasDOM ? document.getElementById('hero') : null;
const stickyNav = hasDOM ? document.getElementById('sticky-nav') : null;
const navInner = hasDOM ? document.getElementById('sticky-nav-inner') : null;
const brandSlot = hasDOM ? document.getElementById('nav-brand-slot') : null;
const raunoGhost = hasDOM ? document.getElementById('rauno-ghost') : null;
const matuschakPreview = hasDOM
  ? document.getElementById('matuschak-preview')
  : null;
const matuschakDeck = hasDOM
  ? document.getElementById('matuschak-deck')
  : null;
const sidenoteGloss = hasDOM ? document.getElementById('sidenote-gloss') : null;
const sidenoteContent = hasDOM
  ? document.getElementById('sidenote-content')
  : null;
const telescopicStage = hasDOM
  ? document.getElementById('telescopic-stage')
  : null;
const telescopicProse = hasDOM
  ? document.getElementById('telescopic-prose')
  : null;
const telescopicReset = hasDOM
  ? document.getElementById('telescopic-reset')
  : null;
const vernierStage = hasDOM ? document.getElementById('vernier-stage') : null;
const vernierRuler = hasDOM ? document.getElementById('vernier-ruler') : null;
const vernierNeedle = hasDOM ? document.getElementById('vernier-needle') : null;
const vernierTicksEl = hasDOM ? document.getElementById('vernier-ticks') : null;
const vernierStationsEl = hasDOM
  ? document.getElementById('vernier-stations')
  : null;
const vernierReadout = hasDOM
  ? document.getElementById('vernier-readout')
  : null;
const spinesStage = hasDOM ? document.getElementById('spines-stage') : null;
const spinesRail = hasDOM ? document.getElementById('spines-rail') : null;
const spineSheet = hasDOM ? document.getElementById('spine-sheet') : null;
const spineSheetClose = hasDOM
  ? document.getElementById('spine-sheet-close')
  : null;
const threadsStage = hasDOM ? document.getElementById('threads-stage') : null;
const threadsSvg = hasDOM ? document.getElementById('threads-svg') : null;
const threadsNodesEl = hasDOM ? document.getElementById('threads-nodes') : null;
const slipsStage = hasDOM ? document.getElementById('slips-stage') : null;
const slipsDesk = hasDOM ? document.getElementById('slips-desk') : null;
const cmdTrigger = hasDOM ? document.getElementById('cmd-trigger') : null;
const cmdBackdrop = hasDOM ? document.getElementById('cmd-backdrop') : null;
const cmdInput = hasDOM ? document.getElementById('cmd-input') : null;
const cmdList = hasDOM ? document.getElementById('cmd-list') : null;
const navLinks = hasDOM
  ? Array.from(document.querySelectorAll('[data-nav]'))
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

  // Arranca mostrando el primer paradigma inesperado (05 · Frase Telescópica, índice 4)
  let activeStyleIdx = 4;
  let activeNavId = 'acerca';
  let hoveredNavPill = null;
  let raunoWarmTimer = 0;
  let raunoIsWarm = false;
  let mpIntentTimer = 0;
  let mpCooldownTimer = 0;
  let mpIsWarm = false;
  let sidenoteCurrentId = '';
  let sidenotePinnedId = '';
  let sidenoteSwapTimer = 0;
  const stackedNoteIds = [];

  let pointerX = vw * 0.5;
  let pointerY = vh * 0.5;
  let cmdOpen = false;
  let cmdFocusIdx = 0;
  let emailCopiedFlag = false;

  const navJumpBtn = document.getElementById('nav-lab-jump');
  const navPrevBtn = document.getElementById('nav-prev');
  const navNextBtn = document.getElementById('nav-next');
  const navToggleBtn = document.getElementById('nav-lab-toggle');
  const navDrawer = document.getElementById('nav-lab-drawer');
  const navCodeEl = document.getElementById('nav-active-code');
  const navTitleEl = document.getElementById('nav-active-title');

  let time = reducedMotion ? 23.4 : 17.82;
  let lastFrame = performance.now();
  let rafId = 0;

  /* ==========================================================================
     01..04 · Ganadores previos (Rauno, Matuschak, ⌘K, Glosa)
     ========================================================================== */
  function computePillClipInset(pill, radiusPx) {
    if (!navInner || !pill) return `inset(50% 50% 50% 50% round ${radiusPx}px)`;
    const side = pill.parentElement;
    const totalW = navInner.offsetWidth;
    const totalH = navInner.offsetHeight;
    if (totalW <= 0 || totalH <= 0) {
      return `inset(50% 50% 50% 50% round ${radiusPx}px)`;
    }
    const left = (side ? side.offsetLeft : 0) + pill.offsetLeft;
    const top = (side ? side.offsetTop : 0) + pill.offsetTop;
    const right = Math.max(0, totalW - (left + pill.offsetWidth));
    const bottom = Math.max(0, totalH - (top + pill.offsetHeight));
    return `inset(${top}px ${right}px ${bottom}px ${left}px round ${radiusPx}px)`;
  }

  function showRaunoGhostOn(pill) {
    if (!raunoGhost || !pill) return;
    clearTimeout(raunoWarmTimer);
    const clip = computePillClipInset(pill, 11);
    if (!raunoIsWarm) {
      raunoGhost.dataset.instant = 'true';
      raunoGhost.style.clipPath = clip;
      void raunoGhost.offsetWidth;
      raunoGhost.dataset.open = 'true';
      requestAnimationFrame(() => {
        raunoGhost.dataset.instant = 'false';
      });
      raunoIsWarm = true;
    } else {
      raunoGhost.dataset.instant = 'false';
      raunoGhost.dataset.open = 'true';
      raunoGhost.style.clipPath = clip;
    }
  }

  function hideRaunoGhost() {
    if (!raunoGhost) return;
    raunoGhost.dataset.open = 'false';
    clearTimeout(raunoWarmTimer);
    raunoWarmTimer = window.setTimeout(() => {
      raunoIsWarm = false;
    }, 260);
  }

  function syncSidenoteGloss() {
    if (!sidenoteGloss || !sidenoteContent) return;
    if (NAV_STYLES[activeStyleIdx].id !== 'sidenote' || !navVisible) {
      sidenoteGloss.dataset.open = 'false';
      return;
    }
    const targetId =
      (hoveredNavPill && hoveredNavPill.dataset.nav) || sidenotePinnedId;
    if (!targetId) {
      sidenoteGloss.dataset.open = 'false';
      return;
    }
    const pill = navLinks.find((el) => el.dataset.nav === targetId);
    const note = MATUSCHAK_NOTES[targetId];
    if (!pill || !note) return;

    const r = pill.getBoundingClientRect();
    const glossW = sidenoteGloss.offsetWidth || 280;
    const x = clamp(
      r.left + r.width * 0.5 - glossW * 0.5,
      18,
      vw - glossW - 18
    );

    sidenoteGloss.style.setProperty('--sn-x', `${Math.round(x)}px`);
    sidenoteGloss.style.top = `${Math.round(r.bottom + 4)}px`;
    sidenoteGloss.style.setProperty('--sn-ink', note.ink);

    const setCopy = () => {
      const numEl = document.getElementById('sn-num');
      const txtEl = document.getElementById('sn-text');
      if (numEl) numEl.textContent = note.num;
      if (txtEl) txtEl.textContent = note.body;
    };

    if (sidenoteGloss.dataset.open !== 'true') {
      setCopy();
      sidenoteCurrentId = targetId;
      sidenoteGloss.dataset.open = 'true';
    } else if (sidenoteCurrentId !== targetId) {
      sidenoteCurrentId = targetId;
      clearTimeout(sidenoteSwapTimer);
      sidenoteContent.classList.add('is-swapping');
      sidenoteSwapTimer = window.setTimeout(() => {
        setCopy();
        sidenoteContent.classList.remove('is-swapping');
      }, 70);
    }
  }

  function hideMatuschakPreview() {
    clearTimeout(mpIntentTimer);
    if (!matuschakPreview) return;
    matuschakPreview.dataset.open = 'false';
    clearTimeout(mpCooldownTimer);
    mpCooldownTimer = window.setTimeout(() => {
      mpIsWarm = false;
    }, 280);
  }

  function openMatuschakPreviewFor(pill) {
    if (!matuschakPreview || !pill || !navVisible) return;
    const id = pill.dataset.nav;
    const note = MATUSCHAK_NOTES[id];
    if (!note) return;

    const apply = (instant) => {
      const r = pill.getBoundingClientRect();
      const centerX = clamp(r.left + r.width * 0.5, 160, vw - 160);
      const topY = r.bottom + 10;

      const secEl = document.getElementById('mp-sec');
      const titleEl = document.getElementById('mp-title');
      const bodyEl = document.getElementById('mp-body');
      if (secEl) secEl.textContent = note.sec;
      if (titleEl) titleEl.textContent = note.title;
      if (bodyEl) bodyEl.textContent = note.preview;

      matuschakPreview.style.setProperty('--mp-ink', note.ink);
      matuschakPreview.style.left = `${Math.round(centerX)}px`;
      matuschakPreview.style.top = `${Math.round(topY)}px`;

      if (instant) {
        matuschakPreview.dataset.instant = 'true';
        matuschakPreview.dataset.open = 'true';
        void matuschakPreview.offsetWidth;
        requestAnimationFrame(() => {
          matuschakPreview.dataset.instant = 'false';
        });
      } else {
        matuschakPreview.dataset.instant = 'false';
        matuschakPreview.dataset.open = 'true';
      }
      mpIsWarm = true;
    };

    clearTimeout(mpIntentTimer);
    clearTimeout(mpCooldownTimer);
    if (mpIsWarm) apply(true);
    else mpIntentTimer = window.setTimeout(() => apply(false), 100);
  }

  function renderMatuschakDeck() {
    if (!matuschakDeck) return;
    const show =
      navVisible &&
      NAV_STYLES[activeStyleIdx].id === 'matuschak' &&
      stackedNoteIds.length > 0;
    matuschakDeck.hidden = !show;
    if (!show) return;

    matuschakDeck.innerHTML = '';
    for (const id of stackedNoteIds) {
      const note = MATUSCHAK_NOTES[id];
      if (!note) continue;

      const card = document.createElement('article');
      card.className = 'matuschak-note';
      card.style.setProperty('--note-ink', note.ink);

      const top = document.createElement('div');
      top.className = 'matuschak-note-top';

      const eye = document.createElement('span');
      eye.className = 'matuschak-note-eyebrow';
      eye.textContent = `${note.sec} · Nota abierta`;

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'matuschak-note-close';
      closeBtn.setAttribute('aria-label', `Cerrar nota ${note.title}`);
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', () => {
        const idx = stackedNoteIds.indexOf(id);
        if (idx !== -1) stackedNoteIds.splice(idx, 1);
        renderMatuschakDeck();
      });
      top.append(eye, closeBtn);

      const h3 = document.createElement('h3');
      h3.textContent = note.title;
      const p = document.createElement('p');
      p.textContent = note.body;

      const linkBtn = document.createElement('button');
      linkBtn.type = 'button';
      linkBtn.className = 'matuschak-note-link';
      linkBtn.textContent = note.nextLabel;
      linkBtn.addEventListener('click', () => {
        stackMatuschakNote(note.nextId);
        setActiveNav(note.nextId, false);
      });

      card.append(top, h3, p, linkBtn);
      matuschakDeck.appendChild(card);
    }
  }

  function stackMatuschakNote(id) {
    if (!MATUSCHAK_NOTES[id]) return;
    const existing = stackedNoteIds.indexOf(id);
    if (existing !== -1) {
      stackedNoteIds.splice(existing, 1);
      renderMatuschakDeck();
      return;
    }
    if (stackedNoteIds.length >= 3) stackedNoteIds.shift();
    stackedNoteIds.push(id);
    renderMatuschakDeck();
  }

  /* ==========================================================================
     05 · FRASE TELESCÓPICA (Telescopic Text / Matuschak — prosa desplegable)
     ========================================================================== */
  const teleOpenSet = new Set();
  let teleMailCopied = false;

  const TELE_TREE = [
    'Un ',
    {
      id: 'taller',
      label: 'taller',
      ink: '#ff2a85',
      children: [
        'taller independiente de diseño e ingeniería — nacido para devolverle ',
        {
          id: 'calma',
          label: 'calma de imprenta',
          ink: '#ff2a85',
          children: [
            'calma de imprenta sobre papel blanco, sin cajas ruidosas ni fricción artificial',
          ],
        },
        ' al software cotidiano —',
      ],
    },
    ' de ',
    {
      id: 'objetos',
      label: 'objetos vivos',
      ink: '#ffc400',
      children: [
        'objetos vivos — como nuestro ',
        {
          id: 'motor',
          label: 'motor halftone WebGL2',
          ink: '#ffc400',
          children: [
            'motor halftone WebGL2 con 25 coreografías modulares y cruces ópticos de Karel Martens',
          ],
        },
        ' y cuadernos de lectura enfocada —',
      ],
    },
    ' que diseña ',
    {
      id: 'herramientas',
      label: 'herramientas',
      ink: '#00c264',
      children: [
        'herramientas a medida — ',
        {
          id: 'sistemas',
          label: 'identidades y sistemas UI',
          ink: '#00c264',
          children: [
            'identidades interactivas y sistemas UI llevados del boceto tipográfico directo a producción',
          ],
        },
        ' con física táctil —',
      ],
    },
    ' a ',
    {
      id: 'manos',
      label: 'cuatro manos',
      ink: '#0099ff',
      children: [
        'cuatro manos contigo: escríbenos a ',
        {
          id: 'correo',
          label: 'hola@tecte.example',
          ink: '#0099ff',
          isCopyAction: true,
        },
      ],
    },
    '.',
  ];

  function renderTeleNodes(nodes, container) {
    for (const node of nodes) {
      if (typeof node === 'string') {
        container.appendChild(document.createTextNode(node));
        continue;
      }

      if (node.isCopyAction) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tele-trigger';
        btn.style.setProperty('--tele-ink', node.ink);
        btn.textContent = teleMailCopied
          ? 'hola@tecte.example ✓ copiado'
          : node.label;
        btn.addEventListener('click', () => {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText('hola@tecte.example').catch(() => {});
          }
          teleMailCopied = true;
          renderTelescopicProse();
          window.setTimeout(() => {
            teleMailCopied = false;
            renderTelescopicProse();
          }, 1600);
        });
        container.appendChild(btn);
        continue;
      }

      if (!teleOpenSet.has(node.id)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tele-trigger';
        btn.style.setProperty('--tele-ink', node.ink);
        btn.textContent = node.label;
        btn.addEventListener('click', () => {
          teleOpenSet.add(node.id);
          renderTelescopicProse();
        });
        container.appendChild(btn);
      } else {
        const span = document.createElement('span');
        span.className = 'tele-expansion';
        renderTeleNodes(node.children, span);

        const foldBtn = document.createElement('button');
        foldBtn.type = 'button';
        foldBtn.className = 'tele-fold-back';
        foldBtn.title = 'Plegar este fragmento';
        foldBtn.textContent = '‹×›';
        foldBtn.addEventListener('click', () => {
          teleOpenSet.delete(node.id);
          renderTelescopicProse();
        });
        span.appendChild(foldBtn);
        container.appendChild(span);
      }
    }
  }

  function renderTelescopicProse() {
    if (!telescopicProse) return;
    telescopicProse.innerHTML = '';
    renderTeleNodes(TELE_TREE, telescopicProse);
    if (telescopicReset) {
      telescopicReset.hidden = teleOpenSet.size === 0;
    }
  }

  if (telescopicReset) {
    telescopicReset.addEventListener('click', () => {
      teleOpenSet.clear();
      renderTelescopicProse();
    });
  }
  renderTelescopicProse();

  /* ==========================================================================
     06 · SINTONIZADOR VERNIER (rauno.me + dial de frecuencia 1922)
     ========================================================================== */
  const VERNIER_TICK_COUNT = 61;
  const vernierTickEls = [];
  const vernierStationBtns = [];
  let vernierTargetU = 0;
  let vernierCurrentU = 0;
  let vernierVelU = 0;
  let vernierDragging = false;
  let vernierActiveIdx = 0;
  let vernierTuneTimer = 0;

  function initVernier() {
    if (!vernierTicksEl || !vernierStationsEl) return;
    vernierTicksEl.innerHTML = '';
    for (let i = 0; i < VERNIER_TICK_COUNT; i++) {
      const t = document.createElement('span');
      const isMajor = i % 20 === 0;
      t.className = 'vernier-tick' + (isMajor ? ' is-major' : '');
      vernierTicksEl.appendChild(t);
      vernierTickEls.push(t);
    }

    vernierStationsEl.innerHTML = '';
    SECTION_KEYS.forEach((key, idx) => {
      const note = MATUSCHAK_NOTES[key];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'vernier-station' + (idx === 0 ? ' is-tuned' : '');
      btn.innerHTML = `<small>${note.freq.toFixed(1)}</small>${note.short}`;
      btn.addEventListener('click', () => {
        vernierTargetU = idx / 3;
        selectVernierStation(idx);
      });
      vernierStationsEl.appendChild(btn);
      vernierStationBtns.push(btn);
    });
    selectVernierStation(0, true);
  }

  function selectVernierStation(idx, immediate = false) {
    const clamped = clamp(idx, 0, 3);
    if (clamped === vernierActiveIdx && !immediate) return;
    vernierActiveIdx = clamped;
    vernierStationBtns.forEach((b, i) =>
      b.classList.toggle('is-tuned', i === clamped)
    );

    const key = SECTION_KEYS[clamped];
    const note = MATUSCHAK_NOTES[key];
    const apply = () => {
      const freqEl = document.getElementById('vernier-freq');
      const titleEl = document.getElementById('vernier-title');
      const bodyEl = document.getElementById('vernier-body');
      if (freqEl) {
        freqEl.textContent = `${note.freq.toFixed(1)} MHz · ${note.sec}`;
        freqEl.style.color = note.ink;
      }
      if (vernierNeedle) {
        vernierNeedle.style.background = note.ink;
      }
      if (titleEl) titleEl.textContent = note.title;
      if (bodyEl) bodyEl.textContent = note.body;
    };

    if (immediate || !vernierReadout) {
      apply();
    } else {
      clearTimeout(vernierTuneTimer);
      vernierReadout.classList.add('is-tuning');
      vernierTuneTimer = window.setTimeout(() => {
        apply();
        vernierReadout.classList.remove('is-tuning');
      }, 65);
    }
  }

  function scrubVernierFromClientX(clientX) {
    if (!vernierRuler) return;
    const r = vernierRuler.getBoundingClientRect();
    if (r.width <= 0) return;
    vernierTargetU = clamp((clientX - r.left) / r.width, 0, 1);
    const nearestIdx = Math.round(vernierTargetU * 3);
    selectVernierStation(nearestIdx);
  }

  if (vernierRuler) {
    vernierRuler.addEventListener('pointerdown', (e) => {
      vernierDragging = true;
      vernierRuler.setPointerCapture(e.pointerId);
      scrubVernierFromClientX(e.clientX);
    });
    vernierRuler.addEventListener('pointermove', (e) => {
      if (vernierDragging || e.pointerType === 'mouse') {
        scrubVernierFromClientX(e.clientX);
      }
    });
    const snapVernier = () => {
      vernierDragging = false;
      vernierTargetU = vernierActiveIdx / 3;
    };
    vernierRuler.addEventListener('pointerup', snapVernier);
    vernierRuler.addEventListener('pointerleave', () => {
      if (!vernierDragging) snapVernier();
    });
  }

  function stepVernierPhysics(dt) {
    if (NAV_STYLES[activeStyleIdx].id !== 'vernier' || !navVisible) return;
    const force = (vernierTargetU - vernierCurrentU) * 240 - vernierVelU * 22;
    vernierVelU += force * dt;
    vernierCurrentU += vernierVelU * dt;

    if (vernierRuler && vernierNeedle) {
      const w = Math.max(1, vernierRuler.offsetWidth - 4);
      const x = 2 + vernierCurrentU * w;
      vernierNeedle.style.setProperty('--needle-x', `${x.toFixed(1)}px`);
    }

    const liveMhz = 88.4 + vernierCurrentU * (107.6 - 88.4);
    const freqEl = document.getElementById('vernier-freq');
    const note = MATUSCHAK_NOTES[SECTION_KEYS[vernierActiveIdx]];
    if (freqEl && note) {
      freqEl.textContent = `${liveMhz.toFixed(1)} MHz · ${note.sec}`;
    }

    for (let i = 0; i < vernierTickEls.length; i++) {
      const tickU = i / (VERNIER_TICK_COUNT - 1);
      const d = Math.abs(tickU - vernierCurrentU);
      const g = d < 0.14 ? Math.exp(-(d * d) / (2 * 0.042 * 0.042)) : 0;
      vernierTickEls[i].style.transform =
        g > 0.01 ? `scaleY(${(1 + g * 0.95).toFixed(3)})` : '';
    }
  }
  initVernier();

  /* ==========================================================================
     07 · LOMOS EN EL CANTO (Matuschak Spines al borde derecho del papel)
     ========================================================================== */
  let pulledSpineId = '';
  const spineBtns = [];

  function initSpines() {
    if (!spinesRail) return;
    spinesRail.innerHTML = '';
    for (const key of SECTION_KEYS) {
      const note = MATUSCHAK_NOTES[key];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'book-spine';
      btn.dataset.spine = key;
      btn.style.setProperty('--spine-ink', note.ink);
      btn.innerHTML = `<span>${note.sec}</span>${note.short}`;
      btn.addEventListener('click', () => {
        toggleSpineSheet(pulledSpineId === key ? '' : key);
      });
      spinesRail.appendChild(btn);
      spineBtns.push(btn);
    }
    if (spineSheetClose) {
      spineSheetClose.addEventListener('click', () => toggleSpineSheet(''));
    }
  }

  function toggleSpineSheet(key) {
    pulledSpineId = key;
    for (const b of spineBtns) {
      b.classList.toggle('is-pulled', b.dataset.spine === key);
    }
    if (!spineSheet) return;
    if (!key || !MATUSCHAK_NOTES[key]) {
      spineSheet.dataset.open = 'false';
      return;
    }
    const note = MATUSCHAK_NOTES[key];
    spineSheet.style.setProperty('--sheet-ink', note.ink);
    const codeEl = document.getElementById('spine-sheet-code');
    const titleEl = document.getElementById('spine-sheet-title');
    const bodyEl = document.getElementById('spine-sheet-body');
    if (codeEl) codeEl.textContent = note.sec;
    if (titleEl) titleEl.textContent = note.title;
    if (bodyEl) bodyEl.textContent = note.body;
    spineSheet.dataset.open = 'true';
  }
  initSpines();

  /* ==========================================================================
     08 · RED DE HILOS TENSADOS (Grafo espacial + cuerdas de seda SVG)
     ========================================================================== */
  const THREAD_COORDS = [
    { key: 'acerca', fx: 0.23, fy: 0.36 },
    { key: 'proyectos', fx: 0.77, fy: 0.34 },
    { key: 'servicios', fx: 0.27, fy: 0.69 },
    { key: 'contacto', fx: 0.73, fy: 0.71 },
  ];
  const THREAD_EDGES = [
    { from: 'hub', to: 0 },
    { from: 'hub', to: 1 },
    { from: 'hub', to: 2 },
    { from: 'hub', to: 3 },
    { from: 0, to: 2 },
    { from: 1, to: 3 },
  ];
  const threadPaths = [];
  const threadNodeEls = [];
  let openThreadKey = 'acerca';

  function initThreads() {
    if (!threadsSvg || !threadsNodesEl) return;
    threadsSvg.innerHTML = '';
    for (let i = 0; i < THREAD_EDGES.length; i++) {
      const path = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'path'
      );
      path.setAttribute('class', 'thread-line');
      threadsSvg.appendChild(path);
      threadPaths.push({ el: path, bendX: 0, bendY: 0 });
    }

    threadsNodesEl.innerHTML = '';
    THREAD_COORDS.forEach((coord) => {
      const note = MATUSCHAK_NOTES[coord.key];
      const wrap = document.createElement('div');
      wrap.className =
        'thread-node' + (coord.key === openThreadKey ? ' is-open' : '');
      wrap.dataset.tkey = coord.key;
      wrap.style.setProperty('--node-ink', note.ink);

      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'thread-pin';
      pin.innerHTML = `<span class="thread-pin-dot"></span>${note.short}`;
      pin.addEventListener('click', () => {
        openThreadKey = openThreadKey === coord.key ? '' : coord.key;
        syncThreadNodesState();
      });
      pin.addEventListener('pointerenter', () => {
        openThreadKey = coord.key;
        syncThreadNodesState();
      });

      const gloss = document.createElement('div');
      gloss.className = 'thread-gloss';
      gloss.textContent = note.preview;

      wrap.append(pin, gloss);
      threadsNodesEl.appendChild(wrap);
      threadNodeEls.push(wrap);
    });
  }

  function syncThreadNodesState() {
    threadNodeEls.forEach((el) => {
      el.classList.toggle('is-open', el.dataset.tkey === openThreadKey);
    });
    const activeIdx = THREAD_COORDS.findIndex((c) => c.key === openThreadKey);
    threadPaths.forEach((tp, idx) => {
      const edge = THREAD_EDGES[idx];
      const lit =
        activeIdx !== -1 && (edge.from === activeIdx || edge.to === activeIdx);
      tp.el.classList.toggle('is-lit', lit);
    });
  }

  function stepThreadsGeometry(dt) {
    if (NAV_STYLES[activeStyleIdx].id !== 'threads' || !navVisible) return;
    if (threadsSvg) {
      threadsSvg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    }

    const hubX = navRect.left + navRect.width * 0.5;
    const hubY = navRect.top + navRect.height * 0.82;

    const pts = THREAD_COORDS.map((c, idx) => {
      const x = c.fx * vw;
      const y = Math.max(hubY + 55, c.fy * vh);
      if (threadNodeEls[idx]) {
        threadNodeEls[idx].style.left = `${x.toFixed(1)}px`;
        threadNodeEls[idx].style.top = `${y.toFixed(1)}px`;
      }
      return { x, y };
    });

    const alpha = 1 - Math.exp(-dt * 12);
    THREAD_EDGES.forEach((edge, idx) => {
      const a = edge.from === 'hub' ? { x: hubX, y: hubY } : pts[edge.from];
      const b = pts[edge.to];
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5 + 22;

      const distToPtr = Math.hypot(pointerX - midX, pointerY - midY);
      const pull = distToPtr < 170 ? (1 - distToPtr / 170) * 0.42 : 0;
      const targetBendX = (pointerX - midX) * pull;
      const targetBendY = (pointerY - midY) * pull;

      const tp = threadPaths[idx];
      tp.bendX += (targetBendX - tp.bendX) * alpha;
      tp.bendY += (targetBendY - tp.bendY) * alpha;

      const cx = midX + tp.bendX;
      const cy = midY + tp.bendY;
      tp.el.setAttribute(
        'd',
        `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
      );
    });
  }
  initThreads();
  syncThreadNodesState();

  /* ==========================================================================
     09 · FICHAS EN MESA BLANCA (Arrastre físico con inercia sobre escritorio)
     ========================================================================== */
  const slipsState = [];
  let slipZCounter = 2;

  function initSlips() {
    if (!slipsDesk) return;
    slipsDesk.innerHTML = '';
    const seeds = [
      { key: 'acerca', fx: 0.17, fy: 0.32, rot: -2.1, open: true },
      { key: 'proyectos', fx: 0.63, fy: 0.3, rot: 1.6, open: false },
      { key: 'servicios', fx: 0.24, fy: 0.62, rot: 1.3, open: false },
      { key: 'contacto', fx: 0.59, fy: 0.61, rot: -1.5, open: false },
    ];

    seeds.forEach((s) => {
      const note = MATUSCHAK_NOTES[s.key];
      const card = document.createElement('article');
      card.className = 'paper-slip' + (s.open ? ' is-expanded' : '');
      card.style.setProperty('--slip-ink', note.ink);
      card.innerHTML = `
        <div class="paper-slip-head">
          <span class="paper-slip-title">
            <span class="paper-slip-hole"></span>
            ${note.short}
          </span>
          <span class="paper-slip-code">${note.sec}</span>
        </div>
        <p class="paper-slip-body">${note.body}</p>
      `;

      const st = {
        el: card,
        x: clamp(s.fx * vw, 20, Math.max(40, vw - 280)),
        y: clamp(s.fy * vh, 175, Math.max(200, vh - 160)),
        vx: 0,
        vy: 0,
        rot: s.rot,
        dragging: false,
        startX: 0,
        startY: 0,
        grabOffX: 0,
        grabOffY: 0,
        lastPX: 0,
        lastPY: 0,
        movedDist: 0,
      };

      card.addEventListener('pointerdown', (e) => {
        st.dragging = true;
        st.vx = 0;
        st.vy = 0;
        st.startX = e.clientX;
        st.startY = e.clientY;
        st.grabOffX = e.clientX - st.x;
        st.grabOffY = e.clientY - st.y;
        st.lastPX = e.clientX;
        st.lastPY = e.clientY;
        st.movedDist = 0;
        slipZCounter++;
        card.style.zIndex = String(slipZCounter);
        card.classList.add('is-dragging');
        card.setPointerCapture(e.pointerId);
      });

      card.addEventListener('pointermove', (e) => {
        if (!st.dragging) return;
        const dx = e.clientX - st.lastPX;
        const dy = e.clientY - st.lastPY;
        st.movedDist += Math.hypot(dx, dy);
        st.vx = dx * 42;
        st.vy = dy * 42;
        st.x = e.clientX - st.grabOffX;
        st.y = e.clientY - st.grabOffY;
        st.lastPX = e.clientX;
        st.lastPY = e.clientY;
      });

      const endDrag = () => {
        if (!st.dragging) return;
        st.dragging = false;
        card.classList.remove('is-dragging');
        if (st.movedDist < 6) {
          card.classList.toggle('is-expanded');
          st.vx = 0;
          st.vy = 0;
        }
      };
      card.addEventListener('pointerup', endDrag);
      card.addEventListener('pointercancel', endDrag);

      slipsDesk.appendChild(card);
      slipsState.push(st);
    });
  }

  function stepSlipsPhysics(dt) {
    if (NAV_STYLES[activeStyleIdx].id !== 'slips' || !navVisible) return;
    const friction = Math.pow(0.03, dt);
    for (const st of slipsState) {
      const w = st.el.offsetWidth || 210;
      const h = st.el.offsetHeight || 90;
      const minX = 16;
      const maxX = Math.max(24, vw - w - 16);
      const minY = 158;
      const maxY = Math.max(180, vh - h - 64);

      if (!st.dragging) {
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.vx *= friction;
        st.vy *= friction;

        if (st.x < minX) {
          st.x = minX;
          st.vx = Math.abs(st.vx) * 0.45;
        } else if (st.x > maxX) {
          st.x = maxX;
          st.vx = -Math.abs(st.vx) * 0.45;
        }
        if (st.y < minY) {
          st.y = minY;
          st.vy = Math.abs(st.vy) * 0.45;
        } else if (st.y > maxY) {
          st.y = maxY;
          st.vy = -Math.abs(st.vy) * 0.45;
        }
      }
      st.el.style.transform = `translate3d(${st.x.toFixed(1)}px, ${st.y.toFixed(1)}px, 0) rotate(${st.rot}deg)`;
    }
  }
  initSlips();

  /* ==========================================================================
     03 · Paleta de Comandos ⌘K + Coordinador general de los 9 modos
     ========================================================================== */
  function getCommandItems() {
    const q = ((cmdInput && cmdInput.value) || '').trim().toLowerCase();
    const all = [
      {
        id: 'acerca',
        label: 'Ir a Acerca de',
        hint: '1',
        ink: '#ff2a85',
        run: () => {
          setActiveNav('acerca', true);
          closeCommandPalette();
        },
      },
      {
        id: 'proyectos',
        label: 'Ir a Proyectos',
        hint: '2',
        ink: '#ffc400',
        run: () => {
          setActiveNav('proyectos', true);
          closeCommandPalette();
        },
      },
      {
        id: 'servicios',
        label: 'Ir a Servicios',
        hint: '3',
        ink: '#00c264',
        run: () => {
          setActiveNav('servicios', true);
          closeCommandPalette();
        },
      },
      {
        id: 'contacto',
        label: 'Ir a Contacto',
        hint: '4',
        ink: '#0099ff',
        run: () => {
          setActiveNav('contacto', true);
          closeCommandPalette();
        },
      },
      {
        id: 'copy-mail',
        label: emailCopiedFlag
          ? 'Correo copiado al portapapeles ✓'
          : 'Copiar correo hola@tecte.example',
        hint: '↵',
        ink: '#141518',
        run: () => {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText('hola@tecte.example').catch(() => {});
          }
          emailCopiedFlag = true;
          renderCommandList();
          window.setTimeout(() => {
            emailCopiedFlag = false;
            closeCommandPalette();
          }, 420);
        },
      },
      {
        id: 'open-lab',
        label: 'Abrir Laboratorio de 25 movimientos ↗',
        hint: 'Lab',
        ink: '#8c929c',
        run: () => {
          window.location.href = 'index.html';
        },
      },
    ];
    if (!q) return all;
    return all.filter((it) => it.label.toLowerCase().includes(q));
  }

  function renderCommandList() {
    if (!cmdList) return;
    const items = getCommandItems();
    if (cmdFocusIdx >= items.length)
      cmdFocusIdx = Math.max(0, items.length - 1);
    cmdList.innerHTML = '';

    items.forEach((it, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-row' + (idx === cmdFocusIdx ? ' is-focused' : '');

      const left = document.createElement('span');
      left.className = 'cmd-row-left';
      const dot = document.createElement('span');
      dot.className = 'cmd-row-dot';
      dot.style.background = it.ink;
      const txt = document.createElement('span');
      txt.textContent = it.label;
      left.append(dot, txt);

      const hint = document.createElement('span');
      hint.className = 'cmd-row-hint';
      hint.textContent = it.hint;

      btn.append(left, hint);
      btn.addEventListener('pointerenter', () => {
        cmdFocusIdx = idx;
        const rows = cmdList.querySelectorAll('.cmd-row');
        rows.forEach((r, rIdx) =>
          r.classList.toggle('is-focused', rIdx === idx)
        );
      });
      btn.addEventListener('click', () => it.run());
      cmdList.appendChild(btn);
    });
  }

  function openCommandPalette(viaKeyboard) {
    if (!cmdBackdrop) return;
    scrollToRevealNavIfNeeded();
    cmdOpen = true;
    cmdFocusIdx = 0;
    cmdBackdrop.dataset.viaKbd = viaKeyboard ? 'true' : 'false';
    cmdBackdrop.hidden = false;
    if (cmdInput) {
      cmdInput.value = '';
      renderCommandList();
      requestAnimationFrame(() => cmdInput.focus());
    }
  }

  function closeCommandPalette() {
    if (!cmdBackdrop) return;
    cmdOpen = false;
    cmdBackdrop.hidden = true;
  }

  function setActiveNav(id, viaKeyboard = false) {
    activeNavId = id;
    if (viaKeyboard && stickyNav) {
      stickyNav.dataset.kbdTrigger = 'true';
      requestAnimationFrame(() => {
        stickyNav.dataset.kbdTrigger = 'false';
      });
    }
    for (const link of navLinks) {
      const isTarget = link.dataset.nav === id;
      link.classList.toggle('is-active', isTarget);
      if (
        isTarget &&
        !viaKeyboard &&
        NAV_STYLES[activeStyleIdx].id === 'rauno'
      ) {
        link.classList.add('is-morphing');
        window.setTimeout(() => link.classList.remove('is-morphing'), 140);
      }
    }
    syncSidenoteGloss();
  }

  function syncSpatialStagesVisibility() {
    const modeId = NAV_STYLES[activeStyleIdx].id;
    if (telescopicStage) {
      telescopicStage.hidden = !(navVisible && modeId === 'telescopic');
    }
    if (vernierStage) {
      vernierStage.hidden = !(navVisible && modeId === 'vernier');
    }
    if (spinesStage) {
      spinesStage.hidden = !(navVisible && modeId === 'spines');
    }
    if (threadsStage) {
      threadsStage.hidden = !(navVisible && modeId === 'threads');
    }
    if (slipsStage) {
      slipsStage.hidden = !(navVisible && modeId === 'slips');
    }
    renderMatuschakDeck();
    syncSidenoteGloss();
  }

  function scrollToRevealNavIfNeeded() {
    const y = window.scrollY || window.pageYOffset || 0;
    if (y < pinDistance * 0.92) {
      window.scrollTo({
        top: Math.ceil(pinDistance * 1.04),
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }
  }

  function applyNavStyle(index, autoReveal = false) {
    activeStyleIdx =
      ((index % NAV_STYLES.length) + NAV_STYLES.length) % NAV_STYLES.length;
    const item = NAV_STYLES[activeStyleIdx];
    if (stickyNav) stickyNav.dataset.navStyle = item.id;
    if (navCodeEl) navCodeEl.textContent = item.code;
    if (navTitleEl) navTitleEl.textContent = item.title;

    if (navDrawer) {
      const opts = navDrawer.querySelectorAll('[data-style-idx]');
      for (const opt of opts) {
        opt.classList.toggle(
          'is-selected',
          Number(opt.dataset.styleIdx) === activeStyleIdx
        );
      }
    }

    hideRaunoGhost();
    hideMatuschakPreview();
    closeCommandPalette();
    sidenotePinnedId = item.id === 'sidenote' ? activeNavId : '';
    if (item.id === 'spines' && !pulledSpineId) {
      toggleSpineSheet('acerca');
    }
    syncSpatialStagesVisibility();

    requestAnimationFrame(() => {
      measureBrandSlotOnly();
    });

    if (autoReveal) scrollToRevealNavIfNeeded();
  }

  function measureBrandSlotOnly() {
    if (brandSlot) {
      const r = brandSlot.getBoundingClientRect();
      if (r.width > 20 && r.height > 10) {
        navRect = {
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
        };
      }
    }
  }

  function buildNavLabDrawer() {
    if (!navDrawer) return;
    navDrawer.innerHTML = '';
    const heading = document.createElement('div');
    heading.className = 'nav-lab-heading';
    heading.textContent = '01–04 Ganadores · 05–09 No lineales ([ ])';
    navDrawer.appendChild(heading);

    NAV_STYLES.forEach((st, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'nav-lab-option' + (idx === activeStyleIdx ? ' is-selected' : '');
      btn.dataset.styleIdx = String(idx);

      const code = document.createElement('span');
      code.className = 'nav-lab-opt-code';
      code.textContent = st.code;
      const name = document.createElement('span');
      name.className = 'nav-lab-opt-name';
      name.textContent = st.title;
      const ref = document.createElement('span');
      ref.className = 'nav-lab-opt-ref';
      ref.textContent = st.ref;

      btn.append(code, name, ref);
      btn.addEventListener('click', () => {
        applyNavStyle(idx, true);
        setDrawerOpen(false);
      });
      navDrawer.appendChild(btn);
    });
  }

  function setDrawerOpen(open) {
    if (!navDrawer || !navToggleBtn) return;
    navDrawer.hidden = !open;
    navToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  buildNavLabDrawer();

  if (navJumpBtn) {
    navJumpBtn.addEventListener('click', () => scrollToRevealNavIfNeeded());
  }
  if (navPrevBtn) {
    navPrevBtn.addEventListener('click', () =>
      applyNavStyle(activeStyleIdx - 1, true)
    );
  }
  if (navNextBtn) {
    navNextBtn.addEventListener('click', () =>
      applyNavStyle(activeStyleIdx + 1, true)
    );
  }
  if (navToggleBtn) {
    navToggleBtn.addEventListener('click', () => {
      const isOpen = navToggleBtn.getAttribute('aria-expanded') === 'true';
      setDrawerOpen(!isOpen);
    });
  }
  if (cmdTrigger) {
    cmdTrigger.addEventListener('click', () => openCommandPalette(false));
  }
  if (cmdBackdrop) {
    cmdBackdrop.addEventListener('pointerdown', (e) => {
      if (e.target === cmdBackdrop) closeCommandPalette();
    });
  }
  if (cmdInput) {
    cmdInput.addEventListener('input', () => {
      cmdFocusIdx = 0;
      renderCommandList();
    });
  }

  window.addEventListener(
    'pointermove',
    (e) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
    },
    { passive: true }
  );

  document.addEventListener('pointerdown', (e) => {
    const lab = document.getElementById('nav-lab');
    if (lab && !lab.contains(e.target)) {
      setDrawerOpen(false);
    }
  });

  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (cmdOpen) closeCommandPalette();
      else openCommandPalette(true);
      return;
    }

    if (cmdOpen) {
      const items = getCommandItems();
      if (e.key === 'Escape') {
        e.preventDefault();
        closeCommandPalette();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        cmdFocusIdx = items.length ? (cmdFocusIdx + 1) % items.length : 0;
        renderCommandList();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        cmdFocusIdx = items.length
          ? (cmdFocusIdx - 1 + items.length) % items.length
          : 0;
        renderCommandList();
      } else if (e.key === 'Enter' && items[cmdFocusIdx]) {
        e.preventDefault();
        items[cmdFocusIdx].run();
      }
      return;
    }

    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === '/' && NAV_STYLES[activeStyleIdx].id === 'command') {
      e.preventDefault();
      openCommandPalette(true);
      return;
    }

    if (e.key === '[') {
      applyNavStyle(activeStyleIdx - 1, true);
    } else if (e.key === ']') {
      applyNavStyle(activeStyleIdx + 1, true);
    } else if (
      e.key >= '1' &&
      e.key <= '4' &&
      navVisible &&
      NAV_STYLES[activeStyleIdx].id === 'command'
    ) {
      const targetPill = navLinks[Number(e.key) - 1];
      if (targetPill) setActiveNav(targetPill.dataset.nav, true);
    } else if (e.key === 'Escape') {
      setDrawerOpen(false);
      hideMatuschakPreview();
      toggleSpineSheet('');
      sidenotePinnedId = '';
      syncSidenoteGloss();
    }
  });

  for (const pill of navLinks) {
    pill.addEventListener('pointerenter', () => {
      hoveredNavPill = pill;
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (modeId === 'rauno') {
        showRaunoGhostOn(pill);
      } else if (modeId === 'matuschak') {
        openMatuschakPreviewFor(pill);
      } else if (modeId === 'sidenote') {
        syncSidenoteGloss();
      }
    });

    pill.addEventListener('pointerleave', () => {
      if (hoveredNavPill === pill) hoveredNavPill = null;
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (modeId === 'matuschak') {
        hideMatuschakPreview();
      } else if (modeId === 'sidenote') {
        syncSidenoteGloss();
      }
    });

    pill.addEventListener('click', (e) => {
      e.preventDefault();
      const id = pill.dataset.nav;
      setActiveNav(id, false);
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (modeId === 'matuschak') {
        hideMatuschakPreview();
        stackMatuschakNote(id);
      } else if (modeId === 'sidenote') {
        sidenotePinnedId = sidenotePinnedId === id ? '' : id;
        syncSidenoteGloss();
      }
    });
  }

  if (navInner) {
    navInner.addEventListener('pointerleave', () => {
      hoveredNavPill = null;
      hideRaunoGhost();
      hideMatuschakPreview();
      syncSidenoteGloss();
    });
  }

  if (brandSlot) {
    brandSlot.addEventListener('pointerenter', () => {
      hoveredNavPill = null;
      hideRaunoGhost();
      hideMatuschakPreview();
      syncSidenoteGloss();
    });
  }

  function measureLayout() {
    vw = Math.max(1, window.innerWidth);
    vh = Math.max(1, window.innerHeight);
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    renderer.resizeViewport(vw, vh, dpr);
    pinDistance = Math.max(
      vh * 0.8,
      (heroTrack.offsetHeight || vh * 2.45) - vh
    );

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
    syncSidenoteGloss();
    syncScrollTarget();
  }

  function syncScrollTarget() {
    const y = window.scrollY || window.pageYOffset || 0;
    targetScrollT = clamp(y / (pinDistance * 0.86), 0, 1);
  }

  function renderAtScroll(t, scrollT) {
    const zoomRaw = clamp((scrollT - 0.28) / 0.6, 0, 1);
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

    const cellCss = cellCssHero * Math.pow(cellCssNav / cellCssHero, camU);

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
      choreographer.stepViralMolnar(dt);
      const alpha = 1.0 - Math.exp(-dt * 11.5);
      smoothScrollT += (targetScrollT - smoothScrollT) * alpha;
      if (y >= pinDistance) {
        smoothScrollT = 1.0;
      } else if (Math.abs(targetScrollT - smoothScrollT) < 0.0004) {
        smoothScrollT = targetScrollT;
      }
    } else {
      smoothScrollT = targetScrollT;
    }

    stepVernierPhysics(dt);
    stepThreadsGeometry(dt);
    stepSlipsPhysics(dt);

    const shouldShowNav = smoothScrollT > 0.86;
    if (shouldShowNav !== navVisible) {
      navVisible = shouldShowNav;
      if (stickyNav) {
        stickyNav.dataset.visible = navVisible ? 'true' : 'false';
      }
      if (navJumpBtn) {
        navJumpBtn.dataset.atNav = navVisible ? 'true' : 'false';
      }
      if (!navVisible) {
        hideRaunoGhost();
        hideMatuschakPreview();
        closeCommandPalette();
      }
      syncSpatialStagesVisibility();
    }

    renderAtScroll(time, smoothScrollT);
    rafId = requestAnimationFrame(tick);
  }

  window.addEventListener('scroll', syncScrollTarget, { passive: true });
  window.addEventListener('resize', measureLayout, { passive: true });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      measureBrandSlotOnly();
      syncSidenoteGloss();
    });
  }

  applyNavStyle(activeStyleIdx, false);
  measureLayout();
  smoothScrollT = targetScrollT;
  renderAtScroll(time, smoothScrollT);
  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
  });
}
