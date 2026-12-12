import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAdminAccess } from '../lib/admin';

export default function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAdmin, loading } = useAdminAccess();

  if (loading) {
    return (
      <div className="page space-y-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="card h-36 w-full" />
        ))}
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="page">
        <div className="card empty-state">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-amber-50 text-amber-600">
            <ShieldAlert className="h-7 w-7" />
          </span>
          <div>
            <p className="font-display text-lg font-bold text-ink-900">Admin access required</p>
            <p className="mt-1 max-w-sm text-sm text-ink-500">
              This area is limited to platform administrators. Switch to the owner account or ask
              an admin to add your email.
            </p>
          </div>
          <Link to="/dashboard" className="btn btn-secondary">Back to dashboard</Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
