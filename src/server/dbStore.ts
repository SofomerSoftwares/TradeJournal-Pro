import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import type {
  AuditLog,
  ExtractedPreviewRow,
  ImportFile,
  ImportJob,
  JournalEntry,
  ReportRecord,
  Strategy,
  Subscription,
  Trade,
  TradingAccount,
  User,
} from '../types/trading.ts';
import { MongoModels } from './models.ts';

export interface StoredUser extends User {
  passwordHash: string;
  resetToken?: string | null;
}

export interface DatabaseState {
  users: StoredUser[];
  subscriptions: Subscription[];
  tradingAccounts: TradingAccount[];
  strategies: Strategy[];
  trades: Trade[];
  journalEntries: JournalEntry[];
  importJobs: ImportJob[];
  importFiles: ImportFile[];
  reports: ReportRecord[];
  auditLogs: AuditLog[];
  // Transient staging cache for in-progress multi-step imports before commit
  importPreviews: Record<string, ExtractedPreviewRow[]>;
}

type PersistedCollectionKey = Exclude<keyof DatabaseState, 'importPreviews'>;

const COLLECTION_MAPPINGS: Array<{
  key: PersistedCollectionKey;
  collectionName: string;
  model: mongoose.Model<any>;
  uniqueField?: string;
}> = [
  { key: 'users', collectionName: 'users', model: MongoModels.User, uniqueField: 'email' },
  {
    key: 'subscriptions',
    collectionName: 'subscriptions',
    model: MongoModels.Subscription,
    uniqueField: 'userId',
  },
  {
    key: 'tradingAccounts',
    collectionName: 'tradingAccounts',
    model: MongoModels.TradingAccount,
  },
  { key: 'strategies', collectionName: 'strategies', model: MongoModels.Strategy },
  { key: 'trades', collectionName: 'trades', model: MongoModels.Trade },
  {
    key: 'journalEntries',
    collectionName: 'journalEntries',
    model: MongoModels.JournalEntry,
    uniqueField: 'tradeId',
  },
  { key: 'importJobs', collectionName: 'importJobs', model: MongoModels.ImportJob },
  { key: 'importFiles', collectionName: 'importFiles', model: MongoModels.ImportFile },
  { key: 'reports', collectionName: 'reports', model: MongoModels.Report },
  { key: 'auditLogs', collectionName: 'auditLogs', model: MongoModels.AuditLog },
];

const IS_SERVERLESS = Boolean(process.env.VERCEL);
const DATA_DIR = IS_SERVERLESS
  ? '/tmp/tradejournal-data'
  : path.resolve(process.cwd(), '.data');
const DB_FILE_PATH = path.join(DATA_DIR, 'tradejournal-db.json');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof password !== 'string') return false;

  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    try {
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      const derivedBuf = crypto.scryptSync(password, salt, 64);
      if (expectedBuf.length !== derivedBuf.length) return false;
      return crypto.timingSafeEqual(expectedBuf, derivedBuf);
    } catch {
      return false;
    }
  }

  // Legacy SHA-256 verification for pre-existing records (upgraded to scrypt on login)
  const legacyHex = crypto.createHash('sha256').update(`tjpro_salt_${password}`).digest('hex');
  try {
    const expectedBuf = Buffer.from(storedHash, 'hex');
    const actualBuf = Buffer.from(legacyHex, 'hex');
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    return false;
  }
}

export function generateId(prefix = 'doc'): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function createEmptyDatabaseState(): DatabaseState {
  return {
    users: [],
    subscriptions: [],
    tradingAccounts: [],
    strategies: [],
    trades: [],
    journalEntries: [],
    importJobs: [],
    importFiles: [],
    reports: [],
    auditLogs: [],
    importPreviews: {},
  };
}

function normalizeMongoUri(raw?: string): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('mongodb://') || cleaned.startsWith('mongodb+srv://')) {
    return cleaned;
  }
  return null;
}

class PersistentDocumentStore {
  public state: DatabaseState;
  private mongoConnected = false;
  private mongoSyncQueue: Promise<void> = Promise.resolve();
  private mongoInitPromise: ReturnType<PersistentDocumentStore['initMongoDB']> | null = null;

  constructor() {
    this.state = this.loadFromDisk();
  }

  public isMongoConnected(): boolean {
    return this.mongoConnected && mongoose.connection.readyState === 1;
  }

  public ensureMongoInitialized(): ReturnType<PersistentDocumentStore['initMongoDB']> {
    if (!this.mongoInitPromise) {
      this.mongoInitPromise = this.initMongoDB().catch((err) => {
        this.mongoInitPromise = null;
        throw err;
      });
    }
    return this.mongoInitPromise;
  }

  private loadFromDisk(): DatabaseState {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(DB_FILE_PATH)) {
        const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.users)) {
          parsed.importPreviews = parsed.importPreviews || {};
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Initializing fresh TradeJournal Pro database store:', err);
    }

    const empty = createEmptyDatabaseState();
    this.writeJsonSnapshot(empty);
    return empty;
  }

  private writeJsonSnapshot(stateToSave: DatabaseState = this.state): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const { importPreviews: _ignore, ...persisted } = stateToSave;
      const tmpPath = `${DB_FILE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(persisted, null, 2), 'utf-8');
      fs.renameSync(tmpPath, DB_FILE_PATH);
    } catch (err) {
      console.error('Failed to persist local JSON snapshot:', err);
    }
  }

  public async initMongoDB(): Promise<{
    connected: boolean;
    dbName?: string;
    collections: string[];
    importedFromLocal: Record<string, number>;
    counts: Record<string, number>;
  }> {
    const uri =
      normalizeMongoUri(process.env.JORNAL_MONGODB_URI) ||
      normalizeMongoUri(process.env.MONGODB_URI);
    if (!uri) {
      this.mongoConnected = false;
      return {
        connected: false,
        collections: [],
        importedFromLocal: {},
        counts: {},
      };
    }

    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 6000,
        maxPoolSize: 10,
      });
    }
    this.mongoConnected = mongoose.connection.readyState === 1;

    const nativeDb = mongoose.connection.db;
    if (!nativeDb) {
      throw new Error('MongoDB connection established without active database handle.');
    }

    // 1. Ensure all 10 collections ("tables") and indexes exist in MongoDB (in parallel)
    const existingCollectionInfos = await nativeDb.listCollections({}, { nameOnly: true }).toArray();
    const existingNames = new Set(existingCollectionInfos.map((c) => c.name));

    const missingMappings = COLLECTION_MAPPINGS.filter(
      (mapping) => !existingNames.has(mapping.collectionName)
    );
    if (missingMappings.length > 0 || !IS_SERVERLESS) {
      await Promise.all(
        COLLECTION_MAPPINGS.map(async (mapping) => {
          if (!existingNames.has(mapping.collectionName)) {
            await nativeDb
              .createCollection(mapping.collectionName)
              .catch((err: { codeName?: string }) => {
                if (err?.codeName !== 'NamespaceExists') throw err;
              });
          }
          await mapping.model.createIndexes();
        })
      );
    }

    // 2. Import any existing local records into MongoDB without duplicating (in parallel)
    const importedFromLocal: Record<string, number> = {};
    await Promise.all(
      COLLECTION_MAPPINGS.map(async (mapping) => {
        const localDocs = (this.state[mapping.key] || []) as unknown as Array<
          Record<string, unknown>
        >;
        if (localDocs.length === 0) {
          importedFromLocal[mapping.collectionName] = 0;
          return;
        }

        const existingDocs = (await mapping.model
          .find({}, mapping.uniqueField ? { _id: 1, [mapping.uniqueField]: 1 } : { _id: 1 })
          .lean()) as Array<Record<string, unknown>>;

        const existingIds = new Set(existingDocs.map((d) => String(d._id)));
        const existingUniqueValues = mapping.uniqueField
          ? new Set(existingDocs.map((d) => String(d[mapping.uniqueField!] ?? '')))
          : null;

        const toInsert = localDocs.filter((doc) => {
          const idStr = String(doc._id || '');
          if (!idStr || existingIds.has(idStr)) return false;
          if (mapping.uniqueField && existingUniqueValues) {
            const uniqVal = String(doc[mapping.uniqueField] ?? '');
            if (uniqVal && existingUniqueValues.has(uniqVal)) return false;
          }
          return true;
        });

        if (toInsert.length > 0) {
          await mapping.model.insertMany(toInsert, { ordered: false });
        }
        importedFromLocal[mapping.collectionName] = toInsert.length;
      })
    );

    // 3. Hydrate in-memory state from MongoDB in parallel so MongoDB is the canonical source of truth
    const hydratedState = createEmptyDatabaseState();
    hydratedState.importPreviews = this.state.importPreviews || {};
    const counts: Record<string, number> = {};

    await Promise.all(
      COLLECTION_MAPPINGS.map(async (mapping) => {
        const docs = await mapping.model.find({}).lean();
        (hydratedState[mapping.key] as unknown[]) = docs;
        counts[mapping.collectionName] = docs.length;
      })
    );

    hydratedState.auditLogs.sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );

    this.state = hydratedState;
    this.writeJsonSnapshot(this.state);

    const finalNames = new Set(existingNames);
    COLLECTION_MAPPINGS.forEach((m) => finalNames.add(m.collectionName));
    return {
      connected: true,
      dbName: mongoose.connection.name,
      collections: Array.from(finalNames).sort(),
      importedFromLocal,
      counts,
    };
  }

  private async syncSnapshotToMongo(
    snapshot: Record<PersistedCollectionKey, Array<Record<string, unknown>>>
  ): Promise<void> {
    if (!this.isMongoConnected()) return;

    for (const mapping of COLLECTION_MAPPINGS) {
      const docs = snapshot[mapping.key] || [];
      const currentIds = docs.map((d) => String(d._id)).filter(Boolean);

      if (docs.length > 0) {
        const ops = docs.map((doc) => ({
          replaceOne: {
            filter: { _id: String(doc._id) },
            replacement: doc,
            upsert: true,
          },
        }));
        await mapping.model.bulkWrite(ops, { ordered: false });
        await mapping.model.deleteMany({ _id: { $nin: currentIds } });
      } else {
        await mapping.model.deleteMany({});
      }
    }
  }

  public saveToDisk(stateToSave: DatabaseState = this.state): void {
    this.writeJsonSnapshot(stateToSave);

    if (this.isMongoConnected()) {
      const { importPreviews: _ignore, ...persisted } = stateToSave;
      const snapshot = JSON.parse(JSON.stringify(persisted)) as Record<
        PersistedCollectionKey,
        Array<Record<string, unknown>>
      >;
      this.mongoSyncQueue = this.mongoSyncQueue
        .then(() => this.syncSnapshotToMongo(snapshot))
        .catch((err) => {
          console.error('MongoDB sync error:', err instanceof Error ? err.message : err);
        });
    }
  }

  public async flushMongoSync(): Promise<void> {
    await this.mongoSyncQueue;
  }

  public async getDatabaseStatus(scopeUserId?: string): Promise<{
    engine: 'MongoDB' | 'Local Document Store';
    connected: boolean;
    readyStateLabel: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED' | 'LOCAL_ONLY';
    pingOk: boolean;
    latencyMs: number | null;
    databaseName: string;
    collectionCount: number;
    collections: Array<{ name: string; count: number }>;
    checkedAt: string;
  }> {
    const checkedAt = new Date().toISOString();
    const readyState = mongoose.connection.readyState;
    const readyStateMap: Record<number, 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED'> = {
      0: 'DISCONNECTED',
      1: 'CONNECTED',
      2: 'CONNECTING',
      3: 'DISCONNECTED',
    };

    if (this.isMongoConnected() && mongoose.connection.db) {
      let pingOk = false;
      let latencyMs: number | null = null;
      try {
        const t0 = Date.now();
        const pingRes = await mongoose.connection.db.admin().ping();
        latencyMs = Date.now() - t0;
        pingOk = Boolean(pingRes && pingRes.ok === 1);
      } catch {
        pingOk = false;
      }

      const collections = await Promise.all(
        COLLECTION_MAPPINGS.map(async (mapping) => {
          const filter = scopeUserId
            ? mapping.key === 'users'
              ? { _id: scopeUserId }
              : { userId: scopeUserId }
            : {};
          try {
            const count = await mapping.model.countDocuments(filter);
            return { name: mapping.collectionName, count };
          } catch {
            const fallbackDocs = (this.state[mapping.key] || []) as unknown as Array<
              Record<string, unknown>
            >;
            const count = scopeUserId
              ? fallbackDocs.filter((d) =>
                  mapping.key === 'users'
                    ? String(d._id) === scopeUserId
                    : String(d.userId) === scopeUserId
                ).length
              : fallbackDocs.length;
            return { name: mapping.collectionName, count };
          }
        })
      );

      return {
        engine: 'MongoDB',
        connected: pingOk && readyState === 1,
        readyStateLabel: pingOk ? readyStateMap[readyState] || 'CONNECTED' : 'DISCONNECTED',
        pingOk,
        latencyMs,
        databaseName: mongoose.connection.name || 'test',
        collectionCount: collections.length,
        collections,
        checkedAt,
      };
    }

    const collections = COLLECTION_MAPPINGS.map((mapping) => {
      const docs = (this.state[mapping.key] || []) as unknown as Array<Record<string, unknown>>;
      const count = scopeUserId
        ? docs.filter((d) =>
            mapping.key === 'users'
              ? String(d._id) === scopeUserId
              : String(d.userId) === scopeUserId
          ).length
        : docs.length;
      return { name: mapping.collectionName, count };
    });

    const hasMongoEnv = Boolean(
      normalizeMongoUri(process.env.JORNAL_MONGODB_URI) ||
        normalizeMongoUri(process.env.MONGODB_URI)
    );

    return {
      engine: 'Local Document Store',
      connected: false,
      readyStateLabel: hasMongoEnv ? 'DISCONNECTED' : 'LOCAL_ONLY',
      pingOk: false,
      latencyMs: null,
      databaseName: 'tradejournal-db.json',
      collectionCount: collections.length,
      collections,
      checkedAt,
    };
  }

  public recalculateAccountBalance(userId: string, accountId: string): void {
    const account = this.state.tradingAccounts.find(
      (a) => a._id === accountId && a.userId === userId
    );
    if (!account) return;
    const closedNetPnl = this.state.trades
      .filter((t) => t.userId === userId && t.accountId === accountId && t.status === 'CLOSED')
      .reduce((sum, t) => sum + (Number(t.netProfit) || 0), 0);
    account.currentBalance = Number((account.initialBalance + closedNetPnl).toFixed(2));
    account.updatedAt = new Date().toISOString();
  }

  public logAudit(params: {
    userId: string;
    userEmail: string;
    action: string;
    entityType: string;
    entityId?: string;
    details: string;
  }): void {
    this.state.auditLogs.unshift({
      _id: generateId('aud'),
      userId: params.userId,
      userEmail: params.userEmail,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      details: params.details,
      createdAt: new Date().toISOString(),
    });
    if (this.state.auditLogs.length > 250) {
      this.state.auditLogs = this.state.auditLogs.slice(0, 250);
    }
  }
}

export const dbStore = new PersistentDocumentStore();
