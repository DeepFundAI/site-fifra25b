// Zero-dependency ISO 32000-1 Vector PDF 1.4 Generator for US Letter Proof, 4x6 Thermal & Batch Sheets
import { drawTextPdf, drawLinePdf, drawRectPdf, assemblePdfDocument } from './pdf-primitives.mjs';
import { wrapText } from './text-metrics.mjs';

function paintPanelOps(ops, panel, ox, oy, pageH, drawBorder = true) {
  if (drawBorder) {
    drawRectPdf(ops, ox, oy, panel.widthPt, panel.heightPt, { fill: '#ffffff', stroke: '#0f172a', strokeWidth: 0.9 }, pageH);
  }
  for (const it of panel.items) {
    if (it.type === 'rect') {
      drawRectPdf(ops, ox + it.x, oy + it.y, it.w, it.h, { fill: it.fill, stroke: it.stroke, strokeWidth: it.strokeWidth || 0.8 }, pageH);
    } else if (it.type === 'line') {
      drawLinePdf(ops, ox + it.x1, oy + it.y1, ox + it.x2, oy + it.y2, it.width, it.color, pageH);
    } else if (it.type === 'text') {
      drawTextPdf(ops, ox + it.x, oy + it.y, it.text, it.fs, it.bold, it.color, pageH, it.align, it.italic);
    }
  }
}

function drawDualPhysicalRuler(ops, x, y, pageH) {
  const inchPt = 72;
  const totalInPt = 6 * inchPt; // 432 pt = exact 6.00 in
  drawTextPdf(ops, x, y + 6, '1:1 PHYSICAL CALIBRATION RULER — Print at 100% / Actual Size (Do NOT Fit-to-Page)', 7.0, true, '#0f172a', pageH);
  const ry = y + 14;
  drawLinePdf(ops, x, ry, x + totalInPt, ry, 0.9, '#0f172a', pageH);
  for (let q = 0; q <= 24; q += 1) {
    const tx = x + q * 18;
    const isWhole = q % 4 === 0;
    const isHalf = q % 2 === 0;
    const tickH = isWhole ? 9 : isHalf ? 6 : 3.5;
    drawLinePdf(ops, tx, ry, tx, ry + tickH, isWhole ? 0.9 : 0.5, '#0f172a', pageH);
    if (isWhole) {
      drawTextPdf(ops, tx, ry + 16, `${q / 4} in`, 6.5, true, '#0f172a', pageH, q === 0 ? 'left' : q === 24 ? 'right' : 'center');
    }
  }
  // Metric 0-150 mm ruler immediately below (150 mm = 425.197 pt)
  const mmPt = 72 / 25.4;
  const my = ry + 22;
  drawLinePdf(ops, x, my, x + 150 * mmPt, my, 0.8, '#14532d', pageH);
  for (let m = 0; m <= 150; m += 5) {
    const tx = x + m * mmPt;
    const isMajor = m % 25 === 0;
    const isTen = m % 10 === 0;
    const tickH = isMajor ? 7.5 : isTen ? 5 : 3;
    drawLinePdf(ops, tx, my, tx, my + tickH, isMajor ? 0.8 : 0.45, '#14532d', pageH);
    if (isMajor) {
      drawTextPdf(ops, tx, my + 14, `${m}mm`, 6.2, false, '#14532d', pageH, m === 0 ? 'left' : m === 150 ? 'right' : 'center');
    }
  }
  return my + 22;
}

export function generateLetterProofPdf(computed, layout, templatesDict) {
  if (!computed.valid) throw new Error('Cannot export PDF while compliance status is BLOCKED.');
  if (!layout.fits) throw new Error('Cannot export PDF: label overflows selected template at statutory >=6.0pt floor.');

  const pageW = templatesDict.usLetterProof.pageWidthPt; // 612
  const pageH = templatesDict.usLetterProof.pageHeightPt; // 792
  const ops = [];

  // Pure white sheet background
  drawRectPdf(ops, 0, 0, pageW, pageH, { fill: '#ffffff' }, pageH);

  // Header bar
  drawRectPdf(ops, 28, 22, pageW - 56, 30, { fill: '#14532d' }, pageH);
  drawTextPdf(ops, 36, 36, 'FIFRA25b Local v1.0.0 — 40 CFR 152.25(f) Vector Print Proof', 10.0, true, '#ffffff', pageH);
  const modeLabel = layout.mode === 'two-panel' ? 'Auto Front/Back Split' : layout.mode === 'single-2col' ? '2-Column Panel' : 'Single Panel';
  drawTextPdf(ops, 36, 46, `Template: ${layout.templateName} (${modeLabel}) · Min Font: ${layout.minFontPt.toFixed(2)} pt · Conservation: ${computed.totalStr}% w/w`, 7.0, false, '#dcfce7', pageH);

  // 1:1 Physical Ruler (0-6 in + 0-150 mm)
  const afterRulerY = drawDualPhysicalRuler(ops, 28, 60, pageH);

  // 1:1 Actual-Size Label Panels
  const panels = layout.panels;
  const labelTopY = afterRulerY + 8;
  if (panels.length === 1) {
    const p = panels[0];
    const ox = (pageW - p.widthPt) / 2;
    paintPanelOps(ops, p, ox, labelTopY, pageH, true);
  } else {
    const gap = 14;
    const totalW = panels[0].widthPt * 2 + gap;
    const startX = (pageW - totalW) / 2;
    paintPanelOps(ops, panels[0], startX, labelTopY, pageH, true);
    paintPanelOps(ops, panels[1], startX + panels[0].widthPt + gap, labelTopY, pageH, true);
  }

  // Compliance Audit Summary & ~40-State Disclosure Footer
  const summaryY = Math.max(labelTopY + panels[0].heightPt + 14, 576);
  const boxW = pageW - 56;
  drawRectPdf(ops, 28, summaryY, boxW, 74, { fill: '#f8fafc', stroke: '#94a3b8', strokeWidth: 0.7 }, pageH);
  drawTextPdf(ops, 36, summaryY + 12, '40 CFR 152.25(f) PREFLIGHT AUDIT SUMMARY (CLIENT-SIDE)', 7.5, true, '#14532d', pageH);
  const auditLines = [
    `Actives (${computed.actives.length}, Table 1 Verified): ${computed.actives.map((a) => `${a.name} ${a.pctStr}%`).join('; ')} = ${computed.activeTotalStr}%`,
    `Inerts (${computed.inerts.length}, Table 2 / 180.950 Verified): ${computed.inerts.map((i) => i.name).join(', ') || 'None'} = ${computed.otherTotalStr}% | Total = ${computed.totalStr}% w/w`,
    `Claims Audit: 0 Prohibited Hits (Public Health / Safety / False Federal Endorsement / Absolute Efficacy) | Producer: ${computed.producerLine}`
  ];
  let ay = summaryY + 24;
  for (const line of auditLines) {
    for (const ln of wrapText(line, boxW - 16, 6.5, false)) {
      if (ay < summaryY + 70) {
        drawTextPdf(ops, 36, ay, ln, 6.5, false, '#0f172a', pageH);
        ay += 8.6;
      }
    }
  }

  // Mandatory ~40-State Registration Footer Box
  const footY = summaryY + 82;
  drawRectPdf(ops, 28, footY, boxW, 56, { fill: '#fffbeb', stroke: '#d97706', strokeWidth: 0.8 }, pageH);
  drawTextPdf(ops, 36, footY + 12, 'MANDATORY U.S. STATE PESTICIDE REGISTRATION DISCLOSURE (~40 STATES)', 7.2, true, '#92400e', pageH);
  let fy = footY + 23;
  for (const ln of wrapText(computed.stateDisclosure, boxW - 16, 6.5, false)) {
    drawTextPdf(ops, 36, fy, ln, 6.5, false, '#78350f', pageH);
    fy += 8.6;
  }

  return assemblePdfDocument([{ w: pageW, h: pageH, ops }]);
}

export function generateThermal4x6Pdf(computed, layout, templatesDict) {
  if (!computed.valid) throw new Error('Cannot export 4x6 Thermal PDF while compliance status is BLOCKED.');
  if (!layout.fits) throw new Error('Cannot export 4x6 Thermal PDF: content overflows even 2-panel 4x6 split at >=6.0pt floor.');
  const tpl = templatesDict.templates.find((t) => t.id === 'thermal-4x6');
  const pages = layout.panels.map((panel) => {
    const ops = [];
    drawRectPdf(ops, 0, 0, tpl.pageWidthPt, tpl.pageHeightPt, { fill: '#ffffff' }, tpl.pageHeightPt);
    paintPanelOps(ops, panel, tpl.marginLeftPt, tpl.marginTopPt, tpl.pageHeightPt, true);
    return { w: tpl.pageWidthPt, h: tpl.pageHeightPt, ops };
  });
  return assemblePdfDocument(pages);
}

export function generateBatchPdf(entries, template) {
  if (!entries.length) throw new Error('No labels to export.');
  for (const e of entries) {
    if (!e.computed.valid) throw new Error(`Row ${e.rowNum} is BLOCKED; fix compliance errors before exporting.`);
    if (!e.layout.fits) throw new Error(`Row ${e.rowNum} overflows ${template.name} at statutory >=6.0pt floor.`);
  }

  if (template.id === 'thermal-4x6') {
    const pages = [];
    for (const e of entries) {
      for (const panel of e.layout.panels) {
        const ops = [];
        drawRectPdf(ops, 0, 0, template.pageWidthPt, template.pageHeightPt, { fill: '#ffffff' }, template.pageHeightPt);
        paintPanelOps(ops, panel, template.marginLeftPt, template.marginTopPt, template.pageHeightPt, true);
        pages.push({ w: template.pageWidthPt, h: template.pageHeightPt, ops });
      }
    }
    return assemblePdfDocument(pages);
  }

  const pages = [];
  const perPage = template.perPage;
  for (let start = 0; start < entries.length; start += perPage) {
    const slice = entries.slice(start, start + perPage);
    const ops = [];
    drawRectPdf(ops, 0, 0, template.pageWidthPt, template.pageHeightPt, { fill: '#ffffff' }, template.pageHeightPt);
    slice.forEach((entry, idx) => {
      const col = idx % template.cols;
      const row = Math.floor(idx / template.cols);
      const ox = template.marginLeftPt + col * template.hPitchPt;
      const oy = template.marginTopPt + row * template.vPitchPt;
      paintPanelOps(ops, entry.layout.panels[0], ox, oy, template.pageHeightPt, true);
    });
    // Non-overlapping bottom margin state-registration reminder (in bottom 0.5in quiet zone)
    drawTextPdf(ops, template.marginLeftPt, template.pageHeightPt - 12, 'FIFRA25b Local v1.0.0 | Federal 25(b) exemption does NOT exempt from ~40 U.S. state pesticide registration laws.', 6.2, false, '#475569', template.pageHeightPt);
    pages.push({ w: template.pageWidthPt, h: template.pageHeightPt, ops });
  }
  return assemblePdfDocument(pages);
}
