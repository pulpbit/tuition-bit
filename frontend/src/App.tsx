import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { SignedIn, SignedOut } from '@clerk/clerk-react';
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
import AdminOverview from './pages/admin/AdminOverview';
import AdminTutors from './pages/admin/AdminTutors';
import AdminTutorDetail from './pages/admin/AdminTutorDetail';
import RequireAdmin from './components/RequireAdmin';
import TutorOnly from './components/TutorOnly';
import { AdminAccessProvider, useAdminAccess } from './lib/admin';

/** Signed-in entry point: admins belong in the panel, tutors on their dashboard. */
function HomeRedirect() {
  const { isAdmin, loading } = useAdminAccess();

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-ink-100">
        <div className="card h-32 w-full max-w-md" />
      </div>
    );
  }

  return <Navigate to={isAdmin ? '/admin' : '/dashboard'} replace />;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={
            <>
              <SignedOut>
                <LandingPage />
              </SignedOut>
              <SignedIn>
                <AdminAccessProvider>
                  <HomeRedirect />
                </AdminAccessProvider>
              </SignedIn>
            </>
          }
        />

        <Route
          element={
            <SignedIn>
              <AdminAccessProvider>
                <DashboardLayout />
              </AdminAccessProvider>
            </SignedIn>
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
      </Routes>
    </BrowserRouter>
  );
}

export default App;
