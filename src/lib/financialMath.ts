import type {
  AnalyticsResponse,
  AssetClass,
  BreakdownRow,
  DashboardKPIs,
  Trade,
  TradingSession,
} from '../types/trading.ts';

/**
 * Classifies a trading instrument symbol into its canonical AssetClass.
 */
export function detectAssetClass(symbolRaw: string): AssetClass {
  const s = (symbolRaw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.includes('XAU') || s.includes('GOLD') || s.includes('XAG')) return 'GOLD';
  if (
    s.includes('BTC') ||
    s.includes('ETH') ||
    s.includes('SOL') ||
    s.includes('XRP') ||
    s.includes('BNB') ||
    s.includes('DOGE') ||
    s.includes('ADA') ||
    s.endsWith('USDT')
  ) {
    return 'CRYPTO';
  }
  if (
    s.includes('NAS') ||
    s.includes('US30') ||
    s.includes('US100') ||
    s.includes('US500') ||
    s.includes('SPX') ||
    s.includes('NDX') ||
    s.includes('DJI') ||
    s.includes('GER40') ||
    s.includes('DAX') ||
    s.includes('UK100') ||
    s.includes('JP225')
  ) {
    return 'INDICES';
  }
  if (s.includes('WTI') || s.includes('BRENT') || s.includes('USOIL') || s.includes('UKOIL')) {
    return 'COMMODITIES';
  }
  return 'FOREX';
}

/**
 * Infers trading session from UTC/broker time string (HH:mm or ISO timestamp).
 */
export function detectTradingSession(openTimeOrDate: string): TradingSession {
  let hour = 13;
  const timeMatch = openTimeOrDate.match(/(\d{1,2}):(\d{2})/);
  if (timeMatch) {
    hour = parseInt(timeMatch[1], 10);
  } else {
    const d = new Date(openTimeOrDate);
    if (!isNaN(d.getTime())) hour = d.getUTCHours();
  }

  if (hour >= 0 && hour < 7) return 'ASIAN';
  if (hour >= 7 && hour < 12) return 'LONDON';
  if (hour >= 12 && hour < 16) return 'OVERLAP';
  return 'NEW_YORK';
}

/**
 * Calculates holding time in minutes between open date/time and close date/time.
 */
export function calculateHoldingMinutes(
  openDate: string,
  openTime: string,
  closeDate: string,
  closeTime: string
): number {
  const openStr = openDate.includes('T') ? openDate : `${openDate}T${openTime || '00:00:00'}`;
  const closeStr = closeDate.includes('T') ? closeDate : `${closeDate}T${closeTime || '00:00:00'}`;
  const openMs = new Date(openStr).getTime();
  const closeMs = new Date(closeStr).getTime();
  if (isNaN(openMs) || isNaN(closeMs) || closeMs < openMs) return 0;
  return Math.round((closeMs - openMs) / 60000);
}

/**
 * Calculates theoretical R:R ratio from entry, exit/target, and stop loss if available.
 */
export function calculateRiskRewardRatio(
  tradeType: 'BUY' | 'SELL',
  entryPrice: number,
  exitPrice: number,
  stopLoss: number | null,
  takeProfit: number | null,
  netProfit?: number,
  riskAmount?: number | null
): number | null {
  if (riskAmount && riskAmount > 0 && typeof netProfit === 'number') {
    return Number((Math.abs(netProfit) / riskAmount).toFixed(2));
  }
  if (!stopLoss || stopLoss <= 0 || entryPrice <= 0) return null;
  const riskDist = Math.abs(entryPrice - stopLoss);
  if (riskDist === 0) return null;

  const targetRef = takeProfit && takeProfit > 0 ? takeProfit : exitPrice;
  if (!targetRef || targetRef <= 0) return null;

  const rewardDist =
    tradeType === 'BUY' ? targetRef - entryPrice : entryPrice - targetRef;
  return Number((Math.abs(rewardDist) / riskDist).toFixed(2));
}

function buildBreakdown(
  trades: Trade[],
  keyFn: (t: Trade) => { key: string; label: string }
): BreakdownRow[] {
  const groups = new Map<
    string,
    {
      label: string;
      trades: number;
      wins: number;
      losses: number;
      grossProfit: number;
      grossLoss: number;
      netProfit: number;
      rrSum: number;
      rrCount: number;
    }
  >();

  for (const t of trades) {
    const { key, label } = keyFn(t);
    const existing = groups.get(key) || {
      label,
      trades: 0,
      wins: 0,
      losses: 0,
      grossProfit: 0,
      grossLoss: 0,
      netProfit: 0,
      rrSum: 0,
      rrCount: 0,
    };

    existing.trades += 1;
    if (t.netProfit > 0) {
      existing.wins += 1;
      existing.grossProfit += t.netProfit;
    } else if (t.netProfit < 0) {
      existing.losses += 1;
      existing.grossLoss += Math.abs(t.netProfit);
    }
    existing.netProfit += t.netProfit;
    if (t.riskRewardRatio && t.riskRewardRatio > 0) {
      existing.rrSum += t.riskRewardRatio;
      existing.rrCount += 1;
    }
    groups.set(key, existing);
  }

  return Array.from(groups.entries())
    .map(([key, g]) => {
      const winRate = g.trades > 0 ? Number(((g.wins / g.trades) * 100).toFixed(2)) : 0;
      const profitFactor =
        g.grossLoss > 0
          ? Number((g.grossProfit / g.grossLoss).toFixed(2))
          : g.grossProfit > 0
          ? 99.99
          : 0;
      const expectancy = g.trades > 0 ? Number((g.netProfit / g.trades).toFixed(2)) : 0;
      const avgRR = g.rrCount > 0 ? Number((g.rrSum / g.rrCount).toFixed(2)) : 0;
      return {
        key,
        label: g.label,
        trades: g.trades,
        wins: g.wins,
        losses: g.losses,
        winRate,
        grossProfit: Number(g.grossProfit.toFixed(2)),
        grossLoss: Number(g.grossLoss.toFixed(2)),
        netProfit: Number(g.netProfit.toFixed(2)),
        profitFactor,
        expectancy,
        avgRR,
      };
    })
    .sort((a, b) => b.netProfit - a.netProfit);
}

/**
 * Computes all institutional trading KPIs, equity curves, drawdowns, and 7 dimensional breakdowns
 * strictly from actual closed trade records.
 */
export function computeTradingAnalytics(
  allTrades: Trade[],
  initialBalance = 10000
): AnalyticsResponse {
  const closedTrades = [...allTrades]
    .filter((t) => t.status === 'CLOSED')
    .sort((a, b) => {
      const da = `${a.closeDate || a.openDate} ${a.closeTime || a.openTime || '00:00'}`;
      const db = `${b.closeDate || b.openDate} ${b.closeTime || b.openTime || '00:00'}`;
      return da.localeCompare(db);
    });

  const totalTrades = closedTrades.length;
  let winningTrades = 0;
  let losingTrades = 0;
  let breakevenTrades = 0;
  let grossProfitFromWinners = 0;
  let grossLossFromLosers = 0;
  let netProfit = 0;
  let totalCommissions = 0;
  let totalSwaps = 0;
  let rrSum = 0;
  let rrCount = 0;
  let holdingSum = 0;

  let currentWinStreak = 0;
  let maxWinStreak = 0;
  let currentLossStreak = 0;
  let maxLossStreak = 0;

  let cumulativePnl = 0;
  let runningBalance = initialBalance;
  let peakBalance = initialBalance;
  let maxDrawdownAmount = 0;
  let maxDrawdownPercent = 0;

  const equityCurve: AnalyticsResponse['equityCurve'] = [
    {
      date: 'Start',
      tradeNumber: 0,
      symbol: 'Initial',
      pnl: 0,
      cumulativePnl: 0,
      balance: Number(initialBalance.toFixed(2)),
      drawdown: 0,
    },
  ];

  const dailyMap = new Map<
    string,
    { netProfit: number; grossProfit: number; grossLoss: number; trades: number; wins: number }
  >();
  const monthlyMap = new Map<
    string,
    { netProfit: number; trades: number; wins: number }
  >();

  closedTrades.forEach((t, idx) => {
    const pnl = Number(t.netProfit) || 0;
    netProfit += pnl;
    totalCommissions += Number(t.commission) || 0;
    totalSwaps += Number(t.swap) || 0;
    holdingSum += Number(t.holdingTimeMinutes) || 0;

    if (t.riskRewardRatio && t.riskRewardRatio > 0) {
      rrSum += t.riskRewardRatio;
      rrCount += 1;
    }

    if (pnl > 0) {
      winningTrades += 1;
      grossProfitFromWinners += pnl;
      currentWinStreak += 1;
      currentLossStreak = 0;
      if (currentWinStreak > maxWinStreak) maxWinStreak = currentWinStreak;
    } else if (pnl < 0) {
      losingTrades += 1;
      grossLossFromLosers += Math.abs(pnl);
      currentLossStreak += 1;
      currentWinStreak = 0;
      if (currentLossStreak > maxLossStreak) maxLossStreak = currentLossStreak;
    } else {
      breakevenTrades += 1;
      currentWinStreak = 0;
      currentLossStreak = 0;
    }

    cumulativePnl += pnl;
    runningBalance = initialBalance + cumulativePnl;
    if (runningBalance > peakBalance) {
      peakBalance = runningBalance;
    }
    const ddAmount = Math.max(0, peakBalance - runningBalance);
    const ddPercent = peakBalance > 0 ? (ddAmount / peakBalance) * 100 : 0;
    if (ddAmount > maxDrawdownAmount) maxDrawdownAmount = ddAmount;
    if (ddPercent > maxDrawdownPercent) maxDrawdownPercent = ddPercent;

    const dateStr = (t.closeDate || t.openDate || '').slice(0, 10) || `Trade #${idx + 1}`;
    equityCurve.push({
      date: dateStr,
      tradeNumber: idx + 1,
      symbol: t.symbol,
      pnl: Number(pnl.toFixed(2)),
      cumulativePnl: Number(cumulativePnl.toFixed(2)),
      balance: Number(runningBalance.toFixed(2)),
      drawdown: Number((-ddPercent).toFixed(2)),
    });

    // Daily aggregation
    const dayEntry = dailyMap.get(dateStr) || {
      netProfit: 0,
      grossProfit: 0,
      grossLoss: 0,
      trades: 0,
      wins: 0,
    };
    dayEntry.netProfit += pnl;
    if (pnl > 0) {
      dayEntry.grossProfit += pnl;
      dayEntry.wins += 1;
    } else if (pnl < 0) {
      dayEntry.grossLoss += Math.abs(pnl);
    }
    dayEntry.trades += 1;
    dailyMap.set(dateStr, dayEntry);

    // Monthly aggregation
    const monthStr = dateStr.slice(0, 7);
    const monthEntry = monthlyMap.get(monthStr) || {
      netProfit: 0,
      trades: 0,
      wins: 0,
    };
    monthEntry.netProfit += pnl;
    monthEntry.trades += 1;
    if (pnl > 0) monthEntry.wins += 1;
    monthlyMap.set(monthStr, monthEntry);
  });

  // Formulas mandated by specification:
  // Win rate = Winning trades / Total closed trades * 100
  const winRate =
    totalTrades > 0 ? Number(((winningTrades / totalTrades) * 100).toFixed(2)) : 0;

  // Profit factor = Gross profit from winning trades / Absolute gross loss
  const profitFactor =
    grossLossFromLosers > 0
      ? Number((grossProfitFromWinners / grossLossFromLosers).toFixed(2))
      : grossProfitFromWinners > 0
      ? 99.99
      : 0;

  // Expectancy = Average profit per trade
  const expectancy = totalTrades > 0 ? Number((netProfit / totalTrades).toFixed(2)) : 0;

  const averageWin =
    winningTrades > 0 ? Number((grossProfitFromWinners / winningTrades).toFixed(2)) : 0;
  const averageLoss =
    losingTrades > 0 ? Number((grossLossFromLosers / losingTrades).toFixed(2)) : 0;

  const averageRiskReward =
    rrCount > 0
      ? Number((rrSum / rrCount).toFixed(2))
      : averageLoss > 0
      ? Number((averageWin / averageLoss).toFixed(2))
      : 0;

  const recoveryFactor =
    maxDrawdownAmount > 0 ? Number((netProfit / maxDrawdownAmount).toFixed(2)) : 0;

  const averageHoldingTimeMinutes =
    totalTrades > 0 ? Math.round(holdingSum / totalTrades) : 0;

  const kpis: DashboardKPIs = {
    totalTrades,
    winningTrades,
    losingTrades,
    breakevenTrades,
    winRate,
    netProfit: Number(netProfit.toFixed(2)),
    grossProfit: Number(grossProfitFromWinners.toFixed(2)),
    totalLoss: Number(grossLossFromLosers.toFixed(2)),
    profitFactor,
    averageRiskReward,
    averageWin,
    averageLoss,
    maxDrawdownAmount: Number(maxDrawdownAmount.toFixed(2)),
    maxDrawdownPercent: Number(maxDrawdownPercent.toFixed(2)),
    expectancy,
    consecutiveWins: maxWinStreak,
    consecutiveLosses: maxLossStreak,
    recoveryFactor,
    averageHoldingTimeMinutes,
    totalCommissions: Number(totalCommissions.toFixed(2)),
    totalSwaps: Number(totalSwaps.toFixed(2)),
  };

  const dailyPnl = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, d]) => ({
      date,
      netProfit: Number(d.netProfit.toFixed(2)),
      grossProfit: Number(d.grossProfit.toFixed(2)),
      grossLoss: Number((-d.grossLoss).toFixed(2)),
      trades: d.trades,
      wins: d.wins,
    }));

  const monthlyPerformance = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, m]) => ({
      month,
      netProfit: Number(m.netProfit.toFixed(2)),
      returnPercent:
        initialBalance > 0 ? Number(((m.netProfit / initialBalance) * 100).toFixed(2)) : 0,
      trades: m.trades,
      winRate: m.trades > 0 ? Number(((m.wins / m.trades) * 100).toFixed(1)) : 0,
    }));

  // Win/Loss distribution buckets
  const distBuckets: Array<{ bucket: string; min: number; max: number; type: 'WIN' | 'LOSS' | 'BE' }> = [
    { bucket: '<-$500', min: -Infinity, max: -500, type: 'LOSS' },
    { bucket: '-$500 to -$200', min: -500, max: -200, type: 'LOSS' },
    { bucket: '-$200 to -$50', min: -200, max: -50, type: 'LOSS' },
    { bucket: '-$50 to $0', min: -50, max: -0.01, type: 'LOSS' },
    { bucket: '$0 to +$50', min: 0, max: 50, type: 'WIN' },
    { bucket: '+$50 to +$200', min: 50, max: 200, type: 'WIN' },
    { bucket: '+$200 to +$500', min: 200, max: 500, type: 'WIN' },
    { bucket: '>+$500', min: 500, max: Infinity, type: 'WIN' },
  ];

  const winLossDistribution = distBuckets.map((b) => ({
    bucket: b.bucket,
    type: b.type,
    count: closedTrades.filter((t) => t.netProfit >= b.min && t.netProfit < b.max).length,
  }));

  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  return {
    kpis,
    equityCurve,
    dailyPnl,
    monthlyPerformance,
    winLossDistribution,
    profitByPair: buildBreakdown(closedTrades, (t) => ({
      key: t.symbol,
      label: t.symbol,
    })),
    performanceByStrategy: buildBreakdown(closedTrades, (t) => ({
      key: t.strategy || 'Unassigned',
      label: t.strategy || 'Unassigned',
    })),
    performanceBySession: buildBreakdown(closedTrades, (t) => ({
      key: t.session || 'NEW_YORK',
      label: (t.session || 'NEW_YORK').replace('_', ' '),
    })),
    longVsShort: buildBreakdown(closedTrades, (t) => ({
      key: t.tradeType,
      label: t.tradeType === 'BUY' ? 'Long (BUY)' : 'Short (SELL)',
    })),
    performanceByTimeframe: buildBreakdown(closedTrades, (t) => ({
      key: t.timeframe || 'M15',
      label: t.timeframe || 'M15',
    })),
    performanceByWeekday: buildBreakdown(closedTrades, (t) => {
      const d = new Date(t.openDate);
      const dayIdx = isNaN(d.getTime()) ? 1 : d.getUTCDay();
      return {
        key: String(dayIdx),
        label: weekdays[dayIdx] || 'Monday',
      };
    }),
    performanceByRiskBucket: buildBreakdown(closedTrades, (t) => {
      const r = t.riskPercentage;
      if (r === null || r === undefined || r <= 0) return { key: 'UNSPECIFIED', label: 'Unspecified Risk' };
      if (r <= 0.5) return { key: 'LOW', label: 'Conservative (<=0.5%)' };
      if (r <= 1.0) return { key: 'STANDARD', label: 'Standard (0.5% - 1.0%)' };
      if (r <= 2.0) return { key: 'MODERATE', label: 'Moderate (1.0% - 2.0%)' };
      return { key: 'HIGH', label: 'Aggressive (>2.0%)' };
    }),
  };
}
