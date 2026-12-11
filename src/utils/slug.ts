import { prisma } from '../config/database';

/** Convert a string into a URL-safe slug. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '') // Remove non-word chars except spaces and hyphens
    .replace(/[\s_]+/g, '-') // Replace spaces/underscores with hyphens
    .replace(/^-+|-+$/g, '') // Trim leading/trailing hyphens
    .substring(0, 100);
}

/** Generate a unique slug for an organization, appending a suffix if needed. */
export async function generateUniqueSlug(name: string): Promise<string> {
  const baseSlug = slugify(name);
  if (!baseSlug) return `org-${Date.now()}`;

  const existing = await prisma.organization.findUnique({
    where: { slug: baseSlug },
    select: { id: true },
  });

  if (!existing) return baseSlug;

  // Append random suffix until unique
  for (let i = 0; i < 10; i++) {
    const suffix = Math.random().toString(36).substring(2, 6);
    const candidate = `${baseSlug}-${suffix}`;

    const exists = await prisma.organization.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });

    if (!exists) return candidate;
  }

  // Absolute fallback
  return `${baseSlug}-${Date.now()}`;
}
