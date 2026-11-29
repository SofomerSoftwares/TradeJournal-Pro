import { computeTradingAnalytics, detectAssetClass } from '../lib/financialMath.ts';
import {
  autoMatchColumns,
  validateAndPreviewRows,
} from '../lib/importEngine.ts';
import type { Trade } from '../types/trading.ts';

/**
 * Automated verification suite for TradeJournal Pro's financial formulas and 5-step import validation pipeline.
 */
export function runFinancialAndImportTests(): { passed: number; failed: number; details: string[] } {
  const details: string[] = [];
  let passed = 0;
  let failed = 0;

  const assert = (condition: boolean, label: string) => {
    if (condition) {
      passed += 1;
      details.push(`PASS: ${label}`);
    } else {
      failed += 1;
      details.push(`FAIL: ${label}`);
    }
  };

  // Test 1: Asset class detection across Forex, Gold, Crypto, Indices
  assert(detectAssetClass('XAUUSD') === 'GOLD', 'Detects XAUUSD as GOLD');
  assert(detectAssetClass('BTCUSD') === 'CRYPTO', 'Detects BTCUSD as CRYPTO');
  assert(detectAssetClass('NAS100') === 'INDICES', 'Detects NAS100 as INDICES');
  assert(detectAssetClass('EURUSD') === 'FOREX', 'Detects EURUSD as FOREX');

  // Test 2: Financial math formulas (Win Rate, Profit Factor, Expectancy, Max Drawdown)
  const sampleTrades: Trade[] = [
    {
      _id: 't1',
      userId: 'u1',
      accountId: 'a1',
      externalTradeId: '101',
      symbol: 'XAUUSD',
      assetClass: 'GOLD',
      tradeType: 'BUY',
      status: 'CLOSED',
      openDate: '2026-10-01',
      openTime: '08:00:00',
      closeDate: '2026-10-01',
      closeTime: '09:00:00',
      holdingTimeMinutes: 60,
      entryPrice: 2600,
      exitPrice: 2620,
      stopLoss: 2590,
      takeProfit: 2620,
      lotSize: 1,
      riskPercentage: 1,
      riskAmount: 1000,
      grossProfit: 2000,
      commission: 0,
      swap: 0,
      netProfit: 2000,
      riskRewardRatio: 2,
      currency: 'USD',
      strategy: 'SMC',
      session: 'LONDON',
      timeframe: 'M15',
      screenshots: [],
      notes: '',
      emotionalState: 'CALM_DISCIPLINED',
      mistakes: [],
      lessonsLearned: '',
      dedupeSignature: 'sig1',
      isImported: false,
      editedFields: [],
      createdAt: '2026-10-01',
      updatedAt: '2026-10-01',
    },
    {
      _id: 't2',
      userId: 'u1',
      accountId: 'a1',
      externalTradeId: '102',
      symbol: 'EURUSD',
      assetClass: 'FOREX',
      tradeType: 'SELL',
      status: 'CLOSED',
      openDate: '2026-10-02',
      openTime: '13:00:00',
      closeDate: '2026-10-02',
      closeTime: '14:00:00',
      holdingTimeMinutes: 60,
      entryPrice: 1.1,
      exitPrice: 1.105,
      stopLoss: 1.105,
      takeProfit: 1.09,
      lotSize: 1,
      riskPercentage: 1,
      riskAmount: 500,
      grossProfit: -500,
      commission: 0,
      swap: 0,
      netProfit: -500,
      riskRewardRatio: 1,
      currency: 'USD',
      strategy: 'SMC',
      session: 'NEW_YORK',
      timeframe: 'M15',
      screenshots: [],
      notes: '',
      emotionalState: 'FOMO',
      mistakes: ['Entered Too Early'],
      lessonsLearned: '',
      dedupeSignature: 'sig2',
      isImported: false,
      editedFields: [],
      createdAt: '2026-10-02',
      updatedAt: '2026-10-02',
    },
  ];

  const analytics = computeTradingAnalytics(sampleTrades, 10000);
  assert(analytics.kpis.winRate === 50, 'Win Rate = 50% (1 win / 2 closed trades)');
  assert(analytics.kpis.profitFactor === 4, 'Profit Factor = 4.00 ($2000 gross win / $500 gross loss)');
  assert(analytics.kpis.expectancy === 750, 'Expectancy = $750/trade ($1500 net / 2 trades)');
  assert(analytics.kpis.maxDrawdownAmount === 500, 'Max Drawdown = $500');

  // Test 3: Import column auto-matching & non-invention of missing values
  const rows: Record<string, unknown>[] = [
    {
      Ticket: '9041101',
      Symbol: 'XAUUSD',
      Type: 'BUY',
      'Open Date': '2026-11-18 08:15:00',
      'Close Date': '2026-11-18 09:42:00',
      Lots: 1.5,
      'Entry Price': 2642.5,
      'Exit Price': 2661.0,
      'Stop Loss': 2634.0,
      'Take Profit': 2662.0,
      Commission: -10.5,
      Swap: 0,
      'Net Profit': 2764.5,
    },
    {
      Ticket: '9041104',
      Symbol: 'XAUUSD',
      Type: 'BUY',
      'Open Date': '2026-11-20 09:10:00',
      'Close Date': '2026-11-20 10:05:00',
      Lots: 1.0,
      'Entry Price': 2681.0,
      'Exit Price': '',
      'Stop Loss': 2673.0,
      'Take Profit': 2698.0,
      Commission: -7.0,
      Swap: 0,
      'Net Profit': 1193.0,
    },
  ];
  const mapping = autoMatchColumns(Object.keys(rows[0]));
  const validated = validateAndPreviewRows(rows, mapping, 'acc_1', new Set());
  assert(validated.length === 2, 'Extracts all 2 unit-test statement rows');
  assert(
    validated[1].isValid === false && validated[1].mapped.exitPrice === null,
    'Flags row with missing Close Price as invalid without inventing data'
  );

  return { passed, failed, details };
}
