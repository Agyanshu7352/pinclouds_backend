import { CVMetadata, JDComparisonResult } from './types/cv';
import { buildHeuristicMetadata, extractSkillsFromText } from './ingestion/cvExtractor';

/**
 * Synchronous heuristic extractor — delegates to the section-aware cvExtractor.
 * For async Groq-enriched extraction use extractCvMetadata() from cvExtractor.ts directly.
 */
export function extractMetadataHeuristically(text: string, fileName: string): CVMetadata {
  return buildHeuristicMetadata(text, fileName);
}

/**
 * Compare CV text against Job Description
 */
export function compareCVWithJD(cvText: string, cvMetadata: Partial<CVMetadata>, jdText: string): JDComparisonResult {
  const jdLower = jdText.toLowerCase();
  const cvLower = cvText.toLowerCase();

  // 1. Identify skills mentioned in JD — use expanded alias table
  const jdSkills = extractSkillsFromText(jdText);

  // 2. Identify skills in CV — merge metadata skills with alias-table scan
  const cvSkillsFromText = extractSkillsFromText(cvText);
  const cvSkills = new Set([
    ...(cvMetadata.skills || []).map(s => s.toLowerCase()),
    ...cvSkillsFromText.map(s => s.toLowerCase()),
  ]);

  // 3. Match calculation
  const matchedSkills: string[] = [];
  const missingOrUnclear: string[] = [];

  if (jdSkills.length > 0) {
    for (const skill of jdSkills) {
      if (cvSkills.has(skill.toLowerCase())) {
        matchedSkills.push(skill);
      } else {
        missingOrUnclear.push(skill);
      }
    }
  } else {
    // If no specific skills caught in JD, find overlapping words
    matchedSkills.push(...(cvMetadata.skills || []).slice(0, 4));
  }

  const skillsScore = jdSkills.length > 0 
    ? Math.round((matchedSkills.length / jdSkills.length) * 100) 
    : 75;

  // 4. Experience matching
  let jdExpRequired: number | null = null;
  const jdExpMatch = jdText.match(/(\d+)\+?\s*(?:years?|yrs?)/i);
  if (jdExpMatch) {
    jdExpRequired = parseInt(jdExpMatch[1]);
  }

  const cvExp = cvMetadata.experience_years ?? 3.0;
  let expScore = 70;
  let expAssessment = 'Experience aligns with typical role requirements.';

  if (jdExpRequired !== null) {
    if (cvExp >= jdExpRequired) {
      expScore = 100;
      expAssessment = `Meets or exceeds the required ${jdExpRequired}+ years of experience (${cvExp} years evidenced).`;
    } else if (cvExp >= jdExpRequired - 1.5) {
      expScore = 75;
      expAssessment = `Close to the required ${jdExpRequired} years (candidate has ${cvExp} years evidenced).`;
    } else {
      expScore = 50;
      expAssessment = `Requires ${jdExpRequired}+ years; candidate CV evidences ${cvExp} years.`;
    }
  }

  // 5. Role Alignment
  const cvRole = cvMetadata.designation_normalized || cvMetadata.designation_original || 'Software Engineer';
  let roleAlignmentScore = 75;
  let roleStatus: 'high' | 'moderate' | 'low' | 'unclear' = 'moderate';
  let roleNotes = 'Candidate background reflects relevant engineering responsibilities.';

  if (jdLower.includes('frontend') || jdLower.includes('react')) {
    if (cvLower.includes('frontend') || cvLower.includes('react')) {
      roleAlignmentScore = 95;
      roleStatus = 'high';
      roleNotes = 'Strong direct alignment between frontend engineering focus and JD.';
    }
  } else if (jdLower.includes('backend') || jdLower.includes('python') || jdLower.includes('node')) {
    if (cvLower.includes('backend') || cvLower.includes('python') || cvLower.includes('node')) {
      roleAlignmentScore = 90;
      roleStatus = 'high';
      roleNotes = 'Strong backend alignment evidenced in candidate projects.';
    }
  } else if (jdLower.includes('devops') || jdLower.includes('cloud')) {
    if (cvLower.includes('devops') || cvLower.includes('kubernetes') || cvLower.includes('cloud')) {
      roleAlignmentScore = 95;
      roleStatus = 'high';
      roleNotes = 'DevOps and infrastructure requirements match candidate background.';
    }
  }

  // Overall weighted score: 40% skills, 30% experience, 30% role alignment
  const overallScore = Math.min(
    Math.max(
      Math.round(skillsScore * 0.4 + expScore * 0.3 + roleAlignmentScore * 0.3),
      15
    ),
    98
  );

  // Evidence snippets
  const evidenceSnippets: string[] = [];
  if (matchedSkills.length > 0) {
    evidenceSnippets.push(`Evidenced core stack skills: ${matchedSkills.slice(0, 5).join(', ')}.`);
  }
  if (cvMetadata.current_company) {
    evidenceSnippets.push(`Current/recent experience at ${cvMetadata.current_company}.`);
  }
  if (cvMetadata.education && cvMetadata.education.length > 0 && cvMetadata.education[0].degree) {
    evidenceSnippets.push(`Education: ${cvMetadata.education[0].degree} in ${cvMetadata.education[0].field || 'Engineering'}.`);
  }

  return {
    score: overallScore,
    roleAlignment: {
      status: roleStatus,
      cvRole: cvRole,
      jdRole: 'Target Position',
      notes: roleNotes
    },
    skillsAnalysis: {
      matched: matchedSkills,
      missingOrUnclear: missingOrUnclear
    },
    experienceAnalysis: {
      cvYears: cvMetadata.experience_years ?? null,
      jdRequiredYears: jdExpRequired,
      assessment: expAssessment
    },
    evidenceSnippets,
    limitations: missingOrUnclear.length > 0 
      ? `Information for [${missingOrUnclear.slice(0, 3).join(', ')}] was not explicitly found in the parsed text. Absence in CV text is recorded as "not found/unclear", not proof of lack of skill.`
      : 'All primary listed technical requirements were evidenced in the CV text.',
    disclaimer: 'This comparison score is an automated estimate for informational assistance only and does NOT constitute a hiring or suitability decision.'
  };
}

