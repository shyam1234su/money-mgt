// Investments Tracker - localStorage based (separate page)

const INV_KEYS = {
  items: 'pft_investments',
  settings: 'pft_settings'
};

// In-memory cache backed by IndexedDB for large storage
let INV_CACHE = [];
async function loadInvCache(){
  try { INV_CACHE = await window.PFTDB.getAll(window.PFTDB.stores.investments); }
  catch { INV_CACHE = []; }
}
async function addInv(item){
  const nextId = INV_CACHE.length ? Math.max(...INV_CACHE.map(x=>x.id||0)) + 1 : 1;
  const toPut = { ...item, id: nextId };
  await window.PFTDB.put(window.PFTDB.stores.investments, toPut);
  INV_CACHE.push(toPut);
  return toPut;
}

function invGetSettings(){
  const s = JSON.parse(localStorage.getItem(INV_KEYS.settings) || '{}');
  if(!s.currency){ s.currency = 'INR'; }
  if(!s.baseCurrency){ s.baseCurrency = s.currency || 'INR'; }
  return s;
}
function invSaveSettings(s){ localStorage.setItem(INV_KEYS.settings, JSON.stringify(s)); }

function invGetData(){
  // Deprecated: kept for backward compatibility, not used after IndexedDB migration
  try{ const raw = localStorage.getItem(INV_KEYS.items); return raw ? JSON.parse(raw) : []; }catch{ return []; }
}
function invSetData(items){ localStorage.setItem(INV_KEYS.items, JSON.stringify(items)); }

function invCurrencySymbol(code){ return {INR:'₹', USD:'$', EUR:'€', GBP:'£', JPY:'¥'}[code] || '₹'; }
// Offline FX rates relative to INR (approx). Keep in sync with script.js
const INV_FX_RATES = { INR: 1, USD: 0.012, EUR: 0.011, GBP: 0.0095, JPY: 1.8 };
function invFxConvert(amount, from, to){
  const fr = INV_FX_RATES[from] ?? 1;
  const tr = INV_FX_RATES[to] ?? 1;
  const inInr = amount / fr; // normalize to INR
  return inInr * tr; // to target
}
function invFmt(n, sym){ try{ return sym + Number(n).toLocaleString(undefined,{minimumFractionDigits:2, maximumFractionDigits:2}); }catch{ return sym + (n||0); } }

async function invAdd(e){
  e.preventDefault();
  const it = {
    date: document.getElementById('invDate').value,
    name: (document.getElementById('invName').value||'').trim(),
    type: document.getElementById('invType').value,
    principal: parseFloat(document.getElementById('invPrincipal').value || '0'),
    interest: parseFloat(document.getElementById('invInterest').value || '0'),
    currency: (document.getElementById('invEntryCurrency')?.value || invGetSettings().currency || 'INR')
  };
  if(!it.date || isNaN(new Date(it.date))){ alert('Please select a valid date'); return; }
  if(!it.name){ alert('Please enter a name'); return; }
  // Auto-calc based on finance rules
  const t = (it.type||'').toLowerCase();
  if(t === 'daily'){
    // Example: 10k => 100 per day for 100 days
    it.installment = +(it.principal / 100).toFixed(2);
    it.term = 100; // days
    it.periodsPaid = 0;
    it.fine = 0;
    it.nextDue = addPeriod(it.date, 'daily');
  } else if(t === 'weekly'){
    // Example: 10k => 1k per week for 10 weeks, fine 100 if a week missed
    it.installment = +(it.principal / 10).toFixed(2);
    it.term = 10; // weeks
    it.periodsPaid = 0;
    it.fine = 0;
    it.nextDue = addPeriod(it.date, 'weekly');
  } else if(t === 'monthly'){
    // Monthly interest 10% per month
    it.installment = +(it.principal * 0.10).toFixed(2);
    it.term = 0; // open-ended interest
    it.periodsPaid = 0;
    it.fine = 0;
    it.nextDue = addPeriod(it.date, 'monthly');
  } else {
    // Fallback
    it.installment = 0; it.term = 0; it.periodsPaid = 0; it.fine = 0; it.nextDue = it.date;
  }
  await addInv(it);
  e.target.reset();
  invRender();
}

function invGetFiltered(){
  const items = INV_CACHE;
  const from = document.getElementById('invFrom').value;
  const to = document.getElementById('invTo').value;
  let rows = items.slice();
  if(from) rows = rows.filter(r => new Date(r.date) >= new Date(from));
  if(to) rows = rows.filter(r => new Date(r.date) <= new Date(to));
  rows.sort((a,b)=> new Date(b.date) - new Date(a.date));
  return rows;
}
function addPeriod(dateStr, type){
  const d = new Date(dateStr);
  if(!(d instanceof Date) || isNaN(d)) return dateStr;
  const tt = (type||'').toLowerCase();
  if(tt === 'daily') { d.setDate(d.getDate()+1); }
  else if(tt === 'weekly'){ d.setDate(d.getDate()+7); }
  else if(tt === 'monthly'){ d.setMonth(d.getMonth()+1); }
  return d.toISOString().slice(0,10);
}

function invRender(){
  const table = document.getElementById('invTable');
  if(!table) return;
  const rows = invGetFiltered();
  const s = invGetSettings(); const sym = invCurrencySymbol(s.currency);
  const selectAllId = `invTable-select-all`;
  const thead = `<tr>
    <th><input type="checkbox" id="${selectAllId}"></th><th>ID</th><th>Date</th><th>Name</th><th>Type</th>
    <th class="amount-cell">Principal</th>
    <th class="amount-cell">Interest</th>
  </tr>`;
  let totalP = 0, totalI = 0;
  const body = rows.map(r=>{
    const fromCur = r.currency || s.baseCurrency || 'INR';
    const pDisp = invFxConvert(Number(r.principal||0), fromCur, s.currency);
    const iDisp = invFxConvert(Number(r.interest||0), fromCur, s.currency);
    totalP += pDisp;
    totalI += iDisp;
    return `<tr>
      <td><input type="checkbox" data-id="${r.id}"></td>
      <td>${r.id}</td>
      <td>${r.date}</td>
      <td>${r.name}</td>
      <td>${r.type||''}</td>
      <td class="amount-cell">${invFmt(pDisp, sym)}</td>
      <td class="amount-cell">${invFmt(iDisp, sym)}</td>
    </tr>`;
  }).join('');

  if(rows.length === 0){
    table.innerHTML = `<thead>${thead}</thead><tbody><tr><td colspan="7" class="muted">No entries yet. Add one above or adjust the date filters.</td></tr></tbody>`;
  } else {
    table.innerHTML = `<thead>${thead}</thead><tbody>${body}</tbody>`;
  }

  // Wire select-all
  const master = document.getElementById(selectAllId);
  if(master){
    master.addEventListener('change', ()=>{
      const checks = table.querySelectorAll('tbody input[type="checkbox"]');
      checks.forEach(c => { c.checked = master.checked; });
    });
  }

  const pEl = document.getElementById('invTotalPrincipal');
  const iEl = document.getElementById('invTotalInterest');
  if(pEl) pEl.textContent = invFmt(totalP, sym);
  if(iEl) iEl.textContent = invFmt(totalI, sym);
}

// Toast Undo helper (local to investments page)
let invUndoToastEl = null; let invUndoTimer = null; let invUndoInterval = null;
function invShowUndoToast(seconds, message, onUndo){
  if(invUndoTimer){ clearTimeout(invUndoTimer); invUndoTimer=null; }
  if(invUndoInterval){ clearInterval(invUndoInterval); invUndoInterval=null; }
  if(invUndoToastEl){ invUndoToastEl.remove(); invUndoToastEl=null; }
  const el = document.createElement('div'); el.className='toast-undo';
  el.innerHTML = `<span>${message}</span><span class="countdown">${seconds}s</span><button class="btn outline">Undo</button>`;
  document.body.appendChild(el);
  const btn = el.querySelector('button'); const cd = el.querySelector('.countdown');
  let left = seconds;
  invUndoInterval = setInterval(()=>{ left -= 1; if(cd) cd.textContent = left + 's'; if(left<=0){ clearInterval(invUndoInterval); invUndoInterval=null; } },1000);
  const cleanup = ()=>{ if(el) el.remove(); if(invUndoInterval){ clearInterval(invUndoInterval); invUndoInterval=null; } };
  btn.addEventListener('click', ()=>{ if(onUndo) onUndo(); if(invUndoTimer){ clearTimeout(invUndoTimer);} cleanup(); });
  invUndoTimer = setTimeout(()=>{ cleanup(); }, seconds*1000);
  invUndoToastEl = el;
}

async function invDelete(){
  const checks = Array.from(document.querySelectorAll('#invTable tbody input[type="checkbox"]:checked'));
  if(!checks.length){
    alert('Please select at least one entry to delete.');
    return;
  }
  const ids = checks.map(c=>parseInt(c.dataset.id)).filter(n => Number.isFinite(n));
  const deletedItems = INV_CACHE.filter(t => ids.includes(t.id));
  await window.PFTDB.deleteByIds(window.PFTDB.stores.investments, ids);
  INV_CACHE = INV_CACHE.filter(t => !ids.includes(t.id));
  invRender();

  // Offer Undo for 10s
  invShowUndoToast(10, `Deleted ${ids.length} investment(s).`, async ()=>{
    await window.PFTDB.bulkPut(window.PFTDB.stores.investments, deletedItems);
    const existingIds = new Set(INV_CACHE.map(x=>x.id));
    deletedItems.forEach(it => { if(!existingIds.has(it.id)) INV_CACHE.push(it); });
    invRender();
  });
}

function invToCSV(rows){
  const headers = ['ID','Date','Name','Type','Currency','Principal','Interest'];
  const lines = [headers.join(',')];
  rows.forEach(r => {
    const esc = v => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
    };
    const s = invGetSettings();
    const fromCur = r.currency || s.baseCurrency || 'INR';
    const pDisp = invFxConvert(Number(r.principal||0), fromCur, s.currency);
    const iDisp = invFxConvert(Number(r.interest||0), fromCur, s.currency);
    lines.push([
      r.id,
      esc(r.date),
      esc(r.name),
      esc(r.type||''),
      esc(fromCur),
      pDisp,
      iDisp
    ].join(','));
  });
  return lines.join('\n');
}

function invDownload(){
  const rows = invGetFiltered();
  const csv = invToCSV(rows);
  const now = new Date().toISOString().slice(0,10);
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `investments_${now}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

window.addEventListener('DOMContentLoaded', async ()=>{
  // Settings
  const s = invGetSettings();
  const symSel = document.getElementById('invCurrency');
  if(symSel){
    symSel.value = s.currency;
    symSel.onchange = ()=>{ 
      s.currency = symSel.value; 
      invSaveSettings(s); 
      const entryCurSel = document.getElementById('invEntryCurrency');
      if(entryCurSel) entryCurSel.value = symSel.value; 
      invRender(); 
    };
  }

  // Default dates: current month
  const from = document.getElementById('invFrom');
  const to = document.getElementById('invTo');
  const now = new Date();
  if(from) from.value = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0,10);
  if(to) to.value = new Date().toISOString().slice(0,10);
  const invDateEl = document.getElementById('invDate');
  if(invDateEl) invDateEl.value = new Date().toISOString().slice(0,10);
  // Default entry currency to current display currency
  const entryCurSel = document.getElementById('invEntryCurrency');
  if(entryCurSel) entryCurSel.value = s.currency;

  if(window.PFTDB && window.PFTDB.init){ await window.PFTDB.init(); }
  await loadInvCache();

  // Events
  const invFormEl = document.getElementById('invForm'); if(invFormEl) invFormEl.addEventListener('submit', invAdd);
  const invApplyEl = document.getElementById('invApply'); if(invApplyEl) invApplyEl.addEventListener('click', invRender);
  const invDeleteEl = document.getElementById('invDelete'); if(invDeleteEl) invDeleteEl.addEventListener('click', invDelete);
  const invDlEl = document.getElementById('invDownloadAll'); if(invDlEl) invDlEl.addEventListener('click', invDownload);

  // Auto-calc Interest but keep editable
  const principalEl = document.getElementById('invPrincipal');
  const typeEl = document.getElementById('invType');
  const interestEl = document.getElementById('invInterest');
  let interestTouched = false;
  if(interestEl){
    interestEl.addEventListener('input', ()=>{ interestTouched = true; });
  }
  function computeDefaultInterest(){
    const t = (typeEl?.value || '').toLowerCase();
    const p = parseFloat(principalEl?.value || '0') || 0;
    if(!t) return '';
    if(t === 'monthly') return (p * 0.10).toFixed(2);
    // daily/weekly default to 0 interest (principal recovery schedules)
    return (0).toFixed(2);
  }
  function maybeFillInterest(){
    if(!interestEl || interestTouched) return;
    const val = computeDefaultInterest();
    if(val !== '') interestEl.value = val;
  }
  if(principalEl) principalEl.addEventListener('input', maybeFillInterest);
  if(typeEl) typeEl.addEventListener('change', ()=>{ interestTouched = false; maybeFillInterest(); });
  // Prefill once on load
  maybeFillInterest();

  // No row action buttons in simplified table

  // Initial render
  if(document.getElementById('invTable')) invRender();
});
