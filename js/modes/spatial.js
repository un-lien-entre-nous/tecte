/**
 * Grupo II · Espacio completo, constelaciones y campos lentos (Modo 0 + Modos 5 a 8)
 */
import { clamp, easeInOutCubic, easeInOutSine, hash01, smoothstep } from './utils.js';

export function mode00Constellation(ctx, gridBytes, time) {
  const beat = 16.0;
  const cyclePos = time / beat + 0.12;
  const dots = ctx.word.dots;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const lag = ctx.dotThresholds[i] * 0.24;
    const tau = Math.max(0, cyclePos - lag);
    const k = Math.floor(tau);
    const f = tau - k;

    const w0 = ctx.getZoneWaypoint(k);
    const w1 = ctx.getZoneWaypoint(k + 1);
    const [sr, sc] = ctx.getStarPosition(i, k);

    if (f <= 0.30) {
      ctx.depositHole(gridBytes, w0.row + d.dr, w0.col + d.dc, w0.plate, 0.98);
    } else if (f <= 0.64) {
      const u = easeInOutSine((f - 0.30) / 0.34);
      const rf = w0.row + d.dr + (sr - (w0.row + d.dr)) * u;
      const cf = w0.col + d.dc + (sc - (w0.col + d.dc)) * u;
      const plate = u < 0.65 ? w0.plate : i % 2 === 0 ? w0.plate : w1.plate;
      ctx.depositHole(gridBytes, rf, cf, plate, 0.95);
    } else {
      const u = easeInOutCubic((f - 0.64) / 0.36);
      const rf = sr + (w1.row + d.dr - sr) * u;
      const cf = sc + (w1.col + d.dc - sc) * u;
      const plate = u < 0.35 ? (i % 2 === 0 ? w0.plate : w1.plate) : w1.plate;
      ctx.depositHole(gridBytes, rf, cf, plate, 0.96);
    }
  }
}

export function mode05BrownianSuspension(ctx, gridBytes, time) {
  const period = 22.0;
  const cycle = time / period + 0.25;
  const dots = ctx.word.dots;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const orb = ctx.orbits[i];

    const nR =
      Math.sin(time * orb.freqR * 0.45 + orb.phaseR) * 0.62 +
      Math.sin(time * orb.freqC * 0.28 + i * 1.7) * 0.38;
    const nC =
      Math.cos(time * orb.freqC * 0.42 + orb.phaseC) * 0.62 +
      Math.cos(time * orb.freqR * 0.31 + i * 2.3) * 0.38;

    const floatR = 1.5 + (nR * 0.5 + 0.5) * (ctx.rows - 4);
    const floatC = 1.5 + (nC * 0.5 + 0.5) * (ctx.cols - 4);

    const lag = ctx.dotThresholds[i] * 0.14;
    const localCycle = Math.max(0, cycle - lag);
    const k = Math.floor(localCycle);
    const lf = localCycle - k;
    const wp = ctx.getZoneWaypoint(k);

    const magnet =
      smoothstep(0.10, 0.42, lf) * (1.0 - smoothstep(0.62, 0.92, lf));

    const rf = floatR + (wp.row + d.dr - floatR) * magnet;
    const cf = floatC + (wp.col + d.dc - floatC) * magnet;

    const nextP = (wp.plate + 1) % 4;
    let plate = lf < 0.8 ? wp.plate : nextP;
    if (magnet < 0.25 && i % 4 === 0) {
      plate = (plate + 2) % 4;
    }

    ctx.depositHole(gridBytes, rf, cf, plate, 0.96);
  }
}

export function mode06ParallaxPlanes(ctx, gridBytes, time) {
  const period = 19.0;
  const cycle = time / period + 0.5;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getCenteredWaypoint(k);
  const dots = ctx.word.dots;

  let wave = 0;
  if (f < 0.38) {
    wave = -(1.0 - smoothstep(0.0, 0.38, f));
  } else if (f > 0.62) {
    wave = smoothstep(0.62, 1.0, f);
  }

  const maxSpanC = ctx.cols * 0.42;
  const maxSpanR = ctx.rows * 0.22;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const plane = i % 3;
    const speedFactor = [0.45, 0.85, 1.35][plane];
    const dirR = plane === 1 ? -1 : 1;

    const cfRaw = wp.col + d.dc + wave * maxSpanC * speedFactor;
    const rfRaw = wp.row + d.dr + wave * maxSpanR * speedFactor * 0.5 * dirR;

    const cf = ((cfRaw % ctx.cols) + ctx.cols) % ctx.cols;
    const rf = clamp(rfRaw, 1, ctx.rows - 2);

    const aligned = 1.0 - Math.min(1, Math.abs(wave) * 3.2);
    const plate = aligned > 0.65 ? wp.plate : (wp.plate + plane) % 4;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}

export function mode07TidalShore(ctx, gridBytes, time) {
  const period = 18.0;
  const cycle = time / period + 0.22;
  const dots = ctx.word.dots;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const lag = (d.dc / ctx.word.width) * 0.14 + hash01(i * 4.1) * 0.06;
    const localCycle = Math.max(0, cycle - lag);
    const k = Math.floor(localCycle);
    const lf = localCycle - k;

    const wp = ctx.getCenteredWaypoint(k);

    const shoreC = clamp(
      2 + (i / dots.length) * (ctx.cols - 5) + Math.sin(time * 0.4 + i) * 0.6,
      1,
      ctx.cols - 2
    );
    const shoreR = ctx.rows - 2 - (i % 2) * 0.85;

    const rise = smoothstep(0.08, 0.38, lf);
    const recede = 1.0 - smoothstep(0.64, 0.94, lf);
    const tide = rise * recede;

    const swell = Math.sin(tide * Math.PI) * -1.8;
    const rf = clamp(shoreR + (wp.row + d.dr - shoreR) * tide + swell, 1, ctx.rows - 2);
    const cf = shoreC + (wp.col + d.dc - shoreC) * easeInOutSine(tide);

    const baseP = lf < 0.82 ? wp.plate : (wp.plate + 1) % 4;
    const plate = tide < 0.3 && i % 3 === 0 ? (baseP + 2) % 4 : baseP;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}

export function mode08RadialBreath(ctx, gridBytes, time) {
  const period = 17.5;
  const cycle = time / period + 0.25;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getCenteredWaypoint(k);
  const dots = ctx.word.dots;

  const wordCenterR = wp.row + (ctx.word.height - 1) * 0.5;
  const wordCenterC = wp.col + (ctx.word.width - 1) * 0.5;

  const condense =
    smoothstep(0.08, 0.38, f) * (1.0 - smoothstep(0.62, 0.92, f));
  const expand = 1.0 - condense;

  const maxScaleC = Math.max(1.4, (ctx.cols - 4) / ctx.word.width);
  const maxScaleR = Math.max(1.6, (ctx.rows - 4) / ctx.word.height);

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const relR = wp.row + d.dr - wordCenterR;
    const relC = wp.col + d.dc - wordCenterC;

    const breathJitterR = Math.sin(time * 0.5 + i * 0.9) * 1.1 * expand;
    const breathJitterC = Math.cos(time * 0.45 + i * 1.1) * 1.3 * expand;

    const scaleR = 1.0 + (maxScaleR - 1.0) * expand;
    const scaleC = 1.0 + (maxScaleC - 1.0) * expand;

    const rf = clamp(wordCenterR + relR * scaleR + breathJitterR, 1, ctx.rows - 2);
    const cf = clamp(wordCenterC + relC * scaleC + breathJitterC, 1, ctx.cols - 2);

    const baseP = f < 0.85 ? wp.plate : (wp.plate + 1) % 4;
    const plate = expand > 0.55 && d.letterIndex % 2 === 1 ? (baseP + 1) % 4 : baseP;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}
