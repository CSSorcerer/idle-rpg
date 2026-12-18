/**
 * Savaş sunumu (Görev 5, TD-02): sim olaylarını (bus) dinleyip kahraman + düşman görünümlerini oynatır.
 * Sim'e yazmaz. Düşman görünümleri tür başına havuzlanır (seed sayısı `COMBAT_VIEW.seedsPerType` ile sınırlı),
 * yuva → arena konumu `ArenaDef.layout.enemies`. Akış:
 *  spawn → yerden yükselme · attack → Attack1 (vuruş karesi windupMs'e hizalı) · hit → Hit + sayı + sarsıntı ·
 *  death → Death, sonra solup havuza dönüş · despawn → solup kaybolma · stage:start → kahraman yeniden doğar ·
 *  skill:cast → Skill1..3 (vuruş karesi windupMs'e hizalı) + yetenek efekti · yetenek vuruşu → renkli sayı + kıvılcım (Görev 10).
 * update() tahsissiz.
 */
import { Color, Group, Material, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { ArenaDef } from '../data/arenas';
import { HERO_KNIGHT } from '../data/characters';
import { ENEMIES, type EnemyId } from '../data/enemies';
import { BLOB_SHADOW, CHARACTER_RIM_UNITS, COMBAT_VIEW, SKILL_FX } from '../data/presentation';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import { HERO_UID } from '../sim/events';
import { createCharacter } from '../procgen/characters';
import { createHumanoid } from '../procgen/humanoid/HumanoidGenerator';
import { cloneCharacterMaterial, setRimTint } from '../procgen/materials';
import { setCharacterSurfaceDetail } from '../procgen/characterSurface';
import { setBossSurfaceDetail } from '../procgen/boss/bossMaterials';
import { AnimationController } from '../entities/AnimationController';
import { DamageNumbers } from '../vfx/DamageNumbers';
import { SkillVfx } from '../vfx/SkillVfx';
import { RarityVfx } from '../vfx/RarityVfx';
import { QUALITY_PRESETS, type QualityLevel } from '../render/QualitySettings';
import { BlobShadows } from '../vfx/BlobShadows';
import { ACTIVE_SKILLS, type ActiveSkillId } from '../data/skills';
import { ZONES, type ZoneBossDef } from '../data/zones';
import { zoneById } from '../sim/zones';

export type ViewState = 'free' | 'spawn' | 'alive' | 'dying' | 'fade';

export interface EnemyView {
  readonly id: EnemyId;
  readonly seed: number;
  readonly object: Object3D;
  readonly anim: AnimationController;
  /** Görünüme özel (klonlanmış) malzemeler — solma için. */
  readonly mats: Material[];
  /** Malzemelerin özgün renkleri (boss renk çarpanı bunun üstüne uygulanır; renksiz malzemede null). */
  readonly baseColors: (Color | null)[];
  /** Uygulanmış renk çarpanı (0xffffff = yok). */
  tint: number;
  /** Rün (emissive) malzemeleri ve özgün parlaklıkları — boss fazında artırılır (Görev 13). */
  readonly runes: MeshStandardMaterial[];
  readonly runeBase: number[];
  /** Boss olarak spawn oldu (ceset süresi, faz efektleri). */
  boss: boolean;
  /** Boss fazı (0 = başlangıç). */
  phase: number;
  readonly numberHeight: number;
  uid: number;
  slot: number;
  state: ViewState;
  /** Durumdaki süre (sn). */
  t: number;
  scale: number;
}

export interface CombatViewOptions {
  /** `?anim=<Klip>&at=<sn>`: tüm karakterleri o karede dondurur, olaylar animasyon oynatmaz. */
  freeze?: { clip: string; at: number } | null;
  /** Başlangıç kalite seviyesi (nadirlik efektlerinin parçacık bütçesi, Görev 14). */
  quality?: QualityLevel;
}

const TWO_PI = Math.PI * 2;

export class CombatView {
  readonly root = new Group();
  readonly hero: Object3D;
  readonly heroAnim: AnimationController;
  readonly numbers = new DamageNumbers();
  readonly vfx = new SkillVfx();
  /** Nadirlik efektleri (Görev 14): ganimet ışık sütunu, kahraman aurası, Mythic rün shader'ı. */
  readonly rarity: RarityVfx;
  /** Blob gölgeler (Görev 15): yalnız gerçek gölgenin kapalı olduğu kalitede (low). */
  readonly blobs = new BlobShadows();
  /** Oluşturulmuş tüm düşman görünümleri (havuz). */
  readonly pool: EnemyView[] = [];
  /** Canlı sim birimi uid → görünüm (ölünce/despawn olunca silinir). */
  readonly byUid = new Map<number, EnemyView>();
  heroDead = false;
  heroTargetUid = -1;

  private readonly seedCounter = new Map<EnemyId, number>();
  private readonly offs: (() => void)[] = [];
  private readonly heroNumberHeight: number;
  /** Mevcut bölgenin boss görünümü (ölçek + renk çarpanı, Görev 11). `zone:enter` ile güncellenir. */
  private boss: ZoneBossDef = ZONES[0]!.boss;
  private time = 0;
  private lastFlash = -1e9;

  constructor(
    private readonly def: ArenaDef,
    private readonly bus: EventBus<GameEvents>,
    private readonly opts: CombatViewOptions = {},
  ) {
    this.root.name = 'combatView';
    this.hero = createHumanoid(HERO_KNIGHT);
    this.hero.name = 'hero';
    this.hero.position.set(def.layout.hero[0], 0, def.layout.hero[1]);
    this.hero.rotation.y = Math.PI; // -Z'ye (düşman tarafına) bak
    applyRim(collectMaterials(this.hero), 'hero');
    this.heroAnim = new AnimationController(this.hero);
    this.heroNumberHeight = COMBAT_VIEW.numberHeight.humanoid;
    this.rarity = new RarityVfx(bus, this.hero, {
      quality: opts.quality,
      sourcePosition: (uid, out) => {
        // Ölüm olayından sonra da görünüm (ceset) havuzda uid'iyle durur.
        for (const v of this.pool) {
          if (v.state !== 'free' && v.uid === uid) {
            out.copy(v.object.position);
            return true;
          }
        }
        return false;
      },
    });
    this.root.add(this.hero, this.numbers.mesh, this.vfx.points, this.rarity.root, this.blobs.mesh);
    if (this.vfx.ribbonMesh) this.root.add(this.vfx.ribbonMesh);
    this.setQuality(opts.quality ?? 'medium');
    if (opts.freeze) this.freezePose(this.heroAnim);

    const on = <K extends keyof GameEvents>(k: K, fn: (p: GameEvents[K]) => void) => this.offs.push(bus.on(k, fn));
    on('combat:spawn', (p) => this.onSpawn(p.uid, p.enemyId, p.slot, p.boss));
    on('combat:attack', (p) => this.onAttack(p.attacker, p.target, p.windupMs, p.heavy === true));
    on('boss:phase', (p) => this.onBossPhase(p.uid, p.phase));
    on('combat:hit', (p) => this.onHit(p.attacker, p.target, p.amount, p.crit, p.skill));
    on('skill:cast', (p) => this.onSkillCast(p.skill, p.targets, p.windupMs));
    on('combat:death', (p) => this.onDeath(p.uid));
    on('combat:despawn', (p) => this.onDespawn(p.uid));
    on('stage:start', () => this.onStageStart());
    on('zone:enter', (p) => {
      this.boss = zoneById(p.zone).boss;
    });
    on('quality:changed', (p) => this.setQuality(p.level));
    on('hero:levelup', () => this.onLevelUp());
  }

  /** Seviye atlama (Görev 22): kahramanda altın parçacık toplanması + patlama. */
  private onLevelUp(): void {
    const L = COMBAT_VIEW.levelUp;
    const p = this.hero.position;
    const y = this.heroNumberHeight * L.height;
    this.vfx.gather(p.x, y, p.z, L.color);
    this.vfx.burst(p.x, y, p.z, L.color, 'hit');
  }

  /** Kalite (Görev 15): gerçek gölge yoksa blob gölge; aşama 2: boss yüzey detayı. */
  setQuality(level: QualityLevel): void {
    this.blobs.enabled = QUALITY_PRESETS[level].shadowMapSize === 0;
    this.vfx.setQuality(level);
    setBossSurfaceDetail(QUALITY_PRESETS[level].characterDetail);
    setCharacterSurfaceDetail(QUALITY_PRESETS[level].characterDetail);
  }

  /** Kullanımdaki (serbest olmayan) görünüm sayısı. */
  get inUse(): number {
    let n = 0;
    for (const v of this.pool) if (v.state !== 'free') n++;
    return n;
  }

  get frozen(): boolean {
    return !!this.opts.freeze;
  }

  // ── olaylar ──────────────────────────────────────────────────────────

  private onSpawn(uid: number, id: EnemyId, slot: number, boss: boolean): void {
    const v = this.acquire(id);
    v.uid = uid;
    v.slot = slot;
    v.state = 'spawn';
    v.t = 0;
    v.scale = boss ? this.boss.view.scale : 1;
    v.boss = boss;
    setTint(v, boss ? this.boss.view.tint : 0xffffff);
    setPhaseGlow(v, 0);
    const slots = this.def.layout.enemies;
    const [x, sz] = slots[slot % slots.length]!;
    const z = boss ? sz - (this.boss.view.back ?? COMBAT_VIEW.boss.backOffset) : sz;
    const o = v.object;
    o.position.set(x, -COMBAT_VIEW.spawnDepth, z);
    o.scale.setScalar(v.scale);
    o.rotation.set(0, Math.atan2(this.hero.position.x - x, this.hero.position.z - z), 0);
    o.visible = true;
    setOpacity(v.mats, 1);
    v.anim.revive(0);
    if (this.frozen) {
      o.position.y = 0;
      v.state = 'alive';
      this.freezePose(v.anim);
    }
    this.root.add(o);
    this.byUid.set(uid, v);
    // Boss girişi (Görev 15): kısa kamera yaklaşması/odak.
    if (boss && !this.frozen) this.bus.emit('camera:cue', { cue: 'bossIntro', x, z });
  }

  private onAttack(attacker: number, target: number, windupMs: number, heavy: boolean): void {
    if (this.frozen) return;
    if (attacker === HERO_UID) {
      this.heroTargetUid = target;
      this.heroAnim.playSynced('Attack1', windupMs / 1000);
      return;
    }
    const v = this.byUid.get(attacker);
    if (!v) return;
    // Ağır vuruş (boss fazı): Attack2 varsa o, yoksa Attack1 (windup'a yavaşlatılır).
    v.anim.playSynced(heavy && v.anim.has('Attack2') ? 'Attack2' : 'Attack1', windupMs / 1000);
  }

  /** Boss faz geçişi (Görev 13): kükreme klibi (yoksa Hit), rün parlaklığı, sarsıntı + kor patlaması. */
  private onBossPhase(uid: number, phase: number): void {
    const v = this.byUid.get(uid);
    if (!v) return;
    const B = COMBAT_VIEW.boss;
    setPhaseGlow(v, phase);
    if (!this.frozen) v.anim.play(v.anim.has('PhaseChange') ? 'PhaseChange' : 'Hit');
    const p = v.object.position;
    const y = v.numberHeight * v.scale * COMBAT_VIEW.skillFx.hitHeight;
    this.vfx.burst(p.x, y, p.z, B.phaseFxColor, 'hit');
    this.vfx.gather(p.x, y, p.z, B.phaseFxColor);
    this.shake(B.phaseShake);
    this.bus.emit('camera:cue', { cue: 'phasePunch', x: p.x, z: p.z });
  }

  /** Yetenek: kahraman klibi (vuruş karesi windup'a hizalı) + başlangıç efekti. */
  private onSkillCast(id: ActiveSkillId, targets: readonly number[], windupMs: number): void {
    const def = ACTIVE_SKILLS[id];
    const t = this.byUid.get(targets[0] ?? -1);
    if (t) this.heroTargetUid = t.uid;
    if (!this.frozen) this.heroAnim.playSynced(def.clip, windupMs / 1000);
    const h = this.hero.position;
    const lead = windupMs / 1000;
    if (id === 'cleave') {
      // Yay kahramanın hedefe dönük yönünde (henüz dönmediyse hedefin yönü).
      const yaw = t ? Math.atan2(t.object.position.x - h.x, t.object.position.z - h.z) : this.hero.rotation.y;
      this.vfx.cleave(h.x, h.z, yaw, def.color, Math.max(0, lead - 0.05));
    } else if (id === 'shadowStrike') {
      if (t) this.vfx.shadowTrail(h.x, h.z, t.object.position.x, t.object.position.z, def.color, Math.max(0, lead - 0.15));
    } else {
      this.vfx.gather(h.x, COMBAT_VIEW.skillFx.handHeight, h.z, def.color);
    }
  }

  private onHit(attacker: number, target: number, amount: number, crit: boolean, skill?: ActiveSkillId): void {
    const S = COMBAT_VIEW.shake;
    if (target === HERO_UID) {
      const h = this.hero.position;
      this.numbers.spawn(h.x, this.heroNumberHeight, h.z, amount, 'hero');
      if (!this.frozen && !isAttackClip(this.heroAnim.clip)) this.heroAnim.play('Hit');
      const a = this.byUid.get(attacker);
      this.shake(a?.anim.clip === 'Attack2' ? COMBAT_VIEW.boss.heavyShake : crit ? S.heroCrit : S.heroHit);
      return;
    }
    const v = this.byUid.get(target);
    if (v) {
      const p = v.object.position;
      const y = v.numberHeight * v.scale;
      if (skill) {
        const def = ACTIVE_SKILLS[skill];
        this.numbers.spawn(p.x, y, p.z, amount, crit ? 'skillCrit' : 'skill', def.color);
        const fy = y * COMBAT_VIEW.skillFx.hitHeight;
        // Aşama 3: vuruş çakması + kıvılcım çizgileri + kısa ışık patlaması; Gölge Darbesi'nde darbe halkaları.
        this.vfx.impact(p.x, fy, p.z, skill === 'cleave' ? SKILL_FX.arc.color : def.color, crit ? 1 : 0.8);
        if (skill === 'shadowStrike') this.vfx.rings(p.x, fy, p.z, def.color);
        this.flash(p.x, fy, p.z, skill === 'cleave' ? SKILL_FX.arc.color : def.color);
        if (skill === 'bloodDrain') {
          const h = this.hero.position;
          this.vfx.burst(p.x, fy, p.z, def.color, 'blood');
          this.vfx.bloodFlow(p.x, fy, p.z, h.x, COMBAT_VIEW.skillFx.handHeight, h.z, def.color);
        } else {
          this.vfx.burst(p.x, fy, p.z, def.color, skill === 'shadowStrike' ? 'shadow' : 'hit');
        }
      } else {
        this.numbers.spawn(p.x, y, p.z, amount, crit ? 'crit' : 'normal');
        if (crit && SKILL_FX.hit.basicCritScale > 0) {
          this.vfx.impact(p.x, y * COMBAT_VIEW.skillFx.hitHeight, p.z, COMBAT_VIEW.critSparkColor, SKILL_FX.hit.basicCritScale);
        }
      }
      if (!this.frozen && !isAttackClip(v.anim.clip)) v.anim.play('Hit');
    }
    if (attacker === HERO_UID) this.shake(skill ? S.skill : crit ? S.crit : S.hit);
  }

  /** Kısa ışık patlaması isteği (Arena nokta ışığı havuzu); art arda vuruşlarda `minInterval` ile seyreltilir. */
  private flash(x: number, y: number, z: number, color: number): void {
    if (this.time - this.lastFlash < SKILL_FX.light.minInterval) return;
    this.lastFlash = this.time;
    this.bus.emit('vfx:flash', { x, y, z, color });
  }

  private onDeath(uid: number): void {
    if (uid === HERO_UID) {
      this.heroDead = true;
      if (!this.frozen) this.heroAnim.play('Death');
      this.shake(COMBAT_VIEW.shake.heroDeath);
      return;
    }
    const v = this.byUid.get(uid);
    if (!v) return;
    this.byUid.delete(uid);
    if (this.heroTargetUid === uid) this.heroTargetUid = -1;
    v.state = 'dying';
    v.t = 0;
    v.object.position.y = 0;
    if (!this.frozen) v.anim.play('Death');
    this.shake(COMBAT_VIEW.shake.kill);
  }

  private onDespawn(uid: number): void {
    const v = this.byUid.get(uid);
    if (!v) return;
    this.byUid.delete(uid);
    if (this.heroTargetUid === uid) this.heroTargetUid = -1;
    v.state = 'fade';
    v.t = 0;
  }

  private onStageStart(): void {
    if (!this.heroDead) return;
    this.heroDead = false;
    this.heroAnim.revive(COMBAT_VIEW.reviveFade);
    if (this.frozen) this.freezePose(this.heroAnim);
  }

  // ── kare güncellemesi ────────────────────────────────────────────────

  update(dt: number): void {
    this.time += dt;
    const C = COMBAT_VIEW;
    for (const v of this.pool) {
      if (v.state === 'free') continue;
      v.t += dt;
      const o = v.object;
      switch (v.state) {
        case 'spawn': {
          const u = Math.min(1, v.t / C.spawnDuration);
          const e = 1 - (1 - u) * (1 - u) * (1 - u);
          o.position.y = u >= 1 ? 0 : -C.spawnDepth * (1 - e);
          if (u >= 1) {
            v.state = 'alive';
            v.t = 0;
          }
          break;
        }
        case 'dying':
          if (v.t >= (v.boss ? C.boss.corpseFadeStart : C.corpseFadeStart)) {
            v.state = 'fade';
            v.t = 0;
          }
          break;
        case 'fade': {
          const u = Math.min(1, v.t / C.fadeDuration);
          setOpacity(v.mats, 1 - u);
          o.position.y = -C.fadeSink * u;
          if (u >= 1) this.release(v);
          break;
        }
        default:
          break;
      }
      if (!this.frozen && (v.state as ViewState) !== 'free') v.anim.update(dt);
    }
    this.faceTarget(dt);
    this.updateBlobs();
    if (!this.frozen) this.heroAnim.update(dt);
    this.numbers.update(dt);
    this.vfx.update(dt);
    this.rarity.update(dt);
  }

  /** Blob gölgeleri: kahraman + serbest olmayan düşmanlar; yükselme/solma ile opaklık. */
  private updateBlobs(): void {
    const b = this.blobs;
    b.begin();
    if (b.enabled) {
      const R = BLOB_SHADOW.radius;
      const h = this.hero.position;
      b.add(h.x, h.z, R.hero, 1);
      const C = COMBAT_VIEW;
      for (const v of this.pool) {
        if (v.state === 'free') continue;
        const kind = ENEMIES[v.id].kind;
        const r = (kind === 'quadruped' ? R.quadruped : R.humanoid) * v.scale;
        let a = 1;
        if (v.state === 'spawn') a = Math.min(1, v.t / C.spawnDuration);
        else if (v.state === 'fade') a = 1 - Math.min(1, v.t / C.fadeDuration);
        const p = v.object.position;
        b.add(p.x, p.z, r, a);
      }
    }
    b.end();
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
    for (const v of this.pool) {
      v.anim.dispose();
      for (const m of v.mats) m.dispose();
    }
    this.heroAnim.dispose();
    this.numbers.dispose();
    this.vfx.dispose();
    this.rarity.dispose();
    this.blobs.dispose();
    this.root.removeFromParent();
  }

  // ── iç ───────────────────────────────────────────────────────────────

  private acquire(id: EnemyId): EnemyView {
    for (const v of this.pool) if (v.state === 'free' && v.id === id) return v;
    const n = this.seedCounter.get(id) ?? 0;
    this.seedCounter.set(id, n + 1);
    const seed = (n % COMBAT_VIEW.seedsPerType) + 1;
    const c = ENEMIES[id];
    const inst = createCharacter(c, seed);
    const object = inst.object;
    object.name = `enemy_${id}_${this.pool.length}`;
    const mats = ownMaterials(object);
    applyRim(mats, id);
    const runes = mats.filter((m): m is MeshStandardMaterial => m instanceof MeshStandardMaterial && m.name.startsWith('char_rune'));
    const v: EnemyView = {
      id,
      seed,
      object,
      anim: new AnimationController(object, inst.clips),
      mats,
      baseColors: mats.map((m) => ((m as Material & { color?: Color }).color?.clone() ?? null)),
      tint: 0xffffff,
      runes,
      runeBase: runes.map((m) => m.emissiveIntensity),
      boss: false,
      phase: 0,
      numberHeight: COMBAT_VIEW.numberHeight[c.kind],
      uid: -1,
      slot: 0,
      state: 'free',
      t: 0,
      scale: 1,
    };
    this.pool.push(v);
    return v;
  }

  private release(v: EnemyView): void {
    v.state = 'free';
    v.uid = -1;
    v.object.visible = false;
    setOpacity(v.mats, 1);
    this.root.remove(v.object);
  }

  /** Kahraman hedefine (yoksa öndeki canlı düşmana) üstel yumuşatmayla döner. */
  private faceTarget(dt: number): void {
    if (this.heroDead) return;
    let t = this.byUid.get(this.heroTargetUid);
    if (!t) {
      for (const v of this.pool) {
        if ((v.state === 'alive' || v.state === 'spawn') && this.byUid.get(v.uid) === v && (!t || v.slot < t.slot)) t = v;
      }
    }
    if (!t) return;
    const h = this.hero;
    const want = Math.atan2(t.object.position.x - h.position.x, t.object.position.z - h.position.z);
    let d = (want - h.rotation.y) % TWO_PI;
    if (d > Math.PI) d -= TWO_PI;
    else if (d < -Math.PI) d += TWO_PI;
    const k = this.frozen ? 1 : 1 - Math.exp(-COMBAT_VIEW.heroTurnRate * dt);
    h.rotation.y += d * k;
  }

  private freezePose(a: AnimationController): void {
    const f = this.opts.freeze!;
    if (a.has(f.clip)) a.pose(f.clip, f.at);
  }

  private shake(strength: number): void {
    if (strength > 0) this.bus.emit('camera:shake', { strength });
  }
}

/** Saldırı/yetenek klibi oynuyorsa Hit ile kesilmez. */
function isAttackClip(name: string): boolean {
  return name === 'Attack1' || name === 'Attack2' || name === 'PhaseChange' || name === 'Skill1' || name === 'Skill2' || name === 'Skill3';
}

/** Boss fazı rün parlaklığı: özgün × (1 + runeBoost × faz). */
function setPhaseGlow(v: EnemyView, phase: number): void {
  if (v.phase === phase) return;
  v.phase = phase;
  const k = 1 + COMBAT_VIEW.boss.runeBoost * phase;
  for (let i = 0; i < v.runes.length; i++) v.runes[i]!.emissiveIntensity = v.runeBase[i]! * k;
}

/** Aşama 4: karakter başına kenar ışığı tonu/şiddeti (`CHARACTER_RIM_UNITS`; yoksa varsayılan). */
function applyRim(mats: readonly Material[], key: string): void {
  const r = CHARACTER_RIM_UNITS[key];
  if (r) setRimTint(mats, r.tint, r.scale);
}

function collectMaterials(root: Object3D): Material[] {
  const out: Material[] = [];
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh) out.push(...(Array.isArray(m.material) ? m.material : [m.material]));
  });
  return out;
}

/** Görünümün malzemelerini klonlar (paylaşılan önbellek malzemeleri solmadan etkilenmesin). */
function ownMaterials(root: Object3D): Material[] {
  const out: Material[] = [];
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    if (Array.isArray(m.material)) {
      m.material = m.material.map((x) => cloneCharacterMaterial(x));
      out.push(...m.material);
    } else {
      m.material = cloneCharacterMaterial(m.material);
      out.push(m.material);
    }
  });
  return out;
}

const _tint = new Color();
/** Malzeme rengi = özgün renk × tint (boss varyantı). Aynı tint ise işlem yok. */
function setTint(v: EnemyView, tint: number): void {
  if (v.tint === tint) return;
  v.tint = tint;
  _tint.set(tint);
  for (let i = 0; i < v.mats.length; i++) {
    const base = v.baseColors[i];
    const c = (v.mats[i] as Material & { color?: Color }).color;
    if (base && c) c.copy(base).multiply(_tint);
  }
}

/** Opaklık: 1'de opak geçişe döner (şeffaf sıralama maliyeti yalnızca solarken). */
function setOpacity(mats: readonly Material[], a: number): void {
  const transparent = a < 1;
  for (const m of mats) {
    if (m.transparent !== transparent) {
      m.transparent = transparent;
      m.depthWrite = !transparent;
      m.needsUpdate = true;
    }
    m.opacity = a;
  }
}
