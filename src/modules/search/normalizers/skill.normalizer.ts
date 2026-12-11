// ============================================================================
// Pinclouds — Skill Taxonomy & Normalizer (PROMPT 05)
// ============================================================================

export interface CanonicalSkill {
  name: string;
  slug: string;
  category: string;
  aliases: string[];
  relatedSlugs: string[];
}

// ---------------------------------------------------------------------------
// Canonical Skill Taxonomy
// ---------------------------------------------------------------------------
export const CANONICAL_SKILLS: CanonicalSkill[] = [
  // Frontend Web Development
  {
    name: 'React',
    slug: 'react',
    category: 'Frontend Web Development',
    aliases: ['reactjs', 'react.js', 'react js', 'react 18', 'react 17'],
    relatedSlugs: ['nextjs', 'redux', 'typescript', 'javascript', 'html', 'css'],
  },
  {
    name: 'Next.js',
    slug: 'nextjs',
    category: 'Frontend Web Development',
    aliases: ['next.js', 'next js', 'next'],
    relatedSlugs: ['react', 'typescript', 'ssr'],
  },
  {
    name: 'Angular',
    slug: 'angular',
    category: 'Frontend Web Development',
    aliases: ['angularjs', 'angular.js', 'angular 2+', 'angular 14', 'angular 15', 'angular 16'],
    relatedSlugs: ['typescript', 'rxjs'],
  },
  {
    name: 'Vue.js',
    slug: 'vue',
    category: 'Frontend Web Development',
    aliases: ['vue', 'vuejs', 'vue.js', 'vue 3', 'nuxt', 'nuxtjs'],
    relatedSlugs: ['javascript', 'typescript', 'pinia', 'vuex'],
  },
  {
    name: 'TypeScript',
    slug: 'typescript',
    category: 'Programming Languages',
    aliases: ['ts'],
    relatedSlugs: ['javascript', 'node-js', 'react', 'angular'],
  },
  {
    name: 'JavaScript',
    slug: 'javascript',
    category: 'Programming Languages',
    aliases: ['js', 'es6', 'es2020', 'ecmascript'],
    relatedSlugs: ['typescript', 'node-js', 'react'],
  },
  {
    name: 'HTML5',
    slug: 'html',
    category: 'Frontend Web Development',
    aliases: ['html', 'html5'],
    relatedSlugs: ['css', 'javascript'],
  },
  {
    name: 'CSS3',
    slug: 'css',
    category: 'Frontend Web Development',
    aliases: ['css', 'css3', 'scss', 'sass', 'tailwind', 'tailwindcss'],
    relatedSlugs: ['html', 'javascript'],
  },

  // Backend & Programming Languages
  {
    name: 'Node.js',
    slug: 'node-js',
    category: 'Backend Web Development',
    aliases: ['node', 'nodejs', 'node.js', 'express', 'express.js', 'nestjs'],
    relatedSlugs: ['javascript', 'typescript', 'backend', 'postgresql', 'mongodb'],
  },
  {
    name: 'Python',
    slug: 'python',
    category: 'Programming Languages',
    aliases: ['python3', 'python 3', 'py', 'django', 'fastapi', 'flask'],
    relatedSlugs: ['django', 'fastapi', 'aws', 'data-science', 'sql'],
  },
  {
    name: 'Java',
    slug: 'java',
    category: 'Programming Languages',
    aliases: ['java 8', 'java 11', 'java 17', 'core java'],
    relatedSlugs: ['spring-boot', 'spring', 'hibernate', 'microservices'],
  },
  {
    name: 'Spring Boot',
    slug: 'spring-boot',
    category: 'Backend Web Development',
    aliases: ['springboot', 'spring-boot', 'spring boot', 'spring framework'],
    relatedSlugs: ['java', 'microservices', 'hibernate'],
  },
  {
    name: 'Golang',
    slug: 'go',
    category: 'Programming Languages',
    aliases: ['go', 'golang'],
    relatedSlugs: ['microservices', 'docker', 'kubernetes'],
  },
  {
    name: 'C++',
    slug: 'c-plus-plus',
    category: 'Programming Languages',
    aliases: ['c++', 'cpp'],
    relatedSlugs: ['c', 'data-structures', 'algorithms'],
  },
  {
    name: 'C#',
    slug: 'c-sharp',
    category: 'Programming Languages',
    aliases: ['c#', 'csharp', '.net', 'dotnet', '.net core', 'asp.net'],
    relatedSlugs: ['azure', 'sql-server'],
  },
  {
    name: 'PHP',
    slug: 'php',
    category: 'Programming Languages',
    aliases: ['php7', 'php8', 'laravel', 'symfony'],
    relatedSlugs: ['mysql', 'wordpress'],
  },

  // Databases
  {
    name: 'PostgreSQL',
    slug: 'postgresql',
    category: 'Databases',
    aliases: ['postgres', 'pgsql', 'postgresql', 'psql'],
    relatedSlugs: ['sql', 'database', 'prisma'],
  },
  {
    name: 'MongoDB',
    slug: 'mongodb',
    category: 'Databases',
    aliases: ['mongo', 'mongodb', 'mongoose'],
    relatedSlugs: ['nosql', 'node-js'],
  },
  {
    name: 'MySQL',
    slug: 'mysql',
    category: 'Databases',
    aliases: ['mysql', 'mariadb'],
    relatedSlugs: ['sql', 'database'],
  },
  {
    name: 'Redis',
    slug: 'redis',
    category: 'Databases',
    aliases: ['redis cache', 'keydb'],
    relatedSlugs: ['caching', 'node-js', 'backend'],
  },

  // Cloud & DevOps
  {
    name: 'AWS',
    slug: 'aws',
    category: 'Cloud & Infrastructure',
    aliases: ['amazon web services', 'aws lambda', 'ec2', 's3', 'rds'],
    relatedSlugs: ['docker', 'kubernetes', 'cloud', 'devops'],
  },
  {
    name: 'Docker',
    slug: 'docker',
    category: 'DevOps & Containers',
    aliases: ['docker-compose', 'containerization'],
    relatedSlugs: ['kubernetes', 'devops', 'ci-cd'],
  },
  {
    name: 'Kubernetes',
    slug: 'kubernetes',
    category: 'DevOps & Containers',
    aliases: ['k8s', 'kube'],
    relatedSlugs: ['docker', 'cloud', 'devops'],
  },
  {
    name: 'Azure',
    slug: 'azure',
    category: 'Cloud & Infrastructure',
    aliases: ['microsoft azure', 'azure devops'],
    relatedSlugs: ['cloud', 'devops', 'c-sharp'],
  },
  {
    name: 'Google Cloud Platform',
    slug: 'gcp',
    category: 'Cloud & Infrastructure',
    aliases: ['google cloud', 'gcp', 'google cloud platform'],
    relatedSlugs: ['cloud', 'kubernetes'],
  },

  // Mobile
  {
    name: 'React Native',
    slug: 'react-native',
    category: 'Mobile Development',
    aliases: ['react native', 'rn', 'react-native'],
    relatedSlugs: ['react', 'mobile', 'javascript', 'typescript'],
  },
  {
    name: 'Flutter',
    slug: 'flutter',
    category: 'Mobile Development',
    aliases: ['flutter', 'dart'],
    relatedSlugs: ['mobile', 'dart'],
  },
  {
    name: 'Android',
    slug: 'android',
    category: 'Mobile Development',
    aliases: ['android sdk', 'kotlin', 'android development'],
    relatedSlugs: ['kotlin', 'java', 'mobile'],
  },
  {
    name: 'iOS',
    slug: 'ios',
    category: 'Mobile Development',
    aliases: ['ios sdk', 'swift', 'objective-c'],
    relatedSlugs: ['swift', 'mobile'],
  },
];

// Precompute index maps for fast O(1) lookups
const SLUG_TO_SKILL = new Map<string, CanonicalSkill>();
const ALIAS_TO_SLUG = new Map<string, string>();

for (const skill of CANONICAL_SKILLS) {
  SLUG_TO_SKILL.set(skill.slug, skill);
  ALIAS_TO_SLUG.set(skill.slug.toLowerCase(), skill.slug);
  ALIAS_TO_SLUG.set(skill.name.toLowerCase(), skill.slug);
  for (const alias of skill.aliases) {
    ALIAS_TO_SLUG.set(alias.toLowerCase().trim(), skill.slug);
  }
}

/**
 * Normalizes a raw skill string into its canonical slug
 */
export function normalizeSkill(raw: string): { canonicalSlug: string; displayName: string; isCanonical: boolean } {
  const cleaned = raw.toLowerCase().trim();
  const slug = ALIAS_TO_SLUG.get(cleaned);

  if (slug && SLUG_TO_SKILL.has(slug)) {
    const canonical = SLUG_TO_SKILL.get(slug)!;
    return {
      canonicalSlug: canonical.slug,
      displayName: canonical.name,
      isCanonical: true,
    };
  }

  // Fallback for non-cataloged skills: kebab-case slug
  const fallbackSlug = cleaned
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

  return {
    canonicalSlug: fallbackSlug || cleaned,
    displayName: raw.trim(),
    isCanonical: false,
  };
}

export function getCanonicalSkillBySlug(slug: string): CanonicalSkill | undefined {
  return SLUG_TO_SKILL.get(slug);
}

export function getAllCanonicalSkills(): CanonicalSkill[] {
  return CANONICAL_SKILLS;
}

export function getSkillAffinity(searchedSlug: string, candidateSlug: string): number {
  if (searchedSlug === candidateSlug) return 1.0;
  const canonical = SLUG_TO_SKILL.get(searchedSlug);
  if (canonical && canonical.relatedSlugs.includes(candidateSlug)) {
    return 0.5; // Related ecosystem affinity
  }
  return 0.0;
}
