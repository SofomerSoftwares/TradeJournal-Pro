import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  BrainCircuit,
  FileText,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  Plus,
  Settings,
  TrendingUp,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import {
  apiRequest,
  getAuthToken,
  setAuthToken,
} from './lib/apiClient';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardFilterState, DashboardView } from './components/DashboardView';
import { ImportCenterView } from './components/ImportCenterView';
import { TradesView, TradingJournalView } from './components/TradesAndJournalView';
import { AdvancedAnalyticsView, AICoachView } from './components/AnalyticsAndCoachView';
import {
  ReportsView,
  SettingsView,
  TradingAccountsView,
} from './components/AccountsReportsSettingsView';
import {
  AnalyticsResponse,
  ImportJob,
  Strategy,
  Subscription,
  Trade,
  TradingAccount,
  User,
} from './types/trading';

type NavTab =
  | 'DASHBOARD'
  | 'IMPORT_CENTER'
  | 'TRADES'
  | 'JOURNAL'
  | 'ANALYTICS'
  | 'AI_COACH'
  | 'ACCOUNTS'
  | 'REPORTS'
  | 'SETTINGS';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'DASHBOARD', label: '1. Dashboard', icon: LayoutDashboard },
  { id: 'IMPORT_CENTER', label: '2. Import Center', icon: Upload },
  { id: 'TRADES', label: '3. Trades', icon: ListOrdered },
  { id: 'JOURNAL', label: '4. Trading Journal', icon: BookOpen },
  { id: 'ANALYTICS', label: '5. Analytics', icon: BarChart3 },
  { id: 'AI_COACH', label: '6. AI Coach', icon: BrainCircuit },
  { id: 'ACCOUNTS', label: '7. Trading Accounts', icon: Wallet },
  { id: 'REPORTS', label: '8. Reports', icon: FileText },
  { id: 'SETTINGS', label: '9. Settings', icon: Settings },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('DASHBOARD');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(true);

  const [accounts, setAccounts] = useState<TradingAccount[]>([]);
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [importHistory, setImportHistory] = useState<ImportJob[]>([]);
  const [selectedJournalTradeId, setSelectedJournalTradeId] = useState<string | null>(null);
  const [createTradeTrigger, setCreateTradeTrigger] = useState(0);

  const [filters, setFilters] = useState<DashboardFilterState>({
    accountId: 'ALL',
    symbol: 'ALL',
    strategy: 'ALL',
    session: 'ALL',
    result: 'ALL',
    dateFrom: '',
    dateTo: '',
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Initial authentication check via stored JWT token
  useEffect(() => {
    const initAuth = async () => {
      try {
        const existingToken = getAuthToken();
        if (existingToken) {
          const me = await apiRequest<{ user: User; subscription: Subscription }>('/api/auth/me');
          setUser(me.user);
          setSubscription(me.subscription);
        }
      } catch {
        setAuthToken(null);
      } finally {
        setAuthChecking(false);
      }
    };
    initAuth();
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    try {
      const query = new URLSearchParams();
      if (filters.accountId !== 'ALL') query.set('accountId', filters.accountId);
      if (filters.symbol !== 'ALL') query.set('symbol', filters.symbol);
      if (filters.strategy !== 'ALL') query.set('strategy', filters.strategy);
      if (filters.session !== 'ALL') query.set('session', filters.session);
      if (filters.result !== 'ALL') query.set('result', filters.result);
      if (filters.dateFrom) query.set('dateFrom', filters.dateFrom);
      if (filters.dateTo) query.set('dateTo', filters.dateTo);

      const [accRes, tradesRes, analyticsRes, impRes] = await Promise.all([
        apiRequest<{ accounts: TradingAccount[]; strategies: Strategy[] }>('/api/accounts'),
        apiRequest<{ trades: Trade[] }>(`/api/trades?${query.toString()}`),
        apiRequest<AnalyticsResponse>(`/api/analytics/dashboard?${query.toString()}`),
        apiRequest<{ jobs: ImportJob[] }>('/api/imports/history'),
      ]);

      setAccounts(accRes.accounts);
      setStrategies(accRes.strategies);
      setTrades(tradesRes.trades);
      setAnalytics(analyticsRes);
      setImportHistory(impRes.jobs);
    } catch (err: unknown) {
      console.error('Failed to load workspace data:', err);
    }
  }, [user, filters]);

  useEffect(() => {
    if (user) {
      loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setSubscription(null);
    setAccounts([]);
    setStrategies([]);
    setTrades([]);
    setAnalytics(null);
    setImportHistory([]);
    toast.info('Signed out of TradeJournal Pro');
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 rounded-lg bg-blue-600 mx-auto flex items-center justify-center">
            <TrendingUp className="w-4 h-4 text-white" />
          </div>
          <div className="text-xs font-mono text-slate-400">
            Loading TradeJournal Pro Terminal...
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <Toaster position="top-right" richColors theme="dark" />
        <AuthScreen
          onAuthenticated={(u) => {
            setUser(u);
          }}
        />
      </>
    );
  }

  const totalPortfolioBalance = accounts.reduce((sum, a) => sum + a.currentBalance, 0);
  const availableSymbols = Array.from(new Set(trades.map((t) => t.symbol)));

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      <Toaster position="top-right" richColors theme={darkMode ? 'dark' : 'light'} />

      {/* Sidebar Navigation (256px width on desktop) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white">
                <TrendingUp className="w-4 h-4" />
              </div>
              <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                TradeJournal Pro
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Portfolio Equity Summary Box */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Combined Account Equity
            </div>
            <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              ${totalPortfolioBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 font-mono">
              {accounts.length} Active Accounts · {subscription?.plan || 'PRO'} Tier
            </div>
          </div>

          {/* 9 Navigation Links */}
          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 rounded-lg text-xs font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* User Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {user.name}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-semibold uppercase shrink-0 border ${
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
              <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-1.5 px-3 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-400 border border-slate-200 dark:border-slate-800 rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out / Switch User</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Strict 3-Zone Top Bar Contract */}
        <header className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand / Active Breadcrumb */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden text-slate-400 hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display font-bold text-base text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label.replace(/^\d+\.\s*/, '')}
            </span>
          </div>

          {/* Zone 2: 4 Concise Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setActiveTab('DASHBOARD')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Executive KPIs
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('IMPORT_CENTER')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Import Center
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('JOURNAL')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              3-Stage Journal
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('AI_COACH')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              AI Coach
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action Button */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('TRADES');
                setCreateTradeTrigger((c) => c + 1);
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Trade</span>
            </button>
          </div>
        </header>

        {/* Active Viewport */}
        <main className="flex-1 p-6 max-w-[1600px] w-full mx-auto">
          <ErrorBoundary>
          {activeTab === 'DASHBOARD' && (
            <DashboardView
              analytics={analytics}
              accounts={accounts}
              strategies={strategies}
              availableSymbols={availableSymbols}
              filters={filters}
              onChangeFilters={setFilters}
              onResetFilters={() =>
                setFilters({
                  accountId: 'ALL',
                  symbol: 'ALL',
                  strategy: 'ALL',
                  session: 'ALL',
                  result: 'ALL',
                  dateFrom: '',
                  dateTo: '',
                })
              }
              onOpenNewTrade={() => {
                setActiveTab('TRADES');
                setCreateTradeTrigger((c) => c + 1);
              }}
              onGoToImport={() => setActiveTab('IMPORT_CENTER')}
            />
          )}

          {activeTab === 'IMPORT_CENTER' && (
            <ImportCenterView
              accounts={accounts}
              importHistory={importHistory}
              onImportCompleteOrRollback={loadWorkspaceData}
            />
          )}

          {activeTab === 'TRADES' && (
            <TradesView
              trades={trades}
              accounts={accounts}
              strategies={strategies}
              onRefresh={loadWorkspaceData}
              onOpenJournalForTrade={(trade) => {
                setSelectedJournalTradeId(trade._id);
                setActiveTab('JOURNAL');
              }}
              openCreateModalTrigger={createTradeTrigger}
            />
          )}

          {activeTab === 'JOURNAL' && (
            <TradingJournalView
              trades={trades}
              selectedTradeId={selectedJournalTradeId}
              onSelectTradeId={setSelectedJournalTradeId}
              onSaved={loadWorkspaceData}
            />
          )}

          {activeTab === 'ANALYTICS' && <AdvancedAnalyticsView analytics={analytics} />}

          {activeTab === 'AI_COACH' && <AICoachView accounts={accounts} />}

          {activeTab === 'ACCOUNTS' && (
            <TradingAccountsView
              accounts={accounts}
              strategies={strategies}
              onRefresh={loadWorkspaceData}
            />
          )}

          {activeTab === 'REPORTS' && (
            <ReportsView
              accounts={accounts}
              analytics={analytics}
              trades={trades}
              importHistory={importHistory}
            />
          )}

          {activeTab === 'SETTINGS' && (
            <SettingsView
              user={user}
              subscription={subscription}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
              onUserUpdated={(u, s) => {
                setUser(u);
                if (s) setSubscription(s);
              }}
            />
          )}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
