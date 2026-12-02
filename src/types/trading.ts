export type UserRole = 'TRADER' | 'ANALYST' | 'ADMIN';
export type AccountType = 'LIVE' | 'DEMO' | 'PROP_FIRM' | 'FUNDED';
export type AssetClass = 'FOREX' | 'GOLD' | 'CRYPTO' | 'INDICES' | 'STOCKS' | 'COMMODITIES';
export type TradeType = 'BUY' | 'SELL';
export type TradeStatus = 'CLOSED' | 'OPEN';
export type TradingSession = 'ASIAN' | 'LONDON' | 'NEW_YORK' | 'OVERLAP';
export type Timeframe = 'M1' | 'M5' | 'M15' | 'M30' | 'H1' | 'H4' | 'D1' | 'W1';
export type EmotionalState =
  | 'CALM_DISCIPLINED'
  | 'CONFIDENT'
  | 'ANXIOUS'
  | 'FOMO'
  | 'REVENGE'
  | 'HESITANT'
  | 'GREEDY'
  | 'OVERCONFIDENT';

export interface User {
  _id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive?: boolean;
  timezone: string;
  defaultCurrency: string;
  avatarUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Subscription {
  _id: string;
  userId: string;
  plan: 'FREE' | 'PRO' | 'INSTITUTIONAL';
  status: 'ACTIVE' | 'TRIALING' | 'PAST_DUE' | 'CANCELED';
  importLimitMonthly: number;
  importsUsedThisMonth: number;
  aiCoachEnabled: boolean;
  maxAccounts: number;
  renewsAt: string;
  updatedAt: string;
}

export interface TradingAccount {
  _id: string;
  userId: string;
  accountName: string;
  broker: string;
  accountType: AccountType;
  currency: string;
  initialBalance: number;
  currentBalance: number;
  accountNumberMasked?: string;
  leverage: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Strategy {
  _id: string;
  userId: string;
  name: string;
  description: string;
  rulesChecklist: string[];
  preferredInstruments: string[];
  preferredSessions: TradingSession[];
  targetRR: number;
  winRateTarget: number;
  createdAt: string;
}

export interface Trade {
  _id: string;
  userId: string;
  accountId: string;
  accountName?: string;
  importJobId?: string | null;
  externalTradeId: string;
  symbol: string;
  assetClass: AssetClass;
  tradeType: TradeType;
  status: TradeStatus;
  openDate: string; // ISO string or YYYY-MM-DD HH:mm:ss
  openTime: string;
  closeDate: string;
  closeTime: string;
  holdingTimeMinutes: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  lotSize: number;
  riskPercentage: number | null;
  riskAmount: number | null;
  grossProfit: number;
  commission: number;
  swap: number;
  netProfit: number;
  riskRewardRatio: number | null;
  currency: string;
  strategyId?: string;
  strategy: string;
  session: TradingSession;
  timeframe: Timeframe;
  screenshots: string[];
  notes: string;
  emotionalState: EmotionalState;
  mistakes: string[];
  lessonsLearned: string;
  dedupeSignature: string;
  isImported: boolean;
  rawImportedData?: Record<string, unknown> | null;
  editedFields: string[];
  hasJournal?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface JournalEntry {
  _id: string;
  userId: string;
  tradeId: string;
  preTrade: {
    marketBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'RANGE';
    htfTrend: string;
    supportResistance: string;
    liquidityLevels: string;
    entryConfirmation: string;
    riskAssessment: string;
    tradingPlan: string;
  };
  duringTrade: {
    entryReason: string;
    tradeManagement: string;
    emotionalCondition: EmotionalState;
    positionAdjustments: string;
  };
  postTrade: {
    tradeResult: 'WIN' | 'LOSS' | 'BREAKEVEN';
    planFollowed: boolean;
    wentWell: string;
    wentWrong: string;
    mistakesIdentified: string[];
    lessonsLearned: string;
    screenshotBefore?: string;
    screenshotAfter?: string;
    executionRating: number; // 1 to 5
  };
  updatedAt: string;
}

export type StandardImportField =
  | 'externalTradeId'
  | 'accountName'
  | 'symbol'
  | 'tradeType'
  | 'openDate'
  | 'openTime'
  | 'closeDate'
  | 'closeTime'
  | 'entryPrice'
  | 'exitPrice'
  | 'stopLoss'
  | 'takeProfit'
  | 'lotSize'
  | 'commission'
  | 'swap'
  | 'grossProfit'
  | 'netProfit'
  | 'currency'
  | 'strategy'
  | 'notes';

export type ColumnMapping = Partial<Record<StandardImportField, string>>;

export interface ExtractedPreviewRow {
  rowIndex: number;
  rawRow: Record<string, unknown>;
  mapped: {
    externalTradeId: string;
    accountName: string;
    symbol: string;
    tradeType: string;
    openDate: string;
    openTime: string;
    closeDate: string;
    closeTime: string;
    entryPrice: number | null;
    exitPrice: number | null;
    stopLoss: number | null;
    takeProfit: number | null;
    lotSize: number | null;
    commission: number;
    swap: number;
    grossProfit: number | null;
    netProfit: number | null;
    currency: string;
    strategy: string;
    notes: string;
  };
  editedFields: string[];
  validationErrors: string[];
  validationWarnings: string[];
  isDuplicate: boolean;
  isValid: boolean;
  skipRow?: boolean;
}

export interface ImportJob {
  _id: string;
  userId: string;
  accountId: string;
  accountName?: string;
  fileId: string;
  fileName: string;
  fileType: 'PDF' | 'XLSX' | 'CSV';
  fileSize: number;
  status: 'EXTRACTED' | 'VALIDATED' | 'COMPLETED' | 'ROLLED_BACK' | 'FAILED';
  ocrUsed: boolean;
  ocrNotice?: string;
  headers: string[];
  columnMapping: ColumnMapping;
  totalExtracted: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  importedCount: number;
  skippedCount: number;
  errorReport: Array<{ rowIndex: number; errors: string[] }>;
  createdAt: string;
  completedAt?: string;
  rolledBackAt?: string;
}

export interface ImportFile {
  _id: string;
  userId: string;
  jobId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  rawExtractedRows: Record<string, unknown>[];
  ocrUsed: boolean;
  uploadedAt: string;
}

export type ReportType =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'ANNUAL'
  | 'STRATEGY'
  | 'PSYCHOLOGY'
  | 'IMPORT_HISTORY';

export interface ReportRecord {
  _id: string;
  userId: string;
  reportType: ReportType;
  title: string;
  dateRangeLabel: string;
  accountId: string;
  summaryMetrics: {
    totalTrades: number;
    winRate: number;
    netProfit: number;
    profitFactor: number;
    maxDrawdown: number;
    expectancy: number;
  };
  generatedAt: string;
}

export interface AuditLog {
  _id: string;
  userId: string;
  userEmail: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
  createdAt: string;
}

export interface DashboardKPIs {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakevenTrades: number;
  winRate: number;
  netProfit: number;
  grossProfit: number;
  totalLoss: number;
  profitFactor: number;
  averageRiskReward: number;
  averageWin: number;
  averageLoss: number;
  maxDrawdownAmount: number;
  maxDrawdownPercent: number;
  expectancy: number;
  consecutiveWins: number;
  consecutiveLosses: number;
  recoveryFactor: number;
  averageHoldingTimeMinutes: number;
  totalCommissions: number;
  totalSwaps: number;
}

export interface BreakdownRow {
  key: string;
  label: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  grossProfit: number;
  grossLoss: number;
  netProfit: number;
  profitFactor: number;
  expectancy: number;
  avgRR: number;
}

export interface AnalyticsResponse {
  kpis: DashboardKPIs;
  equityCurve: Array<{
    date: string;
    tradeNumber: number;
    symbol: string;
    pnl: number;
    cumulativePnl: number;
    balance: number;
    drawdown: number;
  }>;
  dailyPnl: Array<{
    date: string;
    netProfit: number;
    grossProfit: number;
    grossLoss: number;
    trades: number;
    wins: number;
  }>;
  monthlyPerformance: Array<{
    month: string;
    netProfit: number;
    returnPercent: number;
    trades: number;
    winRate: number;
  }>;
  winLossDistribution: Array<{
    bucket: string;
    count: number;
    type: 'WIN' | 'LOSS' | 'BE';
  }>;
  profitByPair: BreakdownRow[];
  performanceByStrategy: BreakdownRow[];
  performanceBySession: BreakdownRow[];
  longVsShort: BreakdownRow[];
  performanceByTimeframe: BreakdownRow[];
  performanceByWeekday: BreakdownRow[];
  performanceByRiskBucket: BreakdownRow[];
}

export interface AICoachAnalysis {
  generatedAt: string;
  modelUsed: string;
  tradeSampleSize: number;
  statisticalObservations: Array<{
    category: 'WIN_RATE' | 'SESSION' | 'STRATEGY' | 'RISK' | 'HOLD_TIME' | 'PSYCHOLOGY';
    headline: string;
    evidenceMetric: string;
    explanation: string;
    impact: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
  }>;
  behavioralPatterns: Array<{
    patternName: string;
    severity: 'HIGH' | 'MEDIUM' | 'LOW';
    occurrences: number;
    costImpact: number;
    description: string;
  }>;
  coachingSuggestions: Array<{
    priority: number;
    title: string;
    targetArea: string;
    actionableRule: string;
    rationale: string;
  }>;
  weeklyMonthlySummary: {
    recentPeriodSummary: string;
    bestPerformingSetup: string;
    primaryLeakToFix: string;
    riskManagementGrade: string;
  };
  disclaimer: string;
}
