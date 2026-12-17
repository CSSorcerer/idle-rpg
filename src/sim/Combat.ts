/**
 * Savaş simülasyonu (Görev 4): otomatik saldırı zamanlayıcıları, dalga/aşama ilerleyişi, boss süresi.
 * Saf TS, Three.js yok, deterministik (seed). Sabit adım (varsayılan 100 ms = 10 Hz, TD-03).
 *
 * Zamanlayıcılar tamsayı ms; her tick `stepMs` düşer. `fastForward` olay olmayan tick'leri toplu
 * atlar — sonuç `runTicks` ile birebir aynıdır (testli). Olaylar `emit` ile dışarı verilir.
 *
 * Ganimet (Görev 6): düşman ölümünde altın + şansa bağlı eşya, aşama temizliğinde ödül; eşyalar
 * `inventory.receive` ile (otomatik kuşanma). Ganimet RNG'si (`Loot`) savaş RNG'sinden ayrıdır.
 * Kahraman statları = seviye + kuşanılmış ekipman (`refreshHero`).
 */
import { mulberry32, hashSeed, type Rng } from '../core/rng';
import { BOSS_RULES, ENEMY_UNITS, HERO_BASE, STAGE_BOSS, STAGE_ROSTER, WAVE_RULES, type CombatStats } from '../data/combat';
import type { EnemyId } from '../data/enemies';
import { rollDamage, type DamageRoll } from './damage';
import { HERO_UID, type FailReason, type SimEmit, type Side } from './events';
import { Inventory } from './inventory';
import type { Item } from './items';
import { killGold, Loot } from './loot';
import { combatPower } from './power';
import { attackIntervalMs, enemyStats, heroStats } from './stats';
import { roundAmount } from './num';
import { addXp, killXp, xpToNext, type LevelState } from './progression';

export interface SimUnit {
  uid: number;
  side: Side;
  enemyId: EnemyId | null;
  slot: number;
  boss: boolean;
  /** Hasar formülündeki seviye (kahraman: seviye, düşman: aşama). */
  level: number;
  stats: CombatStats;
  maxHp: number;
  hp: number;
  alive: boolean;
  intervalMs: number;
  windupMs: number;
  /** Sıradaki saldırı başlangıcına kalan süre (≤0 → hazır). */
  timerMs: number;
  /** Bekleyen vuruşa kalan süre; -1 = yok. */
  pendingMs: number;
  pendingTarget: number;
}

export type Phase = 'fight' | 'wait';
type WaitAction = 'nextWave' | 'restart';

export interface CombatOptions {
  seed: number;
  stepMs?: number;
  heroLevel?: number;
  /** Mevcut seviyedeki XP birikimi (kayıt). */
  heroXp?: number;
  startStage?: number;
  emit?: SimEmit;
  /** Dışarıdan envanter (kayıt yükleme / UI). Verilmezse yeni (otomatik kuşanma açık). */
  inventory?: Inventory;
  /** false → ganimet/altın üretilmez (test). */
  loot?: boolean;
  /** false → öldürme XP'si verilmez (sabit seviyeli test/karşılaştırma). */
  xp?: boolean;
}

export interface CombatCounters {
  kills: number;
  wavesCleared: number;
  stagesCleared: number;
  heroDeaths: number;
  bossFails: number;
  damageDealt: number;
  damageTaken: number;
  crits: number;
  hits: number;
  /** Ganimetten kazanılan altın / düşen eşya sayısı. */
  gold: number;
  items: number;
  /** Kazanılan XP / atlanan seviye (Görev 9). */
  xp: number;
  levelUps: number;
}

const noopEmit: SimEmit = () => {};

function makeUnit(): SimUnit {
  return {
    uid: -1,
    side: 'enemy',
    enemyId: null,
    slot: 0,
    boss: false,
    level: 1,
    stats: HERO_BASE.stats,
    maxHp: 1,
    hp: 0,
    alive: false,
    intervalMs: 1000,
    windupMs: 0,
    timerMs: 0,
    pendingMs: -1,
    pendingTarget: -1,
  };
}

export class Combat {
  readonly stepMs: number;
  readonly seed: number;
  readonly hero: SimUnit;
  /** Sabit kapasiteli düşman yuvaları (WAVE_RULES.maxEnemies); `enemyCount` kadarı bu dalgada kullanılıyor. */
  readonly enemies: SimUnit[];
  enemyCount = 0;

  stage: number;
  /** 1 tabanlı dalga numarası. */
  wave = 0;
  phase: Phase = 'wait';
  /** Boss başarısız olunca önceki aşamada kalınır; `challengeBoss()` ile ilerlemeye döner. */
  farming = false;
  bossTimerMs = 0;
  ticks = 0;
  timeMs = 0;
  readonly counters: CombatCounters = {
    kills: 0,
    wavesCleared: 0,
    stagesCleared: 0,
    heroDeaths: 0,
    bossFails: 0,
    damageDealt: 0,
    damageTaken: 0,
    crits: 0,
    hits: 0,
    gold: 0,
    items: 0,
    xp: 0,
    levelUps: 0,
  };
  /** Mevcut seviyedeki XP birikimi (seviye `hero.level`). */
  heroXp = 0;
  private readonly lvl: LevelState = { level: 1, xp: 0 };

  private waitMs = 0;
  private waitAction: WaitAction = 'restart';
  private nextUid = 1;
  private readonly rng: Rng;
  private readonly emit: SimEmit;
  private readonly roll: DamageRoll = { amount: 0, crit: false };
  readonly inventory: Inventory;
  readonly loot: Loot;
  readonly lootEnabled: boolean;
  readonly xpEnabled: boolean;

  constructor(opts: CombatOptions) {
    this.seed = opts.seed >>> 0;
    this.stepMs = opts.stepMs ?? 100;
    this.stage = Math.max(1, opts.startStage ?? 1);
    this.emit = opts.emit ?? noopEmit;
    this.rng = mulberry32(hashSeed(`combat|${this.seed}`));

    this.hero = makeUnit();
    this.hero.uid = HERO_UID;
    this.hero.side = 'hero';
    this.hero.alive = true;

    this.loot = new Loot(this.seed);
    this.lootEnabled = opts.loot ?? true;
    this.xpEnabled = opts.xp ?? true;
    this.inventory = opts.inventory ?? new Inventory();
    this.inventory.emit = this.emit;
    this.inventory.onGearChange = (slot, item) => {
      this.refreshHero();
      this.emit('hero:equip', { slot, item, cp: this.heroPower, maxHp: this.hero.maxHp });
    };
    this.setHeroLevel(opts.heroLevel ?? 1);
    this.heroXp = Math.max(0, opts.heroXp ?? 0);

    this.enemies = [];
    for (let i = 0; i < WAVE_RULES.maxEnemies; i++) this.enemies.push(makeUnit());

    // İlk aşama hemen başlar (bekleme 0 → ilk tick'te).
    this.waitAction = 'restart';
    this.waitMs = 0;
  }

  get isBossStage(): boolean {
    return isBossStage(this.stage);
  }

  get aliveEnemies(): number {
    let n = 0;
    for (let i = 0; i < this.enemyCount; i++) if (this.enemies[i]!.alive) n++;
    return n;
  }

  /** Sonraki seviyeye gereken XP. */
  get heroXpNext(): number {
    return xpToNext(this.hero.level);
  }

  /**
   * XP ver (öldürme / çevrimdışı). Gerekirse tek seferde birden çok seviye atlanır; statlar yenilenir
   * (HP oranı korunur), `hero:levelup` yayılır. Döner: atlanan seviye sayısı.
   */
  gainXp(amount: number): number {
    if (!(amount > 0)) return 0;
    const st = this.lvl;
    const prev = this.hero.level;
    st.level = prev;
    st.xp = this.heroXp;
    const ups = addXp(st, amount);
    this.heroXp = st.xp;
    this.counters.xp += amount;
    if (ups > 0) {
      this.counters.levelUps += ups;
      this.setHeroLevel(st.level);
      const h = this.hero;
      this.emit('hero:levelup', { level: h.level, prev, maxHp: h.maxHp, hp: h.hp, cp: this.heroPower });
    }
    this.emit('hero:xp', { gained: amount, xp: this.heroXp, need: this.heroXpNext, level: this.hero.level });
    return ups;
  }

  /** Kahraman seviyesi. Statlar seviye + ekipmandan yeniden hesaplanır. */
  setHeroLevel(level: number): void {
    this.hero.level = level;
    this.inventory.heroLevel = level;
    this.refreshHero();
  }

  /** Kahraman statlarını kaynaktan (seviye + kuşanılmış ekipman) yeniden hesapla. Canlıysa HP oranı korunur. */
  refreshHero(): void {
    const h = this.hero;
    const ratio = h.maxHp > 0 && h.hp > 0 ? h.hp / h.maxHp : 1;
    h.stats = heroStats(h.level, this.inventory.equippedList());
    h.maxHp = h.stats.hp;
    h.hp = h.alive ? Math.max(1, Math.round(h.maxHp * ratio)) : 0;
    h.intervalMs = attackIntervalMs(h.stats);
    h.windupMs = HERO_BASE.windupMs;
  }

  /** Kahramanın güncel CP'si. */
  get heroPower(): number {
    return combatPower(this.hero.stats);
  }

  /** Savaş RNG durumu (kayıt, Görev 8). */
  get rngState(): number {
    return this.rng.getState();
  }

  set rngState(v: number) {
    this.rng.setState(v);
  }

  /** Farm modundan çık: sıradaki aşama temizlenince boss'a ilerlenir. */
  challengeBoss(): void {
    this.farming = false;
  }

  /** Tek sabit adım. */
  step(): void {
    const dt = this.stepMs;
    this.ticks++;
    this.timeMs += dt;

    if (this.phase === 'wait') {
      this.waitMs -= dt;
      if (this.waitMs <= 0) this.finishWait();
      return;
    }

    if (this.isBossStage) {
      this.bossTimerMs -= dt;
      if (this.bossTimerMs <= 0) {
        this.fail('boss-timeout');
        return;
      }
    }

    // 1) Bekleyen vuruşlar (kahraman önce, sonra yuva sırasıyla).
    if (this.resolvePending(this.hero, dt)) return;
    for (let i = 0; i < this.enemyCount; i++) {
      const e = this.enemies[i]!;
      if (e.alive && this.resolvePending(e, dt)) return;
    }

    // 2) Saldırı zamanlayıcıları.
    this.tickAttack(this.hero, dt);
    for (let i = 0; i < this.enemyCount; i++) {
      const e = this.enemies[i]!;
      if (e.alive) this.tickAttack(e, dt);
    }
  }

  runTicks(n: number): void {
    for (let i = 0; i < n; i++) this.step();
  }

  /**
   * `n` tick ilerlet; olay olmayan aralıkları toplu atlar (çevrimdışı / hızlı ileri sarım).
   * Sonuç `runTicks(n)` ile aynıdır.
   */
  fastForward(n: number): void {
    let left = n;
    while (left > 0) {
      const k = Math.min(left, this.ticksToNextEvent());
      if (k > 1) this.skipQuiet(k - 1);
      this.step();
      left -= k;
    }
  }

  /** Bir sonraki olası olaya (ateşleme/çözülme) kadar tick sayısı (≥1). */
  ticksToNextEvent(): number {
    const s = this.stepMs;
    const t = (ms: number) => Math.max(1, Math.ceil(ms / s));
    if (this.phase === 'wait') return t(this.waitMs);
    let k = Number.MAX_SAFE_INTEGER;
    if (this.isBossStage) k = Math.min(k, t(this.bossTimerMs));
    const consider = (u: SimUnit) => {
      if (u.pendingMs >= 0) k = Math.min(k, t(u.pendingMs));
      k = Math.min(k, t(u.timerMs));
    };
    consider(this.hero);
    for (let i = 0; i < this.enemyCount; i++) {
      const e = this.enemies[i]!;
      if (e.alive) consider(e);
    }
    return k;
  }

  /** Olaysız `m` tick'i tek seferde uygula (yalnızca zamanlayıcı düşümü). */
  private skipQuiet(m: number): void {
    const d = m * this.stepMs;
    this.ticks += m;
    this.timeMs += d;
    if (this.phase === 'wait') {
      this.waitMs -= d;
      return;
    }
    if (this.isBossStage) this.bossTimerMs -= d;
    const dec = (u: SimUnit) => {
      if (u.pendingMs >= 0) u.pendingMs -= d;
      u.timerMs -= d;
    };
    dec(this.hero);
    for (let i = 0; i < this.enemyCount; i++) {
      const e = this.enemies[i]!;
      if (e.alive) dec(e);
    }
  }

  // ── iç akış ──────────────────────────────────────────────────────────

  private tickAttack(u: SimUnit, dt: number): void {
    u.timerMs -= dt;
    if (u.timerMs > 0 || u.pendingMs >= 0) return;
    const target = u.side === 'hero' ? this.frontEnemy() : this.hero;
    if (!target || !target.alive) return;
    u.timerMs += u.intervalMs;
    if (u.timerMs < 0) u.timerMs = 0;
    u.pendingMs = u.windupMs;
    u.pendingTarget = target.uid;
    this.emit('combat:attack', { attacker: u.uid, target: target.uid, windupMs: u.windupMs });
  }

  /** Döner: true → savaş akışı değişti (dalga bitti / başarısızlık), bu tick'te dur. */
  private resolvePending(u: SimUnit, dt: number): boolean {
    if (u.pendingMs < 0) return false;
    u.pendingMs -= dt;
    if (u.pendingMs > 0) return false;
    u.pendingMs = -1;
    let target: SimUnit | null;
    if (u.side === 'hero') {
      target = this.enemyByUid(u.pendingTarget);
      if (!target || !target.alive) target = this.frontEnemy();
    } else {
      target = this.hero.alive ? this.hero : null;
    }
    if (!target) return false;
    return this.applyHit(u, target);
  }

  private applyHit(a: SimUnit, t: SimUnit): boolean {
    const r = rollDamage(a.stats, t.stats.def, a.level, this.rng, 1, this.roll);
    t.hp = Math.max(0, t.hp - r.amount);
    this.counters.hits++;
    if (r.crit) this.counters.crits++;
    if (a.side === 'hero') this.counters.damageDealt += r.amount;
    else this.counters.damageTaken += r.amount;
    this.emit('combat:hit', { attacker: a.uid, target: t.uid, amount: r.amount, crit: r.crit, hp: t.hp });
    if (t.hp > 0) return false;

    t.alive = false;
    t.pendingMs = -1;
    this.emit('combat:death', { uid: t.uid, side: t.side });
    if (t.side === 'hero') {
      this.counters.heroDeaths++;
      this.fail('hero-death');
      return true;
    }
    this.counters.kills++;
    if (this.xpEnabled) this.gainXp(killXp(t.level, t.boss));
    if (this.lootEnabled) this.dropKillLoot(t);
    if (this.aliveEnemies === 0) {
      this.waveCleared();
      return true;
    }
    return false;
  }

  private waveCleared(): void {
    const h = this.hero;
    h.pendingMs = -1;
    this.counters.wavesCleared++;
    this.emit('wave:clear', { stage: this.stage, wave: this.wave });
    const boss = this.isBossStage;
    if (boss || this.wave >= WAVE_RULES.wavesPerStage) {
      this.counters.stagesCleared++;
      this.emit('stage:clear', { stage: this.stage, boss });
      if (this.lootEnabled) this.giveItems(HERO_UID, this.loot.onStageClear(this.stage, boss));
      if (!this.farming) this.stage++;
      this.wave = 0;
    } else {
      const before = h.hp;
      h.hp = Math.min(h.maxHp, h.hp + roundAmount(h.maxHp * WAVE_RULES.healOnWaveClear, 0));
      if (h.hp !== before) this.emit('hero:heal', { hp: h.hp, maxHp: h.maxHp });
    }
    this.enterWait('nextWave', WAVE_RULES.nextWaveDelayMs);
  }

  private fail(reason: FailReason): void {
    const failed = this.stage;
    const boss = this.isBossStage;
    if (boss) {
      this.counters.bossFails++;
      this.stage = Math.max(1, this.stage - 1);
      this.farming = true;
    }
    this.emit('stage:fail', { stage: failed, reason, nextStage: this.stage });
    for (let i = 0; i < this.enemyCount; i++) {
      const e = this.enemies[i]!;
      if (e.alive) {
        e.alive = false;
        e.pendingMs = -1;
        this.emit('combat:despawn', { uid: e.uid });
      }
    }
    this.enemyCount = 0;
    this.hero.pendingMs = -1;
    this.wave = 0;
    this.enterWait('restart', WAVE_RULES.restartDelayMs);
  }

  private dropKillLoot(e: SimUnit): void {
    const g = killGold(e.level, e.boss);
    this.counters.gold += g;
    this.inventory.addGold(g);
    this.giveItems(e.uid, this.loot.onKill(e.level, e.boss));
  }

  private giveItems(source: number, items: Item[]): void {
    for (const item of items) {
      this.counters.items++;
      const outcome = this.inventory.receive(item);
      this.emit('loot:drop', { source, item, outcome });
    }
  }

  private enterWait(action: WaitAction, ms: number): void {
    this.phase = 'wait';
    this.waitAction = action;
    this.waitMs = ms;
  }

  private finishWait(): void {
    if (this.waitAction === 'restart' || this.wave === 0) this.startStage();
    this.spawnWave();
  }

  private startStage(): void {
    const h = this.hero;
    h.alive = true;
    h.hp = h.maxHp;
    h.pendingMs = -1;
    this.wave = 0;
    this.emit('hero:heal', { hp: h.hp, maxHp: h.maxHp });
    this.emit('stage:start', { stage: this.stage, boss: this.isBossStage, farming: this.farming });
  }

  private spawnWave(): void {
    this.wave++;
    const boss = this.isBossStage;
    const ids = composeWave(this.seed, this.stage, this.wave);
    this.enemyCount = ids.length;
    this.emit('wave:start', { stage: this.stage, wave: this.wave, count: ids.length, boss });
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]!;
      const e = this.enemies[i]!;
      e.uid = this.nextUid++;
      e.side = 'enemy';
      e.enemyId = id;
      e.slot = i;
      e.boss = boss;
      e.level = this.stage;
      e.stats = enemyStats(id, this.stage, boss);
      e.maxHp = e.stats.hp;
      e.hp = e.maxHp;
      e.alive = true;
      e.intervalMs = attackIntervalMs(e.stats);
      e.windupMs = ENEMY_UNITS[id].windupMs;
      // Kademeli ilk saldırı: tüm düşmanlar aynı anda vurmasın.
      e.timerMs = Math.round(e.intervalMs * (0.5 + 0.25 * i));
      e.pendingMs = -1;
      e.pendingTarget = -1;
      this.emit('combat:spawn', { uid: e.uid, enemyId: id, slot: i, maxHp: e.maxHp, boss });
    }
    this.hero.timerMs = 0;
    this.hero.pendingMs = -1;
    this.bossTimerMs = boss ? BOSS_RULES.timeLimitMs : 0;
    this.phase = 'fight';
  }

  private frontEnemy(): SimUnit | null {
    for (let i = 0; i < this.enemyCount; i++) {
      const e = this.enemies[i]!;
      if (e.alive) return e;
    }
    return null;
  }

  private enemyByUid(uid: number): SimUnit | null {
    for (let i = 0; i < this.enemyCount; i++) {
      const e = this.enemies[i]!;
      if (e.uid === uid) return e;
    }
    return null;
  }
}

export function isBossStage(stage: number): boolean {
  return stage > 0 && stage % BOSS_RULES.every === 0;
}

/**
 * Dalga bileşimi: (seed, aşama, dalga) → düşman listesi. Savaş geçmişinden bağımsız
 * (kendi RNG'si) — aynı aşama her zaman aynı dalgaları üretir.
 */
export function composeWave(seed: number, stage: number, wave: number): EnemyId[] {
  if (isBossStage(stage)) return [STAGE_BOSS];
  const rng = mulberry32(hashSeed(`wave|${seed >>> 0}|${stage}|${wave}`));
  const count = rng.int(WAVE_RULES.minEnemies, WAVE_RULES.maxEnemies);
  const out: EnemyId[] = [];
  for (let i = 0; i < count; i++) out.push(rng.pick(STAGE_ROSTER));
  return out;
}
