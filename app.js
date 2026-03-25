/* =========================================================
   BudgetFlow – app.js
   Vanilla JS, no dependencies. localStorage persistence.
   ========================================================= */

'use strict';

// ── Constants ──────────────────────────────────────────────
const EXPENSE_CATS = ['Housing','Food','Transport','Entertainment','Healthcare','Shopping','Other'];
const INCOME_CATS  = ['Salary','Freelance','Investment','Gift','Other'];
const LS_TX        = 'bf_transactions';
const LS_BUDGETS   = 'bf_budgets';

// Category colour palette (maps to --cat0..--cat9 in CSS)
const CAT_COLORS = [
  '#6366f1','#f59e0b','#10b981','#f87171',
  '#a78bfa','#38bdf8','#fb923c','#34d399',
  '#e879f9','#fbbf24'
];

function catColor(cat) {
  const all = [...EXPENSE_CATS, ...INCOME_CATS];
  const i   = all.indexOf(cat);
  return CAT_COLORS[Math.max(i,0) % CAT_COLORS.length];
}

// ── State ──────────────────────────────────────────────────
let transactions    = [];
let budgets         = {};
let editingId       = null;
let pendingDeleteId = null;

function todayMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}
let activeMonth   = todayMonth();
let activeSection = 'dashboard';

// ── Persist ────────────────────────────────────────────────
function saveTx()      { localStorage.setItem(LS_TX,      JSON.stringify(transactions)); }
function saveBudgets() { localStorage.setItem(LS_BUDGETS,  JSON.stringify(budgets));     }

function loadData() {
  try { transactions = JSON.parse(localStorage.getItem(LS_TX))      || []; } catch { transactions = []; }
  try { budgets      = JSON.parse(localStorage.getItem(LS_BUDGETS)) || {}; } catch { budgets = {};      }
}

// ── Helpers ────────────────────────────────────────────────
function fmt(n) {
  return new Intl.NumberFormat('en-US', { style:'currency', currency:'USD' }).format(n);
}

function esc(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function txMonth(tx) { return tx.date.slice(0,7); }

function genId() { return Date.now().toString(36) + Math.random().toString(36).slice(2); }

function filteredTx(type='all', cat='all', month=activeMonth) {
  return transactions.filter(tx => {
    const mOk = !month || txMonth(tx) === month;
    const tOk = type === 'all' || tx.type  === type;
    const cOk = cat  === 'all' || tx.category === cat;
    return mOk && tOk && cOk;
  });
}

// ── Navigation ─────────────────────────────────────────────
const SECTION_TITLES = { dashboard:'Dashboard', transactions:'Transactions', budgets:'Budgets' };

function showSection(name) {
  if (!SECTION_TITLES[name]) return;
  activeSection = name;
  document.querySelectorAll('.section').forEach(s =>
    s.classList.toggle('active', s.id === `section-${name}`)
  );
  document.querySelectorAll('.nav-link').forEach(a =>
    a.classList.toggle('active', a.dataset.section === name)
  );
  document.getElementById('pageTitle').textContent = SECTION_TITLES[name];
  closeSidebar();
  render();
}

function openSidebar()  { document.getElementById('sidebar').classList.add('open');    }
function closeSidebar() { document.getElementById('sidebar').classList.remove('open'); }

// ── Category selects ───────────────────────────────────────
function populateCategorySelect(type) {
  const sel  = document.getElementById('txCategory');
  const cats = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
  const cur  = sel.value;
  sel.innerHTML = '<option value="">Select category</option>' +
    cats.map(c => `<option value="${c}"${c===cur?' selected':''}>${c}</option>`).join('');
}

function populateFilterCategory() {
  const sel     = document.getElementById('filterCategory');
  const allCats = [...new Set([...INCOME_CATS, ...EXPENSE_CATS])].sort();
  const cur     = sel.value;
  sel.innerHTML = '<option value="all">All categories</option>' +
    allCats.map(c =>
      `<option value="${c}"${c===cur?' selected':''}>${c}</option>`
    ).join('');
}

// ── Transaction item HTML ──────────────────────────────────
function txItemHTML(tx, showActions) {
  const sign     = tx.type === 'income' ? '+' : '\u2212';
  const typeKey  = tx.type === 'income' ? 'income' : 'expense';
  const badge    = esc(tx.category.slice(0,3).toUpperCase());
  const desc     = esc(tx.description || tx.category);
  const meta     = `${esc(tx.category)} &middot; ${esc(tx.date)}`;
  const amtClass = `tx-amount tx-amount--${typeKey}`;

  const actions = showActions ? `
    <div class="tx-actions">
      <button class="btn-edit"   data-id="${tx.id}" title="Edit">&#9998;</button>
      <button class="btn-delete" data-id="${tx.id}" title="Delete">&#215;</button>
    </div>` : '';

  return `
    <div class="tx-item" data-id="${tx.id}">
      <div class="tx-icon tx-icon--${typeKey}">${badge}</div>
      <div class="tx-info">
        <div class="tx-desc">${desc}</div>
        <div class="tx-meta">${meta}</div>
      </div>
      <div class="tx-right">
        <span class="${amtClass}">${sign}${fmt(tx.amount)}</span>
        ${actions}
      </div>
    </div>`;
}

// ── Render: Dashboard ──────────────────────────────────────
function renderDashboard() {
  const txs      = filteredTx('all','all', activeMonth);
  const income   = txs.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount, 0);
  const expenses = txs.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount, 0);
  const balance  = income - expenses;
  const rate     = income > 0 ? Math.round((balance/income)*100) : 0;

  document.getElementById('totalIncome').textContent    = fmt(income);
  document.getElementById('totalExpenses').textContent  = fmt(expenses);

  const balEl = document.getElementById('currentBalance');
  balEl.textContent  = fmt(balance);
  balEl.style.color  = balance < 0 ? 'var(--clr-expense)' : 'var(--clr-balance)';

  const incCount = txs.filter(t=>t.type==='income').length;
  const expCount = txs.filter(t=>t.type==='expense').length;
  document.getElementById('incomeCount').textContent  = `${incCount} transaction${incCount!==1?'s':''}`;
  document.getElementById('expenseCount').textContent = `${expCount} transaction${expCount!==1?'s':''}`;
  document.getElementById('savingsRate').textContent  = `Savings rate: ${rate}%`;

  // Month label
  const [yr, mo] = activeMonth.split('-');
  const label = new Date(+yr, +mo-1, 1).toLocaleString('default', {month:'long', year:'numeric'});
  document.getElementById('breakdownMonth').textContent = label;

  // Category breakdown
  const expTxs = filteredTx('expense','all', activeMonth);
  const bycat  = {};
  expTxs.forEach(t => { bycat[t.category] = (bycat[t.category]||0) + t.amount; });
  const sorted = Object.entries(bycat).sort((a,b) => b[1]-a[1]);
  const total  = expTxs.reduce((s,t) => s+t.amount, 0);
  const bl     = document.getElementById('breakdownList');

  if (!sorted.length) {
    bl.innerHTML = '<p class="empty-msg">No expense data for this month.</p>';
  } else {
    bl.innerHTML = sorted.map(([cat, amt]) => {
      const pct    = total > 0 ? Math.round((amt/total)*100) : 0;
      const color  = catColor(cat);
      const limit  = budgets[cat] || 0;
      const over   = limit > 0 && amt > limit;
      const limitTxt = limit > 0 ? ` <span class="breakdown-limit${over?' breakdown-limit--over':''}">/ ${fmt(limit)}</span>` : '';

      return `
        <div class="breakdown-item">
          <div class="breakdown-row">
            <span class="breakdown-cat">
              <span class="cat-dot" style="background:${color}"></span>
              ${esc(cat)}
            </span>
            <span class="breakdown-amount${over?' breakdown-amount--over':''}">${fmt(amt)}${limitTxt}</span>
          </div>
          <div class="breakdown-row" style="gap:10px">
            <div class="bar-track" style="flex:1">
              <div class="bar-fill" style="width:${pct}%;background:${color}"></div>
            </div>
            <span class="breakdown-pct">${pct}%</span>
          </div>
        </div>`;
    }).join('');
  }

  // Recent transactions (last 5)
  const recent = [...transactions]
    .filter(t => txMonth(t) === activeMonth)
    .sort((a,b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const rl = document.getElementById('recentList');
  rl.innerHTML = recent.length
    ? recent.map(t => txItemHTML(t, false)).join('')
    : '<p class="empty-msg">No transactions this month.</p>';
}

// ── Render: Transactions ───────────────────────────────────
function renderTransactions() {
  const type = document.getElementById('filterType').value;
  const cat  = document.getElementById('filterCategory').value;
  const txs  = filteredTx(type, cat, activeMonth)
    .slice().sort((a,b) => b.date.localeCompare(a.date));

  const fl = document.getElementById('fullList');
  fl.innerHTML = txs.length
    ? txs.map(t => txItemHTML(t, true)).join('')
    : '<p class="empty-msg">No transactions match the current filters.</p>';

  const footer  = document.getElementById('listFooter');
  const countEl = document.getElementById('listCount');
  if (txs.length) {
    footer.style.display = 'flex';
    countEl.textContent  = `${txs.length} transaction${txs.length!==1?'s':''}`;
  } else {
    footer.style.display = 'none';
  }
}

// ── Render: Budgets ────────────────────────────────────────
function renderBudgets() {
  const grid   = document.getElementById('budgetGrid');
  const expTxs = filteredTx('expense','all', activeMonth);
  const spent  = {};
  expTxs.forEach(t => { spent[t.category] = (spent[t.category]||0) + t.amount; });

  grid.innerHTML = EXPENSE_CATS.map((cat, i) => {
    const limit  = budgets[cat] || 0;
    const used   = spent[cat]  || 0;
    const color  = CAT_COLORS[i % CAT_COLORS.length];
    const pct    = limit > 0 ? Math.min(Math.round((used/limit)*100), 100) : 0;
    const rawPct = limit > 0 ? Math.round((used/limit)*100) : 0;
    const over   = limit > 0 && used > limit;
    const barMod = over ? 'budget-bar-fill--over' : pct >= 80 ? 'budget-bar-fill--warning' : 'budget-bar-fill--ok';
    const pctMod = over ? 'budget-pct--over'      : pct >= 80 ? 'budget-pct--warning'       : 'budget-pct--ok';
    const pctLbl = limit > 0 ? `${rawPct}%` : '\u2014';

    return `
      <div class="budget-card">
        <div class="budget-card-header">
          <div class="budget-cat-name">
            <span class="cat-dot" style="background:${color}"></span>
            ${esc(cat)}
          </div>
          <span class="budget-pct ${pctMod}">${pctLbl}</span>
        </div>
        <div class="budget-bar-track">
          <div class="budget-bar-fill ${barMod}" style="width:${pct}%"></div>
        </div>
        <div class="budget-input-row">
          <label for="budget-${cat}">Limit $</label>
          <input type="number" id="budget-${cat}" class="budget-input"
                 data-cat="${cat}" placeholder="No limit"
                 min="0" step="1" value="${limit||''}" />
          <span class="budget-spent">${fmt(used)} spent</span>
        </div>
      </div>`;
  }).join('');

  // Budget input – save on change
  grid.querySelectorAll('.budget-input').forEach(inp => {
    inp.addEventListener('change', e => {
      const cat = e.target.dataset.cat;
      const val = parseFloat(e.target.value);
      if (isNaN(val) || val <= 0) delete budgets[cat];
      else budgets[cat] = val;
      saveBudgets();
      renderBudgets();
      if (activeSection === 'dashboard') renderDashboard();
    });
  });
}

// ── Master render ──────────────────────────────────────────
function render() {
  if (activeSection === 'dashboard')    renderDashboard();
  if (activeSection === 'transactions') renderTransactions();
  if (activeSection === 'budgets')      renderBudgets();
}

// ── Form helpers ───────────────────────────────────────────
function getSelectedType() {
  return document.querySelector('input[name="txType"]:checked').value;
}

function resetForm() {
  document.getElementById('txForm').reset();
  document.getElementById('txDate').value = new Date().toISOString().slice(0,10);
  // Default to income radio
  const incomeRadio = document.querySelector('input[name="txType"][value="income"]');
  if (incomeRadio) incomeRadio.checked = true;
  populateCategorySelect('income');
  document.getElementById('formError').textContent          = '';
  document.getElementById('submitBtn').textContent          = 'Add Transaction';
  document.getElementById('cancelEdit').style.display       = 'none';
  editingId = null;
}

function startEdit(id) {
  const tx = transactions.find(t => t.id === id);
  if (!tx) return;
  editingId = id;
  showSection('transactions');

  // Make sure form is visible
  const formEl  = document.getElementById('txForm');
  const toggleBtn = document.getElementById('toggleFormBtn');
  formEl.style.display      = 'grid';
  if (toggleBtn) toggleBtn.textContent = '\u2212';

  const radio = document.querySelector(`input[name="txType"][value="${tx.type}"]`);
  if (radio) radio.checked = true;
  populateCategorySelect(tx.type);

  document.getElementById('txDate').value     = tx.date;
  document.getElementById('txCategory').value = tx.category;
  document.getElementById('txAmount').value   = tx.amount;
  document.getElementById('txDesc').value     = tx.description || '';

  document.getElementById('submitBtn').textContent   = 'Update Transaction';
  document.getElementById('cancelEdit').style.display = 'inline-block';
  document.getElementById('txAmount').focus();
}

// ── Delete modal ───────────────────────────────────────────
function openDeleteModal(id) {
  pendingDeleteId = id;
  document.getElementById('modalOverlay').classList.add('open');
}

function closeDeleteModal() {
  pendingDeleteId = null;
  document.getElementById('modalOverlay').classList.remove('open');
}

function confirmDelete() {
  if (!pendingDeleteId) return;
  transactions = transactions.filter(t => t.id !== pendingDeleteId);
  saveTx();
  closeDeleteModal();
  render();
}

// ── Init & Event Listeners ─────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadData();

  // Defaults
  document.getElementById('txDate').value      = new Date().toISOString().slice(0,10);
  document.getElementById('monthFilter').value = activeMonth;
  populateCategorySelect('income');
  populateFilterCategory();

  render();
  showSection('dashboard');

  // ---- Navigation (sidebar + "View all" style links) ----
  document.addEventListener('click', e => {
    const link = e.target.closest('.nav-link');
    if (link && link.dataset.section) {
      e.preventDefault();
      showSection(link.dataset.section);
    }
  });

  document.getElementById('hamburger').addEventListener('click', openSidebar);
  document.getElementById('sidebarClose').addEventListener('click', closeSidebar);

  // Close sidebar when clicking outside on mobile
  document.addEventListener('click', e => {
    const sb = document.getElementById('sidebar');
    if (sb.classList.contains('open') &&
        !sb.contains(e.target) &&
        e.target.id !== 'hamburger') {
      closeSidebar();
    }
  });

  // ---- Month filter ----
  document.getElementById('monthFilter').addEventListener('change', e => {
    activeMonth = e.target.value || todayMonth();
    render();
  });

  // ---- Type radio → update category list ----
  document.querySelectorAll('input[name="txType"]').forEach(r => {
    r.addEventListener('change', () => populateCategorySelect(r.value));
  });

  // ---- Collapse / expand add-form ----
  const toggleFormBtn = document.getElementById('toggleFormBtn');
  const txFormEl      = document.getElementById('txForm');
  if (toggleFormBtn && txFormEl) {
    toggleFormBtn.addEventListener('click', () => {
      const hidden = txFormEl.style.display === 'none';
      txFormEl.style.display   = hidden ? 'grid' : 'none';
      toggleFormBtn.textContent = hidden ? '\u2212' : '+';
    });
  }

  // ---- Submit / update transaction ----
  document.getElementById('txForm').addEventListener('submit', e => {
    e.preventDefault();
    const type  = getSelectedType();
    const date  = document.getElementById('txDate').value;
    const cat   = document.getElementById('txCategory').value;
    const amt   = parseFloat(document.getElementById('txAmount').value);
    const desc  = document.getElementById('txDesc').value.trim();
    const errEl = document.getElementById('formError');

    if (!date) { errEl.textContent = 'Please select a date.'; return; }
    if (!cat)  { errEl.textContent = 'Please choose a category.'; return; }
    if (isNaN(amt) || amt <= 0) { errEl.textContent = 'Enter a valid amount greater than 0.'; return; }

    errEl.textContent = '';

    if (editingId) {
      const idx = transactions.findIndex(t => t.id === editingId);
      if (idx > -1) {
        transactions[idx] = { id: editingId, type, date, category: cat, amount: amt, description: desc };
      }
    } else {
      transactions.push({ id: genId(), type, date, category: cat, amount: amt, description: desc });
    }

    saveTx();
    resetForm();
    render();

    // Brief success flash on button
    const btn = document.getElementById('submitBtn');
    btn.textContent = '\u2713 Saved!';
    btn.disabled    = true;
    setTimeout(() => {
      btn.textContent = 'Add Transaction';
      btn.disabled    = false;
    }, 1200);
  });

  // ---- Cancel edit ----
  document.getElementById('cancelEdit').addEventListener('click', resetForm);

  // ---- Filters ----
  document.getElementById('filterType').addEventListener('change', renderTransactions);
  document.getElementById('filterCategory').addEventListener('change', renderTransactions);

  // ---- Clear all filtered ----
  document.getElementById('clearAllBtn').addEventListener('click', () => {
    const type = document.getElementById('filterType').value;
    const cat  = document.getElementById('filterCategory').value;
    const ids  = new Set(filteredTx(type, cat, activeMonth).map(t => t.id));
    if (!ids.size) return;
    if (!confirm(`Delete ${ids.size} transaction${ids.size!==1?'s':''}? This cannot be undone.`)) return;
    transactions = transactions.filter(t => !ids.has(t.id));
    saveTx();
    render();
  });

  // ---- Transaction list actions (edit / delete) – delegated ----
  document.addEventListener('click', e => {
    const editBtn = e.target.closest('.btn-edit');
    const delBtn  = e.target.closest('.btn-delete');
    if (editBtn) startEdit(editBtn.dataset.id);
    if (delBtn)  openDeleteModal(delBtn.dataset.id);
  });

  // ---- Delete modal ----
  document.getElementById('modalCancel').addEventListener('click', closeDeleteModal);
  document.getElementById('modalConfirm').addEventListener('click', confirmDelete);
  document.getElementById('modalOverlay').addEventListener('click', e => {
    if (e.target === document.getElementById('modalOverlay')) closeDeleteModal();
  });

  // ---- Keyboard shortcut: Escape closes modal / sidebar ----
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeDeleteModal();
      closeSidebar();
    }
  });
});
