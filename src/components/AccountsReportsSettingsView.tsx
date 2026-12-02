import React, { useEffect, useState } from 'react';
import {
  Building2,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sun,
  Moon,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, exportReportFile, setAuthToken } from '../lib/apiClient';
import {
  AccountType,
  AnalyticsResponse,
  AuditLog,
  ImportJob,
  ReportRecord,
  ReportType,
  Strategy,
  Subscription,
  Trade,
  TradingAccount,
  User,
  UserRole,
} from '../types/trading';

// ============================================================================
// 9. TRADING ACCOUNTS & STRATEGY PLAYBOOK MANAGEMENT VIEW
// ============================================================================

interface AccountsViewProps {
  accounts: TradingAccount[];
  strategies: Strategy[];
  onRefresh: () => void;
}

export const TradingAccountsView: React.FC<AccountsViewProps> = ({
  accounts,
  strategies,
  onRefresh,
}) => {
  const [accForm, setAccForm] = useState({
    accountName: '',
    broker: '',
    accountType: 'LIVE' as AccountType,
    currency: 'USD',
    initialBalance: '',
    accountNumber: '',
    leverage: '1:100',
  });

  const [stratForm, setStratForm] = useState({
    name: '',
    description: '',
    rulesText: '',
    preferredInstruments: '',
    targetRR: '2.0',
  });

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          ...accForm,
          initialBalance: Number(accForm.initialBalance),
        }),
      });
      toast.success(`Created trading account "${accForm.accountName}"`);
      setAccForm({ ...accForm, accountName: '', accountNumber: '' });
      onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to create account');
    }
  };

  const handleDeleteAccount = async (id: string, name: string) => {
    try {
      await apiRequest(`/api/accounts/${id}`, { method: 'DELETE' });
      toast.success(`Deleted account "${name}"`);
      onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete account');
    }
  };

  const handleCreateStrategy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/strategies', {
        method: 'POST',
        body: JSON.stringify({
          name: stratForm.name,
          description: stratForm.description,
          rulesChecklist: stratForm.rulesText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          preferredInstruments: stratForm.preferredInstruments
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean),
          targetRR: Number(stratForm.targetRR) || 2.0,
        }),
      });
      toast.success(`Saved strategy playbook "${stratForm.name}"`);
      setStratForm({ ...stratForm, name: '', description: '' });
      onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to create strategy');
    }
  };

  return (
    <div className="space-y-6">
      {/* Existing Accounts Grid */}
      {accounts.length === 0 ? (
        <div className="p-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-400">
          No trading accounts created yet. Add your first trading account below to start importing
          statements or logging trades.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const netGain = acc.currentBalance - acc.initialBalance;
            const gainPct =
              acc.initialBalance > 0 ? ((netGain / acc.initialBalance) * 100).toFixed(2) : '0.00';
            return (
              <div
                key={acc._id}
                className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-blue-400">{acc.accountType}</span>
                    <span className="text-xs font-mono text-slate-400">
                      {acc.accountNumberMasked} · {acc.leverage}
                    </span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                    {acc.accountName}
                  </h3>
                  <div className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>{acc.broker}</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[11px] text-slate-500">Initial Balance</div>
                    <div className="text-sm font-mono tabular-nums text-slate-300">
                      ${acc.initialBalance.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Current Balance</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-white">
                      ${acc.currentBalance.toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span
                    className={`text-xs font-mono tabular-nums font-semibold ${
                      netGain >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {netGain >= 0 ? '+' : ''}${netGain.toLocaleString()} ({gainPct}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteAccount(acc._id, acc.accountName)}
                    className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                    title="Delete Account"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Account & Strategy Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreateAccount}
          className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 text-xs"
        >
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Add New Trading Account
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">Account Name</label>
              <input
                type="text"
                required
                value={accForm.accountName}
                onChange={(e) => setAccForm({ ...accForm, accountName: e.target.value })}
                placeholder="e.g. Primary Live Account"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Broker / Prop Firm</label>
              <input
                type="text"
                required
                value={accForm.broker}
                onChange={(e) => setAccForm({ ...accForm, broker: e.target.value })}
                placeholder="e.g. MetaTrader 5"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Account Type</label>
              <select
                value={accForm.accountType}
                onChange={(e) =>
                  setAccForm({ ...accForm, accountType: e.target.value as AccountType })
                }
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              >
                <option value="FUNDED">Funded Prop Account</option>
                <option value="PROP_FIRM">Prop Firm Challenge</option>
                <option value="LIVE">Personal Live Account</option>
                <option value="DEMO">Demo / Paper Account</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Initial Balance ($)</label>
              <input
                type="number"
                required
                value={accForm.initialBalance}
                onChange={(e) => setAccForm({ ...accForm, initialBalance: e.target.value })}
                placeholder="e.g. 10000"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Account Number (Masked automatically)</label>
              <input
                type="text"
                value={accForm.accountNumber}
                onChange={(e) => setAccForm({ ...accForm, accountNumber: e.target.value })}
                placeholder="Optional login ID"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Leverage</label>
              <input
                type="text"
                value={accForm.leverage}
                onChange={(e) => setAccForm({ ...accForm, leverage: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Trading Account</span>
          </button>
        </form>

        {/* Strategy Playbook Creator */}
        <form
          onSubmit={handleCreateStrategy}
          className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 text-xs"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Strategy Playbooks ({strategies.length})
          </h3>
          <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
            {strategies.length === 0 ? (
              <div className="py-4 text-center text-slate-500">
                No strategy playbooks defined yet.
              </div>
            ) : (
              strategies.map((s) => (
                <div
                  key={s._id}
                  className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{s.name}</div>
                    <div className="text-[11px] text-slate-400">
                      Target 1:{s.targetRR} R:R
                      {s.preferredInstruments.length > 0
                        ? ` · ${s.preferredInstruments.join(', ')}`
                        : ''}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
            <div>
              <label className="block text-slate-400 mb-1">New Strategy Name</label>
              <input
                type="text"
                required
                value={stratForm.name}
                onChange={(e) => setStratForm({ ...stratForm, name: e.target.value })}
                placeholder="e.g. Asian Range Sweep"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Target R:R</label>
              <input
                type="number"
                step="0.1"
                value={stratForm.targetRR}
                onChange={(e) => setStratForm({ ...stratForm, targetRR: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white font-mono"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Strategy Playbook</span>
          </button>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 10. REPORTING & MULTI-FORMAT EXPORT VIEW (PDF / EXCEL / CSV)
// ============================================================================

interface ReportsViewProps {
  accounts: TradingAccount[];
  analytics: AnalyticsResponse | null;
  trades: Trade[];
  importHistory: ImportJob[];
}

const REPORT_TYPES: Array<{ type: ReportType; label: string; desc: string }> = [
  { type: 'DAILY', label: 'Daily Trading Report', desc: 'Intraday execution summary, P/L & session breakdown' },
  { type: 'WEEKLY', label: 'Weekly Trading Report', desc: 'Week-over-week win rate, profit factor & drawdown review' },
  { type: 'MONTHLY', label: 'Monthly Performance Report', desc: 'Institutional monthly statement with full trade ledger' },
  { type: 'ANNUAL', label: 'Annual Performance Report', desc: 'Full-year compounding return, Sharpe/recovery & tax ledger' },
  { type: 'STRATEGY', label: 'Strategy Attribution Report', desc: 'Playbook expectancy, R-multiples & setup comparison' },
  { type: 'PSYCHOLOGY', label: 'Trading Psychology Report', desc: 'Emotional state P/L impact & mistake cost audit' },
  { type: 'IMPORT_HISTORY', label: 'Import History Audit Report', desc: 'Complete log of imported files, row counts & rollbacks' },
];

export const ReportsView: React.FC<ReportsViewProps> = ({
  accounts,
  analytics,
  trades,
  importHistory,
}) => {
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [selectedType, setSelectedType] = useState<ReportType>('MONTHLY');
  const [selectedAccountId, setSelectedAccountId] = useState('ALL');
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    apiRequest<{ reports: ReportRecord[] }>('/api/reports')
      .then((res) => setReports(res.reports))
      .catch(() => {});
  }, []);

  const handleGenerateAndDownload = async (format: 'PDF' | 'XLSX' | 'CSV') => {
    if (!analytics) return;
    setGenerating(true);
    try {
      const typeMeta = REPORT_TYPES.find((r) => r.type === selectedType);
      const res = await apiRequest<{
        report: ReportRecord;
        analytics: AnalyticsResponse;
        trades: Trade[];
      }>('/api/reports/generate', {
        method: 'POST',
        body: JSON.stringify({
          reportType: selectedType,
          title: `${typeMeta?.label || 'Trading Report'} (${new Date().toISOString().slice(0, 10)})`,
          dateRangeLabel: 'All Recorded Executions',
          accountId: selectedAccountId,
        }),
      });

      setReports((prev) => [res.report, ...prev]);
      exportReportFile({
        format,
        report: res.report,
        analytics: res.analytics,
        trades: res.trades,
        importJobs: importHistory,
      });
      toast.success(`Generated and exported ${format} report!`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Report generation failed');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Institutional Report Generator &amp; Multi-Format Export
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Generate Daily, Weekly, Monthly, Annual, Strategy, Psychology, or Import History
            reports and export directly to PDF, Excel (.xlsx), or CSV.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {REPORT_TYPES.map((rt) => (
            <button
              key={rt.type}
              type="button"
              onClick={() => setSelectedType(rt.type)}
              className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                selectedType === rt.type
                  ? 'border-blue-500 bg-blue-600/10'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-slate-700'
              }`}
            >
              <div className="text-xs font-bold text-slate-900 dark:text-white">{rt.label}</div>
              <p className="text-[11px] text-slate-400 mt-1">{rt.desc}</p>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <label className="text-xs text-slate-400">Account Scope:</label>
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white"
            >
              <option value="ALL">All Trading Accounts</option>
              {accounts.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.accountName}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerateAndDownload('PDF')}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF Report</span>
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerateAndDownload('XLSX')}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel (.XLSX)</span>
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerateAndDownload('CSV')}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* Saved Reports Archive */}
      <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
          Generated Reports History ({reports.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                <th className="py-2.5 px-3">Generated At</th>
                <th className="py-2.5 px-3">Report Title</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3 text-right">Trades</th>
                <th className="py-2.5 px-3 text-right">Win Rate</th>
                <th className="py-2.5 px-3 text-right">Profit Factor</th>
                <th className="py-2.5 px-3 text-right">Net P/L ($)</th>
                <th className="py-2.5 px-3 text-right">Re-Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {reports.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No generated reports yet. Choose a report type above and export to PDF, Excel,
                    or CSV.
                  </td>
                </tr>
              ) : (
                reports.map((rep) => (
                  <tr key={rep._id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-3 font-mono text-slate-400">
                      {new Date(rep.generatedAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                      {rep.title}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-blue-400">{rep.reportType}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {rep.summaryMetrics.totalTrades}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {rep.summaryMetrics.winRate}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {rep.summaryMetrics.profitFactor}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-400">
                      ${rep.summaryMetrics.netProfit.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {analytics && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              exportReportFile({
                                format: 'PDF',
                                report: rep,
                                analytics,
                                trades,
                                importJobs: importHistory,
                              })
                            }
                            className="px-2 py-1 text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer"
                          >
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportReportFile({
                                format: 'XLSX',
                                report: rep,
                                analytics,
                                trades,
                                importJobs: importHistory,
                              })
                            }
                            className="px-2 py-1 text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer"
                          >
                            XLSX
                          </button>
                        </div>
                      )}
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
// 11. SETTINGS, SUBSCRIPTION & ADMIN OVERVIEW VIEW
// ============================================================================

interface SettingsViewProps {
  user: User;
  subscription: Subscription | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onUserUpdated: (user: User, sub: Subscription) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  subscription,
  darkMode,
  onToggleDarkMode,
  onUserUpdated,
}) => {
  const [name, setName] = useState(user.name);
  const [timezone, setTimezone] = useState(user.timezone);
  const [defaultCurrency, setDefaultCurrency] = useState(user.defaultCurrency);
  const [plan, setPlan] = useState<'FREE' | 'PRO' | 'INSTITUTIONAL'>(
    subscription?.plan || 'PRO'
  );
  const [adminData, setAdminData] = useState<{
    hasAdmin?: boolean;
    users: Array<
      User & {
        plan: string;
        subscriptionStatus: string;
        tradeCount: number;
        accountCount: number;
      }
    >;
    totalTradesPlatform: number;
    totalImportsPlatform: number;
    totalAccountsPlatform: number;
    auditLogs: AuditLog[];
    databaseStatus?: {
      engine: 'MongoDB' | 'Local Document Store';
      connected: boolean;
      readyStateLabel: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED' | 'LOCAL_ONLY';
      pingOk: boolean;
      latencyMs: number | null;
      databaseName: string;
      collectionCount: number;
      collections: Array<{ name: string; count: number }>;
      checkedAt: string;
    };
  } | null>(null);
  const [refreshingAdmin, setRefreshingAdmin] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [claimingAdmin, setClaimingAdmin] = useState(false);
  const [bootstrapKey, setBootstrapKey] = useState('');
  const [needsBootstrapKey, setNeedsBootstrapKey] = useState(false);

  const [selfTestResult, setSelfTestResult] = useState<{
    passed: number;
    failed: number;
    details: string[];
  } | null>(null);

  const loadAdminOverview = async () => {
    setRefreshingAdmin(true);
    try {
      const res = await apiRequest<NonNullable<typeof adminData>>('/api/admin/overview');
      setAdminData(res);
    } catch {
      // Ignore transient errors on background load
    } finally {
      setRefreshingAdmin(false);
    }
  };

  useEffect(() => {
    void loadAdminOverview();
  }, [user.role]);

  const handleClaimAdmin = async () => {
    setClaimingAdmin(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: User;
        subscription: Subscription;
      }>('/api/admin/claim-bootstrap', {
        method: 'POST',
        body: JSON.stringify(bootstrapKey ? { bootstrapKey } : {}),
      });
      setAuthToken(res.token);
      onUserUpdated(res.user, res.subscription);
      setBootstrapKey('');
      setNeedsBootstrapKey(false);
      toast.success('Platform Administrator access activated.');
      await loadAdminOverview();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to claim admin role';
      if (msg.toLowerCase().includes('bootstrap key')) {
        setNeedsBootstrapKey(true);
      }
      toast.error(msg);
    } finally {
      setClaimingAdmin(false);
    }
  };

  const handleUpdateUserRole = async (targetUserId: string, nextRole: UserRole) => {
    setUpdatingUserId(targetUserId);
    try {
      const res = await apiRequest<{ user: User; token?: string }>(
        `/api/admin/users/${targetUserId}/role`,
        {
          method: 'PATCH',
          body: JSON.stringify({ role: nextRole }),
        }
      );
      if (res.token && res.user._id === user._id && subscription) {
        setAuthToken(res.token);
        onUserUpdated(res.user, subscription);
      }
      toast.success(`Updated ${res.user.name} role to ${nextRole}`);
      await loadAdminOverview();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update role');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleToggleUserStatus = async (targetUser: User) => {
    const nextActive = targetUser.isActive === false;
    setUpdatingUserId(targetUser._id);
    try {
      const res = await apiRequest<{ user: User }>(
        `/api/admin/users/${targetUser._id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isActive: nextActive }),
        }
      );
      toast.success(
        `${res.user.name} account ${nextActive ? 'activated' : 'suspended'}.`
      );
      await loadAdminOverview();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update user status');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleUpdateUserPlan = async (
    targetUserId: string,
    nextPlan: 'FREE' | 'PRO' | 'INSTITUTIONAL'
  ) => {
    setUpdatingUserId(targetUserId);
    try {
      const res = await apiRequest<{ subscription: Subscription }>(
        `/api/admin/users/${targetUserId}/subscription`,
        {
          method: 'PATCH',
          body: JSON.stringify({ plan: nextPlan }),
        }
      );
      if (targetUserId === user._id) {
        setPlan(nextPlan);
        onUserUpdated(user, res.subscription);
      }
      toast.success(`Subscription tier updated to ${nextPlan}`);
      await loadAdminOverview();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update subscription tier');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleRunSelfTest = async () => {
    try {
      const res = await apiRequest<{ passed: number; failed: number; details: string[] }>(
        '/api/system/self-test'
      );
      setSelfTestResult(res);
      toast.success(`Verification Suite: ${res.passed} passed, ${res.failed} failed`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Self-test failed');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ user: User; subscription: Subscription }>(
        '/api/users/profile',
        {
          method: 'PUT',
          body: JSON.stringify({ name, timezone, defaultCurrency, plan }),
        }
      );
      onUserUpdated(res.user, res.subscription);
      toast.success('Profile and subscription settings saved.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update settings');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile & Preferences */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-6 p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Trader Profile &amp; Workspace Preferences
            </h3>
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{darkMode ? 'Switch to Light Mode' : 'Switch to Dark Terminal'}</span>
            </button>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Full Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">Trading Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
              >
                <option value="America/New_York">New York (EST/EDT)</option>
                <option value="Europe/London">London (GMT/BST)</option>
                <option value="Asia/Tokyo">Tokyo (JST)</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Base Reporting Currency</label>
              <select
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white font-mono"
              >
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">SaaS Subscription Tier</label>
            <select
              value={plan}
              onChange={(e) =>
                setPlan(e.target.value as 'FREE' | 'PRO' | 'INSTITUTIONAL')
              }
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-900 dark:text-white"
            >
              <option value="FREE">Free Tier (2 Accounts · 10 Imports/mo)</option>
              <option value="PRO">Pro Trader ($29/mo · 10 Accounts · 100 Imports/mo + AI Coach)</option>
              <option value="INSTITUTIONAL">
                Institutional Desk ($99/mo · 50 Accounts · Unlimited Imports + OCR)
              </option>
            </select>
          </div>

          <button
            type="submit"
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg cursor-pointer"
          >
            Save Profile &amp; Subscription
          </button>
        </form>

        {/* Admin & Security Audit Dashboard */}
        <div className="lg:col-span-6 p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Admin Console &amp; Role Management
              </h3>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase border ${
                  user.role === 'ADMIN'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-500 dark:text-amber-400'
                    : user.role === 'ANALYST'
                    ? 'border-blue-500/40 bg-blue-500/10 text-blue-500 dark:text-blue-400'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {user.role}
              </span>
            </div>
            <button
              type="button"
              onClick={handleRunSelfTest}
              className="px-3 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded-md cursor-pointer whitespace-nowrap"
            >
              Run Integrity Self-Test
            </button>
          </div>

          {adminData && adminData.hasAdmin === false && user.role !== 'ADMIN' && (
            <div className="p-4 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs space-y-2.5">
              <div className="flex items-start gap-2">
                <KeyRound className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Initial Administrator Setup Available
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                    No platform administrator has been assigned yet. Claim the first Admin role to
                    unlock platform-wide user, subscription, and role management.
                  </p>
                </div>
              </div>
              {needsBootstrapKey && (
                <input
                  type="password"
                  value={bootstrapKey}
                  onChange={(e) => setBootstrapKey(e.target.value)}
                  placeholder="Enter server ADMIN_BOOTSTRAP_KEY"
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-amber-500/40 rounded text-slate-900 dark:text-white"
                />
              )}
              <button
                type="button"
                disabled={claimingAdmin}
                onClick={() => void handleClaimAdmin()}
                className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-md cursor-pointer disabled:opacity-50"
              >
                {claimingAdmin ? 'Activating Admin...' : 'Claim Platform Admin Access'}
              </button>
            </div>
          )}

          {selfTestResult && (
            <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 text-xs space-y-1">
              <div className="font-mono font-semibold text-emerald-400">
                Automated Financial &amp; Import Pipeline Suite: {selfTestResult.passed} Passed ·{' '}
                {selfTestResult.failed} Failed
              </div>
              <div className="font-mono text-[11px] text-slate-300 space-y-0.5">
                {selfTestResult.details.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            </div>
          )}

          {adminData && (
            <>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <div className="text-slate-500 dark:text-slate-400">Registered Users</div>
                  <div className="text-lg font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                    {adminData.users.length}
                  </div>
                </div>
                <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <div className="text-slate-500 dark:text-slate-400">Platform Trades</div>
                  <div className="text-lg font-bold font-mono text-emerald-500 dark:text-emerald-400 mt-0.5">
                    {adminData.totalTradesPlatform}
                  </div>
                </div>
                <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <div className="text-slate-500 dark:text-slate-400">Import Batches</div>
                  <div className="text-lg font-bold font-mono text-blue-500 dark:text-blue-400 mt-0.5">
                    {adminData.totalImportsPlatform}
                  </div>
                </div>
              </div>

              {adminData.databaseStatus && (
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Database
                        className={`w-4 h-4 ${
                          adminData.databaseStatus.connected
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                        }`}
                      />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Database Connection Status
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold border ${
                          adminData.databaseStatus.connected
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500 dark:text-emerald-400'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-500 dark:text-amber-400'
                        }`}
                      >
                        {adminData.databaseStatus.readyStateLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={refreshingAdmin}
                      onClick={() => void loadAdminOverview()}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${refreshingAdmin ? 'animate-spin' : ''}`} />
                      <span>Ping DB</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Engine</div>
                      <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                        {adminData.databaseStatus.engine}
                      </div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Database</div>
                      <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                        {adminData.databaseStatus.databaseName}
                      </div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Ping / Latency</div>
                      <div
                        className={`font-mono font-semibold mt-0.5 ${
                          adminData.databaseStatus.pingOk
                            ? 'text-emerald-500 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {adminData.databaseStatus.pingOk
                          ? `OK · ${adminData.databaseStatus.latencyMs ?? 0} ms`
                          : 'Unavailable'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Collections</div>
                      <div className="font-mono font-semibold text-blue-500 dark:text-blue-400 mt-0.5">
                        {adminData.databaseStatus.collectionCount} Active
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                      <span>Synced Collections &amp; Scoped Record Counts</span>
                      <span className="font-mono">
                        Checked {new Date(adminData.databaseStatus.checkedAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                      {adminData.databaseStatus.collections.map((col) => (
                        <div
                          key={col.name}
                          className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900 flex items-center justify-between gap-1 font-mono text-[11px]"
                        >
                          <span className="text-slate-600 dark:text-slate-300 truncate">{col.name}</span>
                          <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                            {col.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="text-xs font-semibold text-slate-400 pt-2">
                Recent Security &amp; Data Integrity Audit Trail
              </div>
              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {adminData.auditLogs.map((log) => (
                  <div
                    key={log._id}
                    className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-blue-400">{log.action}</span>
                      <span className="text-slate-500">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 mt-0.5">{log.details}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Full-Width Role & Access Control Management Directory */}
      {adminData && (
        <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-400" />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  User Directory &amp; Role-Based Access Control (RBAC)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {user.role === 'ADMIN'
                    ? 'Assign roles (Admin, Analyst, Trader), manage subscription tiers, and control account access.'
                    : user.role === 'ANALYST'
                    ? 'Read-only platform roster and compliance overview.'
                    : 'Viewing your assigned account role and access scope.'}
                </p>
              </div>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Filter by name, email, or role..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Role Permission Reference Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/5 space-y-1">
              <div className="font-mono font-bold text-amber-500 dark:text-amber-400">
                ADMIN · Platform Administrator
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Full control over user roles, account suspension, subscription overrides, platform
                audit logs, and live database diagnostics.
              </p>
            </div>
            <div className="p-3.5 rounded-lg border border-blue-500/30 bg-blue-500/5 space-y-1">
              <div className="font-mono font-bold text-blue-500 dark:text-blue-400">
                ANALYST · Risk &amp; Oversight
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Own trading journal workspace plus read-only visibility into platform users, trade
                counts, database health, and security audit trails.
              </p>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1">
              <div className="font-mono font-bold text-slate-700 dark:text-slate-200">
                TRADER · Standard Account
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Isolated access to own trading accounts, imports, trade journal, analytics, reports,
                and AI coach insights.
              </p>
            </div>
          </div>

          {/* User Roster Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3">User</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Subscription Plan</th>
                  <th className="py-2.5 px-3 text-right">Accounts</th>
                  <th className="py-2.5 px-3 text-right">Trades</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Access Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {adminData.users
                  .filter((u) => {
                    const q = userSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      u.name.toLowerCase().includes(q) ||
                      u.email.toLowerCase().includes(q) ||
                      u.role.toLowerCase().includes(q)
                    );
                  })
                  .map((u) => {
                    const isActiveAccount = u.isActive !== false;
                    const isSelf = u._id === user._id;
                    const busy = updatingUserId === u._id;

                    return (
                      <tr
                        key={u._id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-950/60 transition-colors"
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{u.name}</span>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 font-mono text-[10px]">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">{u.email}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          {user.role === 'ADMIN' ? (
                            <select
                              value={u.role}
                              disabled={busy}
                              onChange={(e) =>
                                void handleUpdateUserRole(u._id, e.target.value as UserRole)
                              }
                              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white cursor-pointer disabled:opacity-50"
                            >
                              <option value="TRADER">TRADER</option>
                              <option value="ANALYST">ANALYST</option>
                              <option value="ADMIN">ADMIN</option>
                            </select>
                          ) : (
                            <span className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                              {u.role}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          {user.role === 'ADMIN' ? (
                            <select
                              value={u.plan}
                              disabled={busy}
                              onChange={(e) =>
                                void handleUpdateUserPlan(
                                  u._id,
                                  e.target.value as 'FREE' | 'PRO' | 'INSTITUTIONAL'
                                )
                              }
                              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-white cursor-pointer disabled:opacity-50"
                            >
                              <option value="FREE">FREE</option>
                              <option value="PRO">PRO</option>
                              <option value="INSTITUTIONAL">INSTITUTIONAL</option>
                            </select>
                          ) : (
                            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {u.plan} ({u.subscriptionStatus})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {u.accountCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {u.tradeCount}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold border ${
                              isActiveAccount
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500 dark:text-emerald-400'
                                : 'border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-400'
                            }`}
                          >
                            {isActiveAccount ? 'ACTIVE' : 'SUSPENDED'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {user.role === 'ADMIN' && !isSelf ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleUserStatus(u)}
                              className={`px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                                isActiveAccount
                                  ? 'border-rose-500/40 text-rose-400 hover:bg-rose-500/10'
                                  : 'border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10'
                              }`}
                            >
                              {isActiveAccount ? 'Suspend' : 'Activate'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500 font-mono">
                              {isSelf ? 'Current Session' : 'Read-Only'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
