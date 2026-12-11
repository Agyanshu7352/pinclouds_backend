// ============================================================================
// Pinclouds — Central Candidate Service
// ============================================================================

import crypto from 'crypto';
import { prisma } from '../../config/database';
import { AppError } from '../../middleware/errorHandler';
import { generateToken, hashToken } from '../../utils/token';
import { fileSecurityService } from '../security/file-security.service';
import {
  normalizeEmail,
  normalizePhone,
  normalizeLinkedInSlug,
  generateCandidateSlug,
  maskEmail,
  maskPhone,
  calculateTotalExperienceMonths,
  calculateQualityScore,
} from '../../utils/candidateNormalizer';
import type { AuthContext } from '../../types';
import type { Prisma } from '@prisma/client';

export const candidateService = {
  /**
   * List candidates with multi-faceted filtering, search, and contact masking
   */
  async listCandidates(
    filters: {
      page: number;
      limit: number;
      search?: string;
      city?: string;
      hasCv?: boolean;
      cvStatus?: string;
      view?: string;
      minExperienceYears?: number;
      maxExperienceYears?: number;
      skills?: string[];
      status?: string;
    },
    auth?: AuthContext
  ) {
    const {
      page,
      limit,
      search,
      city,
      hasCv,
      cvStatus,
      view,
      minExperienceYears,
      maxExperienceYears,
      skills,
      status,
    } = filters;

    const where: Prisma.CandidateWhereInput = {};

    // 1. Status filter (default to all discoverable non-deactivated candidates)
    if (status && status !== 'ALL') {
      where.status = status as any;
    } else if (!status) {
      where.status = {
        notIn: ['DEACTIVATED', 'MERGED'],
      };
    }

    // 2. CV availability filter
    let effectiveHasCv = hasCv;
    if (effectiveHasCv === undefined) {
      const cvMode = (cvStatus || view || '').toUpperCase();
      if (cvMode === 'WITH_CV') effectiveHasCv = true;
      else if (cvMode === 'WITHOUT_CV') effectiveHasCv = false;
    }

    if (typeof effectiveHasCv === 'boolean') {
      where.hasCv = effectiveHasCv;
    }

    // 3. City filter (case-insensitive)
    if (city) {
      where.currentCity = {
        equals: city,
        mode: 'insensitive',
      };
    }

    // 4. Experience range filter
    if (minExperienceYears !== undefined || maxExperienceYears !== undefined) {
      where.totalExperienceMonths = {};
      if (minExperienceYears !== undefined) {
        where.totalExperienceMonths.gte = Math.round(minExperienceYears * 12);
      }
      if (maxExperienceYears !== undefined) {
        where.totalExperienceMonths.lte = Math.round(maxExperienceYears * 12);
      }
    }

    // 5. Skills filter
    if (skills && skills.length > 0) {
      where.skills = {
        some: {
          skill: {
            canonicalSlug: {
              in: skills,
            },
          },
        },
      };
    }

    // 6. Search filter (name, title, company)
    if (search) {
      where.OR = [
        { currentJobTitle: { contains: search, mode: 'insensitive' } },
        { currentCompany: { contains: search, mode: 'insensitive' } },
        { currentCity: { contains: search, mode: 'insensitive' } },
        { profile: { fullName: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const skip = (page - 1) * limit;

    const [candidates, total] = await Promise.all([
      prisma.candidate.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          profile: true,
          contacts: {
            where: { isPrimary: true },
            take: 2,
          },
          skills: {
            take: 5,
            include: { skill: true },
          },
          documents: {
            where: { isActive: true },
            take: 1,
            select: {
              id: true,
              fileName: true,
              mimeType: true,
              fileSizeBytes: true,
              createdAt: true,
            },
          },
        },
      }),
      prisma.candidate.count({ where }),
    ]);

    const isPlatformAdmin = auth?.accountType === 'PLATFORM_ADMIN';

    // Apply contact masking for standard recruiter view
    const maskedCandidates = candidates.map((c) => {
      return {
        ...c,
        cvAvailability: c.hasCv ? 'WITH_CV' : 'WITHOUT_CV',
        cvStatus: c.status,
        contacts: c.contacts.map((contact) => ({
          ...contact,
          value: isPlatformAdmin
            ? contact.value
            : contact.type === 'EMAIL'
            ? maskEmail(contact.value)
            : maskPhone(contact.value),
        })),
      };
    });

    return {
      candidates: maskedCandidates,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  /**
   * Get single canonical candidate profile by ID
   */
  async getCandidateById(candidateId: string, auth?: AuthContext) {
    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
      include: {
        profile: true,
        contacts: true,
        skills: {
          include: { skill: true },
          orderBy: { isPrimary: 'desc' },
        },
        experiences: {
          orderBy: { startDate: 'desc' },
        },
        educations: {
          orderBy: { startYear: 'desc' },
        },
        documents: {
          where: { isActive: true },
          select: {
            id: true,
            storageKey: true,
            fileName: true,
            mimeType: true,
            fileSizeBytes: true,
            versionNumber: true,
            createdAt: true,
          },
        },
        cvRequests: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            expiresAt: true,
            uploadedAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (!candidate) {
      throw new AppError(404, 'Candidate not found', 'CANDIDATE_NOT_FOUND');
    }

    const isPlatformAdmin = auth?.accountType === 'PLATFORM_ADMIN';

    // Mask contacts for recruiters
    const maskedContacts = candidate.contacts.map((contact) => ({
      ...contact,
      value: isPlatformAdmin
        ? contact.value
        : contact.type === 'EMAIL'
        ? maskEmail(contact.value)
        : maskPhone(contact.value),
    }));

    return {
      ...candidate,
      contacts: maskedContacts,
    };
  },

  /**
   * Create candidate record with identity fingerprinting and duplicate detection
   */
  async createCandidate(
    data: {
      firstName: string;
      lastName?: string;
      email: string;
      phone: string;
      currentJobTitle?: string;
      currentCompany?: string;
      currentCity?: string;
      currentState?: string;
      currentCountry?: string;
      linkedinUrl?: string;
      skills?: string[];
      experiences?: Array<{
        companyName: string;
        jobTitle: string;
        startDate: string;
        endDate?: string | null;
        isCurrent?: boolean;
        description?: string;
        locationCity?: string;
      }>;
      educations?: Array<{
        institutionName: string;
        degree?: any;
        fieldOfStudy?: string;
        startYear?: number;
        endYear?: number | null;
        gradeOrGpa?: string;
      }>;
    },
    actorId: string,
    sourceType: any = 'ADMIN_MANUAL_ENTRY'
  ) {
    const normEmail = normalizeEmail(data.email);
    const normPhone = normalizePhone(data.phone);
    const linkedinSlug = normalizeLinkedInSlug(data.linkedinUrl);

    // 1. Deduplication check via Identity Fingerprints
    const fingerprintsToCheck = [
      { type: 'EMAIL', value: normEmail },
      { type: 'PHONE_E164', value: normPhone },
    ];
    if (linkedinSlug) {
      fingerprintsToCheck.push({ type: 'LINKEDIN_SLUG', value: linkedinSlug });
    }

    const existingFingerprint = await prisma.candidateIdentityFingerprint.findFirst({
      where: {
        OR: fingerprintsToCheck.map((f) => ({
          fingerprintType: f.type,
          fingerprintValue: f.value,
        })),
      },
      include: {
        candidate: {
          include: { profile: true },
        },
      },
    });

    if (existingFingerprint) {
      // Collision detected! Return existing candidate or flag collision
      const existingCandidate = existingFingerprint.candidate;
      return {
        candidate: existingCandidate,
        isExisting: true,
        duplicateWarning: `Candidate already exists with matching ${existingFingerprint.fingerprintType} (${existingCandidate.profile?.fullName})`,
      };
    }

    // 2. Compute non-overlapping total experience
    const totalExpMonths = calculateTotalExperienceMonths(
      (data.experiences || []).map((e) => ({
        startDate: e.startDate,
        endDate: e.endDate,
      }))
    );

    const fullName = `${data.firstName} ${data.lastName || ''}`.trim();
    const tempId = crypto.randomUUID();
    const canonicalSlug = generateCandidateSlug(fullName, tempId);

    // 3. Resolve Skills from taxonomy dictionary
    const skillRecords: { skillId: string; isPrimary: boolean }[] = [];
    if (data.skills && data.skills.length > 0) {
      for (const skillName of data.skills) {
        const slug = skillName.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        let skill = await prisma.skill.findUnique({ where: { canonicalSlug: slug } });
        if (!skill) {
          skill = await prisma.skill.create({
            data: {
              name: skillName.trim(),
              canonicalSlug: slug,
              aliases: [skillName.trim().toLowerCase()],
            },
          });
        }
        skillRecords.push({ skillId: skill.id, isPrimary: true });
      }
    }

    // 4. Create Candidate in transaction
    const newCandidate = await prisma.$transaction(async (tx) => {
      const candidate = await tx.candidate.create({
        data: {
          id: tempId,
          canonicalSlug,
          status: 'AVAILABLE_WITHOUT_CV',
          sourceType,
          hasCv: false,
          totalExperienceMonths: totalExpMonths,
          currentJobTitle: data.currentJobTitle,
          currentCompany: data.currentCompany,
          currentCity: data.currentCity,
          currentState: data.currentState,
          currentCountry: data.currentCountry || 'India',
          primarySkillsSummary: data.skills || [],
          profile: {
            create: {
              firstName: data.firstName,
              lastName: data.lastName,
              fullName,
              linkedinUrl: data.linkedinUrl || null,
              linkedinSlug,
            },
          },
          contacts: {
            create: [
              {
                type: 'EMAIL',
                value: data.email,
                normalizedValue: normEmail,
                isPrimary: true,
                isVerified: false,
              },
              {
                type: 'PHONE_MOBILE',
                value: data.phone,
                normalizedValue: normPhone,
                isPrimary: true,
                isVerified: false,
              },
            ],
          },
          fingerprints: {
            create: [
              { fingerprintType: 'EMAIL', fingerprintValue: normEmail },
              { fingerprintType: 'PHONE_E164', fingerprintValue: normPhone },
              ...(linkedinSlug
                ? [{ fingerprintType: 'LINKEDIN_SLUG', fingerprintValue: linkedinSlug }]
                : []),
            ],
          },
          experiences: {
            create: (data.experiences || []).map((exp) => ({
              companyName: exp.companyName,
              companySlug: exp.companyName.toLowerCase().replace(/[^a-z0-9]/g, ''),
              jobTitle: exp.jobTitle,
              titleSlug: exp.jobTitle.toLowerCase().replace(/[^a-z0-9]/g, ''),
              startDate: new Date(exp.startDate),
              endDate: exp.endDate ? new Date(exp.endDate) : null,
              isCurrent: exp.isCurrent ?? false,
              description: exp.description,
              locationCity: exp.locationCity,
            })),
          },
          educations: {
            create: (data.educations || []).map((edu) => ({
              institutionName: edu.institutionName,
              institutionSlug: edu.institutionName.toLowerCase().replace(/[^a-z0-9]/g, ''),
              degree: edu.degree || 'BACHELORS',
              fieldOfStudy: edu.fieldOfStudy,
              startYear: edu.startYear,
              endYear: edu.endYear,
              gradeOrGpa: edu.gradeOrGpa,
            })),
          },
        },
        include: {
          profile: true,
          contacts: true,
        },
      });

      // Connect candidate skills
      for (const sr of skillRecords) {
        await tx.candidateSkill.create({
          data: {
            candidateId: candidate.id,
            skillId: sr.skillId,
            isPrimary: sr.isPrimary,
            source: 'ADMIN_MANUAL_ENTRY',
          },
        });
      }

      // Compute and update quality score
      const qualityScore = calculateQualityScore({
        hasCv: false,
        contacts: candidate.contacts,
        currentJobTitle: candidate.currentJobTitle,
        currentCompany: candidate.currentCompany,
        totalExperienceMonths: candidate.totalExperienceMonths,
        skillsCount: skillRecords.length,
        educationsCount: (data.educations || []).length,
      });

      await tx.candidate.update({
        where: { id: candidate.id },
        data: { qualityScore },
      });

      return candidate;
    });

    return {
      candidate: newCandidate,
      isExisting: false,
    };
  },

  /**
   * Update candidate profile scalar attributes
   */
  async updateCandidate(candidateId: string, data: any, _actorId: string) {
    const existing = await prisma.candidate.findUnique({
      where: { id: candidateId },
      include: { profile: true },
    });

    if (!existing) {
      throw new AppError(404, 'Candidate not found', 'CANDIDATE_NOT_FOUND');
    }

    const {
      currentJobTitle,
      currentCompany,
      currentCity,
      currentState,
      currentCountry,
      status,
      summary,
      headline,
      workModePreference,
      willingToRelocate,
      preferredLocations,
    } = data;

    const updated = await prisma.candidate.update({
      where: { id: candidateId },
      data: {
        ...(currentJobTitle !== undefined && { currentJobTitle }),
        ...(currentCompany !== undefined && { currentCompany }),
        ...(currentCity !== undefined && { currentCity }),
        ...(currentState !== undefined && { currentState }),
        ...(currentCountry !== undefined && { currentCountry }),
        ...(status !== undefined && { status }),
        profile: {
          update: {
            ...(summary !== undefined && { summary }),
            ...(headline !== undefined && { headline }),
            ...(workModePreference !== undefined && { workModePreference }),
            ...(willingToRelocate !== undefined && { willingToRelocate }),
            ...(preferredLocations !== undefined && { preferredLocations }),
          },
        },
      },
      include: {
        profile: true,
      },
    });

    return updated;
  },

  /**
   * Reveal full, unmasked contact details for a candidate
   */
  async revealContact(candidateId: string, _actorId: string, _organizationId?: string | null) {
    const contacts = await prisma.candidateContact.findMany({
      where: { candidateId },
    });

    if (!contacts || contacts.length === 0) {
      throw new AppError(404, 'No contact details found for this candidate');
    }

    return contacts;
  },

  /**
   * Generate secure magic upload link for a candidate without CV
   */
  async requestCvLink(candidateId: string, requesterId: string, organizationId?: string | null) {
    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
    });

    if (!candidate) {
      throw new AppError(404, 'Candidate not found');
    }

    if (candidate.hasCv) {
      throw new AppError(400, 'Candidate already has a CV uploaded');
    }

    const rawToken = generateToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7-day validity

    const cvRequest = await prisma.$transaction(async (tx) => {
      const req = await tx.candidateCvRequest.create({
        data: {
          candidateId,
          requesterId,
          organizationId: organizationId || null,
          tokenHash,
          status: 'PENDING',
          expiresAt,
        },
      });

      // Update candidate state to CV_REQUESTED if currently without CV
      if (
        candidate.status === 'AVAILABLE_WITHOUT_CV' ||
        candidate.status === 'IMPORTED_WITHOUT_CV'
      ) {
        await tx.candidate.update({
          where: { id: candidateId },
          data: { status: 'CV_REQUESTED' },
        });
      }

      return req;
    });

    return {
      requestId: cvRequest.id,
      candidateId,
      uploadToken: rawToken,
      uploadUrl: `/upload-cv/${rawToken}`,
      expiresAt,
    };
  },

  /**
   * Get public preview context for candidate upload page (token-guarded, unauthenticated)
   */
  async getCvRequestByToken(rawToken: string) {
    const tokenHash = hashToken(rawToken);
    const req = await prisma.candidateCvRequest.findUnique({
      where: { tokenHash },
      include: {
        candidate: {
          include: {
            profile: true,
          },
        },
      },
    });

    if (!req) {
      throw new AppError(404, 'Invalid or expired upload link', 'INVALID_TOKEN');
    }

    if (req.status === 'CANCELLED') {
      throw new AppError(410, 'This upload link has been cancelled', 'TOKEN_CANCELLED');
    }

    if (req.status === 'COMPLETED' || req.uploadedAt) {
      throw new AppError(400, 'A CV has already been uploaded for this request', 'ALREADY_COMPLETED');
    }

    if (new Date() > req.expiresAt) {
      throw new AppError(410, 'This upload link has expired', 'TOKEN_EXPIRED');
    }

    // Mark opened if first time visited
    if (!req.openedAt) {
      await prisma.candidateCvRequest.update({
        where: { id: req.id },
        data: { openedAt: new Date(), status: 'OPENED' },
      });
    }

    return {
      candidateName: req.candidate.profile?.fullName || 'Candidate',
      currentJobTitle: req.candidate.currentJobTitle,
      currentCompany: req.candidate.currentCompany,
      expiresAt: req.expiresAt,
      status: req.status,
    };
  },

  /**
   * Cancel an open CV request (Recruiter or Platform Admin)
   */
  async cancelCvRequest(requestId: string, actorId: string, orgId?: string | null, isPlatformAdmin = false) {
    const req = await prisma.candidateCvRequest.findUnique({
      where: { id: requestId },
      include: { candidate: true },
    });

    if (!req) {
      throw new AppError(404, 'CV request not found');
    }

    if (!isPlatformAdmin && req.requesterId !== actorId && req.organizationId !== orgId) {
      throw new AppError(403, 'Unauthorized to cancel this CV request');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updatedReq = await tx.candidateCvRequest.update({
        where: { id: requestId },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
        },
      });

      if (!req.candidate.hasCv && req.candidate.status === 'CV_REQUESTED') {
        await tx.candidate.update({
          where: { id: req.candidateId },
          data: { status: 'AVAILABLE_WITHOUT_CV' },
        });
      }

      return updatedReq;
    });

    return updated;
  },

  /**
   * Generate secure 60-second HMAC signed download URL for candidate CV
   */
  async getCvDownloadUrl(candidateId: string, _auth?: AuthContext) {
    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
      include: {
        documents: {
          where: { isActive: true },
          orderBy: { versionNumber: 'desc' },
          take: 1,
        },
      },
    });

    if (!candidate) {
      throw new AppError(404, 'Candidate not found');
    }

    if (!candidate.hasCv || candidate.documents.length === 0) {
      throw new AppError(404, 'No CV is available for this candidate', 'CV_NOT_FOUND');
    }

    const doc = candidate.documents[0];
    const signedData = fileSecurityService.generateSignedDownloadUrl(doc.id, 60);

    return {
      candidateId: candidate.id,
      documentId: doc.id,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      fileSizeBytes: doc.fileSizeBytes,
      downloadUrl: signedData.signedUrl,
      expiresAt: signedData.expiresAt,
    };
  },

  /**
   * Candidate self-upload submission via magic upload link token
   */
  async submitCvUpload(
    rawToken: string,
    payload: {
      fileName?: string;
      fileSizeBytes?: number;
      mimeType?: any;
      checksumSha256?: string;
      storageKey?: string;
      rawExtractedText?: string;
      extractedData?: {
        fullName?: string;
        skills?: string[];
        experiences?: Array<{
          companyName: string;
          jobTitle: string;
          startDate: string;
          endDate?: string | null;
          isCurrent?: boolean;
          description?: string;
        }>;
        educations?: Array<{
          institutionName: string;
          degree?: string;
          startYear?: number;
          endYear?: number | null;
        }>;
        phone?: string;
        email?: string;
      };
    },
    fileBuffer?: Buffer
  ) {
    const tokenHash = hashToken(rawToken);

    const cvRequest = await prisma.candidateCvRequest.findUnique({
      where: { tokenHash },
      include: {
        candidate: {
          include: {
            profile: true,
            contacts: true,
            documents: true,
          },
        },
      },
    });

    if (!cvRequest) {
      throw new AppError(404, 'Invalid or expired upload link', 'INVALID_TOKEN');
    }

    if (cvRequest.status === 'CANCELLED') {
      throw new AppError(410, 'This upload link has been cancelled', 'TOKEN_CANCELLED');
    }

    if (cvRequest.status === 'COMPLETED' || cvRequest.uploadedAt) {
      throw new AppError(400, 'A CV has already been uploaded using this link', 'ALREADY_COMPLETED');
    }

    if (new Date() > cvRequest.expiresAt) {
      throw new AppError(410, 'This upload link has expired', 'TOKEN_EXPIRED');
    }

    const candidate = cvRequest.candidate;

    // Validate file if buffer is supplied
    let effectiveChecksum = payload.checksumSha256;
    let effectiveMime = payload.mimeType || 'application/pdf';
    let effectiveSize = payload.fileSizeBytes || 0;
    let effectiveFileName = payload.fileName || 'candidate_resume.pdf';
    let effectiveStorageKey = payload.storageKey;

    if (fileBuffer) {
      // 1. Magic bytes signature inspection
      const sigResult = fileSecurityService.validateFileSignature(fileBuffer);
      effectiveMime = sigResult.mimeType;
      effectiveSize = fileBuffer.length;

      // 2. Active script scanner for PDFs
      if (sigResult.detectedFormat === 'PDF') {
        const activeCheck = fileSecurityService.inspectPdfActiveContent(fileBuffer);
        if (activeCheck.hasActiveContent) {
          throw new AppError(400, 'Uploaded PDF contains prohibited active scripts', 'MALICIOUS_CONTENT');
        }
      }

      // 3. Compute checksum
      effectiveChecksum = crypto.createHash('sha256').update(fileBuffer).digest('hex');
      effectiveStorageKey = `cvs/${candidate.id}/${effectiveChecksum}-${effectiveFileName}`;
    }

    if (!effectiveChecksum) {
      effectiveChecksum = crypto.randomBytes(32).toString('hex');
    }
    if (!effectiveStorageKey) {
      effectiveStorageKey = `cvs/${candidate.id}/${effectiveChecksum}-${effectiveFileName}`;
    }

    // Identity Mismatch Protection
    const extractedName = payload.extractedData?.fullName;
    const candidateName = candidate.profile?.fullName;
    if (extractedName && candidateName) {
      const extTokens = extractedName.toLowerCase().split(/\s+/).filter(Boolean);
      const candTokens = candidateName.toLowerCase().split(/\s+/).filter(Boolean);
      const hasTokenMatch = extTokens.some((t) => candTokens.includes(t));

      if (!hasTokenMatch && payload.extractedData?.email) {
        const cvNormEmail = normalizeEmail(payload.extractedData.email);
        const emailMatches = candidate.contacts.some((c) => c.normalizedValue === cvNormEmail);
        if (!emailMatches) {
          // Name and Email strongly conflict: record quality flag for human review
          await prisma.candidate.update({
            where: { id: candidate.id },
            data: { status: 'DUPLICATE_PENDING_REVIEW' },
          });
        }
      }
    }

    // Check if document already exists with this exact checksum
    const existingDoc = await prisma.candidateDocument.findFirst({
      where: {
        candidateId: candidate.id,
        checksumSha256: effectiveChecksum,
      },
    });

    if (existingDoc) {
      return {
        message: 'CV has already been received and recorded',
        candidateId: candidate.id,
        documentId: existingDoc.id,
        hasCv: true,
      };
    }

    // Determine new version number
    const maxVersion = candidate.documents.reduce((max, d) => Math.max(max, d.versionNumber), 0);
    const nextVersion = maxVersion + 1;

    // Execute transition in atomic transaction
    const result = await prisma.$transaction(
      async (tx) => {
        // Deactivate previous active documents
        await tx.candidateDocument.updateMany({
          where: { candidateId: candidate.id, isActive: true },
          data: { isActive: false },
        });

        // Create new document record attached to the SAME candidate
        const doc = await tx.candidateDocument.create({
          data: {
            candidateId: candidate.id,
            storageKey: effectiveStorageKey!,
            fileName: effectiveFileName,
            mimeType: effectiveMime,
            fileSizeBytes: effectiveSize,
            checksumSha256: effectiveChecksum!,
            versionNumber: nextVersion,
            isActive: true,
            processingStatus: 'PARSED',
            rawTextStorageKey: payload.rawExtractedText
              ? `text/${candidate.id}/${effectiveChecksum}.txt`
              : null,
          },
        });

        // Additive skills from CV extraction
        const extractedSkills = payload.extractedData?.skills || [];
        const updatedSkillSummaries = [...(candidate.primarySkillsSummary || [])];

        for (const skillName of extractedSkills) {
          const slug = skillName.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!slug) continue;

          let skill = await tx.skill.findUnique({ where: { canonicalSlug: slug } });
          if (!skill) {
            skill = await tx.skill.create({
              data: {
                name: skillName.trim(),
                canonicalSlug: slug,
                aliases: [skillName.trim().toLowerCase()],
              },
            });
          }

          const existingLink = await tx.candidateSkill.findUnique({
            where: {
              candidateId_skillId: {
                candidateId: candidate.id,
                skillId: skill.id,
              },
            },
          });

          if (!existingLink) {
            await tx.candidateSkill.create({
              data: {
                candidateId: candidate.id,
                skillId: skill.id,
                isPrimary: true,
                source: 'CV_EXTRACTION',
              },
            });
            if (!updatedSkillSummaries.includes(skill.name)) {
              updatedSkillSummaries.push(skill.name);
            }
          }
        }

        // Secondary contacts if extracted phone/email differs
        if (payload.extractedData?.email) {
          const cvNormEmail = normalizeEmail(payload.extractedData.email);
          const hasEmail = candidate.contacts.some((c) => c.normalizedValue === cvNormEmail);
          if (!hasEmail) {
            await tx.candidateContact.create({
              data: {
                candidateId: candidate.id,
                type: 'EMAIL',
                value: payload.extractedData.email,
                normalizedValue: cvNormEmail,
                isPrimary: false,
                isVerified: true,
              },
            });
          }
        }

        if (payload.extractedData?.phone) {
          const cvNormPhone = normalizePhone(payload.extractedData.phone);
          const hasPhone = candidate.contacts.some((c) => c.normalizedValue === cvNormPhone);
          if (!hasPhone) {
            await tx.candidateContact.create({
              data: {
                candidateId: candidate.id,
                type: 'PHONE_MOBILE',
                value: payload.extractedData.phone,
                normalizedValue: cvNormPhone,
                isPrimary: false,
                isVerified: true,
              },
            });
          }
        }

        // Mark request fulfilled
        await tx.candidateCvRequest.update({
          where: { id: cvRequest.id },
          data: {
            status: 'COMPLETED',
            uploadedAt: new Date(),
          },
        });

        // Update SAME candidate state to AVAILABLE_WITH_CV
        const updatedCandidate = await tx.candidate.update({
          where: { id: candidate.id },
          data: {
            hasCv: true,
            status: 'AVAILABLE_WITH_CV',
            primarySkillsSummary: updatedSkillSummaries,
            qualityScore: calculateQualityScore({
              hasCv: true,
              contacts: candidate.contacts,
              currentJobTitle: candidate.currentJobTitle,
              currentCompany: candidate.currentCompany,
              totalExperienceMonths: candidate.totalExperienceMonths,
              skillsCount: updatedSkillSummaries.length,
            }),
          },
        });

        return {
          candidate: updatedCandidate,
          document: doc,
          updatedSkillSummaries,
        };
      },
      { maxWait: 15000, timeout: 30000 }
    );

    // Sync search document (outside interactive transaction)
    try {
      await prisma.candidateSearchDocument.upsert({
        where: { candidateId: candidate.id },
        update: {
          hasCv: true,
          status: 'AVAILABLE_WITH_CV',
          canonicalSkills: result.updatedSkillSummaries,
        },
        create: {
          candidateId: candidate.id,
          canonicalSlug: candidate.canonicalSlug,
          fullName: candidate.profile?.fullName || 'Candidate',
          currentJobTitle: candidate.currentJobTitle,
          currentCompany: candidate.currentCompany,
          currentCity: candidate.currentCity,
          currentState: candidate.currentState,
          totalExperienceMonths: candidate.totalExperienceMonths,
          hasCv: true,
          status: 'AVAILABLE_WITH_CV',
          canonicalSkills: result.updatedSkillSummaries,
        },
      });
    } catch (_e) {
      // Search doc sync non-blocking
    }

    // Send in-app notification to recruiter who requested CV (outside interactive transaction)
    try {
      await prisma.notification.create({
        data: {
          recipientId: cvRequest.requesterId,
          organizationId: cvRequest.organizationId,
          eventType: 'CV_UPLOADED',
          title: 'CV Uploaded for Candidate',
          bodyMarkdown: `CV has been uploaded and processed successfully for ${candidate.profile?.fullName || 'Candidate'}.`,
          actionUrl: `/recruiter/cvs/${candidate.id}`,
          referenceType: 'CANDIDATE',
          referenceId: candidate.id,
          idempotencyKey: `cv-uploaded-${cvRequest.id}`,
        },
      });
    } catch (_e) {
      // Notification creation non-blocking
    }

    return {
      message: 'CV uploaded successfully. Candidate profile updated.',
      candidateId: result.candidate.id,
      status: result.candidate.status,
      hasCv: result.candidate.hasCv,
    };
  },

  /**
   * Platform Admin Atomic Merge of two candidate records
   */
  async mergeCandidates(survivingId: string, subordinateId: string, actorId: string) {
    if (survivingId === subordinateId) {
      throw new AppError(400, 'Cannot merge a candidate with themselves');
    }

    const [surviving, subordinate] = await Promise.all([
      prisma.candidate.findUnique({
        where: { id: survivingId },
        include: { contacts: true, skills: true, documents: true },
      }),
      prisma.candidate.findUnique({
        where: { id: subordinateId },
        include: { contacts: true, skills: true, documents: true, experiences: true, educations: true },
      }),
    ]);

    if (!surviving || !subordinate) {
      throw new AppError(404, 'One or both candidates not found');
    }

    if (subordinate.status === 'MERGED') {
      throw new AppError(400, 'The subordinate candidate is already merged');
    }

    return await prisma.$transaction(async (tx) => {
      // 1. Re-parent documents from subordinate to survivor
      await tx.candidateDocument.updateMany({
        where: { candidateId: subordinateId },
        data: { candidateId: survivingId, isActive: false },
      });

      // 2. Merge Contacts (as secondary)
      for (const contact of subordinate.contacts) {
        const exists = surviving.contacts.some((c) => c.normalizedValue === contact.normalizedValue);
        if (!exists) {
          await tx.candidateContact.create({
            data: {
              candidateId: survivingId,
              type: contact.type,
              value: contact.value,
              normalizedValue: contact.normalizedValue,
              isPrimary: false,
              isVerified: contact.isVerified,
            },
          });
        }
      }

      // 3. Merge Skills
      for (const sk of subordinate.skills) {
        const exists = surviving.skills.some((s) => s.skillId === sk.skillId);
        if (!exists) {
          await tx.candidateSkill.create({
            data: {
              candidateId: survivingId,
              skillId: sk.skillId,
              isPrimary: sk.isPrimary,
              source: 'MERGE_RESOLVED',
            },
          });
        }
      }

      // 4. Re-parent Experiences & Educations
      await tx.candidateExperience.updateMany({
        where: { candidateId: subordinateId },
        data: { candidateId: survivingId },
      });

      await tx.candidateEducation.updateMany({
        where: { candidateId: subordinateId },
        data: { candidateId: survivingId },
      });

      // 5. Re-point Private Recruiter/Tenant Notes! (Dual-scope protection)
      await tx.candidateNote.updateMany({
        where: { candidateId: subordinateId },
        data: { candidateId: survivingId },
      });

      // 6. Record Merge Audit Snapshot
      await tx.candidateMergeRecord.create({
        data: {
          survivingCandidateId: survivingId,
          subordinateCandidateId: subordinateId,
          mergedBy: actorId,
          snapshotData: subordinate as any,
        },
      });

      // 7. Tombstone Subordinate Record
      await tx.candidate.update({
        where: { id: subordinateId },
        data: {
          status: 'MERGED',
          mergedIntoId: survivingId,
        },
      });

      // 8. Update Survivor's hasCv flag if subordinate had CV
      const survivorHasCv = surviving.hasCv || subordinate.hasCv;
      const updatedSurvivor = await tx.candidate.update({
        where: { id: survivingId },
        data: {
          hasCv: survivorHasCv,
          status: survivorHasCv ? 'AVAILABLE_WITH_CV' : surviving.status,
        },
      });

      return updatedSurvivor;
    });
  },
};
