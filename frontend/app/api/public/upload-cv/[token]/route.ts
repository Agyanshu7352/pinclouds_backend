import { InputError, readForm, validateUpload } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { getCvRequestByToken, saveRequestedCv, EnrichedCandidateData } from '@/lib/repository';
import { readCvDocument } from '@/lib/ingestion/readCvDocument';
import { extractMetadataHeuristically } from '@/lib/parser-engine';
import { generateGroqCompletion } from '@/lib/ai/groqClient';
import { uploadToStorage, deleteFromStorage } from '@/lib/storage/r2Storage';

const RESUME_PARSER_SYSTEM_PROMPT = `You are an expert resume parsing engine for Pinclouds Talent OS.
You receive raw extracted text from a candidate's uploaded resume.
Extract key verified fields into a clean JSON structure to auto-enrich their profile.

Rules:
1. skills: Extract a clean array of technical skills, programming languages, databases, cloud platforms, and engineering frameworks (e.g., ["React", "TypeScript", "Node.js", "PostgreSQL", "AWS", "Docker"]).
2. designation: The candidate's most recent or current job title.
3. experienceYears: Estimated total professional experience in years as a number (e.g. 4.5).
4. currentCompany: Most recent employer company name.
5. education: Array of degrees with institution and graduation year.
6. summary: A professional 2-sentence summary of their technical background.

Output ONLY strictly valid JSON matching this schema:
{
  "skills": ["React", "Next.js", "Node.js"],
  "designation": "Senior Software Engineer",
  "experienceYears": 4.5,
  "currentCompany": "Tech Innovations",
  "education": [
    { "degree": "B.Tech", "field": "Computer Science", "institution": "Heritage Institute", "year": "2020" }
  ],
  "summary": "Experienced Full Stack Engineer specializing in scalable web systems and modern JavaScript ecosystems."
}`;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const denied = await guardRoute(req, "public");
  if (denied) return denied;
  const params = await context.params;
  try {
    const info = await getCvRequestByToken(params.token);
    if (!info.valid) {
      return NextResponse.json(
        { error: info.message || 'Invalid or expired upload link' },
        { status: 404 }
      );
    }
    return NextResponse.json(info);
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    return NextResponse.json(
      { error: 'Failed to retrieve request details' },
      { status: 400 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const denied = await guardRoute(req, "public");
  if (denied) return denied;
  const params = await context.params;
  try {
    const link = await getCvRequestByToken(params.token);
    if (!link?.valid) return NextResponse.json({ error: 'Invalid or expired link' }, { status: 404 });
    const formData = await readForm(req, 10 * 1024 * 1024 + 65536);
    const file = await validateUpload(formData.get('file'), ['pdf','docx','doc']);

    const buffer = Buffer.from(await file.arrayBuffer());
    const { extractedText, mimeType, processingStatus } = await readCvDocument(buffer, file.name);
    let enrichmentData: EnrichedCandidateData = { extractedText };
    if (processingStatus === 'completed') {
      const metadata = extractMetadataHeuristically(extractedText, file.name);
      enrichmentData = {
        extractedText, skills: metadata.skills, city: metadata.city ?? undefined,
        designation: metadata.designation_original ?? undefined,
        experienceYears: metadata.experience_years ?? undefined,
      };
    }

    // 2. AI Resume Self-Enrichment via Groq
    if (processingStatus === 'completed' && process.env.GROQ_API_KEY) {
      try {
        const completion = await generateGroqCompletion({
          model: 'openai/gpt-oss-120b',
          messages: [
            { role: 'system', content: RESUME_PARSER_SYSTEM_PROMPT },
            { role: 'user', content: extractedText.slice(0, 6000) }
          ],
          jsonMode: true,
          temperature: 0.1,
          maxTokens: 1000
        });

        const parsed = completion.json;
        if (parsed && typeof parsed === 'object') {
          enrichmentData = {
            ...enrichmentData,
            skills: Array.from(new Set([...(enrichmentData.skills || []), ...(Array.isArray(parsed.skills) ? parsed.skills.filter((s: unknown): s is string => typeof s === 'string' && !!s.trim()).map((s: string) => s.trim()) : [])])),
            designation: typeof parsed.designation === 'string' && parsed.designation.trim() ? parsed.designation.trim().slice(0, 150) : enrichmentData.designation,
            experienceYears: typeof parsed.experienceYears === 'number' && Number.isFinite(parsed.experienceYears) && parsed.experienceYears >= 0 && parsed.experienceYears <= 80 ? parsed.experienceYears : enrichmentData.experienceYears,
            currentCompany: typeof parsed.currentCompany === 'string' && parsed.currentCompany.trim() ? parsed.currentCompany.trim().slice(0, 150) : undefined,
            education: Array.isArray(parsed.education) ? parsed.education.filter((e: any) => e && ['degree', 'field', 'institution'].every(k => e[k] == null || typeof e[k] === 'string')) : [],
            summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : undefined
          };
        }
      } catch (aiErr: any) {
        console.warn('AI Resume enrichment encountered issue, continuing upload:', aiErr.message);
      }
    }

    // 3. Upload file binary to Cloudflare R2 and save to canonical repository
    const storageResult = await uploadToStorage(buffer, file.name, mimeType);

    let result;
    try {
      result = await saveRequestedCv(
        params.token,
        file.name,
        storageResult.fileSizeBytes,
        enrichmentData,
        {
          fileStoragePath: storageResult.storagePath,
          mimeType,
          processingStatus,
          contentHash: storageResult.fileHashSha256,
        }
      );
    } catch (repoErr) {
      await deleteFromStorage(storageResult.storagePath).catch(() => {});
      throw repoErr;
    }

    if (!result.success) {
      await deleteFromStorage(storageResult.storagePath);
      return NextResponse.json({ error: 'Upload link is no longer available' }, { status: 409 });
    }
    return NextResponse.json({
      ...result,
      processingStatus,
      extracted: processingStatus === 'completed' ? {
        skills: enrichmentData.skills || [],
        designation: enrichmentData.designation,
        experienceYears: enrichmentData.experienceYears,
        currentCompany: enrichmentData.currentCompany,
        summary: enrichmentData.summary,
        addedSkillsCount: result.addedSkills?.length || 0
      } : null
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('CV Upload Route Error:', error);
    return NextResponse.json(
      { error: 'Could not save your CV. Please try again.' },
      { status: 500 }
    );
  }
}
