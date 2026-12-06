import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { SignedIn, SignedOut, SignIn } from '@clerk/clerk-react';
import { GraduationCap, Wallet, CalendarCheck, BellRing, Sparkles } from 'lucide-react';
import DashboardLayout from './layouts/DashboardLayout';
import Dashboard from './pages/Dashboard';
import StudentsList from './pages/StudentsList';
import StudentDetails from './pages/StudentDetails';
import Attendance from './pages/Attendance';
import FeesList from './pages/FeesList';
import Reminders from './pages/Reminders';
import PromotionWizard from './pages/PromotionWizard';
import SetupReview from './pages/SetupReview';
import FeedbackInbox from './pages/FeedbackInbox';

const highlights = [
  { icon: Wallet, title: 'Fees & payments', text: 'Record cash or online payments and always know what is still due.' },
  { icon: CalendarCheck, title: 'Attendance', text: 'Mark the daily register in a couple of taps and save it in one go.' },
  { icon: BellRing, title: 'WhatsApp reminders', text: 'Automatic fee reminders written in Hindi and English, ready to send.' },
];

function LandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-16 px-6 py-16 lg:grid-cols-2 lg:py-24">
        {/* Pitch */}
        <div className="animate-rise">
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 ring-1 ring-brand-100">
            <Sparkles className="h-3.5 w-3.5" />
            Built for Indian tutors
          </div>

          <h1 className="mt-6 font-display text-4xl leading-[1.05] font-extrabold tracking-tight text-ink-900 sm:text-5xl lg:text-6xl">
            Run your tuition
            <span className="block bg-gradient-to-r from-brand-600 to-brand-400 bg-clip-text text-transparent">
              business, minus the paperwork.
            </span>
          </h1>

          <p className="mt-6 max-w-md text-lg text-ink-600">
            One place for students, monthly fees, attendance and payment reminders. No spreadsheets,
            no missed fees.
          </p>

          <ul className="mt-10 space-y-4">
            {highlights.map((item) => (
              <li key={item.title} className="flex gap-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink-100 text-ink-700">
                  <item.icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block font-semibold text-ink-900">{item.title}</span>
                  <span className="text-sm text-ink-500">{item.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Auth card */}
        <div className="animate-rise lg:justify-self-end">
          <div className="relative w-full max-w-md">
            <div
              className="absolute -inset-4 rounded-[2rem] bg-gradient-to-tr from-brand-100 via-transparent to-brand-50 blur-2xl"
              aria-hidden="true"
            />
            <div className="card relative overflow-hidden p-8">
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-500 to-brand-400" />
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-600/25">
                  <GraduationCap className="h-6 w-6 text-white" strokeWidth={2.2} />
                </span>
                <div>
                  <p className="font-display text-xl font-extrabold text-ink-900">
                    Tuition<span className="text-brand-600">Bit</span>
                  </p>
                  <p className="text-xs text-ink-500">Sign in to continue</p>
                </div>
              </div>

              <div className="mt-8 [&_.cl-rootBox]:w-full [&_button]:w-full [&_button]:justify-center [&_button]:rounded-xl [&_button]:bg-brand-600 [&_button]:py-2.5 [&_button]:font-semibold [&_button]:shadow-sm [&_button:hover]:bg-brand-700 [&_input]:w-full [&_input]:rounded-xl [&_input]:border [&_input]:border-ink-200 [&_input]:px-3.5 [&_input]:py-2.5 [&_label]:text-sm [&_label]:font-medium">
                <SignIn routing="hash" />
              </div>

              <p className="mt-6 text-center text-xs text-ink-400">
                Your data stays private and encrypted.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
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
                <Navigate to="/dashboard" replace />
              </SignedIn>
            </>
          }
        />

        <Route
          element={
            <SignedIn>
              <DashboardLayout />
            </SignedIn>
          }
        >
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/students" element={<StudentsList />} />
          <Route path="/students/:id" element={<StudentDetails />} />
          <Route path="/fees" element={<FeesList />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/reminders" element={<Reminders />} />
          <Route path="/promotions" element={<PromotionWizard />} />
          <Route path="/setup/review" element={<SetupReview />} />
          <Route path="/feedback/inbox" element={<FeedbackInbox />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;