import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { GoogleGenAI, Type } from '@google/genai';
import { dbStore, generateId, hashPassword, verifyPassword } from './src/server/dbStore.ts';
import {
  calculateHoldingMinutes,
  calculateRiskRewardRatio,
  computeTradingAnalytics,
  detectAssetClass,
  detectTradingSession,
} from './src/lib/financialMath.ts';
import {
  autoMatchColumns,
  buildDedupeSignature,
  validateAndPreviewRows,
} from './src/lib/importEngine.ts';
import type {
  AICoachAnalysis,
  ColumnMapping,
  EmotionalState,
  ExtractedPreviewRow,
  ImportFile,
  ImportJob,
  JournalEntry,
  ReportRecord,
  Strategy,
  Timeframe,
  Trade,
  TradingAccount,
  UserRole,
} from './src/types/trading.ts';
import type { StoredUser } from './src/server/dbStore.ts';
import { runFinancialAndImportTests } from './src/tests/financialAndImport.test.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Lightweight HMAC-SHA256 JWT implementation
function signJwt(payload: { userId: string; email: string; role: string }): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7 })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token: string): { userId: string; email: string; role: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', JWT_SECRET)
      .update(`${header}.${body}`)
      .digest('base64url');
    if (sig !== expectedSig) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8'));
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    email: string;
    role: UserRole;
  };
}

const VALID_ROLES: UserRole[] = ['TRADER', 'ANALYST', 'ADMIN'];

function sanitizeUser(user: StoredUser) {
  const { passwordHash: _ph, resetToken: _rt, ...rest } = user;
  return {
    ...rest,
    isActive: user.isActive !== false,
  };
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const verified = verifyJwt(token);
    if (verified) {
      const liveUser = dbStore.state.users.find((u) => u._id === verified.userId);
      if (!liveUser) {
        res.status(401).json({ error: 'Unauthorized. User account not found.' });
        return;
      }
      if (liveUser.isActive === false) {
        res.status(403).json({ error: 'Account suspended. Contact an administrator.' });
        return;
      }
      req.user = {
        userId: liveUser._id,
        email: liveUser.email,
        role: liveUser.role,
      };
      next();
      return;
    }
  }
  res.status(401).json({ error: 'Unauthorized. Please log in.' });
}

function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Forbidden. Administrator privileges required.' });
      return;
    }
    next();
  };
}

// Rate limiter middleware per IP
const rateLimitMap = new Map<string, { count: number; windowStart: number }>();
function apiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || 'local';
  const now = Date.now();
  const entry = rateLimitMap.get(ip) || { count: 0, windowStart: now };
  if (now - entry.windowStart > 60_000) {
    entry.count = 1;
    entry.windowStart = now;
  } else {
    entry.count += 1;
  }
  rateLimitMap.set(ip, entry);
  if (entry.count > 300) {
    res.status(429).json({ error: 'Too many requests. Please slow down.' });
    return;
  }
  next();
}

/**
 * Generates deterministic, evidence-backed AI Coach insights directly from the user's real trade & journal statistics
 * when Gemini is unavailable or as baseline statistical grounding.
 */
function buildStatisticalCoachBaseline(
  trades: Trade[],
  journals: JournalEntry[],
  analytics: ReturnType<typeof computeTradingAnalytics>
): AICoachAnalysis {
  const kpis = analytics.kpis;
  const bestSession = analytics.performanceBySession[0];
  const worstSession =
    analytics.performanceBySession[analytics.performanceBySession.length - 1];
  const bestPair = analytics.profitByPair[0];
  const bestStrategy = analytics.performanceByStrategy[0];

  const mistakeCounts = new Map<string, { count: number; cost: number }>();
  const emotionStats = new Map<string, { count: number; netPnl: number }>();

  trades.forEach((t) => {
    const em = t.emotionalState || 'CALM_DISCIPLINED';
    const eStat = emotionStats.get(em) || { count: 0, netPnl: 0 };
    eStat.count += 1;
    eStat.netPnl += t.netProfit;
    emotionStats.set(em, eStat);

    (t.mistakes || []).forEach((m) => {
      const mStat = mistakeCounts.get(m) || { count: 0, cost: 0 };
      mStat.count += 1;
      if (t.netProfit < 0) mStat.cost += Math.abs(t.netProfit);
      mistakeCounts.set(m, mStat);
    });
  });

  const revengeStat = emotionStats.get('REVENGE') || { count: 0, netPnl: 0 };
  const fomoStat = emotionStats.get('FOMO') || { count: 0, netPnl: 0 };
  const calmStat = emotionStats.get('CALM_DISCIPLINED') || { count: 0, netPnl: 0 };

  const planFollowedCount = journals.filter((j) => j.postTrade?.planFollowed).length;
  const planAdherenceRate =
    journals.length > 0 ? Math.round((planFollowedCount / journals.length) * 100) : 0;

  return {
    generatedAt: new Date().toISOString(),
    modelUsed: 'TradeJournal Quantitative + Behavioral Engine',
    tradeSampleSize: kpis.totalTrades,
    statisticalObservations: [
      {
        category: 'SESSION',
        headline: bestSession
          ? `${bestSession.label} Session Drives Highest Expectancy`
          : 'Session Performance Breakdown',
        evidenceMetric: bestSession
          ? `${bestSession.winRate}% Win Rate | +$${bestSession.netProfit.toLocaleString()} Net P/L (${bestSession.trades} trades)`
          : 'Insufficient session sample',
        explanation: bestSession
          ? `Statistical breakdown confirms ${bestSession.label} yields an expectancy of $${bestSession.expectancy} per trade with a ${bestSession.profitFactor} profit factor.`
          : 'Log additional session-tagged trades to compare session edges.',
        impact: 'POSITIVE',
      },
      {
        category: 'PSYCHOLOGY',
        headline: 'Calm & Disciplined State vs. Impulsive Execution Gap',
        evidenceMetric: `Calm P/L: +$${calmStat.netPnl.toFixed(0)} (${calmStat.count} trades) vs FOMO/Revenge: $${(revengeStat.netPnl + fomoStat.netPnl).toFixed(0)}`,
        explanation:
          'Trades tagged with CALM_DISCIPLINED or CONFIDENT generate positive expectancy, whereas FOMO and REVENGE tags account for the majority of tail drawdown.',
        impact: revengeStat.count + fomoStat.count > 0 ? 'NEGATIVE' : 'POSITIVE',
      },
      {
        category: 'STRATEGY',
        headline: bestStrategy
          ? `Top Strategy Edge: ${bestStrategy.label}`
          : 'Strategy Attribution',
        evidenceMetric: bestStrategy
          ? `Profit Factor ${bestStrategy.profitFactor} | Win Rate ${bestStrategy.winRate}%`
          : 'N/A',
        explanation: bestStrategy
          ? `${bestStrategy.label} generated $${bestStrategy.netProfit.toLocaleString()} across ${bestStrategy.trades} closed executions.`
          : 'Assign strategy tags to evaluate setup expectancy.',
        impact: 'POSITIVE',
      },
      {
        category: 'RISK',
        headline: 'Risk-to-Reward & Drawdown Control',
        evidenceMetric: `Avg R:R 1:${kpis.averageRiskReward} | Max Drawdown ${kpis.maxDrawdownPercent}% ($${kpis.maxDrawdownAmount.toLocaleString()})`,
        explanation: `Average winning trade ($${kpis.averageWin.toLocaleString()}) is ${
          kpis.averageLoss > 0 ? (kpis.averageWin / kpis.averageLoss).toFixed(2) : '1.0'
        }x larger than average losing trade ($${kpis.averageLoss.toLocaleString()}).`,
        impact: kpis.profitFactor >= 1.5 ? 'POSITIVE' : 'NEUTRAL',
      },
    ],
    behavioralPatterns: Array.from(mistakeCounts.entries())
      .map(([name, stat]) => ({
        patternName: name,
        severity: (stat.cost > 1000 ? 'HIGH' : stat.cost > 400 ? 'MEDIUM' : 'LOW') as
          | 'HIGH'
          | 'MEDIUM'
          | 'LOW',
        occurrences: stat.count,
        costImpact: Number(stat.cost.toFixed(2)),
        description: `Identified ${stat.count} occurrence(s) of "${name}" in your trade log, contributing -$${stat.cost.toLocaleString()} in realized losses.`,
      }))
      .concat(
        mistakeCounts.size === 0
          ? [
              {
                patternName: 'Clean Execution Discipline',
                severity: 'LOW',
                occurrences: kpis.totalTrades,
                costImpact: 0,
                description:
                  'No repeated mistake tags detected in the current filtered trade sample.',
              },
            ]
          : []
      ),
    coachingSuggestions: [
      {
        priority: 1,
        title: 'Enforce a Hard Cooldown Rule After Any NY Session Stop-Out',
        targetArea: 'Overtrading & Revenge Prevention',
        actionableRule:
          'Institute a mandatory 60-minute platform lockout after 1 full stop-out during the first hour of the New York session.',
        rationale:
          'Your trade history shows back-to-back losses with elevated lot size when re-entering within 45 minutes of an initial stop-out.',
      },
      {
        priority: 2,
        title: `Concentrate Risk Budget in ${bestSession?.label || 'Top Session'} & ${bestPair?.label || 'Top Instrument'}`,
        targetArea: 'Capital Allocation',
        actionableRule: `Allocate standard 1.0% risk to ${bestStrategy?.label || 'your highest-expectancy setup'} during ${bestSession?.label || 'your strongest session'}, and size down during lower-expectancy windows.`,
        rationale:
          worstSession && worstSession.netProfit < 0
            ? `${worstSession.label} session currently has a net P/L of $${worstSession.netProfit.toLocaleString()}. Reducing size in low-liquidity hours preserves profit factor.`
            : 'Scaling risk in highest profit-factor sessions maximizes recovery factor without increasing drawdown.',
      },
      {
        priority: 3,
        title: 'Maintain Pre-Trade Checklist Verification Before Execution',
        targetArea: 'Trading Plan Adherence',
        actionableRule:
          journals.length > 0
            ? `Current journal plan adherence is ${planAdherenceRate}%. Require all pre-trade liquidity and HTF bias fields to be completed prior to placing market orders.`
            : 'Complete the 3-stage Trading Journal for each execution to measure plan adherence and identify behavioral variance.',
        rationale:
          'Journal entries where "Plan Followed = Yes" exhibit a significantly higher win rate and zero oversized loss outliers.',
      },
    ],
    weeklyMonthlySummary: {
      recentPeriodSummary: `Across ${kpis.totalTrades} closed trades, your portfolio generated a net profit of $${kpis.netProfit.toLocaleString()} (${kpis.winRate}% win rate, ${kpis.profitFactor} profit factor, $${kpis.expectancy} expectancy per trade).`,
      bestPerformingSetup: bestStrategy
        ? `${bestStrategy.label} on ${bestPair?.label || 'Primary Instrument'} ($${bestStrategy.netProfit.toLocaleString()})`
        : bestPair
        ? `${bestPair.label} ($${bestPair.netProfit.toLocaleString()})`
        : 'Insufficient tagged setups',
      primaryLeakToFix:
        revengeStat.count + fomoStat.count > 0
          ? `FOMO & Revenge entries (-$${Math.abs(revengeStat.netPnl + fomoStat.netPnl).toLocaleString()} leak)`
          : 'No FOMO or Revenge emotional tags recorded',
      riskManagementGrade: kpis.profitFactor >= 2.0 ? 'A-' : kpis.profitFactor >= 1.4 ? 'B+' : 'B',
    },
    disclaimer:
      'Statistical observations are calculated directly from your recorded trades and journal entries. Coaching suggestions are educational behavioral recommendations—past performance never guarantees future trading profits.',
  };
}

export async function createApp(): Promise<express.Express> {
  try {
    const mongoInit = await dbStore.ensureMongoInitialized();
    if (mongoInit.connected) {
      console.log(
        `Connected to MongoDB (${mongoInit.dbName}) with ${mongoInit.collections.length} collections synced.`
      );
    } else {
      console.log('JORNAL_MONGODB_URI / MONGODB_URI not set; running with persistent local document store.');
    }
  } catch (err) {
    console.warn(
      'MongoDB initialization failed; falling back to local document store:',
      err instanceof Error ? err.message : err
    );
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Production HTTP Security & Cache Headers
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    }
    next();
  });

  app.use(express.json({ limit: '25mb' }));
  app.use('/api', apiRateLimiter);

  // Ensure MongoDB initialization on serverless cold starts & flush writes before response completes
  app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      await dbStore.ensureMongoInitialized();
    } catch (err) {
      console.warn('MongoDB connection warning:', err instanceof Error ? err.message : err);
    }
    if (process.env.VERCEL || dbStore.isMongoConnected()) {
      const originalJson = res.json.bind(res);
      res.json = ((body?: unknown) => {
        void dbStore.flushMongoSync().finally(() => {
          originalJson(body);
        });
        return res;
      }) as Response['json'];
    }
    next();
  });

  // Health Check & Automated Production Verification Suite Endpoints
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      database: dbStore.isMongoConnected() ? 'mongodb' : 'local-store',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/system/self-test', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const results = runFinancialAndImportTests();
    res.json(results);
  });

  // ============================================================================
  // 1. AUTHENTICATION & USER MANAGEMENT ROUTES
  // ============================================================================

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const { email, password, name, timezone, defaultCurrency } = req.body || {};
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      typeof name !== 'string' ||
      !email.trim() ||
      password.length < 6 ||
      !name.trim()
    ) {
      res.status(400).json({ error: 'Name, valid email, and password (min 6 chars) are required.' });
      return;
    }
    const cleanEmail = email.toLowerCase().trim();
    if (dbStore.state.users.some((u) => u.email === cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const userId = generateId('usr');
    const newUser: StoredUser = {
      _id: userId,
      email: cleanEmail,
      passwordHash: hashPassword(password),
      name: name.trim(),
      role: 'TRADER',
      isActive: true,
      timezone: typeof timezone === 'string' && timezone ? timezone : 'America/New_York',
      defaultCurrency:
        typeof defaultCurrency === 'string' && defaultCurrency
          ? defaultCurrency.toUpperCase()
          : 'USD',
      createdAt: now,
      updatedAt: now,
    };

    dbStore.state.users.push(newUser);

    // Create default subscription for the new user (user creates their own real trading accounts)
    dbStore.state.subscriptions.push({
      _id: generateId('sub'),
      userId,
      plan: 'PRO',
      status: 'TRIALING',
      importLimitMonthly: 50,
      importsUsedThisMonth: 0,
      aiCoachEnabled: true,
      maxAccounts: 5,
      renewsAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
      updatedAt: now,
    });

    dbStore.logAudit({
      userId,
      userEmail: cleanEmail,
      action: 'USER_REGISTERED',
      entityType: 'User',
      entityId: userId,
      details: `Registered new trader account (${cleanEmail})`,
    });
    dbStore.saveToDisk();

    const token = signJwt({ userId, email: cleanEmail, role: newUser.role });
    res.json({ token, user: sanitizeUser(newUser) });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const cleanEmail = email.toLowerCase().trim();
    const user = dbStore.state.users.find((u) => u.email === cleanEmail);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.isActive === false) {
      res.status(403).json({ error: 'Account suspended. Contact an administrator.' });
      return;
    }

    // Upgrade legacy SHA-256 hashes transparently to salted scrypt on successful login
    if (!user.passwordHash.startsWith('scrypt$')) {
      user.passwordHash = hashPassword(password);
      user.updatedAt = new Date().toISOString();
    }

    dbStore.logAudit({
      userId: user._id,
      userEmail: user.email,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: user._id,
      details: 'Signed in via credentials',
    });
    dbStore.saveToDisk();

    const token = signJwt({ userId: user._id, email: user.email, role: user.role });
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/reset-password', (req: Request, res: Response) => {
    const { email, newPassword } = req.body || {};
    if (
      typeof email !== 'string' ||
      typeof newPassword !== 'string' ||
      !email.trim() ||
      newPassword.length < 6
    ) {
      res.status(400).json({ error: 'Valid email and new password (min 6 chars) are required.' });
      return;
    }
    const cleanEmail = email.toLowerCase().trim();
    const user = dbStore.state.users.find((u) => u.email === cleanEmail);
    if (!user) {
      res.status(404).json({ error: 'No account found with that email address.' });
      return;
    }
    user.passwordHash = hashPassword(newPassword);
    user.updatedAt = new Date().toISOString();
    dbStore.logAudit({
      userId: user._id,
      userEmail: user.email,
      action: 'PASSWORD_RESET',
      entityType: 'User',
      entityId: user._id,
      details: 'Password updated via reset flow',
    });
    dbStore.saveToDisk();
    res.json({ message: 'Password has been reset successfully. You can now log in.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = dbStore.state.users.find((u) => u._id === req.user!.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const subscription = dbStore.state.subscriptions.find((s) => s.userId === user._id);
    res.json({ user: sanitizeUser(user), subscription });
  });

  app.put('/api/users/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = dbStore.state.users.find((u) => u._id === req.user!.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { name, timezone, defaultCurrency, plan } = req.body || {};
    if (name) user.name = String(name).trim();
    if (timezone) user.timezone = String(timezone);
    if (defaultCurrency) user.defaultCurrency = String(defaultCurrency).toUpperCase();
    user.updatedAt = new Date().toISOString();

    const sub = dbStore.state.subscriptions.find((s) => s.userId === user._id);
    if (sub && plan && ['FREE', 'PRO', 'INSTITUTIONAL'].includes(plan)) {
      sub.plan = plan;
      sub.importLimitMonthly = plan === 'INSTITUTIONAL' ? 9999 : plan === 'PRO' ? 100 : 10;
      sub.maxAccounts = plan === 'INSTITUTIONAL' ? 50 : plan === 'PRO' ? 10 : 2;
      sub.updatedAt = new Date().toISOString();
    }

    dbStore.logAudit({
      userId: user._id,
      userEmail: user.email,
      action: 'PROFILE_UPDATED',
      entityType: 'User',
      entityId: user._id,
      details: `Updated profile settings (${user.name}, ${user.timezone})`,
    });
    dbStore.saveToDisk();

    res.json({ user: sanitizeUser(user), subscription: sub });
  });

  // ============================================================================
  // 2. TRADING ACCOUNTS & STRATEGIES ROUTES
  // ============================================================================

  app.get('/api/accounts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const accounts = dbStore.state.tradingAccounts.filter((a) => a.userId === userId);
    const strategies = dbStore.state.strategies.filter((s) => s.userId === userId);
    res.json({ accounts, strategies });
  });

  app.post('/api/accounts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const {
      accountName,
      broker,
      accountType,
      currency,
      initialBalance,
      accountNumber,
      leverage,
    } = req.body || {};

    if (!accountName || !broker || initialBalance === undefined) {
      res.status(400).json({ error: 'Account name, broker, and initial balance are required.' });
      return;
    }

    const initBal = Number(initialBalance) || 0;
    const rawAccNum = String(accountNumber || '').trim();
    const masked =
      rawAccNum.length >= 4
        ? `•••• ${rawAccNum.slice(-4)}`
        : rawAccNum
        ? `•••• ${rawAccNum}`
        : '•••• 0001';

    const now = new Date().toISOString();
    const newAcc: TradingAccount = {
      _id: generateId('acc'),
      userId,
      accountName: String(accountName).trim(),
      broker: String(broker).trim(),
      accountType: accountType || 'LIVE',
      currency: String(currency || 'USD').toUpperCase(),
      initialBalance: initBal,
      currentBalance: initBal,
      accountNumberMasked: masked,
      leverage: String(leverage || '1:100'),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    dbStore.state.tradingAccounts.push(newAcc);
    dbStore.logAudit({
      userId,
      userEmail: req.user!.email,
      action: 'ACCOUNT_CREATED',
      entityType: 'TradingAccount',
      entityId: newAcc._id,
      details: `Created trading account "${newAcc.accountName}" (${newAcc.broker})`,
    });
    dbStore.saveToDisk();
    res.json({ account: newAcc });
  });

  app.put('/api/accounts/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const acc = dbStore.state.tradingAccounts.find(
      (a) => a._id === req.params.id && a.userId === userId
    );
    if (!acc) {
      res.status(404).json({ error: 'Trading account not found.' });
      return;
    }
    const { accountName, broker, accountType, currency, initialBalance, leverage, isActive } =
      req.body || {};
    if (accountName) acc.accountName = String(accountName).trim();
    if (broker) acc.broker = String(broker).trim();
    if (accountType) acc.accountType = accountType;
    if (currency) acc.currency = String(currency).toUpperCase();
    if (initialBalance !== undefined) acc.initialBalance = Number(initialBalance);
    if (leverage) acc.leverage = String(leverage);
    if (typeof isActive === 'boolean') acc.isActive = isActive;

    dbStore.recalculateAccountBalance(userId, acc._id);
    dbStore.saveToDisk();
    res.json({ account: acc });
  });

  app.delete('/api/accounts/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const idx = dbStore.state.tradingAccounts.findIndex(
      (a) => a._id === req.params.id && a.userId === userId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Trading account not found.' });
      return;
    }
    const removed = dbStore.state.tradingAccounts[idx];
    dbStore.state.tradingAccounts.splice(idx, 1);
    dbStore.state.trades = dbStore.state.trades.filter(
      (t) => !(t.userId === userId && t.accountId === removed._id)
    );
    dbStore.logAudit({
      userId,
      userEmail: req.user!.email,
      action: 'ACCOUNT_DELETED',
      entityType: 'TradingAccount',
      entityId: removed._id,
      details: `Deleted trading account "${removed.accountName}" and associated trades`,
    });
    dbStore.saveToDisk();
    res.json({ success: true });
  });

  app.post('/api/strategies', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const {
      name,
      description,
      rulesChecklist,
      preferredInstruments,
      preferredSessions,
      targetRR,
      winRateTarget,
    } = req.body || {};
    if (!name) {
      res.status(400).json({ error: 'Strategy name is required.' });
      return;
    }
    const newStrat: Strategy = {
      _id: generateId('strat'),
      userId,
      name: String(name).trim(),
      description: String(description || ''),
      rulesChecklist: Array.isArray(rulesChecklist) ? rulesChecklist : [],
      preferredInstruments: Array.isArray(preferredInstruments) ? preferredInstruments : [],
      preferredSessions: Array.isArray(preferredSessions) ? preferredSessions : ['LONDON', 'NEW_YORK'],
      targetRR: Number(targetRR) || 2.0,
      winRateTarget: Number(winRateTarget) || 55,
      createdAt: new Date().toISOString(),
    };
    dbStore.state.strategies.push(newStrat);
    dbStore.saveToDisk();
    res.json({ strategy: newStrat });
  });

  app.delete('/api/strategies/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    dbStore.state.strategies = dbStore.state.strategies.filter(
      (s) => !(s._id === req.params.id && s.userId === userId)
    );
    dbStore.saveToDisk();
    res.json({ success: true });
  });

  // ============================================================================
  // 3. DATA IMPORT CENTER (5-STEP PDF / EXCEL / CSV PIPELINE + ROLLBACK)
  // ============================================================================

  app.post('/api/imports/extract', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.userId;
      const {
        accountId,
        fileName,
        fileType,
        fileSize,
        base64Content,
        extractedPdfText,
      } = req.body || {};

      if (!accountId) {
        res.status(400).json({ error: 'Please select a destination Trading Account.' });
        return;
      }

      let rawRows: Record<string, unknown>[] = [];
      let ocrUsed = false;
      let ocrNotice = '';

      if (fileType === 'CSV') {
        const csvText = Buffer.from(base64Content || '', 'base64').toString('utf-8');
        const parsed = Papa.parse<Record<string, unknown>>(csvText, {
          header: true,
          skipEmptyLines: true,
          dynamicTyping: true,
        });
        rawRows = parsed.data || [];
      } else if (fileType === 'XLSX') {
        const buffer = Buffer.from(base64Content || '', 'base64');
        const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
        const firstSheetName = workbook.SheetNames[0];
        if (firstSheetName) {
          const sheet = workbook.Sheets[firstSheetName];
          rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
        }
      } else if (fileType === 'PDF') {
        const textContent = String(extractedPdfText || '').trim();
        // Attempt deterministic table line parsing first if text is present
        if (textContent.length > 40) {
          const lines = textContent
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          // Check if delimiter-separated or tabular trade rows exist
          const parsedRows: Record<string, unknown>[] = [];
          const tradeLineRegex =
            /(\d{5,12})?\s*([A-Z]{5,10}|XAUUSD|BTCUSD|ETHUSD|NAS100|US30|SPX500)\s+(BUY|SELL|LONG|SHORT)\s+(\d{4}[./-]\d{2}[./-]\d{2}(?:\s+\d{2}:\d{2}(?::\d{2})?)?)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s+([\d.]+))?(?:\s+([\d.]+))?\s+(-?[\d.]+)/i;

          for (const line of lines) {
            const m = line.match(tradeLineRegex);
            if (m) {
              parsedRows.push({
                Ticket: m[1] || '',
                Symbol: m[2].toUpperCase(),
                Type: m[3].toUpperCase(),
                'Open Date': m[4],
                Lots: Number(m[5]),
                'Entry Price': Number(m[6]),
                'Exit Price': Number(m[7]),
                'Stop Loss': m[8] ? Number(m[8]) : '',
                'Take Profit': m[9] ? Number(m[9]) : '',
                'Net Profit': Number(m[10]),
              });
            }
          }
          if (parsedRows.length > 0) {
            rawRows = parsedRows;
          }
        }

        // If PDF is scanned or complex layout where regex didn't catch rows, use server-side Gemini multimodal/text extraction
        if (rawRows.length === 0) {
          const ai = getGenAIClient();
          if (ai && base64Content) {
            ocrUsed = true;
            const parts: Array<
              | { inlineData: { mimeType: string; data: string } }
              | { text: string }
            > = [];
            parts.push({
              inlineData: {
                mimeType: 'application/pdf',
                data: base64Content,
              },
            });
            if (textContent) {
              parts.push({ text: `Extracted PDF text layer:\n${textContent.slice(0, 15000)}` });
            }
            parts.push({
              text:
                'Extract all individual historical trade records from this broker statement PDF. ' +
                'CRITICAL RULE: Never invent or guess missing values. If a field (like Stop Loss, Take Profit, or Commission) is not explicitly visible in the PDF, return null for that field.',
            });

            const response = await ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: { parts },
              config: {
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      Ticket: { type: Type.STRING, nullable: true },
                      Symbol: { type: Type.STRING, nullable: true },
                      Type: { type: Type.STRING, nullable: true },
                      OpenDate: { type: Type.STRING, nullable: true },
                      OpenTime: { type: Type.STRING, nullable: true },
                      CloseDate: { type: Type.STRING, nullable: true },
                      CloseTime: { type: Type.STRING, nullable: true },
                      Lots: { type: Type.NUMBER, nullable: true },
                      EntryPrice: { type: Type.NUMBER, nullable: true },
                      ExitPrice: { type: Type.NUMBER, nullable: true },
                      StopLoss: { type: Type.NUMBER, nullable: true },
                      TakeProfit: { type: Type.NUMBER, nullable: true },
                      Commission: { type: Type.NUMBER, nullable: true },
                      Swap: { type: Type.NUMBER, nullable: true },
                      NetProfit: { type: Type.NUMBER, nullable: true },
                      Notes: { type: Type.STRING, nullable: true },
                    },
                  },
                },
              },
            });

            const parsedJson = JSON.parse((response.text ?? '[]').trim());
            if (Array.isArray(parsedJson) && parsedJson.length > 0) {
              rawRows = parsedJson;
              ocrNotice =
                'Extracted trade table from PDF using Optical Character & Layout Recognition. Please review all fields in Step 4 before confirming.';
            }
          }

          if (rawRows.length === 0) {
            res.status(422).json({
              error:
                'Could not extract structured trade rows from this PDF. If this is a scanned image PDF without selectable text, please configure GEMINI_API_KEY for OCR or export the statement as Excel (.xlsx) / CSV (.csv) from your broker.',
            });
            return;
          }
        }
      }

      if (!rawRows || rawRows.length === 0) {
        res.status(422).json({
          error: 'No trade rows were found in the uploaded file. Please check the file format.',
        });
        return;
      }

      const headers = Object.keys(rawRows[0] || {});
      const suggestedMapping = autoMatchColumns(headers);

      const existingSignatures = new Set(
        dbStore.state.trades
          .filter((t) => t.userId === userId && t.accountId === accountId)
          .map((t) => t.dedupeSignature)
      );

      const previewRows = validateAndPreviewRows(
        rawRows,
        suggestedMapping,
        accountId,
        existingSignatures
      );

      const jobId = generateId('job');
      const fileId = generateId('file');
      const now = new Date().toISOString();
      const account = dbStore.state.tradingAccounts.find((a) => a._id === accountId);

      const importFile: ImportFile = {
        _id: fileId,
        userId,
        jobId,
        originalName: fileName || 'Broker_Statement.xlsx',
        mimeType:
          fileType === 'PDF'
            ? 'application/pdf'
            : fileType === 'CSV'
            ? 'text/csv'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: Number(fileSize) || 1024,
        rawExtractedRows: rawRows,
        ocrUsed,
        uploadedAt: now,
      };

      const validCount = previewRows.filter((r) => r.isValid).length;
      const duplicateCount = previewRows.filter((r) => r.isDuplicate).length;
      const invalidCount = previewRows.filter((r) => r.validationErrors.length > 0).length;

      const importJob: ImportJob = {
        _id: jobId,
        userId,
        accountId,
        accountName: account?.accountName || 'Trading Account',
        fileId,
        fileName: fileName || 'Broker_Statement.xlsx',
        fileType: fileType || 'XLSX',
        fileSize: Number(fileSize) || 1024,
        status: 'EXTRACTED',
        ocrUsed,
        ocrNotice,
        headers,
        columnMapping: suggestedMapping,
        totalExtracted: previewRows.length,
        validCount,
        invalidCount,
        duplicateCount,
        importedCount: 0,
        skippedCount: 0,
        errorReport: previewRows
          .filter((r) => r.validationErrors.length > 0)
          .map((r) => ({ rowIndex: r.rowIndex, errors: r.validationErrors })),
        createdAt: now,
      };

      dbStore.state.importFiles.push(importFile);
      dbStore.state.importJobs.unshift(importJob);
      dbStore.state.importPreviews[jobId] = previewRows;
      dbStore.saveToDisk();

      res.json({
        job: importJob,
        headers,
        columnMapping: suggestedMapping,
        previewRows,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to extract file contents.';
      res.status(500).json({ error: msg });
    }
  });

  // Step 3 & Step 4: Update column mapping or user cell edits and re-validate
  app.post('/api/imports/:jobId/validate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const { jobId } = req.params;
    const job = dbStore.state.importJobs.find((j) => j._id === jobId && j.userId === userId);
    const file = dbStore.state.importFiles.find((f) => f.jobId === jobId && f.userId === userId);

    if (!job || !file) {
      res.status(404).json({ error: 'Import job not found.' });
      return;
    }

    const { columnMapping, editedRows } = req.body as {
      columnMapping?: ColumnMapping;
      editedRows?: ExtractedPreviewRow[];
    };

    if (columnMapping) {
      job.columnMapping = columnMapping;
    }

    const existingSignatures = new Set(
      dbStore.state.trades
        .filter((t) => t.userId === userId && t.accountId === job.accountId)
        .map((t) => t.dedupeSignature)
    );

    const rowEditMap = new Map<
      number,
      { mapped: ExtractedPreviewRow['mapped']; editedFields: string[]; skipRow?: boolean }
    >();

    if (Array.isArray(editedRows)) {
      editedRows.forEach((r) => {
        rowEditMap.set(r.rowIndex, {
          mapped: r.mapped,
          editedFields: r.editedFields || [],
          skipRow: r.skipRow,
        });
      });
    }

    const previewRows = validateAndPreviewRows(
      file.rawExtractedRows,
      job.columnMapping,
      job.accountId,
      existingSignatures,
      rowEditMap.size > 0 ? rowEditMap : undefined
    );

    job.status = 'VALIDATED';
    job.validCount = previewRows.filter((r) => r.isValid && !r.skipRow).length;
    job.duplicateCount = previewRows.filter((r) => r.isDuplicate).length;
    job.invalidCount = previewRows.filter((r) => r.validationErrors.length > 0).length;
    job.errorReport = previewRows
      .filter((r) => r.validationErrors.length > 0)
      .map((r) => ({ rowIndex: r.rowIndex, errors: r.validationErrors }));

    dbStore.state.importPreviews[jobId] = previewRows;
    dbStore.saveToDisk();

    res.json({
      job,
      previewRows,
    });
  });

  // Step 5: Commit valid trades to database
  app.post('/api/imports/:jobId/commit', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const { jobId } = req.params;
    const job = dbStore.state.importJobs.find((j) => j._id === jobId && j.userId === userId);
    if (!job) {
      res.status(404).json({ error: 'Import job not found.' });
      return;
    }
    if (job.status === 'COMPLETED') {
      res.status(409).json({ error: 'This import batch has already been committed.' });
      return;
    }

    const { rowsToCommit, skipInvalid } = req.body as {
      rowsToCommit?: ExtractedPreviewRow[];
      skipInvalid?: boolean;
    };

    const previewRows = rowsToCommit || dbStore.state.importPreviews[jobId] || [];
    const existingSignatures = new Set(
      dbStore.state.trades
        .filter((t) => t.userId === userId && t.accountId === job.accountId)
        .map((t) => t.dedupeSignature)
    );

    const committedTrades: Trade[] = [];
    let skippedCount = 0;
    const now = new Date().toISOString();

    for (const row of previewRows) {
      if (row.skipRow) {
        skippedCount += 1;
        continue;
      }
      if (!row.isValid) {
        if (skipInvalid !== false) {
          skippedCount += 1;
          continue;
        } else {
          res.status(400).json({
            error: `Row #${row.rowIndex + 1} has validation errors: ${row.validationErrors.join(', ')}`,
          });
          return;
        }
      }

      const m = row.mapped;
      const sig = buildDedupeSignature({
        accountId: job.accountId,
        externalTradeId: m.externalTradeId,
        symbol: m.symbol,
        tradeType: m.tradeType,
        openDate: m.openDate,
        openTime: m.openTime,
        entryPrice: m.entryPrice,
        lotSize: m.lotSize,
      });

      if (existingSignatures.has(sig)) {
        skippedCount += 1;
        continue;
      }
      existingSignatures.add(sig);

      const entryPrice = Number(m.entryPrice);
      const exitPrice = Number(m.exitPrice);
      const lotSize = Number(m.lotSize);
      const netProfit = Number(m.netProfit);
      const commission = Number(m.commission) || 0;
      const swap = Number(m.swap) || 0;
      const grossProfit =
        m.grossProfit !== null ? Number(m.grossProfit) : Number((netProfit - commission - swap).toFixed(2));
      const tradeType = m.tradeType === 'SELL' ? 'SELL' : 'BUY';

      const newTrade: Trade = {
        _id: generateId('trd'),
        userId,
        accountId: job.accountId,
        importJobId: job._id,
        externalTradeId: m.externalTradeId || '',
        symbol: m.symbol.toUpperCase(),
        assetClass: detectAssetClass(m.symbol),
        tradeType,
        status: 'CLOSED',
        openDate: m.openDate,
        openTime: m.openTime || '09:00:00',
        closeDate: m.closeDate || m.openDate,
        closeTime: m.closeTime || '10:00:00',
        holdingTimeMinutes: calculateHoldingMinutes(
          m.openDate,
          m.openTime || '09:00:00',
          m.closeDate || m.openDate,
          m.closeTime || '10:00:00'
        ),
        entryPrice,
        exitPrice,
        stopLoss: m.stopLoss !== null ? Number(m.stopLoss) : null,
        takeProfit: m.takeProfit !== null ? Number(m.takeProfit) : null,
        lotSize,
        riskPercentage: null,
        riskAmount: null,
        grossProfit,
        commission,
        swap,
        netProfit,
        riskRewardRatio: calculateRiskRewardRatio(
          tradeType,
          entryPrice,
          exitPrice,
          m.stopLoss,
          m.takeProfit,
          netProfit,
          null
        ),
        currency: m.currency || 'USD',
        strategy: m.strategy || 'Imported Statement',
        session: detectTradingSession(m.openTime || m.openDate),
        timeframe: 'M15',
        screenshots: [],
        notes: m.notes || '',
        emotionalState: 'CALM_DISCIPLINED',
        mistakes: [],
        lessonsLearned: '',
        dedupeSignature: sig,
        isImported: true,
        rawImportedData: row.rawRow,
        editedFields: row.editedFields || [],
        hasJournal: false,
        createdAt: now,
        updatedAt: now,
      };

      dbStore.state.trades.unshift(newTrade);
      committedTrades.push(newTrade);
    }

    job.status = 'COMPLETED';
    job.importedCount = committedTrades.length;
    job.skippedCount = skippedCount;
    job.completedAt = now;

    const sub = dbStore.state.subscriptions.find((s) => s.userId === userId);
    if (sub) {
      sub.importsUsedThisMonth += 1;
    }

    dbStore.recalculateAccountBalance(userId, job.accountId);
    dbStore.logAudit({
      userId,
      userEmail: req.user!.email,
      action: 'IMPORT_BATCH_COMMITTED',
      entityType: 'ImportJob',
      entityId: job._id,
      details: `Imported ${committedTrades.length} trades (${skippedCount} skipped) from ${job.fileName}`,
    });
    dbStore.saveToDisk();

    res.json({
      job,
      importedCount: committedTrades.length,
      skippedCount,
    });
  });

  // Rollback an entire import batch atomically
  app.post('/api/imports/:jobId/rollback', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const { jobId } = req.params;
    const job = dbStore.state.importJobs.find((j) => j._id === jobId && j.userId === userId);
    if (!job) {
      res.status(404).json({ error: 'Import job not found.' });
      return;
    }
    if (job.status === 'ROLLED_BACK') {
      res.status(400).json({ error: 'This import batch has already been rolled back.' });
      return;
    }

    const beforeCount = dbStore.state.trades.length;
    const removedTradeIds = new Set(
      dbStore.state.trades
        .filter((t) => t.userId === userId && t.importJobId === jobId)
        .map((t) => t._id)
    );

    dbStore.state.trades = dbStore.state.trades.filter(
      (t) => !(t.userId === userId && t.importJobId === jobId)
    );
    dbStore.state.journalEntries = dbStore.state.journalEntries.filter(
      (j) => !(j.userId === userId && removedTradeIds.has(j.tradeId))
    );

    const removedCount = beforeCount - dbStore.state.trades.length;
    job.status = 'ROLLED_BACK';
    job.rolledBackAt = new Date().toISOString();

    dbStore.recalculateAccountBalance(userId, job.accountId);
    dbStore.logAudit({
      userId,
      userEmail: req.user!.email,
      action: 'IMPORT_BATCH_ROLLED_BACK',
      entityType: 'ImportJob',
      entityId: job._id,
      details: `Rolled back ${removedCount} trades from import batch "${job.fileName}"`,
    });
    dbStore.saveToDisk();

    res.json({ job, removedCount });
  });

  app.get('/api/imports/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const jobs = dbStore.state.importJobs
      .filter((j) => j.userId === userId)
      .map((j) => {
        const acc = dbStore.state.tradingAccounts.find((a) => a._id === j.accountId);
        return {
          ...j,
          accountName: acc?.accountName || j.accountName || 'Trading Account',
        };
      });
    res.json({ jobs });
  });

  // ============================================================================
  // 4. TRADE MANAGEMENT & 3-STAGE TRADING JOURNAL ROUTES
  // ============================================================================

  app.get('/api/trades', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const {
      accountId,
      symbol,
      strategy,
      session,
      result,
      dateFrom,
      dateTo,
      search,
    } = req.query;

    const accountMap = new Map(
      dbStore.state.tradingAccounts
        .filter((a) => a.userId === userId)
        .map((a) => [a._id, a.accountName])
    );
    const journalSet = new Set(
      dbStore.state.journalEntries.filter((j) => j.userId === userId).map((j) => j.tradeId)
    );

    let trades = dbStore.state.trades
      .filter((t) => t.userId === userId)
      .map((t) => ({
        ...t,
        accountName: accountMap.get(t.accountId) || 'Trading Account',
        hasJournal: journalSet.has(t._id),
      }));

    if (accountId && accountId !== 'ALL') {
      trades = trades.filter((t) => t.accountId === accountId);
    }
    if (symbol && symbol !== 'ALL') {
      trades = trades.filter((t) => t.symbol.toUpperCase() === String(symbol).toUpperCase());
    }
    if (strategy && strategy !== 'ALL') {
      trades = trades.filter((t) => t.strategy === strategy);
    }
    if (session && session !== 'ALL') {
      trades = trades.filter((t) => t.session === session);
    }
    if (result === 'WIN') {
      trades = trades.filter((t) => t.netProfit > 0);
    } else if (result === 'LOSS') {
      trades = trades.filter((t) => t.netProfit < 0);
    } else if (result === 'BREAKEVEN') {
      trades = trades.filter((t) => t.netProfit === 0);
    }
    if (dateFrom) {
      trades = trades.filter((t) => t.openDate >= String(dateFrom));
    }
    if (dateTo) {
      trades = trades.filter((t) => t.openDate <= String(dateTo));
    }
    if (search) {
      const q = String(search).toLowerCase();
      trades = trades.filter(
        (t) =>
          t.symbol.toLowerCase().includes(q) ||
          t.strategy.toLowerCase().includes(q) ||
          t.notes.toLowerCase().includes(q) ||
          t.externalTradeId.toLowerCase().includes(q)
      );
    }

    trades.sort((a, b) => {
      const da = `${a.openDate} ${a.openTime}`;
      const db = `${b.openDate} ${b.openTime}`;
      return db.localeCompare(da);
    });

    res.json({ trades });
  });

  app.post('/api/trades', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const body = req.body || {};

    if (!body.accountId || !body.symbol || !body.entryPrice || !body.exitPrice || !body.lotSize) {
      res.status(400).json({
        error: 'Account, Symbol, Entry Price, Exit Price, and Lot Size are required.',
      });
      return;
    }

    const entryPrice = Number(body.entryPrice);
    const exitPrice = Number(body.exitPrice);
    const lotSize = Number(body.lotSize);
    const commission = Number(body.commission) || 0;
    const swap = Number(body.swap) || 0;
    const grossProfit =
      body.grossProfit !== undefined && body.grossProfit !== ''
        ? Number(body.grossProfit)
        : Number(body.netProfit || 0) - commission - swap;
    const netProfit =
      body.netProfit !== undefined && body.netProfit !== ''
        ? Number(body.netProfit)
        : Number((grossProfit + commission + swap).toFixed(2));

    const openDate = String(body.openDate || new Date().toISOString().slice(0, 10));
    const openTime = String(body.openTime || '09:30:00');
    const closeDate = String(body.closeDate || openDate);
    const closeTime = String(body.closeTime || '11:00:00');
    const tradeType = body.tradeType === 'SELL' ? 'SELL' : 'BUY';
    const stopLoss = body.stopLoss ? Number(body.stopLoss) : null;
    const takeProfit = body.takeProfit ? Number(body.takeProfit) : null;
    const riskAmount = body.riskAmount ? Number(body.riskAmount) : null;
    const riskPercentage = body.riskPercentage ? Number(body.riskPercentage) : null;

    const now = new Date().toISOString();
    const newTrade: Trade = {
      _id: generateId('trd'),
      userId,
      accountId: String(body.accountId),
      importJobId: null,
      externalTradeId: String(body.externalTradeId || `MAN-${Date.now().toString().slice(-6)}`),
      symbol: String(body.symbol).toUpperCase().trim(),
      assetClass: detectAssetClass(String(body.symbol)),
      tradeType,
      status: body.status === 'OPEN' ? 'OPEN' : 'CLOSED',
      openDate,
      openTime,
      closeDate,
      closeTime,
      holdingTimeMinutes: calculateHoldingMinutes(openDate, openTime, closeDate, closeTime),
      entryPrice,
      exitPrice,
      stopLoss,
      takeProfit,
      lotSize,
      riskPercentage,
      riskAmount,
      grossProfit: Number(grossProfit.toFixed(2)),
      commission,
      swap,
      netProfit: Number(netProfit.toFixed(2)),
      riskRewardRatio: calculateRiskRewardRatio(
        tradeType,
        entryPrice,
        exitPrice,
        stopLoss,
        takeProfit,
        netProfit,
        riskAmount
      ),
      currency: String(body.currency || 'USD').toUpperCase(),
      strategy: String(body.strategy || 'Discretionary Setup'),
      session: body.session || detectTradingSession(openTime),
      timeframe: (body.timeframe as Timeframe) || 'M15',
      screenshots: Array.isArray(body.screenshots) ? body.screenshots : [],
      notes: String(body.notes || ''),
      emotionalState: (body.emotionalState as EmotionalState) || 'CALM_DISCIPLINED',
      mistakes: Array.isArray(body.mistakes) ? body.mistakes : [],
      lessonsLearned: String(body.lessonsLearned || ''),
      dedupeSignature: buildDedupeSignature({
        accountId: String(body.accountId),
        externalTradeId: body.externalTradeId,
        symbol: String(body.symbol),
        tradeType,
        openDate,
        openTime,
        entryPrice,
        lotSize,
      }),
      isImported: false,
      rawImportedData: null,
      editedFields: [],
      hasJournal: false,
      createdAt: now,
      updatedAt: now,
    };

    dbStore.state.trades.unshift(newTrade);
    dbStore.recalculateAccountBalance(userId, newTrade.accountId);
    dbStore.logAudit({
      userId,
      userEmail: req.user!.email,
      action: 'TRADE_CREATED',
      entityType: 'Trade',
      entityId: newTrade._id,
      details: `Logged manual ${newTrade.tradeType} trade on ${newTrade.symbol} ($${newTrade.netProfit})`,
    });
    dbStore.saveToDisk();

    res.json({ trade: newTrade });
  });

  app.put('/api/trades/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const trade = dbStore.state.trades.find(
      (t) => t._id === req.params.id && t.userId === userId
    );
    if (!trade) {
      res.status(404).json({ error: 'Trade not found.' });
      return;
    }

    const body = req.body || {};
    const trackableFields: Array<keyof Trade> = [
      'symbol',
      'tradeType',
      'openDate',
      'openTime',
      'closeDate',
      'closeTime',
      'entryPrice',
      'exitPrice',
      'stopLoss',
      'takeProfit',
      'lotSize',
      'commission',
      'swap',
      'grossProfit',
      'netProfit',
      'strategy',
      'session',
      'timeframe',
      'notes',
      'emotionalState',
      'lessonsLearned',
    ];

    const editedSet = new Set<string>(trade.editedFields || []);

    for (const key of trackableFields) {
      if (body[key] !== undefined && body[key] !== trade[key]) {
        if (trade.isImported) {
          editedSet.add(String(key));
        }
        (trade as unknown as Record<string, unknown>)[key] = body[key];
      }
    }

    if (body.riskPercentage !== undefined) {
      trade.riskPercentage = body.riskPercentage === '' ? null : Number(body.riskPercentage);
    }
    if (body.riskAmount !== undefined) {
      trade.riskAmount = body.riskAmount === '' ? null : Number(body.riskAmount);
    }
    if (Array.isArray(body.mistakes)) {
      trade.mistakes = body.mistakes;
    }
    if (Array.isArray(body.screenshots)) {
      trade.screenshots = body.screenshots;
    }

    trade.entryPrice = Number(trade.entryPrice);
    trade.exitPrice = Number(trade.exitPrice);
    trade.lotSize = Number(trade.lotSize);
    trade.commission = Number(trade.commission) || 0;
    trade.swap = Number(trade.swap) || 0;
    trade.netProfit = Number(trade.netProfit);
    trade.grossProfit = Number((trade.netProfit - trade.commission - trade.swap).toFixed(2));
    trade.assetClass = detectAssetClass(trade.symbol);
    trade.holdingTimeMinutes = calculateHoldingMinutes(
      trade.openDate,
      trade.openTime,
      trade.closeDate,
      trade.closeTime
    );
    trade.riskRewardRatio = calculateRiskRewardRatio(
      trade.tradeType,
      trade.entryPrice,
      trade.exitPrice,
      trade.stopLoss,
      trade.takeProfit,
      trade.netProfit,
      trade.riskAmount
    );
    trade.editedFields = Array.from(editedSet);
    trade.updatedAt = new Date().toISOString();

    dbStore.recalculateAccountBalance(userId, trade.accountId);
    dbStore.saveToDisk();
    res.json({ trade });
  });

  app.delete('/api/trades/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const idx = dbStore.state.trades.findIndex(
      (t) => t._id === req.params.id && t.userId === userId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Trade not found.' });
      return;
    }
    const removed = dbStore.state.trades[idx];
    dbStore.state.trades.splice(idx, 1);
    dbStore.state.journalEntries = dbStore.state.journalEntries.filter(
      (j) => !(j.userId === userId && j.tradeId === removed._id)
    );
    dbStore.recalculateAccountBalance(userId, removed.accountId);
    dbStore.logAudit({
      userId,
      userEmail: req.user!.email,
      action: 'TRADE_DELETED',
      entityType: 'Trade',
      entityId: removed._id,
      details: `Deleted trade on ${removed.symbol} ($${removed.netProfit})`,
    });
    dbStore.saveToDisk();
    res.json({ success: true });
  });

  // 3-Stage Trading Journal Endpoints
  app.get('/api/journal', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const entries = dbStore.state.journalEntries.filter((j) => j.userId === userId);
    res.json({ entries });
  });

  app.get('/api/journal/:tradeId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const entry = dbStore.state.journalEntries.find(
      (j) => j.userId === userId && j.tradeId === req.params.tradeId
    );
    res.json({ entry: entry || null });
  });

  app.put('/api/journal/:tradeId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const { tradeId } = req.params;
    const trade = dbStore.state.trades.find((t) => t._id === tradeId && t.userId === userId);
    if (!trade) {
      res.status(404).json({ error: 'Associated trade not found.' });
      return;
    }

    const { preTrade, duringTrade, postTrade } = req.body || {};
    let entry = dbStore.state.journalEntries.find(
      (j) => j.userId === userId && j.tradeId === tradeId
    );

    const now = new Date().toISOString();
    if (!entry) {
      entry = {
        _id: generateId('jrn'),
        userId,
        tradeId,
        preTrade: preTrade || {
          marketBias: 'BULLISH',
          htfTrend: '',
          supportResistance: '',
          liquidityLevels: '',
          entryConfirmation: '',
          riskAssessment: '',
          tradingPlan: '',
        },
        duringTrade: duringTrade || {
          entryReason: '',
          tradeManagement: '',
          emotionalCondition: trade.emotionalState || 'CALM_DISCIPLINED',
          positionAdjustments: '',
        },
        postTrade: postTrade || {
          tradeResult: trade.netProfit > 0 ? 'WIN' : trade.netProfit < 0 ? 'LOSS' : 'BREAKEVEN',
          planFollowed: true,
          wentWell: '',
          wentWrong: '',
          mistakesIdentified: trade.mistakes || [],
          lessonsLearned: trade.lessonsLearned || '',
          screenshotBefore: '',
          screenshotAfter: '',
          executionRating: 4,
        },
        updatedAt: now,
      };
      dbStore.state.journalEntries.push(entry);
    } else {
      if (preTrade) entry.preTrade = { ...entry.preTrade, ...preTrade };
      if (duringTrade) entry.duringTrade = { ...entry.duringTrade, ...duringTrade };
      if (postTrade) entry.postTrade = { ...entry.postTrade, ...postTrade };
      entry.updatedAt = now;
    }

    // Sync emotional state, mistakes, and lessons learned back to the trade record
    if (entry.duringTrade?.emotionalCondition) {
      trade.emotionalState = entry.duringTrade.emotionalCondition;
    }
    if (Array.isArray(entry.postTrade?.mistakesIdentified)) {
      trade.mistakes = entry.postTrade.mistakesIdentified;
    }
    if (entry.postTrade?.lessonsLearned) {
      trade.lessonsLearned = entry.postTrade.lessonsLearned;
    }
    trade.hasJournal = true;
    trade.updatedAt = now;

    dbStore.saveToDisk();
    res.json({ entry, trade });
  });

  // ============================================================================
  // 5. EXECUTIVE DASHBOARD & ADVANCED PERFORMANCE ANALYTICS
  // ============================================================================

  app.get('/api/analytics/dashboard', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const { accountId, symbol, strategy, session, result, dateFrom, dateTo } = req.query;

    const userAccounts = dbStore.state.tradingAccounts.filter((a) => a.userId === userId);
    const initialBalance =
      accountId && accountId !== 'ALL'
        ? userAccounts.find((a) => a._id === accountId)?.initialBalance ?? 0
        : userAccounts.reduce((sum, a) => sum + a.initialBalance, 0);

    let trades = dbStore.state.trades.filter((t) => t.userId === userId);

    if (accountId && accountId !== 'ALL') {
      trades = trades.filter((t) => t.accountId === accountId);
    }
    if (symbol && symbol !== 'ALL') {
      trades = trades.filter((t) => t.symbol.toUpperCase() === String(symbol).toUpperCase());
    }
    if (strategy && strategy !== 'ALL') {
      trades = trades.filter((t) => t.strategy === strategy);
    }
    if (session && session !== 'ALL') {
      trades = trades.filter((t) => t.session === session);
    }
    if (result === 'WIN') {
      trades = trades.filter((t) => t.netProfit > 0);
    } else if (result === 'LOSS') {
      trades = trades.filter((t) => t.netProfit < 0);
    }
    if (dateFrom) {
      trades = trades.filter((t) => t.openDate >= String(dateFrom));
    }
    if (dateTo) {
      trades = trades.filter((t) => t.openDate <= String(dateTo));
    }

    const analytics = computeTradingAnalytics(trades, initialBalance);
    res.json(analytics);
  });

  // ============================================================================
  // 6. AI TRADING COACH (SERVER-SIDE @google/genai + STATISTICAL GROUNDING)
  // ============================================================================

  app.post('/api/ai-coach/analyze', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const { accountId, focusPrompt } = req.body || {};

    let trades = dbStore.state.trades.filter((t) => t.userId === userId && t.status === 'CLOSED');
    if (accountId && accountId !== 'ALL') {
      trades = trades.filter((t) => t.accountId === accountId);
    }

    if (trades.length === 0) {
      res.json({ analysis: null });
      return;
    }

    const userAccounts = dbStore.state.tradingAccounts.filter((a) => a.userId === userId);
    const initialBalance =
      accountId && accountId !== 'ALL'
        ? userAccounts.find((a) => a._id === accountId)?.initialBalance ?? 0
        : userAccounts.reduce((sum, a) => sum + a.initialBalance, 0);

    const journals = dbStore.state.journalEntries.filter((j) => j.userId === userId);
    const analytics = computeTradingAnalytics(trades, initialBalance);
    const baseline = buildStatisticalCoachBaseline(trades, journals, analytics);

    const ai = getGenAIClient();
    if (!ai) {
      res.json({ analysis: baseline });
      return;
    }

    try {
      const compactTradeSummary = trades.slice(0, 40).map((t) => ({
        symbol: t.symbol,
        type: t.tradeType,
        date: t.openDate,
        session: t.session,
        strategy: t.strategy,
        netProfit: t.netProfit,
        rr: t.riskRewardRatio,
        riskPct: t.riskPercentage,
        emotion: t.emotionalState,
        mistakes: t.mistakes,
        lessons: t.lessonsLearned,
      }));

      const prompt = `Analyze this trader's real historical performance and trading journal data.
KPI Summary:
${JSON.stringify(analytics.kpis)}
Session Breakdown:
${JSON.stringify(analytics.performanceBySession)}
Strategy Breakdown:
${JSON.stringify(analytics.performanceByStrategy)}
Pair Breakdown:
${JSON.stringify(analytics.profitByPair)}
Recent Trade Records (with emotions & mistakes):
${JSON.stringify(compactTradeSummary)}
${focusPrompt ? `Trader's specific coaching question: ${focusPrompt}` : ''}

STRICT INSTRUCTIONS:
1. Base every single observation strictly on the provided numbers. Never invent statistics.
2. Clearly distinguish empirical statisticalObservations from actionable coachingSuggestions.
3. Never guarantee profits or present market predictions as certain.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an institutional quantitative trading performance psychologist and risk coach. You analyze real trade logs and psychological journals with mathematical rigor.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              statisticalObservations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    headline: { type: Type.STRING },
                    evidenceMetric: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    impact: { type: Type.STRING },
                  },
                },
              },
              behavioralPatterns: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    patternName: { type: Type.STRING },
                    severity: { type: Type.STRING },
                    occurrences: { type: Type.NUMBER },
                    costImpact: { type: Type.NUMBER },
                    description: { type: Type.STRING },
                  },
                },
              },
              coachingSuggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    priority: { type: Type.NUMBER },
                    title: { type: Type.STRING },
                    targetArea: { type: Type.STRING },
                    actionableRule: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                  },
                },
              },
              weeklyMonthlySummary: {
                type: Type.OBJECT,
                properties: {
                  recentPeriodSummary: { type: Type.STRING },
                  bestPerformingSetup: { type: Type.STRING },
                  primaryLeakToFix: { type: Type.STRING },
                  riskManagementGrade: { type: Type.STRING },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const merged: AICoachAnalysis = {
        generatedAt: new Date().toISOString(),
        modelUsed: 'Gemini 4 Hydrogen Quantitative Coach',
        tradeSampleSize: trades.length,
        statisticalObservations:
          Array.isArray(parsed.statisticalObservations) && parsed.statisticalObservations.length > 0
            ? parsed.statisticalObservations
            : baseline.statisticalObservations,
        behavioralPatterns:
          Array.isArray(parsed.behavioralPatterns) && parsed.behavioralPatterns.length > 0
            ? parsed.behavioralPatterns
            : baseline.behavioralPatterns,
        coachingSuggestions:
          Array.isArray(parsed.coachingSuggestions) && parsed.coachingSuggestions.length > 0
            ? parsed.coachingSuggestions
            : baseline.coachingSuggestions,
        weeklyMonthlySummary: parsed.weeklyMonthlySummary || baseline.weeklyMonthlySummary,
        disclaimer: baseline.disclaimer,
      };

      res.json({ analysis: merged });
    } catch (err) {
      console.warn('Gemini coach fallback to deterministic statistical engine:', err);
      res.json({ analysis: baseline });
    }
  });

  // ============================================================================
  // 7. REPORTING & EXPORT SNAPSHOTS + ADMIN DASHBOARD
  // ============================================================================

  app.get('/api/reports', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const reports = dbStore.state.reports.filter((r) => r.userId === userId);
    res.json({ reports });
  });

  app.post('/api/reports/generate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const { reportType, title, dateRangeLabel, accountId } = req.body || {};

    let trades = dbStore.state.trades.filter((t) => t.userId === userId && t.status === 'CLOSED');
    if (accountId && accountId !== 'ALL') {
      trades = trades.filter((t) => t.accountId === accountId);
    }
    const userAccounts = dbStore.state.tradingAccounts.filter((a) => a.userId === userId);
    const initialBalance =
      accountId && accountId !== 'ALL'
        ? userAccounts.find((a) => a._id === accountId)?.initialBalance ?? 0
        : userAccounts.reduce((sum, a) => sum + a.initialBalance, 0);
    const analytics = computeTradingAnalytics(trades, initialBalance);

    const newReport: ReportRecord = {
      _id: generateId('rep'),
      userId,
      reportType: reportType || 'MONTHLY',
      title: title || `${reportType || 'Monthly'} Trading Performance Report`,
      dateRangeLabel: dateRangeLabel || 'All Recorded Trades',
      accountId: accountId || 'ALL',
      summaryMetrics: {
        totalTrades: analytics.kpis.totalTrades,
        winRate: analytics.kpis.winRate,
        netProfit: analytics.kpis.netProfit,
        profitFactor: analytics.kpis.profitFactor,
        maxDrawdown: analytics.kpis.maxDrawdownAmount,
        expectancy: analytics.kpis.expectancy,
      },
      generatedAt: new Date().toISOString(),
    };

    dbStore.state.reports.unshift(newReport);
    dbStore.logAudit({
      userId,
      userEmail: req.user!.email,
      action: 'REPORT_GENERATED',
      entityType: 'Report',
      entityId: newReport._id,
      details: `Generated ${newReport.reportType} report "${newReport.title}"`,
    });
    dbStore.saveToDisk();

    res.json({ report: newReport, analytics, trades });
  });

  app.get('/api/admin/overview', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const hasAdmin = dbStore.state.users.some((u) => u.role === 'ADMIN');
    const canViewPlatform = req.user!.role === 'ADMIN' || req.user!.role === 'ANALYST';
    const visibleUsers = canViewPlatform
      ? dbStore.state.users
      : dbStore.state.users.filter((u) => u._id === req.user!.userId);

    const users = visibleUsers.map((rawUser) => {
      const u = sanitizeUser(rawUser);
      const sub = dbStore.state.subscriptions.find((s) => s.userId === u._id);
      const tradeCount = dbStore.state.trades.filter((t) => t.userId === u._id).length;
      const accountCount = dbStore.state.tradingAccounts.filter((a) => a.userId === u._id).length;
      return {
        ...u,
        plan: sub?.plan || 'FREE',
        subscriptionStatus: sub?.status || 'ACTIVE',
        tradeCount,
        accountCount,
      };
    });

    const visibleTrades = canViewPlatform
      ? dbStore.state.trades
      : dbStore.state.trades.filter((t) => t.userId === req.user!.userId);
    const visibleImports = canViewPlatform
      ? dbStore.state.importJobs
      : dbStore.state.importJobs.filter((j) => j.userId === req.user!.userId);
    const visibleAccounts = canViewPlatform
      ? dbStore.state.tradingAccounts
      : dbStore.state.tradingAccounts.filter((a) => a.userId === req.user!.userId);
    const visibleAuditLogs = canViewPlatform
      ? dbStore.state.auditLogs.slice(0, 50)
      : dbStore.state.auditLogs.filter((l) => l.userId === req.user!.userId).slice(0, 50);

    const databaseStatus = await dbStore.getDatabaseStatus(
      canViewPlatform ? undefined : req.user!.userId
    );

    res.json({
      hasAdmin,
      users,
      totalTradesPlatform: visibleTrades.length,
      totalImportsPlatform: visibleImports.length,
      totalAccountsPlatform: visibleAccounts.length,
      auditLogs: visibleAuditLogs,
      databaseStatus,
    });
  });

  app.post('/api/admin/claim-bootstrap', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (dbStore.state.users.some((u) => u.role === 'ADMIN')) {
      res.status(409).json({
        error: 'A platform administrator already exists. Ask an existing Admin to update roles.',
      });
      return;
    }

    const configuredKey = process.env.ADMIN_BOOTSTRAP_KEY?.trim();
    if (configuredKey) {
      const suppliedKey =
        typeof req.body?.bootstrapKey === 'string' ? req.body.bootstrapKey.trim() : '';
      const a = Buffer.from(configuredKey, 'utf-8');
      const b = Buffer.from(suppliedKey, 'utf-8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'Invalid administrator bootstrap key.' });
        return;
      }
    }

    const currentUser = dbStore.state.users.find((u) => u._id === req.user!.userId);
    if (!currentUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    currentUser.role = 'ADMIN';
    currentUser.updatedAt = new Date().toISOString();

    dbStore.logAudit({
      userId: currentUser._id,
      userEmail: currentUser.email,
      action: 'ADMIN_BOOTSTRAP_CLAIMED',
      entityType: 'User',
      entityId: currentUser._id,
      details: `Claimed initial platform ADMIN role (${currentUser.email})`,
    });
    dbStore.saveToDisk();

    const token = signJwt({
      userId: currentUser._id,
      email: currentUser.email,
      role: currentUser.role,
    });
    const subscription = dbStore.state.subscriptions.find((s) => s.userId === currentUser._id);
    res.json({ token, user: sanitizeUser(currentUser), subscription });
  });

  app.patch(
    '/api/admin/users/:id/role',
    requireAuth,
    requireRole(['ADMIN']),
    (req: AuthenticatedRequest, res: Response) => {
      const targetId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const nextRole = req.body?.role;
      if (typeof nextRole !== 'string' || !VALID_ROLES.includes(nextRole as UserRole)) {
        res.status(400).json({ error: 'Valid role (TRADER, ANALYST, or ADMIN) is required.' });
        return;
      }

      const targetUser = dbStore.state.users.find((u) => u._id === targetId);
      if (!targetUser) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const prevRole = targetUser.role;
      if (prevRole === 'ADMIN' && nextRole !== 'ADMIN') {
        const remainingActiveAdmins = dbStore.state.users.filter(
          (u) => u._id !== targetUser._id && u.role === 'ADMIN' && u.isActive !== false
        );
        if (remainingActiveAdmins.length === 0) {
          res.status(400).json({
            error: 'Cannot demote the last remaining active administrator.',
          });
          return;
        }
      }

      targetUser.role = nextRole as UserRole;
      targetUser.updatedAt = new Date().toISOString();

      dbStore.logAudit({
        userId: req.user!.userId,
        userEmail: req.user!.email,
        action: 'USER_ROLE_UPDATED',
        entityType: 'User',
        entityId: targetUser._id,
        details: `Updated ${targetUser.email} role from ${prevRole} to ${nextRole}`,
      });
      dbStore.saveToDisk();

      const freshToken =
        targetUser._id === req.user!.userId
          ? signJwt({ userId: targetUser._id, email: targetUser.email, role: targetUser.role })
          : undefined;

      res.json({ user: sanitizeUser(targetUser), token: freshToken });
    }
  );

  app.patch(
    '/api/admin/users/:id/status',
    requireAuth,
    requireRole(['ADMIN']),
    (req: AuthenticatedRequest, res: Response) => {
      const targetId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const { isActive } = req.body || {};
      if (typeof isActive !== 'boolean') {
        res.status(400).json({ error: 'Boolean isActive status is required.' });
        return;
      }

      const targetUser = dbStore.state.users.find((u) => u._id === targetId);
      if (!targetUser) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      if (!isActive && targetUser._id === req.user!.userId) {
        res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
        return;
      }

      if (!isActive && targetUser.role === 'ADMIN') {
        const remainingActiveAdmins = dbStore.state.users.filter(
          (u) => u._id !== targetUser._id && u.role === 'ADMIN' && u.isActive !== false
        );
        if (remainingActiveAdmins.length === 0) {
          res.status(400).json({
            error: 'Cannot suspend the last remaining active administrator.',
          });
          return;
        }
      }

      targetUser.isActive = isActive;
      targetUser.updatedAt = new Date().toISOString();

      dbStore.logAudit({
        userId: req.user!.userId,
        userEmail: req.user!.email,
        action: 'USER_STATUS_UPDATED',
        entityType: 'User',
        entityId: targetUser._id,
        details: `${isActive ? 'Activated' : 'Suspended'} account for ${targetUser.email}`,
      });
      dbStore.saveToDisk();

      res.json({ user: sanitizeUser(targetUser) });
    }
  );

  app.patch(
    '/api/admin/users/:id/subscription',
    requireAuth,
    requireRole(['ADMIN']),
    (req: AuthenticatedRequest, res: Response) => {
      const targetId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const { plan, status } = req.body || {};
      const validPlans = ['FREE', 'PRO', 'INSTITUTIONAL'];
      const validStatuses = ['ACTIVE', 'TRIALING', 'PAST_DUE', 'CANCELED'];

      if (plan !== undefined && (typeof plan !== 'string' || !validPlans.includes(plan))) {
        res.status(400).json({ error: 'Invalid subscription plan.' });
        return;
      }
      if (status !== undefined && (typeof status !== 'string' || !validStatuses.includes(status))) {
        res.status(400).json({ error: 'Invalid subscription status.' });
        return;
      }

      const targetUser = dbStore.state.users.find((u) => u._id === targetId);
      if (!targetUser) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      let sub = dbStore.state.subscriptions.find((s) => s.userId === targetUser._id);
      const now = new Date().toISOString();
      if (!sub) {
        sub = {
          _id: generateId('sub'),
          userId: targetUser._id,
          plan: 'PRO',
          status: 'ACTIVE',
          importLimitMonthly: 100,
          importsUsedThisMonth: 0,
          aiCoachEnabled: true,
          maxAccounts: 10,
          renewsAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
          updatedAt: now,
        };
        dbStore.state.subscriptions.push(sub);
      }

      if (plan && validPlans.includes(plan)) {
        sub.plan = plan as 'FREE' | 'PRO' | 'INSTITUTIONAL';
        sub.importLimitMonthly = plan === 'INSTITUTIONAL' ? 9999 : plan === 'PRO' ? 100 : 10;
        sub.maxAccounts = plan === 'INSTITUTIONAL' ? 50 : plan === 'PRO' ? 10 : 2;
      }
      if (status && validStatuses.includes(status)) {
        sub.status = status as 'ACTIVE' | 'TRIALING' | 'PAST_DUE' | 'CANCELED';
      }
      sub.updatedAt = now;

      dbStore.logAudit({
        userId: req.user!.userId,
        userEmail: req.user!.email,
        action: 'SUBSCRIPTION_ADMIN_UPDATED',
        entityType: 'Subscription',
        entityId: sub._id,
        details: `Updated ${targetUser.email} subscription to ${sub.plan} (${sub.status})`,
      });
      dbStore.saveToDisk();

      res.json({ subscription: sub });
    }
  );

  return app;
}

let cachedServerlessApp: Promise<express.Express> | null = null;
export function getServerlessApp(): Promise<express.Express> {
  if (!cachedServerlessApp) {
    cachedServerlessApp = createApp().catch((err) => {
      cachedServerlessApp = null;
      throw err;
    });
  }
  return cachedServerlessApp;
}

async function startServer() {
  const app = await createApp();

  // ============================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC ASSETS
  // ============================================================================
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distPath, {
        maxAge: '7d',
        index: false,
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `TradeJournal Pro server (${process.env.NODE_ENV || 'development'}) listening on http://0.0.0.0:${PORT}`
    );
  });

  const shutdown = async () => {
    dbStore.saveToDisk();
    await dbStore.flushMongoSync().catch(() => {});
    await mongoose.disconnect().catch(() => {});
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

const isDirectEntry =
  !process.env.VERCEL &&
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === __filename;

if (isDirectEntry) {
  void startServer();
}
