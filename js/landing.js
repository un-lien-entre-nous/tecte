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
   Catálogo: 01–07 Finalistas + 08–12 Ronda 3 (voz literaria propia, en español)
   ============================================================================ */
const URL_LECTOR_1409 =
  'https://un-lien-entre-nous.github.io/mil-cuatrocientos-nueve/';
const URL_BITACORA = 'https://escritura.social/un-lien-entre-nous/';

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
    title: 'Atajos y Comando ⌘K',
    ref: 'teclado directo · finalista',
  },
  {
    id: 'sidenote',
    code: '04',
    title: 'Glosa e Hilo',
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
    ref: 'Finalista R2 · corrección limpia en carmín',
  },
  {
    id: 'density',
    code: '08',
    title: 'Regulador de Densidad',
    ref: 'R3 · de la acepción al texto completo',
  },
  {
    id: 'zettel',
    code: '09',
    title: 'Fichero Zettelkasten',
    ref: 'R3 · fichas enlazadas [1 → 1a → 1b]',
  },
  {
    id: 'pencil',
    code: '10',
    title: 'Margen de Lápiz',
    ref: 'R3 · un párrafo continuo + glosa al margen',
  },
  {
    id: 'script',
    code: '11',
    title: 'Libreto a Dos Voces ★',
    ref: 'Finalista R3 · diálogo USTED / TECTÉ',
  },
  {
    id: 'footnotes',
    code: '12',
    title: 'Aparato Crítico ★',
    ref: 'Finalista R3 · prólogo con llamadas [1]–[4]',
  },
];

const EDITORIAL_SECTIONS = {
  herramientas: {
    epigraph:
      '«El libro más hermoso y perfecto del mundo es un libro con solo páginas en blanco» — Ulises Carrión. Hurtado del adverbio latino <em>tēctē</em> (a cubierto, sin soltar prenda de más): lo que sigue después del blanco es lenguaje sin información mascada.',
    lead: 'Quizá «herramienta» sea una palabra aparatosa. Considere aquí medios —no mercancías ni resultados finales—, juguetes serios de esos que no se toman a juego sino como oficio para conseguir otra cosa.',
    entries: [
      {
        title: '1409 · Mil cuatrocientos nueve',
        tag: 'extensión y lector de bolsillo',
        html: `En lugar de escupirle una ventana emergente a mitad de la frase, limpia la maleza del sitio hasta dejar solo lo concreto —la lectura— y traduce palabras u oraciones ahí mismo, dentro del renglón; un toque devuelve el original. También vive como <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">lector web y móvil ↗</a>.`,
      },
      {
        title: 'Cartulina, fichas y pliegues',
        tag: 'medios de mesa',
        html: 'No todo pasa por un enchufe: cabe igual una manera decente de llevar fichas físicas de lectura o una plantilla en origami para doblar una hoja y sostenerlas en la mesa sin que se resbalen.',
      },
    ],
  },
  escritos: {
    epigraph:
      '«El libro más hermoso y perfecto del mundo es un libro con solo páginas en blanco» — Ulises Carrión. Hurtado del adverbio latino <em>tēctē</em> (a cubierto, sin soltar prenda de más): lo que sigue después del blanco es lenguaje sin información mascada.',
    lead: 'Tentativas breves que comprimen lo meramente cuantitativo —eso que «solo sirve»— antes de que la lengua retroceda ante su límite descriptivo. De estos apuntes salen a veces, casi por accidente, las herramientas.',
    entries: [
      {
        title: 'De Tecté',
        tag: 'textos de la casa',
        html: `Ensayos cortos, cuentos y discusiones cercanas al jaiku o a Augusto Monterroso, primos de nuestra <a class="inline-ext-link" href="${URL_BITACORA}" target="_blank" rel="noopener">bitácora literaria ↗</a>.`,
      },
      {
        title: 'Colaboradores',
        tag: 'autopublicación abierta',
        html: 'Los colaboradores son usted o cualquier peatón que envíe un texto propio. Solo se pide alergia al relleno y ganas de decir mucho con poco.',
      },
    ],
  },
};

const MATUSCHAK_NOTES = {
  raiz: {
    num: '0.',
    sec: '§ 00',
    short: 'Tecté',
    title: 'Tecté (hurtado del latín tēctē)',
    preview:
      'A cubierto, con cautela: reducir la información mascada a piezas breves antes de que se vuelva cartón mojado.',
    body: 'Tēctē es un adverbio latino: hablar veladamente, sin gastar pólvora en explicaciones que solo sirven. Si el libro perfecto de Ulises Carrión tiene las páginas en blanco, lo que escribimos encima más vale que sea breve.',
    links: [
      { id: 'herramientas', label: 'Pasar a § 01 Herramientas →' },
      { id: 'escritos', label: 'Pasar a § 02 Escritos →' },
    ],
  },
  herramientas: {
    num: '1.',
    sec: '§ 01',
    short: 'Herramientas',
    title: 'Herramientas (o medios, a falta de mejor nombre)',
    preview:
      'Juguetes serios con los que llegar a otra cosa: fichas de cartulina, origami de mesa y 1409.',
    body: 'Aquí no se guardan resultados cerrados, sino medios: sirve lo mismo una guía para gobernar fichas físicas, un pliegue de origami donde calzarlas sobre el escritorio, o un programa discreto como 1409.',
    htmlGloss: `Juguetes serios que sirven de medio y no de escaparate: de fichas físicas con su soporte en origami a <strong>1409</strong>, extensión y <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">lector de bolsillo ↗</a> que traduce en el mismo renglón sin ventanas encima.`,
    links: [{ id: '1409', label: 'Abrir ficha: § 01.1 · 1409 →' }],
  },
  '1409': {
    num: '1.1',
    sec: '§ 01.1',
    short: '1409',
    title: '1409 · Mil cuatrocientos nueve',
    preview:
      'Limpia el sitio para dejar solo lenguaje y traduce palabras u oraciones dentro del propio renglón.',
    body: 'Traductores sobran, pero casi todos le arrojan un recuadro encima del párrafo. 1409 cambia la palabra o la oración en su mismo sitio —un toque alterna original y traducción— e incluye lector propio para celular.',
    extUrl: URL_LECTOR_1409,
    extLabel: 'Probar Mil cuatrocientos nueve ↗',
    links: [{ id: 'escritos', label: 'Ir a § 02 Escritos →' }],
  },
  escritos: {
    num: '2.',
    sec: '§ 02',
    short: 'Escritos',
    title: 'Escritos (tentativas y autopublicación)',
    preview:
      'Textos breves de la casa y de cualquier peatón que quiera publicar sin relleno.',
    body: 'Espacio editorial donde suelen gestarse las futuras herramientas. Conviven allí los textos firmados por Tecté con los que envíe cualquier lector con la misma economía verbal.',
    htmlGloss: `Tentativas cercanas al jaiku o a Monterroso: conviven <a class="inline-ext-link" href="${URL_BITACORA}" target="_blank" rel="noopener">textos de la casa ↗</a> con la autopublicación abierta a cualquier <strong>colaborador</strong> que rehúya la información mascada.`,
    links: [
      { id: 'de_tecte', label: 'Abrir ficha: § 02.1 De Tecté →' },
      { id: 'colaboradores', label: 'Abrir ficha: § 02.2 Colaboradores →' },
    ],
  },
  de_tecte: {
    num: '2.1',
    sec: '§ 02.1',
    short: 'De Tecté',
    title: 'Escritos de Tecté',
    preview: 'Ensayos cortos, cuentos y quejas medidas desde la casa.',
    body: 'Piezas breves próximas al jaiku y a Monterroso donde intentamos decir aquello donde la lengua suele tropezar con su límite descriptivo.',
    extUrl: URL_BITACORA,
    extLabel: 'Leer cuaderno literario actual ↗',
    links: [{ id: 'colaboradores', label: 'Ver § 02.2 Colaboradores →' }],
  },
  colaboradores: {
    num: '2.2',
    sec: '§ 02.2',
    short: 'Colaboradores',
    title: 'Colaboradores (cualquier peatón)',
    preview:
      'Autopublicación abierta al público, sin comité solemne ni paja cuantitativa.',
    body: 'Aquí los colaboradores son todo el público: cualquiera que envíe un texto orientado a esta misma brevedad aparece junto a los demás. Un vínculo entre nosotros.',
    links: [{ id: 'herramientas', label: 'Volver a § 01 Herramientas →' }],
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
const editorialSheet = hasDOM
  ? document.getElementById('editorial-sheet')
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

  // Arranca en 11 · Libreto a Dos Voces ★ (justo al lado de 12 · Aparato Crítico ★)
  let activeStyleIdx = 10;
  let activeNavId = 'herramientas';
  let hoveredNavPill = null;
  let raunoWarmTimer = 0;
  let raunoIsWarm = false;
  let mpIntentTimer = 0;
  let mpCooldownTimer = 0;
  let mpIsWarm = false;
  let sidenoteCurrentId = '';
  let sidenotePinnedId = 'herramientas';
  let sidenoteSwapTimer = 0;
  let editorialSwapTimer = 0;
  const stackedNoteIds = ['raiz', 'herramientas'];

  let cmdOpen = false;
  let cmdFocusIdx = 0;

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
      if (txtEl) {
        if (note.htmlGloss) txtEl.innerHTML = note.htmlGloss;
        else txtEl.textContent = note.body;
      }
    };

    sidenoteGloss.style.pointerEvents = 'auto';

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

  function renderEditorialSheet(animateSwap = false) {
    if (!editorialSheet) return;
    const modeId = NAV_STYLES[activeStyleIdx].id;
    const show =
      navVisible && (modeId === 'rauno' || modeId === 'command');
    editorialSheet.hidden = !show;
    if (!show) return;

    const sec =
      EDITORIAL_SECTIONS[activeNavId] || EDITORIAL_SECTIONS.herramientas;
    const paint = () => {
      const entriesHtml = sec.entries
        .map(
          (en) => `
          <article class="editorial-entry">
            <div class="editorial-entry-head">
              <h3 class="editorial-entry-title">${en.title}</h3>
              <span class="editorial-entry-tag">${en.tag}</span>
            </div>
            <p>${en.html}</p>
          </article>
        `
        )
        .join('');

      editorialSheet.innerHTML = `
        <p class="editorial-epigraph">${sec.epigraph}</p>
        <p class="editorial-lead">${sec.lead}</p>
        <div class="editorial-entries">${entriesHtml}</div>
      `;
    };

    if (!animateSwap) {
      paint();
    } else {
      clearTimeout(editorialSwapTimer);
      editorialSheet.classList.add('is-switching');
      editorialSwapTimer = window.setTimeout(() => {
        paint();
        editorialSheet.classList.remove('is-switching');
      }, 75);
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

      card.append(top, h3, p);
      if (note.extUrl) {
        const extA = document.createElement('a');
        extA.href = note.extUrl;
        extA.target = '_blank';
        extA.rel = 'noopener';
        extA.className = 'matuschak-note-link';
        extA.textContent = note.extLabel;
        card.appendChild(extA);
      }
      for (const lnk of note.links || []) {
        const linkBtn = document.createElement('button');
        linkBtn.type = 'button';
        linkBtn.className = 'matuschak-note-link';
        linkBtn.textContent = lnk.label;
        linkBtn.addEventListener('click', () => {
          stackMatuschakNote(lnk.id);
          if (lnk.id === 'herramientas' || lnk.id === 'escritos') {
            setActiveNav(lnk.id, false);
          }
        });
        card.appendChild(linkBtn);
      }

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
     05 · FINALISTA R1: FRASE TELESCÓPICA (tono cortés, seco y sin relleno)
     ========================================================================== */
  const teleOpenSet = new Set();

  const TELE_TREE = [
    'Por favor, no busque más abajo: Tecté —hurtado del latín ',
    {
      id: 'tecte_lat',
      label: 'tēctē',
      children: ['tēctē, hablar a cubierto y sin gastar palabras de sobra'],
    },
    '— deja la hoja en ',
    {
      id: 'blanco',
      label: 'blanco',
      children: [
        'blanco, detrás de aquel libro sin tinta que pedía Ulises Carrión antes de cederle sitio solo al lenguaje,',
      ],
    },
    ' y reduce la información mascada a ',
    {
      id: 'escritos',
      label: 'escritos',
      children: [
        'escritos breves —firmados ',
        {
          id: 'de_tecte',
          label: 'en casa',
          children: [
            'en casa, entre la tentativa, el jaiku y ',
            {
              extUrl: URL_BITACORA,
              label: 'nuestro cuaderno ↗',
            },
          ],
        },
        ' o enviados por ',
        {
          id: 'colaboradores',
          label: 'colaboradores',
          children: [
            'colaboradores, cualquier peatón que autopublique aquí un texto propio sin paja cuantitativa',
          ],
        },
        '—',
      ],
    },
    ' y ',
    {
      id: 'herramientas',
      label: 'herramientas',
      children: [
        'herramientas que son medios y no mercancías —de un pliegue en origami para calzar fichas de cartulina a ',
        {
          id: '1409',
          label: '1409',
          children: [
            '1409, juguete serio y ',
            {
              extUrl: URL_LECTOR_1409,
              label: 'lector de bolsillo ↗',
            },
            ' que traduce palabras y oraciones dentro del mismo renglón sin escupirle ventanas encima',
          ],
        },
        '—',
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

      if (node.extUrl) {
        const a = document.createElement('a');
        a.href = node.extUrl;
        a.target = '_blank';
        a.rel = 'noopener';
        a.className = 'inline-ext-link';
        a.textContent = node.label;
        container.appendChild(a);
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
     06 · FINALISTA R2: SENDEROS QUE SE BIFURCAN (voz de usted, corte seco)
     ========================================================================== */
  const BORGES_GRAPH = {
    root: {
      opening:
        'Por favor, considere que el resto de la página se dejó vacío a propósito. Tecté procede del adverbio latino tēctē: hablar a cubierto, ahorrándose lo que sobra.',
      forks: [
        { label: '¿Por qué dejar casi toda la hoja en blanco?', next: 'carrion' },
        { label: '¿Qué lleva usted en esa maleta de herramientas?', next: 'herramientas' },
        { label: '¿Quién publica en los escritos?', next: 'escritos' },
      ],
    },
    carrion: {
      reply:
        'Ulises Carrión advertía que todo libro del arte nuevo persigue aquel libro de blancura absoluta, del mismo modo que todo poema busca el silencio. Como todavía necesitamos palabras, intentamos que lo meramente cuantitativo —eso que solo sirve— no se vuelva cartón mojado.',
      forks: [
        { label: 'Enséñeme entonces esas herramientas', next: 'herramientas' },
        { label: 'Prefiero ver los escritos y colaboradores', next: 'escritos' },
      ],
    },
    herramientas: {
      reply:
        'Son medios, nunca mercancías cerradas; juguetes serios de esos que se toman como oficio. Cabe igual una forma sensata de ordenar fichas de cartulina, un pliegue de origami para sostenerlas en la mesa, o 1409.',
      forks: [
        { label: '¿Qué hace distinto a 1409 frente a tanto traductor?', next: '1409' },
        { label: 'Ir a los escritos donde surgen estas tentativas', next: 'escritos' },
      ],
    },
    '1409': {
      reply:
        'No le arroja ventanitas en la cara. Limpia el sitio para dejar solo el texto y traduce palabras u oraciones ahí mismo, dentro del renglón; otro toque devuelve el original. Para llevar esa libertad en el bolsillo existe Mil cuatrocientos nueve.',
      forks: [
        { label: 'Abrir el lector Mil cuatrocientos nueve ↗', action: 'open1409' },
        { label: 'Pasar a los escritos y colaboradores', next: 'escritos' },
        { label: 'Empezar de nuevo ↺', action: 'reset' },
      ],
    },
    escritos: {
      reply:
        'Es un espacio de tentativas breves —cercanas al jaiku o a Monterroso— de donde a veces salen las herramientas. Conviven textos de la casa con los enviados por colaboradores.',
      forks: [
        { label: '¿Quién cuenta como colaborador?', next: 'colaboradores' },
        { label: 'Asomarse a la bitácora literaria actual ↗', action: 'openBlog' },
        { label: 'Ver la maleta de herramientas (1409)', next: 'herramientas' },
      ],
    },
    colaboradores: {
      reply:
        'Usted o cualquier peatón. La autopublicación está abierta a quien envíe un texto propio con una sola manía en común: rehuir la información mascada y decir mucho con poco.',
      forks: [
        { label: 'Conocer el traductor 1409', next: '1409' },
        { label: 'Abrir el taller tipográfico de 25 movimientos ↗', action: 'lab' },
        { label: 'Empezar de nuevo ↺', action: 'reset' },
      ],
    },
  };

  let borgesHistory = [];
  let borgesCurrentNode = 'root';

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
      btn.textContent = fork.label;

      btn.addEventListener('click', () => {
        if (fork.action === 'open1409') {
          window.open(URL_LECTOR_1409, '_blank', 'noopener');
          return;
        }
        if (fork.action === 'openBlog') {
          window.open(URL_BITACORA, '_blank', 'noopener');
          return;
        }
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
     07 · FINALISTA R2: PRUEBA DE ERRATAS ‸ (tacha el molde y deja Tecté)
     ========================================================================== */
  const PROOF_REVISIONS = [
    {
      id: 'r1',
      code: '‸¹',
      draft: 'presentamos una página llena de información útil',
      revised:
        'abreviamos la información mascada —al modo del latín tēctē y del libro sin tinta de Ulises Carrión—',
      noteHtml:
        '<strong>‸¹ Acepción —</strong> <em>Tēctē</em> (latín): a cubierto, con reserva. Cuando la lengua topa con su límite descriptivo, conviene callar a tiempo.',
    },
    {
      id: 'r2',
      code: '‸²',
      draft: 'ofrecemos productos digitales',
      revised:
        'guardamos medios y juguetes serios, desde un soporte en origami para fichas de cartulina hasta la traducción en el renglón de 1409',
      noteHtml: `<strong>‸² Herramientas —</strong> <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 · Mil cuatrocientos nueve ↗</a> limpia la página y traduce sin escupir ventanas emergentes.`,
    },
    {
      id: 'r3',
      code: '‸³',
      draft: 'mantenemos un boletín oficial',
      revised:
        'abrimos tentativas breves firmadas en casa o autopublicadas por cualquier peatón colaborador',
      noteHtml: `<strong>‸³ Escritos —</strong> Ensayos cortos, jaikus y textos abiertos al público (vea mientras tanto <a class="inline-ext-link" href="${URL_BITACORA}" target="_blank" rel="noopener">nuestro cuaderno ↗</a>).`,
    },
  ];
  const acceptedProofs = new Set(['r1', 'r2', 'r3']);

  function renderProof() {
    if (!proofManuscript || !proofMargin) return;
    proofManuscript.innerHTML = '';

    const segments = [
      'En esta hoja casi vacía ',
      PROOF_REVISIONS[0],
      ', ',
      PROOF_REVISIONS[1],
      ' y ',
      PROOF_REVISIONS[2],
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

      if (!isAccepted) {
        const draftBtn = document.createElement('button');
        draftBtn.type = 'button';
        draftBtn.className = 'proof-draft-btn';
        draftBtn.title = 'Aplicar corrección en carmín';
        draftBtn.innerHTML = `${seg.draft}<span class="proof-draft-caret">${seg.code}</span>`;
        draftBtn.addEventListener('click', () => {
          acceptedProofs.add(seg.id);
          renderProof();
        });
        wrap.appendChild(draftBtn);
      } else {
        const ins = document.createElement('span');
        ins.className = 'proof-inserted';
        ins.textContent = seg.revised;
        wrap.appendChild(ins);

        const caret = document.createElement('button');
        caret.type = 'button';
        caret.className = 'proof-caret-btn';
        caret.textContent = '↺';
        caret.title = `Ver el molde descartado («${seg.draft}»)`;
        caret.addEventListener('click', () => {
          acceptedProofs.delete(seg.id);
          renderProof();
        });
        wrap.appendChild(caret);
      }

      proofManuscript.appendChild(wrap);
    }

    const activeNotes = PROOF_REVISIONS.filter((r) => acceptedProofs.has(r.id))
      .map(
        (r) =>
          `<div>${r.noteHtml} <span class="proof-cut-quote">(${r.draft})</span></div>`
      )
      .join('');

    proofMargin.innerHTML = `
      ${activeNotes}
      <div class="proof-margin-meta">galera corregida en carmín · ${acceptedProofs.size}/3 enmiendas aplicadas (pulse ↺ para ver el molde tachado)</div>
    `;
  }
  renderProof();

  /* ==========================================================================
     08 · R3: REGULADOR DE DENSIDAD (4 escalas con filo literario)
     ========================================================================== */
  const DENSITY_LEVELS = [
    { label: 'acepción', mode: 'etym' },
    { label: 'una línea', mode: 'sentence' },
    { label: 'dos bolsillos', mode: 'two' },
    { label: 'prólogo', mode: 'full' },
  ];
  let densityIdx = 2;
  let densityTimer = 0;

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

    if (mode === 'etym') {
      const p = document.createElement('p');
      p.className = 'density-haiku';
      p.textContent = 'Tēctē (adv. lat.): a cubierto, sin decir de más.';
      densityBody.appendChild(p);
      return;
    }

    if (mode === 'sentence') {
      const p = document.createElement('p');
      p.className = 'density-sentence';
      p.textContent =
        'Como aún no alcanzamos aquel libro en blanco de Ulises Carrión, aquí comprimimos lo que «solo sirve» en tentativas breves y juguetes serios.';
      densityBody.appendChild(p);
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'density-paragraphs';

    if (mode === 'two') {
      wrap.innerHTML = `
        <p><strong>Herramientas —</strong> Medios, no mercancías: sirve igual un método para ordenar fichas de cartulina, una hoja doblada en origami para sostenerlas en la mesa, o <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 · Mil cuatrocientos nueve ↗</a>, que limpia la página y traduce palabras u oraciones dentro del mismo renglón sin ventanas emergentes.</p>
        <p><strong>Escritos —</strong> Tentativas breves cercanas al jaiku o a Monterroso donde suelen gestarse las herramientas: textos <a class="inline-ext-link" href="${URL_BITACORA}" target="_blank" rel="noopener">de la casa ↗</a> junto a los que autopublique cualquier peatón colaborador con alergia al relleno.</p>
      `;
    } else {
      wrap.innerHTML = `
        <p>Por favor, considere que el resto de esta página quedó en blanco a propósito. Ulises Carrión sostenía que el libro más hermoso y perfecto del mundo es uno con solo páginas en blanco, igual que todo poema persigue el silencio. <strong>Tecté</strong> —hurtado del latín <em>tēctē</em>, hablar con reserva— se queda con lo único que sigue después del blanco: el lenguaje, antes de que la información mascada lo vuelva cartón mojado.</p>
        <p>En <strong>Escritos</strong> se autopublican ideas breves: las firmadas desde Tecté y las que envíe cualquier lector o desconocido que comparta esa economía verbal. Casi siempre, de una nota escrita allí termina saliendo algún artefacto.</p>
        <p>En <strong>Herramientas</strong> (a falta de palabra menos aparatosa) guardamos medios y no resultados finales: desde cómo llevar fichas físicas de lectura con un soporte plegado en origami, hasta <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 · Mil cuatrocientos nueve ↗</a>, extensión y lector de bolsillo que traduce ahí mismo en el renglón sin taparle la lectura. Disculpe, ya me extendí.</p>
      `;
    }
    densityBody.appendChild(wrap);
  }
  initDensity();

  /* ==========================================================================
     09 · R3: FICHERO ZETTELKASTEN (fichas de cartulina en prosa seca)
     ========================================================================== */
  const ZETTEL_SLIPS = {
    '1': {
      code: 'Ficha 1 · Tecté (adv. lat. tēctē)',
      parts: [
        'Por favor, repare en que la hoja está casi vacía adrede: tras el libro en blanco de Ulises Carrión queda el lenguaje sin paja cuantitativa, repartido en ',
        { ref: '1a', label: '1a · herramientas' },
        ' y ',
        { ref: '1b', label: '1b · escritos' },
        '.',
      ],
    },
    '1a': {
      code: 'Ficha 1a · Herramientas (medios, no mercancías)',
      parts: [
        'Juguetes serios que se toman como oficio para conseguir otra cosa: vea ',
        { ref: '1a1', label: '1a1 · fichas y origami' },
        ' o el traductor sin ventanitas ',
        { ref: '1a2', label: '1a2 · 1409' },
        '. Regresar a ',
        { ref: '1', label: '1 · inicio' },
        '.',
      ],
    },
    '1a1': {
      code: 'Ficha 1a1 · Cartulina y origami de mesa',
      parts: [
        'Como esta misma ficha: una herramienta puede ser un criterio para gobernar tarjetas físicas de lectura o una plantilla en origami donde calzarlas sobre el escritorio. Vea también ',
        { ref: '1a2', label: '1a2 · 1409' },
        '.',
      ],
    },
    '1a2': {
      code: 'Ficha 1a2 · 1409 (Mil cuatrocientos nueve)',
      parts: [
        'Limpia la maleza del sitio para dejar solo lo concreto y traduce palabras u oraciones dentro del propio renglón. Incluye ',
        { extUrl: URL_LECTOR_1409, label: 'lector de bolsillo ↗' },
        '. Pasar a ',
        { ref: '1b', label: '1b · escritos' },
        '.',
      ],
    },
    '1b': {
      code: 'Ficha 1b · Escritos (tentativas breves)',
      parts: [
        'Donde a veces, por accidente, nacen las herramientas. Conviven textos ',
        { ref: '1b1', label: '1b1 · de la casa' },
        ' con la autopublicación abierta de ',
        { ref: '1b2', label: '1b2 · colaboradores' },
        '.',
      ],
    },
    '1b1': {
      code: 'Ficha 1b1 · De Tecté',
      parts: [
        'Ensayos cortos, cuentos y apuntes cercanos al jaiku o a Augusto Monterroso (asómese a ',
        { extUrl: URL_BITACORA, label: 'nuestro cuaderno ↗' },
        '). Ver ',
        { ref: '1b2', label: '1b2 · colaboradores' },
        '.',
      ],
    },
    '1b2': {
      code: 'Ficha 1b2 · Colaboradores (cualquier peatón)',
      parts: [
        'El público entero: cualquiera que envíe un texto con la misma alergia a la información mascada aparece publicado aquí. Volver a ',
        { ref: '1', label: '1 · inicio' },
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
      } else if (part.extUrl) {
        const a = document.createElement('a');
        a.href = part.extUrl;
        a.target = '_blank';
        a.rel = 'noopener';
        a.className = 'inline-ext-link';
        a.textContent = part.label;
        p.appendChild(a);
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
     10 · R3: MARGEN DE LÁPIZ (prosa cortés + escolio seco al margen)
     ========================================================================== */
  const PENCIL_NOTES = {
    tecte: {
      head: 'Escolio · Latín tēctē',
      html: '“A cubierto, con cautela. Ulises Carrión decía que todo libro del arte nuevo busca aquel libro de páginas en blanco; cuando toca escribir, más vale no estorbar.”',
    },
    herramientas: {
      head: 'Escolio · Medios y juguetes serios',
      html: '“No son mercancías cerradas sino medios con los que llegar a otra cosa: desde fichas físicas de cartulina hasta una hoja doblada en origami para sostenerlas.”',
    },
    '1409': {
      head: 'Escolio · 1409 (Mil cuatrocientos nueve)',
      html: `“Limpia el sitio para dejar solo lenguaje y traduce palabras u oraciones dentro del mismo renglón, sin ventanas encima. Incluye <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">lector de bolsillo ↗</a>.”`,
    },
    escritos: {
      head: 'Escolio · Tentativas y peatones',
      html: `“Textos breves cercanos al jaiku o a Monterroso: conviven <a class="inline-ext-link" href="${URL_BITACORA}" target="_blank" rel="noopener">los de la casa ↗</a> con los que envíe cualquier colaborador desconocido.”`,
    },
  };
  let activePencilKey = '1409';
  let pencilTimer = 0;

  function initPencil() {
    if (!pencilText) return;
    pencilText.innerHTML = '';
    const pieces = [
      'Considere usted que, bajo el adverbio hurtado ',
      { key: 'tecte', text: 'tēctē' },
      ', esta hoja en blanco solo admite lo que no sobra: ',
      { key: 'herramientas', text: 'medios de papel o de bolsillo' },
      ' como el traductor en el renglón ',
      { key: '1409', text: '1409' },
      ', y un rincón abierto de ',
      { key: 'escritos', text: 'escritos propios y de colaboradores' },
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
      pencilNote.innerHTML = `<span class="pencil-note-head">${item.head}</span>${item.html}`;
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
     11 · FINALISTA R3: LIBRETO A DOS VOCES (tono «Muestre todos los dedos»)
     ========================================================================== */
  const SCRIPT_SCENES = {
    blanco: {
      ask: '¿Se les olvidó terminar la página o por qué está todo vacío?',
      answerHtml:
        'Ulises Carrión decía que el libro más hermoso y perfecto del mundo es uno con solo páginas en blanco, del mismo modo que todo poema busca el silencio. Como todavía no alcanzamos semejante perfección, dejamos apenas lo que sigue después del blanco: lenguaje sin información mascada. <em>Tecté</em> es un adverbio hurtado del latín (<em>tēctē</em>): hablar a cubierto, ahorrándose lo que «solo sirve» antes de que la lengua tropiece con su límite descriptivo.',
    },
    herramientas: {
      ask: '¿Y qué lleva usted en esa maleta de «herramientas»?',
      answerHtml:
        'Quizá «herramienta» sea una palabra demasiado aparatosa. Digamos medios —no resultados ni mercancías—, juguetes serios de esos que no se toman a juego sino como oficio: cabe igual una manera decente de ordenar fichas de cartulina, un pliegue de origami para sostenerlas sobre la mesa sin que se caigan, o <strong>1409</strong>.',
    },
    catorce: {
      ask: 'Traductores sobran. ¿Qué tiene ese 1409 que no sea humo?',
      answerHtml: `Sobran los que le escupen una ventanita encima del párrafo cada vez que usted tropieza con otro idioma. <strong>1409</strong> limpia la maleza del sitio para dejar solo lo concreto —la lectura— y traduce la palabra o la oración ahí mismo, dentro del renglón; un toque más y regresa al original. Para llevar esa libertad en el bolsillo tiene su propio lector web y móvil: <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">Mil cuatrocientos nueve ↗</a>.`,
    },
    escritos: {
      ask: '¿Y en los escritos quién manda?',
      answerHtml: `Nadie en particular. Hay tentativas breves de la casa —cercanas al jaiku o a Monterroso, primas de <a class="inline-ext-link" href="${URL_BITACORA}" target="_blank" rel="noopener">este cuaderno ↗</a>, de donde a veces por accidente brota alguna herramienta— y también autopublicación abierta. Los colaboradores son usted o cualquier peatón que envíe un texto propio sin relleno cuantitativo. Disculpe, ya hablé de más.`,
    },
  };

  let scriptLog = [
    {
      speaker: 'TECTÉ.',
      isTecte: true,
      html: 'Pase usted. No busque más abajo: el resto de la hoja se dejó en blanco a propósito.',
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
      if (cue.html) speech.innerHTML = cue.html;
      else speech.textContent = cue.text;
      row.append(sp, speech);
      scriptLines.appendChild(row);
    }

    scriptPrompt.innerHTML = '';
    const sp = document.createElement('span');
    sp.className = 'script-speaker';
    sp.textContent = 'USTED.';

    const choices = document.createElement('div');
    choices.className = 'script-choices';

    const remaining = Object.keys(SCRIPT_SCENES).filter(
      (k) => !scriptAsked.has(k)
    );

    if (remaining.length === 0) {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'script-choice';
      resetBtn.textContent = '(pause la entrevista y empiece de nuevo ↺)';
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
          scriptLog.push({ speaker: 'USTED.', isTecte: false, text: sc.ask });
          scriptLog.push({
            speaker: 'TECTÉ.',
            isTecte: true,
            html: sc.answerHtml,
          });
          renderScript();
          if (scriptStage) {
            requestAnimationFrame(() => {
              scriptStage.scrollTo({
                top: scriptStage.scrollHeight,
                behavior: reducedMotion ? 'auto' : 'smooth',
              });
            });
          }
        });
        choices.appendChild(btn);
      }
    }

    scriptPrompt.append(sp, choices);
  }
  renderScript();

  /* ==========================================================================
     12 · FINALISTA R3: APARATO CRÍTICO (prólogo estilo «Tentativa» con [1]–[4])
     ========================================================================== */
  const FOOTNOTES_DATA = [
    {
      num: '1',
      word: 'blanco',
      noteHtml:
        '<em>«El libro más hermoso y perfecto del mundo es un libro con solo páginas en blanco, del mismo modo que el lenguaje más completo es el que está más allá de todo lo que las palabras de un hombre pueden decir»</em> (Ulises Carrión). Como aún no llegamos al silencio entero, lo que queda sobre el papel es únicamente lenguaje.',
    },
    {
      num: '2',
      word: 'tēctē',
      noteHtml:
        'Adverbio hurtado del latín (de <em>tegō</em>, cubrir o resguardar): hablar veladamente, con cautela. Cuando una verdad no cabe en explicaciones utilitarias, más vale abreviar —cerca del jaiku o de Augusto Monterroso— antes de que la frase se vuelva cartón mojado.',
    },
    {
      num: '3',
      word: 'escritos',
      noteHtml: `Lugar donde se autopublican ideas breves antes de que algunas se vuelvan artefactos. Conviven textos de Tecté (vea mientras tanto <a class="inline-ext-link" href="${URL_BITACORA}" target="_blank" rel="noopener">este cuaderno ↗</a>) con los que envíe cualquier peatón colaborador que rehúya el relleno.`,
    },
    {
      num: '4',
      word: 'herramientas',
      noteHtml: `Medios —no productos finales—, juguetes serios con los que conseguir otra cosa: desde cómo gobernar unas fichas físicas de cartulina con un soporte plegado en origami, hasta <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 · Mil cuatrocientos nueve ↗</a>, extensión y lector de bolsillo que limpia el sitio y traduce palabras u oraciones dentro del mismo renglón sin ventanas emergentes.`,
    },
  ];
  const openFootnotes = new Set(['1', '2', '3', '4']);

  function renderFootnotes() {
    if (!footnotesStem || !footnotesApparatus) return;
    footnotesStem.innerHTML = '';

    const parts = [
      'Por favor, considere que esta página se detiene al borde del ',
      FOOTNOTES_DATA[0],
      ' a propósito: Tecté procede del latín ',
      FOOTNOTES_DATA[1],
      ' y prefiere comprimir aquello que solo sirve —lo cuantitativo, la información mascada— en dos tentativas breves: ',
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
      btn.innerHTML = `${part.word}<sup>[${part.num}]</sup>`;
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
      row.innerHTML = `<span class="fn-num">[${item.num}]</span><p>${item.noteHtml}</p>`;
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
        id: 'herramientas',
        label: 'Ir a Herramientas (1409, fichas y origami)',
        hint: '1',
        run: () => {
          setActiveNav('herramientas', true);
          closeCommandPalette();
        },
      },
      {
        id: 'abrir-1409',
        label: 'Abrir lector 1409 · Mil cuatrocientos nueve ↗',
        hint: '1409',
        run: () => {
          closeCommandPalette();
          window.open(URL_LECTOR_1409, '_blank', 'noopener');
        },
      },
      {
        id: 'escritos',
        label: 'Ir a Escritos (De Tecté y Colaboradores)',
        hint: '2',
        run: () => {
          setActiveNav('escritos', true);
          closeCommandPalette();
        },
      },
      {
        id: 'open-lab',
        label: 'Abrir taller tipográfico (25 movimientos) ↗',
        hint: 'Taller',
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
    const changed = activeNavId !== id;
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
    renderEditorialSheet(changed && !viaKeyboard);
    syncSidenoteGloss();
  }

  function syncLiteraryStagesVisibility() {
    const modeId = NAV_STYLES[activeStyleIdx].id;
    renderEditorialSheet(false);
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
      e.key <= '2' &&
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
