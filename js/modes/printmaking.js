/**
 * Grupo I · Imprenta física, registro y serigrafía (Modos 1 a 4)
 */
import { smoothstep } from './utils.js';

export function mode01Misregistration(ctx, gridBytes, time) {
  const period = 18.0;
  const cycle = time / period;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getCenteredWaypoint(k);
  const dots = ctx.word.dots;

  const spread =
    smoothstep(0.14, 0.48, f) * (1.0 - smoothstep(0.56, 0.90, f));

  const angleBase = k * 1.15 + time * 0.08;
  const offsets = [
    [Math.sin(angleBase) * 3.2 * spread, Math.cos(angleBase) * 4.2 * spread],
    [
      Math.sin(angleBase + 2.094) * 3.0 * spread,
      Math.cos(angleBase + 2.094) * 4.0 * spread,
    ],
    [
      Math.sin(angleBase + 4.188) * 2.6 * spread,
      Math.cos(angleBase + 4.188) * 3.6 * spread,
    ],
  ];

  const basePlate = k % 4;

  if (spread < 0.015) {
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      ctx.depositHole(gridBytes, wp.row + d.dr, wp.col + d.dc, basePlate, 0.98);
    }
    return;
  }

  for (let layer = 0; layer < 3; layer++) {
    const plate = (basePlate + layer) % 4;
    const drOff = offsets[layer][0];
    const dcOff = offsets[layer][1];
    const weight = layer === 0 ? 0.96 : 0.88 * smoothstep(0.0, 0.18, spread);

    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      ctx.depositHole(
        gridBytes,
        wp.row + d.dr + drOff,
        wp.col + d.dc + dcOff,
        plate,
        weight
      );
    }
  }
}

export function mode02RotaryRoller(ctx, gridBytes, time) {
  const period = 20.0;
  const cycle = time / period + 0.16;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getZoneWaypoint(k);
  const dots = ctx.word.dots;
  const pH = k % 4;
  const pV = (k + 1) % 4;
  const pFull = (k + 2) % 4;

  const pass1 = smoothstep(0.04, 0.30, f);
  const pass2 = smoothstep(0.28, 0.54, f);
  const pass3 = smoothstep(0.54, 0.78, f);
  const wipeOut = smoothstep(0.84, 0.98, f);

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const xNorm = d.dc / ctx.word.width;
    const r = wp.row + d.dr;
    const c = wp.col + d.dc;

    const vanish = 1.0 - smoothstep(xNorm * 0.6, xNorm * 0.6 + 0.38, wipeOut);
    if (vanish <= 0.01) continue;

    const isHoriz = d.localR === 1 || d.localR === 3 || d.localR === 8 || d.localR === 0;
    const isVert = d.localC <= 1 || d.localC >= 4 || d.letterIndex === 0 || d.letterIndex === 3;

    const u3 = smoothstep(xNorm * 0.65, xNorm * 0.65 + 0.32, pass3);
    if (u3 > 0.02) {
      ctx.setExactHole(gridBytes, r, c, pFull, u3 * vanish * 0.98);
    }

    const fadeUnderFull = 1.0 - smoothstep(0.45, 0.95, u3);
    if (fadeUnderFull > 0.02) {
      if (isHoriz) {
        const u1 = smoothstep(xNorm * 0.65, xNorm * 0.65 + 0.32, pass1);
        ctx.setExactHole(gridBytes, r, c, pH, u1 * fadeUnderFull * vanish * 0.95);
      }
      if (isVert) {
        const u2 = smoothstep(xNorm * 0.65, xNorm * 0.65 + 0.32, pass2);
        ctx.setExactHole(gridBytes, r, c, pV, u2 * fadeUnderFull * vanish * 0.95);
      }
    }
  }
}

export function mode03MartensClock(ctx, gridBytes, time) {
  const period = 18.5;
  const cycle = time / period + 0.25;
  const dots = ctx.word.dots;

  const centerR = (ctx.rows - 1) * 0.5;
  const centerC = (ctx.cols - 1) * 0.5;
  const maxArm = Math.min(ctx.rows * 0.44, ctx.cols * 0.34);

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const hand = i % 3;
    const slotInHand = Math.floor(i / 3);
    const barRow = slotInHand % 2;
    const barDist = (Math.floor(slotInHand / 2) / 16 - 0.18) * maxArm;

    const speeds = [0.16, -0.27, 0.38];
    const ang = time * speeds[hand] + hand * 2.094;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    const perpOffset = (barRow - 0.5) * 1.05;
    const handR = centerR + sinA * barDist + cosA * perpOffset;
    const handC = centerC + cosA * barDist - sinA * perpOffset;

    const lag = (d.dc / ctx.word.width) * 0.12;
    const localCycle = Math.max(0, cycle - lag);
    const k = Math.floor(localCycle);
    const lf = localCycle - k;
    const wp = ctx.getCenteredWaypoint(k);

    const magnet =
      smoothstep(0.10, 0.38, lf) * (1.0 - smoothstep(0.64, 0.92, lf));

    const rf = handR + (wp.row + d.dr - handR) * magnet;
    const cf = handC + (wp.col + d.dc - handC) * magnet;

    const baseP = lf < 0.82 ? wp.plate : (wp.plate + 1) % 4;
    const plate = magnet > 0.48 ? wp.plate : (baseP + hand) % 4;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}

export function mode04MonoprintStamp(ctx, gridBytes, time) {
  const period = 17.5;
  const cycle = time / period + 0.14;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getZoneWaypoint(k);
  const dots = ctx.word.dots;
  const basePlate = k % 4;

  // Sin colapsar nunca a 1 solo color: las 4 piezas constructivistas entran
  // escalonadas formando el acorde policromo completo, respiran juntas y se
  // retiran también escalonadas capa por capa como pruebas de grabado.
  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    let stampGroup = 0;
    if (d.letterIndex === 0 || d.letterIndex === 3) {
      stampGroup = d.localR <= 3 && (d.localC === 0 || d.localC >= 3) ? 1 : 0;
    } else if (
      d.localR <= 1 ||
      (d.localR >= 5 && d.localR <= 6 && d.localC >= 2)
    ) {
      stampGroup = 3;
    } else if (d.localR === 3 || d.localR === 8) {
      stampGroup = 1;
    } else {
      stampGroup = 2;
    }

    const onT = 0.03 + stampGroup * 0.095;
    const offT = 0.72 + (3 - stampGroup) * 0.065;
    const appear =
      smoothstep(onT, onT + 0.09, f) * (1.0 - smoothstep(offT, offT + 0.08, f));
    if (appear <= 0.01) continue;

    const r = wp.row + d.dr;
    const c = wp.col + d.dc;
    const groupPlate = (basePlate + stampGroup) % 4;
    ctx.setExactHole(gridBytes, r, c, groupPlate, appear * 0.98);

    // 3 remaches constructivistas asimétricos (1 en T, 1 en e, 1 en t) donde
    // dos sellos se pisan intencionalmente revelando el anillo con centro blanco
    const isRivet =
      (d.letterIndex === 0 && d.localR === 1 && d.localC === 2) ||
      (d.letterIndex === 1 && d.localR === 6 && d.localC === 2) ||
      (d.letterIndex === 3 && d.localR === 3 && d.localC === 1);

    if (isRivet) {
      const secondOn = 0.03 + ((stampGroup + 1) % 4) * 0.095;
      const rivetLife =
        smoothstep(secondOn, secondOn + 0.09, f) *
        (1.0 - smoothstep(0.72, 0.82, f));
      if (rivetLife > 0.02) {
        ctx.setExactHole(
          gridBytes,
          r,
          c,
          (groupPlate + 1) % 4,
          rivetLife * 0.96
        );
      }
    }
  }
}
