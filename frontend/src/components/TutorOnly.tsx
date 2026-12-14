import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAdminAccess } from '../lib/admin';

/**
 * Admin accounts are platform staff. They must never land on a tutor screen
 * (students, fees, reminders) because those now carry plan limits and belong to
 * a tuition workspace. Send them straight to the admin panel.
 */
export default function TutorOnly({ children }: { children: ReactNode }) {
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

  if (isAdmin) return <Navigate to="/admin" replace />;

  return <>{children}</>;
}
