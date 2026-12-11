import { NextRequest, NextResponse } from 'next/server';
import { guardRoute } from '@/lib/auth/routeGuard';
import { cachedSearch } from '@/lib/cache/searchCache';
import { adminCvCounts, adminCvPage } from '@/lib/db/adminCvs';
import { getCVs } from '@/lib/repository';
import type { ProcessingStatus } from '@/lib/types/cv';

export async function GET(req: NextRequest) {
  const denied = await guardRoute(req, 'admin');
  if (denied) return denied;
  const p = req.nextUrl.searchParams;
  const view = p.get('view') || 'full';
  const filters = {
    limit: Number(p.get('limit') ?? (view === 'full' ? 100 : 25)),
    cursorDate: p.get('cursor_created_at') || '', cursorId: p.get('cursor_id') || '',
    status: p.get('status') || '', query: p.get('query')?.trim() || '',
    city: p.get('city')?.trim() || '', designation: p.get('designation')?.trim() || '',
    cvStatus: p.get('cvStatus')?.toUpperCase() || '',
  };
  if (!['full','list','dashboard'].includes(view) || !Number.isInteger(filters.limit) || filters.limit < 1 || filters.limit > 100 ||
      Boolean(filters.cursorDate) !== Boolean(filters.cursorId) || filters.cursorId.length > 128 ||
      (filters.cursorDate && (filters.cursorDate.length > 48 || !Number.isFinite(Date.parse(filters.cursorDate)))) ||
      [filters.query, filters.city, filters.designation].some(s => s.length > 512)) {
    return NextResponse.json({ error: 'Invalid list parameters' }, { status: 400 });
  }
  try {
    // Keep the original rich response for existing API clients. The two UI views request summaries.
    const legacyPage = async () => {
      const { data: cvs, ...info } = await getCVs({
        ...filters, status: filters.status as ProcessingStatus || undefined,
        cursor_created_at: filters.cursorDate, cursor_id: filters.cursorId,
      });
      return { value: { cvs, ...info }, cached: false };
    };
    const [page, counts] = await Promise.all([
      view === 'full' ? legacyPage() : cachedSearch('admin-list', { ...filters }, () => adminCvPage(filters)),
      view === 'list' ? undefined : cachedSearch('admin-counts', {}, adminCvCounts),
    ]);
    return NextResponse.json({ success: true, ...page.value, ...(counts && { counts: counts.value }), cached: page.cached });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    console.error('Admin CV query failed', code || 'unknown');
    return NextResponse.json({ error: 'Unable to load CV records. Please retry.' }, { status: 503 });
  }
}

