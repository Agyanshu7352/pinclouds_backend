// ============================================================================
// Pinclouds — Candidate Controller
// ============================================================================

import { Request, Response, NextFunction } from 'express';
import { candidateService } from './candidate.service';
import { createAuditLog } from '../../utils/audit';

export const candidateController = {
  /**
   * Search / List candidates
   */
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await candidateService.listCandidates(req.query as any, req.auth);
      res.json(result);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get single candidate by ID
   */
  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const candidate = await candidateService.getCandidateById(req.params.id, req.auth);
      res.json(candidate);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Create candidate record (Admin / Recruiter)
   */
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await candidateService.createCandidate(
        req.body,
        req.auth?.userId || 'system',
        req.auth?.accountType === 'PLATFORM_ADMIN' ? 'ADMIN_MANUAL_ENTRY' : 'RECRUITER_MANUAL_REFERRAL'
      );

      createAuditLog({
        actorId: req.auth?.userId,
        actorType: req.auth?.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'CANDIDATE_CREATED',
        resourceType: 'CANDIDATE',
        resourceId: result.candidate.id,
        organizationId: req.auth?.organizationId,
        metadata: {
          isExisting: result.isExisting,
          duplicateWarning: (result as any).duplicateWarning,
        },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Update candidate profile scalar attributes
   */
  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const updated = await candidateService.updateCandidate(
        req.params.id,
        req.body,
        req.auth!.userId
      );

      createAuditLog({
        actorId: req.auth?.userId,
        actorType: req.auth?.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'CANDIDATE_UPDATED',
        resourceType: 'CANDIDATE',
        resourceId: req.params.id,
        organizationId: req.auth?.organizationId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Reveal full contact details (Audit-monitored)
   */
  async revealContact(req: Request, res: Response, next: NextFunction) {
    try {
      const contacts = await candidateService.revealContact(
        req.params.id,
        req.auth!.userId,
        req.auth?.organizationId
      );

      createAuditLog({
        actorId: req.auth?.userId,
        actorType: req.auth?.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'CANDIDATE_CONTACT_REVEALED',
        resourceType: 'CANDIDATE',
        resourceId: req.params.id,
        organizationId: req.auth?.organizationId,
        metadata: { candidateId: req.params.id },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.json({ contacts });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Generate secure magic upload link for a candidate without CV
   */
  async requestCvLink(req: Request, res: Response, next: NextFunction) {
    try {
      const linkData = await candidateService.requestCvLink(
        req.params.id,
        req.auth!.userId,
        req.auth?.organizationId
      );

      createAuditLog({
        actorId: req.auth?.userId,
        actorType: 'USER',
        action: 'CANDIDATE_CV_REQUESTED',
        resourceType: 'CANDIDATE',
        resourceId: req.params.id,
        organizationId: req.auth?.organizationId,
        metadata: { requestId: linkData.requestId },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.status(201).json(linkData);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get public preview context for candidate upload page (token-guarded)
   */
  async getCvRequestInfo(req: Request, res: Response, next: NextFunction) {
    try {
      const info = await candidateService.getCvRequestByToken(req.params.token);
      res.json(info);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Cancel an open CV request
   */
  async cancelCvRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const isPlatformAdmin = req.auth?.accountType === 'PLATFORM_ADMIN';
      const result = await candidateService.cancelCvRequest(
        req.params.requestId,
        req.auth!.userId,
        req.auth?.organizationId,
        isPlatformAdmin
      );

      createAuditLog({
        actorId: req.auth?.userId,
        actorType: isPlatformAdmin ? 'PLATFORM_ADMIN' : 'USER',
        action: 'CANDIDATE_CV_REQUEST_CANCELLED',
        resourceType: 'CV_REQUEST',
        resourceId: req.params.requestId,
        organizationId: req.auth?.organizationId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.json({ message: 'CV request cancelled successfully', request: result });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Generate 60-second HMAC signed download URL for candidate CV
   */
  async downloadCv(req: Request, res: Response, next: NextFunction) {
    try {
      const downloadData = await candidateService.getCvDownloadUrl(req.params.id, req.auth);

      createAuditLog({
        actorId: req.auth?.userId,
        actorType: req.auth?.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'CANDIDATE_CV_DOWNLOADED',
        resourceType: 'CANDIDATE',
        resourceId: req.params.id,
        organizationId: req.auth?.organizationId,
        metadata: { documentId: downloadData.documentId },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.json(downloadData);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Candidate self-upload CV submission via magic link token
   */
  async submitCvUpload(req: Request, res: Response, next: NextFunction) {
    try {
      const file = req.file;
      const payload = {
        fileName: file?.originalname || req.body.fileName,
        fileSizeBytes: file?.size || req.body.fileSizeBytes,
        mimeType: file?.mimetype || req.body.mimeType,
        checksumSha256: req.body.checksumSha256,
        storageKey: req.body.storageKey,
        rawExtractedText: req.body.rawExtractedText,
        extractedData: req.body.extractedData,
      };

      const result = await candidateService.submitCvUpload(req.params.token, payload, file?.buffer);

      createAuditLog({
        actorId: undefined,
        actorType: 'SYSTEM',
        action: 'CANDIDATE_CV_UPLOADED',
        resourceType: 'CANDIDATE',
        resourceId: result.candidateId,
        metadata: {
          status: result.status,
          hasCv: result.hasCv,
        },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Platform Admin Atomic Merge of two candidates
   */
  async merge(req: Request, res: Response, next: NextFunction) {
    try {
      const { survivingCandidateId, subordinateCandidateId } = req.body;
      const mergedSurvivor = await candidateService.mergeCandidates(
        survivingCandidateId,
        subordinateCandidateId,
        req.auth!.userId
      );

      createAuditLog({
        actorId: req.auth?.userId,
        actorType: 'PLATFORM_ADMIN',
        action: 'CANDIDATE_MERGED',
        resourceType: 'CANDIDATE',
        resourceId: survivingCandidateId,
        metadata: {
          subordinateCandidateId,
        },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.json({
        message: 'Candidates merged successfully',
        candidate: mergedSurvivor,
      });
    } catch (error) {
      next(error);
    }
  },
};
