// RFC 4180 Offline CSV Batch Parser (<=100 rows) + Persistent Shared-Header Merger (#1405 P1-1)
import { computeFifraCompliance, createBlankState } from './fifra-engine.mjs';
import { layoutForTemplate } from './label-layout.mjs';

export const MAX_CSV_ROWS = 100;

export function parseCsvMatrix(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  const s = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"' && s[i + 1] === '"') { cur += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cur); cur = '';
    } else if (ch === '\n') {
      row.push(cur); rows.push(row); row = []; cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function parseSemicolonIngredients(rawStr, requirePct) {
  const items = [];
  const rowErrors = [];
  const trimmed = String(rawStr || '').trim();
  if (!trimmed) return { items, rowErrors };
  const parts = trimmed.split(';').map((x) => x.trim()).filter(Boolean);
  for (const part of parts) {
    const colonIdx = part.lastIndexOf(':');
    if (colonIdx >= 0) {
      const name = part.slice(0, colonIdx).trim();
      const pct = part.slice(colonIdx + 1).trim();
      if (!name || !pct) rowErrors.push(`Malformed ingredient entry "${part}": both name and % required around ":".`);
      items.push({ name, pct });
    } else if (requirePct) {
      rowErrors.push(`Active entry "${part}" missing ":percentage" (use format "Peppermint oil:2.50").`);
      items.push({ name: part, pct: '' });
    } else {
      items.push({ name: part, pct: '' });
    }
  }
  return { items, rowErrors };
}

export function parseBatchCsvRows(csvText, sharedHeader, template, rules, allTemplates) {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return { ok: false, fatalError: 'CSV must include a header row and at least 1 product row.', items: [] };
  }
  const headers = matrix[0].map((h) => h.trim().toLowerCase());
  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_CSV_ROWS) {
    return { ok: false, fatalError: `CSV contains ${dataRows.length} rows, exceeding the ${MAX_CSV_ROWS}-row offline batch limit. Split the file into <=${MAX_CSV_ROWS} rows.`, items: [] };
  }

  const requiredCols = ['product_name', 'net_contents', 'actives', 'target_pests', 'directions'];
  const missingCols = requiredCols.filter((c) => !headers.includes(c));
  if (missingCols.length) {
    return { ok: false, fatalError: `Missing required CSV column(s): ${missingCols.join(', ')}`, items: [] };
  }

  const idxOf = (col) => headers.indexOf(col);
  const cell = (r, col) => {
    const i = idxOf(col);
    return i >= 0 && i < r.length ? String(r[i] ?? '').trim() : '';
  };

  const items = dataRows.map((r, i) => {
    const rowNum = i + 2;
    const csvRowErrors = [];
    if (r.length !== headers.length) {
      csvRowErrors.push(`Row ${rowNum} has ${r.length} columns (expected ${headers.length}). Check commas or quotes.`);
    }
    const actParsed = parseSemicolonIngredients(cell(r, 'actives'), true);
    csvRowErrors.push(...actParsed.rowErrors);

    const rawInerts = cell(r, 'inerts');
    const rawOtherPct = cell(r, 'other_pct');
    const inertParsed = parseSemicolonIngredients(rawInerts, false);
    csvRowErrors.push(...inertParsed.rowErrors);

    const hasAnyInertPct = inertParsed.items.some((x) => x.pct !== '');
    const allHaveInertPct = inertParsed.items.length > 0 && inertParsed.items.every((x) => x.pct !== '');
    let inertMode = 'combined';
    if (hasAnyInertPct) {
      inertMode = 'itemized';
      if (!allHaveInertPct) {
        csvRowErrors.push(`Row ${rowNum}: mixed itemized & un-percentaged inerts. Either give every inert ":pct" or use combined other_pct.`);
      }
      if (rawOtherPct) {
        csvRowErrors.push(`Row ${rowNum}: do not supply both itemized inert ":pct" values and a separate other_pct column.`);
      }
    }

    const useSiteRaw = cell(r, 'use_site') || 'non_food';
    const baseState = {
      ...createBlankState(),
      productName: cell(r, 'product_name'),
      subtitle: cell(r, 'subtitle'),
      netContents: cell(r, 'net_contents'),
      useSite: useSiteRaw,
      templateId: template.id,
      inertMode,
      combinedOtherPct: rawOtherPct || (inertMode === 'combined' && inertParsed.items.length === 0 ? '0.00' : ''),
      includeEpaExemptionStatement: Boolean(sharedHeader.includeEpaExemptionStatement),
      actives: actParsed.items,
      inerts: inertParsed.items,
      targetPests: cell(r, 'target_pests'),
      directions: cell(r, 'directions'),
      precautionary: cell(r, 'precautionary'),
      storageDisposal: cell(r, 'storage_disposal'),
      marketingClaims: cell(r, 'marketing_claims'),
      // Preserve row-specific overrides if CSV supplied them, else sharedHeader
      rowOverrides: {
        companyRole: cell(r, 'company_role'),
        companyName: cell(r, 'company_name'),
        streetAddress: cell(r, 'street_address'),
        city: cell(r, 'city'),
        stateCode: cell(r, 'state_code'),
        zipCode: cell(r, 'zip_code'),
        phone: cell(r, 'phone')
      },
      csvRowErrors
    };
    return evaluateBatchItem(rowNum, baseState, sharedHeader, template, rules, allTemplates);
  });

  return { ok: true, fatalError: '', items };
}

function evaluateBatchItem(rowNum, baseState, sharedHeader, template, rules, allTemplates) {
  const ov = baseState.rowOverrides || {};
  const mergedState = {
    ...baseState,
    templateId: template.id,
    includeEpaExemptionStatement: Boolean(sharedHeader.includeEpaExemptionStatement),
    companyRole: ov.companyRole || sharedHeader.companyRole || 'producer',
    companyName: ov.companyName || sharedHeader.companyName || '',
    streetAddress: ov.streetAddress || sharedHeader.streetAddress || '',
    city: ov.city || sharedHeader.city || '',
    stateCode: ov.stateCode || sharedHeader.stateCode || '',
    zipCode: ov.zipCode || sharedHeader.zipCode || '',
    phone: ov.phone || sharedHeader.phone || '',
    // Persistent merge of original CSV structural errors (#1405 P1-1)
    csvRowErrors: [...(baseState.csvRowErrors || [])]
  };
  const computed = computeFifraCompliance(mergedState, rules);
  const layout = computed.valid ? layoutForTemplate(computed, template, allTemplates) : { fits: false, mode: 'blocked', overflowPt: 0, panels: [], recommendedTemplates: [] };
  const ready = computed.valid && layout.fits;
  return { rowNum, baseState, computed, layout, ready };
}

// #1405 P1-1: Re-evaluate existing parsed queue in place when shared header or template changes
export function applySharedHeaderToBatch(existingItems, sharedHeader, template, rules, allTemplates) {
  return existingItems.map((it) =>
    evaluateBatchItem(it.rowNum, it.baseState, sharedHeader, template, rules, allTemplates)
  );
}
