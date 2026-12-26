// Single-Label 40 CFR 152.25(f) Workbench Controller (zero-fetch, strict hard locks)
import { EPA_RULES, US_TEMPLATES, US_PRESETS } from './data-bundle.mjs';
import { computeFifraCompliance } from './fifra-engine.mjs';
import { layoutForTemplate } from './label-layout.mjs';
import { renderLayoutToSvg } from './label-svg-renderer.mjs';
import { generateLetterProofPdf, generateThermal4x6Pdf } from './pdf-generator.mjs';
import {
  downloadSvgFile, downloadPng300Dpi, downloadPdfBytes,
  downloadJsonFile, parseImportedFifraJson, sanitizeFilename
} from './export-utils.mjs';
import { $, populateIngredientDatalists, writeFormFromState, readStateFromForm, renderActiveRows, renderInertRows } from './app-main-form.mjs';

let state = structuredClone(US_PRESETS.presets[0].state);
let lastComputed = null;
let lastLayout = null;
let lastSvg = null;

function getTemplateById(id) {
  return US_TEMPLATES.templates.find((t) => t.id === id) || US_TEMPLATES.templates[2];
}

function setExportStatus(msg, tone = 'info') {
  const el = $('exportStatus');
  if (!el) return;
  el.textContent = msg;
  el.className = 'status-line mt-8' + (tone === 'danger' ? ' danger-banner' : tone === 'warn' ? ' warn-banner' : '');
}

function renderTemplateChips(computed) {
  const wrap = $('templateChips');
  wrap.innerHTML = '';
  for (const tpl of US_TEMPLATES.templates) {
    const probe = computed.valid ? layoutForTemplate(computed, tpl, []) : { fits: false };
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.templateId = tpl.id;
    let cls = 'chip';
    if (state.templateId === tpl.id) cls += ' active';
    if (computed.valid) cls += probe.fits ? ' chip-fit' : ' chip-overflow';
    btn.className = cls;
    const tag = !computed.valid ? '' : probe.fits ? (probe.mode === 'two-panel' ? ' · 2-Panel' : ' · Fit') : ' · Overflow';
    btn.textContent = `${tpl.shortName}${tag}`;
    btn.addEventListener('click', () => {
      state.templateId = tpl.id;
      setExportStatus('Template updated. Ready for inspection.', 'info');
      recompute();
    });
    wrap.appendChild(btn);
  }
}

function renderDiagnostics(computed, layout) {
  const badge = $('statusBadge');
  const ul = $('auditList');
  ul.innerHTML = '';

  const conservationEl = $('conservationBadge');
  conservationEl.textContent = `Active ${computed.activeTotalStr}% + Other ${computed.otherTotalStr}% = ${computed.totalStr}% w/w`;
  conservationEl.className = computed.totalBp === 10000 ? 'badge ok' : 'badge danger';

  const canExport = computed.valid && layout.fits;
  if (!computed.valid) {
    badge.textContent = `BLOCKED · ${computed.errors.length} Compliance Error(s)`;
    badge.className = 'badge danger';
  } else if (!layout.fits) {
    badge.textContent = `OVERFLOW BLOCKED · +${layout.overflowPt}pt at >=6.0pt Floor`;
    badge.className = 'badge danger';
  } else {
    badge.textContent = `COMPLIANT · ${layout.mode === 'two-panel' ? '2-Panel 4x6 Split' : 'Single Panel'} · Min ${layout.minFontPt.toFixed(1)}pt`;
    badge.className = 'badge ok';
  }

  for (const e of computed.errors) {
    const li = document.createElement('li');
    li.className = 'alert-danger';
    li.textContent = `[BLOCKED] ${e.message}`;
    ul.appendChild(li);
  }
  if (computed.valid && !layout.fits) {
    const rec = layout.recommendedTemplates.map((r) => r.name).join(', ') || '4"x6" Thermal';
    const li = document.createElement('li');
    li.className = 'alert-danger';
    li.textContent = `[OVERFLOW HARD LOCK] Content overflows ${layout.templateName} by ${layout.overflowPt} pt at the statutory >=6.0 pt font floor. Switch to a larger template (${rec}) — micro-fonts and ellipsis truncation are disabled.`;
    ul.appendChild(li);
  }
  for (const w of computed.warnings) {
    const li = document.createElement('li');
    li.className = 'alert-warn';
    li.textContent = `[WARNING] ${w}`;
    ul.appendChild(li);
  }
  for (const n of computed.notices) {
    const li = document.createElement('li');
    li.className = 'alert-info';
    li.textContent = `[INFO] ${n}`;
    ul.appendChild(li);
  }
  if (canExport && computed.warnings.length === 0 && computed.notices.length === 0) {
    const li = document.createElement('li');
    li.className = 'alert-info';
    li.textContent = 'All 40 CFR 152.25(f) whitelist, 100.00% w/w conservation, prohibited-claim, contact, and >=6.0 pt font-floor checks passed.';
    ul.appendChild(li);
  }
}

function recompute() {
  state = readStateFromForm(state);
  const computed = computeFifraCompliance(state, EPA_RULES);
  const tpl = getTemplateById(state.templateId);
  const layout = computed.valid
    ? layoutForTemplate(computed, tpl, US_TEMPLATES.templates)
    : { fits: false, mode: 'blocked', overflowPt: 0, minFontPt: 0, panels: [], recommendedTemplates: [] };

  lastComputed = computed;
  lastLayout = layout;
  renderTemplateChips(computed);
  renderDiagnostics(computed, layout);

  const stage = $('svgStage');
  const exportIds = ['btnExportSvg', 'btnExportPng', 'btnExportLetterPdf', 'btnExportThermalPdf', 'btnExportJson'];
  if (computed.valid && layout.fits) {
    const rendered = renderLayoutToSvg(layout);
    lastSvg = rendered;
    stage.innerHTML = rendered.svg;
    for (const id of exportIds) $(id).disabled = false;
  } else {
    lastSvg = null;
    const reason = !computed.valid
      ? `${computed.errors.length} 40 CFR 152.25(f) compliance error(s) detected. Stale preview cleared and all exports hard-locked.`
      : `Template ${tpl.shortName} overflows by ${layout.overflowPt} pt at the >=6.0 pt statutory font floor. Select a larger template to unlock exports.`;
    stage.innerHTML = `<div class="blocked-stage"><strong>EXPORT HARD-LOCKED</strong><p>${reason}</p></div>`;
    for (const id of exportIds) $(id).disabled = true;
  }
}

function initPresets() {
  const wrap = $('presetChips');
  wrap.innerHTML = '';
  US_PRESETS.presets.forEach((p, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip' + (idx === 0 ? ' active' : '');
    btn.dataset.presetId = p.id;
    btn.textContent = p.label;
    btn.addEventListener('click', () => {
      wrap.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      state = structuredClone(p.state);
      writeFormFromState(state, recompute);
      setExportStatus(`Loaded preset: ${p.label}`, 'info');
      recompute();
    });
    wrap.appendChild(btn);
  });
}

function bindEvents() {
  const inputIds = [
    'fProductName', 'fSubtitle', 'fNetContents', 'fUseSite', 'fCombinedOtherPct',
    'fTargetPests', 'fDirections', 'fPrecautionary', 'fStorageDisposal', 'fMarketingClaims',
    'fCompanyRole', 'fCompanyName', 'fStreetAddress', 'fCity', 'fStateCode', 'fZipCode', 'fPhone',
    'fIncludeEpaStatement'
  ];
  for (const id of inputIds) {
    $(id).addEventListener('input', recompute);
    $(id).addEventListener('change', recompute);
  }
  $('fInertMode').addEventListener('change', () => {
    state.inertMode = $('fInertMode').value;
    $('combinedOtherWrap').style.display = state.inertMode === 'combined' ? 'flex' : 'none';
    renderInertRows(state.inerts, state.inertMode, recompute);
    recompute();
  });
  $('btnAddActive').addEventListener('click', () => {
    state.actives.push({ name: '', pct: '' });
    renderActiveRows(state.actives, recompute);
    recompute();
  });
  $('btnAddInert').addEventListener('click', () => {
    state.inerts.push({ name: '', pct: '' });
    renderInertRows(state.inerts, state.inertMode, recompute);
    recompute();
  });

  $('btnExportSvg').addEventListener('click', () => {
    if (!lastComputed?.valid || !lastLayout?.fits || !lastSvg) return;
    const fn = `${sanitizeFilename(state.productName)}-${state.templateId}.svg`;
    downloadSvgFile(lastSvg.svg, fn);
    setExportStatus(`Downloaded vector SVG: ${fn}`, 'info');
  });
  $('btnExportPng').addEventListener('click', async () => {
    if (!lastComputed?.valid || !lastLayout?.fits || !lastSvg) return;
    const fn = `${sanitizeFilename(state.productName)}-${state.templateId}-300dpi.png`;
    await downloadPng300Dpi(lastSvg.svg, lastSvg.widthPt, lastSvg.heightPt, fn);
    setExportStatus(`Downloaded 300 DPI PNG: ${fn}`, 'info');
  });
  $('btnExportLetterPdf').addEventListener('click', () => {
    if (!lastComputed?.valid || !lastLayout?.fits) return;
    const bytes = generateLetterProofPdf(lastComputed, lastLayout, US_TEMPLATES);
    const fn = `${sanitizeFilename(state.productName)}-letter-proof.pdf`;
    downloadPdfBytes(bytes, fn);
    setExportStatus(`Downloaded US Letter 1:1 Print Proof PDF: ${fn} (${bytes.length} B)`, 'info');
  });
  $('btnExportThermalPdf').addEventListener('click', () => {
    if (!lastComputed?.valid) return;
    const thermalTpl = getTemplateById('thermal-4x6');
    const thermalLayout = layoutForTemplate(lastComputed, thermalTpl, US_TEMPLATES.templates);
    if (!thermalLayout.fits) {
      setExportStatus('Content overflows even 2-panel 4x6 thermal split at >=6.0pt floor.', 'danger');
      return;
    }
    const bytes = generateThermal4x6Pdf(lastComputed, thermalLayout, US_TEMPLATES);
    const fn = `${sanitizeFilename(state.productName)}-thermal-4x6.pdf`;
    downloadPdfBytes(bytes, fn);
    setExportStatus(`Downloaded 4"x6" Thermal PDF (${thermalLayout.panels.length} page(s)): ${fn}`, 'info');
  });
  $('btnExportJson').addEventListener('click', () => {
    if (!lastComputed?.valid) return;
    const fn = `${sanitizeFilename(state.productName)}-fifra25b.json`;
    downloadJsonFile({ format: 'fifra25b-local-v1', exportedAt: new Date().toISOString(), state }, fn);
    setExportStatus(`Downloaded JSON backup: ${fn}`, 'info');
  });
  $('jsonImportInput').addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = parseImportedFifraJson(txt, US_TEMPLATES);
      state = parsed.state;
      writeFormFromState(state, recompute);
      setExportStatus(`Imported JSON backup (${parsed.state.productName}).`, 'info');
      recompute();
    } catch (err) {
      setExportStatus(err.message, 'danger');
    }
  });
}

populateIngredientDatalists(EPA_RULES);
initPresets();
writeFormFromState(state, recompute);
bindEvents();
recompute();
