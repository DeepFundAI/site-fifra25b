// Workbench Form State & Dynamic Ingredient Editors for FIFRA25b Local v1.0.0

export const $ = (id) => document.getElementById(id);

export function populateIngredientDatalists(rules) {
  const actList = $('table1Datalist');
  const inhList = $('table2Datalist');
  if (actList) {
    const uniq = [...new Set(rules.table1ActiveIngredients.map((r) => r.name))];
    actList.innerHTML = '';
    for (const n of uniq) {
      const opt = document.createElement('option');
      opt.value = n;
      actList.appendChild(opt);
    }
  }
  if (inhList) {
    const uniq = [
      ...rules.cfr180950FoodInerts.map((r) => r.name),
      ...new Set(rules.table2InertIngredients.map((r) => r.name))
    ];
    inhList.innerHTML = '';
    for (const n of uniq) {
      const opt = document.createElement('option');
      opt.value = n;
      inhList.appendChild(opt);
    }
  }
}

export function renderActiveRows(actives, onChange) {
  const wrap = $('activesList');
  wrap.innerHTML = '';
  actives.forEach((row, idx) => {
    const div = document.createElement('div');
    div.className = 'ing-row';
    const nameInp = document.createElement('input');
    nameInp.type = 'text';
    nameInp.setAttribute('list', 'table1Datalist');
    nameInp.placeholder = 'Exact Table 1 Active (e.g., Peppermint oil)';
    nameInp.value = row.name || '';
    nameInp.dataset.actIdx = String(idx);
    nameInp.dataset.actField = 'name';

    const pctInp = document.createElement('input');
    pctInp.type = 'text';
    pctInp.inputMode = 'decimal';
    pctInp.placeholder = '% w/w';
    pctInp.value = row.pct || '';
    pctInp.dataset.actIdx = String(idx);
    pctInp.dataset.actField = 'pct';

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'btn btn-sm';
    rmBtn.textContent = 'Remove';
    rmBtn.addEventListener('click', () => {
      actives.splice(idx, 1);
      renderActiveRows(actives, onChange);
      onChange();
    });

    nameInp.addEventListener('input', () => { actives[idx].name = nameInp.value; onChange(); });
    pctInp.addEventListener('input', () => { actives[idx].pct = pctInp.value; onChange(); });
    div.append(nameInp, pctInp, rmBtn);
    wrap.appendChild(div);
  });
}

export function renderInertRows(inerts, inertMode, onChange) {
  const wrap = $('inertsList');
  wrap.innerHTML = '';
  inerts.forEach((row, idx) => {
    const div = document.createElement('div');
    div.className = inertMode === 'combined' ? 'ing-row combined-inert' : 'ing-row';

    const nameInp = document.createElement('input');
    nameInp.type = 'text';
    nameInp.setAttribute('list', 'table2Datalist');
    nameInp.placeholder = 'Exact Table 2 or 180.950 Inert (e.g., Water, Glycerin)';
    nameInp.value = row.name || '';
    nameInp.dataset.inertIdx = String(idx);
    nameInp.dataset.inertField = 'name';
    nameInp.addEventListener('input', () => { inerts[idx].name = nameInp.value; onChange(); });
    div.appendChild(nameInp);

    if (inertMode === 'itemized') {
      const pctInp = document.createElement('input');
      pctInp.type = 'text';
      pctInp.inputMode = 'decimal';
      pctInp.placeholder = '% w/w';
      pctInp.value = row.pct || '';
      pctInp.dataset.inertIdx = String(idx);
      pctInp.dataset.inertField = 'pct';
      pctInp.addEventListener('input', () => { inerts[idx].pct = pctInp.value; onChange(); });
      div.appendChild(pctInp);
    }

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'btn btn-sm';
    rmBtn.textContent = 'Remove';
    rmBtn.addEventListener('click', () => {
      inerts.splice(idx, 1);
      renderInertRows(inerts, inertMode, onChange);
      onChange();
    });
    div.appendChild(rmBtn);
    wrap.appendChild(div);
  });
}

export function writeFormFromState(s, onChange) {
  const map = [
    ['fProductName', 'productName'], ['fSubtitle', 'subtitle'], ['fNetContents', 'netContents'],
    ['fUseSite', 'useSite'], ['fInertMode', 'inertMode'], ['fCombinedOtherPct', 'combinedOtherPct'],
    ['fTargetPests', 'targetPests'], ['fDirections', 'directions'], ['fPrecautionary', 'precautionary'],
    ['fStorageDisposal', 'storageDisposal'], ['fMarketingClaims', 'marketingClaims'],
    ['fCompanyRole', 'companyRole'], ['fCompanyName', 'companyName'], ['fStreetAddress', 'streetAddress'],
    ['fCity', 'city'], ['fStateCode', 'stateCode'], ['fZipCode', 'zipCode'], ['fPhone', 'phone']
  ];
  for (const [id, key] of map) {
    const el = $(id);
    if (el) el.value = s[key] ?? '';
  }
  if ($('fIncludeEpaStatement')) $('fIncludeEpaStatement').checked = s.includeEpaExemptionStatement !== false;
  $('combinedOtherWrap').style.display = s.inertMode === 'combined' ? 'flex' : 'none';
  renderActiveRows(s.actives, onChange);
  renderInertRows(s.inerts, s.inertMode, onChange);
}

export function readStateFromForm(currentState) {
  const badInputFields = [];
  const otherEl = $('fCombinedOtherPct');
  if (otherEl?.validity?.badInput) badInputFields.push('Combined Other Ingredients %');
  return {
    ...currentState,
    productName: $('fProductName').value,
    subtitle: $('fSubtitle').value,
    netContents: $('fNetContents').value,
    useSite: $('fUseSite').value,
    inertMode: $('fInertMode').value,
    combinedOtherPct: $('fCombinedOtherPct').value,
    includeEpaExemptionStatement: $('fIncludeEpaStatement').checked,
    targetPests: $('fTargetPests').value,
    directions: $('fDirections').value,
    precautionary: $('fPrecautionary').value,
    storageDisposal: $('fStorageDisposal').value,
    marketingClaims: $('fMarketingClaims').value,
    companyRole: $('fCompanyRole').value,
    companyName: $('fCompanyName').value,
    streetAddress: $('fStreetAddress').value,
    city: $('fCity').value,
    stateCode: $('fStateCode').value,
    zipCode: $('fZipCode').value,
    phone: $('fPhone').value,
    badInputFields
  };
}
