/* Лист персонажа, трекер боя и драконьи формы.
   Состояние хранится отдельно от кошелька: ключ argentos-sheet-v1. */
(function () {
  "use strict";

  const ROOT = window.ARGENTOS;
  if (!ROOT || !ROOT.levels) return;

  const KEY = "argentos-sheet-v1";
  const LEVELS = Object.keys(ROOT.levels).sort(function (a, b) { return Number(a) - Number(b); });
  let D = ROOT.levels[String(ROOT.current)];
  let byKey = {};
  function loadData() {
    byKey = {};
    D.abilities.forEach(function (a) { byKey[a.key] = a; });
  }
  loadData();
  const DEFAULT_ATTUNEMENT = ["Хрустальный клинок", "Многообразный инструмент"];

  /* ---------- утилиты ---------- */

  function mod(score) { return Math.floor((score - 10) / 2); }
  function fmt(n) { return (n >= 0 ? "+" : "\u2212") + Math.abs(n); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function int(v, fallback) {
    const n = parseInt(v, 10);
    return isFinite(n) ? n : fallback;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m];
    });
  }
  function toastSafe(msg, kind) {
    if (typeof window.toast === "function") window.toast(msg, kind);
  }
  function scoreOf(key) { return byKey[key] ? byKey[key].score : 10; }
  function saveBonus(key) {
    return mod(scoreOf(key)) + (D.savesProf.indexOf(key) >= 0 ? D.meta.pb : 0);
  }
  function skillBonus(sk) {
    const pb = D.meta.pb;
    return mod(scoreOf(sk.ability)) + (sk.prof === 2 ? pb * 2 : sk.prof ? pb : 0);
  }
  function resById(id) { return D.resources.filter(function (r) { return r.id === id; })[0]; }
  function resMax(r) { return r.max === "PB" ? D.meta.pb : r.max; }
  function resAvail(r) { return resMax(r) - (S.res[r.id] || 0); }
  function itemUrl(name) {
    if (D.itemLinks[name]) return D.itemLinks[name];
    const hit = (window.WALLET_ITEMS || []).filter(function (x) { return x[0] === name; })[0];
    return hit ? hit[4] : "";
  }

  /* ---------- состояние ---------- */

  function defState() {
    const s = {
      v: 1,
      hp: { current: D.combat.hpMax, max: D.combat.hpMax, temp: 0 },
      hitDice: { used: 0 },
      death: { succ: 0, fail: 0 },
      slots: {},
      res: {},
      conditions: [],
      concentration: "",
      exhaustion: 0,
      inspiration: false,
      drake: { hp: D.drake.hp, max: D.drake.hp, element: D.drake.defaultElement || "cold" },
      dragon: { active: false, hp: 0, max: 0 },
      dragonBreath: { ready: true, last: null },
      dspells: {},
      attunement: DEFAULT_ATTUNEMENT.slice(),
      counters: [],
      notes: "",
      log: [],
      diceMod: "0",
      diceMode: "normal"
    };
    D.spells.slots.forEach(function (sl) { s.slots[sl.level] = 0; });
    D.resources.forEach(function (r) { s.res[r.id] = 0; });
    D.dragon.spells.forEach(function (sp) { s.dspells[sp.id] = 0; });
    return s;
  }

  function normalizeSheet(raw) {
    const d = defState();
    raw = raw && typeof raw === "object" ? raw : {};
    const hp = Object.assign({}, d.hp, raw.hp || {});
    hp.max = Math.max(1, int(hp.max, d.hp.max));
    hp.current = clamp(int(hp.current, hp.max), 0, hp.max);
    hp.temp = Math.max(0, int(hp.temp, 0));

    const dragRaw = raw.dragon || {};
    const dragon = {
      active: !!dragRaw.active,
      hp: Math.max(0, int(dragRaw.hp, 0)),
      max: Math.max(0, int(dragRaw.max, 0))
    };
    if (dragon.active) {
      dragon.max = Math.max(1, dragon.max);
      dragon.hp = clamp(dragon.hp, 0, dragon.max);
    } else {
      dragon.hp = 0;
      dragon.max = 0;
    }

    const drakeRaw = raw.drake || {};
    const drakeMax = Math.max(1, int(drakeRaw.max, D.drake.hp));
    const drakeHp = clamp(int(drakeRaw.hp, drakeMax), 0, drakeMax);
    const drakeElements = D.drake.elements || [];
    const drakeElement = drakeElements.some(function (e) { return e.id === drakeRaw.element; })
      ? drakeRaw.element
      : (D.drake.defaultElement || (drakeElements[0] && drakeElements[0].id) || "cold");

    const s = {
      v: 1,
      hp: hp,
      hitDice: { used: clamp(int((raw.hitDice || {}).used, 0), 0, D.combat.hitDice.total) },
      death: {
        succ: clamp(int((raw.death || {}).succ, 0), 0, 3),
        fail: clamp(int((raw.death || {}).fail, 0), 0, 3)
      },
      slots: {},
      res: {},
      conditions: Array.isArray(raw.conditions)
        ? raw.conditions.filter(function (c) { return D.conditions.indexOf(c) >= 0; })
        : [],
      concentration: typeof raw.concentration === "string" ? raw.concentration : "",
      exhaustion: clamp(int(raw.exhaustion, 0), 0, 6),
      inspiration: !!raw.inspiration,
      drake: { hp: drakeHp, max: drakeMax, element: drakeElement },
      dragon: dragon,
      dragonBreath: {
        ready: !(raw.dragonBreath && raw.dragonBreath.ready === false),
        last: raw.dragonBreath && raw.dragonBreath.last != null ? int(raw.dragonBreath.last, 0) : null
      },
      dspells: {},
      attunement: Array.isArray(raw.attunement)
        ? raw.attunement
            .filter(function (n) { return typeof n === "string"; })
            .map(function (n) { return n.trim(); })
            .filter(function (n) { return n; })
            .slice(0, 3)
        : DEFAULT_ATTUNEMENT.slice(),
      counters: Array.isArray(raw.counters)
        ? raw.counters.filter(function (c) { return c && typeof c === "object"; }).map(function (c, i) {
            const maxNum = c.max != null && c.max !== "" ? Number(c.max) : NaN;
            return {
              id: typeof c.id === "string" && c.id ? c.id : "counter-" + i,
              name: typeof c.name === "string" ? c.name : "",
              value: isFinite(Number(c.value)) ? Number(c.value) : 0,
              max: isFinite(maxNum) && maxNum > 0 ? maxNum : null
            };
          })
        : [],
      notes: typeof raw.notes === "string" ? raw.notes : "",
      log: Array.isArray(raw.log) ? raw.log.slice(0, 40) : [],
      diceMod: raw.diceMod != null ? String(raw.diceMod) : "0",
      diceMode: ["normal", "adv", "dis"].indexOf(raw.diceMode) >= 0 ? raw.diceMode : "normal"
    };

    D.spells.slots.forEach(function (sl) {
      s.slots[sl.level] = clamp(int((raw.slots || {})[sl.level], 0), 0, sl.max);
    });
    D.resources.forEach(function (r) {
      s.res[r.id] = clamp(int((raw.res || {})[r.id], 0), 0, resMax(r));
    });
    D.dragon.spells.forEach(function (sp) {
      s.dspells[sp.id] = clamp(int((raw.dspells || {})[sp.id], 0), 0, 1);
    });
    return s;
  }

  function defStore() {
    return {
      v: 2,
      xp: 0,
      xpLog: [],
      activeLevel: String(ROOT.current),
      sheets: {}
    };
  }

  /* v1 — плоский лист без уровней; v2 — { xp, xpLog, activeLevel, sheets } */
  function normalizeStore(raw) {
    if (!raw || typeof raw !== "object") return normalizeStore(defStore());

    if (raw.v === 2 && raw.sheets && typeof raw.sheets === "object") {
      const store = defStore();
      store.xp = Math.max(0, int(raw.xp, 0));
      store.xpLog = Array.isArray(raw.xpLog)
        ? raw.xpLog
            .filter(function (e) { return e && isFinite(Number(e.amount)); })
            .map(function (e) { return { t: e.t || Date.now(), amount: Number(e.amount) }; })
            .slice(0, 60)
        : [];
      LEVELS.forEach(function (level) {
        if (!raw.sheets[level]) return;
        const prev = D;
        D = ROOT.levels[level];
        store.sheets[level] = normalizeSheet(raw.sheets[level]);
        D = prev;
      });
      if (!Object.keys(store.sheets).length) {
        const cur = String(ROOT.current);
        const prev = D;
        D = ROOT.levels[cur];
        store.sheets[cur] = defState();
        D = prev;
      }
      store.activeLevel = store.sheets[String(raw.activeLevel)]
        ? String(raw.activeLevel)
        : Object.keys(store.sheets)[0];
      return store;
    }

    const level = String(ROOT.current);
    const store = defStore();
    store.xp = Math.max(0, int(raw.xp, 0));
    store.activeLevel = level;
    const prev = D;
    D = ROOT.levels[level];
    store.sheets[level] = normalizeSheet(raw);
    D = prev;
    return store;
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.v !== 2) {
          try {
            if (!localStorage.getItem("argentos-sheet-pre-v2-backup")) {
              localStorage.setItem("argentos-sheet-pre-v2-backup", raw);
            }
          } catch (e) {}
        }
        return normalizeStore(parsed);
      }
    } catch (e) {}
    return normalizeStore(defStore());
  }

  let W = loadStore();
  let S = W.sheets[W.activeLevel];
  D = ROOT.levels[W.activeLevel];
  loadData();
  try { localStorage.setItem(KEY, JSON.stringify(W)); } catch (e) {}

  function save() {
    try {
      W.sheets[W.activeLevel] = S;
      localStorage.setItem(KEY, JSON.stringify(W));
    } catch (e) {}
  }
  function setSheetState(next) {
    S = normalizeSheet(next);
    W.sheets[W.activeLevel] = S;
    save();
    renderAll();
  }
  function resetSheet() {
    S = defState();
    W.sheets[W.activeLevel] = S;
    save();
    renderAll();
  }
  function getSheetState() { return S; }
  function getStoreState() { return W; }

  function setStoreState(raw) {
    W = normalizeStore(raw);
    S = W.sheets[W.activeLevel];
    D = ROOT.levels[W.activeLevel];
    loadData();
    save();
    renderAll();
  }

  function activateLevel(level) {
    const key = String(level);
    if (!ROOT.levels[key]) return false;
    D = ROOT.levels[key];
    loadData();
    W.activeLevel = key;
    if (!W.sheets[key]) W.sheets[key] = defState();
    S = W.sheets[key];
    save();
    renderAll();
    return true;
  }

  function drakeElement() {
    const list = D.drake.elements || [];
    return list.filter(function (e) { return e.id === S.drake.element; })[0] ||
      list.filter(function (e) { return e.id === D.drake.defaultElement; })[0] ||
      list[0] || { id: "cold", name: "Холод", dmg: "холодом" };
  }
  function drakeText(text) {
    return String(text || "").replace(/\{dmg\}/g, drakeElement().dmg);
  }

  /* ---------- опыт и уровни ---------- */

  function xpLevelOf(xp) {
    let level = 1;
    for (let i = 0; i < ROOT.xpTable.length; i++) {
      if (xp >= ROOT.xpTable[i]) level = i + 1;
    }
    return level;
  }
  function highestSheet() {
    return LEVELS.length ? LEVELS[LEVELS.length - 1] : null;
  }
  function xpThreshold(level) { return ROOT.xpTable[level - 1] || 0; }
  function xpNextThreshold(level) { return level < 20 ? ROOT.xpTable[level] : null; }

  function addXp(amount) {
    const n = int(amount, 0);
    if (!n) { toastSafe("Введите сумму опыта"); return; }
    const before = W.xp;
    W.xp = Math.max(0, W.xp + n);
    const delta = W.xp - before;
    if (!delta) { toastSafe("Опыт уже 0"); return; }
    W.xpLog.unshift({ t: Date.now(), amount: delta });
    W.xpLog = W.xpLog.slice(0, 60);
    save();
    renderXp();
    refreshHeader();
    toastSafe((delta > 0 ? "+" : "−") + Math.abs(delta).toLocaleString("ru-RU") + " XP");
  }
  function undoXp() {
    const last = W.xpLog.shift();
    if (!last) { toastSafe("Журнал опыта пуст"); return; }
    W.xp = Math.max(0, W.xp - last.amount);
    save();
    renderXp();
    refreshHeader();
    toastSafe("Отменено: " + (last.amount > 0 ? "−" : "+") +
      Math.abs(last.amount).toLocaleString("ru-RU") + " XP");
  }
  function switchLevel(key) {
    if (!ROOT.levels[String(key)]) return false;
    if (Number(key) > Number(W.activeLevel) && W.xp < xpThreshold(int(key, 1))) {
      toastSafe("До " + key + " уровня нужно " +
        xpThreshold(int(key, 1)).toLocaleString("ru-RU") + " XP");
      return false;
    }
    return activateLevel(key);
  }
  function levelPanelHTML() {
    if (LEVELS.length < 2) return "";
    const cur = String(W.activeLevel);
    const below = LEVELS.filter(function (k) { return Number(k) < Number(cur); });
    const above = LEVELS.filter(function (k) { return Number(k) > Number(cur); });
    const ready = above.filter(function (k) { return W.xp >= xpThreshold(int(k, 1)); });
    if (!ready.length) {
      return below.length
        ? '<div class="lvlhist">' + below.map(function (k) {
            return '<button class="lvlpill" data-act="levelGo" data-level="' + k +
              '" title="Открыть лист ' + k + ' уровня">Лист ' + k + " ур.</button>";
          }).join("") + "</div>"
        : "";
    }
    const prev = below.length ? below[below.length - 1] : null;
    const up = ready[0];
    const prevBtn = '<button class="btn small" data-act="levelGo" data-level="' + (prev || "") + '"' +
      (prev ? "" : " disabled") + ' aria-label="Предыдущий уровень">‹</button>';
    const upBtn = '<button class="btn small primary" data-act="levelGo" data-level="' + up +
      '" aria-label="Следующий уровень">На ' + up + ' уровень ›</button>';
    return '<div class="lvlswitch">' + prevBtn +
      '<span class="lvlcur">Лист <b>' + cur + "</b> ур.</span>" + upBtn + "</div>";
  }
  function renderXp() {
    const el = document.getElementById("sheetXp");
    if (!el) return;
    const level = D.meta.level;
    const earnedLevel = xpLevelOf(W.xp);
    const next = xpNextThreshold(level);
    const base = xpThreshold(level);
    const pct = next ? clamp(Math.round((100 * (W.xp - base)) / (next - base)), 0, 100) : 100;
    const rest = next != null ? Math.max(0, next - W.xp) : 0;
    el.innerHTML =
      '<div class="card">' +
        '<div class="reshead"><b>Опыт</b><span class="muted">' + level + ' уровень · ' +
          W.xp.toLocaleString("ru-RU") + (next != null ? " / " + next.toLocaleString("ru-RU") : "") +
          " XP</span></div>" +
        (next != null ? '<div class="hpbar"><div style="width:' + pct + '%"></div></div>' : "") +
        levelPanelHTML() +
        '<div class="hint">' + (earnedLevel > level
          ? "Опыта хватает на " + earnedLevel + " уровень."
          : next != null
            ? "До " + (level + 1) + " уровня: " + rest.toLocaleString("ru-RU") + " XP"
            : "Предел развития достигнут") + "</div>" +
        (earnedLevel > level && String(highestSheet()) === String(level)
          ? '<div class="hint" style="color:var(--gold)">Лист ' + earnedLevel +
            " уровня в приложении ещё не заведён.</div>"
          : "") +
        '<div class="inline"><input id="xpAmount" inputmode="text" placeholder="Сумма (+ или −)" aria-label="Сумма опыта">' +
          '<button class="btn primary" data-act="xpAdd">Начислить</button></div>' +
        '<div class="btnrow">' +
          '<button class="btn small" data-act="xpQuick" data-n="10">+10</button>' +
          '<button class="btn small" data-act="xpQuick" data-n="50">+50</button>' +
          '<button class="btn small" data-act="xpQuick" data-n="100">+100</button>' +
          (W.xpLog.length ? '<button class="btn small" data-act="xpUndo">Отменить последнее</button>' : "") +
        "</div>" +
        (W.xpLog.length
          ? '<div class="hint">' + W.xpLog.slice(0, 5).map(function (e) {
              const d = new Date(e.t).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
              const amount = Number(e.amount);
              return d + " · " + (amount > 0 ? "+" : "−") +
                Math.abs(amount).toLocaleString("ru-RU");
            }).join(" &nbsp;·&nbsp; ") + "</div>"
          : "") +
      "</div>";
  }

  /* ---------- журнал и кубики ---------- */

  function pushLog(text) {
    S.log.unshift({ t: Date.now(), text: text });
    if (S.log.length > 40) S.log.length = 40;
    save();
    renderLog();
  }
  function randDie(sides) { return 1 + Math.floor(Math.random() * sides); }
  function rollFormula(formula) {
    const clean = String(formula).replace(/\s/g, "");
    const m = clean.match(/^(\d*)d(\d+)([+-]\d+)?$/i);
    if (!m) return null;
    const count = m[1] ? parseInt(m[1], 10) : 1;
    const sides = parseInt(m[2], 10);
    const flat = m[3] ? parseInt(m[3], 10) : 0;
    const rolls = [];
    let total = flat;
    for (let i = 0; i < count; i++) {
      const r = randDie(sides);
      rolls.push(r);
      total += r;
    }
    return {
      total: total,
      detail: count + "к" + sides + " [" + rolls.join(", ") + "]" + (flat ? " " + fmt(flat) : "")
    };
  }
  function rollMode(opts) {
    const extraAdv = !!(opts && opts.adv);
    const extraDis = !!(opts && opts.dis);
    const hasAdv = S.diceMode === "adv" || extraAdv;
    const hasDis = S.diceMode === "dis" || extraDis;
    if (hasAdv && hasDis) return "normal";
    if (hasAdv) return "adv";
    if (hasDis) return "dis";
    return "normal";
  }
  function rollD20(bonus, label, opts) {
    const mode = rollMode(opts);
    const a = randDie(20);
    const b = mode === "normal" ? a : randDie(20);
    const die = mode === "adv" ? Math.max(a, b) : mode === "dis" ? Math.min(a, b) : a;
    const total = die + bonus;
    const crit = die === 20;
    const detail = mode === "normal" ? "к20 " + a : "к20 " + a + "/" + b;
    const hasAdv = S.diceMode === "adv" || !!(opts && opts.adv);
    const hasDis = S.diceMode === "dis" || !!(opts && opts.dis);
    const note = hasAdv && hasDis ? " · преим./помеха" : "";
    const msg = label + " — " + detail + " " + fmt(bonus) + " = " + total +
      (crit ? " · крит!" : "") + note;
    pushLog(msg);
    toastSafe(msg, crit ? "crit" : "");
    return total;
  }
  function rollDamage(formula, label, type) {
    const r = rollFormula(formula);
    if (!r) { toastSafe("Не удалось разобрать формулу"); return; }
    const msg = label + " — " + r.detail + " = " + r.total + (type ? " " + type : "");
    pushLog(msg);
    toastSafe(msg);
  }

  /* ---------- разметка ---------- */

  function pipsHTML(used, max, act, extra) {
    let h = '<div class="pips">';
    for (let i = 1; i <= max; i++) {
      h += '<button class="pip' + (i <= max - used ? " on" : "") + '" data-act="' + act +
        '" ' + (extra || "") + ' data-n="' + i + '" aria-label="' + i + '"></button>';
    }
    return h + "</div>";
  }
  function quickHTML() {
    const active = S.dragon.active;
    const hp = active ? S.dragon.hp + "/" + S.dragon.max : S.hp.current + "/" + S.hp.max;
    const cards = [
      [hp, active ? "Хиты формы" : "Хиты", "quickHp"],
      [D.combat.ac, "КД", ""],
      [fmt(D.combat.initiative), "Инициатива", ""],
      [D.combat.speed + " фт", "Скорость", ""],
      [D.combat.blindsight + " фт", "Слепое зрение", ""],
      [D.combat.passivePerception, "Пасс. Восприятие", ""],
      [fmt(D.meta.pb), "Бонус мастерства", ""],
      [D.combat.spellDC, "Сл заклинаний", ""],
      [fmt(D.combat.spellAttack), "Атака заклинанием", ""]
    ];
    return cards.map(function (c) {
      return '<div class="qcard"><div class="qv"' + (c[2] ? ' id="' + c[2] + '"' : "") + '>' +
        c[0] + '</div><div class="ql">' + c[1] + "</div></div>";
    }).join("");
  }

  function renderSheet() {
    const m = D.meta;
    const hero = document.getElementById("sheetHero");
    if (!hero) return;
    hero.innerHTML =
      '<div class="card hero">' +
        '<img class="hero-pic" src="' + m.portrait + '" alt="Портрет Аргентоса">' +
        '<div class="hero-body">' +
          '<div class="hero-name">' + esc(m.name) + "</div>" +
          '<div class="hero-title">' + esc(m.title) + "</div>" +
          '<div class="hero-meta">' +
            "<span>" + esc(m.race) + "</span>" +
            "<span>" + esc(m.classLine) + "</span>" +
            "<span>" + esc(m.background) + "</span>" +
            "<span>" + esc(m.alignment) + "</span>" +
          "</div>" +
          '<div class="tags">' + m.languages.map(function (l) {
            return '<span class="chip">' + esc(l) + "</span>";
          }).join("") + "</div>" +
        "</div>" +
      "</div>";

    document.getElementById("sheetQuick").innerHTML = quickHTML();

    document.getElementById("sheetAbilities").innerHTML =
      '<div class="abilgrid">' + D.abilities.map(function (a) {
        return '<div class="abil card">' +
          '<div class="an">' + a.name + "</div>" +
          '<div class="as">' + a.score + "</div>" +
          '<div class="am">' + fmt(mod(a.score)) + "</div>" +
          '<button class="rollmini" data-act="save" data-key="' + a.key + '">Спас ' +
            fmt(saveBonus(a.key)) + "</button>" +
        "</div>";
      }).join("") + "</div>";

    const resistances = D.resistances || [];
    document.getElementById("sheetResistances").innerHTML = resistances.length
      ? '<div class="card"><div class="tags">' + resistances.map(function (r) {
          return '<span class="chip resist">' + esc(r) + "</span>";
        }).join("") + "</div></div>"
      : '<div class="hint">Сопротивлений нет.</div>';

    document.getElementById("sheetSkills").innerHTML =
      '<div class="card skillbox">' + D.skills.map(function (sk, i) {
        const badge = sk.prof === 2
          ? ' <span class="badge gold">Хитрец</span>'
          : sk.prof ? ' <span class="badge">владение</span>' : "";
        return '<button class="skillrow" data-act="skill" data-i="' + i + '">' +
          '<span class="sname">' + sk.name + badge + "</span>" +
          '<span class="sabil">' + (byKey[sk.ability] ? byKey[sk.ability].short : "") + "</span>" +
          '<span class="sbonus">' + fmt(skillBonus(sk)) + "</span>" +
        "</button>";
      }).join("") + "</div>";

    document.getElementById("sheetFeatures").innerHTML = (function () {
      const groups = [
        { id: "background", title: "Предыстория" },
        { id: "species", title: "Вид" },
        { id: "feat", title: "Черты" },
        { id: "class", title: "Класс" }
      ];
      return groups.map(function (g) {
        const list = D.features.filter(function (f) { return f.source === g.id; })
          .sort(function (a, b) { return (a.level || 0) - (b.level || 0); });
        if (!list.length) return "";
        return '<h3 class="srcgroup">' + g.title + "</h3>" + list.map(function (f) {
          return '<details class="card feat"><summary><span>' + esc(f.name) +
            '</span><span class="tag">' + esc(f.tag) + "</span></summary>" +
            '<div class="feat-text">' + esc(f.text) + "</div></details>";
        }).join("");
      }).join("");
    })();

    renderEquipment();
    renderCounters();
    renderXp();
  }

  /* ---------- снаряжение из кошелька ---------- */

  function normName(n) {
    return String(n || "").trim().toLowerCase().replace(/ё/g, "е")
      .replace(/[–—-]/g, "-").replace(/\s+/g, " ");
  }
  function isAttuned(it) {
    const full = normName(it.item + (it.effect ? " — " + it.effect : ""));
    const bare = normName(it.item);
    return S.attunement.some(function (n) {
      const v = normName(n);
      return v === full || v === bare;
    });
  }
  function walletState() {
    return window.WalletApp ? window.WalletApp.getState() : null;
  }
  function magicLabel(it) {
    return it.item + (it.effect ? " — " + it.effect : "");
  }

  function renderEquipment() {
    const el = document.getElementById("sheetEquipment");
    if (!el) return;
    const W = walletState();
    if (!W) {
      el.innerHTML = '<div class="hint">Кошелёк не загружен.</div>';
      return;
    }
    const items = Array.isArray(W.items) ? W.items : [];
    const magic = Array.isArray(W.magic) ? W.magic : [];
    const treasures = Array.isArray(W.treasures) ? W.treasures : [];

    const names = magic.map(magicLabel).filter(Boolean);
    const datalist = '<datalist id="attuneNames">' + names.map(function (n) {
      return '<option value="' + esc(n) + '"></option>';
    }).join("") + "</datalist>";

    let h = '<div class="card">' +
      '<div class="reshead"><b>Настройка</b><span class="muted">' + S.attunement.length + " / 3</span></div>" +
      datalist +
      (S.attunement.length
        ? S.attunement.map(function (n, i) {
            return '<div class="attunerow"><input list="attuneNames" data-attune="' + i +
              '" value="' + esc(n) + '" placeholder="Магический предмет">' +
              '<button class="del" data-act="attuneRemove" data-i="' + i + '" aria-label="Убрать">×</button></div>';
          }).join("")
        : '<div class="hint">Пока ничего не настроено.</div>') +
      (S.attunement.length < 3
        ? '<button class="btn small" data-act="attuneAdd" style="margin-top:8px">+ предмет</button>'
        : "") +
      '<div class="hint">До 3 предметов. Список редактируется здесь; сами предметы ведутся в кошельке.</div>' +
    "</div>";

    const row = function (it, extra) {
      const url = it.url || itemUrl(it.item);
      return '<div class="eqrow"><div><span class="eqname">' + esc(it.item || "") + "</span>" +
        (isAttuned(it) ? ' <span class="badge gold">настроен</span>' : "") +
        (extra ? '<div class="hint">' + esc(extra) + "</div>" : "") +
        (it.owner ? '<div class="hint">У кого: ' + esc(it.owner) + "</div>" : "") +
        "</div>" +
        (url ? '<a class="linkbtn" href="' + esc(url) + '" target="_blank" rel="noopener" aria-label="Открыть на dnd.su">↗</a>' : "") +
      "</div>";
    };

    h += '<div class="card"><div class="eqtitle">Обычные предметы</div>' +
      (items.length
        ? items.map(function (it) { return row(it, it.note); }).join("")
        : '<div class="hint">В кошельке пока пусто.</div>') +
      '<div class="hint">Редактируется в «Кошельке» → «Ценности» → «Обычные предметы».</div></div>';

    h += '<div class="card"><div class="eqtitle">Магические предметы</div>' +
      (magic.length
        ? magic.map(function (it) { return row(it, it.effect); }).join("")
        : '<div class="hint">В кошельке пока пусто.</div>') +
      '<div class="hint">Редактируется в «Кошельке» → «Ценности» → «Магические предметы и свитки».</div></div>';

    h += '<div class="card"><div class="eqtitle">Ценности</div>' +
      (treasures.length
        ? treasures.map(function (it) {
            return row(it, it.value ? it.value + " зм" : "");
          }).join("")
        : '<div class="hint">В кошельке пока пусто.</div>') +
      '<div class="hint">Редактируется в «Кошельке» → «Ценности» → «Драгоценности и искусство».</div></div>';

    el.innerHTML = h;
  }

  function renderCounters() {    const el = document.getElementById("sheetCounters");
    if (!el) return;
    let h = "";
    if (!S.counters.length) {
      h += '<div class="hint">Пока нет счётчиков. Добавь, например «Прочитать книгу».</div>';
    }
    h += S.counters.map(function (c) {
      const pct = c.max ? Math.max(0, Math.min(100, Math.round((100 * Number(c.value || 0)) / c.max))) : 0;
      return '<div class="card counter">' +
        '<div class="countertop"><input data-counter="' + c.id + '" data-field="name" value="' + esc(c.name) +
          '" placeholder="Название, напр. Прочитать книгу">' +
          '<button class="del" data-act="counterRemove" data-id="' + c.id + '" aria-label="Удалить счётчик">×</button></div>' +
        '<div class="counterrow">' +
          '<button class="btn small" data-act="counterDec" data-id="' + c.id + '">−1</button>' +
          '<input inputmode="decimal" data-counter="' + c.id + '" data-field="value" value="' + c.value + '" aria-label="Значение">' +
          '<button class="btn small" data-act="counterInc" data-id="' + c.id + '">+1</button>' +
          '<span class="muted">из</span>' +
          '<input inputmode="decimal" data-counter="' + c.id + '" data-field="max" value="' +
            (c.max != null ? c.max : "") + '" placeholder="цель" aria-label="Цель">' +
        "</div>" +
        (c.max ? '<div class="hpbar small"><div style="width:' + pct + '%"></div></div>' : "") +
      "</div>";
    }).join("");
    h += '<button class="btn small" data-act="counterAdd">＋ счётчик</button>';
    el.innerHTML = h;
  }

  function applyCounterField(el) {
    const id = el.dataset && el.dataset.counter;
    if (!id) return false;
    const c = S.counters.filter(function (x) { return x.id === id; })[0];
    if (!c) return true;
    const f = el.dataset.field;
    if (f === "name") c.name = el.value;
    else if (f === "value") c.value = isFinite(Number(el.value)) ? Number(el.value) : 0;
    else if (f === "max") {
      const n = Number(el.value);
      c.max = isFinite(n) && n > 0 ? n : null;
    }
    save();
    return true;
  }


  function renderSpecialActions() {
    const el = document.getElementById("combatSpecial");
    if (!el) return;
    const groups = [
      { id: "action", title: "Действия" },
      { id: "bonus", title: "Бонусные действия" },
      { id: "reaction", title: "Реакции" }
    ];
    el.innerHTML = groups.map(function (g) {
      const list = D.specialActions.filter(function (a) { return a.kind === g.id; });
      if (!list.length) return "";
      return '<h3 class="srcgroup">' + g.title + "</h3>" + list.map(function (a) {
        const dmgType = a.elementDmg ? drakeElement().dmg : (a.dmgType || "");
        return '<div class="card atk">' +
          '<div class="atkhead"><b>' + esc(a.name) + '</b><span class="tag">' + esc(a.source) + "</span></div>" +
          '<div class="spelltext">' + esc(drakeText(a.text)) + "</div>" +
          '<div class="btnrow">' +
            (a.dmg ? '<button class="btn small" data-act="atkDmg" data-dmg="' + a.dmg +
              '" data-type="' + esc(dmgType) + '" data-name="' + esc(a.name) + '">Урон ' +
              a.dmg.replace("d", "к") + "</button>" : "") +
            (a.note ? '<span class="muted" style="align-self:center">' + esc(a.note) + "</span>" : "") +
          "</div>" +
        "</div>";
      }).join("");
    }).join("");
  }

  function renderCombat() {
    const main = document.getElementById("combatMain");
    if (!main) return;
    const active = S.dragon.active;
    const curHp = active ? S.dragon.hp : S.hp.current;
    const maxHp = active ? S.dragon.max : S.hp.max;
    const pct = maxHp ? Math.round((100 * curHp) / maxHp) : 0;

    main.innerHTML =
      (active
        ? '<div class="card warn">Драконий облик активен: урон и лечение идут в хиты формы. ' +
          "<b>" + S.dragon.hp + " / " + S.dragon.max + "</b> " +
          '<button class="btn small" data-act="dragonOff">Вернуться</button></div>'
        : "") +
      '<div class="card hpcard">' +
        '<div class="hpline"><span>' + (active ? "Хиты формы" : "Хиты") + "</span>" +
          '<span class="hpbig">' + curHp + " / " + maxHp + "</span></div>" +
        '<div class="hpbar"><div style="width:' + pct + '%"></div></div>' +
        '<div class="hpctl">' +
          '<button class="btn" data-act="hp" data-d="-5">−5</button>' +
          '<button class="btn" data-act="hp" data-d="-1">−1</button>' +
          '<input data-sfield="hpCurrent" inputmode="numeric" value="' + curHp + '" aria-label="Текущие хиты">' +
          '<button class="btn" data-act="hp" data-d="1">+1</button>' +
          '<button class="btn" data-act="hp" data-d="5">+5</button>' +
        "</div>" +
        (active ? "" :
          '<div class="inline"><span>Временные</span>' +
          '<input data-sfield="temp" inputmode="numeric" value="' + S.hp.temp + '" style="max-width:90px" aria-label="Временные хиты">' +
          '<span>Максимум</span>' +
          '<input data-sfield="hpMax" inputmode="numeric" value="' + S.hp.max + '" style="max-width:90px" aria-label="Максимум хитов"></div>') +
      "</div>" +

      '<div class="btnrow">' +
        '<button class="btn" data-act="restShort">Короткий отдых</button>' +
        '<button class="btn primary" data-act="restLong">Длинный отдых</button>' +
      "</div>" +

      '<div class="card">' +
        '<div class="reshead"><b>Кости хитов</b><span class="muted">осталось ' +
          (D.combat.hitDice.total - S.hitDice.used) + " из " + D.combat.hitDice.total +
          " · к" + D.combat.hitDice.die + "</span></div>" +
        '<button class="btn small" data-act="hitdie">Потратить к' + D.combat.hitDice.die + "</button>" +
        '<div class="hint">Длинный отдых возвращает ' + Math.floor(D.combat.hitDice.total / 2) +
          ' кости. Короткий отдых сам по себе ничего не восстанавливает — трать кости вручную.</div>' +
      "</div>" +

      '<div class="card">' +
        '<div class="reshead"><b>Спасброски от смерти</b><span class="muted">успехи / провалы</span></div>' +
        '<div class="deathrow"><span>Успехи</span>' + pipsHTML(3 - S.death.succ, 3, "death", 'data-kind="succ"') + "</div>" +
        '<div class="deathrow"><span>Провалы</span>' + pipsHTML(3 - S.death.fail, 3, "death", 'data-kind="fail"') + "</div>" +
      "</div>" +

      '<div class="card">' +
        '<div class="reshead"><b>Состояние</b>' +
          '<span class="muted">истощение ' + S.exhaustion + " / 6</span></div>" +
        '<div class="btnrow">' +
          '<button class="btn small" data-act="exh" data-d="-1">Истощение −1</button>' +
          '<button class="btn small" data-act="exh" data-d="1">Истощение +1</button>' +
          '<button class="btn small' + (S.inspiration ? " primary" : "") + '" data-act="insp">' +
            (S.inspiration ? "Вдохновение есть" : "Вдохновения нет") + "</button>" +
        "</div>" +
        '<div class="field" style="margin-top:10px"><label>Концентрация</label>' +
          '<input data-sinput="concentration" value="' + esc(S.concentration) + '" placeholder="напр. Туманное облако"></div>' +
        '<div class="chips">' + D.conditions.map(function (c) {
          return '<button class="chipbtn' + (S.conditions.indexOf(c) >= 0 ? " on" : "") +
            '" data-act="cond" data-cond="' + esc(c) + '">' + esc(c) + "</button>";
        }).join("") + "</div>" +
      "</div>" +

      '<div class="card"><div class="field" style="margin-bottom:0"><label>Заметки к бою</label>' +
        '<textarea data-sinput="notes" rows="3" placeholder="Заметки, эффекты, зацепки">' + esc(S.notes) + "</textarea></div></div>";

    document.getElementById("combatResources").innerHTML = D.resources.map(function (r) {
      const max = resMax(r);
      return '<div class="rescard card">' +
        '<div class="reshead"><b>' + esc(r.name) + '</b><span class="muted">' +
          resAvail(r) + "/" + max + "</span></div>" +
        pipsHTML(S.res[r.id] || 0, max, "res", 'data-id="' + r.id + '"') +
        '<div class="hint">' + esc(r.hint) + "</div>" +
      "</div>";
    }).join("");

    document.getElementById("combatAttacks").innerHTML = D.attacks.map(function (a) {
      return '<div class="card atk">' +
        '<div class="atkhead"><b>' + esc(a.name) + "</b>" +
          '<span class="muted">' + (a.save ? "Сл " + a.dc + " · спас. " + a.save : "") + "</span></div>" +
        '<div class="btnrow">' +
          (a.hit != null ? '<button class="btn small" data-act="atkHit" data-hit="' + a.hit +
            '" data-name="' + esc(a.name) + '">Атака ' + fmt(a.hit) + "</button>" : "") +
          (a.dmg ? '<button class="btn small" data-act="atkDmg" data-dmg="' + a.dmg +
            '" data-type="' + esc(a.type) + '" data-name="' + esc(a.name) + '">Урон ' +
            a.dmg.replace("d", "к") + "</button>" : "") +
          (a.radiant ? '<button class="btn small" data-act="atkDmg" data-dmg="' + a.radiant +
            '" data-type="излучением" data-name="' + esc(a.name) + ' — излучение">Излучение ' +
            a.radiant.replace("d", "к") + "</button>" : "") +
          (a.heal ? '<button class="btn small" data-act="swordHeal" data-dmg="' + a.heal +
            '">Лечение зарядом</button>' : "") +
        "</div>" +
        (a.note ? '<div class="hint">' + esc(drakeText(a.note)) + "</div>" : "") +
      "</div>";
    }).join("");

    renderSpecialActions();

    const modeBtn = function (mode, label) {
      return '<button class="' + (S.diceMode === mode ? "active" : "") + '" data-act="mode" data-mode="' +
        mode + '">' + label + "</button>";
    };
    document.getElementById("combatDice").innerHTML =
      '<div class="card no-print">' +
        '<div class="dicegrid">' + [4, 6, 8, 10, 12, 20, 100].map(function (s) {
          return '<button class="btn small" data-act="die" data-sides="' + s + '">к' + s + "</button>";
        }).join("") + "</div>" +
        '<div class="inline" style="margin-top:10px"><span>Модификатор</span>' +
          '<input data-sfield="diceMod" inputmode="numeric" value="' + esc(S.diceMod) + '" style="max-width:80px" aria-label="Модификатор броска">' +
        "</div>" +
        '<div class="seg3">' + modeBtn("normal", "Обычный") + modeBtn("adv", "Преим.") + modeBtn("dis", "Помеха") + "</div>" +
        '<button class="btn primary block" data-act="d20" style="margin-top:8px">Бросок к20 ' +
          fmt(int(S.diceMod, 0)) + "</button>" +
        '<div class="hint">Преимущество и помеха действуют на к20: навыки, спасброски, атаки.</div>' +
      "</div>";

    renderLog();
  }

  function renderLog() {
    const el = document.getElementById("combatLog");
    if (!el) return;
    if (!S.log.length) {
      el.innerHTML = '<div class="hint">Пока пусто.</div>';
      return;
    }
    el.innerHTML = '<div class="card logbox no-print">' + S.log.map(function (e) {
      const t = new Date(e.t).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
      return '<div class="logrow"><span class="logt">' + t + "</span><span>" + esc(e.text) + "</span></div>";
    }).join("") + '</div><button class="btn small no-print" data-act="clearLog">Очистить журнал</button>';
  }

  function renderMagic() {
    const top = document.getElementById("magicTop");
    if (!top) return;
    top.innerHTML =
      '<div class="card">' +
        '<div class="qgrid3">' +
          '<div><div class="ql">Сл заклинаний</div><div class="qv">' + D.spells.dc + "</div></div>" +
          '<div><div class="ql">Атака</div><div class="qv">' + fmt(D.spells.attack) + "</div></div>" +
          '<div><div class="ql">Характеристика</div><div class="qv small">' + D.spells.ability + "</div></div>" +
        "</div>" +
        '<div class="hint">Фокусировка: ' + esc(D.spells.focus) + "</div>" +
        '<div class="hint">Заклинания 1-го круга можно творить за ячейку 2-го.</div>' +
        '<div class="hint">В — вербальный, С — соматический, М — материальный компонент.</div>' +
      "</div>" +
      D.spells.slots.map(function (sl) {
        const used = S.slots[sl.level] || 0;
        return '<div class="card slotcard"><div class="reshead"><b>Ячейки ' + sl.level +
          ' круга</b><span class="muted">' + (sl.max - used) + "/" + sl.max + "</span></div>" +
          pipsHTML(used, sl.max, "slot", 'data-level="' + sl.level + '"') + "</div>";
      }).join("");

    const slotBtn = function (i, lvl) {
      const slot = D.spells.slots.filter(function (s) { return s.level === lvl; })[0];
      if (!slot) return "";
      const avail = slot.max - (S.slots[lvl] || 0);
      return '<button class="btn small" data-act="cast" data-i="' + i + '" data-slot="' + lvl + '"' +
        (avail ? "" : " disabled") + ">Ячейка " + lvl + " · " + avail + "/" + slot.max + "</button>";
    };

    document.getElementById("magicList").innerHTML = D.spells.list.map(function (sp, i) {
      const buttons = [];
      if (sp.level === 0) {
        buttons.push('<button class="btn small" data-act="cast" data-i="' + i + '">Сотворить</button>');
      } else {
        buttons.push(slotBtn(i, sp.level));
        if (sp.level === 1) buttons.push(slotBtn(i, 2));
      }
      if (sp.free) {
        const fr = resById(sp.free);
        const freeAvail = fr ? resAvail(fr) : 0;
        buttons.push('<button class="btn small" data-act="castFree" data-i="' + i + '"' +
          (freeAvail ? "" : " disabled") + ">Бесплатно" + (freeAvail ? "" : " · 0") + "</button>");
      }
      if (sp.link) buttons.push('<a class="btn small push" href="' + esc(sp.link) + '" target="_blank" rel="noopener">dnd.su ↗</a>');
      return '<div class="card spell">' +
        '<div class="spellhead"><b>' + esc(sp.name) + '</b><span class="tag">' +
          (sp.level === 0 ? "заговор" : sp.level + " круг") + "</span></div>" +
        '<div class="tags">' + sp.tags.map(function (t) {
          return '<span class="chip">' + esc(t) + "</span>";
        }).join("") + "</div>" +
        '<div class="hint"' + (/зм/.test(sp.components || "") ? ' style="color:var(--gold)"' : "") +
          '>Компоненты: ' + esc(sp.components || "—") + "</div>" +
        '<div class="spelltext">' + esc(sp.text) + "</div>" +
        '<div class="btnrow">' + buttons.join("") + "</div>" +
      "</div>";
    }).join("");

    const gift = function (id) {
      const r = resById(id);
      return '<div class="reshead" style="margin-top:8px"><b>' + esc(r.name) + '</b><span class="muted">' +
        resAvail(r) + "/" + resMax(r) + "</span></div>" +
        pipsHTML(S.res[r.id] || 0, resMax(r), "res", 'data-id="' + r.id + '"') +
        '<div class="hint">' + esc(r.hint) + "</div>";
    };
    const c = D.spells.cantrip;
    document.getElementById("magicExtra").innerHTML =
      '<div class="card spell">' +
        '<div class="spellhead"><b>' + esc(c.name) + '</b><span class="tag">заговор</span></div>' +
        '<div class="hint"' + (/зм/.test(c.components || "") ? ' style="color:var(--gold)"' : "") +
          '>Компоненты: ' + esc(c.components || "—") + "</div>" +
        '<div class="spelltext">' + esc(c.text) + "</div>" +
        (c.link ? '<div class="btnrow"><a class="btn small push" href="' + esc(c.link) +
          '" target="_blank" rel="noopener">dnd.su ↗</a></div>' : "") +
      "</div>" +
      '<div class="card"><b>Дары следопыта</b>' + gift("speakAnimals") + gift("beastSense") + "</div>";
  }

  function renderDragon() {
    const frost = document.getElementById("dragonFrost");
    if (!frost) return;
    const pct = S.drake.max ? Math.round((100 * S.drake.hp) / S.drake.max) : 0;
    const el = drakeElement();
    const elements = D.drake.elements || [];

    frost.innerHTML =
      '<div class="card hero"><div class="dragonmark">🐲</div><div class="hero-body">' +
        '<div class="hero-name">' + esc(D.drake.name) + "</div>" +
        '<div class="hero-title">' + esc(D.drake.type) + " · " + esc(el.name) + "</div>" +
        '<div class="hero-meta"><span>' + esc(D.drake.size) + " · КД " + D.drake.ac +
          " · " + D.drake.speed + "</span><span>Иммунитет: " + esc(el.name) + "</span></div>" +
      "</div></div>" +
      '<div class="card"><div class="reshead"><b>Сущность дракона</b><span class="muted">выбор при призыве</span></div>' +
        '<div class="chips">' + elements.map(function (e) {
          return '<button class="chipbtn' + (e.id === el.id ? " on" : "") +
            '" data-act="drakeElement" data-id="' + esc(e.id) + '">' + esc(e.name) + "</button>";
        }).join("") + "</div>" +
        '<div class="hint">Выбранная стихия определяет иммунитет Фроствинга, урон «Усиленных ударов», с 7 ур. — дополнительный урон укуса и сопротивление Аргентоса. С 11 ур. «Дыхание дрейка» выбирает тип независимо. По умолчанию — холод.</div>' +
      "</div>" +
      '<div class="card"><div class="hpline"><span>Хиты</span><span class="hpbig">' +
        S.drake.hp + " / " + S.drake.max + "</span></div>" +
        '<div class="hpbar"><div style="width:' + pct + '%"></div></div>' +
        '<div class="hpctl">' +
          '<button class="btn" data-act="drakeHp" data-d="-5">−5</button>' +
          '<button class="btn" data-act="drakeHp" data-d="-1">−1</button>' +
          '<input data-sfield="drakeHp" inputmode="numeric" value="' + S.drake.hp + '" aria-label="Хиты Фроствинга">' +
          '<button class="btn" data-act="drakeHp" data-d="1">+1</button>' +
          '<button class="btn" data-act="drakeHp" data-d="5">+5</button>' +
        "</div>" +
        '<button class="btn small" data-act="drakeReset" style="margin-top:8px">Восстановить хиты</button>' +
      "</div>" +
      '<div class="card"><div class="abilgrid smallgrid">' + D.drake.abilities.map(function (a) {
        return '<div class="abil"><div class="an">' + a.name + '</div><div class="as">' + a.score +
          '</div><div class="am">' + fmt(mod(a.score)) + "</div></div>";
      }).join("") + "</div>" +
        '<div class="hint">Спасброски: ' + esc(D.drake.saves) + "</div>" +
        '<div class="hint">' + esc(D.drake.senses) + "</div>" +
        '<div class="hint">Языки: ' + esc(D.drake.languages) + "</div>" +
        '<div class="hint">Укус: ' + fmt(D.drake.bite.hit) + " / " + D.drake.bite.dmg.replace("d", "к") + "</div>" +
        '<button class="btn small" data-act="atkHit" data-hit="' + D.drake.bite.hit +
          '" data-name="Укус Фроствинга" style="margin-top:6px">Атака укусом</button> ' +
        '<button class="btn small" data-act="atkDmg" data-dmg="' + D.drake.bite.dmg +
          '" data-type="колющий" data-name="Укус Фроствинга">Урон</button>' +
      "</div>" +
      '<div class="card"><b>Реакция</b><div class="spelltext">' + esc(drakeText(D.drake.reaction)) + "</div></div>" +
      '<div class="card"><b>Снаряжение и топливо</b><div class="hint">' + esc(D.drake.gear) +
        "</div><div class=\"hint\">" + esc(D.drake.fuel) + "</div></div>";

    document.getElementById("dragonProgress").innerHTML =
      '<div class="card"><table><thead><tr><th>Уровень</th><th>Размер</th><th>Что меняется</th></tr></thead><tbody>' +
      D.drake.progression.map(function (p) {
        return "<tr><td>" + esc(p.level) + "</td><td>" + esc(p.size) + "</td><td>" +
          esc(drakeText(p.text)) + "</td></tr>";
      }).join("") + "</tbody></table></div>";

    const active = S.dragon.active;
    const previewMax = S.hp.current * D.dragon.coefficient;
    const form = document.getElementById("dragonForm");
    form.innerHTML =
      '<div class="card">' +
        '<div class="spellhead"><b>' + esc(D.dragon.name) + '</b><span class="tag">' +
          (active ? "активен" : "не активен") + "</span></div>" +
        (active
          ? '<div class="hpline"><span>Хиты формы</span><span class="hpbig">' + S.dragon.hp +
            " / " + S.dragon.max + "</span></div>" +
            '<div class="hpctl">' +
              '<button class="btn" data-act="dragonHp" data-d="-5">−5</button>' +
              '<button class="btn" data-act="dragonHp" data-d="-1">−1</button>' +
              '<input data-sfield="dragonHp" inputmode="numeric" value="' + S.dragon.hp + '" aria-label="Хиты драконьей формы">' +
              '<button class="btn" data-act="dragonHp" data-d="1">+1</button>' +
              '<button class="btn" data-act="dragonHp" data-d="5">+5</button>' +
            "</div>" +
            '<button class="btn small" data-act="dragonOff" style="margin-top:8px">Вернуться (÷' +
              D.dragon.coefficient + ", истощение +1)</button>"
          : '<div class="hint">При активации хиты формы = текущие × ' + D.dragon.coefficient +
            " = " + previewMax + ".</div>" +
            '<button class="btn primary" data-act="dragonOn" style="margin-top:8px">Принять облик</button>') +
      "</div>" +
      '<div class="card"><div class="reshead"><b>Параметры</b><span class="muted">' +
        esc(D.dragon.size) + " · КД " + D.dragon.ac + "</span></div>" +
        '<div class="abilgrid smallgrid">' + D.dragon.abilities.map(function (a) {
          return '<div class="abil"><div class="an">' + a.name + '</div><div class="as">' + a.score +
            '</div><div class="am">' + fmt(mod(a.score)) + "</div></div>";
        }).join("") + "</div>" +
        '<div class="hint">' + esc(D.dragon.speed) + "</div>" +
        '<div class="hint">' + esc(D.dragon.senses) + "</div>" +
      "</div>" +
      '<div class="card"><b>Атаки</b>' + D.dragon.attacks.map(function (a) {
        return '<div class="atk"><div class="atkhead"><b>' + esc(a.name) + '</b><span class="muted">' +
          fmt(a.hit) + " / " + a.dmg.replace("d", "к") + " " + esc(a.type) + "</span></div>" +
          '<div class="btnrow">' +
            '<button class="btn small" data-act="atkHit" data-hit="' + a.hit + '" data-name="' +
              esc(a.name) + '">Атака</button>' +
            '<button class="btn small" data-act="atkDmg" data-dmg="' + a.dmg + '" data-type="' +
              esc(a.type) + '" data-name="' + esc(a.name) + '">Урон</button>' +
          "</div><div class=\"hint\">" + esc(a.note) + "</div></div>";
      }).join("") + "</div>" +
      '<div class="card"><div class="reshead"><b>Дыхание</b><span class="tag ' +
        (S.dragon.active ? (S.dragonBreath.ready ? "ready" : "cooling") : "") + '">' +
        (S.dragon.active ? (S.dragonBreath.ready ? "готово" : "перезарядка") : "только в облике") +
        "</span></div>" +
        '<div class="hint">Перезарядка ' + esc(D.dragon.breath.recharge) +
          ': в начале каждого хода бросайте к6; 5–6 — дыхание восстановлено.</div>' +
        D.dragon.breath.options.map(function (o) {
          const disabled = !S.dragon.active || !S.dragonBreath.ready;
          return '<div class="breathopt"><div class="reshead"><b>' + esc(o.name) + "</b></div>" +
            '<div class="hint">' + esc(o.text) + "</div>" +
            '<div class="btnrow">' +
              '<button class="btn small" data-act="dragonBreath" data-kind="' + o.id + '"' +
                (disabled ? " disabled" : "") + ">Использовать</button>" +
              (o.dmg ? '<button class="btn small" data-act="atkDmg" data-dmg="' + o.dmg +
                '" data-type="' + esc(o.type) + '" data-name="Дыхание дракона — ' + esc(o.name) +
                '">Урон ' + o.dmg.replace("d", "к") + "</button>" : "") +
            "</div></div>";
        }).join("") +
        '<div class="btnrow"><button class="btn small" data-act="dragonRecharge"' +
          (S.dragon.active ? "" : " disabled") + ">Бросок перезарядки (к6)</button></div>" +
        (S.dragonBreath.last != null
          ? '<div class="hint">Последний бросок: ' + S.dragonBreath.last + "</div>"
          : "") +
      "</div>" +
      '<div class="card"><b>Драконьи заклинания</b><div class="hint">Каждое 1 / день, без материальных компонентов, Сл 13.</div>' +
        D.dragon.spells.map(function (sp) {
          const used = S.dspells[sp.id] || 0;
          return '<div class="resrow"><div><b>' + esc(sp.name) + '</b><div class="hint">' +
            esc(sp.text) + "</div></div>" +
            "<div>" + pipsHTML(used, 1, "dspell", 'data-id="' + sp.id + '"') +
            (sp.link ? ' <a class="linkbtn" href="' + esc(sp.link) + '" target="_blank" rel="noopener">↗</a>' : "") +
            "</div></div>";
        }).join("") +
      "</div>" +
      '<div class="card"><b>Гуманоидная форма</b>' + D.dragon.humanoid.map(function (h) {
        return '<div class="eqrow"><div><span class="eqname">' + esc(h.name) +
          '</span><div class="hint">' + esc(h.text) + "</div></div></div>";
      }).join("") + "</div>" +
      '<div class="card warn">' + esc(D.dragon.exit) + "</div>";
  }

  function refreshHeader() {
    const h = document.getElementById("hStats");
    if (h) {
      const hp = S.dragon.active ? S.dragon.hp + "/" + S.dragon.max : S.hp.current + "/" + S.hp.max;
      const chips = [
        ["КД", D.combat.ac],
        [S.dragon.active ? "Форма" : "ХП", hp],
        ["Иниц.", fmt(D.combat.initiative)],
        ["Пасс.", D.combat.passivePerception]
      ];
      h.innerHTML = chips.map(function (c) {
        return '<span class="hchip"><b>' + c[1] + "</b> " + c[0] + "</span>";
      }).join("");
    }
    const q = document.getElementById("sheetQuick");
    if (q) q.innerHTML = quickHTML();
  }

  function commit() {
    save();
    refreshHeader();
    renderCombat();
    renderMagic();
    renderDragon();
  }

  function renderAll() {
    renderSheet();
    renderCombat();
    renderMagic();
    renderDragon();
    refreshHeader();
  }

  /* ---------- действия ---------- */

  function applyHp(delta) {
    if (S.dragon.active) {
      S.dragon.hp = clamp(S.dragon.hp + delta, 0, S.dragon.max);
      return;
    }
    if (delta < 0) {
      let dmg = -delta;
      const absorbed = Math.min(S.hp.temp, dmg);
      S.hp.temp -= absorbed;
      dmg -= absorbed;
      S.hp.current = clamp(S.hp.current - dmg, 0, S.hp.max);
    } else {
      S.hp.current = clamp(S.hp.current + delta, 0, S.hp.max);
    }
  }

  function spendHitDie() {
    const hd = D.combat.hitDice;
    if (S.hitDice.used >= hd.total) { toastSafe("Кости хитов закончились"); return; }
    const r = randDie(hd.die);
    const heal = Math.max(0, r + mod(scoreOf("con")));
    S.hitDice.used += 1;
    S.hp.current = clamp(S.hp.current + heal, 0, S.hp.max);
    pushLog("Кость хитов к" + hd.die + ": " + r + " " + fmt(mod(scoreOf("con"))) +
      " = " + heal + " хитов");
    toastSafe("Восстановлено " + heal + " хитов");
  }

  function longRest() {
    if (S.dragon.active) { toastSafe("Сначала вернись из драконьего облика"); return; }
    S.hp.current = S.hp.max;
    S.hp.temp = 0;
    S.hitDice.used = clamp(S.hitDice.used - Math.floor(D.combat.hitDice.total / 2), 0, D.combat.hitDice.total);
    S.death = { succ: 0, fail: 0 };
    D.spells.slots.forEach(function (sl) { S.slots[sl.level] = 0; });
    D.resources.forEach(function (r) {
      if (r.reset === "dawn") {
        const regained = randDie(3);
        S.res[r.id] = Math.max(0, (S.res[r.id] || 0) - regained);
        pushLog("Заряды клинка: восстановлено " + regained + " (1к3)");
      } else {
        S.res[r.id] = 0;
      }
    });
    D.dragon.spells.forEach(function (sp) { S.dspells[sp.id] = 0; });
    S.drake.hp = S.drake.max;
    S.concentration = "";
    S.exhaustion = Math.max(0, S.exhaustion - 1);
    S.dragonBreath = { ready: true, last: null };
    pushLog("Длинный отдых: хиты, ячейки и ресурсы восстановлены");
    commit();
    toastSafe("Длинный отдых завершён");
  }

  function shortRest() {
    toastSafe("Короткий отдых: потрать кости хитов, если нужно");
  }

  function dragonOn() {
    if (S.dragon.active) return;
    const r = resById("dragonForm");
    if (resAvail(r) <= 0) { toastSafe("Драконий облик уже использован"); return; }
    if (S.hp.current <= 0) { toastSafe("Персонаж без сознания"); return; }
    S.dragon.active = true;
    S.dragon.max = S.hp.current * D.dragon.coefficient;
    S.dragon.hp = S.dragon.max;
    S.dragonBreath = { ready: true, last: null };
    S.res.dragonForm = (S.res.dragonForm || 0) + 1;
    pushLog("Принят облик молодого серебряного дракона: " + S.dragon.max + " хитов");
    commit();
    toastSafe("Драконий облик активен");
  }

  function dragonOff() {
    if (!S.dragon.active) return;
    const formHp = S.dragon.hp;
    S.dragon.active = false;
    S.hp.current = formHp <= 0 ? 0 : Math.max(1, Math.floor(formHp / D.dragon.coefficient));
    S.exhaustion = clamp(S.exhaustion + 1, 0, 6);
    S.dragon.hp = 0;
    S.dragon.max = 0;
    pushLog(formHp <= 0
      ? "Форма пала: возврат с 0 хитов"
      : "Возврат из облика: " + S.hp.current + " хитов, истощение +1");
    commit();
    toastSafe(formHp <= 0 ? "Форма пала: нужны спасброски от смерти" : "Возврат в гуманоидный облик");
  }

  function castSpell(i, free, slotLevel) {
    const sp = D.spells.list[i];
    if (!sp) return;
    if (free) {
      const r = resById(sp.free || "featHeal");
      if (resAvail(r) <= 0) { toastSafe("Бесплатное использование уже потрачено"); return; }
      S.res[r.id] = (S.res[r.id] || 0) + 1;
      pushLog("Бесплатно: " + sp.name);
      commit();
      toastSafe("Применено без ячейки");
      return;
    }
    if (!sp.level) {
      pushLog("Заговор: " + sp.name);
      renderLog();
      toastSafe("Заговор сотворён");
      return;
    }
    const lvl = slotLevel || sp.level;
    if (lvl < sp.level) { toastSafe("Ячейка ниже круга заклинания"); return; }
    const slot = D.spells.slots.filter(function (sl) { return sl.level === lvl; })[0];
    if (!slot) { toastSafe("Нет ячейки " + lvl + " круга"); return; }
    if ((S.slots[lvl] || 0) >= slot.max) { toastSafe("Нет свободных ячеек " + lvl + " круга"); return; }
    S.slots[lvl] = (S.slots[lvl] || 0) + 1;
    pushLog("Ячейка " + lvl + " круга: " + sp.name +
      (lvl > sp.level ? " (заклинание " + sp.level + " круга)" : ""));
    commit();
    toastSafe("Потрачена ячейка " + lvl + " круга");
  }

  function healWithSword(formula) {
    if (S.dragon.active) { toastSafe("В драконьем облике клинок недоступен"); return; }
    if (S.hp.current >= S.hp.max) { toastSafe("Хиты уже полны"); return; }
    const r = resById("crystalCharges");
    if (resAvail(r) <= 0) { toastSafe("Заряды клинка закончились"); return; }
    const roll = rollFormula(formula) || { total: randDie(8), detail: "1к8" };
    S.res.crystalCharges = (S.res.crystalCharges || 0) + 1;
    S.hp.current = clamp(S.hp.current + roll.total, 0, S.hp.max);
    const left = resMax(r) - (S.res.crystalCharges || 0);
    pushLog("Хрустальный клинок: лечение " + roll.total + " (" + roll.detail + "), зарядов осталось " + left + "/" + resMax(r));
    commit();
    toastSafe("Восстановлено " + roll.total + " хитов");
  }

  document.addEventListener("click", function (e) {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const act = b.dataset.act;

    if (act === "hp") {
      applyHp(int(b.dataset.d, 0));
      commit();
    } else if (act === "hitdie") {
      spendHitDie();
      commit();
    } else if (act === "restShort") {
      shortRest();
    } else if (act === "restLong") {
      longRest();
    } else if (act === "death") {
      const kind = b.dataset.kind;
      const n = int(b.dataset.n, 1);
      const cur = S.death[kind] || 0;
      S.death[kind] = n <= cur ? n - 1 : n;
      pushLog("Спасброски от смерти: успехи " + S.death.succ + ", провалы " + S.death.fail);
      commit();
    } else if (act === "exh") {
      S.exhaustion = clamp(S.exhaustion + int(b.dataset.d, 0), 0, 6);
      commit();
    } else if (act === "insp") {
      S.inspiration = !S.inspiration;
      commit();
    } else if (act === "cond") {
      const c = b.dataset.cond;
      const i = S.conditions.indexOf(c);
      if (i >= 0) S.conditions.splice(i, 1); else S.conditions.push(c);
      commit();
    } else if (act === "res") {
      const r = resById(b.dataset.id);
      if (!r) return;
      const max = resMax(r);
      const used = S.res[r.id] || 0;
      const avail = max - used;
      const n = int(b.dataset.n, 1);
      S.res[r.id] = n <= avail ? max - (n - 1) : max - n;
      commit();
    } else if (act === "slot") {
      const level = int(b.dataset.level, 1);
      const slot = D.spells.slots.filter(function (sl) { return sl.level === level; })[0];
      if (!slot) return;
      const used = S.slots[level] || 0;
      const avail = slot.max - used;
      const n = int(b.dataset.n, 1);
      S.slots[level] = n <= avail ? slot.max - (n - 1) : slot.max - n;
      commit();
    } else if (act === "cast") {
      castSpell(int(b.dataset.i, 0), false, int(b.dataset.slot, 0));
    } else if (act === "castFree") {
      castSpell(int(b.dataset.i, 0), true);
    } else if (act === "atkHit") {
      rollD20(int(b.dataset.hit, 0), "Атака: " + b.dataset.name);
    } else if (act === "atkDmg") {
      rollDamage(b.dataset.dmg, "Урон: " + b.dataset.name, b.dataset.type);
    } else if (act === "swordHeal") {
      healWithSword(b.dataset.dmg || "1d8");
    } else if (act === "attuneAdd") {
      if (S.attunement.length < 3) { S.attunement.push(""); save(); renderEquipment(); }
    } else if (act === "attuneRemove") {
      S.attunement.splice(int(b.dataset.i, 0), 1);
      save();
      renderEquipment();
    } else if (act === "counterAdd") {
      S.counters.push({
        id: "counter-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        name: "", value: 0, max: null
      });
      save();
      renderCounters();
    } else if (act === "counterRemove") {
      S.counters = S.counters.filter(function (c) { return c.id !== b.dataset.id; });
      save();
      renderCounters();
    } else if (act === "counterInc") {
      const c = S.counters.filter(function (x) { return x.id === b.dataset.id; })[0];
      if (c) { c.value = Math.max(0, Number(c.value || 0) + 1); save(); renderCounters(); }
    } else if (act === "counterDec") {
      const c = S.counters.filter(function (x) { return x.id === b.dataset.id; })[0];
      if (c) { c.value = Math.max(0, Number(c.value || 0) - 1); save(); renderCounters(); }
    } else if (act === "save") {
      const key = b.dataset.key;
      rollD20(saveBonus(key), "Спасбросок " + (byKey[key] ? byKey[key].name : key));
    } else if (act === "skill") {
      const sk = D.skills[int(b.dataset.i, 0)];
      if (sk) rollD20(skillBonus(sk), sk.name);
    } else if (act === "die") {
      const sides = int(b.dataset.sides, 20);
      if (sides === 20) {
        rollD20(int(S.diceMod, 0), "к20");
      } else {
        const r = randDie(sides);
        pushLog("к" + sides + ": " + r);
        toastSafe("к" + sides + ": " + r);
      }
    } else if (act === "d20") {
      rollD20(int(S.diceMod, 0), "к20");
    } else if (act === "mode") {
      S.diceMode = b.dataset.mode;
      save();
      renderCombat();
    } else if (act === "xpAdd") {
      const input = document.getElementById("xpAmount");
      addXp(input ? input.value : 0);
      if (input) input.value = "";
    } else if (act === "xpQuick") {
      addXp(b.dataset.n);
    } else if (act === "xpUndo") {
      undoXp();
    } else if (act === "levelGo") {
      switchLevel(b.dataset.level);
    } else if (act === "drakeElement") {
      const el = (D.drake.elements || []).filter(function (e) { return e.id === b.dataset.id; })[0];
      if (!el || !S.drake || S.drake.element === el.id) return;
      S.drake.element = el.id;
      pushLog("Стихия Фроствинга: " + el.name);
      commit();
      toastSafe("Стихия Фроствинга: " + el.name);
    } else if (act === "drakeHp") {
      S.drake.hp = clamp(S.drake.hp + int(b.dataset.d, 0), 0, S.drake.max);
      commit();
    } else if (act === "drakeReset") {
      S.drake.hp = S.drake.max;
      commit();
      toastSafe("Хиты Фроствинга восстановлены");
    } else if (act === "dragonHp") {
      S.dragon.hp = clamp(S.dragon.hp + int(b.dataset.d, 0), 0, S.dragon.max);
      commit();
    } else if (act === "dragonOn") {
      dragonOn();
    } else if (act === "dragonOff") {
      dragonOff();
    } else if (act === "dragonBreath") {
      if (!S.dragon.active) { toastSafe("Только в драконьем облике"); return; }
      if (!S.dragonBreath.ready) { toastSafe("Дыхание на перезарядке"); return; }
      const opt = D.dragon.breath.options.filter(function (o) { return o.id === b.dataset.kind; })[0];
      if (!opt) return;
      S.dragonBreath.ready = false;
      pushLog("Дыхание дракона: " + opt.name + " (Сл " + D.dragon.breath.dc + ")");
      commit();
      toastSafe("Дыхание использовано: " + opt.name);
    } else if (act === "dragonRecharge") {
      if (!S.dragon.active) { toastSafe("Только в драконьем облике"); return; }
      const roll = randDie(6);
      const ok = roll >= 5;
      S.dragonBreath.ready = ok;
      S.dragonBreath.last = roll;
      pushLog("Перезарядка дыхания: к6 = " + roll + (ok ? " — готово" : " — на перезарядке"));
      commit();
      toastSafe("к6 = " + roll + (ok ? " — дыхание готово" : " — не восстановилось"));
    } else if (act === "dspell") {
      const id = b.dataset.id;
      const was = S.dspells[id] || 0;
      S.dspells[id] = was ? 0 : 1;
      if (!was) {
        const sp = D.dragon.spells.filter(function (x) { return x.id === id; })[0];
        if (sp) pushLog("Драконье заклинание: " + sp.name);
      }
      commit();
    } else if (act === "clearLog") {
      S.log = [];
      save();
      renderLog();
    }
  });

  document.addEventListener("change", function (e) {
    if (applyCounterField(e.target)) { renderCounters(); return; }
    const att = e.target.dataset && e.target.dataset.attune;
    if (att != null) {
      S.attunement[+att] = e.target.value;
      save();
      renderEquipment();
      return;
    }
    const f = e.target.dataset && e.target.dataset.sfield;
    if (!f) return;
    if (f === "hpCurrent") {
      const v = clamp(int(e.target.value, 0), 0, S.dragon.active ? S.dragon.max : S.hp.max);
      if (S.dragon.active) S.dragon.hp = v; else S.hp.current = v;
      commit();
    } else if (f === "hpMax") {
      S.hp.max = Math.max(1, int(e.target.value, S.hp.max));
      S.hp.current = clamp(S.hp.current, 0, S.hp.max);
      commit();
    } else if (f === "temp") {
      S.hp.temp = Math.max(0, int(e.target.value, 0));
      commit();
    } else if (f === "drakeHp") {
      S.drake.hp = clamp(int(e.target.value, 0), 0, S.drake.max);
      commit();
    } else if (f === "dragonHp") {
      S.dragon.hp = clamp(int(e.target.value, 0), 0, S.dragon.max);
      commit();
    } else if (f === "diceMod") {
      S.diceMod = e.target.value;
      save();
      renderCombat();
    }
  });

  document.addEventListener("input", function (e) {
    if (applyCounterField(e.target)) return;
    const att = e.target.dataset && e.target.dataset.attune;
    if (att != null) {
      S.attunement[+att] = e.target.value;
      save();
      return;
    }
    const f = e.target.dataset && e.target.dataset.sinput;
    if (!f) return;
    if (f === "notes") { S.notes = e.target.value; save(); }
    if (f === "concentration") { S.concentration = e.target.value; save(); }
  });

  /* ---------- экспорт, импорт, сброс ---------- */

  function buildStorePayload() {
    return {
      app: "argentos",
      version: 3,
      v: 2,
      exportedAt: new Date().toISOString(),
      wallet: window.WalletApp ? window.WalletApp.getState() : null,
      xp: W.xp,
      xpLog: W.xpLog,
      activeLevel: W.activeLevel,
      sheets: W.sheets,
      sheet: S
    };
  }

  function exportAll() {
    const payload = buildStorePayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "argentos-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click();
    URL.revokeObjectURL(a.href);
    toastSafe("Файл сохранён");
  }

  function importAll(file, done) {
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const parsed = JSON.parse(reader.result);
        let imported = false;
        if (parsed && parsed.wallet && window.WalletApp) {
          window.WalletApp.setState(parsed.wallet);
          imported = true;
        } else if (parsed && (parsed.wallets || parsed.lk)) {
          if (window.WalletApp) window.WalletApp.setState(parsed);
          imported = true;
        }
        if (parsed && parsed.sheets) {
          W = normalizeStore(parsed);
          S = W.sheets[W.activeLevel];
          D = ROOT.levels[W.activeLevel];
          loadData();
          save();
          imported = true;
        } else if (parsed && parsed.sheet) {
          S = normalizeSheet(parsed.sheet);
          W.sheets[W.activeLevel] = S;
          if (parsed.xp != null) W.xp = Math.max(0, int(parsed.xp, 0));
          save();
          imported = true;
        }
        if (!imported) { toastSafe("В файле нет данных приложения"); return; }
        renderAll();
        if (done) done();
        toastSafe("Импортировано");
      } catch (err) {
        toastSafe("Ошибка файла");
      }
    };
    reader.readAsText(file);
  }

  /* ---------- ссылка на данные ---------- */

  function bytesToB64url(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64urlToBytes(text) {
    let s = String(text).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function encodeSharePayload(payload) {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    if (typeof CompressionStream === "function") {
      try {
        const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
        const buf = await new Response(stream).arrayBuffer();
        return "z" + bytesToB64url(new Uint8Array(buf));
      } catch (e) {}
    }
    return "j" + bytesToB64url(bytes);
  }
  async function decodeShare(text) {
    const mode = text.charAt(0);
    const body = (mode === "z" || mode === "j") ? text.slice(1) : text;
    const bytes = b64urlToBytes(body);
    let json;
    if (mode === "z") {
      if (typeof DecompressionStream !== "function") throw new Error("Нет поддержки сжатия");
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      json = await new Response(stream).text();
    } else {
      json = new TextDecoder().decode(bytes);
    }
    return JSON.parse(json);
  }
  function buildSharePayload() {
    return {
      app: "argentos",
      v: 3,
      exportedAt: new Date().toISOString(),
      wallet: window.WalletApp ? window.WalletApp.getState() : null,
      xp: W.xp,
      xpLog: W.xpLog,
      activeLevel: W.activeLevel,
      sheets: W.sheets
    };
  }
  async function buildShareLink() {
    const encoded = await encodeSharePayload(buildSharePayload());
    return location.origin + location.pathname + "#d=" + encoded;
  }
  function clearShareHash() {
    try { history.replaceState(null, "", location.pathname + location.search); }
    catch (e) { location.hash = ""; }
  }
  async function copyText(text, box) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    if (box) {
      box.focus();
      box.select();
      try { return document.execCommand("copy"); } catch (e) {}
    }
    return false;
  }
  function closeOverlay(ov) {
    if (!ov) return;
    ov.remove();
    document.body.classList.remove("lock");
  }
  function openOverlay(html) {
    const ov = document.createElement("div");
    ov.className = "overlay open";
    ov.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' + html + "</div>";
    document.body.appendChild(ov);
    document.body.classList.add("lock");
    ov.addEventListener("click", function (e) {
      if (e.target === ov) closeOverlay(ov);
    });
    return ov;
  }
  async function shareLink() {
    let link;
    try { link = await buildShareLink(); }
    catch (e) { toastSafe("Не удалось создать ссылку"); return; }
    const ov = openOverlay(
      '<div class="sh-head"><div class="t">Поделиться данными</div><button class="x" data-close aria-label="Закрыть">×</button></div>' +
      '<div class="hint">Ссылка содержит текущий лист и кошелёк. Открывший её увидит эти данные.</div>' +
      '<textarea class="share-link" id="shareLinkBox" readonly rows="3" aria-label="Ссылка на данные"></textarea>' +
      '<div class="hint" id="shareLen"></div>' +
      '<button class="btn primary block" data-copy style="margin-top:8px">Скопировать ссылку</button>' +
      (navigator.share ? '<button class="btn block" data-native style="margin-top:8px">Поделиться…</button>' : "") +
      '<button class="btn block" data-close style="margin-top:8px">Закрыть</button>'
    );
    const box = ov.querySelector("#shareLinkBox");
    box.value = link;
    ov.querySelector("#shareLen").textContent = link.length > 8000
      ? "Ссылка длинная: " + link.length + " символов. Для мессенджеров надёжнее экспорт в файл."
      : "Длина ссылки: " + link.length + " символов.";
    ov.addEventListener("click", async function (e) {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.hasAttribute("data-close")) { closeOverlay(ov); return; }
      if (b.hasAttribute("data-copy")) {
        const ok = await copyText(link, box);
        toastSafe(ok ? "Ссылка скопирована" : "Скопируй ссылку из поля");
        return;
      }
      if (b.hasAttribute("data-native")) {
        try {
          await navigator.share({ title: "Аргентос", text: "Данные приложения «Аргентос»", url: link });
        } catch (err) {}
      }
    });
    box.focus();
    box.select();
  }
  function sharedSummary(payload) {
    const level = String(payload.activeLevel || ROOT.current);
    const sheetData = ROOT.levels[level] || D;
    const items = payload.wallet && Array.isArray(payload.wallet.items) ? payload.wallet.items.length : 0;
    const xp = Number(payload.xp) || 0;
    return sheetData.meta.name + " · " + level + " уровень · " +
      xp.toLocaleString("ru-RU") + " XP · предметов: " + items;
  }
  function applySharedPayload(payload) {
    if (payload.wallet && window.WalletApp) window.WalletApp.setState(payload.wallet);
    if (payload.sheets) {
      setStoreState({
        v: 2,
        xp: payload.xp,
        xpLog: payload.xpLog,
        activeLevel: payload.activeLevel,
        sheets: payload.sheets
      });
    } else if (payload.sheet) {
      S = normalizeSheet(payload.sheet);
      W.sheets[W.activeLevel] = S;
      if (payload.xp != null) W.xp = Math.max(0, int(payload.xp, 0));
      save();
      renderAll();
    }
    clearShareHash();
  }
  function showImportDialog(payload) {
    const ov = openOverlay(
      '<div class="sh-head"><div class="t">Данные из ссылки</div><button class="x" data-keep aria-label="Закрыть">×</button></div>' +
      '<div class="card" style="margin-bottom:10px"><div class="eqtitle">Что в ссылке</div>' +
        '<div class="spelltext">' + esc(sharedSummary(payload)) + "</div></div>" +
      '<div class="hint">Импорт заменит текущие лист и кошелёк на этом устройстве.</div>' +
      '<button class="btn primary block" data-apply style="margin-top:10px">Импортировать</button>' +
      '<button class="btn block" data-keep style="margin-top:8px">Оставить текущие данные</button>'
    );
    ov.addEventListener("click", function (e) {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.hasAttribute("data-apply")) {
        applySharedPayload(payload);
        closeOverlay(ov);
        toastSafe("Данные из ссылки загружены");
      } else if (b.hasAttribute("data-keep")) {
        closeOverlay(ov);
        clearShareHash();
      }
    });
  }
  async function handleSharedHash() {
    const m = /^#d=(.+)$/.exec(location.hash || "");
    if (!m) return;
    let payload = null;
    try { payload = await decodeShare(m[1]); }
    catch (e) { toastSafe("Ссылка с данными повреждена"); clearShareHash(); return; }
    if (!payload || payload.app !== "argentos") {
      toastSafe("В ссылке нет данных Аргентоса");
      clearShareHash();
      return;
    }
    showImportDialog(payload);
  }

  function resetAll(done) {
    if (!confirm("Сбросить лист и кошелёк? Это удалит всё игровое состояние.")) return;
    if (window.WalletApp) window.WalletApp.reset();
    W = normalizeStore(defStore());
    S = W.sheets[W.activeLevel];
    D = ROOT.levels[W.activeLevel];
    loadData();
    save();
    renderAll();
    if (done) done();
    toastSafe("Всё сброшено");
  }

  window.SheetApp = {
    getState: getSheetState,
    getStore: getStoreState,
    setState: setSheetState,
    setStore: setStoreState,
    setLevel: switchLevel,
    addXp: addXp,
    undoXp: undoXp,
    reset: resetSheet,
    exportAll: exportAll,
    importAll: importAll,
    resetAll: resetAll,
    shareLink: shareLink,
    buildShareLink: buildShareLink,
    refreshEquipment: renderEquipment
  };

  window.addEventListener("argentos:wallet-changed", renderEquipment);

  const shareBtn = document.getElementById("share");
  if (shareBtn) shareBtn.addEventListener("click", function () { shareLink(); });

  renderAll();
  if (typeof window.switchTab === "function") window.switchTab("sheet");
  window.addEventListener("hashchange", function () { handleSharedHash(); });
  handleSharedHash();
})();
