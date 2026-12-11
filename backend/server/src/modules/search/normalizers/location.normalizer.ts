// ============================================================================
// Pinclouds — Location Taxonomy & Normalizer (PROMPT 05)
// ============================================================================

export interface CanonicalLocation {
  city: string;
  state: string;
  country: string;
  metroRegion: string;
  aliases: string[];
}

export const CANONICAL_LOCATIONS: CanonicalLocation[] = [
  {
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    metroRegion: 'Bangalore Metro',
    aliases: ['bangalore', 'bengaluru', 'blr', 'whitefield', 'electronic city', 'koramangala'],
  },
  {
    city: 'Kolkata',
    state: 'West Bengal',
    country: 'India',
    metroRegion: 'Greater Kolkata',
    aliases: ['kolkata', 'calcutta', 'salt lake', 'new town', 'rajarhat'],
  },
  {
    city: 'Mumbai',
    state: 'Maharashtra',
    country: 'India',
    metroRegion: 'Mumbai Metropolitan Region',
    aliases: ['mumbai', 'bombay', 'navi mumbai', 'thane', 'andheri', 'bandra'],
  },
  {
    city: 'Delhi NCR',
    state: 'Delhi',
    country: 'India',
    metroRegion: 'National Capital Region',
    aliases: ['delhi', 'new delhi', 'ncr', 'gurgaon', 'gurugram', 'noida', 'greater noida', 'faridabad', 'ghaziabad'],
  },
  {
    city: 'Hyderabad',
    state: 'Telangana',
    country: 'India',
    metroRegion: 'Hyderabad Metro',
    aliases: ['hyderabad', 'secunderabad', 'hyd', 'hitech city', 'gachibowli', 'madhapur'],
  },
  {
    city: 'Pune',
    state: 'Maharashtra',
    country: 'India',
    metroRegion: 'Pune Metropolitan',
    aliases: ['pune', 'hinjewadi', 'magarpatta', 'wakad', 'baner'],
  },
  {
    city: 'Chennai',
    state: 'Tamil Nadu',
    country: 'India',
    metroRegion: 'Chennai Metro',
    aliases: ['chennai', 'madras', 'omr', 'velachery', 'guindy'],
  },
  {
    city: 'Ahmedabad',
    state: 'Gujarat',
    country: 'India',
    metroRegion: 'Ahmedabad-Gandhinagar',
    aliases: ['ahmedabad', 'amdavad', 'gandhinagar', 'gift city'],
  },
  {
    city: 'Jaipur',
    state: 'Rajasthan',
    country: 'India',
    metroRegion: 'Jaipur Region',
    aliases: ['jaipur', 'pink city'],
  },
  {
    city: 'Chandigarh',
    state: 'Chandigarh',
    country: 'India',
    metroRegion: 'Tricity',
    aliases: ['chandigarh', 'mohali', 'panchkula', 'tricity'],
  },
  {
    city: 'Kochi',
    state: 'Kerala',
    country: 'India',
    metroRegion: 'Kochi Metro',
    aliases: ['kochi', 'cochin', 'ernakulam', 'infopark', 'kakkanad', 'trivandrum', 'thiruvananthapuram', 'technopark'],
  },
  {
    city: 'Indore',
    state: 'Madhya Pradesh',
    country: 'India',
    metroRegion: 'Indore Region',
    aliases: ['indore', 'crystal it park'],
  },
];

const ALIAS_TO_LOCATION = new Map<string, CanonicalLocation>();

for (const loc of CANONICAL_LOCATIONS) {
  ALIAS_TO_LOCATION.set(loc.city.toLowerCase(), loc);
  for (const alias of loc.aliases) {
    ALIAS_TO_LOCATION.set(alias.toLowerCase().trim(), loc);
  }
}

/**
 * Normalizes a raw location string into canonical city, state, country, and metro
 */
export function normalizeLocation(raw: string): {
  canonicalCity: string;
  state?: string;
  country: string;
  metroRegion?: string;
  isRemote: boolean;
  isCanonical: boolean;
} {
  const cleaned = raw.toLowerCase().trim();

  // Check for remote / work-from-home indications
  if (['remote', 'wfh', 'work from home', 'anywhere', 'pan india'].includes(cleaned)) {
    return {
      canonicalCity: 'Remote',
      country: 'India',
      isRemote: true,
      isCanonical: true,
    };
  }

  const match = ALIAS_TO_LOCATION.get(cleaned);
  if (match) {
    return {
      canonicalCity: match.city,
      state: match.state,
      country: match.country,
      metroRegion: match.metroRegion,
      isRemote: false,
      isCanonical: true,
    };
  }

  // Non-cataloged city: title-case fallback
  const titleCased = raw
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');

  return {
    canonicalCity: titleCased,
    country: 'India',
    isRemote: false,
    isCanonical: false,
  };
}

export function getAllCanonicalLocations(): CanonicalLocation[] {
  return CANONICAL_LOCATIONS;
}
