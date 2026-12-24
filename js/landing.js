import { compileWordDots } from './glyphs.js';
import { clamp, easeInOutCubic, easeInOutSine } from './modes/utils.js';
import { sampleInks } from './palettes.js';
import { PosterRenderer } from './renderer.js';

const SECTION_META = {
  acerca: {
    kicker: '01 · Acerca de',
    accent: '#ffc400',
    accentInk: '#1c1705',
    plate: 1, // Amarillo Sol
  },
  proyectos: {
    kicker: '02 · Proyectos',
    accent: '#0099ff',
    accentInk: '#ffffff',
    plate: 3, // Azul Piscina
  },
  sistema: {
    kicker: '03 · Sistema',
    accent: '#00c264',
    accentInk: '#ffffff',
    plate: 2, // Verde Hoja
  },
  contacto: {
    kicker: '04 · Contacto',
    accent: '#ff2a85',
    accentInk: '#ffffff',
    plate: 0, // Rosa Frambuesa
  },
};

/**
 * Coreografía Tecté Modular (102 puntos originales, nunca Firma):
 * - En reposo (`openProgress = 0`), Tecté respira con el relevo cromático
 *   continuo de Munari Cielo (estilo Molnár 1%).
 * - Al abrir una cápsula (`openProgress → 1`), los 102 puntos viajan en ola
 *   hacia los rieles superior e inferior (Margen y Silencio / LeWitt),
 *   despejando el papel blanco para la lámina editorial abierta.
 */
class LandingChoreographer {
  constructor() {
    this.word = compileWordDots();
    this.cols = 45;
    this.rows = 24;

    this.openProgress = 0.0;
    this.targetOpen = 0.0;
    this.introProgress = 0.0;

    this.activePlate = 1;
    this.hoveredPlate = -1;
  }

  setGridDimensions(cols, rows) {
    this.cols = cols;
    this.rows = rows;
  }

  setSectionState(isOpen, plateIndex) {
    this.targetOpen = isOpen ? 1.0 : 0.0;
    if (plateIndex >= 0) {
      this.activePlate = plateIndex;
    }
  }

  setActivePlate(plateIndex) {
    if (plateIndex >= 0 && plateIndex <= 3) {
      this.activePlate = plateIndex;
    }
  }

  setHoveredPlate(plateIndex) {
    this.hoveredPlate = plateIndex;
  }

  step(dt, reducedMotion) {
    const safeDt = Math.min(0.05, dt);

    if (reducedMotion) {
      this.introProgress = 1.0;
      this.openProgress = this.targetOpen;
      return;
    }

    if (this.introProgress < 1.0) {
      this.introProgress = Math.min(1.0, this.introProgress + safeDt * 1.15);
    }

    const speed = this.targetOpen > this.openProgress ? 4.4 : 4.8;
    const alpha = 1.0 - Math.exp(-safeDt * speed);
    this.openProgress += (this.targetOpen - this.openProgress) * alpha;
    if (Math.abs(this.targetOpen - this.openProgress) < 0.001) {
      this.openProgress = this.targetOpen;
    }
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
    const N = dots.length;

    const homeRowBase = Math.round((this.rows - this.word.height) * 0.5);
    const homeColBase = Math.round((this.cols - this.word.width) * 0.5);

    const introOffset = 1.0 - easeInOutCubic(this.introProgress);
    const disperseBase = Math.max(this.openProgress, introOffset);

    const sweepPos = time * (N / 22.5);
    const halfWindow = 4.0;
    const totalPerEdge = Math.ceil(N / 2);

    for (let i = 0; i < N; i++) {
      const d = dots[i];
      const homeR = homeRowBase + d.dr;
      const homeC = homeColBase + d.dc;

      const isTopMargin = i % 2 === 0;
      const slotIdx = Math.floor(i / 2);
      const marginR = isTopMargin ? 1 : this.rows - 2;
      const marginC = clamp(
        2 + (slotIdx / Math.max(1, totalPerEdge - 1)) * (this.cols - 5),
        1,
        this.cols - 2
      );

      const lag = (d.dc / this.word.width) * 0.22;
      const localDisp = clamp(disperseBase * 1.22 - lag, 0, 1);
      const u = easeInOutCubic(localDisp);

      const visitFloat = (sweepPos - i) / N;
      const m = Math.round(visitFloat);
      const delta = sweepPos - (i + m * N);

      const plateBefore = ((m % 4) + 4) % 4;
      const plateAfter = (((m + 1) % 4) + 4) % 4;

      let roamR = 0;
      let roamC = 0;
      let heroPlate = delta <= 0 ? plateBefore : plateAfter;

      if (delta > -halfWindow && delta < halfWindow) {
        const wU = (delta + halfWindow) / (2.0 * halfWindow);
        const excursion = 0.5 - 0.5 * Math.cos(wU * Math.PI * 2.0);
        const angle = i * 2.39996 + m * 1.17;
        const heroWeight = 1.0 - u;
        roamR = Math.sin(angle) * 2.4 * excursion * heroWeight;
        roamC = Math.cos(angle) * 2.8 * excursion * heroWeight;
        heroPlate = wU < 0.28 ? plateBefore : plateAfter;
      }

      if (this.hoveredPlate >= 0 && u < 0.3 && i % 5 === 0) {
        heroPlate = this.hoveredPlate;
      }

      const edgeWave = Math.sin(time * 1.3 + slotIdx * 0.28) * 0.14 * u;
      const rf = clamp(
        homeR + roamR + (marginR + edgeWave - (homeR + roamR)) * u,
        0,
        this.rows - 1
      );
      const cf = clamp(
        homeC + roamC + (marginC - (homeC + roamC)) * easeInOutSine(localDisp),
        0,
        this.cols - 1
      );

      const plate = u > 0.42 ? this.activePlate : heroPlate;
      const weight = 0.98 - u * 0.1;

      this.depositHole(gridBytes, rf, cf, plate, weight);
    }
  }
}

const canvas = document.getElementById('poster');
const pillButtons = Array.from(document.querySelectorAll('.margin-pill'));
const stageEl = document.getElementById('editorial-stage');
const kickerTextEl = document.getElementById('sheet-kicker-text');
const closeBtn = document.getElementById('close-section');
const motionToggleBtn = document.getElementById('motion-toggle');
const heroHint = document.getElementById('hero-hint');
const panelArticles = Array.from(document.querySelectorAll('.sheet-body'));
const jumpButtons = Array.from(document.querySelectorAll('[data-jump]'));
const previewPlateButtons = Array.from(
  document.querySelectorAll('[data-preview-plate]')
);
const contactForm = document.getElementById('contact-form');
const contactFeedback = document.getElementById('contact-feedback');

const reducedMotion = window.matchMedia(
  '(prefers-reduced-motion: reduce)'
).matches;
const inks = sampleInks('munari-cielo');

const choreographer = new LandingChoreographer();
const renderer = new PosterRenderer(canvas, choreographer);

let activeSection = null;
let closeTimer = 0;
let elapsed = 0;
let isPaused = reducedMotion;
let lastFrame = performance.now();
let rafId = 0;

if (motionToggleBtn) {
  const syncPauseLabel = () => {
    motionToggleBtn.setAttribute('aria-pressed', isPaused ? 'true' : 'false');
    motionToggleBtn.textContent = isPaused ? 'Reanudar' : 'Pausar';
  };
  syncPauseLabel();
  motionToggleBtn.addEventListener('click', () => {
    isPaused = !isPaused;
    syncPauseLabel();
  });
}

function alignPillsToGrid() {
  const [offsetX, offsetY, cellPx] = renderer.gridFrame;
  const dpr = renderer.dpr || 1;
  const cellCss = cellPx / dpr;
  const offX = offsetX / dpr;
  const offY = offsetY / dpr;

  const isCompact = window.innerWidth <= 640;
  const edgeRow = isCompact ? 0.55 : 0.9;
  const edgeCol = isCompact ? 0.6 : 1.0;

  const topPx = Math.max(12, Math.round(offY + edgeRow * cellCss));
  const bottomPx = Math.max(
    12,
    Math.round(window.innerHeight - (offY + (renderer.rows - edgeRow) * cellCss))
  );
  const sidePx = Math.max(12, Math.round(offX + edgeCol * cellCss));
  const pillH = Math.max(44, Math.min(48, Math.round(cellCss * 1.48)));

  for (const btn of pillButtons) {
    btn.style.height = `${pillH}px`;
    const id = btn.dataset.section;
    if (id === 'acerca') {
      btn.style.top = `${topPx}px`;
      btn.style.left = `${sidePx}px`;
      btn.style.right = 'auto';
      btn.style.bottom = 'auto';
    } else if (id === 'proyectos') {
      btn.style.top = `${topPx}px`;
      btn.style.right = `${sidePx}px`;
      btn.style.left = 'auto';
      btn.style.bottom = 'auto';
    } else if (id === 'sistema') {
      btn.style.bottom = `${bottomPx}px`;
      btn.style.left = `${sidePx}px`;
      btn.style.top = 'auto';
      btn.style.right = 'auto';
    } else if (id === 'contacto') {
      btn.style.bottom = `${bottomPx}px`;
      btn.style.right = `${sidePx}px`;
      btn.style.top = 'auto';
      btn.style.left = 'auto';
    }
  }
}

function applyAccent(meta) {
  const root = document.documentElement.style;
  root.setProperty('--accent', meta.accent);
  root.setProperty('--accent-ink', meta.accentInk);
  if (kickerTextEl) kickerTextEl.textContent = meta.kicker;
}

function openSection(sectionId) {
  clearTimeout(closeTimer);

  if (activeSection === sectionId) {
    closeSection();
    return;
  }

  const meta = SECTION_META[sectionId];
  if (!meta) return;

  activeSection = sectionId;
  applyAccent(meta);

  for (const article of panelArticles) {
    article.hidden = article.dataset.panel !== sectionId;
  }
  for (const btn of pillButtons) {
    btn.setAttribute(
      'aria-expanded',
      btn.dataset.section === sectionId ? 'true' : 'false'
    );
  }

  if (stageEl) {
    stageEl.dataset.active = sectionId;
    stageEl.hidden = false;
  }
  if (heroHint) heroHint.classList.add('is-hidden');
  choreographer.setSectionState(true, meta.plate);

  requestAnimationFrame(() => {
    if (stageEl) stageEl.dataset.open = 'true';
  });
}

function closeSection() {
  if (!activeSection) return;
  activeSection = null;

  for (const btn of pillButtons) {
    btn.setAttribute('aria-expanded', 'false');
  }

  if (stageEl) stageEl.dataset.open = 'false';
  if (heroHint) heroHint.classList.remove('is-hidden');
  choreographer.setSectionState(false, -1);

  clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => {
    if (!activeSection && stageEl) {
      stageEl.hidden = true;
    }
  }, 240);
}

for (const btn of pillButtons) {
  btn.addEventListener('click', () => {
    openSection(btn.dataset.section);
  });

  btn.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    choreographer.setHoveredPlate(Number(btn.dataset.plate));
  });

  btn.addEventListener('pointerleave', () => {
    choreographer.setHoveredPlate(-1);
  });
}

for (const btn of jumpButtons) {
  btn.addEventListener('click', () => {
    openSection(btn.dataset.jump);
  });
}

const PLATE_HEX = ['#ff2a85', '#ffc400', '#00c264', '#0099ff'];
for (const btn of previewPlateButtons) {
  btn.addEventListener('click', () => {
    const p = Number(btn.dataset.previewPlate);
    choreographer.setActivePlate(p);
    document.documentElement.style.setProperty('--accent', PLATE_HEX[p]);
  });
}

if (closeBtn) closeBtn.addEventListener('click', closeSection);

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && activeSection) {
    closeSection();
  }
});

if (stageEl) {
  stageEl.addEventListener('click', (e) => {
    if (e.target === stageEl) {
      closeSection();
    }
  });
}

if (contactForm) {
  contactForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('contact-email').value.trim();
    const note = document.getElementById('contact-note').value.trim();
    if (!email && !note) {
      contactFeedback.textContent =
        'Escribe tu correo o un mensaje breve antes de enviar.';
      return;
    }
    contactFeedback.textContent = 'Mensaje registrado en el prototipo.';
    contactForm.reset();
  });
}

function updateSize() {
  renderer.resize(
    window.innerWidth,
    window.innerHeight,
    window.devicePixelRatio
  );
  alignPillsToGrid();
  renderer.render(inks, elapsed);
}

function tick(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!isPaused) {
    elapsed += dt;
  }

  choreographer.step(dt, reducedMotion);
  renderer.render(inks, elapsed);
  rafId = requestAnimationFrame(tick);
}

window.addEventListener('resize', updateSize, { passive: true });

updateSize();
lastFrame = performance.now();
rafId = requestAnimationFrame(tick);

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafId);
});
