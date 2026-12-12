/**
 * Phase 4 CV Extractor — section-aware, Groq-enriched, Zod-validated.
 *
 * Architecture:
 *   segmentCvSections()          – split raw text into named sections
 *   parseExperienceDateRanges()  – merge overlapping date ranges → professional months
 *   extractSkillsFromText()      – 70-skill table with aliases
 *   extractContactInfo()         – email / phone / LinkedIn regex
 *   buildHeuristicMetadata()     – synchronous heuristic pass (no network)
 *   extractFromAi()              – async Gemini JSON extraction, Zod validated
 *   extractCvMetadata()          – async main entry: heuristic + optional Groq merge
 */

import { z } from 'zod';
import { CVMetadata } from '../types/cv';
import { normalizeCity, normalizeDesignation, normalizeSkills } from '../normalization';
import { normalizeEmail, normalizePhone, normalizeLinkedInSlug } from '../identity/normalizer';
import { generateGeminiCompletion } from '../ai/geminiClient';
import { generateGroqCompletion } from '../ai/groqClient';

// ============================================================================
// 1. Section segmentation
// ============================================================================

export interface CvSections {
  raw: string;
  header: string;     // content before the first recognised section header
  summary: string;
  experience: string;
  education: string;
  skills: string;
  other: string;
}

/** Lines that look like CV section headers (all-caps or keyword-matched, short). */
const SECTION_PATTERNS: Record<keyof Omit<CvSections, 'raw' | 'header' | 'other'>, RegExp> = {
  summary:    /^\s*(?:(?:professional\s+)?(?:summary|profile|objective|about\s+me|overview|career\s+(?:objective|summary)))\s*:?\s*$/i,
  experience: /^\s*(?:(?:work\s+)?(?:experience|employment(?:\s+history)?|work\s+history|work\s+experience|professional\s+experience|career|experience\s+summary))\s*:?\s*$/i,
  education:  /^\s*(?:education(?:al\s+(?:background|qualifications?|details?))?|academic(?:\s+background)?|qualifications?)\s*:?\s*$/i,
  skills:     /^\s*(?:(?:technical\s+)?(?:skills?|core\s+competenc(?:y|ies)|areas?\s+of\s+expertise|key\s+skills?|technical\s+expertise|technologies))\s*:?\s*$/i,
};

export function segmentCvSections(text: string): CvSections {
  const lines = text.split('\n');
  const boundaries: Array<{ idx: number; type: keyof typeof SECTION_PATTERNS }> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.length > 60) continue;
    for (const [type, pattern] of Object.entries(SECTION_PATTERNS)) {
      if (pattern.test(line)) {
        boundaries.push({ idx: i, type: type as keyof typeof SECTION_PATTERNS });
        break;
      }
    }
  }

  const sections: CvSections = { raw: text, header: '', summary: '', experience: '', education: '', skills: '', other: '' };

  if (boundaries.length === 0) {
    sections.header = lines.slice(0, Math.min(12, lines.length)).join('\n');
    sections.other = text;
    return sections;
  }

  sections.header = lines.slice(0, boundaries[0].idx).join('\n');

  for (let i = 0; i < boundaries.length; i++) {
    const { idx, type } = boundaries[i];
    const nextIdx = boundaries[i + 1]?.idx ?? lines.length;
    const content = lines.slice(idx + 1, nextIdx).join('\n').trim();
    if (['summary', 'experience', 'education', 'skills'].includes(type)) {
      sections[type] = sections[type] ? sections[type] + '\n' + content : content;
    } else {
      sections.other = sections.other ? sections.other + '\n' + content : content;
    }
  }

  return sections;
}

// ============================================================================
// 2. Experience date-range parser (merge overlapping, return professional months)
// ============================================================================

const MONTH_NAMES: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
  apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
  aug: 7, august: 7, sep: 8, sept: 8, september: 8,
  oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

interface DatePoint { year: number; month: number }

function parseMonthYear(raw: string): DatePoint | null {
  const s = raw.trim().toLowerCase();
  if (/^(?:present|current|now|today|ongoing|till\s+(?:date|now)|to\s+date)$/.test(s)) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }
  // "Jan 2020" / "January 2020"
  const mmy = s.match(/^([a-z]+)\s+(\d{4})$/);
  if (mmy && MONTH_NAMES[mmy[1]] !== undefined) {
    const year = parseInt(mmy[2]);
    if (year >= 1990 && year <= new Date().getFullYear() + 1)
      return { year, month: MONTH_NAMES[mmy[1]] };
  }
  // "2020"
  const yyyy = s.match(/^(\d{4})$/);
  if (yyyy) {
    const year = parseInt(yyyy[1]);
    if (year >= 1990 && year <= new Date().getFullYear() + 1) return { year, month: 0 };
  }
  // "01/2020"
  const slash = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (slash) {
    const month = parseInt(slash[1]) - 1;
    const year = parseInt(slash[2]);
    if (month >= 0 && month <= 11 && year >= 1990) return { year, month };
  }
  return null;
}

function dp2n(dp: DatePoint) { return dp.year * 12 + dp.month; }

function mergeAndSum(intervals: Array<[number, number]>): number {
  if (!intervals.length) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [cs, ce] = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i];
    if (s <= ce + 1) { ce = Math.max(ce, e); }
    else { total += ce - cs + 1; cs = s; ce = e; }
  }
  total += ce - cs + 1;
  return total;
}

export interface ExperienceResult {
  totalMonths: number;
  professionalMonths: number;
  internshipMonths: number;
  totalYears: number;
  intervalCount: number;
}

// Looks at ~400 chars before the match for "intern" keyword.
function detectInternship(text: string, matchIndex: number): boolean {
  return /\bintern(?:ship)?\b/i.test(text.slice(Math.max(0, matchIndex - 400), matchIndex));
}

export function parseExperienceDateRanges(text: string): ExperienceResult {
  const empty: ExperienceResult = { totalMonths: 0, professionalMonths: 0, internshipMonths: 0, totalYears: 0, intervalCount: 0 };
  if (!text || text.length < 10) return empty;

  const RANGE_RE = /(?:((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4}|\d{1,2}\/\d{4}|\d{4}))\s*[-–—to]+\s*((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4}|\d{1,2}\/\d{4}|\d{4}|present|current|now|till\s+(?:date|now)|today|ongoing)/gi;

  const profIntervals: Array<[number, number]> = [];
  const internIntervals: Array<[number, number]> = [];
  let m: RegExpExecArray | null;

  while ((m = RANGE_RE.exec(text)) !== null) {
    const start = parseMonthYear(m[1]);
    const end = parseMonthYear(m[2]);
    if (!start || !end) continue;
    const sn = dp2n(start);
    const en = dp2n(end);
    if (sn > en || end.year - start.year > 50) continue;
    if (detectInternship(text, m.index)) internIntervals.push([sn, en]);
    else profIntervals.push([sn, en]);
  }

  const profMonths = mergeAndSum(profIntervals);
  const internMonths = mergeAndSum(internIntervals);
  const totalMonths = mergeAndSum([...profIntervals, ...internIntervals]);

  return {
    totalMonths,
    professionalMonths: profMonths,
    internshipMonths: internMonths,
    totalYears: Math.round((profMonths / 12) * 10) / 10,
    intervalCount: profIntervals.length + internIntervals.length,
  };
}

// ============================================================================
// 3. Skills table with aliases (70 canonical skills)
// ============================================================================

interface SkillDef { canonical: string; aliases: string[] }

const SKILLS_TABLE: SkillDef[] = [
  // Frontend
  { canonical: 'React',         aliases: ['reactjs', 'react.js', 'react native', 'react-native'] },
  { canonical: 'Next.js',       aliases: ['nextjs', 'next js'] },
  { canonical: 'Vue.js',        aliases: ['vue', 'vuejs', 'vue.js', 'nuxt', 'nuxtjs'] },
  { canonical: 'Angular',       aliases: ['angularjs', 'angular.js', 'angular 2+', 'angular2'] },
  { canonical: 'Svelte',        aliases: ['sveltekit'] },
  { canonical: 'TypeScript',    aliases: ['ts'] },
  { canonical: 'JavaScript',    aliases: ['js', 'es6', 'es2015', 'ecmascript', 'vanilla js', 'es2017'] },
  { canonical: 'HTML/CSS',      aliases: ['html5', 'css3', 'html', 'css', 'sass', 'scss', 'less'] },
  { canonical: 'Tailwind CSS',  aliases: ['tailwind', 'tailwindcss'] },
  { canonical: 'Redux',         aliases: ['redux toolkit', 'zustand', 'mobx', 'recoil', 'jotai'] },
  { canonical: 'React Query',   aliases: ['tanstack query', 'swr'] },
  // Backend
  { canonical: 'Node.js',       aliases: ['node', 'nodejs', 'node js'] },
  { canonical: 'Python',        aliases: ['python3', 'python 3'] },
  { canonical: 'Django',        aliases: ['django rest framework', 'drf'] },
  { canonical: 'FastAPI',       aliases: ['fast api'] },
  { canonical: 'Flask',         aliases: [] },
  { canonical: 'Java',          aliases: ['java 8', 'java 11', 'java 17', 'java ee', 'j2ee'] },
  { canonical: 'Spring Boot',   aliases: ['spring', 'spring mvc', 'spring framework', 'spring cloud'] },
  { canonical: 'Go',            aliases: ['golang', 'go lang'] },
  { canonical: 'PHP',           aliases: ['php7', 'php8'] },
  { canonical: 'Laravel',       aliases: ['lumen'] },
  { canonical: 'Ruby on Rails', aliases: ['ruby', 'rails', 'ror'] },
  { canonical: 'C++',           aliases: ['cpp', 'c plus plus'] },
  { canonical: 'C#',            aliases: ['csharp', 'c sharp', '.net', 'asp.net', 'dotnet', '.net core'] },
  { canonical: 'Rust',          aliases: ['rust lang'] },
  { canonical: 'Kotlin',        aliases: ['kotlin android'] },
  { canonical: 'Swift',         aliases: ['swiftui', 'ios development'] },
  // Databases
  { canonical: 'PostgreSQL',    aliases: ['postgres', 'psql', 'pg'] },
  { canonical: 'MySQL',         aliases: ['mariadb'] },
  { canonical: 'MongoDB',       aliases: ['mongo', 'mongoose'] },
  { canonical: 'Redis',         aliases: ['redis cache', 'ioredis'] },
  { canonical: 'Elasticsearch', aliases: ['elastic search', 'opensearch', 'elk'] },
  { canonical: 'DynamoDB',      aliases: ['dynamo db'] },
  { canonical: 'Oracle DB',     aliases: ['oracle', 'oracle database', 'pl/sql', 'plsql'] },
  { canonical: 'SQLite',        aliases: ['sqlite3'] },
  { canonical: 'Cassandra',     aliases: ['apache cassandra'] },
  // Cloud & DevOps
  { canonical: 'AWS',           aliases: ['amazon web services', 'ec2', 's3', 'aws lambda', 'aws cloud'] },
  { canonical: 'GCP',           aliases: ['google cloud', 'google cloud platform', 'gke', 'bigquery'] },
  { canonical: 'Azure',         aliases: ['microsoft azure', 'azure devops', 'azure cloud'] },
  { canonical: 'Docker',        aliases: ['dockerfile', 'docker compose', 'containerization'] },
  { canonical: 'Kubernetes',    aliases: ['k8s', 'kubectl', 'helm', 'k8'] },
  { canonical: 'Terraform',     aliases: ['terragrunt', 'iac'] },
  { canonical: 'CI/CD',         aliases: ['continuous integration', 'continuous deployment', 'github actions', 'gitlab ci', 'jenkins', 'circleci', 'travis ci'] },
  { canonical: 'Linux',         aliases: ['unix', 'bash scripting', 'shell script'] },
  { canonical: 'Git',           aliases: ['github', 'gitlab', 'bitbucket', 'version control'] },
  { canonical: 'Ansible',       aliases: ['ansible playbook'] },
  // Data & AI
  { canonical: 'Machine Learning', aliases: ['ml', 'supervised learning', 'deep learning', 'neural networks'] },
  { canonical: 'PyTorch',       aliases: ['torch', 'pytorch lightning'] },
  { canonical: 'TensorFlow',    aliases: ['tf', 'tensorflow 2', 'keras'] },
  { canonical: 'scikit-learn',  aliases: ['sklearn', 'scikit learn'] },
  { canonical: 'NLP',           aliases: ['natural language processing', 'spacy', 'nltk', 'hugging face', 'transformers'] },
  { canonical: 'LLMs',          aliases: ['large language models', 'openai', 'gpt-4', 'llama', 'mistral', 'generative ai'] },
  { canonical: 'Pandas',        aliases: ['pandas dataframe', 'data wrangling'] },
  { canonical: 'SQL',           aliases: ['structured query language', 'sql queries', 'tsql', 't-sql'] },
  { canonical: 'Apache Kafka',  aliases: ['kafka', 'kafka streams', 'confluent'] },
  { canonical: 'Apache Spark',  aliases: ['spark', 'pyspark'] },
  { canonical: 'GraphQL',       aliases: ['gql', 'apollo graphql'] },
  { canonical: 'REST API',      aliases: ['restful api', 'rest apis', 'rest services'] },
  { canonical: 'Microservices', aliases: ['microservice architecture', 'service mesh', 'grpc'] },
  // Testing
  { canonical: 'Jest',          aliases: ['jestjs', 'react testing library', 'rtl'] },
  { canonical: 'Cypress',       aliases: ['cypress.io', 'e2e testing'] },
  { canonical: 'Selenium',      aliases: ['selenium webdriver', 'selenium grid'] },
  { canonical: 'Playwright',    aliases: [] },
  // HR-domain
  { canonical: 'Recruitment',   aliases: ['recruiting', 'talent acquisition', 'sourcing', 'talent sourcing', 'headhunting'] },
  { canonical: 'HR Operations', aliases: ['hr ops', 'human resources', 'hris', 'hrm', 'hr management'] },
  { canonical: 'Employee Relations', aliases: ['employee engagement', 'grievance handling', 'er management'] },
  { canonical: 'Payroll',       aliases: ['payroll management', 'payroll processing', 'salary processing'] },
  { canonical: 'Talent Management', aliases: ['talent development', 'succession planning', 'performance appraisal'] },
  { canonical: 'Learning & Development', aliases: ['l&d', 'training and development', 'corporate training'] },
];

export function extractSkillsFromText(text: string, limit = 60): string[] {
  const lowerText = text.toLowerCase();
  const found: string[] = [];

  for (const { canonical, aliases } of SKILLS_TABLE) {
    const escaped = canonical.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matched =
      new RegExp(`\\b${escaped}\\b`, 'i').test(text) ||
      aliases.some(a => lowerText.includes(a.toLowerCase()));
    if (matched) found.push(canonical);
    if (found.length >= limit) break;
  }
  return found;
}

// ============================================================================
// 4. Contact info extraction (email, phone, LinkedIn)
// ============================================================================

export function extractContactInfo(text: string): {
  email: string | null;
  phone: string | null;
  linkedin: string | null;
} {
  // Email — RFC5321-safe pattern, skip noreply and example.com
  let email: string | null = null;
  const emailMatches = text.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g) || [];
  for (const em of emailMatches) {
    const norm = normalizeEmail(em);
    if (norm && !/noreply|no-reply|example\.com|example\.org|test\.com/i.test(norm)) {
      email = em.trim().toLowerCase();
      break;
    }
  }

  // Phone
  let phone: string | null = null;
  const phoneMatches = text.match(/(?:\+\d{1,3}[\s.\-]?)?(?:\(?\d{2,5}\)?[\s.\-]?)?\d{3,5}[\s.\-]?\d{4,5}/g) || [];
  for (const ph of phoneMatches) {
    if (/^(?:19|20)\d{2}[\s\-–](?:19|20)\d{2}$/.test(ph.trim())) continue;
    const digits = ph.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) continue;
    if (normalizePhone(ph)) { phone = ph.trim(); break; }
  }

  // LinkedIn
  let linkedin: string | null = null;
  const lim = text.match(/(?:https?:\/\/)?(?:[a-z]+\.)?linkedin\.com\/in\/[a-zA-Z0-9\-_%]+\/?/i);
  if (lim) {
    const slug = normalizeLinkedInSlug(lim[0]);
    if (slug) linkedin = lim[0].startsWith('http') ? lim[0] : `https://${lim[0]}`;
  }

  return { email, phone, linkedin };
}

// ============================================================================
// 5. Name extraction from header lines
// ============================================================================

function extractName(headerText: string, fileName: string): { name: string | null; confidence: number } {
  const lines = headerText.split('\n').map(l => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 6)) {
    if (/[@\/|]|linkedin|github|www\.|http|mobile|phone|email|address|contact|objective|summary|profile|curriculum|resume|dob|date/i.test(line)) continue;
    const words = line.split(/\s+/).filter(Boolean);
    if (words.length >= 1 && words.length <= 5 && line.length <= 60 && /^[a-zA-Z\s.\-'()]+$/.test(line)) {
      return { name: line, confidence: 0.90 };
    }
  }
  const cleanName = fileName.replace(/\.[^/.]+$/, '').replace(/[_\-.]+/g, ' ').trim();
  return cleanName.length > 1
    ? { name: cleanName.charAt(0).toUpperCase() + cleanName.slice(1), confidence: 0.55 }
    : { name: null, confidence: 0.0 };
}

// ============================================================================
// 6. Education extraction
// ============================================================================

function extractEducation(text: string): CVMetadata['education'] {
  if (!text) return [];
  const degree = /\b(b\.?tech|b\.?e(?:ng)?|m\.?tech|m\.?e(?:ng)?|b\.?sc|m\.?sc|b\.?a|m\.?a|mba|bca|mca|b\.?com|m\.?com|ph\.?d|diploma|bachelor(?:'s)?|master(?:'s)?|postgraduate|graduate)\b/i;
  const lines = text.split('\n').filter(l => l.trim());
  const result: CVMetadata['education'] = [];
  for (const line of lines) {
    const dm = degree.exec(line);
    if (!dm) continue;
    const yr = line.match(/\b(19|20)\d{2}\b/);
    result.push({
      degree: dm[0],
      field: undefined,
      institution: undefined,
      year: yr ? yr[0] : undefined,
    });
    if (result.length >= 4) break;
  }
  return result;
}

// ============================================================================
// 7. Synchronous heuristic metadata builder
// ============================================================================

const DESIGNATION_KEYWORDS = [
  'Software Engineer', 'Frontend Developer', 'Frontend Engineer', 'Backend Developer', 'Backend Engineer',
  'Full Stack Developer', 'Full Stack Engineer', 'DevOps Engineer', 'Cloud Engineer', 'SRE',
  'Site Reliability Engineer', 'Machine Learning Engineer', 'Data Scientist', 'Data Engineer',
  'QA Engineer', 'Quality Assurance', 'Product Manager', 'Product Owner', 'Scrum Master',
  'Business Analyst', 'Technical Lead', 'Tech Lead', 'Engineering Manager', 'VP Engineering',
  'Senior Software Engineer', 'Staff Engineer', 'Principal Engineer',
  'Recruiter', 'HR Manager', 'HR Executive', 'HR Generalist', 'Talent Acquisition',
  'HR Business Partner', 'UI Designer', 'UX Designer', 'UI/UX Designer',
  'Project Manager', 'Program Manager', 'Solution Architect', 'Software Architect',
];

const CITY_LIST = [
  'Kolkata', 'Bengaluru', 'Bangalore', 'Mumbai', 'Delhi', 'New Delhi', 'Gurugram', 'Gurgaon',
  'Hyderabad', 'Pune', 'Chennai', 'Noida', 'Ahmedabad', 'Jaipur', 'Lucknow', 'Surat',
  'Chandigarh', 'Bhopal', 'Indore', 'Coimbatore', 'Nagpur', 'Kochi', 'Visakhapatnam',
  'Vadodara', 'Mysuru', 'Mysore', 'Thiruvananthapuram', 'Patna', 'Ranchi',
];

export function buildHeuristicMetadata(text: string, fileName: string): CVMetadata {
  const sections = segmentCvSections(text);
  const contact = extractContactInfo(text);
  const { name } = extractName(sections.header || text.slice(0, 400), fileName);

  // Experience: prefer computed date ranges; fallback to stated years
  const expSection = sections.experience || sections.other || text;
  const expResult = parseExperienceDateRanges(expSection);
  let experienceYears: number | null =
    expResult.professionalMonths > 0
      ? Math.round((expResult.professionalMonths / 12) * 10) / 10
      : null;
  if (experienceYears === null) {
    const em = text.match(/(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:experience|exp)/i)
      || text.match(/(?:experience|exp)[:\s]+(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)/i);
    if (em) experienceYears = parseFloat(em[1]);
  }

  // Skills: dedicated section first, then all text
  const skills = extractSkillsFromText(sections.skills ? sections.skills + '\n' + text : text);

  // Designation: check experience section + early text
  const desText = (sections.experience || '').slice(0, 1500) || text.slice(0, 2000);
  let designation: string | null = null;
  for (const des of DESIGNATION_KEYWORDS) {
    if (new RegExp(`\\b${des.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(desText)) {
      designation = des;
      break;
    }
  }

  // City: header + early text
  const cityText = (sections.header || text.slice(0, 2000));
  let city: string | null = null;
  for (const c of CITY_LIST) {
    if (new RegExp(`\\b${c}\\b`, 'i').test(cityText)) { city = c; break; }
  }

  // Education
  const education = extractEducation(sections.education || sections.other || text.slice(-3000));

  const confidence: Record<string, number> = {
    full_name: name ? 0.88 : 0.30,
    designation_normalized: designation ? 0.82 : 0.20,
    email: contact.email ? 0.98 : 0.05,
    phone: contact.phone ? 0.95 : 0.10,
    city: city ? 0.80 : 0.25,
    experience_years: experienceYears !== null
      ? (expResult.intervalCount > 0 ? 0.88 : 0.72)
      : 0.30,
    skills: skills.length >= 3 ? 0.82 : skills.length >= 1 ? 0.60 : 0.20,
  };

  return {
    full_name: name,
    designation_original: designation,
    designation_normalized: designation ? normalizeDesignation(designation) : null,
    city: normalizeCity(city),
    state_region: null,
    country: 'India',
    experience_years: experienceYears !== null ? Math.min(Math.max(experienceYears, 0), 45) : null,
    skills: normalizeSkills(skills),
    education,
    current_company: null,
    previous_companies: [],
    email: contact.email,
    phone: contact.phone,
    linkedin_url: contact.linkedin,
    confidence,
  };
}

// ============================================================================
// 8. Groq extraction with Zod validation
// ============================================================================

const GroqCvOutputSchema = z.object({
  full_name:            z.string().nullable().optional(),
  designation_original: z.string().nullable().optional(),
  current_company:      z.string().nullable().optional(),
  city:                 z.string().nullable().optional(),
  country:              z.string().nullable().optional(),
  email:                z.string().nullable().optional(),
  phone:                z.string().nullable().optional(),
  linkedin_url:         z.string().nullable().optional(),
  experience_years:     z.number().nullable().optional(),
  skills:               z.array(z.string()).optional().default([]),
  education:            z.array(z.object({
    degree:      z.string().optional().nullable(),
    field:       z.string().optional().nullable(),
    institution: z.string().optional().nullable(),
    year:        z.union([z.number(), z.string()]).optional().nullable(),
  })).optional().default([]),
  previous_companies:   z.array(z.object({
    company:  z.string().optional().nullable(),
    role:     z.string().optional().nullable(),
    duration: z.string().optional().nullable(),
  })).optional().default([]),
});

type GroqCvOutput = z.infer<typeof GroqCvOutputSchema>;

const GROQ_SYSTEM_PROMPT = `You are a CV/resume parser. Extract structured data from the provided CV text.
Return ONLY valid JSON (no markdown, no explanation) with these fields (use null for missing):
{
  "full_name": string|null,
  "designation_original": string|null,
  "current_company": string|null,
  "city": string|null,
  "country": string|null,
  "email": string|null,
  "phone": string|null,
  "linkedin_url": string|null,
  "experience_years": number|null,
  "skills": string[],
  "education": [{"degree":string|null,"field":string|null,"institution":string|null,"year":string|null}],
  "previous_companies": [{"company":string|null,"role":string|null,"duration":string|null}]
}
Rules: experience_years = total professional years from date ranges (not self-stated); skills = canonical names; city = city only, not full address.`;

export async function extractFromAi(text: string): Promise<{ data: GroqCvOutput | null; failed?: boolean }> {
  const aiMessages = [
    { role: 'system' as const, content: GROQ_SYSTEM_PROMPT },
    { role: 'user' as const, content: text.slice(0, 8000) },
  ];

  // 1. Try Gemini first
  if (process.env.GEMINI_API_KEY) {
    try {
      const result = await generateGeminiCompletion({
        messages: aiMessages,
        temperature: 0.1,
        maxTokens: 1200,
        jsonMode: true,
      });
      if (result.json) {
        const parsed = GroqCvOutputSchema.safeParse(result.json);
        if (parsed.success) return { data: parsed.data };
        console.warn('[cvExtractor] Gemini validation failed:', parsed.error.issues.slice(0, 2));
      }
    } catch (err: any) {
      console.warn('[cvExtractor] Gemini extraction error (trying Groq fallback):', err.message);
    }
  }

  // 2. Fall back to Groq
  if (process.env.GROQ_API_KEY) {
    try {
      const result = await generateGroqCompletion({
        model: 'openai/gpt-oss-20b',
        messages: aiMessages,
        temperature: 0.1,
        maxTokens: 1200,
        jsonMode: true,
      });
      if (!result.json) return { data: null, failed: true };
      const parsed = GroqCvOutputSchema.safeParse(result.json);
      if (!parsed.success) {
        console.warn('[cvExtractor] Groq validation failed:', parsed.error.issues.slice(0, 2));
        return { data: null, failed: true };
      }
      return { data: parsed.data };
    } catch (err: any) {
      console.warn('[cvExtractor] Groq extraction error:', err.message);
      return { data: null, failed: true };
    }
  }

  console.warn('[cvExtractor] No AI provider available — GEMINI_API_KEY and GROQ_API_KEY both unset');
  return { data: null, failed: true };
}

// ============================================================================
// 9. Main async entry point: heuristic + optional Groq merge
// ============================================================================

export interface ExtractedCvResult {
  metadata: CVMetadata;
  needsReview: boolean;
  groqUsed: boolean;
  experienceResult: ExperienceResult;
}

function mergeWithGroq(heuristic: CVMetadata, groq: GroqCvOutput): CVMetadata {
  return {
    full_name:              heuristic.full_name              || groq.full_name              || null,
    designation_original:   heuristic.designation_original   || groq.designation_original   || null,
    designation_normalized: heuristic.designation_normalized
      || (groq.designation_original ? normalizeDesignation(groq.designation_original) : null),
    city:         normalizeCity(heuristic.city || groq.city || null),
    state_region: null,
    country:      groq.country || heuristic.country,
    experience_years: heuristic.experience_years ?? groq.experience_years ?? null,
    skills:       normalizeSkills([...new Set([...heuristic.skills, ...(groq.skills || [])])]),
    education:    heuristic.education.length > 0 ? heuristic.education : (groq.education || []),
    current_company:    groq.current_company    || heuristic.current_company    || null,
    previous_companies: groq.previous_companies?.length ? groq.previous_companies : heuristic.previous_companies,
    email:        heuristic.email    || groq.email        || null,
    phone:        heuristic.phone    || groq.phone        || null,
    linkedin_url: heuristic.linkedin_url || groq.linkedin_url || null,
    confidence: {},
  };
}

function recomputeConfidence(meta: CVMetadata, groqUsed: boolean): Record<string, number> {
  const boost = groqUsed ? 0.07 : 0;
  return {
    full_name:             meta.full_name              ? Math.min(0.98, (meta.confidence?.full_name             ?? 0.88) + boost) : 0.30,
    designation_normalized:meta.designation_original   ? Math.min(0.98, (meta.confidence?.designation_normalized ?? 0.82) + boost) : 0.20,
    email:                 meta.email                  ? 0.98 : 0.05,
    phone:                 meta.phone                  ? 0.95 : 0.10,
    city:                  meta.city                   ? Math.min(0.95, (meta.confidence?.city                  ?? 0.80) + boost) : 0.25,
    experience_years:      meta.experience_years !== null ? Math.min(0.95, (meta.confidence?.experience_years    ?? 0.75) + boost) : 0.30,
    skills:                (meta.skills.length >= 3)   ? Math.min(0.95, (meta.confidence?.skills                ?? 0.82) + boost) : meta.skills.length >= 1 ? 0.60 : 0.20,
  };
}

function isLowConfidence(confidence: Record<string, number>): boolean {
  const critical = ['full_name', 'email', 'phone', 'designation_normalized'];
  return critical.filter(f => (confidence[f] ?? 0) < 0.6).length >= 3;
}

export async function extractCvMetadata(
  text: string,
  fileName: string,
  options: { useAi?: boolean } = {}
): Promise<ExtractedCvResult> {
  const sections = segmentCvSections(text);
  const expSection = sections.experience || sections.other || text;
  const experienceResult = parseExperienceDateRanges(expSection);

  let metadata = buildHeuristicMetadata(text, fileName);

  // Only call Gemini when heuristics are insufficient — skip if 3+ critical fields
  // already have high confidence (saves API quota on well-formatted CVs)
  const criticalFields = ['full_name', 'email', 'phone', 'designation_normalized'];
  const highConfCount = criticalFields.filter(f => (metadata.confidence?.[f] ?? 0) >= 0.75).length;
  const needsAi = highConfCount < 3;

  const useAi = options.useAi !== false && (!!process.env.GEMINI_API_KEY || !!process.env.GROQ_API_KEY) && needsAi;
  let aiUsed = false;
  let aiFailed = false;

  if (useAi) {
    const { data, failed } = await extractFromAi(text);
    if (data) {
      metadata = mergeWithGroq(metadata, data);
      aiUsed = true;
    }
    if (failed) aiFailed = true;
  }

  metadata.confidence = recomputeConfidence(metadata, aiUsed);

  // If AI was needed but failed, force needs-review so the record is flagged
  const needsReview = isLowConfidence(metadata.confidence) || (needsAi && aiFailed);

  return { metadata, needsReview, groqUsed: aiUsed, experienceResult };
}
