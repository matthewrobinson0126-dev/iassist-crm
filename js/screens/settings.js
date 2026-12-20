// Owner-only settings: staff logins, shop details, terms, demo data, backup.
import * as repo from '../repo.js?v=20261221004212';
import { $, $$, esc, initials, toast, modal, confirmBox, fmtDate, fmtDateTime } from '../ui.js?v=20261221004212';
import { go, paintSmsChip } from '../app.js?v=20261221004212';
import { LABEL_SIZES, labelSize, printTestLabel } from '../print.js?v=20261221004212';

// Supabase gives the QR as an SVG data URL that isn't always URL-encoded ('#' in it would break it).
const qrSrc = q => { const m = String(q).match(/^data:image\/svg\+xml;(?:utf-?8,|charset=utf-?8,)(.*)$/is);
  return m && !/^%3C/i.test(m[1]) ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(m[1]) : q; };

// Owner 2-step sign-in: turn the Google Authenticator code on or off for the signed-in owner.
async function drawMfa(view) {
  const box = $('#mfa-box', view);
  let st;
  try { st = await repo.auth.mfaStatus(); } catch (ex) { box.innerHTML = `<p class="error-msg" style="margin:0">${esc(ex.message)}</p>`; return; }
  box.innerHTML = st.on
    ? `<div class="row"><span class="badge owner">On</span><span class="muted">since ${fmtDate(st.since)} for ${esc(repo.auth.user.name)}</span>
        <span class="spacer"></span><button class="btn small" id="mfa-off">Turn off</button></div>`
    : `<div class="row"><span class="badge off">Off</span><span class="spacer"></span><button class="btn primary" id="mfa-on">Set up Google Authenticator</button></div>`;
  $('#mfa-on', box)?.addEventListener('click', async () => {
    let e;
    try { e = await repo.auth.mfaEnroll(); } catch (ex) { toast(ex.message, 'error'); return; }
    const m = modal(`<h2>Set up Google Authenticator</h2>
      <ol class="stack" style="margin:0;padding-left:20px">
        <li>On your phone, open <b>Google Authenticator</b> and tap <b>+</b> → <b>Scan a QR code</b>.</li>
        <li>Scan this code. It adds <b>iAssist Book-In</b>.</li>
        <li>Type the 6-digit code it shows, then tap <b>Turn on</b>.</li></ol>
      <div style="text-align:center;margin:12px 0"><img src="${esc(qrSrc(e.qr))}" alt="QR code" style="width:200px;height:200px;background:#fff;padding:8px;border-radius:8px"></div>
      <p class="muted" style="margin:0">Can’t scan? Tap <b>Enter a setup key</b> in the app and type: <b style="font-family:monospace;letter-spacing:1px;user-select:all">${esc(e.secret)}</b></p>
      <label class="field">6-digit code<input type="text" id="mfa-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></label>
      <p class="error-msg" id="mfa-err" hidden></p>
      <div class="row"><button class="btn" data-close>Cancel</button><span class="spacer"></span><button class="btn primary" id="mfa-ok">Turn on</button></div>`);
    $('#mfa-ok', m.el).onclick = async () => {
      try {
        await repo.auth.mfaConfirm(e.factorId, $('#mfa-code', m.el).value);
        m.close();
        toast('2-step sign-in is on'); drawMfa(view);
      } catch (ex) { const er = $('#mfa-err', m.el); er.textContent = ex.message; er.hidden = false; }
    };
  });
  $('#mfa-off', box)?.addEventListener('click', async () => {
    const m = modal(`<h2>Turn off 2-step sign-in?</h2>
      <p>Your email + password alone will open the CRM again. Type a current code from Google Authenticator to confirm.</p>
      <label class="field">6-digit code<input type="text" id="mfa-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></label>
      <p class="error-msg" id="mfa-err" hidden></p>
      <div class="row"><button class="btn" data-close>Cancel</button><span class="spacer"></span><button class="btn danger" id="mfa-ok">Turn off</button></div>`);
    $('#mfa-ok', m.el).onclick = async () => {
      try {
        await repo.auth.mfaDisable($('#mfa-code', m.el).value);
        m.close();
        toast('2-step sign-in is off'); drawMfa(view);
      } catch (ex) { const er = $('#mfa-err', m.el); er.textContent = ex.message; er.hidden = false; }
    };
  });
}

// Registered shop iPads: name, who registered it, last used; rename or remove.
async function drawDevices(view, staff) {
  const box = $('#dev-list', view);
  let list;
  try { list = await repo.auth.listDevices(); } catch (ex) {
    box.innerHTML = `<p class="error-msg" style="margin:0">${esc(ex.message)}</p>`; return;
  }
  const active = list.filter(d => !d.revoked), removed = list.length - active.length;
  const who = id => staff.find(p => p.id === id)?.name || '—';
  box.innerHTML = (active.length ? active.map(d => `<div class="list-row">
      <span class="grow"><b>${esc(d.name)}</b>${d.current ? ' <span class="badge owner">This iPad</span>' : ''}<br>
        <span class="muted">Registered ${fmtDate(d.createdAt)} by ${esc(who(d.registeredBy))} · last used ${d.lastUsedAt ? fmtDateTime(d.lastUsedAt) : 'never'}</span></span>
      <button class="btn small" data-dev-ren="${d.id}">Rename</button>
      <button class="btn small danger" data-dev-del="${d.id}">Remove</button></div>`).join('')
    : '<p class="muted" style="margin:0">No shop iPads registered.</p>')
    + (removed ? `<p class="muted" style="margin:0">${removed} removed iPad${removed === 1 ? '' : 's'} can no longer sign in.</p>` : '');
  $$('[data-dev-ren]', box).forEach(b => b.onclick = async () => {
    const d = active.find(x => x.id === b.dataset.devRen);
    const name = prompt('New name for this iPad', d.name);
    if (!name || !name.trim() || name.trim() === d.name) return;
    await repo.auth.renameDevice(d.id, name);
    toast('iPad renamed'); drawDevices(view, staff);
  });
  $$('[data-dev-del]', box).forEach(b => b.onclick = async () => {
    const d = active.find(x => x.id === b.dataset.devDel);
    const msg = d.current
      ? `Remove “${d.name}”? This is the iPad you are using now. After you lock it, staff PIN sign-in stops working here until the owner registers it again.`
      : `Remove “${d.name}”? Staff PIN sign-in stops working on it. Anyone signed in there is locked out at the next auto-lock. You can register it again later with the owner email sign-in.`;
    if (!(await confirmBox(msg, { ok: 'Remove iPad', danger: true }))) return;
    await repo.auth.revokeDevice(d.id);
    toast(`${d.name} removed`); drawDevices(view, staff);
  });
}

export async function renderSettings(view) {
  if (!repo.auth.isOwner()) { view.innerHTML = '<div class="card empty"><h2>Only the owner can open Settings</h2></div>'; return; }
  const [staff, s] = await Promise.all([repo.listStaff(), repo.getSettings()]);
  view.innerHTML = `
    <div class="page-head"><h1>Settings</h1></div>
    <div class="settings-grid">
      <div class="card stack"><div class="row"><h2 style="margin:0">Staff logins</h2><span class="spacer"></span>
        <button class="btn primary small" id="st-add">+ Add staff</button></div>
        <p class="muted" style="margin:0">Each person signs in with their own 4-digit PIN. Staff can book in, update and hand back jobs. Only owners can open Settings or delete jobs.</p>
        <div class="list">${staff.map(p => `<button class="list-row" data-staff="${p.id}">
          <span class="avatar">${esc(initials(p.name))}</span><span class="grow"><b>${esc(p.name)}</b>${p.id === repo.auth.user.id ? ' <span class="muted">(you)</span>' : ''}</span>
          ${p.commissionPct ? `<span class="muted">${p.commissionPct}%</span>` : ''}<span class="badge ${p.role === 'owner' ? 'owner' : ''}">${p.role}</span>${p.active ? '' : '<span class="badge off">Off</span>'}</button>`).join('')}</div>
      </div>
      <form class="card stack" id="shop-form"><h2 style="margin:0">Shop details</h2>
        <label class="field">Shop name<input type="text" id="sh-name" value="${esc(s.shopName)}"></label>
        <label class="field">Address<input type="text" id="sh-addr" value="${esc(s.address)}"></label>
        <div class="grid-2">
          <label class="field">Phone<input type="tel" id="sh-phone" value="${esc(s.phone)}"></label>
          <label class="field">Email<input type="email" id="sh-email" value="${esc(s.email)}"></label>
          <label class="field">Opening hours <span class="hint">shown on the tracking page + emails</span><input type="text" id="sh-hours" value="${esc(s.hours || '')}" placeholder="e.g. Mon–Fri 9:00–17:30, Sat 9:00–13:00"></label>
          <label class="field">Google review link <span class="hint">for the WhatsApp “Ask for a Google review” message</span><input type="url" id="sh-review" value="${esc(s.googleReviewUrl || '')}" placeholder="https://g.page/r/…/review"></label>
          <label class="field">Default warranty (months)<input type="number" id="sh-war" min="0" value="${esc(s.warrantyMonths)}"></label>
          <label class="field">Assessment fee (R) <span class="hint">charged if the quote is declined or it can’t be repaired</span><input type="number" id="sh-fee" min="0" value="${esc(s.assessmentFee ?? 200)}"></label>
          <label class="field">Insurance report fee (R)<input type="number" id="sh-rfee" min="0" value="${esc(s.reportFee ?? 450)}"></label>
          <label class="field">Company legal name <span class="hint">on invoices and reports</span><input type="text" id="sh-legal" value="${esc(s.legalName || '')}" placeholder="iAssist Repair (PTY) LTD"></label>
          <label class="field">Website<input type="text" id="sh-web" value="${esc(s.website || '')}" placeholder="www.iassist.net.za"></label>
          <label class="field">Contact people <span class="hint">shown on reports, comma between</span><input type="text" id="sh-contacts" value="${esc(s.contacts || '')}" placeholder="Matthew – 078 742 4769, Roxanne – 071 534 6609"></label>
          <label class="field">Bank details <span class="hint">printed on reports for EFT</span><textarea id="sh-bank" rows="2">${esc(s.bankDetails || '')}</textarea></label>
          <label class="field">Company registration no. <span class="hint">printed on insurance reports</span><input type="text" id="sh-reg" value="${esc(s.companyReg || '')}" placeholder="e.g. 2015/123456/07"></label>
          <label class="field">Quotes valid for (days)<input type="number" id="sh-qdays" min="1" max="90" value="${esc(s.quoteValidDays ?? 7)}"></label>
          <label class="field">VAT number <span class="hint">only if VAT registered: quotes then show 15% VAT</span><input type="text" id="sh-vat" value="${esc(s.vatNumber || '')}" inputmode="numeric" placeholder="Leave empty if not registered"></label>
          <label class="field">Outside repairers <span class="hint">one per line: name | cell number. They get an SMS when a job is sent to them, then reminders. Customers never see this.</span><textarea id="sh-repairers" rows="4" placeholder="Molan (MTC) – motherboards | 082 123 4567">${esc(repo.repairerList(s).map(r => r.phone ? `${r.name} | ${r.phone}` : r.name).join('\n'))}</textarea></label>
          <label class="check"><input type="checkbox" id="sh-rep-sms" ${s.repairerSms === false ? '' : 'checked'}> SMS outside repairers (when a job is sent to them, and the reminders)</label>
          <label class="field">Remind outside repairers every (days) <span class="hint">SMS at 10:30am (Mon–Sat) until the device is back. 0 = no reminders. No reminders on Sundays.</span><input type="number" id="sh-rem-days" min="0" max="30" value="${esc(s.repairerRemindDays ?? 3)}"></label>
          <label class="field">Repairers send updates to <span class="hint">put in their SMS</span><input type="text" id="sh-rep-contact" maxlength="40" value="${esc(s.repairerContact || '')}" placeholder="Matthew 078 742 4769"></label>
          <label class="field">Auto-lock after (minutes)<input type="number" id="sh-idle" min="1" max="120" value="${esc(s.idleLockMinutes)}"></label>
        </div>
        <label class="check"><input type="checkbox" id="sh-email-on" ${s.emailEnabled === false ? '' : 'checked'}> Email customers automatically (booked, quotes, waiting for parts, ready to collect)</label>
        <label class="check"><input type="checkbox" id="sh-sms-on" ${s.smsEnabled === false ? '' : 'checked'}> SMS customers too (booked in, ready to collect, 60-day reminder, 90-day final notice). Works once SMSPortal is connected.</label>
        ${repo.auth.cloud ? `<div class="row" style="gap:10px;flex-wrap:wrap"><span>SMS credits left: <b id="sh-sms-bal">checking…</b></span>
          <button class="btn small" type="button" id="sh-sms-check">Check now</button>
          <a href="https://cp.smsportal.com" target="_blank" rel="noopener" class="muted">Top up on SMSPortal ↗</a></div>` : ''}
        ${repo.auth.cloud ? `<div class="row"><input type="email" id="sh-test-to" placeholder="Send a test email to…" style="max-width:300px">
          <button class="btn" type="button" id="sh-test">Send test email</button></div>` : ''}
        <label class="field">Terms the customer signs<span class="hint">Shown at book-in and printed on the job card. Each job keeps the version that was signed.</span>
          <textarea id="sh-terms" rows="9">${esc(s.terms)}</textarea></label>
        ${s.terms === repo.RECOMMENDED_TERMS ? '<p class="muted" style="margin:0">Using the recommended iAssist terms (90-day collection rule included).</p>'
          : '<div class="row"><button class="btn small" type="button" id="sh-terms-rec">Use the recommended iAssist terms</button><span class="muted">Then tap Save shop details.</span></div>'}
        <div class="row"><span class="spacer"></span><button class="btn primary" type="submit">Save shop details</button></div>
      </form>
      ${repo.auth.cloud ? `<div class="card stack"><h2 style="margin:0">Owner 2-step sign-in</h2>
        <p class="muted" style="margin:0">Your email + password sign-in also asks for a 6-digit code from Google Authenticator on your phone,
          so a stolen password alone can’t open the CRM or register an iPad. Staff PINs on shop iPads don’t change.</p>
        <div id="mfa-box"><p class="muted" style="margin:0">Checking…</p></div>
        <label class="field">Also send security alerts to <span class="hint">new shop iPads, locked PINs, wrong owner passwords or codes. They always go to the owner login email too. Comma between addresses.</span>
          <input type="text" id="sec-emails" inputmode="email" autocomplete="email" value="${esc(s.securityAlertEmails || '')}" placeholder="e.g. your Gmail address"></label>
        <div class="row"><span class="spacer"></span><button class="btn primary" type="button" id="sec-save">Save alert addresses</button></div>
      </div>` : ''}
      ${repo.auth.cloud ? `<div class="card stack"><h2 style="margin:0">Shop iPads</h2>
        <p class="muted" style="margin:0">Staff PIN sign-in works only on these registered iPads. Any other phone, iPad or computer
          gets the owner email + password screen, so nobody can use the CRM just by opening the link.
          Remove an iPad that is lost, sold or replaced: it stops working at its next sign-in.</p>
        <div class="list" id="dev-list"><p class="muted" style="margin:0">Loading…</p></div>
        ${repo.auth.deviceRegistered()
          ? '<p class="muted" style="margin:0">This device is a registered shop iPad.</p>'
          : `<p class="muted" style="margin:0">This device is not a shop iPad. Register it to show the staff PIN screen here.</p>
             <div class="row"><input type="text" id="dev-name" value="Counter iPad" style="max-width:260px"><button class="btn primary" id="dev-reg">Register as shop iPad</button></div>`}
      </div>` : ''}
      <div class="card stack"><h2 style="margin:0">Sticker labels</h2>
        <p class="muted" style="margin:0">For the <b>Print label</b> button on jobs. The iPad can print to AirPrint label printers (e.g. Brother QL-820NWB). Pick the size of the labels in your printer.</p>
        <div class="grid-2">
          <label class="field">Label size<select id="lb-size">${LABEL_SIZES.map(x => `<option value="${x.id}" ${x.id === labelSize(s.labelSize).id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>
          <label class="field">Labels per job<select id="lb-copies">${[1, 2, 3].map(n => `<option value="${n}" ${Number(s.labelCopies || 1) === n ? 'selected' : ''}>${n}${n === 2 ? ' (device + bag)' : ''}</option>`).join('')}</select></label>
        </div>
        <label class="check"><input type="checkbox" id="lb-qr" ${s.labelQr === false ? '' : 'checked'}> QR code on the label (scan with the iPad camera to open the job)</label>
        <div class="row"><button class="btn" id="lb-test" type="button">Print a test label</button><span class="spacer"></span><button class="btn primary" id="lb-save" type="button">Save label settings</button></div>
      </div>
      <div class="card stack"><h2 style="margin:0">Practice data</h2>
        <p class="muted" style="margin:0">Load 5 demo jobs to try the board, then remove them before going live. Demo customers are named “Demo – …”.</p>
        <div class="row"><button class="btn" id="demo-load">Load demo jobs</button><button class="btn" id="demo-clear">Remove demo data</button></div>
      </div>
      <div class="card stack"><h2 style="margin:0">Backup</h2>
        <p class="muted" style="margin:0">Downloads customers, jobs and history as a file (photos not included). In demo mode, everything is stored on this iPad only.</p>
        <div class="row"><button class="btn" id="backup">Download backup</button></div>
      </div>
    </div>`;

  $('#st-add', view).onclick = () => staffModal(null, view);
  $('#sh-terms-rec', view)?.addEventListener('click', async () => {
    if (await confirmBox('Replace the current terms with the recommended iAssist terms? Jobs already booked keep the terms they signed.', { ok: 'Replace terms' })) {
      $('#sh-terms', view).value = repo.RECOMMENDED_TERMS; toast('Recommended terms loaded. Tap Save shop details.');
    }
  });
  const saveLabels = () => repo.saveSettings({ labelSize: $('#lb-size', view).value, labelCopies: Number($('#lb-copies', view).value),
    labelQr: $('#lb-qr', view).checked });
  $('#lb-save', view).onclick = async () => { await saveLabels(); toast('Label settings saved'); };
  $('#lb-test', view).onclick = async () => { await saveLabels(); printTestLabel(); };
  $$('[data-staff]', view).forEach(r => r.onclick = () => staffModal(staff.find(p => p.id === r.dataset.staff), view));
  $('#shop-form', view).onsubmit = async e => {
    e.preventDefault();
    const v = q => $(q, view).value;
    await repo.saveSettings({ shopName: v('#sh-name'), address: v('#sh-addr'), phone: v('#sh-phone'), email: v('#sh-email'),
      warrantyMonths: v('#sh-war'), hours: v('#sh-hours'), assessmentFee: Math.max(0, Number(v('#sh-fee')) || 0), reportFee: Math.max(0, Number(v('#sh-rfee')) || 0), companyReg: v('#sh-reg').trim(), legalName: v('#sh-legal').trim(), website: v('#sh-web').trim(), contacts: v('#sh-contacts').trim(), bankDetails: v('#sh-bank').trim(), quoteValidDays: Math.min(90, Math.max(1, Number(v('#sh-qdays')) || 7)), vatNumber: v('#sh-vat').trim(), googleReviewUrl: v('#sh-review').trim(), repairers: v('#sh-repairers').split('\n').map(repo.parseRepairer).filter(r => r.name).map(r => r.phone ? `${r.name} | ${r.phone}` : r.name),
      repairerRemindDays: Math.min(30, Math.max(0, Math.round(Number(v('#sh-rem-days')) || 0))), repairerContact: v('#sh-rep-contact').trim().slice(0, 40), repairerSms: $('#sh-rep-sms', view).checked,
      emailEnabled: $('#sh-email-on', view).checked, smsEnabled: $('#sh-sms-on', view).checked, idleLockMinutes: Math.max(1, Number(v('#sh-idle')) || 10), terms: v('#sh-terms') });
    toast('Shop details saved');
  };
  if ($('#dev-list', view)) drawDevices(view, staff);
  if ($('#mfa-box', view)) drawMfa(view);
  $('#sec-save', view)?.addEventListener('click', async () => {
    const list = $('#sec-emails', view).value.split(/[\s,;]+/).filter(Boolean);
    const bad = list.find(a => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a));
    if (bad) { toast(`“${bad}” isn’t an email address`, 'error'); return; }
    if (list.length > 4) { toast('Up to 4 extra addresses', 'error'); return; }
    await repo.saveSettings({ securityAlertEmails: list.join(', ') });
    $('#sec-emails', view).value = list.join(', ');
    toast(list.length ? 'Security alerts will also go to ' + list.join(', ') : 'Extra alert addresses removed');
  });
  $('#dev-reg', view)?.addEventListener('click', async () => {
    await repo.auth.registerDevice($('#dev-name', view).value);
    toast('Registered as a shop iPad');
    renderSettings(view);
  });
  const smsBal = async force => {
    const el = $('#sh-sms-bal', view); if (!el) return;
    el.textContent = 'checking…';
    const r = await repo.auth.smsBalance(force);
    el.textContent = !r ? 'not available' : r.skipped ? r.skipped : r.error ? `couldn't check (${r.error})` : `${Math.floor(r.balance).toLocaleString('en-ZA')}${r.balance < 50 ? ' (very low: top up now)' : r.balance < 150 ? ' (getting low)' : ''}`;
    if (force) paintSmsChip();
  };
  smsBal(false);
  $('#sh-sms-check', view)?.addEventListener('click', () => smsBal(true));
  $('#sh-test', view)?.addEventListener('click', async () => {
    const r = await repo.sendTestEmail($('#sh-test-to', view).value.trim());
    toast(r.sent ? `Test email sent to ${r.to}` : r.skipped ? `Not sent: ${r.skipped}` : `Failed: ${r.error}`, r.sent ? '' : 'error');
  });
  $('#demo-load', view).onclick = async () => { await repo.loadDemoData(); toast('Demo jobs loaded'); go('jobs'); };
  $('#demo-clear', view).onclick = async () => {
    if (!(await confirmBox('Remove all demo customers and demo jobs?', { ok: 'Remove demo data', danger: true }))) return;
    await repo.removeDemoData(); toast('Demo data removed');
  };
  $('#backup', view).onclick = async () => {
    const blob = new Blob([await repo.exportBackup()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `iassist-crm-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
}

function staffModal(person, view) {
  const isNew = !person;
  const m = modal(`
    <h2>${isNew ? 'Add staff member' : `Edit ${esc(person.name)}`}</h2>
    <label class="field">Name<input type="text" id="sm-name" value="${esc(person?.name || '')}"></label>
    <div class="field">Role<div class="seg" id="sm-role">
      <button type="button" data-r="staff">Staff</button><button type="button" data-r="owner">Owner</button></div></div>
    <label class="field">${isNew ? '4-digit PIN' : 'New PIN'} ${isNew ? '' : '<span class="hint">leave empty to keep the current PIN</span>'}
      <input type="password" id="sm-pin" inputmode="numeric" maxlength="4"></label>
    <label class="field">Commission (% of job profit) <span class="hint">used in Reports; 0 = none</span>
      <input type="number" id="sm-comm" min="0" max="100" step="0.5" value="${esc(person?.commissionPct ?? 0)}"></label>
    ${!isNew ? `<label class="check"><input type="checkbox" id="sm-active" ${person.active ? 'checked' : ''}> Can sign in</label>` : ''}
    <p class="error-msg" id="sm-err" hidden></p>
    <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="sm-save">${isNew ? 'Add staff member' : 'Save'}</button></div>`);
  let role = person?.role || 'staff';
  const paint = () => m.el.querySelectorAll('[data-r]').forEach(b => b.classList.toggle('on', b.dataset.r === role));
  m.el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { role = b.dataset.r; paint(); });
  paint();
  const saveBtn = m.el.querySelector('#sm-save');
  saveBtn.onclick = async () => {
    if (saveBtn.disabled) return;   // a double tap must not create the same person twice
    const name = m.el.querySelector('#sm-name').value, pin = m.el.querySelector('#sm-pin').value;
    const commissionPct = Number(m.el.querySelector('#sm-comm').value) || 0;
    saveBtn.disabled = true;
    try {
      if (isNew) {
        const clash = (await repo.listStaff()).find(s => s.active !== false && s.name.trim().toLowerCase() === name.trim().toLowerCase());
        if (clash) throw new Error(`There is already a staff member called ${clash.name}. Use a different name (e.g. add a surname).`);
        await repo.createStaff({ name, role, pin, commissionPct });
      }
      else await repo.updateStaff(person.id, { name, role, pin, commissionPct, active: m.el.querySelector('#sm-active').checked });
      m.close();
      toast(isNew ? `${name} added` : 'Saved');
      // Your own role may have changed: rebuild the shell via the router.
      if (!isNew && person.id === repo.auth.user.id) go('settings'); else renderSettings(view);
    } catch (ex) { const err = m.el.querySelector('#sm-err'); err.textContent = ex.message; err.hidden = false; saveBtn.disabled = false; }
  };
}
