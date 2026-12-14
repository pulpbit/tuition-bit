import { useState, useRef } from 'react';
import { X, Upload, FileJson, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '@clerk/clerk-react';
import { API_URL } from '../lib/api';
import type { PlanInfo } from '../types';

interface BulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onPlanLimit?: (plan: PlanInfo, adding: number) => void;
}

const SAMPLE = `[
  {
    "name": "Sharma Family",
    "members": [
      {
        "name": "Aarav Sharma",
        "class_name": "10th",
        "school": "Delhi Public School",
        "board": "CBSE"
      },
      {
        "name": "Anika Sharma",
        "class_name": "8th",
        "school": "St Mary's High",
        "board": "ICSE"
      }
    ],
    "whatsapp": "+919876543210",
    "monthly_fee": 3500,
    "joining_date": "2026-01-15"
  }
]`;

export default function BulkImportModal({ isOpen, onClose, onSuccess, onPlanLimit }: BulkImportModalProps) {
  const { getToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; count: number } | null>(null);

  if (!isOpen) return null;

  const reset = () => {
    setText('');
    setFileName(null);
    setError(null);
    setResult(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    setError(null);
    const reader = new FileReader();
    reader.onload = () => setText(String(reader.result ?? ''));
    reader.onerror = () => setError('Could not read that file.');
    reader.readAsText(file);
  };

  const handleImport = async () => {
    let students: unknown;
    try {
      students = JSON.parse(text);
      if (!Array.isArray(students)) throw new Error('Root must be an array');
      if (students.length === 0) throw new Error('Array is empty');
    } catch (err) {
      setError(err instanceof Error ? `${err.message}. Expected a JSON array of students.` : 'Invalid JSON.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/students/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ students }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setResult(data);
        onSuccess();
      } else if (res.status === 403 && (data.code === 'plan_limit' || data.error === 'plan_limit')) {
        onPlanLimit?.(data.plan, Number(data.adding || 0));
        setError(data.message || 'Your plan limit has been reached.');
      } else {
        setError(data.error || 'Import failed.');
      }
    } catch (err) {
      console.error(err);
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && handleClose()}
    >
      <div className="animate-rise flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-ink-100 px-6 py-5">
          <div>
            <h2 className="font-display text-lg font-bold text-ink-900">Bulk import students</h2>
            <p className="text-xs text-ink-500">Paste or upload a JSON array</p>
          </div>
          <button onClick={handleClose} className="btn-icon -mr-2" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {result ? (
            <div className="empty-state">
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <div>
                <p className="font-display text-lg font-bold text-ink-900">{result.message}</p>
                <p className="mt-1 text-sm text-ink-500">{result.count} student(s) added to your list.</p>
              </div>
              <button onClick={handleClose} className="btn btn-primary mt-1">
                Done
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {error && (
                <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {error}
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink-200 px-4 py-3.5 text-sm font-medium text-ink-600 transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700">
                  <Upload className="h-4 w-4" />
                  {fileName ?? 'Upload JSON file'}
                  <input ref={fileInputRef} type="file" accept=".json,application/json" onChange={handleFile} className="hidden" />
                </label>
                <button
                  onClick={() => setText(SAMPLE)}
                  className="btn btn-secondary shrink-0"
                  type="button"
                >
                  <FileJson className="h-4 w-4" /> Use sample
                </button>
              </div>

              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={SAMPLE}
                rows={12}
                spellCheck={false}
                aria-label="Student JSON"
                className="input resize-none font-mono text-xs leading-relaxed"
              />

              <dl className="grid gap-3 rounded-xl bg-ink-50 p-4 text-xs sm:grid-cols-2">
                <div>
                  <dt className="font-bold text-ink-800">Required</dt>
                  <dd className="mt-1 text-ink-600">
                    name, members (each needs name, class_name, school), monthly_fee, joining_date
                  </dd>
                </div>
                <div>
                  <dt className="font-bold text-ink-800">Optional</dt>
                  <dd className="mt-1 text-ink-600">
                    members[*].board, whatsapp. Older imports with family-level class_name/school/board still work.
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>

        {!result && (
          <div className="flex gap-3 border-t border-ink-100 bg-ink-50 px-6 py-4">
            <button onClick={handleClose} type="button" className="btn btn-secondary flex-1">
              Cancel
            </button>
            <button
              onClick={handleImport}
              disabled={loading || !text.trim()}
              className="btn btn-primary flex-1"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {loading ? 'Importing...' : 'Import students'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}