'use client';

import React from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Search,
  FileUp,
  CheckCircle2,
  ArrowRight,
  Lock,
} from 'lucide-react';

export default function HomePage() {
  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)]">
      {/* Hero Section - Full Height with Honeycomb Structure & Upper-to-Lower Blur Shade */}
      <section className="relative overflow-hidden min-h-[calc(100vh-4rem)] flex items-center justify-center bg-slate-40/60 py-20 sm:py-24 px-4 sm:px-6 lg:px-8 border-b border-slate-100/70">
        
        {/* Pure Honeycomb Mesh Structure Layer (No Ambient Light) */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden select-none">
          {/* Seamless SVG Honeycomb Hexagonal Grid */}
          <svg
            className="absolute inset-0 w-full h-full"
            xmlns="http://www.w3.org/2000/svg"
            width="100%"
            height="100%"
          >
            <defs>
              <pattern
                id="honeycomb-grid"
                width="56"
                height="100"
                patternUnits="userSpaceOnUse"
              >
                {/* Hexagon Interlocking Path 1 */}
                <path
                  d="M28 66L0 50L0 16L28 0L56 16L56 50L28 66L28 100"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  className="text-slate-400/35"
                />
                {/* Hexagon Interlocking Path 2 */}
                <path
                  d="M28 0L28 34L0 50L0 84L28 100L56 84L56 50L28 34"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  className="text-slate-400/35"
                />
                {/* Subtle Hexagonal Cell Texture */}
                <polygon
                  points="28,2 54,17 54,49 28,64 2,49 2,17"
                  fill="currentColor"
                  className="text-slate-300/[0.12]"
                />
                <polygon
                  points="28,36 54,51 54,83 28,98 2,83 2,51"
                  fill="currentColor"
                  className="text-slate-300/[0.08]"
                />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#honeycomb-grid)" />
          </svg>

          {/* Progressive Shade & Blur Overlay (Upper to Lower Part) */}
          {/* Upper: Clear/Subtle -> Middle: Shading -> Lower: Blurred Transition into Content */}
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-slate-50/50 to-white/95" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-b from-transparent via-white/60 to-white backdrop-blur-[2px] sm:backdrop-blur-[4px]" />
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-white to-transparent" />
        </div>

        {/* Hero Foreground Content */}
        <div className="relative z-10 max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-100/90 text-blue-700 text-xs font-semibold uppercase tracking-wider mb-6 border border-blue-200/60 shadow-2xs backdrop-blur-xs">
            <Sparkles className="w-3.5 h-3.5" /> Recruiter-Focused CV Repository
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-slate-900 tracking-tight leading-[1.15]">
            Turn unstructured resumes into{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700">
              searchable talent data.
            </span>
          </h1>

          <p className="mt-6 text-lg sm:text-xl text-slate-600 max-w-2xl mx-auto leading-relaxed">
            Convert uploaded resumes into structured, searchable records.
            Evaluate CVs against any Job Description with instant, explainable
            matching.
          </p>

          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/compare"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-base shadow-sm hover:shadow transition-all"
            >
              <Sparkles className="w-5 h-5 text-blue-200" />
              Compare CV with JD
              <ArrowRight className="w-4 h-4 ml-1" />
            </Link>

            <Link
              href="/recruiter/search"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-semibold text-base border border-slate-200 shadow-sm transition-all"
            >
              <Search className="w-5 h-5 text-slate-400" />
              Recruiter Search
            </Link>
          </div>

          <div className="mt-8 flex items-center justify-center gap-6 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" /> No login
              needed for public comparison
            </span>
            <span className="flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-slate-400" /> Protected recruiter
              access
            </span>
          </div>
        </div>
      </section>

      {/* Feature Highlights for HR & Recruitment */}
      <section className="py-16 bg-white border-y border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
              Built for speed, privacy, and recruitments that matter
            </h2>
            <p className="mt-3 text-slate-600">
              A lightweight, lean intelligence platform designed specifically
              for recruiting workflows.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/70 hover:border-blue-200 transition-colors">
              <div className="w-12 h-12 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600 mb-5">
                <FileUp className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 mb-2">
                Single & Bulk Upload
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Upload up to 100 CVs in a single batch. Automatic text
                extraction, OCR fallback for scanned PDFs, and metadata
                normalization.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/70 hover:border-blue-200 transition-colors">
              <div className="w-12 h-12 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-600 mb-5">
                <Search className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 mb-2">
                Multi-Facet Recruiter Search
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Filter by designation, normalized location, experience brackets,
                and required skills with instant, permission-checked results.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/70 hover:border-blue-200 transition-colors">
              <div className="w-12 h-12 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600 mb-5">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 mb-2">
                Explainable JD Comparison
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Evaluate candidates against job descriptions with transparent
                match scores, verified skills, and clear evidence snippets.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Recruiter & Member Call to Action */}
      <section className="py-14 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-800 p-8 sm:p-12 text-white flex flex-col md:flex-row items-center justify-between gap-8 shadow-lg">
            <div className="max-w-xl">
              <h3 className="text-2xl sm:text-3xl font-bold">
                Ready to search and manage candidates?
              </h3>
              <p className="mt-2 text-blue-100 text-sm sm:text-base">
                Sign in to your protected recruiter account to access candidate
                profiles, verified CVs, and recruitment pipelines.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="px-6 py-3 rounded-xl bg-white text-blue-700 font-semibold text-sm hover:bg-blue-50 transition-colors shadow-sm"
              >
                Sign In to Platform
              </Link>
              <Link
                href="/signup"
                className="px-6 py-3 rounded-xl bg-blue-600/60 hover:bg-blue-600/80 text-white font-semibold text-sm border border-blue-400/40 transition-colors"
              >
                Create Account
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
