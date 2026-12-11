import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { getCVs } from '@/lib/repository';
import { cachedSearch } from '@/lib/cache/searchCache';

export async function GET(req: NextRequest) {
  const denied = await guardRoute(req, "recruiter");
  if (denied) return denied;
  try {
    const { searchParams } = new URL(req.url);
    const query = searchParams.get('query') || undefined;
    const designation = searchParams.get('designation') || undefined;
    const city = searchParams.get('city') || undefined;
    const country = searchParams.get('country') || undefined;
    const minExp = searchParams.get('minExp') ? parseFloat(searchParams.get('minExp')!) : undefined;
    const maxExp = searchParams.get('maxExp') ? parseFloat(searchParams.get('maxExp')!) : undefined;
    const skillsParam = searchParams.get('skills');
    const skills = skillsParam ? skillsParam.split(',').map(s => s.trim()).filter(Boolean) : undefined;
    const limit = Math.min(100, Math.max(1, Number.parseInt(searchParams.get('limit') || '50') || 50));
    const offset = Math.min(100000, Math.max(0, Number.parseInt(searchParams.get('offset') || '0') || 0));
    const cursor_created_at = searchParams.get('cursor_created_at') || undefined;
    const cursor_id = searchParams.get('cursor_id') || undefined;
    const cvStatus = searchParams.get('cvStatus') || undefined;
    const hasCvParam = searchParams.get('hasCv');
    const hasCv = hasCvParam !== null ? hasCvParam === 'true' : undefined;

    const filters = {
      status: 'completed' as const,
      query,
      designation,
      city,
      country,
      minExperience: minExp,
      maxExperience: maxExp,
      skills,
      hasCv,
      cvStatus,
      limit,
      offset,
      cursor_created_at,
      cursor_id
    };
    const { value, cached } = await cachedSearch('recruiter-search', filters, async () => {
      const { data: cvs, total, next_cursor, has_more } = await getCVs(filters);

      // Minimize personal data: omit private extracted text from search listing
      const sanitizedCVs = cvs.map(cv => ({
        id: cv.id,
        full_name: cv.full_name,
        designation_original: cv.designation_original,
        designation_normalized: cv.designation_normalized,
        city: cv.city,
        state_region: cv.state_region,
        country: cv.country,
        experience_years: cv.experience_years,
        skills: cv.skills,
        current_company: cv.current_company,
        education: cv.education,
        has_cv: cv.has_cv ?? true,
        cv_status: cv.cv_status || (cv.has_cv === false ? 'WITHOUT_CV' : 'WITH_CV'),
        profile_url: cv.profile_url,
        created_at: cv.created_at,
        original_file_name: cv.original_file_name
      }));

      return {
        success: true,
        total,
        limit,
        offset,
        next_cursor: next_cursor || null,
        has_more: Boolean(has_more),
        cvs: sanitizedCVs
      };

    });
    return NextResponse.json({ ...value, cached });
  } catch (error: any) {
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}

