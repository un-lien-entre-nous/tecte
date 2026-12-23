/**
 * Acordes colorimétricos de autor calibrados perceptualmente sobre papel blanco (#FFFFFF).
 * Cada acorde define:
 *   - 4 tintas planas con jerarquía tonal y riqueza mineral (cero saturación RGB cruda).
 *   - 6 colores exactos de intersección por par (Albers Interaction of Color) para los
 *     anillos con centro blanco (#FFFFFF): [0×1, 0×2, 0×3, 1×2, 1×3, 2×3].
 */
export const COLOR_CHORDS = [
  {
    id: 'martens',
    label: 'Martens',
    paper: [1.0, 1.0, 1.0],
    dot: [0.928, 0.937, 0.949],
    plates: [
      [0.910, 0.200, 0.118], // 0: Cinabrio cálido       (#E8331E)
      [0.122, 0.435, 0.898], // 1: Cobalto arquitectónico (#1F6FE5)
      [0.851, 0.118, 0.416], // 2: Carmín editorial       (#D91E6A)
      [0.051, 0.541, 0.373], // 3: Viridiano mineral      (#0D8A5F)
    ],
    pairContrasts: [
      [0.165, 0.094, 0.478], // 0×1 Cinabrio × Cobalto   -> Aubergine ultramar
      [0.078, 0.196, 0.588], // 0×2 Cinabrio × Carmín    -> Ultramar frío
      [0.106, 0.125, 0.361], // 0×3 Cinabrio × Viridiano -> Índigo noche
      [0.910, 0.322, 0.071], // 1×2 Cobalto × Carmín     -> Naranja bermellón
      [0.851, 0.106, 0.361], // 1×3 Cobalto × Viridiano  -> Rosa quirúrgico
      [0.086, 0.235, 0.769], // 2×3 Carmín × Viridiano   -> Cobalto profundo
    ],
  },
  {
    id: 'wada',
    label: 'Wada',
    paper: [1.0, 1.0, 1.0],
    dot: [0.932, 0.935, 0.941],
    plates: [
      [0.851, 0.255, 0.149], // 0: Terracota bermellón   (#D94126)
      [0.114, 0.278, 0.541], // 1: Índigo añil           (#1D478A)
      [0.839, 0.557, 0.086], // 2: Ocre dorado           (#D68E16)
      [0.110, 0.439, 0.345], // 3: Salvia pino           (#1C7058)
    ],
    pairContrasts: [
      [0.173, 0.110, 0.345], // 0×1 -> Ciruela tinta
      [0.114, 0.278, 0.541], // 0×2 -> Añil profundo
      [0.165, 0.133, 0.306], // 0×3 -> Pizarra noche
      [0.851, 0.255, 0.149], // 1×2 -> Terracota vivo
      [0.831, 0.329, 0.173], // 1×3 -> Ladrillo cálido
      [0.114, 0.278, 0.541], // 2×3 -> Añil contraste
    ],
  },
  {
    id: '1409',
    label: '1409',
    paper: [1.0, 1.0, 1.0],
    dot: [0.922, 0.941, 0.969],
    plates: [
      [0.286, 0.608, 1.000], // 0: Cobalto Tecté 1409    (#499BFF)
      [0.878, 0.141, 0.459], // 1: Rosa señal 1409       (#E02475)
      [0.043, 0.310, 0.745], // 2: Ultramar estructural  (#0B4FBE)
      [0.094, 0.173, 0.310], // 3: Pizarra tinta         (#182C4F)
    ],
    pairContrasts: [
      [0.071, 0.165, 0.541], // 0×1 -> Ultramar profundo
      [0.878, 0.141, 0.459], // 0×2 -> Rosa señal
      [0.878, 0.141, 0.459], // 0×3 -> Rosa señal
      [0.094, 0.173, 0.310], // 1×2 -> Pizarra tinta
      [0.286, 0.608, 1.000], // 1×3 -> Cobalto cielo
      [0.878, 0.141, 0.459], // 2×3 -> Rosa señal
    ],
  },
  {
    id: 'tanaka',
    label: 'Tanaka',
    paper: [1.0, 1.0, 1.0],
    dot: [0.929, 0.935, 0.945],
    plates: [
      [0.875, 0.122, 0.176], // 0: Laca carmesí          (#DF1F2D)
      [0.086, 0.220, 0.780], // 1: Ultramar puro         (#1638C7)
      [0.000, 0.545, 0.580], // 2: Turquesa cerámico     (#008B94)
      [0.463, 0.094, 0.384], // 3: Ciruela imperial      (#761862)
    ],
    pairContrasts: [
      [0.149, 0.071, 0.424], // 0×1 -> Índigo imperial
      [0.086, 0.220, 0.780], // 0×2 -> Ultramar puro
      [0.000, 0.545, 0.580], // 0×3 -> Turquesa vivo
      [0.875, 0.122, 0.176], // 1×2 -> Laca carmesí
      [0.000, 0.545, 0.580], // 1×3 -> Turquesa vivo
      [0.875, 0.122, 0.176], // 2×3 -> Laca carmesí
    ],
  },
];

export function toCssRgb(vec3) {
  return `rgb(${Math.round(vec3[0] * 255)}, ${Math.round(vec3[1] * 255)}, ${Math.round(vec3[2] * 255)})`;
}

export function sampleInks(chordId = 'martens') {
  return COLOR_CHORDS.find((c) => c.id === chordId) ?? COLOR_CHORDS[0];
}
