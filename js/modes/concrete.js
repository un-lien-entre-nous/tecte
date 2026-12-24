/**
 * Grupo III · Arte concreto, sistemas generativos y reglas matemáticas (Modos 9 a 12)
 */
import { clamp, easeInOutCubic, easeInOutSine, hash01, smoothstep } from './utils.js';

export function mode09CellularGliders(ctx, gridBytes, time) {
  const period = 18.0;
  const cycle = time / period + 0.25;
  const dots = ctx.word.dots;

  const tickFloat = time * 2.2;
  const tickIdx = Math.floor(tickFloat);
  const tickFrac = smoothstep(0.15, 0.85, tickFloat - tickIdx);

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const colony = Math.floor(i / 4);
    const member = i % 4;

    const lag = (colony / 26) * 0.16;
    const localCycle = Math.max(0, cycle - lag);
    const k = Math.floor(localCycle);
    const lf = localCycle - k;
    const wp = ctx.getZoneWaypoint(k);

    const magnet =
      smoothstep(0.10, 0.40, lf) * (1.0 - smoothstep(0.62, 0.92, lf));

    const dirR = colony % 2 === 0 ? 1 : -1;
    const dirC = colony % 3 === 0 ? -1 : 1;
    const baseR = hash01(colony * 7.3 + k) * (ctx.rows - 6) + 3;
    const baseC = hash01(colony * 13.1 + k) * (ctx.cols - 6) + 3;

    const stepA = tickIdx;
    const stepB = tickIdx + 1;
    const gliderOffsets = [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ];
    const rotA = (member + stepA) % 4;
    const rotB = (member + stepB) % 4;

    const grA = ((baseR + stepA * 0.5 * dirR + gliderOffsets[rotA][0]) % (ctx.rows - 4)) + 2;
    const gcA = ((baseC + stepA * 0.5 * dirC + gliderOffsets[rotA][1]) % (ctx.cols - 4)) + 2;
    const grB = ((baseR + stepB * 0.5 * dirR + gliderOffsets[rotB][0]) % (ctx.rows - 4)) + 2;
    const gcB = ((baseC + stepB * 0.5 * dirC + gliderOffsets[rotB][1]) % (ctx.cols - 4)) + 2;

    const gr = Math.abs(grB - grA) > 4 ? grA : grA + (grB - grA) * tickFrac;
    const gc = Math.abs(gcB - gcA) > 4 ? gcA : gcA + (gcB - gcA) * tickFrac;

    const rf = gr + (wp.row + d.dr - gr) * easeInOutCubic(magnet);
    const cf = gc + (wp.col + d.dc - gc) * easeInOutCubic(magnet);

    const baseP = lf < 0.82 ? wp.plate : (wp.plate + 1) % 4;
    const plate = magnet > 0.45 ? wp.plate : (baseP + (colony % 2)) % 4;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}

export function mode10MolnarOnePercent(ctx, gridBytes, time) {
  const wp = ctx.getCenteredWaypoint(0);
  const dots = ctx.word.dots;
  const N = dots.length;

  // Relevo cromático por barrido continuo: la pequeña onda del ~1% recorre
  // T -> e -> c -> t -> é y va pintando cada letra del siguiente color a su paso.
  const pos = time * (N / 22.5);
  const halfWindow = Math.max(4.0, N * 0.042);
  const ampScale = Math.max(1.0, ctx.word.height / 9.0);

  for (let i = 0; i < N; i++) {
    const d = dots[i];
    const homeR = wp.row + d.dr;
    const homeC = wp.col + d.dc;

    const visitFloat = (pos - i) / N;
    const m = Math.round(visitFloat);
    const delta = pos - (i + m * N);

    const plateBefore = ((m % 4) + 4) % 4;
    const plateAfter = (((m + 1) % 4) + 4) % 4;

    if (delta <= -halfWindow) {
      ctx.depositHole(gridBytes, homeR, homeC, plateBefore, 0.98);
      continue;
    }

    if (delta >= halfWindow) {
      ctx.depositHole(gridBytes, homeR, homeC, plateAfter, 0.98);
      continue;
    }

    const u = (delta + halfWindow) / (2.0 * halfWindow);
    const excursion = 0.5 - 0.5 * Math.cos(u * Math.PI * 2.0);

    const angle = i * 2.39996 + m * 1.17;
    const stepR = Math.sin(angle) * 3.0 * ampScale * excursion;
    const stepC = Math.cos(angle) * 3.4 * ampScale * excursion;

    const rf = clamp(homeR + stepR, 1, ctx.rows - 2);
    const cf = clamp(homeC + stepC, 1, ctx.cols - 2);

    // Toma la nueva tinta justo al despegar, dejando la letra pintada al aterrizar
    const activePlate = u < 0.28 ? plateBefore : plateAfter;
    ctx.depositHole(gridBytes, rf, cf, activePlate, 0.97);
  }
}

export function mode11LetterPermutation(ctx, gridBytes, time) {
  const period = 16.5;
  const cycle = time / period;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getCenteredWaypoint(0);
  const dots = ctx.word.dots;
  const N = dots.length;

  const stride = 41;
  const idxA = (k * stride) % N;
  const idxB = ((k + 1) * stride) % N;

  const HOLD_END = 0.44;
  const SPAN = 1.0 - HOLD_END;

  for (let i = 0; i < N; i++) {
    const slot0 = dots[(i + idxA) % N];
    const slot1 = dots[(i + idxB) % N];

    const lag = (slot0.letterIndex / 5) * 0.18 + (slot0.localR / 9) * 0.06;
    const lf = clamp((f - HOLD_END - lag * 0.5) / (SPAN - 0.1), 0, 1);
    const u = easeInOutSine(lf);

    const r0 = wp.row + slot0.dr;
    const c0 = wp.col + slot0.dc;
    const r1 = wp.row + slot1.dr;
    const c1 = wp.col + slot1.dc;

    const arch = Math.sin(u * Math.PI) * ((i % 2 === 0 ? -1 : 1) * 2.4);
    const rf = clamp(r0 + (r1 - r0) * u + arch, 1, ctx.rows - 2);
    const cf = c0 + (c1 - c0) * u;

    const p0 = k % 4;
    const p1 = (k + 1) % 4;
    const plate = u < 0.5 ? p0 : p1;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}

export function mode12LeWittPerimeter(ctx, gridBytes, time) {
  const period = 18.0;
  const cycle = time / period + 0.25;
  const dots = ctx.word.dots;

  const top = 1;
  const bottom = ctx.rows - 2;
  const left = 1;
  const right = ctx.cols - 2;
  const wSpan = Math.max(1, right - left);
  const hSpan = Math.max(1, bottom - top);
  const perimLen = 2 * (wSpan + hSpan);

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const pDist = (i / dots.length) * perimLen;
    let pr = top;
    let pc = left;

    if (pDist < wSpan) {
      pr = top;
      pc = left + pDist;
    } else if (pDist < wSpan + hSpan) {
      pr = top + (pDist - wSpan);
      pc = right;
    } else if (pDist < 2 * wSpan + hSpan) {
      pr = bottom;
      pc = right - (pDist - wSpan - hSpan);
    } else {
      pr = bottom - (pDist - 2 * wSpan - hSpan);
      pc = left;
    }

    const lag = (i / dots.length) * 0.16;
    const localCycle = Math.max(0, cycle - lag);
    const k = Math.floor(localCycle);
    const lf = localCycle - k;
    const wp = ctx.getCenteredWaypoint(k);

    const magnet =
      smoothstep(0.08, 0.38, lf) * (1.0 - smoothstep(0.62, 0.92, lf));

    const uH = smoothstep(0.0, 0.55, magnet);
    const uV = smoothstep(0.45, 1.0, magnet);

    const rf = pr + (wp.row + d.dr - pr) * uV;
    const cf = pc + (wp.col + d.dc - pc) * uH;

    const baseP = lf < 0.82 ? wp.plate : (wp.plate + 1) % 4;
    const plate = magnet < 0.35 && i % 2 === 1 ? (baseP + 2) % 4 : baseP;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}
