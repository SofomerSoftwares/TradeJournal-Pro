import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Filter,
  RotateCcw,
  Upload,
  Plus,
} from 'lucide-react';
import {
  AnalyticsResponse,
  Strategy,
  TradingAccount,
} from '../types/trading';

export interface DashboardFilterState {
  accountId: string;
  symbol: string;
  strategy: string;
  session: string;
  result: string;
  dateFrom: string;
  dateTo: string;
}

interface DashboardViewProps {
  analytics: AnalyticsResponse | null;
  accounts: TradingAccount[];
  strategies: Strategy[];
  availableSymbols: string[];
  filters: DashboardFilterState;
  onChangeFilters: (next: DashboardFilterState) => void;
  onResetFilters: () => void;
  onOpenNewTrade: () => void;
  onGoToImport: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  analytics,
  accounts,
  strategies,
  availableSymbols,
  filters,
  onChangeFilters,
  onResetFilters,
  onOpenNewTrade,
  onGoToImport,
}) => {
  if (!analytics) {
    return (
      <div className="p-6 space-y-4">
        <div className="h-24 rounded-lg bg-slate-900 border border-slate-800 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-lg bg-slate-900 border border-slate-800 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  const { kpis } = analytics;

  const formatCurrency = (val: number, showSign = false) => {
    const abs = Math.abs(val).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    if (val > 0) return `${showSign ? '+' : ''}$${abs}`;
    if (val < 0) return `-$${abs}`;
    return `$0.00`;
  };

  return (
    <div className="space-y-6">
      {/* Executive Filter Toolbar */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Filter className="w-3.5 h-3.5 text-blue-500" />
            <span>Global Performance Filters</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {kpis.totalTrades} Closed Trades Analyzed
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetFilters}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
            <button
              type="button"
              onClick={onGoToImport}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Statement</span>
            </button>
            <button
              type="button"
              onClick={onOpenNewTrade}
              className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Trade</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              Trading Account
            </label>
            <select
              value={filters.accountId}
              onChange={(e) => onChangeFilters({ ...filters, accountId: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Accounts ({accounts.length})</option>
              {accounts.map((acc) => (
                <option key={acc._id} value={acc._id}>
                  {acc.accountName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              Instrument
            </label>
            <select
              value={filters.symbol}
              onChange={(e) => onChangeFilters({ ...filters, symbol: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 font-mono"
            >
              <option value="ALL">All Instruments</option>
              {availableSymbols.map((sym) => (
                <option key={sym} value={sym}>
                  {sym}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              Strategy
            </label>
            <select
              value={filters.strategy}
              onChange={(e) => onChangeFilters({ ...filters, strategy: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Strategies</option>
              {strategies.map((s) => (
                <option key={s._id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              Trading Session
            </label>
            <select
              value={filters.session}
              onChange={(e) => onChangeFilters({ ...filters, session: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Sessions</option>
              <option value="LONDON">London</option>
              <option value="NEW_YORK">New York</option>
              <option value="OVERLAP">London / NY Overlap</option>
              <option value="ASIAN">Asian</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              Trade Result
            </label>
            <select
              value={filters.result}
              onChange={(e) => onChangeFilters({ ...filters, result: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Results</option>
              <option value="WIN">Winning Trades (+)</option>
              <option value="LOSS">Losing Trades (-)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              From Date
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
              <input
                type="date"
                value={filters.dateFrom}
                onChange={(e) => onChangeFilters({ ...filters, dateFrom: e.target.value })}
                className="w-full pl-8 pr-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              To Date
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
              <input
                type="date"
                value={filters.dateTo}
                onChange={(e) => onChangeFilters({ ...filters, dateTo: e.target.value })}
                className="w-full pl-8 pr-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      </div>

      {kpis.totalTrades === 0 && (
        <div className="p-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            No Trading Records Yet
          </h3>
          <p className="text-xs text-slate-400 max-w-lg mx-auto">
            {accounts.length === 0
              ? 'Create a trading account in Trading Accounts, then import a broker statement (PDF, Excel, CSV) or log a manual trade to populate your live KPIs and charts.'
              : 'Import a broker statement (PDF, Excel, CSV) or log a manual trade to populate your live KPIs and performance charts.'}
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onGoToImport}
              className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Statement</span>
            </button>
            <button
              type="button"
              onClick={onOpenNewTrade}
              className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Manual Trade</span>
            </button>
          </div>
        </div>
      )}

      {/* 13 Institutional KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* 1. Net Profit */}
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Net Profit</div>
          <div
            className={`mt-1.5 text-xl font-bold font-mono tabular-nums flex items-center gap-1 ${
              kpis.netProfit >= 0 ? 'text-emerald-500' : 'text-rose-500'
            }`}
          >
            {kpis.netProfit >= 0 ? (
              <ArrowUpRight className="w-4 h-4 shrink-0" />
            ) : (
              <ArrowDownRight className="w-4 h-4 shrink-0" />
            )}
            <span>{formatCurrency(kpis.netProfit, true)}</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
            Fees: {formatCurrency(kpis.totalCommissions + kpis.totalSwaps)}
          </div>
        </div>

        {/* 2. Win Rate */}
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Win Rate</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.winRate.toFixed(2)}%
          </div>
          <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
            {kpis.winningTrades}W · {kpis.losingTrades}L · {kpis.breakevenTrades}BE
          </div>
        </div>

        {/* 3. Profit Factor */}
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Profit Factor</div>
          <div
            className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
              kpis.profitFactor >= 1.5
                ? 'text-emerald-500'
                : kpis.profitFactor >= 1.0
                ? 'text-amber-400'
                : 'text-rose-500'
            }`}
          >
            {kpis.profitFactor.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Gross Win / Gross Loss
          </div>
        </div>

        {/* 4. Expectancy */}
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Expectancy (Avg / Trade)</div>
          <div
            className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
              kpis.expectancy >= 0 ? 'text-emerald-500' : 'text-rose-500'
            }`}
          >
            {formatCurrency(kpis.expectancy, true)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
            Recovery Factor: {kpis.recoveryFactor}
          </div>
        </div>

        {/* 5. Maximum Drawdown */}
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Maximum Drawdown</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-rose-500">
            -{formatCurrency(kpis.maxDrawdownAmount)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
            Peak-to-Valley: -{kpis.maxDrawdownPercent.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* Second Row of KPI Cards (Remaining 8 of 13 required KPIs) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Trades</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.totalTrades}
          </div>
        </div>

        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Winning Trades</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-500">
            {kpis.winningTrades}
          </div>
        </div>

        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Losing Trades</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-rose-500">
            {kpis.losingTrades}
          </div>
        </div>

        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Gross Profit</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-500">
            {formatCurrency(kpis.grossProfit, true)}
          </div>
        </div>

        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Loss</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-rose-500">
            -{formatCurrency(kpis.totalLoss)}
          </div>
        </div>

        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Average Win</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-500">
            {formatCurrency(kpis.averageWin, true)}
          </div>
        </div>

        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Average Loss</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-rose-500">
            -{formatCurrency(kpis.averageLoss)}
          </div>
        </div>

        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Avg Risk/Reward</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-blue-400">
            1 : {kpis.averageRiskReward.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Primary Charts Grid: 1. Equity Curve & 2. Daily Profit/Loss */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Chart 1: Equity Curve */}
        <div className="lg:col-span-7 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Cumulative Equity &amp; Realized P/L Curve
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Trade-by-trade realized progression calculated from closed executions
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-emerald-500">
              Cum. P/L: {formatCurrency(kpis.netProfit, true)}
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.equityCurve}>
                <defs>
                  <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="date"
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={(v) => `$${v.toLocaleString()}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(value) => [`$${Number(value ?? 0).toLocaleString()}`, 'Cumulative P/L']}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativePnl"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#equityGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Daily Profit / Loss */}
        <div className="lg:col-span-5 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Daily Net Profit / Loss
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Realized daily net return across active trading days
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.dailyPnl}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(value) => [`$${Number(value ?? 0).toLocaleString()}`, 'Net P/L']}
                />
                <Bar dataKey="netProfit" radius={[3, 3, 0, 0]}>
                  {analytics.dailyPnl.map((entry, index) => (
                    <Cell
                      key={`cell-daily-${index}`}
                      fill={entry.netProfit >= 0 ? '#10b981' : '#f43f5e'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Secondary Charts Grid: 3. Profit by Trading Pair, 4. Performance by Strategy, 5. Performance by Session */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Chart 3: Profit by Trading Pair */}
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Profit by Instrument / Pair
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Net P/L attribution across traded instruments
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.profitByPair} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis type="number" stroke="#64748b" fontSize={11} />
                <YAxis
                  dataKey="label"
                  type="category"
                  stroke="#94a3b8"
                  fontSize={11}
                  width={68}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(value) => [`$${Number(value ?? 0).toLocaleString()}`, 'Net P/L']}
                />
                <Bar dataKey="netProfit" radius={[0, 3, 3, 0]}>
                  {analytics.profitByPair.map((entry, idx) => (
                    <Cell
                      key={`pair-${idx}`}
                      fill={entry.netProfit >= 0 ? '#10b981' : '#f43f5e'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 4: Performance by Strategy */}
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Performance by Strategy
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Gross profit vs. gross loss per playbook
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.performanceByStrategy}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="grossProfit" name="Gross Win ($)" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="grossLoss" name="Gross Loss ($)" fill="#f43f5e" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 5: Performance by Trading Session */}
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Performance by Trading Session
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            London, New York, Overlap &amp; Asian session net P/L
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.performanceBySession}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(value) => [`$${Number(value ?? 0).toLocaleString()}`, 'Net P/L']}
                />
                <Bar dataKey="netProfit" radius={[3, 3, 0, 0]}>
                  {analytics.performanceBySession.map((entry, idx) => (
                    <Cell
                      key={`sess-${idx}`}
                      fill={entry.netProfit >= 0 ? '#3b82f6' : '#f43f5e'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tertiary Charts Grid: 6. Monthly Performance, 7. Win/Loss Distribution, 8. Long vs Short Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Chart 6: Monthly Performance */}
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Monthly Performance
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Aggregated monthly net return ($)
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.monthlyPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="month" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="netProfit" name="Monthly Net P/L ($)" radius={[3, 3, 0, 0]}>
                  {analytics.monthlyPerformance.map((entry, idx) => (
                    <Cell
                      key={`m-${idx}`}
                      fill={entry.netProfit >= 0 ? '#10b981' : '#f43f5e'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 7: Win/Loss P&L Distribution */}
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Win / Loss P&amp;L Distribution
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Trade frequency histogram by realized dollar return bucket
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.winLossDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="bucket" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="count" name="Trades" radius={[3, 3, 0, 0]}>
                  {analytics.winLossDistribution.map((entry, idx) => (
                    <Cell
                      key={`dist-${idx}`}
                      fill={entry.type === 'WIN' ? '#10b981' : '#f43f5e'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 8: Long vs Short Performance */}
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Long vs. Short Performance
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Directional bias efficiency &amp; win rate comparison
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.longVsShort}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="grossProfit" name="Gross Profit ($)" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="grossLoss" name="Gross Loss ($)" fill="#f43f5e" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
