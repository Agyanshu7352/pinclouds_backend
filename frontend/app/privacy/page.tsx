import Link from 'next/link';
import { ShieldCheck, Lock, Trash2, ArrowLeft } from 'lucide-react';

export default function PrivacyPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div>
        <Link href="/" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline mb-4">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
        </Link>
        <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Privacy Notice & Data Governance</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-2">
          Last updated: September 2026 • Policy Version 1.0
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm space-y-6 text-sm text-slate-700 leading-relaxed">
        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            1. Purpose and Scope
          </h2>
          <p>
            Pinclouds is a CV intelligence and recruiter matching platform. We process resume files to derive structured recruitment facets (such as job title, years of experience, locations, and skills) solely to assist hiring teams and candidates in evaluating job alignment.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Lock className="w-5 h-5 text-emerald-600" />
            2. Public CV vs JD Comparison & Storage Policy
          </h2>
          <p>
            When utilizing our public comparison tool, CV documents are parsed in temporary memory to generate match feedback.
          </p>
          <ul className="list-disc list-inside space-y-1 pl-2 text-xs sm:text-sm text-slate-600">
            <li>
              <strong>If affirmative consent is NOT provided:</strong> The uploaded CV and extracted text are used strictly for the comparison session and discarded according to our 24-hour cleanup policy. The file is NOT added to the recruiter talent repository.
            </li>
            <li>
              <strong>If affirmative consent IS provided:</strong> The CV record is stored in our private, access-controlled repository to enable verified partner recruiters to discover relevant candidates for open roles.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            3. Controlled Access and Security Controls
          </h2>
          <p>
            Original CV documents are stored in private cloud storage buckets without public URLs. Previews and downloads are delivered via short-lived, signed URLs only after server-side authentication and tenant authorization checks. All view and download events are logged for audit compliance.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Trash2 className="w-5 h-5 text-red-500" />
            4. Data Deletion and Correction Requests
          </h2>
          <p>
            Candidates have the right to request deletion or correction of their resume records at any time. To request removal of your CV from the Pinclouds repository, contact our privacy officer at <code className="bg-slate-100 px-2 py-0.5 rounded text-blue-600">privacy@pinclouds.com</code> or reach out to your administrator. Deletion requests are processed promptly across primary databases and derived index caches.
          </p>
        </section>
      </div>
    </div>
  );
}

