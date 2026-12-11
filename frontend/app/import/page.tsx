'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function ImportPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/admin/import');
  }, [router]);

  return (
    <div className="min-h-[50vh] flex items-center justify-center text-slate-500 text-sm">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p>Redirecting to Candidate Import...</p>
      </div>
    </div>
  );
}

