import { WordChoreographer } from './choreography.js';
import { compileCursiveWordDots } from './glyphs.js';
import { mode21JacquardLoom } from './modes/mechanical.js?v=14';
import { clamp, easeInOutCubic, hash01, smoothstep } from './modes/utils.js';
import { sampleInks } from './palettes.js';
import { PosterRenderer } from './renderer.js';

const LETTER_STAGGER = [0.0, 0.085, 0.155, 0.215, 0.265];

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
   Catálogo: 01–07 Finalistas + 08–12 Ronda 3 (Tinta sobria: el color vive en Tecté)
   ============================================================================ */
const NAV_STYLES = [
  {
    id: 'rauno',
    code: '01',
    title: 'Cursor Fantasma',
    ref: 'rauno.me · finalista',
  },
  {
    id: 'matuschak',
    code: '02',
    title: 'Notas Apiladas',
    ref: 'andymatuschak.org · finalista',
  },
  {
    id: 'command',
    code: '03',
    title: 'Atajos & Comando ⌘K',
    ref: 'rauno.me / Raycast · finalista',
  },
  {
    id: 'sidenote',
    code: '04',
    title: 'Glosa & Hilo',
    ref: 'Matuschak / Tufte · finalista',
  },
  {
    id: 'telescopic',
    code: '05',
    title: 'Frase Telescópica ★',
    ref: 'Finalista R1 · prosa plegable en grafito',
  },
  {
    id: 'borges',
    code: '06',
    title: 'Senderos que se Bifurcan ★',
    ref: 'Finalista R2 · diálogo ramificado',
  },
  {
    id: 'proof',
    code: '07',
    title: 'Prueba de Erratas ‸ ★',
    ref: 'Finalista R2 · una sola tinta carmín de corrector',
  },
  {
    id: 'density',
    code: '08',
    title: 'Regulador de Densidad',
    ref: 'R3 · de 4 palabras a carta completa',
  },
  {
    id: 'zettel',
    code: '09',
    title: 'Fichero Zettelkasten',
    ref: 'R3 · Niklas Luhmann [1 → 1a → 1a1]',
  },
  {
    id: 'pencil',
    code: '10',
    title: 'Margen de Lápiz',
    ref: 'R3 · un párrafo continuo + glosa en grafito',
  },
  {
    id: 'script',
    code: '11',
    title: 'Libreto a Dos Voces',
    ref: 'R3 · guion tipográfico LECTOR / TECTÉ',
  },
  {
    id: 'footnotes',
    code: '12',
    title: 'Aparato Crítico',
    ref: 'R3 · una oración + notas al pie desplegables',
  },
];

const MATUSCHAK_NOTES = {
  acerca: {
    num: '1.',
    sec: '§ 01',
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
    sec: '§ 02',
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
    sec: '§ 03',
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
    sec: '§ 04',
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
const borgesStage = hasDOM ? document.getElementById('borges-stage') : null;
const borgesThread = hasDOM ? document.getElementById('borges-thread') : null;
const borgesForks = hasDOM ? document.getElementById('borges-forks') : null;
const proofStage = hasDOM ? document.getElementById('proof-stage') : null;
const proofManuscript = hasDOM
  ? document.getElementById('proof-manuscript')
  : null;
const proofMargin = hasDOM ? document.getElementById('proof-margin') : null;
const densityStage = hasDOM ? document.getElementById('density-stage') : null;
const densityScale = hasDOM ? document.getElementById('density-scale') : null;
const densityBody = hasDOM ? document.getElementById('density-body') : null;
const zettelStage = hasDOM ? document.getElementById('zettel-stage') : null;
const zettelTrail = hasDOM ? document.getElementById('zettel-trail') : null;
const zettelCard = hasDOM ? document.getElementById('zettel-card') : null;
const pencilStage = hasDOM ? document.getElementById('pencil-stage') : null;
const pencilText = hasDOM ? document.getElementById('pencil-text') : null;
const pencilNote = hasDOM ? document.getElementById('pencil-note') : null;
const scriptStage = hasDOM ? document.getElementById('script-stage') : null;
const scriptLines = hasDOM ? document.getElementById('script-lines') : null;
const scriptPrompt = hasDOM ? document.getElementById('script-prompt') : null;
const footnotesStage = hasDOM
  ? document.getElementById('footnotes-stage')
  : null;
const footnotesStem = hasDOM ? document.getElementById('footnotes-stem') : null;
const footnotesApparatus = hasDOM
  ? document.getElementById('footnotes-apparatus')
  : null;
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

  // Arranca en el primer contendiente de la Ronda 3 (08 · Regulador de Densidad, índice 7)
  let activeStyleIdx = 7;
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
     01..04 · Finalistas en barra superior (sobriedad grafito)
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

      const top = document.createElement('div');
      top.className = 'matuschak-note-top';
      const eye = document.createElement('span');
      eye.className = 'matuschak-note-eyebrow';
      eye.textContent = `${note.sec} · Nota`;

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
     05 · FINALISTA R1: FRASE TELESCÓPICA (monocromo grafito)
     ========================================================================== */
  const teleOpenSet = new Set();
  let teleMailCopied = false;

  const TELE_TREE = [
    'Un ',
    {
      id: 'taller',
      label: 'taller',
      children: [
        'taller independiente de diseño e ingeniería — nacido para devolverle ',
        {
          id: 'calma',
          label: 'calma de imprenta',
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
      children: [
        'objetos vivos — como nuestro ',
        {
          id: 'motor',
          label: 'motor halftone WebGL2',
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
      children: [
        'herramientas a medida — ',
        {
          id: 'sistemas',
          label: 'identidades y sistemas UI',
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
      children: [
        'cuatro manos contigo: escríbenos a ',
        {
          id: 'correo',
          label: 'hola@tecte.example',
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
    if (telescopicReset) telescopicReset.hidden = teleOpenSet.size === 0;
  }

  if (telescopicReset) {
    telescopicReset.addEventListener('click', () => {
      teleOpenSet.clear();
      renderTelescopicProse();
    });
  }
  renderTelescopicProse();

  /* ==========================================================================
     06 · FINALISTA R2: SENDEROS QUE SE BIFURCAN (monocromo tipográfico)
     ========================================================================== */
  const BORGES_GRAPH = {
    root: {
      opening: 'Estás frente al papel en blanco de Tecté.',
      forks: [
        { label: '¿Quiénes están detrás de este taller?', next: 'quienes' },
        { label: '¿Qué objetos han construido hasta ahora?', next: 'obras' },
        {
          label: 'Quiero proponerles un proyecto a cuatro manos.',
          next: 'escribir',
        },
      ],
    },
    quienes: {
      reply:
        'Somos un estudio de diseño e ingeniería obsesionado con que el software conserve la serenidad táctil del papel impreso y la sonrisa de Bruno Munari.',
      forks: [
        { label: '¿Y cómo trabajan con otros equipos?', next: 'oficio' },
        { label: 'Enséñame los objetos que han hecho.', next: 'obras' },
      ],
    },
    obras: {
      reply:
        'Construimos un motor WebGL2 de semitono en tiempo real con 25 estudios coreográficos, además de herramientas ligeras para leer y aprender idiomas sin distracciones.',
      forks: [
        { label: 'Abrir el Laboratorio de 25 movimientos ↗', action: 'lab' },
        { label: '¿Hacen sistemas a medida para clientes?', next: 'oficio' },
      ],
    },
    oficio: {
      reply:
        'Sí: tomamos encargos selectos de dirección creativa, identidades vivas en WebGL/CSS y diseño de producto llevado hasta el último detalle en código.',
      forks: [
        { label: 'Escribámosles una nota entonces.', next: 'escribir' },
        { label: 'Volver al inicio de la conversación ↺', action: 'reset' },
      ],
    },
    escribir: {
      reply:
        'Nuestra puerta está en hola@tecte.example — leemos y respondemos personalmente en menos de 48 horas.',
      forks: [
        { label: 'Copiar hola@tecte.example al portapapeles', action: 'copy' },
        { label: 'Empezar por otro sendero ↺', action: 'reset' },
      ],
    },
  };

  let borgesHistory = [];
  let borgesCurrentNode = 'root';
  let borgesCopied = false;

  function renderBorges() {
    if (!borgesThread || !borgesForks) return;
    borgesThread.innerHTML = '';

    const intro = document.createElement('p');
    intro.textContent = BORGES_GRAPH.root.opening;
    borgesThread.appendChild(intro);

    borgesHistory.forEach((step, idx) => {
      const p = document.createElement('p');
      p.className = 'borges-step';

      const chosenBtn = document.createElement('button');
      chosenBtn.type = 'button';
      chosenBtn.className = 'borges-chosen';
      chosenBtn.title = 'Volver a bifurcar desde aquí';
      chosenBtn.textContent = step.label;
      chosenBtn.addEventListener('click', () => {
        borgesCurrentNode = idx === 0 ? 'root' : borgesHistory[idx - 1].nodeId;
        borgesHistory = borgesHistory.slice(0, idx);
        renderBorges();
      });

      const replySpan = document.createElement('span');
      replySpan.className = 'borges-reply';
      replySpan.textContent = ' — ' + step.reply;

      p.append(chosenBtn, replySpan);
      borgesThread.appendChild(p);
    });

    borgesForks.innerHTML = '';
    const node = BORGES_GRAPH[borgesCurrentNode] || BORGES_GRAPH.root;
    for (const fork of node.forks) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'borges-fork-btn';
      btn.textContent =
        fork.action === 'copy' && borgesCopied
          ? 'hola@tecte.example copiado ✓'
          : fork.label;

      btn.addEventListener('click', () => {
        if (fork.action === 'lab') {
          window.location.href = 'index.html';
          return;
        }
        if (fork.action === 'reset') {
          borgesHistory = [];
          borgesCurrentNode = 'root';
          renderBorges();
          return;
        }
        if (fork.action === 'copy') {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText('hola@tecte.example').catch(() => {});
          }
          borgesCopied = true;
          renderBorges();
          window.setTimeout(() => {
            borgesCopied = false;
            renderBorges();
          }, 1500);
          return;
        }
        const target = BORGES_GRAPH[fork.next];
        if (!target) return;
        borgesHistory.push({
          label: fork.label,
          reply: target.reply,
          nodeId: fork.next,
        });
        borgesCurrentNode = fork.next;
        renderBorges();
      });
      borgesForks.appendChild(btn);
    }
  }
  renderBorges();

  /* ==========================================================================
     07 · FINALISTA R2: PRUEBA DE ERRATAS ‸ (una sola pluma carmín de corrector)
     ========================================================================== */
  const PROOF_REVISIONS = [
    {
      id: 'r1',
      code: '‸¹ acerca',
      draft: 'un sitio web',
      revised: 'un taller de software con calma de imprenta',
    },
    {
      id: 'r2',
      code: '‸² obras',
      draft: 'experimentos gráficos',
      revised: 'motores WebGL2 de semitono y herramientas de lectura',
    },
    {
      id: 'r3',
      code: '‸³ oficio',
      draft: 'encargos digitales',
      revised: 'sistemas visuales e ingeniería UI a medida',
    },
    {
      id: 'r4',
      code: '‸⁴ carta',
      draft: 'pronto',
      revised: 'hoy mismo en hola@tecte.example',
    },
  ];
  const acceptedProofs = new Set(['r1']);

  function renderProof() {
    if (!proofManuscript || !proofMargin) return;
    proofManuscript.innerHTML = '';

    const segments = [
      'Tecté es ',
      PROOF_REVISIONS[0],
      ' dedicado a construir ',
      PROOF_REVISIONS[1],
      ' y acompañar ',
      PROOF_REVISIONS[2],
      '; escríbenos ',
      PROOF_REVISIONS[3],
      '.',
    ];

    for (const seg of segments) {
      if (typeof seg === 'string') {
        proofManuscript.appendChild(document.createTextNode(seg));
        continue;
      }
      const wrap = document.createElement('span');
      wrap.className = 'proof-mark';
      const isAccepted = acceptedProofs.has(seg.id);

      const draftSpan = document.createElement('span');
      draftSpan.className = isAccepted ? 'proof-strike' : '';
      draftSpan.textContent = seg.draft;
      wrap.appendChild(draftSpan);

      if (isAccepted) {
        wrap.appendChild(document.createTextNode(' '));
        const ins = document.createElement('span');
        ins.className = 'proof-inserted';
        ins.textContent = seg.revised;
        wrap.appendChild(ins);
      }

      const caret = document.createElement('button');
      caret.type = 'button';
      caret.className = 'proof-caret-btn';
      caret.textContent = isAccepted ? '↺' : seg.code;
      caret.title = isAccepted
        ? 'Deshacer corrección'
        : 'Aplicar marca de corrector';
      caret.addEventListener('click', () => {
        if (isAccepted) acceptedProofs.delete(seg.id);
        else acceptedProofs.add(seg.id);
        renderProof();
      });
      wrap.appendChild(caret);
      proofManuscript.appendChild(wrap);
    }

    proofMargin.textContent = `galera corregida en carmín · ${acceptedProofs.size}/4 marcas aplicadas`;
  }
  renderProof();

  /* ==========================================================================
     08 · R3: REGULADOR DE DENSIDAD (De 4 palabras a carta completa · monocromo)
     ========================================================================== */
  const DENSITY_LEVELS = [
    { label: '4 palabras', mode: 'haiku' },
    { label: '1 oración', mode: 'sentence' },
    { label: '3 notas', mode: 'notes' },
    { label: 'carta completa', mode: 'letter' },
  ];
  let densityIdx = 1;
  let densityTimer = 0;
  let densityCopied = false;

  function initDensity() {
    if (!densityScale) return;
    densityScale.innerHTML = '';
    DENSITY_LEVELS.forEach((lv, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'density-stop' + (idx === densityIdx ? ' is-active' : '');
      btn.textContent = lv.label;
      btn.addEventListener('click', () => setDensityLevel(idx));
      densityScale.appendChild(btn);
    });
    renderDensityContent();
  }

  function setDensityLevel(idx) {
    if (idx === densityIdx || !densityBody) return;
    densityIdx = idx;
    if (densityScale) {
      const stops = densityScale.querySelectorAll('.density-stop');
      stops.forEach((s, i) => s.classList.toggle('is-active', i === idx));
    }
    clearTimeout(densityTimer);
    densityBody.classList.add('is-shifting');
    densityTimer = window.setTimeout(() => {
      renderDensityContent();
      densityBody.classList.remove('is-shifting');
    }, 80);
  }

  function renderDensityContent() {
    if (!densityBody) return;
    densityBody.innerHTML = '';
    const mode = DENSITY_LEVELS[densityIdx].mode;

    if (mode === 'haiku') {
      const p = document.createElement('p');
      p.className = 'density-haiku';
      p.textContent = 'Imprenta tranquila, software vivo.';
      densityBody.appendChild(p);
      return;
    }

    if (mode === 'sentence') {
      const p = document.createElement('p');
      p.className = 'density-sentence';
      p.textContent =
        'Tecté es un taller independiente que diseña herramientas digitales, tipografía viva en WebGL2 y sistemas de interfaz con la serenidad del papel.';
      densityBody.appendChild(p);
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'density-paragraphs';

    if (mode === 'notes') {
      wrap.innerHTML = `
        <p><strong>Acerca de —</strong> Cuidamos cada micro-interacción para que leer, pensar y crear en pantalla no tenga ruido innecesario.</p>
        <p><strong>Proyectos & Oficio —</strong> Desde nuestro motor halftone de 25 movimientos hasta identidades interactivas e ingeniería UI a medida.</p>
        <p><strong>Contacto —</strong> Escríbenos directamente a <button type="button" class="density-mail" id="density-mail-btn">${densityCopied ? 'hola@tecte.example ✓' : 'hola@tecte.example'}</button>.</p>
      `;
    } else {
      wrap.innerHTML = `
        <p>Hola:</p>
        <p>Fundamos <strong>Tecté</strong> con una convicción sencilla: las mejores herramientas digitales se parecen más a un buen cuaderno impreso que a un panel lleno de cajas. Nos inspiran la geometría alegre de Bruno Munari, la imprenta de Karel Martens y el software artesanal hecho sin prisa.</p>
        <p>Construimos productos propios — motores gráficos en tiempo real y utilidades de lectura y lenguaje — y colaboramos a cuatro manos con equipos que buscan dirección creativa y código de producción con carácter propio.</p>
        <p>Si estás armando algo especial, escríbenos a <button type="button" class="density-mail" id="density-mail-btn">${densityCopied ? 'hola@tecte.example ✓ copiado' : 'hola@tecte.example'}</button>. Respondemos personalmente en menos de 48 horas.</p>
      `;
    }
    densityBody.appendChild(wrap);

    const mailBtn = document.getElementById('density-mail-btn');
    if (mailBtn) {
      mailBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText('hola@tecte.example').catch(() => {});
        }
        densityCopied = true;
        renderDensityContent();
        window.setTimeout(() => {
          densityCopied = false;
          renderDensityContent();
        }, 1500);
      });
    }
  }
  initDensity();

  /* ==========================================================================
     09 · R3: FICHERO ZETTELKASTEN (Niklas Luhmann [1 → 1a → 1a1] en tinta negra)
     ========================================================================== */
  const ZETTEL_SLIPS = {
    '1': {
      code: 'Ficha 1 · Índice raíz',
      parts: [
        'Tecté es un estudio de software modular y diseño tipográfico ',
        { ref: '1a', label: '1a · filosofía' },
        '. Construimos objetos propios en la web ',
        { ref: '2', label: '2 · proyectos' },
        ', acompañamos a otros equipos ',
        { ref: '3', label: '3 · servicios' },
        ' y mantenemos correspondencia abierta ',
        { ref: '4', label: '4 · contacto' },
        '.',
      ],
    },
    '1a': {
      code: 'Ficha 1a · Calma de imprenta',
      parts: [
        'Preferimos el silencio del papel blanco a las interfaces saturadas. El color vive únicamente donde tiene sentido óptico ',
        { ref: '1a1', label: '1a1 · semitono' },
        ', mientras la lectura descansa en tinta negra. Volver a ',
        { ref: '1', label: '1 · raíz' },
        '.',
      ],
    },
    '1a1': {
      code: 'Ficha 1a1 · Semitono y 1 % Molnár',
      parts: [
        'Arriba respira nuestra firma de 478 puntos con redundancia aleatoria inspirada en Vera Molnár. Puedes explorar los 25 estudios completos o pasar a ',
        { ref: '2', label: '2 · proyectos' },
        '.',
      ],
    },
    '2': {
      code: 'Ficha 2 · Proyectos & Obras',
      parts: [
        'Desarrollamos motores WebGL2 en tiempo real, herramientas ligeras de lectura e investigación de lenguaje en el navegador. Ver también ',
        { ref: '3', label: '3 · servicios' },
        ' o volver a ',
        { ref: '1', label: '1 · raíz' },
        '.',
      ],
    },
    '3': {
      code: 'Ficha 3 · Ingeniería de diseño',
      parts: [
        'Trabajamos del boceto directo al código final: identidades vivas, micro-física de interfaz y sitios con voz propia. Si quieres conversar, abre ',
        { ref: '4', label: '4 · contacto' },
        '.',
      ],
    },
    '4': {
      code: 'Ficha 4 · Correspondencia',
      parts: [
        'Escríbenos una nota breve a hola@tecte.example — leemos cada mensaje personalmente en menos de 48 horas. Regresar a ',
        { ref: '1', label: '1 · raíz' },
        '.',
      ],
    },
  };

  let zettelPath = ['1'];

  function openZettel(id) {
    if (!ZETTEL_SLIPS[id]) return;
    const existing = zettelPath.indexOf(id);
    if (existing !== -1) {
      zettelPath = zettelPath.slice(0, existing + 1);
    } else {
      zettelPath.push(id);
      if (zettelPath.length > 5) zettelPath.shift();
    }
    renderZettel();
  }

  function renderZettel() {
    if (!zettelTrail || !zettelCard) return;
    const currentId = zettelPath[zettelPath.length - 1];
    const slip = ZETTEL_SLIPS[currentId];
    if (!slip) return;

    zettelTrail.innerHTML = '';
    zettelPath.forEach((id, idx) => {
      if (idx > 0) zettelTrail.appendChild(document.createTextNode(' → '));
      const b = document.createElement('button');
      b.type = 'button';
      b.className =
        'zettel-crumb' + (idx === zettelPath.length - 1 ? ' is-current' : '');
      b.textContent = `[${id}]`;
      b.addEventListener('click', () => openZettel(id));
      zettelTrail.appendChild(b);
    });

    zettelCard.innerHTML = '';
    const codeEl = document.createElement('span');
    codeEl.className = 'zettel-id';
    codeEl.textContent = slip.code;

    const p = document.createElement('p');
    p.className = 'zettel-prose';
    for (const part of slip.parts) {
      if (typeof part === 'string') {
        p.appendChild(document.createTextNode(part));
      } else {
        const refBtn = document.createElement('button');
        refBtn.type = 'button';
        refBtn.className = 'zettel-ref';
        refBtn.textContent = part.label;
        refBtn.addEventListener('click', () => openZettel(part.ref));
        p.appendChild(refBtn);
      }
    }

    zettelCard.append(codeEl, p);
  }
  renderZettel();

  /* ==========================================================================
     10 · R3: MARGEN DE LÁPIZ (Un párrafo continuo + glosa marginal en grafito)
     ========================================================================== */
  const PENCIL_NOTES = {
    acerca: {
      head: 'Nota al margen · Acerca de',
      note: '“Sin cajas innecesarias ni plantillas genéricas: solo tipografía clara sobre papel #FFFFFF y movimiento donde aporta vida.”',
    },
    proyectos: {
      head: 'Nota al margen · Proyectos',
      note: '“478 puntos en WebGL2 con puentes líquidos smin, además de herramientas cotidianas para leer y aprender idiomas en calma.”',
    },
    servicios: {
      head: 'Nota al margen · Servicios',
      note: '“Nos integramos con fundadores y equipos pequeños para diseñar y programar identidades e interfaces de principio a fin.”',
    },
    contacto: {
      head: 'Nota al margen · Contacto',
      note: '“hola@tecte.example — sin formularios largos. Cuéntanos en tres líneas qué estás construyendo.”',
    },
  };
  let activePencilKey = 'acerca';
  let pencilTimer = 0;

  function initPencil() {
    if (!pencilText) return;
    pencilText.innerHTML = '';
    const pieces = [
      'En Tecté trabajamos como ',
      { key: 'acerca', text: 'un taller silencioso de software' },
      ', dando forma a ',
      { key: 'proyectos', text: 'objetos tipográficos y cuadernos de lectura' },
      ' mientras acompañamos a otros equipos con ',
      { key: 'servicios', text: 'diseño e ingeniería a cuatro manos' },
      '; nuestra correspondencia sigue abierta en ',
      { key: 'contacto', text: 'hola@tecte.example' },
      '.',
    ];

    const btns = [];
    for (const piece of pieces) {
      if (typeof piece === 'string') {
        pencilText.appendChild(document.createTextNode(piece));
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'pencil-phrase' + (piece.key === activePencilKey ? ' is-noted' : '');
      btn.dataset.pkey = piece.key;
      btn.textContent = piece.text;

      const select = () => {
        if (activePencilKey === piece.key) return;
        activePencilKey = piece.key;
        btns.forEach((b) =>
          b.classList.toggle('is-noted', b.dataset.pkey === piece.key)
        );
        updatePencilMargin(false);
      };
      btn.addEventListener('pointerenter', select);
      btn.addEventListener('click', select);
      pencilText.appendChild(btn);
      btns.push(btn);
    }
    updatePencilMargin(true);
  }

  function updatePencilMargin(immediate) {
    if (!pencilNote) return;
    const item = PENCIL_NOTES[activePencilKey];
    if (!item) return;
    const apply = () => {
      pencilNote.innerHTML = `<span class="pencil-note-head">${item.head}</span>${item.note}`;
    };
    if (immediate) {
      apply();
    } else {
      clearTimeout(pencilTimer);
      pencilNote.classList.add('is-swapping');
      pencilTimer = window.setTimeout(() => {
        apply();
        pencilNote.classList.remove('is-swapping');
      }, 75);
    }
  }
  initPencil();

  /* ==========================================================================
     11 · R3: LIBRETO A DOS VOCES (Guion LECTOR. / TECTÉ. en blanco y negro)
     ========================================================================== */
  const SCRIPT_SCENES = {
    acerca: {
      ask: '¿Qué es exactamente este lugar?',
      answer:
        'Un estudio independiente donde el software se diseña con la calma de una imprenta y el rigor táctil de un buen instrumento.',
    },
    proyectos: {
      ask: '¿Qué han fabricado en el taller?',
      answer:
        'Un laboratorio WebGL2 de 25 coreografías modulares y herramientas ligeras de lectura y lenguaje pensadas para concentrarse.',
    },
    servicios: {
      ask: '¿Trabajan en encargos para otros?',
      answer:
        'Sí, en proyectos selectos: llevamos identidades dinámicas y sistemas de interfaz desde el primer trazo hasta el código de producción.',
    },
    contacto: {
      ask: '¿Dónde les dejo una carta?',
      answer:
        'En hola@tecte.example. Respondemos personalmente en menos de cuarenta y ocho horas.',
    },
  };

  let scriptLog = [
    {
      speaker: 'TECTÉ.',
      isTecte: true,
      text: 'Buen día. El papel está despejado.',
    },
  ];
  const scriptAsked = new Set();

  function renderScript() {
    if (!scriptLines || !scriptPrompt) return;
    scriptLines.innerHTML = '';

    for (const cue of scriptLog) {
      const row = document.createElement('div');
      row.className = 'script-cue';
      const sp = document.createElement('span');
      sp.className =
        'script-speaker' + (cue.isTecte ? ' script-speaker--tecte' : '');
      sp.textContent = cue.speaker;
      const speech = document.createElement('p');
      speech.className = 'script-speech';
      speech.textContent = cue.text;
      row.append(sp, speech);
      scriptLines.appendChild(row);
    }

    scriptPrompt.innerHTML = '';
    const sp = document.createElement('span');
    sp.className = 'script-speaker';
    sp.textContent = 'LECTOR.';

    const choices = document.createElement('div');
    choices.className = 'script-choices';

    const remaining = Object.keys(SCRIPT_SCENES).filter(
      (k) => !scriptAsked.has(k)
    );

    if (remaining.length === 0) {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'script-choice';
      resetBtn.textContent = '(volver a abrir la escena ↺)';
      resetBtn.addEventListener('click', () => {
        scriptAsked.clear();
        scriptLog = [scriptLog[0]];
        renderScript();
      });
      choices.appendChild(resetBtn);
    } else {
      for (const key of remaining) {
        const sc = SCRIPT_SCENES[key];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'script-choice';
        btn.textContent = sc.ask;
        btn.addEventListener('click', () => {
          scriptAsked.add(key);
          scriptLog.push({ speaker: 'LECTOR.', isTecte: false, text: sc.ask });
          scriptLog.push({
            speaker: 'TECTÉ.',
            isTecte: true,
            text: sc.answer,
          });
          renderScript();
        });
        choices.appendChild(btn);
      }
    }

    scriptPrompt.append(sp, choices);
  }
  renderScript();

  /* ==========================================================================
     12 · R3: APARATO CRÍTICO / NOTAS AL PIE VIVAS (tinta negra pura)
     ========================================================================== */
  const FOOTNOTES_DATA = [
    {
      num: '1',
      word: 'software silencioso',
      note: 'Interfaces pensadas sobre papel blanco #FFFFFF, donde ningún adorno compite con la lectura ni con la atención de quien las usa.',
    },
    {
      num: '2',
      word: 'objetos ópticos',
      note: 'Nuestro motor WebGL2 de semitono vivo reúne 25 coreografías inspiradas en Karel Martens, Bruno Munari y Vera Molnár.',
    },
    {
      num: '3',
      word: 'sistemas a medida',
      note: 'Dirección creativa e ingeniería de diseño para equipos que cuidan tanto la física de una transición como la arquitectura del código.',
    },
    {
      num: '4',
      word: 'correspondencia directa',
      note: 'Escríbenos a hola@tecte.example con lo que tengas en mente; respondemos personalmente en menos de 48 horas.',
    },
  ];
  const openFootnotes = new Set(['1']);

  function renderFootnotes() {
    if (!footnotesStem || !footnotesApparatus) return;
    footnotesStem.innerHTML = '';

    const parts = [
      'Tecté cultiva ',
      FOOTNOTES_DATA[0],
      ', ',
      FOOTNOTES_DATA[1],
      ', ',
      FOOTNOTES_DATA[2],
      ' y ',
      FOOTNOTES_DATA[3],
      '.',
    ];

    for (const part of parts) {
      if (typeof part === 'string') {
        footnotesStem.appendChild(document.createTextNode(part));
        continue;
      }
      const isOpen = openFootnotes.has(part.num);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fn-call' + (isOpen ? ' is-open' : '');
      btn.innerHTML = `${part.word}<sup>${part.num}</sup>`;
      btn.addEventListener('click', () => {
        if (isOpen && openFootnotes.size > 1) openFootnotes.delete(part.num);
        else openFootnotes.add(part.num);
        renderFootnotes();
      });
      footnotesStem.appendChild(btn);
    }

    footnotesApparatus.innerHTML = '';
    for (const item of FOOTNOTES_DATA) {
      if (!openFootnotes.has(item.num)) continue;
      const row = document.createElement('div');
      row.className = 'fn-entry';
      row.innerHTML = `<span class="fn-num">[${item.num}]</span><p>${item.note}</p>`;
      footnotesApparatus.appendChild(row);
    }
  }
  renderFootnotes();

  /* ==========================================================================
     03 · Paleta de Comandos ⌘K + Coordinador de los 12 modos
     ========================================================================== */
  function getCommandItems() {
    const q = ((cmdInput && cmdInput.value) || '').trim().toLowerCase();
    const all = [
      {
        id: 'acerca',
        label: 'Ir a Acerca de',
        hint: '1',
        run: () => {
          setActiveNav('acerca', true);
          closeCommandPalette();
        },
      },
      {
        id: 'proyectos',
        label: 'Ir a Proyectos',
        hint: '2',
        run: () => {
          setActiveNav('proyectos', true);
          closeCommandPalette();
        },
      },
      {
        id: 'servicios',
        label: 'Ir a Servicios',
        hint: '3',
        run: () => {
          setActiveNav('servicios', true);
          closeCommandPalette();
        },
      },
      {
        id: 'contacto',
        label: 'Ir a Contacto',
        hint: '4',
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

      const txt = document.createElement('span');
      txt.textContent = it.label;

      const hint = document.createElement('span');
      hint.className = 'cmd-row-hint';
      hint.textContent = it.hint;

      btn.append(txt, hint);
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

  function syncLiteraryStagesVisibility() {
    const modeId = NAV_STYLES[activeStyleIdx].id;
    if (telescopicStage)
      telescopicStage.hidden = !(navVisible && modeId === 'telescopic');
    if (borgesStage) borgesStage.hidden = !(navVisible && modeId === 'borges');
    if (proofStage) proofStage.hidden = !(navVisible && modeId === 'proof');
    if (densityStage)
      densityStage.hidden = !(navVisible && modeId === 'density');
    if (zettelStage) zettelStage.hidden = !(navVisible && modeId === 'zettel');
    if (pencilStage) pencilStage.hidden = !(navVisible && modeId === 'pencil');
    if (scriptStage) scriptStage.hidden = !(navVisible && modeId === 'script');
    if (footnotesStage)
      footnotesStage.hidden = !(navVisible && modeId === 'footnotes');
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
    syncLiteraryStagesVisibility();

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
    heading.textContent = '01–07 Finalistas · 08–12 Ronda 3 ([ ])';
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
      sidenotePinnedId = '';
      syncSidenoteGloss();
    }
  });

  for (const pill of navLinks) {
    pill.addEventListener('pointerenter', () => {
      hoveredNavPill = pill;
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (modeId === 'rauno') showRaunoGhostOn(pill);
      else if (modeId === 'matuschak') openMatuschakPreviewFor(pill);
      else if (modeId === 'sidenote') syncSidenoteGloss();
    });

    pill.addEventListener('pointerleave', () => {
      if (hoveredNavPill === pill) hoveredNavPill = null;
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (modeId === 'matuschak') hideMatuschakPreview();
      else if (modeId === 'sidenote') syncSidenoteGloss();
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
      syncLiteraryStagesVisibility();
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
