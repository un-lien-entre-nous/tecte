/**
 * 4 tintas planas (spot colors puros, cero degradados) sobre papel blanco
 * puro (#FFFFFF) al estilo de los grabados y monoprint de Karel Martens.
 */
export const FLAT_INKS = {
  paper: [1.0, 1.0, 1.0],       // Papel blanco puro (#FFFFFF)
  dot: [0.928, 0.937, 0.949],   // Trama halftone muy sutil y traslúcida (#EDEFF2)

  // 4 placas de tinta 100% planas y uniformes
  plates: [
    [0.945, 0.085, 0.055],      // Placa 0: Rojo bermellón
    [0.945, 0.0, 0.505],        // Placa 1: Magenta cerise
    [0.0, 0.565, 0.985],        // Placa 2: Cian cobalto
    [0.0, 0.635, 0.265],        // Placa 3: Verde viridiano
  ],

  // Color plano de máximo contraste cuando dos placas distintas se cruzan
  overlapContrast: [0.05, 0.23, 0.94], // Azul ultramar intenso
};

export function sampleInks() {
  return FLAT_INKS;
}
