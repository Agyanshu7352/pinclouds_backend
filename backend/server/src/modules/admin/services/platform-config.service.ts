// ============================================================================
// Pinclouds — Platform Runtime Configuration Service (PROMPT 08)
// Dynamic system knobs, cached in Redis with DB persistence and audit trail
// ============================================================================

import { prisma } from '../../../config/database';
import { redis } from '../../../config/redis';
import { createAuditLog } from '../../../utils/audit';

export class PlatformConfigService {
  /**
   * Get configuration value with Redis cache-aside
   */
  async getConfig<T = any>(key: string, defaultValue: T): Promise<T> {
    const cacheKey = `platform:config:${key}`;
    try {
      const cached = await redis.get(cacheKey);
      if (cached !== null) {
        return JSON.parse(cached) as T;
      }
    } catch (e) {
      console.warn('Redis config cache read error:', e);
    }

    const config = await prisma.platformConfig.findUnique({
      where: { key },
    });

    if (!config) {
      return defaultValue;
    }

    const val = config.value as T;
    try {
      await redis.set(cacheKey, JSON.stringify(val), 'EX', 3600);
    } catch (e) {
      console.warn('Redis config cache write error:', e);
    }

    return val;
  }

  /**
   * Set configuration value, invalidate cache, and log audit
   */
  async setConfig(
    key: string,
    value: any,
    category = 'SYSTEM',
    description?: string,
    adminId?: string,
    adminIp?: string
  ) {
    const previous = await prisma.platformConfig.findUnique({ where: { key } });

    const config = await prisma.platformConfig.upsert({
      where: { key },
      update: {
        value: value as any,
        category,
        description: description || undefined,
        updatedById: adminId || null,
      },
      create: {
        key,
        value: value as any,
        category,
        description: description || null,
        updatedById: adminId || null,
      },
    });

    // Invalidate Redis cache
    try {
      await redis.del(`platform:config:${key}`);
    } catch (e) {
      console.warn('Redis config cache del error:', e);
    }

    if (adminId) {
      await createAuditLog({
        actorId: adminId,
        actorType: 'PLATFORM_ADMIN',
        action: 'CONFIG_UPDATED',
        resourceType: 'PLATFORM_CONFIG',
        resourceId: key,
        metadata: {
          key,
          previousValue: previous?.value,
          newValue: value,
        },
        ipAddress: adminIp,
      });
    }

    return config;
  }

  /**
   * List all platform configurations
   */
  async listConfigs() {
    return prisma.platformConfig.findMany({
      orderBy: { key: 'asc' },
    });
  }

  /**
   * Seed standard production defaults
   */
  async seedDefaults(adminId?: string) {
    const defaults = [
      { key: 'MAX_CV_SIZE_MB', value: 15, category: 'PROCESSING', description: 'Maximum allowed CV upload size in megabytes' },
      { key: 'ALLOWED_DOC_TYPES', value: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], category: 'PROCESSING', description: 'Permitted document MIME types' },
      { key: 'AUTO_DEDUP_THRESHOLD', value: 90, category: 'PROCESSING', description: 'Minimum confidence score for automatic deduplication' },
      { key: 'MAINTENANCE_MODE', value: false, category: 'SYSTEM', description: 'Platform maintenance mode flag' },
      { key: 'GLOBAL_RATE_LIMIT_PER_MIN', value: 120, category: 'RATE_LIMIT', description: 'Default API request limit per IP per minute' },
    ];

    for (const d of defaults) {
      await this.setConfig(d.key, d.value, d.category, d.description, adminId);
    }
  }
}

export const platformConfigService = new PlatformConfigService();
