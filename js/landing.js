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

    // Vecindario local por punto (radio <= 3.6 celdas) para el 1% Molnár aleatorio y redundante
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

    // Estado vivo del 1% Molnár: cada punto guarda su tinta y su micro-intercambio activo
    this.dotPlate = new Uint8Array(N);
    this.dotPlate.fill(1); // Arranca en Amarillo Sol
    this.dotActiveT = new Float32Array(N);
    this.dotOffR = new Float32Array(N);
    this.dotOffC = new Float32Array(N);

    this.viralTargetPlate = 2; // Primer contagio hacia Verde Hoja
    this.viralFocus = Math.floor(Math.random() * N);
    this.viralPulseAcc = 0;
    this.viralDwellCount = 0;
    this._viralScratch = { r: 0, c: 0, plate: 1 };

    // Semilla inicial ya despierta para que nunca arranque quieto
    for (let k = 0; k < 4; k++) this._triggerViralPulse();
  }

  /**
   * Un pulso constante del 1% Molnár:
   * - Se queda en la zona actual generando redundancia (revisita y vuelve a intercambiar piezas).
   * - Intercambia pares vecinos cercanos (~1.5-2.1 celdas) pintándolos del color objetivo.
   * - Al comerse la mayor parte del trozo local, se desplaza orgánicamente al vecino
   *   más cercano sin contagiar, a ritmo 100% constante y sin detenerse nunca.
   */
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

    // 55% come un punto aún sin cambiar en la zona; 45% redundancia (vuelve a mover uno del mismo lugar)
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

    // La pieza vecina baila en sentido contrario (intercambio real de piezas)
    if (b !== a && this.dotActiveT[b] <= 0) {
      this.dotActiveT[b] = 0.001;
      this.dotOffR[b] = -rawDr * scale - jR;
      this.dotOffC[b] = -rawDc * scale - jC;
    }

    this.viralDwellCount++;

    // Se queda un rato largo en el mismo lado (mínimo 12 pulsos, hasta ~24) antes de moverse al trozo contiguo
    const shouldMoveFocus =
      (uninfectedLocal.length <= 1 && this.viralDwellCount >= 10) ||
      this.viralDwellCount >= 22;

    if (shouldMoveFocus) {
      const df = dots[this.viralFocus];
      // Busca los 5 puntos sin contagiar más cercanos para avanzar por trozos contiguos con leve azar
      const nearest = [];
      for (let i = 0; i < N; i++) {
        if (this.dotPlate[i] === targetP) continue;
        const di = dots[i];
        const d2 = (di.dr - df.dr) * (di.dr - df.dr) + (di.dc - df.dc) * (di.dc - df.dc);
        if (nearest.length < 5) {
          nearest.push({ i, d2 });
          nearest.sort((x, y) => x.d2 - y.d2);
        } else if (d2 < nearest[4].d2) {
          nearest[4] = { i, d2 };
          nearest.sort((x, y) => x.d2 - y.d2);
        }
      }

      if (nearest.length === 0) {
        // Toda la palabra cambió de color: sin pausa, arranca el siguiente color en un lugar aleatorio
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
    const excursionSpeed = 1.0 / 0.68; // Duración constante de cada intercambio (0.68 s)
    for (let i = 0; i < N; i++) {
      if (this.dotActiveT[i] > 0) {
        this.dotActiveT[i] += dt * excursionSpeed;
        if (this.dotActiveT[i] >= 1.0) this.dotActiveT[i] = 0;
      }
    }

    // Ritmo 100% constante (sin acelerar ni frenar nunca)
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

    // Extremos exactos: 0 bytes de diferencia respecto al Lab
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
      this.sampleViralMolnarDot(i, viralOut);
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

const NAV_STYLES = [
  {
    id: 'munari',
    code: '01',
    title: 'Regleta Munari',
    ref: 'Bruno Munari · clip-path troquelado',
  },
  {
    id: 'specimen',
    code: '02',
    title: 'Espécimen & Nodos',
    ref: 'ABCDinamo · Glyphs App',
  },
  {
    id: 'rauno',
    code: '03',
    title: 'Cursor Fantasma',
    ref: 'rauno.me · magnético silencioso',
  },
  {
    id: 'mistral',
    code: '04',
    title: 'Serigrafía Mistral',
    ref: 'Mistral.ai · Karel Martens',
  },
  {
    id: 'matuschak',
    code: '05',
    title: 'Notas Matuschak',
    ref: 'andymatuschak.org · notas apiladas',
  },
];

const MATUSCHAK_NOTES = {
  acerca: {
    sec: '§ 01',
    ink: '#ff2a85',
    title: 'Acerca de Tecté',
    preview:
      'Estudio y taller de software modular: interfaces que respiran sobre papel blanco con la curiosidad del juego.',
    body: 'Construimos herramientas digitales con la calma táctil de la imprenta y geometría viva. Cada pieza evita el ruido visual para que pensar, leer y crear en pantalla vuelva a sentirse ligero.',
    nextId: 'proyectos',
    nextLabel: 'Ver nota relacionada: § 02 Proyectos →',
  },
  proyectos: {
    sec: '§ 02',
    ink: '#ffc400',
    title: 'Proyectos & Obras',
    preview:
      'Sistemas tipográficos en tiempo real, herramientas de lectura enfocada y cuadernos interactivos en la web.',
    body: 'Desde motores WebGL2 de semitono vivo hasta utilidades cotidianas para explorar idiomas y documentos sin fricción. Cada proyecto nace como un experimento jugable antes de volverse producto.',
    nextId: 'servicios',
    nextLabel: 'Ver nota relacionada: § 03 Servicios →',
  },
  servicios: {
    sec: '§ 03',
    ink: '#00c264',
    title: 'Servicios de Diseño e Ingeniería',
    preview:
      'Dirección creativa, ingeniería de diseño (WebGL / UI) e identidades interactivas hechas a medida.',
    body: 'Acompañamos a equipos y fundadores desde el concepto visual hasta el código de producción: sistemas de diseño propios, micro-interacciones físicas y páginas con voz propia.',
    nextId: 'contacto',
    nextLabel: 'Ver nota relacionada: § 04 Contacto →',
  },
  contacto: {
    sec: '§ 04',
    ink: '#0099ff',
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
const munariClipLayer = hasDOM
  ? document.getElementById('munari-clip-layer')
  : null;
const raunoGhost = hasDOM ? document.getElementById('rauno-ghost') : null;
const matuschakPreview = hasDOM
  ? document.getElementById('matuschak-preview')
  : null;
const matuschakDeck = hasDOM
  ? document.getElementById('matuschak-deck')
  : null;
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

  let activeStyleIdx = 0;
  let activeNavId = 'acerca';
  let hoveredNavPill = null;
  let raunoWarmTimer = 0;
  let raunoIsWarm = false;
  let mpIntentTimer = 0;
  let mpCooldownTimer = 0;
  let mpIsWarm = false;
  const stackedNoteIds = [];

  const navJumpBtn = document.getElementById('nav-lab-jump');
  const navPrevBtn = document.getElementById('nav-prev');
  const navNextBtn = document.getElementById('nav-next');
  const navToggleBtn = document.getElementById('nav-lab-toggle');
  const navDrawer = document.getElementById('nav-lab-drawer');
  const navCodeEl = document.getElementById('nav-active-code');
  const navTitleEl = document.getElementById('nav-active-title');

  // Arranca tejiendo en pleno Telar de Jacquard (cycle = 1.24 -> Amarillo Sol + Verde Hoja)
  // para que la primera "Tecté" se forme en amarillo (y ya formada si reducedMotion está activo)
  let time = reducedMotion ? 23.4 : 17.82;
  let lastFrame = performance.now();
  let rafId = 0;

  function computePillClipInset(pill, radiusPx) {
    if (!navInner || !pill) return `inset(0 100% 0 0 round ${radiusPx}px)`;
    const side = pill.parentElement;
    const totalW = navInner.offsetWidth;
    const totalH = navInner.offsetHeight;
    if (totalW <= 0 || totalH <= 0) {
      return `inset(0 100% 0 0 round ${radiusPx}px)`;
    }
    const left = (side ? side.offsetLeft : 0) + pill.offsetLeft;
    const top = (side ? side.offsetTop : 0) + pill.offsetTop;
    const right = Math.max(0, totalW - (left + pill.offsetWidth));
    const bottom = Math.max(0, totalH - (top + pill.offsetHeight));
    return `inset(${top}px ${right}px ${bottom}px ${left}px round ${radiusPx}px)`;
  }

  function syncMunariClip() {
    if (!munariClipLayer) return;
    if (NAV_STYLES[activeStyleIdx].id !== 'munari') return;
    const targetPill =
      hoveredNavPill ||
      navLinks.find((el) => el.dataset.nav === activeNavId) ||
      navLinks[0];
    if (!targetPill) return;
    munariClipLayer.style.clipPath = computePillClipInset(targetPill, 999);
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
    if (mpIsWarm) {
      apply(true);
    } else {
      mpIntentTimer = window.setTimeout(() => apply(false), 100);
    }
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
        setActiveNav(note.nextId);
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

  function setActiveNav(id) {
    activeNavId = id;
    for (const link of navLinks) {
      const isTarget = link.dataset.nav === id;
      link.classList.toggle('is-active', isTarget);
      if (isTarget && NAV_STYLES[activeStyleIdx].id === 'rauno') {
        link.classList.add('is-Morphing');
        window.setTimeout(() => link.classList.remove('is-Morphing'), 140);
      }
    }
    syncMunariClip();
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

    hideMatuschakPreview();
    hideRaunoGhost();
    renderMatuschakDeck();

    requestAnimationFrame(() => {
      measureBrandSlotOnly();
      syncMunariClip();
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
    heading.textContent = '5 estilos de navegación (1–5 o [ ])';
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

  document.addEventListener('pointerdown', (e) => {
    const lab = document.getElementById('nav-lab');
    if (lab && !lab.contains(e.target)) {
      setDrawerOpen(false);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '[') {
      applyNavStyle(activeStyleIdx - 1, true);
    } else if (e.key === ']') {
      applyNavStyle(activeStyleIdx + 1, true);
    } else if (e.key >= '1' && e.key <= '5') {
      applyNavStyle(Number(e.key) - 1, true);
    } else if (e.key === 'Escape') {
      setDrawerOpen(false);
      hideMatuschakPreview();
    }
  });

  for (const pill of navLinks) {
    pill.addEventListener('pointerenter', () => {
      hoveredNavPill = pill;
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (modeId === 'munari') {
        syncMunariClip();
      } else if (modeId === 'rauno') {
        showRaunoGhostOn(pill);
      } else if (modeId === 'matuschak') {
        openMatuschakPreviewFor(pill);
      }
    });

    pill.addEventListener('pointerleave', () => {
      if (hoveredNavPill === pill) hoveredNavPill = null;
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (modeId === 'munari') {
        syncMunariClip();
      } else if (modeId === 'matuschak') {
        hideMatuschakPreview();
      }
    });

    pill.addEventListener('click', (e) => {
      e.preventDefault();
      const id = pill.dataset.nav;
      setActiveNav(id);
      if (NAV_STYLES[activeStyleIdx].id === 'matuschak') {
        hideMatuschakPreview();
        stackMatuschakNote(id);
      }
    });
  }

  if (navInner) {
    navInner.addEventListener('pointerleave', () => {
      hoveredNavPill = null;
      syncMunariClip();
      hideRaunoGhost();
      hideMatuschakPreview();
    });
  }

  if (brandSlot) {
    brandSlot.addEventListener('pointerenter', () => {
      hoveredNavPill = null;
      syncMunariClip();
      hideRaunoGhost();
      hideMatuschakPreview();
    });
  }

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
    syncMunariClip();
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
      choreographer.stepViralMolnar(dt);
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
      if (navJumpBtn) {
        navJumpBtn.dataset.atNav = navVisible ? 'true' : 'false';
      }
      if (navVisible) {
        syncMunariClip();
        renderMatuschakDeck();
      } else {
        hideRaunoGhost();
        hideMatuschakPreview();
        renderMatuschakDeck();
      }
    }

    renderAtScroll(time, smoothScrollT);
    rafId = requestAnimationFrame(tick);
  }

  window.addEventListener('scroll', syncScrollTarget, { passive: true });
  window.addEventListener('resize', measureLayout, { passive: true });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      measureBrandSlotOnly();
      syncMunariClip();
    });
  }

  measureLayout();
  smoothScrollT = targetScrollT;
  renderAtScroll(time, smoothScrollT);
  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
  });
}
