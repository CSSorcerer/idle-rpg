/**
 * UI kabuğu (Görev 7, TD-04): HUD, düşme bildirimleri, alt menü, envanter/ekipman ekranı, ayarlar.
 * Okuma: `UiState` sinyalleri + salt-okunur `UiSource`. Yazma: yalnızca `UiCommands`.
 */
import { render } from 'preact';
import { RARITY_DEFS, SLOTS, type SlotId } from '../data/items';
import { AUDIO_TEXT, BOSS_TEXT, ECONOMY_TEXT, OFFLINE_TEXT, ONBOARDING_TEXT, PROGRESS_TEXT, TIPS, RARITY_NAMES, SHOP_TEXT, SKILL_TEXT, SLOT_NAMES, UI_RULES, ZONE_TEXT } from '../data/ui';
import { zoneForStage } from '../sim/zones';
import { isBossStage } from '../sim/Combat';
import { ZONE_TRANSITION } from '../data/zones';
import { ACTIVE_SKILLS, PASSIVE_SKILLS, SKILL_BRANCHES, SKILL_TREE, type ActiveSkillId, type PassiveSkillId, type SkillBranch } from '../data/skills';
import { QUALITY_LEVELS, type QualityLevel } from '../render/QualitySettings';
import { FPS_CAPS, PLATFORM_TEXT } from '../data/platform';
import type { Item } from '../sim/items';
import { salvageValue, sellValue } from '../sim/inventory';
import { itemMainValue, itemUpgradeCost, mainValueAt, plusOf } from '../sim/progression';
import { formatDelta, formatDuration, formatNum, formatTimer, itemTitle, rarityColor, rarityName, rarityRank, slotName, sortBag, statLine } from './format';
import { NavIcon, SkillIcon, SlotIcon, type NavIconId } from './icons';
import { IconDefs, ItemIcon, StatIcon } from './itemIcons';
import { findItem, type EconomySource, type ShopCommands, type ShopProductId, type ShopSource, type Tab, type UiCommands, type UiSource, type UiState } from './state';
import { DIAMOND_PRODUCT_IDS, REAL_PRICE_LABEL, REAL_PRODUCT_IDS, SHOP_RULES, type DiamondProductId, type RealProductId } from '../data/shop';
import { ECONOMY_RULES, LOGIN_REWARDS, QUEST_IDS, QUESTS, type QuestId, type RewardDef } from '../data/economy';
import { dayOf, msToNextDay, resolveReward } from '../sim/economy';
import './ui.css';

interface Ctx {
  s: UiState;
  src: UiSource;
  cmd: UiCommands;
  econ: EconomySource;
  scmd: ShopCommands;
  shop: ShopSource;
  plat: PlatformUi;
}

/** Platform bağlantısı (Görev 19): yerelde çıkış; tarayıcıda çıkış onayı hiç açılmaz. */
export interface PlatformUi {
  exit(): void;
}

/** Boss HP barı + faz eşiği çizgileri + "Faz n/m" (Görev 13). */
function BossBar({ s }: Pick<Ctx, 's'>) {
  const n = s.bossPhases.value;
  return (
    <div id="hud-boss" class="boss-bar-wrap">
      <div class="boss-bar">
        <div class="boss-bar-fill" style={{ width: `${(s.bossHp.value * 100).toFixed(1)}%` }} />
        {s.bossMarks.value.map((m) => (
          <div class="boss-bar-mark" style={{ left: `${(m * 100).toFixed(1)}%` }} />
        ))}
      </div>
      {n > 1 ? <div id="hud-boss-phase" class="boss-phase">{BOSS_TEXT.phase(s.bossPhase.value, n)}</div> : null}
    </div>
  );
}

function Hud({ s, src, cmd }: Pick<Ctx, 's' | 'src' | 'cmd'>) {
  const speed = s.speedSecs.value;
  const hp = s.hp.value;
  const max = s.maxHp.value;
  const ratio = Math.max(0, Math.min(1, hp / max));
  const boss = s.boss.value;
  return (
    <div id="hud" class="hud">
      <div class="hud-row">
        <div class="hud-wallet">
          <div class="hud-chip gold" title="Altın">
            <span class="coin" />
            <span id="hud-gold">{formatNum(s.gold.value)}</span>
          </div>
          <div class="hud-chip gem" title="Elmas">
            <span class="gem-ico" />
            <span id="hud-diamonds">{formatNum(s.diamonds.value)}</span>
          </div>
        </div>
        <div class={`hud-stage${boss ? ' boss' : ''}`}>
          <div id="hud-zone" class="zone-name">
            {s.zone.value}
          </div>
          <div id="hud-stage" class="stage-title">
            {boss ? `BOSS · Aşama ${s.stage.value}` : `Aşama ${s.stage.value}-${Math.max(1, s.wave.value)}`}
          </div>
          {boss ? <div class="boss-timer">{formatTimer(s.bossSecs.value * 1000)}</div> : null}
          {speed > 0 ? (
            <div id="hud-speed" class="speed-chip">
              {SHOP_TEXT.speedHud(formatTimer(speed * 1000))}
            </div>
          ) : null}
          {boss ? <BossBar s={s} /> : null}
        </div>
        <div class="hud-chip cp" title="Savaş Gücü">
          <span class="cp-label">CP</span>
          <span id="hud-cp">{formatNum(s.cp.value)}</span>
        </div>
      </div>
      <div class={`hp-bar${ratio < UI_RULES.lowHpRatio ? ' low' : ''}`} role="progressbar" aria-valuenow={hp} aria-valuemax={max}>
        <div class="hp-fill" style={{ transform: `scaleX(${ratio})` }} />
        <span id="hud-hp" class="hp-text">
          {formatNum(hp)} / {formatNum(max)}
        </span>
      </div>
      <div class="xp-row">
        <span id="hud-level" key={s.level.value} class="xp-level lvl-pop">
          {PROGRESS_TEXT.level(s.level.value)}
        </span>
        <div class="xp-bar" role="progressbar" aria-label="XP" aria-valuenow={s.xp.value} aria-valuemax={s.xpNext.value}>
          <div id="hud-xp" class="xp-fill" style={{ transform: `scaleX(${Math.max(0, Math.min(1, s.xp.value / s.xpNext.value))})` }} />
        </div>
      </div>
      <SkillBar s={s} src={src} />
      {s.farming.value ? (
        // Farm (Görev 22): sıradaki aşama boss ise "Boss'a meydan oku", değilse (art arda ölümle geri çekilme) "İlerle".
        <button id="hud-advance" class="btn boss-btn" onClick={() => cmd.challengeBoss()}>
          {isBossStage(s.stage.value + 1) ? ONBOARDING_TEXT.challengeBoss : ONBOARDING_TEXT.advance}
        </button>
      ) : null}
    </div>
  );
}

/** Onboarding ipucu kartı (Görev 22): menünün üstünde; savaşı engellemez, "Anladım" / "İpuçlarını kapat". */
function TipCard({ s, cmd }: Pick<Ctx, 's' | 'cmd'>) {
  const id = s.tip.value;
  if (!id || s.offline.value) return null;
  const t = TIPS[id];
  return (
    <div id="tip-card" class="tip-card" role="dialog" aria-live="polite" data-tip={id}>
      <div class="tip-title">{t.title}</div>
      <div class="tip-text">{t.text}</div>
      <div class="tip-actions">
        <button id="tip-skip" class="btn tip-skip" onClick={() => cmd.skipTips()}>
          {ONBOARDING_TEXT.skipAll}
        </button>
        <button id="tip-ok" class="btn primary" onClick={() => cmd.dismissTip()}>
          {ONBOARDING_TEXT.ok}
        </button>
      </div>
    </div>
  );
}

/** Bölge geçiş kartı (Görev 11): ekran ortasının üstünde kısa başlık; tıklamayı engellemez. */
function ZoneCardView({ s }: Ctx) {
  const c = s.zoneCard.value;
  if (!c) return null;
  return (
    <div key={c.id} id="zone-card" class="zone-card" aria-live="polite" style={{ animationDuration: `${ZONE_TRANSITION.cardMs}ms` }}>
      <div class="zone-card-line" />
      <div class="zone-card-name">{c.name}</div>
      <div class="zone-card-sub">{c.sub}</div>
      <div class="zone-card-boss">{c.boss}</div>
      <div class="zone-card-line" />
    </div>
  );
}

function Toasts({ s }: Ctx) {
  return (
    <div class="toasts" aria-live="polite">
      {s.toasts.value.map((t) => (
        <div key={t.id} class={`toast${t.icon ? ' with-icon' : ''}`} style={{ borderColor: t.color }}>
          {t.icon ? <ItemIcon base={t.icon} color={t.color} size={30} /> : null}
          <span class="toast-text">
            <span class="toast-title" style={{ color: t.color }}>
              {t.text}
            </span>
            <span class="toast-sub">{t.sub}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Destansı ve üstü nadirlikte ikon parlar. */
const GLOW_RANK = 3;

function ItemCell({ item, onClick, selected, slot }: { item: Item | null; onClick: () => void; selected: boolean; slot?: SlotId }) {
  const color = item ? rarityColor(item) : undefined;
  return (
    <button
      class={`cell${item ? '' : ' empty'}${selected ? ' sel' : ''}${item && rarityRank(item) >= GLOW_RANK ? ' glow' : ''}`}
      style={
        color
          ? {
              borderColor: color,
              boxShadow: `inset 0 0 12px ${color}55`,
              background: `radial-gradient(circle at 50% 42%, ${color}45, rgba(18, 16, 22, 0.95) 72%)`,
              '--rar': color,
            }
          : undefined
      }
      onClick={onClick}
      disabled={!item}
      aria-label={item ? `${rarityName(item)} ${itemTitle(item)}` : slot ? `${SLOT_NAMES[slot]} (boş)` : 'boş'}
      data-uid={item?.uid}
    >
      {item && color ? <ItemIcon base={item.base} color={color} size={40} /> : <SlotIcon slot={slot ?? 'weapon'} />}
      {item ? <span class="cell-lv">{item.level}</span> : null}
      {item && plusOf(item) > 0 ? <span class="cell-plus">+{plusOf(item)}</span> : null}
    </button>
  );
}

function ItemDetail({ s, src, cmd }: Ctx) {
  const uid = s.selected.value;
  s.invVersion.value; // envanter değişince yeniden çiz
  if (uid === null) return null;
  const found = findItem(src, uid);
  if (!found) return null;
  const { item, equipped } = found;
  const color = rarityColor(item);
  const delta = equipped ? 0 : src.inventory.powerDelta(item);
  const sv = salvageValue(item);
  const close = () => (s.selected.value = null);
  const bagFull = src.inventory.items.length >= src.inventory.capacity;
  const main = statLine({ stat: item.main.stat, value: itemMainValue(item) });
  return (
    <div class="detail-backdrop" onClick={close}>
      <div class="detail" style={{ borderColor: color }} onClick={(e) => e.stopPropagation()}>
        <div class="detail-head">
          <span
            class="detail-icon"
            style={{ borderColor: color, background: `radial-gradient(circle at 50% 42%, ${color}50, rgba(18, 16, 22, 0.95) 75%)` }}
          >
            <ItemIcon base={item.base} color={color} size={46} />
          </span>
          <div class="detail-title">
            <div class="detail-name" style={{ color }}>
              {itemTitle(item)}
            </div>
            <div class="detail-meta">
              {rarityName(item)} · {slotName(item)} · Sv {item.level}
            </div>
          </div>
          <button class="btn icon close" onClick={close} aria-label="Kapat">
            ×
          </button>
        </div>
        <div class="stats">
          <div class="stat main">
            <span>
              <StatIcon stat={item.main.stat} size={15} />
              {main.name}
            </span>
            <b id="detail-main">{main.value}</b>
          </div>
          {item.subs.map((sub) => {
            const l = statLine(sub);
            return (
              <div class="stat" key={sub.stat}>
                <span>
                  <StatIcon stat={sub.stat} />
                  {l.name}
                </span>
                <b>{l.value}</b>
              </div>
            );
          })}
        </div>
        {equipped ? (
          <div class="cp-delta">Kuşanılmış</div>
        ) : (
          <div class={`cp-delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>CP {formatDelta(delta)}</div>
        )}
        <UpgradeRow item={item} src={src} cmd={cmd} />
        <div class="detail-actions">
          {equipped ? (
            <button class="btn" disabled={bagFull} onClick={() => cmd.unequip(item.slot)}>
              Çıkar
            </button>
          ) : (
            <>
              <button class="btn primary" data-act="equip" onClick={() => cmd.equip(item.uid)}>
                Kuşan
              </button>
              <button class="btn" data-act="sell" onClick={() => cmd.sell(item.uid)}>
                Sat <small>{formatNum(sellValue(item))}</small>
              </button>
              <button class="btn" data-act="salvage" onClick={() => cmd.salvage(item.uid)}>
                Parçala <small>{formatNum(sv.gold)} +{sv.stones}<span class="stone-ico" /></small>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Geliştirme satırı (Görev 9): sonraki ana stat + maliyet; yetersizse/azamideyse pasif. */
function UpgradeRow({ item, src, cmd }: { item: Item; src: UiSource; cmd: UiCommands }) {
  const cost = itemUpgradeCost(item);
  const plus = plusOf(item);
  if (!cost) return <div class="upgrade maxed">{PROGRESS_TEXT.maxed} (+{plus})</div>;
  const state = src.inventory.canUpgrade(item.uid);
  const next = statLine({ stat: item.main.stat, value: mainValueAt(item, plus + 1) });
  const goldShort = src.inventory.gold < cost.gold;
  const stoneShort = src.inventory.stones < cost.stones;
  return (
    <div class="upgrade">
      <div class="upgrade-info">
        <span class="muted">
          +{plus} → +{plus + 1}
        </span>
        <span>
          {next.name} <b>{next.value}</b>
        </span>
      </div>
      <button class="btn primary upgrade-btn" data-act="upgrade" disabled={state !== 'ok'} onClick={() => cmd.upgrade(item.uid)}>
        {PROGRESS_TEXT.upgrade}
        <small>
          <span class={goldShort ? 'short' : ''}>
            <span class="coin" /> {formatNum(cost.gold)}
          </span>
          {cost.stones > 0 ? <span class={stoneShort ? 'short' : ''}> +{formatNum(cost.stones)}<span class="stone-ico" /></span> : null}
        </small>
      </button>
    </div>
  );
}

function InventoryScreen(ctx: Ctx) {
  const { s, src } = ctx;
  s.invVersion.value;
  const sel = s.selected.value;
  const bag = sortBag(src.inventory.items);
  const pick = (uid: number) => (s.selected.value = sel === uid ? null : uid);
  return (
    <div class="sheet inv-screen">
      <div class="sheet-head">
        <span>Ekipman</span>
        <span class="muted">
          CP <b>{formatNum(s.cp.value)}</b>
        </span>
      </div>
      <div class="slots">
        {SLOTS.map((slot) => {
          const it = src.inventory.equipped[slot];
          return (
            <div class="slot" key={slot} data-slot={slot}>
              <ItemCell item={it} slot={slot} selected={!!it && it.uid === sel} onClick={() => it && pick(it.uid)} />
              <span class="slot-name">{SLOT_NAMES[slot]}</span>
            </div>
          );
        })}
      </div>
      <div class="sheet-head">
        <span>Çanta</span>
        <span class="muted">
          {s.bagCount.value}/{s.bagCapacity.value} · <span class="stone-ico" /> {formatNum(s.stones.value)}
        </span>
      </div>
      <div class="bag">
        {bag.length === 0 ? <div class="muted empty-bag">Çanta boş</div> : null}
        {bag.map((it) => (
          <ItemCell key={it.uid} item={it} selected={it.uid === sel} onClick={() => pick(it.uid)} />
        ))}
      </div>
      <ItemDetail {...ctx} />
    </div>
  );
}

function SettingsScreen({ s, cmd, shop }: Ctx) {
  return (
    <div class="sheet settings-screen">
      <div class="sheet-head">
        <span>Ayarlar</span>
      </div>
      <div class="setting">
        <span>{ZONE_TEXT.setting}</span>
        <span id="settings-zone" class="muted">
          {ZONE_TEXT.current(s.zone.value, s.stage.value)}
        </span>
      </div>
      <GraphicsSettingsView s={s} cmd={cmd} />
      <AudioSettingsView s={s} cmd={cmd} />
      <div class="setting">
        <span>Otomatik kuşan (CP artarsa)</span>
        <button
          class={`btn toggle${s.autoEquip.value ? ' on' : ''}`}
          role="switch"
          aria-checked={s.autoEquip.value}
          onClick={() => cmd.setAutoEquip(!s.autoEquip.value)}
        >
          {s.autoEquip.value ? 'Açık' : 'Kapalı'}
        </button>
      </div>
      <div class="setting">
        <span>
          {ONBOARDING_TEXT.autoAdvance}
          <span class="setting-hint muted">{ONBOARDING_TEXT.autoAdvanceHint}</span>
        </span>
        <button
          id="set-auto-advance"
          class={`btn toggle${s.autoAdvance.value ? ' on' : ''}`}
          role="switch"
          aria-checked={s.autoAdvance.value}
          onClick={() => cmd.setAutoAdvance(!s.autoAdvance.value)}
        >
          {s.autoAdvance.value ? 'Açık' : 'Kapalı'}
        </button>
      </div>
      <div class="setting">
        <span>{ONBOARDING_TEXT.resetTips}</span>
        <button id="set-reset-tips" class="btn" onClick={() => cmd.resetTips()}>
          Göster
        </button>
      </div>
      <PrivacySettingsView s={s} shop={shop} />
    </div>
  );
}

/** Gizlilik (Görev 20): politika bağlantısı (adres yer tutucu → "yakında") + yerelde UMP gizlilik seçenekleri. */
function PrivacySettingsView({ s, shop }: Pick<Ctx, 's' | 'shop'>) {
  const T = SHOP_TEXT;
  return (
    <div id="settings-privacy" class="setting setting-col">
      <span>{T.privacyTitle}</span>
      <div class="privacy-row">
        {shop.privacyUrl ? (
          <a id="privacy-link" class="btn" href={shop.privacyUrl} target="_blank" rel="noopener noreferrer">
            {T.privacyPolicy}
          </a>
        ) : (
          <button id="privacy-link" class="btn" disabled>
            {T.privacySoon}
          </button>
        )}
        {s.storeStatus.value.privacyOptions && shop.privacyOptions ? (
          <button id="privacy-options" class="btn" onClick={() => shop.privacyOptions?.()}>
            {T.privacyOptions}
          </button>
        ) : null}
      </div>
    </div>
  );
}

const QUALITY_NAMES: Record<QualityLevel, string> = { low: 'Düşük', medium: 'Orta', high: 'Yüksek' };

/** Grafik ayarları (Görev 19): kalite (Otomatik + elle) ve kare hızı sınırı. */
function GraphicsSettingsView({ s, cmd }: Pick<Ctx, 's' | 'cmd'>) {
  const g = s.graphics.value;
  const T = PLATFORM_TEXT;
  const note = g.choice !== 'auto' ? null : g.measuring ? T.measuring : g.autoLevel ? T.qualityAutoNote(QUALITY_NAMES[g.autoLevel]) : null;
  return (
    <>
      <div class="setting setting-col">
        <span>
          Grafik kalitesi{' '}
          {note ? (
            <span id="quality-auto-note" class="muted">
              · {note}
            </span>
          ) : null}
        </span>
        <div class="seg">
          {(['auto', ...QUALITY_LEVELS] as const).map((q) => (
            <button key={q} data-choice={q} class={`btn${g.choice === q ? ' primary' : ''}`} onClick={() => cmd.setGraphics({ choice: q })}>
              {q === 'auto' ? T.qualityAuto : QUALITY_NAMES[q]}
            </button>
          ))}
        </div>
      </div>
      <div class="setting">
        <span>{T.fpsCap}</span>
        <div class="seg">
          {FPS_CAPS.map((n) => (
            <button key={n} data-fps={n} class={`btn${g.fpsCap === n ? ' primary' : ''}`} onClick={() => cmd.setGraphics({ fpsCap: n })}>
              {T.fpsCapOpt(n)}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** Çıkış onayı (Görev 19): Android geri tuşu en üst katmanda. */
function ExitConfirm({ s, plat }: Ctx) {
  if (!s.exitConfirm.value) return null;
  const T = PLATFORM_TEXT;
  const close = (): void => {
    s.exitConfirm.value = false;
  };
  return (
    <div class="modal-backdrop">
      <div id="exit-confirm" class="modal" role="dialog" aria-modal="true" aria-labelledby="exit-title">
        <div id="exit-title" class="modal-title">
          {T.exitTitle}
        </div>
        <div class="modal-sub muted">{T.exitSub}</div>
        <div class="modal-actions">
          <button id="exit-stay" class="btn wide" onClick={close}>
            {T.stay}
          </button>
          <button id="exit-ok" class="btn primary wide" onClick={() => plat.exit()}>
            {T.exit}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Ses ayarları (Görev 16): sessiz anahtarı + müzik/efekt sürgüleri (0–100). */
function AudioSettingsView({ s, cmd }: Pick<Ctx, 's' | 'cmd'>) {
  const a = s.audio.value;
  const slider = (key: 'music' | 'sfx', label: string) => (
    <label class="setting">
      <span>{label}</span>
      <input
        id={`audio-${key}`}
        class="range"
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(a[key] * 100)}
        disabled={a.muted}
        aria-label={label}
        onInput={(e) => cmd.setAudio({ [key]: Number((e.currentTarget as HTMLInputElement).value) / 100 })}
      />
    </label>
  );
  return (
    <>
      <div class="setting">
        <span>{AUDIO_TEXT.sound}</span>
        <button
          id="audio-mute"
          class={`btn toggle${a.muted ? '' : ' on'}`}
          role="switch"
          aria-checked={!a.muted}
          onClick={() => cmd.setAudio({ muted: !a.muted })}
        >
          {a.muted ? AUDIO_TEXT.off : AUDIO_TEXT.on}
        </button>
      </div>
      {slider('music', AUDIO_TEXT.music)}
      {slider('sfx', AUDIO_TEXT.sfx)}
    </>
  );
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const pct = (v: number) => Math.round(v * 100);

/** HUD: öğrenilmiş aktif yeteneklerin bekleme göstergesi (Görev 10). */
function SkillBar({ s, src }: { s: UiState; src: UiSource }) {
  s.skillVersion.value;
  const ids = (Object.keys(ACTIVE_SKILLS) as ActiveSkillId[]).filter((id) => src.skills.rank(id) > 0);
  if (ids.length === 0) return null;
  return (
    <div id="hud-skills" class="skill-bar">
      {ids.map((id) => {
        const cd = s.cooldowns[id].value;
        const c = hex(ACTIVE_SKILLS[id].color);
        return (
          <div key={id} class={`skill-cd${cd <= 0 ? ' ready' : ''}`} data-skill={id} style={{ color: c, borderColor: c }} title={SKILL_TEXT.names[id]}>
            <SkillIcon id={id} size={18} />
            {cd > 0 ? <span class="cd-mask" style={{ background: `conic-gradient(rgba(0,0,0,0.72) ${cd * 360}deg, transparent 0)` }} /> : null}
          </div>
        );
      })}
    </div>
  );
}

function learnLabel(state: string, unlock: number): string {
  if (state === 'max') return SKILL_TEXT.learned;
  if (state === 'level') return SKILL_TEXT.locked(unlock);
  return SKILL_TEXT.learn;
}

function ActiveNode({ id, s, src, cmd }: { id: ActiveSkillId } & Ctx) {
  const d = ACTIVE_SKILLS[id];
  const rank = src.skills.rank(id);
  const lv = s.level.value;
  const state = rank > 0 ? 'max' : lv < d.unlockLevel ? 'level' : s.skillPoints.value < 1 ? 'points' : 'ok';
  const c = hex(d.color);
  const desc =
    id === 'bloodDrain'
      ? SKILL_TEXT.activeDesc.bloodDrain(pct(d.skillMult), pct(d.lifesteal))
      : id === 'cleave'
        ? SKILL_TEXT.activeDesc.cleave(pct(d.skillMult), d.targets)
        : SKILL_TEXT.activeDesc.shadowStrike(pct(d.skillMult), d.hits);
  return (
    <div class={`skill-node active${rank > 0 ? ' on' : ''}${state === 'level' ? ' locked' : ''}`} data-skill={id} style={{ borderColor: rank > 0 ? c : undefined }}>
      <span class="skill-orb" style={{ color: c, borderColor: c, boxShadow: rank > 0 ? `0 0 12px ${c}88, inset 0 0 10px ${c}55` : undefined }}>
        <SkillIcon id={id} size={30} />
      </span>
      <div class="skill-name" style={{ color: rank > 0 ? c : undefined }}>
        {SKILL_TEXT.names[id]}
      </div>
      <div class="skill-desc">{desc}</div>
      <div class="skill-desc muted">{SKILL_TEXT.cooldown(d.cooldownMs / 1000)}</div>
      <button class="btn skill-btn primary" data-act="learn" disabled={state !== 'ok'} onClick={() => cmd.learnSkill(id)}>
        {learnLabel(state, d.unlockLevel)}
      </button>
    </div>
  );
}

function PassiveNode({ id, s, src, cmd }: { id: PassiveSkillId } & Ctx) {
  const d = PASSIVE_SKILLS[id];
  const rank = src.skills.rank(id);
  const lv = s.level.value;
  const state = rank >= d.maxRank ? 'max' : lv < d.unlockLevel ? 'level' : s.skillPoints.value < 1 ? 'points' : 'ok';
  const c = hex(SKILL_TREE[d.branch].color);
  const total = rank * d.perRank;
  return (
    <div class={`skill-node passive${rank > 0 ? ' on' : ''}${state === 'level' ? ' locked' : ''}`} data-skill={id}>
      <div class="passive-head">
        <span class="pip" style={{ background: rank > 0 ? c : 'transparent', borderColor: c }} />
        <span class="skill-name">{SKILL_TEXT.names[id]}</span>
      </div>
      <div class="skill-desc">
        {SKILL_TEXT.passiveStat[d.stat]} +{pct(d.perRank)}%
        <span class="muted"> / puan</span>
      </div>
      <div class="passive-foot">
        <span class="rank" data-rank={rank}>
          {rank}/{d.maxRank}
          {rank > 0 ? <small class="muted"> (+{pct(total)}%)</small> : null}
        </span>
        <button class="btn icon plus" data-act="learn" aria-label={`${SKILL_TEXT.learn}: ${SKILL_TEXT.names[id]}`} disabled={state !== 'ok'} onClick={() => cmd.learnSkill(id)}>
          {state === 'level' ? <small>{SKILL_TEXT.locked(d.unlockLevel)}</small> : '+'}
        </button>
      </div>
    </div>
  );
}

function Branch({ b, ...ctx }: { b: SkillBranch } & Ctx) {
  const t = SKILL_TREE[b];
  return (
    <div class="branch" data-branch={b}>
      <div class="branch-name" style={{ color: hex(t.color) }}>
        {SKILL_TEXT.branches[b]}
      </div>
      <ActiveNode id={t.active} {...ctx} />
      {t.passives.map((p) => (
        <PassiveNode key={p} id={p} {...ctx} />
      ))}
    </div>
  );
}

function SkillsScreen(ctx: Ctx) {
  const { s, cmd } = ctx;
  s.skillVersion.value;
  const pts = s.skillPoints.value;
  return (
    <div class="sheet skills-screen">
      <div class="sheet-head">
        <span>{SKILL_TEXT.title}</span>
        <span class="skill-head-right">
          <span class="muted">
            {SKILL_TEXT.points} <b id="skill-points" class={pts > 0 ? 'has-points' : ''}>{pts}</b>
          </span>
          <button class="btn small-btn" data-act="reset-skills" onClick={() => cmd.resetSkills()}>
            {SKILL_TEXT.reset}
          </button>
        </span>
      </div>
      <div class="branches">
        {SKILL_BRANCHES.map((b) => (
          <Branch key={b} b={b} {...ctx} />
        ))}
      </div>
    </div>
  );
}

/** Ödül etiketi: elmas / altın / taş (altın mevcut aşamaya göre). */
function RewardChips({ r, unit }: { r: RewardDef; unit: number }) {
  const g = resolveReward(r, unit);
  return (
    <span class="reward-chips">
      {g.diamonds > 0 ? (
        <span class="rc gem">
          <span class="gem-ico sm" />
          {formatNum(g.diamonds)}
        </span>
      ) : null}
      {g.gold > 0 ? (
        <span class="rc">
          <span class="coin sm" />
          {formatNum(g.gold)}
        </span>
      ) : null}
      {g.stones > 0 ? (
        <span class="rc">
          <span class="stone-ico" />
          {formatNum(g.stones)}
        </span>
      ) : null}
    </span>
  );
}

const hm = (ms: number): string => {
  const m = Math.max(0, Math.ceil(ms / 60000));
  return `${Math.floor(m / 60)} sa ${m % 60} dk`;
};

/** Görevler paneli (Görev 17): 7 günlük giriş takvimi + 5 günlük görev. */
function QuestsScreen({ s, cmd, econ }: Ctx) {
  s.econVersion.value; // ekonomi değişince yeniden çiz
  s.stage.value; // altın önizlemesi aşamaya bağlı
  const T = ECONOMY_TEXT;
  const now = econ.now();
  const e = econ.econ;
  const unit = econ.goldUnit();
  const st = e.loginStatus(now);
  const fresh = dayOf(now) > e.quests.date; // gün döndü, görevler henüz sıfırlanmadı → görünümde sıfır
  return (
    <div class="sheet quests-screen">
      <div class="sheet-head">
        <span>{T.loginTitle}</span>
        <span class="muted small">{T.resetIn(hm(msToNextDay(now)))}</span>
      </div>
      <div id="login-cal" class="login-cal">
        {LOGIN_REWARDS.map((r, i) => {
          const done = i < st.filled;
          const today = i === st.current && (st.claimable || st.claimedToday);
          return (
            <div key={i} class={`login-day${done ? ' done' : ''}${today ? ' today' : ''}${i === ECONOMY_RULES.loginCycle - 1 ? ' big' : ''}`} data-day={i + 1}>
              <span class="login-day-n">{T.day(i + 1)}</span>
              <RewardChips r={r} unit={unit} />
              {done ? <span class="login-check">✓</span> : null}
            </div>
          );
        })}
      </div>
      <button id="login-claim" class="btn primary wide" disabled={!st.claimable} onClick={() => cmd.claimLogin()}>
        {st.claimable ? `${T.claim} · ${T.day(st.current + 1)}` : st.rollback ? T.rollback : T.tomorrow}
      </button>
      <div class="sheet-head quests-head">
        <span>{T.questsTitle}</span>
      </div>
      <div class="quest-list">
        {QUEST_IDS.map((id: QuestId) => {
          const q = QUESTS[id];
          const prog = fresh ? 0 : e.quests.progress[id];
          const claimed = !fresh && e.questClaimed(id);
          const done = prog >= q.target;
          const txt = T.quests[id];
          return (
            <div key={id} class={`quest${claimed ? ' claimed' : done ? ' done' : ''}`} data-quest={id}>
              <div class="quest-main">
                <div class="quest-top">
                  <span class="quest-name">{txt.name}</span>
                  <RewardChips r={q.reward} unit={unit} />
                </div>
                <div class="quest-desc muted">{txt.desc(q.target)}</div>
                <div class="quest-bar" role="progressbar" aria-valuenow={prog} aria-valuemax={q.target}>
                  <div class="quest-fill" style={{ transform: `scaleX(${Math.min(1, prog / q.target)})` }} />
                  <span class="quest-count">
                    {formatNum(prog)}/{formatNum(q.target)}
                  </span>
                </div>
              </div>
              <button class="btn quest-btn primary" data-act="claim-quest" disabled={!done || claimed} onClick={() => cmd.claimQuest(id)}>
                {claimed ? T.claimed : T.claim}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const isReal = (id: ShopProductId): id is RealProductId => (REAL_PRODUCT_IDS as readonly string[]).includes(id);

function productDesc(id: ShopProductId, bonus: number, base: number): string {
  const P = SHOP_TEXT.products;
  switch (id) {
    case 'chest':
      return P.chest.desc(SHOP_RULES.chest.items);
    case 'bagExpand':
      return P.bagExpand.desc(SHOP_RULES.bagExpand.slots, base + bonus, base + SHOP_RULES.bagExpand.maxBonus);
    case 'speed':
      return P.speed.desc(Math.round(SHOP_RULES.speed.durationMs / 60000));
    case 'membership':
      return P.membership.desc(SHOP_RULES.membership.days, SHOP_RULES.membership.dailyDiamonds);
    case 'starter':
      return P.starter.desc(SHOP_RULES.starter.reward.diamonds ?? 0);
  }
}

/** Mağaza (Görev 18): elmas ürünleri, mock paketler (TEST MODU), üyelik durumu, ödüllü reklam. */
function ShopScreen({ s, src, scmd, shop }: Ctx) {
  s.shopVersion.value; // mağaza/elmas değişince yeniden çiz
  s.diamonds.value;
  s.bagCapacity.value;
  const T = SHOP_TEXT;
  const now = shop.now();
  const sh = shop.shop;
  const busy = s.shopBusy.value;
  const st = s.storeStatus.value;
  const payOk = st.purchases === 'ready';
  const adOk = st.ads === 'ready';
  const mem = sh.memberStatus(now);
  const ad = sh.adStatus(now);
  const base = src.inventory.capacity - sh.inventoryBonus;
  return (
    <div class="sheet shop-screen">
      <div class="sheet-head">
        <span>{T.title}</span>
        <span class="hud-chip gem small">
          <span class="gem-ico sm" />
          {formatNum(s.diamonds.value)}
        </span>
      </div>
      {shop.testMode ? (
        <div id="shop-test" class="test-banner">
          {T.testMode}
        </div>
      ) : null}
      <div class="shop-scroll">
        <div class="shop-sec">{T.diamondSection}</div>
        {DIAMOND_PRODUCT_IDS.map((id: DiamondProductId) => {
          const can = sh.canBuy(id, { diamonds: s.diamonds.value }, now);
          const left = id === 'speed' && s.speedSecs.value > 0 ? ` · ${formatTimer(s.speedSecs.value * 1000)}` : '';
          return (
            <div key={id} class={`shop-card${can === 'max' ? ' maxed' : ''}`} data-product={id}>
              <div class="shop-main">
                <div class="shop-name">{T.products[id].name}</div>
                <div class="shop-desc muted">
                  {productDesc(id, sh.inventoryBonus, base)}
                  {left}
                </div>
              </div>
              <button class="btn shop-btn primary" data-act="buy" disabled={can !== 'ok'} onClick={() => (s.shopConfirm.value = id)}>
                {can === 'max' ? (
                  T.max
                ) : (
                  <>
                    <span class="gem-ico sm" />
                    {formatNum(sh.price(id))}
                  </>
                )}
              </button>
            </div>
          );
        })}
        <div class="shop-sec">{T.realSection}</div>
        {st.purchases === 'unavailable' ? (
          <div id="store-unavailable" class="shop-desc muted">
            {T.storeUnavailable}
          </div>
        ) : null}
        {mem.active ? (
          <div id="member-status" class="member-status">
            <span>{T.memberActive(mem.daysLeft)}</span>
            <button id="member-claim" class="btn primary" disabled={!mem.claimable} onClick={() => scmd.claimMember()}>
              {mem.claimable ? T.memberClaim(SHOP_RULES.membership.dailyDiamonds) : mem.rollback ? ECONOMY_TEXT.rollback : T.memberClaimed}
            </button>
          </div>
        ) : null}
        {REAL_PRODUCT_IDS.map((id: RealProductId) => {
          const owned = id === 'starter' && sh.starterBought;
          return (
            <div key={id} class={`shop-card real${owned ? ' maxed' : ''}`} data-product={id}>
              <div class="shop-main">
                <div class="shop-name">
                  {T.products[id].name}
                  {shop.testMode ? <span class="test-tag">TEST</span> : null}
                </div>
                <div class="shop-desc muted">{productDesc(id, sh.inventoryBonus, base)}</div>
              </div>
              <button class="btn shop-btn primary" data-act="buy" disabled={owned || busy !== null || !payOk} onClick={() => (s.shopConfirm.value = id)}>
                {owned ? T.owned : busy === id ? T.busy : !payOk ? (st.purchases === 'loading' ? T.loading : T.unavailable) : !shop.testMode ? REAL_PRICE_LABEL[id] : id === 'membership' && mem.active ? `${T.extend} · ${REAL_PRICE_LABEL[id]}` : T.mockPrice(REAL_PRICE_LABEL[id])}
              </button>
            </div>
          );
        })}
        <div class="shop-sec">{T.adSection}</div>
        <div class="shop-card ad" data-product="ad">
          <div class="shop-main">
            <div class="shop-name">
              {T.adDiamonds(SHOP_RULES.ads.diamonds)}
              {shop.testMode ? <span class="test-tag">TEST</span> : null}
            </div>
            <div id="ad-left" class="shop-desc muted">
              {!adOk ? (st.ads === 'loading' ? T.loading : T.adUnavailable) : ad.rollback ? ECONOMY_TEXT.rollback : ad.left > 0 ? T.adLeft(ad.left, SHOP_RULES.ads.dailyLimit) : T.adNone}
            </div>
          </div>
          <button id="ad-diamonds" class="btn shop-btn" disabled={ad.left <= 0 || busy !== null || !adOk} onClick={() => void scmd.watchAd('diamonds')}>
            {busy === 'ad:diamonds' ? T.busy : '▶'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Satın alma onay penceresi (Görev 18). */
function ShopConfirm({ s, scmd, shop }: Ctx) {
  const id = s.shopConfirm.value;
  if (!id) return null;
  const T = SHOP_TEXT;
  const close = (): void => {
    s.shopConfirm.value = null;
  };
  const ok = (): void => {
    close();
    if (isReal(id)) void scmd.buyReal(id);
    else scmd.buy(id);
  };
  return (
    <div class="modal-backdrop">
      <div id="shop-confirm" class="modal" role="dialog" aria-modal="true" aria-labelledby="shop-confirm-title">
        <div id="shop-confirm-title" class="modal-title">
          {T.confirmTitle}
        </div>
        <div class="modal-sub">
          <b>{T.products[id].name}</b>
        </div>
        <div class="modal-sub muted">{isReal(id) ? (shop.testMode ? T.confirmReal(REAL_PRICE_LABEL[id]) : T.confirmStore) : T.confirmDiamonds(shop.shop.price(id))}</div>
        {isReal(id) && shop.testMode ? <div class="test-banner">{T.testMode}</div> : null}
        <div class="modal-actions">
          <button id="shop-cancel" class="btn wide" onClick={close}>
            {T.cancel}
          </button>
          <button id="shop-ok" class="btn primary wide" onClick={ok}>
            {T.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Dönüş ekranı (Görev 8): ödül yüklemede uygulanmıştır; "Topla" yalnızca özeti kapatır. */
function OfflineModal({ s, scmd, shop }: Ctx) {
  const r = s.offline.value;
  if (!r) return null;
  s.shopVersion.value;
  const ad = shop.shop.adStatus(shop.now());
  const busy = s.shopBusy.value;
  const T = OFFLINE_TEXT;
  const best = r.bestRarity;
  const extra = [r.equipped > 0 ? `${r.equipped} ${T.equipped}` : '', r.sold > 0 ? `${r.sold} ${T.sold}` : ''].filter(Boolean).join(' · ');
  return (
    <div class="modal-backdrop">
      <div id="offline-modal" class="modal" role="dialog" aria-modal="true" aria-labelledby="offline-title">
        <div id="offline-title" class="modal-title">
          {T.title}
        </div>
        <div class="modal-sub">
          {T.away}: <b id="offline-time">{formatDuration(r.elapsedMs)}</b>
        </div>
        <div class="modal-sub muted">{T.fought(r.farmStage, zoneForStage(r.farmStage).name)}</div>
        <div class="reward-rows">
          <div class="reward">
            <span class="coin big" />
            <span class="reward-label">{T.gold}</span>
            <span id="offline-gold" class="reward-val">
              +{formatNum(r.gold)}
            </span>
          </div>
          <div class="reward">
            <span class="reward-ico">◆</span>
            <span class="reward-label">
              {T.items}
              {extra ? <small class="muted"> ({extra})</small> : null}
            </span>
            <span id="offline-items" class="reward-val">
              {r.items}
            </span>
          </div>
          {r.xp > 0 ? (
            <div class="reward">
              <span class="reward-ico xp">✦</span>
              <span class="reward-label">
                {T.xp}
                {r.levels > 0 ? <small class="muted"> ({T.levels(r.levels)})</small> : null}
              </span>
              <span id="offline-xp" class="reward-val">
                +{formatNum(r.xp)}
              </span>
            </div>
          ) : null}
          {best ? (
            <div class="reward">
              <span class="reward-ico" style={{ color: RARITY_DEFS[best].color }}>
                ★
              </span>
              <span class="reward-label">{T.best}</span>
              <span class="reward-val" style={{ color: RARITY_DEFS[best].color }}>
                {RARITY_NAMES[best]}
              </span>
            </div>
          ) : null}
        </div>
        {r.doubled ? (
          <div id="offline-doubled" class="modal-sub doubled">
            {SHOP_TEXT.doubled}
          </div>
        ) : ad.left > 0 && s.storeStatus.value.ads === 'ready' ? (
          <button id="offline-ad" class="btn wide ad-btn" disabled={busy !== null} onClick={() => void scmd.watchAd('offlineDouble')}>
            {busy === 'ad:offlineDouble' ? SHOP_TEXT.busy : SHOP_TEXT.adDouble(ad.left)}
            {shop.testMode ? <span class="test-tag">TEST</span> : null}
          </button>
        ) : null}
        <button id="offline-collect" class="btn primary wide" disabled={busy !== null} onClick={() => (s.offline.value = null)}>
          {T.collect}
        </button>
      </div>
    </div>
  );
}

const TABS: { id: Tab; label: string; icon: NavIconId }[] = [
  { id: 'battle', label: 'Savaş', icon: 'battle' },
  { id: 'inventory', label: 'Envanter', icon: 'inventory' },
  { id: 'skills', label: 'Yetenek', icon: 'skills' },
  { id: 'quests', label: ECONOMY_TEXT.tab, icon: 'quests' },
  { id: 'shop', label: SHOP_TEXT.tab, icon: 'shop' },
  { id: 'settings', label: 'Ayarlar', icon: 'settings' },
];

function Nav({ s }: Ctx) {
  const tab = s.tab.value;
  const full = s.bagCount.value >= s.bagCapacity.value && s.bagCapacity.value > 0;
  return (
    <nav class="nav">
      {TABS.map((t) => (
        <button
          key={t.id}
          class={`nav-btn${tab === t.id ? ' active' : ''}`}
          data-tab={t.id}
          aria-pressed={tab === t.id}
          onClick={() => {
            s.tab.value = t.id;
            s.selected.value = null;
          }}
        >
          <NavIcon id={t.icon} />
          <span>{t.label}</span>
          {t.id === 'inventory' && full ? <span class="badge">!</span> : null}
          {t.id === 'skills' && s.skillPoints.value > 0 ? <span class="badge pts">{s.skillPoints.value}</span> : null}
          {t.id === 'quests' && s.pendingRewards.value > 0 ? <span class="badge pts">{s.pendingRewards.value}</span> : null}
          {t.id === 'shop' && s.shopPending.value > 0 ? <span class="badge pts">{s.shopPending.value}</span> : null}
        </button>
      ))}
    </nav>
  );
}

function App(ctx: Ctx) {
  const tab = ctx.s.tab.value;
  return (
    <div class="app">
      <IconDefs />
      <Hud {...ctx} />
      <ZoneCardView {...ctx} />
      <Toasts {...ctx} />
      {tab === 'inventory' ? <InventoryScreen {...ctx} /> : null}
      {tab === 'skills' ? <SkillsScreen {...ctx} /> : null}
      {tab === 'quests' ? <QuestsScreen {...ctx} /> : null}
      {tab === 'shop' ? <ShopScreen {...ctx} /> : null}
      {tab === 'settings' ? <SettingsScreen {...ctx} /> : null}
      {tab === 'battle' ? <TipCard {...ctx} /> : null}
      <Nav {...ctx} />
      <OfflineModal {...ctx} />
      <ShopConfirm {...ctx} />
      <ExitConfirm {...ctx} />
    </div>
  );
}

/** UI'yi `root` içine bağla. Döner: kaldırma fonksiyonu. */
export function mountUi(
  root: HTMLElement,
  s: UiState,
  src: UiSource,
  cmd: UiCommands,
  econ: EconomySource,
  scmd: ShopCommands,
  shop: ShopSource,
  plat: PlatformUi = { exit: () => {} },
): () => void {
  const host = document.createElement('div');
  host.id = 'ui-app';
  root.appendChild(host);
  render(<App s={s} src={src} cmd={cmd} econ={econ} scmd={scmd} shop={shop} plat={plat} />, host);
  return () => {
    render(null, host);
    host.remove();
  };
}
