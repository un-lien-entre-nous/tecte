/**
 * Grupo VI · Sistemas mecánicos delicados y constructivismo (Modos 21 a 24)
 */
import { clamp, easeInOutCubic, smoothstep } from './utils.js';

export function mode21JacquardLoom(ctx, gridBytes, time) {
  const period = 18.0;
  const cycle = time / period + 0.25;
  const dots = ctx.word.dots;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const isWarp = i % 2 === 0;

    const lag = (isWarp ? d.dc / ctx.word.width : d.dr / ctx.word.height) * 0.16;
    const localCycle = Math.max(0, cycle - lag);
    const k = Math.floor(localCycle);
    const lf = localCycle - k;
    const wp = ctx.getCenteredWaypoint(k);

    const targetR = wp.row + d.dr;
    const targetC = wp.col + d.dc;

    let offset = 0;
    if (lf < 0.36) {
      offset = -(1.0 - easeInOutCubic(lf / 0.36));
    } else if (lf > 0.64) {
      offset = easeInOutCubic((lf - 0.64) / 0.36);
    }

    const baseP = lf < 0.85 ? wp.plate : (wp.plate + 1) % 4;
    const weftP = (baseP + 1) % 4;
    const isAccentDetail =
      (d.letterIndex === 4 && d.localR <= 1) ||
      (d.letterIndex === 3 && d.localR === 3 && (d.localC === 0 || d.localC === 3));

    if (isWarp) {
      const rfUnwrapped = targetR + offset * ctx.rows;
      ctx.depositVerticalWrapHole(gridBytes, rfUnwrapped, targetC, baseP, 0.96);
    } else {
      const cfRaw = targetC + offset * ctx.cols;
      const cf = ((cfRaw % ctx.cols) + ctx.cols) % ctx.cols;
      // Transición sedosa sin salto brusco de 1 frame, conservando contrapunto en la tilde y travesaño
      const lockMix = isAccentDetail
        ? 0.0
        : 1.0 - smoothstep(0.015, 0.14, Math.abs(offset));
      if (lockMix < 0.98) {
        ctx.depositHole(gridBytes, targetR, cf, weftP, (1.0 - lockMix) * 0.96);
      }
      if (lockMix > 0.02) {
        ctx.depositHole(gridBytes, targetR, cf, baseP, lockMix * 0.96);
      }
    }
  }
}

export function mode22AbacusRails(ctx, gridBytes, time) {
  const period = 17.5;
  const cycle = time / period + 0.25;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getCenteredWaypoint(0);
  const abacusSlots = ctx.abacusSlots;

  const gather =
    smoothstep(0.08, 0.40, f) * (1.0 - smoothstep(0.62, 0.92, f));

  const mainPlate = k % 4;
  const rightBeadPlate = (k + 2) % 4;

  for (let i = 0; i < abacusSlots.length; i++) {
    const slot = abacusSlots[i];
    const d = slot.dot;

    const beadLag = (d.dr / 9) * 0.10 + slot.orderFromCenter * 0.015;
    const u = easeInOutCubic(clamp(gather * 1.14 - beadLag, 0, 1));

    const restC = slot.goRight
      ? ctx.cols - 2 - slot.edgeRank
      : 1 + slot.edgeRank;
    const targetC = wp.col + d.dc;

    const rf = wp.row + d.dr;
    const cf = clamp(restC + (targetC - restC) * u, 1, ctx.cols - 2);
    const isAcute = d.letterIndex === 4 && d.localR <= 1;

    if (!slot.goRight) {
      ctx.depositHole(gridBytes, rf, cf, mainPlate, 0.97);
    } else {
      const blendMain = isAcute ? 0.0 : smoothstep(0.74, 0.94, u);
      if (blendMain < 0.98) {
        ctx.depositHole(gridBytes, rf, cf, rightBeadPlate, (1.0 - blendMain) * 0.97);
      }
      if (blendMain > 0.02) {
        ctx.depositHole(gridBytes, rf, cf, mainPlate, blendMain * 0.97);
      }
    }
  }
}

export function mode23DendriticFrost(ctx, gridBytes, time) {
  const period = 16.5;
  const cycle = time / period + 0.12;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getZoneWaypoint(k);
  const orderList = k % 2 === 0 ? ctx.bfsFromLeft : ctx.bfsFromRight;
  const N = orderList.length;

  ctx.setExactHole(
    gridBytes,
    wp.row + orderList[0].dr,
    wp.col + orderList[0].dc,
    k % 4,
    0.98
  );

  const growProgress = smoothstep(0.04, 0.50, f);
  const retractProgress = smoothstep(0.70, 0.96, f);

  const mainPlate = k % 4;
  const tipPlate = (k + 1) % 4;

  for (let rank = 0; rank < N; rank++) {
    const d = orderList[rank];
    const normRank = rank / Math.max(1, N - 1);

    const born = smoothstep(normRank * 0.88, normRank * 0.88 + 0.11, growProgress);
    const vanished = smoothstep(normRank * 0.88, normRank * 0.88 + 0.11, retractProgress);
    const life = born * (1.0 - vanished);

    if (life <= 0.01) continue;

    const r = wp.row + d.dr;
    const c = wp.col + d.dc;

    const isGrowingTip = born > 0.05 && born < 0.92 && retractProgress < 0.01;
    if (isGrowingTip) {
      ctx.setExactHole(gridBytes, r, c, tipPlate, life * 0.95);
    } else {
      ctx.setExactHole(gridBytes, r, c, mainPlate, life * 0.98);
    }
  }
}

export function mode24BauhausBlocks(ctx, gridBytes, time) {
  const period = 17.5;
  const cycle = time / period + 0.25;
  const k = Math.floor(cycle);
  const f = cycle - k;

  const wp = ctx.getCenteredWaypoint(k);
  const dots = ctx.word.dots;

  const lock =
    smoothstep(0.10, 0.40, f) * (1.0 - smoothstep(0.62, 0.92, f));
  const apart = 1.0 - easeInOutCubic(lock);

  const blockVectors = [
    [-4, -3],
    [4, -2],
    [-3, 2],
    [4, -1],
    [-4, -2],
    [3, 3],
    [-5, 1],
    [4, 2],
    [-5, 4],
    [3, -2],
  ];

  const baseP = f < 0.85 ? wp.plate : (wp.plate + 1) % 4;

  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const subPiece =
      d.letterIndex === 0
        ? d.localR === 1
          ? 0
          : 1
        : d.letterIndex === 3
          ? d.localR === 3 && (d.localC === 0 || d.localC === 3)
            ? 6
            : 7
          : d.localR <= 5
            ? d.letterIndex * 2
            : d.letterIndex * 2 + 1;

    const vec = blockVectors[subPiece];
    const rf = clamp(wp.row + d.dr + vec[0] * apart, 1, ctx.rows - 2);
    const cf = clamp(wp.col + d.dc + vec[1] * apart, 1, ctx.cols - 2);

    const plate = apart < 0.08 ? baseP : (baseP + (subPiece % 3)) % 4;
    ctx.depositHole(gridBytes, rf, cf, plate, 0.98);
  }
}
