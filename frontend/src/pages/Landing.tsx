import { SignIn } from '@clerk/clerk-react';
import {
  GraduationCap, Wallet, CalendarCheck, BellRing, Users, ArrowUpRight,
  ShieldCheck, Sparkles, MessageCircle, Smartphone, Download, Trash2, BookUser,
} from 'lucide-react';

const pains = [
  {
    icon: BookUser,
    pain: 'Typing the register by hand',
    fix: 'Mark today’s attendance in two taps. Present, absent, done — saved for every child.',
  },
  {
    icon: MessageCircle,
    pain: 'Writing the same fee message again and again',
    fix: 'One reminder, already written in Hindi and English, ready to forward on WhatsApp.',
  },
  {
    icon: Wallet,
    pain: 'Forgetting who has crossed the due date',
    fix: 'Every family shows the exact cycle and amount pending. Overdue is marked in red.',
  },
];

const features = [
  { icon: Users, title: 'All your students, one list', text: 'Siblings stay in one family account but every child keeps their own class and school.' },
  { icon: Wallet, title: 'Fees without mental maths', text: 'Monthly cycles, part payments, receipts and a clear outstanding total per family.' },
  { icon: CalendarCheck, title: 'Attendance in seconds', text: 'A daily register built for phones. Works even on a slow connection.' },
  { icon: BellRing, title: 'Reminders that write themselves', text: 'Automatic R1, R2, R3 messages with the correct months and amount. Edit the wording once.' },
  { icon: GraduationCap, title: 'Promotion & left tracking', text: 'Move a whole batch to the next class each year, mark children who left, and free their slot.' },
  { icon: ShieldCheck, title: 'Your data, your call', text: 'Download everything as a file or delete your account completely, whenever you want.' },
];

const plans = [
  { name: 'Free', price: 0, limit: '10 students', note: 'Free forever' },
  { name: 'Starter', price: 199, limit: '30 students', note: 'For a growing batch' },
  { name: 'Growth', price: 299, limit: '50 students', note: 'Most popular' },
  { name: 'Pro', price: 399, limit: '100 students', note: 'Full house' },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-white">
      <div className="mx-auto max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-10 lg:pt-16">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-600/25">
              <GraduationCap className="h-5 w-5 text-white" strokeWidth={2.2} />
            </span>
            <span className="font-display text-lg font-extrabold text-ink-900">
              Tuition<span className="text-brand-600">Bit</span>
            </span>
          </div>
          <a
            href="#start"
            className="rounded-full bg-ink-900 px-4 py-2 text-xs font-bold text-white shadow-pop transition-transform hover:scale-105 sm:text-sm"
          >
            Start free
          </a>
        </header>

        {/* Hero + sign in. Auth card comes first on phones. */}
        <div className="mt-8 grid grid-cols-1 items-start gap-10 lg:mt-16 lg:grid-cols-2 lg:gap-16">
          <div className="animate-rise order-1 min-w-0 lg:order-2 lg:justify-self-end">
            <div id="start" className="signin-card relative mx-auto w-full max-w-md scroll-mt-8">
              <div
                className="absolute -inset-2 rounded-[2rem] bg-gradient-to-tr from-brand-100 via-transparent to-brand-50 blur-2xl sm:-inset-4"
                aria-hidden="true"
              />
              <div className="card relative px-4 pt-5 pb-4 sm:px-6 sm:pt-8 sm:pb-6">
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-500 to-brand-400" />
                <div className="mb-4 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  Free plan: 10 students. No card needed.
                </div>
                <div className="signin-clerk w-full max-w-full overflow-x-hidden [&_input]:w-full [&_label]:text-sm [&_label]:font-medium">
                  <SignIn routing="hash" />
                </div>
                <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-ink-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Your data stays private and encrypted.
                </p>
              </div>
            </div>
          </div>

          <div className="animate-rise order-2 min-w-0 lg:order-1">
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 ring-1 ring-brand-100">
              <Sparkles className="h-3.5 w-3.5" />
              Built for Indian tuition teachers
            </div>

            <h1 className="mt-4 font-display text-3xl leading-[1.08] font-extrabold tracking-tight text-ink-900 sm:mt-6 sm:text-5xl lg:text-[3.4rem]">
              Stop chasing fees{' '}
              <span className="block bg-gradient-to-r from-brand-600 to-brand-400 bg-clip-text text-transparent">
                with a register book.
              </span>
            </h1>

            <p className="mt-4 max-w-md text-base text-ink-600 sm:mt-6 sm:text-lg">
              Attendance, monthly fees and WhatsApp reminders in one simple app. Made for phones,
              for tutors who run everything themselves.
            </p>

            <div className="mt-6 flex flex-wrap gap-2 sm:mt-8">
              {['No spreadsheets', 'No app to install first', 'Works on ₹8,000 phones'].map((item) => (
                <span key={item} className="rounded-full border border-ink-200 bg-ink-50 px-3 py-1 text-xs font-medium text-ink-600">
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Pain points */}
        <section className="mt-14 sm:mt-20">
          <h2 className="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">
            The three things that eat your evening
          </h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {pains.map((item) => (
              <div key={item.pain} className="card p-5">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-rose-50 text-rose-600">
                  <item.icon className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-semibold text-ink-500 line-through decoration-rose-300 decoration-2">
                  {item.pain}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-ink-700">{item.fix}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section className="mt-14 sm:mt-20">
          <h2 className="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">
            Everything a tuition class actually needs
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-ink-500">
            Not a school ERP. Just the daily work of a tutor, done in a few taps.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((item) => (
              <div key={item.title} className="card p-5">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-ink-100 text-ink-700">
                  <item.icon className="h-5 w-5" />
                </span>
                <p className="mt-3 text-base font-bold text-ink-900">{item.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-500">{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section className="mt-14 sm:mt-20">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">
                Pay only for the students you teach
              </h2>
              <p className="mt-2 text-sm text-ink-500">
                A family with three children counts as three students. Leave or left students do not
                take a slot.
              </p>
            </div>
            <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">
              <Sparkles className="h-3 w-3" /> Start free
            </span>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => (
              <div
                key={plan.name}
                className={`card p-5 ${plan.name === 'Growth' ? 'ring-2 ring-brand-500' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-ink-900">{plan.name}</p>
                  {plan.name === 'Growth' && (
                    <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">
                      POPULAR
                    </span>
                  )}
                </div>
                <p className="mt-3 font-display text-2xl font-extrabold text-ink-900 tabular">
                  {plan.price === 0 ? '₹0' : `₹${plan.price}`}
                  <span className="text-xs font-semibold text-ink-400"> /month</span>
                </p>
                <p className="mt-1 text-sm font-semibold text-brand-700">{plan.limit}</p>
                <p className="mt-0.5 text-xs text-ink-400">{plan.note}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-ink-950 px-5 py-4 text-white sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-brand-400" />
              <div>
                <p className="text-sm font-bold">Upgrade directly on WhatsApp</p>
                <p className="text-xs text-ink-300">
                  No card, no auto-debit. Message us, pay how you prefer, and we switch the plan on.
                  More than 100 students? We set a custom limit.
                </p>
              </div>
            </div>
            <a
              href="https://wa.me/919867003769?text=Hi%2C%20I%20want%20to%20know%20more%20about%20Tuition%20Bit%20plans."
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-ink-900"
            >
              Chat with us <ArrowUpRight className="h-4 w-4" />
            </a>
          </div>
        </section>

        {/* Install + ownership */}
        <section className="mt-14 grid gap-4 sm:mt-20 sm:grid-cols-2">
          <div className="card p-5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <Smartphone className="h-5 w-5" />
            </span>
            <p className="mt-3 text-base font-bold text-ink-900">Keep it on your home screen</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-500">
              Tuition Bit installs like an app. Open the browser menu and tap
              <span className="font-semibold text-ink-700"> Add to Home Screen</span>. On iPhone use
              Safari → Share → Add to Home Screen. Nothing to download from a store.
            </p>
          </div>
          <div className="card p-5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <p className="mt-3 text-base font-bold text-ink-900">Your records belong to you</p>
            <ul className="mt-2 space-y-1.5 text-sm text-ink-500">
              <li className="flex items-center gap-2"><Download className="h-4 w-4 shrink-0" /> Download all students, fees and attendance anytime.</li>
              <li className="flex items-center gap-2"><Trash2 className="h-4 w-4 shrink-0" /> Delete your account and data completely, in the app.</li>
            </ul>
          </div>
        </section>

        <footer className="mt-14 border-t border-ink-100 pt-6 text-center text-xs text-ink-400">
          <p>
            Questions? WhatsApp{' '}
            <a href="https://wa.me/919867003769" className="font-semibold text-ink-700" target="_blank" rel="noreferrer">
              +91 98670 03769
            </a>
          </p>
          <p className="mt-2">Tuition Bit · Made for Indian tutors</p>
        </footer>
      </div>
    </div>
  );
}
