// Drawings of what the panel's 400x300 e-paper shows at each step.
// Copied from docs/reference/NOTE4-Setup-Preview.html (same shapes, 1-bit).

import { QR, QRAP, QRPAGE } from './qr.js';

const INK = '#1A1B1D', PAP = '#DEDDD4';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function tx(x, y, s, sz, o = {}) {
  const ar = /[؀-ۿ]/.test(s);
  const f = ar ? 'IBM Plex Sans Arabic, sans-serif' : (o.cond ? 'Barlow Condensed, Arial Narrow, sans-serif' : 'Atkinson Hyperlegible, Arial, sans-serif');
  const v = o.a || 'middle';
  const a = v === 'left' ? (ar ? 'end' : 'start') : v === 'right' ? (ar ? 'start' : 'end') : 'middle';
  return `<text x="${x}" y="${y}" font-family="${f}" font-size="${sz}" font-weight="${o.w || 700}" text-anchor="${a}" direction="${ar ? 'rtl' : 'ltr'}" fill="${o.fill || INK}">${esc(s)}</text>`;
}
const svg = (b) => `<svg viewBox="0 0 400 300" role="img" aria-label="NOTE4"><rect width="400" height="300" fill="${PAP}"/>${b}</svg>`;
const qrSvg = (M, x0, y0, size) => { const n = M.length, sz = size / n; return M.map((row, r) => [...row].map((v, c) => v === '1' ? `<rect x="${(x0 + c * sz).toFixed(2)}" y="${(y0 + r * sz).toFixed(2)}" width="${(sz + 0.1).toFixed(2)}" height="${(sz + 0.1).toFixed(2)}" fill="${INK}"/>` : '').join('')).join(''); };
const wifiIcon = (cx, cy) => `<g fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round">${[14, 30, 46].map((r) => `<path d="M${cx - r * 0.8} ${cy - r * 0.45}a${r} ${r} 0 0 1 ${r * 1.6} 0"/>`).join('')}</g><circle cx="${cx}" cy="${cy + 4}" r="5" fill="${INK}"/>`;

function confetti(g) {
  const P0 = [[22, 44, 'r', 20], [52, 22, 'c', 0], [86, 48, 's', -25], [128, 18, 'r', 40], [300, 22, 'r', -30], [338, 46, 'c', 0], [372, 24, 's', 20], [24, 120, 'c', 0], [376, 112, 'r', 15], [16, 200, 's', 30], [384, 196, 'c', 0], [30, 276, 'r', -20], [370, 280, 'r', 35], [60, 244, 'c', 0], [342, 246, 's', -15]];
  const P = g ? P0.filter(([x, y]) => !(x > 300 && y > 230)) : P0;
  let s = `<g fill="none" stroke="${INK}" stroke-width="1.6"><path d="M0 4Q100 30 200 6Q300 30 400 4"/></g>`;
  const by = (x) => { const a = x <= 200, t = a ? x / 200 : (x - 200) / 200, y0 = a ? 4 : 6, y1 = a ? 6 : 4; return (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * 30 + t * t * y1; };
  for (let i = 0; i < 9; i++) { const x = 12 + i * 46, f = (v) => v.toFixed(1); s += `<path d="M${x} ${f(by(x))}L${x + 18} ${f(by(x + 18))}L${x + 9} ${f(by(x + 9) + 16)}z" fill="${i % 2 ? INK : 'url(#gd)'}" stroke="${INK}" stroke-width="1"/>`; }
  for (const [x, y, k, r] of P) {
    if (k === 'r') s += `<rect x="${x - 5}" y="${y - 2.5}" width="10" height="5" fill="${INK}" transform="rotate(${r} ${x} ${y})"/>`;
    else if (k === 'c') s += `<circle cx="${x}" cy="${y}" r="3.5" fill="url(#gd)" stroke="${INK}" stroke-width="1.2"/>`;
    else s += `<path d="M${x - 7} ${y}q3.5-6 7 0t7 0" fill="none" stroke="${INK}" stroke-width="2" transform="rotate(${r} ${x} ${y})"/>`;
  }
  for (const [x, y] of [[74, 92], [326, 88], [96, 150]]) s += `<path d="M${x} ${y - 7}l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="${INK}"/>`;
  return `<defs><pattern id="gd" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="${PAP}"/><rect width="1.5" height="1.5" fill="${INK}"/><rect x="1.5" y="1.5" width="1.5" height="1.5" fill="${INK}"/></pattern></defs>` + s;
}

// S: page state. t: page language text. pt: panel language text.
export function panelView(S, t, pt) {
  const sbar = (title) => { const r = S.pl === 'ar'; return tx(r ? 390 : 10, 22, title, 19, { a: r ? 'right' : 'left', cond: 1 }) + `<rect x="0" y="30" width="400" height="2" fill="${INK}"/>`; };
  const factory = () => svg(`<rect x="40" y="70" width="320" height="160" rx="12" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="6 6"/>` + tx(200, 140, t('p_fact'), 26) + tx(200, 176, t('p_fact2'), 15, { w: 400 }));
  const welcome = () => svg(confetti() + tx(200, 112, 'NOTE4 Home', 54, { cond: 1 }) + tx(200, 160, 'مرحباً', 28) + tx(200, 192, 'Welcome', 20, { w: 400 }) + tx(200, 246, 'أكمل الإعداد على الكمبيوتر', 16) + tx(200, 268, 'Continue on the computer', 12.5, { w: 400 }));
  const gift = () => svg(confetti(1) + tx(200, 96, 'NOTE4 Home', 48, { cond: 1 }) + tx(200, 136, 'مرحباً', 26) + tx(200, 162, 'Welcome', 17, { w: 400 }) + tx(200, 208, 'أكمل الإعدادات من الهاتف', 21) + tx(200, 230, 'Finish setup on your phone', 13.5, { w: 400 }) + tx(330, 270, 'اضغط هنا لعرض الرمز', 14, { a: 'right' }) + tx(330, 288, 'Press to show the code', 11.5, { a: 'right', w: 400 }) + `<g fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"><path d="M338 270Q372 270 386 292"/><path d="M386 292l-1-13M386 292l-12-5"/></g>`);
  const online = () => svg(sbar('NOTE4 Home') + wifiIcon(200, 140) + tx(200, 196, pt('p_wifi1'), 30) + tx(200, 232, 'Home-WiFi', 18, { w: 400 }) + tx(200, 262, 'note4.local', 16, { w: 400 }));
  const ap = () => {
    let b = tx(390, 22, 'NOTE4 Home', 19, { a: 'right', cond: 1 }) + `<rect x="0" y="30" width="400" height="2" fill="${INK}"/><rect x="14" y="44" width="190" height="190" fill="#F2F1EC"/>` + qrSvg(QRAP, 22, 52, 174);
    b += tx(386, 76, 'كمّل بجوالك', 23, { a: 'right' }) + tx(386, 98, 'Continue on your phone', 13.5, { a: 'right', w: 400 });
    b += tx(386, 140, 'امسح الرمز بالكاميرا', 15, { a: 'right' }) + tx(386, 158, 'Scan with the camera', 12, { a: 'right', w: 400 });
    b += tx(386, 196, 'أكمل في صفحة الجوال', 15, { a: 'right' }) + tx(386, 214, 'Follow the page', 12, { a: 'right', w: 400 });
    b += tx(109, 262, 'NOTE4-Setup-3F2A', 13, { w: 400 }) + tx(109, 284, 'note4-3f2a', 13, { w: 400 });
    return svg(b);
  };

  // The phone has joined: a second code opens the setup page if it didn't open by itself.
  const joined = () => {
    let b = tx(390, 22, 'NOTE4 Home', 19, { a: 'right', cond: 1 }) + `<rect x="0" y="30" width="400" height="2" fill="${INK}"/><rect x="14" y="44" width="190" height="190" fill="#F2F1EC"/>` + qrSvg(QRPAGE, 22, 52, 174);
    b += tx(386, 76, 'تم اتصال الجوال', 23, { a: 'right' }) + tx(386, 100, 'Phone connected', 13.5, { a: 'right', w: 400 });
    b += tx(386, 140, 'أكمل في الجوال', 15, { a: 'right' }) + tx(386, 160, 'Continue on the phone', 12, { a: 'right', w: 400 });
    b += tx(386, 204, 'لم تُفتح الصفحة؟', 15, { a: 'right' }) + tx(386, 224, 'Page didn\u2019t open?', 12, { a: 'right', w: 400 });
    b += tx(386, 248, 'امسح هذا الرمز', 15, { a: 'right' }) + tx(386, 268, 'Scan this code', 12, { a: 'right', w: 400 });
    b += tx(109, 262, '192.168.4.1', 13, { w: 400 });
    return svg(b);
  };

  if (S.inst.st === 'help' || S.rs.st === 'help') return { svg: factory(), cap: ['c_hole', 'c_holed'] };
  // Only Practice mode pretends to know what the panel shows after install.
  const after = S.practice && S.mode === 'install' && (S.inst.st === 'done' || !['start', 'connect', 'backup', 'install'].includes(S.step));
  if (!after) return { svg: factory(), cap: S.inst.st === 'done' || ['write', 'erase', 'check', 'restart'].includes(S.inst.st) ? ['c_keep', 'c_keepd'] : ['c_factory', 'c_factoryd'] };

  const st = S.step;
  // Phone first: after Install the panel waits on the phone welcome screen.
  if (st === 'install') return { svg: gift(), cap: ['c_gift', 'c_giftd'] };
  if (st === 'handoff') return S.ho === 'qr' ? { svg: ap(), cap: ['c_ap', 'c_apd'] } : S.ho === 'joined' ? { svg: joined(), cap: ['c_joined', 'c_joinedd'] } : { svg: gift(), cap: ['c_gift', 'c_giftd'] };
  if (st === 'wifi') return S.wf === 2 ? { svg: online(), cap: ['c_wifi', 'c_wifid'] } : S.via === 'phone' ? { svg: joined(), cap: ['c_joined', 'c_joinedd'] } : { svg: welcome(), cap: ['c_hello', 'c_hellod'] };
  if (st === 'have') return { svg: online(), cap: ['c_wifi', 'c_wifid'] };
  if (st === 'hue') {
    let b = sbar('Philips Hue');
    b += `<rect x="152" y="66" width="96" height="96" rx="22" fill="none" stroke="${INK}" stroke-width="3"/>`;
    const done = S.hue === 3;
    b += `<circle cx="200" cy="114" r="24" fill="${done ? INK : 'none'}" stroke="${INK}" stroke-width="3"/>`;
    if (done) b += `<path d="M188 114l8 8 16-18" fill="none" stroke="${PAP}" stroke-width="5" stroke-linecap="round"/>`;
    else b += `<g fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"><path d="M200 38v20"/><path d="M191 50l9 9 9-9"/></g><g fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"><path d="M138 94a34 34 0 0 0 0 40"/><path d="M126 84a50 50 0 0 0 0 60"/><path d="M262 94a34 34 0 0 1 0 40"/><path d="M274 84a50 50 0 0 1 0 60"/></g>`;
    b += tx(200, 182, 'Hue Bridge', 14, { w: 400 });
    if (done) b += tx(200, 218, pt('p_hue2'), 28) + tx(200, 250, pt('p_hue3'), 17, { w: 400 });
    else b += tx(200, 218, pt('p_hue1'), 26) + (S.hue === 2 ? tx(200, 276, String(S.cd), 42, { cond: 1 }) : '');
    return { svg: svg(b), cap: ['c_hue', 'c_hued'] };
  }
  if (st === 'sens') {
    let b = sbar('Sensibo');
    const on = S.se === 2, d = on ? '' : 'stroke-dasharray="8 6"';
    b += `<rect x="130" y="48" width="140" height="44" rx="14" fill="none" stroke="${INK}" stroke-width="3" ${d}/><path d="M142 80h116" stroke="${INK}" stroke-width="3" stroke-linecap="round" ${d}/>`;
    const fl = (x, y, s) => `<path d="M${x} ${y - 7 * s}v${14 * s}M${x - 6 * s} ${y - 3.5 * s}l${12 * s} ${7 * s}M${x - 6 * s} ${y + 3.5 * s}l${12 * s} ${-7 * s}" fill="none" stroke="${INK}" stroke-width="${2.6 * s > 2 ? 2.6 : 2}" stroke-linecap="round"/>`;
    if (on) b += [[166, 108, 1.3], [200, 118, 1.3], [234, 108, 1.3], [182, 140, 1.3], [218, 146, 1.3], [148, 134, 0.8], [252, 134, 0.8], [200, 160, 0.8]].map(([x, y, s]) => fl(x, y, s)).join('');
    b += on ? tx(200, 202, pt('p_se1'), 28) + tx(200, 232, pt('p_se2'), 17, { w: 400 }) + tx(200, 274, '24°', 34, { cond: 1 }) : tx(200, 170, pt('p_se3'), 24, { w: 400 });
    return { svg: svg(b), cap: ['c_sens', 'c_sensd'] };
  }
  if (st === 'place') {
    const c = S.cityList[S.city] || S.cityList[0], ar = S.pl === 'ar';
    let b = sbar(pt('p_pl1'));
    // As the panel draws it (setup.c, location): the city, the other name, its local time.
    b += tx(200, 112, ar ? c[1] : c[0], 40) + tx(200, 150, ar ? c[0] : c[1], 18, { w: 400 }) + `<rect x="120" y="176" width="160" height="2" fill="${INK}"/>`;
    b += tx(200, 246, '4:47', 52, { cond: 1, w: 600 }) + tx(200, 280, pt('p_pl2'), 15, { w: 400 });
    return { svg: svg(b), cap: ['c_place', 'c_placed'] };
  }
  if (st === 'days') {
    // The sleep screen on a birthday: the welcome screen's frame and the greeting.
    const name = (S.bds.find((x) => x.name.trim()) || { name: '' }).name.trim(), ar = S.pl === 'ar';
    let b = confetti() + tx(200, name ? 192 : 206, pt('p_dy1'), 30) + (name ? tx(200, 230, ar ? `يا ${name}` : name, 22) : '');
    b += `<rect x="0" y="252" width="400" height="2" fill="${INK}"/>` + tx(12, 288, '4:47', 34, { a: 'left', cond: 1 });
    return { svg: svg(b), cap: ['c_days', 'c_daysd'] };
  }
  // On the phone, the Language step is when the page may not have opened by itself.
  if (st === 'lang' && S.via === 'phone') return { svg: joined(), cap: ['c_joined', 'c_joinedd'] };
  if (st === 'lang') {
    let b = sbar(pt('p_la1'));
    const box = (y, lab, sub, on) => `<rect x="40" y="${y}" width="320" height="86" rx="12" fill="${on ? INK : 'none'}" stroke="${INK}" stroke-width="${on ? 3 : 2}"/>` + tx(200, y + 44, lab, 30, { fill: on ? PAP : INK }) + tx(200, y + 72, sub, 14, { w: 400, fill: on ? PAP : INK });
    b += box(52, 'العربية', 'مرحباً', S.pl === 'ar') + box(160, 'English', 'Welcome', S.pl === 'en');
    return { svg: svg(b), cap: ['c_lang', 'c_langd'] };
  }
  if (st === 'phone') {
    let b = sbar('NOTE4 Home');
    b += `<rect x="18" y="44" width="186" height="186" fill="#F2F1EC"/>` + qrSvg(QR, 26, 52, 170);
    const x = S.pl === 'ar' ? 384 : 222, a = S.pl === 'ar' ? 'right' : 'left';
    b += tx(x, 82, pt('p_ph1'), S.pl === 'ar' ? 17 : 16, { a }) + tx(x, 130, '4821-7730', 30, { a, cond: 1 }) + tx(x, 162, 'note4.local', 15, { a, w: 400 });
    b += tx(111, 262, 'NFC', 14, { w: 400 });
    return { svg: svg(b), cap: ['c_phone', 'c_phoned'] };
  }
  // done, later
  return { svg: online(), cap: ['c_wifi', 'c_wifid'] };
}
