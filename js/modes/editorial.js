/**
 * Grupo IV · Libro, página en blanco y poesía concreta (Modos 13 a 16)
 */
import { clamp, easeInOutCubic, easeInOutSine, smoothstep } from './utils.js';

export function mode13PoemToWord(ctx, gridBytes, time) {
  const period = 19.0;
  const cycle = time / period + 0.25;
  const dots = ctx.word.dots;

  const poemLeft = Math.max(3, Math.round(ctx.cols * 0.18));
  const poemTop = Math.max(2, Math.round(ctx.rows * 0.18));
  const lineLengths = [21, 18, 15, 19, 17, 12];

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];

    let rem = i;
    let lineIdx = 0;
    while (lineIdx < lineLengths.length - 1 && rem >= lineLengths[lineIdx]) {
      rem -= lineLengths[lineIdx];
      lineIdx++;
    }

    const wordBreaks = Math.floor(rem / 4);
    const stanzaGap = lineIdx >= 4 ? 2 : 0;
    const poemR = clamp(poemTop + lineIdx * 2 + stanzaGap, 1, ctx.rows - 2);
    const poemC = clamp(poemLeft + rem + wordBreaks * 2, 1, ctx.cols - 2);

    const lag = (lineIdx / 6) * 0.15;
    const localCycle = Math.max(0, cycle - lag);
    const k = Math.floor(localCycle);
    const lf = localCycle - k;
    const wp = ctx.getZoneWaypoint(k);

    const magnet =
      smoothstep(0.10, 0.40, lf) * (1.0 - smoothstep(0.62, 0.92, lf));

    const rf = poemR + (wp.row + d.dr - poemR) * easeInOutCubic(magnet);
    const cf = poemC + (wp.col + d.dc - poemC) * easeInOutCubic(magnet);

    const baseP = lf < 0.82 ? wp.plate : (wp.plate + 1) % 4;
    const plate = magnet < 0.3 && lineIdx >= 4 ? (baseP + 1) % 4 : baseP;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}

export function mode14OrigamiFold(ctx, gridBytes, time) {
  const period = 17.5;
  const cycle = time / period + 0.25;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const dots = ctx.word.dots;
  const foldHoriz = k % 2 === 0;

  const { minR, maxR, minC, maxC } = ctx.getBounds();
  const baseRow = foldHoriz ? Math.round((minR + maxR) * 0.5) : maxR - 1;
  const baseCol = foldHoriz ? maxC - 1 : Math.round((minC + maxC) * 0.5);

  const foldClosed =
    smoothstep(0.10, 0.40, f) * (1.0 - smoothstep(0.62, 0.92, f));
  const openAmt = 1.0 - easeInOutSine(foldClosed);

  const axisC = (ctx.cols - 1) * 0.5;
  const axisR = (ctx.rows - 1) * 0.5;
  const mainPlate = k % 4;
  const mirrorPlate = (k + 1) % 4;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const targetR = baseRow + d.dr;
    const targetC = baseCol + d.dc;

    if (i % 2 === 0) {
      ctx.depositHole(gridBytes, targetR, targetC, mainPlate, 0.97);
      continue;
    }

    const mirrorR = foldHoriz ? targetR : clamp(2 * axisR - targetR, 1, ctx.rows - 2);
    const mirrorC = foldHoriz ? clamp(2 * axisC - targetC, 1, ctx.cols - 2) : targetC;

    const rf = targetR + (mirrorR - targetR) * openAmt;
    const cf = targetC + (mirrorC - targetC) * openAmt;
    const plate = openAmt < 0.12 ? mainPlate : mirrorPlate;

    ctx.depositHole(gridBytes, rf, cf, plate, 0.97);
  }
}

export function mode15MarginSilence(ctx, gridBytes, time) {
  const period = 19.5;
  const cycle = time / period + 0.25;
  const dots = ctx.word.dots;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const isTopMargin = i % 2 === 0;
    const slotIdx = Math.floor(i / 2);
    const totalPerEdge = Math.ceil(dots.length / 2);

    const marginR = isTopMargin ? 1 : ctx.rows - 2;
    const marginC = clamp(
      2 + (slotIdx / Math.max(1, totalPerEdge - 1)) * (ctx.cols - 5),
      1,
      ctx.cols - 2
    );

    const lag = (d.dc / ctx.word.width) * 0.16;
    const localCycle = Math.max(0, cycle - lag);
    const k = Math.floor(localCycle);
    const lf = localCycle - k;
    const wp = ctx.getCenteredWaypoint(k);

    const magnet =
      smoothstep(0.10, 0.40, lf) * (1.0 - smoothstep(0.62, 0.92, lf));
    const u = easeInOutCubic(magnet);

    const rf = marginR + (wp.row + d.dr - marginR) * u;
    const cf = marginC + (wp.col + d.dc - marginC) * easeInOutSine(magnet);

    const baseP = lf < 0.82 ? wp.plate : (wp.plate + 1) % 4;
    const edgeP = (baseP + 1) % 4;
    const isAcute = d.letterIndex === 4 && d.localR <= 1;

    if (isTopMargin) {
      ctx.depositHole(gridBytes, rf, cf, isAcute ? edgeP : baseP, 0.97);
    } else {
      const harmonize = isAcute ? 0.0 : smoothstep(0.32, 0.72, magnet);
      if (harmonize < 0.98) {
        ctx.depositHole(gridBytes, rf, cf, edgeP, (1.0 - harmonize) * 0.97);
      }
      if (harmonize > 0.02) {
        ctx.depositHole(gridBytes, rf, cf, baseP, harmonize * 0.97);
      }
    }
  }
}

export function mode16Palimpsest(ctx, gridBytes, time) {
  const beat = 13.0;
  const cyclePos = time / beat;
  const k = Math.floor(cyclePos);
  const f = cyclePos - k;

  const { minR, maxR, minC, maxC } = ctx.getBounds();
  const palimpsestPos = (step) => {
    const rFrac = Math.sin(step * 0.95 + 0.8) * 0.42 + 0.5;
    const cFrac = Math.cos(step * 0.75 + 2.1) * 0.42 + 0.5;
    return {
      row: clamp(Math.round(minR + (maxR - minR) * rFrac), minR, maxR),
      col: clamp(Math.round(minC + (maxC - minC) * cFrac), minC, maxC),
      plate: ((step % 4) + 4) % 4,
    };
  };

  const wCurr = palimpsestPos(k);
  const wNext = palimpsestPos(k + 1);
  const dots = ctx.word.dots;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const th = ctx.dotThresholds[i];

    const onStart = 0.16 + th * 0.85;
    const wNew = smoothstep(onStart, onStart + 0.22, f);

    const offStart = 0.36 + th * 0.85;
    const wOld = 1.0 - smoothstep(offStart, offStart + 0.22, f);

    if (wOld > 0.01) {
      ctx.setExactHole(
        gridBytes,
        wCurr.row + d.dr,
        wCurr.col + d.dc,
        wCurr.plate,
        wOld * 0.97
      );
    }
    if (wNew > 0.01) {
      ctx.setExactHole(
        gridBytes,
        wNext.row + d.dr,
        wNext.col + d.dc,
        wNext.plate,
        wNew * 0.97
      );
    }
  }
}
