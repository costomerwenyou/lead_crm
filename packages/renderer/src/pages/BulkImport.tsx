import React, { useCallback, useEffect, useRef, useState } from 'react';
import { API_URL } from '../api';

// ── Types ─────────────────────────────────────────────────────────────────────

interface SchoolOption {
  _id: string;
  name: string;
  code: string;
  city?: string;
}

interface PreviewRow {
  rowNumber: number;
  studentName: string;
  dateOfEntry?: string;
  schoolNameRaw: string;
  address?: string;
  phone1?: string;
  phone2?: string;
  referralName?: string;
  classSection?: string;
  district?: string;
  fatherName?: string;
  remarks?: string;
  valid: boolean;
  duplicate: boolean;
  schoolId?: string;
  errors: string[];
}

interface PreviewResult {
  importId: string;
  filename: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  detectedColumns?: string[];
  unmappedSchoolNames: string[];
  rows: PreviewRow[];
}

interface ImportRecord {
  _id: string;
  filename: string;
  status: string;
  totalRows: number;
  importedRows: number;
  duplicateRows: number;
  invalidRows: number;
  failedRows: number;
  createdAt: string;
  completedAt?: string;
  initiatedBy?: { name: string; email: string };
  assignedEmployeeId?: { name: string; email: string };
}

interface Employee {
  _id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}

interface BulkImportProps {
  token: string;
  role: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const isManager = (role: string) => role === 'ADMIN' || role === 'SUPER_ADMIN';

function statusBadge(status: string) {
  const map: Record<string, string> = {
    PENDING: 'bg-yellow-100 text-yellow-800',
    PROCESSING: 'bg-blue-100 text-blue-800',
    COMPLETED: 'bg-green-100 text-green-800',
    FAILED: 'bg-red-100 text-red-800',
  };
  return (
    <span
      className={`inline-flex rounded-full px-2 text-xs font-semibold leading-5 ${map[status] ?? 'bg-slate-100 text-slate-600'}`}
    >
      {status}
    </span>
  );
}

type Step = 'upload' | 'mapping' | 'preview' | 'confirm' | 'result';

// ── Component ─────────────────────────────────────────────────────────────────

export default function BulkImport({ token, role }: BulkImportProps): React.JSX.Element {
  const canUse = isManager(role);

  const [step, setStep] = useState<Step>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [schoolQuery, setSchoolQuery] = useState('');
  const [schoolMapping, setSchoolMapping] = useState<Record<string, string>>({}); // name → id
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [showColumnMapping, setShowColumnMapping] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewPage, setPreviewPage] = useState(0);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [assignedEmployeeId, setAssignedEmployeeId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [importResult, setImportResult] = useState<ImportRecord | null>(null);
  const [history, setHistory] = useState<{ data: ImportRecord[]; total: number } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const PAGE_SIZE = 20;

  const apiBase = API_URL || '/api';

  // ── Data fetching ────────────────────────────────────────────────────────────

  const fetchSchools = useCallback(
    async (q: string) => {
      try {
        const res = await fetch(
          `${apiBase}/imports/schools/search?q=${encodeURIComponent(q)}&limit=20`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (res.ok) setSchools((await res.json()) as SchoolOption[]);
      } catch {
        /* ignore */
      }
    },
    [apiBase, token],
  );

  useEffect(() => {
    if (canUse) {
      void fetchSchools('');
    }
  }, [canUse, fetchSchools]);

  useEffect(() => {
    if (schoolQuery.length === 0) void fetchSchools('');
    else if (schoolQuery.length >= 2) void fetchSchools(schoolQuery);
  }, [schoolQuery, fetchSchools]);

  const fetchEmployees = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/employees?limit=200`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { data: Employee[] };
        setEmployees((data.data ?? []).filter((e) => e.isActive && e.role === 'EMPLOYEE'));
      }
    } catch {
      /* ignore */
    }
  }, [apiBase, token]);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/imports/history?limit=20`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setHistory((await res.json()) as { data: ImportRecord[]; total: number });
    } catch {
      /* ignore */
    }
  }, [apiBase, token]);

  // ── Step actions ─────────────────────────────────────────────────────────────

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setFile(f);
    setError('');
    setPreview(null);
  };

  const handlePreview = async () => {
    if (!file) {
      setError('Please select a file first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('schoolMapping', JSON.stringify(schoolMapping));
      if (Object.keys(columnMapping).length > 0) {
        form.append('columnMapping', JSON.stringify(columnMapping));
      }

      const res = await fetch(`${apiBase}/imports/preview`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({ message: 'Preview failed' }))) as {
          message?: string;
        };
        setError(body.message ?? 'Preview failed');
        return;
      }
      const data = (await res.json()) as PreviewResult;
      setPreview(data);
      setPreviewPage(0);

      // Auto-match unmapped school names by UDISE code (e.g. "SCHOOL ( 29130120813 )") or exact name
      const nextMapping: Record<string, string> = { ...schoolMapping };
      for (const rawName of data.unmappedSchoolNames) {
        if (nextMapping[rawName]) continue;
        const codeMatch = rawName.match(/\(\s*([A-Za-z0-9_-]+)\s*\)/);
        const extractedCode = codeMatch?.[1]?.toUpperCase();
        const found = schools.find(
          (s) =>
            (extractedCode && s.code?.toUpperCase() === extractedCode) ||
            s.name.trim().toLowerCase() === rawName.trim().toLowerCase(),
        );
        if (found) nextMapping[rawName] = found._id;
      }
      setSchoolMapping(nextMapping);

      // Pre-populate school mapping for detected schools that aren't yet mapped
      if (data.unmappedSchoolNames.length > 0) {
        setStep('mapping');
      } else {
        setStep('preview');
        await fetchEmployees();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleMappingDone = async () => {
    // Re-preview with updated school mapping
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('schoolMapping', JSON.stringify(schoolMapping));
      if (Object.keys(columnMapping).length > 0) {
        form.append('columnMapping', JSON.stringify(columnMapping));
      }

      const res = await fetch(`${apiBase}/imports/preview`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({ message: 'Preview failed' }))) as {
          message?: string;
        };
        setError(body.message ?? 'Preview failed');
        return;
      }
      const data = (await res.json()) as PreviewResult;
      setPreview(data);
      setPreviewPage(0);
      setStep('preview');
      await fetchEmployees();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!file || !preview) return;
    setLoading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('importId', preview.importId);
      form.append('schoolMapping', JSON.stringify(schoolMapping));
      if (assignedEmployeeId) form.append('assignedEmployeeId', assignedEmployeeId);
      if (Object.keys(columnMapping).length > 0) {
        form.append('columnMapping', JSON.stringify(columnMapping));
      }

      const res = await fetch(`${apiBase}/imports/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({ message: 'Import failed' }))) as {
          message?: string;
        };
        setError(body.message ?? 'Import failed');
        return;
      }
      const result = (await res.json()) as ImportRecord;
      setImportResult(result);
      setStep('result');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setStep('upload');
    setFile(null);
    setPreview(null);
    setImportResult(null);
    setSchoolMapping({});
    setColumnMapping({});
    setShowColumnMapping(false);
    setAssignedEmployeeId('');
    setError('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadTemplate = async (fmt: 'xlsx' | 'csv') => {
    setError('');
    try {
      const res = await fetch(`${apiBase}/imports/template/${fmt}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        window.dispatchEvent(new Event('auth:unauthorized'));
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setError(body.message ?? `Failed to download ${fmt.toUpperCase()} template.`);
        return;
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, `leads-import-template.${fmt}`);
    } catch (err) {
      setError((err as Error).message || `Failed to download ${fmt.toUpperCase()} template.`);
    }
  };

  const downloadErrors = async (id: string) => {
    setError('');
    try {
      const res = await fetch(`${apiBase}/imports/history/${id}/errors`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        window.dispatchEvent(new Event('auth:unauthorized'));
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setError(body.message ?? 'Failed to download error report.');
        return;
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, `import-errors-${id}.csv`);
    } catch (err) {
      setError((err as Error).message || 'Failed to download error report.');
    }
  };

  if (!canUse) {
    return (
      <div className="rounded-lg bg-red-50 p-6 text-red-700">
        Only Admins and Super Admins can perform bulk imports.
      </div>
    );
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  const previewRows = preview?.rows ?? [];
  const pageRows = previewRows.slice(previewPage * PAGE_SIZE, (previewPage + 1) * PAGE_SIZE);
  const totalPages = Math.ceil(previewRows.length / PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bulk Lead Import</h1>
          <p className="text-sm text-slate-500 mt-1">
            Import student enquiry leads from Excel or CSV files.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setShowHistory(true);
              void fetchHistory();
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Import History
          </button>
        </div>
      </div>

      {/* Template Downloads */}
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <p className="text-sm font-medium text-slate-700 mb-2">
          Download a template to prepare your data:
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => void downloadTemplate('xlsx')}
            className="rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700"
          >
            ⬇ Excel Template (.xlsx)
          </button>
          <button
            onClick={() => void downloadTemplate('csv')}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
          >
            ⬇ CSV Template (.csv)
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md bg-red-50 border border-red-200 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Step indicators */}
      <div className="flex gap-1 text-xs font-medium text-slate-500">
        {(['upload', 'mapping', 'preview', 'confirm', 'result'] as Step[]).map((s, i) => (
          <React.Fragment key={s}>
            <span className={step === s ? 'text-blue-600 font-semibold' : ''}>
              {i + 1}. {s.charAt(0).toUpperCase() + s.slice(1)}
            </span>
            {i < 4 && <span className="text-slate-300"> › </span>}
          </React.Fragment>
        ))}
      </div>

      {/* ── Step 1: Upload ── */}
      {step === 'upload' && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-800">Step 1 — Select File</h2>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={handleFileChange}
            className="block w-full text-sm text-slate-700 file:mr-4 file:rounded file:border-0 file:bg-blue-600 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-blue-700"
          />
          {file && (
            <p className="text-sm text-slate-600">
              Selected: <strong>{file.name}</strong> ({(file.size / 1024).toFixed(1)} KB)
            </p>
          )}
          <button
            onClick={() => void handlePreview()}
            disabled={!file || loading}
            className="rounded-md bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Parsing…' : 'Parse & Preview →'}
          </button>
        </div>
      )}

      {/* ── Step 2: School Mapping ── */}
      {step === 'mapping' && preview && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-800">Step 2 — Map School Names</h2>
          <p className="text-sm text-slate-600">
            The following school names from your file need to be matched to CRM schools:
          </p>
          <div className="mb-3">
            <input
              type="text"
              placeholder="Search CRM schools…"
              value={schoolQuery}
              onChange={(e) => setSchoolQuery(e.target.value)}
              className="w-full max-w-sm rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="space-y-3">
            {preview.unmappedSchoolNames.map((rawName) => (
              <div
                key={rawName}
                className="flex items-center gap-3 rounded-md border border-slate-200 p-3"
              >
                <span className="w-48 truncate text-sm font-medium text-slate-700" title={rawName}>
                  {rawName}
                </span>
                <span className="text-slate-400">→</span>
                <select
                  value={schoolMapping[rawName] ?? ''}
                  onChange={(e) =>
                    setSchoolMapping((prev) => ({ ...prev, [rawName]: e.target.value }))
                  }
                  className="flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
                >
                  <option value="">— Select CRM school —</option>
                  {schools.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name} ({s.code}){s.city ? ` — ${s.city}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => void handleMappingDone()}
              disabled={loading}
              className="rounded-md bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? 'Updating preview…' : 'Continue to Preview →'}
            </button>
            <button onClick={reset} className="text-sm text-slate-500 hover:text-slate-700">
              Start Over
            </button>
          </div>
        </div>
      )}

      {/* ── Step 3: Preview ── */}
      {step === 'preview' && preview && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-4">Step 3 — Preview</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 mb-4">
              {[
                { label: 'Total Rows', value: preview.totalRows, color: 'text-slate-700' },
                { label: '✓ Valid', value: preview.validRows, color: 'text-green-700' },
                { label: '⚠ Invalid', value: preview.invalidRows, color: 'text-red-700' },
                { label: '⟳ Duplicate', value: preview.duplicateRows, color: 'text-yellow-700' },
              ].map(({ label, value, color }) => (
                <div key={label} className="rounded-md border border-slate-200 p-3 text-center">
                  <div className={`text-2xl font-bold ${color}`}>{value}</div>
                  <div className="text-xs text-slate-500">{label}</div>
                </div>
              ))}
            </div>
            {preview.validRows === 0 && (
              <div className="rounded-md bg-yellow-50 border border-yellow-200 p-3 text-sm text-yellow-800">
                No valid rows to import. Fix validation errors and re-upload.
              </div>
            )}
          </div>

          {/* Column mapping override */}
          {preview.detectedColumns && preview.detectedColumns.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-700">Column Mapping</h3>
                  <p className="text-xs text-slate-500">
                    Columns are auto-detected. Adjust if headings in your file differ.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowColumnMapping(!showColumnMapping)}
                  className="text-xs font-medium text-blue-600 hover:text-blue-800"
                >
                  {showColumnMapping ? 'Hide Mapping ▲' : 'Customize Column Mapping ▼'}
                </button>
              </div>
              {showColumnMapping && (
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { key: 'studentName', label: 'Student Name *' },
                      { key: 'phone1', label: 'Mobile No (Primary) *' },
                      { key: 'schoolName', label: 'School Name *' },
                      { key: 'district', label: 'District Names' },
                      { key: 'fatherName', label: 'Father Name' },
                      { key: 'remarks', label: 'Remarks' },
                      { key: 'phone2', label: 'Phone No. 2 (Alt)' },
                      { key: 'dateOfEntry', label: 'Date of Entry' },
                      { key: 'address', label: 'Home Address' },
                      { key: 'referralName', label: 'Referred Student' },
                      { key: 'classSection', label: 'Class & Section' },
                    ].map(({ key, label }) => (
                      <div key={key}>
                        <label className="block text-xs text-slate-500 mb-1">{label}</label>
                        <select
                          value={columnMapping[key] ?? ''}
                          onChange={(e) =>
                            setColumnMapping({ ...columnMapping, [key]: e.target.value })
                          }
                          className="w-full rounded border border-slate-300 p-1.5 text-xs focus:border-blue-500 focus:outline-none"
                        >
                          <option value="">(Auto-detect)</option>
                          {preview.detectedColumns?.map((col) => (
                            <option key={col} value={col}>
                              {col}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 text-right">
                    <button
                      type="button"
                      onClick={() => void handleMappingDone()}
                      disabled={loading}
                      className="rounded bg-slate-700 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      Apply & Re-analyze
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Employee assignment */}
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-slate-700 mb-2">
              Step 4 — Assign Employee (optional)
            </h3>
            <select
              value={assignedEmployeeId}
              onChange={(e) => setAssignedEmployeeId(e.target.value)}
              className="w-full max-w-sm rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="">— No employee assignment —</option>
              {employees.map((e) => (
                <option key={e._id} value={e._id}>
                  {e.name} ({e.email})
                </option>
              ))}
            </select>
          </div>

          {/* Preview table */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  {[
                    'Row',
                    'Status',
                    'District',
                    'School',
                    'Student',
                    'Father Name',
                    'Mobile No',
                    'Remarks',
                    'Issues',
                  ].map((h) => (
                    <th
                      key={h}
                      className="px-3 py-2 text-left text-xs font-semibold text-slate-600"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={row.duplicate ? 'bg-yellow-50' : row.valid ? '' : 'bg-red-50'}
                  >
                    <td className="px-3 py-2 text-slate-500">{row.rowNumber}</td>
                    <td className="px-3 py-2">
                      {row.duplicate ? (
                        <span className="text-xs font-semibold text-yellow-700 bg-yellow-100 rounded-full px-2 py-0.5">
                          Duplicate
                        </span>
                      ) : row.valid ? (
                        <span className="text-xs font-semibold text-green-700 bg-green-100 rounded-full px-2 py-0.5">
                          Valid
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-red-700 bg-red-100 rounded-full px-2 py-0.5">
                          Invalid
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{row.district ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{row.schoolNameRaw}</td>
                    <td className="px-3 py-2 font-medium text-slate-800">
                      {row.studentName || <em className="text-slate-400">empty</em>}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{row.fatherName ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{row.phone1 ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{row.remarks ?? '—'}</td>
                    <td className="px-3 py-2 text-xs text-red-600">{row.errors.join('; ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center gap-3 text-sm text-slate-600">
              <button
                onClick={() => setPreviewPage((p) => Math.max(0, p - 1))}
                disabled={previewPage === 0}
                className="rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-40"
              >
                ← Prev
              </button>
              <span>
                Page {previewPage + 1} of {totalPages}
              </span>
              <button
                onClick={() => setPreviewPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={previewPage === totalPages - 1}
                className="rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-40"
              >
                Next →
              </button>
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={() => void handleConfirm()}
              disabled={loading || preview.validRows === 0}
              className="rounded-md bg-green-600 px-5 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
            >
              {loading ? 'Importing…' : `Import ${preview.validRows} Valid Rows →`}
            </button>
            <button onClick={reset} className="text-sm text-slate-500 hover:text-slate-700">
              Start Over
            </button>
          </div>
        </div>
      )}

      {/* ── Step: Result ── */}
      {step === 'result' && importResult && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-800">Import Complete</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: '✓ Imported', value: importResult.importedRows, color: 'text-green-700' },
              {
                label: '⟳ Duplicates Skipped',
                value: importResult.duplicateRows,
                color: 'text-yellow-700',
              },
              {
                label: '✗ Invalid Skipped',
                value: importResult.invalidRows,
                color: 'text-red-700',
              },
              { label: '⚡ Failed', value: importResult.failedRows, color: 'text-red-800' },
            ].map(({ label, value, color }) => (
              <div key={label} className="rounded-md border border-slate-200 p-3 text-center">
                <div className={`text-2xl font-bold ${color}`}>{value}</div>
                <div className="text-xs text-slate-500">{label}</div>
              </div>
            ))}
          </div>
          <div className="flex gap-3">
            {(importResult.invalidRows > 0 ||
              importResult.duplicateRows > 0 ||
              importResult.failedRows > 0) && (
                <button
                  onClick={() => void downloadErrors(importResult._id)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  ⬇ Download Error Report
                </button>
              )}
            <button
              onClick={reset}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Import Another File
            </button>
          </div>
        </div>
      )}

      {/* ── History Modal ── */}
      {showHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="relative max-h-[85dvh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-slate-800">Import History</h2>
              <button
                onClick={() => setShowHistory(false)}
                className="text-slate-400 hover:text-slate-600 text-xl"
              >
                ×
              </button>
            </div>
            <div className="overflow-x-auto">
              {!history ? (
                <div className="p-8 text-center text-slate-500">Loading…</div>
              ) : history.data.length === 0 ? (
                <div className="p-8 text-center text-slate-500">No imports yet.</div>
              ) : (
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      {['File', 'Status', 'Imported', 'Dupes', 'Invalid', 'By', 'Date', ''].map(
                        (h) => (
                          <th
                            key={h}
                            className="px-3 py-2 text-left text-xs font-semibold text-slate-600"
                          >
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.data.map((imp) => (
                      <tr key={imp._id}>
                        <td
                          className="px-3 py-2 text-slate-700 max-w-[160px] truncate"
                          title={imp.filename}
                        >
                          {imp.filename}
                        </td>
                        <td className="px-3 py-2">{statusBadge(imp.status)}</td>
                        <td className="px-3 py-2 text-green-700 font-semibold">
                          {imp.importedRows}
                        </td>
                        <td className="px-3 py-2 text-yellow-700">{imp.duplicateRows}</td>
                        <td className="px-3 py-2 text-red-700">{imp.invalidRows}</td>
                        <td className="px-3 py-2 text-slate-500 text-xs">
                          {imp.initiatedBy?.name ?? '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-500 text-xs">
                          {new Date(imp.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-3 py-2">
                          {(imp.invalidRows > 0 || imp.duplicateRows > 0 || imp.failedRows > 0) && (
                            <button
                              onClick={() => void downloadErrors(imp._id)}
                              className="text-xs text-blue-600 hover:underline"
                            >
                              Errors
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="border-t border-slate-200 px-6 py-3 text-right">
              <button
                onClick={() => setShowHistory(false)}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
