/**
 * Acordes colorimétricos luminosos, frescos y llenos de vida sobre papel blanco (#FFFFFF).
 * Inspirados en Bruno Munari, Paul Rand, Charles & Ray Eames y un Martens oxigenado:
 * cero tintes secos o apagados — alta luminosidad, curiosidad, juego y calidez.
 *
 * Cada acorde incluye también 6 chispas cromáticas alegres para los cruces con
 * centro blanco en los modos donde dos placas se atraviesan ([0×1, 0×2, 0×3, 1×2, 1×3, 2×3]).
 */
export const COLOR_CHORDS = [
  {
    id: 'munari',
    label: 'Munari',
    paper: [1.0, 1.0, 1.0],
    dot: [0.933, 0.941, 0.953],
    plates: [
      [1.000, 0.278, 0.149], // 0: Coral mandarina       (#FF4726)
      [0.000, 0.616, 1.000], // 1: Azul piscina / cielo  (#009DFF)
      [1.000, 0.180, 0.545], // 2: Rosa frambuesa        (#FF2E8B)
      [0.000, 0.769, 0.420], // 3: Verde menta viva      (#00C46B)
    ],
    pairContrasts: [
      [0.357, 0.235, 1.000], // 0×1 -> Violeta iris alegre   (#5B3CFF)
      [0.000, 0.455, 1.000], // 0×2 -> Cobalto chispa        (#0074FF)
      [0.357, 0.235, 1.000], // 0×3 -> Violeta iris          (#5B3CFF)
      [1.000, 0.541, 0.000], // 1×2 -> Mandarina sol         (#FF8A00)
      [1.000, 0.180, 0.545], // 1×3 -> Rosa frambuesa        (#FF2E8B)
      [0.075, 0.420, 1.000], // 2×3 -> Azul eléctrico feliz  (#136BFF)
    ],
  },
  {
    id: 'recreo',
    label: 'Recreo',
    paper: [1.0, 1.0, 1.0],
    dot: [0.935, 0.942, 0.952],
    plates: [
      [1.000, 0.231, 0.188], // 0: Rojo amapola          (#FF3B30)
      [0.102, 0.459, 1.000], // 1: Azul feliz            (#1A75FF)
      [1.000, 0.690, 0.000], // 2: Amarillo mango sol    (#FFB000)
      [0.000, 0.749, 0.647], // 3: Turquesa menta        (#00BFA5)
    ],
    pairContrasts: [
      [0.400, 0.235, 0.960], // 0×1 -> Ultravioleta vivo
      [0.102, 0.459, 1.000], // 0×2 -> Azul feliz
      [0.400, 0.235, 0.960], // 0×3 -> Ultravioleta vivo
      [1.000, 0.200, 0.520], // 1×2 -> Rosa chicle
      [1.000, 0.333, 0.125], // 1×3 -> Mandarina coral
      [0.102, 0.459, 1.000], // 2×3 -> Azul feliz
    ],
  },
  {
    id: 'sorbete',
    label: 'Sorbete',
    paper: [1.0, 1.0, 1.0],
    dot: [0.933, 0.940, 0.955],
    plates: [
      [0.439, 0.278, 1.000], // 0: Lila ultravioleta     (#7047FF)
      [1.000, 0.353, 0.212], // 1: Coral melocotón vivo  (#FF5A36)
      [0.000, 0.722, 0.941], // 2: Aqua brillante        (#00B8F0)
      [0.031, 0.788, 0.322], // 3: Lima esmeralda        (#08C952)
    ],
    pairContrasts: [
      [1.000, 0.161, 0.502], // 0×1 -> Rosa pop
      [1.000, 0.353, 0.212], // 0×2 -> Coral vivo
      [1.000, 0.161, 0.502], // 0×3 -> Rosa pop
      [0.078, 0.388, 1.000], // 1×2 -> Azul eléctrico
      [0.439, 0.278, 1.000], // 1×3 -> Lila ultravioleta
      [1.000, 0.353, 0.212], // 2×3 -> Coral vivo
    ],
  },
  {
    id: 'martens-vivo',
    label: 'Martens Vivo',
    paper: [1.0, 1.0, 1.0],
    dot: [0.932, 0.940, 0.952],
    plates: [
      [1.000, 0.220, 0.125], // 0: Bermellón oxigenado   (#FF3820)
      [0.118, 0.486, 1.000], // 1: Cobalto luminoso      (#1E7CFF)
      [0.980, 0.133, 0.471], // 2: Rosa chispa           (#FA2278)
      [0.020, 0.722, 0.439], // 3: Esmeralda fresco      (#05B870)
    ],
    pairContrasts: [
      [0.330, 0.220, 1.000], // 0×1 -> Iris eléctrico
      [0.043, 0.361, 1.000], // 0×2 -> Cobalto vivo
      [0.330, 0.220, 1.000], // 0×3 -> Iris eléctrico
      [1.000, 0.482, 0.000], // 1×2 -> Mandarina viva
      [0.980, 0.133, 0.471], // 1×3 -> Rosa chispa
      [0.043, 0.361, 1.000], // 2×3 -> Cobalto vivo
    ],
  },
  {
    id: '1409-fresco',
    label: '1409 Vivo',
    paper: [1.0, 1.0, 1.0],
    dot: [0.925, 0.943, 0.969],
    plates: [
      [0.239, 0.580, 1.000], // 0: Cobalto cielo 1409    (#3D94FF)
      [0.961, 0.133, 0.490], // 1: Rosa chispa 1409      (#F5227D)
      [0.000, 0.761, 0.820], // 2: Aqua fizz             (#00C2D1)
      [0.322, 0.282, 1.000], // 3: Índigo vivo           (#5248FF)
    ],
    pairContrasts: [
      [1.000, 0.427, 0.102], // 0×1 -> Mandarina chispa
      [0.961, 0.133, 0.490], // 0×2 -> Rosa chispa
      [0.961, 0.133, 0.490], // 0×3 -> Rosa chispa
      [0.094, 0.337, 1.000], // 1×2 -> Azul vivo
      [0.000, 0.761, 0.471], // 1×3 -> Menta viva
      [0.961, 0.133, 0.490], // 2×3 -> Rosa chispa
    ],
  },
];

export function toCssRgb(vec3) {
  return `rgb(${Math.round(vec3[0] * 255)}, ${Math.round(vec3[1] * 255)}, ${Math.round(vec3[2] * 255)})`;
}

export function sampleInks(chordId = 'munari') {
  return COLOR_CHORDS.find((c) => c.id === chordId) ?? COLOR_CHORDS[0];
}
