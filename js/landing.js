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

const HERO_BACKGROUNDS = [
  {
    code: '00',
    title: 'Periódico 1922',
    cat: 'Referencia original',
    src: 'assets/newspaper-1922.jpg?v=2',
    pos: 'center 22%',
    isRawNewspaper: true,
  },
  // Ulises Carrión · Finalistas previas (encuadre ceñido, blanco puro)
  { code: '01', title: 'ART IS · Postales 1', cat: 'Carrión · Arte Correo', src: 'assets/hero-01-artis.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '02', title: 'Ephemera Nº 6 y 7', cat: 'Carrión · Ephemera', src: 'assets/ephemera-6-7-blanco.jpg?v=2', pos: 'center center', isRawNewspaper: true },
  { code: '03', title: 'E.A.M.I.S. · Sobres 3', cat: 'Carrión · E.A.M.I.S.', src: 'assets/hero-15-eamis.jpg?v=2', pos: 'center center', isRawNewspaper: true },
  // Clemente Padín · Los Huevos del Plata (pliegos horizontales tipo periódico)
  { code: '04', title: 'Huevos nº 4 · Collage', cat: 'Padín · Los Huevos del Plata', src: 'assets/hero-curated/04-huevos4-collage.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '05', title: 'Huevos nº 4 · Portada', cat: 'Padín · Los Huevos del Plata', src: 'assets/hero-curated/05-huevos4-portada.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '06', title: 'Huevos nº 2–3 · Huidobro', cat: 'Padín · Creacionismo', src: 'assets/hero-curated/06-huevos23-huidobro.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '07', title: 'Huevos nº 2–3 · Columnas', cat: 'Padín · Los Huevos del Plata', src: 'assets/hero-curated/07-huevos23-columnas.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '08', title: 'Huevos nº 2–3 · Librería', cat: 'Padín · Los Huevos del Plata', src: 'assets/hero-curated/08-huevos23-libreria.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '09', title: 'Huevos nº 0 · Pliego A', cat: 'Padín · Pliego desplegado', src: 'assets/hero-curated/09-huevos0-pliego-a.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '10', title: 'Huevos nº 0 · Pliego B', cat: 'Padín · Pliego desplegado', src: 'assets/hero-curated/10-huevos0-pliego-b.jpg', pos: 'center center', isRawNewspaper: true },
  // Ulises Carrión · Other Books and So + Arte Correo
  { code: '11', title: 'Other Books and So · Cat. 3', cat: 'Carrión · Ámsterdam 1976', src: 'assets/hero-curated/11-obas-cat3-postal.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '12', title: 'Other Books and So · Archivo', cat: 'Carrión · Ámsterdam 1976', src: 'assets/hero-curated/12-obas-cat3-archivo.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '13', title: 'ART IS · Postales 2', cat: 'Carrión · Arte Correo', src: 'assets/hero-curated/13-artis-postales2.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '14', title: 'Ephemera Nº 4 y 5 (Padín)', cat: 'Carrión + Padín', src: 'assets/hero-curated/14-ephemera-4-5-padin.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '15', title: 'Ephemera Nº 12 + Índice', cat: 'Carrión · Ephemera', src: 'assets/hero-curated/15-ephemera-12-indice.jpg', pos: 'center center', isRawNewspaper: true },
  // Poesía Visual, Imprenta y Vanguardia · Kaldron, Campo Grafico (Munari), OVUM 10
  { code: '16', title: 'Kaldron nº 15 · Diagramas', cat: 'Poesía visual · 1982', src: 'assets/hero-curated/16-kaldron15-diagramas.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '17', title: 'Kaldron nº 15 · Periódico', cat: 'Poesía visual · 1982', src: 'assets/hero-curated/17-kaldron15-periodico.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '18', title: 'Campo Grafico · Diario', cat: 'Milán · 1935–38 (Munari)', src: 'assets/hero-curated/18-campo-grafico-diario.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '19', title: 'Campo Grafico · Imprenta', cat: 'Milán · 1935 (Munari)', src: 'assets/hero-curated/19-campo-grafico-imprenta.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '20', title: 'OVUM 10 · Poema/Proceso', cat: 'Padín · Montevideo 1969', src: 'assets/hero-curated/20-ovum1-poema-proceso.jpg', pos: 'center center', isRawNewspaper: true },
  // Tanda 2 · Más OVUM 10, Other Books and So y Poegraphy (en la línea de 20, 03 y 11)
  { code: '21', title: 'OVUM 10 nº 10 · Exposición', cat: 'Padín · Nueva Poesía 1972', src: 'assets/hero-curated/21-ovum10-exposicion.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '22', title: 'OVUM 10 nº 2 · Diagramas', cat: 'Padín · J-C. Moineau 1970', src: 'assets/hero-curated/22-ovum2-diagramas.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '23', title: 'OVUM 10 nº 4 · ¿Arte?', cat: 'Padín · Poesía concreta 1970', src: 'assets/hero-curated/23-ovum4-arte-concreto.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '24', title: 'OVUM 10 nº 8 · Círculos', cat: 'Padín · Hans Clavin 1971', src: 'assets/hero-curated/24-ovum8-circulos-mapa.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '25', title: 'OVUM 10 nº 7 · Circular', cat: 'Padín · Montevideo 1971', src: 'assets/hero-curated/25-ovum7-poema-circular.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '26', title: 'OVUM 10 nº 6 · Asamblea', cat: 'Padín · Julien Blaine 1971', src: 'assets/hero-curated/26-ovum6-asamblea.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '27', title: 'Bentivoglio · Stamp-poems', cat: 'Poegraphy · 1978', src: 'assets/hero-curated/27-bentivoglio-stamps.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '28', title: 'Exposición Nueva Poesía', cat: 'Galería U · OVUM 10 (1969)', src: 'assets/hero-curated/28-nueva-poesia-1969.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '29', title: 'Other Books and So · Cat. 1', cat: 'Carrión · Otoño 1975', src: 'assets/hero-curated/29-obas-cat1-1975.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '30', title: 'Other Books and So · 4 Perf.', cat: 'Carrión · Ámsterdam 1977', src: 'assets/hero-curated/30-obas-performances.jpg', pos: 'center center', isRawNewspaper: true },
  // Tanda 3 · Bentivoglio (OBAS), OVUM 10 (nº 1, 2, 3, 5, 7, 8, 10) y Centro Tool
  { code: '34', title: 'Bentivoglio · OBAS 1978', cat: 'Other Books and So · Ámsterdam', src: 'assets/hero-curated/34-bentivoglio-obas-78.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '35', title: 'Bentivoglio · Tarjetas', cat: 'Poegraphy · 1978', src: 'assets/hero-curated/35-bentivoglio-tarjetas.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '36', title: 'OVUM 10 · Diarios 1972', cat: 'Padín · Poesía Concreta', src: 'assets/hero-curated/36-ovum10-diarios-72.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '37', title: 'OVUM 10 · Al pie de la letra', cat: 'Padín · El País 1972', src: 'assets/hero-curated/37-ovum10-pie-de-letra.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '38', title: 'OVUM 10 nº 1 · Permutación', cat: 'Padín · Sitta / Arcelli 1969', src: 'assets/hero-curated/38-ovum1-permutacion-libros.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '39', title: 'OVUM 10 · Un volant', cat: 'Padín · Caligrama y diagrama', src: 'assets/hero-curated/39-ovum-volant-diagrama.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '40', title: 'OVUM 10 nº 5 · Padín / Perfetti', cat: 'Padín · Texto 69 / Spring-Time', src: 'assets/hero-curated/40-ovum5-padin-perfetti.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '41', title: 'OVUM 10 nº 5 · Wittgenstein', cat: 'Padín · Editorial 1970', src: 'assets/hero-curated/41-ovum5-wittgenstein.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '42', title: 'OVUM 10 nº 7 · Caligrama', cat: 'Padín · Recortes y disco IPM', src: 'assets/hero-curated/42-ovum7-caligrama-disco.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '43', title: 'OVUM 10 · Geometría y letra a', cat: 'Padín · A. Arimathéa', src: 'assets/hero-curated/43-ovum-geometria-letra-a.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '44', title: 'Opus Demercificandi · Fichas', cat: 'Centro Tool · Milán 1972', src: 'assets/hero-curated/44-opus72-fichas-firmadas.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '45', title: 'Other Books and So · Écart', cat: 'Carrión · Catálogo nº 3', src: 'assets/hero-curated/45-obas-cat3-ecart.jpg', pos: 'center center', isRawNewspaper: true },
  // Tanda 4 · De Stijl, Karl Gerstner, Brain Cell (Ryosuke Cohen), Ugo Carrega, Mercato del Sale y Kaldron
  { code: '46', title: 'De Stijl nº 75/76 · Portada', cat: 'Theo van Doesburg · 1926', src: 'assets/hero-curated/46-destijl-75-portada.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '47', title: 'De Stijl · G. Rietveld', cat: 'Neoplasticismo · 1926', src: 'assets/hero-curated/47-destijl-75-rietveld.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '48', title: 'De Stijl · Poema y planta', cat: 'Pietro Saga · 1926', src: 'assets/hero-curated/48-destijl-75-poema-planta.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '49', title: 'De Stijl · Composición', cat: 'Theo van Doesburg · 1926', src: 'assets/hero-curated/49-destijl-75-composicion.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '50', title: 'Karl Gerstner · Mondrian', cat: 'kalte Kunst? · Suiza 1957', src: 'assets/hero-curated/50-gerstner-mondrian.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '51', title: 'Karl Gerstner · Max Bill', cat: 'kalte Kunst? · Suiza 1957', src: 'assets/hero-curated/51-gerstner-max-bill.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '52', title: 'Karl Gerstner · Retícula', cat: 'kalte Kunst? · Suiza 1957', src: 'assets/hero-curated/52-gerstner-reticula.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '53', title: 'Brain Cell nº 128 · Índice', cat: 'Ryosuke Cohen · Japón 1989', src: 'assets/hero-curated/53-braincell-128-indice.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '54', title: 'Brain Cell nº 232 · Índice', cat: 'Ryosuke Cohen · Japón 1991', src: 'assets/hero-curated/54-braincell-232-indice.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '55', title: 'Brain Cell nº 155 · Sellos', cat: 'Ryosuke Cohen · Japón 1989', src: 'assets/hero-curated/55-braincell-155-sellos.jpg', pos: 'center center', isRawNewspaper: true },
  // Ugo Carrega y Kaldron
  { code: '56', title: 'Ugo Carrega · Segni in uso', cat: 'Esercizi del verbale · 1973', src: 'assets/hero-curated/56-carrega-segni-in-uso.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '60', title: 'Kaldron · Espirales', cat: 'Poesía visual · diagramas', src: 'assets/hero-curated/60-kaldron-espirales.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '61', title: 'Kaldron · Kanji visual', cat: 'Poesía visual · caligrafía', src: 'assets/hero-curated/61-kaldron-kanji-visual.jpg', pos: 'center center', isRawNewspaper: true },
  // Tanda 5 · De Stijl nº 9 (1924), Merz (Schwitters), Foto-Auge (Tschichold) y El Corno Emplumado
  { code: '62', title: 'De Stijl nº 9 · Portada', cat: 'Theo van Doesburg · 1924', src: 'assets/hero-curated/62-destijl-9-portada.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '63', title: 'De Stijl nº 9 · Modernismen', cat: 'Theo van Doesburg · 1924', src: 'assets/hero-curated/63-destijl-9-modernismen.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '64', title: 'De Stijl nº 9 · Man Ray', cat: 'Construcción 1920 · 1924', src: 'assets/hero-curated/64-destijl-9-man-ray.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '65', title: 'De Stijl nº 9 · Rondblik', cat: 'Peter Röhl · 1924', src: 'assets/hero-curated/65-destijl-9-rondblik.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '66', title: 'De Stijl nº 9 · Vitral modular', cat: 'Glas-in-lood · 1924', src: 'assets/hero-curated/66-destijl-9-vitral.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '67', title: 'De Stijl nº 9 · Merz Verlag', cat: 'Anuncios tipográficos · 1924', src: 'assets/hero-curated/67-destijl-9-merz-anuncios.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '68', title: 'Merz 1 + 11 · Typoreklame', cat: 'Kurt Schwitters · 1923–24', src: 'assets/hero-curated/68-merz-1-11-schwitters.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '69', title: 'Foto-Auge · Dada', cat: 'Jan Tschichold · 1929', src: 'assets/hero-curated/69-fotoauge-tschichold-dada.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '70', title: 'El Corno Emplumado nº 24', cat: 'Ciudad de México · 1967', src: 'assets/hero-curated/70-corno-emplumado-24.jpg', pos: 'center center', isRawNewspaper: true },
  // Tanda 6 · Neue Grafik (1959), Emil Ruder (Typographie) e IDEA Magazine (Japón)
  { code: '71', title: 'Neue Grafik nº 2 · Portada', cat: 'Diseño suizo · 1959', src: 'assets/hero-curated/71-neue-grafik-portada.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '72', title: 'Neue Grafik · Puntos y Jazz', cat: 'Max Huber / Italia · 1959', src: 'assets/hero-curated/72-neue-grafik-puntos.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '73', title: 'Neue Grafik · Retícula', cat: 'Diseño suizo-italiano · 1959', src: 'assets/hero-curated/73-neue-grafik-reticula.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '74', title: 'Emil Ruder · Dada y columnas', cat: 'Typographie · Basilea', src: 'assets/hero-curated/74-ruder-dada-columnas.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '75', title: 'Emil Ruder · Líneas y ritmos', cat: 'Typographie · Basilea', src: 'assets/hero-curated/75-ruder-lineas-ritmos.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '76', title: 'Emil Ruder · O / Tolstói', cat: 'Typographie · Basilea', src: 'assets/hero-curated/76-ruder-o-tolstoi.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '77', title: 'Emil Ruder · Portadas y texto', cat: 'Typographie · Basilea', src: 'assets/hero-curated/77-ruder-portadas-texto.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '78', title: 'Emil Ruder · Tipos y columnas', cat: 'Typographie · Basilea', src: 'assets/hero-curated/78-ruder-tipos-freude.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '79', title: 'IDEA Magazine · Morisawa / News', cat: 'Tokio · diseño gráfico', src: 'assets/hero-curated/79-idea-japon-news.jpg', pos: 'center center', isRawNewspaper: true },
  { code: '80', title: 'IDEA · Renaissance + Suiza', cat: 'Tokio / Zúrich', src: 'assets/hero-curated/80-idea-renaissance-suiza.jpg', pos: 'center center', isRawNewspaper: true },
];

/* ============================================================================
   Catálogo: 01–07 Finalistas + 08–12 Ronda 3 (voz literaria propia, en español)
   ============================================================================ */
const URL_LECTOR_1409 =
  'https://un-lien-entre-nous.github.io/mil-cuatrocientos-nueve/';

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
    title: 'Glosa ★',
    ref: 'Matuschak / Tufte · centrada, sin hilo',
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
    ref: 'Finalista R3 · prólogo con llamadas [1]–[3]',
  },
  {
    id: 'garamond',
    code: '13',
    title: 'Je m’appelle + 04 ★',
    ref: 'EB Garamond arriba + Glosa 04 debajo',
  },
  {
    id: 'garamond-dither',
    code: '14',
    title: 'Je m’appelle + Carrión ★',
    ref: 'EB Garamond + epígrafe sobre blanco puro',
  },
  {
    id: 'v15',
    code: '15',
    title: 'Prototipo Tecté ★',
    ref: 'EB Garamond redonda · negro + bermellón',
  },
];

const EDITORIAL_SECTIONS = {
  herramientas: {
    epigraph:
      'Del latín <em>tēctē</em> —con mesura—: reducir lo meramente acumulativo a formas breves, legibles y abiertas hacia afuera.',
    lead: 'Medios abiertos —en cualquier disciplina, materia o soporte— pensados para que cualquiera pueda leer, investigar o construir por cuenta propia.',
    entries: [
      {
        title: '1409 · Mil cuatrocientos nueve',
        tag: 'disponible hoy',
        html: `Lectura y traducción directa dentro del texto, en navegador y en <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">lector de bolsillo ↗</a>.`,
      },
      {
        title: 'Horizonte abierto',
        tag: 'en curso',
        html: 'El catálogo no se limita a un formato: caben útiles físicos, métodos de estudio, piezas gráficas o programas ligeros cuando resuelven algo real sin estorbar.',
      },
    ],
  },
  escritos: {
    epigraph:
      'Del latín <em>tēctē</em> —con mesura—: reducir lo meramente acumulativo a formas breves, legibles y abiertas hacia afuera.',
    lead: 'Espacio editorial volcado al exterior: ensayos, narrativa, crítica y apuntes sobre cultura, oficio o vida cotidiana, escritos sin relleno.',
    entries: [
      {
        title: 'De Tecté',
        tag: 'publicación propia',
        html: 'Textos, ensayos breves y narrativa firmados desde el proyecto.',
      },
      {
        title: 'Colaboradores',
        tag: 'mesa abierta',
        html: 'Abierto a lectores y autores de cualquier lugar: cualquiera puede enviar un escrito propio para autopublicarlo aquí.',
      },
    ],
  },
};

const MATUSCHAK_NOTES = {
  raiz: {
    num: '0.',
    sec: '§ 00',
    short: 'Tecté',
    title: 'Tecté',
    preview:
      'Una economía abierta: decir y construir lo necesario sin encerrarse en un solo formato.',
    body: 'Del adverbio latino tēctē (con reserva, sin exceso). Más que un escaparate de objetos propios, Tecté es un punto de cruce entre ideas escritas y medios prácticos abiertos a otros.',
    links: [
      { id: 'herramientas', label: '§ 01 Herramientas →' },
      { id: 'escritos', label: '§ 02 Escritos →' },
    ],
  },
  herramientas: {
    num: '1.',
    sec: '§ 01',
    short: 'Herramientas',
    title: 'Herramientas',
    preview:
      'Medios para pensar, leer y obrar con autonomía, en cualquier soporte.',
    body: 'Instrumentos que abren paso en lugar de retener la atención — físicos, gráficos o digitales, según lo pida cada problema.',
    glossText:
      'Medios abiertos —en cualquier soporte— para leer, investigar y obrar con autonomía.',
    glossDoorsHtml: `<a class="sidenote-door-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 · Mil cuatrocientos nueve ↗</a><span class="sidenote-door-note">más medios en preparación</span>`,
    links: [{ id: '1409', label: 'Ver hoy: § 01.1 · 1409 →' }],
  },
  '1409': {
    num: '1.1',
    sec: '§ 01.1',
    short: '1409',
    title: '1409 · Mil cuatrocientos nueve',
    preview: 'Lectura limpia y traducción integrada para navegador y móvil.',
    body: 'Primer medio publicado de la casa: permite leer y traducir textos en otros idiomas sin interrumpir el paso de la lectura.',
    extUrl: URL_LECTOR_1409,
    extLabel: 'Abrir Mil cuatrocientos nueve ↗',
    links: [{ id: 'escritos', label: 'Ir a § 02 Escritos →' }],
  },
  escritos: {
    num: '2.',
    sec: '§ 02',
    short: 'Escritos',
    title: 'Escritos',
    preview:
      'Ensayos, ficción y observaciones abiertas tanto a la casa como a colaboradores externos.',
    body: 'Un lugar donde las ideas circulan hacia afuera antes de volverse objetos, escrito a varias manos entre el equipo y quien llega de fuera.',
    glossText:
      'Ensayos, narrativa y apuntes abiertos al mundo — escritos desde adentro y desde afuera.',
    glossDoorsHtml:
      '<span class="sidenote-door-note">De Tecté</span><span class="sidenote-door-note">·</span><span class="sidenote-door-note">Colaboradores (abierto al público)</span>',
    links: [
      { id: 'de_tecte', label: '§ 02.1 De Tecté →' },
      { id: 'colaboradores', label: '§ 02.2 Colaboradores →' },
    ],
  },
  de_tecte: {
    num: '2.1',
    sec: '§ 02.1',
    short: 'De Tecté',
    title: 'De Tecté',
    preview: 'Cuentos, ensayos breves y notas publicadas desde el proyecto.',
    body: 'Textos propios sobre lenguaje, calle, objetos y vida cotidiana, escritos con economía verbal.',
    links: [{ id: 'colaboradores', label: '§ 02.2 Colaboradores →' }],
  },
  colaboradores: {
    num: '2.2',
    sec: '§ 02.2',
    short: 'Colaboradores',
    title: 'Colaboradores',
    preview: 'Autopublicación abierta a cualquier lector de fuera.',
    body: 'La casa no habla sola: cualquier persona puede enviar un texto propio y publicarlo aquí si trae una mirada franca y sin paja.',
    links: [{ id: 'herramientas', label: 'Volver a § 01 Herramientas →' }],
  },
};

const hasDOM = typeof document !== 'undefined';
const flightCanvas = hasDOM ? document.getElementById('tecte-flight') : null;
const heroTrack = hasDOM ? document.getElementById('hero') : null;
const heroNewspaper = hasDOM
  ? document.getElementById('hero-newspaper')
  : null;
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
const garamondLeft = hasDOM ? document.getElementById('garamond-left') : null;
const garamondRight = hasDOM ? document.getElementById('garamond-right') : null;
const garamondSubnav = hasDOM
  ? document.getElementById('garamond-subnav')
  : null;
const garamondSubLinks = hasDOM
  ? Array.from(document.querySelectorAll('[data-gnav]'))
  : [];
const v14Epigraph = hasDOM ? document.getElementById('v14-epigraph') : null;
const v14Quote = hasDOM ? document.getElementById('v14-quote') : null;
const v14InkBar = hasDOM ? document.getElementById('v14-ink-bar') : null;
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
    dot: [1.0, 1.0, 1.0],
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

  // Arranca en 15 · Prototipo Tecté ★
  let activeStyleIdx = 14;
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

  const bgPrevBtn = document.getElementById('bg-prev');
  const bgNextBtn = document.getElementById('bg-next');
  const bgToggleBtn = document.getElementById('bg-lab-toggle');
  const bgDrawer = document.getElementById('bg-lab-drawer');
  const bgCodeEl = document.getElementById('bg-active-code');
  const bgTitleEl = document.getElementById('bg-active-title');
  const bgBwBtn = document.getElementById('bg-bw-toggle');
  let activeBgIdx = Math.max(
    0,
    HERO_BACKGROUNDS.findIndex((b) => b.code === '72')
  ); // Arranca en 72 · Neue Grafik · Puntos (1959)
  let bgBwEnabled = true;

  function applyHeroBackground(index, scrollTopIfDown = false) {
    activeBgIdx =
      ((index % HERO_BACKGROUNDS.length) + HERO_BACKGROUNDS.length) %
      HERO_BACKGROUNDS.length;
    const bg = HERO_BACKGROUNDS[activeBgIdx];
    if (heroNewspaper && bg) {
      heroNewspaper.style.backgroundImage = `url('${bg.src}')`;
      heroNewspaper.style.backgroundPosition = bg.pos || 'center center';
      heroNewspaper.classList.toggle(
        'is-bw',
        bgBwEnabled && !bg.isRawNewspaper
      );
    }
    if (bgCodeEl && bg) bgCodeEl.textContent = bg.code;
    if (bgTitleEl && bg) bgTitleEl.textContent = bg.title;
    if (bgDrawer) {
      const opts = bgDrawer.querySelectorAll('[data-bg-idx]');
      for (const opt of opts) {
        opt.classList.toggle(
          'is-selected',
          Number(opt.dataset.bgIdx) === activeBgIdx
        );
      }
    }
    if (scrollTopIfDown && (window.scrollY || window.pageYOffset || 0) > 40) {
      window.scrollTo({
        top: 0,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }
  }

  function setBgDrawerOpen(open) {
    if (!bgDrawer || !bgToggleBtn) return;
    bgDrawer.hidden = !open;
    bgToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  if (bgDrawer) {
    bgDrawer.innerHTML = '';
    const heading = document.createElement('div');
    heading.className = 'nav-lab-heading';
    heading.textContent = `Fondos curados (${HERO_BACKGROUNDS.length} · teclas , / .)`;
    bgDrawer.appendChild(heading);

    HERO_BACKGROUNDS.forEach((bg, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'nav-lab-option' + (idx === activeBgIdx ? ' is-selected' : '');
      btn.dataset.bgIdx = String(idx);

      const code = document.createElement('span');
      code.className = 'nav-lab-opt-code';
      code.textContent = bg.code;
      const name = document.createElement('span');
      name.className = 'nav-lab-opt-name';
      name.textContent = bg.title;
      const ref = document.createElement('span');
      ref.className = 'nav-lab-opt-ref';
      ref.textContent = bg.cat;

      btn.append(code, name, ref);
      btn.addEventListener('click', () => {
        applyHeroBackground(idx, true);
        setBgDrawerOpen(false);
      });
      bgDrawer.appendChild(btn);
    });
  }

  if (bgPrevBtn) {
    bgPrevBtn.addEventListener('click', () =>
      applyHeroBackground(activeBgIdx - 1, true)
    );
  }
  if (bgNextBtn) {
    bgNextBtn.addEventListener('click', () =>
      applyHeroBackground(activeBgIdx + 1, true)
    );
  }
  if (bgToggleBtn) {
    bgToggleBtn.addEventListener('click', () => {
      const isOpen = bgToggleBtn.getAttribute('aria-expanded') === 'true';
      setBgDrawerOpen(!isOpen);
    });
  }
  if (bgBwBtn) {
    bgBwBtn.addEventListener('click', () => {
      bgBwEnabled = !bgBwEnabled;
      bgBwBtn.classList.toggle('is-active', bgBwEnabled);
      applyHeroBackground(activeBgIdx, false);
    });
  }
  applyHeroBackground(activeBgIdx, false);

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

  const V14_INKS = [
    {
      id: 'negro',
      label: 'Negro',
      ink: '#141518',
      soft: '#141518',
      mute: 'rgba(20, 21, 24, 0.56)',
    },
    {
      id: 'bermellon',
      label: 'Bermellón chispa',
      ink: '#FF3B1D',
      soft: '#FF3B1D',
      mute: 'rgba(255, 59, 29, 0.72)',
    },
  ];
  let v14InkIdx = 0;

  function applyV14Ink(idx) {
    v14InkIdx = idx;
    const item = V14_INKS[idx];
    if (!item) return;
    document.documentElement.style.setProperty('--v14-ink', item.ink);
    document.documentElement.style.setProperty('--v14-ink-soft', item.soft);
    document.documentElement.style.setProperty('--v14-ink-mute', item.mute);
    if (v14InkBar) {
      const dots = v14InkBar.querySelectorAll('.v14-ink-dot');
      dots.forEach((d, i) => {
        d.classList.toggle('is-active', i === idx);
        d.setAttribute('aria-checked', i === idx ? 'true' : 'false');
      });
      const lbl = v14InkBar.querySelector('.v14-ink-label');
      if (lbl) lbl.textContent = item.label;
    }
  }

  if (v14InkBar) {
    v14InkBar.innerHTML = '';
    V14_INKS.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'radio';
      btn.className = 'v14-ink-dot' + (idx === v14InkIdx ? ' is-active' : '');
      btn.style.setProperty('--sw', item.ink);
      btn.title = item.label;
      btn.setAttribute('aria-label', item.label);
      btn.setAttribute('aria-checked', idx === v14InkIdx ? 'true' : 'false');
      btn.addEventListener('click', () => applyV14Ink(idx));
      v14InkBar.appendChild(btn);
    });
    const lbl = document.createElement('span');
    lbl.className = 'v14-ink-label';
    lbl.textContent = V14_INKS[v14InkIdx].label;
    v14InkBar.appendChild(lbl);
    applyV14Ink(v14InkIdx);
  }

  const CARRION_QUOTES = {
    en: [
      '“The most beautiful and perfect book in the world is a book with only blank pages, in the same way that the most complete language is that which lies beyond all that the words of a man can say.',
      'Every book of the new art is searching after that book of absolute whiteness, in the same way that every poem searches for silence.”',
    ],
    es: [
      '«El libro más hermoso y perfecto del mundo es un libro con solo páginas en blanco, del mismo modo que el lenguaje más completo es el que está más allá de todo lo que las palabras de un hombre pueden decir.',
      'Todo libro del arte nuevo busca ese libro de blancura absoluta, del mismo modo que todo poema busca el silencio.»',
    ],
  };
  let v14QuoteLang = 'en';
  let v14QuoteTimer = 0;

  function renderV14Quote() {
    if (!v14Quote) return;
    const pars = CARRION_QUOTES[v14QuoteLang];
    v14Quote.innerHTML = `<p>${pars[0]}</p><p>${pars[1]}</p>`;
  }
  renderV14Quote();

  if (v14Quote) {
    const flipQuoteLang = () => {
      v14QuoteLang = v14QuoteLang === 'en' ? 'es' : 'en';
      clearTimeout(v14QuoteTimer);
      if (v14Epigraph) v14Epigraph.classList.add('is-swapping');
      v14QuoteTimer = window.setTimeout(() => {
        renderV14Quote();
        if (v14Epigraph) v14Epigraph.classList.remove('is-swapping');
      }, 75);
    };
    v14Quote.addEventListener('click', flipQuoteLang);
    v14Quote.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        flipQuoteLang();
      }
    });
  }

  function syncV14Epigraph() {
    if (!v14Epigraph) return;
    const modeId = NAV_STYLES[activeStyleIdx].id;
    const isV14 = modeId === 'garamond-dither';
    const isV15 = modeId === 'v15';
    if (!isV14 && !isV15) {
      v14Epigraph.hidden = true;
      v14Epigraph.dataset.open = 'false';
      v14Epigraph.dataset.mode = '';
      return;
    }
    v14Epigraph.hidden = false;
    v14Epigraph.dataset.mode = isV15 ? 'v15' : 'v14';

    const anchorEl = isV15 ? garamondSubnav : navInner;
    if (anchorEl) {
      const r = anchorEl.getBoundingClientRect();
      if (r.bottom > 20) {
        v14Epigraph.style.top = `${Math.round(r.bottom + (isV15 ? 30 : 42))}px`;
      }
    }
    const shouldShow = navVisible && (!isV15 || !sidenotePinnedId);
    v14Epigraph.dataset.open = shouldShow ? 'true' : 'false';
  }

  function syncGaramondSubPills() {
    for (const gl of garamondSubLinks) {
      gl.classList.toggle('is-active', gl.dataset.gnav === sidenotePinnedId);
    }
  }

  function syncSidenoteGloss() {
    syncV14Epigraph();
    if (!sidenoteGloss || !sidenoteContent) return;
    const modeId = NAV_STYLES[activeStyleIdx].id;
    if (
      (modeId !== 'sidenote' && modeId !== 'garamond' && modeId !== 'v15') ||
      !navVisible
    ) {
      sidenoteGloss.dataset.open = 'false';
      return;
    }
    const targetId = sidenotePinnedId;
    if (!targetId) {
      sidenoteGloss.dataset.open = 'false';
      return;
    }
    const note = MATUSCHAK_NOTES[targetId];
    if (!note) return;

    if ((modeId === 'garamond' || modeId === 'v15') && garamondSubnav) {
      const subR = garamondSubnav.getBoundingClientRect();
      if (subR.bottom > 20) {
        sidenoteGloss.style.top = `${Math.round(subR.bottom + (modeId === 'v15' ? 30 : 26))}px`;
      }
    } else {
      sidenoteGloss.style.top = '';
    }

    const setCopy = () => {
      const numEl = document.getElementById('sn-num');
      const txtEl = document.getElementById('sn-text');
      const doorsEl = document.getElementById('sn-doors');
      if (numEl) numEl.textContent = note.num;
      if (txtEl) txtEl.textContent = note.glossText || note.body;
      if (doorsEl) doorsEl.innerHTML = note.glossDoorsHtml || '';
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
     05 · FINALISTA R1: FRASE TELESCÓPICA (amplitud exterior, sin asfixia)
     ========================================================================== */
  const teleOpenSet = new Set();

  const TELE_TREE = [
    'Tecté mira hacia ',
    {
      id: 'afuera',
      label: 'afuera',
      children: [
        'afuera —con la mesura del latín tēctē: decir lo necesario sin encerrar las ideas en un escaparate propio—',
      ],
    },
    ' a través de ',
    {
      id: 'escritos',
      label: 'escritos abiertos',
      children: [
        'escritos abiertos al mundo, firmados ',
        {
          id: 'de_tecte',
          label: 'en casa',
          children: ['en casa —ensayos breves, narrativa y apuntes propios—'],
        },
        ' o enviados por ',
        {
          id: 'colaboradores',
          label: 'colaboradores',
          children: [
            'colaboradores de cualquier parte que quieran publicar con franqueza y brevedad',
          ],
        },
      ],
    },
    ' y ',
    {
      id: 'herramientas',
      label: 'medios autónomos',
      children: [
        'medios físicos o digitales pensados para abrir paso —hoy ',
        {
          id: '1409',
          label: '1409',
          children: [
            '1409 (',
            {
              extUrl: URL_LECTOR_1409,
              label: 'Mil cuatrocientos nueve ↗',
            },
            '), para leer en otros idiomas sin interrupciones',
          ],
        },
        ' y mañana cualquier útil que merezca existir—',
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
     06 · FINALISTA R2: SENDEROS QUE SE BIFURCAN (aire y externidad)
     ========================================================================== */
  const BORGES_GRAPH = {
    root: {
      opening:
        'Tecté —del latín tēctē, decir con mesura— no es un catálogo cerrado, sino una mesa abierta entre lo que se piensa y los medios con que se actúa.',
      forks: [
        { label: '¿Qué lugar ocupa lo que viene de afuera?', next: 'escritos' },
        { label: '¿Qué entienden aquí por herramientas?', next: 'herramientas' },
      ],
    },
    herramientas: {
      reply:
        'Medios en cualquier soporte —físico, gráfico o digital— para que una persona lea, estudie o construya con autonomía, sin quedar atrapada dentro del instrumento.',
      forks: [
        { label: 'Ver lo que ya está publicado hoy (1409)', next: '1409' },
        { label: 'Pasar a la parte editorial', next: 'escritos' },
      ],
    },
    '1409': {
      reply:
        '1409 (Mil cuatrocientos nueve) es una de esas piezas: acompaña la lectura en otros idiomas directamente sobre el texto, en navegador o en el bolsillo.',
      forks: [
        { label: 'Abrir Mil cuatrocientos nueve ↗', action: 'open1409' },
        { label: 'Explorar escritos y colaboradores', next: 'escritos' },
        { label: 'Volver al inicio ↺', action: 'reset' },
      ],
    },
    escritos: {
      reply:
        'Ensayos, ficción y observaciones sobre el mundo exterior. Conviven publicaciones propias con textos enviados libremente por colaboradores de cualquier lugar.',
      forks: [
        { label: '¿Cómo funciona la apertura a colaboradores?', next: 'colaboradores' },
        { label: 'Ver las herramientas', next: 'herramientas' },
      ],
    },
    colaboradores: {
      reply:
        'Sin aduanas solemnes: cualquier lector puede enviar un escrito propio para autopublicarlo aquí, siempre que apueste por la claridad y rehúya el relleno.',
      forks: [
        { label: 'Ver herramientas disponibles', next: 'herramientas' },
        { label: 'Volver al inicio ↺', action: 'reset' },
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
     07 · FINALISTA R2: PRUEBA DE ERRATAS ‸ (breve, abierta y sin encierro)
     ========================================================================== */
  const PROOF_REVISIONS = [
    {
      id: 'r1',
      code: '‸¹',
      draft: 'acumular ruido utilitario',
      revised: 'decir lo esencial y dejar espacio a lo que ocurre afuera',
      noteHtml:
        '<strong>‸¹ Postura —</strong> Del latín <em>tēctē</em>: economía verbal aplicada a ideas, oficios y objetos.',
    },
    {
      id: 'r2',
      code: '‸²',
      draft: 'encerrarse en un solo producto',
      revised: 'diseñar medios autónomos en cualquier soporte',
      noteHtml: `<strong>‸² Herramientas —</strong> Hoy disponible: <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 · Mil cuatrocientos nueve ↗</a>.`,
    },
    {
      id: 'r3',
      code: '‸³',
      draft: 'hablar en monólogo',
      revised: 'publicar escritos propios junto a colaboradores de cualquier parte',
      noteHtml:
        '<strong>‸³ Escritos —</strong> Publicaciones de Tecté y autopublicación abierta al público.',
    },
  ];
  const acceptedProofs = new Set(['r1', 'r2', 'r3']);

  function renderProof() {
    if (!proofManuscript || !proofMargin) return;
    proofManuscript.innerHTML = '';
    const lead = document.createTextNode('Tecté prefiere ');
    proofManuscript.appendChild(lead);

    PROOF_REVISIONS.forEach((seg, idx) => {
      if (idx === 1)
        proofManuscript.appendChild(document.createTextNode(', '));
      if (idx === 2)
        proofManuscript.appendChild(document.createTextNode(' y '));

      const wrap = document.createElement('span');
      wrap.className = 'proof-mark';
      const isAccepted = acceptedProofs.has(seg.id);

      if (!isAccepted) {
        const draftBtn = document.createElement('button');
        draftBtn.type = 'button';
        draftBtn.className = 'proof-draft-btn';
        draftBtn.title = 'Aplicar enmienda';
        draftBtn.innerHTML = `no ${seg.draft}<span class="proof-draft-caret">${seg.code}</span>`;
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
        caret.title = `Ver lo descartado («${seg.draft}»)`;
        caret.addEventListener('click', () => {
          acceptedProofs.delete(seg.id);
          renderProof();
        });
        wrap.appendChild(caret);
      }
      proofManuscript.appendChild(wrap);
    });
    proofManuscript.appendChild(document.createTextNode('.'));

    const activeNotes = PROOF_REVISIONS.filter((r) => acceptedProofs.has(r.id))
      .map((r) => `<div>${r.noteHtml}</div>`)
      .join('');

    proofMargin.innerHTML = `
      ${activeNotes}
      <div class="proof-margin-meta">${acceptedProofs.size}/3 enmiendas activas</div>
    `;
  }
  renderProof();

  /* ==========================================================================
     08 · R3: REGULADOR DE DENSIDAD (ligero y hacia afuera)
     ========================================================================== */
  const DENSITY_LEVELS = [
    { label: 'raíz', mode: 'etym' },
    { label: 'horizonte', mode: 'sentence' },
    { label: 'dos puertas', mode: 'two' },
    { label: 'panorama', mode: 'full' },
  ];
  let densityIdx = 1;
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
      p.textContent = 'Decir lo justo; dejar abierto el resto.';
      densityBody.appendChild(p);
      return;
    }

    if (mode === 'sentence') {
      const p = document.createElement('p');
      p.className = 'density-sentence';
      p.textContent =
        'Tecté es un espacio abierto de escritos y medios prácticos que prefiere la precisión breve al exceso acumulativo.';
      densityBody.appendChild(p);
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'density-paragraphs';

    if (mode === 'two') {
      wrap.innerHTML = `
        <p><strong>Herramientas —</strong> Medios en cualquier soporte para pensar, leer y obrar con autonomía. Hoy: <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 · Mil cuatrocientos nueve ↗</a>.</p>
        <p><strong>Escritos —</strong> Ensayos, narrativa e ideas publicadas desde Tecté y por colaboradores de cualquier lugar.</p>
      `;
    } else {
      wrap.innerHTML = `
        <p><strong>Tecté</strong> —del latín <em>tēctē</em>, con mesura— parte de una idea simple: lo que merece compartirse gana fuerza cuando no está enterrado bajo ruido cuantitativo ni encerrado sobre sí mismo.</p>
        <p>Por eso mira hacia dos frentes abiertos al exterior: <strong>Escritos</strong>, donde conviven textos propios con la autopublicación libre de cualquier colaborador; y <strong>Herramientas</strong>, donde se publican medios concretos —físicos o digitales, como <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 ↗</a>— hechos para acompañar el oficio ajeno sin estorbar.</p>
      `;
    }
    densityBody.appendChild(wrap);
  }
  initDensity();

  /* ==========================================================================
     09 · R3: FICHERO ZETTELKASTEN (breve y sin ensimismamiento)
     ========================================================================== */
  const ZETTEL_SLIPS = {
    '1': {
      code: 'Ficha 1 · Tecté',
      parts: [
        'Un cruce abierto hacia el exterior entre ideas breves y medios autónomos: ',
        { ref: '1a', label: '1a · herramientas' },
        ' y ',
        { ref: '1b', label: '1b · escritos' },
        '.',
      ],
    },
    '1a': {
      code: 'Ficha 1a · Herramientas',
      parts: [
        'Medios —físicos, gráficos o digitales— que sirven para abrir paso sin encerrar a quien los usa. Hoy puede abrir ',
        { extUrl: URL_LECTOR_1409, label: '1409 · Mil cuatrocientos nueve ↗' },
        '. Volver a ',
        { ref: '1', label: '1 · raíz' },
        '.',
      ],
    },
    '1b': {
      code: 'Ficha 1b · Escritos',
      parts: [
        'Casa editorial abierta al mundo: textos propios de Tecté junto a ',
        { ref: '1b1', label: '1b1 · colaboradores' },
        '.',
      ],
    },
    '1b1': {
      code: 'Ficha 1b1 · Colaboradores',
      parts: [
        'Cualquier lector o autor externo puede enviar un escrito propio y autopublicarlo aquí si comparte el gusto por decir mucho con poco. Volver a ',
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
     10 · R3: MARGEN DE LÁPIZ (ligero y abierto)
     ========================================================================== */
  const PENCIL_NOTES = {
    tecte: {
      head: 'Tēctē',
      html: '“Del latín: decir con mesura, dejando fuera lo meramente acumulativo.”',
    },
    herramientas: {
      head: 'Herramientas',
      html: `“Medios en cualquier soporte para actuar con autonomía. Hoy disponible: <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 · Mil cuatrocientos nueve ↗</a>.”`,
    },
    escritos: {
      head: 'Escritos',
      html: '“Textos que miran hacia el mundo exterior, escritos desde Tecté y desde colaboradores abiertos.”',
    },
  };
  let activePencilKey = 'herramientas';
  let pencilTimer = 0;

  function initPencil() {
    if (!pencilText) return;
    pencilText.innerHTML = '';
    const pieces = [
      'Con la economía del latín ',
      { key: 'tecte', text: 'tēctē' },
      ', esta casa permanece abierta hacia afuera mediante ',
      { key: 'herramientas', text: 'herramientas autónomas' },
      ' y ',
      { key: 'escritos', text: 'escritos a varias voces' },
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
     11 · FINALISTA R3: LIBRETO A DOS VOCES (breve, abierto al exterior)
     ========================================================================== */
  const SCRIPT_SCENES = {
    horizonte: {
      ask: '¿Qué es Tecté, más allá de lo que hoy tiene publicado?',
      answerHtml:
        'Una postura frente al exceso: reducir lo meramente acumulativo a formas breves, legibles y abiertas a otros. Del latín <em>tēctē</em> —con mesura—, aplicado igual a una idea escrita, a un oficio cotidiano o a un instrumento.',
    },
    herramientas: {
      ask: '¿Hacia dónde apuntan las herramientas?',
      answerHtml: `Hacia la autonomía de quien las usa: son medios en cualquier soporte para abrir paso, no productos para encerrar la atención. Hoy puede abrir <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 · Mil cuatrocientos nueve ↗</a>; mañana cabrá cualquier útil físico o digital que merezca existir.`,
    },
    escritos: {
      ask: '¿Y qué papel juega el exterior en los escritos?',
      answerHtml:
        'Casi todo. Publicamos ensayos y ficción propios, pero la puerta está abierta a colaboradores de cualquier parte que quieran autopublicar un texto franco y sin relleno.',
    },
  };

  let scriptLog = [
    {
      speaker: 'TECTÉ.',
      isTecte: true,
      html: 'Pase usted. Aquí las cosas se dicen en pocas líneas para dejarle sitio a lo que ocurre afuera.',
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
      resetBtn.textContent = '(volver a empezar ↺)';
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
     12 · FINALISTA R3: APARATO CRÍTICO (aéreo, hacia el exterior)
     ========================================================================== */
  const FOOTNOTES_DATA = [
    {
      num: '1',
      word: 'economía abierta',
      noteHtml:
        'Del latín <em>tēctē</em> (con mesura): comprimir lo meramente cuantitativo para que una idea, un oficio o una lectura respiren sin ruido alrededor.',
    },
    {
      num: '2',
      word: 'escritos',
      noteHtml:
        'Ensayos, narrativa y observaciones sobre el mundo — firmados desde Tecté o enviados libremente por <strong>colaboradores</strong> de cualquier lugar.',
    },
    {
      num: '3',
      word: 'herramientas',
      noteHtml: `Medios físicos o digitales hechos para abrir paso y no para encerrar al usuario. Disponible hoy: <a class="inline-ext-link" href="${URL_LECTOR_1409}" target="_blank" rel="noopener">1409 · Mil cuatrocientos nueve ↗</a>.`,
    },
  ];
  const openFootnotes = new Set(['1', '2', '3']);

  function renderFootnotes() {
    if (!footnotesStem || !footnotesApparatus) return;
    footnotesStem.innerHTML = '';

    const parts = [
      'Tecté cultiva una ',
      FOOTNOTES_DATA[0],
      ': publicar ideas hacia afuera en ',
      FOOTNOTES_DATA[1],
      ' y poner medios concretos en manos ajenas en ',
      FOOTNOTES_DATA[2],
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
     13 · FUSIÓN EB GARAMOND + 04 GLOSA (subnavegación limpia debajo del saludo)
     ========================================================================== */
  for (const gl of garamondSubLinks) {
    gl.addEventListener('click', (e) => {
      e.preventDefault();
      const id = gl.dataset.gnav;
      sidenotePinnedId = sidenotePinnedId === id ? '' : id;
      syncGaramondSubPills();
      syncSidenoteGloss();
    });
  }

  /* ==========================================================================
     03 · Paleta de Comandos ⌘K + Coordinador de los 13 modos
     ========================================================================== */
  function getCommandItems() {
    const q = ((cmdInput && cmdInput.value) || '').trim().toLowerCase();
    const all = [
      {
        id: 'herramientas',
        label: 'Ir a Herramientas',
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
    syncGaramondSubPills();
    renderMatuschakDeck();
    syncSidenoteGloss();
  }

  function scrollToRevealNavIfNeeded() {
    const y = window.scrollY || window.pageYOffset || 0;
    if (y < pinDistance * 0.9) {
      window.scrollTo({
        top: Math.ceil(pinDistance),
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
    if (
      item.id === 'sidenote' ||
      item.id === 'garamond' ||
      item.id === 'garamond-dither' ||
      item.id === 'v15'
    ) {
      sidenotePinnedId = '';
      for (const link of navLinks) link.classList.remove('is-active');
    } else {
      sidenotePinnedId = '';
      for (const link of navLinks) {
        link.classList.toggle('is-active', link.dataset.nav === activeNavId);
      }
    }
    syncLiteraryStagesVisibility();

    requestAnimationFrame(() => {
      measureBrandSlotOnly();
      requestAnimationFrame(() => measureBrandSlotOnly());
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
    const bgLab = document.getElementById('bg-lab');
    if (bgLab && !bgLab.contains(e.target)) {
      setBgDrawerOpen(false);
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

    const isTyping =
      e.target &&
      e.target.closest &&
      e.target.closest('input, textarea, [contenteditable]');

    if (e.key === 'Escape') {
      if (isTyping && e.target.blur) e.target.blur();
      setDrawerOpen(false);
      hideMatuschakPreview();
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (
        modeId === 'sidenote' ||
        modeId === 'garamond' ||
        modeId === 'garamond-dither' ||
        modeId === 'v15'
      ) {
        sidenotePinnedId = '';
        for (const link of navLinks) link.classList.remove('is-active');
        syncGaramondSubPills();
        syncSidenoteGloss();
      }
      return;
    }

    if (isTyping) return;

    if (e.key === '/' && NAV_STYLES[activeStyleIdx].id === 'command') {
      e.preventDefault();
      openCommandPalette(true);
      return;
    }

    if (e.key === '[') {
      applyNavStyle(activeStyleIdx - 1, true);
    } else if (e.key === ']') {
      applyNavStyle(activeStyleIdx + 1, true);
    } else if (e.key === ',') {
      applyHeroBackground(activeBgIdx - 1, true);
    } else if (e.key === '.') {
      applyHeroBackground(activeBgIdx + 1, true);
    } else if (e.key.toLowerCase() === 'h') {
      const bgLabEl = document.getElementById('bg-lab');
      const navLabEl = document.getElementById('nav-lab');
      const nextHidden = !(bgLabEl ? bgLabEl.hidden : true);
      if (bgLabEl) bgLabEl.hidden = nextHidden;
      if (navLabEl) navLabEl.hidden = nextHidden;
      if (nextHidden) {
        setDrawerOpen(false);
        setBgDrawerOpen(false);
      }
    } else if (
      e.key >= '1' &&
      e.key <= '2' &&
      navVisible &&
      NAV_STYLES[activeStyleIdx].id === 'command'
    ) {
      const targetPill = navLinks[Number(e.key) - 1];
      if (targetPill) setActiveNav(targetPill.dataset.nav, true);
    }
  });

  for (const pill of navLinks) {
    pill.addEventListener('pointerenter', () => {
      hoveredNavPill = pill;
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (modeId === 'rauno') showRaunoGhostOn(pill);
      else if (modeId === 'matuschak') openMatuschakPreviewFor(pill);
    });

    pill.addEventListener('pointerleave', () => {
      if (hoveredNavPill === pill) hoveredNavPill = null;
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (modeId === 'matuschak') hideMatuschakPreview();
    });

    pill.addEventListener('click', (e) => {
      e.preventDefault();
      const id = pill.dataset.nav;
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (modeId === 'sidenote') {
        if (sidenotePinnedId === id) {
          sidenotePinnedId = '';
          for (const link of navLinks) link.classList.remove('is-active');
          syncSidenoteGloss();
        } else {
          sidenotePinnedId = id;
          setActiveNav(id, false);
        }
        return;
      }
      setActiveNav(id, false);
      if (modeId === 'matuschak') {
        hideMatuschakPreview();
        stackMatuschakNote(id);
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

  let lastScrollY = window.scrollY || window.pageYOffset || 0;
  let lastScrollDir = 0;
  let isTouching = false;
  let snapSettleTimer = 0;

  function scheduleBinarySnap() {
    clearTimeout(snapSettleTimer);
    if (isTouching) return;
    snapSettleTimer = window.setTimeout(() => {
      if (isTouching) return;
      const maxY = Math.max(
        0,
        (heroTrack.offsetHeight || vh * 2.4) - vh
      );
      if (maxY <= 10) return;
      const y = window.scrollY || window.pageYOffset || 0;
      const frac = y / maxY;
      // Si ya está anclado arriba o abajo, no tocar
      if (frac <= 0.008 || frac >= 0.992) return;

      let goBottom;
      if (lastScrollDir > 0) {
        goBottom = frac > 0.12;
      } else if (lastScrollDir < 0) {
        goBottom = frac > 0.88;
      } else {
        goBottom = frac >= 0.5;
      }
      const targetY = goBottom ? maxY : 0;
      window.scrollTo({
        top: targetY,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }, 150);
  }

  function syncScrollTarget() {
    const y = window.scrollY || window.pageYOffset || 0;
    const dy = y - lastScrollY;
    if (Math.abs(dy) > 1) lastScrollDir = dy > 0 ? 1 : -1;
    lastScrollY = y;
    targetScrollT = clamp(y / (pinDistance * 0.86), 0, 1);
    scheduleBinarySnap();
  }

  window.addEventListener(
    'touchstart',
    () => {
      isTouching = true;
      clearTimeout(snapSettleTimer);
    },
    { passive: true }
  );
  window.addEventListener(
    'touchend',
    () => {
      isTouching = false;
      scheduleBinarySnap();
    },
    { passive: true }
  );
  window.addEventListener(
    'touchcancel',
    () => {
      isTouching = false;
      scheduleBinarySnap();
    },
    { passive: true }
  );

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

    if (heroNewspaper) {
      const paperOpacity = 1.0 - smoothstep(0.1, 0.74, scrollT);
      heroNewspaper.style.opacity = paperOpacity.toFixed(4);
      heroNewspaper.style.visibility =
        paperOpacity <= 0.002 ? 'hidden' : 'visible';
    }

    if (garamondLeft && garamondRight) {
      const modeId = NAV_STYLES[activeStyleIdx].id;
      if (
        modeId === 'garamond' ||
        modeId === 'garamond-dither' ||
        modeId === 'v15'
      ) {
        const leftU = smoothstep(0.56, 0.88, scrollT);
        const rightU = smoothstep(0.68, 0.985, scrollT);

        garamondLeft.style.opacity = leftU.toFixed(4);
        garamondLeft.style.transform = `translate3d(${((1 - leftU) * -16).toFixed(2)}px, ${((1 - leftU) * 5).toFixed(2)}px, 0)`;
        garamondLeft.style.filter =
          leftU < 0.98 ? `blur(${((1 - leftU) * 2.2).toFixed(2)}px)` : 'none';

        garamondRight.style.opacity = rightU.toFixed(4);
        garamondRight.style.transform = `translate3d(${((1 - rightU) * 16).toFixed(2)}px, ${((1 - rightU) * 5).toFixed(2)}px, 0)`;
        garamondRight.style.filter =
          rightU < 0.98
            ? `blur(${((1 - rightU) * 2.2).toFixed(2)}px)`
            : 'none';
      } else {
        garamondLeft.style.opacity = '';
        garamondLeft.style.transform = '';
        garamondLeft.style.filter = '';
        garamondRight.style.opacity = '';
        garamondRight.style.transform = '';
        garamondRight.style.filter = '';
      }
    }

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
      choreographer.stepViralMolnar(dt);
      const alpha = 1.0 - Math.exp(-dt * 11.5);
      smoothScrollT += (targetScrollT - smoothScrollT) * alpha;
      if (Math.abs(targetScrollT - smoothScrollT) < 0.0004) {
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

  if (typeof ResizeObserver !== 'undefined' && navInner) {
    const ro = new ResizeObserver(() => {
      measureBrandSlotOnly();
    });
    ro.observe(navInner);
    if (brandSlot) ro.observe(brandSlot);
  }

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
