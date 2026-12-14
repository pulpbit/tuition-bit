import { useState, useEffect, useMemo } from 'react';
import { X, Loader2, Plus, Trash2, Users } from 'lucide-react';
import { useAuth } from '@clerk/clerk-react';
import { API_URL } from '../lib/api';
import { indianMobileDigits } from '../lib/format';
import { BOARDS, STANDARDS, schoolOptionsWithSaved } from '../lib/studentOptions';
import { usePlan } from '../lib/plan';
import type { PlanInfo, Student } from '../types';

interface StudentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onPlanLimit?: (plan: PlanInfo, adding: number) => void;
  student?: Student | null;
  schoolOptions: string[];
}

interface ChildForm {
  id?: string;
  name: string;
  class_name: string;
  school: string;
  board: string;
  addingSchool?: boolean;
  status?: string;
}

const ADD_SCHOOL = '__add_school__';

const today = () => new Date().toISOString().split('T')[0];

const EMPTY = {
  name: '',
  whatsapp: '',
  monthly_fee: '',
  joining_date: today(),
};

const splitPipes = (value: string | null | undefined) =>
  String(value || '')
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean);

export default function StudentModal({ isOpen, onClose, onSuccess, onPlanLimit, student, schoolOptions }: StudentModalProps) {
  const { getToken } = useAuth();
  const { plan } = usePlan();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState(EMPTY);
  const [children, setChildren] = useState<ChildForm[]>([
    { name: '', class_name: '', school: '', board: '' },
  ]);
  const availableSchools = useMemo(
    () => schoolOptionsWithSaved([...schoolOptions, ...children.map((child) => child.school)]),
    [schoolOptions, children],
  );

  useEffect(() => {
    if (!isOpen) return;
    setError(null);

    if (!student) {
      setFormData({ ...EMPTY, joining_date: today() });
      setChildren([{ name: '', class_name: '', school: '', board: '' }]);
      return;
    }

    setFormData({
      name: student.name ?? '',
      whatsapp: indianMobileDigits(student.whatsapp ?? ''),
      monthly_fee: String(student.monthly_fee ?? ''),
      joining_date: String(student.joining_date ?? '').slice(0, 10),
    });

    if (student.members && student.members.length > 0) {
      setChildren(
        student.members.map((member) => ({
          id: member.id,
          name: member.name,
          class_name: member.class_name,
          school: member.school ?? student.school ?? '',
          board: member.board ?? '',
          addingSchool: !schoolOptions.some((school) => school.toLowerCase() === member.school?.toLowerCase()),
          status: member.status,
        })),
      );
    } else {
      const names = splitPipes(student.name);
      const classes = splitPipes(student.class_name);
      setChildren(
        (names.length > 0 ? names : ['']).map((name, index) => ({
          name,
          class_name: classes[index] || classes[classes.length - 1] || '',
          school: student.school ?? '',
          board: student.board ?? '',
        })),
      );
    }
  }, [student, isOpen, schoolOptions]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value;
    if (e.target.name === 'monthly_fee') {
      value = value.replace(/\D/g, '');
    } else if (e.target.name === 'whatsapp') {
      value = indianMobileDigits(value);
    }
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: value,
    }));
  };

  const updateChild = (index: number, patch: Partial<ChildForm>) => {
    setChildren((prev) => prev.map((child, i) => (i === index ? { ...child, ...patch } : child)));
  };

  const addChild = () => {
    setChildren((prev) => [...prev, { name: '', class_name: '', school: '', board: '' }]);
  };

  const removeChild = (index: number) => {
    setChildren((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validChildren = children.filter(
      (child) => child.name.trim() && child.class_name.trim() && child.school.trim(),
    );
    if (validChildren.length === 0) {
      setError('Add at least one child with a name, class, and school.');
      return;
    }

    const activeChildren = validChildren.filter((child) => (child.status || 'active') === 'active');
    const accountChildren = activeChildren.length > 0 ? activeChildren : validChildren;
    const activeClasses = accountChildren.map((child) => child.class_name.trim());
    const allClasses = validChildren.map((child) => child.class_name.trim());
    const accountName = formData.name.trim() || validChildren.map((child) => child.name.trim()).join(' | ');

    setLoading(true);
    try {
      const token = await getToken();
      const url = student ? `${API_URL}/api/students/${student.id}` : `${API_URL}/api/students`;
      const payload = {
        ...formData,
        school: accountChildren[0].school.trim(),
        board: accountChildren[0].board.trim(),
        monthly_fee: Number(formData.monthly_fee || 0),
        whatsapp: formData.whatsapp ? `+91${formData.whatsapp}` : '',
        name: accountName,
        class_name: (activeClasses.length > 0 ? activeClasses : allClasses).join(' | '),
        members: validChildren.map((child) => ({
          ...(child.id ? { id: child.id } : {}),
          name: child.name.trim(),
          class_name: child.class_name.trim(),
          school: child.school.trim(),
          board: child.board.trim(),
          status: child.status || 'active',
        })),
      };

      const request = (confirmDateChange: boolean) => fetch(url, {
        method: student ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...payload,
          ...(confirmDateChange ? { confirm_joining_date_change: true } : {}),
        }),
      });

      let res = await request(false);
      let data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.requires_confirmation) {
        if (!window.confirm(data.error || 'Changing the joining date may affect recorded payments. Continue?')) {
          return;
        }
        res = await request(true);
        data = await res.json().catch(() => ({}));
      }

      if (!res.ok) {
        if (res.status === 403 && (data.code === 'plan_limit' || data.error === 'plan_limit')) {
          onPlanLimit?.(data.plan, Number(data.adding || validChildren.length));
          setError(data.message || 'Your plan limit has been reached.');
          return;
        }
        setError(data.error || 'Could not save this student.');
        return;
      }

      onSuccess();
      onClose();
    } catch (err) {
      console.error(err);
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const countedNow = children.filter(
    (child) => ['active', 'on_leave'].includes(child.status || 'active'),
  ).length;
  const existingCounted = (student?.members || []).filter(
    (member) => ['active', 'on_leave'].includes(member.status),
  ).length;
  const extraSlots = Math.max(0, countedNow - existingCounted);
  const slotsAfter = (plan?.used ?? 0) + extraSlots;
  const overPlan = Boolean(plan && slotsAfter > plan.limit);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="animate-rise flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-ink-100 px-6 py-5">
          <div>
            <h2 className="font-display text-lg font-bold text-ink-900">
              {student ? 'Edit account' : 'Add new account'}
            </h2>
            <p className="text-xs text-ink-500">One family account, one negotiated monthly fee.</p>
          </div>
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

            <div>
              <label htmlFor="s-name" className="label">
                Family / account name <span className="font-normal text-ink-400 normal-case">(optional)</span>
              </label>
              <input
                id="s-name"
                name="name"
                value={formData.name}
                onChange={handleChange}
                className="input"
                placeholder={children.map((child) => child.name).filter(Boolean).join(' | ') || 'e.g. Ayaan | Farhan'}
              />
              <p className="mt-1.5 text-xs text-ink-400">Leave blank to use the children's names.</p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="label mb-0 flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" /> Children on this account
                </span>
                <button type="button" onClick={addChild} className="btn btn-secondary !px-2.5 !py-1 !text-xs">
                  <Plus className="h-3.5 w-3.5" /> Add child
                </button>
              </div>
              <p className="mt-1 text-xs text-ink-400">Enter each child’s school and board separately. Board is optional.</p>

              {plan && (
                <div className={`mt-2 flex items-start gap-2 rounded-xl px-3 py-2 text-xs ${
                  overPlan
                    ? 'bg-rose-50 font-semibold text-rose-700'
                    : 'bg-brand-50 text-brand-800'
                }`}>
                  <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {overPlan
                      ? `This would use ${slotsAfter} students but your ${plan.label} plan allows ${plan.limit}. Upgrade before saving.`
                      : `${plan.used} of ${plan.limit} students used on your ${plan.label} plan. This account adds ${countedNow}${extraSlots > 0 && extraSlots !== countedNow ? ` (${extraSlots} new)` : ''}.`}
                  </span>
                </div>
              )}

              <div className="mt-2 space-y-2">
                {children.map((child, index) => (
                  <div key={child.id || `new-${index}`} className="flex items-start gap-2 rounded-xl bg-ink-50 p-3">
                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                      <input
                        id={`child-name-${index}`}
                        value={child.name}
                        onChange={(e) => updateChild(index, { name: e.target.value })}
                        aria-label="Child name"
                        className="input col-span-2"
                        placeholder="Child name"
                        required
                      />
                      <select
                        id={`child-class-${index}`}
                        value={child.class_name}
                        onChange={(e) => updateChild(index, { class_name: e.target.value })}
                        className="input"
                        aria-label="Class"
                        required
                      >
                        <option value="">Select standard</option>
                        {child.class_name && !STANDARDS.includes(child.class_name) && (
                          <option value={child.class_name}>{child.class_name} (current)</option>
                        )}
                        {STANDARDS.map((standard) => (
                          <option key={standard} value={standard}>{standard}</option>
                        ))}
                      </select>
                      <select
                        id={`child-school-${index}`}
                        value={child.addingSchool ? ADD_SCHOOL : child.school}
                        onChange={(e) => {
                          const value = e.target.value;
                          updateChild(index, value === ADD_SCHOOL
                            ? { school: '', addingSchool: true }
                            : { school: value, addingSchool: false });
                        }}
                        className="input"
                        aria-label="School"
                        required
                      >
                        <option value="">Select school</option>
                        {child.school && !availableSchools.includes(child.school) && !child.addingSchool && (
                          <option value={child.school}>{child.school}</option>
                        )}
                        {availableSchools.map((school) => (
                          <option key={school} value={school}>{school}</option>
                        ))}
                        <option value={ADD_SCHOOL}>+ Add a school</option>
                      </select>
                      {child.addingSchool && (
                        <input
                          id={`child-school-${index}-new`}
                          value={child.school}
                          onChange={(e) => updateChild(index, { school: e.target.value })}
                          className="input col-span-2"
                          aria-label="New school name"
                          placeholder="Enter new school name"
                          required
                        />
                      )}
                      <select
                        id={`child-board-${index}`}
                        value={child.board}
                        onChange={(e) => updateChild(index, { board: e.target.value })}
                        className="input col-span-2"
                        aria-label="Board (optional)"
                      >
                        <option value="">Board (optional)</option>
                        {child.board && !BOARDS.includes(child.board) && (
                          <option value={child.board}>{child.board} (current)</option>
                        )}
                        {BOARDS.map((board) => (
                          <option key={board} value={board}>{board}</option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeChild(index)}
                      disabled={Boolean(child.id) || children.length === 1}
                      className="btn-icon shrink-0 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                      aria-label={`Remove ${child.name || 'child'}`}
                      title={child.id ? 'Use Promote → Left to keep this child’s history' : 'Remove'}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
              {student && (
                <p className="mt-1.5 text-xs text-ink-400">
                  To remove an existing child, use <strong>Promote → Left</strong> so their history stays intact.
                </p>
              )}
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="s-fee" className="label">Monthly fee (whole family)</label>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-ink-400">₹</span>
                  <input id="s-fee" required type="text" inputMode="numeric" pattern="[0-9]*" name="monthly_fee" value={formData.monthly_fee} onChange={handleChange} className="input pl-8" placeholder="0" />
                </div>
              </div>

              <div>
                <label htmlFor="s-whatsapp" className="label">WhatsApp <span className="font-normal text-ink-400 normal-case">(optional)</span></label>
                <div className="flex">
                  <span className="inline-flex items-center rounded-l-xl border border-r-0 border-ink-200 bg-ink-50 px-3 text-sm font-semibold text-ink-500">+91</span>
                  <input
                    id="s-whatsapp"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    name="whatsapp"
                    value={formData.whatsapp}
                    onChange={handleChange}
                    className="input rounded-l-none"
                    placeholder="98765 43210"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="s-joining" className="label">Joining date</label>
                <input
                  id="s-joining"
                  required
                  type="date"
                  max={today()}
                  name="joining_date"
                  value={formData.joining_date}
                  onChange={handleChange}
                  className="input"
                />
                <p className="mt-1.5 text-xs text-ink-400">
                  {student
                    ? 'Changing this date updates the original billing cycle. If paid cycles are affected, you will be asked to confirm.'
                    : 'Fees fall due on this date each month.'}
                </p>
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
            {loading ? 'Saving...' : student ? 'Save changes' : 'Add account'}
          </button>
        </div>
      </div>
    </div>
  );
}
