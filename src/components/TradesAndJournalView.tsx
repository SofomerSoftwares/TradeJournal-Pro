import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import Papa from 'papaparse';
import { toast } from 'sonner';
import { apiRequest } from '../lib/apiClient';
import {
  EmotionalState,
  JournalEntry,
  Strategy,
  Timeframe,
  Trade,
  TradingAccount,
  TradingSession,
} from '../types/trading';

const EMOTIONAL_STATES: Array<{ value: EmotionalState; label: string }> = [
  { value: 'CALM_DISCIPLINED', label: 'Calm & Disciplined' },
  { value: 'CONFIDENT', label: 'Confident' },
  { value: 'ANXIOUS', label: 'Anxious' },
  { value: 'FOMO', label: 'FOMO (Chasing)' },
  { value: 'REVENGE', label: 'Revenge Trading' },
  { value: 'HESITANT', label: 'Hesitant' },
  { value: 'GREEDY', label: 'Greedy' },
  { value: 'OVERCONFIDENT', label: 'Overconfident' },
];

const COMMON_MISTAKES = [
  'Entered Too Early',
  'Chased Candle',
  'Revenge Trade',
  'Oversized Position',
  'Moved Stop Loss',
  'Exited Winner Early',
  'Counter-Trend Entry',
  'Poor Session Timing',
  'Traded Through High-Impact News',
];

interface TradesViewProps {
  trades: Trade[];
  accounts: TradingAccount[];
  strategies: Strategy[];
  onRefresh: () => void;
  onOpenJournalForTrade: (trade: Trade) => void;
  openCreateModalTrigger?: number;
}

export const TradesView: React.FC<TradesViewProps> = ({
  trades,
  accounts,
  strategies,
  onRefresh,
  onOpenJournalForTrade,
  openCreateModalTrigger,
}) => {
  const [search, setSearch] = useState('');
  const [assetFilter, setAssetFilter] = useState('ALL');
  const [directionFilter, setDirectionFilter] = useState('ALL');
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [inspectRawTrade, setInspectRawTrade] = useState<Trade | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  // Form state for create / edit
  const [form, setForm] = useState({
    accountId: accounts[0]?._id || '',
    symbol: '',
    tradeType: 'BUY' as 'BUY' | 'SELL',
    openDate: today,
    openTime: '',
    closeDate: today,
    closeTime: '',
    entryPrice: '',
    exitPrice: '',
    stopLoss: '',
    takeProfit: '',
    lotSize: '',
    riskPercentage: '',
    riskAmount: '',
    grossProfit: '',
    commission: '0',
    swap: '0',
    netProfit: '',
    strategy: strategies[0]?.name || '',
    session: 'LONDON' as TradingSession,
    timeframe: 'M15' as Timeframe,
    emotionalState: 'CALM_DISCIPLINED' as EmotionalState,
    mistakes: [] as string[],
    notes: '',
    lessonsLearned: '',
    screenshotUrl: '',
  });

  useEffect(() => {
    if (openCreateModalTrigger && openCreateModalTrigger > 0) {
      openNewTradeModal();
    }
  }, [openCreateModalTrigger]);

  const openNewTradeModal = () => {
    if (accounts.length === 0) {
      toast.error('Please create a Trading Account first under Trading Accounts.');
      return;
    }
    const currentDay = new Date().toISOString().slice(0, 10);
    setEditingTrade(null);
    setForm({
      accountId: accounts[0]?._id || '',
      symbol: '',
      tradeType: 'BUY',
      openDate: currentDay,
      openTime: '',
      closeDate: currentDay,
      closeTime: '',
      entryPrice: '',
      exitPrice: '',
      stopLoss: '',
      takeProfit: '',
      lotSize: '',
      riskPercentage: '',
      riskAmount: '',
      grossProfit: '',
      commission: '0',
      swap: '0',
      netProfit: '',
      strategy: strategies[0]?.name || '',
      session: 'LONDON',
      timeframe: 'M15',
      emotionalState: 'CALM_DISCIPLINED',
      mistakes: [],
      notes: '',
      lessonsLearned: '',
      screenshotUrl: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (t: Trade) => {
    setEditingTrade(t);
    setForm({
      accountId: t.accountId,
      symbol: t.symbol,
      tradeType: t.tradeType,
      openDate: t.openDate,
      openTime: t.openTime,
      closeDate: t.closeDate,
      closeTime: t.closeTime,
      entryPrice: String(t.entryPrice),
      exitPrice: String(t.exitPrice),
      stopLoss: t.stopLoss !== null ? String(t.stopLoss) : '',
      takeProfit: t.takeProfit !== null ? String(t.takeProfit) : '',
      lotSize: String(t.lotSize),
      riskPercentage: t.riskPercentage !== null ? String(t.riskPercentage) : '',
      riskAmount: t.riskAmount !== null ? String(t.riskAmount) : '',
      grossProfit: String(t.grossProfit),
      commission: String(t.commission),
      swap: String(t.swap),
      netProfit: String(t.netProfit),
      strategy: t.strategy,
      session: t.session,
      timeframe: t.timeframe,
      emotionalState: t.emotionalState,
      mistakes: t.mistakes || [],
      notes: t.notes || '',
      lessonsLearned: t.lessonsLearned || '',
      screenshotUrl: t.screenshots?.[0] || '',
    });
    setIsModalOpen(true);
  };

  const handleSaveTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        entryPrice: Number(form.entryPrice),
        exitPrice: Number(form.exitPrice),
        stopLoss: form.stopLoss ? Number(form.stopLoss) : null,
        takeProfit: form.takeProfit ? Number(form.takeProfit) : null,
        lotSize: Number(form.lotSize),
        riskPercentage: form.riskPercentage ? Number(form.riskPercentage) : null,
        riskAmount: form.riskAmount ? Number(form.riskAmount) : null,
        grossProfit: Number(form.grossProfit),
        commission: Number(form.commission),
        swap: Number(form.swap),
        netProfit: Number(form.netProfit),
        screenshots: form.screenshotUrl ? [form.screenshotUrl] : [],
      };

      if (editingTrade) {
        await apiRequest(`/api/trades/${editingTrade._id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        toast.success(`Updated trade on ${form.symbol}`);
      } else {
        await apiRequest('/api/trades', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.success(`Logged new ${form.tradeType} trade on ${form.symbol}`);
      }
      setIsModalOpen(false);
      onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save trade');
    }
  };

  const handleDeleteTrade = async (id: string, symbol: string) => {
    try {
      await apiRequest(`/api/trades/${id}`, { method: 'DELETE' });
      toast.success(`Deleted ${symbol} trade record.`);
      onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleExportCsv = () => {
    const csv = Papa.unparse(
      filteredTrades.map((t) => ({
        Ticket: t.externalTradeId,
        Account: t.accountName,
        Symbol: t.symbol,
        AssetClass: t.assetClass,
        Direction: t.tradeType,
        OpenDate: t.openDate,
        OpenTime: t.openTime,
        CloseDate: t.closeDate,
        EntryPrice: t.entryPrice,
        ExitPrice: t.exitPrice,
        StopLoss: t.stopLoss ?? '',
        TakeProfit: t.takeProfit ?? '',
        Lots: t.lotSize,
        GrossProfit: t.grossProfit,
        Commission: t.commission,
        Swap: t.swap,
        NetProfit: t.netProfit,
        RR: t.riskRewardRatio ?? '',
        Strategy: t.strategy,
        Session: t.session,
        Emotion: t.emotionalState,
        Mistakes: (t.mistakes || []).join('; '),
        Origin: t.isImported ? 'Imported' : 'Manual',
        EditedFields: (t.editedFields || []).join(', '),
      }))
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'TradeJournal_Pro_Trades_Export.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Exported filtered trade ledger to CSV');
  };

  const filteredTrades = trades.filter((t) => {
    if (assetFilter !== 'ALL' && t.assetClass !== assetFilter) return false;
    if (directionFilter !== 'ALL' && t.tradeType !== directionFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        t.symbol.toLowerCase().includes(q) ||
        t.strategy.toLowerCase().includes(q) ||
        t.notes.toLowerCase().includes(q) ||
        t.externalTradeId.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symbol, ticket, strategy, notes..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={assetFilter}
            onChange={(e) => setAssetFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white"
          >
            <option value="ALL">All Asset Classes</option>
            <option value="GOLD">Gold (XAUUSD)</option>
            <option value="FOREX">Forex</option>
            <option value="INDICES">Indices</option>
            <option value="CRYPTO">Crypto</option>
          </select>

          <select
            value={directionFilter}
            onChange={(e) => setDirectionFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white"
          >
            <option value="ALL">Buy &amp; Sell</option>
            <option value="BUY">Long (BUY)</option>
            <option value="SELL">Short (SELL)</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-800 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={openNewTradeModal}
            className="px-3.5 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-md flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Trade</span>
          </button>
        </div>
      </div>

      {/* High-Density Trade Execution Table */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-400 font-medium">
                <th className="py-2.5 px-3">Date / Time</th>
                <th className="py-2.5 px-3">Symbol</th>
                <th className="py-2.5 px-3">Side</th>
                <th className="py-2.5 px-3 text-right">Lots</th>
                <th className="py-2.5 px-3 text-right">Entry</th>
                <th className="py-2.5 px-3 text-right">Exit</th>
                <th className="py-2.5 px-3 text-right">R:R</th>
                <th className="py-2.5 px-3 text-right">Net P/L ($)</th>
                <th className="py-2.5 px-3">Strategy &amp; Session</th>
                <th className="py-2.5 px-3">Emotion &amp; Origin</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredTrades.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-500">
                    No trade executions found. Import a broker statement or click &ldquo;Create
                    Trade&rdquo; to log a trade manually.
                  </td>
                </tr>
              ) : (
                filteredTrades.map((t) => (
                <tr
                  key={t._id}
                  className="hover:bg-slate-100/50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    <div className="text-slate-900 dark:text-slate-200">{t.openDate}</div>
                    <div className="text-[11px] text-slate-500">
                      {t.openTime.slice(0, 5)} · {t.holdingTimeMinutes}m
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-mono font-bold text-slate-900 dark:text-white">
                      {t.symbol}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      #{t.externalTradeId || t._id.slice(-6)} · {t.assetClass}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono font-semibold">
                    <span
                      className={
                        t.tradeType === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
                      }
                    >
                      {t.tradeType}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                    {t.lotSize.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                    {t.entryPrice}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                    {t.exitPrice}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-400">
                    {t.riskRewardRatio ? `${t.riskRewardRatio}R` : '—'}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                      t.netProfit > 0
                        ? 'text-emerald-400'
                        : t.netProfit < 0
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {t.netProfit > 0 ? '+' : ''}
                    {t.netProfit.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="text-slate-900 dark:text-slate-200 font-medium truncate max-w-[180px]">
                      {t.strategy}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {t.session} · {t.timeframe}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="text-slate-300 text-[11px]">
                      {t.emotionalState.replace('_', ' ')}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {t.isImported ? 'Imported' : 'Manual'}
                      {t.editedFields?.length > 0
                        ? ` · Edited (${t.editedFields.length})`
                        : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenJournalForTrade(t)}
                        title="Open 3-Stage Trading Journal"
                        className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                          t.hasJournal
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                            : 'bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>Journal</span>
                      </button>
                      {t.isImported && (
                        <button
                          type="button"
                          onClick={() => setInspectRawTrade(t)}
                          title="Inspect Raw Imported vs User-Edited Data"
                          className="p-1.5 text-slate-400 hover:text-blue-400 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(t)}
                        title="Edit Trade"
                        className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTrade(t._id, t.symbol)}
                        title="Delete Trade"
                        className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect Raw Imported vs Edited Values Modal */}
      {inspectRawTrade && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                Data Provenance Audit — {inspectRawTrade.symbol} (#{inspectRawTrade.externalTradeId})
              </h3>
              <button
                type="button"
                onClick={() => setInspectRawTrade(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              TradeJournal Pro preserves the original raw broker row alongside any subsequent user
              edits.
            </p>
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono space-y-1">
              <div className="text-blue-400 mb-1">Original Raw Imported Broker Values:</div>
              <pre className="text-slate-300 overflow-x-auto">
                {JSON.stringify(inspectRawTrade.rawImportedData, null, 2)}
              </pre>
            </div>
            <div className="text-xs text-slate-300">
              <span className="font-semibold">User-Edited Fields: </span>
              {inspectRawTrade.editedFields?.length > 0 ? (
                <span className="font-mono text-amber-400">
                  {inspectRawTrade.editedFields.join(', ')}
                </span>
              ) : (
                <span className="text-emerald-400 font-mono">
                  None (100% unmodified broker import)
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Trade Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-3xl w-full p-6 my-8 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-display text-lg font-bold text-white">
                {editingTrade ? `Edit Trade (${editingTrade.symbol})` : 'Log New Manual Trade'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTrade} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Trading Account</label>
                  <select
                    value={form.accountId}
                    onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white"
                  >
                    {accounts.map((a) => (
                      <option key={a._id} value={a._id}>
                        {a.accountName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Instrument / Symbol</label>
                  <input
                    type="text"
                    required
                    value={form.symbol}
                    onChange={(e) => setForm({ ...form, symbol: e.target.value.toUpperCase() })}
                    placeholder="XAUUSD, EURUSD, NAS100"
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Direction</label>
                  <select
                    value={form.tradeType}
                    onChange={(e) =>
                      setForm({ ...form, tradeType: e.target.value as 'BUY' | 'SELL' })
                    }
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  >
                    <option value="BUY">BUY (Long)</option>
                    <option value="SELL">SELL (Short)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Lot Size / Volume</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.lotSize}
                    onChange={(e) => setForm({ ...form, lotSize: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Entry Price</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={form.entryPrice}
                    onChange={(e) => setForm({ ...form, entryPrice: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Exit Price</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={form.exitPrice}
                    onChange={(e) => setForm({ ...form, exitPrice: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Stop Loss</label>
                  <input
                    type="number"
                    step="any"
                    value={form.stopLoss}
                    onChange={(e) => setForm({ ...form, stopLoss: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Take Profit</label>
                  <input
                    type="number"
                    step="any"
                    value={form.takeProfit}
                    onChange={(e) => setForm({ ...form, takeProfit: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Open Date</label>
                  <input
                    type="date"
                    required
                    value={form.openDate}
                    onChange={(e) => setForm({ ...form, openDate: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Open Time</label>
                  <input
                    type="text"
                    value={form.openTime}
                    onChange={(e) => setForm({ ...form, openTime: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Close Date</label>
                  <input
                    type="date"
                    required
                    value={form.closeDate}
                    onChange={(e) => setForm({ ...form, closeDate: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Close Time</label>
                  <input
                    type="text"
                    value={form.closeTime}
                    onChange={(e) => setForm({ ...form, closeTime: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Net Profit ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.netProfit}
                    onChange={(e) => setForm({ ...form, netProfit: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Commission ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.commission}
                    onChange={(e) => setForm({ ...form, commission: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Risk %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.riskPercentage}
                    onChange={(e) => setForm({ ...form, riskPercentage: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Risk Amount ($)</label>
                  <input
                    type="number"
                    step="1"
                    value={form.riskAmount}
                    onChange={(e) => setForm({ ...form, riskAmount: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Strategy</label>
                  <input
                    type="text"
                    value={form.strategy}
                    onChange={(e) => setForm({ ...form, strategy: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Session</label>
                  <select
                    value={form.session}
                    onChange={(e) =>
                      setForm({ ...form, session: e.target.value as TradingSession })
                    }
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white"
                  >
                    <option value="LONDON">London</option>
                    <option value="NEW_YORK">New York</option>
                    <option value="OVERLAP">Overlap</option>
                    <option value="ASIAN">Asian</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Timeframe</label>
                  <select
                    value={form.timeframe}
                    onChange={(e) => setForm({ ...form, timeframe: e.target.value as Timeframe })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white font-mono"
                  >
                    {['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'].map((tf) => (
                      <option key={tf} value={tf}>
                        {tf}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Emotional State</label>
                  <select
                    value={form.emotionalState}
                    onChange={(e) =>
                      setForm({ ...form, emotionalState: e.target.value as EmotionalState })
                    }
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white"
                  >
                    {EMOTIONAL_STATES.map((em) => (
                      <option key={em.value} value={em.value}>
                        {em.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1.5">Mistakes Identified (Click to toggle)</label>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_MISTAKES.map((m) => {
                    const active = form.mistakes.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            mistakes: active
                              ? prev.mistakes.filter((x) => x !== m)
                              : [...prev.mistakes, m],
                          }))
                        }
                        className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Trade Notes</label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Lessons Learned</label>
                  <textarea
                    rows={2}
                    value={form.lessonsLearned}
                    onChange={(e) => setForm({ ...form, lessonsLearned: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded text-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-700 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg cursor-pointer"
                >
                  {editingTrade ? 'Save Trade Changes' : 'Save Trade Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 6. DETAILED 3-STAGE TRADING JOURNAL MODULE (PRE / DURING / POST TRADE)
// ============================================================================

interface TradingJournalViewProps {
  trades: Trade[];
  selectedTradeId: string | null;
  onSelectTradeId: (id: string) => void;
  onSaved: () => void;
}

export const TradingJournalView: React.FC<TradingJournalViewProps> = ({
  trades,
  selectedTradeId,
  onSelectTradeId,
  onSaved,
}) => {
  const activeTrade =
    trades.find((t) => t._id === selectedTradeId) || trades[0] || null;

  const [saving, setSaving] = useState(false);
  const [preTrade, setPreTrade] = useState<JournalEntry['preTrade']>({
    marketBias: 'BULLISH',
    htfTrend: '',
    supportResistance: '',
    liquidityLevels: '',
    entryConfirmation: '',
    riskAssessment: '',
    tradingPlan: '',
  });
  const [duringTrade, setDuringTrade] = useState<JournalEntry['duringTrade']>({
    entryReason: '',
    tradeManagement: '',
    emotionalCondition: 'CALM_DISCIPLINED',
    positionAdjustments: '',
  });
  const [postTrade, setPostTrade] = useState<JournalEntry['postTrade']>({
    tradeResult: 'WIN',
    planFollowed: true,
    wentWell: '',
    wentWrong: '',
    mistakesIdentified: [],
    lessonsLearned: '',
    screenshotBefore: '',
    screenshotAfter: '',
    executionRating: 5,
  });

  useEffect(() => {
    if (!activeTrade) return;
    apiRequest<{ entry: JournalEntry | null }>(`/api/journal/${activeTrade._id}`)
      .then((res) => {
        if (res.entry) {
          setPreTrade(res.entry.preTrade);
          setDuringTrade(res.entry.duringTrade);
          setPostTrade(res.entry.postTrade);
        } else {
          setPreTrade({
            marketBias: activeTrade.tradeType === 'BUY' ? 'BULLISH' : 'BEARISH',
            htfTrend: '',
            supportResistance: '',
            liquidityLevels: '',
            entryConfirmation: '',
            riskAssessment: activeTrade.riskPercentage
              ? `${activeTrade.riskPercentage}% (${activeTrade.riskAmount || ''} USD)`
              : '',
            tradingPlan: `Execute ${activeTrade.strategy} setup on ${activeTrade.symbol} (${activeTrade.timeframe}).`,
          });
          setDuringTrade({
            entryReason: activeTrade.notes || '',
            tradeManagement: '',
            emotionalCondition: activeTrade.emotionalState || 'CALM_DISCIPLINED',
            positionAdjustments: '',
          });
          setPostTrade({
            tradeResult:
              activeTrade.netProfit > 0
                ? 'WIN'
                : activeTrade.netProfit < 0
                ? 'LOSS'
                : 'BREAKEVEN',
            planFollowed: (activeTrade.mistakes || []).length === 0,
            wentWell: '',
            wentWrong: '',
            mistakesIdentified: activeTrade.mistakes || [],
            lessonsLearned: activeTrade.lessonsLearned || '',
            screenshotBefore: '',
            screenshotAfter: '',
            executionRating: activeTrade.netProfit > 0 ? 5 : 3,
          });
        }
      })
      .catch(() => {});
  }, [activeTrade?._id]);

  const handleSaveJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrade) return;
    setSaving(true);
    try {
      await apiRequest(`/api/journal/${activeTrade._id}`, {
        method: 'PUT',
        body: JSON.stringify({ preTrade, duringTrade, postTrade }),
      });
      toast.success(`Saved 3-stage trading journal for ${activeTrade.symbol}`);
      onSaved();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save journal');
    } finally {
      setSaving(false);
    }
  };

  if (!activeTrade) {
    return (
      <div className="p-10 rounded-lg border border-slate-800 bg-slate-900 text-center text-sm text-slate-400">
        No trades recorded yet. Import a broker statement or create a manual trade to begin
        journaling.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Trade Selector Rail */}
      <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 max-h-[820px] overflow-y-auto">
        <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
          Select Trade to Journal ({trades.length})
        </div>
        <div className="space-y-2">
          {trades.map((t) => {
            const selected = t._id === activeTrade._id;
            return (
              <button
                key={t._id}
                type="button"
                onClick={() => onSelectTradeId(t._id)}
                className={`w-full p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  selected
                    ? 'border-blue-500 bg-blue-600/10'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                      {t.symbol}
                    </span>
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        t.tradeType === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {t.tradeType}
                    </span>
                  </div>
                  <span
                    className={`font-mono tabular-nums text-xs font-bold ${
                      t.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {t.netProfit >= 0 ? '+' : ''}${t.netProfit.toFixed(2)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-mono">{t.openDate}</span>
                  <span>
                    {t.hasJournal ? (
                      <span className="text-emerald-400">Journal Complete</span>
                    ) : (
                      <span>Needs Review</span>
                    )}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right 3-Stage Journal Editor */}
      <form
        onSubmit={handleSaveJournal}
        className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {activeTrade.symbol} {activeTrade.tradeType} — 3-Stage Execution Journal
              </h2>
              <span className="font-mono text-xs text-slate-400">
                #{activeTrade.externalTradeId} · {activeTrade.openDate}
              </span>
            </div>
            <p className="text-xs text-slate-400 font-mono mt-1">
              Entry: {activeTrade.entryPrice} · Exit: {activeTrade.exitPrice} · Lots:{' '}
              {activeTrade.lotSize} · Net P/L: ${activeTrade.netProfit.toFixed(2)} · Strategy:{' '}
              {activeTrade.strategy}
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Journal Entry'}</span>
          </button>
        </div>

        {/* STAGE 1: PRE-TRADE */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-blue-400">
            01. Pre-Trade Preparation &amp; Market Thesis
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Market Bias</label>
              <select
                value={preTrade.marketBias}
                onChange={(e) =>
                  setPreTrade({
                    ...preTrade,
                    marketBias: e.target.value as JournalEntry['preTrade']['marketBias'],
                  })
                }
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              >
                <option value="BULLISH">BULLISH</option>
                <option value="BEARISH">BEARISH</option>
                <option value="NEUTRAL">NEUTRAL</option>
                <option value="RANGE">RANGE-BOUND</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Higher Timeframe (HTF) Trend</label>
              <input
                type="text"
                value={preTrade.htfTrend}
                onChange={(e) => setPreTrade({ ...preTrade, htfTrend: e.target.value })}
                placeholder="e.g. D1 & H4 bullish structure above 2650"
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Support &amp; Resistance Zones</label>
              <input
                type="text"
                value={preTrade.supportResistance}
                onChange={(e) => setPreTrade({ ...preTrade, supportResistance: e.target.value })}
                placeholder="Key H1 orderblocks, S/R levels"
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Liquidity Levels (SSL / BSL)</label>
              <input
                type="text"
                value={preTrade.liquidityLevels}
                onChange={(e) => setPreTrade({ ...preTrade, liquidityLevels: e.target.value })}
                placeholder="Asian high/low, equal highs/lows"
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Entry Confirmation Trigger</label>
              <input
                type="text"
                value={preTrade.entryConfirmation}
                onChange={(e) => setPreTrade({ ...preTrade, entryConfirmation: e.target.value })}
                placeholder="M15 BOS + FVG tap"
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Risk Assessment</label>
              <input
                type="text"
                value={preTrade.riskAssessment}
                onChange={(e) => setPreTrade({ ...preTrade, riskAssessment: e.target.value })}
                placeholder="1.0% risk, invalidation below wick"
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <div className="text-xs">
            <label className="block text-slate-400 mb-1">Pre-Trade Execution Plan</label>
            <textarea
              rows={2}
              value={preTrade.tradingPlan}
              onChange={(e) => setPreTrade({ ...preTrade, tradingPlan: e.target.value })}
              className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* STAGE 2: DURING TRADE */}
        <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-amber-400">
            02. During-Trade Execution &amp; Psychological State
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Entry Reason</label>
              <input
                type="text"
                value={duringTrade.entryReason}
                onChange={(e) => setDuringTrade({ ...duringTrade, entryReason: e.target.value })}
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Emotional Condition During Trade</label>
              <select
                value={duringTrade.emotionalCondition}
                onChange={(e) =>
                  setDuringTrade({
                    ...duringTrade,
                    emotionalCondition: e.target.value as EmotionalState,
                  })
                }
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              >
                {EMOTIONAL_STATES.map((em) => (
                  <option key={em.value} value={em.value}>
                    {em.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Trade Management</label>
              <input
                type="text"
                value={duringTrade.tradeManagement}
                onChange={(e) =>
                  setDuringTrade({ ...duringTrade, tradeManagement: e.target.value })
                }
                placeholder="Stop moved to BE at +1.5R"
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Position Adjustments / Partials</label>
              <input
                type="text"
                value={duringTrade.positionAdjustments}
                onChange={(e) =>
                  setDuringTrade({ ...duringTrade, positionAdjustments: e.target.value })
                }
                placeholder="Scaled 50% at London high"
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>

        {/* STAGE 3: POST-TRADE */}
        <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-emerald-400">
            03. Post-Trade Review, Mistakes &amp; Lessons Learned
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Was Trading Plan Followed?</label>
              <select
                value={postTrade.planFollowed ? 'YES' : 'NO'}
                onChange={(e) =>
                  setPostTrade({ ...postTrade, planFollowed: e.target.value === 'YES' })
                }
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              >
                <option value="YES">Yes — 100% Plan Adherence</option>
                <option value="NO">No — Rule Deviation Occurred</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Before Screenshot URL (Optional)</label>
              <input
                type="text"
                value={postTrade.screenshotBefore || ''}
                onChange={(e) =>
                  setPostTrade({ ...postTrade, screenshotBefore: e.target.value })
                }
                placeholder="https://tradingview.com/x/..."
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">After Screenshot URL (Optional)</label>
              <input
                type="text"
                value={postTrade.screenshotAfter || ''}
                onChange={(e) =>
                  setPostTrade({ ...postTrade, screenshotAfter: e.target.value })
                }
                placeholder="https://tradingview.com/x/..."
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">What Went Well?</label>
              <textarea
                rows={2}
                value={postTrade.wentWell}
                onChange={(e) => setPostTrade({ ...postTrade, wentWell: e.target.value })}
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">What Went Wrong?</label>
              <textarea
                rows={2}
                value={postTrade.wentWrong}
                onChange={(e) => setPostTrade({ ...postTrade, wentWrong: e.target.value })}
                className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block text-slate-400 mb-1">Mistakes Identified</label>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_MISTAKES.map((m) => {
                const active = postTrade.mistakesIdentified.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      setPostTrade((prev) => ({
                        ...prev,
                        mistakesIdentified: active
                          ? prev.mistakesIdentified.filter((x) => x !== m)
                          : [...prev.mistakesIdentified, m],
                      }))
                    }
                    className={`px-2.5 py-1 rounded text-xs cursor-pointer ${
                      active
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-400'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="text-xs">
            <label className="block text-slate-400 mb-1">Key Lessons Learned</label>
            <textarea
              rows={2}
              value={postTrade.lessonsLearned}
              onChange={(e) => setPostTrade({ ...postTrade, lessonsLearned: e.target.value })}
              className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </form>
    </div>
  );
};
