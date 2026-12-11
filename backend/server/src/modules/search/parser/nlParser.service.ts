// ============================================================================
// Pinclouds — Natural Language Query Parser Service (PROMPT 05)
// ============================================================================

import { SearchIntentSchema, type SearchIntent } from './searchIntent.schema';
import { normalizeSkill, CANONICAL_SKILLS } from '../normalizers/skill.normalizer';
import { normalizeLocation, CANONICAL_LOCATIONS } from '../normalizers/location.normalizer';
import { normalizeQueryString } from '../normalizers/query.normalizer';

export class NaturalLanguageParserService {
  /**
   * Parses natural-language recruiter query or raw search input into validated SearchIntent
   */
  public parse(rawQuery: string): SearchIntent {
    if (!rawQuery || !rawQuery.trim()) {
      return SearchIntentSchema.parse({});
    }

    const text = rawQuery.toLowerCase();
    const normalizedText = normalizeQueryString(rawQuery);

    // 1. Parse Experience
    let minExpMonths = 0;
    let maxExpMonths: number | null = null;

    // Matches: "3-5 years", "3 to 5 yrs", "3 - 5 yrs"
    const rangeMatch = text.match(/(\d+)\s*(?:-|to)\s*(\d+)\s*(?:years?|yrs?)/i);
    if (rangeMatch) {
      minExpMonths = parseInt(rangeMatch[1], 10) * 12;
      maxExpMonths = parseInt(rangeMatch[2], 10) * 12;
    } else {
      // Matches: "4+ years", "4+ yrs", "at least 4 years", "min 4 yrs"
      const minMatch = text.match(/(?:at least|min|minimum)?\s*(\d+)\s*\+?\s*(?:years?|yrs?)/i);
      if (minMatch) {
        minExpMonths = parseInt(minMatch[1], 10) * 12;
      }
    }

    // Seniority inferences if numerical experience was not explicit
    if (minExpMonths === 0) {
      if (/\b(lead|principal|architect|staff)\b/i.test(text)) {
        minExpMonths = 96; // 8+ years
      } else if (/\b(senior|sr\.?)\b/i.test(text)) {
        minExpMonths = 60; // 5+ years
      } else if (/\b(mid-level|mid level|intermediate)\b/i.test(text)) {
        minExpMonths = 24; // 2+ years
        maxExpMonths = 60;
      } else if (/\b(junior|jr\.?|fresher|entry level|graduate)\b/i.test(text)) {
        minExpMonths = 0;
        maxExpMonths = 24;
      }
    }

    // 2. Parse Exclusions ("without PHP", "no PHP", "not PHP", "exclude PHP")
    const excludedSkills: string[] = [];
    const exclusionRegex = /(?:without|no|not|exclude|excluding)\s+([a-zA-Z0-9.+]+)/gi;
    let match: RegExpExecArray | null;
    while ((match = exclusionRegex.exec(text)) !== null) {
      const term = match[1];
      const norm = normalizeSkill(term);
      excludedSkills.push(norm.canonicalSlug);
    }

    // 3. Parse Skills
    const requiredSkills: string[] = [];
    const optionalSkills: string[] = [];

    // Nice to have patterns: "good to have X", "nice to have X", "bonus X"
    const niceToHaveTerms = new Set<string>();
    const niceMatch = text.match(/(?:good to have|nice to have|optional|preferred|bonus)\s+([a-zA-Z0-9.,\s]+)/i);
    if (niceMatch) {
      const parts = niceMatch[1].split(/[,\s]+/);
      for (const p of parts) {
        const norm = normalizeSkill(p);
        if (norm.isCanonical) {
          niceToHaveTerms.add(norm.canonicalSlug);
        }
      }
    }

    for (const skill of CANONICAL_SKILLS) {
      if (excludedSkills.includes(skill.slug)) continue;

      let matched = false;
      // Check canonical name boundary
      const nameRegex = new RegExp(`\\b${skill.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (nameRegex.test(normalizedText)) {
        matched = true;
      } else {
        // Check aliases
        for (const alias of skill.aliases) {
          const aliasRegex = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
          if (aliasRegex.test(normalizedText)) {
            matched = true;
            break;
          }
        }
      }

      if (matched) {
        if (niceToHaveTerms.has(skill.slug)) {
          optionalSkills.push(skill.slug);
        } else {
          requiredSkills.push(skill.slug);
        }
      }
    }

    // 4. Parse Locations
    const targetCities: string[] = [];
    for (const loc of CANONICAL_LOCATIONS) {
      const cityRegex = new RegExp(`\\b${loc.city.toLowerCase()}\\b`, 'i');
      if (cityRegex.test(text)) {
        targetCities.push(loc.city);
        continue;
      }
      for (const alias of loc.aliases) {
        const aliasRegex = new RegExp(`\\b${alias.toLowerCase()}\\b`, 'i');
        if (aliasRegex.test(text)) {
          targetCities.push(loc.city);
          break;
        }
      }
    }

    // 5. Work Modes & Relocation
    const workModes: ('REMOTE' | 'HYBRID' | 'ONSITE' | 'ANY')[] = [];
    if (/\b(remote|wfh|work from home)\b/i.test(text)) {
      workModes.push('REMOTE');
    }
    if (/\b(hybrid)\b/i.test(text)) {
      workModes.push('HYBRID');
    }

    const includeRelocation = /\b(relocate|relocation|willing to relocate)\b/i.test(text) || targetCities.length > 0;

    // 6. CV Availability
    let cvAvailability: 'ANY' | 'WITH_CV' | 'WITHOUT_CV' = 'ANY';
    if (/\b(with cv|has cv|cv available|having cv)\b/i.test(text)) {
      cvAvailability = 'WITH_CV';
    } else if (/\b(without cv|no cv|lacking cv|missing cv)\b/i.test(text)) {
      cvAvailability = 'WITHOUT_CV';
    }

    // 7. Parse Job Titles / Roles
    const jobTitles: string[] = [];
    const titlePatterns = [
      /\b(frontend|front-end|front end)(?:\s+(?:developer|engineer|dev))?\b/i,
      /\b(backend|back-end|back end)(?:\s+(?:developer|engineer|dev))?\b/i,
      /\b(full\s*stack|fullstack)(?:\s+(?:developer|engineer|dev))?\b/i,
      /\b(devops|dev-ops)(?:\s+(?:engineer|specialist))?\b/i,
      /\b(data engineer|data scientist|machine learning engineer)\b/i,
      /\b(software engineer|software developer|sde\s*[123]?)\b/i,
    ];

    for (const pattern of titlePatterns) {
      const m = text.match(pattern);
      if (m) {
        jobTitles.push(m[0].trim());
      }
    }

    // 8. Remaining non-stopword tokens as keywords
    const keywords = normalizedText
      .split(/\s+/)
      .filter((term) => {
        if (term.length < 3) return false;
        if (['developer', 'engineer', 'need', 'find', 'looking', 'candidate', 'candidates', 'with', 'years', 'experience', 'having'].includes(term)) {
          return false;
        }
        return true;
      });

    return SearchIntentSchema.parse({
      keywords,
      jobTitles,
      requiredSkills,
      optionalSkills,
      excludedSkills,
      minExperienceMonths: minExpMonths,
      maxExperienceMonths: maxExpMonths,
      targetCities,
      includeRelocation,
      workModes,
      cvAvailability,
      targetCompanies: [],
      excludedCompanies: [],
      minQualityScore: 0,
    });
  }
}

export const nlParserService = new NaturalLanguageParserService();
