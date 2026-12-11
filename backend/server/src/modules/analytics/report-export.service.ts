import { prisma } from '../../config/database';
import { AppError } from '../../middleware/errorHandler';
import { analyticsService } from './analytics.service';
import { TimeframeOption } from './analytics.schema';

function csvCell(value: string) {
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export class ReportExportService {
  /**
   * 1. Initiate Asynchronous Report Export Job (Deliverable O & Scenario 6)
   */
  async createExportJob(
    userId: string,
    orgId: string | null,
    exportType: 'RECRUITER_ACTIVITY' | 'ORGANIZATION_SUMMARY' | 'SEARCH_QUALITY' | 'PLATFORM_GROWTH',
    timeframe: TimeframeOption = '30d',
    format: 'CSV' | 'JSON' = 'CSV'
  ) {
    const { startDate, endDate } = analyticsService.resolveDateRange(timeframe);

    // Create the ExportJob record in QUEUED status
    const exportJob = await prisma.exportJob.create({
      data: {
        exportType,
        filterCriteria: { timeframe, format, startDate, endDate, orgId },
        status: 'PROCESSING',
        requestedById: userId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7-day expiry
      },
    });

    // In a production background worker, this would be pushed to BullMQ.
    // In our modular monolith, we execute asynchronously or stream:
    try {
      let content = '';

      if (exportType === 'RECRUITER_ACTIVITY') {
        const metrics = await prisma.dailyRecruiterMetrics.findMany({
          where: {
            ...(orgId ? { organizationId: orgId } : { userId }),
            metricDate: { gte: startDate, lte: endDate },
          },
          include: {
            user: { select: { displayName: true, email: true } },
          },
        });

        if (format === 'CSV') {
          content = 'Date,Recruiter,Email,Searches,ProfilesViewed,CandidatesSaved,CvsDownloaded,CvsRequested,ContactsRecorded,NotesCreated\n';
          for (const m of metrics) {
            content += `${m.metricDate.toISOString().split('T')[0]},${csvCell(m.user.displayName)},${csvCell(m.user.email)},${m.searchesCount},${m.profilesViewed},${m.candidatesSaved},${m.cvsDownloaded},${m.cvsRequested},${m.contactsRecorded},${m.notesCreated}\n`;
          }
        } else {
          content = JSON.stringify(metrics, null, 2);
        }
      } else if (exportType === 'ORGANIZATION_SUMMARY') {
        if (!orgId) throw new AppError(400, 'Organization ID is required for organization summary export');
        const metrics = await prisma.dailyOrganizationMetrics.findMany({
          where: {
            organizationId: orgId,
            metricDate: { gte: startDate, lte: endDate },
          },
        });

        if (format === 'CSV') {
          content = 'Date,ActiveRecruiters,TotalSearches,ProfilesViewed,Saves,CvDownloads,CvRequests,Contacts,ActivePipelines\n';
          for (const m of metrics) {
            content += `${m.metricDate.toISOString().split('T')[0]},${m.activeRecruiters},${m.totalSearches},${m.totalProfilesViewed},${m.totalSaves},${m.totalCvDownloads},${m.totalCvRequests},${m.totalContacts},${m.activePipelines}\n`;
          }
        } else {
          content = JSON.stringify(metrics, null, 2);
        }
      } else if (exportType === 'SEARCH_QUALITY') {
        const metrics = await prisma.dailySearchMetrics.findMany({
          where: { metricDate: { gte: startDate, lte: endDate } },
          orderBy: { searchCount: 'desc' },
          take: 500,
        });

        if (format === 'CSV') {
          content = 'Date,NormalizedQuery,SearchCount,ZeroResultCount,ClickCount,ActionCount\n';
          for (const m of metrics) {
            content += `${m.metricDate.toISOString().split('T')[0]},${csvCell(m.normalizedQuery)},${m.searchCount},${m.zeroResultCount},${m.clickCount},${m.actionCount}\n`;
          }
        } else {
          content = JSON.stringify(metrics, null, 2);
        }
      } else if (exportType === 'PLATFORM_GROWTH') {
        const metrics = await prisma.dailyPlatformMetrics.findMany({
          where: { metricDate: { gte: startDate, lte: endDate } },
          orderBy: { metricDate: 'asc' },
        });

        if (format === 'CSV') {
          content = 'Date,DAU,ActiveOrganizations,TotalSearches,ZeroResultSearches,CvDownloads,CvRequests,CvsUploaded,NewCandidates,NewUsers\n';
          for (const m of metrics) {
            content += `${m.metricDate.toISOString().split('T')[0]},${m.dau},${m.activeOrganizations},${m.totalSearches},${m.zeroResultSearches},${m.totalCvDownloads},${m.totalCvRequests},${m.cvsUploaded},${m.newCandidatesCount},${m.newUsersCount}\n`;
          }
        } else {
          content = JSON.stringify(metrics, null, 2);
        }
      }

      const fileSizeBytes = Buffer.byteLength(content, 'utf8');
      const mockDownloadUrl = `${process.env.REPORT_STORAGE_URL}/exports/${exportJob.id}.${format.toLowerCase()}?token=exp_${Date.now()}`;

      const completedJob = await prisma.exportJob.update({
        where: { id: exportJob.id },
        data: {
          status: 'COMPLETED',
          fileUrl: mockDownloadUrl,
          fileSizeBytes: BigInt(fileSizeBytes),
          completedAt: new Date(),
        },
      });

      return {
        jobId: completedJob.id,
        status: completedJob.status,
        downloadUrl: completedJob.fileUrl,
        fileSizeBytes: Number(completedJob.fileSizeBytes),
        expiresAt: completedJob.expiresAt,
        createdAt: completedJob.createdAt,
      };
    } catch (err: any) {
      await prisma.exportJob.update({
        where: { id: exportJob.id },
        data: { status: 'FAILED' },
      });
      throw err;
    }
  }

  /**
   * 2. Query Status of Report Export Job
   */
  async getExportJob(jobId: string, actorUserId: string, actorOrgId: string | null, isPlatformAdmin: boolean) {
    const job = await prisma.exportJob.findUnique({
      where: { id: jobId },
      include: {
        requestedBy: { select: { id: true, displayName: true, email: true } },
      },
    });

    if (!job) {
      throw new AppError(404, 'Export job not found');
    }

    // Access authorization: requester, platform admin, or org member with matching org criteria
    const criteria = (job.filterCriteria as any) || {};
    const isOwner = job.requestedById === actorUserId;
    const isOrgMatch = actorOrgId && criteria.orgId === actorOrgId;

    if (!isPlatformAdmin && !(isOwner && (!criteria.orgId || isOrgMatch))) {
      throw new AppError(403, 'Forbidden: You do not have permission to view this export job');
    }

    return {
      jobId: job.id,
      exportType: job.exportType,
      status: job.status,
      fileUrl: job.expiresAt && job.expiresAt <= new Date() ? null : job.fileUrl,
      fileSizeBytes: job.fileSizeBytes ? Number(job.fileSizeBytes) : null,
      filterCriteria: job.filterCriteria,
      requestedBy: job.requestedBy,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
      expiresAt: job.expiresAt,
    };
  }
}

export const reportExportService = new ReportExportService();

