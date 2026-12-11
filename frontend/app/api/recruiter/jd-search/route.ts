import { InputError, readJson } from '@/lib/auth/requestBody';
import { authorize } from '@/lib/auth/authorize';
import { NextRequest, NextResponse } from 'next/server';
import { getCVs } from '@/lib/repository';
import { compareCVWithJD } from '@/lib/parser-engine';
import { extractSkillsFromText } from '@/lib/ingestion/cvExtractor';
import { cachedSearch } from '@/lib/cache/searchCache';

export async function POST(req: NextRequest) {
  const { actor, denied } = await authorize(req, "recruiter");
  if (denied) return denied;
  try {
    const { jdText, designationFilter, minExp } = await readJson(req);

    if (!jdText || jdText.trim().length < 20) {
      return NextResponse.json({ error: 'Please provide a valid job description with at least 20 characters.' }, { status: 400 });
    }

    // 1. SQL pre-filter: extract JD skills and use them to narrow the pool via GIN index
    //    before loading and scoring candidates in-process.
    const jdSkills = extractSkillsFromText(jdText);
    const orgId = actor.role === 'platform_admin' ? undefined : (actor.companyId ?? undefined);

    const filters = {
      status: 'completed' as const,
      designation: designationFilter || undefined,
      minExperience: minExp ? parseFloat(minExp) : undefined,
      skills: jdSkills.length > 0 ? jdSkills : undefined,
      limit: 200,
    };

    const { value } = await cachedSearch(
      'jd-search',
      { ...filters, jdText: jdText.trim().slice(0, 500) },
      async () => {
        const { data: cvs } = await getCVs(filters);

        // 2. Score each pre-filtered candidate against the full JD text
        const scoredCandidates = cvs.map(cv => {
          const fullText = cv.extracted_text
            || `${cv.full_name} ${cv.designation_original} ${(cv.skills || []).join(' ')}`;
          const matchResult = compareCVWithJD(fullText, {
            skills: cv.skills,
            experience_years: cv.experience_years,
            designation_original: cv.designation_original,
            designation_normalized: cv.designation_normalized,
            current_company: cv.current_company,
            education: cv.education,
          }, jdText);

          return {
            cv: {
              id: cv.id,
              full_name: cv.full_name,
              designation_original: cv.designation_original,
              designation_normalized: cv.designation_normalized,
              city: cv.city,
              country: cv.country,
              experience_years: cv.experience_years,
              skills: cv.skills,
              current_company: cv.current_company,
              has_cv: cv.has_cv ?? true,
            },
            matchScore: matchResult.score,
            roleAlignment: matchResult.roleAlignment,
            matchedSkills: matchResult.skillsAnalysis.matched,
            missingOrUnclear: matchResult.skillsAnalysis.missingOrUnclear,
            experienceAssessment: matchResult.experienceAnalysis.assessment,
            evidenceSnippets: matchResult.evidenceSnippets,
          };
        });

        scoredCandidates.sort((a, b) => b.matchScore - a.matchScore);

        return {
          success: true,
          totalMatched: scoredCandidates.length,
          jdSkillsExtracted: jdSkills,
          candidates: scoredCandidates,
        };
      }
    );

    return NextResponse.json(value);
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    return NextResponse.json({ error: 'JD search matching failed' }, { status: 500 });
  }
}
