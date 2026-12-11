import { InputError, readForm, validateUpload } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import {
  createCV,
  findDuplicateCandidate,
  flagPotentialDuplicateCandidate,
} from '@/lib/repository';
import {
  extractMetadataHeuristically,
  compareCVWithJD,
} from '@/lib/parser-engine';
import { computeSha256, uploadToStorage } from '@/lib/storage/r2Storage';

export async function POST(req: NextRequest) {
  const denied = await guardRoute(req, "public");
  if (denied) return denied;
  try {
    const formData = await readForm(req, 11 * 1024 * 1024);
    const cvFile = await validateUpload(formData.get('cvFile'), ['pdf','jpg','jpeg','png']);
    const jdText = formData.get('jdText') as string | null;
    const consentGranted = formData.get('consentGranted') === 'true';
    const noticeVersion = (formData.get('noticeVersion') as string) || '1.0';

    if (!cvFile) {
      return NextResponse.json(
        { error: 'Please upload a CV document (PDF, JPG, PNG).' },
        { status: 400 }
      );
    }

    if (typeof jdText !== 'string' || jdText.length > 30000 || jdText.trim().length < 20) {
      return NextResponse.json(
        {
          error: 'Please enter a job description with at least 20 characters.',
        },
        { status: 400 }
      );
    }

    // Read CV file buffer
    const buffer = Buffer.from(await cvFile.arrayBuffer());
    let cvText = '';

    if (cvFile.type.includes('pdf')) {
      try {
        const pdfParse = require('pdf-parse');
        const pdfData = await pdfParse(buffer);
        cvText = pdfData.text || '';
      } catch (err) {
        cvText = buffer.toString('utf-8', 0, Math.min(buffer.length, 5000));
      }
    } else {
      cvText = buffer.toString('utf-8', 0, Math.min(buffer.length, 5000));
    }

    if (!cvText.trim()) {
      cvText = `Document: ${cvFile.name}. General Engineering Profile.`;
    }

    // Extract CV metadata
    const metadata = extractMetadataHeuristically(cvText, cvFile.name);

    // Run comparison analysis
    const comparison = compareCVWithJD(cvText, metadata, jdText);

    // Handle Affirmative Consent for Repository Storage
    let repositoryInclusionStatus:
      | 'stored'
      | 'version_updated'
      | 'already_in_repository'
      | 'discarded_per_policy' = 'discarded_per_policy';
    let savedCVId: string | null = null;

    if (consentGranted) {
      try {
        const mimeType = cvFile.type || 'application/pdf';
        const fileHash = computeSha256(buffer);
        const exactMatch = await findDuplicateCandidate({ checksumSha256: fileHash });

        if (exactMatch) {
          repositoryInclusionStatus = 'already_in_repository';
          savedCVId = exactMatch.candidate.id;
        } else {
          const identityMatch = await findDuplicateCandidate({
            email: metadata.email,
            phone: metadata.phone,
            linkedinUrl: metadata.linkedin_url,
            fullName: metadata.full_name,
            city: metadata.city,
            company: metadata.current_company,
          });

          if (identityMatch && identityMatch.matchType === 'strict_identity') {
            repositoryInclusionStatus = 'already_in_repository';
          } else {
            const storageResult = await uploadToStorage(buffer, cvFile.name, mimeType, 'public_uploads');
            const newRecord = await createCV({
              file_storage_path: storageResult.storagePath,
              original_file_name: cvFile.name,
              mime_type: mimeType,
              file_size_bytes: storageResult.fileSizeBytes,
              content_hash: storageResult.fileHashSha256,
              full_name: metadata.full_name ?? null,
              designation_original: metadata.designation_original ?? null,
              designation_normalized: metadata.designation_normalized ?? null,
              city: metadata.city ?? null,
              state_region: metadata.state_region ?? null,
              country: metadata.country ?? 'India',
              experience_years: metadata.experience_years ?? null,
              skills: metadata.skills || [],
              education: (metadata.education || []).map(e => ({
                degree: e.degree ?? undefined,
                field: e.field ?? undefined,
                institution: e.institution ?? undefined,
                year: e.year ?? undefined,
              })),
              current_company: metadata.current_company ?? null,
              previous_companies: (metadata.previous_companies || []).map(p => ({
                company: p.company ?? undefined,
                role: p.role ?? undefined,
                duration: p.duration ?? undefined,
              })),
              extracted_text: cvText,
              processing_status: 'completed',
              parser_confidence: metadata.confidence || {},
              source: 'public_comparison',
              email: metadata.email ?? null,
              phone: metadata.phone ?? null,
              profile_url: metadata.linkedin_url ?? null,
            });

            if (identityMatch && identityMatch.matchType === 'soft_name_match') {
              await flagPotentialDuplicateCandidate(newRecord.id, identityMatch.candidate.id, 78, {
                matchedBy: identityMatch.matchedBy,
                source: 'public_comparison',
              });
            }

            repositoryInclusionStatus = 'stored';
            savedCVId = newRecord.id;
          }
        }
      } catch (saveErr) {
        console.error('Error saving opted-in CV:', saveErr);
      }
    } else {
      // Affirmative consent was NOT given:
      // Policy requires temporary memory processing only, discard artifacts
      repositoryInclusionStatus = 'discarded_per_policy';
    }

    return NextResponse.json({
      success: true,
      comparison,
      extractedSummary: {
        candidateName: metadata.full_name,
        detectedRole: metadata.designation_normalized,
        detectedSkills: metadata.skills,
        experienceYears: metadata.experience_years,
        location: metadata.city
          ? `${metadata.city}, ${metadata.country}`
          : 'Not specified',
      },
      repositoryInclusion: {
        consentGranted,
        noticeVersion,
        status: repositoryInclusionStatus,
        cvId: savedCVId,
      },
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    return NextResponse.json(
      { error: 'Comparison failed' },
      { status: 500 }
    );
  }
}
