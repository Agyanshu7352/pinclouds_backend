'use client';

import React from 'react';

export function CandidateSkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs animate-pulse space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2 flex-1">
              <div className="h-5 bg-slate-200 rounded-md w-3/5" />
              <div className="h-3.5 bg-slate-100 rounded-md w-2/5" />
            </div>
            <div className="h-5 bg-slate-100 rounded-full w-16" />
          </div>

          <div className="flex gap-4 pt-1">
            <div className="h-3 bg-slate-100 rounded-md w-24" />
            <div className="h-3 bg-slate-100 rounded-md w-28" />
          </div>

          <div className="flex flex-wrap gap-1.5 pt-2">
            <div className="h-5 bg-slate-100 rounded-md w-16" />
            <div className="h-5 bg-slate-100 rounded-md w-20" />
            <div className="h-5 bg-slate-100 rounded-md w-14" />
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
            <div className="h-3 bg-slate-100 rounded-md w-32" />
            <div className="h-3 bg-slate-200 rounded-md w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}

