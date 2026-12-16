import { Link, Navigate } from 'react-router-dom';
import { SignIn, SignUp, useAuth } from '@clerk/clerk-react';
import { GraduationCap, ShieldCheck } from 'lucide-react';

/**
 * Dedicated Clerk screen for /sign-in and /sign-up.
 *
 * After success both go to /dashboard: admins are then bounced to /admin by
 * TutorOnly, so a single fallback works for both roles.
 */
export default function AuthPage({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const { isLoaded, isSignedIn } = useAuth();

  // Already signed in (bookmark, back button): go straight to the app.
  if (isLoaded && isSignedIn) return <Navigate to="/dashboard" replace />;

  const isSignUp = mode === 'sign-up';

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-brand-50 via-ink-50 to-ink-100">
      <header className="px-4 pt-6 sm:px-6">
        <Link
          to="/"
          className="mx-auto flex w-fit items-center gap-2.5"
          aria-label="Tuition Bit home"
        >
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-600/25">
            <GraduationCap className="h-5 w-5 text-white" strokeWidth={2.2} />
          </span>
          <span className="font-display text-lg font-extrabold text-ink-900">
            Tuition<span className="text-brand-600">Bit</span>
          </span>
        </Link>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 py-6 sm:items-center sm:py-10">
        <div className="signin-card relative w-full max-w-md">
          <div
            className="absolute -inset-2 rounded-[2rem] bg-gradient-to-tr from-brand-100 via-transparent to-brand-50 blur-2xl sm:-inset-4"
            aria-hidden="true"
          />
          <div className="card relative px-4 pt-5 pb-4 sm:px-6 sm:pt-6 sm:pb-6">
            <div className="absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r from-brand-500 to-brand-400" />
            <div className="mb-4 rounded-xl bg-emerald-50 px-3 py-2 text-center text-xs font-semibold text-emerald-800">
              {isSignUp
                ? 'Free plan: 10 students tak. Card ki zaroorat nahi.'
                : 'Welcome back! Apna account kholo.'}
            </div>
            <div className="signin-clerk w-full max-w-full overflow-x-hidden [&_input]:w-full [&_label]:text-sm [&_label]:font-medium">
              {isSignUp ? (
                <SignUp
                  routing="path"
                  path="/sign-up"
                  signInUrl="/sign-in"
                  fallbackRedirectUrl="/dashboard"
                />
              ) : (
                <SignIn
                  routing="path"
                  path="/sign-in"
                  signUpUrl="/sign-up"
                  fallbackRedirectUrl="/dashboard"
                />
              )}
            </div>
            <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-ink-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Your data stays private and secure.
            </p>
          </div>
        </div>
      </main>

      <footer className="px-4 pb-6 text-center text-xs text-ink-400">
        <Link to="/" className="font-semibold text-ink-600 hover:text-ink-900">
          ← Wapas home pe
        </Link>
      </footer>
    </div>
  );
}
