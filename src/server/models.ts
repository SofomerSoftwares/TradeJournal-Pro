import mongoose, { Schema } from 'mongoose';

/**
 * MongoDB Mongoose Schemas for TradeJournal Pro
 * Uses application-generated string IDs (_id: usr_..., acc_..., trd_...)
 * and preserves ISO timestamp strings matching src/types/trading.ts.
 */

const UserSchema = new Schema(
  {
    _id: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ['TRADER', 'ANALYST', 'ADMIN'], default: 'TRADER' },
    isActive: { type: Boolean, default: true },
    timezone: { type: String, default: 'America/New_York' },
    defaultCurrency: { type: String, default: 'USD' },
    avatarUrl: { type: String, default: '' },
    resetToken: { type: String, default: null },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { collection: 'users', versionKey: false }
);

const SubscriptionSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, unique: true, index: true },
    plan: { type: String, enum: ['FREE', 'PRO', 'INSTITUTIONAL'], default: 'PRO' },
    status: { type: String, enum: ['ACTIVE', 'TRIALING', 'PAST_DUE', 'CANCELED'], default: 'ACTIVE' },
    importLimitMonthly: { type: Number, default: 100 },
    importsUsedThisMonth: { type: Number, default: 0 },
    aiCoachEnabled: { type: Boolean, default: true },
    maxAccounts: { type: Number, default: 10 },
    renewsAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { collection: 'subscriptions', versionKey: false }
);

const TradingAccountSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    accountName: { type: String, required: true, trim: true },
    broker: { type: String, required: true, trim: true },
    accountType: { type: String, enum: ['LIVE', 'DEMO', 'PROP_FIRM', 'FUNDED'], default: 'FUNDED' },
    currency: { type: String, default: 'USD' },
    initialBalance: { type: Number, required: true, min: 0 },
    currentBalance: { type: Number, required: true },
    accountNumberMasked: { type: String, default: '' },
    leverage: { type: String, default: '1:100' },
    isActive: { type: Boolean, default: true },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { collection: 'tradingAccounts', versionKey: false }
);
TradingAccountSchema.index({ userId: 1, createdAt: -1 });

const StrategySchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    rulesChecklist: [{ type: String }],
    preferredInstruments: [{ type: String }],
    preferredSessions: [{ type: String }],
    targetRR: { type: Number, default: 2.0 },
    winRateTarget: { type: Number, default: 55 },
    createdAt: { type: String, required: true },
  },
  { collection: 'strategies', versionKey: false }
);

const TradeSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    accountId: { type: String, required: true, index: true },
    accountName: { type: String, default: '' },
    importJobId: { type: String, default: null, index: true },
    externalTradeId: { type: String, default: '' },
    symbol: { type: String, required: true, uppercase: true, trim: true, index: true },
    assetClass: {
      type: String,
      enum: ['FOREX', 'GOLD', 'CRYPTO', 'INDICES', 'STOCKS', 'COMMODITIES'],
      default: 'FOREX',
    },
    tradeType: { type: String, enum: ['BUY', 'SELL'], required: true },
    status: { type: String, enum: ['CLOSED', 'OPEN'], default: 'CLOSED' },
    openDate: { type: String, required: true, index: true },
    openTime: { type: String, default: '09:00:00' },
    closeDate: { type: String, required: true },
    closeTime: { type: String, default: '10:00:00' },
    holdingTimeMinutes: { type: Number, default: 0 },
    entryPrice: { type: Number, required: true },
    exitPrice: { type: Number, required: true },
    stopLoss: { type: Number, default: null },
    takeProfit: { type: Number, default: null },
    lotSize: { type: Number, required: true },
    riskPercentage: { type: Number, default: null },
    riskAmount: { type: Number, default: null },
    grossProfit: { type: Number, required: true },
    commission: { type: Number, default: 0 },
    swap: { type: Number, default: 0 },
    netProfit: { type: Number, required: true },
    riskRewardRatio: { type: Number, default: null },
    currency: { type: String, default: 'USD' },
    strategyId: { type: String, default: '' },
    strategy: { type: String, default: 'Unassigned', index: true },
    session: {
      type: String,
      enum: ['ASIAN', 'LONDON', 'NEW_YORK', 'OVERLAP'],
      default: 'NEW_YORK',
    },
    timeframe: {
      type: String,
      enum: ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'],
      default: 'M15',
    },
    screenshots: [{ type: String }],
    notes: { type: String, default: '' },
    emotionalState: {
      type: String,
      enum: [
        'CALM_DISCIPLINED',
        'CONFIDENT',
        'ANXIOUS',
        'FOMO',
        'REVENGE',
        'HESITANT',
        'GREEDY',
        'OVERCONFIDENT',
      ],
      default: 'CALM_DISCIPLINED',
    },
    mistakes: [{ type: String }],
    lessonsLearned: { type: String, default: '' },
    dedupeSignature: { type: String, required: true, index: true },
    isImported: { type: Boolean, default: false },
    rawImportedData: { type: Schema.Types.Mixed, default: null },
    editedFields: [{ type: String }],
    hasJournal: { type: Boolean, default: false },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { collection: 'trades', versionKey: false }
);
TradeSchema.index({ userId: 1, accountId: 1, openDate: -1 });
TradeSchema.index({ userId: 1, dedupeSignature: 1 });

const JournalEntrySchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    tradeId: { type: String, required: true, unique: true, index: true },
    preTrade: {
      marketBias: { type: String, enum: ['BULLISH', 'BEARISH', 'NEUTRAL', 'RANGE'], default: 'BULLISH' },
      htfTrend: { type: String, default: '' },
      supportResistance: { type: String, default: '' },
      liquidityLevels: { type: String, default: '' },
      entryConfirmation: { type: String, default: '' },
      riskAssessment: { type: String, default: '' },
      tradingPlan: { type: String, default: '' },
    },
    duringTrade: {
      entryReason: { type: String, default: '' },
      tradeManagement: { type: String, default: '' },
      emotionalCondition: { type: String, default: 'CALM_DISCIPLINED' },
      positionAdjustments: { type: String, default: '' },
    },
    postTrade: {
      tradeResult: { type: String, enum: ['WIN', 'LOSS', 'BREAKEVEN'], default: 'WIN' },
      planFollowed: { type: Boolean, default: true },
      wentWell: { type: String, default: '' },
      wentWrong: { type: String, default: '' },
      mistakesIdentified: [{ type: String }],
      lessonsLearned: { type: String, default: '' },
      screenshotBefore: { type: String, default: '' },
      screenshotAfter: { type: String, default: '' },
      executionRating: { type: Number, default: 4, min: 1, max: 5 },
    },
    updatedAt: { type: String, required: true },
  },
  { collection: 'journalEntries', versionKey: false }
);

const ImportJobSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    accountId: { type: String, required: true, index: true },
    accountName: { type: String, default: '' },
    fileId: { type: String, required: true },
    fileName: { type: String, required: true },
    fileType: { type: String, enum: ['PDF', 'XLSX', 'CSV'], required: true },
    fileSize: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['EXTRACTED', 'VALIDATED', 'COMPLETED', 'ROLLED_BACK', 'FAILED'],
      default: 'EXTRACTED',
    },
    ocrUsed: { type: Boolean, default: false },
    ocrNotice: { type: String, default: '' },
    headers: [{ type: String }],
    columnMapping: { type: Schema.Types.Mixed, default: {} },
    totalExtracted: { type: Number, default: 0 },
    validCount: { type: Number, default: 0 },
    invalidCount: { type: Number, default: 0 },
    duplicateCount: { type: Number, default: 0 },
    importedCount: { type: Number, default: 0 },
    skippedCount: { type: Number, default: 0 },
    errorReport: [{ type: Schema.Types.Mixed }],
    createdAt: { type: String, required: true },
    completedAt: { type: String },
    rolledBackAt: { type: String },
  },
  { collection: 'importJobs', versionKey: false }
);

const ImportFileSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    jobId: { type: String, required: true, index: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    rawExtractedRows: [{ type: Schema.Types.Mixed }],
    ocrUsed: { type: Boolean, default: false },
    uploadedAt: { type: String, required: true },
  },
  { collection: 'importFiles', versionKey: false }
);

const ReportSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    reportType: {
      type: String,
      enum: ['DAILY', 'WEEKLY', 'MONTHLY', 'ANNUAL', 'STRATEGY', 'PSYCHOLOGY', 'IMPORT_HISTORY'],
      required: true,
    },
    title: { type: String, required: true },
    dateRangeLabel: { type: String, default: 'All Time' },
    accountId: { type: String, default: 'ALL' },
    summaryMetrics: { type: Schema.Types.Mixed, required: true },
    generatedAt: { type: String, required: true },
  },
  { collection: 'reports', versionKey: false }
);

const AuditLogSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    userEmail: { type: String, required: true },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String },
    details: { type: String, default: '' },
    createdAt: { type: String, required: true },
  },
  { collection: 'auditLogs', versionKey: false }
);

export const MongoModels = {
  User: mongoose.models.User || mongoose.model('User', UserSchema),
  Subscription: mongoose.models.Subscription || mongoose.model('Subscription', SubscriptionSchema),
  TradingAccount: mongoose.models.TradingAccount || mongoose.model('TradingAccount', TradingAccountSchema),
  Strategy: mongoose.models.Strategy || mongoose.model('Strategy', StrategySchema),
  Trade: mongoose.models.Trade || mongoose.model('Trade', TradeSchema),
  JournalEntry: mongoose.models.JournalEntry || mongoose.model('JournalEntry', JournalEntrySchema),
  ImportJob: mongoose.models.ImportJob || mongoose.model('ImportJob', ImportJobSchema),
  ImportFile: mongoose.models.ImportFile || mongoose.model('ImportFile', ImportFileSchema),
  Report: mongoose.models.Report || mongoose.model('Report', ReportSchema),
  AuditLog: mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema),
};
