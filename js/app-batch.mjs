// Batch CSV Studio Controller (<=100 rows free offline, #1405 P1-1 & P1-2 hardened)
import { EPA_RULES, US_TEMPLATES, CSV_SAMPLES } from './data-bundle.mjs';
import { parseBatchCsvRows, applySharedHeaderToBatch } from './csv-batch.mjs';
import { generateBatchPdf } from './pdf-generator.mjs';
import { renderLayoutToSvg } from './label-svg-renderer.mjs';
import { downloadPdfBytes, downloadCsvText } from './export-utils.mjs';

const $ = (id) => document.getElementById(id);

let parsedItems = [];
let selectedTemplateId = 'letter-4up';

function getTemplate() {
  return US_TEMPLATES.templates.find((t) => t.id === selectedTemplateId) || US_TEMPLATES.templates[2];
}

function readSharedHeader() {
  return {
    companyRole: $('bCompanyRole').value,
    companyName: $('bCompanyName').value,
    streetAddress: $('bStreetAddress').value,
    city: $('bCity').value,
    stateCode: $('bStateCode').value,
    zipCode: $('bZipCode').value,
    phone: $('bPhone').value,
    includeEpaExemptionStatement: $('bIncludeEpa').checked
  };
}

function setBatchMessage(msg, tone = 'info') {
  const el = $('batchStatus');
  el.textContent = msg;
  el.className = 'status-line mt-8' + (tone === 'danger' ? ' danger-banner' : tone === 'warn' ? ' warn-banner' : '');
}

function clearPreviewAndDownloadNotice() {
  $('batchPreviewStage').innerHTML = '<div class="muted-txt">Click "Preview" on any ready row to inspect exact 1:1 vector layout.</div>';
  $('batchDownloadHint').textContent = '';
}

function renderTemplateButtons() {
  const wrap = $('batchTemplateChips');
  wrap.innerHTML = '';
  for (const tpl of US_TEMPLATES.templates) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.templateId = tpl.id;
    btn.className = 'chip' + (tpl.id === selectedTemplateId ? ' active' : '');
    btn.textContent = tpl.name;
    btn.addEventListener('click', () => {
      selectedTemplateId = tpl.id;
      clearPreviewAndDownloadNotice();
      renderTemplateButtons();
      if (parsedItems.length) {
        parsedItems = applySharedHeaderToBatch(parsedItems, readSharedHeader(), getTemplate(), EPA_RULES, US_TEMPLATES.templates);
        renderResultsTable();
      }
    });
    wrap.appendChild(btn);
  }
}

function renderResultsTable() {
  const tbody = $('batchTbody');
  tbody.innerHTML = '';
  const tpl = getTemplate();
  let readyCount = 0;
  let blockedCount = 0;
  let overflowCount = 0;

  for (const item of parsedItems) {
    const tr = document.createElement('tr');
    const c = item.computed;
    const l = item.layout;
    let statusBadge = '';
    let detailTxt = '';
    if (!c.valid) {
      blockedCount += 1;
      statusBadge = '<span class="badge danger">BLOCKED</span>';
      detailTxt = c.errors.map((e) => e.message).join(' | ');
    } else if (!l.fits) {
      overflowCount += 1;
      const rec = l.recommendedTemplates.map((r) => r.name).join(', ') || '4"x6" Thermal';
      statusBadge = '<span class="badge danger">OVERFLOW</span>';
      detailTxt = `Overflows ${tpl.shortName} by ${l.overflowPt}pt at >=6.0pt floor. Switch to: ${rec}.`;
    } else {
      readyCount += 1;
      statusBadge = `<span class="badge ok">READY (${l.minFontPt.toFixed(1)}pt)</span>`;
      detailTxt = `Active ${c.activeTotalStr}% + Other ${c.otherTotalStr}% = 100.00% · ${l.mode === 'two-panel' ? '2-Panel 4x6' : '1-Panel'}`;
    }

    const tdRow = document.createElement('td'); tdRow.className = 'nowrap'; tdRow.textContent = String(item.rowNum);
    const tdName = document.createElement('td'); tdName.textContent = item.baseState.productName || '(blank)';
    const tdSum = document.createElement('td'); tdSum.className = 'nowrap'; tdSum.textContent = `${c.totalStr}%`;
    const tdSt = document.createElement('td'); tdSt.className = 'nowrap'; tdSt.innerHTML = statusBadge;
    const tdDet = document.createElement('td'); tdDet.textContent = detailTxt;
    const tdAct = document.createElement('td'); tdAct.className = 'nowrap';
    if (item.ready) {
      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className = 'btn btn-sm';
      pBtn.textContent = 'Preview';
      pBtn.addEventListener('click', () => {
        const { svg } = renderLayoutToSvg(l);
        $('batchPreviewStage').innerHTML = svg;
      });
      tdAct.appendChild(pBtn);
    } else {
      tdAct.textContent = 'Locked';
    }
    tr.append(tdRow, tdName, tdSum, tdSt, tdDet, tdAct);
    tbody.appendChild(tr);
  }

  const allReady = parsedItems.length > 0 && blockedCount === 0 && overflowCount === 0;
  $('btnExportBatchPdf').disabled = !allReady;
  if (!parsedItems.length) {
    setBatchMessage('Paste or load a CSV pack, then click Parse & Audit CSV.', 'info');
  } else if (allReady) {
    setBatchMessage(`All ${readyCount}/${parsedItems.length} rows READY for ${tpl.name}. Vector PDF export unlocked.`, 'info');
  } else {
    setBatchMessage(`Export LOCKED: ${readyCount} ready, ${blockedCount} compliance BLOCKED, ${overflowCount} template OVERFLOW. Fix blocked rows or switch to a larger template.`, 'danger');
  }
}

function handleParse() {
  clearPreviewAndDownloadNotice();
  const res = parseBatchCsvRows($('csvInput').value, readSharedHeader(), getTemplate(), EPA_RULES, US_TEMPLATES.templates);
  if (!res.ok) {
    parsedItems = [];
    $('batchTbody').innerHTML = '';
    $('btnExportBatchPdf').disabled = true;
    setBatchMessage(res.fatalError, 'danger');
    return;
  }
  parsedItems = res.items;
  renderResultsTable();
}

// #1405 P1-1: Editing shared producer header updates existing queue in place without clearing rows or losing csvRowErrors
function handleSharedHeaderChange() {
  clearPreviewAndDownloadNotice();
  if (!parsedItems.length) return;
  parsedItems = applySharedHeaderToBatch(parsedItems, readSharedHeader(), getTemplate(), EPA_RULES, US_TEMPLATES.templates);
  renderResultsTable();
}

function initSamples() {
  const wrap = $('samplePackChips');
  wrap.innerHTML = '';
  CSV_SAMPLES.samples.forEach((pack, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.packId = pack.id;
    btn.className = 'chip' + (idx === 0 ? ' active' : '');
    btn.textContent = pack.name;
    btn.addEventListener('click', () => {
      wrap.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      $('csvInput').value = pack.csv;
      selectedTemplateId = pack.recommendedTemplate || 'letter-4up';
      $('bIncludeEpa').checked = pack.includeEpaExemptionStatement !== false;
      renderTemplateButtons();
      handleParse();
    });
    wrap.appendChild(btn);
  });
  $('csvInput').value = CSV_SAMPLES.samples[0].csv;
}

$('btnParseCsv').addEventListener('click', handleParse);
$('csvInput').addEventListener('input', () => {
  clearPreviewAndDownloadNotice();
  $('btnExportBatchPdf').disabled = true;
  setBatchMessage('CSV text edited. Click "Parse & Audit CSV" to revalidate before exporting.', 'warn');
});
$('csvFileUpload').addEventListener('change', async (ev) => {
  const f = ev.target.files?.[0];
  ev.target.value = '';
  if (!f) return;
  $('csvInput').value = await f.text();
  handleParse();
});
$('btnDownloadCsvTemplate').addEventListener('click', () => {
  downloadCsvText(CSV_SAMPLES.samples[0].csv + '\n', 'fifra25b-sample-template.csv');
});
$('btnExportBatchPdf').addEventListener('click', () => {
  if (!parsedItems.length || parsedItems.some((it) => !it.ready)) return;
  const tpl = getTemplate();
  const bytes = generateBatchPdf(parsedItems, tpl);
  const fn = `fifra25b-batch-${tpl.id}-${parsedItems.length}skus.pdf`;
  downloadPdfBytes(bytes, fn);
  $('batchDownloadHint').textContent = `Exported ${fn} (${bytes.length} B, ${parsedItems.length} SKU(s) on ${tpl.name}).`;
});

for (const id of ['bCompanyRole', 'bCompanyName', 'bStreetAddress', 'bCity', 'bStateCode', 'bZipCode', 'bPhone', 'bIncludeEpa']) {
  $(id).addEventListener('input', handleSharedHeaderChange);
  $(id).addEventListener('change', handleSharedHeaderChange);
}

renderTemplateButtons();
initSamples();
handleParse();
