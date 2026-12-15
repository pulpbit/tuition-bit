export type AccountStatus = 'active' | 'on_leave' | 'left';
export type MemberStatus = 'active' | 'on_leave' | 'left' | 'graduated';

export interface Member {
  id: string;
  student_id: string;
  name: string;
  class_name: string;
  school: string;
  board?: string | null;
  status: MemberStatus;
  joined_on?: string | null;
  left_on?: string | null;
  notes?: string | null;
}

export interface Enrollment {
  id: string;
  student_id: string;
  start_date: string;
  end_date?: string | null;
  end_reason?: 'leave' | 'left' | 'promoted' | 'closed' | null;
  monthly_fee: number;
  class_snapshot?: string | null;
  expected_return_date?: string | null;
  promotion_batch_id?: string | null;
  review_status: 'confirmed' | 'needs_review';
  review_note?: string | null;
  notes?: string | null;
}

export interface LedgerCycle {
  key: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  fee: number;
  enrollmentId: string;
  paid: boolean;
  paymentId?: string;
  status: 'paid' | 'pending' | 'overdue';
  current: boolean;
  /** True once the cycle has fully elapsed and the fee is outstanding. */
  due: boolean;
  previous: boolean;
}

export interface CycleSummary {
  key: string;
  start: string;
  end: string;
  label: string;
  fee: number;
  status: string;
  due: boolean;
}

export interface LedgerSummary {
  cycles: LedgerCycle[];
  unpaid: LedgerCycle[];
  payable: LedgerCycle[];
  dueCycles: LedgerCycle[];
  previousDue: number;
  currentDue: number;
  totalDue: number;
  dueMonths: number;
  paidMonths: number;
  monthsPassed: number;
  totalPaid: number;
  status: FeeStatus;
  monthlyFee: number;
  oldestUnpaid: LedgerCycle | null;
  currentCycle: LedgerCycle | null;
  unappliedPayments: Payment[];
  hasReviewEnrollment: boolean;
}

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
  status?: AccountStatus | null;
  archived_at?: string | null;
  reminder_count?: number;
  last_reminder_at?: string | null;
  members?: Member[];
  enrollments?: Enrollment[];
  ledger?: LedgerSummary;
  accountStatus?: AccountStatus;
  reviewStatus?: 'confirmed' | 'needs_review';
}

export type PaymentMode = 'Cash' | 'Online';

export interface Payment {
  id: string;
  student_id: string;
  amount: number;
  payment_date: string;
  /** Legacy rows may read "October 2026"; new rows are the cycle start date. */
  billing_period: string;
  billing_month?: string | null;
  /** Start date of the billing cycle this payment settles (`YYYY-MM-DD`). */
  cycle_key?: string | null;
  payment_mode?: PaymentMode | null;
  notes?: string | null;
  voided_at?: string | null;
  voided_reason?: string | null;
  created_at?: string;
}

export type FeeStatus = 'PAID' | 'PENDING' | 'OVERDUE';

export interface FeeRow {
  student_id: string;
  name: string;
  class_name: string;
  school?: string;
  whatsapp?: string | null;
  monthly_fee: number;
  joining_date: string;
  months_passed: number;
  total_paid: number;
  paid_months: number;
  pending_months: number;
  status: FeeStatus;
  previous_due: number;
  current_due: number;
  due_amount: number;
  oldest_due_cycle: CycleSummary | null;
  current_cycle: CycleSummary | null;
  account_status: AccountStatus;
  review_status: 'confirmed' | 'needs_review';
  member_count: number;
  members: Array<{ id: string; name: string; class_name: string; status: MemberStatus }>;
  unpaid_cycles: CycleSummary[];
  reminder_count?: number;
  last_reminder_at?: string | null;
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
  onLeaveStudents: number;
  leftStudents: number;
  feeCollected: number;
  feeCollectedCash: number;
  feeCollectedOnline: number;
  feeDue: number;
  overdue: number;
  pending: number;
  reviewCount: number;
  month: string;
  collectionTrend: TrendPoint[];
  engine?: 'legacy' | 'enrollment';
}

export interface Reminder {
  id: string;
  student_id: string;
  student_name: string;
  whatsapp: string | null;
  message: string;
  reminder_number: number;
  billing_month?: string | null;
  period_start?: string;
  period_end?: string;
  due_date?: string;
  monthly_fee?: number;
  created_at: string;
  sent_at?: string | null;
  cleared_at?: string | null;
  status: string;
  source?: string;
}

export interface FeedbackItem {
  id: string;
  user_id: string;
  org_id?: string | null;
  user_email?: string | null;
  user_name?: string | null;
  category: string;
  message: string;
  page_path?: string | null;
  status: 'new' | 'reviewing' | 'resolved';
  admin_reply?: string | null;
  replied_at?: string | null;
  created_at: string;
  updated_at?: string;
}

/* ------------------------------------------------------------------ */
/* Plans, settings and notifications                                   */
/* ------------------------------------------------------------------ */

export type PlanKey = 'free' | 'starter' | 'growth' | 'pro' | 'custom';
export type PlanStatus = 'free' | 'active' | 'expired' | 'cancelled';

export interface PlanCatalogEntry {
  key: Exclude<PlanKey, 'custom'>;
  label: string;
  price: number;
  limit: number;
  blurb: string;
}

export interface PlanInfo {
  plan: string;
  label: string;
  price: number;
  status: PlanStatus;
  limit: number;
  used: number;
  accounts: number;
  remaining: number;
  overLimit: boolean;
  startedAt: string | null;
  expiresAt: string | null;
  daysLeft: number | null;
  note: string | null;
}

export interface AccountSettings {
  plan: PlanInfo;
  catalog: PlanCatalogEntry[];
  display_name: string;
  directory_name: string;
  reminder_delay_days: number;
  reminder_template: string | null;
  default_template: string;
  using_default_template: boolean;
  notify_push: boolean;
  onboarding_completed_at: string | null;
}

export interface PlanEvent {
  id: string;
  action: string;
  from_plan: string | null;
  to_plan: string | null;
  student_limit: number | null;
  expires_at: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface PushStatus {
  configured: boolean;
  subscribed: boolean;
  devices: number;
  enabled: boolean;
}

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */

export interface AdminTutorCounts {
  students: number;
  children?: number;
  activeStudents: number;
  onLeaveStudents: number;
  leftStudents: number;
  collected: number;
  collectedThisMonth: number;
  outstanding?: number;
}

export interface AdminTutor {
  id: string;
  type: 'user' | 'org' | 'unknown';
  name: string;
  email: string | null;
  imageUrl: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
  lastSeenAt: string | null;
  membersCount: number;
  lastPaymentAt: string | null;
  lastActivityAt: string | null;
  plan: string | null;
  planStatus?: PlanStatus;
  planLimit?: number;
  planExpiresAt?: string | null;
  planPrice?: number;
  planNote?: string | null;
  billingEngine: string | null;
  hasData: boolean;
  counts: AdminTutorCounts;
}

export interface AdminTutorList {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  tutors: AdminTutor[];
}

export interface AdminPlanHistory {
  months: Array<{ month: string; mrr: number; paid: number }>;
  recent: Array<{
    id: string;
    tutorId: string;
    tutorName: string;
    action: string;
    fromPlan: string | null;
    toPlan: string | null;
    expiresAt: string | null;
    createdAt: string | null;
  }>;
  catalog: Array<{ key: string; label: string; price: number; limit: number }>;
}

export interface AdminOverview {
  tutors: {
    total: number;
    withData: number;
    newThisMonth: number;
    organizations: number;
    paid?: number;
    free?: number;
    expired?: number;
    expiringSoon?: number;
    mrr?: number;
    plans?: Record<string, number>;
    expiring?: Array<{
      id: string;
      name: string;
      email: string | null;
      plan: string;
      planLimit: number;
      expiresAt: string;
      daysLeft: number;
    }>;
  };
  students: {
    total: number;
    children?: number;
    active: number;
    onLeave: number;
    left: number;
  };
  payments: {
    collectedAllTime: number;
    collectedThisMonth: number;
  };
  feedback: {
    total: number;
    new: number;
  };
  month: string;
  generatedAt: string;
}

export interface AdminTutorStudent {
  id: string;
  name: string;
  class_name: string;
  school: string;
  monthly_fee: number;
  joining_date: string;
  status: AccountStatus;
  due: number;
  ledgerStatus: FeeStatus;
  reviewStatus: 'confirmed' | 'needs_review';
}

export interface AdminTutorMember {
  id: string;
  name: string;
  email: string | null;
  role: string;
  imageUrl: string | null;
}

export interface AdminTutorPayment {
  id: string;
  amount: number;
  payment_date: string;
  payment_mode: string | null;
  student_name: string;
}

export interface AdminTutorFeedback {
  id: string;
  category: string;
  message: string;
  status: 'new' | 'reviewing' | 'resolved';
  user_email: string | null;
  user_name: string | null;
  created_at: string;
}

export interface AdminTutorDetail {
  tutor: AdminTutor & { counts: AdminTutorCounts & { outstanding?: number } };
  plan?: PlanInfo;
  plan_catalog?: PlanCatalogEntry[];
  plan_events?: PlanEvent[];
  members: AdminTutorMember[];
  students: AdminTutorStudent[];
  payments: AdminTutorPayment[];
  feedback: AdminTutorFeedback[];
}
