// Pure client-side export & strict whitelist JSON import helpers (zero network calls, zero silent truncation)
import {
  createBlankState,
  FIELD_LIMITS,
  VALID_USE_SITES,
  VALID_INERT_MODES,
  VALID_COMPANY_ROLES
} from './fifra-engine.mjs';

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadSvgFile(svgString, filename) {
  triggerBlobDownload(new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }), filename);
}
export function downloadPdfBytes(pdfBytes, filename) {
  triggerBlobDownload(new Blob([pdfBytes], { type: 'application/pdf' }), filename);
}
export function downloadCsvText(csvString, filename) {
  triggerBlobDownload(new Blob([csvString], { type: 'text/csv;charset=utf-8' }), filename);
}
export function downloadJsonFile(dataObj, filename) {
  triggerBlobDownload(new Blob([JSON.stringify(dataObj, null, 2) + '\n'], { type: 'application/json;charset=utf-8' }), filename);
}

export function downloadPng300Dpi(svgString, widthPt, heightPt, filename) {
  return new Promise((resolve, reject) => {
    const pxPerPt = 300 / 72;
    const targetW = Math.max(480, Math.round(widthPt * pxPerPt));
    const targetH = Math.max(300, Math.round(heightPt * pxPerPt));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error('PNG_ENCODE_FAILED'));
        triggerBlobDownload(blob, filename);
        resolve({ width: targetW, height: targetH, dpi: 300 });
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('SVG_IMAGE_DECODE_FAILED'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);
  });
}

export function sanitizeFilename(name, fallback = 'fifra25b-label') {
  const cleaned = String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const parts = cleaned.split('-').filter(Boolean);
  let out = '';
  for (const p of parts) {
    if (out.length + p.length + 1 > 44) break;
    out = out ? `${out}-${p}` : p;
  }
  return out || fallback;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function checkStr(val, fieldName, maxLen) {
  if (val !== undefined && typeof val !== 'string') {
    throw new Error(`Import rejected: ${fieldName} must be a string.`);
  }
  const s = (val || '').trim();
  if (s.length > maxLen) {
    throw new Error(`Import rejected: ${fieldName} exceeds maximum ${maxLen} characters (got ${s.length}).`);
  }
  return s;
}

export function parseImportedFifraJson(text, templatesDict) {
  if (typeof text !== 'string' || text.length > 200000) {
    throw new Error('File exceeds 200 KB limit or is invalid. Current label preserved.');
  }
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error('Malformed JSON syntax. Current label preserved.'); }
  if (!isPlainObject(obj) || obj.format !== 'fifra25b-local-v1' || !isPlainObject(obj.state)) {
    throw new Error('Unrecognized file format. Import a JSON backup exported by FIFRA25b Local.');
  }

  const s = obj.state;
  const blank = createBlankState();
  const validTemplates = new Set(templatesDict.templates.map((t) => t.id));

  const useSite = s.useSite === undefined ? 'non_food' : s.useSite;
  if (!VALID_USE_SITES.includes(useSite)) throw new Error('Import rejected: invalid useSite.');
  const inertMode = s.inertMode === undefined ? 'combined' : s.inertMode;
  if (!VALID_INERT_MODES.includes(inertMode)) throw new Error('Import rejected: invalid inertMode.');
  const companyRole = s.companyRole === undefined ? 'producer' : s.companyRole;
  if (!VALID_COMPANY_ROLES.includes(companyRole)) throw new Error('Import rejected: invalid companyRole.');
  const templateId = s.templateId === undefined ? 'letter-4up' : s.templateId;
  if (!validTemplates.has(templateId)) throw new Error('Import rejected: invalid US templateId.');

  if (!Array.isArray(s.actives) || s.actives.length > 20) throw new Error('Import rejected: actives must be an array (max 20).');
  if (!Array.isArray(s.inerts) || s.inerts.length > 40) throw new Error('Import rejected: inerts must be an array (max 40).');

  const actives = s.actives.map((r, idx) => {
    if (!isPlainObject(r)) throw new Error(`Import rejected: actives[${idx}] invalid.`);
    return {
      name: checkStr(r.name, `actives[${idx}].name`, FIELD_LIMITS.ingredientName),
      pct: String(r.pct ?? '').trim()
    };
  });
  const inerts = s.inerts.map((r, idx) => {
    if (!isPlainObject(r)) throw new Error(`Import rejected: inerts[${idx}] invalid.`);
    return {
      name: checkStr(r.name, `inerts[${idx}].name`, FIELD_LIMITS.ingredientName),
      pct: String(r.pct ?? '').trim()
    };
  });

  return {
    format: obj.format,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    state: {
      ...blank,
      productName: checkStr(s.productName, 'productName', FIELD_LIMITS.productName),
      subtitle: checkStr(s.subtitle, 'subtitle', FIELD_LIMITS.subtitle),
      netContents: checkStr(s.netContents, 'netContents', FIELD_LIMITS.netContents),
      useSite, templateId, inertMode,
      combinedOtherPct: String(s.combinedOtherPct ?? '').trim(),
      includeEpaExemptionStatement: s.includeEpaExemptionStatement !== false,
      actives, inerts,
      targetPests: checkStr(s.targetPests, 'targetPests', FIELD_LIMITS.targetPests),
      directions: checkStr(s.directions, 'directions', FIELD_LIMITS.directions),
      precautionary: checkStr(s.precautionary, 'precautionary', FIELD_LIMITS.precautionary),
      storageDisposal: checkStr(s.storageDisposal, 'storageDisposal', FIELD_LIMITS.storageDisposal),
      marketingClaims: checkStr(s.marketingClaims, 'marketingClaims', FIELD_LIMITS.marketingClaims),
      companyRole,
      companyName: checkStr(s.companyName, 'companyName', FIELD_LIMITS.companyName),
      streetAddress: checkStr(s.streetAddress, 'streetAddress', FIELD_LIMITS.streetAddress),
      city: checkStr(s.city, 'city', FIELD_LIMITS.city),
      stateCode: checkStr(s.stateCode, 'stateCode', FIELD_LIMITS.stateCode),
      zipCode: checkStr(s.zipCode, 'zipCode', FIELD_LIMITS.zipCode),
      phone: checkStr(s.phone, 'phone', FIELD_LIMITS.phone)
    }
  };
}
