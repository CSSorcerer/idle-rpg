/**
 * Uygulama ikonu üreteci (prosedürel, TD-16 — dış çizim dosyası yok).
 * Tek SVG kaynağından üretir:
 *   - public/favicon.svg (tarayıcı sekmesi / ana ekrana ekle)
 *   - android/app/src/main/res/mipmap-* / ic_launcher(.png|_round.png|_foreground.png)
 * Kullanım: node tools/app-icon.cjs [önizleme.png]   (Playwright + Chromium gerekir)
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
/** Uyarlanabilir ikon arka plan rengi (values/ic_launcher_background.xml ile aynı). */
const BG = '#170c16';

const DEFS = `
<defs>
  <radialGradient id="bg" cx="50%" cy="40%" r="72%">
    <stop offset="0" stop-color="#3d1828"/><stop offset="0.55" stop-color="${BG}"/><stop offset="1" stop-color="#060408"/>
  </radialGradient>
  <radialGradient id="moon" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="#ff6a2a" stop-opacity="0.95"/><stop offset="0.42" stop-color="#b3221c" stop-opacity="0.7"/>
    <stop offset="1" stop-color="#5a0a10" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="blade" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#f6f8fb"/><stop offset="0.5" stop-color="#b3bcc7"/>
    <stop offset="0.5" stop-color="#6b7480"/><stop offset="1" stop-color="#363c44"/>
  </linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#ffeaa8"/><stop offset="0.5" stop-color="#d39a2c"/><stop offset="1" stop-color="#6a440e"/>
  </linearGradient>
  <linearGradient id="grip" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#6e4428"/><stop offset="1" stop-color="#2a170b"/>
  </linearGradient>
  <filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter>
</defs>`;

const BLADE = 'M54 22 L59.5 30.5 V64 H48.5 V30.5 Z';
const GUARD = 'M35.5 65.5 C40 62.5 46 63.5 54 63.5 C62 63.5 68 62.5 72.5 65.5 L70.5 70 C64.5 68.5 60 69 54 69 C48 69 43.5 68.5 37.5 70 Z';
const SWORD_SIL = `
  <path d="${BLADE}" fill="url(#blade)"/>
  <rect x="51" y="68" width="6" height="12.5" rx="1" fill="url(#grip)"/>
  <path d="${GUARD}" fill="url(#gold)"/>
  <circle cx="54" cy="83.4" r="4.2" fill="url(#gold)"/>`;

/** Ön plan (108×108, güvenli bölge merkezde ~66 çap). */
const FOREGROUND = `
  <circle cx="54" cy="47" r="31" fill="url(#moon)"/>
  <path d="${BLADE}" fill="#ff7a32" filter="url(#blur)" opacity="0.9"/>
  <g stroke="#0a080c" stroke-width="2.4" stroke-linejoin="round">${SWORD_SIL}</g>
  ${SWORD_SIL}
  <path d="M54 30 V62" stroke="#2c3138" stroke-width="1.1"/>
  <path d="M49.6 31.5 V63" stroke="#fff" stroke-width="0.7" opacity="0.6"/>
  <path d="M51 71 l6 2 M51 74 l6 2 M51 77 l6 2" stroke="#1a0e06" stroke-width="0.9"/>
  <path d="M37.5 65.6 C44 64.4 48 64.6 52 64.8" stroke="#fff3c8" stroke-width="0.7" fill="none" opacity="0.6"/>
  <circle cx="54" cy="66.3" r="3.1" fill="#1a1418"/><circle cx="54" cy="66.3" r="2.4" fill="#e0342b"/>
  <circle cx="53.2" cy="65.5" r="0.8" fill="#fff" opacity="0.75"/>
  <circle cx="54" cy="83.4" r="1.6" fill="#e0342b"/>
  <g fill="#ffb05a">
    <circle cx="40" cy="38" r="0.9" opacity="0.8"/><circle cx="68.5" cy="33" r="0.7" opacity="0.7"/>
    <circle cx="65" cy="52" r="1.1" opacity="0.85"/><circle cx="43" cy="55" r="0.7" opacity="0.6"/>
    <circle cx="71" cy="44" r="0.6" opacity="0.6"/><circle cx="37" cy="47" r="0.6" opacity="0.5"/>
  </g>`;

const svg = (body, size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 108 108">${DEFS}${body}</svg>`;

/** Tam ikon: arka plan + ön plan (eski/yuvarlak başlatıcı ikonu ve favicon için ön plan biraz büyütülür). */
const full = (shape) => {
  const clip = shape === 'round' ? '<clipPath id="c"><circle cx="54" cy="54" r="54"/></clipPath>' : '<clipPath id="c"><rect width="108" height="108" rx="20"/></clipPath>';
  return `<defs>${clip}</defs><g clip-path="url(#c)"><rect width="108" height="108" fill="url(#bg)"/>
    <g transform="translate(54 54) scale(1.22) translate(-54 -54)">${FOREGROUND}</g></g>`;
};

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

(async () => {
  fs.writeFileSync(path.join(ROOT, 'public/favicon.svg'), svg(full('square'), 108) + '\n');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const render = async (markup, size, file) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg(markup, size)}</body></html>`);
    await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  };
  for (const [d, k] of Object.entries(DENSITIES)) {
    const dir = path.join(ROOT, `android/app/src/main/res/mipmap-${d}`);
    await render(full('square'), 48 * k, path.join(dir, 'ic_launcher.png'));
    await render(full('round'), 48 * k, path.join(dir, 'ic_launcher_round.png'));
    await render(FOREGROUND, 108 * k, path.join(dir, 'ic_launcher_foreground.png'));
  }
  if (process.argv[2]) await render(full('square'), 512, path.resolve(process.argv[2]));
  await browser.close();
  console.log('app icon OK');
})();
