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
    id: 'munari-cielo',
    label: 'Munari Cielo',
    paper: [1.0, 1.0, 1.0],
    dot: [0.933, 0.941, 0.953],
    plates: [
      [1.000, 0.165, 0.522], // 0: Rosa frambuesa        (#FF2A85)
      [1.000, 0.769, 0.000], // 1: Amarillo sol / yema   (#FFC400)
      [0.000, 0.761, 0.392], // 2: Verde hoja fresco     (#00C264)
      [0.000, 0.600, 1.000], // 3: Azul piscina / cielo  (#0099FF)
    ],
    pairContrasts: [
      [1.000, 0.255, 0.125], // 0×1 -> Bermellón chispa
      [0.388, 0.231, 1.000], // 0×2 -> Violeta iris
      [0.388, 0.231, 1.000], // 0×3 -> Violeta iris
      [1.000, 0.255, 0.125], // 1×2 -> Bermellón chispa
      [1.000, 0.165, 0.522], // 1×3 -> Rosa frambuesa
      [1.000, 0.255, 0.125], // 2×3 -> Bermellón chispa
    ],
  },
  {
    id: 'munari-sol',
    label: 'Munari Sol',
    paper: [1.0, 1.0, 1.0],
    dot: [0.933, 0.941, 0.953],
    plates: [
      [1.000, 0.239, 0.141], // 0: Coral bermellón vivo  (#FF3D24)
      [1.000, 0.165, 0.522], // 1: Rosa frambuesa alegre (#FF2A85)
      [1.000, 0.769, 0.000], // 2: Amarillo sol / yema   (#FFC400)
      [0.000, 0.761, 0.392], // 3: Verde hoja fresco     (#00C264)
    ],
    pairContrasts: [
      [0.388, 0.231, 1.000], // 0×1 -> Violeta iris alegre   (#633BFF)
      [0.000, 0.533, 1.000], // 0×2 -> Azul piscina Munari   (#0088FF)
      [0.078, 0.420, 1.000], // 0×3 -> Azul cobalto vivo     (#146BFF)
      [1.000, 0.333, 0.000], // 1×2 -> Mandarina intensa     (#FF5500)
      [0.388, 0.231, 1.000], // 1×3 -> Violeta iris alegre   (#633BFF)
      [0.000, 0.533, 1.000], // 2×3 -> Azul piscina Munari   (#0088FF)
    ],
  },
  {
    id: 'martens-sol',
    label: 'Martens Sol',
    paper: [1.0, 1.0, 1.0],
    dot: [0.932, 0.940, 0.952],
    plates: [
      [0.969, 0.200, 0.118], // 0: Bermellón Martens     (#F7331E)
      [0.929, 0.118, 0.475], // 1: Rosa serigráfico      (#ED1E79)
      [1.000, 0.722, 0.000], // 2: Amarillo cadmio vivo  (#FFB800)
      [0.000, 0.678, 0.361], // 3: Verde Martens fresco  (#00AD5C)
    ],
    pairContrasts: [
      [0.094, 0.392, 0.980], // 0×1 -> Cobalto luminoso
      [0.094, 0.392, 0.980], // 0×2 -> Cobalto luminoso
      [0.357, 0.220, 0.961], // 0×3 -> Iris eléctrico
      [0.000, 0.678, 0.361], // 1×2 -> Verde Martens
      [0.094, 0.392, 0.980], // 1×3 -> Cobalto luminoso
      [0.929, 0.118, 0.475], // 2×3 -> Rosa serigráfico
    ],
  },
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
    id: '1409-sol',
    label: '1409 Sol',
    paper: [1.0, 1.0, 1.0],
    dot: [0.925, 0.943, 0.969],
    plates: [
      [0.239, 0.580, 1.000], // 0: Cobalto cielo 1409    (#3D94FF)
      [0.961, 0.133, 0.490], // 1: Rosa chispa 1409      (#F5227D)
      [1.000, 0.769, 0.000], // 2: Amarillo sol          (#FFC400)
      [0.000, 0.761, 0.392], // 3: Verde fresco          (#00C264)
    ],
    pairContrasts: [
      [0.388, 0.231, 1.000], // 0×1 -> Violeta iris
      [1.000, 0.255, 0.125], // 0×2 -> Bermellón chispa
      [0.388, 0.231, 1.000], // 0×3 -> Violeta iris
      [1.000, 0.255, 0.125], // 1×2 -> Bermellón chispa
      [0.388, 0.231, 1.000], // 1×3 -> Violeta iris
      [0.239, 0.580, 1.000], // 2×3 -> Cobalto cielo 1409
    ],
  },
];

export function toCssRgb(vec3) {
  return `rgb(${Math.round(vec3[0] * 255)}, ${Math.round(vec3[1] * 255)}, ${Math.round(vec3[2] * 255)})`;
}

export function sampleInks(chordId = 'munari-cielo') {
  return COLOR_CHORDS.find((c) => c.id === chordId) ?? COLOR_CHORDS[0];
}
