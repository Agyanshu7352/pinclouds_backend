import { InputError, readJson } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { generateGroqCompletion } from '@/lib/ai/groqClient';

export interface CopilotSearchFilters {
  designation?: string | null;
  city?: string | null;
  minExp?: number | null;
  maxExp?: number | null;
  skills?: string[];
  hasCv?: boolean | null;
  query?: string | null;
}

export interface CopilotResponsePayload {
  success: boolean;
  filters: CopilotSearchFilters;
  explanation: string;
  confidence?: number;
  latencyMs?: number;
  error?: string;
}

const COPILOT_SYSTEM_PROMPT = `You are an expert talent search copilot parser for Pinclouds Talent OS.
The recruiter enters free-form natural language queries in English or Hinglish (e.g., "React dev in Kolkata 3 to 5 yrs", "mujhe senior python developer chahiye jisko aws aata ho", "fresher frontend in Bangalore with cv").
Your task is to parse this query into a structured JSON filter object for candidate database searching.

Rules for extraction:
1. designation:
   - Normalize job titles (e.g., "React dev", "React JS developer" -> "React Developer"; "Full stack dev" -> "Full Stack Developer"; "Devops engineer" -> "DevOps Engineer"; "Data analyst" -> "Data Analyst").
   - If no specific role/title is mentioned, return null.
2. city:
   - Extract primary city/location name (e.g., "Bengaluru", "Bangalore", "Kolkata", "Delhi NCR", "Mumbai", "Hyderabad", "Pune", "Chennai", "Gurgaon", "Noida", "Remote").
   - If not mentioned, return null.
3. minExp and maxExp:
   - Explicit numbers: "3 to 5 yrs", "3-5 saal", "3 se 5 saal" -> minExp: 3, maxExp: 5.
   - "4+ years", "at least 4 yrs", "minimum 4 yrs" -> minExp: 4, maxExp: null.
   - "under 3 years", "max 3 yrs", "less than 3 yrs" -> minExp: 0, maxExp: 3.
   - Seniority heuristics (only when explicit numbers are NOT given):
     * "Fresher" / "intern" / "graduate" -> minExp: 0, maxExp: 1
     * "Junior" / "entry level" -> minExp: 1, maxExp: 3
     * "Mid level" / "intermediate" -> minExp: 3, maxExp: 6
     * "Senior" / "Sr." -> minExp: 5, maxExp: null
     * "Lead" / "Architect" / "Staff" / "Principal" / "Manager" -> minExp: 8, maxExp: null
   - If no experience mentioned, return null for both.
4. skills:
   - Array of recognized technical skills, languages, libraries, and frameworks (e.g., ["React", "Next.js", "Python", "AWS", "Kubernetes", "Docker", "Node.js", "TypeScript", "PostgreSQL", "Java", "SQL"]).
   - Clean up punctuation and capitalize appropriately.
   - If none mentioned, return [].
5. hasCv:
   - If user explicitly mentions "with cv", "has resume", "cv available", "resume attached", set to true.
   - If user mentions "without cv", "no cv", "portal data only", set to false.
   - Otherwise return null (matches both).
6. query:
   - Any domain, industry, company type, or additional keyword terms (e.g., "Fintech", "Payments", "E-commerce", "SaaS", "Healthcare", "Edtech", "Startup", "Immediate joiner").
   - If none, return "".
7. explanation:
   - Write a concise, professional 1-sentence explanation in English describing the exact criteria applied.
8. confidence:
   - Decimal confidence score between 0.70 and 0.99.

Output MUST be strictly valid JSON matching this schema:
{
  "explanation": "Searching for React and Next.js developers with 3-5 years experience in Kolkata with Fintech domain exposure.",
  "designation": "React Developer",
  "city": "Kolkata",
  "minExp": 3,
  "maxExp": 5,
  "skills": ["React", "Next.js"],
  "hasCv": null,
  "query": "Fintech",
  "confidence": 0.95
}`;

export async function POST(req: NextRequest) {
  const denied = await guardRoute(req, "recruiter");
  if (denied) return denied;
  try {
    const body = await readJson(req).catch(() => ({}));
    const rawPrompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';

    if (!rawPrompt) {
      return NextResponse.json(
        { error: 'Prompt query is required' },
        { status: 400 }
      );
    }

    // Call Groq with fast JSON completion
    try {
      const completion = await generateGroqCompletion({
        model: 'openai/gpt-oss-120b',
        messages: [
          { role: 'system', content: COPILOT_SYSTEM_PROMPT },
          { role: 'user', content: rawPrompt }
        ],
        jsonMode: true,
        temperature: 0.1,
        maxTokens: 800
      });

      const parsed = completion.json;

      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Could not parse AI response as JSON');
      }

      const filters: CopilotSearchFilters = {
        designation: typeof parsed.designation === 'string' && parsed.designation.trim() ? parsed.designation.trim() : null,
        city: typeof parsed.city === 'string' && parsed.city.trim() ? parsed.city.trim() : null,
        minExp: typeof parsed.minExp === 'number' && !isNaN(parsed.minExp) ? parsed.minExp : null,
        maxExp: typeof parsed.maxExp === 'number' && !isNaN(parsed.maxExp) ? parsed.maxExp : null,
        skills: Array.isArray(parsed.skills) ? parsed.skills.filter((s: any) => typeof s === 'string' && s.trim()) : [],
        hasCv: typeof parsed.hasCv === 'boolean' ? parsed.hasCv : null,
        query: typeof parsed.query === 'string' ? parsed.query.trim() : ''
      };

      const explanation = typeof parsed.explanation === 'string' && parsed.explanation.trim()
        ? parsed.explanation.trim()
        : `Extracted candidate criteria from "${rawPrompt}"`;

      const confidence = typeof parsed.confidence === 'number' ? parsed.confidence : 0.92;

      return NextResponse.json({
        success: true,
        filters,
        explanation,
        confidence,
        latencyMs: completion.latencyMs
      });
    } catch (aiErr: any) {
      console.warn('Groq copilot completion encountered an issue, using fallback heuristic:', aiErr.message);

      // Safe fallback heuristic so recruiter is never blocked if AI API has transient error
      const fallbackFilters: CopilotSearchFilters = {
        designation: null,
        city: null,
        minExp: null,
        maxExp: null,
        skills: [],
        hasCv: null,
        query: rawPrompt
      };

      return NextResponse.json({
        success: true,
        filters: fallbackFilters,
        explanation: `Keyword search fallback for "${rawPrompt}"`,
        confidence: 0.70,
        latencyMs: 0
      });
    }
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Copilot API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

