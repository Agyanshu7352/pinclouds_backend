'use client';

import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { JdMatcherPanel } from '@/components/search/JdMatcherPanel';
import { CandidateDetailDrawer } from '@/components/CandidateDetailDrawer';
import { OutreachModal } from '@/components/recruiter/OutreachModal';
import { CVRecord } from '@/lib/types/cv';

export default function RecruiterJDSearchPage() {
  const [selectedCandidate, setSelectedCandidate] = useState<CVRecord | null>(null);
  const [outreachCandidate, setOutreachCandidate] = useState<CVRecord | null>(null);

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      <div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold mb-2 border border-blue-100">
          <Sparkles className="w-3.5 h-3.5" /> Automated Candidate Retrieval
        </div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">JD-to-Database Matching</h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          Paste any job description to instantly rank and surface matching candidate resumes from the repository.
        </p>
      </div>

      <JdMatcherPanel
        mode="recruiter"
        onQuickInspect={(cv) => setSelectedCandidate(cv)}
        onReachOut={(cv) => setOutreachCandidate(cv)}
      />

      <CandidateDetailDrawer
        candidate={selectedCandidate}
        isOpen={Boolean(selectedCandidate)}
        onClose={() => setSelectedCandidate(null)}
        mode="recruiter"
      />

      <OutreachModal
        isOpen={Boolean(outreachCandidate)}
        candidate={outreachCandidate}
        onClose={() => setOutreachCandidate(null)}
      />
    </div>
  );
}
