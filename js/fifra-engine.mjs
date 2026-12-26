// Core US EPA FIFRA 25(b) (40 CFR 152.25(f)) Validation & Label Statement Engine
import { findNonWinAnsiChars } from './winansi.mjs';
import { scanProhibitedClaims, checkProductNameMisbranding } from './claims-scanner.mjs';
import { parsePercentBp, formatBp, buildIngredientIndexes, lookupActiveIngredient, lookupInertIngredient } from './fifra-ingredients.mjs';

export const VALID_USE_SITES = ['non_food', 'food_use'];
export const VALID_INERT_MODES = ['combined', 'itemized'];
export const VALID_COMPANY_ROLES = ['producer', 'distributed_by', 'packed_for', 'sold_by'];

export const ROLE_QUALIFIERS = {
  producer: '',
  distributed_by: 'Distributed by ',
  packed_for: 'Packed for ',
  sold_by: 'Sold by '
};

export const FIELD_LIMITS = {
  productName: 90,
  subtitle: 110,
  netContents: 40,
  ingredientName: 80,
  targetPests: 260,
  directions: 480,
  precautionary: 360,
  storageDisposal: 280,
  marketingClaims: 200,
  companyName: 90,
  streetAddress: 90,
  city: 50,
  stateCode: 2,
  zipCode: 10,
  phone: 24
};

const PO_BOX_RE = /\b(?:p\.?\s*o\.?\s*box|post\s+office\s+box|pob\b|box\s+#?\d+)/i;
const ZIP_RE = /^\d{5}(?:-\d{4})?$/;
const STATE_RE = /^[A-Z]{2}$/;

export function createBlankState() {
  return {
    productName: '', subtitle: '', netContents: '', useSite: 'non_food',
    templateId: 'letter-4up', inertMode: 'combined', combinedOtherPct: '0.00',
    includeEpaExemptionStatement: true,
    actives: [], inerts: [],
    targetPests: '', directions: '', precautionary: '', storageDisposal: '', marketingClaims: '',
    companyRole: 'producer', companyName: '', streetAddress: '', city: '', stateCode: '', zipCode: '', phone: '',
    badInputFields: [], csvRowErrors: []
  };
}

export function computeFifraCompliance(rawState, rules) {
  const s = { ...createBlankState(), ...(rawState || {}) };
  const idx = buildIngredientIndexes(rules);
  const errors = [];
  const warnings = [];
  const notices = [];
  const pushErr = (code, message, field = '') => errors.push({ code, message, field });

  for (const rowErr of (Array.isArray(s.csvRowErrors) ? s.csvRowErrors : [])) {
    pushErr('CSV_ROW_ERROR', String(rowErr), 'csv');
  }
  for (const bf of (Array.isArray(s.badInputFields) ? s.badInputFields : [])) {
    pushErr('BAD_NUMERIC_INPUT', `Malformed numeric input in "${bf}". Enter a valid decimal percentage.`, bf);
  }

  // 1. Field length & WinAnsi checks (zero silent truncation)
  const textChecks = [
    ['productName', 'Product Name', true], ['subtitle', 'Subtitle', false], ['netContents', 'Net Contents', true],
    ['targetPests', 'Target Pests', true], ['directions', 'Directions for Use', true],
    ['precautionary', 'Precautionary Statements', false], ['storageDisposal', 'Storage & Disposal', false],
    ['marketingClaims', 'Marketing Claims', false], ['companyName', 'Company Name', true],
    ['streetAddress', 'Street Address', true], ['city', 'City', true],
    ['stateCode', 'State Code', true], ['zipCode', 'ZIP Code', true], ['phone', 'Telephone', true]
  ];
  for (const [k, label, req] of textChecks) {
    const val = String(s[k] ?? '').trim();
    if (req && !val) pushErr('REQUIRED_FIELD', `${label} is required under 40 CFR 152.25(f)(3).`, k);
    if (val.length > FIELD_LIMITS[k]) pushErr('FIELD_LIMIT', `${label} exceeds ${FIELD_LIMITS[k]} characters (got ${val.length}).`, k);
    const badChars = findNonWinAnsiChars(val);
    if (badChars.length) pushErr('NON_WINANSI', `${label} contains unsupported non-WinAnsi characters: ${badChars.join(' ')}`, k);
  }

  if (!VALID_USE_SITES.includes(s.useSite)) pushErr('INVALID_USE_SITE', `Invalid use site "${s.useSite}".`, 'useSite');
  if (!VALID_INERT_MODES.includes(s.inertMode)) pushErr('INVALID_INERT_MODE', `Invalid inert mode "${s.inertMode}".`, 'inertMode');
  if (!VALID_COMPANY_ROLES.includes(s.companyRole)) pushErr('INVALID_ROLE', `Invalid producer/distributor role "${s.companyRole}".`, 'companyRole');

  // 2. Active ingredients (40 CFR 152.25(f)(1) Table 1)
  const validActives = [];
  const seenActives = new Set();
  let activeTotalBp = 0;
  const activeRows = Array.isArray(s.actives) ? s.actives : [];
  if (activeRows.length === 0) pushErr('NO_ACTIVES', 'At least one 40 CFR 152.25(f)(1) Table 1 active ingredient is required.', 'actives');
  activeRows.forEach((row, i) => {
    const name = String(row?.name ?? '').trim();
    const pctRaw = String(row?.pct ?? '').trim();
    if (!name && !pctRaw) { pushErr('EMPTY_ACTIVE_ROW', `Active row #${i + 1} is blank; fill or remove it.`, 'actives'); return; }
    if (!name || !pctRaw) { pushErr('ACTIVE_XOR', `Active row #${i + 1} requires both exact Table 1 name and % w/w.`, 'actives'); return; }
    if (name.length > FIELD_LIMITS.ingredientName) pushErr('FIELD_LIMIT', `Active row #${i + 1} name exceeds ${FIELD_LIMITS.ingredientName} chars.`, 'actives');
    const bad = findNonWinAnsiChars(name);
    if (bad.length) pushErr('NON_WINANSI', `Active row #${i + 1} has non-WinAnsi chars: ${bad.join(' ')}`, 'actives');
    const lk = lookupActiveIngredient(name, rules, idx);
    if (lk.status !== 'valid') pushErr(`ACTIVE_${lk.status.toUpperCase()}`, lk.message, 'actives');
    const pct = parsePercentBp(pctRaw, { allowZero: false });
    if (!pct.ok) pushErr('ACTIVE_PCT', `Active "${name}": ${pct.message || 'Invalid percentage.'}`, 'actives');
    if (lk.status === 'valid' && pct.ok) {
      if (seenActives.has(lk.canonical)) {
        pushErr('DUPLICATE_ACTIVE', `Duplicate active ingredient "${lk.canonical}". Combine identical actives into one row.`, 'actives');
      } else {
        seenActives.add(lk.canonical);
        activeTotalBp += pct.bp;
        const specs = lk.rows.map((r) => r.specifications).filter(Boolean);
        validActives.push({ name: lk.canonical, bp: pct.bp, pctStr: pct.formatted, rows: lk.rows, specs, foodUsePart180: lk.rows[0].foodUsePart180 });
        if (specs.length) notices.push(`Table 1 specification for ${lk.canonical}: ${specs[0]}`);
        if (lk.canonical === 'Cedarwood oil') notices.push('Cedarwood oil covers 3 Table 1 CAS entries (China 85085-29-6, Texas 68990-83-0, Virginia 8000-27-9).');
      }
    }
  });

  // 3. Inert / Other ingredients (Table 2 + 40 CFR 180.950(a)-(c)) & exact 10000 bp conservation
  const inertRows = Array.isArray(s.inerts) ? s.inerts : [];
  const validInerts = [];
  const seenInerts = new Set();
  let otherTotalBp = 0;

  if (s.inertMode === 'combined') {
    const pOther = parsePercentBp(s.combinedOtherPct, { allowZero: true });
    if (!pOther.ok) pushErr('OTHER_PCT', `Combined Other Ingredients %: ${pOther.message || 'Required.'}`, 'combinedOtherPct');
    else otherTotalBp = pOther.bp;
    if (otherTotalBp === 0 && inertRows.length > 0) {
      pushErr('INERT_NONZERO_LIST', 'Combined Other Ingredients % is 0.00%, so the inert list must be empty.', 'inerts');
    }
    if (otherTotalBp > 0 && inertRows.length === 0) {
      pushErr('INERT_EMPTY_LIST', `Other Ingredients is ${formatBp(otherTotalBp)}%; list every permitted inert ingredient name (40 CFR 152.25(f)(3)(i)).`, 'inerts');
    }
    inertRows.forEach((row, i) => {
      const name = String(row?.name ?? '').trim();
      if (!name) { pushErr('EMPTY_INERT_ROW', `Inert row #${i + 1} is blank; fill or remove it.`, 'inerts'); return; }
      if (name.length > FIELD_LIMITS.ingredientName) pushErr('FIELD_LIMIT', `Inert row #${i + 1} exceeds ${FIELD_LIMITS.ingredientName} chars.`, 'inerts');
      const bad = findNonWinAnsiChars(name);
      if (bad.length) pushErr('NON_WINANSI', `Inert row #${i + 1} has non-WinAnsi chars: ${bad.join(' ')}`, 'inerts');
      const lk = lookupInertIngredient(name, rules, idx);
      if (lk.status !== 'valid') pushErr(`INERT_${lk.status.toUpperCase()}`, lk.message, 'inerts');
      else if (seenInerts.has(lk.canonical)) pushErr('DUPLICATE_INERT', `Duplicate inert ingredient "${lk.canonical}".`, 'inerts');
      else { seenInerts.add(lk.canonical); validInerts.push({ name: lk.canonical, source: lk.source, bp: null, pctStr: '' }); }
    });
  } else {
    inertRows.forEach((row, i) => {
      const name = String(row?.name ?? '').trim();
      const pctRaw = String(row?.pct ?? '').trim();
      if (!name && !pctRaw) { pushErr('EMPTY_INERT_ROW', `Inert row #${i + 1} is blank; fill or remove it.`, 'inerts'); return; }
      if (!name || !pctRaw) { pushErr('INERT_XOR', `Itemized inert row #${i + 1} requires both exact EPA inert name and % w/w.`, 'inerts'); return; }
      if (name.length > FIELD_LIMITS.ingredientName) pushErr('FIELD_LIMIT', `Inert row #${i + 1} exceeds ${FIELD_LIMITS.ingredientName} chars.`, 'inerts');
      const bad = findNonWinAnsiChars(name);
      if (bad.length) pushErr('NON_WINANSI', `Inert row #${i + 1} has non-WinAnsi chars: ${bad.join(' ')}`, 'inerts');
      const lk = lookupInertIngredient(name, rules, idx);
      if (lk.status !== 'valid') pushErr(`INERT_${lk.status.toUpperCase()}`, lk.message, 'inerts');
      const pct = parsePercentBp(pctRaw, { allowZero: false });
      if (!pct.ok) pushErr('INERT_PCT', `Inert "${name}": ${pct.message || 'Invalid percentage.'}`, 'inerts');
      if (lk.status === 'valid' && pct.ok) {
        if (seenInerts.has(lk.canonical)) pushErr('DUPLICATE_INERT', `Duplicate inert ingredient "${lk.canonical}".`, 'inerts');
        else { seenInerts.add(lk.canonical); otherTotalBp += pct.bp; validInerts.push({ name: lk.canonical, source: lk.source, bp: pct.bp, pctStr: pct.formatted }); }
      }
    });
  }

  const totalBp = activeTotalBp + otherTotalBp;
  if (totalBp !== 10000) {
    pushErr('CONSERVATION_MISMATCH', `Formula weight conservation failed: Active (${formatBp(activeTotalBp)}%) + Other (${formatBp(otherTotalBp)}%) = ${formatBp(totalBp)}% w/w (must equal exact 100.00%).`, 'conservation');
  }

  // 4. Food-Use Site 40 CFR Part 180 tolerance notice
  if (s.useSite === 'food_use') {
    for (const act of validActives) {
      if (act.foodUsePart180) {
        notices.push(`Food-use active ${act.name}: verify crop/rate limits under ${act.foodUsePart180}.`);
      } else {
        warnings.push(`Food-use warning (${act.name}): confirm an active 40 CFR Part 180 tolerance or exemption (e.g., 180.950 / 180.1071 / 180.1087 / 180.1233 / 180.1251) before applying to food or feed crops.`);
      }
    }
  }

  // 5. Four-category prohibited claims & 156.10(a)(5)(vi) name notice
  const claimHits = scanProhibitedClaims(s);
  for (const h of claimHits) {
    pushErr(h.code, `[${h.citation}] Prohibited ${h.categoryLabel} in ${h.fieldLabel}: matched "${h.matchedText}".`, h.field);
  }
  const nameWarn = checkProductNameMisbranding(s.productName, validActives);
  if (nameWarn) warnings.push(nameWarn.message);

  // 6. 40 CFR 152.25(f)(3)(iii) Producer / Distributor contact checks
  const street = String(s.streetAddress || '').trim();
  if (street && PO_BOX_RE.test(street)) {
    pushErr('PO_BOX_PROHIBITED', '40 CFR 152.25(f)(3)(iii) requires a physical street address; PO Box-only addresses are rejected.', 'streetAddress');
  }
  const stCode = String(s.stateCode || '').trim().toUpperCase();
  if (stCode && !STATE_RE.test(stCode)) pushErr('INVALID_STATE', 'State must be a 2-letter U.S. postal code (e.g., TX, CA).', 'stateCode');
  const zip = String(s.zipCode || '').trim();
  if (zip && !ZIP_RE.test(zip)) pushErr('INVALID_ZIP', 'ZIP code must be 5 digits or ZIP+4 (e.g., 78745 or 97214-2209).', 'zipCode');
  const phoneDigits = String(s.phone || '').replace(/\D/g, '');
  if (s.phone && phoneDigits.length < 10) pushErr('INVALID_PHONE', 'Telephone number must contain at least 10 digits.', 'phone');

  const qualifier = ROLE_QUALIFIERS[s.companyRole] || '';
  const producerLine = `${qualifier}${String(s.companyName || '').trim()}`;
  const addressLine = `${street}, ${String(s.city || '').trim()}, ${stCode} ${zip} | Tel: ${String(s.phone || '').trim()}`;
  const epaStatement = s.includeEpaExemptionStatement
    ? rules.epaModelExemptionText.replace('{COMPANY}', String(s.companyName || '').trim() || 'The producer')
    : '';

  return {
    status: errors.length === 0 ? 'COMPLIANT' : 'BLOCKED',
    valid: errors.length === 0,
    state: { ...s, stateCode: stCode },
    actives: validActives,
    inerts: validInerts,
    activeTotalBp, otherTotalBp, totalBp,
    activeTotalStr: formatBp(activeTotalBp),
    otherTotalStr: formatBp(otherTotalBp),
    totalStr: formatBp(totalBp),
    producerLine, addressLine, epaStatement,
    stateDisclosure: rules.stateRegistrationDisclosure,
    claimHits, errors, warnings, notices
  };
}
