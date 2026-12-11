import { prisma } from '../config/database';

type AuditActorType = 'USER' | 'SYSTEM' | 'PLATFORM_ADMIN';

export interface AuditLogEntry {
  actorId?: string | null;
  actorType: AuditActorType;
  action: string;
  resourceType?: string;
  resourceId?: string;
  organizationId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Create an audit log entry. Fire-and-forget — never throws and never blocks
 * the main operation.
 */
export async function createAuditLog(entry: AuditLogEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: entry.actorId ?? null,
        actorType: entry.actorType,
        action: entry.action,
        resourceType: entry.resourceType ?? null,
        resourceId: entry.resourceId ?? null,
        organizationId: entry.organizationId ?? null,
        metadata: (entry.metadata as any) ?? {},
        ipAddress: entry.ipAddress ?? null,
        userAgent: entry.userAgent ?? null,
      },
    });
  } catch (error) {
    // Audit logging must never break the main operation
    console.error('Failed to create audit log:', error);
  }
}
