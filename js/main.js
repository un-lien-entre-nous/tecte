import { MODE_CATALOG, WordChoreographer } from './choreography.js?v=14';
import {
  TYPOGRAPHY_STYLES,
  compileCursiveWordDots,
  compileWordDots,
  invalidateTypographyCache,
} from './glyphs.js';
import { COLOR_CHORDS, sampleInks, toCssRgb } from './palettes.js';
import { PosterRenderer } from './renderer.js';

const canvas = document.getElementById('poster');
const explorer = document.getElementById('explorer');
const prevBtn = document.getElementById('prev-mode');
const nextBtn = document.getElementById('next-mode');
const toggleBtn = document.getElementById('catalog-toggle');
const drawer = document.getElementById('catalog-drawer');
const activeCodeEl = document.getElementById('active-code');
const activeTitleEl = document.getElementById('active-title');

const chordPillBtn = document.getElementById('chord-pill');
const chordLabelEl = document.getElementById('chord-label');
const typoPillBtn = document.getElementById('typo-pill');
const swatchEls = Array.from(document.querySelectorAll('#chord-swatches .swatch'));

const choreographer = new WordChoreographer();
const renderer = new PosterRenderer(canvas, choreographer);

let elapsed = 0;
let lastFrame = performance.now();
let rafId = 0;
let chordIndex = 0;
let typoIndex = 0;

function ensureStyleFontLoaded(style) {
  if (!style.fontLoadSpec || !document.fonts || !document.fonts.load) return;
  if (document.fonts.check(style.fontLoadSpec, 'Tecté')) return;

  document.fonts.load(style.fontLoadSpec, 'Tecté').then((loadedFaces) => {
    if (!loadedFaces || loadedFaces.length === 0) return;
    invalidateTypographyCache(style.id);
    if (TYPOGRAPHY_STYLES[typoIndex]?.id === style.id) {
      applyTypography(typoIndex);
    }
  });
}

function applyTypography(index) {
  typoIndex =
    ((index % TYPOGRAPHY_STYLES.length) + TYPOGRAPHY_STYLES.length) %
    TYPOGRAPHY_STYLES.length;
  const style = TYPOGRAPHY_STYLES[typoIndex];

  if (typoPillBtn) {
    const isScript = style.id !== 'modular';
    typoPillBtn.classList.toggle('is-italic', isScript);
    typoPillBtn.textContent = style.shortLabel;
  }

  const wordData =
    style.id === 'modular'
      ? compileWordDots()
      : compileCursiveWordDots(style.id);

  choreographer.setWord(wordData);
  renderer.setSkew(0.0);
  updateSize();
  ensureStyleFontLoaded(style);
}

if (typoPillBtn) {
  typoPillBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    applyTypography(typoIndex + 1);
  });
}

const itemButtons = new Map();

function applyChord(index) {
  chordIndex = ((index % COLOR_CHORDS.length) + COLOR_CHORDS.length) % COLOR_CHORDS.length;
  const chord = COLOR_CHORDS[chordIndex];
  chordLabelEl.textContent = chord.label;
  for (let i = 0; i < swatchEls.length; i++) {
    swatchEls[i].style.backgroundColor = toCssRgb(chord.plates[i]);
  }
  drawFrame();
}

chordPillBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  applyChord(chordIndex + 1);
});

function buildCatalogUI() {
  const groups = new Map();
  for (const m of MODE_CATALOG) {
    if (!groups.has(m.group)) groups.set(m.group, []);
    groups.get(m.group).push(m);
  }

  const frag = document.createDocumentFragment();
  for (const [groupName, modes] of groups.entries()) {
    const section = document.createElement('div');
    section.className = 'catalog-group';

    const heading = document.createElement('div');
    heading.className = 'catalog-group-title';
    heading.textContent = groupName;
    section.appendChild(heading);

    const grid = document.createElement('div');
    grid.className = 'catalog-grid';

    for (const m of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'catalog-item';
      btn.dataset.id = String(m.id);

      const codeSpan = document.createElement('span');
      codeSpan.className = 'catalog-item-code';
      codeSpan.textContent = m.code;

      const titleSpan = document.createElement('span');
      titleSpan.textContent = m.title;

      btn.appendChild(codeSpan);
      btn.appendChild(titleSpan);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectMode(m.id);
        setDrawerOpen(false);
      });

      itemButtons.set(m.id, btn);
      grid.appendChild(btn);
    }

    section.appendChild(grid);
    frag.appendChild(section);
  }

  drawer.appendChild(frag);
}

function setDrawerOpen(open) {
  drawer.hidden = !open;
  toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function selectMode(id) {
  const total = MODE_CATALOG.length;
  const wrappedId = ((id % total) + total) % total;
  choreographer.setMode(wrappedId);

  const meta = choreographer.getCurrentModeMeta();
  activeCodeEl.textContent = meta.code;
  activeTitleEl.textContent = meta.title;

  for (const [mId, btn] of itemButtons.entries()) {
    btn.classList.toggle('is-active', mId === meta.id);
  }

  drawFrame();
}

prevBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  selectMode(choreographer.modeId - 1);
});

nextBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  selectMode(choreographer.modeId + 1);
});

toggleBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setDrawerOpen(drawer.hidden);
});

window.addEventListener('click', (e) => {
  if (!drawer.hidden && !explorer.contains(e.target)) {
    setDrawerOpen(false);
  }
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowRight') {
    event.preventDefault();
    selectMode(choreographer.modeId + 1);
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    selectMode(choreographer.modeId - 1);
  } else if (event.key === 'Escape' && !drawer.hidden) {
    setDrawerOpen(false);
  }
});

function updateSize() {
  renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  drawFrame();
}

function drawFrame() {
  const inks = sampleInks(COLOR_CHORDS[chordIndex].id);
  renderer.render(inks, elapsed);
}

function tick(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  elapsed += dt;
  choreographer.step(dt);

  drawFrame();
  rafId = requestAnimationFrame(tick);
}

window.addEventListener('resize', updateSize, { passive: true });

buildCatalogUI();
applyChord(0);
selectMode(10); // Inicia en 10 · Desorden 1% (Molnár) con relevo cromático por barrido
applyTypography(0); // Inicia en Cursiva Elegante (Parisienne) integrada al motor WebGL2

// Precarga en segundo plano todas las fuentes cursivas sin bloquear el hilo principal
for (const style of TYPOGRAPHY_STYLES) {
  if (style.fontLoadSpec) {
    ensureStyleFontLoaded(style);
  }
}

lastFrame = performance.now();
rafId = requestAnimationFrame(tick);

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafId);
});
