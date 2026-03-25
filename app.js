/* =========================================================
   BudgetFlow – app.js
   ========================================================= */

// ── Constants ────────────────────────────────────────────
const EXPENSE_CATS = ['Housing','Food','Transport','Entertainment','Healthcare','Shopping','Other'];
const INCOME_CATS  = ['Salary','Freelance','Investment','Gift','Other'];
const LS_TX        = 'bf_transactions';
const LS_BUDGETS   = 'bf_budgets';

// ── State ─────────────────────────────────────────────────
let transactions = JSON.parse(localStorage.getItem(LS_TX))  || [];
let budgets      = JSON.parse(localStorage.getItem(LS_BUDGETS)) || {};
let editingId    = null;
let pendingDeleteId = null;

// current filter month (YYYY-MM)
function todayMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}
let activeMonth = todayMonth();

// ── Persist ───────────────────────────────────────────────
function saveTx()      { localStorage.setItem(LS_TX, JSON.stringify(transactions)); }
function saveBudgets() { localStorage.setItem(LS_BUDGETS, JSON.stringify(budgets)); }

// ── Helpers ───────────────────────────────────────────────
function fmt(n) {
  return new Intl.NumberFormat('en-US', { style:'currency', currency:'USD' }).format(n);
}
function txMonth(tx) { return tx.date.slice(0,7); }

function filteredTx(type='all', cat='all', month=activeMonth) {
  return transactions.filter(tx => {
    const mOk   = !month || txMonth(tx) === month;
    const tOk   = type === 'all' || tx.type === type;
    const cOk   = cat  === 'all' || tx.category === cat;
    return mOk && tOk && cOk;
  });
}

function genId() { return Date.now().toString(36) + Math.random().toString(36).slice(2); }

// ── Navigation ────────────────────────────────────────────
const sections   = { dashboard:'Dashboard', transactions:'Transactions', budgets:'Budgets' };
let activeSection = 'dashboard';

function showSection(name) {
  if (!sections[name]) return;
  activeSection = name;
  document.querySelectorAll('.section').forEach(s => s.classList.toggle('active', s.id === `section-${name}`));
  document.querySelectorAll('.nav-link').forEach(a => a.classList.toggle('active', a.dataset.section === name));
  document.getElementById('pageTitle').textContent = sections[name];
  closeSidebar();
  render();
}

function openSidebar()  { document.getElementById('sidebar').classList.add('open'); }
function closeSidebar() { document.getElementById('sidebar').classList.remove('open'); }

// ── Category select ───────────────────────────────────────
function populateCategorySelect(type) {
  const sel = document.getElementById('txCategory');
  const cats = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
  const cur  = sel.value;
  sel.innerHTML = '<option value="">Select category</option>' +
    cats.map(c => `<option value="${c}"${c===cur?' selected':''}>${c}</option>`).join('');
}

function populateFilterCategory() {
  const sel = document.getElementById('filterCategory');
  const allCats = [...new Set([...INCOME_CATS, ...EXPENSE_CATS])].sort();
  sel.innerHTML = '<option value="all">All categories</option>' +
    allCats.map(c => `<option value="${c}">${c}</option>`).join('');
}

// ── Transaction item HTML ─────────────────────────────────
function txHTML(tx, showActions=true) {
  const sign = tx.type === 'income' ? '+' : '-';
  const cls  = tx.type === 'income' ? 'tx--income' : 'tx--expense';
  const actions = showActions ? `
    <div class="tx-actions">
      <button class="btn-icon btn-edit"   data-id="${tx.id}" title="Edit">&#9998;</button>
      <button class="btn-icon btn-delete" data-id="${tx.id}" title="Delete">&#128465;</button>
    </div>` : '';
  return `
    <div class="tx-item ${cls}" data-id="${tx.id}">
      <div class="tx-cat-badge">${tx.category.slice(0,3).toUpperCase()}</div>
      <div class="tx-info">
        <span class="tx-desc">${tx.description || tx.category}</span>
        <span class="tx-meta">${tx.category} &middot; ${tx.date}</span>
      </div>
      <div class="tx-amount ${cls}">${sign}${fmt(tx.amount)}</div>
      ${actions}
    </div>`;
}

// ── Render: Dashboard ─────────────────────────────────────
function renderDashboard() {
  const txs      = filteredTx('all','all', activeMonth);
  const income   = txs.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0);
  const expenses = txs.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const balance  = income - expenses;
  const rate     = income > 0 ? Math.round((balance/income)*100) : 0;
  const incCount = txs.filter(t=>t.type==='income').length;
  const expCount = txs.filter(t=>t.type==='expense').length;

  document.getElementById('totalIncome').textContent    = fmt(income);
  document.getElementById('totalExpenses').textContent  = fmt(expenses);
  document.getElementById('currentBalance').textContent = fmt(balance);
  document.getElementById('currentBalance').className   = 'card-amount ' + (balance >= 0 ? 'positive' : 'negative');
  document.getElementById('incomeCount').textContent    = `${incCount} transaction${incCount!==1?'s':''}`;
  document.getElementById('expenseCount').textContent   = `${expCount} transaction${expCount!==1?'s':''}`;
  document.getElementById('savingsRate').textContent    = `Savings rate: ${rate}%`;

  // Month label
  const [yr,mo] = activeMonth.split('-');
  const label = new Date(yr, mo-1, 1).toLocaleString('default', {month:'long', year:'numeric'});
  document.getElementById('breakdownMonth').textContent = label;

  // Breakdown
  const expTxs = filteredTx('expense','all', activeMonth);
  const bycat  = {};
  expTxs.forEach(t => { bycat[t.category] = (bycat[t.category]||0) + t.amount; });
  const sorted = Object.entries(bycat).sort((a,b)=>b[1]-a[1]);
  const bl = document.getElementById('breakdownList');
  if (!sorted.length) {
    bl.innerHTML = '<p class="empty-msg">No expense data for this month.</p>';
  } else {
    const max = sorted[0][1];
    bl.innerHTML = sorted.map(([cat,amt]) => {
      const pct = Math.round((amt/max)*100);
      const budget = budgets[cat] || 0;
      const overBudget = budget > 0 && amt > budget;
      return `
        <div class="breakdown-item">
          <div class="breakdown-row">
            <span class="breakdown-cat">${cat}</span>
            <span class="breakdown-amt ${overBudget?'over-budget':''}">${fmt(amt)}${budget?` / ${fmt(budget)}`:''}
            </span>
          </div>
          <div class="progress-bar-wrap">
            <div class="progress-bar ${overBudget?'progress-bar--over':''}" style="width:${pct}%"></div>
          </div>
        </div>`;
    }).join('');
  }

  // Recent (last 5)
  const recent = [...transactions]
    .filter(t => txMonth(t) === activeMonth)
    .sort((a,b) => b.date.localeCompare(a.date))
    .slice(0,5);
  const rl = document.getElementById('recentList');
  rl.innerHTML = recent.length
    ? recent.map(t => txHTML(t, false)).join('')
    : '<p class="empty-msg">No transactions this month.</p>';
}

// ── Render: Transactions ──────────────────────────────────
function renderTransactions() {
  const type = document.getElementById('filterType').value;
  const cat  = document.getElementById('filterCategory').value;
  const txs  = filteredTx(type, cat, activeMonth)
    .sort((a,b) => b.date.localeCompare(a.date));

  const fl = document.getElementById('fullList');
  fl.innerHTML = txs.length
    ? txs.map(t => txHTML(t)).join('')
    : '<p class="empty-msg">No transactions match the current filters.</p>';

  const footer = document.getElementById('listFooter');
  const countEl = document.getElementById('listCount');
  if (txs.length) {
    footer.style.display = 'flex';
    countEl.textContent = `${txs.length} transaction${txs.length!==1?'s':''}`;
  } else {
    footer.style.display = 'none';
  }
}

// ── Render: Budgets ───────────────────────────────────────
function renderBudgets() {
  const grid = document.getElementById('budgetGrid');
  const expTxs = filteredTx('expense','all', activeMonth);
  const spent  = {};
  expTxs.forEach(t => { spent[t.category] = (spent[t.category]||0) + t.amount; });

  grid.innerHTML = EXPENSE_CATS.map(cat => {
    const limit   = budgets[cat] || 0;
    const used    = spent[cat]   || 0;
    const pct     = limit > 0 ? Math.min(Math.round((used/limit)*100), 100) : 0;
    const over    = limit > 0 && used > limit;
    const barCls  = over ? 'progress-bar--over' : pct >= 80 ? 'progress-bar--warn' : '';
    return `
      <div class="budget-card ${over?'budget-card--over':''}">
        <div class="budget-header">
          <span class="budget-cat">${cat}</span>
          ${limit > 0 ? `<span class="budget-status ${over?'over-budget':''}">${over?'Over budget!':pct+'% used'}</span>` : ''}
        </div>
        <div class="budget-amounts">
          <span class="budget-spent">${fmt(used)} spent</span>
          ${limit > 0 ? `<span class="budget-limit">of ${fmt(limit)}</span>` : '<span class="budget-limit">No limit set</span>'}
        </div>
        ${limit > 0 ? `
          <div class="progress-bar-wrap">
            <div class="progress-bar ${barCls}" style="width:${pct}%"></div>
          </div>` : ''}
        <div class="budget-input-row">
          <label class="sr-only" for="budget-${cat}">Budget limit for ${cat}</label>
          <input type="number" id="budget-${cat}" class="form-control form-control--sm budget-input"
                 data-cat="${cat}" placeholder="Set limit ($)" min="0" step="1"
                 value="${limit||''}" />
          <button class="btn btn--primary btn--sm budget-save" data-cat="${cat}">Save</button>
        </div>
      </div>`;
  }).join('');
}

// ── Master render ─────────────────────────────────────────
function render() {
  if (activeSection === 'dashboard')    renderDashboard();
  if (activeSection === 'transactions') renderTransactions();
  if (activeSection === 'budgets')      renderBudgets();
}

// ── Form ──────────────────────────────────────────────────
function getSelectedType() {
  return document.querySelector('input[name="txType"]:checked').value;
}

function resetForm() {
  document.getElementById('txForm').reset();
  document.getElementById('txDate').value = new Date().toISOString().slice(0,10);
  populateCategorySelect('income');
  document.getElementById('formError').textContent = '';
  document.getElementById('submitBtn').textContent  = 'Add Transaction';
  document.getElementById('cancelEdit').style.display = 'none';
  editingId = null;
}

function startEdit(id) {
  const tx = transactions.find(t=>t.id===id);
  if (!tx) return;
  editingId = id;
  showSection('transactions');
  // ensure form is visible
  const form = document.getElementById('txForm');
  form.style.display = 'grid';
  document.getElementById('toggleFormBtn').textContent = '−';

  document.querySelector(`input[name="txType"][value="${tx.type}"]`).checked = true;
  populateCategorySelect(tx.type);
  document.getElementById('txDate').value       = tx.date;
  document.getElementById('txCategory').value   = tx.category;
  document.getElementById('txAmount').value     = tx.amount;
  document.getElementById('txDesc').value       = tx.description || '';
  document.getElementById('submitBtn').textContent = 'Update Transaction';
  document.getElementById('cancelEdit').style.display = 'inline-block';
  document.getElementById('txAmount').focus();
}

// ── Delete modal ──────────────────────────────────────────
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

// ── Event listeners ───────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {

  // Set default date + month filter
  document.getElementById('txDate').value = new Date().toISOString().slice(0,10);
  document.getElementById('monthFilter').value = activeMonth;
  populateCategorySelect('income');
  populateFilterCategory();
  render();

  // Navigation
  document.addEventListener('click', e => {
    const link = e.target.closest('.nav-link');
    if (link && link.dataset.section) {
      e.preventDefault();
      showSection(link.dataset.section);
    }
  });

  document.getElementById('hamburger').addEventListener('click', openSidebar);
  document.getElementById('sidebarClose').addEventListener('click', closeSidebar);

  // Month filter
  document.getElementById('monthFilter').addEventListener('change', e => {
    activeMonth = e.target.value || todayMonth();
    render();
  });

  // Type radio → update category list
  document.querySelectorAll('input[name="txType"]').forEach(r => {
    r.addEventListener('change', () => populateCategorySelect(r.value));
  });

  // Toggle add-form
  document.getElementById('toggleFormBtn').addEventListener('click', () => {
    const form = document.getElementById('txForm');
    const btn  = document.getElementById('toggleFormBtn');
    const hidden = form.style.display === 'none';
    form.style.display = hidden ? 'grid' : 'none';
    btn.textContent = hidden ? '−' : '+';
  });

  // Submit / update transaction
  document.getElementById('txForm').addEventListener('submit', e => {
    e.preventDefault();
    const type   = getSelectedType();
    const date   = document.getElementById('txDate').value;
    const cat    = document.getElementById('txCategory').value;
    const amt    = parseFloat(document.getElementById('txAmount').value);
    const desc   = document.getElementById('txDesc').value.trim();
    const errEl  = document.getElementById('formError');

    if (!date || !cat || isNaN(amt) || amt <= 0) {
      errEl.textContent = 'Please fill in all required fields with valid values.';
      return;
    }
    errEl.textContent = '';

    if (editingId) {
      const idx = transactions.findIndex(t=>t.id===editingId);
      if (idx > -1) transactions[idx] = { id:editingId, type, date, category:cat, amount:amt, description:desc };
    } else {
      transactions.push({ id:genId(), type, date, category:cat, amount:amt, description:desc });
    }
    saveTx();
    resetForm();
    render();
  });

  // Cancel edit
  document.getElementById('cancelEdit').addEventListener('click', resetForm);

  // Filter controls
  document.getElementById('filterType').addEventListener('change', renderTransactions);
  document.getElementById('filterCategory').addEventListener('change', renderTransactions);

  // Clear all filtered
  document.getElementById('clearAllBtn').addEventListener('click', () => {
    const type = document.getElementById('filterType').value;
    const cat  = document.getElementById('filterCategory').value;
    const toRemove = filteredTx(type, cat, activeMonth).map(t=>t.id);
    transactions = transactions.filter(t => !toRemove.includes(t.id));
    saveTx();
    render();
  });

  // Transaction list clicks (edit / delete) – delegated
  document.addEventListener('click', e => {
    const editBtn = e.target.closest('.btn-edit');
    const delBtn  = e.target.closest('.btn-delete');
    if (editBtn) startEdit(editBtn.dataset.id);
    if (delBtn)  openDeleteModal(delBtn.dataset.id);
  });

  // Modal
  document.getElementById('modalCancel').addEventListener('click', closeDeleteModal);
  document.getElementById('modalConfirm').addEventListener('click', confirmDelete);
  document.getElementById('modalOverlay').addEventListener('click', e => {
    if (e.target === document.getElementById('modalOverlay')) closeDeleteModal();
  });

  // Budget save (delegated)
  document.addEventListener('click', e => {
    const saveBtn = e.target.closest('.budget-save');
    if (!saveBtn) return;
    const cat = saveBtn.dataset.cat;
    const val = parseFloat(document.getElementById(`budget-${cat}`).value);
    if (isNaN(val) || val < 0) return;
    if (val === 0) delete budgets[cat];
    else budgets[cat] = val;
    saveBudgets();
    renderBudgets();
    if (activeSection === 'dashboard') renderDashboard();
  });
});
