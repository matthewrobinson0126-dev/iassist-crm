// Business rules: logins, roles, customers, jobs, audit trail.
import { db, remote } from './db.js?v=20261221012606';
import { uid, now } from './ui.js?v=20261221012606';

export const STATUSES = [
  { id: 'booked', label: 'Booked in' },
  { id: 'diagnosing', label: 'Diagnosing' },
  { id: 'approval', label: 'Waiting for approval' },
  { id: 'parts', label: 'Waiting for parts' },
  { id: 'repairing', label: 'Repairing' },
  { id: 'ready', label: 'Ready – fixed' },
  { id: 'unfixed', label: 'Ready – not fixed' },
  { id: 'collected', label: 'Collected' },
  { id: 'closed', label: 'Closed' },
];
export const statusLabel = id => STATUSES.find(s => s.id === id)?.label || id;
// Insurance (damage report) jobs only: their own "Move to" steps. Same stored statuses, insurance names.
// Normal repair jobs keep STATUSES exactly as they are.
export const INSURANCE_STATUSES = [
  { id: 'booked', label: 'Booked in' },
  { id: 'diagnosing', label: 'Waiting assessment' },
  { id: 'approval', label: 'Assessed' },
  { id: 'unfixed', label: 'BER' },
  { id: 'repairing', label: 'Repairing' },
  { id: 'parts', label: 'Waiting for parts' },
  { id: 'ready', label: 'Ready – fixed' },
];
export const statusesFor = job => (job?.jobType === 'insurance' ? INSURANCE_STATUSES : STATUSES.filter(s => !['collected', 'closed'].includes(s.id)));
export const jobStatusLabel = (job, id = job?.status) =>
  (job?.jobType === 'insurance' && INSURANCE_STATUSES.find(s => s.id === id)?.label) || statusLabel(id);
// How a job ended. Handed back to the customer, or closed without them collecting it.
export const HANDBACK_OUTCOMES = [
  { id: 'repaired', label: 'Repaired' }, { id: 'unrepairable', label: 'Couldn’t be repaired' },
  { id: 'declined', label: 'Quote declined' }, { id: 'cancelled', label: 'Cancelled by customer' }];
export const CLOSE_OUTCOMES = [
  { id: 'sold', label: 'Sold to cover costs (uncollected)' }, { id: 'stripped', label: 'Stripped for parts (uncollected)' },
  { id: 'recycled', label: 'Recycled as e-waste (uncollected)' },
  { id: 'abandoned', label: 'Closed: other reason' }];
export const outcomeLabel = id => [...HANDBACK_OUTCOMES, ...CLOSE_OUTCOMES].find(o => o.id === id)?.label || '';
export const isClosed = j => j.status === 'collected' || j.status === 'closed';
export const OPEN_STATUSES = ['booked', 'diagnosing', 'approval', 'parts', 'repairing', 'ready', 'unfixed'];

// Recommended terms (researched 2026-11-19 against the Consumer Protection Act ss 15, 49, 57, 65, 67). Get a lawyer to check them.
export const RECOMMENDED_TERMS = `IASSIST REPAIR TERMS AND CONDITIONS
Please read these before you sign. Clauses marked IMPORTANT limit our liability or put a risk on you. By signing, you confirm you have read and accept them.

1. YOUR DEVICE. You confirm the device is yours, or that the owner has allowed you to hand it in. Please remove SIM cards, memory cards and cases. Anything not written on your job card is your responsibility.

2. IMPORTANT: YOUR DATA. Back up your device before you hand it in. Repairs and tests can sometimes erase data, and some repairs need a factory reset. We are not responsible for lost data. After a reset you will need your Apple ID or Google account password to use the device again. We cannot remove Activation Lock (Find My), Google account locks (FRP) or company device management (MDM), and unlocking the device remains your responsibility.

3. PASSCODE AND PRIVACY. We only use your passcode to test the device before and after the repair. We do not look through your photos, messages or files. Your passcode is deleted when you collect the device. If your device has private information and you choose not to give us your passcode, we understand, but we cannot fully test or quality-check the device, and we are not responsible for faults we were unable to test. We keep your name, number and email to manage your repair and send you updates (POPIA). We only contact you about your repair: we will not send you marketing unless you separately agree to it. We never sell your details. Ask us at any time to see or delete them.

4. IMPORTANT: ASSESSMENT FEE AND QUOTES. Checking your device and giving you a quote costs R200 (our assessment fee for the time it takes). You only pay it if you decline the quote or your device cannot be repaired. If you go ahead with the repair, the assessment is free. We will not do extra work or charge more than the quote unless you approve the extra cost first. A quote is valid for the number of days shown on it, or 7 days if no period is stated, because part prices change quickly.

5. CONDITION. The damage and faults recorded on your job card were already on the device when you handed it in.

6. IMPORTANT: RISKS DURING REPAIR. Devices that have been dropped, bent, exposed to liquid or repaired before can have hidden damage. Opening them can reveal more faults and, in rare cases, the device can stop working completely. Board-level repairs (micro-soldering) need high heat on delicate parts, and chips that were already stressed or damaged can fail during heating. Separating glass from a screen, or moving a battery's circuit board onto new cells, carries a small risk of damaging the display or connector underneath. If any of this happens, we will contact you before going further and tell you about any extra cost. We are not liable for faults that were already there.

7. IMPORTANT: LIQUID DAMAGE. Liquid damage keeps spreading after a repair. We will do our best, but we cannot guarantee that a liquid-damaged device will work or keep working. Liquid-damage repairs carry no warranty unless we say so in writing.

8. PARTS AND APPLE MESSAGES. We will tell you which type of part we use. On newer iPhones and iPads, Apple may show a "non-genuine" or "unknown part" message after a part is replaced, and some features (for example True Tone, battery health readings or Face ID on some models) can be affected. A repair by us may affect any Apple warranty or AppleCare you still have.

9. WARRANTY. The parts we fit and our labour are guaranteed from the day you collect your device: 6 months for original parts, and 3 months for high-copy (aftermarket) parts, the minimum under the Consumer Protection Act, section 57. Your job card or invoice shows which part was used and how long your warranty runs. The warranty does not cover new physical or liquid damage, misuse, normal wear and tear, or a device that someone else has opened or repaired after us. Bring the device and your job number back to us for warranty work.

10. PAYMENT. Please pay in full before you collect your device. EFT payments must reflect in our account, or you must show us proof of payment, before we can release your device. Deposits go towards your repair. If we order a part specially for you and you then cancel, the deposit may be used to cover the cost of that part.

11. COLLECTION. Bring your job card or job number, and ID if we ask for it. Someone else may only collect your device with your permission. Please check your device before you leave.

12. COLLECTION AND DELIVERY SERVICE. Our Gauteng collection and delivery service costs R300 (R150 to collect, R150 to deliver). Courier delivery outside Gauteng is charged at the courier's rate and is not refundable. Once we hand your device to an outside courier, loss or damage in transit is covered only up to the courier's own limits, unless you ask for and pay for extra transit insurance beforehand.

13. IMPORTANT: REPAIRED DEVICES NOT COLLECTED. If your device has been repaired and you do not collect and pay for it within 90 days of us marking it ready for collection, it will be recycled as e-waste (or stripped for parts to cover our costs), unless you have made other arrangements with us before then. We are a repair shop, not a storage facility.

14. IMPORTANT: QUOTE DECLINED OR NOT REPAIRABLE. If you decline our quote, or we tell you your device cannot be repaired, please collect it. If it is not collected within 90 days of that, it will be recycled as e-waste. We are a repair shop, not a storage facility.

15. REMINDERS AND YOUR DATA. If your device is not collected, we will email you reminders at 30, 60 and 90 days, and also send an SMS at 60 and 90 days, using the email address and cell number on your job card. All data on the device is erased before it is recycled or stripped for parts. Please tell us if your email address or number changes.

16. COMPLAINTS. If you are unhappy with anything, please talk to us first so we can sort it out. Please remember that we cannot take responsibility for the things these terms have already explained to you, such as lost data, liquid damage, hidden faults, faults we could not test without your passcode, or devices that were not collected in time.`;
const DEFAULT_TERMS = RECOMMENDED_TERMS;

const DEFAULT_SETTINGS = {
  id: 'shop',
  shopName: 'iAssist Repair',
  address: 'Shop 4, Silvercrest Shopping Centre, 11 Swemmer Rd, Silvamonte, Johannesburg, 2192',
  phone: '',
  email: '',
  warrantyMonths: 6,
  idleLockMinutes: 10,
  terms: DEFAULT_TERMS,
  nextJobNo: 1,
  quoteValidDays: 7,
  assessmentFee: 200,
  reportFee: 450,
  companyReg: '',
  vatNumber: '',
};

// ───────────── Sign-in (PIN) ─────────────
let me = null;
const SESSION_KEY = 'crm.session';

async function hashPin(pin, salt) {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback for plain-http testing on the shop Wi-Fi (crypto.subtle needs https).
  let h1 = 0x811c9dc5, h2 = 0x9747b28c;
  for (const b of data) { h1 = Math.imul(h1 ^ b, 16777619) >>> 0; h2 = Math.imul(h2 ^ b, 0x5bd1e995) >>> 0; }
  return 'f' + h1.toString(16) + h2.toString(16);
}

const publicStaff = s => s && ({ id: s.id, name: s.name, role: s.role, active: s.active, commissionPct: Number(s.commissionPct ?? s.commission_pct) || 0 });

// Last time anyone used the app in ANY tab on this device (shared between tabs).
const ACTIVE_KEY = 'iassist-crm-active';
export const lastActiveAnyTab = () => { try { return Number(localStorage.getItem(ACTIVE_KEY)) || 0; } catch { return 0; } };
function saveSession() {
  try {
    if (me) { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: me.id, at: Date.now() })); localStorage.setItem(ACTIVE_KEY, String(Date.now())); }
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* private mode: stay signed in for this page only */ }
}

export const auth = {
  get user() { return me; },
  isOwner: () => me?.role === 'owner',
  cloud: !!remote,

  // What the lock screen should show on this device.
  async lockState() {
    if (remote) return remote.lockState();
    const staff = (await listStaff()).filter(s => s.active);
    return { setupNeeded: !staff.length, registered: true, staff };
  },
  // PIN sign-in. Demo: returns null on a wrong PIN. Cloud: throws with the reason.
  async unlock(staffId, pin) {
    if (remote) {
      me = publicStaff(await remote.pinLogin(staffId, pin));
    } else {
      const s = await db.get('staff', staffId);
      if (!s || !s.active) return null;
      if (await hashPin(pin, s.salt) !== s.pinHash) return null;
      me = publicStaff(s);
    }
    saveSession();
    return me;
  },
  async setupOwner({ name, email, password, pin }) {
    if (remote) {
      me = publicStaff(await remote.setupOwner({ name, email, password, pin }));
      saveSession();
      return me;
    }
    const s = await createStaff({ name, pin }, { firstOwner: true });
    return auth.unlock(s.id, pin);
  },
  // Returns 'mfa' when the login has an authenticator: then call verifyMfa(code).
  async passwordLogin(email, password) {
    const r = await remote.passwordLogin(email, password);
    if (r?.mfa) return 'mfa';
    me = publicStaff(r);
    saveSession();
    return me;
  },
  async verifyMfa(code) {
    me = publicStaff(await remote.verifyMfa(code));
    saveSession();
    return me;
  },
  mfaStatus: () => (remote ? remote.mfaStatus() : Promise.resolve(null)),
  mfaEnroll: () => remote.mfaEnroll(),
  mfaConfirm: (factorId, code) => remote.mfaConfirm(factorId, code),
  mfaDisable: code => remote.mfaDisable(code),
  registerDevice: name => remote.registerDevice(name),
  listDevices: () => (remote ? remote.listDevices() : Promise.resolve([])),
  renameDevice: (id, name) => remote.renameDevice(id, name),
  revokeDevice: id => remote.revokeDevice(id),
  requestReset: email => remote.requestReset(email),
  // SMSPortal credits left. Kept for 15 minutes so every screen change doesn't ask SMSPortal again.
  async smsBalance(force = false) {
    if (!remote) return null;
    const KEY = 'iassist-sms-balance';
    const old = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (!force && old && Date.now() - old.at < 15 * 60e3) return old.r;
    const r = await remote.smsBalance().catch(ex => ({ error: ex.message }));
    sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), r }));
    return r;
  },
  recoveryPending: () => !!remote?.recoveryPending(),
  async setNewPassword(password) {
    if (String(password).length < 10) throw new Error('Use at least 10 characters.');
    const r = await remote.setNewPassword(password);
    if (r?.mfa) return 'mfa';
    me = publicStaff(r);
    saveSession();
    return me;
  },
  deviceRegistered: () => (remote ? remote.isRegistered() : true),
  lock() { me = null; saveSession(); remote?.signOut().catch(() => {}); },
  touch() { if (me) saveSession(); },
  // After a reload, stay signed in only if the iPad was used recently.
  async restore() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      const settings = await getSettings().catch(() => DEFAULT_SETTINGS);
      // Fresh if this tab, or any other open tab, was used recently: a new tab joins the sign-in instead of ending it.
      const lastAt = Math.max(raw ? JSON.parse(raw).at : 0, lastActiveAnyTab());
      const fresh = Date.now() - lastAt <= settings.idleLockMinutes * 60000;
      if (remote) {
        if (fresh) me = publicStaff(await remote.currentStaff());
        else await remote.signOut();
      } else if (fresh) {
        const s = await db.get('staff', JSON.parse(raw).id);
        if (s?.active) me = publicStaff(s);
      }
    } catch { /* stay locked */ }
    return me;
  },
};

function requireUser() { if (!me) throw new Error('Please sign in first.'); }

// Any active staff member's PIN; returns their name, or null if it doesn't match.
export async function verifyStaffPin(pin) {
  requireUser();
  if (!validPin(pin)) return null;
  if (remote) return remote.rpc('verify_staff_pin', { p_pin: String(pin) });
  for (const s of (await db.list('staff')).filter(x => x.active)) if (await hashPin(pin, s.salt) === s.pinHash) return s.name;
  return null;
}
function requireOwner() { if (me?.role !== 'owner') throw new Error('Only the owner can do this.'); }
const validPin = pin => /^\d{4}$/.test(String(pin));

// ───────────── Staff ─────────────
export async function listStaff() {
  const all = remote ? await remote.listStaff() : await db.list('staff');
  return all.sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'owner' ? -1 : 1))
    .map(publicStaff);
}
export const hasStaff = async () => (await db.list('staff')).length > 0;

export async function createStaff({ name, role = 'staff', pin, commissionPct = 0 }, { firstOwner = false } = {}) {
  if (firstOwner) {
    if (await hasStaff()) throw new Error('The shop is already set up.');
    role = 'owner';
  } else requireOwner();
  if (!name?.trim()) throw new Error('Enter a name.');
  if (!validPin(pin)) throw new Error('The PIN must be 4 digits.');
  if (remote) return remote.createStaff({ name: name.trim(), role, pin, commissionPct });
  const salt = uid();
  const s = { id: uid(), name: name.trim(), role, active: true, commissionPct: Number(commissionPct) || 0, salt, pinHash: await hashPin(pin, salt),
    createdAt: now(), createdBy: me?.id || null };
  await db.put('staff', s);
  return publicStaff(s);
}

export async function updateStaff(id, patch) {
  requireOwner();
  if (remote) {
    const updated = await remote.updateStaff(id, { ...patch, pin: patch.pin || undefined });
    if (me?.id === id) me = publicStaff(updated);
    return updated;
  }
  const s = await db.get('staff', id);
  if (!s) throw new Error('Staff member not found.');
  const next = { ...s };
  if (patch.name !== undefined) next.name = patch.name.trim() || s.name;
  if (patch.role !== undefined) next.role = patch.role;
  if (patch.active !== undefined) next.active = patch.active;
  if (patch.commissionPct !== undefined) next.commissionPct = Math.min(100, Math.max(0, Number(patch.commissionPct) || 0));
  if (patch.pin) {
    if (!validPin(patch.pin)) throw new Error('The PIN must be 4 digits.');
    next.salt = uid();
    next.pinHash = await hashPin(patch.pin, next.salt);
  }
  // Never leave the shop without an active owner.
  const owners = (await db.list('staff')).filter(x => x.role === 'owner' && x.active && x.id !== id);
  if (!owners.length && (next.role !== 'owner' || !next.active)) throw new Error('There must always be at least one active owner.');
  await db.put('staff', next);
  if (me?.id === id) me = publicStaff(next);
  return publicStaff(next);
}

// ───────────── Settings ─────────────
export async function getSettings() {
  const s = { ...DEFAULT_SETTINGS, ...(await db.get('settings', 'shop')) };
  if (s.warrantyMonths === '' || s.warrantyMonths == null) s.warrantyMonths = DEFAULT_SETTINGS.warrantyMonths;  // 6 months unless set
  return s;
}
export async function saveSettings(patch) {
  requireOwner();
  const s = await getSettings();
  return db.put('settings', { ...s, ...patch, id: 'shop' });
}

// ───────────── Customers ─────────────
export const digits = p => String(p || '').replace(/\D/g, '');
export function waNumber(p) {
  let d = digits(p);
  if (d.startsWith('0')) d = '27' + d.slice(1);
  return d;
}

export async function searchCustomers(q = '') {
  const all = await db.list('customers');
  const text = q.trim().toLowerCase();
  const num = digits(q);
  return all
    .filter(c => !text || c.name.toLowerCase().includes(text) || (c.email || '').toLowerCase().includes(text)
      || (num.length >= 3 && digits(c.phone).includes(num)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 60);
}
export const getCustomer = id => db.get('customers', id);
export async function findByPhone(phone) {
  const d = digits(phone).replace(/^27/, '0');
  if (d.length < 9) return null;
  return (await db.list('customers')).find(c => digits(c.phone).replace(/^27/, '0') === d) || null;
}

export async function saveCustomer(c) {
  requireUser();
  if (!c.name?.trim()) throw new Error('Enter the customer’s name.');
  if (digits(c.phone).length < 9) throw new Error('Enter a valid phone number.');
  if (String(c.whatsapp || '').trim() && digits(c.whatsapp).length < 9) throw new Error('Check the WhatsApp number, or leave it empty if it’s the same as the cell.');
  const t = now();
  const rec = { area: '', email: '', notes: '', ...c, name: c.name.trim(), phone: c.phone.trim(),
    id: c.id || uid(), createdAt: c.createdAt || t, createdBy: c.createdBy || me.id, updatedAt: t };
  await db.put('customers', rec);
  // Keep the name/phone shown on job cards in step.
  for (const j of await db.list('jobs', { customerId: rec.id })) {
    if (j.customerName !== rec.name || j.customerPhone !== rec.phone)
      await db.put('jobs', { ...j, customerName: rec.name, customerPhone: rec.phone });
  }
  return rec;
}

// ───────────── Files (photos, signatures) ─────────────
const saveFile = (blob, kind) => db.saveFile(blob, kind, uid());
export const fileUrl = id => (id ? db.fileUrl(id) : Promise.resolve(null));

// ───────────── Jobs ─────────────
async function nextJobNo() {
  const s = await getSettings();
  const n = Number(s.nextJobNo) || 1;
  await db.put('settings', { ...s, nextJobNo: n + 1 });
  return 'IA-' + String(n).padStart(4, '0');
}

async function logEvent(job, type, text) {
  await db.put('job_events', { id: uid(), jobId: job.id, type, text, staffId: me?.id || null,
    staffName: me?.name || 'System', at: now() });
}

export async function listJobs() {
  return (await db.list('jobs')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export const getJob = id => db.get('jobs', id);
export async function jobsForCustomer(customerId) {
  return (await db.list('jobs', { customerId })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function listEvents(jobId) {
  return (await db.list('job_events', { jobId })).sort((a, b) => b.at.localeCompare(a.at));
}
export async function listPhotos(jobId) {
  return (await db.list('job_photos', { jobId })).sort((a, b) => a.at.localeCompare(b.at));
}

const num = v => (v === '' || v === null || v === undefined || isNaN(Number(v))) ? null : Number(v);

export async function createJob(d, { demo = false } = {}) {
  requireUser();
  const nc = d.newCustomer || {};
  const { isBusiness, ...ncFields } = nc;
  let customer = d.customer || await saveCustomer({ ...ncFields, type: isBusiness ? 'business' : 'individual', referral: d.referral || '', demo });
  // Returning customer picked a (new) way to be contacted.
  if (d.customer && d.contactPref && (d.customer.contactPref || '') !== d.contactPref) customer = await saveCustomer({ ...d.customer, contactPref: d.contactPref });
  const t = now();
  const settings = await getSettings();
  let job = {
    // The cloud database hands out the job number itself (no two iPads can clash).
    id: uid(), jobNo: remote ? undefined : await nextJobNo(),
    customerId: customer.id, customerName: customer.name, customerPhone: customer.phone, visitId: d.visitId || null,
    deviceType: d.deviceType, model: d.model.trim(), colour: d.colour || '', serial: d.serial || '',
    powersOn: d.powersOn, faults: [...d.faults], faultNotes: d.faultNotes || '', history: [...(d.history || [])],
    damage: [...d.damage], conditionNotes: d.conditionNotes || '', accessories: [...d.accessories],
    passcodeGiven: !!d.passcode,
    quote: d.jobType === 'warranty' ? 0 : d.quoteMode === 'fixed' ? num(d.quote) : null, quoteNote: d.quoteNote || '',
    deposit: num(d.deposit), dueDate: d.dueDate || '', collection: d.collection,
    internalNotes: [d.passcode ? '' : d.passcodeDeclined ? 'PASSCODE NOT GIVEN: customer chose not to share it (POPIA). Device cannot be fully tested or quality-checked.'
      : d.passcodeNoLock ? 'No passcode on this device.' : '', d.internalNotes || ''].filter(Boolean).join('\n'), termsText: settings.terms,
    // Phase 2
    jobType: d.jobType || 'paid', warrantyOf: d.warrantyOf || null, warrantyOfNo: d.warrantyOfNo || '',
    urgent: !!d.urgent, technicianId: d.technicianId || null, technicianName: d.technicianName || '',
    referral: d.referral || '', lines: [], workDone: '', trackToken: uid().replace(/-/g, '') + uid().replace(/-/g, ''),
    signatureIn: d.signature ? await saveFile(d.signature, 'signature') : null,
    status: 'booked', statusAt: t, createdAt: t, updatedAt: t, createdBy: me.id, createdByName: me.name, demo,
  };
  job = await db.put('jobs', job);
  if (d.passcode) await db.put('job_secrets', { id: job.id, passcode: d.passcode });
  for (const p of d.photos || []) await addPhoto(job, p.blob, p.caption || 'Condition at book-in', { log: false });
  await logEvent(job, 'booked', `Booked in by ${me.name}${job.jobType === 'warranty' ? ` (warranty return for ${job.warrantyOfNo})` : ''}`);
  if (job.technicianName) await logEvent(job, 'assign', `Assigned to ${job.technicianName}`);
  if (d.acceptedImportant) await logEvent(job, 'terms', 'Customer accepted the terms and specifically accepted the clauses marked IMPORTANT');
  if (!d.passcode && d.passcodeDeclined) await logEvent(job, 'passcode', 'Customer chose not to share the passcode: device cannot be fully tested or quality-checked');
  if (job.deposit > 0) await addPayment({ job, kind: 'deposit', method: d.depositMethod || 'Cash', amount: job.deposit });
  if (d.quoteId) job = await linkQuoteToJob(d.quoteId, job);
  if (!demo) notify(job, 'booked');
  return job;
}

// ───────────── Phase 2: workflow, parts & labour, tracking, emails ─────────────
export const trackUrl = job => (job.trackToken ? new URL(`track.html?t=${job.trackToken}`, location.href).href : '');

// Customer emails go out from the server; failures never block the counter.
export async function notify(job, kind) {
  if (!remote) return { skipped: 'Demo mode' };
  try { return await remote.notify(job.id, kind, trackUrl(job)); }
  catch (ex) { console.warn('email', ex); return { error: ex.message }; }
}

export async function sendTestEmail(to) {
  requireOwner();
  if (!remote) return { skipped: 'Demo mode' };
  try { return await remote.notify(null, 'test', '', to); } catch (ex) { return { error: ex.message }; }
}

export async function assignTech(job, staffId) {
  requireUser();
  const staff = staffId ? (await listStaff()).find(s => s.id === staffId) : null;
  const next = await saveJob(job, { technicianId: staff?.id || null, technicianName: staff?.name || '' });
  await logEvent(job, 'assign', staff ? `Assigned to ${staff.name}` : 'Unassigned');
  return next;
}

// Outside repairers (staff only: the customer is never emailed or shown this).
// Settings keep each one as "Name | cell number" (a line in Settings); the cell number gets the SMS reminders.
export const DEFAULT_REPAIRERS = ['Molan (MTC) – motherboards', 'Ryan (Console Lab) – consoles', 'Hicham – laptops'];
export const parseRepairer = line => {
  const [name, phone = ''] = String(line || '').split('|');
  return { name: name.trim().slice(0, 80), phone: phone.trim().slice(0, 30) };
};
export const repairerList = s => (Array.isArray(s?.repairers) && s.repairers.length ? s.repairers : DEFAULT_REPAIRERS)
  .map(parseRepairer).filter(r => r.name);
// The repairer SMS, built the same way as the server builds it (supabase/functions/notify + reminders):
// basic GSM characters only and at most 160, so each SMS is one credit. Used for the preview before sending.
const GSM7 = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
export const gsm = s => String(s ?? '').replace(/[–—−]/g, '-').replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...')
  .replace(/\s+/g, ' ').split('').filter(c => GSM7.includes(c)).join('');
const fit1 = parts => { const p = parts.map(gsm).filter(Boolean); while (p.join(' ').length > 160 && p.length > 1) p.pop(); return p.join(' ').slice(0, 160); };
export const repairerFirstName = to => (String(to || '').split(/[\s(–-]/)[0] || 'there').slice(0, 12);
export const repairerSmsText = (s, to, code, days = 0, stage = 'received') => {
  const contact = String(s.repairerContact || s.phone || 'iAssist').trim();
  return days ? fit1([`iAssist reminder: ${code} has been with you ${days} days.`, stage === 'progress'
      ? `Please update ${contact}: done, price or parts needed?` : `Please send feedback (fault and price) to ${contact}.`])
    : fit1([`iAssist: Hi ${repairerFirstName(to)}, ${code} is out for delivery to you from today.`, `Please send updates to ${contact}. Thanks!`]);
};
export const repairerInvoiceSms = (s, to, code) => {
  const contact = String(s.repairerContact || s.phone || 'iAssist').trim();
  return fit1([`iAssist: Thanks ${repairerFirstName(to)}, we collected ${code}.`, `Please send your invoice for payment to ${contact}.`]);
};
export const cleanCode = c => gsm(c).replace(/\s+/g, '').slice(0, 40);

// Sends the job out, then SMSes the repairer (never the customer) if there is a cell number.
export async function sendOut(job, to, phone = '', code = '') {
  requireUser();
  const name = String(to || '').trim();
  const cell = String(phone || '').trim();
  if (!name) throw new Error('Choose who it is going to.');
  if (name.length > 80) throw new Error('Keep the name under 80 characters.');
  if (cell && digits(cell).length < 9) throw new Error('That cell number looks too short.');
  if (cell.length > 30) throw new Error('That cell number is too long.');
  const sentCode = cleanCode(code);
  if (name === job.sentTo && cell === (job.sentPhone || '') && sentCode === (job.sentCode || '')) return { job };
  const moved = name !== job.sentTo;
  const next = await saveJob(job, { sentTo: name, sentPhone: cell || null, sentCode: sentCode || null,
    ...(moved ? { sentAt: now(), sentStage: 'delivery' } : {}), sentRemindedAt: null });
  await logEvent(job, 'sentout', job.sentTo ? `Moved from ${job.sentTo} to ${name}` : `Out for delivery to ${name}`);
  const sms = cell && !job.demo ? await notify(next, 'sentout') : { skipped: cell ? 'Demo job' : 'No cell number' };
  return { job: next, sms };
}
// Where the device is at the outside repairer. "Out for delivery" counts as "Received" from the next day
// (the 10:30 run also saves that). "Collected" (id done) SMSes them for their invoice, then the reminders stop.
export const SENT_STAGES = [
  { id: 'delivery', label: 'Out for delivery' }, { id: 'received', label: 'Received – waiting feedback' },
  { id: 'progress', label: 'In progress' }, { id: 'done', label: 'Collected' }];
const sastDate = d => new Date(new Date(d).getTime() + 2 * 3600000).toISOString().slice(0, 10);
export const sentStage = j => !j?.sentTo ? null
  : (!j.sentStage || j.sentStage === 'delivery') && j.sentAt && sastDate(j.sentAt) < sastDate(Date.now()) ? 'received' : (j.sentStage || 'delivery');
export const sentStageLabel = j => SENT_STAGES.find(s => s.id === sentStage(j))?.label || '';
export async function setSentStage(job, stage) {
  requireUser();
  if (!job.sentTo || !SENT_STAGES.some(s => s.id === stage)) throw new Error('Choose a status.');
  const was = sentStage(job);
  if (stage === was) return job;
  // A new status means you just heard from them, so the reminder clock starts again.
  const next = await saveJob(job, { sentStage: stage, sentRemindedAt: now() });
  await logEvent(job, 'sentout', `${job.sentTo}: ${SENT_STAGES.find(s => s.id === was)?.label} → ${SENT_STAGES.find(s => s.id === stage).label}`);
  // Collected from the repairer: one SMS asking for their invoice. No more reminders after this.
  if (stage === 'done' && job.sentPhone) next.sms = job.demo ? { skipped: 'Demo job' } : await notify(next, 'sentdone');
  return next;
}
export async function backInShop(job) {
  requireUser();
  if (!job.sentTo) return job;
  const next = await saveJob(job, { sentTo: null, sentPhone: null, sentCode: null, sentStage: null, sentAt: null, sentRemindedAt: null });
  await logEvent(job, 'sentout', `Back in the shop from ${job.sentTo}`);
  return next;
}

export async function setUrgent(job, urgent) {
  requireUser();
  const next = await saveJob(job, { urgent: !!urgent });
  await logEvent(job, 'urgent', urgent ? 'Marked urgent' : 'No longer urgent');
  return next;
}

export const linesTotal = lines => Math.round((lines || []).reduce((t, l) => t + (Number(l.qty) || 0) * (Number(l.price) || 0), 0) * 100) / 100;

// Parts & labour: the quote follows the lines total (a warranty job stays at R0 to the customer).
export async function setLines(job, lines, change) {
  requireUser();
  const total = linesTotal(lines);
  const patch = { lines };
  if (job.jobType !== 'warranty' && lines.length) patch.quote = total;
  const next = await saveJob(job, patch);
  await logEvent(job, 'lines', `${change}${patch.quote !== undefined && patch.quote !== job.quote ? ` · quote now R${total}` : ''}`);
  return next;
}

export async function setWorkDone(job, text) {
  requireUser();
  const next = await saveJob(job, { workDone: text.trim() });
  await logEvent(job, 'edit', 'Updated work done');
  return next;
}

// Older jobs get a tracking link the first time someone asks for it.
export async function ensureTrackToken(job) {
  if (job.trackToken) return job;
  return saveJob(job, { trackToken: uid().replace(/-/g, '') + uid().replace(/-/g, '') });
}

export async function markReviewRequested(job, via) {
  await logEvent(job, 'review', `Review request sent by ${via}`);
  return saveJob(job, { reviewSentAt: now() });
}

let pricesP = null;
export function priceList() {
  pricesP ??= fetch('data/prices.json').then(r => r.json()).then(d => d.items || []).catch(() => []);
  return pricesP;
}

// Devices booked in on one visit share a visit id: the first job's id. Returns the first job, now marked.
export async function startVisit(job) {
  requireUser();
  return job.visitId ? job : saveJob(job, { visitId: job.id });
}
// All jobs from the same visit (just this one when it was booked in alone), in job-number order.
export async function visitJobs(job) {
  if (!job.visitId) return [job];
  const all = (await listJobs()).filter(j => j.visitId === job.visitId);
  return all.length ? all.sort((a, b) => String(a.jobNo).localeCompare(String(b.jobNo))) : [job];
}

async function saveJob(job, patch) {
  const next = { ...job, ...patch, updatedAt: now() };
  await db.put('jobs', next);
  return next;
}

export async function setStatus(job, status) {
  requireUser();
  if (status === job.status) return job;
  if (status === 'collected' || status === 'closed') throw new Error('Use Hand back or Close job to finish a job.');
  const next = await saveJob(job, { status, statusAt: now() });
  await logEvent(job, 'status', `${jobStatusLabel(job, job.status)} → ${jobStatusLabel(job, status)}`);
  if (['approval', 'parts', 'ready', 'unfixed'].includes(status) && !job.demo) {
    // Insurance: no "waiting for your approval" or "ready to collect (not fixed)" email. The damage report email covers it.
    const insuranceQuiet = job.jobType === 'insurance' && (status === 'approval' || status === 'unfixed');
    if (!(status === 'approval' && job.jobType === 'warranty') && !insuranceQuiet) notify(next, status);
  }
  return next;
}

// Finished job back on the Jobs list as "Booked in" (e.g. the customer came back with it). The history keeps
// when it was collected or closed; the job's own dates stay as they were.
export async function reopenJob(job) {
  requireUser();
  if (!isClosed(job)) return job;
  const next = await saveJob(job, { status: 'booked', statusAt: now(), urgent: job.urgent || false });
  await logEvent(job, 'status', `Reopened: ${jobStatusLabel(job, job.status)} → Booked in (put back on the Jobs list)`);
  return next;
}

export async function updateQuote(job, { quote, quoteNote }) {
  requireUser();
  const q = num(quote);
  const next = await saveJob(job, { quote: q, quoteNote: quoteNote ?? job.quoteNote });
  const fmt = v => v === null ? 'assessment' : `R${v}`;
  await logEvent(job, 'quote', `Quote changed: ${fmt(job.quote)} → ${fmt(q)}${quoteNote ? ` (${quoteNote})` : ''}`);
  return next;
}

export async function updateJobFields(job, patch, what) {
  requireUser();
  const next = await saveJob(job, patch);
  await logEvent(job, 'edit', `Edited ${what}`);
  return next;
}

export async function addNote(job, text) {
  requireUser();
  if (!text.trim()) return;
  await logEvent(job, 'note', text.trim());
  await saveJob(job, {});
}

export async function addPhoto(job, blob, caption = '', { log = true } = {}) {
  requireUser();
  const fileId = await saveFile(blob, 'photo');
  await db.put('job_photos', { id: uid(), jobId: job.id, fileId, caption, at: now(), staffName: me.name });
  if (log) await logEvent(job, 'photo', `Added a photo${caption ? `: ${caption}` : ''}`);
}

export async function getPasscode(job) {
  requireUser();
  const s = await db.get('job_secrets', job.id);
  if (s) await logEvent(job, 'passcode', `Passcode viewed`);
  return s?.passcode || null;
}

export async function handBack(job, { method, amount, warrantyMonths, signature, outcome = 'repaired', note = '', assessmentFee = 0 }) {
  requireUser();
  const t = now();
  let warrantyUntil = '';
  const months = Number(warrantyMonths);
  if (months > 0 && outcome === 'repaired') {
    const d = new Date(); d.setMonth(d.getMonth() + months);
    warrantyUntil = d.toISOString().slice(0, 10);
  }
  // Declined / couldn't be repaired: the assessment fee becomes the job's only charge.
  const fee = outcome !== 'repaired' ? num(assessmentFee) : null;
  if (fee > 0 && job.jobType === 'insurance') {
    // Insurance: keep the damage report fee line(s) already on the job (R450); drop any repair lines. Add one if missing.
    const kept = (job.lines || []).filter(l => /damage report/i.test(l.name || ''));
    const lines = kept.length ? kept : [{ name: `Insurance damage report${job.reportNo ? ` ${job.reportNo}` : ''}`, qty: 1, price: fee }];
    job = await saveJob(job, { lines, quote: linesTotal(lines) });
    await logEvent(job, 'lines', `Damage report fee R${linesTotal(lines)} charged (${outcomeLabel(outcome)})`);
  } else if (fee > 0) {
    const lines = [{ name: 'Assessment fee', qty: 1, price: fee }];
    job = await saveJob(job, { lines, quote: fee });
    await logEvent(job, 'lines', `Assessment fee R${fee} charged (${outcomeLabel(outcome)})`);
  }
  const next = await saveJob(job, {
    status: 'collected', statusAt: t, paidMethod: method, paidAmount: num(amount), warrantyUntil,
    signatureOut: signature ? await saveFile(signature, 'signature') : null,
    collectedAt: t, collectedBy: me.id, collectedByName: me.name, outcome, closedAt: t, closeNote: note || '',
  });
  await db.remove('job_secrets', job.id); // POPIA: passcode gone once collected
  if (num(amount) > 0 && method && method !== 'No charge') await addPayment({ job: next, kind: 'payment', method, amount });
  // Google review requests are sent by hand (WhatsApp "Ask for a Google review"), not automatically.
  // Receipt + warranty email (sent after the payment above is recorded, so it shows on the receipt).
  if (!job.demo) setTimeout(() => notify(next, 'collected'), 0);
  await logEvent(job, 'collected', `Handed back (${outcomeLabel(outcome)}) by ${me.name}${note ? ` · ${note}` : ''}${method ? ` · paid ${method}${num(amount) !== null ? ` R${num(amount)}` : ''}` : ''}${warrantyUntil ? ` · warranty to ${warrantyUntil}` : ''}. Passcode deleted.`);
  return next;
}

// Close a job the customer never collected (sold or recycled after the 90-day notices), or for another reason.
export async function closeJob(job, { outcome, note = '', amount = '', method = 'Cash' }) {
  requireUser();
  if (!CLOSE_OUTCOMES.some(o => o.id === outcome)) throw new Error('Choose why the job is being closed.');
  if (outcome === 'abandoned' && !note.trim()) throw new Error('Add a short note saying why.');
  const t = now();
  const next = await saveJob(job, { status: 'closed', statusAt: t, outcome, closedAt: t, closeNote: note.trim() });
  await db.remove('job_secrets', job.id);
  if (outcome === 'sold' && num(amount) > 0) await addPayment({ job: next, kind: 'payment', method, amount, note: 'Sale of uncollected device' });
  // The customer is told by email what happened to their uncollected device.
  if (!job.demo && ['sold', 'stripped', 'recycled'].includes(outcome)) notify(next, 'closed');
  await logEvent(job, 'closed', `Job closed: ${outcomeLabel(outcome)}${note.trim() ? ` · ${note.trim()}` : ''}${outcome === 'sold' && num(amount) > 0 ? ` · sold for R${num(amount)}` : ''}. Passcode deleted.`);
  return next;
}

export async function deleteJob(job) {
  requireOwner();
  for (const p of await listPhotos(job.id)) { await db.removeFile(p.fileId); await db.remove('job_photos', p.id); }
  for (const e of await listEvents(job.id)) await db.remove('job_events', e.id);
  for (const f of [job.signatureIn, job.signatureOut]) if (f) await db.removeFile(f);
  await db.remove('job_secrets', job.id);
  await db.remove('jobs', job.id);
}

// ───────────── Demo data + backup ─────────────
export async function loadDemoData() {
  requireOwner();
  const people = [
    { name: 'Demo – Thandi Mokoena', phone: '082 000 0001', area: 'Bedfordview' },
    { name: 'Demo – Pieter van Wyk', phone: '083 000 0002', area: 'Edenvale' },
    { name: 'Demo – Aisha Patel', phone: '084 000 0003', area: 'Linksfield' },
  ];
  const customers = [];
  for (const p of people) customers.push(await saveCustomer({ ...p, demo: true }));
  const base = { colour: '', serial: '', powersOn: 'yes', faultNotes: '', conditionNotes: '', accessories: ['Nothing'],
    passcode: '', photos: [], quoteNote: '', deposit: '', dueDate: '', collection: 'store', internalNotes: '' };
  const jobs = [
    { c: 0, deviceType: 'iphone', model: 'iPhone 13', faults: ['Screen'], damage: ['Cracked screen'], quoteMode: 'fixed', quote: 2499, status: 'booked' },
    { c: 1, deviceType: 'macbook', model: 'MacBook Air (M1)', faults: ['Keyboard'], damage: ['Scratches'], quoteMode: 'assess', status: 'diagnosing' },
    { c: 2, deviceType: 'playstation', model: 'PS5', faults: ['HDMI port'], damage: ['No visible damage'], quoteMode: 'fixed', quote: 1299, status: 'parts' },
    { c: 0, deviceType: 'watch', model: 'Apple Watch Series 7', faults: ['Battery'], damage: ['Scratches'], quoteMode: 'fixed', quote: 1199, status: 'ready' },
    { c: 1, deviceType: 'ipad', model: 'iPad (9th gen)', faults: ['Charging port'], damage: ['Dents / bent frame'], quoteMode: 'fixed', quote: 999, status: 'approval' },
  ];
  for (const j of jobs) {
    const job = await createJob({ ...base, ...j, customer: customers[j.c] }, { demo: true });
    if (j.status !== 'booked') await setStatus(job, j.status);
  }
}

export async function removeDemoData() {
  requireOwner();
  for (const j of (await db.list('jobs')).filter(j => j.demo)) await deleteJob(j);
  for (const q of (await db.list('quotes')).filter(q => q.demo)) await db.remove('quotes', q.id);
  for (const c of (await db.list('customers')).filter(c => c.demo)) await db.remove('customers', c.id);
}

export async function exportBackup() {
  const out = { exportedAt: now(), app: 'iAssist Book-In CRM' };
  for (const t of ['staff', 'customers', 'jobs', 'job_events', 'job_photos', 'quotes', 'settings'])
    out[t] = (await db.list(t)).map(r => { const { pinHash, salt, ...rest } = r; return rest; });
  return JSON.stringify(out, null, 2);
}

// ───────────── Phase 3: payments ledger, cash-up, tasks ─────────────
export const PAYMENT_KINDS = { deposit: 'Deposit', payment: 'Payment', refund: 'Refund', expense: 'Expense' };
export const EXPENSE_CATEGORIES = ['Parts', 'Courier', 'Collection / delivery', 'Rent', 'Wages', 'Utilities', 'Marketing',
  'Tools / equipment', 'Other'];
export const MONEY_METHODS = ['Cash', 'Card', 'EFT', 'Other'];
const IN_KINDS = ['deposit', 'payment'];
export const isIn = p => IN_KINDS.includes(p.kind);
export const signed = p => (isIn(p) ? 1 : -1) * (Number(p.amount) || 0);
// Practice (demo) records stay out of the real shop's money and reports, except when the whole app runs in demo mode.
export const countsAsReal = r => !r.demo || !remote;
export const dayKey = iso => new Date(iso).toLocaleDateString('en-CA');      // local YYYY-MM-DD
export const todayKey = () => new Date().toLocaleDateString('en-CA');

export async function addPayment({ job = null, kind, method = 'Cash', amount, category = '', note = '' }) {
  requireUser();
  const amt = num(amount);
  if (amt === null || amt <= 0) throw new Error('Enter an amount above R0.');
  if (!PAYMENT_KINDS[kind]) throw new Error('Unknown payment type.');
  if (kind === 'expense' && !job) requireOwner();          // shop-wide costs are owner-only
  const rec = { id: uid(), jobId: job?.id || null, jobNo: job?.jobNo || '', kind, method, amount: amt,
    category: category || '', note: note || '', demo: !!job?.demo, createdAt: now(), staffId: me.id, staffName: me.name };
  const saved = await db.put('payments', rec);
  if (job) {
    // Part costs stay private to the owner, so the job history (seen by staff) doesn't show the amount.
    await logEvent(job, 'money', kind === 'expense'
      ? `Cost recorded (${category || 'Parts'}): visible to the owner only`
      : `${PAYMENT_KINDS[kind]} ${method} R${amt}${note ? ` · ${note}` : ''}`);
  }
  return saved;
}

export async function listPayments(filter) {
  return (await db.list('payments', filter)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export const jobPayments = jobId => listPayments({ jobId });

export async function deletePayment(p, job = null) {
  requireOwner();
  await db.remove('payments', p.id);
  if (job) await logEvent(job, 'money', `Removed ${PAYMENT_KINDS[p.kind].toLowerCase()} entry`);
}

// What the customer has paid (deposits + payments − refunds) and what is still owed.
export function jobMoney(job, payments) {
  const paid = payments.filter(p => p.kind !== 'expense').reduce((t, p) => t + signed(p), 0);
  const costs = payments.filter(p => p.kind === 'expense').reduce((t, p) => t + Number(p.amount || 0), 0);
  const quote = job.jobType === 'warranty' ? 0 : Number(job.quote) || 0;
  return { paid: Math.round(paid * 100) / 100, costs, due: Math.max(0, Math.round((quote - paid) * 100) / 100), quote };
}

// End of day: what should be in the till vs what was counted.
export async function cashupSummary(day = todayKey()) {
  const list = (await listPayments()).filter(p => dayKey(p.createdAt) === day && countsAsReal(p));
  const by = (pred) => Math.round(list.filter(pred).reduce((t, p) => t + signed(p), 0) * 100) / 100;
  return {
    day, count: list.length, list,
    cashIn: by(p => isIn(p) && p.method === 'Cash'),
    cashOut: Math.abs(by(p => !isIn(p) && p.method === 'Cash')),
    expectedCash: by(p => p.method === 'Cash'),
    // Card/EFT show takings only; costs paid by card or EFT don't come out of the shop's takings for the day.
    card: by(p => p.method === 'Card' && p.kind !== 'expense'),
    eft: by(p => p.method === 'EFT' && p.kind !== 'expense'),
  };
}

export async function saveCashup({ day, counted, note }) {
  requireUser();
  const s = await cashupSummary(day);
  const c = num(counted);
  if (c === null || c < 0) throw new Error('Enter the cash you counted.');
  return db.put('cashups', { id: uid(), day, expectedCash: s.expectedCash, countedCash: c,
    difference: Math.round((c - s.expectedCash) * 100) / 100, cardTotal: s.card, eftTotal: s.eft, note: note || '',
    createdAt: now(), staffId: me.id, staffName: me.name });
}
export async function listCashups() {
  return (await db.list('cashups')).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ───────────── Tasks ─────────────
export async function addTask({ title, notes = '', dueDate = '', job = null, assignedTo = '' }) {
  requireUser();
  if (!title?.trim()) throw new Error('Enter what needs doing.');
  const staff = assignedTo ? (await listStaff()).find(s => s.id === assignedTo) : null;
  const t = await db.put('tasks', { id: uid(), title: title.trim(), notes, dueDate: dueDate || '', jobId: job?.id || null,
    jobNo: job?.jobNo || '', assignedTo: staff?.id || null, assignedName: staff?.name || '', done: false, doneAt: null,
    doneByName: '', createdAt: now(), createdBy: me.id, createdByName: me.name });
  if (job) await logEvent(job, 'task', `Task added: ${t.title}${staff ? ` (for ${staff.name})` : ''}`);
  return t;
}
export async function setTaskDone(task, done) {
  requireUser();
  const t = await db.put('tasks', { ...task, done, doneAt: done ? now() : null, doneByName: done ? me.name : '' });
  if (task.jobId) {
    const job = await getJob(task.jobId);
    if (job) await logEvent(job, 'task', `${done ? 'Done' : 'Re-opened'}: ${task.title}`);
  }
  return t;
}
export async function deleteTask(task) { requireOwner(); await db.remove('tasks', task.id); }
export async function listTasks(filter) {
  return (await db.list('tasks', filter)).sort((a, b) =>
    (a.done - b.done) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.createdAt.localeCompare(b.createdAt));
}

// ───────────── Phase 4: stock, suppliers, supplier orders, counter sales ─────────────
// Cloud: quantities change only through database functions (they also record costs privately).
// Demo mode: the same rules run here in the browser.
const pad4 = n => String(n).padStart(4, '0');
async function nextNo(key, prefix) {
  const s = await getSettings();
  const n = Number(s[key]) || 1;
  await db.put('settings', { ...s, [key]: n + 1 });
  return prefix + pad4(n);
}
async function move(productId, qtyChange, reason, ref = '', jobId = null) {
  await db.put('stock_moves', { id: uid(), productId, qtyChange, reason, ref, jobId, createdAt: now(), staffId: me.id, staffName: me.name });
}
async function costOf(productId) { return Number((await db.get('product_costs', productId))?.cost) || 0; }

export const PRODUCT_CATEGORIES = ['Screens', 'Batteries', 'Charging ports', 'Back glass', 'Cameras', 'Speakers / mics',
  'Buttons / flex', 'Console parts', 'Mac parts', 'Accessories', 'Tools / consumables', 'Other'];

export async function listProducts({ all = false } = {}) {
  const list = await db.list('products');
  return list.filter(p => all || p.active !== false).sort((a, b) => a.name.localeCompare(b.name));
}
export const isLow = p => p.active !== false && Number(p.qty) <= Number(p.minQty || 0);

export async function saveProduct(p, cost) {
  requireOwner();
  if (!p.name?.trim()) throw new Error('Enter the item name.');
  const t = now();
  const rec = await db.put('products', { qty: 0, minQty: 0, sellPrice: 0, active: true, ...p, name: p.name.trim(),
    sellPrice: num(p.sellPrice) ?? 0, minQty: Math.max(0, Math.round(Number(p.minQty) || 0)),
    id: p.id || uid(), createdAt: p.createdAt || t, updatedAt: t });
  if (cost !== undefined && cost !== '') await db.put('product_costs', { id: rec.id, cost: num(cost) ?? 0 });
  return rec;
}
export async function productCost(id) { return auth.isOwner() ? costOf(id) : null; }

export async function adjustStock(product, newQty, reason = 'adjust') {
  requireOwner();
  const q = Math.round(Number(newQty));
  if (!(q >= 0)) throw new Error('Enter a quantity of 0 or more.');
  if (q === product.qty) return product;
  const rec = await db.put('products', { ...product, qty: q, updatedAt: now() });
  await move(product.id, q - product.qty, reason, 'Manual adjustment');
  return rec;
}

export async function stockHistory(productId) {
  return (await db.list('stock_moves', { productId })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// Use a part on a job: stock down, line added at the sell price, cost recorded privately.
export async function useStock(job, product, qty = 1) {
  requireUser();
  qty = Math.max(1, Math.round(Number(qty) || 1));
  let r;
  if (remote) r = await remote.rpc('use_stock', { p_product: product.id, p_qty: qty, p_job: job.id });
  else {
    const p = await db.get('products', product.id);
    if (p.qty < qty) throw new Error(`Only ${p.qty} in stock.`);
    await db.put('products', { ...p, qty: p.qty - qty, updatedAt: now() });
    await move(p.id, -qty, 'used', job.jobNo, job.id);
    const c = await costOf(p.id);
    const exp = c > 0 ? await db.put('payments', { id: uid(), jobId: job.id, jobNo: job.jobNo, kind: 'expense', method: 'Stock',
      amount: Math.round(c * qty * 100) / 100, category: 'Parts', note: `From stock: ${p.name}`, demo: !!job.demo,
      createdAt: now(), staffId: me.id, staffName: me.name }) : null;
    r = { name: p.name, price: p.sellPrice, expense_id: exp?.id || null };
  }
  const line = { name: r.name, qty, price: Number(r.price) || 0, productId: product.id, expenseId: r.expense_id || null };
  return setLines(job, [...(job.lines || []), line], `Used ${qty} × ${r.name} from stock`);
}

// Remove a line; parts from stock go back on the shelf and their cost entry is removed.
export async function removeLine(job, index) {
  requireUser();
  const lines = [...(job.lines || [])];
  const [gone] = lines.splice(index, 1);
  if (gone?.productId) {
    if (remote) await remote.rpc('return_stock', { p_product: gone.productId, p_qty: gone.qty, p_job: job.id, p_expense: gone.expenseId || null });
    else {
      const p = await db.get('products', gone.productId);
      if (p) { await db.put('products', { ...p, qty: p.qty + gone.qty, updatedAt: now() }); await move(p.id, gone.qty, 'returned', job.jobNo, job.id); }
      if (gone.expenseId) await db.remove('payments', gone.expenseId);
    }
  }
  return setLines(job, lines, `Removed ${gone.name}${gone.productId ? ' (back in stock)' : ''}`);
}

// ───────────── Suppliers + supplier orders (owner) ─────────────
export async function listSuppliers() { return (await db.list('suppliers')).sort((a, b) => a.name.localeCompare(b.name)); }
export async function saveSupplier(s) {
  requireOwner();
  if (!s.name?.trim()) throw new Error('Enter the supplier name.');
  return db.put('suppliers', { ...s, name: s.name.trim(), id: s.id || uid(), createdAt: s.createdAt || now() });
}
export async function listOrders() { return (await db.list('purchase_orders')).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }
export async function saveOrder(o) {
  requireOwner();
  const lines = (o.lines || []).filter(l => l.productId && Number(l.qty) > 0)
    .map(l => ({ product_id: l.productId, productId: l.productId, name: l.name, qty: Math.round(Number(l.qty)), cost: Number(l.cost) || 0 }));
  if (!lines.length) throw new Error('Add at least one item to the order.');
  const total = Math.round(lines.reduce((t, l) => t + l.qty * l.cost, 0) * 100) / 100;
  const supplier = o.supplierId ? (await listSuppliers()).find(s => s.id === o.supplierId) : null;
  const rec = { status: 'draft', notes: '', ...o, lines, total, supplierName: supplier?.name || '', id: o.id || uid(),
    createdAt: o.createdAt || now(), createdBy: o.createdBy || me.id };
  if (!remote && !rec.poNo) rec.poNo = await nextNo('nextPoNo', 'PO-');
  if (remote && !o.id) delete rec.poNo;
  return db.put('purchase_orders', rec);
}
export async function setOrderStatus(o, status) {
  requireOwner();
  return db.put('purchase_orders', { ...o, status, orderedAt: status === 'ordered' ? now() : o.orderedAt });
}
export async function receiveOrder(o, method = 'EFT') {
  requireOwner();
  if (remote) return remote.rpc('receive_po', { p_po: o.id, p_method: method });
  if (o.status === 'received') throw new Error('Already received.');
  for (const l of o.lines) {
    const p = await db.get('products', l.productId);
    if (p) await db.put('products', { ...p, qty: p.qty + l.qty, updatedAt: now() });
    await db.put('product_costs', { id: l.productId, cost: l.cost });
    await move(l.productId, l.qty, 'received', o.poNo);
  }
  await db.put('purchase_orders', { ...o, status: 'received', receivedAt: now() });
  if (o.total > 0) await db.put('payments', { id: uid(), jobId: null, jobNo: '', kind: 'expense', method, amount: o.total,
    category: 'Parts', note: `Supplier order ${o.poNo}${o.supplierName ? ` · ${o.supplierName}` : ''}`, demo: false,
    createdAt: now(), staffId: me.id, staffName: me.name });
}

export async function saveStocktake(counts) {
  requireOwner();
  if (remote) return remote.rpc('stocktake', { p_counts: counts.map(c => ({ product_id: c.productId, counted: c.counted })) });
  let n = 0;
  for (const c of counts) {
    const p = await db.get('products', c.productId);
    if (p && c.counted !== p.qty) {
      await db.put('products', { ...p, qty: c.counted, updatedAt: now() });
      await move(p.id, c.counted - p.qty, 'stocktake', `Stocktake ${todayKey()}`); n++;
    }
  }
  return n;
}

// ───────────── Counter sales ─────────────
export async function recordSale({ lines, method, customer = null, customerName = '', discount = 0 }) {
  requireUser();
  const clean = lines.filter(l => Number(l.qty) > 0).map(l => ({ product_id: l.productId || null, productId: l.productId || null,
    name: l.name, qty: Math.round(Number(l.qty)), price: Number(l.price) || 0 }));
  if (!clean.length) throw new Error('Add at least one item.');
  if (!method) throw new Error('Choose how they paid.');
  if (remote) {
    const s = await remote.rpc('record_sale', { p_lines: clean, p_method: method, p_customer: customer?.id || null,
      p_customer_name: customer?.name || customerName || '', p_discount: Number(discount) || 0 });
    return { ...s, saleNo: s.sale_no, customerName: s.customer_name, createdAt: s.created_at, staffName: s.staff_name };
  }
  let cost = 0;
  for (const l of clean) if (l.productId) {
    const p = await db.get('products', l.productId);
    if (p.qty < l.qty) throw new Error(`Only ${p.qty} × ${p.name} in stock.`);
  }
  const saleNo = await nextNo('nextSaleNo', 'S-');
  for (const l of clean) if (l.productId) {
    const p = await db.get('products', l.productId);
    await db.put('products', { ...p, qty: p.qty - l.qty, updatedAt: now() });
    await move(p.id, -l.qty, 'sold', saleNo);
    cost += l.qty * await costOf(p.id);
  }
  const gross = clean.reduce((t, l) => t + l.qty * l.price, 0);
  const total = Math.max(0, Math.round((gross - (Number(discount) || 0)) * 100) / 100);
  const sale = await db.put('sales', { id: uid(), saleNo, customerId: customer?.id || null, customerName: customer?.name || customerName || '',
    lines: clean, discount: Number(discount) || 0, total, method, createdAt: now(), staffId: me.id, staffName: me.name });
  if (total > 0) await db.put('payments', { id: uid(), jobId: null, jobNo: '', kind: 'payment', method, amount: total,
    note: `Counter sale ${saleNo}`, demo: false, createdAt: now(), staffId: me.id, staffName: me.name });
  if (cost > 0) await db.put('payments', { id: uid(), jobId: null, jobNo: '', kind: 'expense', method: 'Stock', amount: Math.round(cost * 100) / 100,
    category: 'Stock sold', note: `Cost of ${saleNo}`, demo: false, createdAt: now(), staffId: me.id, staffName: me.name });
  return sale;
}
export async function listSales() { return (await db.list('sales')).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }

// ───────────── Phase 5: quotes (Q-0001…) ─────────────
// A quote is linked to a booked-in job (sent after assessment) or stands alone (phone, walk-in, business enquiry)
// and becomes a job when the customer says yes. Customers accept or decline online through quote.html.
export const QUOTE_STATES = { draft: 'Draft', sent: 'Waiting for answer', accepted: 'Accepted', declined: 'Declined', expired: 'Expired' };
export const quoteState = q => (q.status === 'sent' && q.validUntil && q.validUntil < todayKey() ? 'expired' : q.status);
export const quoteUrl = q => (q.token ? new URL(`quote.html?q=${q.token}`, location.href).href : '');
const newToken = () => uid().replace(/-/g, '') + uid().replace(/-/g, '');
const daysFromNow = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const QUOTE_COLS = ['id', 'quoteNo', 'jobId', 'jobNo', 'customerId', 'customerName', 'customerPhone', 'deviceType', 'model', 'fault',
  'lines', 'total', 'notes', 'validUntil', 'status', 'token', 'sentAt', 'respondedAt', 'responseVia', 'responseNote', 'demo',
  'createdAt', 'updatedAt', 'createdBy', 'createdByName'];
const pickQuote = q => Object.fromEntries(QUOTE_COLS.filter(k => q[k] !== undefined).map(k => [k, q[k]]));
const putQuote = q => db.put('quotes', pickQuote({ ...q, updatedAt: now() }));

export async function listQuotes(filter) {
  return (await db.list('quotes', filter)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export const getQuote = id => db.get('quotes', id);
export const quotesForJob = jobId => listQuotes({ jobId });

// Save a quote. The customer is either an existing one (customerId) or typed in (customer: {name, phone, email…}).
export async function saveQuote(q) {
  requireUser();
  const settings = await getSettings();
  const lines = (q.lines || []).filter(l => String(l.name || '').trim()).map(l => ({ name: String(l.name).trim(),
    qty: Math.max(1, Math.round(Number(l.qty) || 1)), price: Math.round((Number(l.price) || 0) * 100) / 100 }));
  let customer = q.customerId ? await getCustomer(q.customerId) : null;
  const typed = q.customer;
  if (typed) {
    if (customer) {
      // Details edited on the quote (e.g. an email address added so the quote can be emailed).
      if (typed.name !== customer.name || typed.phone !== customer.phone || (typed.email || '') !== (customer.email || ''))
        customer = await saveCustomer({ ...customer, name: typed.name, phone: typed.phone, email: typed.email || '' });
    } else {
      const found = await findByPhone(typed.phone);
      customer = found
        ? await saveCustomer({ ...found, email: typed.email || found.email || '' })
        : await saveCustomer({ name: typed.name, phone: typed.phone, email: typed.email || '', area: typed.area || '',
          type: typed.isBusiness ? 'business' : 'individual', companyName: typed.companyName || '', vatNumber: typed.vatNumber || '',
          referral: 'Quote', demo: !!q.demo });
    }
  }
  if (!customer) throw new Error('Choose the customer, or type their name and number.');
  const t = now();
  const rec = { status: 'draft', notes: '', deviceType: '', model: '', fault: '', ...q,
    customerId: customer.id, customerName: customer.name, customerPhone: customer.phone,
    model: String(q.model || '').trim(), lines, total: linesTotal(lines),
    validUntil: q.validUntil || daysFromNow(Number(settings.quoteValidDays) || 7),
    id: q.id || uid(), createdAt: q.createdAt || t, createdBy: q.createdBy || me.id, createdByName: q.createdByName || me.name,
    demo: !!q.demo };
  if (!remote && !rec.quoteNo) rec.quoteNo = await nextNo('nextQuoteNo', 'Q-');
  if (remote && !q.id) delete rec.quoteNo;   // the cloud database numbers it
  return putQuote(rec);
}

// "Send quote" on a job: the job's parts & labour become the quote lines (an open quote is updated, not duplicated).
export async function quoteFromJob(job) {
  requireUser();
  if (job.jobType === 'warranty') throw new Error('Warranty jobs are free to the customer, so they don’t need a quote.');
  if (!(job.lines || []).length) throw new Error('Add the parts & labour first. They become the lines on the quote.');
  const open = (await quotesForJob(job.id)).find(q => q.status === 'draft' || q.status === 'sent');
  return saveQuote({ ...(open || { jobId: job.id, jobNo: job.jobNo, customerId: job.customerId, demo: !!job.demo }),
    deviceType: job.deviceType, model: job.model, fault: open?.fault || (job.faults || []).join(', ') || job.faultNotes || '',
    lines: job.lines.map(({ name, qty, price }) => ({ name, qty, price })) });
}

// Repairable insurance report: a quote with just the repair (the damage report fee is waived if they go ahead).
export async function insuranceRepairQuote(job) {
  requireUser();
  const cost = Number(job.report?.repairCost);
  if (!(cost > 0)) throw new Error('Add the repair cost on the damage report first (tap Edit on the report).');
  const open = (await quotesForJob(job.id)).find(q => q.status === 'draft' || q.status === 'sent');
  return saveQuote({ ...(open || { jobId: job.id, jobNo: job.jobNo, customerId: job.customerId, demo: !!job.demo }),
    deviceType: job.deviceType, model: job.model, fault: open?.fault || (job.faults || []).join(', ') || job.faultNotes || '',
    lines: [{ name: `Repair – ${job.model}`, qty: 1, price: cost }] });
}
// Insurance repair accepted: the damage report fee is waived, so the job's lines become the quote's repair lines.
async function waiveReportFeeOnAccept(job, q) {
  if (job.jobType !== 'insurance' || !(job.lines || []).some(l => /damage report/i.test(l.name || ''))) return job;
  const keep = (job.lines || []).filter(l => !/damage report/i.test(l.name || ''));
  const add = (q.lines || []).filter(l => !keep.some(k => k.name === l.name));
  const lines = [...keep, ...add];
  const next = await saveJob(job, { lines, quote: linesTotal(lines) });
  await logEvent(job, 'lines', 'Damage report fee waived: the repair was accepted');
  return next;
}

// Mark as sent, email the link (when the customer has an email address) and move a linked job to "Waiting for approval".
export async function sendQuote(q) {
  requireUser();
  if (!(q.lines || []).length) throw new Error('Add at least one line to the quote.');
  const settings = await getSettings();
  const state = quoteState(q);
  if (state === 'accepted') throw new Error('This quote is already accepted.');
  const patch = { token: q.token || newToken(), status: 'sent', sentAt: now() };
  if (state === 'expired' || state === 'declined') {   // sending again gives the customer a fresh validity period
    patch.validUntil = daysFromNow(Number(settings.quoteValidDays) || 7);
    Object.assign(patch, { respondedAt: null, responseVia: null, responseNote: null });
  }
  const next = await putQuote({ ...q, ...patch });
  if (q.jobId) {
    const job = await getJob(q.jobId);
    if (job) {
      let j = job;
      if (j.jobType !== 'warranty' && Number(j.quote) !== Number(next.total)) j = await saveJob(j, { quote: next.total });
      await logEvent(job, 'quote', `Quote ${next.quoteNo} sent: R${next.total}`);
      if (['booked', 'diagnosing'].includes(j.status)) {          // no separate "approval" email: the quote email covers it
        await saveJob(j, { status: 'approval', statusAt: now() });
        await logEvent(job, 'status', `${jobStatusLabel(j, j.status)} → ${jobStatusLabel(j, 'approval')}`);
      }
    }
  }
  let email = { skipped: 'Demo mode' };
  if (remote && !next.demo) {
    try { email = await remote.notifyQuote(next.id, quoteUrl(next)); } catch (ex) { email = { error: ex.message }; }
  }
  return { quote: next, email };
}

// Staff record the answer themselves (customer phoned or came in).
export async function answerQuote(q, accepted, note = '') {
  requireUser();
  const next = await putQuote({ ...q, status: accepted ? 'accepted' : 'declined', respondedAt: now(), responseVia: 'staff',
    responseNote: note.trim() || null });
  if (q.jobId) {
    const job = await getJob(q.jobId);
    if (job) {
      await logEvent(job, 'quote', `Quote ${q.quoteNo} ${accepted ? 'ACCEPTED' : 'DECLINED'} (recorded by ${me.name})${note.trim() ? `: ${note.trim()}` : ''}`);
      if (accepted) {
        let j = job.jobType !== 'warranty' ? await saveJob(job, { quote: q.total }) : job;
        j = await waiveReportFeeOnAccept(j, q);
        if (['booked', 'diagnosing', 'approval'].includes(j.status)) j = await setStatus(j, 'repairing');
      }
    }
  }
  return next;
}

// Booking in from an accepted (or phoned-in) quote: the quote lines and price go onto the new job.
async function linkQuoteToJob(quoteId, job) {
  const q = await getQuote(quoteId);
  if (!q) return job;
  const next = await saveJob(job, { lines: q.lines, quote: job.jobType === 'warranty' ? 0 : q.total });
  await logEvent(job, 'quote', `Booked in from quote ${q.quoteNo} (R${q.total})`);
  await putQuote({ ...q, jobId: job.id, jobNo: next.jobNo,
    ...(q.status !== 'accepted' ? { status: 'accepted', respondedAt: now(), responseVia: 'staff' } : {}) });
  return next;
}

export async function deleteQuote(q) { requireOwner(); await db.remove('quotes', q.id); }

// ───────────── Insurance / damage reports (DR-0001…) ─────────────
// The report is saved on the job; the first save gives it a number and (optionally) adds the report fee.
export async function saveReport(job, report, { addFee = true } = {}) {
  requireUser();
  if (!report.findings?.length && !report.notes?.trim()) throw new Error('Add what you found (tick at least one finding, or write notes).');
  if (!report.result) throw new Error('Choose: repairable, or beyond economical repair.');
  const settings = await getSettings();
  let reportNo = job.reportNo;
  if (!reportNo) reportNo = remote ? await remote.rpc('next_report_no', {}) : await nextNo('nextReportNo', 'DR-');
  const rec = { ...report, draft: false, assessedAt: report.assessedAt || now(), technician: report.technician || me.name };
  let next = await saveJob(job, { report: rec, reportNo });
  const fee = Number(settings.reportFee) || 0;
  const hasFee = (next.lines || []).some(l => /damage report/i.test(l.name));
  if (addFee && fee > 0 && !hasFee) {
    next = await setLines(next, [...(next.lines || []), { name: `Insurance damage report ${reportNo}`, qty: 1, price: fee }], `Added damage report fee R${fee}`);
  }
  await logEvent(job, 'report', `Damage report ${reportNo} ${job.reportNo ? 'updated' : 'created'}: ${rec.result === 'ber' ? 'beyond economical repair' : 'repairable'}`);
  return next;
}
// Half-finished damage report: saved on the job so it can be finished later. No report number, no fee, nothing sent.
export async function saveReportDraft(job, report) {
  requireUser();
  if (job.reportNo) throw new Error('This report is already saved. Use Save & check PDF.');
  const next = await saveJob(job, { report: { ...report, draft: true, draftAt: now(), technician: report.technician || me.name } });
  await logEvent(job, 'report', 'Damage report draft saved');
  return next;
}
// The finished damage report PDF (same file the customer gets by email). Cloud only.
export async function reportPdf(job) {
  requireUser();
  if (!remote) return null;
  return remote.notify(job.id, 'report-pdf', '');
}
export async function emailReport(job) {
  requireUser();
  if (!remote || job.demo) return { skipped: 'Demo mode' };
  try { return await remote.notify(job.id, 'report', ''); } catch (ex) { return { error: ex.message }; }
}
