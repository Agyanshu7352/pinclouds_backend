import { InputError, readJson } from '@/lib/auth/requestBody';
import { authorize } from '@/lib/auth/authorize';
import { NextRequest, NextResponse } from 'next/server';
import { getCVByIdForOrg } from '@/lib/repository';
import { generateGroqCompletion } from '@/lib/ai/groqClient';

export interface ClientDossierData {
  anonymizedId: string;
  anonymizedName: string;
  headline: string;
  designation: string;
  experienceYears: number | null;
  city: string | null;
  country: string | null;
  executiveSummary: string;
  coreCompetencies: string[];
  keyAccomplishments: string[];
  idealFitRoles: string[];
  domainExperience: string[];
  categorizedSkills: {
    core: string[];
    frameworksAndTools: string[];
    practices: string[];
  };
  careerTimeline: Array<{
    role: string;
    companyCategory: string;
    duration?: string;
  }>;
  education: Array<{
    degree?: string;
    institution?: string;
    year?: string | number;
  }>;
  agencyBranding: {
    agencyName: string;
    confidentialityNotice: string;
    generatedDate: string;
  };
}

// Helper to generate anonymized name and ID
function createAnonymizedIdentity(candidate: any, mode: 'ID' | 'FIRST_NAME' = 'ID') {
  const cleanId = (candidate.id || '').replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || '7352';
  const anonymizedId = `PIN-${cleanId}`;

  let anonymizedName = `Candidate #${anonymizedId}`;
  if (mode === 'FIRST_NAME' && candidate.full_name) {
    const parts = candidate.full_name.trim().split(/\s+/);
    const firstName = parts[0];
    const lastInitial = parts.length > 1 ? ` ${parts[1][0]}.` : '';
    anonymizedName = `${firstName}${lastInitial} (#${anonymizedId})`;
  }

  return { anonymizedId, anonymizedName };
}

// Fallback generator when AI is unavailable
function generateFallbackDossier(candidate: any, anonymizedId: string, anonymizedName: string): ClientDossierData {
  const role = candidate.designation_normalized || candidate.designation_original || 'Technical Professional';
  const exp = candidate.experience_years ? `${candidate.experience_years} years` : 'established';
  const skills = candidate.skills || [];

  return {
    anonymizedId,
    anonymizedName,
    headline: `${role} with ${exp} of hands-on technical experience`,
    designation: role,
    experienceYears: candidate.experience_years ?? null,
    city: candidate.city ?? 'Metro Area',
    country: candidate.country ?? 'India',
    executiveSummary: `${anonymizedName} is a high-caliber ${role} with ${exp} of proven delivery. Demonstrates consistent execution across modern architectures, strong problem-solving, and clean engineering standards.`,
    coreCompetencies: skills.slice(0, 6),
    keyAccomplishments: [
      `Delivered production solutions utilizing ${skills.slice(0, 3).join(', ') || 'modern engineering stack'}.`,
      `Demonstrated scalable architecture design and cross-functional team collaboration.`,
      `Maintained high delivery quality and performance benchmarks across previous deliverables.`
    ],
    idealFitRoles: [role, `Senior ${role}`],
    domainExperience: ['Technology Services', 'Product Engineering'],
    categorizedSkills: {
      core: skills.slice(0, 5),
      frameworksAndTools: skills.slice(5, 12),
      practices: ['Agile / Scrum', 'CI/CD Pipelines', 'Clean Architecture']
    },
    careerTimeline: (candidate.previous_companies || []).map((p: any) => ({
      role: p.role || role,
      companyCategory: p.company ? 'Private Enterprise' : 'Confidential Employer',
      duration: p.duration || undefined
    })),
    education: (candidate.education || []).map((e: any) => ({
      degree: e.degree,
      institution: e.institution,
      year: e.year
    })),
    agencyBranding: {
      agencyName: 'Pinclouds Talent Intelligence',
      confidentialityNotice: 'CONFIDENTIAL CANDIDATE DOSSIER. Prepared exclusively for client evaluation. Direct candidate solicitation is strictly protected.',
      generatedDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    }
  };
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { actor, denied } = await authorize(req, "recruiter");
  if (denied) return denied;
  const params = await context.params;
  const orgId = actor.role === 'platform_admin' ? null : (actor.companyId ?? null);
  return handleDossierRequest(params.id, 'ID', orgId);
}

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { actor, denied } = await authorize(req, "recruiter");
  if (denied) return denied;
  const params = await context.params;
  const orgId = actor.role === 'platform_admin' ? null : (actor.companyId ?? null);
  let mode: 'ID' | 'FIRST_NAME' = 'ID';
  try {
    const body = await readJson(req);
    if (body.anonymizationMode === 'FIRST_NAME') mode = 'FIRST_NAME';
  } catch {
    // default to ID
  }
  return handleDossierRequest(params.id, mode, orgId);
}

async function handleDossierRequest(candidateId: string, anonymizationMode: 'ID' | 'FIRST_NAME', orgId: string | null) {
  try {
    const candidate = await getCVByIdForOrg(candidateId, orgId);
    if (!candidate || candidate.processing_status !== 'completed') {
      return NextResponse.json({ error: 'Candidate not found' }, { status: 404 });
    }

    const { anonymizedId, anonymizedName } = createAnonymizedIdentity(candidate, anonymizationMode);
    const role = candidate.designation_normalized || candidate.designation_original || 'Technical Specialist';
    const skillsList = (candidate.skills || []).join(', ');
    const bioText = (candidate.extracted_text || '').slice(0, 3000);

    // Call Groq AI for executive synthesis
    try {
      const prompt = `
You are an executive staffing partner writing a polished, confidential candidate presentation dossier for a client hiring manager.
Review the candidate details below and generate a structured JSON dossier presentation.
DO NOT include personal contact info (email, phone, address). Anonymize the candidate as "${anonymizedName}".

Candidate Info:
- Role: ${role}
- Experience: ${candidate.experience_years || 3} Years
- City: ${candidate.city || 'Metro'}, ${candidate.country || 'India'}
- Skills: ${skillsList}
- CV Summary / Extracted Text:
${bioText}

Return ONLY valid JSON matching this exact structure:
{
  "headline": "A concise 1-line executive headline (e.g. Senior Full-Stack Engineer | Real-Time Systems & High-Scale Microservices)",
  "executiveSummary": "2-3 polished, persuasive executive sentences highlighting why this candidate is a compelling hire for a hiring manager.",
  "coreCompetencies": ["4 to 6 top strategic capabilities e.g. Full-Stack Architecture, Distributed Caching, WebSocket Systems"],
  "keyAccomplishments": [
    "3 specific, punchy bullet points describing verifiable deliverables, projects, or architectural impact from their background."
  ],
  "idealFitRoles": ["2 to 3 target roles e.g. Senior Backend Engineer, Lead Full-Stack Specialist"],
  "domainExperience": ["2 to 4 domain areas e.g. Peer-to-Peer Marketplaces, HealthTech, AI Applications"],
  "categorizedSkills": {
    "core": ["3 to 5 core languages/databases"],
    "frameworksAndTools": ["4 to 8 frameworks/libraries/cloud tools"],
    "practices": ["3 to 4 methodologies e.g. Agile, Test-Driven Development, System Design"]
  }
}
`;

      const aiResponse = await generateGroqCompletion({
        messages: [
          { role: 'system', content: 'You are an elite executive talent dossier generator. Return only strictly valid JSON.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.2,
        jsonMode: true,
      });

      if (aiResponse.json && aiResponse.json.executiveSummary) {
        const aiData = aiResponse.json;
        const dossier: ClientDossierData = {
          anonymizedId,
          anonymizedName,
          headline: aiData.headline || `${role} — Technical Professional`,
          designation: role,
          experienceYears: candidate.experience_years ?? null,
          city: candidate.city ?? 'Metro Area',
          country: candidate.country ?? 'India',
          executiveSummary: aiData.executiveSummary,
          coreCompetencies: aiData.coreCompetencies || candidate.skills.slice(0, 6),
          keyAccomplishments: aiData.keyAccomplishments || [
            `Demonstrated mastery in ${skillsList.slice(0, 60)}`,
            `Proven technical execution in production engineering environments.`
          ],
          idealFitRoles: aiData.idealFitRoles || [role],
          domainExperience: aiData.domainExperience || ['Engineering & Software'],
          categorizedSkills: aiData.categorizedSkills || {
            core: candidate.skills.slice(0, 4),
            frameworksAndTools: candidate.skills.slice(4, 10),
            practices: ['Clean Code', 'Agile Delivery', 'System Design']
          },
          careerTimeline: (candidate.previous_companies || []).map((p: any) => ({
            role: p.role || role,
            companyCategory: p.company ? 'Enterprise / Growth Organization' : 'Confidential Employer',
            duration: p.duration || undefined
          })),
          education: (candidate.education || []).map((e: any) => ({
            degree: e.degree,
            institution: e.institution,
            year: e.year
          })),
          agencyBranding: {
            agencyName: 'Pinclouds Talent Intelligence',
            confidentialityNotice: 'CONFIDENTIAL CANDIDATE DOSSIER. Prepared exclusively for client evaluation. Direct candidate solicitation is strictly protected under Pinclouds Engagement Terms.',
            generatedDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          }
        };

        return NextResponse.json({ success: true, dossier, aiModel: aiResponse.model, latencyMs: aiResponse.latencyMs });
      }
    } catch (aiErr) {
      console.warn('Groq AI dossier generation fallback:', aiErr);
    }

    // Fallback if AI fails or returns empty
    const fallbackDossier = generateFallbackDossier(candidate, anonymizedId, anonymizedName);
    return NextResponse.json({ success: true, dossier: fallbackDossier, isFallback: true });

  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Client Dossier API error:', error);
    return NextResponse.json({ error: 'Failed to generate dossier' }, { status: 500 });
  }
}

