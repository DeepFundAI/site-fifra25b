// Statutory Font-Floor Prepress Layout Engine (single-col, wide 2-col for Avery 5163/5164, auto 2-panel 4x6)
import { measureTextPt, wrapText } from './text-metrics.mjs';

function makeTiers(titleMinPt) {
  return [
    { name: 'comfort', titleFs: Math.max(10.5, titleMinPt), subFs: 7.2, secFs: 7.5, bodyFs: 7.0, lineMul: 1.24, secGap: 4.0, pad: 7.5 },
    { name: 'balanced', titleFs: Math.max(9.5, titleMinPt), subFs: 6.6, secFs: 7.2, bodyFs: 6.5, lineMul: 1.20, secGap: 3.0, pad: 6.5 },
    { name: 'statutory-floor', titleFs: titleMinPt, subFs: 6.2, secFs: 7.0, bodyFs: 6.0, lineMul: 1.15, secGap: 2.2, pad: 5.5 }
  ];
}

function renderBlocksIntoColumn(blocks, ox, startY, colW, tier, ctx) {
  let y = startY;
  for (const b of blocks) {
    if (b.kind === 'ingredients') {
      const pctColW = measureTextPt('100.00%', tier.bodyFs, true) + 8;
      const nameMaxW = Math.max(46, colW - pctColW);
      ctx.addText(ox, y + tier.secFs * 0.85, 'ACTIVE INGREDIENTS', tier.secFs, { bold: true });
      ctx.addText(ox + colW, y + tier.secFs * 0.85, '% w/w', tier.secFs, { bold: true, align: 'right' });
      y += tier.secFs * 1.16;
      ctx.addLine(ox, y, ox + colW, y, 0.6, '#64748b');
      y += 1.8;

      for (const act of b.actives) {
        const lines = wrapText(act.name, nameMaxW, tier.bodyFs, false);
        for (let i = 0; i < lines.length; i += 1) {
          ctx.addText(ox + 1.5, y + tier.bodyFs * 0.85, lines[i], tier.bodyFs);
          if (i === 0) ctx.addText(ox + colW, y + tier.bodyFs * 0.85, `${act.pctStr}%`, tier.bodyFs, { bold: true, align: 'right' });
          y += tier.bodyFs * tier.lineMul;
        }
      }
      y += 1.2;
      ctx.addText(ox, y + tier.secFs * 0.85, 'OTHER INGREDIENTS', tier.secFs, { bold: true });
      if (b.inertMode === 'combined') {
        ctx.addText(ox + colW, y + tier.secFs * 0.85, `${b.otherTotalStr}%`, tier.secFs, { bold: true, align: 'right' });
      }
      y += tier.secFs * 1.16;

      if (b.inertMode === 'combined') {
        const listStr = b.inerts.length ? b.inerts.map((r) => r.name).join(', ') : 'None (0.00%)';
        for (const ln of wrapText(listStr, colW - 2, tier.bodyFs, false)) {
          ctx.addText(ox + 1.5, y + tier.bodyFs * 0.85, ln, tier.bodyFs);
          y += tier.bodyFs * tier.lineMul;
        }
      } else {
        for (const inh of b.inerts) {
          const lines = wrapText(inh.name, nameMaxW, tier.bodyFs, false);
          for (let i = 0; i < lines.length; i += 1) {
            ctx.addText(ox + 1.5, y + tier.bodyFs * 0.85, lines[i], tier.bodyFs);
            if (i === 0) ctx.addText(ox + colW, y + tier.bodyFs * 0.85, `${inh.pctStr}%`, tier.bodyFs, { align: 'right' });
            y += tier.bodyFs * tier.lineMul;
          }
        }
      }
      y += 1.0;
      ctx.addLine(ox, y, ox + colW, y, 0.8, '#0f172a');
      y += 1.6;
      ctx.addText(ox, y + tier.secFs * 0.85, 'TOTAL', tier.secFs, { bold: true });
      ctx.addText(ox + colW, y + tier.secFs * 0.85, `${b.totalStr}%`, tier.secFs, { bold: true, align: 'right' });
      y += tier.secFs * 1.18;
      ctx.addLine(ox, y, ox + colW, y, 0.8, '#0f172a');
      y += tier.secGap;
    } else if (b.kind === 'section' && b.text) {
      ctx.addText(ox, y + tier.secFs * 0.85, b.heading, tier.secFs, { bold: true, color: '#14532d' });
      y += tier.secFs * 1.14;
      for (const ln of wrapText(b.text, colW, tier.bodyFs, false, Boolean(b.italic))) {
        ctx.addText(ox, y + tier.bodyFs * 0.85, ln, tier.bodyFs, { italic: Boolean(b.italic), color: b.color || '#0f172a' });
        y += tier.bodyFs * tier.lineMul;
      }
      y += tier.secGap * 0.85;
    } else if (b.kind === 'producer') {
      ctx.addLine(ox, y, ox + colW, y, 0.5, '#94a3b8');
      y += 2.0;
      for (const ln of wrapText(b.producerLine, colW, tier.bodyFs, true)) {
        ctx.addText(ox, y + tier.bodyFs * 0.85, ln, tier.bodyFs, { bold: true });
        y += tier.bodyFs * tier.lineMul;
      }
      for (const ln of wrapText(b.addressLine, colW, tier.bodyFs, false)) {
        ctx.addText(ox, y + tier.bodyFs * 0.85, ln, tier.bodyFs, { color: '#334155' });
        y += tier.bodyFs * tier.lineMul;
      }
    }
  }
  return y;
}

function makeCtx() {
  const items = [];
  let minFontPt = 999;
  return {
    items,
    getMinFont: () => minFontPt,
    addText(x, baselineY, text, fs, opts = {}) {
      minFontPt = Math.min(minFontPt, fs);
      items.push({ type: 'text', x, y: baselineY, text, fs, bold: Boolean(opts.bold), italic: Boolean(opts.italic), color: opts.color || '#0f172a', align: opts.align || 'left' });
    },
    addLine(x1, y1, x2, y2, width = 0.6, color = '#334155') {
      items.push({ type: 'line', x1, y1, x2, y2, width, color });
    },
    addRect(x, ry, w, h, fill, stroke = '', strokeWidth = 0.8) {
      items.push({ type: 'rect', x, y: ry, w, h, fill, stroke, strokeWidth });
    }
  };
}

function paintHeader(ctx, header, pad, innerW, tier, panelTag = '') {
  let y = pad;
  const titleLines = wrapText(header.title, innerW - 8, tier.titleFs, true);
  const subLines = header.subtitle ? wrapText(header.subtitle, innerW - 8, tier.subFs, false) : [];
  const tLh = tier.titleFs * 1.16;
  const sLh = tier.subFs * 1.16;
  const bandH = 3.5 + titleLines.length * tLh + (subLines.length ? 1.2 + subLines.length * sLh : 0) + 3.0;
  ctx.addRect(pad, y, innerW, bandH, '#14532d');
  let ty = y + 3.0;
  for (const ln of titleLines) {
    ctx.addText(pad + 4, ty + tier.titleFs * 0.84, ln, tier.titleFs, { bold: true, color: '#ffffff' });
    ty += tLh;
  }
  if (subLines.length) {
    ty += 1.0;
    for (const ln of subLines) {
      ctx.addText(pad + 4, ty + tier.subFs * 0.84, ln, tier.subFs, { color: '#dcfce7' });
      ty += sLh;
    }
  }
  y += bandH + 2.5;
  const metaLeft = panelTag ? `${panelTag} · Net: ${header.netContents}` : `Net Contents: ${header.netContents}`;
  const metaRight = header.useSite === 'food_use' ? 'FIFRA 25(b) · Food-Use' : 'FIFRA 25(b) Exempt';
  const metaWRight = measureTextPt(metaRight, tier.bodyFs, true) + 6;
  const metaLeftLines = wrapText(metaLeft, Math.max(40, innerW - metaWRight), tier.bodyFs, true);
  for (let i = 0; i < metaLeftLines.length; i += 1) {
    ctx.addText(pad, y + tier.bodyFs * 0.85, metaLeftLines[i], tier.bodyFs, { bold: true, color: '#14532d' });
    if (i === 0) ctx.addText(pad + innerW, y + tier.bodyFs * 0.85, metaRight, tier.bodyFs, { bold: true, color: '#166534', align: 'right' });
    y += tier.bodyFs * tier.lineMul;
  }
  ctx.addLine(pad, y + 0.5, pad + innerW, y + 0.5, 0.9, '#14532d');
  return y + tier.secGap;
}

function buildSingleColPanel(header, bodyBlocks, boxW, boxH, tier, panelTag = '') {
  const ctx = makeCtx();
  const pad = tier.pad;
  const innerW = boxW - pad * 2;
  const afterH = paintHeader(ctx, header, pad, innerW, tier, panelTag);
  const endY = renderBlocksIntoColumn(bodyBlocks, pad, afterH, innerW, tier, ctx);
  const neededH = Number((endY + pad).toFixed(2));
  return {
    fits: neededH <= boxH + 0.01, neededH, overflowPt: Number(Math.max(0, neededH - boxH).toFixed(2)),
    minFontPt: ctx.getMinFont() === 999 ? tier.bodyFs : ctx.getMinFont(),
    tierName: tier.name, widthPt: boxW, heightPt: boxH, items: ctx.items
  };
}

function buildTwoColPanel(header, leftBlocks, rightBlocks, boxW, boxH, tier) {
  const ctx = makeCtx();
  const pad = tier.pad;
  const innerW = boxW - pad * 2;
  const colGap = 8;
  const leftW = Math.floor((innerW - colGap) * 0.45);
  const rightW = innerW - colGap - leftW;
  const afterH = paintHeader(ctx, header, pad, innerW, tier);
  const leftEnd = renderBlocksIntoColumn(leftBlocks, pad, afterH, leftW, tier, ctx);
  const rightEnd = renderBlocksIntoColumn(rightBlocks, pad + leftW + colGap, afterH, rightW, tier, ctx);
  const maxEnd = Math.max(leftEnd, rightEnd);
  ctx.addLine(pad + leftW + colGap / 2, afterH, pad + leftW + colGap / 2, Math.min(maxEnd, boxH - pad), 0.5, '#cbd5e1');
  const neededH = Number((maxEnd + pad).toFixed(2));
  return {
    fits: neededH <= boxH + 0.01, neededH, overflowPt: Number(Math.max(0, neededH - boxH).toFixed(2)),
    minFontPt: ctx.getMinFont() === 999 ? tier.bodyFs : ctx.getMinFont(),
    tierName: `${tier.name}-2col`, widthPt: boxW, heightPt: boxH, items: ctx.items
  };
}

function makeContentParts(c) {
  const s = c.state;
  const header = { title: s.productName, subtitle: s.subtitle, netContents: s.netContents, useSite: s.useSite };
  const ing = { kind: 'ingredients', actives: c.actives, inerts: c.inerts, inertMode: s.inertMode, otherTotalStr: c.otherTotalStr, totalStr: c.totalStr };
  const pests = { kind: 'section', heading: 'TARGET PESTS', text: s.targetPests };
  const notes = s.marketingClaims ? { kind: 'section', heading: 'PRODUCT NOTES', text: s.marketingClaims } : null;
  const dir = { kind: 'section', heading: 'DIRECTIONS FOR USE', text: s.directions };
  const prec = s.precautionary ? { kind: 'section', heading: 'PRECAUTIONARY STATEMENTS', text: s.precautionary } : null;
  const stor = s.storageDisposal ? { kind: 'section', heading: 'STORAGE & DISPOSAL', text: s.storageDisposal } : null;
  const epa = c.epaStatement ? { kind: 'section', heading: 'EPA EXEMPTION NOTICE', text: c.epaStatement, italic: true, color: '#334155' } : null;
  const prod = { kind: 'producer', producerLine: c.producerLine, addressLine: c.addressLine };

  const allBody = [ing, pests, notes, dir, prec, stor, epa, prod].filter(Boolean);
  const leftWide = [ing, epa, prod].filter(Boolean);
  const rightWide = [pests, notes, dir, prec, stor].filter(Boolean);
  const frontSplit = [ing, pests, notes].filter(Boolean);
  const backSplit = [dir, prec, stor, epa, prod].filter(Boolean);
  return { header, allBody, leftWide, rightWide, frontSplit, backSplit };
}

export function layoutForTemplate(computed, template, allTemplates = []) {
  const tiers = makeTiers(template.titleMinPt || 9.0);
  const parts = makeContentParts(computed);
  const isWide = template.labelWidthPt >= 260 && template.labelHeightPt <= 260;

  let bestOverflow = null;
  // For wide labels (Avery 5163/5164), try single-col first, then balanced 2-column before declaring overflow
  for (const tier of tiers) {
    const res = buildSingleColPanel(parts.header, parts.allBody, template.labelWidthPt, template.labelHeightPt, tier);
    bestOverflow = res;
    if (res.fits) {
      return {
        fits: true, mode: 'single', templateId: template.id, templateName: template.name,
        tierName: res.tierName, minFontPt: res.minFontPt, overflowPt: 0,
        panels: [{ label: 'Full Label', ...res }], recommendedTemplates: []
      };
    }
    if (isWide) {
      const wideRes = buildTwoColPanel(parts.header, parts.leftWide, parts.rightWide, template.labelWidthPt, template.labelHeightPt, tier);
      if (!bestOverflow || wideRes.overflowPt < bestOverflow.overflowPt) bestOverflow = wideRes;
      if (wideRes.fits) {
        return {
          fits: true, mode: 'single-2col', templateId: template.id, templateName: template.name,
          tierName: wideRes.tierName, minFontPt: wideRes.minFontPt, overflowPt: 0,
          panels: [{ label: 'Full Label (2-Column)', ...wideRes }], recommendedTemplates: []
        };
      }
    }
  }

  if (template.supportsAutoSplit) {
    const backHeader = { ...parts.header, subtitle: 'Back Regulatory Panel (Continued)' };
    for (const tier of tiers) {
      const fRes = buildSingleColPanel(parts.header, parts.frontSplit, template.labelWidthPt, template.labelHeightPt, tier, 'Panel 1/2 Front');
      const bRes = buildSingleColPanel(backHeader, parts.backSplit, template.labelWidthPt, template.labelHeightPt, tier, 'Panel 2/2 Back');
      if (fRes.fits && bRes.fits) {
        return {
          fits: true, mode: 'two-panel', templateId: template.id, templateName: template.name,
          tierName: tier.name, minFontPt: Math.min(fRes.minFontPt, bRes.minFontPt), overflowPt: 0,
          panels: [{ label: 'Panel 1/2 (Front)', ...fRes }, { label: 'Panel 2/2 (Back)', ...bRes }],
          recommendedTemplates: []
        };
      }
    }
  }

  const recommendedTemplates = [];
  for (const t of allTemplates) {
    if (t.id === template.id) continue;
    const probe = layoutForTemplate(computed, t, []);
    if (probe.fits) recommendedTemplates.push({ id: t.id, name: t.shortName || t.name, mode: probe.mode });
  }

  return {
    fits: false, mode: 'overflow', templateId: template.id, templateName: template.name,
    tierName: 'statutory-floor', minFontPt: bestOverflow.minFontPt, overflowPt: bestOverflow.overflowPt,
    panels: [], recommendedTemplates
  };
}
