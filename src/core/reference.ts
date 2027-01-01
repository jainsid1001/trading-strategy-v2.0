/**
 * Independent reference arithmetic implementation (Section 03 & 22F).
 * Does NOT import from engine.ts or analytics.ts.
 */

export function referenceSimpleSma(closes: number[], idx: number, n: number): number | null {
  if (idx < n - 1) return null;
  let total = 0;
  for (let i = idx - n + 1; i <= idx; i++) total += closes[i];
  return total / n;
}

export function referenceFourSessionGap(smaWindow: number): {
  closingEquity: number[];
  maxDrawdown: number;
  fills: Array<{ day: number; side: 'BUY' | 'SELL'; shares: number; price: number }>;
  requestedBuyShares: number | null;
} {
  const opens = [10, 10, 15, 11];
  const closes = [10, 12, 10, 8];
  let cash = 1200;
  let shares = 0;
  let pendingSide: 'BUY' | 'SELL' | null = null;
  let pendingQty = 0;
  let requestedBuyShares: number | null = null;
  const fills: Array<{ day: number; side: 'BUY' | 'SELL'; shares: number; price: number }> = [];
  const closingEquity: number[] = [];

  for (let i = 0; i < 4; i++) {
    if (pendingSide === 'BUY') {
      const affordable = Math.floor(cash / opens[i]);
      const qty = Math.min(pendingQty, affordable);
      if (qty > 0) {
        cash -= qty * opens[i];
        shares += qty;
        fills.push({ day: i + 1, side: 'BUY', shares: qty, price: opens[i] });
      }
      pendingSide = null;
      pendingQty = 0;
    } else if (pendingSide === 'SELL') {
      cash += shares * opens[i];
      fills.push({ day: i + 1, side: 'SELL', shares, price: opens[i] });
      shares = 0;
      pendingSide = null;
      pendingQty = 0;
    }

    closingEquity.push(cash + shares * closes[i]);

    const sma = referenceSimpleSma(closes, i, smaWindow);
    if (sma !== null) {
      if (shares === 0 && closes[i] > sma) {
        pendingSide = 'BUY';
        pendingQty = Math.floor(cash / closes[i]);
        requestedBuyShares = pendingQty;
      } else if (shares > 0 && closes[i] < sma) {
        pendingSide = 'SELL';
        pendingQty = shares;
      }
    }
  }

  let peak = closingEquity[0];
  let mdd = 0;
  for (const eq of closingEquity) {
    if (eq > peak) peak = eq;
    const dd = (peak - eq) / peak;
    if (dd > mdd) mdd = dd;
  }

  return { closingEquity, maxDrawdown: mdd, fills, requestedBuyShares };
}

export function referenceRoundTripCost(
  shares: number,
  buyPrice: number,
  sellPrice: number,
  bpsPerSide: number
): { buyFee: number; sellFee: number; totalFees: number; netGain: number } {
  const buyFee = shares * buyPrice * (bpsPerSide / 10000);
  const sellFee = shares * sellPrice * (bpsPerSide / 10000);
  const totalFees = buyFee + sellFee;
  const netGain = shares * (sellPrice - buyPrice) - totalFees;
  return { buyFee, sellFee, totalFees, netGain };
}

export function referenceRollingCount(totalCompleteMonths: number, horizonMonths: number): number {
  return Math.max(0, totalCompleteMonths - horizonMonths + 1);
}
