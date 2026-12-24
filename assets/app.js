// NOTE4 Home install page.
// Steps: Connect, Back up (required once per panel), Install, then setup.
// The hard rule: nothing is written to a panel until a full 16 MB backup of it
// has been read, checked against the panel, saved, and a second copy confirmed.

import { T } from './strings.js';
import { T2 } from './strings-page.js';
import { md5hex } from './md5.js';
import { connectReal, webSerialAvailable, readMessages } from './device-real.js';
import { connectPractice } from './device-practice.js';
import { loadPublished, fromFile, practiceFirmware, BadFirmware } from './firmware.js';
import { panelView } from './panel.js';
import { CITIES } from './cities.js';

const SIZE = 16 * 1024 * 1024;
const TEXT = { ...T, ...T2 };
const params = new URLSearchParams(location.search);
const SPEED = Math.max(1, Number(params.get('speed')) || 1); // used by automated tests

let L = params.get('lang') || localStorage.getItem('note4-lang') || 'ar';
if (L !== 'ar' && L !== 'en') L = 'ar';
const t = (k, v = {}) => ((TEXT[k] || [k, k])[L === 'ar' ? 0 : 1]).replace(/\{(\w+)\}/g, (_, n) => esc(v[n] ?? ''));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Phone first (Wael, 10 December 2026): after Install the phone is the main way;
// the computer goes through the same steps, in the same order.
const STEPS = ['connect', 'backup', 'install', 'lang', 'wifi', 'have', 'hue', 'sens', 'place', 'days', 'phone'];
const RSTEPS = ['connect', 'backup', 'restore'];

const fresh = () => ({
  bk: { st: 'idle', pct: 0, data: null, md5: '', file: '', err: '' },
  second: false, redo: false,
  inst: { st: 'idle', pct: 0, kind: '', err: '' },
  rs: { st: 'idle', pct: 0, data: null, name: '', kind: '', known: null, sure: false, err: '' },
  ho: 'welcome', via: 'pc', have: { hue: true, sens: true }, net: 0, pw: '', wf: 0, hue: 0, cd: 30, sk: '', se: 0, pl: 'ar',
  city: 0, cq: '', mn: 'auto', bds: [{ name: '', date: '', cal: 'g' }], hol: { hny: true, ny: true, fitr: true, adha: true },
});
const S = {
  mode: 'install', step: 'start', practice: false, dev: null, conn: 'idle', connErr: '', dlg: false,
  fw: { st: 'idle', src: null, err: '' }, devopen: false, logOpen: false, copied: false, cityList: CITIES, msgStop: null, watch: null,
  ...fresh(),
};

/* ---------- log (copyable; holds no secrets: none are typed on this page) ---------- */
const LOG = [];
let partial = false;
function log(s, noNewline) {
  if (partial && LOG.length) LOG[LOG.length - 1] += s; else LOG.push(s);
  partial = !!noNewline;
  if (LOG.length > 3000) LOG.splice(0, LOG.length - 3000);
  const el = document.getElementById('logtext');
  if (el) { el.textContent = LOG.join('\n'); el.scrollTop = el.scrollHeight; }
}
log(`NOTE4 Home install page. ${navigator.userAgent}`);

/* ---------- the panel's own messages (For developers) ---------- */
async function startMessages() {
  if (!webSerialAvailable()) return;
  await stopWatch();
  const dev = S.dev;  // already connected: restart that one, no need to choose it again
  S.dev = null;
  try {
    log('--- Panel messages ---');
    const stop = await readMessages((line) => log('panel: ' + line), dev, () => log(TEXT.dl_mode.join(' / ')));
    set({ msgStop: stop, devopen: true, logOpen: true });
  } catch (e) {
    log(`Panel messages: ${e && e.message}`);
  }
}
async function stopMessages() {
  const stop = S.msgStop;
  set({ msgStop: null });
  if (stop) await stop();
  log('--- End of panel messages ---');
}

/* ---------- after an install or restore: still waiting to see the panel start ---------- */
async function stopWatch() {
  const w = S.watch;
  S.watch = null;
  if (w) await w.stop();
}
// Restarts the panel; job is S.inst or S.rs. "done" only once its software was
// seen running; until then "help" shows how to restart it by hand.
async function restartAndSee(job, dev, anySoftware, doneLog) {
  job.st = 'restart'; job.pct = 98; job.byHand = false; render();
  if (!S.practice) S.dev = null;
  const done = () => { S.watch = null; Object.assign(job, { st: 'done', pct: 100 }); S.flash = 1; log(doneLog); };
  const w = await dev.restart({ anySoftware, onSeen: () => { if (job.st === 'help') { done(); render(); } } });
  if (w.ok) done();
  else { S.watch = w; job.st = 'help'; }
}
// The person says the screen changed, though the page didn't see it.
async function byHand(job) {
  await stopWatch();
  log('The person confirmed that the panel started');
  Object.assign(job, { st: 'done', pct: 100, byHand: true });
  S.flash = 1;
  render();
}

/* ---------- backups remembered by this browser, one per panel (by its MAC) ---------- */
const practiceBackups = {};
function getRec(mac) {
  if (S.practice) return practiceBackups[mac] || null;
  try { return (JSON.parse(localStorage.getItem('note4-backups') || '{}'))[mac] || null; } catch (_) { return null; }
}
function setRec(mac, rec) {
  if (S.practice) { practiceBackups[mac] = rec; return; }
  const all = JSON.parse(localStorage.getItem('note4-backups') || '{}');
  all[mac] = rec;
  localStorage.setItem('note4-backups', JSON.stringify(all));
}
const backupDone = () => { const r = S.dev && getRec(S.dev.info.mac); return !!(r && r.second); };

/* ---------- rendering ---------- */
let raf = 0;
const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };
function set(p) { Object.assign(S, p); render(); }
const ic = {
  pc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  usb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2v14M8 6l4-4 4 4M7 11v3l5 3 5-3v-3"/><circle cx="12" cy="19" r="2"/></svg>',
  wifi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0"/><circle cx="12" cy="20" r="1"/></svg>',
  ok: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M4 12l5 5 11-11"/></svg>',
};
const ok = (s) => `<div class="okbox">${ic.ok}<div>${s}</div></div>`;
const err = (s) => `<div class="errbox" role="alert">${s}</div>`;
const btn = (a, label, cls = 'pri', extra = '') => `<button class="btn ${cls}" data-a="${a}" ${extra}>${label}</button>`;
const acts = (...b) => `<div class="acts">${b.join('')}</div>`;
const bar = (pct, label) => `<div class="prog" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><div style="width:${pct.toFixed(1)}%"></div></div><div class="pline"><span>${label}</span><span>${Math.floor(pct)}%</span></div>`;
const spin = '<span class="spin" aria-hidden="true"></span>';
const today = () => new Date().toISOString().slice(0, 10);

function practiceBox() {
  if (S.practice) return '';
  return `<div class="practice"><span>${t('pr_tryd')}</span>${btn('practice', t('pr_try'), 'sec')}</div>`;
}

function logBox() {
  return `<details class="devx" data-a="logd" ${S.logOpen ? 'open' : ''}><summary>${t('devlog')}</summary><div class="logbar"><b></b><button class="lnk" data-a="copylog">${S.copied ? t('log_ok') : t('log_copy')}</button></div><div class="log" id="logtext">${esc(LOG.join('\n')) || t('log_empty')}</div></details>`;
}

function srcLabel(src) {
  if (!src) return '';
  const v = `<span class="file">${esc(src.version)}</span>`;
  if (src.channel === 'stable') return `${t('in_h')} ${v}`;
  if (src.channel === 'test') return `${t('src_test')} ${v}${src.commit ? ` <span class="mono">(${esc(src.commit)})</span>` : ''}`;
  if (src.channel === 'file') return `${t('src_file')}: <span class="file">${esc(src.name)}</span>`;
  return v;
}

function devBox() {
  const busy = ['erase', 'write', 'check', 'restart'].includes(S.inst.st);
  return `<details class="devx" data-a="devd" ${S.devopen ? 'open' : ''}><summary>${t('dev')}</summary><p>${t('devp')}</p>`
    + `<div class="devrow">${btn('devtest', t('dev_test'), 'sec', busy ? 'disabled' : '')}${btn('devfile', t('dev_file'), 'sec', busy ? 'disabled' : '')}</div>`
    + (S.fw.src ? `<p class="hint">${t('dev_using')} ${srcLabel(S.fw.src)}</p>` : '')
    + (S.practice ? '' : `<p class="hint">${t('dev_msgp')}</p><div class="devrow">${S.msgStop ? btn('devmsgstop', t('dev_msgstop'), 'sec') : btn('devmsg', t('dev_msg'), 'sec', busy ? 'disabled' : '')}</div>`)
    + '</details>';
}

function connectView() {
  let h = `<h1>${t('cn_h')}</h1><p class="lede">${t('cn_p')}</p>`;
  if (S.dev) {
    const i = S.dev.info;
    return h + ok(`<b>${t('found')}</b><br>${esc(i.chip)}<br>${esc(i.features)}<br>${t('foundm')}: <span class="mono">${esc(i.mac)}</span>`) + acts(btn('go-backup', t('next')));
  }
  if (S.conn === 'busy') return h + acts(btn('nop', `${spin} ${t('cn_wait')}`, 'pri', 'disabled'));
  if (S.connErr) h += err(t(S.connErr));
  const can = S.practice || webSerialAvailable();
  return h + acts(btn('choose', t('choose'), 'pri', can ? '' : 'disabled')) + `<p class="hint">${t('cn_help')}</p>` + practiceBox();
}

function backupView() {
  const b = S.bk, mac = S.dev.info.mac, rec = getRec(mac);
  let h = `<h1>${t('bk_h')}</h1><p class="lede">${t('bk_p')}</p>`;
  const next = S.mode === 'restore' ? 'go-restore' : 'go-install';
  if (rec && rec.second && !S.redo && b.st === 'idle') {
    return h + ok(`<b>${t('bk_known')}</b><br>${t('bk_knownd', { date: rec.date })}<br><span class="file">${esc(rec.file)}</span>`)
      + `<p class="hint">${t('bk_once')}</p>` + acts(btn(next, t('next')), btn('redo', t('bk_again'), 'lnk'));
  }
  if (b.st === 'idle') return h + acts(btn('bk', t('bk_go'))) + `<p class="hint">${t('bk_once')}</p>`;
  if (b.st === 'read') return h + bar(b.pct, `${t('bk_read')} <b>${(16 * b.pct / 100).toFixed(1)}</b> ${t('of')} 16 ${t('bk_mb')}`) + `<p class="hint">${t('bk_keep')}</p>`;
  if (b.st === 'check') return h + bar(100, `${spin} ${t('bk_check')}`);
  if (b.st === 'err') return h + err(b.err) + acts(btn('bk', t('again')));
  if (b.st === 'ready' || b.st === 'saving') {
    return h + ok(t('bk_ok')) + (b.err ? err(b.err) : '') + acts(btn('save', t('bk_save'), 'pri', b.st === 'saving' ? 'disabled' : ''));
  }
  // saved
  h += ok(`${S.practice ? t('bk_pr') : (b.dl ? t('bk_done') : t('bk_saved'))}<br><span class="file">${esc(b.file)}</span> (16 MB)`);
  h += `<label class="chk"><input type="checkbox" data-a="second" ${S.second ? 'checked' : ''}>${t('bk_2nd')}</label>`;
  if (!S.second) h += `<div class="warn">${t('bk_need')}</div>`;
  return h + acts(btn(next, t('next'), 'pri', S.second ? '' : 'disabled'));
}

// Shown when the panel wasn't seen starting: the reset hole, and the page notices by itself.
function helpView(a, text) {
  return ok(t(text)) + `<div class="warn"><b>${t('rh_h')}</b><ol class="rh"><li>${t('rh_1')}</li><li>${t('rh_2')}</li><li>${t('rh_3')}</li></ol><p style="margin:8px 0 0">${spin} ${t('rh_wait')}</p></div>`
    + `<p class="hint">${t('rh_else')}</p>` + acts(btn(a, t('rh_ok'), 'sec'));
}

function installView() {
  const i = S.inst, src = S.fw.src;
  let h = `<h1>${t('in_h')}</h1>`;
  if (S.fw.st === 'loading') h += `<p class="lede">${spin} ${t('in_load')}</p>`;
  else if (S.fw.st === 'none') h += err(t('in_none'));
  else if (S.fw.st === 'bad') h += err(`${t('dev_bad')} <span class="mono">${esc(S.fw.err)}</span>`);
  else if (src) {
    h += `<p class="lede">${t('in_ver', { v: src.version })}</p>`;
    if (src.channel === 'test') h += `<div class="warn" style="margin:0 0 6px">${t('in_test')}</div>`;
    if (src.channel === 'file') h += `<div class="srcc"><b>${t('src_file')}</b><span class="file">${esc(src.name)}</span></div>`;
  }
  const phase = { erase: 'ph2', write: 'ph3', check: 'ph4', restart: 'ph5', done: 'ph5' }[i.st];
  if (phase) {
    h += bar(i.pct, `<b>${t(phase)}</b>`);
    if (i.kind) h += `<p class="hint">${t(i.kind === 'update' ? 'in_upd' : 'in_first')}</p>`;
  }
  if (i.st === 'help') return h + helpView('insthand', 'rh_in') + devBox();
  if (i.st === 'err') h += err(`${t('in_err')}<br><span class="mono">${esc(i.err)}</span>`);
  if (i.st === 'done') {
    h += ok(S.practice ? t('in_done') : i.byHand ? t('in_doneh') : t('in_donex'));
    // Phone first: the phone is the big button; the computer is the second way.
    h += `<p style="font-weight:700;margin:22px 0 0">${t('in_two')}</p><div class="acts" style="margin-top:10px;flex-direction:column;align-items:stretch;max-width:420px">${btn('go-handoff', t('in_phone'))}<p class="hint" style="margin:2px 0 6px">${t('in_phoned')}</p>${btn('go-lang', t('in_here'), 'sec')}</div>`;
    return h;
  }
  if (i.st === 'idle' || i.st === 'err') {
    const can = src && S.dev && backupDone();
    h += acts(btn('inst', i.st === 'err' ? t('again') : t('in_go'), 'pri', can ? '' : 'disabled'));
    if (S.dev && !backupDone()) h += `<div class="warn">${t('bk_need')}</div>`;
    if (!S.dev) h += err(t('e_lost')) + acts(btn('go-connect', t('connect'), 'sec'));
  }
  return h + devBox();
}

function restoreView() {
  const r = S.rs;
  let h = `<h1>${t('rs_h')}</h1><p class="lede">${t('rs_p2')}</p>`;
  if (r.st === 'write' || r.st === 'erase' || r.st === 'check' || r.st === 'restart' || r.st === 'done') {
    h += `<div class="srcc"><span class="file">${esc(r.name)}</span></div>` + bar(r.pct, `<b>${t({ erase: 'ph2', write: 'ph3', check: 'ph4', restart: 'ph5', done: 'ph5' }[r.st])}</b>`);
    if (r.st === 'done') h += ok(S.practice ? t('rs_ok') : r.byHand ? t('rs_okh') : t('rs_okx')) + acts(btn('tomode-install', t('m_install'), 'sec'));
    return h;
  }
  if (r.st === 'help') return h + `<div class="srcc"><span class="file">${esc(r.name)}</span></div>` + helpView('rshand', 'rh_rs');
  h += acts(btn('rspick', t('rs_pick'), r.data ? 'sec' : 'pri'));
  if (r.err) h += err(r.err);
  if (r.data) {
    const what = r.known ? t('rs_isb', { date: r.known.date }) : (r.kind === 'full' ? t('rs_full') : t('rs_img'));
    h += `<div class="srcc" style="margin-top:14px"><span class="file">${esc(r.name)}</span><br><span>${what}</span></div>`;
    if (!r.known) h += `<div class="warn">${t('rs_other')}</div><label class="chk"><input type="checkbox" data-a="rssure" ${r.sure ? 'checked' : ''}>${t('rs_sure')}</label>`;
    const can = S.dev && backupDone() && (r.known || r.sure);
    h += acts(btn('rs', r.st === 'err' ? t('again') : t('rs_go'), 'pri', can ? '' : 'disabled'));
    if (r.st === 'err') h += err(`${t('rs_err')}<br><span class="mono">${esc(r.rerr)}</span>`);
  }
  if (!S.dev) h += err(t('e_lost')) + acts(btn('go-connect', t('connect'), 'sec'));
  return h;
}

const afterHave = () => (S.have.hue ? 'hue' : S.have.sens ? 'sens' : 'place');
const afterHue = () => (S.have.sens ? 'sens' : 'place');
function setupView(s) {
  const h = setupStep(s);
  // Practice of the phone way: the page stands in for the phone's setup page.
  return S.via === 'phone' && ['lang', 'wifi', 'have', 'hue', 'sens', 'place', 'days'].includes(s) ? `<p class="onphone">${t('onphone')}</p>` + h : h;
}
function setupStep(s) {
  // Wi-Fi, Hue, Sensibo, Language and Phone: Practice mode only until the firmware can do them.
  if (s === 'later') return `<h1>${t('lt_h')}</h1><p class="lede">${t('lt_p')}</p>` + acts(btn('practice', t('pr_try'), 'pri'));
  if (s === 'handoff') {
    if (S.ho === 'joined') return `<h1>${t('hj_h')}</h1><p class="lede">${t('hj_p')}</p>` + acts(btn('go-lang', t('next')));
    return `<h1>${t('ho_h')}</h1><p class="lede">${t('ho_p')}</p>` + ok(t('ho_n'))
      + (S.practice ? `<p class="hint" style="font-weight:700;color:var(--ink)">${t('try_f')}</p>` + (S.ho === 'qr' ? acts(btn('pscan', t('pscan'), 'sec')) : '') : `<p class="hint">${t('ho_lt')}</p>`)
      + acts(btn('reset', t('dn_new'), 'lnk'));
  }
  if (s === 'wifi') {
    const nets = [['Home-WiFi', 'strong', 1], ['Home-WiFi-Guest', 'fair', 1], ['Home-WiFi-5G', 'g5', 0]];
    let h = `<h1>${t('wf_h')}</h1><p class="lede">${t('wf_p')}</p><div class="nets">` + nets.map((n, i) => `<button class="net" data-a="net" data-i="${i}" aria-pressed="${S.net === i}" ${n[2] ? '' : 'disabled'}>${ic.wifi.replace('<svg', '<svg width="22" height="22"')}<span class="nm">${n[0]}</span><small>${t(n[1])}</small></button>`).join('') + '</div>';
    if (S.wf === 2) return h + ok(t('wf_ok')) + acts(btn('go-have', t('next')));
    h += `<label class="fl" for="pw">${t('pw')}</label><input class="in" id="pw" type="password" data-a="pw" value="${esc(S.pw)}" autocomplete="off"><p class="hint">${t('pwh')}</p>`;
    return h + acts(btn('join', S.wf === 1 ? t('joining') : t('join'), 'pri', S.pw.length >= 8 && S.wf !== 1 ? '' : 'disabled'));
  }
  if (s === 'have') {
    return `<h1>${t('hv_h')}</h1><p class="lede">${t('hv_p')}</p><div class="opts">` + [['hue', 'hv_hue', 'hv_hues'], ['sens', 'hv_se', 'hv_ses']]
      .map(([k, a, b]) => `<button class="opt" data-a="have" data-k="${k}" aria-pressed="${S.have[k]}"><b>${t(a)}</b><small>${t(b)}</small></button>`).join('') + '</div>'
      + acts(btn('go-' + afterHave(), t('next')));
  }
  if (s === 'hue') {
    const h = `<h1>${t('hu_h')}</h1><p class="lede">${t('hu_p')}</p><ul class="req"><li>${ic.ok.replace('stroke-width="2.4"', 'stroke-width="2"')}<div><b>${t('hu_br')}</b><span class="file">192.168.1.20</span></div></li></ul>`;
    if (!S.hue) return h + `<p class="hint">${t('hu_later')}</p>` + acts(btn('hue', t('hu_go')), btn('go-' + afterHue(), t('skip'), 'lnk'));
    if (S.hue === 2) return h + `<p style="font-weight:700;font-size:20px;margin:0">${t('hu_press')}</p><p><span class="big">${S.cd}</span> ${t('hu_left')}</p>` + acts(btn('hueok', t('hu_sim'), 'sec'));
    return h + ok(t('hu_ok')) + acts(btn('go-' + afterHue(), t('next')));
  }
  if (s === 'sens') {
    const h = `<h1>${t('se_h')}</h1><p class="lede">${t('se_p')}</p><label class="fl" for="sk">${t('se_k')}</label><input class="in" id="sk" data-a="sk" value="${esc(S.sk)}" placeholder="aBcD1234" autocomplete="off"><p class="hint">${t('se_where')}</p>`;
    if (S.se === 2) return h + ok(t('se_ok')) + acts(btn('go-place', t('next')));
    return h + `<p class="hint">${t('se_later')}</p>` + acts(btn('se', S.se === 1 ? t('joining') : t('se_go'), 'pri', S.sk.length >= 6 && S.se !== 1 ? '' : 'disabled'), btn('go-place', t('skip'), 'lnk'));
  }
  if (s === 'lang') return `<h1>${t('la_h')}</h1><p class="lede">${t('la_p')}</p><div class="opts"><button class="opt" data-a="pl" data-v="ar" aria-pressed="${S.pl === 'ar'}"><b>${t('la_ar')}</b><small>${t('la_ars')}</small></button><button class="opt" data-a="pl" data-v="en" aria-pressed="${S.pl === 'en'}"><b>${t('la_en')}</b><small>${t('la_ens')}</small></button></div>` + `<h2 class="sub">${t('mn_h')}</h2><div class="opts">` + [['auto', 'mn_auto'], ['hijri', 'mn_hj'], ['greg', 'mn_gr'], ['both', 'mn_both']].map(([v, k]) => `<button class="opt" data-a="mn" data-v="${v}" aria-pressed="${S.mn === v}"><b>${t(k)}</b><small>${t(k + 's')}</small></button>`).join('') + '</div>' + acts(btn('go-wifi', t('next')));
  if (s === 'place') {
    const q = fold(S.cq.trim()), hits = q ? CITIES.map((c, i) => [c, i]).filter(([c]) => fold(c[0]).includes(q) || fold(c[1]).includes(q))
      .sort((a, b) => (fold(a[0][L === 'ar' ? 1 : 0]).startsWith(q) ? 0 : 1) - (fold(b[0][L === 'ar' ? 1 : 0]).startsWith(q) ? 0 : 1)).slice(0, 8) : [];
    const c = CITIES[S.city];
    let h = `<h1>${t('pl_h')}</h1><p class="lede">${t('pl_p')}</p><label class="fl" for="cq">${t('pl_s')}</label><input class="in" id="cq" type="search" data-a="cq" value="${esc(S.cq)}" autocomplete="off">`;
    if (q) h += hits.length ? '<div class="nets">' + hits.map(([x, i]) => `<button class="net" data-a="city" data-i="${i}" aria-pressed="${S.city === i}"><span class="nm">${esc(L === 'ar' ? x[1] : x[0])}</span><small>${esc(L === 'ar' ? x[0] : x[1])}</small></button>`).join('') + '</div>' : `<p class="hint">${t('pl_none')}</p>`;
    h += ok(t('pl_ok', { c: L === 'ar' ? c[1] : c[0], z: c[2] })) + `<p class="hint">${t('pl_def')}</p>`;
    return h + acts(btn('go-days', t('next')));
  }
  if (s === 'days') {
    let h = `<h1>${t('dy_h')}</h1><p class="lede">${t('dy_p')}</p><h2 class="sub">${t('dy_bd')}</h2>`;
    S.bds.forEach((b, i) => {
      h += `<div class="bd"><label class="fl" for="bn${i}">${t('dy_name')}</label><input class="in" id="bn${i}" data-a="bdname" data-i="${i}" value="${esc(b.name)}" maxlength="30" autocomplete="off">`
        + `<label class="fl" for="bt${i}">${t('dy_date')}</label><input class="in" id="bt${i}" type="date" data-a="bddate" data-i="${i}" value="${esc(b.date)}">`
        + `<label class="fl" for="bc${i}">${t('dy_cal')}</label><select class="in" id="bc${i}" data-a="bdcal" data-i="${i}"><option value="g"${b.cal === 'g' ? ' selected' : ''}>${t('dy_gr')}</option><option value="h"${b.cal === 'h' ? ' selected' : ''}>${t('dy_hj')}</option></select>`
        + (S.bds.length > 1 ? acts(btn('bdrm', t('dy_rm'), 'lnk').replace('data-a="bdrm"', `data-a="bdrm" data-i="${i}"`)) : '') + '</div>';
    });
    h += S.bds.length < 5 ? acts(btn('bdadd', t('dy_add'), 'sec')) : `<p class="hint">${t('dy_max')}</p>`;
    h += `<h2 class="sub">${t('dy_hol')}</h2>` + [['hny', 'dy_hny'], ['ny', 'dy_ny'], ['fitr', 'dy_fitr'], ['adha', 'dy_adha']]
      .map(([k, l]) => `<label class="chk"><input type="checkbox" data-a="hol" data-k="${k}"${S.hol[k] ? ' checked' : ''}> ${t(l)}</label>`).join('');
    h += `<p class="hint">${t('dy_moon')}</p>`;
    return h + acts(btn('go-phone', t('next')), btn('go-phone', t('skip'), 'lnk'));
  }
  if (s === 'phone') return `<h1>${t('ph_h')}</h1><p class="lede">${t('ph_p')}</p>` + acts(btn('go-done', t('ph_done')), btn('go-done', t('skip'), 'lnk'));
  if (s === 'done') return `<h1>${t('dn_h')}</h1><p class="lede">${t('dn_p')}</p><ul class="keys"><li><span class="kbd">${t('k1')}</span><span>${t('k1d')}</span></li><li><span class="kbd">${t('k2')}</span><span>${t('k2d')}</span></li><li><span class="kbd">${t('k3')}</span><span>${t('k3d')}</span></li><li><span class="kbd">${t('k4')}</span><span>${t('k4d')}</span></li></ul>` + acts(btn('reset', t('dn_new'), 'sec'));
  return '';
}

function page() {
  const s = S.step;
  if (s === 'start') {
    if (S.mode === 'restore') return `<h1>${t('rs_h')}</h1><p class="lede">${t('rs_p2')}</p>` + acts(btn('go-connect', t('connect'))) + practiceBox();
    return `<h1>${t('st_h')}</h1><p class="lede">${t('st_p')}</p><ul class="req"><li>${ic.pc}<div><b>${t('r1')}</b><span>${t('r1s')}</span></div></li><li>${ic.usb}<div><b>${t('r2')}</b><span>${t('r2s')}</span></div></li><li>${ic.wifi}<div><b>${t('r3')}</b><span>${t('r3s')}</span></div></li></ul>` + acts(btn('go-connect', t('connect'))) + practiceBox() + devBox();
  }
  if (s === 'connect') return connectView();
  if (s === 'backup') return S.dev ? backupView() : connectView();
  if (s === 'install') return installView();
  if (s === 'restore') return restoreView();
  return setupView(s);
}

function rail() {
  const list = S.mode === 'restore' ? RSTEPS : STEPS, k = S.step;
  const di = k === 'done' ? list.length : k === 'start' ? -1 : (k === 'handoff' || k === 'later') ? 3 : list.indexOf(k);
  const hand = k === 'handoff' || k === 'later';
  return '<ol>' + list.map((s, i) => { const c = i < di ? 'done' : (i === di && !hand) ? 'now' : ''; return `<li class="${c}"><i>${i < di ? '✓' : i + 1}</i><span>${t('s_' + s)}<small>${t('d_' + s)}</small></span></li>`; }).join('') + '</ol>';
}
function mprog() {
  const list = S.mode === 'restore' ? RSTEPS : STEPS, k = S.step, n = list.length;
  const cur = k === 'done' ? n : k === 'start' ? 0 : (k === 'handoff' || k === 'later') ? 3 : list.indexOf(k) + 1;
  const lab = cur > 0 && cur <= n ? t('s_' + list[cur - 1]) : t(S.mode === 'restore' ? 'rs_h' : 'st_h');
  return `<p>${cur > 0 ? `${t('step')} ${cur} ${t('of')} ${n}: ` : ''}${lab}</p><div class="bar2"><div style="width:${cur / n * 100}%"></div></div>`;
}

let lastPanel = '';
function render() {
  document.documentElement.lang = L;
  document.documentElement.dir = L === 'ar' ? 'rtl' : 'ltr';
  document.title = t('title');
  const note = document.getElementById('note');
  if (S.practice) { note.hidden = false; note.innerHTML = `${t('pr_note')}<button data-a="leave">${t('pr_leave')}</button>`; }
  else if (!webSerialAvailable()) { note.hidden = false; note.textContent = t('ns_note'); }
  else note.hidden = true;
  document.getElementById('lang').textContent = L === 'ar' ? 'English' : 'العربية';
  document.getElementById('modes').innerHTML = [['install', 'm_install'], ['restore', 'restore']].map(([m, k]) => `<button class="tbtn" data-m="${m}" aria-pressed="${S.mode === m}">${t(k)}</button>`).join('');
  document.getElementById('rail').innerHTML = rail();
  document.getElementById('mprog').innerHTML = mprog();
  const act = document.activeElement && document.activeElement.id;
  const m = document.getElementById('main');
  m.innerHTML = page() + logBox();
  const lt = document.getElementById('logtext');
  if (lt) lt.scrollTop = lt.scrollHeight;
  if (act) { const e = document.getElementById(act); if (e && e.tagName === 'INPUT') { e.focus(); const v = e.value; e.value = ''; e.value = v; } }
  const pt = (k) => (TEXT[k] || [k, k])[S.pl === 'ar' ? 0 : 1];
  const pv = panelView(S, t, pt);
  const d = document.getElementById('dev');
  if (pv.svg !== lastPanel) {
    d.innerHTML = pv.svg;
    if (lastPanel && S.flash) { d.classList.remove('flash'); void d.offsetWidth; d.classList.add('flash'); }
    S.flash = 0;
    lastPanel = pv.svg;
  }
  document.getElementById('cap').innerHTML = `<b>${t(pv.cap[0])}</b>${t(pv.cap[1])}`;
  const gw = S.practice && S.step === 'handoff' && S.ho === 'welcome', qw = S.practice && S.step === 'handoff' && S.ho === 'qr';
  document.getElementById('bF').className = 'fbtn' + (gw ? ' hint' : '');
  document.getElementById('bD').className = 'sbtn dn' + (qw ? ' hint' : '');
  document.getElementById('rh').hidden = S.inst.st !== 'help' && S.rs.st !== 'help';
  const u = document.getElementById('usb');
  u.className = 'usb' + (S.dev ? ' on' : '');
  u.querySelector('span').textContent = S.dev ? (S.practice ? t('usb_pr') : t('usb_on')) : t('usb_off');
  let modal = document.getElementById('modal');
  if (!modal) { modal = document.createElement('div'); modal.id = 'modal'; document.body.appendChild(modal); }
  modal.innerHTML = S.dlg ? `<div class="modal"><div class="dlg" role="dialog" aria-label="Serial port"><h2>${esc(location.host || 'note4')} wants to connect to a serial port</h2><div class="port">USB JTAG/serial debug unit (practice)<br><small>Espressif</small></div><p class="cap2">${L === 'ar' ? 'تجربة: يعرض Chrome نافذة مثل هذه' : 'Practice: Chrome shows a window like this'}</p><div class="row"><button data-a="dlgx">Cancel</button><button class="go" data-a="dlgok">Connect</button></div></div></div>` : '';
  window.onbeforeunload = isBusy() ? (e) => { e.preventDefault(); e.returnValue = ''; } : null;
}
const isBusy = () => S.conn === 'busy' || ['read', 'check'].includes(S.bk.st) || ['erase', 'write', 'check', 'restart'].includes(S.inst.st) || ['erase', 'write', 'check', 'restart'].includes(S.rs.st);

/* ---------- connect ---------- */
async function connect() {
  await stopWatch();  // the port can only be open once
  if (S.msgStop) await stopMessages();
  set({ conn: 'busy', connErr: '' });
  try {
    const dev = S.practice ? connectPractice(log, { speed: SPEED, stuck: params.get('stuck') === '1' }) : await connectReal(log);
    set({ dev, conn: 'idle', redo: false, second: false, bk: fresh().bk });
  } catch (e) {
    log(`Connect failed: ${e && e.message}`);
    let k = 'e_gen';
    if (e && e.name === 'NotFoundError') k = 'cn_none';
    else if (e && (e.code === 'wrong-chip' || e.code === 'wrong-flash')) { k = 'e_chip'; if (e.dev) await e.dev.close(); }
    else if (e && e.code === 'no-sync') k = /open|busy|in use|access/i.test(e.message) ? 'e_busy' : 'e_sync';
    else if (e && (e.name === 'InvalidStateError' || e.name === 'NetworkError')) k = 'e_busy';
    set({ conn: 'idle', connErr: k });
  }
}

if (webSerialAvailable()) {
  navigator.serial.addEventListener('disconnect', () => {
    if (!S.dev || S.practice) return;
    log('USB: the panel was unplugged');
    S.dev = null;
    if (S.bk.st === 'read' || S.bk.st === 'check') S.bk = { ...fresh().bk, st: 'err', err: t('e_lost') };
    render();
  });
}

/* ---------- backup ---------- */
async function runBackup() {
  const dev = S.dev;
  S.bk = { ...fresh().bk, st: 'read' };
  S.second = false;
  render();
  try {
    const t0 = performance.now();
    const data = await dev.readFlash(0, SIZE, (n) => { S.bk.pct = (n / SIZE) * 100; later(); });
    log(`Backup: read 16 MB in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    S.bk.st = 'check';
    render();
    await new Promise((r) => setTimeout(r, 30));
    const mine = md5hex(data);
    const panel = await dev.flashMd5(0, SIZE);
    log(`Backup: MD5 of the file ${mine}, MD5 reported by the panel ${panel}`);
    if (mine !== panel) { S.bk = { ...fresh().bk, st: 'err', err: t('bk_bad') }; render(); return; }
    const mac = dev.info.mac.replace(/:/g, '').slice(-6).toUpperCase();
    S.bk = { st: 'ready', pct: 100, data, md5: mine, file: `note4-backup-${today()}-${mac}.bin`, err: '' };
  } catch (e) {
    log(`Backup failed: ${e && e.message}`);
    S.bk = { ...fresh().bk, st: 'err', err: S.dev ? t('e_gen') : t('e_lost') };
  }
  render();
}

async function saveBackup() {
  const b = S.bk;
  b.err = '';
  if (S.practice) {
    b.file = 'practice-backup-not-real.bin';
  } else if (window.showSaveFilePicker) {
    b.st = 'saving';
    render();
    try {
      const h = await window.showSaveFilePicker({ suggestedName: b.file, types: [{ description: 'NOTE4 backup', accept: { 'application/octet-stream': ['.bin'] } }] });
      const w = await h.createWritable();
      await w.write(b.data);
      await w.close();
      const f = await h.getFile();
      if (f.size !== SIZE) throw new Error(`saved file is ${f.size} bytes`);
      b.file = h.name;
    } catch (e) {
      log(`Save: ${e && e.name} ${e && e.message}`);
      b.st = 'ready';
      b.err = t('bk_savex');
      render();
      return;
    }
  } else {
    // Browsers without the save window: a normal download to the Downloads folder.
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([b.data], { type: 'application/octet-stream' }));
    a.download = b.file;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    b.dl = true;
  }
  log(`Backup saved as ${b.file} (MD5 ${b.md5})`);
  setRec(S.dev.info.mac, { date: today(), file: b.file, md5: b.md5, second: false });
  b.st = 'saved';
  b.data = null; // free the 16 MB
  render();
}

/* ---------- firmware ---------- */
async function loadDefaultFirmware(force) {
  if (S.fw.src && !force) return;
  set({ fw: { st: 'loading', src: null, err: '' } });
  try {
    let src = await loadPublished('stable');
    if (!src) src = await loadPublished('test');
    if (!src && S.practice) src = practiceFirmware();
    if (src) log(`Firmware: ${src.channel} ${src.version}, ${src.parts.map((p) => `${p.name}@0x${p.address.toString(16)}`).join(', ')}`);
    set({ fw: { st: src ? 'ready' : 'none', src, err: '' } });
  } catch (e) {
    log(`Firmware download failed: ${e.message}`);
    set({ fw: { st: 'bad', src: null, err: e.message } });
  }
}
async function loadTest() {
  set({ fw: { st: 'loading', src: null, err: '' }, inst: fresh().inst });
  try {
    let src = await loadPublished('test');
    if (!src && S.practice) src = practiceFirmware();
    set({ fw: { st: src ? 'ready' : 'none', src, err: '' } });
  } catch (e) { set({ fw: { st: 'bad', src: null, err: e.message } }); }
}
async function loadFile(file) {
  set({ fw: { st: 'loading', src: null, err: '' }, inst: fresh().inst });
  try {
    const src = await fromFile(file);
    log(`Firmware file ${file.name}: ${src.parts.map((p) => `${p.name}@0x${p.address.toString(16)}`).join(', ')}`);
    set({ fw: { st: 'ready', src, err: '' } });
  } catch (e) {
    log(`Firmware file ${file.name} rejected: ${e.message}`);
    set({ fw: { st: 'bad', src: null, err: e instanceof BadFirmware ? e.message : String(e) } });
  }
}

/* ---------- install and restore: both refuse to run without a backup ---------- */
function guard() {
  if (!S.dev) return false;
  if (!backupDone()) { log('Blocked: no confirmed backup for this panel'); set({ step: 'backup' }); return false; }
  return true;
}
const phasePct = (erase) => ({
  erase: (f) => f * 15,
  write: (f) => (erase ? 15 : 0) + f * (erase ? 70 : 85),
  check: (f) => 85 + f * 12,
});

async function runInstall() {
  if (!guard() || !S.fw.src) return;
  const dev = S.dev, src = S.fw.src, i = S.inst;
  Object.assign(i, { st: 'check', pct: 0, err: '', kind: '' });
  render();
  try {
    let kind = 'first';
    if (src.ptable) {
      const cur = await dev.readFlash(0x8000, src.ptable.length);
      if (md5hex(cur) === md5hex(src.ptable)) kind = 'update';
    }
    i.kind = kind;
    log(`Install ${src.version}: ${kind === 'update' ? 'update, settings kept' : 'first install, erasing everything'}`);
    const map = phasePct(kind === 'first');
    await dev.write(src.parts, { eraseAll: kind === 'first' }, (ph, f) => { i.st = ph; i.pct = map[ph](f); later(); });
    log('Install: written and checked');
    await restartAndSee(i, dev, false, 'Install finished: NOTE4 Home is running on the panel');
  } catch (e) {
    log(`Install failed: ${e && e.message}`);
    Object.assign(i, { st: 'err', err: e && e.message || String(e) });
  }
  render();
}

async function pickRestore(file) {
  const r = S.rs;
  Object.assign(r, { data: null, name: file.name, kind: '', known: null, sure: false, err: '', st: 'idle' });
  const data = new Uint8Array(await file.arrayBuffer());
  if (data.length === SIZE) r.kind = 'full';
  else if (data.length < SIZE && data[0] === 0xe9) r.kind = 'img';
  else { r.err = t('rs_bad'); log(`Restore file ${file.name} rejected (${data.length} bytes)`); render(); return; }
  r.data = data;
  if (S.dev) {
    const rec = getRec(S.dev.info.mac), sum = md5hex(data);
    if (rec && rec.md5 === sum) r.known = rec;
    log(`Restore file ${file.name}: ${data.length} bytes, MD5 ${sum}${r.known ? ', the backup of this panel' : ''}`);
  }
  render();
}

async function runRestore() {
  const r = S.rs;
  if (!guard() || !r.data || !(r.known || r.sure)) return;
  const dev = S.dev, erase = r.kind === 'img';
  Object.assign(r, { st: 'write', pct: 0, rerr: '' });
  render();
  try {
    log(`Restore ${r.name} at 0x0${erase ? ', erasing everything first' : ''}`);
    const map = phasePct(erase);
    await dev.write([{ data: r.data, address: 0 }], { eraseAll: erase }, (ph, f) => { r.st = ph; r.pct = map[ph](f); later(); });
    log('Restore: written and checked');
    await restartAndSee(r, dev, true, 'Restore finished: the panel started');
  } catch (e) {
    log(`Restore failed: ${e && e.message}`);
    Object.assign(r, { st: 'err', rerr: e && e.message || String(e) });
  }
  render();
}

/* ---------- modes ---------- */
async function enterPractice() {
  await stopWatch();
  if (S.dev && !S.practice) await S.dev.close();
  Object.assign(S, fresh(), { practice: true, dev: null, mode: S.mode, step: 'connect', connErr: '', fw: { st: 'idle', src: null, err: '' } });
  log('--- Practice mode ---');
  lastPanel = '';
  render();
  window.scrollTo({ top: 0 });
}
function leavePractice() {
  stopWatch();
  Object.assign(S, fresh(), { practice: false, dev: null, step: 'start', connErr: '', fw: { st: 'idle', src: null, err: '' } });
  log('--- Practice mode ended ---');
  lastPanel = '';
  render();
}
function switchMode(m) {
  if (isBusy()) return;
  stopWatch();
  Object.assign(S, { mode: m, step: S.dev ? 'connect' : 'start', rs: fresh().rs, inst: fresh().inst, bk: fresh().bk, redo: false });
  lastPanel = '';
  render();
  window.scrollTo({ top: 0 });
}

// City search, as the panel does it: case and Arabic letter forms (أ إ آ ة ى) and vowel marks ignored.
function fold(x) {
  return x.toLowerCase().replace(/[\u064B-\u0652\u0640\u0670]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
}

/* ---------- events ---------- */
let timer = null;
const stopT = () => { if (timer) { clearInterval(timer); timer = null; } };
function go(step) {
  stopT();
  const p = { step };
  if (['place', 'have', 'hue', 'sens', 'lang', 'days', 'phone', 'done', 'handoff', 'install'].includes(step)) p.flash = 1;
  if (step === 'handoff') Object.assign(p, { ho: 'welcome', via: 'phone' });
  if (step === 'lang' && S.step === 'install') p.via = 'pc';
  if (step === 'lang' && !S.practice) p.step = 'later';
  set(p);
  if (step === 'install') loadDefaultFirmware();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const a = el.dataset.a;
  if (a.startsWith('go-')) return go(a.slice(3));
  if (a.startsWith('tomode-')) return switchMode(a.slice(7));
  switch (a) {
    case 'choose': if (S.practice) set({ dlg: true }); else connect(); break;
    case 'dlgx': set({ dlg: false, connErr: 'cn_none' }); break;
    case 'dlgok': set({ dlg: false }); connect(); break;
    case 'practice': enterPractice(); break;
    case 'leave': leavePractice(); break;
    case 'bk': runBackup(); break;
    case 'redo': set({ redo: true, bk: fresh().bk, second: false }); break;
    case 'save': saveBackup(); break;
    case 'inst': runInstall(); break;
    case 'insthand': byHand(S.inst); break;
    case 'rshand': byHand(S.rs); break;
    case 'devtest': S.devopen = true; loadTest(); break;
    case 'devfile': S.devopen = true; document.getElementById('fwfile').click(); break;
    case 'devmsg': startMessages(); break;
    case 'devmsgstop': stopMessages(); break;
    case 'rspick': document.getElementById('rsfile').click(); break;
    case 'rs': runRestore(); break;
    case 'copylog': navigator.clipboard.writeText(LOG.join('\n')).then(() => { set({ copied: true }); setTimeout(() => set({ copied: false }), 2000); }); break;
    case 'reset': stopT(); Object.assign(S, fresh(), { step: S.practice ? 'connect' : 'start', dev: S.practice ? null : S.dev, flash: 1, inst: fresh().inst }); lastPanel = ''; render(); break;
    // Practice-only setup steps (copied from the reference preview)
    case 'net': set({ net: +el.dataset.i }); break;
    case 'join': set({ wf: 1 }); setTimeout(() => set({ wf: 2 }), 1400 / SPEED); break;
    case 'hue': set({ hue: 2, cd: 30 }); stopT(); timer = setInterval(() => { S.cd--; if (S.cd <= 24) { stopT(); S.hue = 3; } render(); }, 700 / SPEED); break;
    case 'hueok': stopT(); set({ hue: 3 }); break;
    case 'se': set({ se: 1 }); setTimeout(() => set({ se: 2 }), 1200 / SPEED); break;
    case 'pl': set({ pl: el.dataset.v }); break;
    case 'have': set({ have: { ...S.have, [el.dataset.k]: !S.have[el.dataset.k] } }); break;
    case 'pscan': set({ ho: 'joined', flash: 1 }); break;
    case 'mn': set({ mn: el.dataset.v }); break;
    case 'city': set({ city: +el.dataset.i }); break;
    case 'bdadd': if (S.bds.length < 5) set({ bds: [...S.bds, { name: '', date: '', cal: 'g' }] }); break;
    case 'bdrm': set({ bds: S.bds.filter((_, i) => i !== +el.dataset.i) }); break;
    default: break;
  }
});
document.addEventListener('change', (e) => {
  const a = e.target.dataset && e.target.dataset.a;
  if (a === 'second') {
    S.second = e.target.checked;
    const rec = getRec(S.dev.info.mac);
    if (rec) setRec(S.dev.info.mac, { ...rec, second: S.second });
    render();
  } else if (a === 'rssure') set({ rs: { ...S.rs, sure: e.target.checked } });
  else if (a === 'hol') set({ hol: { ...S.hol, [e.target.dataset.k]: e.target.checked } });
  else if (a === 'bdcal' || a === 'bddate') { const i = +e.target.dataset.i; S.bds[i] = { ...S.bds[i], [a === 'bdcal' ? 'cal' : 'date']: e.target.value }; render(); }
});
document.addEventListener('input', (e) => {
  const a = e.target.dataset && e.target.dataset.a;
  if (a === 'pw') set({ pw: e.target.value });
  else if (a === 'sk') set({ sk: e.target.value });
  else if (a === 'cq' || a === 'bdname') {
    // Typing must not lose the caret when the page redraws.
    const id = e.target.id, pos = e.target.selectionStart;
    if (a === 'cq') S.cq = e.target.value; else S.bds[+e.target.dataset.i] = { ...S.bds[+e.target.dataset.i], name: e.target.value };
    render();
    const el = document.getElementById(id);
    if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (err) { /* type=search */ } }
  }
});
document.addEventListener('toggle', (e) => {
  const a = e.target.dataset && e.target.dataset.a;
  if (a === 'devd') S.devopen = e.target.open;
  if (a === 'logd') S.logOpen = e.target.open;
}, true);
document.getElementById('fwfile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) loadFile(f); });
document.getElementById('rsfile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) pickRestore(f); });
document.getElementById('lang').onclick = () => { L = L === 'ar' ? 'en' : 'ar'; localStorage.setItem('note4-lang', L); lastPanel = ''; render(); };
document.getElementById('modes').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b && b.dataset.m !== S.mode) switchMode(b.dataset.m); });
document.getElementById('bF').addEventListener('click', () => { if (S.practice && S.step === 'handoff' && S.ho === 'welcome') set({ ho: 'qr', flash: 1 }); });
document.getElementById('bD').addEventListener('click', () => { if (S.practice && S.step === 'handoff' && S.ho === 'qr') set({ ho: 'welcome', flash: 1 }); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.dlg) set({ dlg: false }); });

if (params.get('practice') === '1') enterPractice(); else render();
