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
   Catálogo: 01–05 Campeones guardados + 06–10 Ronda 2 (Interfaces literarias)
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
    ref: 'Campeón R1 · prosa plegable viva',
  },
  {
    id: 'queneau',
    code: '06',
    title: 'Tiras de Queneau',
    ref: 'Oulipo · libro cortado en tiras combinatorias',
  },
  {
    id: 'borges',
    code: '07',
    title: 'Senderos que se Bifurcan',
    ref: 'Borges · carta viva que se escribe contigo',
  },
  {
    id: 'galley',
    code: '08',
    title: 'Entrelínea de Galera',
    ref: 'imprenta · abrir renglones para leer entre líneas',
  },
  {
    id: 'proof',
    code: '09',
    title: 'Prueba de Erratas ‸',
    ref: 'manuscrito vivo · marcas de corrector a color',
  },
  {
    id: 'zui',
    code: '10',
    title: 'Zoom Semántico Gigante',
    ref: 'Jef Raskin / Victor · entrar dentro de las palabras',
  },
];

const MATUSCHAK_NOTES = {
  acerca: {
    num: '1.',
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
const queneauStage = hasDOM ? document.getElementById('queneau-stage') : null;
const queneauBook = hasDOM ? document.getElementById('queneau-book') : null;
const queneauCode = hasDOM ? document.getElementById('queneau-code') : null;
const queneauShuffle = hasDOM
  ? document.getElementById('queneau-shuffle')
  : null;
const borgesStage = hasDOM ? document.getElementById('borges-stage') : null;
const borgesThread = hasDOM ? document.getElementById('borges-thread') : null;
const borgesForks = hasDOM ? document.getElementById('borges-forks') : null;
const galleyStage = hasDOM ? document.getElementById('galley-stage') : null;
const galleyLines = hasDOM ? document.getElementById('galley-lines') : null;
const proofStage = hasDOM ? document.getElementById('proof-stage') : null;
const proofManuscript = hasDOM
  ? document.getElementById('proof-manuscript')
  : null;
const proofMargin = hasDOM ? document.getElementById('proof-margin') : null;
const zuiStage = hasDOM ? document.getElementById('zui-stage') : null;
const zuiCrumbs = hasDOM ? document.getElementById('zui-crumbs') : null;
const zuiViewport = hasDOM ? document.getElementById('zui-viewport') : null;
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

  // Arranca en el primer contendiente de la Ronda 2 (06 · Tiras de Queneau, índice 5)
  let activeStyleIdx = 5;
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
     01..04 · Finalistas previos (Rauno, Matuschak, ⌘K, Glosa)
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
     05 · CAMPEÓN R1: FRASE TELESCÓPICA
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
     06 · R2: TIRAS DE QUENEAU (Oulipo · libro cortado en tiras combinatorias)
     ========================================================================== */
  const QUENEAU_STRIPS = [
    [
      {
        ink: '#ff2a85',
        tag: 'acerca 1/4',
        html: 'Somos <strong>un taller independiente</strong> que piensa el software como imprenta viva,',
      },
      {
        ink: '#ffc400',
        tag: 'acerca 2/4',
        html: 'Desde una mesa blanca, <strong>exploramos tipografía modular</strong> y juego óptico,',
      },
      {
        ink: '#00c264',
        tag: 'acerca 3/4',
        html: 'Rehuimos el ruido visual para <strong>cuidar cada micro-interacción</strong> a mano,',
      },
      {
        ink: '#0099ff',
        tag: 'acerca 4/4',
        html: 'Entre Bruno Munari y la web moderna, <strong>hacemos herramientas serenas</strong>,',
      },
    ],
    [
      {
        ink: '#ffc400',
        tag: 'obras 1/4',
        html: 'dando vida a <strong>motores WebGL2 de semitono</strong> y cuadernos de lectura enfocada',
      },
      {
        ink: '#00c264',
        tag: 'servicios 2/4',
        html: 'diseñando <strong>identidades dinámicas y sistemas UI</strong> listos para producción',
      },
      {
        ink: '#0099ff',
        tag: 'obras 3/4',
        html: 'convirtiendo <strong>25 coreografías matemáticas</strong> en interfaces que sonríen',
      },
      {
        ink: '#ff2a85',
        tag: 'servicios 4/4',
        html: 'acompañando a equipos curiosos <strong>del primer boceto al código final</strong>',
      },
    ],
    [
      {
        ink: '#0099ff',
        tag: 'contacto 1/4',
        html: '— escríbenos cuando quieras a <strong>hola@tecte.example</strong>.',
      },
      {
        ink: '#ff2a85',
        tag: 'lab 2/4',
        html: '— o asómate a jugar con las tintas en nuestro <strong>Laboratorio de 25 estudios</strong>.',
      },
      {
        ink: '#ffc400',
        tag: 'contacto 3/4',
        html: '— cuéntanos qué estás construyendo; <strong>respondemos en menos de 48 h</strong>.',
      },
      {
        ink: '#00c264',
        tag: 'principio 4/4',
        html: '— donde cada página respira <strong>sobre papel blanco #FFFFFF</strong>.',
      },
    ],
  ];

  const queneauIndices = [0, 0, 0];
  const queneauStripBtns = [];

  function initQueneau() {
    if (!queneauBook) return;
    queneauBook.innerHTML = '';
    for (let row = 0; row < 3; row++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'queneau-strip';
      const line = document.createElement('span');
      line.className = 'queneau-line';
      const tab = document.createElement('span');
      tab.className = 'queneau-tab';
      btn.append(line, tab);

      btn.addEventListener('click', () => flipQueneauRow(row));
      queneauBook.appendChild(btn);
      queneauStripBtns.push({ btn, line, tab });
    }
    syncQueneauRow(0);
    syncQueneauRow(1);
    syncQueneauRow(2);
    updateQueneauCode();
  }

  function syncQueneauRow(row) {
    const entry = QUENEAU_STRIPS[row][queneauIndices[row]];
    const dom = queneauStripBtns[row];
    if (!dom || !entry) return;
    dom.btn.style.setProperty('--strip-ink', entry.ink);
    dom.line.innerHTML = entry.html;
    dom.tab.textContent = `${entry.tag} ↕`;
  }

  function updateQueneauCode() {
    if (!queneauCode) return;
    const n =
      queneauIndices[0] * 16 + queneauIndices[1] * 4 + queneauIndices[2] + 1;
    queneauCode.textContent = `combinación ${String(n).padStart(2, '0')} / 64 · clic en cualquier tira para pasar hoja`;
  }

  function flipQueneauRow(row, nextIdx = null) {
    const dom = queneauStripBtns[row];
    if (!dom) return;
    dom.btn.classList.add('is-flipping');
    window.setTimeout(() => {
      queneauIndices[row] =
        nextIdx !== null
          ? nextIdx
          : (queneauIndices[row] + 1) % QUENEAU_STRIPS[row].length;
      syncQueneauRow(row);
      updateQueneauCode();
      dom.btn.classList.remove('is-flipping');
    }, 80);
  }

  if (queneauShuffle) {
    queneauShuffle.addEventListener('click', () => {
      [0, 1, 2].forEach((row, i) => {
        const next =
          (queneauIndices[row] + 1 + Math.floor(Math.random() * 3)) % 4;
        window.setTimeout(() => flipQueneauRow(row, next), i * 50);
      });
    });
  }
  initQueneau();

  /* ==========================================================================
     07 · R2: SENDEROS QUE SE BIFURCAN (Borges · diálogo vivo sobre papel)
     ========================================================================== */
  const BORGES_GRAPH = {
    root: {
      opening: 'Estás frente al papel en blanco de Tecté.',
      forks: [
        {
          label: '¿Quiénes están detrás de este taller?',
          ink: '#ff2a85',
          next: 'quienes',
        },
        {
          label: '¿Qué objetos han construido hasta ahora?',
          ink: '#ffc400',
          next: 'obras',
        },
        {
          label: 'Quiero proponerles un proyecto a cuatro manos.',
          ink: '#0099ff',
          next: 'escribir',
        },
      ],
    },
    quienes: {
      reply:
        'Somos un estudio de diseño e ingeniería obsesionado con que el software conserve la serenidad táctil del papel impreso y la sonrisa de Bruno Munari.',
      forks: [
        {
          label: '¿Y cómo trabajan con otros equipos?',
          ink: '#00c264',
          next: 'oficio',
        },
        {
          label: 'Enséñame los objetos que han hecho.',
          ink: '#ffc400',
          next: 'obras',
        },
      ],
    },
    obras: {
      reply:
        'Construimos un motor WebGL2 de semitono en tiempo real con 25 estudios coreográficos, además de herramientas ligeras para leer y aprender idiomas sin distracciones.',
      forks: [
        {
          label: 'Abrir el Laboratorio de 25 movimientos ↗',
          ink: '#ff2a85',
          action: 'lab',
        },
        {
          label: '¿Hacen sistemas a medida para clientes?',
          ink: '#00c264',
          next: 'oficio',
        },
      ],
    },
    oficio: {
      reply:
        'Sí: tomamos encargos selectos de dirección creativa, identidades vivas en WebGL/CSS y diseño de producto llevado hasta el último detalle en código.',
      forks: [
        {
          label: 'Escribámosles una nota entonces.',
          ink: '#0099ff',
          next: 'escribir',
        },
        {
          label: 'Volver al inicio de la conversación ↺',
          ink: '#8c929c',
          action: 'reset',
        },
      ],
    },
    escribir: {
      reply:
        'Nuestra puerta está en hola@tecte.example — leemos y respondemos personalmente en menos de 48 horas.',
      forks: [
        {
          label: 'Copiar hola@tecte.example al portapapeles',
          ink: '#0099ff',
          action: 'copy',
        },
        {
          label: 'Empezar por otro sendero ↺',
          ink: '#8c929c',
          action: 'reset',
        },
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
      chosenBtn.style.setProperty('--fork-ink', step.ink);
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
      btn.style.setProperty('--fork-ink', fork.ink);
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
          ink: fork.ink,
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
     08 · R2: ENTRELÍNEA DE GALERA (separar los renglones de plomo)
     ========================================================================== */
  const GALLEY_DATA = [
    {
      folio: 'f. 01r · acerca',
      lead: 'La calma física del papel impreso',
      ink: '#ff2a85',
      secret:
        'Tecté es un estudio y taller de software modular: diseñamos herramientas que respiran sin sombras pesadas ni ruido visual.',
    },
    {
      folio: 'f. 01v · proyectos',
      lead: 'Veinticinco coreografías de semitono vivo',
      ink: '#ffc400',
      secret:
        'Desde nuestro motor WebGL2 inspirado en Karel Martens y Vera Molnár hasta cuadernos ligeros de lectura y lenguaje en el navegador.',
    },
    {
      folio: 'f. 02r · servicios',
      lead: 'Ingeniería de diseño hecha a cuatro manos',
      ink: '#00c264',
      secret:
        'Acompañamos a fundadores y equipos desde la identidad visual interactiva hasta la implementación final con micro-física cuidada.',
    },
    {
      folio: 'f. 02v · contacto',
      lead: 'Una carta breve a hola@tecte.example',
      ink: '#0099ff',
      secret:
        'Abiertos a colaboraciones y encargos selectos. Escríbenos qué estás imaginando y te respondemos en menos de 48 horas.',
    },
  ];

  function initGalley() {
    if (!galleyLines) return;
    galleyLines.innerHTML = '';
    const rowEls = [];

    GALLEY_DATA.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'galley-row' + (idx === 0 ? ' is-parted' : '');
      row.style.setProperty('--galley-ink', item.ink);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'galley-lead';
      btn.innerHTML = `<span>${item.lead}</span><span class="galley-lead-tag">${item.folio}</span>`;

      const inter = document.createElement('div');
      inter.className = 'galley-interlinear';
      inter.innerHTML = `<div class="galley-interlinear-inner"><p class="galley-secret">${item.secret}</p></div>`;

      const partThisRow = () => {
        rowEls.forEach((r, rIdx) =>
          r.classList.toggle('is-parted', rIdx === idx)
        );
      };
      btn.addEventListener('pointerenter', partThisRow);
      btn.addEventListener('click', () => {
        row.classList.toggle('is-parted');
      });

      row.append(btn, inter);
      galleyLines.appendChild(row);
      rowEls.push(row);
    });
  }
  initGalley();

  /* ==========================================================================
     09 · R2: PRUEBA DE ERRATAS ‸ (marcas de corrector que reescriben en vivo)
     ========================================================================== */
  const PROOF_REVISIONS = [
    {
      id: 'r1',
      code: '‸¹ acerca',
      ink: '#ff2a85',
      draft: 'un sitio web',
      revised: 'un taller de software con calma de imprenta',
    },
    {
      id: 'r2',
      code: '‸² obras',
      ink: '#ffc400',
      draft: 'experimentos gráficos',
      revised: 'motores WebGL2 de semitono y herramientas de lectura',
    },
    {
      id: 'r3',
      code: '‸³ oficio',
      ink: '#00c264',
      draft: 'encargos digitales',
      revised: 'sistemas visuales e ingeniería UI a medida',
    },
    {
      id: 'r4',
      code: '‸⁴ carta',
      ink: '#0099ff',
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
      wrap.style.setProperty('--proof-ink', seg.ink);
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
        : 'Aplicar corrección de galera';
      caret.addEventListener('click', () => {
        if (isAccepted) acceptedProofs.delete(seg.id);
        else acceptedProofs.add(seg.id);
        renderProof();
      });
      wrap.appendChild(caret);
      proofManuscript.appendChild(wrap);
    }

    proofMargin.textContent = `prueba de galera · ${acceptedProofs.size}/4 marcas de corrector aplicadas (pulsa ‸¹–‸⁴ sobre el renglón)`;
  }
  renderProof();

  /* ==========================================================================
     10 · R2: ZOOM SEMÁNTICO GIGANTE (Jef Raskin / Bret Victor ZUI)
     ========================================================================== */
  const ZUI_TREE = {
    root: {
      words: [
        { id: 'acerca', label: 'Acerca', ink: '#ff2a85' },
        { id: 'proyectos', label: 'Proyectos', ink: '#ffc400' },
        { id: 'servicios', label: 'Servicios', ink: '#00c264' },
        { id: 'contacto', label: 'Contacto', ink: '#0099ff' },
      ],
    },
    acerca: {
      crumb: 'Acerca',
      ink: '#ff2a85',
      title: 'Imprenta tranquila, software vivo.',
      parts: [
        'En Tecté cruzamos la ',
        {
          id: 'filosofia',
          label: 'geometría con sonrisa',
          ink: '#ff2a85',
        },
        ' de Bruno Munari con interfaces silenciosas que respetan tu atención sobre papel blanco.',
      ],
    },
    filosofia: {
      crumb: 'Geometría',
      parent: 'acerca',
      ink: '#ff2a85',
      title: 'Rigor modular sin solemnidad.',
      parts: [
        'Cuatro tintas planas (Munari Cielo), cruces ópticos de centro blanco al estilo de Karel Martens y cero ruido decorativo.',
      ],
    },
    proyectos: {
      crumb: 'Proyectos',
      ink: '#ffc400',
      title: 'Experimentos que se vuelven herramientas.',
      parts: [
        'Nuestro ',
        {
          id: 'halftone',
          label: 'motor WebGL2 de 25 movimientos',
          ink: '#ffc400',
        },
        ' convive con utilidades cotidianas para leer, explorar idiomas y pensar sin fricción.',
      ],
    },
    halftone: {
      crumb: 'Motor WebGL2',
      parent: 'proyectos',
      ink: '#ffc400',
      title: '478 puntos vivos en tiempo real.',
      parts: [
        'Desde el Telar de Jacquard sobre prensa de 1922 hasta el 1 % redundante de Vera Molnár que respira arriba en nuestro logo.',
      ],
    },
    servicios: {
      crumb: 'Servicios',
      ink: '#00c264',
      title: 'Del concepto visual directo a producción.',
      parts: [
        'Hacemos ',
        {
          id: 'ingenieria',
          label: 'ingeniería de diseño',
          ink: '#00c264',
        },
        ', sistemas tipográficos interactivos y sitios con voz propia para equipos ambiciosos.',
      ],
    },
    ingenieria: {
      crumb: 'Ingeniería UI',
      parent: 'servicios',
      ink: '#00c264',
      title: 'Donde diseño y código son un mismo oficio.',
      parts: [
        'Cuidamos curvas de animación menores a 220 ms, física táctil, accesibilidad real y rendimiento a 60 fps.',
      ],
    },
    contacto: {
      crumb: 'Contacto',
      ink: '#0099ff',
      title: 'Conversemos a cuatro manos.',
      parts: [
        'Escríbenos una nota directa a ',
        {
          id: 'carta',
          label: 'hola@tecte.example',
          ink: '#0099ff',
        },
        ' — respondemos cada mensaje en menos de 48 horas.',
      ],
    },
    carta: {
      crumb: 'hola@tecte.example',
      parent: 'contacto',
      ink: '#0099ff',
      title: 'Correo copiado al portapapeles ✓',
      parts: [
        'Ya tienes hola@tecte.example listo para pegar. Cuéntanos qué estás imaginando.',
      ],
    },
  };

  let zuiNodeId = 'root';
  let zuiTransitionTimer = 0;

  function zoomToZuiNode(nextId, direction = 'in') {
    if (!zuiViewport || nextId === zuiNodeId) return;
    if (
      nextId === 'carta' &&
      navigator.clipboard &&
      navigator.clipboard.writeText
    ) {
      navigator.clipboard.writeText('hola@tecte.example').catch(() => {});
    }

    clearTimeout(zuiTransitionTimer);
    zuiViewport.classList.remove('is-zooming-in', 'is-zooming-out');
    zuiViewport.classList.add(
      direction === 'in' ? 'is-zooming-in' : 'is-zooming-out'
    );

    zuiTransitionTimer = window.setTimeout(() => {
      zuiNodeId = nextId;
      renderZui();
      zuiViewport.classList.remove('is-zooming-in', 'is-zooming-out');
    }, 150);
  }

  function renderZui() {
    if (!zuiViewport || !zuiCrumbs) return;
    zuiCrumbs.innerHTML = '';
    zuiViewport.innerHTML = '';

    if (zuiNodeId === 'root') {
      zuiCrumbs.textContent = 'haz clic en cualquier palabra gigante para hacer zoom dentro de ella';
      const horizon = document.createElement('div');
      horizon.className = 'zui-horizon';
      for (const w of ZUI_TREE.root.words) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'zui-giant-word';
        btn.style.setProperty('--zui-ink', w.ink);
        btn.textContent = w.label;
        btn.addEventListener('click', () => zoomToZuiNode(w.id, 'in'));
        horizon.appendChild(btn);
      }
      zuiViewport.appendChild(horizon);
      return;
    }

    const node = ZUI_TREE[zuiNodeId];
    if (!node) return;

    const chain = [{ id: 'root', label: 'Horizonte' }];
    if (node.parent && ZUI_TREE[node.parent]) {
      chain.push({ id: node.parent, label: ZUI_TREE[node.parent].crumb });
    }
    chain.push({ id: zuiNodeId, label: node.crumb });

    chain.forEach((c, idx) => {
      if (idx > 0) zuiCrumbs.appendChild(document.createTextNode(' / '));
      if (idx < chain.length - 1) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'zui-crumb-btn';
        b.textContent = c.label;
        b.addEventListener('click', () => zoomToZuiNode(c.id, 'out'));
        zuiCrumbs.appendChild(b);
      } else {
        const s = document.createElement('span');
        s.textContent = c.label;
        zuiCrumbs.appendChild(s);
      }
    });

    const room = document.createElement('div');
    room.className = 'zui-room';
    const h3 = document.createElement('h3');
    h3.className = 'zui-room-title';
    h3.textContent = node.title;

    const p = document.createElement('p');
    p.className = 'zui-room-prose';
    for (const part of node.parts) {
      if (typeof part === 'string') {
        p.appendChild(document.createTextNode(part));
      } else {
        const portal = document.createElement('button');
        portal.type = 'button';
        portal.className = 'zui-portal';
        portal.style.setProperty('--zui-ink', part.ink);
        portal.textContent = part.label;
        portal.addEventListener('click', () => zoomToZuiNode(part.id, 'in'));
        p.appendChild(portal);
      }
    }

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'zui-back-hint';
    backBtn.textContent = '← alejar zoom (ESC)';
    backBtn.addEventListener('click', () =>
      zoomToZuiNode(node.parent || 'root', 'out')
    );

    room.append(h3, p, backBtn);
    zuiViewport.appendChild(room);
  }
  renderZui();

  /* ==========================================================================
     03 · Paleta de Comandos ⌘K + Coordinador de los 10 modos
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

  function syncLiteraryStagesVisibility() {
    const modeId = NAV_STYLES[activeStyleIdx].id;
    if (telescopicStage)
      telescopicStage.hidden = !(navVisible && modeId === 'telescopic');
    if (queneauStage)
      queneauStage.hidden = !(navVisible && modeId === 'queneau');
    if (borgesStage) borgesStage.hidden = !(navVisible && modeId === 'borges');
    if (galleyStage) galleyStage.hidden = !(navVisible && modeId === 'galley');
    if (proofStage) proofStage.hidden = !(navVisible && modeId === 'proof');
    if (zuiStage) zuiStage.hidden = !(navVisible && modeId === 'zui');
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
    heading.textContent = '01–05 Ganadores · 06–10 Ronda 2 ([ ])';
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
      if (NAV_STYLES[activeStyleIdx].id === 'zui' && zuiNodeId !== 'root') {
        const cur = ZUI_TREE[zuiNodeId];
        zoomToZuiNode((cur && cur.parent) || 'root', 'out');
      }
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
