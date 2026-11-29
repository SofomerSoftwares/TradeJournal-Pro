import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import {
  AnalyticsResponse,
  ImportJob,
  ReportRecord,
  Trade,
} from '../types/trading';

const LEGACY_TOKEN_KEY = 'tjpro_auth_token';
let inMemoryAuthToken: string | null = null;

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token || null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LEGACY_TOKEN_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

/**
 * Extracts text from a PDF file in the browser using pdfjs-dist when possible,
 * returning extracted lines so server-side parser + OCR fallback can process it.
 */
export async function extractTextFromPdfFile(file: File): Promise<string> {
  try {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pageTexts: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const lines = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ');
      pageTexts.push(lines);
    }
    return pageTexts.join('\n');
  } catch {
    return '';
  }
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

/**
 * Exports Trading Reports or Trade History in PDF, Excel (.xlsx), or CSV (.csv) format.
 */
export function exportReportFile(params: {
  format: 'PDF' | 'XLSX' | 'CSV';
  report: ReportRecord;
  analytics: AnalyticsResponse;
  trades: Trade[];
  importJobs?: ImportJob[];
}): void {
  const { format, report, analytics, trades, importJobs } = params;
  const safeTitle = report.title.replace(/[^a-zA-Z0-9_-]/g, '_');

  if (format === 'CSV') {
    const rows: Record<string, unknown>[] =
      report.reportType === 'IMPORT_HISTORY' && importJobs
        ? importJobs.map((j) => ({
            JobID: j._id,
            FileName: j.fileName,
            Format: j.fileType,
            Account: j.accountName,
            Status: j.status,
            Extracted: j.totalExtracted,
            Imported: j.importedCount,
            Skipped: j.skippedCount,
            Date: j.createdAt,
          }))
        : trades.map((t) => ({
            Ticket: t.externalTradeId,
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
            LotSize: t.lotSize,
            GrossProfit: t.grossProfit,
            Commission: t.commission,
            Swap: t.swap,
            NetProfit: t.netProfit,
            RR: t.riskRewardRatio ?? '',
            Strategy: t.strategy,
            Session: t.session,
            Emotion: t.emotionalState,
            Mistakes: (t.mistakes || []).join('; '),
          }));

    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  if (format === 'XLSX') {
    const wb = XLSX.utils.book_new();
    const kpiSummary = [
      { Metric: 'Report Title', Value: report.title },
      { Metric: 'Report Type', Value: report.reportType },
      { Metric: 'Date Range', Value: report.dateRangeLabel },
      { Metric: 'Total Closed Trades', Value: analytics.kpis.totalTrades },
      { Metric: 'Winning Trades', Value: analytics.kpis.winningTrades },
      { Metric: 'Losing Trades', Value: analytics.kpis.losingTrades },
      { Metric: 'Win Rate (%)', Value: analytics.kpis.winRate },
      { Metric: 'Net Profit ($)', Value: analytics.kpis.netProfit },
      { Metric: 'Gross Profit ($)', Value: analytics.kpis.grossProfit },
      { Metric: 'Total Loss ($)', Value: analytics.kpis.totalLoss },
      { Metric: 'Profit Factor', Value: analytics.kpis.profitFactor },
      { Metric: 'Expectancy ($/Trade)', Value: analytics.kpis.expectancy },
      { Metric: 'Average R:R', Value: analytics.kpis.averageRiskReward },
      { Metric: 'Max Drawdown ($)', Value: analytics.kpis.maxDrawdownAmount },
      { Metric: 'Max Drawdown (%)', Value: analytics.kpis.maxDrawdownPercent },
      { Metric: 'Recovery Factor', Value: analytics.kpis.recoveryFactor },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(kpiSummary), 'Executive_KPIs');
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(analytics.performanceByStrategy),
      'By_Strategy'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(analytics.profitByPair),
      'By_Instrument'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        trades.map((t) => ({
          Ticket: t.externalTradeId,
          Symbol: t.symbol,
          Type: t.tradeType,
          OpenDate: t.openDate,
          EntryPrice: t.entryPrice,
          ExitPrice: t.exitPrice,
          Lots: t.lotSize,
          GrossProfit: t.grossProfit,
          Commission: t.commission,
          Swap: t.swap,
          NetProfit: t.netProfit,
          Strategy: t.strategy,
          Session: t.session,
          Emotion: t.emotionalState,
        }))
      ),
      'Trade_Ledger'
    );
    XLSX.writeFile(wb, `${safeTitle}.xlsx`);
    return;
  }

  // PDF Export
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(248, 250, 252);
  doc.setFontSize(15);
  doc.text(`TradeJournal Pro — ${report.title}`, 14, 13);
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Type: ${report.reportType} | Period: ${report.dateRangeLabel} | Generated: ${new Date(
      report.generatedAt
    ).toLocaleString()}`,
    14,
    20
  );

  doc.setTextColor(15, 23, 42);
  autoTable(doc, {
    startY: 32,
    head: [
      [
        'Total Trades',
        'Win Rate',
        'Net Profit',
        'Gross Profit',
        'Total Loss',
        'Profit Factor',
        'Expectancy',
        'Avg R:R',
        'Max Drawdown',
      ],
    ],
    body: [
      [
        String(analytics.kpis.totalTrades),
        `${analytics.kpis.winRate}%`,
        `$${analytics.kpis.netProfit.toLocaleString()}`,
        `$${analytics.kpis.grossProfit.toLocaleString()}`,
        `$${analytics.kpis.totalLoss.toLocaleString()}`,
        String(analytics.kpis.profitFactor),
        `$${analytics.kpis.expectancy}`,
        `1:${analytics.kpis.averageRiskReward}`,
        `$${analytics.kpis.maxDrawdownAmount.toLocaleString()} (${analytics.kpis.maxDrawdownPercent}%)`,
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59] },
  });

  autoTable(doc, {
    startY: 58,
    head: [
      [
        'Ticket',
        'Symbol',
        'Type',
        'Open Date',
        'Lots',
        'Entry',
        'Exit',
        'Strategy',
        'Session',
        'Emotion',
        'Net P/L ($)',
      ],
    ],
    body: trades.slice(0, 40).map((t) => [
      t.externalTradeId,
      t.symbol,
      t.tradeType,
      t.openDate,
      String(t.lotSize),
      String(t.entryPrice),
      String(t.exitPrice),
      t.strategy,
      t.session,
      t.emotionalState,
      `$${t.netProfit.toFixed(2)}`,
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  doc.save(`${safeTitle}.pdf`);
}
