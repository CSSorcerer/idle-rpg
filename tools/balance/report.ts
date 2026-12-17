/** Denge simülasyonu raporu (md + CSV). `node tools/balance.mjs [--seed N] [--hours H] [--out dizin]`. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BALANCE_PROFILES, BALANCE_SIM } from './profiles';
import { simulateProfile, type BalanceResult, type HourRow } from './sim';

const COLS: (keyof HourRow)[] = ['hour', 'stage', 'maxStage', 'zone', 'level', 'cp', 'gold', 'goldEarned', 'goldSpent', 'diamonds', 'diamondsEarned', 'stones', 'items', 'activeMin', 'deaths', 'bossFails'];

export function toCsv(results: readonly BalanceResult[]): string {
  const lines = ['profile,' + COLS.join(',')];
  for (const r of results) for (const row of r.rows) lines.push(r.profile + ',' + COLS.map((c) => row[c]).join(','));
  return lines.join('\n') + '\n';
}

const h = (x: number | null): string => (x === null ? '—' : `${x.toFixed(1)} sa`);
const k = (x: number): string => (x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1e4 ? `${(x / 1e3).toFixed(0)}K` : String(x));

/** Özet tablo (profil başına tek satır) + saat dilimleri + duvarlar. */
export function toMarkdown(results: readonly BalanceResult[], every = 6): string {
  const out: string[] = [];
  out.push('| Profil | Bölge 2 (aktif dk) | Zindan (aktif dk) | Boss 10 | Boss 20 | Boss 30 | Kül Tacı 40 | 24 sa aşama/Sv | 48 sa | 72 sa | CP 72 sa | Çevrimdışı/aktif altın · XP | Elmas kazanılan/harcanan (sandık) |');
  out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of results) {
    const at = (hr: number) => r.rows.find((x) => x.hour === hr) ?? r.final;
    const s = (hr: number) => `${at(hr).maxStage} / ${at(hr).level}`;
    out.push(
      `| ${r.profile} | ${h(r.firsts.zone2)} (${r.firstsMin.zone2 ?? '—'}) | ${h(r.firsts.dungeon)} (${r.firstsMin.dungeon ?? '—'}) | ${h(r.firsts.boss10)} | ${h(r.firsts.boss20)} | ${h(r.firsts.boss30)} | ${h(r.firsts.arena40)} | ${s(24)} | ${s(48)} | ${s(72)} | ${k(r.final.cp)} | ${r.rates.goldShare} · ${r.rates.xpShare} | ${r.diamonds.earned}/${r.diamonds.spent} (${r.diamonds.chests}) |`,
    );
  }
  for (const r of results) {
    out.push('', `**${r.profile}** (seed ${r.seed}) — saatlik (her ${every} sa):`, '');
    out.push('| sa | aşama (en yüksek) | bölge | Sv | CP | altın | kazanılan/harcanan | elmas | taş | aktif dk | ölüm | boss başarısız |');
    out.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const x of r.rows) {
      if (x.hour % every !== 0) continue;
      out.push(`| ${x.hour} | ${x.stage} (${x.maxStage}) | ${x.zone} | ${x.level} | ${k(x.cp)} | ${k(x.gold)} | ${k(x.goldEarned)}/${k(x.goldSpent)} | ${x.diamonds} | ${x.stones} | ${x.activeMin} | ${x.deaths} | ${x.bossFails} |`);
    }
    const walls = r.walls.map((w) => `${w.stage} (${w.startHour.toFixed(1)} sa'dan, ${w.activeMin} aktif dk${w.broken ? '' : ', sürüyor'})`);
    out.push('', `Duvarlar (> ${BALANCE_SIM.wallMin} aktif dk): ${walls.length ? walls.join('; ') : 'yok'}`);
    out.push(`Elmas kaynakları: ${Object.entries(r.diamonds.bySource).map(([a, b]) => `${a} ${b}`).join(', ') || '—'}`);
  }
  return out.join('\n') + '\n';
}

export function runAll(seed: number, hours: number): BalanceResult[] {
  return BALANCE_PROFILES.map((p) => simulateProfile(p, seed, hours));
}

export async function main(argv: readonly string[]): Promise<void> {
  const arg = (name: string, def: string): string => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] ? argv[i + 1]! : def;
  };
  const seed = Number(arg('--seed', '7'));
  const hours = Number(arg('--hours', String(BALANCE_SIM.hours)));
  const outDir = arg('--out', '');
  const t0 = Date.now();
  const results = runAll(seed, hours);
  const md = toMarkdown(results);
  process.stdout.write(md);
  process.stdout.write(`\n(${((Date.now() - t0) / 1000).toFixed(1)} sn)\n`);
  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, 'balance.md'), md);
    writeFileSync(join(outDir, 'balance.csv'), toCsv(results));
  }
}
