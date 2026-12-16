import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@clerk/clerk-react';
import {
  ArrowRight, ArrowUpRight, BellRing, BookUser, CalendarCheck, Check, ChevronDown,
  Clock, Download, GraduationCap, MessageCircle, Play, ShieldCheck, Smartphone,
  Sparkles, Star, Trash2, Users, Wallet, X,
} from 'lucide-react';

/* -------------------------------------------------------------------------- */
/* Content slots — fill these in as the recordings / quotes arrive             */
/* -------------------------------------------------------------------------- */

/**
 * Demo video: put the clip in `frontend/public` (for example `/demo.mp4`) and
 * set this to its path. The placeholder below is replaced automatically.
 */
const DEMO_VIDEO_URL = '';

/**
 * Rumana's approved quote: set this object and the testimonial section appears.
 * While it is null the section stays hidden (no invented quotes on a live site).
 */
const TESTIMONIAL: { quote: string; name: string; city?: string } | null = null;

const WHATSAPP_URL =
  'https://wa.me/919867003769?text=Hi%2C%20mujhe%20Tuition%20Bit%20ke%20plans%20ke%20baare%20mein%20jaanna%20hai.';
const WHATSAPP_DISPLAY = '+91 98670 03769';

/* -------------------------------------------------------------------------- */
/* Content                                                                     */
/* -------------------------------------------------------------------------- */

const NAV_LINKS = [
  { href: '#kaise', label: 'Kaise chalega' },
  { href: '#reminders', label: 'Reminders' },
  { href: '#plans', label: 'Plans' },
  { href: '#sawaal', label: 'Sawaal' },
];

const TRUST_CHIPS = ['10 students tak free', 'Card ki zaroorat nahi', 'Play Store nahi chahiye'];

const pains = [
  {
    icon: BookUser,
    pain: 'Register book haath se bharna',
    fix: 'Attendance ek tap mein. Present, absent, done — har bachche ka hisaab saved.',
  },
  {
    icon: MessageCircle,
    pain: 'Har baar wahi fees message likhna',
    fix: 'Reminder pehle se taiyaar — copy karo, WhatsApp pe bhejo. Bas.',
  },
  {
    icon: Wallet,
    pain: 'Kaun due date cross kar gaya, yaad hi nahi rehta',
    fix: 'Har family ka exact cycle aur pending amount saamne. Overdue laal rang mein.',
  },
];

const steps = [
  {
    title: 'Students add karo',
    text: 'Naam, class, monthly fees — 20 second mein ek student. Siblings ek hi family account mein, apni-apni class ke saath.',
  },
  {
    title: 'Attendance ek tap mein',
    text: 'Class aayi, Present ya Absent dabaya, done. Poora record apne aap saved — register book ki zaroorat nahi.',
  },
  {
    title: 'Reminder bhejo, fees lo',
    text: 'App batata hai kiski fees pending hai aur kitni. Reminder message taiyaar milta hai — WhatsApp pe forward karo.',
  },
];

const features = [
  {
    icon: Users,
    title: 'Saare students, ek list',
    text: 'Siblings ek hi family account mein rehte hain, par har bachche ki apni class aur school.',
  },
  {
    icon: Wallet,
    title: 'Fees bina dimaag lagaye',
    text: 'Monthly cycle, part payment, receipt aur har family ka total pending bilkul saaf.',
  },
  {
    icon: CalendarCheck,
    title: 'Attendance seconds mein',
    text: 'Phone ke liye banaya gaya daily register. Slow connection pe bhi chalta hai.',
  },
  {
    icon: BellRing,
    title: 'Reminders jo khud likhe jaate hain',
    text: 'R1, R2, R3 — sahi month aur amount ke saath. Wording ek baar likho, phir bhool jao.',
  },
  {
    icon: GraduationCap,
    title: 'Promotion aur left tracking',
    text: 'Saal ke shuru mein poora batch next class mein bhejo, left bachche mark karo aur slot free karo.',
  },
  {
    icon: ShieldCheck,
    title: 'Data aapka, control aapka',
    text: 'Kabhi bhi sab kuch file mein download karo, ya account poora delete kar do.',
  },
];

const plans = [
  { name: 'Free', price: 0, limit: '10 students', note: 'Hamesha free' },
  { name: 'Starter', price: 199, limit: '30 students', note: 'Badhti batch ke liye' },
  { name: 'Growth', price: 299, limit: '50 students', note: 'Sabse popular' },
  { name: 'Pro', price: 399, limit: '100 students', note: 'Full house' },
];

const faqs = [
  {
    q: 'Free plan mein kya milta hai?',
    a: '10 students tak poora app — attendance, fees, reminders aur data download. Card ki zaroorat nahi, hamesha free.',
  },
  {
    q: 'Plan upgrade ka payment kaise hota hai?',
    a: 'WhatsApp pe baat karo — koi card nahi, koi auto-debit nahi. Jaisa aasaan ho pay karo, hum aapka plan chalu kar dete hain.',
  },
  {
    q: 'Mera data safe hai?',
    a: 'Haan. Aapka data sirf aapke account se juda rehta hai aur safe transfer hota hai. Kabhi bhi sab kuch file mein download karo ya account poora delete karo.',
  },
  {
    q: 'App install karna padega?',
    a: 'Play Store se kuch nahi. Phone ke browser mein tuitionbit.in kholo aur "Add to Home Screen" dabao — app home screen pe aa jaayega. iPhone: Safari → Share → Add to Home Screen.',
  },
  {
    q: 'Plan khatam ho gaya to data ka kya hoga?',
    a: 'Kuch bhi delete ya hide nahi hota. Plan khatam hone par account Free plan (10 students) pe aa jaata hai. Jab chaho upgrade kar sakte ho.',
  },
  {
    q: 'Reminders khud WhatsApp pe chale jaate hain?',
    a: 'Reminder ka message app khud likhta hai (R1, R2, R3, timing aapki). Naya reminder bante hi phone pe notification aata hai — message copy karke aap WhatsApp pe bhejte ho.',
  },
  {
    q: 'Mujhe 100 se zyada students padhane hain?',
    a: `Bilkul — WhatsApp karo ${WHATSAPP_DISPLAY} pe, aapke liye custom plan bana denge.`,
  },
];

/* -------------------------------------------------------------------------- */
/* Small building blocks                                                       */
/* -------------------------------------------------------------------------- */

function Brand() {
  return (
    <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label="Tuition Bit home">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-600/25">
        <GraduationCap className="h-5 w-5 text-white" strokeWidth={2.2} />
      </span>
      <span className="font-display text-lg font-extrabold text-ink-900">
        Tuition<span className="text-brand-600">Bit</span>
      </span>
    </Link>
  );
}

function PhoneFrame({ children, overlay }: { children: ReactNode; overlay?: ReactNode }) {
  return (
    <div className="relative mx-auto w-full max-w-[300px]">
      <div className="rounded-[2.6rem] border-[10px] border-ink-950 bg-ink-950 shadow-pop">
        <div className="overflow-hidden rounded-[2rem] bg-ink-50">
          <div className="flex justify-center pt-2">
            <span className="h-1.5 w-20 rounded-full bg-ink-900/80" />
          </div>
          {children}
        </div>
      </div>
      {overlay}
    </div>
  );
}

function HeroPhone() {
  const rows = [
    { name: 'Rahul Sharma', cls: 'Class 10', present: true },
    { name: 'Priya Patil', cls: 'Class 8', present: true },
    { name: 'Aarav Jain', cls: 'Class 12', present: false },
  ];

  return (
    <PhoneFrame
      overlay={
        <div className="absolute -right-1 -bottom-5 w-[215px] rounded-2xl border border-emerald-200 bg-white p-3 shadow-pop sm:-right-5">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
              <MessageCircle className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-ink-900">Fee reminder taiyaar</p>
              <p className="text-[10px] text-ink-400">Rahul Sharma · R2</p>
            </div>
          </div>
          <p className="mt-2 rounded-xl rounded-tl-sm bg-emerald-50 px-2.5 py-2 text-[11px] leading-snug text-ink-700">
            Rahul Sharma ki fees <span className="font-bold text-ink-900">₹1,200</span> pending hai…
          </p>
        </div>
      }
    >
      <div className="px-3 pt-2 pb-3 text-left">
        <div className="rounded-2xl bg-ink-900 px-3.5 py-3 text-white">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold tracking-wide text-brand-300 uppercase">
                Sharma Classes
              </p>
              <p className="mt-0.5 text-sm font-bold">Aaj ka hisaab</p>
            </div>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-brand-200">
              Growth plan
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-white/10 px-2.5 py-2">
              <p className="text-[10px] text-ink-300">Aaj present</p>
              <p className="text-sm font-bold tabular">32 / 34</p>
            </div>
            <div className="rounded-xl bg-white/10 px-2.5 py-2">
              <p className="text-[10px] text-ink-300">Pending fees</p>
              <p className="text-sm font-bold tabular">₹8,400</p>
            </div>
          </div>
        </div>

        <p className="mt-3 px-1 text-[10px] font-semibold tracking-wide text-ink-400 uppercase">
          Aaj ki attendance
        </p>
        <div className="mt-1.5 space-y-1.5">
          {rows.map((row) => (
            <div
              key={row.name}
              className="flex items-center justify-between gap-2 rounded-xl border border-ink-200/80 bg-white px-2.5 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-ink-900">{row.name}</p>
                <p className="text-[10px] text-ink-400">{row.cls}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <span
                  className={`grid h-6 w-6 place-items-center rounded-lg ${
                    row.present ? 'bg-emerald-500 text-white' : 'bg-ink-100 text-ink-400'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
                <span
                  className={`grid h-6 w-6 place-items-center rounded-lg ${
                    !row.present ? 'bg-rose-500 text-white' : 'bg-ink-100 text-ink-400'
                  }`}
                >
                  <X className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </PhoneFrame>
  );
}

/* ------------------------------- Reminders -------------------------------- */

type Part = string | { bold: string };

function reminderLines(step: 1 | 2 | 3): Part[][] {
  const lines: Part[][] = [[{ bold: 'Dear Parents,' }]];
  // The app inserts `*Reminder 2*` / `*Reminder 3*` right below the salutation.
  if (step > 1) lines.push([{ bold: `Reminder ${step}` }]);
  lines.push(
    ['Rahul Sharma ki fees ', { bold: '₹1,200' }, ' pending hai (November 2026).'],
    ['Fees for Rahul Sharma are pending for November 2026.'],
    [{ bold: 'Total due: ₹1,200' }],
    ['Please pay at your earliest convenience.'],
    ['— Sharma Classes'],
  );
  return lines;
}

const reminderTabs: Array<{ step: 1 | 2 | 3; label: string; when: string }> = [
  { step: 1, label: 'R1', when: 'Due date pe' },
  { step: 2, label: 'R2', when: '1 din baad' },
  { step: 3, label: 'R3', when: '2 din baad' },
];

function ReminderChat() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const lines = reminderLines(step);

  return (
    <div className="mx-auto w-full max-w-[360px]">
      <div role="tablist" aria-label="Reminder example" className="grid grid-cols-3 gap-2">
        {reminderTabs.map((tab) => (
          <button
            key={tab.step}
            type="button"
            role="tab"
            aria-selected={step === tab.step}
            onClick={() => setStep(tab.step)}
            className={`rounded-xl border px-2 py-2 text-center transition-colors ${
              step === tab.step
                ? 'border-brand-400 bg-brand-500/20 text-white'
                : 'border-white/10 bg-white/5 text-ink-300 hover:bg-white/10'
            }`}
          >
            <span className="block text-xs font-bold">{tab.label}</span>
            <span className="block text-[10px] opacity-80">{tab.when}</span>
          </button>
        ))}
      </div>

      <div className="mt-3 overflow-hidden rounded-3xl border border-white/10 shadow-pop">
        <div className="flex items-center gap-2.5 bg-[#1f2c34] px-4 py-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
            <MessageCircle className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">Sharma ji · Rahul ke papa</p>
            <p className="text-[11px] text-emerald-300">WhatsApp</p>
          </div>
        </div>
        <div className="bg-[#0b141a] p-4">
          <div
            role="tabpanel"
            className="ml-auto w-fit max-w-[95%] rounded-2xl rounded-tr-sm bg-[#005c4b] px-3 py-2.5 text-[13px] leading-relaxed text-[#e9edef] shadow-lg shadow-black/20"
          >
            {lines.map((line, index) => (
              <p key={index} className={index > 0 ? 'mt-2' : ''}>
                {line.map((part, partIndex) =>
                  typeof part === 'string' ? (
                    <span key={partIndex}>{part}</span>
                  ) : (
                    <strong key={partIndex} className="font-bold text-white">
                      {part.bold}
                    </strong>
                  ),
                )}
              </p>
            ))}
            <p className="mt-2 text-right text-[10px] text-[#8696a0]">9:41 AM</p>
          </div>
        </div>
      </div>

      <p className="mt-3 text-center text-xs text-ink-400">
        Naya reminder bante hi phone pe notification aata hai — copy karke WhatsApp pe bhej do.
      </p>
    </div>
  );
}

/* ------------------------------ Floating CTA ------------------------------ */

function FloatingCta({ isSignedIn }: { isSignedIn: boolean }) {
  const [scrolledPast, setScrolledPast] = useState(false);
  const [atFinalCta, setAtFinalCta] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolledPast(window.scrollY > 300);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const target = document.getElementById('final-cta');
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => setAtFinalCta(entry.isIntersecting),
      { rootMargin: '0px 0px -15% 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  // Appears after the hero, hides when the final CTA band is on screen.
  const visible = scrolledPast && !atFinalCta;

  return (
    <div
      aria-hidden={!visible}
      inert={!visible}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white/95 px-4 pt-3 shadow-[0_-12px_32px_-16px_rgb(15_23_42/0.35)] backdrop-blur-md transition-transform duration-300 ease-out md:hidden ${
        visible ? 'translate-y-0' : 'pointer-events-none translate-y-full'
      }`}
      style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto flex max-w-md items-center gap-2.5">
        {isSignedIn ? (
          <Link to="/dashboard" className="btn btn-primary flex-1 py-3 text-base">
            Dashboard kholo <ArrowRight className="h-4 w-4" />
          </Link>
        ) : (
          <>
            <Link to="/sign-in" className="btn btn-secondary shrink-0 px-5 py-3 text-base">
              Sign in
            </Link>
            <Link to="/sign-up" className="btn btn-primary flex-1 py-3 text-base">
              Free mein shuru karo
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------- Page ---------------------------------- */

export default function LandingPage() {
  const { isSignedIn } = useAuth();

  return (
    <div className="min-h-screen overflow-x-clip bg-white text-ink-800">
      {/* Sticky header — always carries the CTA on desktop */}
      <header className="sticky top-0 z-40 border-b border-ink-100 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Brand />

          <nav className="hidden items-center gap-1 md:flex" aria-label="Sections">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-full px-3.5 py-2 text-sm font-semibold text-ink-600 transition-colors hover:bg-ink-100 hover:text-ink-900"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {isSignedIn ? (
              <Link to="/dashboard" className="btn btn-primary btn-sm sm:px-4 sm:py-2.5 sm:text-sm">
                Dashboard kholo <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/sign-in"
                  className="hidden rounded-full px-3.5 py-2 text-sm font-semibold text-ink-600 transition-colors hover:bg-ink-100 hover:text-ink-900 sm:inline-flex"
                >
                  Sign in
                </Link>
                <Link
                  to="/sign-up"
                  className="rounded-full bg-ink-900 px-4 py-2 text-xs font-bold text-white shadow-pop transition-transform hover:scale-105 sm:px-5 sm:py-2.5 sm:text-sm"
                >
                  Start free
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* ------------------------------- Hero ------------------------------- */}
        <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 via-white to-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.18),transparent_65%)]"
          />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pt-10 pb-16 sm:px-6 sm:pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:pt-20 lg:pb-24">
            <div className="animate-rise min-w-0 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 ring-1 ring-brand-100">
                <Sparkles className="h-3.5 w-3.5" />
                Indian tuition teachers ke liye banaya
              </div>

              <h1 className="mt-4 font-display text-[2rem] leading-[1.1] font-extrabold tracking-tight text-ink-900 sm:mt-6 sm:text-5xl lg:text-[3.4rem]">
                Register book band karo.{' '}
                <span className="block bg-gradient-to-r from-brand-600 to-brand-400 bg-clip-text text-transparent">
                  Fees ka hisaab ab 2 minute mein.
                </span>
              </h1>

              <p className="mx-auto mt-4 max-w-md text-base text-ink-600 sm:mt-6 sm:text-lg lg:mx-0">
                Attendance, monthly fees aur WhatsApp reminders — ek simple app mein. Phone ke liye
                banaya, ₹8,000 ke phone pe bhi chalta hai.
              </p>

              <div className="mt-6 flex flex-col justify-center gap-3 sm:mt-8 sm:flex-row lg:justify-start">
                {isSignedIn ? (
                  <Link to="/dashboard" className="btn btn-primary px-6 py-3 text-base">
                    Dashboard kholo <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link to="/sign-up" className="btn btn-primary px-6 py-3 text-base">
                      Free mein shuru karo <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link to="/sign-in" className="btn btn-secondary px-6 py-3 text-base">
                      Sign in karo
                    </Link>
                  </>
                )}
              </div>

              <div className="mt-6 flex flex-wrap justify-center gap-2 lg:justify-start">
                {TRUST_CHIPS.map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1 text-xs font-medium text-ink-600"
                  >
                    <Check className="h-3 w-3 text-emerald-600" strokeWidth={3} />
                    {item}
                  </span>
                ))}
              </div>
            </div>

            <div className="animate-rise relative min-w-0 pb-8 lg:pb-0">
              <HeroPhone />
            </div>
          </div>
        </section>

        {/* ------------------------------ Pains ------------------------------ */}
        <section className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-20">
          <h2 className="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">
            Aapki shaam khaane wali 3 cheezein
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

        {/* ------------------------------ Demo ------------------------------ */}
        <section id="demo" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-14 sm:px-6 sm:pt-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="badge border-brand-100 bg-brand-50 text-brand-700">
              <Play className="h-3 w-3" /> 50 second demo
            </span>
            <h2 className="mt-3 font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">
              Poore app ko 50 second mein dekh lo
            </h2>
            <p className="mt-2 text-sm text-ink-500">
              Koi formality nahi — seedha phone ki screen pe attendance, fees aur ready-made
              reminder.
            </p>
          </div>

          <div className="mt-8">
            {DEMO_VIDEO_URL ? (
              <PhoneFrame>
                <video
                  src={DEMO_VIDEO_URL}
                  className="aspect-[9/16] w-full bg-black object-cover"
                  controls
                  playsInline
                  preload="metadata"
                />
              </PhoneFrame>
            ) : (
              /* Placeholder until the 50-second recording is dropped in. */
              <div className="relative mx-auto w-full max-w-[280px] pb-4">
                <div className="rounded-[2.6rem] border-[10px] border-ink-950 bg-ink-950 shadow-pop">
                  <div className="flex aspect-[9/16] flex-col items-center justify-center gap-3 rounded-[2rem] bg-gradient-to-b from-ink-800 to-ink-950 px-6 text-center">
                    <span className="grid h-16 w-16 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/20">
                      <Play className="ml-1 h-7 w-7" />
                    </span>
                    <p className="text-sm font-bold text-white">Demo video jald aa raha hai</p>
                    <p className="text-xs leading-relaxed text-ink-300">
                      50 second · phone screen recording
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* --------------------------- How it works --------------------------- */}
        <section id="kaise" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-14 sm:px-6 sm:pt-20">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">
              Kaam kaise karta hai? 3 simple steps
            </h2>
            <p className="mt-2 text-sm text-ink-500">
              Setup mein 2 minute lagte hain. Uske baad roz ka kaam kuch taps mein.
            </p>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {steps.map((step, index) => (
              <div key={step.title} className="card relative overflow-hidden p-5 pt-6">
                <span className="absolute top-4 right-4 font-display text-4xl font-extrabold text-ink-100 select-none">
                  {index + 1}
                </span>
                <span className="badge border-brand-100 bg-brand-50 text-brand-700">
                  Step {index + 1}
                </span>
                <p className="mt-3 text-base font-bold text-ink-900">{step.title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* --------------------------- Reminders --------------------------- */}
        <section id="reminders" className="mt-16 scroll-mt-20 bg-ink-950 sm:mt-24">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-2 lg:gap-14">
            <div className="min-w-0">
              <span className="badge border-white/10 bg-white/5 text-brand-300">
                <Star className="h-3 w-3" /> Sabse pasandida feature
              </span>
              <h2 className="mt-4 font-display text-2xl font-extrabold text-white sm:text-4xl">
                Reminder khud ban jaata hai —{' '}
                <span className="text-brand-400">R1, R2, R3.</span>
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-300 sm:text-base">
                Template ek baar likho — ya hamara ready-made use karo. Fees pending hone par app
                reminder taiyaar kar deta hai. Reminder 2 aur 3 pe{' '}
                <code className="rounded-md bg-white/10 px-1.5 py-0.5 font-sans text-[0.9em] font-semibold text-white">
                  *Reminder 2*
                </code>
                ,{' '}
                <code className="rounded-md bg-white/10 px-1.5 py-0.5 font-sans text-[0.9em] font-semibold text-white">
                  *Reminder 3*
                </code>{' '}
                khud salutation ke neeche lag jaata hai — aapko kuch type nahi karna.
              </p>

              <ul className="mt-6 space-y-3">
                {[
                  { icon: Clock, text: 'Timing aapki: due date ke din, 1 din baad ya 2 din baad.' },
                  { icon: Check, text: 'Student ka naam, month aur total — sab apne aap sahi.' },
                  { icon: MessageCircle, text: 'Hindi + English dono, ya apni bhasha mein template.' },
                  { icon: BellRing, text: 'Naya reminder bane to phone pe push notification.' },
                ].map((item) => (
                  <li key={item.text} className="flex items-start gap-3 text-sm text-ink-200">
                    <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-brand-500/20 text-brand-300">
                      <item.icon className="h-3.5 w-3.5" />
                    </span>
                    {item.text}
                  </li>
                ))}
              </ul>
            </div>

            <ReminderChat />
          </div>
        </section>

        {/* ----------------------------- Features ----------------------------- */}
        <section className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-20">
          <h2 className="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">
            Poori tuition class ke liye, ek jagah
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-ink-500">
            School ERP nahi — sirf tutor ka roz ka kaam, kuch taps mein.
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

        {/* ------------------------------ Pricing ------------------------------ */}
        <section id="plans" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-14 sm:px-6 sm:pt-20">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">
                Sirf un students ka paisa jo aap padhate ho
              </h2>
              <p className="mt-2 max-w-xl text-sm text-ink-500">
                Family ke 3 bachche = 3 students. Leave ya left wale bachche slot nahi lete.
              </p>
            </div>
            <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">
              <Sparkles className="h-3 w-3" /> Card ki zaroorat nahi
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

          <p className="mt-3 text-sm font-semibold text-ink-700">
            ₹399/month — ek student ki fees se bhi kam. Plan khatam ho to bhi data delete ya hide nahi
            hota — account Free plan (10 students) pe chalta rehta hai.
          </p>

          <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-ink-950 px-5 py-4 text-white sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-brand-400" />
              <div>
                <p className="text-sm font-bold">Upgrade WhatsApp pe karo</p>
                <p className="text-xs leading-relaxed text-ink-300">
                  Card, auto-debit kuch nahi. Message karo, jaisa aasaan ho pay karo — hum plan chalu
                  kar denge. 100 se zyada students? Custom limit bhi milti hai.
                </p>
              </div>
            </div>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-ink-900"
            >
              WhatsApp pe baat karo <ArrowUpRight className="h-4 w-4" />
            </a>
          </div>
        </section>

        {/* ---------------------------- Ownership ---------------------------- */}
        <section className="mx-auto grid max-w-6xl gap-4 px-4 pt-14 sm:grid-cols-2 sm:px-6 sm:pt-20">
          <div className="card p-5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <Smartphone className="h-5 w-5" />
            </span>
            <p className="mt-3 text-base font-bold text-ink-900">Home screen pe rakho, app ki tarah</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-500">
              Tuition Bit browser se install ho jaata hai. Android: browser menu →{' '}
              <span className="font-semibold text-ink-700">Add to Home Screen</span>. iPhone: Safari →
              Share → Add to Home Screen. Play Store se kuch download nahi karna.
            </p>
          </div>
          <div className="card p-5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <p className="mt-3 text-base font-bold text-ink-900">Records aapke hain</p>
            <ul className="mt-2 space-y-1.5 text-sm text-ink-500">
              <li className="flex items-start gap-2">
                <Download className="mt-0.5 h-4 w-4 shrink-0" /> Kabhi bhi saare students, fees aur
                attendance ek file mein download karo.
              </li>
              <li className="flex items-start gap-2">
                <Trash2 className="mt-0.5 h-4 w-4 shrink-0" /> Account aur data app se hi poora delete
                karo — hamesha ke liye.
              </li>
            </ul>
          </div>
        </section>

        {/* ---------------------------- Testimonial ---------------------------- */}
        {TESTIMONIAL && (
          <section className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-20">
            <div className="card mx-auto max-w-3xl p-6 text-center sm:p-8">
              <div className="flex justify-center gap-1 text-amber-400" aria-hidden="true">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Star key={index} className="h-4 w-4 fill-current" />
                ))}
              </div>
              <blockquote className="mt-4 font-display text-lg leading-relaxed font-bold text-ink-900 sm:text-xl">
                “{TESTIMONIAL.quote}”
              </blockquote>
              <p className="mt-4 text-sm font-semibold text-ink-700">
                — {TESTIMONIAL.name}
                {TESTIMONIAL.city ? `, ${TESTIMONIAL.city}` : ''}
              </p>
            </div>
          </section>
        )}

        {/* ------------------------------- FAQ ------------------------------- */}
        <section id="sawaal" className="mx-auto max-w-3xl scroll-mt-20 px-4 pt-14 sm:px-6 sm:pt-20">
          <h2 className="text-center font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">
            Sawaal jo sabke mann mein hote hain
          </h2>
          <div className="mt-6 space-y-3">
            {faqs.map((item) => (
              <details key={item.q} className="group card">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-left text-sm font-bold text-ink-900 [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <ChevronDown className="h-4 w-4 shrink-0 text-ink-400 transition-transform group-open:rotate-180" />
                </summary>
                <p className="px-5 pb-4 text-sm leading-relaxed text-ink-600">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ----------------------------- Final CTA ----------------------------- */}
        <section id="final-cta" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-14 sm:px-6 sm:pt-20">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-ink-900 via-ink-950 to-brand-900 px-6 py-12 text-center text-white sm:px-10 sm:py-16">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-brand-500/30 blur-3xl"
            />
            <div className="relative">
              <h2 className="font-display text-2xl font-extrabold sm:text-4xl">
                Aaj hi shuru karo — 2 minute lagenge.
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ink-300 sm:text-base">
                10 students tak bilkul free. Card ki zaroorat nahi. Jab chaho apna saara data
                download karo ya account delete karo.
              </p>
              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                {isSignedIn ? (
                  <Link
                    to="/dashboard"
                    className="btn w-full bg-white px-6 py-3 text-base text-ink-900 hover:bg-ink-100 sm:w-auto"
                  >
                    Dashboard kholo <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/sign-up"
                      className="btn w-full bg-white px-6 py-3 text-base text-ink-900 hover:bg-ink-100 sm:w-auto"
                    >
                      Free mein shuru karo <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                      to="/sign-in"
                      className="btn w-full border border-white/20 bg-white/5 px-6 py-3 text-base text-white hover:bg-white/10 sm:w-auto"
                    >
                      Sign in karo
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* -------------------------------- Footer -------------------------------- */}
      <footer className="mt-16 border-t border-ink-100 bg-ink-50 sm:mt-24">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 pt-10 pb-6 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Brand />
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink-500">
              Indian tuition teachers ke liye — fees, attendance aur WhatsApp reminders, ek simple
              app mein.
            </p>
          </div>

          <div>
            <p className="text-xs font-bold tracking-wide text-ink-900 uppercase">App</p>
            <ul className="mt-3 space-y-2 text-sm text-ink-500">
              <li>
                <a href="#kaise" className="hover:text-ink-900">Kaise chalega</a>
              </li>
              <li>
                <a href="#plans" className="hover:text-ink-900">Plans aur price</a>
              </li>
              <li>
                <Link to="/sign-in" className="hover:text-ink-900">Sign in</Link>
              </li>
              <li>
                <Link to="/sign-up" className="hover:text-ink-900">Free account banao</Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-bold tracking-wide text-ink-900 uppercase">Help</p>
            <ul className="mt-3 space-y-2 text-sm text-ink-500">
              <li>
                <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" className="hover:text-ink-900">
                  WhatsApp: {WHATSAPP_DISPLAY}
                </a>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-ink-900">Privacy Policy</Link>
              </li>
              <li>
                <Link to="/terms" className="hover:text-ink-900">Terms of Service</Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mx-auto max-w-6xl border-t border-ink-200 px-4 pt-5 pb-28 text-xs text-ink-400 sm:px-6 md:pb-6">
          <p>© {new Date().getFullYear()} Tuition Bit · Indian tuition teachers ke liye banaya gaya.</p>
        </div>
      </footer>

      {/* Mobile floating CTA — desktop uses the sticky header */}
      <FloatingCta isSignedIn={Boolean(isSignedIn)} />
    </div>
  );
}
