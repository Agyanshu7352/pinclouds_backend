'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Plus_Jakarta_Sans } from 'next/font/google';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

/* ---------- small icon helpers ---------- */

function MegaphoneIcon() {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 34 34"
      fill="none"
      stroke="#1d5fe0"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 14v6a1 1 0 0 0 1 1h3l9 5V8l-9 5H6a1 1 0 0 0-1 1Z" />
      <path d="M22 13.5a4 4 0 0 1 0 7" />
      <path d="M25 9.5c3.5 3 3.5 12 0 15" />
      <path d="M9 21l1.5 6h3L12 22" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="#1d5fe0">
      <path d="M12 2a1.5 1.5 0 0 0-1.5 1.5v.6C7.9 4.8 6 7.1 6 9.9V14l-1.7 2.4a1 1 0 0 0 .8 1.6h13.8a1 1 0 0 0 .8-1.6L18 14V9.9c0-2.8-1.9-5.1-4.5-5.8v-.6A1.5 1.5 0 0 0 12 2Zm0 20a2.4 2.4 0 0 0 2.3-1.7H9.7A2.4 2.4 0 0 0 12 22Z" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 3 10 14" />
      <path d="M21 3 14.5 21l-4.5-7-7-4.5L21 3Z" />
    </svg>
  );
}

function HeartIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#1b2b4a"
      strokeWidth="1.8"
      strokeLinejoin="round"
    >
      <path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.8a4.3 4.3 0 0 1 7.5 2.7c0 5.4-7.5 10-7.5 10Z" />
    </svg>
  );
}

function GlassTile({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`absolute flex items-center justify-center rounded-[26px] border border-white/80 bg-white/45 shadow-[0_12px_30px_rgba(40,110,230,0.28),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md ${className}`}
    >
      {children}
    </div>
  );
}

function DotGrid({
  className,
  cols = 4,
  rows = 4,
}: {
  className: string;
  cols?: number;
  rows?: number;
}) {
  return (
    <div
      className={`absolute grid gap-[14px] ${className}`}
      style={{ gridTemplateColumns: `repeat(${cols}, 5px)` }}
      aria-hidden
    >
      {Array.from({ length: cols * rows }).map((_, i) => (
        <span
          key={i}
          className="h-[5px] w-[5px] rounded-full bg-[#2f8dff]/70"
        />
      ))}
    </div>
  );
}

/* ---------- laptop illustration ---------- */

function LaptopScene() {
  return (
    <div className="relative mx-auto aspect-[1000/760] w-full max-w-[900px]">
      {/* pedestal */}
      <div className="absolute bottom-[3%] left-[2%] right-[0%] h-[26%]">
        <div className="absolute inset-0 rounded-[50%] bg-gradient-to-b from-[#a9cdfb] to-[#5b9bf5] opacity-80 shadow-[0_30px_60px_rgba(40,110,230,0.35)]" />
        <div className="absolute inset-x-[4%] top-[6%] h-[70%] rounded-[50%] border-2 border-white/70 bg-gradient-to-b from-[#d6e8ff] to-[#8bbcf8]" />
        <div className="absolute inset-x-[12%] top-[16%] h-[48%] rounded-[50%] border border-white/80" />
      </div>

      {/* laptop + glow cloud */}
      <svg
        viewBox="0 0 1000 760"
        className="absolute inset-0 h-full w-full"
        aria-hidden
      >
        <defs>
          <linearGradient id="scr" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#0a3fa8" />
            <stop offset="0.5" stopColor="#0b4fc9" />
            <stop offset="1" stopColor="#0a2f86" />
          </linearGradient>
          <linearGradient id="base" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#bcd7fb" />
            <stop offset="1" stopColor="#6aa5f2" />
          </linearGradient>
          <linearGradient id="bezel" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#1b3f8f" />
            <stop offset="1" stopColor="#0f2a68" />
          </linearGradient>
          <radialGradient id="cloudFill" cx="0.5" cy="0.4" r="0.7">
            <stop offset="0" stopColor="#0d4ed0" />
            <stop offset="1" stopColor="#06277a" />
          </radialGradient>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#4aa6ff" stopOpacity="0.1" />
            <stop offset="0.5" stopColor="#b79bff" />
            <stop offset="1" stopColor="#3ec1ff" stopOpacity="0.9" />
          </linearGradient>
          <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="9" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* keyboard base */}
        <path
          d="M130 600 L760 548 L860 566 L915 590 Q925 606 890 612 L240 676 Q150 676 120 640 Z"
          fill="url(#base)"
        />
        <path
          d="M200 604 L760 556 L830 570 L215 622 Z"
          fill="#8fbaf5"
          opacity="0.65"
        />
        <path
          d="M770 585 L880 594 L880 602 L775 594 Z"
          fill="#2f66c9"
          opacity="0.8"
        />

        {/* screen */}
        <path
          d="M190 232 Q196 214 216 212 L840 172 Q868 172 866 198 L822 580 Q820 596 800 598 L228 646 Q206 648 202 628 Z"
          fill="url(#bezel)"
        />
        <path d="M206 244 L842 196 L802 572 L232 620 Z" fill="url(#scr)" />

        {/* stars */}
        {[
          [260, 280],
          [340, 250],
          [720, 240],
          [780, 300],
          [300, 520],
          [740, 500],
          [560, 300],
          [620, 560],
        ].map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={i % 3 === 0 ? 2.4 : 1.4}
            fill="#9fd3ff"
            opacity="0.8"
          />
        ))}

        {/* glowing cloud */}
        <g filter="url(#glow)" transform="translate(0,6)">
          <path
            d="M330 500 C285 500 262 462 280 430 C294 404 326 396 350 408 C356 372 392 346 430 352 C458 326 508 322 540 348 C570 332 614 346 626 384 C664 380 692 410 686 446 C682 482 650 500 616 500 Z"
            fill="url(#cloudFill)"
            stroke="#e8f6ff"
            strokeWidth="9"
            strokeLinejoin="round"
          />
        </g>
        <text
          x="484"
          y="468"
          textAnchor="middle"
          fontSize="150"
          fontWeight="800"
          fill="#ffffff"
          fontFamily="inherit"
          style={{ filter: 'drop-shadow(0 0 10px rgba(150,220,255,0.9))' }}
        >
          ?
        </text>

        {/* orbit ring */}
        <ellipse
          cx="520"
          cy="470"
          rx="330"
          ry="62"
          transform="rotate(-8 520 470)"
          fill="none"
          stroke="url(#ring)"
          strokeWidth="3.5"
          opacity="0.9"
        />
        <ellipse
          cx="520"
          cy="470"
          rx="318"
          ry="54"
          transform="rotate(-8 520 470)"
          fill="none"
          stroke="#7fc3ff"
          strokeWidth="1.2"
          opacity="0.7"
        />
      </svg>

      {/* floating glass tiles */}
      <GlassTile className="left-[2%] top-[6%] h-[16%] w-[11%] -rotate-[8deg]">
        <svg
          viewBox="0 0 48 48"
          className="h-[62%] w-[62%]"
          fill="none"
          stroke="#1d5fe0"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="7" y="10" width="34" height="31" rx="5" fill="#e8f1ff" />
          <path d="M7 19h34M16 6v8M32 6v8" />
          <g fill="#1d5fe0" stroke="none">
            {[15, 24, 33].map((x) =>
              [26, 33].map((y) => (
                <rect
                  key={`${x}-${y}`}
                  x={x - 2.5}
                  y={y - 2}
                  width="5"
                  height="4"
                  rx="1"
                />
              ))
            )}
          </g>
        </svg>
      </GlassTile>

      <GlassTile className="right-[16%] top-[-4%] h-[17%] w-[12%] rotate-[6deg]">
        <svg
          viewBox="0 0 48 48"
          className="h-[66%] w-[66%]"
          fill="none"
          stroke="#1d5fe0"
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path
            d="M34 8c-9 1-16 8-18 17l7 7c9-2 16-9 17-18l-6-6Z"
            fill="#2a74f0"
          />
          <circle cx="30" cy="18" r="3.2" fill="#fff" />
          <path d="M16 25l-7 1 4-7 7-1M23 32l-1 7 7-4 1-7" fill="#bcd5ff" />
          <path d="M10 38c-2 0-3 1-3 3 2 0 3-1 3-3Z" fill="#1d5fe0" />
        </svg>
      </GlassTile>

      <GlassTile className="right-[-3%] top-[24%] h-[17%] w-[12%] rotate-[8deg]">
        <svg viewBox="0 0 48 48" className="h-[62%] w-[62%]" fill="#1d5fe0">
          <path
            d="M21 4h6l1 5.2 3.4 1.4 4.4-3 4.2 4.2-3 4.4 1.4 3.4 5.2 1v6l-5.2 1-1.4 3.4 3 4.4-4.2 4.2-4.4-3-3.4 1.4-1 5.2h-6l-1-5.2-3.4-1.4-4.4 3-4.2-4.2 3-4.4-1.4-3.4L4 27v-6l5.2-1 1.4-3.4-3-4.4 4.2-4.2 4.4 3 3.4-1.4L21 4Zm3 14a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z"
            fillRule="evenodd"
          />
        </svg>
      </GlassTile>

      <GlassTile className="left-[-2%] top-[43%] h-[16%] w-[11%] -rotate-[6deg]">
        <svg
          viewBox="0 0 48 48"
          className="h-[64%] w-[64%]"
          fill="none"
          stroke="#1d5fe0"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect
            x="7"
            y="28"
            width="7"
            height="13"
            rx="1.5"
            fill="#2a74f0"
            stroke="none"
          />
          <rect
            x="19"
            y="21"
            width="7"
            height="20"
            rx="1.5"
            fill="#2a74f0"
            stroke="none"
          />
          <rect
            x="31"
            y="31"
            width="7"
            height="10"
            rx="1.5"
            fill="#2a74f0"
            stroke="none"
          />
          <path d="M8 22l10-8 8 5 13-11" />
          <path d="M31 8h8v8" />
        </svg>
      </GlassTile>
    </div>
  );
}

/* ---------- page ---------- */

export default function ComingSoonPage() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    // TODO: wire this up to your backend / mailing list
    setSubmitted(true);
  };

  return (
    <div
      className={`${jakarta.className} relative flex min-h-svh w-full flex-col overflow-hidden bg-gradient-to-br from-[#f6faff] via-[#eaf3ff] to-[#dcecff] text-[#0e1b3d]`}
    >
      {/* soft background clouds */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute left-[-6%] top-[48%] h-[260px] w-[420px] rounded-full bg-white/60 blur-3xl" />
        <div className="absolute left-[34%] top-[10%] h-[300px] w-[420px] rounded-full bg-white/70 blur-3xl" />
        <div className="absolute right-[10%] top-[8%] h-[520px] w-[520px] rounded-full bg-[#cfe3ff]/60 blur-3xl" />
        <div className="absolute right-[-4%] bottom-[8%] h-[260px] w-[360px] rounded-full bg-white/70 blur-3xl" />
        <div className="absolute left-[40%] bottom-[10%] h-[200px] w-[360px] rounded-full bg-white/60 blur-3xl" />
        {/* big orbit arcs */}
        <div className="absolute right-[2%] top-[8%] hidden h-[720px] w-[1000px] rounded-[50%] border border-[#9cc6ff]/60 lg:block" />
        <div className="absolute left-[-14%] top-[28%] hidden h-[640px] w-[640px] rounded-full border border-[#bcd7ff]/70 lg:block" />
      </div>

      {/* bottom-left wave */}
      <svg
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-0 w-[34%] min-w-[260px]"
        viewBox="0 0 600 140"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="waveL" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#59b4ff" />
            <stop offset="1" stopColor="#1f6fe8" />
          </linearGradient>
        </defs>
        <path
          d="M0 50 C90 20 200 40 270 100 C300 124 330 138 360 140 L0 140 Z"
          fill="url(#waveL)"
        />
      </svg>

      {/* bottom-right wave */}
      <svg
        aria-hidden
        className="pointer-events-none absolute bottom-0 right-0 w-[24%] min-w-[220px]"
        viewBox="0 0 400 420"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="waveR" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#3fa4ff" />
            <stop offset="1" stopColor="#0a56d8" />
          </linearGradient>
        </defs>
        <path
          d="M400 70 C340 130 250 190 230 290 C220 350 200 400 190 420 L400 420 Z"
          fill="url(#waveR)"
        />
        <path
          d="M400 200 C360 240 330 300 340 420 L400 420 Z"
          fill="#0b4fd0"
          opacity="0.8"
        />
      </svg>

      <DotGrid
        className="right-[2%] top-[14%] hidden lg:grid"
        cols={4}
        rows={4}
      />
      <DotGrid
        className="bottom-[8%] left-[2%] hidden lg:grid"
        cols={4}
        rows={4}
      />

      {/* content */}
      <section className="relative z-10 mx-auto grid w-full max-w-[1500px] flex-1 grid-cols-1 content-center items-center gap-10 px-4 py-10 sm:max-w-[760px] sm:px-8 sm:py-12 lg:max-w-[1500px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:px-10 xl:gap-16 xl:px-16">
        {/* left column */}
        <div className="flex min-w-0 flex-col items-start">
          <span className="inline-flex items-center gap-3 rounded-full border border-[#3b7cf0]/60 bg-white/70 py-2 pl-5 pr-7 text-[22px] font-semibold text-[#1d5fe0] shadow-sm">
            <MegaphoneIcon />
            Coming Soon
          </span>

          <h1 className="mt-6 text-[64px] font-extrabold leading-[0.98] tracking-[-0.03em] max-[345px]:self-center sm:text-[96px] xl:text-[112px]">
            <span className="block text-[#0e1b3d]">Upcoming</span>
            <span className="block bg-gradient-to-r from-[#1456d8] via-[#1b72ee] to-[#18c3f0] bg-clip-text text-transparent">
              Feature
            </span>
          </h1>

          <div className="mt-4 h-[3px] w-[170px] rounded-full bg-gradient-to-r from-[#1d4fd8] to-transparent" />

          <p className="mt-5 max-w-[520px] text-[24px] leading-[1.35] text-[#1c2a4a]">
            We&rsquo;re working on something amazing to make your{' '}
            <span className="font-semibold text-[#1a68ec]">HR</span> experience
            even smarter, faster and more powerful.
          </p>

          {/* notify card */}
          <form
            onSubmit={onSubmit}
            className="mt-8 flex w-full flex-col gap-4 rounded-2xl border border-white/80 bg-white/70 p-4 shadow-[0_10px_40px_rgba(60,120,220,0.15)] backdrop-blur sm:p-5"
          >
            <div className="flex items-center gap-3">
              <BellIcon />
              <div className="leading-tight">
                <p className="text-[22px] font-bold text-[#0e1b3d]">
                  Stay Updated
                </p>
                <p className="text-[14px] text-[#2a3a5c]">
                  Be the first to know when it&rsquo;s live!
                </p>
              </div>
            </div>

            {submitted ? (
              <p
                className="flex-1 rounded-full bg-[#e6f1ff] px-6 py-4 text-center text-[17px] font-semibold text-[#1456d8]"
                role="status"
              >
                Thanks! We&rsquo;ll let you know.
              </p>
            ) : (
              <div className="flex flex-wrap gap-3">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email address"
                  aria-label="Email address"
                  className="min-w-0 flex-[2_1_15rem] rounded-full border border-[#c9d9f2] bg-white px-6 py-4 text-[17px] text-[#0e1b3d] outline-none placeholder:text-[#6b7a99] focus:border-[#1d5fe0] focus:ring-2 focus:ring-[#1d5fe0]/30"
                />
                <button
                  type="submit"
                  className="inline-flex flex-[1_0_auto] items-center justify-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#0a2f9c] to-[#1262e0] px-8 py-4 text-[18px] font-semibold text-white shadow-[0_8px_20px_rgba(18,98,224,0.35)] transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d5fe0]"
                >
                  Notify Me
                  <SendIcon />
                </button>
              </div>
            )}
          </form>
        </div>

        {/* right column */}
        <div aria-hidden="true" className="relative mx-auto w-full max-w-[480px] px-4 lg:max-w-none lg:px-0">
          <LaptopScene />
        </div>
      </section>

      {/* footer line */}
      <footer className="relative z-10 flex items-center justify-center gap-5 px-6 pb-6 text-[20px] text-[#1b2b4a]">
        <span className="hidden h-px w-40 bg-[#1d4fd8] sm:block" />
        <span className="flex items-center gap-2">
          Powered by <b className="font-semibold text-[#1a68ec]">PinClouds</b>
          <HeartIcon />
        </span>
        <span className="hidden h-px w-40 bg-[#1b2b4a]/50 sm:block" />
      </footer>
    </div>
  );
}
