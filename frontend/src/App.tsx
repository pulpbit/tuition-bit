import type { ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from '@clerk/clerk-react';
import DashboardLayout from './layouts/DashboardLayout';
import Dashboard from './pages/Dashboard';
import StudentsList from './pages/StudentsList';
import StudentDetails from './pages/StudentDetails';
import Attendance from './pages/Attendance';
import FeesList from './pages/FeesList';
import Reminders from './pages/Reminders';
import PromotionWizard from './pages/PromotionWizard';
import SetupReview from './pages/SetupReview';
import Settings from './pages/Settings';
import FeedbackInbox from './pages/FeedbackInbox';
import LandingPage from './pages/Landing';
import AuthPage from './pages/AuthPage';
import { PrivacyPage, TermsPage } from './pages/Legal';
import AdminOverview from './pages/admin/AdminOverview';
import AdminTutors from './pages/admin/AdminTutors';
import AdminTutorDetail from './pages/admin/AdminTutorDetail';
import RequireAdmin from './components/RequireAdmin';
import TutorOnly from './components/TutorOnly';
import { AdminAccessProvider } from './lib/admin';

/**
 * Every app route needs a session. Signed-out visitors are sent to the
 * dedicated Clerk sign-in screen instead of seeing a blank layout.
 */
function RequireSignedIn({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();

  if (!isLoaded) {
    return (
      <div className="grid min-h-screen place-items-center bg-ink-100">
        <div className="card h-32 w-full max-w-md" />
      </div>
    );
  }

  if (!isSignedIn) return <Navigate to="/sign-in" replace />;

  return <>{children}</>;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public marketing + legal pages: always visible, even when signed in. */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/sign-in/*" element={<AuthPage mode="sign-in" />} />
        <Route path="/sign-up/*" element={<AuthPage mode="sign-up" />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />

        {/* App shell: signed in only. */}
        <Route
          element={
            <RequireSignedIn>
              <AdminAccessProvider>
                <DashboardLayout />
              </AdminAccessProvider>
            </RequireSignedIn>
          }
        >
          <Route path="/dashboard" element={<TutorOnly><Dashboard /></TutorOnly>} />
          <Route path="/students" element={<TutorOnly><StudentsList /></TutorOnly>} />
          <Route path="/students/:id" element={<TutorOnly><StudentDetails /></TutorOnly>} />
          <Route path="/fees" element={<TutorOnly><FeesList /></TutorOnly>} />
          <Route path="/attendance" element={<TutorOnly><Attendance /></TutorOnly>} />
          <Route path="/reminders" element={<TutorOnly><Reminders /></TutorOnly>} />
          <Route path="/promotions" element={<TutorOnly><PromotionWizard /></TutorOnly>} />
          <Route path="/setup/review" element={<TutorOnly><SetupReview /></TutorOnly>} />
          <Route path="/settings" element={<TutorOnly><Settings /></TutorOnly>} />

          <Route path="/admin" element={<RequireAdmin><AdminOverview /></RequireAdmin>} />
          <Route path="/admin/tutors" element={<RequireAdmin><AdminTutors /></RequireAdmin>} />
          <Route path="/admin/tutors/:id" element={<RequireAdmin><AdminTutorDetail /></RequireAdmin>} />
          <Route path="/admin/feedback" element={<RequireAdmin><FeedbackInbox /></RequireAdmin>} />
          <Route path="/feedback/inbox" element={<Navigate to="/admin/feedback" replace />} />
        </Route>

        {/* Unknown URLs land on the sales page. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
