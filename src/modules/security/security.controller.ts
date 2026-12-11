import { Request, Response, NextFunction } from 'express';
import { mfaService } from './mfa.service';
import { privacyService } from './privacy.service';
import { prisma } from '../../config/database';
import { createAuditLog } from '../../utils/audit';
import { AppError } from '../../middleware/errorHandler';
import { SecurityThreatType, IncidentSeverity } from '@prisma/client';

export class SecurityController {
  /**
   * 1. POST /api/security/mfa/setup
   */
  async setupMfa(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      const result = await mfaService.generateMfaSecret(auth.userId);

      await createAuditLog({
        actorId: auth.userId,
        actorType: auth.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'MFA_SETUP_INITIATED',
        resourceType: 'USER',
        resourceId: auth.userId,
        organizationId: auth.organizationId,
      });

      res.status(200).json({
        message: 'MFA setup initiated. Scan QR code / URL and verify token to activate.',
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 2. POST /api/security/mfa/verify
   */
  async verifyMfa(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      const { token, backupCode } = req.body;
      const result = await mfaService.verifyMfa(auth.userId, token, backupCode);

      await createAuditLog({
        actorId: auth.userId,
        actorType: auth.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'MFA_VERIFIED',
        resourceType: 'USER',
        resourceId: auth.userId,
        organizationId: auth.organizationId,
        metadata: { usedBackupCode: result.usedBackupCode || false },
      });

      res.status(200).json({
        message: 'MFA successfully verified and activated',
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 3. POST /api/security/mfa/disable
   */
  async disableMfa(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      await mfaService.verifyMfa(auth.userId, req.body?.token, req.body?.backupCode);
      await mfaService.disableMfa(auth.userId);

      await createAuditLog({
        actorId: auth.userId,
        actorType: auth.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'MFA_DISABLED',
        resourceType: 'USER',
        resourceId: auth.userId,
        organizationId: auth.organizationId,
      });

      res.status(200).json({ message: 'MFA disabled successfully' });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 4. POST /api/security/privacy/requests (DSAR Submission)
   */
  async createPrivacyRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      if (auth.accountType !== 'PLATFORM_ADMIN' && (req.body.targetType !== 'USER' || req.body.targetId !== auth.userId)) throw new AppError(403, 'Forbidden');
      const request = await privacyService.createPrivacyRequest(auth.userId, req.body);

      await createAuditLog({
        actorId: auth.userId,
        actorType: auth.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'PRIVACY_REQUEST_CREATED',
        resourceType: 'PRIVACY_REQUEST',
        resourceId: request.id,
        metadata: {
          requestType: req.body.requestType,
          targetType: req.body.targetType,
          targetId: req.body.targetId,
        },
      });

      res.status(201).json({
        message: 'Privacy request successfully recorded',
        request,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 5. GET /api/security/privacy/requests
   */
  async listPrivacyRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      const { targetType, targetId, status, page = 1, limit = 25 } = req.query;

      // Non-admins can only see their own target requests
      const isPlatformAdmin = auth.accountType === 'PLATFORM_ADMIN';
      const resolvedTargetId = isPlatformAdmin ? (targetId as string) : auth.userId;

      const result = await privacyService.listPrivacyRequests({
        targetType: targetType as string,
        targetId: resolvedTargetId,
        status: status as any,
        page: Number(page),
        limit: Number(limit),
      });

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * 6. GET /api/security/privacy/export/:targetId (Article 15/20 Data Access Export)
   */
  async exportData(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      const targetId = req.params.targetId;
      const targetType = (req.query.targetType as 'USER' | 'CANDIDATE') || 'USER';

      // Security check: non-admin can only export their own user profile
      if (auth.accountType !== 'PLATFORM_ADMIN' && (targetId !== auth.userId || targetType !== 'USER')) {
        throw new AppError(403, 'Forbidden: Cannot export personal data of another user', 'FORBIDDEN');
      }

      const exportData = await privacyService.processAccessExport(targetType, targetId);

      await createAuditLog({
        actorId: auth.userId,
        actorType: auth.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'PRIVACY_DATA_EXPORTED',
        resourceType: targetType,
        resourceId: targetId,
      });

      res.status(200).json(exportData);
    } catch (error) {
      next(error);
    }
  }

  /**
   * 7. GET /api/security/incidents (Platform Admin Only)
   */
  async listSecurityIncidents(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { threatType, severity, resolved, page = 1, limit = 25 } = req.query;
      const where: any = {};
      if (threatType) where.threatType = threatType as SecurityThreatType;
      if (severity) where.severity = severity as IncidentSeverity;
      if (resolved !== undefined) where.resolved = resolved === 'true';

      const [incidents, total] = await Promise.all([
        prisma.securityIncident.findMany({
          where,
          skip: (Number(page) - 1) * Number(limit),
          take: Number(limit),
          orderBy: { createdAt: 'desc' },
          include: {
            resolvedBy: { select: { id: true, email: true, displayName: true } },
          },
        }),
        prisma.securityIncident.count({ where }),
      ]);

      res.status(200).json({
        incidents,
        pagination: {
          total,
          page: Number(page),
          limit: Number(limit),
          totalPages: Math.ceil(total / Number(limit)),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 8. PATCH /api/security/incidents/:id/resolve (Platform Admin Only)
   */
  async resolveIncident(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      const incidentId = req.params.id;

      const incident = await prisma.securityIncident.update({
        where: { id: incidentId },
        data: {
          resolved: true,
          resolvedById: auth.userId,
          resolvedAt: new Date(),
          details: {
            resolutionNotes: req.body.resolutionNotes || 'Resolved by administrator',
          },
        },
      });

      await createAuditLog({
        actorId: auth.userId,
        actorType: 'PLATFORM_ADMIN',
        action: 'SECURITY_INCIDENT_RESOLVED',
        resourceType: 'SECURITY_INCIDENT',
        resourceId: incidentId,
      });

      res.status(200).json({ message: 'Security incident marked as resolved', incident });
    } catch (error) {
      next(error);
    }
  }
}

export const securityController = new SecurityController();
