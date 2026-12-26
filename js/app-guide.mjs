// Interactive Offline Reference Guide for 40 CFR 152.25(f), Table 1/2, 180.950 & 156.10 Claims Tester
import { EPA_RULES } from './data-bundle.mjs';
import { scanProhibitedClaims } from './claims-scanner.mjs';

const $ = (id) => document.getElementById(id);

function renderTable1(filter = '') {
  const q = filter.trim().toLowerCase();
  const tbody = $('t1Body');
  tbody.innerHTML = '';
  const rows = EPA_RULES.table1ActiveIngredients.filter((r) =>
    !q || r.name.toLowerCase().includes(q) || r.chemicalName.toLowerCase().includes(q) || r.casNo.toLowerCase().includes(q)
  );
  $('t1Count').textContent = `Showing ${rows.length} / ${EPA_RULES.table1Count} eCFR Table 1 rows (43 unique Label display names)`;
  for (const r of rows) {
    const tr = document.createElement('tr');
    [r.name, r.chemicalName, r.casNo, r.specifications || '-', r.foodUsePart180 || 'Verify Part 180'].forEach((val, idx) => {
      const td = document.createElement('td');
      td.textContent = val;
      if (idx === 0) td.style.fontWeight = '700';
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }
}

function renderTable2(filter = '') {
  const q = filter.trim().toLowerCase();
  const tbody = $('t2Body');
  tbody.innerHTML = '';
  const combined = [
    ...EPA_RULES.cfr180950FoodInerts.map((r) => ({
      name: r.name, chemicalName: r.category, casNo: 'Food/Oil', source: r.statutoryParagraph
    })),
    ...EPA_RULES.table2InertIngredients.map((r) => ({
      name: r.name, chemicalName: r.chemicalName, casNo: r.casNo, source: '40 CFR 152.25(f)(2) Table 2'
    }))
  ];
  const rows = combined.filter((r) =>
    !q || r.name.toLowerCase().includes(q) || r.chemicalName.toLowerCase().includes(q) || r.casNo.toLowerCase().includes(q) || r.source.toLowerCase().includes(q)
  );
  $('t2Count').textContent = `Showing ${rows.length} / ${combined.length} permitted inerts (${EPA_RULES.table2Count} Table 2 + ${EPA_RULES.cfr180950FoodInerts.length} 40 CFR 180.950(a)-(c))`;
  const showLimit = Math.min(rows.length, 80);
  for (let i = 0; i < showLimit; i += 1) {
    const r = rows[i];
    const tr = document.createElement('tr');
    [r.name, r.chemicalName, r.casNo, r.source].forEach((val, idx) => {
      const td = document.createElement('td');
      td.textContent = val;
      if (idx === 0) td.style.fontWeight = '700';
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }
  if (rows.length > 80) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.className = 'muted-txt';
    td.textContent = `Showing first 80 of ${rows.length} matching rows. Type a keyword above (e.g. "Water", "Glycerin", "Oleate", "Vinegar") to filter all ${combined.length} entries.`;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }
}

function runClaimsTest() {
  const txt = $('claimTesterInput').value;
  const hits = scanProhibitedClaims({ marketingClaims: txt });
  const out = $('claimTesterResult');
  if (!txt.trim()) {
    out.className = 'status-line mt-8';
    out.textContent = 'Enter draft label text above to scan against 40 CFR 152.25(f)(3)(ii),(iv) & 156.10(a)(5).';
  } else if (hits.length === 0) {
    out.className = 'status-line mt-8';
    out.textContent = 'PASS (0 prohibited hits): No public-health, safety/natural, false EPA endorsement, or absolute efficacy violations detected.';
  } else {
    out.className = 'status-line mt-8 danger-banner';
    out.textContent = `BLOCKED (${hits.length} hit(s)): ` + hits.map((h) => `[${h.citation}] "${h.matchedText}"`).join(' ; ');
  }
}

$('t1Search').addEventListener('input', (e) => renderTable1(e.target.value));
$('t2Search').addEventListener('input', (e) => renderTable2(e.target.value));
$('claimTesterInput').addEventListener('input', runClaimsTest);

renderTable1('');
renderTable2('');
runClaimsTest();
