/**
 * Playwright duman testi (TD-12). Kullanım: önce `npm run build && npm run preview`, sonra
 *   node tools/smoke.cjs [url] [çıktı-klasörü]
 * Konsol hatası yoksa, sahne çiziliyorsa ve kalite değişimi pixelRatio/gölgeyi değiştiriyorsa 0 ile çıkar.
 */
const { chromium } = require('playwright');

const url = process.argv[2] ?? 'http://localhost:4173/?debug';
const outDir = process.argv[3] ?? '.';

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(url);
  await page.waitForFunction(() => window.__game && window.__game.loop.tickCount > 5, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/smoke-medium.png` });

  const read = () =>
    page.evaluate(() => {
      const r = window.__game.renderer.three;
      // Görev 15 + görsel kalite aşama 1: post-fx (medium derecelendirme, high bloom), blob gölge (yalnız low),
      // CSS vinyet (yalnız low), ateş nokta ışıkları (low 0), atmosfer örnek sayısı (kalite bütçesi).
      const g = window.__game;
      const vig = document.getElementById('vignette');
      const atmo = g.arena.atmosphere.reduce((s, m) => s + (m.visible ? m.geometry.instanceCount : 0), 0);
      return { pr: r.getPixelRatio(), shadow: r.shadowMap.enabled, calls: r.info.render.calls, fx: !!g.renderer.postFx, mode: g.renderer.post.mode, blobs: g.view.blobs.count, vig: vig ? getComputedStyle(vig).display : 'none', lights: g.arena.activeFireLights, atmo };
    });
  const results = {};
  for (const q of ['low', 'medium', 'high']) {
    await page.click(`button[data-quality="${q}"]`);
    await page.waitForTimeout(700);
    results[q] = await read();
  }
  await page.screenshot({ path: `${outDir}/smoke-high.png` });
  // Post-fx SwiftShader'da kareyi çok yavaşlatır (aşama 1'den beri medium'da da derecelendirme geçişi var)
  // → UI adımları low'da sürer (composer yok).
  await page.click('button[data-quality="low"]');
  await page.waitForTimeout(300);

  // Savaş sunumu (Görev 5): sim olayları görünüme ulaşıyor mu?
  await page.waitForFunction(() => window.__game.combat.counters.hits > 3 && window.__game.combat.counters.kills > 0, null, { timeout: 30000 });
  const combat = await page.evaluate(() => {
    const g = window.__game;
    return { hits: g.combat.counters.hits, views: g.view.inUse, pool: g.view.pool.length, numbers: g.view.numbers.pool.active, gold: g.combat.inventory.gold, cp: g.combat.heroPower };
  });
  results.combat = combat;

  // UI kabuğu (Görev 7): HUD görünür + sim ile tutarlı, envanter açılır, taşma yok, dokunma hedefleri ≥44 px.
  const inViewport = () =>
    page.evaluate(() => {
      const bad = [];
      for (const el of document.querySelectorAll('#ui-app *')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || el.closest('.bag')) continue;
        if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) bad.push(el.className || el.tagName);
      }
      const small = [...document.querySelectorAll('#ui-app button')]
        .map((b) => b.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.width < 43.5 || r.height < 43.5)).length;
      return { bad: bad.slice(0, 5), small, scrollW: document.documentElement.scrollWidth };
    });
  const hud = await page.evaluate(() => {
    const g = window.__game;
    const vis = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    return {
      visible: vis('#hud') && vis('#hud-hp') && vis('#hud-gold') && vis('#hud-cp') && vis('.nav'),
      stage: document.querySelector('#hud-stage').textContent,
      cpMatches: g.ui.cp.value === g.combat.heroPower,
    };
  });
  hud.layout = await inViewport();
  await page.click('button[data-tab="inventory"]');
  await page.waitForSelector('.inv-screen', { timeout: 3000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/smoke-inventory.png` });
  const inv = await page.evaluate(() => ({
    slots: document.querySelectorAll('.inv-screen .slot').length,
    bag: document.querySelectorAll('.inv-screen .bag .cell').length,
    count: window.__game.combat.inventory.count,
  }));
  const firstCell = await page.$('.inv-screen .cell:not(.empty)');
  if (firstCell) {
    await firstCell.click();
    await page.waitForSelector('.detail', { timeout: 2000 });
    await page.screenshot({ path: `${outDir}/smoke-detail.png` });
    inv.detail = true;
  }
  inv.layout = await inViewport();
  results.ui = { hud, inv };

  // İlerleme (Görev 9): HUD seviye + XP barı; kuşanılmış eşyada "Geliştir" → altın azalır, CP artar.
  await page.waitForFunction(() => window.__game.combat.inventory.equippedList().some(Boolean), null, { timeout: 30000 });
  if (await page.$('.detail')) await page.click('.detail .close');
  const prog = await page.evaluate(() => {
    const g = window.__game;
    g.combat.inventory.addGold(1e6);
    return {
      levelText: document.querySelector('#hud-level').textContent,
      level: g.combat.hero.level,
      xpBar: !!document.querySelector('#hud-xp'),
    };
  });
  await page.waitForTimeout(200);
  await page.click('.inv-screen .slots .cell:not(.empty)');
  await page.waitForSelector('.detail [data-act="upgrade"]', { timeout: 2000 });
  const pre = await page.evaluate(() => ({ gold: window.__game.combat.inventory.gold, cp: window.__game.combat.heroPower }));
  await page.click('.detail [data-act="upgrade"]');
  await page.waitForTimeout(150);
  await page.click('.detail [data-act="upgrade"]');
  await page.waitForTimeout(300);
  const post = await page.evaluate(() => ({
    gold: window.__game.combat.inventory.gold,
    cp: window.__game.combat.heroPower,
    uiCp: window.__game.ui.cp.value,
    title: document.querySelector('.detail-name').textContent,
  }));
  await page.screenshot({ path: `${outDir}/smoke-upgrade.png` });
  prog.layout = await inViewport();
  prog.pre = pre;
  prog.post = post;
  results.progress = prog;

  // Yetenekler (Görev 10): sekmede öğren → puan azalır + CP artar; savaşta skill:cast + VFX karesi.
  if (await page.$('.detail')) await page.click('.detail .close');
  await page.evaluate(() => {
    const g = window.__game;
    g.skillCasts = [];
    g.bus.on('skill:cast', (p) => g.skillCasts.push(p.skill));
    // Seviye 6'ya kadar XP (pasiflerin ikinci kademesi açılsın).
    while (g.combat.hero.level < 6) g.combat.gainXp(g.combat.heroXpNext - g.combat.heroXp);
  });
  await page.click('button[data-tab="skills"]');
  await page.waitForSelector('.skills-screen', { timeout: 3000 });
  const sk0 = await page.evaluate(() => ({ pts: window.__game.combat.skillPoints, cp: window.__game.combat.heroPower, uiPts: Number(document.querySelector('#skill-points').textContent) }));
  await page.click('.skill-node[data-skill="cleave"] [data-act="learn"]');
  await page.waitForTimeout(120);
  await page.click('.skill-node[data-skill="bladeMastery"] [data-act="learn"]');
  await page.waitForTimeout(120);
  await page.click('.skill-node[data-skill="shadowStrike"] [data-act="learn"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/smoke-skills.png` });
  const sk1 = await page.evaluate(() => ({
    pts: window.__game.combat.skillPoints,
    cp: window.__game.combat.heroPower,
    uiCp: window.__game.ui.cp.value,
    uiPts: Number(document.querySelector('#skill-points').textContent),
    ranks: window.__game.combat.skills.toJSON(),
  }));
  const skLayout = await inViewport();
  await page.click('button[data-tab="battle"]');
  await page.waitForFunction(() => window.__game.skillCasts.length > 0 && document.querySelector('#hud-skills'), null, { timeout: 20000 });
  // VFX karesi: parçacıklar çizilirken yakala.
  await page.waitForFunction(() => window.__game.view.vfx.drawCount > 25, null, { timeout: 20000, polling: 16 });
  await page.screenshot({ path: `${outDir}/smoke-skill-vfx.png` });
  const skCombat = await page.evaluate(() => ({
    casts: window.__game.skillCasts.slice(0, 6),
    counted: window.__game.combat.counters.skillCasts,
    vfx: window.__game.view.vfx.drawCount,
    hudIcons: document.querySelectorAll('#hud-skills .skill-cd').length,
  }));
  results.skills = { sk0, sk1, layout: skLayout, combat: skCombat };

  // Ses (Görev 16): ilk tıklamadan sonra bağlam running, bölge müziği çalıyor, sfx çalındı; ayarlar UI'den
  // değişir ve kayda girer; sekme gizlenince bağlam askıya alınır, görünür olunca sürer.
  await page.waitForTimeout(500);
  const au0 = await page.evaluate(() => {
    const a = window.__game.audio;
    return { state: a.backend.state, music: a.backend.currentMusic, played: a.director.played, bytes: a.backend.bytes };
  });
  await page.click('button[data-tab="settings"]');
  await page.waitForTimeout(150);
  await page.click('#audio-mute');
  const muted = await page.evaluate(() => ({ muted: window.__game.audio.settings.muted, slider: document.querySelector('#audio-music').disabled }));
  await page.click('#audio-mute');
  await page.fill('#audio-music', '35');
  await page.waitForTimeout(100);
  const auLayout = await inViewport();
  const auSave = await page.evaluate(async () => (await window.__game.saves.saveNow()).settings.audio);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(300);
  const hiddenState = await page.evaluate(() => window.__game.audio.backend.state);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(300);
  const visibleState = await page.evaluate(() => window.__game.audio.backend.state);
  await page.click('button[data-tab="battle"]');
  results.audio = { au0, muted, auSave, hiddenState, visibleState, layout: auLayout };

  // Ekonomi (Görev 17): Görevler sekmesi açılır, giriş ödülü alınır (elmas artar), 5 görev satırı görünür,
  // tamamlanan görev alınır; saat bir gün ileri → yeni giriş ödülü; geri alınınca koruma mesajı.
  await page.click('button[data-tab="quests"]');
  await page.waitForSelector('.quests-screen', { timeout: 3000 });
  const ec0 = await page.evaluate(() => ({
    diamonds: window.__game.economy.diamonds,
    hud: document.querySelector('#hud-diamonds').textContent,
    rows: document.querySelectorAll('.quest').length,
    days: document.querySelectorAll('.login-day').length,
    claimable: !document.querySelector('#login-claim').disabled,
    badge: !!document.querySelector('button[data-tab="quests"] .badge'),
  }));
  await page.click('#login-claim');
  await page.waitForTimeout(150);
  await page.evaluate(() => window.__game.economy.record('upgrade', 3, Date.now()));
  await page.waitForTimeout(100);
  await page.click('.quest[data-quest="forge"] [data-act="claim-quest"]');
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${outDir}/smoke-quests.png` });
  const ec1 = await page.evaluate(() => ({
    diamonds: window.__game.economy.diamonds,
    hud: Number(document.querySelector('#hud-diamonds').textContent),
    claimDisabled: document.querySelector('#login-claim').disabled,
    forgeClaimed: document.querySelector('.quest[data-quest="forge"]').classList.contains('claimed'),
    toast: [...document.querySelectorAll('.toast-title')].map((t) => t.textContent),
  }));
  const ecLayout = await inViewport();
  const ec2 = await page.evaluate(async () => {
    const g = window.__game;
    g.econClock.offsetMs = 86400000;
    await new Promise((r) => setTimeout(r, 200));
    const before = g.economy.diamonds;
    const r = g.commands.claimLogin();
    await new Promise((r) => setTimeout(r, 100));
    g.econClock.offsetMs = 0;
    g.ui.econVersion.value++;
    await new Promise((r) => setTimeout(r, 100));
    return { ok: r.ok, day: r.day, gained: g.economy.diamonds - before, rollback: document.querySelector('#login-claim').textContent, disabled: document.querySelector('#login-claim').disabled, saved: (await g.saves.saveNow()).economy.diamonds };
  });
  await page.click('button[data-tab="battle"]');
  results.economy = { ec0, ec1, ec2, layout: ecLayout };

  // Mağaza (Görev 18): sekme açılır, TEST MODU görünür, elmasla sandık alınır (elmas azalır, eşya gelir),
  // mock üyelik alınır (gecikmeli; durum + 24 sa çevrimdışı sınırı), 2× hız HUD göstergesi, taşma yok.
  await page.evaluate(() => window.__game.economy.addDiamonds(500));
  await page.click('button[data-tab="shop"]');
  await page.waitForSelector('.shop-screen', { timeout: 3000 });
  await page.waitForTimeout(200);
  const sh0 = await page.evaluate(() => ({
    diamonds: window.__game.economy.diamonds,
    uid: window.__game.combat.loot.nextItemUid,
    test: document.querySelector('#shop-test')?.textContent ?? '',
    cards: document.querySelectorAll('.shop-card').length,
  }));
  await page.click('.shop-card[data-product="chest"] [data-act="buy"]');
  await page.waitForSelector('#shop-confirm', { timeout: 2000 });
  await page.screenshot({ path: `${outDir}/smoke-shop-confirm.png` });
  await page.click('#shop-ok');
  await page.waitForTimeout(200);
  await page.click('.shop-card[data-product="speed"] [data-act="buy"]');
  await page.click('#shop-ok');
  await page.waitForTimeout(200);
  await page.click('.shop-card[data-product="membership"] [data-act="buy"]');
  await page.click('#shop-ok');
  await page.waitForFunction(() => !!document.querySelector('#member-status'), null, { timeout: 5000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/smoke-shop.png` });
  const sh1 = await page.evaluate(async () => {
    const g = window.__game;
    return {
      diamonds: g.economy.diamonds,
      uid: g.combat.loot.nextItemUid,
      member: g.shop.memberActive(Date.now()),
      memberText: document.querySelector('#member-status').textContent,
      cap: g.offlineCap(),
      speedHud: document.querySelector('#hud-speed')?.textContent ?? '',
      steps: g.shop.stepsPerTick(Date.now()),
      toast: [...document.querySelectorAll('.toast-title')].map((t) => t.textContent),
      saved: (await g.saves.saveNow()).shop,
    };
  });
  const shLayout = await inViewport();
  await page.click('button[data-tab="battle"]');
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${outDir}/smoke-speed-hud.png` });
  results.shop = { sh0, sh1, layout: shLayout };

  // Kayıt (Görev 8): kaydet → yenile → altın/CP korunuyor; dönüş ekranı açılır/kapanır.
  const before = await page.evaluate(async () => {
    const g = window.__game;
    const cp = g.combat.heroPower;
    const d = await g.saves.saveNow();
    return { gold: d.inventory.gold, cp, kind: g.saves.store.kind, uid: d.loot.nextItemUid, skills: JSON.stringify(d.skills) };
  });
  await page.reload();
  await page.waitForFunction(() => window.__game && window.__game.loop.tickCount > 0, null, { timeout: 15000 });
  const after = await page.evaluate(() => {
    const g = window.__game;
    return { gold: g.combat.inventory.gold, cp: g.combat.heroPower, uid: g.combat.loot.nextItemUid, modal: !!document.querySelector('#offline-modal'), skills: JSON.stringify(g.combat.skills.toJSON()), audioMusic: g.audio.settings.music, audioState: g.audio.backend.state, diamonds: g.economy.diamonds };
  });
  await page.evaluate(() => window.__game.grantOffline(3 * 3600 + 12 * 60));
  await page.waitForSelector('#offline-modal', { timeout: 3000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/smoke-offline.png` });
  const offline = await page.evaluate(() => ({
    xp: document.querySelector('#offline-xp')?.textContent ?? '',
    time: document.querySelector('#offline-time').textContent,
    gold: document.querySelector('#offline-gold').textContent,
    items: Number(document.querySelector('#offline-items').textContent),
    goldNow: window.__game.combat.inventory.gold,
  }));
  offline.layout = await inViewport();
  // Görev 18: ödüllü reklam (mock) → çevrimdışı ödül 2×, günlük hak tüketilir.
  const adBefore = await page.evaluate(() => ({ gold: window.__game.combat.inventory.gold, used: window.__game.shop.adStatus(Date.now()).used }));
  await page.click('#offline-ad');
  await page.waitForSelector('#offline-doubled', { timeout: 5000 });
  offline.ad = await page.evaluate((b) => ({ gained: window.__game.combat.inventory.gold - b.gold, used: window.__game.shop.adStatus(Date.now()).used - b.used, btn: !!document.querySelector('#offline-ad') }), adBefore);
  await page.click('#offline-collect');
  await page.waitForTimeout(200);
  offline.closed = !(await page.$('#offline-modal'));
  results.save = { before, after, offline };

  // Bölgeler (Görev 11): ?stage=11 → Karanlık Orman arenası + HUD bölge adı; 10 → 11 geçişi (kararma + kart).
  const zonePage = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
  zonePage.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  zonePage.on('pageerror', (e) => errors.push(String(e)));
  const base = url.split('?')[0];
  await zonePage.goto(`${base}?debug&stage=11&seed=4`);
  await zonePage.waitForFunction(() => window.__game && window.__game.combat.wave > 0, null, { timeout: 15000 });
  await zonePage.waitForTimeout(400);
  await zonePage.screenshot({ path: `${outDir}/smoke-zone-card.png` });
  await zonePage.waitForTimeout(2600);
  await zonePage.screenshot({ path: `${outDir}/smoke-zone-forest.png` });
  const forest = await zonePage.evaluate(() => {
    const g = window.__game;
    return { arena: g.arena.def.id, zone: g.combat.zoneId, hud: document.querySelector('#hud-zone').textContent, props: g.arena.props.map((m) => m.name).join(','), calls: g.renderer.three.info.render.calls };
  });
  forest.layout = await zonePage.evaluate(() => document.documentElement.scrollWidth);
  // Geçiş: aşama 10 boss'u güçlü kahramanla → 11.
  await zonePage.goto(`${base}?debug&stage=10&seed=4`);
  await zonePage.waitForFunction(() => window.__game && window.__game.combat.wave > 0, null, { timeout: 15000 });
  await zonePage.waitForTimeout(2800);
  await zonePage.screenshot({ path: `${outDir}/smoke-zone-ash-boss.png` });
  const ashArena = await zonePage.evaluate(() => {
    const g = window.__game;
    g.zoneEvents = [];
    g.bus.on('zone:enter', (p) => g.zoneEvents.push(p.zone));
    g.combat.setHeroLevel(300);
    return { arena: g.arena.def.id, hud: document.querySelector('#hud-zone').textContent };
  });
  await zonePage.waitForFunction(() => window.__game.transition.phase === 'out' && window.__game.transition.fade > 0.4, null, { timeout: 40000, polling: 16 });
  // Kartı ekran görüntüsünden önce oku (SwiftShader'da 2× görüntü saniyeler sürer, kart süresi dolabilir).
  const fadeCard = await zonePage.evaluate(() => document.querySelector('#zone-card .zone-card-name')?.textContent ?? '');
  await zonePage.screenshot({ path: `${outDir}/smoke-zone-fade.png` });
  await zonePage.waitForFunction(() => !window.__game.transition.active, null, { timeout: 5000 });
  await zonePage.waitForTimeout(150);
  await zonePage.screenshot({ path: `${outDir}/smoke-zone-transition.png` });
  const trans = await zonePage.evaluate(() => {
    const g = window.__game;
    return { arena: g.arena.def.id, events: g.zoneEvents, hud: document.querySelector('#hud-zone').textContent, fov: g.rig.camera.fov };
  });
  trans.card = fadeCard;
  // Zindan (Görev 12): ?stage=21 → zindan arenası + HUD adı. Görev 22: Sv 1 kahraman 21'de art arda ölüp geri
  // çekileceğinden (ormana döner) güçlü kahramanla (?level=300).
  await zonePage.goto(`${base}?debug&stage=21&seed=4&level=300`);
  await zonePage.waitForFunction(() => window.__game && window.__game.combat.wave > 0, null, { timeout: 15000 });
  await zonePage.waitForTimeout(3000);
  await zonePage.screenshot({ path: `${outDir}/smoke-zone-dungeon.png` });
  const dungeon = await zonePage.evaluate(() => {
    const g = window.__game;
    return { arena: g.arena.def.id, zone: g.combat.zoneId, hud: document.querySelector('#hud-zone').textContent, props: g.arena.props.map((m) => m.name).join(','), calls: g.renderer.three.info.render.calls };
  });
  dungeon.layout = await zonePage.evaluate(() => document.documentElement.scrollWidth);
  results.zones = { forest, ashArena, trans, dungeon };
  // Boss Arenası (Görev 13): ?stage=40 → ritüel arena, Kül Tacı, HUD boss barı; güçlü kahramanla (?level=5000; Görev 21 dengesi) faz geçişi.
  await zonePage.goto(`${base}?debug&stage=40&seed=4&level=5000`);
  await zonePage.waitForFunction(() => window.__game && window.__game.combat.wave > 0, null, { timeout: 15000 });
  // Görev 15: boss girişinde kamera sinematiği (bossIntro) → kamera–odak uzaklığı kısalır, sonra eski haline döner.
  const camDist = () => {
    const r = window.__game.rig;
    const c = r.camera.position;
    return { active: r.cueActive('bossIntro'), weight: r.cine.weight, dist: Math.hypot(c.x - r.focus.x, c.y - r.focus.y, c.z - r.focus.z), fov: r.camera.fov };
  };
  // Faz olaylarını baştan dinle (güçlü kahraman giriş beklenirken faz atlatabilir).
  await zonePage.evaluate(() => {
    const g = window.__game;
    g.phaseEvents = [];
    g.bus.on('boss:phase', (p) => g.phaseEvents.push(p.phase));
    g.introPhaseText = document.querySelector('#hud-boss-phase')?.textContent ?? '';
  });
  await zonePage.waitForFunction(() => window.__game.rig.cueActive('bossIntro') && window.__game.rig.cine.weight > 0.5, null, { timeout: 8000, polling: 30 });
  const introCam = await zonePage.evaluate(camDist);
  introCam.phaseText = await zonePage.evaluate(() => window.__game.introPhaseText);
  await zonePage.screenshot({ path: `${outDir}/smoke-boss-intro.png` });
  // Dinlenme ölçümü ipucu ağırlığı 0 olduğu aynı tick'te alınır (faz zoom-punch'ı araya girebilir).
  const restCam = await (
    await zonePage.waitForFunction(
      () => {
        const r = window.__game.rig;
        if (r.cine.weight !== 0) return false;
        const c = r.camera.position;
        return { active: r.cueActive('bossIntro'), weight: 0, dist: Math.hypot(c.x - r.focus.x, c.y - r.focus.y, c.z - r.focus.z), fov: r.camera.fov };
      },
      null,
      { timeout: 15000, polling: 30 },
    )
  ).jsonValue();
  results.bossIntro = { introCam, restCam };
  await zonePage.waitForTimeout(1000);
  await zonePage.screenshot({ path: `${outDir}/smoke-boss-arena.png` });
  const boss = await zonePage.evaluate(() => {
    const g = window.__game;
    const v = [...g.view.byUid.values()][0];
    const out = {
      arena: g.arena.def.id,
      zone: g.combat.zoneId,
      hud: document.querySelector('#hud-zone').textContent,
      props: g.arena.props.map((m) => m.name).join(','),
      enemy: v ? v.id : null,
      bar: !!document.querySelector('#hud-boss .boss-bar-fill'),
      phaseText: document.querySelector('#hud-boss-phase')?.textContent ?? '',
      calls: g.renderer.three.info.render.calls,
      tris: g.renderer.three.info.render.triangles,
    };
    return out;
  });
  boss.layout = await zonePage.evaluate(() => document.documentElement.scrollWidth);
  await zonePage.waitForFunction(() => window.__game.phaseEvents.length >= 1, null, { timeout: 40000, polling: 50 });
  await zonePage.waitForTimeout(500);
  await zonePage.screenshot({ path: `${outDir}/smoke-boss-phase.png` });
  const phase = await zonePage.evaluate(() => {
    const g = window.__game;
    const v = [...g.view.byUid.values()][0];
    return { events: g.phaseEvents.slice(), text: document.querySelector('#hud-boss-phase')?.textContent ?? '', clip: v ? v.anim.clip : null, glow: v ? v.phase : -1 };
  });
  results.boss = { boss, phase };

  // Nadirlik VFX (Görev 14): debug ile eşya ver → düşme sütunu + aura + Mythic rün shader'ı.
  await zonePage.goto(`${base}?debug&stage=3&seed=4`);
  await zonePage.waitForFunction(() => window.__game && window.__game.view.byUid.size > 0, null, { timeout: 15000 });
  await zonePage.evaluate(() => {
    window.__game.giveItem('legendary', 'chest');
    window.__game.giveItem('mythic', 'weapon');
  });
  await zonePage.waitForTimeout(600);
  await zonePage.screenshot({ path: `${outDir}/smoke-rarity.png` });
  const rarity = await zonePage.evaluate(() => {
    const r = window.__game.view.rarity;
    return { beams: r.beamCount, aura: r.auraRarity, auraVisible: r.aura.visible, mythic: r.mythicActive, particles: r.particles.drawCount, calls: window.__game.renderer.three.info.render.calls };
  });
  results.rarity = rarity;

  // Görev 19: ?q olmadan otomatik kalite (ilk açılış ölçümü), güvenli alan taşması, geri tuşu yığını, 30 FPS kilidi,
  // arka planda render durması.
  await zonePage.goto(`${base}?debug&nosave`);
  await zonePage.waitForFunction(() => window.__game && window.__game.probe, null, { timeout: 15000 });
  const autoStart = await zonePage.evaluate(() => ({ measuring: window.__game.ui.graphics.value.measuring, level: window.__game.renderer.level }));
  await zonePage.waitForFunction(() => window.__game.probe.done, null, { timeout: 30000, polling: 100 });
  const auto = await zonePage.evaluate(() => {
    const g = window.__game;
    return { start: null, level: g.renderer.level, autoLevel: g.graphics.autoLevel, choice: g.graphics.quality, measured: g.probe.measured, ui: g.ui.graphics.value };
  });
  auto.start = autoStart;
  // Güvenli alan: Capacitor SystemBars `css` modunun enjekte ettiği değişkenler (çentik 32 px, hareket çubuğu 24 px).
  await zonePage.evaluate(() => {
    const st = document.documentElement.style;
    st.setProperty('--safe-area-inset-top', '32px');
    st.setProperty('--safe-area-inset-bottom', '24px');
    st.setProperty('--safe-area-inset-left', '0px');
    st.setProperty('--safe-area-inset-right', '0px');
  });
  await zonePage.click('.nav-btn[data-tab="settings"]');
  await zonePage.waitForTimeout(300);
  await zonePage.screenshot({ path: `${outDir}/smoke-safearea.png` });
  const safe = await zonePage.evaluate(() => {
    const rect = (q) => document.querySelector(q)?.getBoundingClientRect() ?? null;
    const bad = [];
    for (const el of document.querySelectorAll('#ui-app *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      // Kaydırılabilir sayfa içeriği (Görev 22: Ayarlar kaydırılır) yalnız yatayda denetlenir.
      const vert = !el.closest('.settings-screen > *');
      if (r.left < -0.5 || r.right > innerWidth + 0.5 || (vert && (r.bottom > innerHeight + 0.5 || r.top < -0.5))) bad.push(el.className || el.tagName);
    }
    const nav = rect('.nav');
    const btn = rect('.nav-btn');
    const sheet = rect('.sheet');
    const hud = rect('.hud');
    return {
      hudTop: hud.top, navBottom: nav.bottom, btnBottom: btn.bottom, btnH: btn.height, sheetBottom: sheet.bottom, navTop: nav.top,
      bad: bad.slice(0, 5), scrollW: document.documentElement.scrollWidth, choices: document.querySelectorAll('[data-choice]').length,
    };
  });
  // Geri tuşu (debug: __game.back + Escape): sayfa → savaş → çıkış onayı → kapat.
  const back = [];
  const backState = () => zonePage.evaluate(() => ({ tab: window.__game.ui.tab.value, exit: !!document.querySelector('#exit-confirm') }));
  await zonePage.evaluate(() => window.__game.back());
  await zonePage.waitForTimeout(100);
  back.push(await backState());
  await zonePage.keyboard.press('Escape');
  await zonePage.waitForTimeout(150);
  back.push(await backState());
  await zonePage.screenshot({ path: `${outDir}/smoke-exit.png` });
  await zonePage.evaluate(() => window.__game.back());
  await zonePage.waitForTimeout(100);
  back.push(await backState());
  // 30 FPS kilidi (Ayarlar).
  await zonePage.click('.nav-btn[data-tab="settings"]');
  await zonePage.waitForTimeout(150);
  await zonePage.click('[data-fps="30"]');
  const cap = await zonePage.evaluate(() => ({ minFrameMs: window.__game.loop.minFrameMs, fpsCap: window.__game.graphics.fpsCap }));
  // Arka plan: gizlenince rAF/render durur, görünür olunca devam.
  const bg = await zonePage.evaluate(async () => {
    const g = window.__game;
    const frames = () => g.renderer.three.info.render.frame;
    let hidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
    const f0 = frames();
    await new Promise((r) => setTimeout(r, 600));
    const stopped = { running: g.loop.isRunning, frames: frames() - f0 };
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    const f1 = frames();
    await new Promise((r) => setTimeout(r, 600));
    return { stopped, resumed: { running: g.loop.isRunning, frames: frames() - f1 } };
  });
  results.platform = { auto, safe, back, cap, bg };

  // Görev 20: web'de mock sağlayıcılar hazır + TEST MODU; Ayarlar'da gizlilik bölümü (politika adresi yer tutucu →
  // devre dışı "yakında"); sağlayıcı "kullanılamaz" durumunda gerçek para / reklam düğmeleri devre dışı.
  await zonePage.click('button[data-tab="settings"]');
  await zonePage.waitForSelector('#settings-privacy', { timeout: 3000 });
  await zonePage.$eval('#settings-privacy', (el) => el.scrollIntoView());
  await zonePage.waitForTimeout(150);
  await zonePage.screenshot({ path: `${outDir}/smoke-privacy.png` });
  const privacy = await zonePage.evaluate(() => {
    const l = document.querySelector('#privacy-link');
    const r = l.getBoundingClientRect();
    return { text: l.textContent, disabled: l.disabled === true, h: r.height, options: !!document.querySelector('#privacy-options'), scrollW: document.documentElement.scrollWidth };
  });
  await zonePage.click('button[data-tab="shop"]');
  await zonePage.waitForSelector('.shop-screen', { timeout: 3000 });
  const storeWeb = await zonePage.evaluate(() => ({
    status: window.__game.ui.storeStatus.value,
    test: document.querySelector('#shop-test')?.textContent ?? '',
    realDisabled: [...document.querySelectorAll('.shop-card.real [data-act="buy"]')].map((b) => b.disabled),
    unavailable: !!document.querySelector('#store-unavailable'),
  }));
  await zonePage.evaluate(() => (window.__game.ui.storeStatus.value = { purchases: 'unavailable', ads: 'unavailable', privacyOptions: false }));
  await zonePage.waitForTimeout(150);
  await zonePage.$eval('#store-unavailable', (el) => el.scrollIntoView());
  await zonePage.screenshot({ path: `${outDir}/smoke-store-unavailable.png` });
  const storeOff = await zonePage.evaluate(() => ({
    realDisabled: [...document.querySelectorAll('.shop-card.real [data-act="buy"]')].map((b) => b.disabled),
    realText: [...document.querySelectorAll('.shop-card.real [data-act="buy"]')].map((b) => b.textContent),
    adDisabled: document.querySelector('#ad-diamonds').disabled,
    adText: document.querySelector('#ad-left').textContent,
    unavailable: document.querySelector('#store-unavailable')?.textContent ?? '',
    scrollW: document.documentElement.scrollWidth,
  }));
  // Devre dışı düğmeye tıklama onay penceresi açmaz.
  await zonePage.click('.shop-card[data-product="starter"] [data-act="buy"]', { force: true, timeout: 2000 }).catch(() => {});
  const confirmOpened = !!(await zonePage.$('#shop-confirm'));
  await zonePage.evaluate(() => (window.__game.ui.storeStatus.value = { purchases: 'ready', ads: 'ready', privacyOptions: false }));
  results.store = { privacy, storeWeb, storeOff, confirmOpened, busy: await zonePage.evaluate(() => window.__game.ui.shopBusy.value) };

  // Görev 22: yeni oyunda ipucu kartı (savaşta, menünün üstünde) → Anladım / kapat; Ayarlar'da otomatik ilerleme;
  // zayıf kahraman art arda ölünce geri çekilir → "İlerle" düğmesi → farm biter.
  await zonePage.goto(`${base}?debug&nosave&seed=3`);
  await zonePage.waitForSelector('#tip-card', { timeout: 20000 });
  const tipA = await zonePage.evaluate(() => {
    const c = document.querySelector('#tip-card').getBoundingClientRect();
    const nav = document.querySelector('.nav').getBoundingClientRect();
    return { id: document.querySelector('#tip-card').dataset.tip, bottom: c.bottom, navTop: nav.top, left: c.left, right: c.right };
  });
  await zonePage.screenshot({ path: `${outDir}/smoke-tip.png` });
  await zonePage.click('#tip-ok');
  await zonePage.waitForTimeout(150);
  const tipB = await zonePage.evaluate(() => ({ seen: [...window.__game.onboarding.toJSON()], cur: window.__game.onboarding.current }));
  if (await zonePage.$('#tip-skip')) await zonePage.click('#tip-skip');
  await zonePage.evaluate(() => window.__game.onboarding.skipAll());
  await zonePage.waitForTimeout(100);
  const tipGone = !(await zonePage.$('#tip-card'));
  await zonePage.click('button[data-tab="settings"]');
  await zonePage.click('#set-auto-advance');
  const autoOff = await zonePage.evaluate(() => window.__game.combat.autoAdvance);
  await zonePage.click('#set-auto-advance');
  const autoOn = await zonePage.evaluate(() => window.__game.combat.autoAdvance);
  await zonePage.click('button[data-tab="battle"]');
  await zonePage.goto(`${base}?debug&stage=8&seed=3&notips`);
  await zonePage.waitForFunction(() => window.__game && window.__game.combat.counters.retreats > 0, null, { timeout: 120000 }).catch(() => {});
  await zonePage.waitForTimeout(200);
  const retreat = await zonePage.evaluate(() => ({ stage: window.__game.combat.stage, farming: window.__game.combat.farming, btn: document.querySelector('#hud-advance')?.textContent ?? '' }));
  await zonePage.screenshot({ path: `${outDir}/smoke-retreat.png` });
  if (retreat.btn) await zonePage.click('#hud-advance');
  retreat.after = await zonePage.evaluate(() => window.__game.combat.farming);
  results.g22 = { tipA, tipB, tipGone, autoOff, autoOn, retreat };
  await browser.close();

  console.log(JSON.stringify({ results, errors }, null, 1));
  const au = results.audio;
  const ec = results.economy;
  const pf = results.platform;
  const st = results.store;
  const g22 = results.g22;
  const ok =
    g22.tipA.id === 'autoBattle' &&
    g22.tipA.bottom <= g22.tipA.navTop &&
    g22.tipA.left >= 0 &&
    g22.tipA.right <= 412 &&
    g22.tipB.seen.includes('autoBattle') &&
    g22.tipGone &&
    g22.autoOff === false &&
    g22.autoOn === true &&
    g22.retreat.stage === 7 &&
    g22.retreat.farming === true &&
    g22.retreat.btn === 'İlerle' &&
    g22.retreat.after === false &&
    errors.length === 0 &&
    st.privacy.disabled &&
    st.privacy.h >= 44 &&
    st.privacy.scrollW <= 412 &&
    !st.privacy.options &&
    st.storeWeb.status.purchases === 'ready' &&
    st.storeWeb.status.ads === 'ready' &&
    st.storeWeb.test.includes('TEST') &&
    !st.storeWeb.unavailable &&
    st.storeOff.realDisabled.every(Boolean) &&
    st.storeOff.adDisabled &&
    st.storeOff.unavailable.length > 0 &&
    st.storeOff.scrollW <= 412 &&
    !st.confirmOpened &&
    st.busy === null &&
    pf.auto.start.measuring === true &&
    pf.auto.choice === 'auto' &&
    ['low', 'medium', 'high'].includes(pf.auto.autoLevel) &&
    pf.auto.level === pf.auto.autoLevel &&
    pf.auto.measured.length >= 1 &&
    pf.auto.ui.measuring === false &&
    pf.safe.hudTop >= 32 &&
    Math.abs(pf.safe.navBottom - 915) < 1 &&
    pf.safe.btnBottom <= 915 - 24 + 0.5 &&
    pf.safe.btnH >= 44 &&
    pf.safe.sheetBottom <= pf.safe.navTop + 0.5 &&
    pf.safe.bad.length === 0 &&
    pf.safe.scrollW <= 412 &&
    pf.safe.choices === 4 &&
    pf.back[0].tab === 'battle' && !pf.back[0].exit &&
    pf.back[1].exit === true &&
    pf.back[2].exit === false &&
    Math.abs(pf.cap.minFrameMs - 1000 / 30) < 0.01 &&
    pf.cap.fpsCap === 30 &&
    pf.bg.stopped.running === false &&
    pf.bg.stopped.frames === 0 &&
    pf.bg.resumed.running === true &&
    pf.bg.resumed.frames > 0 &&
    ec.ec0.rows === 5 &&
    ec.ec0.days === 7 &&
    ec.ec0.claimable === true &&
    ec.ec0.badge === true &&
    ec.ec1.diamonds > ec.ec0.diamonds &&
    ec.ec1.hud === ec.ec1.diamonds &&
    ec.ec1.claimDisabled === true &&
    ec.ec1.forgeClaimed === true &&
    ec.ec1.toast.length > 0 &&
    ec.ec2.ok === true &&
    results.shop.sh0.test.includes('TEST') &&
    results.shop.sh0.cards >= 6 &&
    results.shop.sh1.diamonds < results.shop.sh0.diamonds &&
    results.shop.sh1.uid > results.shop.sh0.uid &&
    results.shop.sh1.member &&
    results.shop.sh1.cap === 24 * 3600 * 1000 &&
    results.shop.sh1.speedHud.startsWith('2×') &&
    results.shop.sh1.steps === 2 &&
    results.shop.sh1.saved.membershipUntil > 0 &&
    results.shop.layout.bad.length === 0 &&
    results.shop.layout.small === 0 &&
    ec.ec2.day === 2 &&
    ec.ec2.disabled === true &&
    ec.ec2.saved === ec.ec1.diamonds + ec.ec2.gained &&
    ec.layout.bad.length === 0 &&
    ec.layout.small === 0 &&
    ec.layout.scrollW <= 412 &&
    results.save.after.diamonds === results.shop.sh1.diamonds &&
    au.au0.state === 'running' &&
    ['ash_village', 'boss'].includes(au.au0.music) &&
    au.au0.played > 0 &&
    au.au0.bytes > 0 &&
    au.muted.muted === true &&
    au.muted.slider === true &&
    au.auSave.music === 0.35 &&
    au.auSave.muted === false &&
    au.hiddenState === 'suspended' &&
    au.visibleState === 'running' &&
    results.save.after.audioMusic === 0.35 &&
    results.save.after.audioState === 'locked' &&
    results.medium.calls > 0 &&
    results.low.shadow === false &&
    results.medium.shadow === true &&
    results.low.pr === 1 &&
    results.high.pr === 2 &&
    results.medium.pr === 1.25 &&
    results.high.fx === true &&
    results.high.mode === 'bloom' &&
    results.medium.fx === true &&
    results.medium.mode === 'grade' &&
    results.low.fx === false &&
    results.low.vig === 'block' &&
    results.medium.vig === 'none' &&
    results.high.vig === 'none' &&
    results.low.lights === 0 &&
    results.medium.lights === 2 &&
    results.high.lights === 4 &&
    results.low.atmo > 0 &&
    results.low.atmo < results.medium.atmo &&
    results.medium.atmo < results.high.atmo &&
    results.low.blobs > 0 &&
    results.medium.blobs === 0 &&
    results.high.blobs === 0 &&
    introCam.active &&
    restCam.dist - introCam.dist > 0.3 &&
    introCam.fov < restCam.fov &&
    combat.hits > 3 &&
    combat.pool > 0 &&
    combat.gold > 0 &&
    hud.visible &&
    hud.cpMatches &&
    hud.layout.bad.length === 0 &&
    hud.layout.small === 0 &&
    hud.layout.scrollW <= 412 &&
    inv.slots === 5 &&
    inv.bag === inv.count &&
    inv.layout.bad.length === 0 &&
    inv.layout.small === 0 &&
    prog.levelText === `Sv ${prog.level}` &&
    prog.xpBar &&
    post.gold < pre.gold &&
    post.cp > pre.cp &&
    post.uiCp === post.cp &&
    / \+2$/.test(post.title) &&
    prog.layout.bad.length === 0 &&
    prog.layout.small === 0 &&
    sk1.pts === sk0.pts - 3 &&
    sk1.uiPts === sk1.pts &&
    sk1.cp > sk0.cp &&
    sk1.uiCp === sk1.cp &&
    sk1.ranks.cleave === 1 &&
    results.skills.layout.bad.length === 0 &&
    results.skills.layout.small === 0 &&
    skCombat.casts.length > 0 &&
    skCombat.counted > 0 &&
    skCombat.hudIcons === 2 &&
    before.skills === after.skills &&
    before.skills.includes('cleave') &&
    before.kind === 'indexeddb' &&
    before.gold > 0 &&
    after.gold >= before.gold &&
    after.cp >= before.cp &&
    after.uid >= before.uid &&
    !after.modal &&
    offline.time === '3 sa 12 dk' &&
    offline.items > 0 &&
    offline.xp.startsWith('+') &&
    offline.goldNow > after.gold &&
    offline.layout.bad.length === 0 &&
    offline.layout.small === 0 &&
    offline.closed &&
    offline.ad.gained > 0 &&
    offline.ad.used === 1 &&
    !offline.ad.btn &&
    forest.arena === 'dark_forest' &&
    forest.zone === 'dark_forest' &&
    forest.hud === 'Karanlık Orman' &&
    forest.props.includes('trees') &&
    forest.layout <= 412 &&
    ashArena.arena === 'graveyard' &&
    ashArena.hud === 'Kül Köyü' &&
    trans.arena === 'dark_forest' &&
    trans.events.join() === 'dark_forest' &&
    trans.hud === 'Karanlık Orman' &&
    trans.card === 'Karanlık Orman' &&
    dungeon.arena === 'dungeon' &&
    dungeon.zone === 'forgotten_dungeon' &&
    dungeon.hud === 'Unutulmuş Zindan' &&
    ['walls', 'arches', 'chains', 'candles', 'flames'].every((n) => dungeon.props.includes(n)) &&
    dungeon.layout <= 412 &&
    boss.arena === 'boss_arena' &&
    boss.zone === 'boss_arena' &&
    boss.hud === 'Boss Arenası' &&
    boss.enemy === 'ash_crown' &&
    boss.bar &&
    introCam.phaseText === 'Faz 1/3' &&
    ['monoliths', 'monolithRunes', 'ritual', 'moon', 'moonHalo'].every((n) => boss.props.includes(n)) &&
    boss.layout <= 412 &&
    phase.events[0] >= 1 &&
    phase.text === `Faz ${phase.events[phase.events.length - 1] + 1}/3` &&
    phase.glow >= 1 &&
    rarity.beams === 2 &&
    rarity.aura === 'mythic' &&
    rarity.auraVisible &&
    rarity.mythic &&
    rarity.particles > 0;
  console.log(ok ? 'SMOKE OK' : 'SMOKE FAIL');
  process.exit(ok ? 0 : 1);
})();
