// The preview page: passes buttons, language, time and layout files to the
// panel code (note4-sim.js, built from firmware/components/ui) and paints
// what it draws with the panel's paper and ink colours.
(async () => {
  const $ = id => document.getElementById(id);
  const M = await NOTE4Sim();
  const W = 400, H = 300;
  const cv = $('scr'), g = cv.getContext('2d'), img = g.createImageData(W, H);
  // 16 levels between paper and ink (as the Studio shows them)
  const PAPER = [222, 221, 212], INK = [26, 27, 29];
  const LUT = Array.from({ length: 16 }, (_, k) => PAPER.map((p, i) => Math.round(p + (INK[i] - p) * k / 15)));

  const LAYOUTS = [
    ['layouts/default.json', 'الصفحات الأولى · Starting pages'],
    ['layouts/evening.json', 'المساء · Evening'],
    ...['light', 'all_lights', 'scene', 'ac_switch', 'ac_controls', 'room_climate', 'clock', 'weather', 'prayer', 'agenda', 'note', 'wisdom', 'air_purifier', 'ramadan', 'options', 'options-clock']
      .map(t => [`layouts/tests/${t}.json`, `اختبار: ${t} · Test: every size and look of ${t}`]),
  ];
  $('lay').innerHTML = LAYOUTS.map(([f, n]) => `<option value="${f}">${n}</option>`).join('');

  const str = s => { const n = M.lengthBytesUTF8(s) + 1, p = M._malloc(n); M.stringToUTF8(s, p, n); return [p, n - 1]; };
  function loadLayout(text) {
    const [p, n] = str(text);
    const ok = M._sim_load_layout(p, n);
    M._free(p);
    $('err').textContent = ok ? '' : 'لم يُقرأ الملف · The file could not be read: ' + M.UTF8ToString(M._sim_error());
    draw();
  }
  async function loadUrl(u) { loadLayout(await (await fetch(u)).text()); }

  const ar = () => $('lAr').getAttribute('aria-pressed') === 'true';
  function setTime() {
    const [y, mo, d] = $('date').value.split('-').map(Number), [h, mi] = $('time').value.split(':').map(Number);
    if (!y || isNaN(h)) return;
    M._sim_set_time(y, mo, d, h, mi, new Date(y, mo - 1, d).getDay());
    const hj = M._sim_hijri(y, mo, d);
    const chrome = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(new Date(y, mo - 1, d)).reduce((o, p) => (o[p.type] = p.value, o), {});
    const panel = hj ? `${hj % 100}/${Math.floor(hj / 100) % 100}/${Math.floor(hj / 10000)}` : '—';
    const ref = `${+chrome.day}/${+chrome.month}/${parseInt(chrome.year)}`;
    $('hijri').innerHTML = `الهجري (أم القرى) في اللوحة: <b dir="ltr">${panel}</b> · في Chrome: <b dir="ltr">${ref}</b> ` +
      (panel === ref ? '<span class="ok">✓ متطابق · same</span>' : '<span class="bad">✗ مختلف · different</span>');
  }
  // "Now" is the time at the chosen city, as the panel's clock will show it.
  function now() {
    const city = +$('city').value, zone = city >= 0 ? M.UTF8ToString(M._sim_city_zone(city)) : undefined;
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).reduce((o, x) => (o[x.type] = x.value, o), {});
    $('date').value = `${p.year}-${p.month}-${p.day}`;
    $('time').value = `${p.hour}:${p.minute}`;
  }

  // Location: the built-in cities, filtered by the search box as on the setup page.
  const cityName = (i, a) => M.UTF8ToString(M._sim_city_name(i, a ? 1 : 0));
  function listCities() {
    const q = $('citySearch').value.trim(), keep = $('city').value;
    let idx;
    if (q) { const [p] = str(q); idx = M.UTF8ToString(M._sim_city_search(p)).split(',').filter(Boolean).map(Number); M._free(p); }
    else idx = Array.from({ length: M._sim_city_count() }, (_, i) => i);
    $('city').innerHTML = (q ? '' : '<option value="-1">الرياض (عيّنة الاستوديو) · Riyadh (Studio sample)</option>') +
      idx.map(i => `<option value="${i}">${cityName(i, true)} · ${cityName(i, false)}</option>`).join('') +
      (q && !idx.length ? '<option value="-1" disabled>لا توجد مدينة بهذا الاسم · No city by that name</option>' : '');
    if ([...$('city').options].some(o => o.value === keep)) $('city').value = keep;
  }
  function setCity() {
    const i = +$('city').value;
    M._sim_set_city(i);
    $('cityInfo').textContent = i >= 0
      ? `المنطقة الزمنية · Time zone: ${M.UTF8ToString(M._sim_city_zone(i))}. مواقيت الصلاة محسوبة بطريقة أم القرى · Prayer times worked out with the Umm al-Qura method.`
      : "مواقيت الصلاة الثابتة في الاستوديو · The Studio's fixed prayer times.";
  }
  // Celebrations: one birthday (Gregorian date picked, or its Hijri day and
  // month), the two new years and the two Eids.
  const CEL = ['', 'عيد ميلاد · Birthday', 'رأس السنة الهجرية · Hijri new year', 'رأس السنة الميلادية · New Year', 'عيد الفطر · Eid al-Fitr', 'عيد الأضحى · Eid al-Adha', 'رمضان · Ramadan'];
  function setCelebrations() {
    M._sim_set_celebrations(($('cHny').checked ? 1 : 0) | ($('cNy').checked ? 2 : 0) | ($('cFitr').checked ? 4 : 0) | ($('cAdha').checked ? 8 : 0) | ($('cRam').checked ? 16 : 0));
    const [y, mo, d] = $('bDate').value.split('-').map(Number);
    if (!y) return;
    let m = mo, dd = d;
    if ($('bCal').value === '1') { const h = M._sim_hijri(y, mo, d); if (!h) return; m = Math.floor(h / 100) % 100; dd = h % 100; }
    const [p] = str($('bName').value.trim());
    M._sim_add_birthday(p, m, dd, +$('bCal').value);
    M._free(p);
  }
  function draw() {
    setTime();
    setCelebrations();
    const cel = M._sim_celebration();
    $('celInfo').textContent = cel ? `اليوم: ${CEL[cel].split(" · ")[0]} · Today: ${CEL[cel].split(' · ')[1]}` : 'لا مناسبة اليوم · Nothing to celebrate today';
    $('setup').value = String(M._sim_setup_step());
    const p = M._sim_draw(), px = M.HEAPU8.subarray(p, p + W * H), d = img.data;
    for (let i = 0; i < W * H; i++) { const c = LUT[px[i]]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
    showRefresh(M.UTF8ToString(M._sim_refresh()));
    syncLanguage();
    const n = M._sim_page_count();
    $('pageInfo').textContent = n ? `الصفحة ${M._sim_page() + 1} من ${n} · Page ${M._sim_page() + 1} of ${n}` : '';
    if (typeof showCompare === 'function' && cmpRows) showCompare();
  }
  const press = b => { M._sim_press(b); draw(); send(); };

  // How the e-paper redraws: a full refresh flashes black and white (about a
  // second on the panel); a partial one changes only the outlined area.
  let flashT = null;
  function showRefresh(r) {
    const [kind, ...rest] = r.split(' ');
    if (kind === 'none') return;
    const show = $('showRef').checked;
    if (kind === 'full') {
      const why = rest.join(' ');
      $('refInfo').textContent = `تحديث كامل للشاشة · Full refresh (${why})`;
      if (show) {
        clearTimeout(flashT);
        g.fillStyle = `rgb(${INK})`; g.fillRect(0, 0, W, H);
        flashT = setTimeout(() => { g.fillStyle = `rgb(${PAPER})`; g.fillRect(0, 0, W, H); flashT = setTimeout(() => g.putImageData(img, 0, 0), 120); }, 120);
        return;
      }
    } else {
      const [x, y, w, h] = rest.map(Number);
      $('refInfo').textContent = `تحديث جزئي · Partial refresh: ${w} × ${h} px`;
      clearTimeout(flashT);
      g.putImageData(img, 0, 0);
      if (show) {
        g.save(); g.strokeStyle = '#d33'; g.setLineDash([4, 3]); g.lineWidth = 1.5; g.strokeRect(x + .5, y + .5, w - 1, h - 1); g.restore();
        flashT = setTimeout(() => g.putImageData(img, 0, 0), 600);
      }
      return;
    }
    g.putImageData(img, 0, 0);
  }

  // The language can change from Settings on the panel: keep the page's buttons in step.
  function syncLanguage() {
    const a = M._sim_arabic() === 1;
    if (a !== ar()) { $('lAr').setAttribute('aria-pressed', a); $('lEn').setAttribute('aria-pressed', !a); }
  }

  // What the panel sends after a press: the bridge answers lights in about a
  // third of a second, Sensibo in about 1.5 s. Updates run as the panel will.
  const KIND = ['', 'light', 'all lights', 'scene', 'AC', 'setting saved', 'rejoin Wi-Fi', 'check for updates', 'install update', 'setup network on', 'setup network off', 'cancel the Hue step', 'second code: done'];
  function logSent(t) {
    const li = document.createElement('li');
    li.textContent = t;
    $('sent').prepend(li);
    while ($('sent').children.length > 4) $('sent').lastChild.remove();
  }
  function send() {
    for (let a; (a = M.UTF8ToString(M._sim_next_action())); ) {
      const [k, room, ...sc] = a.split(' '), kind = +k, scene = sc.join(' ');
      logSent(`→ ${KIND[kind]}${kind === 1 ? ' ' + (+room + 1) : ''}${scene ? ' ' + scene : ''}`);
      const done = () => { const [p] = str(scene); M._sim_done(kind, +room, p); M._free(p); draw(); };
      if (kind >= 1 && kind <= 3) setTimeout(done, 350);
      else if (kind === 4) setTimeout(done, 1500);
      else if (kind === 7) setTimeout(() => { $('updAvail').checked = true; $('updAvail').onchange(); logSent('← 0.2.0 is available'); }, 1300);
      else if (kind === 8) installUpdate();
      else if (kind === 11) setTimeout(() => { M._sim_setup(0); draw(); }, 400);
    }
  }
  async function installUpdate() {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const step = (pct, txt) => { const [v] = str('0.2.0'), [t] = str(txt); M._sim_show_update(v, pct, t); M._free(v); M._free(t); draw(); };
    step(0, 'Downloading from GitHub…');
    for (const p of [20, 45, 70, 90]) { await wait(900); step(p, 'Downloading from GitHub…'); }
    await wait(700); step(100, 'Checking SHA-256…');
    await wait(900); step(100, 'Restarting into the new version…');
    await wait(1200);
    const [e] = str(''), [v] = str('0.2.0');
    M._sim_set_version(v); M._sim_set_update(e); M._sim_show_update(e, 0, e); M._free(e); M._free(v);
    $('updAvail').checked = false;
    draw();
  }

  // Comparison with the Studio: images made by tools/compare-studio.cjs on GitHub
  let cmpRows = null;
  try { const r = await fetch('studio/compare.json'); if (r.ok) cmpRows = await r.json(); } catch (e) { /* no comparison in this build */ }
  if (cmpRows) $('cmpBox').hidden = false;
  function showCompare() {
    const on = $('cmp').checked, file = { 'layouts/default.json': 'default', 'layouts/evening.json': 'evening' }[$('lay').value];
    $('cmpOut').hidden = !on || !file;
    if (!on || !file) return;
    const page = M._sim_page(), lang = ar() ? 'ar' : 'en';
    $('cmpStudio').src = `studio/${file}-${page}-${lang}-studio.png`;
    $('cmpDiff').src = `studio/${file}-${page}-${lang}-diff.png`;
    const row = cmpRows.find(r => r.file === file && r.page === page && r.lang === lang);
    $('cmpNum').textContent = row ? `بكسلات مختلفة: ${row.diff} (${row.pct}%) · Pixels that differ: ${row.diff} (${row.pct}%)` : '';
  }
  $('cmp').onchange = () => {
    M._sim_show_focus($('cmp').checked ? 0 : 1);
    if ($('cmp').checked) {
      $('date').value = '2026-12-09'; $('time').value = '16:47'; $('wx').value = '0'; M._sim_set_weather(0);
      $('months').value = '0'; M._sim_set_months(0);
      $('citySearch').value = ''; listCities(); $('city').value = '-1'; setCity();
    }
    draw();
  };

  if (!M._sim_init()) { $('err').textContent = 'Out of memory'; return; }
  // A press, or a hold of half a second or more (as on the panel): mouse,
  // touch, or a key held down.
  const HOLD_MS = 550;
  const hold = b => { M._sim_hold(b); draw(); send(); };
  function holdable(b) {
    let tm = null, fired = false;
    return {
      down() { if (tm !== null) return; fired = false; tm = setTimeout(() => { tm = null; fired = true; hold(b); }, HOLD_MS); },
      up() { if (tm === null) { return; } clearTimeout(tm); tm = null; if (!fired) press(b); },
      cancel() { if (tm !== null) clearTimeout(tm); tm = null; },
    };
  }
  const BTN = [holdable(0), holdable(1), holdable(2)];
  [['bUp', 0], ['bDown', 1], ['bFront', 2]].forEach(([id, b]) => {
    const el = $(id);
    el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); BTN[b].down(); });
    el.addEventListener('pointerup', () => BTN[b].up());
    el.addEventListener('pointercancel', () => BTN[b].cancel());
    el.addEventListener('contextmenu', e => e.preventDefault());  // a long touch must not open a menu
  });
  const KEYS = { ArrowUp: 0, ArrowDown: 1, Enter: 2, ' ': 2 };
  const ownKey = e => e.target.closest('input,select') ||
    (e.target.closest('button') && !/^b(Up|Down|Front)$/.test(e.target.id) && (e.key === 'Enter' || e.key === ' '));
  document.addEventListener('keydown', e => {
    if (ownKey(e)) return;
    const b = KEYS[e.key];
    if (b === undefined) return;
    e.preventDefault();
    if (!e.repeat) BTN[b].down();
  });
  document.addEventListener('keyup', e => {
    if (ownKey(e)) return;
    const b = KEYS[e.key];
    if (b !== undefined) { e.preventDefault(); BTN[b].up(); }
  });
  // The panel's one-second clock: closes a picker after 10 s with no press.
  setInterval(() => { if (M._sim_tick()) draw(); }, 1000);
  const lang = a => { $('lAr').setAttribute('aria-pressed', a); $('lEn').setAttribute('aria-pressed', !a); M._sim_set_language(a ? 1 : 0); draw(); };
  $('lAr').onclick = () => lang(true);
  $('lEn').onclick = () => lang(false);
  $('date').onchange = $('time').onchange = draw;
  $('now').onclick = () => { now(); draw(); };
  $('wx').onchange = () => { M._sim_set_weather(+$('wx').value); draw(); };
  $('lay').onchange = () => loadUrl($('lay').value);
  for (const id of ['bName', 'bDate', 'bCal', 'cHny', 'cNy', 'cFitr', 'cAdha', 'cRam']) $(id).oninput = $(id).onchange = draw;
  // Show the sleep screen (as holding Down does): on a day to celebrate it is the celebration.
  const showSleep = () => { draw(); if (M._sim_screen() !== 4) M._sim_hold(1); draw(); };
  // The next day of an occasion, from the date shown: turns it on and shows its screen.
  for (const b of document.querySelectorAll('.goDay')) b.onclick = () => {
    const k = +b.dataset.k, [y, m, d] = $('date').value.split('-').map(Number);
    $(b.dataset.box).checked = true;
    for (let t = Date.UTC(y, m - 1, d) + 864e5, end = t + 400 * 864e5; t < end; t += 864e5) {
      const D = new Date(t), h = M._sim_hijri(D.getUTCFullYear(), D.getUTCMonth() + 1, D.getUTCDate()), hm = Math.floor(h / 100) % 100, hd = h % 100;
      const hit = k === 3 ? D.getUTCMonth() === 0 && D.getUTCDate() === 1 : k === 2 ? hm === 1 && hd === 1 : k === 6 ? hm === 9 && hd === 1 : k === 4 ? hm === 10 && hd === 1 : hm === 12 && hd === 10;
      if (hit) { $('date').value = D.toISOString().slice(0, 10); break; }
    }
    showSleep();
  };
  // The birthday is today: show the sleep screen.
  $('bToday').onclick = () => { $('bDate').value = $('date').value; $('bCal').value = '0'; showSleep(); };
  // Setup screens: the step and the Hue and AC details the phone would send.
  const setupInfo = () => { M._sim_setup_info(+$('suPro').checked, +$('suLinked').checked, $('suCount').checked ? 30 : 0, +$('suWhy').value, +!$('suLate').checked); draw(); };
  for (const id of ['suPro', 'suCount', 'suLinked', 'suWhy', 'suLate']) $(id).onchange = setupInfo;
  $('setup').onchange = () => { setupInfo(); M._sim_setup(+$('setup').value); send(); draw(); };
  $('battery').onchange = () => { const c = +$('battery').value; M._sim_set_battery(c === 2 ? 100 : 87, c, 0, 0); draw(); };
  $('radio').onchange = () => { M._sim_set_radio(+$('radio').value); draw(); };
  $('updAvail').onchange = () => { const [p] = str($('updAvail').checked ? '0.2.0' : ''); M._sim_set_update(p); M._free(p); draw(); };
  $('months').onchange = () => { M._sim_set_months(+$('months').value); draw(); };
  $('citySearch').oninput = () => { listCities(); if ($('city').value !== '') { setCity(); draw(); } };
  $('city').onchange = () => { setCity(); now(); draw(); };
  $('open').onclick = () => $('file').click();
  $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) f.text().then(loadLayout); };

  listCities();
  setCity();
  now();
  M._sim_set_language(1);
  await loadUrl(LAYOUTS[0][0]);
})();
