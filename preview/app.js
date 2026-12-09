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
    ...['light', 'all_lights', 'scene', 'ac_switch', 'ac_controls', 'room_climate', 'clock', 'weather', 'prayer', 'agenda', 'picture', 'note']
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
  function now() {
    const d = new Date(), two = n => String(n).padStart(2, '0');
    $('date').value = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    $('time').value = `${two(d.getHours())}:${two(d.getMinutes())}`;
  }
  function draw() {
    setTime();
    const p = M._sim_draw(), px = M.HEAPU8.subarray(p, p + W * H), d = img.data;
    for (let i = 0; i < W * H; i++) { const c = LUT[px[i]]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    const n = M._sim_page_count();
    $('pageInfo').textContent = n ? `الصفحة ${M._sim_page() + 1} من ${n} · Page ${M._sim_page() + 1} of ${n}` : '';
    if (typeof showCompare === 'function' && cmpRows) showCompare();
  }
  const press = b => { M._sim_press(b); draw(); };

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
    if ($('cmp').checked) { $('date').value = '2026-12-09'; $('time').value = '16:47'; $('wx').value = '0'; M._sim_set_weather(0); }
    draw();
  };

  if (!M._sim_init()) { $('err').textContent = 'Out of memory'; return; }
  $('bUp').onclick = () => press(0);
  $('bDown').onclick = () => press(1);
  $('bFront').onclick = () => press(2);
  document.addEventListener('keydown', e => {
    if (e.target.closest('input,select')) return;
    if (e.key === 'ArrowUp') { press(0); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { press(1); e.preventDefault(); }
    else if (e.key === 'Enter' || e.key === ' ') { press(2); e.preventDefault(); }
  });
  const lang = a => { $('lAr').setAttribute('aria-pressed', a); $('lEn').setAttribute('aria-pressed', !a); M._sim_set_language(a ? 1 : 0); draw(); };
  $('lAr').onclick = () => lang(true);
  $('lEn').onclick = () => lang(false);
  $('date').onchange = $('time').onchange = draw;
  $('now').onclick = () => { now(); draw(); };
  $('wx').onchange = () => { M._sim_set_weather(+$('wx').value); draw(); };
  $('lay').onchange = () => loadUrl($('lay').value);
  $('open').onclick = () => $('file').click();
  $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) f.text().then(loadLayout); };

  now();
  M._sim_set_language(1);
  await loadUrl(LAYOUTS[0][0]);
})();
