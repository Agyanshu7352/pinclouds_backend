import { dbQuery, withIngestionTransaction } from '../db/postgres';
import { computeBatchIdentityKeys } from '../identity/normalizer';
import { readCvDocument } from './readCvDocument';
import { extractCvMetadata } from './cvExtractor';
import {
  attachNewCvVersionToCandidate,
  createCV,
  findDuplicateCandidate,
  flagPotentialDuplicateCandidate,
} from '../repository';
import { computeSha256, deleteFromStorage, uploadToStorage } from '../storage/r2Storage';

export interface IngestSingleCvInput {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  source: 'admin_single' | 'admin_bulk';
  uploadedBy?: string;
  organizationId?: string;
}

export interface IngestSingleCvOutcome {
  fileName: string;
  status: 'completed' | 'needs_review' | 'duplicate' | 'failed';
  cvId?: string;
  candidateName?: string;
  dedupAction?: 'created' | 'skipped_exact_file' | 'version_updated' | 'flagged_possible_duplicate';
  versionNumber?: number;
  error?: string;
}

export async function ingestSingleCvFile(input: IngestSingleCvInput): Promise<IngestSingleCvOutcome> {
  const { buffer, fileName, source, uploadedBy, organizationId } = input;
  const fileHashSha256 = computeSha256(buffer);
  const { extractedText, processingStatus, mimeType } = await readCvDocument(buffer, fileName);
  const { metadata, needsReview } = await extractCvMetadata(extractedText, fileName, { useAi: true });
  const keys = computeBatchIdentityKeys({
    fullName: metadata.full_name, email: metadata.email, phone: metadata.phone,
    linkedinUrl: metadata.linkedin_url, city: metadata.city, company: metadata.current_company,
  });
  let storedPath: string | undefined;
  try {
    return await withIngestionTransaction([fileHashSha256, ...keys], async (): Promise<IngestSingleCvOutcome> => {
      const exactDocMatch = await findDuplicateCandidate({ checksumSha256: fileHashSha256 });
      if (exactDocMatch) {
        return {
          fileName, status: 'duplicate', cvId: exactDocMatch.candidate.id,
          candidateName: exactDocMatch.candidate.full_name || 'Candidate',
          dedupAction: 'skipped_exact_file',
          error: `Identical CV binary already stored for ${exactDocMatch.candidate.full_name || 'candidate'} (SHA-256 match).`,
        };
      }
      const identityMatch = await findDuplicateCandidate({
        email: metadata.email, phone: metadata.phone, linkedinUrl: metadata.linkedin_url,
        fullName: metadata.full_name, city: metadata.city, company: metadata.current_company,
      });
      const storageResult = await uploadToStorage(buffer, fileName, mimeType);
      storedPath = storageResult.storagePath;
      if (identityMatch && identityMatch.matchType === 'strict_identity') {
        const { cv, versionNumber } = await attachNewCvVersionToCandidate(identityMatch.candidate.id, {
          file_storage_path: storageResult.storagePath, original_file_name: fileName, mime_type: mimeType,
          file_size_bytes: storageResult.fileSizeBytes, content_hash: storageResult.fileHashSha256,
          processing_status: (processingStatus === 'needs_review' || needsReview) ? 'needs_review' : processingStatus,
          extracted_text: extractedText,
          designation: metadata.designation_normalized ?? metadata.designation_original ?? null,
          city: metadata.city ?? null, current_company: metadata.current_company ?? null,
          experience_years: metadata.experience_years ?? null, skills: metadata.skills || [],
          education: (metadata.education || []).map((e) => ({ degree: e.degree ?? undefined, field: e.field ?? undefined, institution: e.institution ?? undefined, year: e.year ?? undefined })),
          email: metadata.email ?? null, phone: metadata.phone ?? null, profile_url: metadata.linkedin_url ?? null,
          uploaded_by: uploadedBy ?? null,
        });
        return {
          fileName, status: processingStatus, cvId: cv.id, candidateName: cv.full_name || 'Candidate',
          dedupAction: 'version_updated', versionNumber,
          error: `Matched existing student by ${identityMatch.matchedBy} — updated profile with CV v${versionNumber}.`,
        };
      }
      const newCV = await createCV({
        file_storage_path: storageResult.storagePath, original_file_name: fileName, mime_type: mimeType,
        file_size_bytes: storageResult.fileSizeBytes, full_name: metadata.full_name ?? null,
        designation_original: metadata.designation_original ?? null, designation_normalized: metadata.designation_normalized ?? null,
        city: metadata.city ?? null, state_region: metadata.state_region ?? null, country: metadata.country ?? 'India',
        experience_years: metadata.experience_years ?? null, skills: metadata.skills || [],
        education: (metadata.education || []).map((e) => ({ degree: e.degree ?? undefined, field: e.field ?? undefined, institution: e.institution ?? undefined, year: e.year ?? undefined })),
        current_company: metadata.current_company ?? null,
        previous_companies: (metadata.previous_companies || []).map((p) => ({ company: p.company ?? undefined, role: p.role ?? undefined, duration: p.duration ?? undefined })),
        extracted_text: extractedText,
        processing_status: (processingStatus === 'needs_review' || needsReview) ? 'needs_review' : processingStatus,
        processing_error_code: processingStatus === 'needs_review' ? 'LOW_EXTRACTED_TEXT' : needsReview ? 'LOW_CONFIDENCE_FIELDS' : null,
        parser_confidence: metadata.confidence || {}, source, has_cv: true, cv_status: 'WITH_CV',
        email: metadata.email ?? null, phone: metadata.phone ?? null, profile_url: metadata.linkedin_url ?? null,
        content_hash: storageResult.fileHashSha256, organization_id: organizationId ?? null, uploaded_by: uploadedBy ?? null,
      });
      if (identityMatch && identityMatch.matchType === 'soft_name_match') {
        await flagPotentialDuplicateCandidate(newCV.id, identityMatch.candidate.id, 78, {
          matchedBy: identityMatch.matchedBy, fullName: metadata.full_name, city: metadata.city, fileName,
        });
        return {
          fileName, status: processingStatus, cvId: newCV.id, candidateName: newCV.full_name || 'Candidate',
          dedupAction: 'flagged_possible_duplicate',
          error: `Possible duplicate name/city with ${identityMatch.candidate.full_name} flagged for review.`,
        };
      }
      return { fileName, status: processingStatus, cvId: newCV.id, candidateName: newCV.full_name || 'Candidate', dedupAction: 'created' };
    });
  } catch (error) {
    if (storedPath) {
      const stored = await dbQuery('SELECT 1 FROM public.candidate_documents WHERE storage_key = $1', [storedPath]);
      if (!stored.rowCount) await deleteFromStorage(storedPath);
    }
    throw error;
  }
}
