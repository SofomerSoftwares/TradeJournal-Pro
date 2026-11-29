import type {
  ColumnMapping,
  ExtractedPreviewRow,
  StandardImportField,
} from '../types/trading.ts';

export const STANDARD_IMPORT_FIELDS: Array<{
  key: StandardImportField;
  label: string;
  required: boolean;
  description: string;
}> = [
  { key: 'externalTradeId', label: 'Trade ID / Ticket', required: false, description: 'Broker ticket or order ID' },
  { key: 'accountName', label: 'Trading Account', required: false, description: 'Account number or name' },
  { key: 'symbol', label: 'Symbol / Instrument', required: true, description: 'e.g. XAUUSD, EURUSD, BTCUSD, NAS100' },
  { key: 'tradeType', label: 'Trade Type (Buy/Sell)', required: true, description: 'Direction: BUY/LONG or SELL/SHORT' },
  { key: 'openDate', label: 'Open Date', required: true, description: 'Entry date (YYYY-MM-DD)' },
  { key: 'openTime', label: 'Open Time', required: false, description: 'Entry time (HH:mm:ss)' },
  { key: 'closeDate', label: 'Close Date', required: false, description: 'Exit date (YYYY-MM-DD)' },
  { key: 'closeTime', label: 'Close Time', required: false, description: 'Exit time (HH:mm:ss)' },
  { key: 'entryPrice', label: 'Entry Price', required: true, description: 'Execution open price' },
  { key: 'exitPrice', label: 'Exit Price', required: true, description: 'Execution close price' },
  { key: 'stopLoss', label: 'Stop Loss (SL)', required: false, description: 'Protective stop price' },
  { key: 'takeProfit', label: 'Take Profit (TP)', required: false, description: 'Target exit price' },
  { key: 'lotSize', label: 'Lot Size / Volume', required: true, description: 'Position volume / contracts' },
  { key: 'commission', label: 'Commission', required: false, description: 'Broker execution fee' },
  { key: 'swap', label: 'Swap / Rollover', required: false, description: 'Overnight financing charge' },
  { key: 'grossProfit', label: 'Gross Profit', required: false, description: 'P/L before commission & swap' },
  { key: 'netProfit', label: 'Net Profit / P&L', required: true, description: 'Realized net profit or loss' },
  { key: 'currency', label: 'Currency', required: false, description: 'Account currency (e.g. USD)' },
  { key: 'strategy', label: 'Strategy', required: false, description: 'Playbook or setup tag' },
  { key: 'notes', label: 'Notes / Comment', required: false, description: 'Broker comment or trade note' },
];

const FIELD_SYNONYMS: Record<StandardImportField, string[]> = {
  externalTradeId: ['ticket', 'order', 'deal', 'tradeid', 'trade_id', 'id', 'position', 'orderid'],
  accountName: ['account', 'accountname', 'login', 'portfolio'],
  symbol: ['symbol', 'instrument', 'pair', 'asset', 'market', 'ticker', 'item'],
  tradeType: ['type', 'side', 'direction', 'action', 'buy/sell', 'cmd', 'tradetype'],
  openDate: ['opendate', 'open_date', 'opentime', 'open_time', 'entrydate', 'entry_date', 'entrytime', 'date', 'time'],
  openTime: ['opentime', 'open_time', 'entrytime', 'entry_time'],
  closeDate: ['closedate', 'close_date', 'closetime', 'close_time', 'exitdate', 'exit_date', 'exittime'],
  closeTime: ['closetime', 'close_time', 'exittime', 'exit_time'],
  entryPrice: ['entryprice', 'entry_price', 'openprice', 'open_price', 'price', 'entry', 'open'],
  exitPrice: ['exitprice', 'exit_price', 'closeprice', 'close_price', 'exit', 'close'],
  stopLoss: ['stoploss', 'stop_loss', 'sl', 's/l', 'stop'],
  takeProfit: ['takeprofit', 'take_profit', 'tp', 't/p', 'target', 'limit'],
  lotSize: ['lotsize', 'lot_size', 'lots', 'volume', 'size', 'qty', 'quantity', 'contracts'],
  commission: ['commission', 'comm', 'fee', 'fees', 'brokerage'],
  swap: ['swap', 'rollover', 'financing', 'overnight'],
  grossProfit: ['grossprofit', 'gross_profit', 'gross', 'grosspnl'],
  netProfit: ['netprofit', 'net_profit', 'profit', 'pnl', 'p/l', 'p&l', 'realizedpnl', 'net', 'result'],
  currency: ['currency', 'ccy', 'curr'],
  strategy: ['strategy', 'setup', 'system', 'playbook'],
  notes: ['notes', 'note', 'comment', 'comments', 'remarks', 'description'],
};

/**
 * Automatically maps extracted spreadsheet/PDF column headers to the 20 standard TradeJournal Pro fields.
 */
export function autoMatchColumns(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const normalizedHeaders = headers.map((h) => ({
    raw: h,
    norm: h.toLowerCase().replace(/[^a-z0-9]/g, ''),
  }));

  (Object.keys(FIELD_SYNONYMS) as StandardImportField[]).forEach((field) => {
    const synonyms = FIELD_SYNONYMS[field].map((s) => s.replace(/[^a-z0-9]/g, ''));
    // Exact match first
    for (const syn of synonyms) {
      const exact = normalizedHeaders.find((h) => h.norm === syn);
      if (exact) {
        mapping[field] = exact.raw;
        return;
      }
    }
    // Partial substring match second
    for (const syn of synonyms) {
      if (syn.length < 3) continue;
      const partial = normalizedHeaders.find((h) => h.norm.includes(syn));
      if (partial && !Object.values(mapping).includes(partial.raw)) {
        mapping[field] = partial.raw;
        return;
      }
    }
  });

  return mapping;
}

export function parseNumericValue(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return isNaN(val) ? null : val;
  const str = String(val)
    .trim()
    .replace(/\(([\d.,]+)\)/, '-$1') // accounting negative (123.45) -> -123.45
    .replace(/[^0-9.-]/g, '');
  if (!str || str === '-' || str === '.') return null;
  const num = Number(str);
  return isNaN(num) ? null : num;
}

export function normalizeDateAndTime(rawDateVal: unknown, rawTimeVal?: unknown): {
  date: string;
  time: string;
  isValid: boolean;
} {
  if (rawDateVal === null || rawDateVal === undefined || String(rawDateVal).trim() === '') {
    return { date: '', time: '', isValid: false };
  }

  const rawStr = String(rawDateVal).trim();
  const explicitTime = rawTimeVal ? String(rawTimeVal).trim() : '';

  // Match YYYY.MM.DD HH:mm:ss or YYYY-MM-DD HH:mm:ss (MetaTrader standard)
  const mtMatch = rawStr.match(
    /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})(?:[T\s]+(\d{1,2}:\d{2}(?::\d{2})?))?/
  );
  if (mtMatch) {
    const yyyy = mtMatch[1];
    const mm = mtMatch[2].padStart(2, '0');
    const dd = mtMatch[3].padStart(2, '0');
    const timePart = explicitTime || mtMatch[4] || '09:00:00';
    return { date: `${yyyy}-${mm}-${dd}`, time: timePart, isValid: true };
  }

  // Match DD/MM/YYYY or MM/DD/YYYY
  const slashMatch = rawStr.match(
    /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[T\s]+(\d{1,2}:\d{2}(?::\d{2})?))?/
  );
  if (slashMatch) {
    const p1 = parseInt(slashMatch[1], 10);
    const p2 = parseInt(slashMatch[2], 10);
    const yyyy = slashMatch[3];
    const mm = String(p1 > 12 ? p2 : p1).padStart(2, '0');
    const dd = String(p1 > 12 ? p1 : p2).padStart(2, '0');
    const timePart = explicitTime || slashMatch[4] || '09:00:00';
    return { date: `${yyyy}-${mm}-${dd}`, time: timePart, isValid: true };
  }

  const parsed = new Date(rawStr);
  if (!isNaN(parsed.getTime())) {
    const iso = parsed.toISOString();
    return {
      date: iso.slice(0, 10),
      time: explicitTime || iso.slice(11, 19),
      isValid: true,
    };
  }

  return { date: rawStr, time: explicitTime, isValid: false };
}

export function normalizeTradeDirection(val: unknown): 'BUY' | 'SELL' | '' {
  const s = String(val || '').trim().toUpperCase();
  if (s === 'BUY' || s === 'LONG' || s === 'B' || s.startsWith('BUY')) return 'BUY';
  if (s === 'SELL' || s === 'SHORT' || s === 'S' || s.startsWith('SELL')) return 'SELL';
  return '';
}

export function buildDedupeSignature(params: {
  accountId: string;
  externalTradeId?: string;
  symbol: string;
  tradeType: string;
  openDate: string;
  openTime?: string;
  entryPrice: number | null;
  lotSize: number | null;
}): string {
  const sym = (params.symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (params.externalTradeId && params.externalTradeId.trim() !== '') {
    return `${params.accountId}::TICKET::${params.externalTradeId.trim()}::${sym}`;
  }
  return [
    params.accountId,
    sym,
    (params.tradeType || '').toUpperCase(),
    params.openDate,
    params.openTime || '',
    params.entryPrice ?? '',
    params.lotSize ?? '',
  ].join('::');
}

/**
 * Applies column mapping to raw extracted rows and runs strict validation without inventing missing fields.
 */
export function validateAndPreviewRows(
  rawRows: Record<string, unknown>[],
  mapping: ColumnMapping,
  accountId: string,
  existingSignatures: Set<string>,
  existingRowEdits?: Map<number, { mapped: ExtractedPreviewRow['mapped']; editedFields: string[]; skipRow?: boolean }>
): ExtractedPreviewRow[] {
  const batchSignatures = new Set<string>();

  return rawRows.map((rawRow, idx) => {
    const getVal = (field: StandardImportField): unknown => {
      const col = mapping[field];
      return col ? rawRow[col] : undefined;
    };

    const existingEdit = existingRowEdits?.get(idx);

    const openDT = normalizeDateAndTime(getVal('openDate'), getVal('openTime'));
    const closeDT = normalizeDateAndTime(
      getVal('closeDate') ?? getVal('openDate'),
      getVal('closeTime')
    );

    const rawEntryPrice = parseNumericValue(getVal('entryPrice'));
    const rawExitPrice = parseNumericValue(getVal('exitPrice'));
    const rawStopLoss = parseNumericValue(getVal('stopLoss'));
    const rawTakeProfit = parseNumericValue(getVal('takeProfit'));
    const rawLotSize = parseNumericValue(getVal('lotSize'));
    const rawCommission = parseNumericValue(getVal('commission')) ?? 0;
    const rawSwap = parseNumericValue(getVal('swap')) ?? 0;
    const rawGross = parseNumericValue(getVal('grossProfit'));
    const rawNet = parseNumericValue(getVal('netProfit'));

    // Never silently invent missing trading data: only compute netProfit if grossProfit is explicitly provided, or vice versa
    const computedNet =
      rawNet !== null
        ? rawNet
        : rawGross !== null
        ? Number((rawGross + rawCommission + rawSwap).toFixed(2))
        : null;
    const computedGross =
      rawGross !== null
        ? rawGross
        : rawNet !== null
        ? Number((rawNet - rawCommission - rawSwap).toFixed(2))
        : null;

    const mapped: ExtractedPreviewRow['mapped'] = existingEdit
      ? { ...existingEdit.mapped }
      : {
          externalTradeId: String(getVal('externalTradeId') ?? '').trim(),
          accountName: String(getVal('accountName') ?? '').trim(),
          symbol: String(getVal('symbol') ?? '')
            .trim()
            .toUpperCase()
            .replace(/\s+/g, ''),
          tradeType: normalizeTradeDirection(getVal('tradeType')),
          openDate: openDT.date,
          openTime: openDT.time || '09:00:00',
          closeDate: closeDT.date || openDT.date,
          closeTime: closeDT.time || '10:00:00',
          entryPrice: rawEntryPrice,
          exitPrice: rawExitPrice,
          stopLoss: rawStopLoss,
          takeProfit: rawTakeProfit,
          lotSize: rawLotSize,
          commission: rawCommission,
          swap: rawSwap,
          grossProfit: computedGross,
          netProfit: computedNet,
          currency: String(getVal('currency') ?? 'USD').trim().toUpperCase() || 'USD',
          strategy: String(getVal('strategy') ?? '').trim(),
          notes: String(getVal('notes') ?? '').trim(),
        };

    const validationErrors: string[] = [];
    const validationWarnings: string[] = [];

    if (!mapped.symbol) {
      validationErrors.push('Missing Symbol / Instrument');
    }
    if (mapped.tradeType !== 'BUY' && mapped.tradeType !== 'SELL') {
      validationErrors.push('Invalid Trade Type (must be BUY or SELL)');
    }
    if (!mapped.openDate || isNaN(new Date(mapped.openDate).getTime())) {
      validationErrors.push('Invalid or missing Open Date');
    }
    if (mapped.entryPrice === null || mapped.entryPrice <= 0) {
      validationErrors.push('Missing or invalid Entry Price');
    }
    if (mapped.exitPrice === null || mapped.exitPrice <= 0) {
      validationErrors.push('Missing or invalid Exit Price');
    }
    if (mapped.lotSize === null || mapped.lotSize <= 0) {
      validationErrors.push('Missing or invalid Lot Size');
    }
    if (mapped.netProfit === null) {
      validationErrors.push('Missing Net Profit / P&L');
    }

    if (mapped.stopLoss === null) {
      validationWarnings.push('Stop Loss not provided in statement');
    }

    const sig = buildDedupeSignature({
      accountId,
      externalTradeId: mapped.externalTradeId,
      symbol: mapped.symbol,
      tradeType: mapped.tradeType,
      openDate: mapped.openDate,
      openTime: mapped.openTime,
      entryPrice: mapped.entryPrice,
      lotSize: mapped.lotSize,
    });

    const isDuplicate = existingSignatures.has(sig) || batchSignatures.has(sig);
    if (isDuplicate) {
      validationWarnings.push('Duplicate trade detected (matches existing trade or row in batch)');
    }
    batchSignatures.add(sig);

    return {
      rowIndex: idx,
      rawRow,
      mapped,
      editedFields: existingEdit?.editedFields || [],
      validationErrors,
      validationWarnings,
      isDuplicate,
      isValid: validationErrors.length === 0 && !isDuplicate,
      skipRow: existingEdit?.skipRow ?? false,
    };
  });
}
