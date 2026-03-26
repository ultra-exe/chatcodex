/* =========================================================
   BudgetFlow – app.js
   Robinhood-style with sound + animation feedback
   ========================================================= */

'use strict';

// ── Constants ──────────────────────────────────────────────
const EXPENSE_CATS = ['Housing','Food','Transport','Entertainment','Healthcare','Shopping','Other'];
const INCOME_CATS  = ['Salary','Freelance','Investment','Gift','Other'];
const LS_TX        = 'bf_transactions';
const LS_BUDGETS   = 'bf_budgets';

const CAT_COLORS = [
  '#00c805','#f5c518','#00b4d8','#ff5000',
  '#a78bfa','#38bdf8','#fb923c','#34d399',
  '#e879f9','#fbbf24'
];

function catColor(cat) {
  const all = [...EXPENSE_CATS, ...INCOME_CATS];
  const i   = all.indexOf(cat);
  return CAT_COLORS[Math.max(i, 0) % CAT_COLORS.length];
}

// ── State ──────────────────────────────────────────────────
let transactions    = [];
let budgets         = {};
let editingId       = null;
let pendingDeleteId = null;
let soundEnabled    = true;

function todayMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}
let activeMonth   = todayMonth();
let activeSection = 'dashboard';

// ── Persist ────────────────────────────────────────────────
function saveTx()      { localStorage.setItem(LS_TX,      JSON.stringify(transactions)); }
function saveBudgets() { localStorage.setItem(LS_BUDGETS, JSON.stringify(budgets));      }

function loadData() {
  try { transactions = JSON.parse(localStorage.getItem(LS_TX))      || []; } catch { transactions = []; }
  try { budgets      = JSON.parse(localStorage.getItem(LS_BUDGETS)) || {}; } catch { budgets = {};      }
  try { soundEnabled = JSON.parse(localStorage.getItem('bf_sound') ?? 'true'); } catch { soundEnabled = true; }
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

function txMonth(tx) { return tx.date.slice(0, 7); }
function genId()     { return Date.now().toString(36) + Math.random().toString(36).slice(2); }

function filteredTx(type = 'all', cat = 'all', month = activeMonth) {
  return transactions.filter(tx => {
    const mOk = !month || txMonth(tx) === month;
    const tOk = type === 'all' || tx.type     === type;
    const cOk = cat  === 'all' || tx.category === cat;
    return mOk && tOk && cOk;
  });
}

// ── Sound Engine (Web Audio API) ───────────────────────────
const Sound = (() => {
  let ctx = null;

  function getCtx() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function note(freq, start, dur, vol = 0.25, type = 'sine') {
    const ac   = getCtx();
    const osc  = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  function play(fn) {
    if (!soundEnabled) return;
    try { fn(); } catch (_) { /* AudioContext not available */ }
  }

  return {
    // Income added → cheerful C-E-G arpeggio
    incomeAdded() {
      play(() => {
        const t = getCtx().currentTime;
        note(523.25, t,       0.18, 0.28);
        note(659.25, t + 0.1, 0.18, 0.28);
        note(783.99, t + 0.2, 0.28, 0.32);
      });
    },

    // Expense within budget → soft neutral tick
    expenseOk() {
      play(() => {
        const t = getCtx().currentTime;
        note(440, t, 0.08, 0.14, 'triangle');
      });
    },

    // Expense approaching limit (80-99%) → descending warning
    expenseWarning() {
      play(() => {
        const t = getCtx().currentTime;
        note(392, t,       0.14, 0.22);
        note(330, t + 0.14, 0.18, 0.22);
      });
    },

    // Expense over budget → dissonant three-buzz deterrent
    expenseOverBudget() {
      play(() => {
        const t = getCtx().currentTime;
        note(200, t,       0.09, 0.35, 'sawtooth');
        note(188, t + 0.05, 0.09, 0.35, 'sawtooth');
        note(200, t + 0.2,  0.09, 0.35, 'sawtooth');
        note(188, t + 0.25, 0.09, 0.35, 'sawtooth');
      });
    },

    // Transaction deleted → soft descending fade
    deleted() {
      play(() => {
        const t = getCtx().currentTime;
        note(330, t,       0.08, 0.18, 'triangle');
        note(247, t + 0.09, 0.12, 0.14, 'triangle');
      });
    },

    // Budget limit saved → confirmation ping
    budgetSaved() {
      play(() => {
        const t = getCtx().currentTime;
        note(880,  t,      0.1, 0.2, 'sine');
        note(1047, t + 0.1, 0.15, 0.2, 'sine');
      });
    },
  };
})();

// ── Particle System ────────────────────────────────────────
const Particles = (() => {
  const canvas = document.getElementById('particleCanvas');
  const ctx    = canvas.getContext('2d');
  let   parts  = [];
  let   animId = null;

  function resize() {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  window.addEventListener('resize', resize);
  resize();

  function burst(x, y, color, count = 24) {
    resize();
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 7 + 2;
      parts.push({
        x, y,
        vx:    Math.cos(angle) * speed,
        vy:    Math.sin(angle) * speed - 3.5,
        life:  1,
        decay: Math.random() * 0.022 + 0.014,
        size:  Math.random() * 6 + 3,
        color,
        shape: Math.random() > 0.5 ? 'circle' : 'rect',
        rot:   Math.random() * Math.PI * 2,
        rotV:  (Math.random() - 0.5) * 0.3,
      });
    }
    if (!animId) loop();
  }

  function loop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    parts = parts.filter(p => p.life > 0);

    parts.forEach(p => {
      p.x   += p.vx;
      p.y   += p.vy;
      p.vy  += 0.18;
      p.vx  *= 0.98;
      p.life -= p.decay;
      p.rot  += p.rotV;

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle   = p.color;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);

      if (p.shape === 'rect') {
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    if (parts.length > 0) {
      animId = requestAnimationFrame(loop);
    } else {
      animId = null;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  // Get center coords of a DOM element
  function burstFromEl(el, color, count) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, color, count);
  }

  return { burst, burstFromEl };
})();

// ── Screen Flash ───────────────────────────────────────────
function screenFlash(type) {
  const el = document.getElementById('screenFlash');
  el.className = `flash-${type}`;
  el.style.opacity = '1';
  setTimeout(() => { el.style.opacity = '0'; }, 180);
  setTimeout(() => { el.className = ''; }, 700);
}

// ── Toast Notifications ────────────────────────────────────
function toast(msg, type = 'neutral') {
  const container = document.getElementById('toastContainer');
  const icons = { success: '✓', warning: '⚠', danger: '✕', neutral: '·' };
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.innerHTML = `<span class="toast-icon">${icons[type] || '·'}</span><span>${esc(msg)}</span>`;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.add('toast--visible'));
  setTimeout(() => {
    el.classList.remove('toast--visible');
    setTimeout(() => el.remove(), 320);
  }, 3200);
}

// ── Animated Number Count-up ───────────────────────────────
function animateNumber(el, toVal, duration = 500) {
  const fromVal = parseFloat(el.dataset.raw || '0');
  if (fromVal === toVal) return;
  el.dataset.raw = toVal;

  const start = performance.now();
  const diff  = toVal - fromVal;

  function step(now) {
    const p    = Math.min((now - start) / duration, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    const cur  = fromVal + diff * ease;
    el.textContent = fmt(cur);
    if (p < 1) requestAnimationFrame(step);
    else        el.textContent = fmt(toVal);
  }

  requestAnimationFrame(step);
}

// ── Budget Feedback ────────────────────────────────────────
// Returns 'ok' | 'warning' | 'over'
function getBudgetStatus(cat, newAmount) {
  const limit = budgets[cat];
  if (!limit || limit <= 0) return 'ok';
  const pct = (newAmount / limit) * 100;
  if (pct > 100)  return 'over';
  if (pct >= 80)  return 'warning';
  return 'ok';
}

function triggerExpenseFeedback(cat, totalSpentAfter, submitBtn) {
  const status = getBudgetStatus(cat, totalSpentAfter);
  const limit  = budgets[cat];

  if (status === 'over') {
    Sound.expenseOverBudget();
    screenFlash('red');
    const heroEl = document.getElementById('currentBalance');
    if (heroEl) heroEl.classList.add('shake');
    setTimeout(() => heroEl && heroEl.classList.remove('shake'), 600);
    toast(`Over budget on ${cat}! ${fmt(totalSpentAfter)} / ${fmt(limit)}`, 'danger');
    Particles.burstFromEl(submitBtn, '#ff5000', 14);
  } else if (status === 'warning') {
    Sound.expenseWarning();
    toast(`Heads up — ${Math.round((totalSpentAfter/limit)*100)}% of your ${cat} budget used`, 'warning');
  } else {
    Sound.expenseOk();
  }
}

// ── Navigation ─────────────────────────────────────────────
const SECTION_TITLES = { dashboard: 'Dashboard', transactions: 'Transactions', budgets: 'Budgets' };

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
    cats.map(c => `<option value="${c}"${c === cur ? ' selected' : ''}>${c}</option>`).join('');
}

function populateFilterCategory() {
  const sel     = document.getElementById('filterCategory');
  const allCats = [...new Set([...INCOME_CATS, ...EXPENSE_CATS])].sort();
  const cur     = sel.value;
  sel.innerHTML = '<option value="all">All categories</option>' +
    allCats.map(c =>
      `<option value="${c}"${c === cur ? ' selected' : ''}>${c}</option>`
    ).join('');
}

// ── Transaction item HTML ──────────────────────────────────
function txItemHTML(tx, showActions, isNew = false) {
  const sign     = tx.type === 'income' ? '+' : '\u2212';
  const typeKey  = tx.type === 'income' ? 'income' : 'expense';
  const badge    = esc(tx.category.slice(0, 3).toUpperCase());
  const desc     = esc(tx.description || tx.category);
  const meta     = `${esc(tx.category)} &middot; ${esc(tx.date)}`;
  const newClass = isNew ? ' tx-new' : '';

  const actions = showActions ? `
    <div class="tx-actions">
      <button class="btn-edit"   data-id="${tx.id}" title="Edit">&#9998;</button>
      <button class="btn-delete" data-id="${tx.id}" title="Delete">&#215;</button>
    </div>` : '';

  return `
    <div class="tx-item${newClass}" data-id="${tx.id}">
      <div class="tx-icon tx-icon--${typeKey}">${badge}</div>
      <div class="tx-info">
        <div class="tx-desc">${desc}</div>
        <div class="tx-meta">${meta}</div>
      </div>
      <div class="tx-right">
        <span class="tx-amount tx-amount--${typeKey}">${sign}${fmt(tx.amount)}</span>
        ${actions}
      </div>
    </div>`;
}

// ── Render: Dashboard ──────────────────────────────────────
let lastBalance = null;

function renderDashboard() {
  const txs      = filteredTx('all', 'all', activeMonth);
  const income   = txs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expenses = txs.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const balance  = income - expenses;
  const rate     = income > 0 ? Math.round((balance / income) * 100) : 0;

  // Hero balance
  const heroEl = document.getElementById('currentBalance');
  animateNumber(heroEl, balance);
  heroEl.classList.toggle('positive', balance > 0);
  heroEl.classList.toggle('negative', balance < 0);

  // Hero meta
  const savingsAmt = Math.max(balance, 0);
  document.getElementById('heroSavingsAmt').textContent  = `${fmt(savingsAmt)} saved`;
  document.getElementById('heroSavingsRate').textContent = `${rate}% savings rate`;

  const [yr, mo] = activeMonth.split('-');
  const label = new Date(+yr, +mo - 1, 1).toLocaleString('default', { month: 'long', year: 'numeric' });
  document.getElementById('heroMonth').textContent       = label;
  document.getElementById('breakdownMonth').textContent  = label;

  // Cards
  const incCount = txs.filter(t => t.type === 'income').length;
  const expCount = txs.filter(t => t.type === 'expense').length;

  animateNumber(document.getElementById('totalIncome'),   income);
  animateNumber(document.getElementById('totalExpenses'), expenses);
  document.getElementById('incomeCount').textContent  = `${incCount} transaction${incCount !== 1 ? 's' : ''}`;
  document.getElementById('expenseCount').textContent = `${expCount} transaction${expCount !== 1 ? 's' : ''}`;

  lastBalance = balance;

  // Breakdown
  const expTxs = filteredTx('expense', 'all', activeMonth);
  const bycat  = {};
  expTxs.forEach(t => { bycat[t.category] = (bycat[t.category] || 0) + t.amount; });
  const sorted = Object.entries(bycat).sort((a, b) => b[1] - a[1]);
  const total  = expTxs.reduce((s, t) => s + t.amount, 0);
  const bl     = document.getElementById('breakdownList');

  if (!sorted.length) {
    bl.innerHTML = '<p class="empty-msg">No expense data for this month.</p>';
  } else {
    bl.innerHTML = sorted.map(([cat, amt], idx) => {
      const pct   = total > 0 ? Math.round((amt / total) * 100) : 0;
      const color = catColor(cat);
      const limit = budgets[cat] || 0;
      const over  = limit > 0 && amt > limit;
      const limitTxt = limit > 0
        ? ` <span class="breakdown-limit${over ? ' breakdown-limit--over' : ''}">/ ${fmt(limit)}</span>`
        : '';

      return `
        <div class="breakdown-item" style="animation-delay:${idx * 0.04}s">
          <div class="breakdown-row">
            <span class="breakdown-cat">
              <span class="cat-dot" style="background:${color}"></span>
              ${esc(cat)}
            </span>
            <span class="breakdown-amount${over ? ' breakdown-amount--over' : ''}">${fmt(amt)}${limitTxt}</span>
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

  // Recent (last 5)
  const recent = [...transactions]
    .filter(t => txMonth(t) === activeMonth)
    .sort((a, b) => b.date.localeCompare(a.date))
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
    .slice().sort((a, b) => b.date.localeCompare(a.date));

  const fl = document.getElementById('fullList');
  fl.innerHTML = txs.length
    ? txs.map(t => txItemHTML(t, true)).join('')
    : '<p class="empty-msg">No transactions match the current filters.</p>';

  const footer  = document.getElementById('listFooter');
  const countEl = document.getElementById('listCount');
  if (txs.length) {
    footer.style.display = 'flex';
    countEl.textContent  = `${txs.length} transaction${txs.length !== 1 ? 's' : ''}`;
  } else {
    footer.style.display = 'none';
  }
}

// ── Render: Budgets ────────────────────────────────────────
function renderBudgets() {
  const grid   = document.getElementById('budgetGrid');
  const expTxs = filteredTx('expense', 'all', activeMonth);
  const spent  = {};
  expTxs.forEach(t => { spent[t.category] = (spent[t.category] || 0) + t.amount; });

  grid.innerHTML = EXPENSE_CATS.map((cat, i) => {
    const limit  = budgets[cat] || 0;
    const used   = spent[cat]  || 0;
    const color  = CAT_COLORS[i % CAT_COLORS.length];
    const pct    = limit > 0 ? Math.min(Math.round((used / limit) * 100), 100) : 0;
    const rawPct = limit > 0 ? Math.round((used / limit) * 100) : 0;
    const over   = limit > 0 && used > limit;
    const barMod = over ? 'budget-bar-fill--over' : pct >= 80 ? 'budget-bar-fill--warning' : 'budget-bar-fill--ok';
    const pctMod = over ? 'budget-pct--over'      : pct >= 80 ? 'budget-pct--warning'       : 'budget-pct--ok';
    const pctLbl = limit > 0 ? `${rawPct}%` : '\u2014';

    return `
      <div class="budget-card${over ? ' over' : ''}">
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
                 min="0" step="1" value="${limit || ''}" />
          <span class="budget-spent">${fmt(used)} spent</span>
        </div>
      </div>`;
  }).join('');

  grid.querySelectorAll('.budget-input').forEach(inp => {
    inp.addEventListener('change', e => {
      const cat = e.target.dataset.cat;
      const val = parseFloat(e.target.value);
      if (isNaN(val) || val <= 0) delete budgets[cat];
      else budgets[cat] = val;
      saveBudgets();
      Sound.budgetSaved();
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
  document.getElementById('txDate').value = new Date().toISOString().slice(0, 10);
  const incomeRadio = document.querySelector('input[name="txType"][value="income"]');
  if (incomeRadio) incomeRadio.checked = true;
  populateCategorySelect('income');
  document.getElementById('formError').textContent     = '';
  document.getElementById('submitBtn').textContent     = 'Add Transaction';
  document.getElementById('cancelEdit').style.display  = 'none';
  editingId = null;
}

function startEdit(id) {
  const tx = transactions.find(t => t.id === id);
  if (!tx) return;
  editingId = id;
  showSection('transactions');

  const formEl    = document.getElementById('txForm');
  const toggleBtn = document.getElementById('toggleFormBtn');
  formEl.style.display    = 'grid';
  if (toggleBtn) toggleBtn.textContent = '\u2212';

  const radio = document.querySelector(`input[name="txType"][value="${tx.type}"]`);
  if (radio) radio.checked = true;
  populateCategorySelect(tx.type);

  document.getElementById('txDate').value     = tx.date;
  document.getElementById('txCategory').value = tx.category;
  document.getElementById('txAmount').value   = tx.amount;
  document.getElementById('txDesc').value     = tx.description || '';

  document.getElementById('submitBtn').textContent    = 'Update Transaction';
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
  Sound.deleted();
  toast('Transaction removed', 'neutral');
  closeDeleteModal();
  render();
}

// ── Sound toggle UI ────────────────────────────────────────
function updateSoundToggleUI() {
  const btn  = document.getElementById('soundToggle');
  const span = btn.querySelector('span');
  const svg  = document.getElementById('soundIcon');

  if (soundEnabled) {
    btn.classList.add('active');
    span.textContent = 'Sound On';
    svg.innerHTML = `
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>`;
  } else {
    btn.classList.remove('active');
    span.textContent = 'Sound Off';
    svg.innerHTML = `
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
      <line x1="23" y1="9" x2="17" y2="15"/>
      <line x1="17" y1="9" x2="23" y2="15"/>`;
  }
}

// ── Init & Event Listeners ─────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadData();

  document.getElementById('txDate').value      = new Date().toISOString().slice(0, 10);
  document.getElementById('monthFilter').value = activeMonth;
  populateCategorySelect('income');
  populateFilterCategory();
  updateSoundToggleUI();

  render();
  showSection('dashboard');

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

  document.addEventListener('click', e => {
    const sb = document.getElementById('sidebar');
    if (sb.classList.contains('open') &&
        !sb.contains(e.target) &&
        e.target.id !== 'hamburger') {
      closeSidebar();
    }
  });

  // Month filter
  document.getElementById('monthFilter').addEventListener('change', e => {
    activeMonth = e.target.value || todayMonth();
    render();
  });

  // Type radio → update category list
  document.querySelectorAll('input[name="txType"]').forEach(r => {
    r.addEventListener('change', () => populateCategorySelect(r.value));
  });

  // Collapse / expand add-form
  const toggleFormBtn = document.getElementById('toggleFormBtn');
  const txFormEl      = document.getElementById('txForm');
  if (toggleFormBtn && txFormEl) {
    toggleFormBtn.addEventListener('click', () => {
      const hidden = txFormEl.style.display === 'none';
      txFormEl.style.display    = hidden ? 'grid' : 'none';
      toggleFormBtn.textContent = hidden ? '\u2212' : '+';
    });
  }

  // Submit / update transaction
  document.getElementById('txForm').addEventListener('submit', e => {
    e.preventDefault();
    const type  = getSelectedType();
    const date  = document.getElementById('txDate').value;
    const cat   = document.getElementById('txCategory').value;
    const amt   = parseFloat(document.getElementById('txAmount').value);
    const desc  = document.getElementById('txDesc').value.trim();
    const errEl = document.getElementById('formError');
    const btn   = document.getElementById('submitBtn');

    if (!date)              { errEl.textContent = 'Please select a date.'; return; }
    if (!cat)               { errEl.textContent = 'Please choose a category.'; return; }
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
    render();

    // ── Behavioral feedback ────────────────────────────────
    if (type === 'income') {
      Sound.incomeAdded();
      Particles.burstFromEl(btn, '#00c805', 28);
      screenFlash('green');
      toast(`+${fmt(amt)} income recorded`, 'success');

      // Pulse the income card
      const incomeCard = document.querySelector('.card--income');
      if (incomeCard) {
        incomeCard.classList.add('pulse-green');
        setTimeout(() => incomeCard.classList.remove('pulse-green'), 700);
      }
    } else {
      // Calculate total spent in this category this month after the transaction
      const totalSpent = filteredTx('expense', 'all', activeMonth)
        .filter(t => t.category === cat)
        .reduce((s, t) => s + t.amount, 0);

      triggerExpenseFeedback(cat, totalSpent, btn);
    }

    resetForm();

    // Brief success confirmation on button
    btn.textContent = '\u2713 Saved!';
    btn.disabled    = true;
    setTimeout(() => {
      btn.textContent = 'Add Transaction';
      btn.disabled    = false;
    }, 1100);
  });

  // Cancel edit
  document.getElementById('cancelEdit').addEventListener('click', resetForm);

  // Filters
  document.getElementById('filterType').addEventListener('change', renderTransactions);
  document.getElementById('filterCategory').addEventListener('change', renderTransactions);

  // Clear all filtered
  document.getElementById('clearAllBtn').addEventListener('click', () => {
    const type = document.getElementById('filterType').value;
    const cat  = document.getElementById('filterCategory').value;
    const ids  = new Set(filteredTx(type, cat, activeMonth).map(t => t.id));
    if (!ids.size) return;
    if (!confirm(`Delete ${ids.size} transaction${ids.size !== 1 ? 's' : ''}? This cannot be undone.`)) return;
    transactions = transactions.filter(t => !ids.has(t.id));
    saveTx();
    Sound.deleted();
    render();
  });

  // Transaction actions (edit / delete) – delegated
  document.addEventListener('click', e => {
    const editBtn = e.target.closest('.btn-edit');
    const delBtn  = e.target.closest('.btn-delete');
    if (editBtn) startEdit(editBtn.dataset.id);
    if (delBtn)  openDeleteModal(delBtn.dataset.id);
  });

  // Delete modal
  document.getElementById('modalCancel').addEventListener('click', closeDeleteModal);
  document.getElementById('modalConfirm').addEventListener('click', confirmDelete);
  document.getElementById('modalOverlay').addEventListener('click', e => {
    if (e.target === document.getElementById('modalOverlay')) closeDeleteModal();
  });

  // Sound toggle
  document.getElementById('soundToggle').addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem('bf_sound', JSON.stringify(soundEnabled));
    updateSoundToggleUI();
    if (soundEnabled) Sound.budgetSaved();
  });

  // Keyboard: Escape closes modal / sidebar
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeDeleteModal();
      closeSidebar();
    }
  });
});
