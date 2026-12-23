/**
 * Glifos modulares exactos de "Tecté" siguiendo las proporciones de mayúsculas
 * y minúsculas de la matriz original de la portada.
 * Ancho total con kerning óptico: 30 columnas × 9 filas.
 */
export const GLYPHS = {
  T: [
    '......',
    '######',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
  ],
  t: [
    '....',
    '.##.',
    '.##.',
    '####',
    '.##.',
    '.##.',
    '.##.',
    '.##.',
    '.##.',
  ],
  e: [
    '......',
    '......',
    '......',
    '.####.',
    '##..##',
    '##.##.',
    '###...',
    '##...#',
    '.####.',
  ],
  c: [
    '.....',
    '.....',
    '.....',
    '.####',
    '##..#',
    '##...',
    '##...',
    '##..#',
    '.####',
  ],
  é: [
    '....#.',
    '...#..',
    '......',
    '.####.',
    '##..##',
    '##.##.',
    '###...',
    '##...#',
    '.####.',
  ],
};

const KERN = {
  'T:e': 0, // la 'e' entra ópticamente bajo el ala derecha de la 'T' (2 huecos al tallo)
  'e:c': 1,
  'c:t': 1,
  't:é': 1,
};

export const WORD_HEIGHT = 9;

/**
 * Compila los puntos relativos (dr, dc) que forman la palabra "Tecté",
 * ordenados con metadatos por letra para coreografiar el flujo continuo.
 */
export function compileWordDots() {
  const word = 'Tecté';
  const dots = [];
  let cursorC = 0;

  for (let lIdx = 0; lIdx < word.length; lIdx++) {
    const ch = word[lIdx];
    const g = GLYPHS[ch];
    for (let r = 0; r < g.length; r++) {
      for (let c = 0; c < g[r].length; c++) {
        if (g[r][c] === '#') {
          dots.push({
            id: dots.length,
            dr: r,
            dc: cursorC + c,
            letterIndex: lIdx,
            localR: r,
            localC: c,
          });
        }
      }
    }
    if (lIdx < word.length - 1) {
      cursorC += g[0].length + (KERN[`${ch}:${word[lIdx + 1]}`] ?? 1);
    } else {
      cursorC += g[0].length;
    }
  }

  return {
    dots,
    width: cursorC, // 30 columnas
    height: WORD_HEIGHT, // 9 filas
  };
}
