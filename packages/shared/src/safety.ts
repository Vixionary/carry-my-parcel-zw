export const DEFAULT_PROHIBITED_KEYWORDS: string[] = [
  'firearm',
  'gun',
  'ammunition',
  'explosive',
  'dynamite',
  'grenade',
  'narcotic',
  'cocaine',
  'heroin',
  'mbanje',
  'cannabis',
  'methamphetamine',
  'petrol',
  'gasoline',
  'acid',
  'cyanide',
  'radioactive',
  'ivory',
  'pangolin',
  'rhino horn',
  'counterfeit currency',
  'live animal',
  'human remains',
];

export interface ProhibitedCheckResult {
  allowed: boolean;
  matchedTerms: string[];
}

/**
 * Screens parcel title/description against prohibited & restricted goods terms.
 */
export function screenParcelForProhibitedItems(
  text: string,
  extraProhibitedTerms: string[] = [],
): ProhibitedCheckResult {
  const normalized = text.toLowerCase();
  const terms = [...new Set([...DEFAULT_PROHIBITED_KEYWORDS, ...extraProhibitedTerms.map((t) => t.toLowerCase())])];
  const matchedTerms = terms.filter((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(normalized);
  });

  return {
    allowed: matchedTerms.length === 0,
    matchedTerms,
  };
}
