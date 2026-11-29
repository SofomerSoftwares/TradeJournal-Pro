import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../lib/apiClient';
import {
  AICoachAnalysis,
  AnalyticsResponse,
  BreakdownRow,
  TradingAccount,
} from '../types/trading';

interface AdvancedAnalyticsViewProps {
  analytics: AnalyticsResponse | null;
}

export const AdvancedAnalyticsView: React.FC<AdvancedAnalyticsViewProps> = ({
  analytics,
}) => {
  const [dimension, setDimension] = useState<
    'INSTRUMENT' | 'STRATEGY' | 'SESSION' | 'TIMEFRAME' | 'WEEKDAY' | 'DIRECTION' | 'RISK'
  >('INSTRUMENT');

  if (!analytics) return null;

  const { kpis } = analytics;

  const getActiveBreakdown = (): { title: string; rows: BreakdownRow[] } => {
    switch (dimension) {
      case 'INSTRUMENT':
        return { title: 'Breakdown by Financial Instrument / Pair', rows: analytics.profitByPair };
      case 'STRATEGY':
        return { title: 'Breakdown by Trading Strategy', rows: analytics.performanceByStrategy };
      case 'SESSION':
        return { title: 'Breakdown by Market Session', rows: analytics.performanceBySession };
      case 'TIMEFRAME':
        return { title: 'Breakdown by Execution Timeframe', rows: analytics.performanceByTimeframe };
      case 'WEEKDAY':
        return { title: 'Breakdown by Day of Week', rows: analytics.performanceByWeekday };
      case 'DIRECTION':
        return { title: 'Breakdown by Long vs. Short Direction', rows: analytics.longVsShort };
      case 'RISK':
        return { title: 'Breakdown by Risk Percentage Bucket', rows: analytics.performanceByRiskBucket };
    }
  };

  const activeData = getActiveBreakdown();

  return (
    <div className="space-y-6">
      {/* Institutional Metric Definitions & Streak Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Consecutive Win / Loss Streaks</div>
          <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            <span className="text-emerald-400">{kpis.consecutiveWins} Max Wins</span> ·{' '}
            <span className="text-rose-400">{kpis.consecutiveLosses} Max Losses</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Sequential closed execution streaks
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Recovery Factor</div>
          <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-blue-400">
            {kpis.recoveryFactor.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 font-mono">
            Formula: Net Profit / Max Drawdown
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Average Holding Time</div>
          <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {Math.floor(kpis.averageHoldingTimeMinutes / 60)}h {kpis.averageHoldingTimeMinutes % 60}m
          </div>
          <div className="mt-1 text-[11px] text-slate-500 font-mono">
            {kpis.averageHoldingTimeMinutes} minutes per closed trade
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Brokerage Drag (Comm + Swap)</div>
          <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-amber-400">
            ${Math.abs(kpis.totalCommissions + kpis.totalSwaps).toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 font-mono">
            Comm: ${kpis.totalCommissions.toFixed(2)} · Swap: ${kpis.totalSwaps.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Formula Reference Bar */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-400 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <span className="font-semibold text-slate-200">Win Rate: </span>
          <span className="font-mono">Winning Trades / Total Closed Trades × 100</span>
        </div>
        <div>
          <span className="font-semibold text-slate-200">Profit Factor: </span>
          <span className="font-mono">Gross Profit (Winners) / |Gross Loss (Losers)|</span>
        </div>
        <div>
          <span className="font-semibold text-slate-200">Expectancy: </span>
          <span className="font-mono">Total Net Profit / Total Closed Trades</span>
        </div>
      </div>

      {/* 7-Dimension Breakdown Selector */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {activeData.title}
          </h3>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
            {[
              { id: 'INSTRUMENT', label: 'Instrument' },
              { id: 'STRATEGY', label: 'Strategy' },
              { id: 'SESSION', label: 'Session' },
              { id: 'TIMEFRAME', label: 'Timeframe' },
              { id: 'WEEKDAY', label: 'Weekday' },
              { id: 'DIRECTION', label: 'Long/Short' },
              { id: 'RISK', label: 'Risk %' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDimension(tab.id as typeof dimension)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  dimension === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                <th className="py-2.5 px-3">Segment</th>
                <th className="py-2.5 px-3 text-right">Trades</th>
                <th className="py-2.5 px-3 text-right">Wins / Losses</th>
                <th className="py-2.5 px-3 text-right">Win Rate</th>
                <th className="py-2.5 px-3 text-right">Gross Profit ($)</th>
                <th className="py-2.5 px-3 text-right">Gross Loss ($)</th>
                <th className="py-2.5 px-3 text-right">Profit Factor</th>
                <th className="py-2.5 px-3 text-right">Expectancy ($/Trade)</th>
                <th className="py-2.5 px-3 text-right">Avg R:R</th>
                <th className="py-2.5 px-3 text-right">Net Profit ($)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {activeData.rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500">
                    No closed trades recorded yet for this breakdown dimension.
                  </td>
                </tr>
              ) : (
                activeData.rows.map((r) => (
                  <tr key={r.key} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                      {r.label}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.trades}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">
                      {r.wins}W / {r.losses}L
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.winRate.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-400">
                      +${r.grossProfit.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-400">
                      -${r.grossLoss.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.profitFactor.toFixed(2)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                        r.expectancy >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      ${r.expectancy.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-400">
                      1:{r.avgRR}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                        r.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {r.netProfit >= 0 ? '+' : ''}${r.netProfit.toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 8. AI TRADING COACH VIEW
// ============================================================================

interface AICoachViewProps {
  accounts: TradingAccount[];
}

export const AICoachView: React.FC<AICoachViewProps> = ({ accounts }) => {
  const [selectedAccountId, setSelectedAccountId] = useState('ALL');
  const [focusPrompt, setFocusPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<AICoachAnalysis | null>(null);

  const runCoachAnalysis = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ analysis: AICoachAnalysis | null }>('/api/ai-coach/analyze', {
        method: 'POST',
        body: JSON.stringify({
          accountId: selectedAccountId,
          focusPrompt: focusPrompt.trim() || undefined,
        }),
      });
      setAnalysis(res.analysis);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'AI Coach analysis failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runCoachAnalysis();
  }, [selectedAccountId]);

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BrainCircuit className="w-5 h-5 text-blue-400" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              AI Quantitative Trading &amp; Behavioral Coach
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Analyzes your actual imported and manually logged trades, mistake tags, and emotional
            states. Strictly separates empirical statistical observations from coaching suggestions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Trading Accounts</option>
            {accounts.map((a) => (
              <option key={a._id} value={a._id}>
                {a.accountName}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={focusPrompt}
            onChange={(e) => setFocusPrompt(e.target.value)}
            placeholder="Optional focus (e.g. Why do I lose on NAS100?)"
            className="w-64 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white"
          />

          <button
            type="button"
            disabled={loading}
            onClick={runCoachAnalysis}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium rounded-lg flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Analyzing Ledger...' : 'Run Coaching Diagnostic'}</span>
          </button>
        </div>
      </div>

      {!loading && !analysis && (
        <div className="p-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            No Closed Trades Available for AI Analysis
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Import a broker statement or record closed trades in your ledger to run empirical
            performance and behavioral coaching diagnostics.
          </p>
        </div>
      )}

      {analysis && (
        <>
          {/* Executive Period Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
            <div className="lg:col-span-2 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-400">Executive Performance Summary</div>
              <p className="mt-2 text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                {analysis.weeklyMonthlySummary.recentPeriodSummary}
              </p>
              <div className="mt-3 text-[11px] font-mono text-slate-500">
                Sample Size: {analysis.tradeSampleSize} Closed Trades · Engine: {analysis.modelUsed}
              </div>
            </div>

            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-400">Best Performing Edge</div>
              <div className="mt-2 text-sm font-semibold text-emerald-400">
                {analysis.weeklyMonthlySummary.bestPerformingSetup}
              </div>
              <div className="mt-4 text-xs text-slate-400">Primary P&amp;L Leak to Fix</div>
              <div className="mt-1 text-xs font-medium text-rose-400">
                {analysis.weeklyMonthlySummary.primaryLeakToFix}
              </div>
            </div>

            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between">
              <div className="text-xs text-slate-400">Risk Management Discipline Grade</div>
              <div className="text-4xl font-display font-bold text-blue-400 my-2">
                {analysis.weeklyMonthlySummary.riskManagementGrade}
              </div>
              <div className="text-[11px] text-slate-500">
                Evaluated from R:R consistency, drawdown containment &amp; sizing discipline
              </div>
            </div>
          </div>

          {/* Section 1: Empirical Statistical Observations */}
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <span>Part 1: Empirical Statistical Observations (Fact-Based from Database)</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Direct mathematical findings computed from your closed trade history.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {analysis.statisticalObservations.map((obs, i) => (
                <div
                  key={i}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-blue-400">{obs.category}</span>
                    <span
                      className={`font-mono text-[11px] ${
                        obs.impact === 'POSITIVE'
                          ? 'text-emerald-400'
                          : obs.impact === 'NEGATIVE'
                          ? 'text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {obs.impact} IMPACT
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {obs.headline}
                  </div>
                  <div className="text-xs font-mono text-emerald-400">{obs.evidenceMetric}</div>
                  <p className="text-xs text-slate-400 leading-relaxed">{obs.explanation}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Section 2: Repeated Trading Mistakes & Emotional Patterns */}
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span>Part 2: Detected Behavioral &amp; Mistake Patterns</span>
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {analysis.behavioralPatterns.map((pat, i) => (
                <div
                  key={i}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {pat.patternName}
                    </span>
                    <span className="text-xs font-mono text-rose-400">
                      {pat.costImpact > 0 ? `-$${pat.costImpact.toLocaleString()}` : '$0'}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Occurrences: {pat.occurrences} · Severity: {pat.severity}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{pat.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Section 3: Actionable Coaching Recommendations */}
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-400" />
                <span>Part 3: Actionable Coaching Suggestions (Process Recommendations)</span>
              </h3>
            </div>
            <div className="space-y-3">
              {analysis.coachingSuggestions.map((sug, i) => (
                <div
                  key={i}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      0{sug.priority}. {sug.title}
                    </div>
                    <span className="text-xs font-mono text-blue-400">{sug.targetArea}</span>
                  </div>
                  <div className="mt-1.5 text-xs text-slate-200 font-medium">
                    Rule to Implement: {sug.actionableRule}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">Rationale: {sug.rationale}</p>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center gap-2.5 text-[11px] text-slate-400">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{analysis.disclaimer}</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
