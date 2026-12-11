// ============================================================================
// Pinclouds — Search Cache Service (PROMPT 05)
// ============================================================================

import crypto from 'crypto';
import { redis } from '../../../config/redis';
import type { SearchIntent } from '../parser/searchIntent.schema';
import type { SearchQueryOptions } from './queryBuilder.service';

export interface CachedSearchResult {
  items: any[];
  nextCursor?: string | null;
  totalEstimated: number;
  cachedAt: string;
}

export class SearchCacheService {
  private readonly ttlSeconds = 600; // 10 minutes

  /**
   * Generates deterministic cache key for a search intent and query options
   */
  public generateKey(intent: SearchIntent, options: SearchQueryOptions): string {
    const raw = JSON.stringify({ intent, options });
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    return `search:v1:intent:${hash}`;
  }

  /**
   * Retrieves cached search result if available
   */
  public async get(key: string): Promise<CachedSearchResult | null> {
    try {
      const data = await redis.get(key);
      if (!data) return null;
      return JSON.parse(data) as CachedSearchResult;
    } catch (err) {
      console.warn('Redis get error:', err);
      return null;
    }
  }

  /**
   * Caches search results
   */
  public async set(key: string, result: CachedSearchResult): Promise<void> {
    try {
      await redis.set(key, JSON.stringify(result), 'EX', this.ttlSeconds);
    } catch (err) {
      console.warn('Redis set error:', err);
    }
  }

  /**
   * Clears search cache entries
   */
  public async invalidateAll(): Promise<void> {
    try {
      const keys = await redis.keys('search:v1:*');
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } catch (err) {
      console.warn('Redis flush error:', err);
    }
  }
}

export const searchCacheService = new SearchCacheService();
