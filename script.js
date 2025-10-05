// Personal Finance Tracker - LocalStorage based

const STORAGE_KEYS = {
  tx: 'pft_transactions',
  cats: 'pft_categories',
  settings: 'pft_settings'
};

const DEFAULT_CATEGORIES = [
  'Housing','Utilities','Groceries','Transport','Dining Out','Health',
  'Entertainment','Education','Shopping','Travel','Subscriptions','Gifts/Donations','Income','Other'
];

// In-memory cache backed by IndexedDB for large storage
let TX_CACHE = [];
async function loadTxCache(){
  try { TX_CACHE = await window.PFTDB.getAll(window.PFTDB.stores.transactions); }
  catch { TX_CACHE = []; }
}
async function replaceAllTx(items){
  TX_CACHE = items.slice();
  await window.PFTDB.replaceAll(window.PFTDB.stores.transactions, TX_CACHE);
}
async function addTx(item){
  // Maintain manual id sequence to stay compatible with existing rows
  const nextId = TX_CACHE.length ? Math.max(...TX_CACHE.map(x=>x.id||0)) + 1 : 1;
  const toPut = { ...item, id: nextId };
  await window.PFTDB.put(window.PFTDB.stores.transactions, toPut);
  TX_CACHE.push(toPut);
  return toPut;
}

function getSettings(){
  const s = JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) || '{}');
  if(!s.currency){ s.currency = 'INR'; }
  // Base currency indicates the currency in which data is stored.
  if(!s.baseCurrency){ s.baseCurrency = s.currency || 'INR'; }
  return s;
}
function saveSettings(s){ localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(s)); }

function getData(key, fallback){
  try{ const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : (fallback ?? []);}catch{ return fallback ?? []; }
}
function setData(key, data){ localStorage.setItem(key, JSON.stringify(data)); }

function currencySymbol(code){
  return {INR:'₹', USD:'$', EUR:'€', GBP:'£', JPY:'¥'}[code] || '₹';
}
// Simple offline FX rates relative to INR (approx). Adjust as needed.
const FX_RATES = { INR: 1, USD: 0.012, EUR: 0.011, GBP: 0.0095, JPY: 1.8 };
function fxConvert(amount, from, to){
  const fr = FX_RATES[from] ?? 1;
  const tr = FX_RATES[to] ?? 1;
  // Convert via INR as common base
  const inInr = amount / fr; // amount in INR
  return inInr * tr; // amount in target currency
}
function fmt(amount, symbol){
  try { return symbol + Number(amount).toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2}); }
  catch { return symbol + amount; }
}

function ensureSeeds(){
  if(!localStorage.getItem(STORAGE_KEYS.cats)) setData(STORAGE_KEYS.cats, DEFAULT_CATEGORIES);
  if(!localStorage.getItem(STORAGE_KEYS.tx)) setData(STORAGE_KEYS.tx, []);
}

function monthKey(d){ const dt = new Date(d); if(isNaN(dt)) return ''; return dt.toISOString().slice(0,7); }

// Tabs
function setupTabs(){
  const tabs = document.querySelectorAll('.tab');
  tabs.forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(tb => tb.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(sec => sec.classList.remove('active'));
    t.classList.add('active');
    document.getElementById(t.dataset.tab).classList.add('active');
    // refresh charts on show
    if(t.dataset.tab === 'dashboard') renderDashboard();
  }));
}

// Allow external links to open a specific tab via URL hash, e.g., index.html#transactions
function applyHashTab(){
  const hash = (location.hash || '').replace('#','');
  if(!hash) return;
  const tabBtn = document.querySelector(`.tab[data-tab="${hash}"]`);
  const section = document.getElementById(hash);
  if(tabBtn && section){
    document.querySelectorAll('.tab').forEach(tb => tb.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(sec => sec.classList.remove('active'));
    tabBtn.classList.add('active');
    section.classList.add('active');
    if(hash === 'dashboard') renderDashboard();
    if(hash === 'transactions') renderTransactions();
  }
}

// Transactions
async function addTransaction(e){
  e.preventDefault();
  const item = {
    date: document.getElementById('txDate').value,
    type: document.getElementById('txType').value,
    account: (document.getElementById('txAccount').value || 'Cash').trim(),
    category: document.getElementById('txCategory').value,
    amount: parseFloat(document.getElementById('txAmount').value || '0'),
    currency: (getSettings().currency || 'INR'),
    notes: (document.getElementById('txNotes').value || '').trim()
  };
  if(!item.date || isNaN(new Date(item.date))){ alert('Please select a valid date'); return; }
  if(!item.category){ alert('Please choose a category'); return; }
  await addTx(item);
  e.target.reset();
  renderTransactions();
  renderDashboard();
}

function renderCategoryOptions(){
  const cats = getData(STORAGE_KEYS.cats, DEFAULT_CATEGORIES);
  const sel = document.getElementById('txCategory');
  // Add a clear placeholder for simpler form filling
  sel.innerHTML = [`<option value="" disabled selected>Select category</option>`, ...cats.map(c=>`<option>${c}</option>`)].join('');
}

function getFilteredRows(fromId, toId){
  const tx = TX_CACHE;
  const fromEl = document.getElementById(fromId);
  const toEl = document.getElementById(toId);
  const from = fromEl ? fromEl.value : '';
  const to = toEl ? toEl.value : '';
  let rows = tx.slice();
  if(from) rows = rows.filter(r => new Date(r.date) >= new Date(from));
  if(to) rows = rows.filter(r => new Date(r.date) <= new Date(to));
  rows.sort((a,b)=> new Date(b.date) - new Date(a.date));
  return rows;
}

function renderTransactionsInto(tableId, fromId, toId){
  const table = document.getElementById(tableId);
  if(!table) return;
  const rows = getFilteredRows(fromId, toId);
  const selectAllId = `${tableId}-select-all`;
  const thead = `<tr><th><input type="checkbox" id="${selectAllId}"></th><th>ID</th><th>Date</th><th>Type</th><th>Account</th><th class="category-cell">Category</th><th class="amount-cell">Amount</th><th class="notes-cell">Notes</th></tr>`;
  const s = getSettings(); const sym = currencySymbol(s.currency);
  const body = rows.map(r=>{
    const isIncome = (r.type||'').toLowerCase() === 'income';
    const amountClass = isIncome ? 'amount-income' : 'amount-expense';
    const fromCur = r.currency || s.baseCurrency || 'INR';
    const displayAmt = fxConvert(Number(r.amount||0), fromCur, s.currency);
    return `<tr>
    <td><input type="checkbox" data-id="${r.id}"></td>
    <td>${r.id}</td>
    <td>${r.date}</td>
    <td>${r.type}</td>
    <td>${r.account}</td>
    <td class="category-cell">${r.category}</td>
    <td class="amount-cell ${amountClass}">${fmt(displayAmt, sym)}</td>
    <td class="notes-cell">${r.notes||''}</td>
  </tr>`;
  }).join('');
  if(rows.length === 0){
    table.innerHTML = `<thead>${thead}</thead><tbody><tr><td colspan="8" class="muted">No transactions found. Add one above or adjust the date filters.</td></tr></tbody>`;
  } else {
    table.innerHTML = `<thead>${thead}</thead><tbody>${body}</tbody>`;
  }

  // Wire select-all for this table
  const master = document.getElementById(selectAllId);
  if(master){
    master.addEventListener('change', ()=>{
      const checks = table.querySelectorAll('tbody input[type="checkbox"]');
      checks.forEach(c => { c.checked = master.checked; });
    });
  }
}

// Backward-compatible default renderer for the dashboard panel
function renderTransactions(){
  renderTransactionsInto('txTable','filterFrom','filterTo');
}

// Toast Undo helper
let undoToastEl = null; let undoTimer = null; let undoInterval = null;
function showUndoToast(seconds, message, onUndo){
  // Clear any existing
  if(undoTimer) { clearTimeout(undoTimer); undoTimer = null; }
  if(undoInterval) { clearInterval(undoInterval); undoInterval = null; }
  if(undoToastEl) { undoToastEl.remove(); undoToastEl = null; }
  const el = document.createElement('div');
  el.className = 'toast-undo';
  el.innerHTML = `<span>${message}</span><span class="countdown">${seconds}s</span><button class="btn outline">Undo</button>`;
  document.body.appendChild(el);
  const btn = el.querySelector('button');
  const cd = el.querySelector('.countdown');
  let left = seconds;
  undoInterval = setInterval(()=>{ left -= 1; if(cd) cd.textContent = left + 's'; if(left <= 0){ clearInterval(undoInterval); undoInterval=null; } },1000);
  const cleanup = ()=>{ if(el){ el.remove(); } if(undoInterval){ clearInterval(undoInterval); undoInterval=null; } };
  btn.addEventListener('click', ()=>{ if(onUndo) onUndo(); if(undoTimer){ clearTimeout(undoTimer);} cleanup(); });
  undoTimer = setTimeout(()=>{ cleanup(); }, seconds*1000);
  undoToastEl = el;
}

async function deleteSelected(tableId){
  // Only consider row checkboxes (ignore header master)
  const checks = Array.from(document.querySelectorAll(`#${tableId} tbody input[type="checkbox"]:checked`));
  if(!checks.length) return;
  const ids = checks.map(c=>parseInt(c.dataset.id)).filter(n => Number.isFinite(n));
  const deletedItems = TX_CACHE.filter(t => ids.includes(t.id));
  // Update DB and cache
  await window.PFTDB.deleteByIds(window.PFTDB.stores.transactions, ids);
  TX_CACHE = TX_CACHE.filter(t => !ids.includes(t.id));
  // Re-render both panels to keep them in sync
  renderTransactionsInto('txTable','filterFrom','filterTo');
  renderTransactionsInto('txTable2','filterFrom2','filterTo2');
  renderDashboard();

  // Offer Undo for 10s
  showUndoToast(10, `Deleted ${ids.length} transaction(s).`, async ()=>{
    // Restore
    await window.PFTDB.bulkPut(window.PFTDB.stores.transactions, deletedItems);
    // Merge back into cache
    const existingIds = new Set(TX_CACHE.map(x=>x.id));
    deletedItems.forEach(it => { if(!existingIds.has(it.id)) TX_CACHE.push(it); });
    // Re-render
    renderTransactionsInto('txTable','filterFrom','filterTo');
    renderTransactionsInto('txTable2','filterFrom2','filterTo2');
    renderDashboard();
  });
}


// Dashboard
function renderDashboard(){
  const tx = TX_CACHE;
  const s = getSettings(); const sym = currencySymbol(s.currency);
  const currentMonth = new Date().toISOString().slice(0,7);
  const monthTx = tx.filter(t => monthKey(t.date)===currentMonth);
  const income = monthTx
    .filter(t => (t.type||'').toLowerCase()==='income')
    .reduce((sum, t) => sum + fxConvert(Number(t.amount||0), (t.currency||s.baseCurrency||'INR'), s.currency), 0);
  const expense = monthTx
    .filter(t => (t.type||'').toLowerCase()==='expense')
    .reduce((sum, t) => sum + fxConvert(Number(t.amount||0), (t.currency||s.baseCurrency||'INR'), s.currency), 0);
  const net = income - expense;
  document.getElementById('kpi-income').textContent = fmt(income, sym);
  document.getElementById('kpi-expense').textContent = fmt(expense, sym);
  document.getElementById('kpi-net').textContent = fmt(net, sym);
}


// Init
window.addEventListener('DOMContentLoaded', async () => {
  ensureSeeds();
  if(window.PFTDB && window.PFTDB.init){ await window.PFTDB.init(); }
  await loadTxCache();
  setupTabs();
  // Activate tab from hash if provided
  applyHashTab();
  window.addEventListener('hashchange', applyHashTab);
  renderCategoryOptions();
  renderTransactions();
  renderDashboard();

  // Events
  document.getElementById('txForm').addEventListener('submit', addTransaction);
  const btnDel1 = document.getElementById('deleteSelected');
  if(btnDel1) btnDel1.addEventListener('click', ()=>deleteSelected('txTable'));
  const btnApply1 = document.getElementById('applyFilters');
  if(btnApply1) btnApply1.addEventListener('click', ()=>renderTransactionsInto('txTable','filterFrom','filterTo'));
  // Removed budgets/recurring features

  // Currency setting
  const settings = getSettings();
  const sel = document.getElementById('currency');
  sel.value = settings.currency;
  sel.onchange = ()=>{ 
    settings.currency = sel.value; 
    saveSettings(settings); 
    renderTransactions(); 
    renderDashboard(); 
  };

  // Default dates
  const from = document.getElementById('filterFrom');
  const to = document.getElementById('filterTo');
  const from2 = document.getElementById('filterFrom2');
  const to2 = document.getElementById('filterTo2');
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0,10);
  const today = new Date().toISOString().slice(0,10);
  if(from) from.value = firstDay; if(to) to.value = today;
  if(from2) from2.value = firstDay; if(to2) to2.value = today;
  // Default new transaction date to today for simplicity
  const txDate = document.getElementById('txDate');
  txDate.value = new Date().toISOString().slice(0,10);
  
  // Downloads (CSV)
  const btnAll = document.getElementById('downloadAll');
  const btnInc = document.getElementById('downloadIncome');
  const btnExp = document.getElementById('downloadExpenses');
  if(btnAll) btnAll.addEventListener('click', () => handleCsvDownload('all'));
  if(btnInc) btnInc.addEventListener('click', () => handleCsvDownload('income'));
  if(btnExp) btnExp.addEventListener('click', () => handleCsvDownload('expense'));

  // Transactions tab events (second panel)
  const btnDel2 = document.getElementById('deleteSelected2');
  if(btnDel2) btnDel2.addEventListener('click', ()=>deleteSelected('txTable2'));
  const btnApply2 = document.getElementById('applyFilters2');
  if(btnApply2) btnApply2.addEventListener('click', ()=>renderTransactionsInto('txTable2','filterFrom2','filterTo2'));
  const btnAll2 = document.getElementById('downloadAll2');
  const btnInc2 = document.getElementById('downloadIncome2');
  const btnExp2 = document.getElementById('downloadExpenses2');
  if(btnAll2) btnAll2.addEventListener('click', () => handleCsvDownload('all','filterFrom2','filterTo2'));
  if(btnInc2) btnInc2.addEventListener('click', () => handleCsvDownload('income','filterFrom2','filterTo2'));
  if(btnExp2) btnExp2.addEventListener('click', () => handleCsvDownload('expense','filterFrom2','filterTo2'));
});

// Helpers: CSV Export
function getFilteredTransactionsForExport(typeFilter, fromId='filterFrom', toId='filterTo'){
  let rows = getFilteredRows(fromId, toId);
  if(typeFilter && typeFilter !== 'all') rows = rows.filter(r => (r.type||'').toLowerCase() === typeFilter);
  return rows;
}

function toCSV(rows){
  const headers = ['ID','Date','Type','Account','Category','Amount','Notes'];
  const lines = [headers.join(',')];
  rows.forEach(r => {
    const isExpense = (r.type||'').toLowerCase() === 'expense';
    const s = getSettings();
    const fromCur = r.currency || s.baseCurrency || 'INR';
    const converted = fxConvert(Number(r.amount||0), fromCur, s.currency);
    const amountSigned = isExpense ? -converted : converted;
    // Escape commas/quotes in text fields
    const esc = v => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
    };
    lines.push([
      r.id,
      esc(r.date),
      esc(r.type),
      esc(r.account),
      esc(r.category),
      amountSigned,
      esc(r.notes||'')
    ].join(','));
  });
  return lines.join('\n');
}

function downloadCSV(filename, content){
  const blob = new Blob([content], {type:'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function handleCsvDownload(kind, fromId='filterFrom', toId='filterTo'){
  const map = { all:'all', income:'income', expense:'expense' };
  const typeFilter = map[kind] || 'all';
  const rows = getFilteredTransactionsForExport(typeFilter, fromId, toId);
  const csv = toCSV(rows);
  const now = new Date().toISOString().slice(0,10);
  downloadCSV(`transactions_${typeFilter}_${now}.csv`, csv);
}
