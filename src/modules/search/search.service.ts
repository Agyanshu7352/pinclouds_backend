// ============================================================================
// Pinclouds — Candidate Search Service (PROMPT 05)
// ============================================================================

import { prisma } from '../../config/database';
import { nlParserService } from './parser/nlParser.service';
import { searchQueryBuilder, type SearchQueryOptions } from './services/queryBuilder.service';
import { searchCacheService } from './services/searchCache.service';
import { searchAnalyticsService } from './services/searchAnalytics.service';
import { normalizeSkill, CANONICAL_SKILLS } from './normalizers/skill.normalizer';
import { normalizeLocation, CANONICAL_LOCATIONS } from './normalizers/location.normalizer';
import { SearchIntentSchema, type SearchIntent } from './parser/searchIntent.schema';
import type { SearchCandidatesRequest } from './search.schema';
import type { AuthContext } from '../../types';

export interface SearchCandidateItem {
  id: string;
  canonicalSlug: string;
  fullName: string;
  currentJobTitle: string | null;
  currentCompany: string | null;
  currentCity: string | null;
  currentState: string | null;
  currentCountry: string;
  totalExperienceMonths: number;
  hasCv: boolean;
  qualityScore: number;
  canonicalSkills: string[];
  matchingSkills: string[];
  relevanceScore: number;
  highlights: string[];
  organizationContext?: {
    hasNotes: boolean;
    notesCount: number;
  };
}

export interface SearchResponsePayload {
  items: SearchCandidateItem[];
  pagination: {
    limit: number;
    nextCursor: string | null;
    hasMore: boolean;
    totalEstimated: number;
  };
  meta: {
    intent: SearchIntent;
    executionTimeMs: number;
    cacheHit: boolean;
  };
}

export class SearchService {
  /**
   * Main candidate discovery pipeline
   */
  public async search(
    req: SearchCandidatesRequest,
    authContext?: AuthContext
  ): Promise<SearchResponsePayload> {
    const startTime = Date.now();

    // 1. Build & Normalize Search Intent
    let intent: SearchIntent;

    if (req.query && req.query.trim()) {
      // Natural language / free-text parsing
      intent = nlParserService.parse(req.query);
    } else {
      intent = SearchIntentSchema.parse({});
    }

    // Merge explicit structured filters if provided
    if (req.skills) {
      if (req.skills.required && req.skills.required.length > 0) {
        const canonicalReq = req.skills.required.map((s) => normalizeSkill(s).canonicalSlug);
        intent.requiredSkills = Array.from(new Set([...intent.requiredSkills, ...canonicalReq]));
      }
      if (req.skills.optional && req.skills.optional.length > 0) {
        const canonicalOpt = req.skills.optional.map((s) => normalizeSkill(s).canonicalSlug);
        intent.optionalSkills = Array.from(new Set([...intent.optionalSkills, ...canonicalOpt]));
      }
      if (req.skills.excluded && req.skills.excluded.length > 0) {
        const canonicalExc = req.skills.excluded.map((s) => normalizeSkill(s).canonicalSlug);
        intent.excludedSkills = Array.from(new Set([...intent.excludedSkills, ...canonicalExc]));
      }
    }

    if (req.experience) {
      if (req.experience.minMonths !== undefined) {
        intent.minExperienceMonths = req.experience.minMonths;
      } else if (req.experience.minYears !== undefined) {
        intent.minExperienceMonths = Math.round(req.experience.minYears * 12);
      }

      if (req.experience.maxMonths !== undefined) {
        intent.maxExperienceMonths = req.experience.maxMonths;
      } else if (req.experience.maxYears !== undefined) {
        intent.maxExperienceMonths = Math.round(req.experience.maxYears * 12);
      }
    }

    if (req.location) {
      if (req.location.cities && req.location.cities.length > 0) {
        const canonicalCities = req.location.cities.map((c) => normalizeLocation(c).canonicalCity);
        intent.targetCities = Array.from(new Set([...intent.targetCities, ...canonicalCities]));
      }
      if (req.location.includeRelocation !== undefined) {
        intent.includeRelocation = req.location.includeRelocation;
      }
      if (req.location.workModes && req.location.workModes.length > 0) {
        intent.workModes = req.location.workModes;
      }
    }

    if (req.cvAvailability) {
      intent.cvAvailability = req.cvAvailability;
    }
    if (req.targetCompanies && req.targetCompanies.length > 0) {
      intent.targetCompanies = req.targetCompanies;
    }
    if (req.excludedCompanies && req.excludedCompanies.length > 0) {
      intent.excludedCompanies = req.excludedCompanies;
    }
    if (req.minQualityScore) {
      intent.minQualityScore = req.minQualityScore;
    }

    // 2. Decode Keyset Cursor
    let parsedCursor: SearchQueryOptions['cursor'];
    if (req.cursor) {
      try {
        const decoded = Buffer.from(req.cursor, 'base64').toString('utf8');
        parsedCursor = JSON.parse(decoded);
      } catch (err) {
        // Invalid cursor ignored
      }
    }

    const queryOptions: SearchQueryOptions = {
      limit: req.limit || 25,
      cursor: parsedCursor,
      sortBy: req.sortBy || 'RELEVANCE',
    };

    // 3. Check Redis Cache
    const cacheKey = searchCacheService.generateKey(intent, queryOptions);
    let cacheHit = false;

    if (!parsedCursor) {
      const cached = await searchCacheService.get(cacheKey);
      if (cached) {
        cacheHit = true;
        const durationMs = Date.now() - startTime;
        searchAnalyticsService.logSearch({
          recruiterId: authContext?.userId,
          organizationId: authContext?.organizationId,
          queryType: req.query ? 'NATURAL_LANGUAGE' : 'STRUCTURED',
          rawQuery: req.query,
          intent,
          resultCount: cached.items.length,
          durationMs,
          cacheHit: true,
        });

        return {
          items: cached.items,
          pagination: {
            limit: queryOptions.limit || 25,
            nextCursor: cached.nextCursor || null,
            hasMore: !!cached.nextCursor,
            totalEstimated: cached.totalEstimated,
          },
          meta: {
            intent,
            executionTimeMs: durationMs,
            cacheHit: true,
          },
        };
      }
    }

    // 4. Build and Execute Parameterized SQL Query
    const builtQuery = searchQueryBuilder.build(intent, queryOptions);
    const rawRows: any[] = await prisma.$queryRawUnsafe(builtQuery.sql, ...builtQuery.params);

    // 5. Tenant Scoping & Note Context
    let noteCountsMap = new Map<string, number>();
    if (authContext?.organizationId && rawRows.length > 0) {
      const candidateIds = rawRows.map((r) => r.candidate_id);
      const notes = await prisma.candidateNote.groupBy({
        by: ['candidateId'],
        where: {
          organizationId: authContext.organizationId,
          candidateId: { in: candidateIds },
        },
        _count: { id: true },
      });
      for (const n of notes) {
        noteCountsMap.set(n.candidateId, n._count.id);
      }
    }

    // 6. Format Items & Highlights
    const items: SearchCandidateItem[] = rawRows.map((row) => {
      const matchingSkills = (row.canonical_skills || []).filter((s: string) =>
        intent.requiredSkills.includes(s) || intent.optionalSkills.includes(s)
      );

      // Generate snippet highlights
      const highlights: string[] = [];
      if (row.summary_snippet) {
        highlights.push(row.summary_snippet.slice(0, 160));
      } else if (row.cv_snippet) {
        highlights.push(row.cv_snippet.slice(0, 160) + '...');
      }

      const notesCount = noteCountsMap.get(row.candidate_id) || 0;

      return {
        id: row.candidate_id,
        canonicalSlug: row.canonical_slug,
        fullName: row.full_name,
        currentJobTitle: row.current_job_title,
        currentCompany: row.current_company,
        currentCity: row.current_city,
        currentState: row.current_state,
        currentCountry: row.current_country || 'India',
        totalExperienceMonths: row.total_experience_months || 0,
        hasCv: row.has_cv || false,
        qualityScore: row.quality_score || 0,
        canonicalSkills: row.canonical_skills || [],
        matchingSkills,
        relevanceScore: Math.round(Number(row.score) || 0),
        highlights,
        organizationContext: authContext?.organizationId
          ? {
              hasNotes: notesCount > 0,
              notesCount,
            }
          : undefined,
      };
    });

    // 7. Keyset Pagination Next Cursor
    let nextCursor: string | null = null;
    const hasMore = items.length === (queryOptions.limit || 25);
    if (hasMore && rawRows.length > 0) {
      const lastRow = rawRows[rawRows.length - 1];
      const cursorObj = {
        score: Number(lastRow.score) || 0,
        updatedAt: new Date(lastRow.updated_at).toISOString(),
        candidateId: lastRow.candidate_id,
        qualityScore: Number(lastRow.quality_score) || 0,
        experience: Number(lastRow.total_experience_months) || 0,
      };
      nextCursor = Buffer.from(JSON.stringify(cursorObj)).toString('base64');
    }

    const durationMs = Date.now() - startTime;

    // 8. Record Telemetry
    searchAnalyticsService.logSearch({
      recruiterId: authContext?.userId,
      organizationId: authContext?.organizationId,
      queryType: req.query ? 'NATURAL_LANGUAGE' : 'STRUCTURED',
      rawQuery: req.query,
      intent,
      resultCount: items.length,
      durationMs,
      cacheHit: false,
    });

    // 9. Cache Initial Pages (without cursor)
    if (!parsedCursor) {
      await searchCacheService.set(cacheKey, {
        items,
        nextCursor,
        totalEstimated: items.length,
        cachedAt: new Date().toISOString(),
      });
    }

    return {
      items,
      pagination: {
        limit: queryOptions.limit || 25,
        nextCursor,
        hasMore,
        totalEstimated: items.length,
      },
      meta: {
        intent,
        executionTimeMs: durationMs,
        cacheHit: false,
      },
    };
  }

  /**
   * Search suggestions for autocomplete (skills, cities, roles)
   */
  public getSuggestions(query: string, type: 'skill' | 'location' | 'role' | 'all' = 'all') {
    const q = query.toLowerCase().trim();
    const results: { text: string; category: string; slug?: string }[] = [];

    // Skills
    if (type === 'skill' || type === 'all') {
      for (const skill of CANONICAL_SKILLS) {
        if (skill.name.toLowerCase().includes(q) || skill.aliases.some((a) => a.includes(q))) {
          results.push({ text: skill.name, category: 'Skill', slug: skill.slug });
        }
        if (results.length >= 8) break;
      }
    }

    // Locations
    if (type === 'location' || type === 'all') {
      for (const loc of CANONICAL_LOCATIONS) {
        if (loc.city.toLowerCase().includes(q) || loc.aliases.some((a) => a.includes(q))) {
          results.push({ text: `${loc.city}, ${loc.state}`, category: 'Location' });
        }
        if (results.length >= 15) break;
      }
    }

    // Common Job Roles
    if (type === 'role' || type === 'all') {
      const roles = [
        'Frontend Developer',
        'Backend Developer',
        'Full Stack Developer',
        'DevOps Engineer',
        'Software Engineer',
        'Data Scientist',
        'Mobile Developer',
      ];
      for (const r of roles) {
        if (r.toLowerCase().includes(q)) {
          results.push({ text: r, category: 'Role' });
        }
      }
    }

    return results.slice(0, 10);
  }
}

export const searchService = new SearchService();
