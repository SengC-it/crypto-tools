import type { Candle, Signal } from '../types';

export type SignalOutcomeStatus = 'open' | 'take_profit' | 'stop_loss' | 'expired' | 'manual_close';

export interface EvaluatedSignalOutcome {
  status: SignalOutcomeStatus;
  checked_until: string;
  exit_price?: number;
  exit_at?: string;
  max_favorable_excursion_pct: number;
  max_adverse_excursion_pct: number;
  r_multiple: number;
}

function pnlPct(signal: Signal, price: number): number {
  if (signal.direction === 'long') {
    return ((price - signal.entry_price) / signal.entry_price) * 100;
  }
  return ((signal.entry_price - price) / signal.entry_price) * 100;
}

function riskPct(signal: Signal): number {
  return Math.abs(pnlPct(signal, signal.stop_loss));
}

function hitStop(signal: Signal, candle: Candle): boolean {
  return signal.direction === 'long'
    ? candle.low <= signal.stop_loss
    : candle.high >= signal.stop_loss;
}

function hitTakeProfit(signal: Signal, candle: Candle): boolean {
  return signal.direction === 'long'
    ? candle.high >= signal.take_profit
    : candle.low <= signal.take_profit;
}

function favorablePct(signal: Signal, candle: Candle): number {
  const bestPrice = signal.direction === 'long' ? candle.high : candle.low;
  return pnlPct(signal, bestPrice);
}

function adversePct(signal: Signal, candle: Candle): number {
  const worstPrice = signal.direction === 'long' ? candle.low : candle.high;
  return pnlPct(signal, worstPrice);
}

export function evaluateSignalOutcome(signal: Signal, candles: Candle[]): EvaluatedSignalOutcome {
  const afterEntry = candles.filter(candle => {
    if (!signal.created_at) return true;
    return candle.timestamp >= new Date(signal.created_at).getTime();
  });

  let maxFavorable = 0;
  let maxAdverse = 0;
  const risk = riskPct(signal);

  for (const candle of afterEntry) {
    maxFavorable = Math.max(maxFavorable, favorablePct(signal, candle));
    maxAdverse = Math.min(maxAdverse, adversePct(signal, candle));

    // Conservative same-candle tie-break: count the stop first when path is unknown.
    if (hitStop(signal, candle)) {
      const pnl = pnlPct(signal, signal.stop_loss);
      return {
        status: 'stop_loss',
        checked_until: new Date(candle.timestamp).toISOString(),
        exit_price: signal.stop_loss,
        exit_at: new Date(candle.timestamp).toISOString(),
        max_favorable_excursion_pct: maxFavorable,
        max_adverse_excursion_pct: maxAdverse,
        r_multiple: risk > 0 ? pnl / risk : 0,
      };
    }

    if (hitTakeProfit(signal, candle)) {
      const pnl = pnlPct(signal, signal.take_profit);
      return {
        status: 'take_profit',
        checked_until: new Date(candle.timestamp).toISOString(),
        exit_price: signal.take_profit,
        exit_at: new Date(candle.timestamp).toISOString(),
        max_favorable_excursion_pct: maxFavorable,
        max_adverse_excursion_pct: maxAdverse,
        r_multiple: risk > 0 ? pnl / risk : 0,
      };
    }
  }

  const last = afterEntry[afterEntry.length - 1] ?? candles[candles.length - 1];
  return {
    status: 'open',
    checked_until: last ? new Date(last.timestamp).toISOString() : new Date().toISOString(),
    max_favorable_excursion_pct: maxFavorable,
    max_adverse_excursion_pct: maxAdverse,
    r_multiple: 0,
  };
}
