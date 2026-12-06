export interface Student {
  id: string;
  name: string;
  class_name: string;
  school: string;
  board?: string | null;
  whatsapp?: string | null;
  monthly_fee: number;
  joining_date: string;
  created_at?: string;
}

export type PaymentMode = 'Cash' | 'Online';

export interface Payment {
  id: string;
  student_id: string;
  amount: number;
  payment_date: string;
  /** Normalised to `YYYY-MM`. Legacy rows may read "October 2026". */
  billing_period: string;
  payment_mode?: PaymentMode | null;
  notes?: string | null;
  created_at?: string;
}

export type FeeStatus = 'PAID' | 'PENDING' | 'OVERDUE';

export interface FeeRow {
  student_id: string;
  name: string;
  class_name: string;
  monthly_fee: number;
  months_passed: number;
  total_paid: number;
  paid_months: number;
  pending_months: number;
  status: FeeStatus;
}

export type AttendanceStatus = 'present' | 'absent';

export interface AttendanceRow {
  student_id: string;
  name: string;
  class_name: string;
  status: AttendanceStatus | null;
}

export interface TrendPoint {
  month: string;
  cash: number;
  online: number;
  total: number;
}

export interface Metrics {
  totalStudents: number;
  activeStudents: number;
  feeCollected: number;
  feeCollectedCash: number;
  feeCollectedOnline: number;
  feeDue: number;
  overdue: number;
  month: string;
  collectionTrend: TrendPoint[];
}

export interface Reminder {
  id: string;
  student_id: string;
  student_name: string;
  whatsapp: string | null;
  message: string;
  reminder_number: number;
  created_at: string;
  status: string;
}