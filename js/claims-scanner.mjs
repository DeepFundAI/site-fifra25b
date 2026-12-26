// 40 CFR 152.25(f)(3)(ii),(iv) & 40 CFR 156.10(a)(5) Prohibited Claims Scanner (4 statutory categories)

const CLAIM_CATEGORIES = [
  {
    code: 'PUBLIC_HEALTH_CLAIM',
    citation: '40 CFR 152.25(f)(3)(ii) & EPA PRN 2002-1',
    label: 'Public Health / Disease-Vector / Antimicrobial Claim',
    patterns: [
      /\blyme\b/i, /\bzika\b/i, /\bwest[\s-]+nile\b/i, /\bmalaria\b/i, /\bdengue\b/i,
      /\byellow[\s-]+fever\b/i, /\bchikungunya\b/i, /\brocky[\s-]+mountain[\s-]+spotted[\s-]+fever\b/i,
      /\bhantavirus\b/i, /\bplague\b/i, /\bencephalitis\b/i, /\bdisease[\s-]+carrying\b/i,
      /\bvector[\s-]+borne\b/i, /\bbacteria\b/i, /\bantibacterial\b/i, /\bvirus(?:es)?\b/i,
      /\bantiviral\b/i, /\bgerms?\b/i, /\bpathogens?\b/i, /\bmicroorganisms?\b/i,
      /\bantimicrobial\b/i, /\bdisinfect(?:ant|s|ing)?\b/i, /\bsanitiz(?:er|es|ing|e)\b/i,
      /\bsteriliz(?:er|es|ing|e)\b/i, /\bcovid(?:[\s-]*19)?\b/i, /\binfluenza\b/i,
      /\bmrsa\b/i, /\be\.?\s*coli\b/i, /\bsalmonella\b/i, /\bprevents?[\s-]+infection\b/i,
      /\bbed[\s-]*bugs?\b/i
    ]
  },
  {
    code: 'SAFETY_COMPARATIVE_CLAIM',
    citation: '40 CFR 156.10(a)(5)(ix)-(x)',
    label: 'Prohibited Safety or Unqualified Natural Claim',
    patterns: [
      /\bpet[\s-]+safe\b/i, /\bkid[\s-]+safe\b/i, /\bchild[\s-]+safe\b/i, /\bfood[\s-]+safe\b/i,
      /\bsafe(?:ly)?\b/i, /\bnon[\s-]*toxic\b/i, /\bnon[\s-]*poisonous\b/i,
      /\bnon[\s-]*injurious\b/i, /\bharmless\b/i, /\ball[\s-]+natural\b/i, /\b100%\s*natural\b/i,
      /\bchemical[\s-]+free\b/i, /\btoxin[\s-]+free\b/i, /\bpoison[\s-]+free\b/i,
      /\bleast[\s-]+toxic\b/i, /\bpollution[\s-]+approved\b/i
    ]
  },
  {
    code: 'FALSE_FEDERAL_ENDORSEMENT',
    citation: '40 CFR 156.10(a)(5)(v)',
    label: 'False Federal Registration or Endorsement Claim',
    patterns: [
      /\bepa[\s-]+approved\b/i, /\bepa[\s-]+registered\b/i, /\bepa[\s-]+certified\b/i,
      /\bepa[\s-]+tested\b/i, /\bepa[\s-]+recommended\b/i,
      /\bepa[\s-]+reg\.?[\s-]+no\.?/i, /\bepa[\s-]+est\.?[\s-]+no\.?/i,
      /\brecommended[\s-]+by[\s-]+(?:the[\s-]+)?epa\b/i, /\bapproved[\s-]+by[\s-]+(?:the[\s-]+)?epa\b/i,
      /\bfda[\s-]+approved\b/i, /\busda[\s-]+approved\b/i,
      /\bviolation[\s-]+of[\s-]+federal[\s-]+law\b/i
    ]
  },
  {
    code: 'ABSOLUTE_EFFICACY_CLAIM',
    citation: '40 CFR 156.10(a)(5)(ii)',
    label: 'Absolute or Unqualified Efficacy Claim',
    patterns: [
      /\bkills[\s-]+all[\s-]+insects\b/i, /\brepels[\s-]+all[\s-]+insects\b/i,
      /\b100%\s*effective\b/i, /\bclinically[\s-]+proven\b/i,
      /\bscientifically[\s-]+proven\b/i, /\bguaranteed[\s-]+to[\s-]+kill\b/i
    ]
  }
];

const FACTUAL_EPA_EXEMPTION_RE = /this product has not been registered by the u\.s\. environmental protection agency[^.]*\./gi;

const SCAN_FIELDS = [
  ['productName', 'Product Name'],
  ['subtitle', 'Subtitle'],
  ['targetPests', 'Target Pests'],
  ['directions', 'Directions for Use'],
  ['precautionary', 'Precautionary Statements'],
  ['storageDisposal', 'Storage & Disposal'],
  ['marketingClaims', 'Marketing / Front-Panel Claims']
];

export function scanProhibitedClaims(state) {
  const hits = [];
  for (const [key, fieldLabel] of SCAN_FIELDS) {
    const raw = String(state[key] || '');
    if (!raw.trim()) continue;
    // Strip factual EPA model non-registration sentence before scanning Category C
    const cleanedForC = raw.replace(FACTUAL_EPA_EXEMPTION_RE, ' ');
    for (const cat of CLAIM_CATEGORIES) {
      const targetText = cat.code === 'FALSE_FEDERAL_ENDORSEMENT' ? cleanedForC : raw;
      for (const re of cat.patterns) {
        const m = targetText.match(re);
        if (m) {
          hits.push({
            code: cat.code,
            citation: cat.citation,
            categoryLabel: cat.label,
            field: key,
            fieldLabel,
            matchedText: m[0]
          });
          break;
        }
      }
    }
  }
  return hits;
}

export function checkProductNameMisbranding(productName, validActives) {
  if (!productName || validActives.length < 2) return null;
  const lowerName = productName.toLowerCase();
  const named = [];
  const omitted = [];
  for (const act of validActives) {
    const baseToken = act.name.toLowerCase().replace(/\s+oil$/i, '').trim();
    const isMentioned = lowerName.includes(act.name.toLowerCase()) ||
      (baseToken.length >= 4 && new RegExp(`\\b${baseToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lowerName));
    if (isMentioned) named.push(act);
    else omitted.push(act);
  }
  if (named.length === 0 || omitted.length === 0) return null;
  const minNamedBp = Math.min(...named.map((a) => a.bp));
  const equalOrHigherOmitted = omitted.filter((o) => o.bp >= minNamedBp);
  if (equalOrHigherOmitted.length === 0) return null;
  return {
    code: 'NAME_ACTIVE_OMISSION_WARNING',
    citation: '40 CFR 156.10(a)(5)(vi)',
    message: `40 CFR 156.10(a)(5)(vi) notice: Product name highlights ${named.map((a) => a.name).join(', ')} while omitting equal-or-higher active ingredient(s): ${equalOrHigherOmitted.map((a) => `${a.name} (${a.pctStr}%)`).join(', ')}. Consider renaming to avoid implied single-active misbranding.`
  };
}
