// Jobs board (by status), job detail, hand back.
import * as repo from '../repo.js?v=20261221003111';
import { STATUSES, statusLabel, statusesFor, jobStatusLabel } from '../repo.js?v=20261221003111';
import { $, $$, esc, money, fmtDate, fmtDateTime, ageText, toast, modal, confirmBox, signaturePad, compressImage } from '../ui.js?v=20261221003111';
import { DEVICE_TYPES, deviceType, collectionLabel, PAY_METHODS, jobTypeLabel, contactPrefLabel, shortFaults, REPORT_CAUSES, REPORT_FINDING_GROUPS, DAMAGE_TYPES, damageTypeText, REPORT_TESTED, draftReport, modelPickerHtml, wireModelPicker, sendOutCode } from '../devices.js?v=20261221003111';
import { printJobCard, printCompletion, qrSvg, printLabel, printReport } from '../print.js?v=20261221003111';
import { startWarrantyJob } from './bookin.js?v=20261221003111';
import { taskRow, bindTaskRows, taskModal } from './tasks.js?v=20261221003111';
import { openWhatsApp } from '../messages.js?v=20261221003111';
import { go } from '../app.js?v=20261221003111';
import { quotePill, recentOnlineAnswers, markAnswersSeen } from './quotes.js?v=20261221003111';

const sc = id => `var(--s-${id})`;
let boardState = { q: '', showCollected: false, filter: 'all', status: '', tech: '', range: '', from: '', to: '', view: localStorage.getItem('iassist-jobs-view') === 'board' ? 'board' : 'list',
  sort: (() => { try { return JSON.parse(localStorage.getItem('iassist-jobs-sort')) || null; } catch { return null; } })() };

// Date range: on the same date the list shows (booked-in date; finished date for finished jobs). South African days.
const sastDay = iso => iso ? new Date(new Date(iso).getTime() + 2 * 3600000).toISOString().slice(0, 10) : '';
const dayShift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const RANGES = [
  { id: '', label: 'Any date' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7', label: 'Last 7 days' },
  { id: '30', label: 'Last 30 days' },
  { id: 'month', label: 'This month' },
  { id: 'lastmonth', label: 'Last month' },
  { id: 'custom', label: 'Choose dates…' },
];
function rangeBounds() {
  const t = sastDay(new Date().toISOString()), r = boardState.range;
  if (r === 'today') return [t, t];
  if (r === 'yesterday') return [dayShift(t, -1), dayShift(t, -1)];
  if (r === '7') return [dayShift(t, -6), t];
  if (r === '30') return [dayShift(t, -29), t];
  if (r === 'month') return [t.slice(0, 8) + '01', t];
  if (r === 'lastmonth') { const end = dayShift(t.slice(0, 8) + '01', -1); return [end.slice(0, 8) + '01', end]; }
  if (r === 'custom') return [boardState.from || '0000', boardState.to || '9999'];
  return null;
}
const jobDay = j => sastDay(repo.isClosed(j) ? (j.closedAt || j.collectedAt) : j.createdAt);

// List columns: tap a heading to sort by it, tap again to flip. No sort chosen = urgent first, then newest.
const statusRank = j => STATUSES.findIndex(s => s.id === j.status);
const COLS = [
  { key: 'job', label: 'Job #', val: j => j.jobNo || '' },
  { key: 'customer', label: 'Customer', val: j => (j.customerName || '').toLowerCase() },
  { key: 'device', label: 'Device', val: j => (j.model || '').toLowerCase() },
  { key: 'tech', label: 'Technician', cls: 'c-tech', val: j => (j.technicianName || '~').toLowerCase() },   // unassigned last
  { key: 'status', label: 'Status', val: statusRank },
  { key: 'date', label: 'Date', cls: 'c-date', val: j => (repo.isClosed(j) ? (j.closedAt || j.collectedAt) : j.createdAt) || '', desc: true },
];
function sortJobs(list) {
  const s = boardState.sort, col = s && COLS.find(c => c.key === s.key);
  if (!col) return list.sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const dir = s.dir === 'desc' ? -1 : 1;
  return list.sort((a, b) => {
    const x = col.val(a), y = col.val(b);
    const c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true });
    return c * dir || (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

const today = () => new Date().toISOString().slice(0, 10);
const isLate = j => j.dueDate && j.dueDate < today() && !['ready', 'unfixed'].includes(j.status) && !repo.isClosed(j);
const FILTERS = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'mine', label: 'Mine', test: j => j.technicianId === repo.auth.user?.id },
  { id: 'urgent', label: 'Urgent', test: j => j.urgent },
  { id: 'late', label: 'Late', test: isLate },
  { id: 'unassigned', label: 'Not assigned', test: j => !j.technicianId },
  { id: 'sentout', label: 'At repairers', test: j => !!j.sentTo },
  { id: 'warranty', label: 'Warranty', test: j => j.jobType === 'warranty' },
];

export async function renderJobs(view) {
  const [jobs, staff] = await Promise.all([repo.listJobs(), repo.listStaff().catch(() => [])]);
  view.innerHTML = `
    <div class="page-head"><h1>Jobs</h1>
      <div class="seg small" id="job-view" role="group" aria-label="Layout"><button data-v="list">List</button><button data-v="board">Board</button></div>
      <span class="spacer"></span>
      <input type="search" id="job-search" placeholder="Search job no, name, phone, model, IMEI" style="max-width:420px" autocomplete="off">
      <label class="check"><input type="checkbox" id="show-collected"> Show finished jobs</label>
      <a class="btn small" href="#finished">All finished jobs →</a>
    </div>
    <div id="quote-news"></div>
    <div id="uncollected"></div>
    <div class="row" style="margin-bottom:14px;align-items:center;flex-wrap:wrap;gap:10px">
      <select id="status-filter" class="pill-select" aria-label="Status" style="width:auto;min-width:220px"></select>
      <select id="tech-filter" class="pill-select" aria-label="Technician" style="width:auto;min-width:200px"></select>
      <select id="range-filter" class="pill-select" aria-label="Date" style="width:auto;min-width:170px">${RANGES.map(r => `<option value="${r.id}">${esc(r.label)}</option>`).join('')}</select>
      <span id="range-custom" class="row" style="gap:6px;align-items:center;display:none">
        <input type="date" id="range-from" aria-label="From" style="width:auto"> <span class="muted">to</span> <input type="date" id="range-to" aria-label="To" style="width:auto">
      </span>
      <div class="chips" id="filters"></div>
      <button class="btn small" id="clear-filters" style="display:none">✕ Clear filters</button>
    </div>
    <div class="board" id="board"></div>`;
  // Devices waiting 30+ days to be collected (repaired, or quote declined). Reminder emails go out
  // automatically at 30, 60 and 90 days; after 90 days + a 7-day grace period the device can be sold or recycled.
  repo.listQuotes().then(quotes => {
    const box = $('#uncollected', view);
    if (!box) return;
    const days = iso => Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
    const rows = [];
    for (const j of jobs.filter(j => !j.demo || !repo.auth.cloud)) {
      if (j.status === 'ready') rows.push({ j, kind: 'ready', d: days(j.statusAt) });
      else if (j.status === 'unfixed') rows.push({ j, kind: 'unfixed', d: days(j.statusAt) });
      else if (['booked', 'diagnosing', 'approval'].includes(j.status)) {
        const qs = quotes.filter(q => q.jobId === j.id);
        if (qs.some(q => q.status === 'accepted')) continue;
        const dec = qs.filter(q => q.status === 'declined').map(q => q.respondedAt || q.createdAt).sort().pop();
        if (dec) rows.push({ j, kind: 'declined', d: days(dec) });
      }
    }
    const list = rows.filter(r => r.d >= 30).sort((a, b) => b.d - a.d);
    if (!list.length) return;
    const due = list.filter(r => r.d >= 97).length;
    box.innerHTML = `<div class="card stack" style="margin-bottom:14px;border-color:var(--s-parts)">
      <div class="row"><h2 style="margin:0">Uncollected devices</h2><span class="spacer"></span>
        ${due ? `<span class="tag hot">${due} ready to sell / recycle</span>` : ''}</div>
      <p class="muted" style="margin:0">Customers are emailed automatically at 30, 60 and 90 days. After 90 days plus 7 days' grace, repaired and declined-quote devices can be recycled (data erased first).</p>
      <div class="list">${list.map(r => `<a class="list-row" href="#job-${r.j.id}">
        <span class="grow"><b class="mono">${esc(r.j.jobNo)}</b> · ${esc(r.j.customerName)} · ${esc(r.j.model)}
          <div class="muted">${r.kind === 'ready' ? 'Repaired, not collected' : r.kind === 'unfixed' ? 'Not fixed, not collected' : 'Quote declined, not collected'} · ${r.d} days</div></span>
        ${r.d >= 97 ? `<span class="tag hot">Can be recycled</span>` : r.d >= 90 ? '<span class="tag">Final notice sent</span>' : `<span class="tag">${r.d >= 60 ? '2nd' : '1st'} reminder</span>`}</a>`).join('')}</div></div>`;
  }).catch(() => {});
  // Quotes the customer answered online (accepted / declined) since this iPad last looked.
  recentOnlineAnswers().then(list => {
    const box = $('#quote-news', view);
    if (!list.length || !box) return;
    box.innerHTML = `<div class="card stack" style="margin-bottom:14px;border-color:var(--s-ready)">
      <div class="row"><h2 style="margin:0">Quote answers</h2><span class="spacer"></span><button class="btn small ghost" id="qn-dismiss">Got it</button></div>
      <div class="list">${list.map(q => `<a class="list-row" href="#${q.jobId ? 'job-' + q.jobId : 'quote-' + q.id}">
        <span class="grow"><b>${esc(q.customerName)}</b> ${q.status === 'accepted' ? 'accepted' : 'declined'} ${esc(q.quoteNo)}${q.model ? ` · ${esc(q.model)}` : ''}
          <div class="muted">${fmtDateTime(q.respondedAt)}${q.jobNo ? ` · job ${esc(q.jobNo)}${q.status === 'accepted' ? ' moved to Repairing' : ''}` : q.status === 'accepted' ? ' · book the device in when it arrives' : ''}${q.responseNote ? ` · “${esc(q.responseNote)}”` : ''}</div></span>
        <b class="num">${money(q.total)}</b>${quotePill(q)}</a>`).join('')}</div></div>`;
    $('#qn-dismiss', box).onclick = () => { markAnswersSeen(list.map(q => q.id)); box.innerHTML = ''; };
  }).catch(() => {});
  const search = $('#job-search', view), toggle = $('#show-collected', view);
  search.value = boardState.q; toggle.checked = boardState.showCollected;
  const draw = () => {
    const q = boardState.q.trim().toLowerCase(), qd = repo.digits(q);
    const filter = FILTERS.find(f => f.id === boardState.filter) || FILTERS[0];
    const open = jobs.filter(j => !repo.isClosed(j));
    $('#filters', view).innerHTML = FILTERS.map(f => `<button class="chip ${f.id === filter.id ? 'on' : ''}" data-f="${f.id}">${esc(f.label)} <span class="num">${open.filter(f.test).length}</span></button>`).join('');
    $$('[data-f]', view).forEach(b => b.onclick = () => { boardState.filter = b.dataset.f; draw(); });
    // Status drop-down, with how many jobs are at each status.
    const stSel = $('#status-filter', view);
    stSel.innerHTML = `<option value="">All statuses</option>` + STATUSES.map(s =>
      `<option value="${s.id}">${esc(s.label)} (${jobs.filter(j => j.status === s.id).length})</option>`).join('');
    stSel.value = boardState.status;
    // Technician drop-down: everyone who has jobs (by id, so a renamed tech still matches), plus "Unassigned".
    const techs = new Map();
    for (const j of jobs) if (j.technicianId) techs.set(j.technicianId, j.technicianName || 'Unnamed');
    const techCount = id => jobs.filter(j => !repo.isClosed(j) && (id === '-' ? !j.technicianId : j.technicianId === id)).length;
    const tSel = $('#tech-filter', view);
    tSel.innerHTML = `<option value="">All technicians</option><option value="-">Unassigned (${techCount('-')})</option>` +
      [...techs].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => `<option value="${esc(id)}">${esc(name)} (${techCount(id)})</option>`).join('');
    if (boardState.tech && boardState.tech !== '-' && !techs.has(boardState.tech)) boardState.tech = '';
    tSel.value = boardState.tech;
    const techOk = j => !boardState.tech || (boardState.tech === '-' ? !j.technicianId : j.technicianId === boardState.tech);
    const bounds = rangeBounds();
    $('#range-filter', view).value = boardState.range;
    $('#range-custom', view).style.display = boardState.range === 'custom' ? 'flex' : 'none';
    const dateOk = j => { if (!bounds) return true; const d = jobDay(j); return d >= bounds[0] && d <= bounds[1]; };
    const match = j => filter.test(j) && (!boardState.status || j.status === boardState.status) && techOk(j) && dateOk(j) && (!q || [j.jobNo, j.customerName, j.model, j.serial, j.technicianName, j.sentTo].some(v => (v || '').toLowerCase().includes(q))
      || (qd.length >= 3 && repo.digits(j.customerPhone).includes(qd)));
    $$('#job-view button', view).forEach(b => b.classList.toggle('on', b.dataset.v === boardState.view));
    const anyFilter = boardState.q || boardState.status || boardState.tech || boardState.range || boardState.filter !== 'all' || boardState.showCollected;
    $('#clear-filters', view).style.display = anyFilter ? '' : 'none';
    const finishedPicked = ['collected', 'closed'].includes(boardState.status);   // picking a finished status shows those jobs
    const cols = STATUSES.filter(s => !['collected', 'closed'].includes(s.id) || boardState.showCollected || finishedPicked)
      .filter(s => !boardState.status || s.id === boardState.status);
    const boardEl = $('#board', view);
    if (boardState.view === 'list') {
      // One compact row per job. Finished jobs (if shown) go last: the latest 40, sorted the same way.
      const show = new Set(cols.map(s => s.id));
      const open = sortJobs(jobs.filter(j => show.has(j.status) && !repo.isClosed(j) && match(j)));
      const done = sortJobs(jobs.filter(j => show.has(j.status) && repo.isClosed(j) && match(j))
        .sort((a, b) => (b.closedAt || b.collectedAt || '').localeCompare(a.closedAt || a.collectedAt || '')).slice(0, 40));
      const s = boardState.sort;
      boardEl.className = 'job-table-wrap card';
      boardEl.innerHTML = open.length + done.length ? `<table class="job-table">
        <thead><tr>${COLS.map(c => {
          const on = s?.key === c.key, arrow = on ? (s.dir === 'desc' ? '▼' : '▲') : '';
          return `<th class="${c.cls || ''}" aria-sort="${on ? (s.dir === 'desc' ? 'descending' : 'ascending') : 'none'}">
            <button class="th-sort ${on ? 'on' : ''}" data-sort="${c.key}">${esc(c.label)}<span class="arr">${arrow}</span></button></th>`;
        }).join('')}</tr></thead>
        <tbody>${[...open, ...done].map(j => row(j, staff)).join('')}</tbody></table>
        ${s ? `<div class="sort-note">Sorted by ${esc(COLS.find(c => c.key === s.key)?.label || '')} · <button class="linkish" id="sort-reset">Back to urgent first, newest</button></div>` : ''}`
        : '<div class="col-empty" style="padding:18px">No jobs</div>';
      $$('tr[data-id]', view).forEach(r => r.onclick = e => { if (!e.target.closest('.tech-inline, .status-inline')) go('job-' + r.dataset.id); });
      // Change the status right here, the same as the "Move to" buttons on the job page (handing back still happens in the job).
      $$('.status-inline', view).forEach(sel => {
        sel.onclick = e => e.stopPropagation();
        sel.onkeydown = e => e.stopPropagation();
        sel.onchange = async () => {
          const i = jobs.findIndex(x => x.id === sel.dataset.job);
          if (i < 0) return;
          sel.disabled = true;
          try {
            jobs[i] = await repo.setStatus(jobs[i], sel.value);
            toast(`${jobs[i].jobNo}: ${jobStatusLabel(jobs[i])}`);
          } catch (err) { toast(err.message || 'Could not change the status', 'error'); }
          draw();
        };
      });
      // Change the technician right here: tap the name, pick someone else. Same as the job page (logged in its history).
      $$('.tech-inline', view).forEach(sel => {
        sel.onclick = e => e.stopPropagation();
        sel.onkeydown = e => e.stopPropagation();
        sel.onchange = async () => {
          const i = jobs.findIndex(x => x.id === sel.dataset.job);
          if (i < 0) return;
          sel.disabled = true;
          try {
            jobs[i] = await repo.assignTech(jobs[i], sel.value);
            toast(jobs[i].technicianName ? `${jobs[i].jobNo} assigned to ${jobs[i].technicianName}` : `${jobs[i].jobNo} unassigned`);
          } catch (err) { toast(err.message || 'Could not change the technician', 'error'); }
          draw();
        };
      });
      const setSort = v => { boardState.sort = v; v ? localStorage.setItem('iassist-jobs-sort', JSON.stringify(v)) : localStorage.removeItem('iassist-jobs-sort'); draw(); };
      $$('[data-sort]', view).forEach(b => b.onclick = () => {
        const c = COLS.find(x => x.key === b.dataset.sort);
        const cur = boardState.sort?.key === c.key ? boardState.sort.dir : null;
        setSort({ key: c.key, dir: cur ? (cur === 'asc' ? 'desc' : 'asc') : (c.desc ? 'desc' : 'asc') });
      });
      const rs = $('#sort-reset', view); if (rs) rs.onclick = () => setSort(null);
      return;
    }
    boardEl.className = 'board';
    boardEl.innerHTML = cols.map(s => {
      let list = jobs.filter(j => j.status === s.id && match(j)).sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0));
      if (['collected', 'closed'].includes(s.id)) list = list.sort((a, b) => (b.closedAt || b.collectedAt || '').localeCompare(a.closedAt || a.collectedAt || '')).slice(0, 40);
      return `<section class="col" aria-label="${esc(s.label)}">
        <div class="col-head"><span class="dot" style="background:${sc(s.id)}"></span>${esc(s.label)}<span class="count">${list.length}</span></div>
        ${list.map(card).join('') || '<div class="col-empty">No jobs</div>'}
      </section>`;
    }).join('');
    $$('.job-card', view).forEach(c => c.onclick = () => go('job-' + c.dataset.id));
  };
  $$('#job-view button', view).forEach(b => b.onclick = () => {
    boardState.view = b.dataset.v; localStorage.setItem('iassist-jobs-view', b.dataset.v); draw();
  });
  $('#status-filter', view).onchange = e => { boardState.status = e.target.value; draw(); };
  $('#tech-filter', view).onchange = e => { boardState.tech = e.target.value; draw(); };
  const rFrom = $('#range-from', view), rTo = $('#range-to', view);
  rFrom.value = boardState.from; rTo.value = boardState.to;
  $('#range-filter', view).onchange = e => {
    boardState.range = e.target.value;
    if (boardState.range === 'custom' && !boardState.from) { boardState.from = rFrom.value = sastDay(new Date().toISOString()).slice(0, 8) + '01'; }
    draw();
  };
  rFrom.onchange = () => { boardState.from = rFrom.value; draw(); };
  rTo.onchange = () => { boardState.to = rTo.value; draw(); };
  $('#clear-filters', view).onclick = () => {
    Object.assign(boardState, { q: '', status: '', tech: '', range: '', from: '', to: '', filter: 'all', showCollected: false });
    search.value = ''; toggle.checked = false; rFrom.value = ''; rTo.value = '';
    draw();
  };
  search.oninput = () => { boardState.q = search.value; draw(); };
  toggle.onchange = () => { boardState.showCollected = toggle.checked; draw(); };
  draw();
  if (!jobs.length) {
    $('#board', view).insertAdjacentHTML('beforebegin', `<div class="card empty" style="margin-bottom:16px">
      <h2>No jobs yet</h2><p>Tap <b>+ Book in</b> to book in the first device.${repo.auth.isOwner() ? ' To practise first, load demo jobs in Settings.' : ''}</p></div>`);
  }
}

function row(j, staff = []) {
  const closed = repo.isClosed(j), late = isLate(j);
  // Open jobs: the technician is a drop-down that looks like plain text. Finished jobs: just the name.
  const people = staff.filter(s => s.active !== false || s.id === j.technicianId);
  if (j.technicianId && !people.some(s => s.id === j.technicianId)) people.push({ id: j.technicianId, name: j.technicianName || 'Unnamed' });
  const tech = closed || !people.length ? (j.technicianName ? esc(j.technicianName) : 'Unassigned')
    : `<select class="tech-inline ${j.technicianId ? '' : 'none'}" data-job="${j.id}" aria-label="Technician for ${esc(j.jobNo)}">
        <option value="">Unassigned</option>${people.map(s => `<option value="${esc(s.id)}" ${s.id === j.technicianId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`;
  const flags = [j.urgent ? '<span class="tag hot">Urgent</span>' : '', j.jobType === 'warranty' ? '<span class="tag">Warranty</span>' : '',
    late ? '<span class="tag hot">Late</span>' : '',
    j.sentTo && !closed ? `<span class="out-tag stage-${repo.sentStage(j)}">${esc(j.sentTo.split(' – ')[0])}: ${esc(repo.sentStageLabel(j))}</span>` : ''].join('');
  // Short issue code under the device, e.g. "N/P" or "SCRN+BATT" (same codes as the send-out labels).
  const issue = shortFaults(j), full = [(j.faults || []).join(', '), j.faultNotes].filter(Boolean).join(' · ');
  return `<tr data-id="${j.id}" class="${j.urgent ? 'urgent' : ''}" tabindex="0">
    <td class="jn">${esc(j.jobNo)}</td>
    <td class="cust">${esc(j.customerName)}</td>
    <td class="dev">${esc(j.model)}${issue ? `<div class="issue" title="${esc(full)}">${esc(issue)}</div>` : ''}${flags ? `<div class="flags">${flags}</div>` : ''}</td>
    <td class="c-tech muted">${tech}</td>
    <td>${closed ? `<span class="pill sm" style="--sc:${sc(j.status)}">${esc(jobStatusLabel(j))}</span>`
      : `<span class="pill sm status-wrap" style="--sc:${sc(j.status)}">${esc(jobStatusLabel(j))}<span class="caret" aria-hidden="true">▾</span>
          <select class="status-inline" data-job="${j.id}" aria-label="Status for ${esc(j.jobNo)}">
          ${statusesFor(j).map(s => `<option value="${s.id}" ${s.id === j.status ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></span>`}</td>
    <td class="c-date muted">${fmtDate(closed ? (j.closedAt || j.collectedAt) : j.createdAt)}</td>
  </tr>`;
}

function card(j) {
  const late = isLate(j);
  return `<button class="job-card ${j.urgent ? 'urgent' : ''}" data-id="${j.id}" style="--sc:${sc(j.status)}">
    <div class="top"><span class="jn">${esc(j.jobNo)}</span><span>${repo.isClosed(j) ? fmtDate(j.closedAt || j.collectedAt) : ageText(j.createdAt)}</span></div>
    ${j.outcome ? `<div class="muted" style="font-size:.82rem">${esc(repo.outcomeLabel(j.outcome))}</div>` : ''}
    ${j.urgent || j.jobType === 'warranty' ? `<div class="tag-list">${j.urgent ? '<span class="tag hot">Urgent</span>' : ''}${j.jobType === 'warranty' ? '<span class="tag">Warranty</span>' : ''}</div>` : ''}
    <div class="name">${esc(j.customerName)}</div>
    <div class="dev">${esc(j.model)}</div>
    <div class="muted" style="font-size:.85rem">${esc((j.faults || []).join(', ') || j.faultNotes || '')}</div>
    <div class="muted" style="font-size:.82rem">${j.technicianName ? `Tech: ${esc(j.technicianName)}` : 'Not assigned'}</div>
    ${j.sentTo && !repo.isClosed(j) ? `<div class="out-tag stage-${repo.sentStage(j)}">${esc(j.sentTo.split(' – ')[0])}: ${esc(repo.sentStageLabel(j))}</div>` : ''}
    ${late ? `<div class="flag">Past ready date (${fmtDate(j.dueDate)})</div>` : ''}
  </button>`;
}

// ───────────── Job detail ─────────────
export async function renderJob(view, id) {
  let job = await repo.getJob(id);
  if (!job) { view.innerHTML = '<div class="card empty"><h2>Job not found</h2><p><a href="#jobs">Back to jobs</a></p></div>'; return; }
  const [customer, photos, events, payments, tasks, quotes] = await Promise.all([repo.getCustomer(job.customerId), repo.listPhotos(id),
    repo.listEvents(id), repo.jobPayments(id), repo.listTasks({ jobId: id }), repo.quotesForJob(id)]);
  const m$ = repo.jobMoney(job, payments);
  const photoUrls = await Promise.all(photos.map(p => repo.fileUrl(p.fileId)));
  const sigIn = await repo.fileUrl(job.signatureIn), sigOut = await repo.fileUrl(job.signatureOut);
  const collected = repo.isClosed(job);
  const visit = job.visitId ? await repo.visitJobs(job) : [job];
  const others = visit.filter(j => j.id !== job.id);
  const shopSettings = await repo.getSettings();
  const repairers = repo.repairerList(shopSettings);
  if (job.sentTo && !repairers.some(r => r.name === job.sentTo)) repairers.push({ name: job.sentTo, phone: job.sentPhone || '' });
  const remindDays = Number(shopSettings.repairerRemindDays ?? 3);
  const list = a => a && a.length ? `<div class="tag-list">${a.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : '—';

  view.innerHTML = `
    <div class="page-head">
      <a href="#jobs" class="btn small ghost">← Jobs</a>
      <h1 class="mono">${esc(job.jobNo)}</h1>
      <span class="pill" style="--sc:${sc(job.status)}">${esc(jobStatusLabel(job))}</span>
      ${job.outcome ? `<span class="tag">${esc(repo.outcomeLabel(job.outcome))}</span>` : ''}
      ${job.urgent ? '<span class="tag hot">Urgent</span>' : ''}
      ${job.jobType && job.jobType !== 'paid' ? `<span class="tag">${esc(jobTypeLabel(job.jobType))}${job.warrantyOf ? ` for <a href="#job-${job.warrantyOf}">${esc(job.warrantyOfNo || 'original job')}</a>` : ''}</span>` : ''}
      ${others.length ? `<span class="tag">Same visit: ${others.map(j => `<a href="#job-${j.id}">${esc(j.jobNo)}</a>`).join(', ')}</span>` : ''}
      <span class="muted">in for ${ageText(job.createdAt)}</span>
      <span class="spacer"></span>
      <button class="btn" id="j-wa">WhatsApp</button>
      ${job.jobType === 'insurance' || job.reportNo || job.report ? `<button class="btn ${job.jobType === 'insurance' && !job.reportNo ? 'primary' : ''}" id="j-report">${job.reportNo ? `Report ${esc(job.reportNo)}` : job.report?.draft ? 'Finish damage report (draft)' : 'Damage report'}</button>` : ''}
      <button class="btn" id="j-label">Print label</button>
      <button class="btn" id="j-print">${others.length ? `Print job card (${visit.length} devices)` : 'Print job card'}</button>
      ${others.length ? '<button class="btn" id="j-print-one">Job card, this device only</button>' : ''}
      ${job.status === 'ready' || (job.status === 'collected' && (job.outcome || 'repaired') === 'repaired') ? '<button class="btn" id="j-cert">Certificate of completion</button>' : ''}
      ${job.status === 'collected' && (job.outcome || 'repaired') === 'repaired' ? '<button class="btn" id="j-warranty">Warranty return</button>' : ''}
      ${!collected ? `<button class="btn" id="j-close">Close job</button><button class="btn ${['ready', 'unfixed'].includes(job.status) ? 'primary' : ''}" id="j-hand">Hand back</button>` : ''}
    </div>
    ${job.sentTo && !collected ? `<div class="card out-banner" style="margin-bottom:18px">
      <div><b>${esc(job.sentTo)}</b>${job.sentCode ? ` <span class="mono muted">${esc(job.sentCode)}</span>` : ''}<div class="muted">Sent ${fmtDate(job.sentAt)} (${ageText(job.sentAt)}). Staff only: the customer isn’t told.</div>
      <div class="stage-row">${repo.SENT_STAGES.map(s => `<button class="chip ${repo.sentStage(job) === s.id ? 'on' : ''}" data-stage="${s.id}">${esc(s.label)}</button>`).join('')}</div>
      <div class="muted">${job.sentPhone && shopSettings.repairerSms === false ? `Cell ${esc(job.sentPhone)}. Repairer SMS is switched off in Settings, so no SMS goes out.` : repo.sentStage(job) === 'done' ? 'Collected: no more reminders. The invoice SMS shows in the history below. Tap Back in the shop to clear this.' : job.sentPhone ? `SMS to ${esc(job.sentPhone)}${remindDays > 0 ? `, reminded every ${remindDays} days${job.sentRemindedAt ? ` (last ${fmtDate(job.sentRemindedAt)})` : ''}` : ''}.` : 'No cell number, so no SMS reminders. Add it in Settings → Outside repairers.'}</div></div>
      <div class="row" style="flex-wrap:nowrap"><button class="btn" id="j-out-edit">Edit / SMS</button><button class="btn" id="j-back">Back in the shop</button></div></div>` : ''}
    ${!collected ? `<div class="card" style="margin-bottom:18px"><div class="row">
      <label class="field" style="min-width:220px;flex:1">Technician<select id="j-tech"><option value="">Not assigned</option></select></label>
      <label class="field" style="min-width:220px;flex:1">Out for delivery to <span class="hint">staff only</span><select id="j-out">
        <option value="">Not out (in the shop)</option>
        ${repairers.map(r => `<option value="${esc(r.name)}" ${r.name === job.sentTo ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
        <option value="__other">Someone else…</option></select></label>
      <label class="check"><input type="checkbox" id="j-urgent" ${job.urgent ? 'checked' : ''}> Urgent</label>
    </div></div>` : ''}
    ${!collected ? `<div class="card stack" style="margin-bottom:18px"><h2 style="margin:0">Move to</h2>
      <div class="status-row">${statusesFor(job).map(s =>
        `<button class="status-btn ${s.id === job.status ? 'on' : ''}" data-s="${s.id}" style="--sc:${sc(s.id)}"><span class="dot"></span>${esc(s.label)}</button>`).join('')}</div></div>` : ''}
    <div class="job-layout">
      <div class="stack">
        <div class="card"><div class="row"><h2 style="margin:0">Customer</h2><span class="spacer"></span>
          <a class="btn small" href="#customer-${job.customerId}">Open customer</a></div>
          <dl class="kv" style="margin-top:12px">
            <dt>Name</dt><dd>${esc(customer?.name || job.customerName)}</dd>
            <dt>Cell</dt><dd class="num">${esc(customer?.phone || job.customerPhone)}</dd>
            ${customer?.noWhatsapp ? '<dt>WhatsApp</dt><dd><b>Doesn’t use WhatsApp</b></dd>'
              : customer?.whatsapp ? `<dt>WhatsApp</dt><dd class="num">${esc(customer.whatsapp)}${repo.digits(customer.whatsapp) === repo.digits(customer.phone) ? ' <span class="muted">(same as cell)</span>' : ''}</dd>` : ''}
            ${customer?.email ? `<dt>Email</dt><dd>${esc(customer.email)}</dd>` : customer?.noEmail ? '<dt>Email</dt><dd>Doesn’t use email: <b>send reminders on WhatsApp</b></dd>' : ''}
            ${customer?.contactPref ? `<dt>Contact by</dt><dd><b>${esc(contactPrefLabel(customer.contactPref))}</b></dd>` : ''}
            ${customer?.area ? `<dt>Area</dt><dd>${esc(customer.area)}</dd>` : ''}
          </dl></div>
        <div class="card"><div class="row"><h2 style="margin:0">Device</h2><span class="spacer"></span>
          ${!collected ? '<button class="btn small" id="j-edit-dev">Edit</button>' : ''}</div>
          <dl class="kv" style="margin-top:12px">
            <dt>Type</dt><dd>${esc(deviceType(job.deviceType)?.label || job.deviceType)}</dd>
            <dt>Model</dt><dd>${esc(job.model)}${job.colour ? `, ${esc(job.colour)}` : ''}</dd>
            <dt>IMEI / serial</dt><dd class="mono">${esc(job.serial || '—')}</dd>
            <dt>Powers on</dt><dd>${esc(job.powersOn || '—')}</dd>
            <dt>Fault</dt><dd>${list(job.faults)}${job.faultNotes ? `<div style="margin-top:6px">${esc(job.faultNotes)}</div>` : ''}</dd>
            ${(job.history || []).length ? `<dt>History</dt><dd>${list(job.history)}</dd>` : ''}
            <dt>Condition</dt><dd>${list(job.damage)}${job.conditionNotes ? `<div style="margin-top:6px">${esc(job.conditionNotes)}</div>` : ''}</dd>
            <dt>Left with it</dt><dd>${list(job.accessories)}</dd>
            <dt>Passcode</dt><dd>${job.passcodeGiven ? (collected ? 'Deleted at collection' : '<button class="btn small" id="j-pass">Show passcode</button>') : 'Not given'}</dd>
            ${job.internalNotes ? `<dt>Tech notes</dt><dd>${esc(job.internalNotes)}</dd>` : ''}
          </dl></div>
        <div class="card stack"><div class="row"><h2 style="margin:0">Parts &amp; labour</h2><span class="spacer"></span>
          ${!collected ? '<button class="btn small" id="j-add-stock">+ From stock</button><button class="btn small" id="j-add-price">+ From price list</button><button class="btn small" id="j-add-custom">+ Custom line</button>' : ''}
          ${!collected && job.jobType !== 'warranty' && (job.lines || []).length ? '<button class="btn small primary" id="j-send-quote">Send quote</button>' : ''}</div>
          ${(job.lines || []).length ? `<div style="overflow-x:auto"><table class="lines num">
            <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th><th></th></tr></thead>
            <tbody>${job.lines.map((l, i) => `<tr><td>${esc(l.name)}${l.productId ? ' <span class="tag">stock</span>' : ''}</td><td>${esc(l.qty)}</td><td>${money(l.price)}</td><td>${money(l.qty * l.price)}</td>
              <td>${!collected ? `<button class="btn small ghost" data-rm-line="${i}" aria-label="Remove ${esc(l.name)}">×</button>` : ''}</td></tr>`).join('')}</tbody>
            <tfoot><tr><td colspan="3">Total${job.jobType === 'warranty' ? ' (warranty: customer pays R0)' : ''}</td><td>${money(repo.linesTotal(job.lines))}</td><td></td></tr></tfoot>
          </table></div>` : '<p class="muted" style="margin:0">No parts or labour added yet. Lines set the quote automatically.</p>'}
        </div>
        <div class="card stack"><h2 style="margin:0">Work done</h2>
          <textarea id="j-workdone" rows="3" placeholder="What was repaired or replaced. Printed on the certificate of completion." ${collected ? 'readonly' : ''}>${esc(job.workDone || '')}</textarea>
          ${!collected ? '<div class="row"><span class="spacer"></span><button class="btn" id="j-workdone-save">Save work done</button></div>' : ''}
        </div>
        <div class="card"><div class="row"><h2 style="margin:0">Photos</h2><span class="spacer"></span>
          <span class="muted">${photos.length}</span></div>
          <div class="photo-grid" style="margin-top:12px">
            ${photos.map((p, i) => `<a class="photo" href="${photoUrls[i]}" target="_blank" rel="noopener"><img src="${photoUrls[i]}" alt="${esc(p.caption || 'Job photo')}">
              <span class="cap">${esc(p.caption || '')} · ${esc(p.staffName || '')}</span></a>`).join('')}
            <label class="add-photo"><input type="file" accept="image/*" multiple id="j-photo">+ Add photo</label>
          </div></div>
        <div class="card"><h2>Signatures</h2><div class="row" style="align-items:flex-start">
          ${sigIn ? `<div><img class="sig-img" src="${sigIn}" alt="Book-in signature"><div class="muted">Book-in, ${fmtDateTime(job.createdAt)}</div></div>` : '<span class="muted">No book-in signature</span>'}
          ${sigOut ? `<div><img class="sig-img" src="${sigOut}" alt="Collection signature"><div class="muted">Collection, ${fmtDateTime(job.collectedAt)}</div></div>` : ''}
        </div></div>
      </div>
      <div class="stack">
        ${job.reportNo ? `<div class="card stack"><div class="row"><h2 style="margin:0">Damage report ${esc(job.reportNo)}</h2><span class="spacer"></span>
          <span class="tag ${job.report?.result === 'ber' ? 'hot' : ''}">${job.report?.result === 'ber' ? 'Beyond economical repair' : 'Repairable'}</span></div>
          <dl class="kv"><dt>Cause</dt><dd>${esc(job.report?.cause || '—')}</dd><dt>Type of damage</dt><dd>${esc(damageTypeText(job.report) || '—')}</dd><dt>Found</dt><dd>${esc((job.report?.findings || []).join(', ') || '—')}</dd>
            <dt>${job.report?.result === 'ber' ? 'Replacement' : 'Repair cost'}</dt><dd class="num">${money(job.report?.result === 'ber' ? job.report?.replacementValue : job.report?.repairCost)}</dd>
            <dt>Assessed</dt><dd>${fmtDate(job.report?.assessedAt)} by ${esc(job.report?.technician || '')}</dd></dl>
          <div class="row">${job.report?.result === 'ber'
            ? '<button class="btn small primary" id="j-report-email">Email BER report to client</button>'
            : '<button class="btn small primary" id="j-report-price">Email report + price to client</button>'}
            <button class="btn small" id="j-report-print">Check PDF</button><button class="btn small ghost" id="j-report-edit">Edit</button></div>
          <p class="muted" style="margin:0">${job.report?.result === 'ber'
            ? 'Tap <b>Check PDF</b> to see the report, then email it: the client is told it is beyond economical repair, with your reason, and gets the PDF for their insurer.'
            : 'Tap <b>Check PDF</b> to see the report, then <b>Email report + price to client</b>: one email with the PDF report and the repair price to accept or decline online. The R450 report fee is waived if they go ahead.'}</p>
        </div>` : ''}
        <div class="card"><div class="row"><h2 style="margin:0">Money</h2><span class="spacer"></span>
          ${!collected && job.jobType !== 'warranty' ? '<button class="btn small primary" id="j-quote-cust">Quote customer</button>' : ''}
          ${!collected ? '<button class="btn small" id="j-quote">Change price</button>' : ''}</div>
          <dl class="kv num" style="margin-top:12px">
            <dt>Quote</dt><dd>${job.jobType === 'warranty' ? 'No charge (warranty)' : job.quote === null ? 'After assessment' : money(job.quote)}${job.quoteNote ? ` <span class="muted">· ${esc(job.quoteNote)}</span>` : ''}</dd>
            <dt>Paid so far</dt><dd>${money(m$.paid)}</dd>
            ${!collected ? `<dt>Still to pay</dt><dd><b>${job.quote === null && job.jobType !== 'warranty' ? '—' : money(m$.due)}</b></dd>` : ''}
            ${repo.auth.isOwner() && m$.costs ? `<dt>Costs <span class="badge owner">owner</span></dt><dd>${money(m$.costs)} · profit ${money(m$.paid - m$.costs)}</dd>` : ''}
            ${job.outcome ? `<dt>Outcome</dt><dd><b>${esc(repo.outcomeLabel(job.outcome))}</b>${job.closeNote ? ` · ${esc(job.closeNote)}` : ''}</dd>` : ''}
            ${job.status === 'collected' ? `<dt>Warranty to</dt><dd>${job.warrantyUntil ? fmtDate(job.warrantyUntil) : '—'}</dd>
              <dt>Handed back</dt><dd>${fmtDateTime(job.collectedAt)} by ${esc(job.collectedByName || '')}</dd>` : ''}
            <dt>Ready by</dt><dd>${job.dueDate ? fmtDate(job.dueDate) : '—'}</dd>
            <dt>Return</dt><dd>${esc(collectionLabel(job.collection))}</dd>
          </dl>
          ${payments.length ? `<div style="overflow-x:auto;margin-top:12px"><table class="lines num"><tbody>
            ${payments.map(p => `<tr><td>${fmtDateTime(p.createdAt)}</td><td>${esc(repo.PAYMENT_KINDS[p.kind])}${p.kind === 'expense' ? ` · ${esc(p.category || 'Parts')}` : ` · ${esc(p.method)}`}</td>
              <td>${repo.isIn(p) ? '' : '−'}${money(p.amount)}</td>
              <td>${repo.auth.isOwner() ? `<button class="btn small ghost" data-rm-pay="${p.id}" aria-label="Remove entry">×</button>` : ''}</td></tr>`).join('')}
          </tbody></table></div>` : ''}
          ${quotes.length ? `<div class="list" style="margin-top:12px">${quotes.map(q => `<a class="list-row" href="#quote-${q.id}">
            <span class="grow"><b class="mono">${esc(q.quoteNo)}</b> · quote<div class="muted">${fmtDate(q.sentAt || q.createdAt)}</div></span>
            <b class="num">${money(q.total)}</b>${quotePill(q)}</a>`).join('')}</div>` : ''}
          <div class="row" style="margin-top:12px">
            <button class="btn small" data-pay="payment">+ Payment</button>
            <button class="btn small" data-pay="deposit">+ Deposit</button>
            <button class="btn small" data-pay="refund">Refund</button>
            <button class="btn small" data-pay="expense">+ Part cost</button>
          </div></div>
        <div class="card stack"><div class="row"><h2 style="margin:0">Tasks</h2><span class="spacer"></span>
          <button class="btn small" id="j-task-add">+ Task</button></div>
          ${tasks.length ? `<div class="list">${tasks.map(taskRow).join('')}</div>` : '<p class="muted" style="margin:0">No tasks. Add one to remember a call-back or a part to order.</p>'}
        </div>
        <div class="card stack"><h2 style="margin:0">Customer tracking</h2>
          ${repo.auth.cloud ? `<p class="muted" style="margin:0">The customer scans the QR on their job card to see the live status.</p>
            <div class="row" style="align-items:center"><div class="qr" id="j-qr"></div>
              <div class="stack" style="gap:8px;flex:1;min-width:0"><code class="track-link" id="j-track-url"></code>
                <button class="btn small" id="j-track-copy">Copy link</button></div></div>`
            : '<p class="muted" style="margin:0">Tracking links work once the cloud database is connected.</p>'}
          ${job.referral ? `<p class="muted" style="margin:0">Heard about us: ${esc(job.referral)}</p>` : ''}
        </div>
        <div class="card stack"><h2 style="margin:0">Add a note</h2>
          <textarea id="j-note" rows="3" placeholder="What you found, what you did, what the customer said…"></textarea>
          <div class="row"><span class="spacer"></span><button class="btn primary" id="j-note-add">Add note</button></div></div>
        <div class="card"><h2>History</h2>
          <ol class="timeline">${events.map(e => `<li class="${e.type === 'note' ? 'note' : ''}">
            <div>${esc(e.text)}</div><div class="when">${fmtDateTime(e.at)} · ${esc(e.staffName)}</div></li>`).join('')}</ol></div>
        ${repo.auth.isOwner() ? '<button class="btn danger" id="j-delete">Delete job (owner only)</button>' : ''}
      </div>
    </div>`;

  const reload = () => renderJob(view, id);

  // Phase 2: technician, urgent, parts & labour, work done, tracking, warranty, certificate
  const techSel = $('#j-tech', view);
  if (techSel) {
    repo.listStaff().then(staff => {
      techSel.insertAdjacentHTML('beforeend', staff.filter(s => s.active !== false || s.id === job.technicianId)
        .map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join(''));
      techSel.value = job.technicianId || '';
    });
    techSel.onchange = async () => { job = await repo.assignTech(job, techSel.value); toast(job.technicianName ? `Assigned to ${job.technicianName}` : 'Unassigned'); reload(); };
  }
  const outSel = $('#j-out', view);
  // Picking a repairer opens a check: the short code (editable) and the exact SMS they will get, before anything is saved.
  const sendOutModal = pick => {
    const other = !pick;
    const smsOn = shopSettings.repairerSms !== false;
    const m = modal(`<h2>${other ? 'Out for delivery to someone else' : `Send ${esc(job.jobNo)} to ${esc(pick.name)}`}</h2>
      ${other ? `<label class="field">Who has it? <span class="hint">name and company</span><input id="so-name" maxlength="80" placeholder="e.g. Sipho (Fix-It Lab) – iPhone boards"></label>` : ''}
      <label class="field">Their cell number <span class="hint">${other ? 'optional: ' : ''}for the SMS and reminders</span><input id="so-phone" type="tel" maxlength="30" value="${esc(pick?.phone || '')}" placeholder="082 123 4567"></label>
      <label class="field">Short code in the SMS <span class="hint">device-fault-job, change it if you like (e.g. PS5-BEEPON-${esc(job.jobNo)})</span>
        <input id="so-code" maxlength="40" value="${esc(job.sentTo && job.sentCode ? job.sentCode : sendOutCode(job))}" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <div class="sms-preview"><div class="muted" id="so-count"></div><div id="so-text"></div></div>
      <p class="muted" id="so-note" style="margin:0"></p>
      <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="so-ok">Save</button></div>`);
    const name = () => other ? $('#so-name', m.el).value.trim() : pick.name;
    const draw = () => {
      const phone = $('#so-phone', m.el).value.trim(), code = repo.cleanCode($('#so-code', m.el).value);
      const text = repo.repairerSmsText(shopSettings, name() || 'there', code || job.jobNo);
      const willSend = smsOn && repo.digits(phone).length >= 9;
      $('#so-text', m.el).textContent = text;
      $('#so-count', m.el).textContent = `SMS preview · ${text.length}/160 characters · 1 credit`;
      $('#so-note', m.el).textContent = !smsOn ? 'Repairer SMS is switched off in Settings, so nothing is sent. The job is just marked as out for delivery.'
        : !willSend ? 'No cell number, so no SMS. The job is just marked as out for delivery.'
        : `Sends this SMS now, then a reminder every ${Number(shopSettings.repairerRemindDays ?? 3) || '–'} days until it is back. The customer isn’t told.`;
      $('#so-ok', m.el).textContent = willSend ? 'Save and send SMS' : 'Save';
    };
    m.el.addEventListener('input', draw); draw();
    m.el.querySelector('[data-close]').addEventListener('click', () => { outSel.value = job.sentTo || ''; });
    ($('#so-name', m.el) || $('#so-code', m.el)).focus();
    $('#so-ok', m.el).onclick = async () => {
      const btn = $('#so-ok', m.el); btn.disabled = true;
      try {
        const r = await repo.sendOut(job, name(), $('#so-phone', m.el).value, $('#so-code', m.el).value);
        job = r.job; m.close();
        toast(r.sms?.sent ? `Out for delivery to ${job.sentTo}. SMS sent to them.` : r.sms?.error ? `Out for delivery to ${job.sentTo}, but the SMS failed: ${r.sms.error}`
          : `Out for delivery to ${job.sentTo}${r.sms?.skipped && r.sms.skipped !== 'No cell number' ? ` (no SMS: ${r.sms.skipped})` : ''}`, r.sms?.error ? 'error' : '');
        reload();
      } catch (e) { btn.disabled = false; toast(e.message, 'error'); }
    };
  };
  if (outSel) outSel.onchange = async () => {
    try {
      if (!outSel.value) { job = await repo.backInShop(job); toast('Back in the shop'); return reload(); }
      sendOutModal(outSel.value === '__other' ? null : repairers.find(r => r.name === outSel.value));
    } catch (e) { toast(e.message, 'error'); outSel.value = job.sentTo || ''; }
  };
  $$('[data-stage]', view).forEach(b => b.onclick = async () => {
    try {
      const stage = b.dataset.stage;
      if (stage === 'done' && job.sentPhone && shopSettings.repairerSms !== false) {
        const text = repo.repairerInvoiceSms(shopSettings, job.sentTo, job.sentCode || job.jobNo);
        if (!await confirmBox(`Mark as collected from ${job.sentTo.split(' – ')[0]} and send this SMS to ${job.sentPhone}?\n\n“${text}”\n\n(${text.length}/160 characters, 1 credit. Reminders stop.)`, { ok: 'Collected, send SMS' })) return;
      }
      job = await repo.setSentStage(job, stage);
      const sms = job.sms; delete job.sms;
      toast(sms?.sent ? `${job.sentTo.split(' – ')[0]}: Collected. Invoice SMS sent.` : sms?.error ? `Collected, but the SMS failed: ${sms.error}`
        : `${job.sentTo.split(' – ')[0]}: ${repo.sentStageLabel(job)}${sms?.skipped ? ` (no SMS: ${sms.skipped})` : ''}`, sms?.error ? 'error' : '');
      reload();
    }
    catch (e) { toast(e.message, 'error'); }
  });
  $('#j-out-edit', view)?.addEventListener('click', () => {
    const known = repairers.find(r => r.name === job.sentTo);
    sendOutModal({ name: job.sentTo, phone: known?.phone || job.sentPhone || '' });
  });
  $('#j-back', view)?.addEventListener('click', async () => { job = await repo.backInShop(job); toast('Back in the shop'); reload(); });
  $('#j-urgent', view)?.addEventListener('change', async e => { job = await repo.setUrgent(job, e.target.checked); reload(); });
  $$('[data-rm-line]', view).forEach(b => b.onclick = async () => {
    job = await repo.removeLine(job, Number(b.dataset.rmLine)); reload();
  });
  $('#j-add-stock', view)?.addEventListener('click', () => stockModal(job, reload));
  // Phase 5: the parts & labour become a quote (Q-0001) the customer accepts online.
  $('#j-send-quote', view)?.addEventListener('click', async () => {
    try { const q = await repo.quoteFromJob(job); go('quote-' + q.id); }
    catch (ex) { toast(ex.message, 'error'); }
  });
  $('#j-add-price', view)?.addEventListener('click', () => priceModal(job, reload));
  // Phase 3: money + tasks
  $$('[data-pay]', view).forEach(b => b.onclick = () => paymentModal(job, b.dataset.pay, m$, reload));
  $$('[data-rm-pay]', view).forEach(b => b.onclick = async () => {
    const p = payments.find(x => x.id === b.dataset.rmPay);
    if (await confirmBox(`Remove this ${repo.PAYMENT_KINDS[p.kind].toLowerCase()} of ${money(p.amount)}?`, { ok: 'Remove', danger: true })) {
      await repo.deletePayment(p, job); toast('Entry removed'); reload();
    }
  });
  $('#j-task-add', view).onclick = () => taskModal({ job }, reload);
  bindTaskRows(view, tasks, reload);
  $('#j-add-custom', view)?.addEventListener('click', () => lineModal(job, { name: '', qty: 1, price: '' }, reload));
  $('#j-workdone-save', view)?.addEventListener('click', async () => {
    job = await repo.setWorkDone(job, $('#j-workdone', view).value); toast('Work done saved');
  });
  $('#j-cert', view)?.addEventListener('click', () => printCompletion(job));
  $('#j-warranty', view)?.addEventListener('click', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const inWarranty = job.warrantyUntil && job.warrantyUntil >= today;
    if (!inWarranty && !(await confirmBox(job.warrantyUntil
      ? `Warranty ended on ${fmtDate(job.warrantyUntil)}. Book it in as a warranty return anyway?`
      : 'No warranty date was set on this job. Book it in as a warranty return anyway?', { ok: 'Yes, warranty return' }))) return;
    startWarrantyJob(job, customer);
  });
  if (repo.auth.cloud && $('#j-qr', view)) {
    repo.ensureTrackToken(job).then(j => {
      job = j;
      const url = repo.trackUrl(j);
      $('#j-track-url', view).textContent = url;
      $('#j-qr', view).innerHTML = qrSvg(url, 3);
      $('#j-track-copy', view).onclick = async () => {
        try { await navigator.clipboard.writeText(url); toast('Tracking link copied'); }
        catch { toast('Select the link and copy it'); }
      };
    });
  }
  $$('[data-s]', view).forEach(b => b.onclick = async () => {
    job = await repo.setStatus(job, b.dataset.s);
    toast(`${job.jobNo}: ${jobStatusLabel(job)}`);
    reload();
  });
  $('#j-wa', view).onclick = () => openWhatsApp(job);
  $('#j-print', view).onclick = () => printJobCard(job);
  $('#j-print-one', view)?.addEventListener('click', () => printJobCard(job, { single: true }));
  $('#j-label', view).onclick = () => printLabel(job);
  $('#j-report', view)?.addEventListener('click', () => reportModal(job, photos, reload));
  $('#j-report-edit', view)?.addEventListener('click', () => reportModal(job, photos, reload));
  if (sessionStorage.getItem('openReportFor') === job.id) { sessionStorage.removeItem('openReportFor'); reportModal(job, photos, reload); }
  $('#j-report-print', view)?.addEventListener('click', () => checkReportPdf(job, photos));
  $('#j-report-price', view)?.addEventListener('click', async () => {
    const cost = Number(job.report?.repairCost);
    if (!(cost > 0)) return toast('Add the repair cost on the damage report first (tap Edit).', 'error');
    if (!(await confirmBox(`Email ${job.customerName} the damage report PDF and the repair price of ${money(cost)} to accept or decline online? The job moves to Assessed. The R450 report fee is waived if they go ahead.`, { ok: 'Send email' }))) return;
    try {
      const q = await repo.insuranceRepairQuote(job);
      const r = await repo.sendQuote(q);
      toast(r.email?.sent ? `Report + price emailed to ${r.email.to}` : `Quote ${r.quote.quoteNo} saved, not emailed: ${r.email?.skipped || r.email?.error}`, r.email?.sent ? '' : 'error');
    } catch (ex) { toast(ex.message, 'error'); }
    reload();
  });
  $('#j-report-email', view)?.addEventListener('click', async () => {
    const ber = job.report?.result === 'ber';
    if (!(await confirmBox(ber
      ? `Email ${job.customerName} that their ${job.model} is beyond economical repair, with your reason, the PDF report and the collection / e-waste / assessment fee terms? The job then moves to Ready – not fixed.`
      : `Email the damage report PDF to ${job.customerName}?`, { ok: 'Send email' }))) return;
    const r = await repo.emailReport(job);
    toast(r.sent ? `Report emailed to ${r.to}` : `Not emailed: ${r.skipped || r.error}`, r.sent ? '' : 'error');
    if (r.sent) reload();
  });
  $('#j-hand', view)?.addEventListener('click', () => handBack(job, reload));
  $('#j-close', view)?.addEventListener('click', () => closeJobModal(job, reload));
  $('#j-pass', view)?.addEventListener('click', async () => {
    const code = await repo.getPasscode(job);
    const m = modal(`<h2>Passcode for ${esc(job.jobNo)}</h2>
      <div class="passcode-box">${esc(code || 'Not stored')}</div>
      <p class="muted" style="margin:0">Viewing is logged in the job history.</p>
      <div class="modal-actions"><button class="btn primary" data-close>Done</button></div>`);
    m.el.querySelector('[data-close]').addEventListener('click', reload);
  });
  $('#j-note-add', view).onclick = async () => {
    const t = $('#j-note', view).value;
    if (!t.trim()) return;
    await repo.addNote(job, t);
    toast('Note added');
    reload();
  };
  $('#j-photo', view).onchange = async e => {
    for (const f of e.target.files) await repo.addPhoto(job, await compressImage(f), 'During repair');
    toast('Photo added');
    reload();
  };
  // "Quote customer": type what it costs (e.g. screen R5 500), then send it for the customer to accept online.
  $('#j-quote-cust', view)?.addEventListener('click', () => quoteCustomer());
  function quoteCustomer(pre = {}) {
    const lines = job.lines || [];
    const what = `${(job.faults || [])[0] ? `${job.faults[0]} repair` : 'Repair'} – ${job.model}`;
    const m = modal(`<h2>Quote ${esc(job.customerName)}</h2>
      ${lines.length ? `<p class="muted" style="margin:0">Already on this job: ${lines.map(l => `${esc(l.name)} ${money(l.qty * l.price)}`).join(', ')} (total ${money(repo.linesTotal(lines))}). Add another item below, or leave it empty to quote these.</p>` : ''}
      <label class="field">What you’re quoting<input type="text" id="qc-what" value="${esc(pre.what ?? (lines.length ? '' : what))}" placeholder="e.g. Screen replacement – ${esc(job.model)}"></label>
      <label class="field">Price (R)<input type="number" id="qc-price" inputmode="decimal" min="0" value="${esc(pre.price ?? '')}" placeholder="e.g. 5500"></label>
      <p class="muted" style="margin:0">Next you’ll see the quote. Tap <b>Send quote</b> there to email it, or WhatsApp the link. The customer taps Accept or Decline.</p>
      <p class="error-msg" id="qc-err" hidden></p>
      <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="qc-go">Create quote</button></div>`);
    const btn = m.el.querySelector('#qc-go');
    btn.onclick = async () => {
      const err = t => { const e = m.el.querySelector('#qc-err'); e.textContent = t; e.hidden = !t; };
      const name = m.el.querySelector('#qc-what').value.trim(), price = Number(m.el.querySelector('#qc-price').value);
      if (name && !(price > 0)) return err('Enter the price.');
      if (!name && price > 0) return err('Say what the price is for.');
      if (!name && !lines.length) return err('Enter what you’re quoting and the price.');
      btn.disabled = true;
      try {
        if (name) job = await repo.setLines(job, [...lines, { name, qty: 1, price }], `Added 1 × ${name} @ R${price}`);
        const q = await repo.quoteFromJob(job);
        m.close();
        go('quote-' + q.id);
      } catch (ex) { err(ex.message); btn.disabled = false; }
    };
    setTimeout(() => m.el.querySelector(lines.length && !pre.what ? '#qc-what' : '#qc-price').focus(), 50);
  }
  $('#j-quote', view)?.addEventListener('click', () => {
    const m = modal(`<h2>Change price</h2>
      <label class="field">New price (R) <span class="hint">leave empty for “after assessment”</span>
        <input type="number" id="m-q" inputmode="decimal" min="0" value="${job.quote ?? ''}"></label>
      <label class="field">Reason / what it covers<input type="text" id="m-qn" value="${esc(job.quoteNote || '')}"></label>
      <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="m-save">Save quote</button></div>`);
    m.el.querySelector('#m-save').onclick = async () => {
      await repo.updateQuote(job, { quote: m.el.querySelector('#m-q').value, quoteNote: m.el.querySelector('#m-qn').value });
      m.close(); toast('Quote updated'); reload();
    };
  });
  $('#j-edit-dev', view)?.addEventListener('click', () => {
    const m = modal(`<h2>Edit device</h2>
      <label class="field">Device type<select id="m-type">${DEVICE_TYPES.map(t => `<option value="${t.id}" ${t.id === job.deviceType ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
      ${modelPickerHtml('m-model', job.deviceType, job.model)}
      <p class="error-msg" id="m-err" hidden></p>
      <label class="field">Colour<input type="text" id="m-colour" value="${esc(job.colour || '')}"></label>
      <label class="field">IMEI / serial<input type="text" id="m-serial" value="${esc(job.serial || '')}"></label>
      <label class="field">Ready by<input type="date" id="m-due" value="${esc(job.dueDate || '')}"></label>
      <label class="field">Tech notes<textarea id="m-int" rows="2">${esc(job.internalNotes || '')}</textarea></label>
      <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="m-save">Save</button></div>`);
    const picker = wireModelPicker(m.el, 'm-model');
    const typeSel = m.el.querySelector('#m-type');
    // A new device type means a new model: the list switches to that type's models.
    typeSel.onchange = () => picker.setType(typeSel.value);
    m.el.querySelector('#m-save').onclick = async () => {
      const v = s => m.el.querySelector(s).value;
      const type = typeSel.value, model = v('#m-model').trim();
      if (!model) { const e = m.el.querySelector('#m-err'); e.textContent = 'Choose the model (or “Other” and type it).'; e.hidden = false; return; }
      const changed = type !== job.deviceType || model !== job.model;
      await repo.updateJobFields(job, { deviceType: type, model, colour: v('#m-colour'), serial: v('#m-serial'),
        dueDate: v('#m-due'), internalNotes: v('#m-int') },
        changed ? `device details (was ${deviceType(job.deviceType)?.label || job.deviceType} ${job.model}, now ${deviceType(type)?.label || type} ${model})` : 'device details');
      m.close(); toast('Saved'); reload();
    };
  });
  $('#j-delete', view)?.addEventListener('click', async () => {
    if (!(await confirmBox(`Delete ${job.jobNo} for good? Photos, signatures and history are removed too.`, { ok: 'Delete job', danger: true }))) return;
    await repo.deleteJob(job);
    toast(`${job.jobNo} deleted`);
    go('jobs');
  });
}

// ───────────── Parts & labour ─────────────
// Website prices are matched to the job's model first (e.g. "iPhone 13 Pro" finds the iPhone 13 Pro repair list).
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Website price list search. Used by jobs and quotes; onLine({name, qty, price}) saves the chosen line.
export async function pickFromPriceList(model, onLine, okLabel = 'Add to job') {
  const items = await repo.priceList();
  const modelN = norm(model);
  // Best device match: the longest website device name the model starts with ("iPhone 13 Pro Max" ≠ "iPhone 13").
  const devices = [...new Set(items.map(it => norm(it.device)))];
  const best = devices.filter(d => modelN === d || modelN.startsWith(d + ' ')).sort((a, b) => b.length - a.length)[0];
  const m = modal(`
    <h2>Add from price list</h2>
    <input type="search" id="pl-q" placeholder="Search e.g. ${esc(model || 'iPhone 13')} screen" autocomplete="off">
    <div class="result-list" id="pl-list" style="max-height:52vh;overflow:auto"></div>
    <p class="muted" style="margin:0">Prices from your website (iassist.net.za). Items priced R0 there aren't listed.</p>
    <div class="modal-actions"><button class="btn" data-close>Close</button></div>`, { wide: true });
  const q = m.el.querySelector('#pl-q'), list = m.el.querySelector('#pl-list');
  const draw = () => {
    const words = norm(q.value).split(' ').filter(Boolean);
    let hits = items.filter(it => words.every(w => norm(`${it.device} ${it.item}`).includes(w)));
    if (!words.length) hits = best ? items.filter(it => norm(it.device) === best) : [];
    list.innerHTML = hits.slice(0, 60).map(it => `<button class="result" data-i="${items.indexOf(it)}">
        <span style="flex:1"><b>${esc(it.item)}</b><div class="meta">${esc(it.device)}</div></span><b class="num">${money(it.price)}</b></button>`).join('')
      || `<p class="muted">${words.length ? 'Nothing matches. Try fewer words, or add a custom line.' : model ? `No website prices for “${esc(model)}”. Search above, or add a custom line.` : 'Type to search the price list.'}</p>`;
    list.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
      const it = items[Number(b.dataset.i)];
      m.close();
      editLineModal({ name: `${it.device}: ${it.item}`, qty: 1, price: it.price }, onLine, okLabel);
    });
  };
  q.oninput = draw;
  draw();
  q.focus();
}

export function editLineModal(line, onLine, okLabel = 'Add to job') {
  const m = modal(`
    <h2>${line.name ? 'Add line' : 'Add custom line'}</h2>
    <label class="field">Item<input type="text" id="ln-name" value="${esc(line.name)}" placeholder="e.g. Labour, Screen protector"></label>
    <div class="grid-2">
      <label class="field">Qty<input type="number" id="ln-qty" min="1" step="1" value="${esc(line.qty)}"></label>
      <label class="field">Price each (R)<input type="number" id="ln-price" min="0" step="0.01" inputmode="decimal" value="${esc(line.price)}"></label>
    </div>
    <p class="error-msg" id="ln-err" hidden></p>
    <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="ln-ok">${esc(okLabel)}</button></div>`);
  m.el.querySelector('#ln-ok').onclick = async () => {
    const name = m.el.querySelector('#ln-name').value.trim();
    const qty = Math.max(1, Math.round(Number(m.el.querySelector('#ln-qty').value) || 1));
    const price = Number(m.el.querySelector('#ln-price').value);
    const err = m.el.querySelector('#ln-err');
    if (!name) { err.textContent = 'Enter what the line is for.'; err.hidden = false; return; }
    if (!(price >= 0) || m.el.querySelector('#ln-price').value === '') { err.textContent = 'Enter a price (0 is fine for free items).'; err.hidden = false; return; }
    await onLine({ name, qty, price });
    m.close();
  };
}

const addJobLine = (job, after) => async l => {
  await repo.setLines(job, [...(job.lines || []), l], `Added ${l.qty} × ${l.name} @ R${l.price}`);
  toast('Line added'); after();
};
const priceModal = (job, after) => pickFromPriceList(job.model, addJobLine(job, after));
const lineModal = (job, line, after) => editLineModal(line, addJobLine(job, after));

// ───────────── Parts from stock ─────────────
async function stockModal(job, after) {
  const items = (await repo.listProducts()).filter(p => p.qty > 0);
  const m = modal(`
    <h2>Use a part from stock</h2>
    <input type="search" id="sk-q" placeholder="Search e.g. ${esc(job.model)} screen" autocomplete="off">
    <div class="result-list" id="sk-list" style="max-height:50vh;overflow:auto"></div>
    <div class="modal-actions"><button class="btn" data-close>Close</button></div>`, { wide: true });
  const q = m.el.querySelector('#sk-q'), list = m.el.querySelector('#sk-list');
  const model = norm(job.model);
  const draw = () => {
    const words = norm(q.value).split(' ').filter(Boolean);
    let hits = items.filter(p => words.every(w => norm(`${p.name} ${p.device || ''} ${p.category || ''} ${p.sku || ''}`).includes(w)));
    if (!words.length) hits.sort((a, b) => (norm(b.device || b.name).includes(model) ? 1 : 0) - (norm(a.device || a.name).includes(model) ? 1 : 0));
    list.innerHTML = hits.slice(0, 60).map(p => `<button class="result" data-p="${p.id}">
        <span style="flex:1"><b>${esc(p.name)}</b><div class="meta">${esc([p.device, p.category, `${p.qty} in stock`].filter(Boolean).join(' · '))}</div></span>
        <b class="num">${money(p.sellPrice)}</b></button>`).join('')
      || `<p class="muted">${items.length ? 'Nothing matches.' : 'Nothing in stock yet. Add parts on the Stock page.'}</p>`;
    list.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => {
      const p = items.find(x => x.id === b.dataset.p);
      try { await repo.useStock(job, p, 1); m.close(); toast(`${p.name} taken from stock`); after(); }
      catch (ex) { toast(ex.message, 'error'); }
    });
  };
  q.oninput = draw; draw(); q.focus();
}

// ───────────── Money on a job ─────────────
function paymentModal(job, kind, m$, after) {
  const isCost = kind === 'expense';
  const suggested = kind === 'payment' ? (m$.due || '') : '';
  const m = modal(`
    <h2>${isCost ? 'Record a part cost' : `Add ${repo.PAYMENT_KINDS[kind].toLowerCase()}`} · ${esc(job.jobNo)}</h2>
    ${isCost ? '<p class="muted" style="margin:0">What the part or service cost the shop. Only the owner sees costs and profit.</p>' : ''}
    <div class="grid-2">
      <label class="field">Amount (R)<input type="number" id="pm-amt" inputmode="decimal" min="0" step="0.01" value="${esc(suggested)}"></label>
      ${isCost
        ? `<label class="field">Type<select id="pm-cat">${repo.EXPENSE_CATEGORIES.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>`
        : `<label class="field">Method<select id="pm-method">${repo.MONEY_METHODS.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>`}
    </div>
    ${isCost ? `<label class="field">Paid with<select id="pm-method">${repo.MONEY_METHODS.map(c => `<option ${c === 'EFT' ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : ''}
    <label class="field">Note <span class="hint">optional</span><input type="text" id="pm-note" placeholder="${isCost ? 'e.g. Screen from supplier' : kind === 'refund' ? 'Why the refund?' : ''}"></label>
    <p class="error-msg" id="pm-err" hidden></p>
    <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="pm-ok">Save</button></div>`);
  m.el.querySelector('#pm-ok').onclick = async () => {
    try {
      await repo.addPayment({ job, kind, amount: m.el.querySelector('#pm-amt').value, method: m.el.querySelector('#pm-method').value,
        category: m.el.querySelector('#pm-cat')?.value || '', note: m.el.querySelector('#pm-note').value });
      m.close(); toast('Saved'); after();
    } catch (ex) { const e = m.el.querySelector('#pm-err'); e.textContent = ex.message; e.hidden = false; }
  };
}

// ───────────── Hand back ─────────────
export async function handBack(job, after) {
  const s = await repo.getSettings();
  const m$ = repo.jobMoney(job, await repo.jobPayments(job.id));
  const balance = job.quote === null && job.jobType !== 'warranty' ? '' : m$.due;
  let method = '';
  const quotes = await repo.quotesForJob(job.id);
  // Insurance (damage report) jobs: the damage report fee (R450). Normal repairs: the assessment fee (R200).
  const ins = job.jobType === 'insurance';
  const reportLinesTotal = repo.linesTotal((job.lines || []).filter(l => /damage report/i.test(l.name || '')));
  const feeAmt = ins ? (reportLinesTotal || Number(s.reportFee ?? 450)) : Number(s.assessmentFee || 200);
  const feeName = ins ? 'damage report fee' : 'assessment fee';
  let outcome = job.status === 'ready' ? 'repaired' : job.status === 'unfixed' ? 'unrepairable'
    : quotes.some(q => q.status === 'declined') && !quotes.some(q => q.status === 'accepted') ? 'declined' : 'repaired';
  const m = modal(`
    <h2>Hand back ${esc(job.jobNo)}</h2>
    <div class="field">What happened?<div class="seg" id="h-out">${repo.HANDBACK_OUTCOMES.map(o => `<button type="button" data-o="${o.id}">${esc(o.label)}</button>`).join('')}</div></div>
    <label class="field">Note <span class="hint">optional</span><input type="text" id="h-note" placeholder="e.g. Board damage, no parts available"></label>
    <label class="check" id="h-fee-row" hidden><input type="checkbox" id="h-fee"> Charge the ${feeName}: <b>${money(feeAmt)}</b></label>
    ${!['ready', 'unfixed'].includes(job.status) ? `<p class="error-msg" style="margin:0">This job is still “${esc(statusLabel(job.status))}”. Only hand it back if the customer is collecting anyway.</p>` : ''}
    <dl class="kv num"><dt>Quote</dt><dd>${job.quote === null ? 'Not set' : money(job.quote)}</dd>
      <dt>Paid so far</dt><dd>${money(m$.paid)}</dd><dt>Still to pay</dt><dd><b>${balance === '' ? '—' : money(balance)}</b></dd></dl>
    <div class="field">Payment<div class="chips" id="pay">${PAY_METHODS.map(p => `<button class="chip" data-p="${p}">${p}</button>`).join('')}</div></div>
    <p class="note-box" id="h-eft" hidden>EFT: only release the device once the money reflects in the account, or the customer shows proof of payment.</p>
    <div class="grid-2">
      <label class="field">Amount paid now (R)<input type="number" id="h-amt" inputmode="decimal" min="0" value="${balance}"></label>
      <div class="field">Warranty (months)<input type="number" id="h-war" inputmode="numeric" min="0" value="${job.status === 'unfixed' ? 0 : esc(s.warrantyMonths)}">
        <div class="chips" style="margin-top:6px"><button type="button" class="chip" data-w="6">6 months: original part</button><button type="button" class="chip" data-w="3">3 months: high copy</button></div></div>
    </div>
    <div class="sig-wrap"><canvas class="sig" id="h-sig" aria-label="Collection signature"></canvas>
      <div class="row"><span class="sig-line">${esc(job.customerName)} signs to confirm they got the device back</span><span class="spacer"></span>
        <button class="btn small" id="h-clear">Clear</button></div></div>
    <p class="muted" style="margin:0">The passcode is deleted when you confirm.</p>
    <p class="error-msg" id="h-err" hidden></p>
    <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary big" id="h-ok">Confirm hand back</button></div>`, { wide: true });
  const pad = signaturePad(m.el.querySelector('#h-sig'));
  const feeBox = m.el.querySelector('#h-fee');
  const paidSoFar = m$.paid;
  const setAmount = () => { m.el.querySelector('#h-amt').value = outcome !== 'repaired'
    ? (feeBox.checked ? Math.max(0, feeAmt - paidSoFar) : 0) : balance; };
  feeBox.onchange = setAmount;
  const paintOut = () => {
    m.el.querySelectorAll('[data-o]').forEach(b => b.classList.toggle('on', b.dataset.o === outcome));
    m.el.querySelector('#h-fee-row').hidden = outcome === 'repaired';
    feeBox.checked = outcome === 'declined' || outcome === 'unrepairable';
    setAmount();
    m.el.querySelector('#h-war').value = outcome === 'repaired' ? (job.status === 'unfixed' ? 0 : s.warrantyMonths) : 0;
  };
  m.el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { outcome = b.dataset.o; paintOut(); });
  m.el.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { m.el.querySelector('#h-war').value = b.dataset.w; });
  paintOut();
  m.el.querySelector('#h-clear').onclick = () => pad.clear();
  m.el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
    method = b.dataset.p;
    m.el.querySelectorAll('[data-p]').forEach(x => x.classList.toggle('on', x === b));
    if (method === 'No charge') m.el.querySelector('#h-amt').value = 0;
    m.el.querySelector('#h-eft').hidden = method !== 'EFT';
  });
  m.el.querySelector('#h-ok').onclick = async () => {
    const err = m.el.querySelector('#h-err');
    if (!method) { err.textContent = 'Choose how they paid (or “No charge”).'; err.hidden = false; return; }
    if (pad.isEmpty()) { err.textContent = 'The customer needs to sign for the device.'; err.hidden = false; return; }
    await repo.handBack(job, { method, amount: m.el.querySelector('#h-amt').value,
      warrantyMonths: m.el.querySelector('#h-war').value, signature: await pad.toBlob(),
      outcome, note: m.el.querySelector('#h-note').value.trim(), assessmentFee: outcome !== 'repaired' && feeBox.checked ? feeAmt : 0 });
    m.close();
    toast(`${job.jobNo} handed back`);
    after();
  };
}

// ───────────── Close a job without handing it back ─────────────
export function closeJobModal(job, after) {
  let outcome = '';
  const m = modal(`
    <h2>Close ${esc(job.jobNo)}</h2>
    <p class="muted" style="margin:0">For a device the customer never collected. If they’re collecting it, use <b>Hand back</b> instead.</p>
    <div class="field">Why is it being closed?<div class="stack" id="c-out" style="gap:8px">${repo.CLOSE_OUTCOMES.map(o => `<button type="button" class="btn" data-o="${o.id}" style="justify-content:flex-start">${esc(o.label)}</button>`).join('')}</div></div>
    <div class="grid-2" id="c-sold" hidden>
      <label class="field">Sold for (R) <span class="hint">optional</span><input type="number" id="c-amt" inputmode="decimal" min="0"></label>
      <label class="field">Paid by<select id="c-method">${repo.MONEY_METHODS.map(x => `<option>${x}</option>`).join('')}</select></label>
    </div>
    <label class="field">Note<input type="text" id="c-note" placeholder="e.g. Final notice sent 3 Feb, no reply"></label>
    <p class="muted" style="margin:0">Make sure the data is erased before a device is sold or recycled. The passcode is deleted when you confirm.</p>
    <p class="error-msg" id="c-err" hidden></p>
    <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="c-ok">Close job</button></div>`, { wide: true });
  m.el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
    outcome = b.dataset.o;
    m.el.querySelectorAll('[data-o]').forEach(x => x.classList.toggle('primary', x === b));
    m.el.querySelector('#c-sold').hidden = outcome !== 'sold';
  });
  m.el.querySelector('#c-ok').onclick = async () => {
    const err = m.el.querySelector('#c-err');
    if (!outcome) { err.textContent = 'Choose why the job is being closed.'; err.hidden = false; return; }
    try {
      await repo.closeJob(job, { outcome, note: m.el.querySelector('#c-note').value, amount: m.el.querySelector('#c-amt').value,
        method: m.el.querySelector('#c-method').value });
      m.close(); toast(`${job.jobNo} closed`); after();
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  };
}

// ───────────── Insurance / damage report ─────────────
async function reportModal(job, photos, after) {
  const s = await repo.getSettings();
  const r = job.report || {};
  const sel = { cause: r.cause || '', findings: [...(r.findings || [])], result: r.result || '', tested: [...(r.testedParts || [])], dtype: r.damageType || '' };
  const tx = r.text || {};
  const repairDefault = r.repairCost ?? (job.lines?.length ? repo.linesTotal(job.lines.filter(l => !/damage report/i.test(l.name))) : job.quote ?? '');
  const m = modal(`
    <h2>${job.reportNo ? `Damage report ${esc(job.reportNo)}` : 'Insurance / damage report'}</h2>
    <p class="muted" style="margin:0">For the customer’s insurance claim. ${esc(job.model)}${job.serial ? ` · IMEI/serial ${esc(job.serial)}` : ' · add the IMEI/serial on the job first, insurers need it'}.</p>
    <div class="field">What happened (as the customer told us)<div class="chips" id="r-cause">${REPORT_CAUSES.map(c => `<button type="button" class="chip" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>
    <label class="field">Customer’s statement <span class="hint">optional</span><input type="text" id="r-stmt" value="${esc(r.statement || job.faultNotes || '')}" placeholder="e.g. Phone fell from a table onto tiles on 18 Nov"></label>
    <label class="field">Type of damage<select id="r-type"><option value="">Choose…</option>${DAMAGE_TYPES.map(t => `<option ${t === sel.dtype ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
    <label class="field" id="r-type-other-row">Type of damage (your own words)<input type="text" id="r-type-other" value="${esc(r.damageTypeOther || '')}" placeholder="e.g. Damage from a faulty charger"></label>
    <div class="field">What we found <span class="hint">pick as many as apply</span>
      <select id="r-find-add"><option value="">Add a finding…</option>${REPORT_FINDING_GROUPS.map(([g, list]) => `<optgroup label="${esc(g)}">${list.map(f => `<option>${esc(f)}</option>`).join('')}</optgroup>`).join('')}<option value="__other">Other (type it)…</option></select>
      <div class="row" id="r-find-other-row" hidden style="margin-top:8px"><input type="text" id="r-find-other" placeholder="Type the finding" style="flex:1"><button type="button" class="btn" id="r-find-other-add">Add</button></div>
      <div class="chips" id="r-find" style="margin-top:10px"></div></div>
    <label class="field">Technician’s notes<textarea id="r-notes" rows="3" placeholder="e.g. The device is stuck in a boot loop and does not complete start-up">${esc(r.notes || '')}</textarea></label>
    <div class="field">Parts swapped in for testing <span class="hint">optional</span><div class="chips" id="r-tested">${REPORT_TESTED.map(t => `<button type="button" class="chip" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
    <div class="field">Result<div class="seg" id="r-res"><button type="button" data-r="repairable">Repairable</button><button type="button" data-r="ber">Beyond economical repair</button></div></div>
    <div class="grid-2">
      <label class="field">Repair cost (R)<input type="number" id="r-cost" min="0" inputmode="decimal" value="${esc(repairDefault)}"></label>
      <label class="field">Replacement value (R) <span class="hint">same or similar device</span><input type="number" id="r-repl" min="0" inputmode="decimal" value="${esc(r.replacementValue ?? '')}"></label>
    </div>
    <label class="field" id="r-repl-item-row">Replacement device to recommend <span class="hint">for beyond economical repair</span><input type="text" id="r-item" value="${esc(r.replacementItem || '')}" placeholder="e.g. Apple Watch SE (3rd generation)"></label>
    <label class="field" id="r-ber-row">Why it’s not worth repairing <span class="hint">for beyond economical repair</span><input type="text" id="r-ber" value="${esc(r.berReason || '')}" placeholder="e.g. Board damage; repair cost exceeds device value"></label>
    <div class="card stack" style="background:var(--surface-2)"><div class="row"><h3 style="margin:0">Report wording</h3><span class="spacer"></span>
      <button type="button" class="btn small primary" id="r-draft">Write it for me</button></div>
      <p class="muted" style="margin:0">Tap <b>Write it for me</b> after the taps above, then change any wording you like.</p>
      <label class="field">1. Reported damage<textarea id="r-s1" rows="3">${esc(tx.s1 || '')}</textarea></label>
      <label class="field">2. Technical assessment and diagnostic findings<textarea id="r-s2" rows="4">${esc(tx.s2 || '')}</textarea></label>
      <label class="field">3. Final assessment<textarea id="r-s3" rows="3">${esc(tx.s3 || '')}</textarea></label>
      <label class="field">5. Recommendation<textarea id="r-s5" rows="2">${esc(tx.s5 || '')}</textarea></label>
    </div>
    ${job.reportNo ? '' : `<label class="check"><input type="checkbox" id="r-fee" checked> Add the report fee to the job: <b>${money(s.reportFee ?? 450)}</b></label>`}
    <p class="muted" style="margin:0">${photos.length} photo${photos.length === 1 ? '' : 's'} on this job will be included on the printed report.</p>
    <p class="error-msg" id="r-err" hidden></p>
    ${job.report?.draft && !job.reportNo ? `<p class="muted" style="margin:0">Draft saved ${fmtDateTime(job.report.draftAt)}. Finish it and tap <b>Save &amp; check PDF</b>.</p>` : ''}
    <div class="modal-actions"><button class="btn" data-close>Cancel</button>${job.reportNo ? '' : '<button class="btn" id="r-draft-save">Save draft</button>'}<button class="btn primary" id="r-ok">Save &amp; check PDF</button></div>`, { wide: true });
  const paint = () => {
    m.el.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === sel.cause));
    const fl = m.el.querySelector('#r-find');
    fl.innerHTML = sel.findings.length ? sel.findings.map((f, i) => `<button type="button" class="chip on" data-fi="${i}" title="Tap to remove">${esc(f)} ✕</button>`).join('')
      : '<span class="muted">Nothing added yet.</span>';
    fl.querySelectorAll('[data-fi]').forEach(b => b.onclick = () => { sel.findings.splice(Number(b.dataset.fi), 1); paint(); });
    m.el.querySelector('#r-type-other-row').hidden = sel.dtype !== 'Other';
    m.el.querySelectorAll('[data-r]').forEach(b => b.classList.toggle('on', b.dataset.r === sel.result));
    m.el.querySelector('#r-ber-row').hidden = sel.result !== 'ber';
    m.el.querySelector('#r-repl-item-row').hidden = sel.result !== 'ber';
    m.el.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', sel.tested.includes(b.dataset.t)));
  };
  m.el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    const i = sel.tested.indexOf(b.dataset.t); if (i >= 0) sel.tested.splice(i, 1); else sel.tested.push(b.dataset.t); paint();
  });
  const current = () => {
    const v = q => m.el.querySelector(q)?.value ?? '';
    return { cause: sel.cause, statement: v('#r-stmt').trim(), findings: sel.findings, notes: v('#r-notes').trim(), testedParts: sel.tested,
      result: sel.result, repairCost: v('#r-cost') === '' ? null : Number(v('#r-cost')), replacementValue: v('#r-repl') === '' ? null : Number(v('#r-repl')),
      replacementItem: sel.result === 'ber' ? v('#r-item').trim() : '', berReason: sel.result === 'ber' ? v('#r-ber').trim() : '',
      damageType: sel.dtype, damageTypeOther: sel.dtype === 'Other' ? v('#r-type-other').trim() : '' };
  };
  m.el.querySelector('#r-draft').onclick = () => {
    const filled = ['#r-s1', '#r-s2', '#r-s3', '#r-s5'].some(q => m.el.querySelector(q).value.trim());
    const d = draftReport(job, current());
    if (filled && !confirm('Replace the wording you already have?')) return;
    m.el.querySelector('#r-s1').value = d.s1; m.el.querySelector('#r-s2').value = d.s2; m.el.querySelector('#r-s3').value = d.s3; m.el.querySelector('#r-s5').value = d.s5;
  };
  m.el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { sel.cause = b.dataset.c; paint(); });
  const addFinding = f => { f = String(f || '').trim(); if (f && !sel.findings.includes(f)) sel.findings.push(f); paint(); };
  m.el.querySelector('#r-find-add').onchange = e => {
    const v = e.target.value; e.target.value = '';
    if (v === '__other') { m.el.querySelector('#r-find-other-row').hidden = false; m.el.querySelector('#r-find-other').focus(); return; }
    addFinding(v);
  };
  m.el.querySelector('#r-find-other-add').onclick = () => {
    const inp = m.el.querySelector('#r-find-other'); addFinding(inp.value); inp.value = ''; m.el.querySelector('#r-find-other-row').hidden = true;
  };
  m.el.querySelector('#r-type').onchange = e => { sel.dtype = e.target.value; paint(); };
  m.el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { sel.result = b.dataset.r; paint(); });
  paint();
  m.el.querySelector('#r-draft-save')?.addEventListener('click', async () => {
    const v = q => m.el.querySelector(q)?.value ?? '';
    const err = m.el.querySelector('#r-err');
    try {
      const text = { s1: v('#r-s1').trim(), s2: v('#r-s2').trim(), s3: v('#r-s3').trim(), s5: v('#r-s5').trim() };
      await repo.saveReportDraft(job, { ...r, ...current(), text });
      m.close(); toast('Draft saved. Come back any time to finish it.'); after();
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  });
  m.el.querySelector('#r-ok').onclick = async () => {
    const v = q => m.el.querySelector(q)?.value ?? '';
    const err = m.el.querySelector('#r-err');
    try {
      const cur = current();
      if (!cur.damageType) throw new Error('Choose the type of damage.');
      if (cur.damageType === 'Other' && !cur.damageTypeOther) throw new Error('Type the kind of damage in the box under "Type of damage".');
      const auto = draftReport(job, cur);
      const text = { s1: v('#r-s1').trim() || auto.s1, s2: v('#r-s2').trim() || auto.s2, s3: v('#r-s3').trim() || auto.s3, s5: v('#r-s5').trim() || auto.s5 };
      const win = repo.auth.cloud ? window.open('', '_blank') : null;   // open now so the iPad doesn't block it
      let saved;
      try { saved = await repo.saveReport(job, { ...r, ...cur, text }, { addFee: !job.reportNo && m.el.querySelector('#r-fee')?.checked }); }
      catch (ex) { win?.close(); throw ex; }
      m.close(); toast('Report saved'); after();
      checkReportPdf(saved, photos, win);
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  };
}

// Show the finished damage report PDF so it can be checked before it is sent.
async function checkReportPdf(job, photos, win) {
  if (!repo.auth.cloud) return printReport(job, photos);           // demo mode: simple printout
  win = win || window.open('', '_blank');                           // open now so the iPad doesn't block it
  toast('Making the PDF…');
  try {
    const r = await repo.reportPdf(job);
    const bytes = Uint8Array.from(atob(r.pdf), ch => ch.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    if (win) win.location.href = url; else location.href = url;
  } catch (ex) { win?.close(); toast(ex.message, 'error'); }
}
