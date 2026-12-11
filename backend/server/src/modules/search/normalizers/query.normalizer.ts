// ============================================================================
// Pinclouds — Query Normalizer (PROMPT 05)
// ============================================================================

/**
 * Technical tokens with meaningful punctuation that must NOT be stripped
 */
const PRESERVED_TOKENS: Record<string, string> = {
  'c++': '__TECH_CPP__',
  'c#': '__TECH_CSHARP__',
  '.net': '__TECH_DOTNET__',
  '.net core': '__TECH_DOTNET_CORE__',
  'node.js': '__TECH_NODEJS__',
  'vue.js': '__TECH_VUEJS__',
  'next.js': '__TECH_NEXTJS__',
  'angular.js': '__TECH_ANGULARJS__',
  'react.js': '__TECH_REACTJS__',
};

const RESTORE_TOKENS: Record<string, string> = {
  '__TECH_CPP__': 'c++',
  '__TECH_CSHARP__': 'c#',
  '__TECH_DOTNET__': '.net',
  '__TECH_DOTNET_CORE__': '.net core',
  '__TECH_NODEJS__': 'node.js',
  '__TECH_VUEJS__': 'vue.js',
  '__TECH_NEXTJS__': 'next.js',
  '__TECH_ANGULARJS__': 'angular.js',
  '__TECH_REACTJS__': 'react.js',
};

/**
 * Normalizes user free-text query while preserving technical punctuation
 */
export function normalizeQueryString(rawQuery: string): string {
  if (!rawQuery) return '';

  let normalized = ` ${rawQuery.toLowerCase().trim()} `;

  // 1. Protect preserved technical tokens
  for (const [token, placeholder] of Object.entries(PRESERVED_TOKENS)) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    normalized = normalized.replace(new RegExp(`(?<=[^a-z0-9_]|^)${escaped}(?=[^a-z0-9_]|$)`, 'gi'), ` ${placeholder} `);
  }

  // 2. Strip noise punctuation (keep alphanumeric, spaces, hyphens, and placeholder underscores)
  normalized = normalized.replace(/[^\w\s-]/g, ' ');

  // 3. Restore technical tokens
  for (const [placeholder, token] of Object.entries(RESTORE_TOKENS)) {
    normalized = normalized.replace(new RegExp(placeholder, 'g'), token);
  }

  // 4. Collapse consecutive whitespace
  normalized = normalized.replace(/\s+/g, ' ').trim();

  return normalized;
}

/**
 * Transforms normalized query into PostgreSQL tsquery-safe term
 */
export function toTsQueryTerms(query: string): string[] {
  const normalized = normalizeQueryString(query);
  if (!normalized) return [];

  // Split into tokens, filtering out short stop words
  const stopWords = new Set(['with', 'and', 'for', 'in', 'at', 'the', 'of', 'to', 'a', 'an', 'on']);
  return normalized
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length > 1 && !stopWords.has(term));
}
