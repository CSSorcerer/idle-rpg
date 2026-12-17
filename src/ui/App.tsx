/**
 * UI kabuğu (Görev 7, TD-04): HUD, düşme bildirimleri, alt menü, envanter/ekipman ekranı, ayarlar.
 * Okuma: `UiState` sinyalleri + salt-okunur `UiSource`. Yazma: yalnızca `UiCommands`.
 */
import { render } from 'preact';
import { RARITY_DEFS, SLOTS, type SlotId } from '../data/items';
import { OFFLINE_TEXT, PROGRESS_TEXT, RARITY_NAMES, SLOT_NAMES, UI_RULES } from '../data/ui';
import { QUALITY_LEVELS } from '../render/QualitySettings';
import type { Item } from '../sim/items';
import { salvageValue, sellValue } from '../sim/inventory';
import { itemMainValue, itemUpgradeCost, mainValueAt, plusOf } from '../sim/progression';
import { formatDelta, formatDuration, formatNum, formatTimer, itemTitle, rarityColor, rarityName, slotName, sortBag, statLine } from './format';
import { NavIcon, SlotIcon, type NavIconId } from './icons';
import { findItem, type Tab, type UiCommands, type UiSource, type UiState } from './state';
import './ui.css';

interface Ctx {
  s: UiState;
  src: UiSource;
  cmd: UiCommands;
}

function Hud({ s, cmd }: Ctx) {
  const hp = s.hp.value;
  const max = s.maxHp.value;
  const ratio = Math.max(0, Math.min(1, hp / max));
  const boss = s.boss.value;
  return (
    <div id="hud" class="hud">
      <div class="hud-row">
        <div class="hud-chip gold" title="Altın">
          <span class="coin" />
          <span id="hud-gold">{formatNum(s.gold.value)}</span>
        </div>
        <div class={`hud-stage${boss ? ' boss' : ''}`}>
          <div id="hud-stage" class="stage-title">
            {boss ? `BOSS · Aşama ${s.stage.value}` : `Aşama ${s.stage.value}-${Math.max(1, s.wave.value)}`}
          </div>
          {boss ? <div class="boss-timer">{formatTimer(s.bossSecs.value * 1000)}</div> : null}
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
        <span id="hud-level" class="xp-level">{PROGRESS_TEXT.level(s.level.value)}</span>
        <div class="xp-bar" role="progressbar" aria-label="XP" aria-valuenow={s.xp.value} aria-valuemax={s.xpNext.value}>
          <div id="hud-xp" class="xp-fill" style={{ transform: `scaleX(${Math.max(0, Math.min(1, s.xp.value / s.xpNext.value))})` }} />
        </div>
      </div>
      {s.farming.value ? (
        <button class="btn boss-btn" onClick={() => cmd.challengeBoss()}>
          Boss'a meydan oku
        </button>
      ) : null}
    </div>
  );
}

function Toasts({ s }: Ctx) {
  return (
    <div class="toasts" aria-live="polite">
      {s.toasts.value.map((t) => (
        <div key={t.id} class="toast" style={{ borderColor: t.color }}>
          <span class="toast-title" style={{ color: t.color }}>
            {t.text}
          </span>
          <span class="toast-sub">{t.sub}</span>
        </div>
      ))}
    </div>
  );
}

function ItemCell({ item, onClick, selected, slot }: { item: Item | null; onClick: () => void; selected: boolean; slot?: SlotId }) {
  const color = item ? rarityColor(item) : undefined;
  return (
    <button
      class={`cell${item ? '' : ' empty'}${selected ? ' sel' : ''}`}
      style={color ? { borderColor: color, boxShadow: `inset 0 0 12px ${color}55` } : undefined}
      onClick={onClick}
      disabled={!item}
      aria-label={item ? `${rarityName(item)} ${itemTitle(item)}` : slot ? `${SLOT_NAMES[slot]} (boş)` : 'boş'}
      data-uid={item?.uid}
    >
      <span style={color ? { color } : undefined}>
        <SlotIcon slot={item ? item.slot : (slot ?? 'weapon')} />
      </span>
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
          <span class="detail-icon" style={{ color, borderColor: color }}>
            <SlotIcon slot={item.slot} size={34} />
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
            <span>{main.name}</span>
            <b id="detail-main">{main.value}</b>
          </div>
          {item.subs.map((sub) => {
            const l = statLine(sub);
            return (
              <div class="stat" key={sub.stat}>
                <span>{l.name}</span>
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
                Parçala <small>{formatNum(sv.gold)} +{sv.stones}◆</small>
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
          {cost.stones > 0 ? <span class={stoneShort ? 'short' : ''}> +{formatNum(cost.stones)}◆</span> : null}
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
          {s.bagCount.value}/{s.bagCapacity.value} · <span class="stone">◆</span> {formatNum(s.stones.value)}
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

function SettingsScreen({ s, cmd }: Ctx) {
  return (
    <div class="sheet settings-screen">
      <div class="sheet-head">
        <span>Ayarlar</span>
      </div>
      <div class="setting">
        <span>Grafik kalitesi</span>
        <div class="seg">
          {QUALITY_LEVELS.map((q) => (
            <button key={q} class={`btn${s.quality.value === q ? ' primary' : ''}`} onClick={() => cmd.setQuality(q)}>
              {q === 'low' ? 'Düşük' : q === 'medium' ? 'Orta' : 'Yüksek'}
            </button>
          ))}
        </div>
      </div>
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
    </div>
  );
}

function SkillsScreen() {
  return (
    <div class="sheet skills-screen">
      <div class="sheet-head">
        <span>Yetenekler</span>
      </div>
      <div class="muted placeholder">Yakında</div>
    </div>
  );
}

/** Dönüş ekranı (Görev 8): ödül yüklemede uygulanmıştır; "Topla" yalnızca özeti kapatır. */
function OfflineModal({ s }: Ctx) {
  const r = s.offline.value;
  if (!r) return null;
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
        <div class="modal-sub muted">{T.fought(r.farmStage)}</div>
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
        <button id="offline-collect" class="btn primary wide" onClick={() => (s.offline.value = null)}>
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
        </button>
      ))}
    </nav>
  );
}

function App(ctx: Ctx) {
  const tab = ctx.s.tab.value;
  return (
    <div class="app">
      <Hud {...ctx} />
      <Toasts {...ctx} />
      {tab === 'inventory' ? <InventoryScreen {...ctx} /> : null}
      {tab === 'skills' ? <SkillsScreen /> : null}
      {tab === 'settings' ? <SettingsScreen {...ctx} /> : null}
      <Nav {...ctx} />
      <OfflineModal {...ctx} />
    </div>
  );
}

/** UI'yi `root` içine bağla. Döner: kaldırma fonksiyonu. */
export function mountUi(root: HTMLElement, s: UiState, src: UiSource, cmd: UiCommands): () => void {
  const host = document.createElement('div');
  host.id = 'ui-app';
  root.appendChild(host);
  render(<App s={s} src={src} cmd={cmd} />, host);
  return () => {
    render(null, host);
    host.remove();
  };
}
