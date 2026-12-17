// Denge simülasyonu çalıştırıcısı (Görev 21): TS modülünü Vite'ın modül çalıştırıcısıyla yükler.
//   node tools/balance.mjs [--seed 7] [--hours 72] [--out <dizin>]   (veya: npm run balance -- ...)
import { runnerImport } from 'vite';

process.stdout.on('error', (e) => {
  if (e.code !== 'EPIPE') throw e;
});

const { module } = await runnerImport('./tools/balance/report.ts', { configFile: false, logLevel: 'error' });
await module.main(process.argv.slice(2));
