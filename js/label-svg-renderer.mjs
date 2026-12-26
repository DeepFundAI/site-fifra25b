// Pure Vector SVG Renderer for FIFRA25b Local (1:1 geometry sync with PDF generator)

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPanelGroup(panel, ox, oy) {
  const out = [];
  out.push(`<g transform="translate(${ox.toFixed(2)},${oy.toFixed(2)})">`);
  out.push(`<rect x="0" y="0" width="${panel.widthPt.toFixed(2)}" height="${panel.heightPt.toFixed(2)}" fill="#ffffff" stroke="#0f172a" stroke-width="1.0"/>`);
  for (const it of panel.items) {
    if (it.type === 'rect') {
      const fill = it.fill || 'none';
      const stroke = it.stroke || 'none';
      const sw = it.stroke ? ` stroke-width="${it.strokeWidth.toFixed(2)}"` : '';
      out.push(`<rect x="${it.x.toFixed(2)}" y="${it.y.toFixed(2)}" width="${it.w.toFixed(2)}" height="${it.h.toFixed(2)}" fill="${fill}" stroke="${stroke}"${sw}/>`);
    } else if (it.type === 'line') {
      out.push(`<line x1="${it.x1.toFixed(2)}" y1="${it.y1.toFixed(2)}" x2="${it.x2.toFixed(2)}" y2="${it.y2.toFixed(2)}" stroke="${it.color}" stroke-width="${it.width.toFixed(2)}"/>`);
    } else if (it.type === 'text') {
      const anchor = it.align === 'right' ? 'end' : it.align === 'center' ? 'middle' : 'start';
      const weight = it.bold ? ' font-weight="700"' : '';
      const style = it.italic ? ' font-style="italic"' : '';
      out.push(`<text x="${it.x.toFixed(2)}" y="${it.y.toFixed(2)}" font-family="Helvetica, Arial, sans-serif" font-size="${it.fs.toFixed(2)}" fill="${it.color}" text-anchor="${anchor}"${weight}${style}>${escXml(it.text)}</text>`);
    }
  }
  out.push('</g>');
  return out.join('\n');
}

export function renderLayoutToSvg(layout) {
  if (!layout || !layout.fits || !layout.panels.length) {
    throw new Error('Cannot render SVG for an overflowing or invalid layout.');
  }
  const gap = 14;
  const pad = 6;
  const p0 = layout.panels[0];
  const isTwo = layout.panels.length === 2;
  const totalW = isTwo ? pad * 2 + p0.widthPt * 2 + gap : pad * 2 + p0.widthPt;
  const totalH = pad * 2 + p0.heightPt;

  const groups = layout.panels.map((p, i) =>
    renderPanelGroup(p, pad + i * (p0.widthPt + gap), pad)
  ).join('\n');

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW.toFixed(2)} ${totalH.toFixed(2)}" width="${totalW.toFixed(2)}pt" height="${totalH.toFixed(2)}pt" role="img" aria-label="FIFRA 25(b) Label Preview">`,
    `<rect x="0" y="0" width="${totalW.toFixed(2)}" height="${totalH.toFixed(2)}" fill="#ffffff"/>`,
    groups,
    '</svg>'
  ].join('\n');

  return { svg, widthPt: totalW, heightPt: totalH };
}
