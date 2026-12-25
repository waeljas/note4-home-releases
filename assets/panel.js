// Drawings of what the panel's 400x300 e-paper shows at each step.
// Copied from docs/reference/NOTE4-Setup-Preview.html (same shapes, 1-bit).

import { QR, QRAP } from './qr.js';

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
// S: page state. t: page language text.
export function panelView(S, t) {
  const factory = () => svg(`<rect x="40" y="70" width="320" height="160" rx="12" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="6 6"/>` + tx(200, 140, t('p_fact'), 26) + tx(200, 176, t('p_fact2'), 15, { w: 400 }));
  const top = (hint) => tx(390, 22, 'NOTE4 Home', 19, { a: 'right', cond: 1 }) + tx(10, 22, hint, 13, { a: 'left' }) + `<rect x="0" y="30" width="400" height="2" fill="${INK}"/>`;
  // The first code: the phone joins the panel's network and chooses the home Wi-Fi.
  const code = () => {
    let b = top('زر أسفل: إيقاف') + `<rect x="14" y="46" width="184" height="184" fill="#F2F1EC"/>` + qrSvg(QRAP, 22, 54, 168);
    b += tx(386, 82, 'ابدأ بجوالك', 24, { a: 'right' }) + tx(386, 105, 'Start with your phone', 13, { a: 'right', w: 400 });
    b += tx(386, 146, 'امسح الرمز بالكاميرا', 17, { a: 'right' }) + tx(386, 165, 'Scan with the camera', 13, { a: 'right', w: 400 });
    b += tx(386, 254, 'أو اختر هذه الشبكة:', 13, { a: 'right' }) + tx(386, 270, 'Or choose this network:', 13, { a: 'right', w: 400 });
    return svg(b + tx(106, 258, 'NOTE4-Setup-3F2A', 14) + tx(106, 282, 'k7mq2xw9ra', 14));
  };
  // The second code: opens the phone app, already linked.
  const app = () => {
    let b = tx(390, 22, 'اتصلت اللوحة', 19, { a: 'right' }) + tx(10, 22, 'زر الاختيار: تم', 13, { a: 'left' }) + `<rect x="0" y="30" width="400" height="2" fill="${INK}"/><rect x="14" y="46" width="184" height="184" fill="#F2F1EC"/>` + qrSvg(QR, 22, 54, 168);
    b += tx(386, 84, 'افتح التطبيق', 26, { a: 'right' }) + tx(386, 114, 'امسح الرمز بالكاميرا', 16, { a: 'right', w: 400 });
    b += tx(386, 160, 'جوالك على:', 15, { a: 'right', w: 400 }) + tx(386, 186, 'Home-WiFi', 19, { a: 'right' }) + `<rect x="14" y="246" width="372" height="1" fill="${INK}"/>`;
    b += tx(386, 270, 'من الكمبيوتر:', 13, { a: 'right', w: 400 }) + tx(386, 290, '192.168.1.42', 16, { a: 'right' }) + tx(14, 270, 'الرمز', 13, { a: 'left', w: 400 }) + tx(14, 292, '4821-7730', 22, { a: 'left', cond: 1 });
    return svg(b);
  };

  if (S.inst.st === 'help' || S.rs.st === 'help') return { svg: factory(), cap: ['c_hole', 'c_holed'] };
  // Only Practice mode pretends to know what the panel shows after install.
  const after = S.practice && S.mode === 'install' && S.inst.kind !== 'update' && (S.inst.st === 'done' || S.step === 'phone');
  if (!after) return { svg: factory(), cap: S.inst.st === 'done' || ['write', 'erase', 'check', 'restart'].includes(S.inst.st) ? ['c_keep', 'c_keepd'] : ['c_factory', 'c_factoryd'] };

  return S.step === 'phone' && S.ho === 'app' ? { svg: app(), cap: ['c_app', 'c_appd'] } : { svg: code(), cap: ['c_code', 'c_coded'] };
}
