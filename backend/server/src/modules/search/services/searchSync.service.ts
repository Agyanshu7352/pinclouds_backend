// ============================================================================
// Pinclouds — Search Document Sync Service (PROMPT 05)
// ============================================================================

import { prisma } from '../../../config/database';
import { normalizeSkill } from '../normalizers/skill.normalizer';

export class SearchSyncService {
  /**
   * Synchronizes a single canonical candidate into candidate_search_documents
   */
  public async syncCandidate(candidateId: string): Promise<void> {
    const candidate: any = await prisma.candidate.findUnique({
      where: { id: candidateId },
      include: {
        profile: true,
        skills: {
          include: {
            skill: true,
          },
        },
        experiences: {
          orderBy: { startDate: 'desc' },
          take: 5,
        },
        documents: {
          where: { isActive: true },
          take: 1,
        },
      },
    });

    if (!candidate) {
      // If candidate was deleted, remove search document
      await prisma.candidateSearchDocument.deleteMany({
        where: { candidateId },
      });
      return;
    }

    // 1. Canonical skills and tenures
    const canonicalSkillsSet = new Set<string>();
    const skillTenures: Record<string, number> = {};

    for (const cs of candidate.skills || []) {
      const rawName = cs.skill ? cs.skill.name : '';
      const norm = normalizeSkill(rawName);
      canonicalSkillsSet.add(norm.canonicalSlug);
      if (cs.experienceMonths) {
        skillTenures[norm.canonicalSlug] = Math.max(
          skillTenures[norm.canonicalSlug] || 0,
          cs.experienceMonths
        );
      }
    }

    // Also include primary skills summary from candidate root
    for (const raw of candidate.primarySkillsSummary || []) {
      const norm = normalizeSkill(raw);
      canonicalSkillsSet.add(norm.canonicalSlug);
    }

    // 2. Summary snippet
    let summarySnippet = candidate.profile?.summary || candidate.profile?.headline || '';
    if (!summarySnippet && candidate.experiences && candidate.experiences.length > 0) {
      summarySnippet = `${candidate.experiences[0].jobTitle} at ${candidate.experiences[0].companyName}`;
    }

    // 3. CV snippet
    let cvSnippet = '';
    if (candidate.documents && candidate.documents.length > 0) {
      const doc = candidate.documents[0];
      cvSnippet = doc.fileName ? `Document: ${doc.fileName}` : '';
    }

    const fullName =
      candidate.profile?.fullName ||
      (candidate.profile?.firstName
        ? `${candidate.profile.firstName} ${candidate.profile.lastName || ''}`.trim()
        : 'Candidate');

    // 4. Upsert into candidate_search_documents
    await prisma.candidateSearchDocument.upsert({
      where: { candidateId },
      update: {
        canonicalSlug: candidate.canonicalSlug,
        fullName,
        currentJobTitle: candidate.currentJobTitle,
        currentCompany: candidate.currentCompany,
        currentCity: candidate.currentCity,
        currentState: candidate.currentState,
        currentCountry: candidate.currentCountry,
        willingToRelocate: candidate.profile?.willingToRelocate || false,
        preferredLocations: candidate.profile?.preferredLocations || [],
        workModePreference: candidate.profile?.workModePreference || 'ANY',
        totalExperienceMonths: candidate.totalExperienceMonths,
        hasCv: candidate.hasCv,
        status: candidate.status,
        qualityScore: candidate.qualityScore,
        canonicalSkills: Array.from(canonicalSkillsSet),
        skillTenures,
        summarySnippet,
        cvSnippet,
        updatedAt: new Date(),
      },
      create: {
        candidateId: candidate.id,
        canonicalSlug: candidate.canonicalSlug,
        fullName,
        currentJobTitle: candidate.currentJobTitle,
        currentCompany: candidate.currentCompany,
        currentCity: candidate.currentCity,
        currentState: candidate.currentState,
        currentCountry: candidate.currentCountry,
        willingToRelocate: candidate.profile?.willingToRelocate || false,
        preferredLocations: candidate.profile?.preferredLocations || [],
        workModePreference: candidate.profile?.workModePreference || 'ANY',
        totalExperienceMonths: candidate.totalExperienceMonths,
        hasCv: candidate.hasCv,
        status: candidate.status,
        qualityScore: candidate.qualityScore,
        canonicalSkills: Array.from(canonicalSkillsSet),
        skillTenures,
        summarySnippet,
        cvSnippet,
        updatedAt: new Date(),
      },
    });
  }

  /**
   * Backfills search documents for all candidates in the system
   */
  public async syncAllCandidates(): Promise<{ processed: number; errors: number }> {
    const candidates = await prisma.candidate.findMany({
      select: { id: true },
    });

    let processed = 0;
    let errors = 0;

    for (const c of candidates) {
      try {
        await this.syncCandidate(c.id);
        processed++;
      } catch (err) {
        console.error(`Error syncing candidate ${c.id} to search doc:`, err);
        errors++;
      }
    }

    return { processed, errors };
  }
}

export const searchSyncService = new SearchSyncService();
