import { useState, useEffect } from 'react';
import { X, Loader2 } from 'lucide-react';
import { useAuth } from '@clerk/clerk-react';
import { API_URL } from '../lib/api';
import type { Student } from '../types';

interface StudentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  student?: Student | null;
}

const EMPTY = {
  name: '',
  class_name: '',
  school: '',
  board: '',
  whatsapp: '',
  monthly_fee: 0,
  joining_date: new Date().toISOString().split('T')[0],
};

export default function StudentModal({ isOpen, onClose, onSuccess, student }: StudentModalProps) {
  const { getToken } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState(EMPTY);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setFormData(
        student
          ? {
              name: student.name ?? '',
              class_name: student.class_name ?? '',
              school: student.school ?? '',
              board: student.board ?? '',
              whatsapp: student.whatsapp ?? '',
              monthly_fee: Number(student.monthly_fee) || 0,
              joining_date: String(student.joining_date ?? '').slice(0, 10),
            }
          : EMPTY,
      );
    }
  }, [student, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const url = student ? `${API_URL}/api/students/${student.id}` : `${API_URL}/api/students`;
      const res = await fetch(url, {
        method: student ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(formData),
      });

      if (res.ok) {
        onSuccess();
        onClose();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Could not save this student.');
      }
    } catch (err) {
      console.error(err);
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.type === 'number' ? Number(e.target.value) : e.target.value,
    }));
  };

  const today = new Date().toISOString().split('T')[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="animate-rise flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-ink-100 px-6 py-5">
          <h2 className="font-display text-lg font-bold text-ink-900">
            {student ? 'Edit student' : 'Add new student'}
          </h2>
          <button onClick={onClose} className="btn-icon -mr-2" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form id="student-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto">
          <div className="space-y-5 px-6 py-5">
            {error && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                {error}
              </div>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="s-name" className="label">Full name</label>
                <input id="s-name" required name="name" value={formData.name} onChange={handleChange} className="input" placeholder="e.g. Aarav Sharma" />
              </div>

              <div>
                <label htmlFor="s-class" className="label">Class / grade</label>
                <input id="s-class" required name="class_name" value={formData.class_name} onChange={handleChange} className="input" placeholder="e.g. 10th" />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="s-school" className="label">School</label>
                <input id="s-school" required name="school" value={formData.school} onChange={handleChange} className="input" placeholder="e.g. Delhi Public School" />
              </div>

              <div>
                <label htmlFor="s-board" className="label">Board <span className="font-normal text-ink-400 normal-case">(optional)</span></label>
                <input id="s-board" name="board" value={formData.board} onChange={handleChange} className="input" placeholder="e.g. CBSE" />
              </div>

              <div>
                <label htmlFor="s-whatsapp" className="label">WhatsApp <span className="font-normal text-ink-400 normal-case">(optional)</span></label>
                <input id="s-whatsapp" type="tel" name="whatsapp" value={formData.whatsapp} onChange={handleChange} className="input" placeholder="+91 98765 43210" />
              </div>

              <div>
                <label htmlFor="s-fee" className="label">Monthly fee</label>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-ink-400">₹</span>
                  <input id="s-fee" required type="number" min="0" name="monthly_fee" value={formData.monthly_fee} onChange={handleChange} className="input pl-8" />
                </div>
              </div>

              <div>
                <label htmlFor="s-joining" className="label">Joining date</label>
                <input id="s-joining" required type="date" max={today} name="joining_date" value={formData.joining_date} onChange={handleChange} className="input" />
                <p className="mt-1.5 text-xs text-ink-400">Fees fall due on this date each month.</p>
              </div>
            </div>
          </div>
        </form>

        <div className="flex gap-3 border-t border-ink-100 bg-ink-50 px-6 py-4">
          <button onClick={onClose} type="button" className="btn btn-secondary flex-1">
            Cancel
          </button>
          <button form="student-form" type="submit" disabled={loading} className="btn btn-primary flex-1">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {loading ? 'Saving...' : student ? 'Save changes' : 'Add student'}
          </button>
        </div>
      </div>
    </div>
  );
}