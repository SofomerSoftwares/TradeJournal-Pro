import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  History,
  RotateCcw,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  apiRequest,
  extractTextFromPdfFile,
  fileToBase64,
} from '../lib/apiClient';
import { STANDARD_IMPORT_FIELDS } from '../lib/importEngine';
import {
  ColumnMapping,
  ExtractedPreviewRow,
  ImportJob,
  StandardImportField,
  TradingAccount,
} from '../types/trading';

interface ImportCenterViewProps {
  accounts: TradingAccount[];
  importHistory: ImportJob[];
  onImportCompleteOrRollback: () => void;
}

export const ImportCenterView: React.FC<ImportCenterViewProps> = ({
  accounts,
  importHistory,
  onImportCompleteOrRollback,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    accounts[0]?._id || ''
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [extracting, setExtracting] = useState(false);

  const [currentJob, setCurrentJob] = useState<ImportJob | null>(null);
  const [extractedHeaders, setExtractedHeaders] = useState<string[]>([]);
  const [columnMapping, setColumnMapping] = useState<ColumnMapping>({});
  const [previewRows, setPreviewRows] = useState<ExtractedPreviewRow[]>([]);
  const [skipInvalid, setSkipInvalid] = useState(true);
  const [committing, setCommitting] = useState(false);

  const validateAndSelectFile = (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['pdf', 'xlsx', 'xls', 'csv'].includes(ext)) {
      toast.error('Unsupported file format. Please upload a .pdf, .xlsx, .xls, or .csv file.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      toast.error('File exceeds the 20MB maximum size limit.');
      return;
    }
    setSelectedFile(file);
    toast.success(`Selected ${file.name} (${(file.size / 1024).toFixed(1)} KB)`);
  };

  // Step 1 -> Step 2 -> Step 3: Upload & Extract
  const handleExtractFile = async () => {
    const targetAcc = selectedAccountId || accounts[0]?._id;
    if (!targetAcc) {
      toast.error('Please create a Trading Account under Trading Accounts first.');
      return;
    }
    if (!selectedFile) {
      toast.error('Please select a PDF, Excel, or CSV file to upload.');
      return;
    }

    setStep(2);
    setExtracting(true);
    setUploadProgress(25);

    try {
      const fileName = selectedFile.name;
      const fileSize = selectedFile.size;
      const ext = fileName.split('.').pop()?.toLowerCase() || '';
      const fileType: 'PDF' | 'XLSX' | 'CSV' =
        ext === 'pdf' ? 'PDF' : ext === 'csv' ? 'CSV' : 'XLSX';

      const base64Content = await fileToBase64(selectedFile);
      setUploadProgress(60);

      let extractedPdfText = '';
      if (fileType === 'PDF') {
        extractedPdfText = await extractTextFromPdfFile(selectedFile);
      }
      setUploadProgress(85);

      const res = await apiRequest<{
        job: ImportJob;
        headers: string[];
        columnMapping: ColumnMapping;
        previewRows: ExtractedPreviewRow[];
      }>('/api/imports/extract', {
        method: 'POST',
        body: JSON.stringify({
          accountId: targetAcc,
          fileName,
          fileType,
          fileSize,
          base64Content,
          extractedPdfText,
        }),
      });

      setUploadProgress(100);
      setCurrentJob(res.job);
      setExtractedHeaders(res.headers);
      setColumnMapping(res.columnMapping);
      setPreviewRows(res.previewRows);
      setStep(3);
      toast.success(
        `Extracted ${res.previewRows.length} trade rows from ${fileName}. Verify column mapping.`
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Extraction failed');
      setStep(1);
    } finally {
      setExtracting(false);
    }
  };

  // Step 3 -> Step 4: Apply Column Mapping & Validate
  const handleProceedToPreview = async () => {
    if (!currentJob) return;
    try {
      const res = await apiRequest<{
        job: ImportJob;
        previewRows: ExtractedPreviewRow[];
      }>(`/api/imports/${currentJob._id}/validate`, {
        method: 'POST',
        body: JSON.stringify({ columnMapping }),
      });
      setCurrentJob(res.job);
      setPreviewRows(res.previewRows);
      setStep(4);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Validation failed');
    }
  };

  // Step 4: Edit a cell in the preview table (marks field as user-edited vs raw imported)
  const handleCellEdit = async (
    rowIndex: number,
    field: keyof ExtractedPreviewRow['mapped'],
    rawValue: string
  ) => {
    const updated = previewRows.map((row) => {
      if (row.rowIndex !== rowIndex) return row;
      const numericFields = [
        'entryPrice',
        'exitPrice',
        'stopLoss',
        'takeProfit',
        'lotSize',
        'commission',
        'swap',
        'grossProfit',
        'netProfit',
      ];
      const parsedVal = numericFields.includes(field)
        ? rawValue.trim() === ''
          ? null
          : Number(rawValue)
        : rawValue;

      const nextEdited = Array.from(new Set([...(row.editedFields || []), String(field)]));
      return {
        ...row,
        mapped: {
          ...row.mapped,
          [field]: parsedVal,
        },
        editedFields: nextEdited,
      };
    });

    setPreviewRows(updated);

    if (currentJob) {
      try {
        const res = await apiRequest<{
          job: ImportJob;
          previewRows: ExtractedPreviewRow[];
        }>(`/api/imports/${currentJob._id}/validate`, {
          method: 'POST',
          body: JSON.stringify({
            columnMapping,
            editedRows: updated,
          }),
        });
        setCurrentJob(res.job);
        setPreviewRows(res.previewRows);
      } catch {
        // Ignore transient validation error during typing
      }
    }
  };

  const toggleSkipRow = (rowIndex: number) => {
    setPreviewRows((prev) =>
      prev.map((r) => (r.rowIndex === rowIndex ? { ...r, skipRow: !r.skipRow } : r))
    );
  };

  // Step 5: Confirm & Commit Import Batch
  const handleCommitImport = async () => {
    if (!currentJob) return;
    setCommitting(true);
    try {
      const res = await apiRequest<{
        job: ImportJob;
        importedCount: number;
        skippedCount: number;
      }>(`/api/imports/${currentJob._id}/commit`, {
        method: 'POST',
        body: JSON.stringify({
          rowsToCommit: previewRows,
          skipInvalid,
        }),
      });
      setCurrentJob(res.job);
      setStep(5);
      toast.success(
        `Successfully imported ${res.importedCount} validated trades (${res.skippedCount} skipped).`
      );
      onImportCompleteOrRollback();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Commit failed');
    } finally {
      setCommitting(false);
    }
  };

  const handleRollbackBatch = async (jobId: string, fileName: string) => {
    try {
      const res = await apiRequest<{ job: ImportJob; removedCount: number }>(
        `/api/imports/${jobId}/rollback`,
        { method: 'POST' }
      );
      toast.success(
        `Rolled back ${res.removedCount} trades from batch "${fileName}". Account balance restored.`
      );
      if (currentJob?._id === jobId) {
        setCurrentJob(res.job);
      }
      onImportCompleteOrRollback();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Rollback failed');
    }
  };

  const validCount = previewRows.filter((r) => r.isValid && !r.skipRow).length;
  const invalidCount = previewRows.filter((r) => r.validationErrors.length > 0).length;
  const duplicateCount = previewRows.filter((r) => r.isDuplicate).length;

  return (
    <div className="space-y-6">
      {/* 5-Step Progress Header */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Data Import Center — 5-Step Broker Statement Pipeline
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Supports PDF (.pdf with OCR fallback), Excel (.xlsx, .xls), and CSV (.csv). Never
              invents missing values; preserves original raw data and tracks user edits.
            </p>
          </div>
          {step > 1 && (
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setSelectedFile(null);
                setCurrentJob(null);
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Start New Import
            </button>
          )}
        </div>

        <div className="grid grid-cols-5 gap-2">
          {[
            { num: 1, title: '1. Upload File' },
            { num: 2, title: '2. Extract Data' },
            { num: 3, title: '3. Column Mapping' },
            { num: 4, title: '4. Preview & Validate' },
            { num: 5, title: '5. Confirm & Audit' },
          ].map((item) => {
            const active = step === item.num;
            const done = step > item.num;
            return (
              <div
                key={item.num}
                className={`px-3 py-2.5 rounded-md border text-xs font-medium transition-colors ${
                  active
                    ? 'border-blue-500 bg-blue-600/10 text-blue-400'
                    : done
                    ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-400'
                    : 'border-slate-200 dark:border-slate-800 text-slate-400'
                }`}
              >
                <span className="truncate block">{item.title}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* STEP 1: UPLOAD */}
      {step === 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Target Trading Account
              </label>
              {accounts.length === 0 ? (
                <div className="px-3 py-2.5 text-xs rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300">
                  No trading accounts found. Please create a Trading Account first before importing
                  a broker statement.
                </div>
              ) : (
                <select
                  value={selectedAccountId || accounts[0]?._id || ''}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white"
                >
                  {accounts.map((acc) => (
                    <option key={acc._id} value={acc._id}>
                      {acc.accountName} ({acc.broker} · {acc.currency} $
                      {acc.currentBalance.toLocaleString()})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                  validateAndSelectFile(e.dataTransfer.files[0]);
                }
              }}
              className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 rounded-xl p-10 text-center transition-colors bg-slate-50/50 dark:bg-slate-950/50"
            >
              <Upload className="w-9 h-9 text-blue-500 mx-auto mb-3" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Drag &amp; drop your broker statement here, or browse local files
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Accepted formats: PDF (.pdf), Excel (.xlsx, .xls), CSV (.csv) · Max 20MB
              </p>

              <label className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-medium rounded-lg cursor-pointer transition-colors">
                <span>Browse Statement File</span>
                <input
                  type="file"
                  accept=".pdf,.xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      validateAndSelectFile(e.target.files[0]);
                    }
                  }}
                />
              </label>

              {selectedFile && (
                <div className="mt-4 p-3 rounded-lg border border-blue-500/30 bg-blue-500/5 flex items-center justify-between text-left">
                  <div className="flex items-center gap-2.5">
                    <FileSpreadsheet className="w-4 h-4 text-blue-400 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {selectedFile.name}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {(selectedFile.size / 1024).toFixed(2)} KB · Ready for extraction
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleExtractFile}
                    className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-md flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Extract Trades</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-400 uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              <span>Import Validation &amp; Audit Rules</span>
            </div>
            <ul className="space-y-3 text-xs text-slate-400 leading-relaxed">
              <li>
                <span className="font-semibold text-slate-200">Zero Data Invention:</span> Missing
                broker cells remain blank and are flagged in Step 4 for your explicit review.
              </li>
              <li>
                <span className="font-semibold text-slate-200">Duplicate Protection:</span> Tickets
                and execution signatures are cross-checked against existing trades in the selected
                account.
              </li>
              <li>
                <span className="font-semibold text-slate-200">Raw Provenance &amp; Rollback:</span>{' '}
                Original imported rows are preserved separately from user edits, and any committed
                batch can be rolled back atomically.
              </li>
              <li>
                <span className="font-semibold text-slate-200">Scanned PDFs:</span> Server-side OCR
                extracts tables automatically when available, or upload your broker&apos;s Excel/CSV
                export.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* STEP 2: EXTRACT PROGRESS */}
      {step === 2 && (
        <div className="p-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center max-w-xl mx-auto">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            {extracting ? 'Extracting Trade Records & Detecting Columns...' : 'Extraction Complete'}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Reading worksheet headers, normalizing timestamps, and checking for duplicate tickets.
          </p>
          <div className="mt-5 w-full h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-500 transition-all duration-200"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
          <div className="mt-2 text-xs font-mono text-blue-400">{uploadProgress}%</div>
        </div>
      )}

      {/* STEP 3: COLUMN MAPPING (20 STANDARDIZED FIELDS) */}
      {step === 3 && currentJob && (
        <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Step 3: Map Extracted Broker Columns to Standard Fields
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                File: <span className="font-mono text-slate-300">{currentJob.fileName}</span> ·{' '}
                {currentJob.totalExtracted} rows detected. Intelligent column matching has been
                applied—adjust any mapping below.
              </p>
            </div>
            <button
              type="button"
              onClick={handleProceedToPreview}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg flex items-center gap-2 cursor-pointer"
            >
              <span>Validate &amp; Preview Records</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {currentJob.ocrNotice && (
            <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-300">
              {currentJob.ocrNotice}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {STANDARD_IMPORT_FIELDS.map((field) => (
              <div
                key={field.key}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              >
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-900 dark:text-slate-200">
                    {field.label}
                  </label>
                  {field.required && (
                    <span className="text-[10px] font-mono text-rose-400">Required</span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mb-2">{field.description}</p>
                <select
                  value={columnMapping[field.key] || ''}
                  onChange={(e) =>
                    setColumnMapping((prev) => ({
                      ...prev,
                      [field.key as StandardImportField]: e.target.value || undefined,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                >
                  <option value="">-- Unmapped --</option>
                  {extractedHeaders.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STEP 4: PREVIEW & VALIDATION (EDITABLE TABLE + RAW VS EDITED TRACKING) */}
      {step === 4 && currentJob && (
        <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Step 4: Preview, Validate &amp; Edit Extracted Records
              </h3>
              <div className="flex flex-wrap items-center gap-3 mt-1 text-xs">
                <span className="text-emerald-400 font-mono">
                  Valid Ready: {validCount}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-rose-400 font-mono">
                  Missing/Invalid Fields: {invalidCount}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400 font-mono">
                  Duplicates Detected: {duplicateCount}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipInvalid}
                  onChange={(e) => setSkipInvalid(e.target.checked)}
                  className="rounded border-slate-700"
                />
                <span>Automatically skip invalid / duplicate rows</span>
              </label>

              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-3 py-2 text-xs font-medium border border-slate-700 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Back to Mapping
              </button>

              <button
                type="button"
                disabled={committing || (validCount === 0 && !skipInvalid)}
                onClick={handleCommitImport}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium rounded-lg flex items-center gap-2 cursor-pointer"
              >
                <span>
                  {committing ? 'Importing...' : `Confirm & Import (${validCount} Trades)`}
                </span>
                <CheckCircle2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-400 font-medium">
                  <th className="py-2.5 px-3">Skip</th>
                  <th className="py-2.5 px-3">Status / Audit</th>
                  <th className="py-2.5 px-3">Ticket</th>
                  <th className="py-2.5 px-3">Symbol</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Open Date</th>
                  <th className="py-2.5 px-3 text-right">Lots</th>
                  <th className="py-2.5 px-3 text-right">Entry Price</th>
                  <th className="py-2.5 px-3 text-right">Exit Price</th>
                  <th className="py-2.5 px-3 text-right">Stop Loss</th>
                  <th className="py-2.5 px-3 text-right">Net P/L ($)</th>
                  <th className="py-2.5 px-3">Strategy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {previewRows.map((row) => {
                  const hasErrors = row.validationErrors.length > 0;
                  return (
                    <tr
                      key={row.rowIndex}
                      className={`${
                        row.skipRow
                          ? 'opacity-40 bg-slate-950'
                          : hasErrors
                          ? 'bg-rose-500/5'
                          : row.isDuplicate
                          ? 'bg-amber-500/5'
                          : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2 px-3">
                        <input
                          type="checkbox"
                          checked={Boolean(row.skipRow)}
                          onChange={() => toggleSkipRow(row.rowIndex)}
                        />
                      </td>
                      <td className="py-2 px-3">
                        {hasErrors ? (
                          <div className="flex items-center gap-1.5 text-rose-400">
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{row.validationErrors.join(', ')}</span>
                          </div>
                        ) : row.isDuplicate ? (
                          <div className="flex items-center gap-1.5 text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Duplicate Trade</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Valid</span>
                            {row.editedFields.length > 0 && (
                              <span className="text-[10px] text-blue-400 font-mono">
                                · User Edited ({row.editedFields.join(', ')})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums">
                        <input
                          type="text"
                          value={row.mapped.externalTradeId}
                          onChange={(e) =>
                            handleCellEdit(row.rowIndex, 'externalTradeId', e.target.value)
                          }
                          className="w-20 px-1.5 py-1 bg-slate-950 border border-slate-800 rounded font-mono text-xs"
                        />
                      </td>
                      <td className="py-2 px-3 font-mono">
                        <input
                          type="text"
                          value={row.mapped.symbol}
                          onChange={(e) =>
                            handleCellEdit(row.rowIndex, 'symbol', e.target.value.toUpperCase())
                          }
                          className={`w-20 px-1.5 py-1 bg-slate-950 border rounded font-mono text-xs ${
                            !row.mapped.symbol ? 'border-rose-500' : 'border-slate-800'
                          }`}
                        />
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={row.mapped.tradeType}
                          onChange={(e) =>
                            handleCellEdit(row.rowIndex, 'tradeType', e.target.value)
                          }
                          className="px-1.5 py-1 bg-slate-950 border border-slate-800 rounded font-mono text-xs"
                        >
                          <option value="BUY">BUY</option>
                          <option value="SELL">SELL</option>
                        </select>
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums">
                        <input
                          type="text"
                          value={row.mapped.openDate}
                          onChange={(e) => handleCellEdit(row.rowIndex, 'openDate', e.target.value)}
                          className="w-24 px-1.5 py-1 bg-slate-950 border border-slate-800 rounded font-mono text-xs"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        <input
                          type="number"
                          step="0.01"
                          value={row.mapped.lotSize ?? ''}
                          onChange={(e) => handleCellEdit(row.rowIndex, 'lotSize', e.target.value)}
                          className="w-16 px-1.5 py-1 bg-slate-950 border border-slate-800 rounded font-mono text-xs text-right"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        <input
                          type="number"
                          step="any"
                          value={row.mapped.entryPrice ?? ''}
                          onChange={(e) =>
                            handleCellEdit(row.rowIndex, 'entryPrice', e.target.value)
                          }
                          className={`w-24 px-1.5 py-1 bg-slate-950 border rounded font-mono text-xs text-right ${
                            row.mapped.entryPrice === null ? 'border-rose-500' : 'border-slate-800'
                          }`}
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        <input
                          type="number"
                          step="any"
                          value={row.mapped.exitPrice ?? ''}
                          onChange={(e) =>
                            handleCellEdit(row.rowIndex, 'exitPrice', e.target.value)
                          }
                          className={`w-24 px-1.5 py-1 bg-slate-950 border rounded font-mono text-xs text-right ${
                            row.mapped.exitPrice === null ? 'border-rose-500' : 'border-slate-800'
                          }`}
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        <input
                          type="number"
                          step="any"
                          value={row.mapped.stopLoss ?? ''}
                          onChange={(e) => handleCellEdit(row.rowIndex, 'stopLoss', e.target.value)}
                          className="w-24 px-1.5 py-1 bg-slate-950 border border-slate-800 rounded font-mono text-xs text-right"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        <input
                          type="number"
                          step="0.01"
                          value={row.mapped.netProfit ?? ''}
                          onChange={(e) =>
                            handleCellEdit(row.rowIndex, 'netProfit', e.target.value)
                          }
                          className={`w-24 px-1.5 py-1 bg-slate-950 border rounded font-mono text-xs text-right ${
                            row.mapped.netProfit === null
                              ? 'border-rose-500'
                              : (row.mapped.netProfit || 0) >= 0
                              ? 'text-emerald-400 border-slate-800'
                              : 'text-rose-400 border-slate-800'
                          }`}
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={row.mapped.strategy}
                          onChange={(e) => handleCellEdit(row.rowIndex, 'strategy', e.target.value)}
                          className="w-32 px-1.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* STEP 5: IMPORT CONFIRMATION SUMMARY */}
      {step === 5 && currentJob && (
        <div className="p-6 rounded-lg border border-emerald-500/30 bg-slate-900 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-400" />
              <div>
                <h3 className="text-base font-bold text-white">
                  Import Batch Completed — {currentJob.fileName}
                </h3>
                <p className="text-xs text-slate-400 font-mono">
                  Imported: {currentJob.importedCount} trades · Skipped: {currentJob.skippedCount}{' '}
                  · Account: {currentJob.accountName}
                </p>
              </div>
            </div>
            {currentJob.status === 'COMPLETED' && (
              <button
                type="button"
                onClick={() => handleRollbackBatch(currentJob._id, currentJob.fileName)}
                className="px-3.5 py-2 text-xs font-medium text-rose-400 border border-rose-500/40 hover:bg-rose-500/10 rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Rollback This Import Batch</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* IMPORT BATCH HISTORY & ROLLBACK AUDIT LOG */}
      <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2 mb-4">
          <History className="w-4 h-4 text-blue-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Import Batch History &amp; Atomic Rollback Control
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Statement File</th>
                <th className="py-2.5 px-3">Format</th>
                <th className="py-2.5 px-3">Trading Account</th>
                <th className="py-2.5 px-3 text-right">Extracted</th>
                <th className="py-2.5 px-3 text-right">Imported</th>
                <th className="py-2.5 px-3 text-right">Skipped</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {importHistory.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No statement import batches yet. Upload a PDF, Excel, or CSV file above to get
                    started.
                  </td>
                </tr>
              ) : (
                importHistory.map((job) => (
                  <tr key={job._id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">
                      {new Date(job.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white">
                      {job.fileName}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-400">{job.fileType}</td>
                    <td className="py-2.5 px-3 text-slate-300">{job.accountName}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {job.totalExtracted}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-400">
                      {job.importedCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">
                      {job.skippedCount}
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      {job.status === 'COMPLETED' ? (
                        <span className="text-emerald-400">COMPLETED</span>
                      ) : job.status === 'ROLLED_BACK' ? (
                        <span className="text-rose-400">ROLLED BACK</span>
                      ) : (
                        <span className="text-amber-400">{job.status}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {job.status === 'COMPLETED' ? (
                        <button
                          type="button"
                          onClick={() => handleRollbackBatch(job._id, job.fileName)}
                          className="px-2.5 py-1 text-[11px] font-medium text-rose-400 hover:bg-rose-500/10 border border-rose-500/30 rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Rollback Batch</span>
                        </button>
                      ) : (
                        <span className="text-slate-500 font-mono text-[11px]">—</span>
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
