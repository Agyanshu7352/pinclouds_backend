// Pinclouds CV Intelligence Platform
// Controlled Normalization Dictionaries & Normalization Utilities

export const CITY_ALIASES: Record<string, string> = {
  calcutta: 'Kolkata',
  kolkata: 'Kolkata',
  bombay: 'Mumbai',
  mumbai: 'Mumbai',
  bangalore: 'Bengaluru',
  bengaluru: 'Bengaluru',
  madras: 'Chennai',
  chennai: 'Chennai',
  gurgaon: 'Gurugram',
  gurugram: 'Gurugram',
  delhi: 'New Delhi',
  'new delhi': 'New Delhi',
  hyderabad: 'Hyderabad',
  pune: 'Pune',
  noida: 'Noida',
  sanfrancisco: 'San Francisco',
  sf: 'San Francisco',
  nyc: 'New York',
  'new york': 'New York',
  london: 'London',
  singapore: 'Singapore',
  dubai: 'Dubai'
};

export const DESIGNATION_ALIASES: Record<string, string> = {
  // Software Engineering
  'frontend developer': 'Software Engineer',
  'front end developer': 'Software Engineer',
  'frontend engineer': 'Software Engineer',
  'front-end engineer': 'Software Engineer',
  'backend developer': 'Software Engineer',
  'back end developer': 'Software Engineer',
  'backend engineer': 'Software Engineer',
  'full stack developer': 'Software Engineer',
  'fullstack developer': 'Software Engineer',
  'full stack engineer': 'Software Engineer',
  'software engineer': 'Software Engineer',
  'software developer': 'Software Engineer',
  'software development engineer': 'Software Engineer',
  'sde 1': 'Software Engineer',
  'sde 2': 'Software Engineer',
  'sde i': 'Software Engineer',
  'sde ii': 'Software Engineer',
  'lead software engineer': 'Lead Software Engineer',
  'tech lead': 'Lead Software Engineer',
  'technical lead': 'Lead Software Engineer',
  'engineering manager': 'Engineering Manager',
  // DevOps & Cloud
  'devops engineer': 'DevOps Engineer',
  'cloud engineer': 'DevOps Engineer',
  'site reliability engineer': 'Site Reliability Engineer',
  'sre': 'Site Reliability Engineer',
  'platform engineer': 'DevOps Engineer',
  // Data & AI
  'data scientist': 'Data Scientist',
  'machine learning engineer': 'Data Scientist',
  'ml engineer': 'Data Scientist',
  'ai engineer': 'Data Scientist',
  'data engineer': 'Data Engineer',
  'data analyst': 'Data Analyst',
  'business analyst': 'Business Analyst',
  // Product & Design
  'product manager': 'Product Manager',
  'associate product manager': 'Product Manager',
  'ui/ux designer': 'Product Designer',
  'product designer': 'Product Designer',
  'qa engineer': 'QA Engineer',
  'test automation engineer': 'QA Engineer'
};

export const SKILL_ALIASES: Record<string, string> = {
  reactjs: 'React',
  'react.js': 'React',
  react: 'React',
  nextjs: 'Next.js',
  'next.js': 'Next.js',
  nodejs: 'Node.js',
  'node.js': 'Node.js',
  typescript: 'TypeScript',
  ts: 'TypeScript',
  javascript: 'JavaScript',
  js: 'JavaScript',
  python3: 'Python',
  py: 'Python',
  golang: 'Go',
  postgresql: 'PostgreSQL',
  postgres: 'PostgreSQL',
  mongodb: 'MongoDB',
  mongo: 'MongoDB',
  k8s: 'Kubernetes',
  kube: 'Kubernetes',
  docker: 'Docker',
  terraform: 'Terraform',
  aws: 'AWS',
  gcp: 'GCP',
  azure: 'Azure',
  'tailwind css': 'Tailwind CSS',
  tailwindcss: 'Tailwind CSS',
  tailwind: 'Tailwind CSS',
  graphql: 'GraphQL',
  redux: 'Redux',
  fastapi: 'FastAPI',
  django: 'Django',
  flask: 'Flask',
  pytorch: 'PyTorch',
  tensorflow: 'TensorFlow',
  llm: 'LLMs',
  llms: 'LLMs',
  nlp: 'NLP'
};

export function normalizeCity(rawCity: string | null | undefined): string | null {
  if (!rawCity) return null;
  const cleaned = rawCity.trim().toLowerCase();
  return CITY_ALIASES[cleaned] || (rawCity.trim().charAt(0).toUpperCase() + rawCity.trim().slice(1));
}

export function normalizeDesignation(rawTitle: string | null | undefined): string {
  if (!rawTitle) return 'Software Engineer';
  const cleaned = rawTitle.trim().toLowerCase();
  return DESIGNATION_ALIASES[cleaned] || rawTitle.trim();
}

export function normalizeSkills(rawSkills: string[] | null | undefined): string[] {
  if (!rawSkills || !Array.isArray(rawSkills)) return [];
  const normalizedSet = new Set<string>();

  for (const s of rawSkills) {
    if (!s || typeof s !== 'string') continue;
    const cleanKey = s.trim().toLowerCase();
    const canon = SKILL_ALIASES[cleanKey] || s.trim();
    if (canon.length > 1) {
      normalizedSet.add(canon);
    }
  }

  return Array.from(normalizedSet);
}

