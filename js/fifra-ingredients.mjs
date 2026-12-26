// 40 CFR 152.25(f)(1)-(2) & 40 CFR 180.950(a)-(c) Whitelist Lookup & Basis-Points Parser

export function normKey(s) {
  return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

// Strict integer basis points: 100.00% = 10000 bp (zero float drift)
export function parsePercentBp(raw, { allowZero = false } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return { ok: false, reason: 'missing' };
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(s)) {
    return { ok: false, reason: 'format', message: `Invalid percentage "${s}". Use a positive number with at most 2 decimal places (e.g. 2.50).` };
  }
  const [wholeStr, fracStr = ''] = s.split('.');
  const bp = Number(wholeStr) * 100 + Number(fracStr.padEnd(2, '0'));
  if (!Number.isInteger(bp) || bp > 10000) {
    return { ok: false, reason: 'range', message: `Percentage "${s}%" exceeds 100.00%.` };
  }
  if (!allowZero && bp <= 0) {
    return { ok: false, reason: 'zero', message: `Percentage "${s}%" must be greater than 0.00%.` };
  }
  return { ok: true, bp, formatted: formatBp(bp) };
}

export function formatBp(bp) {
  const n = Math.max(0, Math.round(Number(bp) || 0));
  return `${Math.floor(n / 100)}.${String(n % 100).padStart(2, '0')}`;
}

export function buildIngredientIndexes(rules) {
  const table1Map = new Map();
  for (const row of rules.table1ActiveIngredients) {
    const k = normKey(row.name);
    if (!table1Map.has(k)) table1Map.set(k, []);
    table1Map.get(k).push(row);
  }
  const table2Map = new Map();
  for (const row of rules.table2InertIngredients) {
    const k = normKey(row.name);
    if (!table2Map.has(k)) table2Map.set(k, []);
    table2Map.get(k).push(row);
  }
  const foodMap = new Map();
  for (const row of rules.cfr180950FoodInerts) {
    foodMap.set(normKey(row.name), row);
  }
  return { table1Map, table2Map, foodMap };
}

export function lookupActiveIngredient(rawName, rules, idx) {
  const trimmed = String(rawName || '').trim();
  const k = normKey(trimmed);
  if (!k) return { status: 'empty' };
  const exactRows = idx.table1Map.get(k);
  if (exactRows) {
    const canonical = exactRows[0].name;
    if (trimmed !== canonical) {
      return {
        status: 'case_mismatch',
        canonical,
        message: `Active "${trimmed}" differs in capitalization from exact 40 CFR 152.25(f)(1) Table 1 Label display name "${canonical}".`
      };
    }
    return { status: 'valid', canonical, rows: exactRows };
  }
  if (rules.prohibitedActiveTraps[k]) {
    return {
      status: 'prohibited',
      message: `Prohibited active "${trimmed}": ${rules.prohibitedActiveTraps[k]}`
    };
  }
  if (rules.activeAliases[k]) {
    const al = rules.activeAliases[k];
    return {
      status: 'alias',
      suggest: al.suggest,
      message: `Non-exact active alias "${trimmed}": ${al.note} Replace with exact Table 1 name: ${al.suggest}.`
    };
  }
  return {
    status: 'unknown',
    message: `Unlisted active ingredient "${trimmed}" is NOT on 40 CFR 152.25(f)(1) Table 1 (45 permitted entries). Product does not qualify for FIFRA 25(b) exemption.`
  };
}

export function lookupInertIngredient(rawName, rules, idx) {
  const trimmed = String(rawName || '').trim();
  const k = normKey(trimmed);
  if (!k) return { status: 'empty' };
  if (rules.prohibitedInertTraps[k]) {
    return {
      status: 'prohibited',
      message: `Prohibited inert "${trimmed}": ${rules.prohibitedInertTraps[k]}`
    };
  }
  const t2Rows = idx.table2Map.get(k);
  if (t2Rows) {
    const canonical = t2Rows[0].name;
    if (trimmed !== canonical) {
      return {
        status: 'case_mismatch',
        canonical,
        message: `Inert "${trimmed}" differs in capitalization from exact Table 2 Label display name "${canonical}".`
      };
    }
    return { status: 'valid', source: '40 CFR 152.25(f)(2) Table 2', canonical, rows: t2Rows };
  }
  const foodRow = idx.foodMap.get(k);
  if (foodRow) {
    if (trimmed !== foodRow.name) {
      return {
        status: 'case_mismatch',
        canonical: foodRow.name,
        message: `Inert "${trimmed}" differs in capitalization from "${foodRow.name}" (${foodRow.statutoryParagraph}).`
      };
    }
    return { status: 'valid', source: foodRow.statutoryParagraph, canonical: foodRow.name, row: foodRow };
  }
  if (rules.inertAliases[k]) {
    const suggest = rules.inertAliases[k];
    return {
      status: 'alias',
      suggest,
      message: `Non-exact inert alias "${trimmed}": Use exact EPA Label display name "${suggest}".`
    };
  }
  return {
    status: 'unknown',
    message: `Unlisted inert ingredient "${trimmed}" is NOT on 40 CFR 152.25(f)(2) Table 2 (288 entries) or verified 40 CFR 180.950(a)-(c) food/edible oil list.`
  };
}
