// ============================================================================
// Pinclouds — Search Query Builder Service (PROMPT 05)
// ============================================================================

import type { SearchIntent } from '../parser/searchIntent.schema';

export interface SearchQueryOptions {
  limit?: number;
  cursor?: {
    score: number;
    updatedAt: string;
    candidateId: string;
    qualityScore?: number;
    experience?: number;
  };
  sortBy?: 'RELEVANCE' | 'EXPERIENCE_DESC' | 'EXPERIENCE_ASC' | 'RECENTLY_UPDATED' | 'QUALITY_SCORE';
}

export interface BuiltSearchQuery {
  sql: string;
  params: any[];
}

export class SearchQueryBuilderService {
  /**
   * Builds safe parameterized SQL query with hard filter predicates and soft ranking expressions
   */
  public build(intent: SearchIntent, options: SearchQueryOptions = {}): BuiltSearchQuery {
    const limit = Math.min(Math.max(options.limit || 25, 1), 100);
    const params: any[] = [];
    let paramIdx = 1;

    const whereClauses: string[] = ["csd.status != 'DEACTIVATED'"];

    // -------------------------------------------------------------------------
    // 1. HARD FILTERS (Pruning Candidates)
    // -------------------------------------------------------------------------

    // A. Experience Hard Constraints
    if (intent.minExperienceMonths > 0) {
      whereClauses.push(`csd.total_experience_months >= $${paramIdx++}`);
      params.push(intent.minExperienceMonths);
    }

    if (intent.maxExperienceMonths !== null && intent.maxExperienceMonths !== undefined) {
      whereClauses.push(`csd.total_experience_months <= $${paramIdx++}`);
      params.push(intent.maxExperienceMonths);
    }

    // B. CV Availability
    if (intent.cvAvailability === 'WITH_CV') {
      whereClauses.push(`csd.has_cv = true`);
    } else if (intent.cvAvailability === 'WITHOUT_CV') {
      whereClauses.push(`csd.has_cv = false`);
    }

    // C. Required Skills (Must contain ALL)
    if (intent.requiredSkills.length > 0) {
      whereClauses.push(`csd.canonical_skills @> $${paramIdx++}::text[]`);
      params.push(intent.requiredSkills);
    }

    // D. Excluded Skills (Must contain NONE)
    if (intent.excludedSkills.length > 0) {
      whereClauses.push(`NOT (csd.canonical_skills && $${paramIdx++}::text[])`);
      params.push(intent.excludedSkills);
    }

    // E. Location Filter
    if (intent.targetCities.length > 0) {
      const cityClauses: string[] = [];

      // Direct residence in city
      cityClauses.push(`csd.current_city = ANY($${paramIdx++})`);
      params.push(intent.targetCities);

      // Relocation willingness
      if (intent.includeRelocation) {
        cityClauses.push(`(csd.willing_to_relocate = true AND csd.preferred_locations && $${paramIdx++}::text[])`);
        params.push(intent.targetCities);
      }

      // Remote / Work mode compatibility
      if (intent.workModes.includes('REMOTE') || intent.workModes.includes('ANY')) {
        cityClauses.push(`csd.work_mode_preference IN ('REMOTE', 'ANY')`);
      }

      whereClauses.push(`(${cityClauses.join(' OR ')})`);
    }

    // F. Minimum Quality Score
    if (intent.minQualityScore > 0) {
      whereClauses.push(`csd.quality_score >= $${paramIdx++}`);
      params.push(intent.minQualityScore);
    }

    // G. Target & Excluded Companies
    if (intent.targetCompanies.length > 0) {
      whereClauses.push(`csd.current_company = ANY($${paramIdx++})`);
      params.push(intent.targetCompanies);
    }

    if (intent.excludedCompanies.length > 0) {
      whereClauses.push(`NOT (csd.current_company = ANY($${paramIdx++}))`);
      params.push(intent.excludedCompanies);
    }

    // -------------------------------------------------------------------------
    // 2. SOFT RANKING COMPONENTS (Scoring 0 - 100)
    // -------------------------------------------------------------------------

    // S_skill: Optional skills coverage (35%)
    let skillScoreSql = '1.0';
    if (intent.optionalSkills.length > 0) {
      const optParam = `$${paramIdx++}::text[]`;
      params.push(intent.optionalSkills);
      const optCount = intent.optionalSkills.length;
      skillScoreSql = `(0.6 + 0.4 * (COALESCE(cardinality(ARRAY(SELECT unnest(csd.canonical_skills) INTERSECT SELECT unnest(${optParam}))), 0)::float / ${optCount}))`;
    }

    // S_title: Job title alignment (25%)
    let titleScoreSql = '0.5';
    if (intent.jobTitles.length > 0) {
      const primaryTitle = intent.jobTitles[0];
      const titleParam = `$${paramIdx++}`;
      params.push(`%${primaryTitle.toLowerCase()}%`);
      titleScoreSql = `(CASE WHEN lower(coalesce(csd.current_job_title, '')) LIKE ${titleParam} THEN 1.0 ELSE 0.4 END)`;
    }

    // S_exp: Experience proximity (15%)
    const targetExp = intent.minExperienceMonths || 36;
    const expScoreSql = `(CASE
      WHEN csd.total_experience_months >= ${targetExp} AND csd.total_experience_months <= ${targetExp + 36} THEN 1.0
      WHEN csd.total_experience_months > ${targetExp + 36} THEN GREATEST(0.5, 1.0 - (csd.total_experience_months - (${targetExp + 36}))::float / 120.0)
      ELSE 0.6
    END)`;

    // S_text: Keyword snippet relevance (10%)
    let textScoreSql = '0.5';
    if (intent.keywords.length > 0) {
      const kwParam = `$${paramIdx++}`;
      params.push(`%${intent.keywords[0].toLowerCase()}%`);
      textScoreSql = `(CASE WHEN lower(coalesce(csd.current_job_title, '') || ' ' || coalesce(csd.summary_snippet, '') || ' ' || coalesce(csd.cv_snippet, '')) LIKE ${kwParam} THEN 1.0 ELSE 0.3 END)`;
    }

    // S_recency: Profile recency (8%)
    const recencyScoreSql = `(GREATEST(0.2, EXP(-1.0 * (EXTRACT(EPOCH FROM (NOW() - csd.updated_at)) / 86400.0) / 180.0)))`;

    // S_quality: Completeness & CV availability (7%)
    const qualityScoreSql = `((CASE WHEN csd.has_cv THEN 0.5 ELSE 0.0 END) + (csd.quality_score::float / 100.0 * 0.5))`;

    // Aggregate Weighted Formula (0 - 100)
    const relevanceFormula = `LEAST(100.0, ROUND((
      35.0 * ${skillScoreSql} +
      25.0 * ${titleScoreSql} +
      15.0 * ${expScoreSql} +
      10.0 * ${textScoreSql} +
      8.0 * ${recencyScoreSql} +
      7.0 * ${qualityScoreSql}
    )::numeric, 1))`;

    // -------------------------------------------------------------------------
    // 3. CURSOR PAGINATION & SORTING
    // -------------------------------------------------------------------------
    const sortBy = options.sortBy || 'RELEVANCE';

    let orderClause = `ORDER BY score DESC, csd.updated_at DESC, csd.candidate_id DESC`;
    if (sortBy === 'EXPERIENCE_DESC') {
      orderClause = `ORDER BY csd.total_experience_months DESC, csd.updated_at DESC, csd.candidate_id DESC`;
    } else if (sortBy === 'EXPERIENCE_ASC') {
      orderClause = `ORDER BY csd.total_experience_months ASC, csd.updated_at DESC, csd.candidate_id DESC`;
    } else if (sortBy === 'RECENTLY_UPDATED') {
      orderClause = `ORDER BY csd.updated_at DESC, csd.candidate_id DESC`;
    } else if (sortBy === 'QUALITY_SCORE') {
      orderClause = `ORDER BY csd.quality_score DESC, csd.updated_at DESC, csd.candidate_id DESC`;
    }

    // Keyset cursor handling
    if (options.cursor) {
      if (sortBy === 'QUALITY_SCORE') {
        const qScore = options.cursor.qualityScore ?? options.cursor.score;
        whereClauses.push(
          `(csd.quality_score, csd.candidate_id) < ($${paramIdx++}, $${paramIdx++})`
        );
        params.push(qScore, options.cursor.candidateId);
      } else if (sortBy === 'EXPERIENCE_DESC') {
        const exp = options.cursor.experience ?? 0;
        whereClauses.push(
          `(csd.total_experience_months, csd.candidate_id) < ($${paramIdx++}, $${paramIdx++})`
        );
        params.push(exp, options.cursor.candidateId);
      } else if (sortBy === 'EXPERIENCE_ASC') {
        const exp = options.cursor.experience ?? 0;
        whereClauses.push(
          `(csd.total_experience_months, csd.candidate_id) > ($${paramIdx++}, $${paramIdx++})`
        );
        params.push(exp, options.cursor.candidateId);
      } else if (sortBy === 'RECENTLY_UPDATED') {
        whereClauses.push(
          `(csd.updated_at, csd.candidate_id) < ($${paramIdx++}::timestamptz, $${paramIdx++})`
        );
        params.push(options.cursor.updatedAt, options.cursor.candidateId);
      } else {
        // RELEVANCE
        whereClauses.push(
          `(${relevanceFormula}, csd.candidate_id) < ($${paramIdx++}, $${paramIdx++})`
        );
        params.push(options.cursor.score, options.cursor.candidateId);
      }
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const limitParam = `$${paramIdx++}`;
    params.push(limit);

    const sql = `
      SELECT 
        csd.candidate_id,
        csd.canonical_slug,
        csd.full_name,
        csd.current_job_title,
        csd.current_company,
        csd.current_city,
        csd.current_state,
        csd.current_country,
        csd.willing_to_relocate,
        csd.preferred_locations,
        csd.work_mode_preference,
        csd.total_experience_months,
        csd.has_cv,
        csd.status,
        csd.quality_score,
        csd.canonical_skills,
        csd.summary_snippet,
        csd.cv_snippet,
        csd.updated_at,
        ${relevanceFormula} AS score
      FROM candidate_search_documents csd
      ${whereSql}
      ${orderClause}
      LIMIT ${limitParam};
    `;

    return { sql, params };
  }
}

export const searchQueryBuilder = new SearchQueryBuilderService();
