import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, GraduationCap } from 'lucide-react';

const CONTACT_WHATSAPP = 'https://wa.me/919867003769';
const CONTACT_LABEL = '+91 98670 03769';
const UPDATED = '16 December 2026';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="font-display text-base font-bold text-ink-900 sm:text-lg">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-ink-600">{children}</div>
    </section>
  );
}

function LegalShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-ink-100">
      <header className="border-b border-ink-200 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Tuition Bit home">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-600/25">
              <GraduationCap className="h-5 w-5 text-white" strokeWidth={2.2} />
            </span>
            <span className="font-display text-lg font-extrabold text-ink-900">
              Tuition<span className="text-brand-600">Bit</span>
            </span>
          </Link>
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-900">
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="card p-5 sm:p-8">
          <p className="text-xs font-semibold tracking-wide text-ink-400 uppercase">Last updated: {UPDATED}</p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">{title}</h1>
          {children}
        </div>

        <p className="mt-6 text-center text-xs text-ink-400">
          Sawaal? WhatsApp karo{' '}
          <a href={CONTACT_WHATSAPP} target="_blank" rel="noreferrer" className="font-semibold text-ink-700">
            {CONTACT_LABEL}
          </a>
        </p>
      </main>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalShell title="Privacy Policy">
      <p className="mt-3 text-sm leading-relaxed text-ink-600">
        Tuition Bit ek simple app hai jo tuition teachers ko students, fees, attendance aur reminders
        manage karne mein madad karta hai. Hum aapka data sirf app chalane ke liye use karte hain —
        bechte nahi, ads ke liye share nahi karte.
      </p>

      <Section title="1. Hum kya collect karte hain">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <span className="font-semibold text-ink-800">Account details</span> — Google sign-in se
            aapka naam aur email address (Clerk ke through).
          </li>
          <li>
            <span className="font-semibold text-ink-800">Aapke records</span> — jo aap app mein daalte
            ho: students ke naam, class, school, parents ka WhatsApp number, monthly fees, payments
            aur attendance.
          </li>
          <li>
            <span className="font-semibold text-ink-800">Settings</span> — reminder template, reminder
            timing aur plan details.
          </li>
          <li>
            <span className="font-semibold text-ink-800">Notifications</span> — agar aap phone pe
            push notifications on karte ho, to ek device subscription token store hota hai.
          </li>
        </ul>
      </Section>

      <Section title="2. Hum data kaise use karte hain">
        <ul className="list-disc space-y-1 pl-5">
          <li>Aapko aapke hi students, fees, attendance aur reminders dikhane ke liye.</li>
          <li>Reminder messages taiyaar karne ke liye (jo aap WhatsApp pe bhejte ho).</li>
          <li>Aapke plan ko activate aur manage karne ke liye.</li>
          <li>Reminder ready hone par notification bhejne ke liye — sirf agar aapne on kiya ho.</li>
        </ul>
        <p>Hum aapka data kisi third party ko nahi bechte aur na hi ads ke liye use karte hain.</p>
      </Section>

      <Section title="3. Data kahan rehta hai">
        <p>
          Aapka data Cloudflare ke infrastructure (Workers aur D1 database) par store hota hai aur
          HTTPS ke through safely transfer hota hai. Sign-in Clerk handle karta hai. Har tutor ka
          data sirf usi ke account se juda hota hai.
        </p>
      </Section>

      <Section title="4. Aapka control">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <span className="font-semibold text-ink-800">Download</span> — Settings se apna saara data
            ek file mein kabhi bhi download kar sakte ho.
          </li>
          <li>
            <span className="font-semibold text-ink-800">Delete</span> — Settings se apna account aur
            uska poora data hamesha ke liye delete kar sakte ho. Delete karne ke baad data wapas nahi
            aata.
          </li>
          <li>
            <span className="font-semibold text-ink-800">Plan khatam hone par</span> — aapka data
            delete ya hide nahi hota. Account Free plan (10 students) pe chalta rehta hai.
          </li>
        </ul>
      </Section>

      <Section title="5. Cookies aur sign-in">
        <p>
          Sign-in session banaye rakhne ke liye Clerk cookies use karta hai. Hum koi advertising ya
          tracking cookies nahi lagate.
        </p>
      </Section>

      <Section title="6. Aapke students ke parents ka data">
        <p>
          Students aur parents ka data aap app mein isliye daalte ho taaki aap unhe reminders bhej
          sako. Us data ko sahi rakhna aur parents ki permission lena aapki zimmedari hai. Hum us data
          ko sirf aapko service dene ke liye process karte hain.
        </p>
      </Section>

      <Section title="7. Badlaav aur contact">
        <p>
          Policy update ho to is page pe nayi date ke saath dikhegi. Koi bhi sawaal ho to WhatsApp
          karo{' '}
          <a href={CONTACT_WHATSAPP} target="_blank" rel="noreferrer" className="font-semibold text-brand-700">
            {CONTACT_LABEL}
          </a>
          .
        </p>
      </Section>
    </LegalShell>
  );
}

export function TermsPage() {
  return (
    <LegalShell title="Terms of Service">
      <p className="mt-3 text-sm leading-relaxed text-ink-600">
        Tuition Bit use karke aap in terms se agree karte ho. Simple bhasha mein likha hai taaki sab
        clear rahe.
      </p>

      <Section title="1. Tuition Bit kya hai">
        <p>
          Ye tuition teachers ke liye ek tool hai — students, fees, attendance aur ready-to-send
          WhatsApp fee reminders manage karne ke liye. Reminder messages app taiyaar karta hai;
          WhatsApp pe bhejna aap karte ho.
        </p>
      </Section>

      <Section title="2. Aapka account">
        <ul className="list-disc space-y-1 pl-5">
          <li>Sign-in Google ke through hota hai — apna account safe rakho.</li>
          <li>Jo records aap daalte ho (students, fees, attendance) unki sahi jaankari ki zimmedari aapki hai.</li>
          <li>Apne students ke parents ko reminders bhejne se pehle unki permission le lo.</li>
        </ul>
      </Section>

      <Section title="3. Plans aur payment">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <span className="font-semibold text-ink-800">Free plan</span> — 10 students tak, hamesha free.
          </li>
          <li>
            <span className="font-semibold text-ink-800">Paid plans (monthly)</span> — Starter ₹199
            (30 students), Growth ₹299 (50 students), Pro ₹399 (100 students). 100 se zyada students
            ke liye custom limit WhatsApp pe tay hoti hai.
          </li>
          <li>
            Payment WhatsApp pe tay hota hai — koi card save nahi hota, koi auto-debit nahi. Payment
            ke baad plan manually chalu hota hai.
          </li>
          <li>
            Plan ki avadhi (validity) khatam hone par account Free plan (10 students) pe aa jaata
            hai. Aapka koi bhi data delete ya hide nahi hota.
          </li>
        </ul>
      </Section>

      <Section title="4. Sahi istemal">
        <p>
          App ka istemal illegal kaam, dusron ko pareshan karne, ya kisi aur ke account tak pahunchne
          ke liye na karo. Galat ya dhokhadhadi wale use par account band kiya ja sakta hai.
        </p>
      </Section>

      <Section title="5. Aapka data">
        <p>
          Aapka data aapka hai. Kabhi bhi Settings se poora data download karo ya account delete
          karo. Details ke liye{' '}
          <Link to="/privacy" className="font-semibold text-brand-700">
            Privacy Policy
          </Link>{' '}
          padho.
        </p>
      </Section>

      <Section title="6. Service ki availability">
        <p>
          Hum app ko smooth aur available rakhne ki poori koshish karte hain, par koi bhi online
          service kabhi bhi maintainance ya technical problem se kuch der band ho sakti hai. Apna
          zaroori data kabhi bhi download karke rakh sakte ho.
        </p>
      </Section>

      <Section title="7. Badlaav">
        <p>
          Ye terms kabhi kabhi update ho sakti hain. Nayi terms is page pe date ke saath dikhengi.
          App use karte rehna nayi terms ko accept karna maana jayega.
        </p>
      </Section>

      <Section title="8. Contact">
        <p>
          Koi bhi sawaal ho to WhatsApp karo{' '}
          <a href={CONTACT_WHATSAPP} target="_blank" rel="noreferrer" className="font-semibold text-brand-700">
            {CONTACT_LABEL}
          </a>
          .
        </p>
      </Section>
    </LegalShell>
  );
}
