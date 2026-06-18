/* ═══════════════════════════════════════════════════════════
   ProcureGuard — 3-Way Match Audit Engine v2
   Detects:
     1. Phantom Items     — invoiced but never on PO
     2. Price Inflation   — invoice price > PO price
     3. Short Shipment    — invoiced qty > delivered qty
═══════════════════════════════════════════════════════════ */
'use strict';

let rowId = 0; 

/* ════════════════════════════════════════
   ROW MANAGEMENT
════════════════════════════════════════ */
function addRow(doc) {
  const tbody = document.getElementById(`${doc}-rows`);
  const id = ++rowId;
  const tr = document.createElement('tr');
  tr.id = `${doc}-row-${id}`;

  const delBtn = `
    <td class="col-del">
      <button class="del-btn" onclick="delRow('${doc}',${id})" title="Remove row">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none">
          <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>
    </td>`;

  if (doc === 'grn') {
    tr.innerHTML = `
      <td><input class="cell-input" type="text"   placeholder="SKU-XXX"   data-field="sku"  /></td>
      <td><input class="cell-input" type="text"   placeholder="Item name"  data-field="desc" /></td>
      <td><input class="cell-input" type="number" placeholder="0" min="0"  data-field="qty"  /></td>
      ${delBtn}`;
  } else {
    tr.innerHTML = `
      <td><input class="cell-input" type="text"   placeholder="SKU-XXX"    data-field="sku"   /></td>
      <td><input class="cell-input" type="text"   placeholder="Item name"   data-field="desc"  /></td>
      <td><input class="cell-input" type="number" placeholder="0"  min="0"  data-field="qty"   /></td>
      <td><input class="cell-input" type="number" placeholder="0.00" min="0" step="0.01" data-field="price" /></td>
      ${delBtn}`;
  }

  tbody.appendChild(tr);
  // Focus the SKU field of the new row
  tr.querySelector('[data-field="sku"]').focus();
}

function delRow(doc, id) {
  document.getElementById(`${doc}-row-${id}`)?.remove();
}

function readRows(doc) {
  const rows = [];
  document.getElementById(`${doc}-rows`).querySelectorAll('tr').forEach(tr => {
    const g = f => tr.querySelector(`[data-field="${f}"]`)?.value.trim() ?? '';
    const sku   = g('sku').toUpperCase();
    const desc  = g('desc');
    const qty   = parseFloat(g('qty'))   || 0;
    const price = parseFloat(g('price')) || 0;
    if (sku || desc) rows.push({ sku, desc, qty, price });
  });
  return rows;
}

function populateRow(doc, sku, desc, qty, price) {
  addRow(doc);
  const tr = document.getElementById(`${doc}-rows`).lastElementChild;
  tr.querySelector('[data-field="sku"]').value  = sku;
  tr.querySelector('[data-field="desc"]').value = desc;
  tr.querySelector('[data-field="qty"]').value  = qty;
  if (doc !== 'grn') tr.querySelector('[data-field="price"]').value = price;
}

/* ════════════════════════════════════════
   DEMO DATA
════════════════════════════════════════ */
function loadDemo() {
  clearAll(true);

  // Purchase Order
  populateRow('po', 'SKU-99X', 'Network Cable Cat6',  100, 12.50);
  populateRow('po', 'SKU-11B', 'HDMI Switch 4-Port',   50, 45.00);
  populateRow('po', 'SKU-44C', 'USB-C Hub 7-in-1',     30, 28.00);

  // GRN — 15 units of SKU-99X not delivered
  populateRow('grn', 'SKU-99X', 'Network Cable Cat6',  85, 0);
  populateRow('grn', 'SKU-11B', 'HDMI Switch 4-Port',  50, 0);
  populateRow('grn', 'SKU-44C', 'USB-C Hub 7-in-1',    30, 0);

  // Invoice — price hike on SKU-11B, full qty on SKU-99X, phantom SKU-LOST
  populateRow('inv', 'SKU-99X', 'Network Cable Cat6',  100, 12.50);
  populateRow('inv', 'SKU-11B', 'HDMI Switch 4-Port',   50, 49.00);
  populateRow('inv', 'SKU-44C', 'USB-C Hub 7-in-1',     30, 28.00);
  populateRow('inv', 'SKU-LOST','Wireless Mouse x10',    2, 100.00);
}

function clearAll(silent = false) {
  ['po', 'grn', 'inv'].forEach(d =>
    document.getElementById(`${d}-rows`).innerHTML = ''
  );
  document.getElementById('results').style.display = 'none';
  if (!silent) rowId = 0;
}

/* ════════════════════════════════════════
   AUDIT ENGINE
════════════════════════════════════════ */
function runAudit() {
  const poItems  = readRows('po');
  const grnItems = readRows('grn');
  const invItems = readRows('inv');

  if (!invItems.length) {
    showToast('Add at least one invoice line item before running the audit.');
    return;
  }

  const poMap  = toMap(poItems);
  const grnMap = toMap(grnItems);
  const findings = [];

  invItems.forEach(inv => {
    const po  = poMap[inv.sku];
    const grn = grnMap[inv.sku];

    // ── 1. Phantom Item ─────────────────────────────────────
    if (!po) {
      findings.push({
        type: 'PHANTOM',
        sku:  inv.sku,
        desc: inv.desc,
        details: `Not on Purchase Order — vendor billed ${inv.qty} × $${f2(inv.price)}`,
        leak:    inv.qty * inv.price,
        severity: 'CRITICAL',
      });
      return;
    }

    // ── 2. Price Inflation ──────────────────────────────────
    if (inv.price > po.price + 0.001) {
      const diff = inv.price - po.price;
      const leak = diff * inv.qty;
      findings.push({
        type: 'OVERPRICE',
        sku:  inv.sku,
        desc: inv.desc,
        details: `PO approved $${f2(po.price)}/unit — vendor invoiced $${f2(inv.price)}/unit (+$${f2(diff)} × ${inv.qty} units)`,
        leak,
        severity: leak >= 200 ? 'HIGH' : 'MEDIUM',
      });
    }

    // ── 3. Short Shipment Overbilling ───────────────────────
    const delivered = grn ? grn.qty : 0;
    if (inv.qty > delivered + 0.001) {
      const delta = inv.qty - delivered;
      const leak  = delta * inv.price;
      findings.push({
        type: 'SHORTSHIP',
        sku:  inv.sku,
        desc: inv.desc,
        details: `Ordered ${po.qty} · Delivered ${delivered} · Invoiced ${inv.qty} — ${delta} unit${delta !== 1 ? 's' : ''} not received`,
        leak,
        severity: leak >= 200 ? 'HIGH' : 'MEDIUM',
      });
    }
  });

  renderResults(findings, invItems);
}

function toMap(items) {
  const m = {};
  items.forEach(i => { if (i.sku) m[i.sku] = i; });
  return m;
}

/* ════════════════════════════════════════
   RENDER RESULTS
════════════════════════════════════════ */
function renderResults(findings, invItems) {
  const resultsEl = document.getElementById('results');
  resultsEl.style.display = 'block';
  setTimeout(() => resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);

  const totalLeak = findings.reduce((s, f) => s + f.leak, 0);
  const totalInv  = invItems.reduce((s, i) => s + i.qty * i.price, 0);
  const leakPct   = totalInv > 0 ? (totalLeak / totalInv * 100).toFixed(1) : '0.0';

  const g = {
    PHANTOM:   findings.filter(f => f.type === 'PHANTOM'),
    OVERPRICE: findings.filter(f => f.type === 'OVERPRICE'),
    SHORTSHIP: findings.filter(f => f.type === 'SHORTSHIP'),
  };

  /* ── KPI Cards ── */
  const kpiRow = document.getElementById('kpi-row');
  kpiRow.innerHTML = '';

  const kpis = [
    {
      val: findings.length,
      lbl: 'Issues Found',
      theme: findings.length > 0 ? 'red' : 'green',
      icon: svgAlert(),
    },
    {
      val: `$${bigFmt(totalLeak)}`,
      lbl: 'Total Recoverable',
      theme: totalLeak > 0 ? 'red' : 'green',
      icon: svgDollar(),
    },
    {
      val: `${leakPct}%`,
      lbl: 'Invoice Leak Rate',
      theme: parseFloat(leakPct) > 5 ? 'amber' : 'green',
      icon: svgPct(),
    },
    {
      val: invItems.length,
      lbl: 'Lines Audited',
      theme: 'blue',
      icon: svgDoc(),
    },
    {
      val: g.PHANTOM.length,
      lbl: 'Phantom Items',
      theme: g.PHANTOM.length > 0 ? 'red' : 'green',
      icon: svgBan(),
    },
    {
      val: g.OVERPRICE.length,
      lbl: 'Price Inflations',
      theme: g.OVERPRICE.length > 0 ? 'amber' : 'green',
      icon: svgTrend(),
    },
  ];

  kpis.forEach(k => {
    kpiRow.innerHTML += `
      <div class="kpi-card kc-${k.theme} fade-up">
        <div class="kpi-top">
          <div class="kpi-ico">${k.icon}</div>
        </div>
        <div class="kpi-val">${k.val}</div>
        <div class="kpi-lbl">${k.lbl}</div>
      </div>`;
  });

  /* ── Breakdown Cards ── */
  const bdRow = document.getElementById('breakdown-row');
  bdRow.innerHTML = '';

  const bdDefs = [
    {
      key:  'PHANTOM',
      cls:  'bch-phantom',
      name: 'Phantom Items',
      desc: 'Items invoiced that were never authorized on the Purchase Order',
      icon: svgBan(),
      amtCls: 'ta-red',
    },
    {
      key:  'OVERPRICE',
      cls:  'bch-overprice',
      name: 'Price Inflation',
      desc: 'Vendor unit prices exceed the PO-approved rates',
      icon: svgTrend(),
      amtCls: 'ta-amber',
    },
    {
      key:  'SHORTSHIP',
      cls:  'bch-shortship',
      name: 'Short Shipment',
      desc: 'Billed for quantities beyond what the GRN confirms as received',
      icon: svgBox(),
      amtCls: 'ta-violet',
    },
  ];

  bdDefs.forEach(d => {
    const items = g[d.key];
    const total = items.reduce((s, f) => s + f.leak, 0);

    const list = items.length === 0
      ? `<div class="bc-empty">
           ${svgCheck()}
           No issues detected
         </div>`
      : `<ul class="bc-list">
          ${items.map(i => `
            <li>
              <span class="bc-sku">${x(i.sku)}</span>
              <span class="bc-name">${x(trunc(i.desc, 22))}</span>
              <span class="bc-amt">${'$' + bigFmt(i.leak)}</span>
            </li>`).join('')}
        </ul>`;

    bdRow.innerHTML += `
      <div class="breakdown-card ${d.cls} fade-up">
        <div class="bc-head">
          <div class="bc-head-left">
            <div class="bc-ico">${d.icon}</div>
            <span class="bc-type">${d.name}</span>
          </div>
          <span class="bc-badge">${items.length} issue${items.length !== 1 ? 's' : ''}</span>
        </div>
        <div class="bc-body">
          <div class="bc-total ${d.amtCls}">$${bigFmt(total)}</div>
          <div class="bc-desc">${d.desc}</div>
          ${list}
        </div>
      </div>`;
  });

  /* ── Findings Table ── */
  const tbody = document.getElementById('findings-body');
  const badge = document.getElementById('findings-badge');
  tbody.innerHTML = '';

  if (findings.length === 0) {
    badge.textContent = 'All Clear';
    badge.className   = 'findings-badge fb-clean';
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align:center;padding:48px;color:var(--green);font-size:13.5px;">
          <div style="display:inline-flex;align-items:center;gap:10px;">
            ${svgCheck()}
            All invoice lines match Purchase Order and Delivery Receipt — no discrepancies found
          </div>
        </td>
      </tr>`;
  } else {
    badge.textContent = `${findings.length} discrepanc${findings.length !== 1 ? 'ies' : 'y'}`;
    badge.className   = 'findings-badge fb-issues';

    findings.forEach((f, i) => {
      const tc  = f.type === 'PHANTOM' ? 'tc-phantom' : f.type === 'OVERPRICE' ? 'tc-overprice' : 'tc-shortship';
      const tn  = f.type === 'PHANTOM' ? 'Phantom Item' : f.type === 'OVERPRICE' ? 'Price Inflation' : 'Short Shipment';
      const ta  = f.type === 'PHANTOM' ? 'ta-red' : f.type === 'OVERPRICE' ? 'ta-amber' : 'ta-violet';
      const sc  = f.severity === 'CRITICAL' ? 'sc-critical' : f.severity === 'HIGH' ? 'sc-high' : 'sc-medium';

      tbody.innerHTML += `
        <tr class="fade-up">
          <td class="tcell-num">${i + 1}</td>
          <td><span class="sku-chip">${x(f.sku)}</span></td>
          <td class="tcell-desc">${x(f.desc)}</td>
          <td><span class="type-chip ${tc}">${tn}</span></td>
          <td class="tcell-detail">${x(f.details)}</td>
          <td class="tcell-amount ${ta}">$${bigFmt(f.leak)}</td>
          <td><span class="sev-chip ${sc}">${f.severity}</span></td>
        </tr>`;
    });

    tbody.innerHTML += `
      <tr class="tbl-total">
        <td colspan="5" class="total-lbl">Total Recoverable Amount</td>
        <td class="total-val">$${bigFmt(totalLeak)}</td>
        <td></td>
      </tr>`;
  }

  /* ── Verdict ── */
  const vEl = document.getElementById('verdict');

  if (findings.length > 0) {
    vEl.className = 'verdict v-leaks';
    vEl.innerHTML = `
      <div class="verdict-left">
        <div class="verdict-icon-box">
          ${svgWarning()}
        </div>
        <div>
          <div class="verdict-status-tag">Audit Status</div>
          <div class="verdict-headline">Payment Hold Recommended</div>
          <div class="verdict-sub">
            ${findings.length} discrepanc${findings.length !== 1 ? 'ies' : 'y'} detected across
            ${invItems.length} invoice line${invItems.length !== 1 ? 's' : ''}.
            Do not release payment until all items are reviewed and corrected.
          </div>
        </div>
      </div>
      <div class="verdict-right">
        <div class="verdict-amount-lbl">Total Recoverable</div>
        <div class="verdict-amount">$${bigFmt(totalLeak)}</div>
      </div>`;
  } else {
    vEl.className = 'verdict v-clean';
    vEl.innerHTML = `
      <div class="verdict-left">
        <div class="verdict-icon-box">
          ${svgCheck('24')}
        </div>
        <div>
          <div class="verdict-status-tag">Audit Status</div>
          <div class="verdict-headline">Payment Approved</div>
          <div class="verdict-sub">
            All ${invItems.length} invoice line${invItems.length !== 1 ? 's' : ''} are
            consistent with the Purchase Order and Delivery Receipt.
            Safe to release payment.
          </div>
        </div>
      </div>
      <div class="verdict-right">
        <div class="verdict-amount-lbl">Recoverable Amount</div>
        <div class="verdict-amount">$0.00</div>
      </div>`;
  }
}

/* ════════════════════════════════════════
   HELPERS
════════════════════════════════════════ */
const f2     = n => Number(n).toFixed(2);
const bigFmt = n => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const x      = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const trunc  = (s, n) => s.length > n ? s.slice(0, n) + '…' : s;

function showToast(msg) {
  // simple fallback
  alert(msg);
}

/* ── SVG Icon Library ── */
const svgAlert   = (s=14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><line x1="12" y1="9" x2="12" y2="13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><line x1="12" y1="17" x2="12.01" y2="17" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
const svgDollar  = (s=14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><line x1="12" y1="1" x2="12" y2="23" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const svgPct     = (s=14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><line x1="19" y1="5" x2="5" y2="19" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="6.5" cy="6.5" r="2.5" stroke="currentColor" stroke-width="1.8"/><circle cx="17.5" cy="17.5" r="2.5" stroke="currentColor" stroke-width="1.8"/></svg>`;
const svgDoc     = (s=14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><polyline points="14 2 14 8 20 8" stroke="currentColor" stroke-width="1.8"/><line x1="16" y1="13" x2="8" y2="13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><line x1="16" y1="17" x2="8" y2="17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const svgBan     = (s=14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.8"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const svgTrend   = (s=14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><polyline points="17 6 23 6 23 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const svgBox     = (s=14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
const svgCheck   = (s=14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M20 6 9 17l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const svgWarning = (s=22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><line x1="12" y1="9" x2="12" y2="13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><line x1="12" y1="17" x2="12.01" y2="17" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;

/* ════════════════════════════════════════
   INIT
════════════════════════════════════════ */
window.addEventListener('DOMContentLoaded', loadDemo);
