/**
 * Grupo V · Óptica, Moiré y ritmo musical (Modos 17 a 20)
 */
import { clamp, easeInOutSine, smoothstep } from './utils.js';

export function mode17DualMoire(ctx, gridBytes, time) {
  const period = 19.5;
  const cycle = time / period + 0.25;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getCenteredWaypoint(k);
  const dots = ctx.word.dots;

  const meshCols = 11;
  const meshRows = 5;

  const lock =
    smoothstep(0.10, 0.40, f) * (1.0 - smoothstep(0.62, 0.92, f));
  const freeAmt = 1.0 - easeInOutSine(lock);

  const slide = Math.sin(time * 0.22) * (ctx.cols * 0.22);

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const gridId = i % 2;
    const idxInGrid = Math.floor(i / 2);
    const mr = Math.floor(idxInGrid / meshCols);
    const mc = idxInGrid % meshCols;

    const baseR = 2 + (mr / Math.max(1, meshRows - 1)) * (ctx.rows - 5);
    const baseC = 3 + (mc / Math.max(1, meshCols - 1)) * (ctx.cols - 7);

    const dir = gridId === 0 ? 1 : -1;
    const moireC = (((baseC + slide * dir) % (ctx.cols - 4)) + (ctx.cols - 4)) % (ctx.cols - 4) + 2;
    const moireR = clamp(baseR + (gridId === 1 ? 0.6 : -0.6) * Math.cos(time * 0.18), 1, ctx.rows - 2);

    const rf = wp.row + d.dr + (moireR - (wp.row + d.dr)) * freeAmt;
    const cf = wp.col + d.dc + (moireC - (wp.col + d.dc)) * freeAmt;

    const baseP = f < 0.85 ? wp.plate : (wp.plate + 1) % 4;
    const plate = freeAmt < 0.15 ? baseP : (baseP + gridId) % 4;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}

export function mode18ReichPendulums(ctx, gridBytes, time) {
  const period = 24.0;
  const cycle = time / period + 0.5;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getCenteredWaypoint(0);
  const dots = ctx.word.dots;

  const distFromSync = Math.abs(f - 0.5) * 2.0;
  const ampEnv = smoothstep(0.08, 0.45, distFromSync);
  const maxAmp = Math.max(2.5, (ctx.rows - ctx.word.height - 3) * 0.48);

  const basePlate = Math.floor((time + period * 0.5) / period) % 4;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const harmonicCycles = 1 + (d.dc % 10) * 0.5;
    const phase = (f - 0.5) * Math.PI * 2 * harmonicCycles;

    const offsetR = Math.sin(phase) * maxAmp * ampEnv;
    const rf = clamp(wp.row + d.dr + offsetR, 1, ctx.rows - 2);
    const cf = wp.col + d.dc;

    const plate =
      ampEnv > 0.4 && d.dc % 2 === 1 ? (basePlate + 2) % 4 : basePlate;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}

export function mode19VenetianBlind(ctx, gridBytes, time) {
  const period = 16.5;
  const cycle = time / period;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getCenteredWaypoint(k);
  const dots = ctx.word.dots;

  const shearEnv =
    smoothstep(0.14, 0.46, f) * (1.0 - smoothstep(0.56, 0.88, f));
  const maxShear = Math.min(10.0, Math.max(4.0, (ctx.cols - ctx.word.width) * 0.48));

  const mainPlate = k % 4;
  const oddPlate = (k + 1) % 4;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const isOddRow = d.dr % 2 === 1;
    const dir = isOddRow ? 1 : -1;

    const rowCurve = 0.7 + (d.dr / ctx.word.height) * 0.5;
    const shiftC = dir * maxShear * easeInOutSine(shearEnv) * rowCurve;

    const rf = wp.row + d.dr;
    const cf = clamp(wp.col + d.dc + shiftC, 1, ctx.cols - 2);
    const plate = shearEnv > 0.12 && isOddRow ? oddPlate : mainPlate;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}

export function mode20SunShadow(ctx, gridBytes, time) {
  const wp = ctx.getCenteredWaypoint(0);
  const dots = ctx.word.dots;

  const mainPlate = Math.floor(time / 22.0) % 4;
  const shadowPlate = (mainPlate + 2) % 4;

  const sunAngle = time * 0.22;
  const shadowR = Math.sin(sunAngle) * 2.6;
  const shadowC = Math.cos(sunAngle) * 3.8;

  for (let i = 0; i < dots.length; i += 2) {
    const d = dots[i];
    const sr = clamp(wp.row + d.dr + shadowR, 1, ctx.rows - 2);
    const sc = clamp(wp.col + d.dc + shadowC, 1, ctx.cols - 2);
    ctx.depositHole(gridBytes, sr, sc, shadowPlate, 0.88);
  }

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    ctx.depositHole(gridBytes, wp.row + d.dr, wp.col + d.dc, mainPlate, 0.98);
  }
}
