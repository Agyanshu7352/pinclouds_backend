import { InputError, readJson } from '@/lib/auth/requestBody';
import { authorize } from '@/lib/auth/authorize';
import { NextRequest, NextResponse } from 'next/server';
import { getCVByIdForOrg } from '@/lib/repository';
import { generateGroqCompletion } from '@/lib/ai/groqClient';

export interface OutreachPayload {
  whatsapp: string;
  email: {
    subject: string;
    body: string;
  };
  linkedin: string;
  personalizationPoints: string[];
}

export interface OutreachResponse {
  success: boolean;
  outreach: OutreachPayload;
  candidateInfo: {
    id: string;
    fullName: string;
    phone: string | null;
    email: string | null;
    designation: string;
    experienceYears: number | null;
    city: string | null;
    skills: string[];
  };
  latencyMs?: number;
  error?: string;
}

const OUTREACH_SYSTEM_PROMPT = `You are an elite tech recruitment copywriter and talent outreach specialist for Pinclouds Talent OS.
Your goal is to generate hyper-personalized, high-converting candidate outreach messages across WhatsApp, Email, and LinkedIn.

Rules for outreach:
1. whatsapp:
   - Casual, warm, respectful, and punchy (around 50-80 words).
   - Use WhatsApp formatting: *bold* for emphasis, clean emojis.
   - Quote 1-2 specific technical skills, projects, or accomplishments from candidate's profile so it feels 100% human and personalized, NOT like a generic blast.
   - Include a low-friction call to action (e.g., "Are you open for a quick 5-min intro call this week?").
2. email:
   - High-open-rate subject line (intriguing, personalized, mentions a key skill or company).
   - Professional executive body (around 120-160 words).
   - Clear value proposition: target role, exciting client/company context, compensation, remote/flex perks.
   - Clear scheduling invitation.
3. linkedin:
   - High-converting LinkedIn InMail (around 80-110 words).
   - Respectful of candidate's time, mentions their specific technical background, invites to connect.
4. personalizationPoints:
   - 2-3 brief bullet points explaining what specific candidate details were referenced to make it tailored.

Output MUST be strictly valid JSON matching this schema:
{
  "whatsapp": "Hi Rahul! 👋 I came across your work in React and Next.js...",
  "email": {
    "subject": "Senior Full Stack role with Fintech client (₹28–35 LPA) — loved your React work",
    "body": "Hi Rahul,\\n\\nI was impressed by your frontend experience..."
  },
  "linkedin": "Hi Rahul, hope you are having a productive week...",
  "personalizationPoints": [
    "Referenced candidate's 4 years in React and Next.js",
    "Highlighted the remote-first model and ₹28–35 LPA package"
  ]
}`;

function generateFallbackOutreach(
  candidate: any,
  targetRole: string,
  companyName: string,
  salaryRange: string,
  keyPerks: string
): OutreachPayload {
  const firstName = (candidate.full_name || 'Candidate').split(' ')[0];
  const skillsPreview = (candidate.skills || []).slice(0, 3).join(', ') || 'software engineering';
  const exp = candidate.experience_years ? `${candidate.experience_years} years` : 'proven';

  return {
    whatsapp: `Hi ${firstName}! 👋 I came across your profile and was really impressed by your ${exp} of experience with *${skillsPreview}*.\n\nWe are currently hiring a *${targetRole}* at *${companyName}* (${salaryRange ? `package: ${salaryRange}, ` : ''}${keyPerks || 'flexible remote setup'}).\n\nWould you be open for a quick 5-minute chat this week to explore? Let me know what time works best for you!`,
    email: {
      subject: `${targetRole} Opportunity at ${companyName} — Impressed by your ${skillsPreview} background`,
      body: `Hi ${firstName},\n\nI hope you are doing well.\n\nI came across your profile on Pinclouds and was very impressed by your track record in ${skillsPreview} and ${exp} of hands-on delivery.\n\nWe are partnering with ${companyName} to hire an exceptional ${targetRole}. The position offers ${salaryRange ? `a competitive package of ${salaryRange}` : 'top-of-market compensation'}, along with ${keyPerks || 'strong team ownership and flexible remote options'}.\n\nGiven your expertise, I believe this would be an outstanding next step for your career. Would you have 10-15 minutes this week for a brief introductory conversation?\n\nLooking forward to hearing from you.\n\nBest regards,\nRecruitment Team`
    },
    linkedin: `Hi ${firstName},\n\nI noticed your strong background in ${skillsPreview} and wanted to connect. We are looking for a ${targetRole} to join ${companyName} (${salaryRange || 'competitive CTC'}, ${keyPerks || 'remote-first'}).\n\nGiven your technical foundation, I thought you'd be a great match. Are you open to a quick chat to discuss details?\n\nBest regards,`,
    personalizationPoints: [
      `Referenced candidate's background in ${skillsPreview}`,
      `Highlighted target role of ${targetRole} at ${companyName}`
    ]
  };
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { actor, denied } = await authorize(req, "recruiter");
  if (denied) return denied;
  const params = await context.params;
  try {
    const candidateId = params.id;
    const orgId = actor.role === 'platform_admin' ? null : (actor.companyId ?? null);
    const candidate = await getCVByIdForOrg(candidateId, orgId);

    if (!candidate || candidate.processing_status !== 'completed') {
      return NextResponse.json(
        { error: 'Candidate profile not found' },
        { status: 404 }
      );
    }

    const body = await readJson(req).catch(() => ({}));
    const targetRole = body?.targetRole?.trim() || candidate.designation_normalized || candidate.designation_original || 'Senior Software Engineer';
    const companyName = body?.companyName?.trim() || 'Fast-Growing Tech Enterprise';
    const salaryRange = body?.salaryRange?.trim() || (candidate.salary ? `₹${candidate.salary}` : 'Competitive Market CTC');
    const keyPerks = body?.keyPerks?.trim() || 'Flexible Hybrid/Remote, Fast Growth';
    const tone = body?.tone?.trim() || 'enthusiastic';

    const candidateSkills = (candidate.skills || []).slice(0, 10).join(', ');
    const bioSnippet = (candidate.extracted_text || '').slice(0, 2500);

    const userPrompt = `
Candidate Profile:
- Full Name: ${candidate.full_name || 'Candidate'}
- Current Role: ${candidate.designation_normalized || candidate.designation_original || 'Software Engineer'}
- Experience: ${candidate.experience_years ? `${candidate.experience_years} years` : 'Not Specified'}
- Location: ${candidate.city || 'India'}
- Current Employer: ${candidate.current_company || 'Confidential'}
- Primary Skills: ${candidateSkills || 'Full Stack Software Engineering'}
- Extracted Resume Context:
${bioSnippet}

Target Role to Pitch:
- Role Title: ${targetRole}
- Hiring Company: ${companyName}
- Compensation Package: ${salaryRange}
- Key Highlights / Perks: ${keyPerks}
- Tone Preference: ${tone}
`;

    let outreachData: OutreachPayload;
    let latencyMs = 0;

    try {
      const completion = await generateGroqCompletion({
        model: 'openai/gpt-oss-120b',
        messages: [
          { role: 'system', content: OUTREACH_SYSTEM_PROMPT },
          { role: 'user', content: userPrompt }
        ],
        jsonMode: true,
        temperature: 0.3,
        maxTokens: 1200
      });

      latencyMs = completion.latencyMs;
      const parsed = completion.json;

      if (parsed && typeof parsed.whatsapp === 'string' && parsed.email?.body) {
        outreachData = {
          whatsapp: parsed.whatsapp,
          email: {
            subject: parsed.email.subject || `${targetRole} Opportunity at ${companyName}`,
            body: parsed.email.body
          },
          linkedin: parsed.linkedin || parsed.whatsapp,
          personalizationPoints: Array.isArray(parsed.personalizationPoints)
            ? parsed.personalizationPoints
            : [`Personalized for ${candidate.full_name || 'candidate'}`]
        };
      } else {
        throw new Error('AI returned unexpected JSON schema');
      }
    } catch (aiErr: any) {
      console.warn('Groq AI outreach generation error, falling back to smart template:', aiErr.message);
      outreachData = generateFallbackOutreach(candidate, targetRole, companyName, salaryRange, keyPerks);
    }

    return NextResponse.json({
      success: true,
      outreach: outreachData,
      candidateInfo: {
        id: candidate.id,
        fullName: candidate.full_name || 'Candidate',
        phone: candidate.phone || null,
        email: candidate.email || null,
        designation: candidate.designation_normalized || candidate.designation_original || 'Software Engineer',
        experienceYears: candidate.experience_years ?? null,
        city: candidate.city || null,
        skills: candidate.skills || []
      },
      latencyMs
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Outreach API route error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

