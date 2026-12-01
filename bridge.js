/* ============================================================
   地球保卫战 · 战役模式桥接脚本
   1) 右上角 ⚙️ 设置按钮（= 暂停），面板里：继续 / 重新开始 / 返回大地图
   2) 通关后在胜利面板里追加「进入下一关」
   3) 胜负上报 + localStorage 存档 + iframe 通信

   只有带 ?from=map 时才生效，单独打开关卡文件不受影响。
   ============================================================ */
window.__campaignBridge = 1;

(function () {
  'use strict';

  if (location.search.indexOf('from=map') < 0) return;

  var KEY = 'earthDefense.campaign.v1';
  var MAX_LEVELS = 13;

  var m = /(\d+)game\.html/i.exec(location.pathname);
  var levelId = m ? parseInt(m[1], 10) : -1;
  var inFrame = (window.self !== window.top);

  var paused = false;
  var resultReported = false;

  function readSave() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeSave(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }
  function post(msg) {
    try { if (inFrame) parent.postMessage(msg, '*'); } catch (e) {}
  }
  function starsFor(lives) {
    if (lives >= 18) return 3;
    if (lives >= 15) return 2;
    if (lives > 0) return 1;
    return 0;
  }
  function getGame() {
    try { return (typeof game !== 'undefined' && game) ? game : null; } catch (e) { return null; }
  }

  // ---------------------------------------------------------------
  //  样式
  // ---------------------------------------------------------------
  var style = document.createElement('style');
  style.textContent = [
    '#campGear{position:fixed;top:10px;right:10px;z-index:9998;width:38px;height:38px;border-radius:10px;',
    'display:flex;align-items:center;justify-content:center;font-size:19px;line-height:1;cursor:pointer;',
    'background:rgba(10,20,14,.80);border:1px solid rgba(255,212,59,.30);',
    'box-shadow:0 4px 16px rgba(0,0,0,.45);backdrop-filter:blur(6px);',
    'transition:transform .15s,border-color .15s;user-select:none;-webkit-user-select:none}',

    '#campGear:hover{transform:scale(1.07);border-color:rgba(255,212,59,.72);',
    'box-shadow:0 6px 22px rgba(255,196,60,.28)}',

    '#campPanel{position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;',
    'background:rgba(3,8,6,.62);backdrop-filter:blur(3px)}',

    '#campPanel.show{display:flex}',

    '.camp-card{width:min(330px,86vw);padding:22px 20px 18px;text-align:center;border-radius:16px;',
    'background:linear-gradient(160deg,rgba(16,32,24,.98),rgba(8,16,12,.98));',
    'border:1px solid rgba(255,212,59,.32);',
    'box-shadow:0 24px 70px rgba(0,0,0,.72);',
    'animation:campPop .2s ease}',

    '@keyframes campPop{0%{transform:scale(.93);opacity:.4}100%{transform:scale(1);opacity:1}}',

    '.camp-title{font-size:20px;font-weight:bold;color:#f4f7ee;letter-spacing:4px;margin-bottom:6px}',

    '.camp-sub{font-size:11px;color:rgba(190,210,190,.55);letter-spacing:1px;',
    'margin-bottom:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',

    '.camp-btn{display:block;width:100%;box-sizing:border-box;margin-top:10px;padding:11px 0;',
    'border-radius:10px;font-family:inherit;font-size:14px;letter-spacing:2px;cursor:pointer;',
    'transition:all .15s;background:rgba(255,255,255,.05);',
    'border:1px solid rgba(255,255,255,.14);color:#dbe8db}',

    '.camp-btn:hover{background:rgba(255,255,255,.10);color:#fff}',

    '.camp-btn.primary{background:linear-gradient(135deg,#57b45f,#2f7a38);',
    'border-color:rgba(120,255,140,.35);color:#fff;font-weight:bold}',

    '.camp-btn.primary:hover{transform:translateY(-1px)}',

    '.camp-btn.danger{border-color:rgba(255,120,120,.40);color:#ffb3b3}',

    '.camp-btn.danger:hover{background:rgba(255,80,80,.14)}',

    /* 给设置按钮腾出右上角 */
    '.hint-bar{right:56px !important}'
  ].join('');
  (document.head || document.documentElement).appendChild(style);

  // ---------------------------------------------------------------
  //  右上角设置按钮 + 面板
  // ---------------------------------------------------------------
  var title = (document.title || '')
    .replace(/^地球保卫战\s*[-·—]\s*/, '')
    .replace(/\s*\[测试版\]\s*$/, '');

  var gear = document.createElement('div');
  gear.id = 'campGear';
  gear.textContent = '⚙️';
  gear.title = '设置 / 暂停';
  gear.addEventListener('click', function (e) {
    e.stopPropagation();
    openPanel();
  });

  var panel = document.createElement('div');
  panel.id = 'campPanel';
  panel.innerHTML =
    '<div class="camp-card">' +
      '<div class="camp-title">暂 停</div>' +
      '<div class="camp-sub">' + title + '</div>' +
      '<button class="camp-btn primary" data-act="resume">继续游戏</button>' +
      '<button class="camp-btn" data-act="restart">重新开始</button>' +
      '<button class="camp-btn danger" data-act="map">返回大地图</button>' +
    '</div>';

  panel.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('.camp-btn') : null;
    if (!btn) {
      if (e.target === panel) closePanel();
      return;
    }
    var act = btn.getAttribute('data-act');
    if (act === 'resume') closePanel();
    else if (act === 'restart') restartLevel();
    else if (act === 'map') backToMap();
  });

  function mount() {
    if (!document.body) { setTimeout(mount, 50); return; }
    document.body.appendChild(gear);
    document.body.appendChild(panel);
  }
  mount();

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && paused) closePanel();
  });

  function openPanel() {
    paused = true;
    panel.classList.add('show');
  }
  function closePanel() {
    paused = false;
    panel.classList.remove('show');
  }

  function restartLevel() {
    closePanel();
    var g = getGame();
    if (g && typeof g.restart === 'function') {
      g.restart();
    } else {
      location.reload();
    }
  }

  // 大地图会告诉我们它在哪（levels/../index.html 或 index.html）
  var bm = /[?&]back=([^&]+)/.exec(location.search);
  var BACK = bm ? decodeURIComponent(bm[1]) : '../index.html';

  function levelLink(id) {
    return id + 'game.html?from=map&back=' + encodeURIComponent(BACK);
  }

  function backToMap() {
    if (inFrame) post({ __src: 'earthDefense', type: 'exit' });
    else location.href = BACK + '?back=1';
  }

  function goNext() {
    if (levelId >= MAX_LEVELS - 1) { backToMap(); return; }
    if (inFrame) post({ __src: 'earthDefense', type: 'next', id: levelId, next: levelId + 1 });
    else location.href = levelLink(levelId + 1);
  }

  // ---------------------------------------------------------------
  //  暂停：包一层 game.update
  // ---------------------------------------------------------------
  function hookGame() {
    var g = getGame();
    if (!g) return null;
    if (!g.__campHooked && typeof g.update === 'function') {
      var orig = g.update;
      g.update = function (dt) {
        if (paused) return;
        return orig.call(this, dt);
      };
      g.__campHooked = true;
    }
    return g;
  }

  // ---------------------------------------------------------------
  //  胜利面板里追加「进入下一关」
  // ---------------------------------------------------------------
  var nextBtn = null;

  function injectNextBtn() {
    if (nextBtn) return;
    var box = document.querySelector('#victoryOverlay .victory-box') ||
              document.querySelector('.victory-box');
    if (!box) return;

    var isLast = (levelId >= MAX_LEVELS - 1);
    nextBtn = document.createElement('button');
    nextBtn.className = 'victory-btn';
    nextBtn.style.cssText = 'display:block;width:100%;box-sizing:border-box;margin-top:12px;';
    nextBtn.textContent = isLast ? '🏆 返回大地图' : '➡ 进入下一关';
    nextBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (isLast) backToMap();
      else goNext();
    });
    box.appendChild(nextBtn);
  }



  // ---------------------------------------------------------------
  //  🏅 成就：关卡内事件统计
  // ---------------------------------------------------------------
  var ST = { kills: 0, bossKills: 0, stunKills: 0, crits: 0, upper: 0, reinfKills: 0, usedAid: false, hooked: false };

  function grant(key) {
    try {
      if (!key) return;
      var sv = readSave();
      sv.ach = sv.ach || {};
      if (sv.ach[key]) return;
      sv.ach[key] = 1;
      writeSave(sv);
      post({ __src: 'earthDefense', type: 'ach', key: key });
      var g = getGame();
      if (g && g.showToast) g.showToast('🏅 成就解锁：' + achName(key));
    } catch (e) {}
  }
  function achName(k) {
    var M = {
      b_wai: '歪贺人', b_tree: '歪树人', b_air: '空军将领', b_dog: '走狗湛', b_alien: '歪星人',
      first_blood: '第一滴血', first_clear: '初战告捷', first_upg: '星之祭坛', first_reinf: '初次召唤',
      noreinf: '自力更生', stun10: '定身罗网', hero6: '拳王', uppercut3: '上勾拳处刑',
      reinf3: '挡我者死', kills100: '百人斩', crit50: '神射手',
      noflaw: '铁壁', clutch1: '险胜', few4: '极简主义', fiveTowers: '塔的艺术家', hardAll: '硬骨头',
      clear5: '森林行者', clear10: '势如破竹', clear13: '全境平定', star3: '三星初现',
      star15: '星光十五', star30: '群星璀璨', codexAll: '图鉴大师', towerCodex: '塔的百科', towers8: '满编'
    };
    return M[k] || k;
  }

  function bossKeyFor(type, levelId) {
    if (type === 'boss_wai') return 'b_wai';
    if (type === 'treeBoss') return 'b_tree';
    if (type === 'bossWaiFeikun') return 'b_air';
    if (type === 'dogBoss') return (levelId >= 12) ? 'b_alien' : 'b_dog';
    return null;
  }

  function hookAch(g) {
    if (ST.hooked) return;
    if (typeof Enemy === 'undefined' || !Enemy.prototype) return;
    ST.hooked = true;

    // 暴击（塔 6 级强化）
    var sv0 = readSave();
    var twLv = ((sv0.upg || {}).tower || 0);
    ST.critOn = twLv >= 6;
    ST.critP = twLv >= 7 ? 0.20 : 0.12;
    ST.critM = twLv >= 7 ? 2.0 : 1.8;
    ST.heroLv6 = (((sv0.upg || {}).hero || 0)) >= 6;
    ST.reinf5 = (((sv0.upg || {}).reinf || 0)) >= 5;

    // 记录是否使用过援兵 / 陨石（用于「自力更生」成就）
    try {
      if (typeof spawnReinforce === 'function' && !spawnReinforce.__hooked) {
        var _origReinf = spawnReinforce;
        window.spawnReinforce = function () { ST.usedAid = true; return _origReinf.apply(this, arguments); };
        window.spawnReinforce.__hooked = true;
      }
      if (typeof castHeroMeteor === 'function' && !castHeroMeteor.__hooked) {
        var _origMeteor = castHeroMeteor;
        window.castHeroMeteor = function () { ST.usedAid = true; return _origMeteor.apply(this, arguments); };
        window.castHeroMeteor.__hooked = true;
      }
    } catch (e) {}

    var origTD = Enemy.prototype.takeDamage;
    Enemy.prototype.takeDamage = function (dmg, type, src) {
      var aliveBefore = (this.alive && this.hp > 0);
      var wasStunned = (this.stunTimer || 0) > 0;
      if (ST.heroLv6 && aliveBefore && g && g.hero && src === g.hero && this.cfg && this.cfg.isBoss && typeof dmg === 'number') {
        dmg = Math.round(dmg * 1.25);
      }
      if (ST.critOn && aliveBefore && src && src.cfg && typeof dmg === 'number') {
        if (Math.random() < (ST.critP || 0.12)) {
          dmg = Math.round(dmg * (ST.critM || 1.8));
          ST.crits++;
          if (ST.crits === 50) grant('crit50');
          if (g && g.addDamageText) g.addDamageText(this.x, this.y - 18, '暴击!', 'true');
        }
      }
      var r = origTD.call(this, dmg, type, src);
      if (aliveBefore && (!this.alive || this.hp <= 0)) {
        ST.kills++;
        if (ST.kills === 1) grant('first_blood');
        if (ST.kills >= 100) grant('kills100');
        if (wasStunned) { ST.stunKills++; if (ST.stunKills >= 10) grant('stun10'); }
        if (this.cfg && this.cfg.isBoss) {
          ST.bossKills++;
          var bk = bossKeyFor(this.type, levelId);
          if (bk) grant(bk);
        }
        // 援兵击杀：附近有援兵就算它的
        try {
          if (g && g.reinforces) {
            for (var i = 0; i < g.reinforces.length; i++) {
              var rf = g.reinforces[i];
              if (!rf || rf.hp <= 0) continue;
              var dd = Math.abs(rf.x - this.x) + Math.abs(rf.y - this.y);
              if (dd < CELL * 1.2) {
                rf.__kills = (rf.__kills || 0) + 1;
                if (rf.__kills >= 3) grant('reinf3');
                break;
              }
            }
          }
        } catch (e) {}
      }
      return r;
    };

    // 上勾拳 / 召唤援兵 / 塔的种类
    try {
      if (g && !g.__toastHooked && typeof g.showToast === 'function') {
        var oToast = g.showToast.bind(g);
        g.showToast = function (msg) {
          if (typeof msg === 'string' && msg.indexOf('上勾拳秒杀') >= 0) {
            ST.upper++;
            if (ST.upper >= 3) grant('uppercut3');
          }
          return oToast(msg);
        };
        g.__toastHooked = true;
      }
    } catch (e) {}
  }

  function achPoll(g) {
    try {
      if (g.reinforces && g.reinforces.length) grant('first_reinf');
      if (g.hero && g.hero.level >= 6) grant('hero6');
      if (g.towers) {
        var types = {};
        for (var i = 0; i < g.towers.length; i++) { if (g.towers[i]) types[g.towers[i].type] = 1; }
        if (Object.keys(types).length >= 5) grant('fiveTowers');
      }
    } catch (e) {}
  }

  // 胜利结算时的成就
  function achOnWin(g) {
    try {
      var maxLives = g.maxLives || g.startLives || 20;
      if (g.lives >= maxLives) grant('noflaw');
      if (g.lives === 1) grant('clutch1');
      if (g.towers && g.towers.length <= 4) grant('few4');
      if (!ST.usedAid) grant('noreinf');
      if (g.towers && g.towers.length >= 8) grant('towers8');
      var sv = readSave();
      // 记录"最高难度通关"（easy < normal < hard）
      try {
        sv.diffCleared = (sv.diffCleared && typeof sv.diffCleared === 'object') ? sv.diffCleared : {};
        var rank = { easy: 1, normal: 2, hard: 3 };
        var curD = sv.diff || 'normal';
        var oldD = sv.diffCleared[levelId] || '';
        if (!oldD || (rank[curD] || 0) > (rank[oldD] || 0)) {
          sv.diffCleared[levelId] = curD;
          writeSave(sv);
        }
      } catch (e) {}
      if ((sv.diff === 'hard')) {
        sv.hardCleared = Array.isArray(sv.hardCleared) ? sv.hardCleared : [];
        if (sv.hardCleared.indexOf(levelId) < 0) sv.hardCleared.push(levelId);
        writeSave(sv);
        if (sv.hardCleared.length >= 13) grant('hardAll');
      }
    } catch (e) {}
  }

  // ---------------------------------------------------------------
  //  🎚️ 难度：怪物血量/伤害缩放
  // ---------------------------------------------------------------
  function applyDifficulty(g) {
    if (g.__diffApplied) return;
    var sv = readSave();
    var d = sv.diff || 'normal';
    if (d !== 'easy' && d !== 'hard') { g.__diffApplied = true; return; }
    var hpM = (d === 'easy') ? 0.75 : 1.25;
    var dmgM = (d === 'easy') ? 0.80 : 1.20;
    try {
      if (typeof ENEMY_CFG !== 'undefined') {
        Object.keys(ENEMY_CFG).forEach(function (k) {
          var c = ENEMY_CFG[k];
          if (!c) return;
          if (typeof c.maxHp === 'number') c.maxHp = Math.round(c.maxHp * hpM);
          if (Array.isArray(c.damage)) c.damage = [Math.round(c.damage[0] * dmgM), Math.round(c.damage[1] * dmgM)];
        });
      }
    } catch (e) {}
    g.__diffApplied = true;
  }
  // ---------------------------------------------------------------
  //  ⭐ 强化：把大地图点出来的星星加成应用到本关
  // ---------------------------------------------------------------
  var starApplied = false;
  var seenReinforces = [];
  var lastCdVal = 0;

  function upgOf() {
    var sv = readSave();
    var u = sv.upg || {};
    return {
      tower: u.tower || 0, hero: u.hero || 0,
      reinf: u.reinf || 0, meteor: u.meteor || 0
    };
  }

  function applyStars(g) {
    if (starApplied) return;
    var u = upgOf();
    if (!u.tower && !u.hero && !u.reinf && !u.meteor) { starApplied = true; return; }
    starApplied = true;

    // ---- 防御塔：直接改 TOWER_CFG（全局，一次性） ----
    try {
      if (u.tower && typeof TOWER_CFG !== 'undefined') {
        var dmgMul = 1 + (u.tower >= 1 ? 0.08 : 0) + (u.tower >= 4 ? 0.08 : 0);
        var rngAdd = u.tower >= 2 ? 0.3 : 0;
        var spdMul = u.tower >= 3 ? 0.92 : 1;
        var costMul = u.tower >= 5 ? 0.9 : 1;
        Object.keys(TOWER_CFG).forEach(function (k) {
          var c = TOWER_CFG[k];
          if (!c) return;
          if (Array.isArray(c.damage)) {
            c.damage = c.damage.map(function (d) {
              if (Array.isArray(d)) return [Math.round(d[0] * dmgMul), Math.round(d[1] * dmgMul)];
              return Math.round(d * dmgMul);
            });
          }
          if (Array.isArray(c.range)) c.range = c.range.map(function (r) { return Math.round((r + rngAdd) * 100) / 100; });
          if (Array.isArray(c.attackSpeed)) c.attackSpeed = c.attackSpeed.map(function (v) { return Math.round(v * spdMul * 1000) / 1000; });
          if (typeof c.cost === 'number') c.cost = Math.round(c.cost * costMul);
          if (Array.isArray(c.upgradeCost)) c.upgradeCost = c.upgradeCost.map(function (v) { return Math.round(v * costMul); });
        });
      }
    } catch (e) {}

    // ---- 英雄 ----
    try {
      if (u.hero && typeof Hero !== 'undefined') {
        var P = Hero.prototype;
        var hpMul = u.hero >= 1 ? 1.15 : 1;
        var dmgMul2 = u.hero >= 2 ? 1.10 : 1;
        var spdMul2 = u.hero >= 3 ? 1.15 : 1;
        var upperMul = u.hero >= 4 ? 0.75 : 1;
        var frenzyMul = u.hero >= 5 ? 1.20 : 1;

        if (!P.__starPatched) {
          var oMaxHp = P.getMaxHp;
          P.getMaxHp = function () { return Math.round(oMaxHp.call(this) * hpMul); };
          var oDmg = P.getDamage;
          P.getDamage = function () {
            var d = oDmg.call(this);
            var m = dmgMul2 * (this.frenzyActive ? frenzyMul : 1);
            return [Math.round(d[0] * m), Math.round(d[1] * m)];
          };
          var oUpper = P.getUppercutCooldown;
          P.getUppercutCooldown = function () { return Math.max(4, oUpper.call(this) * upperMul); };
          P.__starPatched = true;
        }
        var h = g.hero;
        if (h) {
          h.speed = h.speed * spdMul2;
          h.maxHpBase = Math.round(h.maxHpBase * hpMul);
          h.hp = h.getMaxHp();
          if (u.hero >= 3) { /* 复活 20 → 15 秒 */ h.respawnTime = 15; }
        }
      }
    } catch (e) {}

    // ---- 陨石 ----
    try {
      if (u.meteor && typeof Hero !== 'undefined') {
        var PM = Hero.prototype;
        if (!PM.__meteorPatched) {
          var oExec = PM.executeMeteor;
          PM.executeMeteor = function () {
            var tx = this.meteorTargetX, ty = this.meteorTargetY;
            var isChain = !!this.__chainShot;
            this.__chainShot = false;
            oExec.call(this);
            var gg = (typeof game !== 'undefined') ? game : null;
            if (!gg) return;

            // M1 震波：范围内眩晕 + 减速（不击退，避免把人推出坑）
            if (u.meteor >= 1) {
              var R = CELL * 1.8;
              for (var i = 0; i < gg.enemies.length; i++) {
                var e = gg.enemies[i];
                if (!e.alive || e.hp <= 0) continue;
                var dx = e.x - tx, dy = e.y - ty, d = Math.sqrt(dx * dx + dy * dy);
                if (d > R) continue;
                e.stunTimer = Math.max(e.stunTimer || 0, e.isBoss ? 0.6 : 1.2);
                e.slowFactor = Math.min(e.slowFactor || 1, 0.7);
                e.slowTimer = Math.max(e.slowTimer || 0, 2.0);
              }
              if (gg.addEffect) gg.addEffect('groundwave', tx, ty, CELL * 1.8);
            }

            // M2 熔核：加强刚生成的岩浆池
            if (u.meteor >= 2 && this.magmaPools && this.magmaPools.length) {
              var pool = this.magmaPools[this.magmaPools.length - 1];
              if (pool) {
                pool.life = Math.max(pool.life || 0, 6);
                pool.maxLife = Math.max(pool.maxLife || 0, 6);
                if (typeof pool.damage === 'number') pool.damage = Math.round(pool.damage * 0.8);
                if (typeof pool.radius === 'number') pool.radius = pool.radius * 1.2;
              }
            }

            // M3 连锁坠落：0.8 秒后第二颗
            if (u.meteor >= 3 && !isChain) {
              var ox = (Math.random() - 0.5) * CELL * 1.5;
              var oy = (Math.random() - 0.5) * CELL * 1.5;
              this.__chainShot = true;
              this.meteorTargetX = tx + ox;
              this.meteorTargetY = ty + oy;
              this.meteorDelay = 0.8;
            }
          };
          PM.__meteorPatched = true;
        }
      }
    } catch (e) {}

    // ---- 援兵：新生援兵逐个加强 + 冷却缩短 ----
    try {
      if (u.reinf && g.reinforces) {
        var hpM = u.reinf >= 1 ? 1.20 : 1;
        var dmgM = u.reinf >= 2 ? 1.15 : 1;
        var lifeM = u.reinf >= 3 ? 10 : 8;   // 冷却 10 秒，存活不能超过，否则会叠
        if (!g.__reinfPatch) {
          g.__reinfPatch = true;
          var scan = function () {
            if (!g.reinforces) return;
            for (var i = 0; i < g.reinforces.length; i++) {
              var r = g.reinforces[i];
              if (!r || r.__star) continue;
              r.__star = true;
              r.maxHp = Math.round(220 * hpM);
              r.hp = r.maxHp;
              r.damage = [Math.round(18 * dmgM), Math.round(25 * dmgM)];
              r.lifeTime = lifeM;
              if (u.reinf >= 4 && typeof r.armor === 'number') r.armor = 0.40;
              if (ST.reinf5 && g.enemies) {
                for (var q = 0; q < g.enemies.length; q++) {
                  var en = g.enemies[q];
                  if (!en || !en.alive || en.hp <= 0) continue;
                  var ddx = en.x - r.x, ddy = en.y - r.y, ds = Math.sqrt(ddx*ddx + ddy*ddy);
                  if (ds > CELL) continue;
                  en.takeDamage(60, 'physical', null, true);
                  if (ds > 0.01 && !en.cfg.isBoss) { en.x += ddx/ds * CELL * 0.3; en.y += ddy/ds * CELL * 0.3; }
                }
                if (g.addEffect) g.addEffect('explosion', r.x, r.y, CELL * 0.9);
              }
            }
          };
          g.__reinfScan = scan;
        }
        if (g.__reinfScan) g.__reinfScan();
      }
    } catch (e) {}
  }

  // ---------------------------------------------------------------
  //  📖 图鉴：把本关"已遭遇"的怪物写进大地图存档
  // ---------------------------------------------------------------
  var lastSeenSig = '';
  function syncCodex(g) {
    try {
      var set = g && g.bestiaryUnlocked;
      if (!set) return;
      var keys = [];
      if (typeof set.forEach === 'function') set.forEach(function (k) { keys.push(k); });
      else if (Array.isArray(set)) keys = set;
      if (!keys.length) return;
      var sig = keys.slice().sort().join(',');
      if (sig === lastSeenSig) return;
      lastSeenSig = sig;
      var sv = readSave();
      sv.v = 1;
      sv.seen = sv.seen || {};
      var changed = false;
      keys.forEach(function (k) { if (!sv.seen[k]) { sv.seen[k] = 1; changed = true; } });
      if (changed) {
        writeSave(sv);
        post({ __src: 'earthDefense', type: 'codex', seen: keys });
      }
    } catch (e) {}
  }

  // ---------------------------------------------------------------
  //  胜负上报
  // ---------------------------------------------------------------
  function report(win, g) {
    var st = starsFor(g.lives);
    var s = readSave();
    s.v = 1;
    s.stars = s.stars || {};
    if (win) {
      s.cleared = Math.max(s.cleared || 0, Math.min(MAX_LEVELS, levelId + 1));
      s.stars[levelId] = Math.max(s.stars[levelId] || 0, st);
    } else {
      s.cleared = Math.max(0, s.cleared || 0);
    }
    s.lastPlayed = levelId;
    try {
      var bx = g && g.bestiaryUnlocked;
      if (bx && typeof bx.forEach === 'function') {
        s.seen = s.seen || {};
        bx.forEach(function (k) { s.seen[k] = 1; });
      }
    } catch (e) {}
    writeSave(s);

    post({
      __src: 'earthDefense',
      type: 'result',
      id: levelId,
      win: !!win,
      stars: st,
      lives: g.lives,
      wave: g.wave
    });

    if (win) { achOnWin(g); injectNextBtn(); }
  }

  // 先尝试注入（胜利面板是静态的，提前挂上更稳）
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectNextBtn);
  } else {
    injectNextBtn();
  }
  setTimeout(injectNextBtn, 800);

  setInterval(function () {
    var g = hookGame();
    if (!g) return;
    syncCodex(g);
    hookAch(g);
    achPoll(g);
    applyDifficulty(g);
    applyStars(g);
    if (g && g.__reinfScan) g.__reinfScan();
    var ended = !!(g.gameWon || g.gameOver);
    if (!ended && resultReported) resultReported = false;
    if (ended && !resultReported) {
      resultReported = true;
      report(!!g.gameWon, g);
    }
  }, 400);
})();
