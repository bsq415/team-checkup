// 页面逻辑：一般不需要改。数据改 data.js，评语改 notes.js。
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function showError(msg) { var b = $("error"); b.hidden = false; b.innerHTML = "<b>页面加载出错</b><p>" + msg + "</p>"; }

  var RAW = window.MATCHES, NOTES = window.NOTES;
  if (!Array.isArray(RAW)) { showError("读取不到比赛数据（data.js）。请检查格式：逗号、引号、括号是否成对，是否误用了中文标点。"); return; }
  if (!NOTES || !Array.isArray(NOTES.选手)) { showError("读取不到教练评语（notes.js）。请检查 notes.js 的格式。"); return; }

  // ---------------- 英雄 → 位置（官方定位） ----------------
  var ROLE = {};
  "盖可 黑梦 铁臂 钛狐 K/O 斯凯 猎枭".split(" ").forEach(function (n) { ROLE[n] = "先锋"; });
  "钢锁 尚勃勒 零 奇乐 维斯 禁灭 贤者".split(" ").forEach(function (n) { ROLE[n] = "哨卫"; });
  "迷核 海神 蝰蛇 星礈 炼狱 暮蝶 幽影".split(" ").forEach(function (n) { ROLE[n] = "控场"; });
  "雷兹 遐思 不死鸟 壹决 霓虹 夜露 幻棱 芮娜 捷风".split(" ").forEach(function (n) { ROLE[n] = "决斗"; });
  var ROLES = ["决斗", "先锋", "控场", "哨卫"];
  var ROLE_VAR = { "决斗": "--r-duel", "先锋": "--r-init", "控场": "--r-ctrl", "哨卫": "--r-sent", "未知": "--muted" };
  function rcolor(r) { return "var(" + (ROLE_VAR[r] || "--muted") + ")"; }
  function roleTag(r, text) { return '<span class="role-tag" style="--rc:' + rcolor(r) + '">' + esc(text || r) + "</span>"; }

  var PF_NUM = ["伤害", "击败", "阵亡", "补枪", "助攻", "技能", "下包", "拆包", "地图评分", "评分变化"];
  var warnings = [];

  // ---------------- 选手 ----------------
  var players = NOTES.选手.map(function (p) { var o = Object.assign({}, p); o.known = true; return o; });
  var byId = {};
  players.forEach(function (p) { byId[p.id] = p; });
  function ensurePlayer(id) {
    if (byId[id]) return;
    var np = { id: id, 颜色: players.length + 1, 名次: 99, known: false };
    players.push(np); byId[id] = np;
    warnings.push("选手 " + esc(id) + " 不在 notes.js 里，已自动加入（暂无评语）。");
  }

  // ---------------- 解析比赛 ----------------
  var matches = [];
  RAW.forEach(function (m, i) {
    var where = "data.js 第 " + (i + 1) + " 场（" + esc(m && m.日期) + " " + esc(m && m.地图) + "）";
    if (!m || typeof m.日期 !== "string" || typeof m.地图 !== "string" || typeof m.我方 !== "number" || typeof m.对方 !== "number" || !Array.isArray(m.计分板)) {
      warnings.push(where + "：缺少 日期 / 地图 / 我方 / 对方 / 计分板，已跳过这场。"); return;
    }
    var sb = [];
    m.计分板.forEach(function (r, j) {
      if (!Array.isArray(r) || r.length < 11) { warnings.push(where + "：计分板第 " + (j + 1) + " 行应该有 11 项，已跳过。"); return; }
      var team = r[0], pid = r[1] || "", hero = r[2];
      var nums = r.slice(3, 11);
      if (team !== "我" && team !== "敌") { warnings.push(where + "：计分板第 " + (j + 1) + " 行队伍应为 \"我\" 或 \"敌\"。"); return; }
      if (nums.some(function (v) { return typeof v !== "number" || isNaN(v); })) { warnings.push(where + "：计分板第 " + (j + 1) + " 行有不是数字的项，已跳过。"); return; }
      if (!ROLE[hero]) warnings.push(where + "：不认识的英雄「" + esc(hero) + "」，位置记为未知。");
      if (pid) { if (team !== "我") warnings.push(where + "：选手 " + esc(pid) + " 被写在了敌方。"); ensurePlayer(pid); }
      sb.push({ team: team, pid: pid, hero: hero, role: ROLE[hero] || "未知", sc: nums[0], K: nums[1], D: nums[2], A: nums[3], tr: nums[4], fk: nums[5], pl: nums[6], df: nums[7] });
    });
    if (!sb.length) { warnings.push(where + "：计分板是空的，已跳过。"); return; }
    var perf = {};
    var P = m.表现页 || {};
    Object.keys(P).forEach(function (id) {
      var s = P[id] || {};
      var bad = PF_NUM.filter(function (f) { return s[f] !== null && (typeof s[f] !== "number" || isNaN(s[f])); });
      if (bad.length) { warnings.push(where + "：表现页 " + esc(id) + " 的 " + bad.join("、") + " 不是数字（没有就写 null）。"); return; }
      perf[id] = s;
    });
    var R = m.我方 + m.对方;
    var teamK = { "我": 0, "敌": 0 }, teamFK = { "我": 0, "敌": 0 };
    sb.forEach(function (r) { teamK[r.team] += r.K; teamFK[r.team] += r.fk; });
    sb.forEach(function (r) {
      r.lobby = 1 + sb.filter(function (x) { return x.sc > r.sc; }).length;
      r.teamRank = 1 + sb.filter(function (x) { return x.team === r.team && x.sc > r.sc; }).length;
      r.kshare = teamK[r.team] ? r.K / teamK[r.team] : 0;
      r.fkshare = teamFK[r.team] ? r.fk / teamFK[r.team] : 0;
      var en = sb.filter(function (x) { return x.team !== r.team && x.role === r.role; });
      r.mu = en.length ? r.sc - en.reduce(function (t, x) { return t + x.sc; }, 0) / en.length : null;
    });
    var byPid = {};
    sb.forEach(function (r) { if (r.pid) byPid[r.pid] = r; });
    var res = m.我方 > m.对方 ? "W" : m.我方 < m.对方 ? "L" : "D";
    matches.push({ i: i, date: m.日期, map: m.地图, us: m.我方, them: m.对方, time: m.时长 || "", R: R, res: res, sb: sb, byPid: byPid, perf: perf,
                   teamK: teamK, teamFK: teamFK, fkShare: R ? teamFK["我"] / R : 0, stack: Object.keys(byPid).length });
  });
  matches.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i; });
  matches.forEach(function (m, k) { m.k = k; });
  // 当天第几把
  var dayCount = {};
  matches.forEach(function (m) { dayCount[m.date] = (dayCount[m.date] || 0) + 1; m.dayIdx = dayCount[m.date]; });
  players.sort(function (a, b) { return ((a.名次 || 99) - (b.名次 || 99)) || ((a.颜色 || 99) - (b.颜色 || 99)); });
  var active = players.filter(function (p) { return matches.some(function (m) { return m.byPid[p.id]; }); });

  function color(p) { return "var(--s" + (((p.颜色 || 1) - 1) % 5 + 1) + ")"; }
  function cstyle(p) { return "--c:" + color(p); }

  // ---------------- 状态 ----------------
  var state = { win: 0, hidden: {}, tab: active.length ? active[0].id : null, heroTab: active.length ? active[0].id : null, role: "决斗", expanded: false };

  // ---------------- 统计 ----------------
  function sum(a) { return a.reduce(function (t, x) { return t + x; }, 0); }
  function mean(a) { a = a.filter(isNum); return a.length ? sum(a) / a.length : null; }
  function median(a) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }); var h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; }
  function sd(a) { var m = mean(a); if (m == null) return null; return Math.sqrt(mean(a.map(function (x) { return (x - m) * (x - m); }))); }
  function cw(id) { var el = $(id); return Math.max(300, Math.floor((el && el.clientWidth) || 560)); }
  function isNum(v) { return typeof v === "number" && !isNaN(v) && isFinite(v); }
  function countRe(str, re) { var t = 0, r; re.lastIndex = 0; while ((r = re.exec(str))) t += r[1] ? +r[1] : 1; return t; }

  function gamesOf(id) { return matches.filter(function (m) { return m.byPid[id]; }).map(function (m) { return { m: m, r: m.byPid[id], p: m.perf[id] || null }; }); }
  function windowed(id) { var g = gamesOf(id); return state.win ? g.slice(-state.win) : g; }
  function teamWin() { return state.win ? matches.slice(-state.win) : matches.slice(); }

  function agg(g) {
    if (!g.length) return null;
    var o = { n: g.length };
    o.w = g.filter(function (x) { return x.m.res === "W"; }).length;
    o.l = g.filter(function (x) { return x.m.res === "L"; }).length;
    o.d = o.n - o.w - o.l;
    o.winRate = o.w / o.n;
    var sc = g.map(function (x) { return x.r.sc; });
    o.sc = mean(sc); o.med = median(sc); o.sd = sd(sc); o.min = Math.min.apply(null, sc); o.max = Math.max.apply(null, sc);
    o.good = sc.filter(function (v) { return v >= 330; }).length; o.bad = sc.filter(function (v) { return v < 200; }).length;
    o.wSc = mean(g.filter(function (x) { return x.m.res === "W"; }).map(function (x) { return x.r.sc; }));
    o.lSc = mean(g.filter(function (x) { return x.m.res === "L"; }).map(function (x) { return x.r.sc; }));
    o.gap = isNum(o.wSc) && isNum(o.lSc) ? o.wSc - o.lSc : null;
    o.R = sum(g.map(function (x) { return x.m.R; }));
    ["K", "D", "A", "tr", "fk", "pl", "df"].forEach(function (k) { o[k] = sum(g.map(function (x) { return x.r[k]; })); });
    o.kpr = o.K / o.R; o.dpr = o.D / o.R; o.apr = o.A / o.R; o.fkpr = o.fk / o.R; o.trpr = o.tr / o.R; o.plpr = o.pl / o.R; o.dfpr = o.df / o.R;
    o.kd = o.D ? o.K / o.D : null;
    var tK = sum(g.map(function (x) { return x.m.teamK[x.r.team]; })), tFK = sum(g.map(function (x) { return x.m.teamFK[x.r.team]; }));
    o.kshare = tK ? o.K / tK : null; o.kp = tK ? (o.K + o.A) / tK : null; o.fkshare = tFK ? o.fk / tFK : null;
    o.lobby = mean(g.map(function (x) { return x.r.lobby; }));
    o.top3 = g.filter(function (x) { return x.r.lobby <= 3; }).length;
    o.bot3 = g.filter(function (x) { return x.r.lobby >= 8; }).length;
    o.botRate = o.bot3 / o.n;
    o.mvp = g.filter(function (x) { return x.r.lobby === 1; }).length;
    o.teamMvp = g.filter(function (x) { return x.r.teamRank === 1; }).length;
    var mus = g.map(function (x) { return x.r.mu; }).filter(isNum);
    o.mu = mean(mus); o.muN = mus.length; o.muWin = mus.filter(function (v) { return v > 0; }).length;
    var rc = {}, hc = {};
    g.forEach(function (x) { rc[x.r.role] = (rc[x.r.role] || 0) + 1; hc[x.r.hero] = (hc[x.r.hero] || 0) + 1; });
    o.roles = rc; o.heroes = hc; o.heroN = Object.keys(hc).length;
    o.mainRole = Object.keys(rc).sort(function (a, b) { return rc[b] - rc[a]; })[0];
    o.mainHero = Object.keys(hc).sort(function (a, b) { return hc[b] - hc[a]; })[0];
    var pg = g.filter(function (x) { return x.p && isNum(x.p.伤害); });
    o.pfN = pg.length;
    o.adr = mean(pg.map(function (x) { return x.p.伤害; }));
    o.util = mean(pg.map(function (x) { return x.p.技能; }));
    var pm = g.filter(function (x) { return x.p && isNum(x.p.地图评分); });
    o.mapR = mean(pm.map(function (x) { return x.p.地图评分; }));
    var hon = g.filter(function (x) { return x.p; }).map(function (x) { return String(x.p.荣誉 || ""); });
    o.clutch = sum(hon.map(function (h) { return countRe(h, /力克千钧\D{0,2}(\d*)/g); }));
    o.ace = sum(hon.map(function (h) { return countRe(h, /王牌精锐\D{0,2}(\d*)/g); }));
    // 打这些位置时的全场基准（按回合加权）
    var bw = { fk: 0, k: 0, d: 0, a: 0, tr: 0, pd: 0, sc: 0 };
    g.forEach(function (x) { var b = BASE[x.r.role] || BASE.all; bw.fk += b.fkpr * x.m.R; bw.k += b.kpr * x.m.R; bw.d += b.dpr * x.m.R; bw.a += b.apr * x.m.R; bw.tr += b.trpr * x.m.R; bw.pd += (b.plpr + b.dfpr) * x.m.R; bw.sc += b.sc; });
    o.base = { fkpr: bw.fk / o.R, kpr: bw.k / o.R, dpr: bw.d / o.R, apr: bw.a / o.R, trpr: bw.tr / o.R, pdpr: bw.pd / o.R, sc: bw.sc / o.n };
    return o;
  }

  // 全场基准：全部比赛里所有玩家（含对手、路人）
  var BASE = {};
  function buildBase(rows) {
    var R = sum(rows.map(function (x) { return x.R; }));
    var t = function (k) { return sum(rows.map(function (x) { return x.r[k]; })) / R; };
    return { n: rows.length, kpr: t("K"), dpr: t("D"), apr: t("A"), fkpr: t("fk"), trpr: t("tr"), plpr: t("pl"), dfpr: t("df"),
             sc: mean(rows.map(function (x) { return x.r.sc; })), fkshare: mean(rows.map(function (x) { return x.r.fkshare; })) };
  }
  (function () {
    var all = [];
    matches.forEach(function (m) { m.sb.forEach(function (r) { all.push({ r: r, R: m.R }); }); });
    BASE.all = all.length ? buildBase(all) : null;
    ROLES.forEach(function (role) {
      var rows = all.filter(function (x) { return x.r.role === role; });
      BASE[role] = rows.length ? buildBase(rows) : BASE.all;
    });
  })();

  // ---------------- 格式 ----------------
  var f0 = function (v) { return isNum(v) ? String(Math.round(v)) : "—"; };
  var f1 = function (v) { return isNum(v) ? (Math.round(v * 10) / 10).toFixed(1) : "—"; };
  var f2 = function (v) { return isNum(v) ? v.toFixed(2) : "—"; };
  var f3 = function (v) { return isNum(v) ? v.toFixed(3) : "—"; };
  var pct = function (v) { return isNum(v) ? Math.round(v * 100) + "%" : "—"; };
  var sgn = function (v) { return isNum(v) ? (v > 0 ? "+" : "") + Math.round(v) : "—"; };
  function short(d) { return d.length >= 10 ? d.slice(5) : d; }
  function resWord(m) { return m.res === "W" ? "胜" : m.res === "L" ? "负" : "平"; }
  function resHtml(m) { return '<span class="res-' + m.res + '">' + resWord(m) + " " + m.us + ":" + m.them + "</span>"; }
  function winLabel() { return state.win ? "最近 " + state.win + " 场" : "全部比赛"; }
  function playerTag(p, txt) { return '<span style="' + cstyle(p) + ';display:inline-flex;align-items:center;gap:6px"><span class="dot"></span>' + esc(txt || p.id) + "</span>"; }
  function th(p) { return '<th style="' + cstyle(p) + '"><span style="display:inline-flex;align-items:center;gap:6px"><span class="dot"></span>' + esc(p.id) + "</span></th>"; }
  function deltaChip(v, base, lowerBetter) {
    if (!isNum(v) || !isNum(base) || !base) return "";
    var d = v / base - 1, good = lowerBetter ? d < 0 : d > 0;
    if (Math.abs(d) < 0.03) return '<span class="delta flat">≈ 持平</span>';
    return '<span class="delta ' + (good ? "up" : "down") + '">' + (d > 0 ? "▲ +" : "▼ ") + Math.round(d * 100) + "%</span>";
  }

  var METRIC = {
    "表现分": [function (o) { return o.sc; }, f0], "击杀/回合": [function (o) { return o.kpr; }, f2], "死亡/回合": [function (o) { return o.dpr; }, f2],
    "助攻/回合": [function (o) { return o.apr; }, f2], "首杀/回合": [function (o) { return o.fkpr; }, f3], "补枪/回合": [function (o) { return o.trpr; }, f3],
    "下包/回合": [function (o) { return o.plpr; }, f3], "K/D": [function (o) { return o.kd; }, f2], "全场名次": [function (o) { return o.lobby; }, f2],
    "全场后三占比": [function (o) { return o.botRate; }, pct], "胜率": [function (o) { return o.winRate; }, pct], "最低表现分": [function (o) { return o.min; }, f0],
    "英雄数": [function (o) { return o.heroN; }, f0], "伤害": [function (o) { return o.adr; }, f0], "技能": [function (o) { return o.util; }, f2], "地图评分": [function (o) { return o.mapR; }, f0]
  };

  // ---------------- 提示框 ----------------
  var tip = $("tip");
  function showTipAt(html, x, y) {
    tip.innerHTML = html; tip.hidden = false;
    var w = tip.offsetWidth, h = tip.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    var left = x + 14, top = y + 14;
    if (left + w > vw - 8) left = x - w - 14;
    if (top + h > vh - 8) top = y - h - 14;
    tip.style.left = Math.max(8, left) + "px"; tip.style.top = Math.max(8, top) + "px";
  }
  function hideTip() { tip.hidden = true; var c = $("crosshair"); if (c) c.setAttribute("visibility", "hidden"); }
  document.addEventListener("pointermove", function (e) {
    var t = e.target.closest && e.target.closest("[data-tip]");
    if (t) showTipAt(t.getAttribute("data-tip"), e.clientX, e.clientY);
    else if (!(e.target.closest && e.target.closest("#trend"))) hideTip();
  });
  document.addEventListener("pointerdown", function (e) {
    var t = e.target.closest && e.target.closest("[data-tip]");
    if (t) showTipAt(t.getAttribute("data-tip"), e.clientX, e.clientY);
    else if (!(e.target.closest && e.target.closest("#trend"))) hideTip();
  });
  window.addEventListener("scroll", function () { if (!tip.hidden && !("ontouchstart" in window)) hideTip(); }, { passive: true });
  function tipAttr(html) { return ' data-tip="' + esc(html) + '"'; }

  // ---------------- 01 首屏 ----------------
  var counted = false;
  function countUp(el, to, dec, suffix) {
    if (counted || !isNum(to) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = (dec ? to.toFixed(dec) : Math.round(to)) + (suffix || ""); return; }
    var t0 = null, dur = 900;
    function step(t) {
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3), v = to * e;
      el.textContent = (dec ? v.toFixed(dec) : Math.round(v)) + (suffix || "");
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
    setTimeout(function () { el.textContent = (dec ? to.toFixed(dec) : Math.round(to)) + (suffix || ""); }, dur + 120);
  }
  function renderHero() {
    $("title").textContent = NOTES.标题 || "战队体检报告";
    document.title = NOTES.标题 || "战队体检报告";
    $("kicker").textContent = NOTES.副标题 || "VALORANT · COMPETITIVE";
    var first = matches.length ? matches[0].date : "—", last = matches.length ? matches[matches.length - 1].date : "—";
    $("heroCount").textContent = matches.length + " 场 · " + short(first) + "—" + short(last);
    $("meta").innerHTML = "数据 " + esc(first) + " ~ " + esc(last) + "，共 " + matches.length + " 场比赛（每场含 10 人计分板）· 评语更新于 " + esc(NOTES.评语更新 || "—") +
      (NOTES.评语依据 ? "<br>评语依据：" + esc(NOTES.评语依据) : "");
    var tw = teamWin();
    var W = tw.filter(function (m) { return m.res === "W"; }).length, L = tw.filter(function (m) { return m.res === "L"; }).length, D = tw.length - W - L;
    var ru = sum(tw.map(function (m) { return m.us; })), rt = sum(tw.map(function (m) { return m.them; }));
    var fk = sum(tw.map(function (m) { return m.teamFK["我"]; })), R = sum(tw.map(function (m) { return m.R; }));
    var kO = sum(tw.map(function (m) { return m.teamK["我"]; })), kE = sum(tw.map(function (m) { return m.teamK["敌"]; }));
    var stackFull = tw.filter(function (m) { return m.stack >= 5; }).length;
    var form = tw.slice(-10).map(function (m) { return '<span class="chip ' + m.res + '"' + tipAttr(esc(m.date) + " · " + esc(m.map) + " · " + resWord(m) + " " + m.us + ":" + m.them) + ">" + resWord(m) + "</span>"; }).join("");
    var k = [
      ["场次", tw.length, 0, "", "统计范围：" + winLabel()],
      ["胜率", tw.length ? W / tw.length * 100 : 0, 0, "%", W + " 胜 " + D + " 平 " + L + " 负"],
      ["回合", ru, 0, "", "我方 " + ru + " : " + rt + " 对方"],
      ["开局胜率", R ? fk / R * 100 : 0, 0, "%", "首杀 " + fk + " / " + R + " 回合"],
      ["全队 K/D", kE ? kO / kE : 0, 2, "", "击杀 " + kO + " : " + kE],
      ["五人齐排", stackFull, 0, "", "场，其余为三排 + 路人"]
    ];
    $("kpis").innerHTML = k.map(function (x, i) {
      return '<div class="kpi"><div class="k">' + x[0] + '</div><div class="v num" id="kpi' + i + '">0</div><div class="d">' + esc(x[4]) + "</div>" + (i === 1 ? '<div class="form">' + form + "</div>" : "") + "</div>";
    }).join("");
    k.forEach(function (x, i) { countUp($("kpi" + i), x[1], x[2], x[3]); });
    counted = true;
    var items = matches.slice().reverse().map(function (m) {
      return '<span class="it">' + esc(short(m.date)) + " " + esc(m.map) + '<b class="' + m.res + '">' + resWord(m) + " " + m.us + ":" + m.them + "</b></span>";
    }).join("");
    $("marquee").innerHTML = items + items;
    Array.prototype.forEach.call($("winSeg").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-win") === state.win)); });
    if (warnings.length) {
      var w = $("warnings"); w.hidden = false;
      w.innerHTML = "<b>数据提醒（不影响其他内容显示）</b><ul>" + warnings.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul>";
    }
  }

  // ---------------- 小走势线 ----------------
  function sparkline(scores, c) {
    var W = 200, H = 44, n = scores.length;
    if (!n) return "";
    var x = function (i) { return n === 1 ? W / 2 : 4 + i * (W - 8) / (n - 1); };
    var y = function (v) { return 4 + (H - 8) * (1 - Math.max(0, Math.min(500, v)) / 500); };
    var pts = scores.map(function (v, i) { return x(i).toFixed(1) + "," + y(v).toFixed(1); }).join(" ");
    return '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" style="width:100%;height:44px" aria-hidden="true">' +
      '<line x1="0" x2="' + W + '" y1="' + y(250) + '" y2="' + y(250) + '" stroke="var(--axis)" stroke-dasharray="3 3" stroke-width="1" vector-effect="non-scaling-stroke"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="' + c + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>';
  }

  // ---------------- 01 排名 ----------------
  function renderRank() {
    $("rankCards").innerHTML = active.map(function (p) {
      var g = windowed(p.id), a = agg(g);
      return '<div class="pcard" style="' + cstyle(p) + '" data-goto="' + esc(p.id) + '" role="button" tabindex="0">' +
        '<div class="rk num">' + (p.known && p.名次 < 99 ? p.名次 : "–") + "</div>" +
        '<div class="score">' + (isNum(p.评分) ? '<b class="num">' + p.评分.toFixed(1) + "</b><span>教练评分 / 10</span>" : "<span>暂无评分</span>") + (p.档位 ? '<span class="badge" style="margin-top:4px">' + esc(p.档位) + "</span>" : "") + "</div>" +
        '<div class="nm"><span class="dot"></span>' + esc(p.id) + "</div>" +
        '<div class="role">' + roleTag(a.mainRole, a.mainRole + " · " + a.mainHero) + " <span>" + esc(p.定位 || "") + "</span></div>" +
        '<div class="stats"><div><div class="k">均分</div><div class="v num">' + f0(a.sc) + '</div></div><div><div class="k">全场名次</div><div class="v num">' + f1(a.lobby) + '</div></div><div><div class="k">K/D</div><div class="v num">' + f2(a.kd) + "</div></div></div>" +
        sparkline(g.map(function (x) { return x.r.sc; }), color(p)) +
        '<div class="tiny">' + a.n + " 场 · " + a.w + "胜" + (a.d ? a.d + "平" : "") + a.l + "负 · 虚线 = 250 平均线</div>" +
        '<div class="one">' + esc(p.一句话 || "暂无评语") + "</div></div>";
    }).join("") || '<p class="muted">暂无数据</p>';
    $("rankNotes").innerHTML = (NOTES.排名说明 || []).map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") || "<li>暂无</li>";
  }

  // ---------------- 02 团队 ----------------
  function renderTeam() {
    var tw = teamWin();
    $("teamSub").textContent = "统计范围：" + winLabel() + "（" + tw.length + " 场）";
    // 地图
    var maps = {};
    tw.forEach(function (m) { var o = maps[m.map] || (maps[m.map] = { name: m.map, W: 0, L: 0, D: 0, us: 0, them: 0 }); o[m.res]++; o.us += m.us; o.them += m.them; });
    var arr = Object.keys(maps).map(function (k) { return maps[k]; }).sort(function (a, b) { return (b.W + b.L + b.D) - (a.W + a.L + a.D) || (b.W - a.W); });
    var maxN = Math.max.apply(null, arr.map(function (o) { return o.W + o.L + o.D; }).concat([1]));
    var W = cw("mapChart"), rowH = 34, lw = 74, rw = 92, bw = W - lw - rw, H = arr.length * rowH + 6;
    var s = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="地图胜负">'];
    arr.forEach(function (o, i) {
      var y = 4 + i * rowH, x = lw, unit = bw / maxN;
      s.push('<text class="lbl" x="0" y="' + (y + 18) + '">' + esc(o.name) + "</text>");
      [["W", "var(--good)", "胜"], ["D", "var(--muted)", "平"], ["L", "var(--bad)", "负"]].forEach(function (seg) {
        var n = o[seg[0]]; if (!n) return;
        var w = n * unit;
        s.push('<rect x="' + (x + 1) + '" y="' + (y + 4) + '" width="' + Math.max(2, w - 2) + '" height="' + (rowH - 12) + '" rx="4" fill="' + seg[1] + '" opacity="0.85"' + tipAttr("<b>" + esc(o.name) + "</b><br>" + seg[2] + " " + n + " 场") + "/>");
        if (w > 30) s.push('<text x="' + (x + w / 2) + '" y="' + (y + 19) + '" text-anchor="middle" style="fill:#fff;font-weight:700">' + n + seg[2] + "</text>");
        x += w;
      });
      var diff = o.us - o.them;
      s.push('<text class="lbl" x="' + (W - rw + 8) + '" y="' + (y + 18) + '">' + o.us + ":" + o.them + ' <tspan style="fill:' + (diff >= 0 ? "var(--good)" : "var(--bad)") + '">(' + (diff > 0 ? "+" : "") + diff + ")</tspan></text>");
    });
    s.push("</svg>");
    $("mapChart").innerHTML = s.join("") + '<div class="tiny">右侧为回合比分（括号内为净胜回合）</div>';
    // 组排人数
    var groups = {};
    tw.forEach(function (m) { var o = groups[m.stack] || (groups[m.stack] = { k: m.stack, ms: [] }); o.ms.push(m); });
    $("stackBox").innerHTML = Object.keys(groups).sort(function (a, b) { return b - a; }).map(function (k) {
      var ms = groups[k].ms, w = ms.filter(function (m) { return m.res === "W"; }).length, l = ms.filter(function (m) { return m.res === "L"; }).length, d = ms.length - w - l;
      var en = mean([].concat.apply([], ms.map(function (m) { return m.sb.filter(function (r) { return r.team === "敌"; }).map(function (r) { return r.sc; }); })));
      var rnd = mean([].concat.apply([], ms.map(function (m) { return m.sb.filter(function (r) { return r.team === "我" && !r.pid; }).map(function (r) { return r.sc; }); })));
      var who = {};
      ms.forEach(function (m) { Object.keys(m.byPid).forEach(function (id) { who[id] = (who[id] || 0) + 1; }); });
      var rate = ms.length ? w / ms.length : 0;
      return '<div style="margin:6px 0 16px"><div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><b style="font-size:15px">' + (k >= 5 ? "五人齐排" : k + " 人 + " + (5 - k) + " 路人") + '</b><span class="sub">' + ms.length + " 场 · " + w + "胜" + (d ? d + "平" : "") + l + "负</span>" +
        '<span class="num" style="margin-left:auto;font-size:28px;font-weight:700">' + pct(rate) + "</span></div>" +
        '<div class="bar" style="height:8px;--c:var(--good)"><i style="width:' + (rate * 100) + '%"></i></div>' +
        '<div class="tiny" style="margin-top:6px">对手平均表现分 ' + f0(en) + (isNum(rnd) ? " · 路人队友平均 " + f0(rnd) : "") + " · 出场：" +
        Object.keys(who).map(function (id) { return esc(id) + "×" + who[id]; }).join("、") + "</div></div>";
    }).join("") + '<p class="tiny">样本较小，只说明现象，不代表因果。</p>';
    // 每日战绩
    var days = {};
    tw.forEach(function (m) { (days[m.date] = days[m.date] || []).push(m); });
    $("dayBox").innerHTML = Object.keys(days).map(function (d) {
      var ms = days[d], w = ms.filter(function (m) { return m.res === "W"; }).length, l = ms.filter(function (m) { return m.res === "L"; }).length;
      return '<div style="display:flex;align-items:center;gap:10px;margin:7px 0;flex-wrap:wrap"><span class="num" style="width:54px;color:var(--ink-2)">' + esc(short(d)) + '</span><span class="form" style="margin:0">' +
        ms.map(function (m) { return '<span class="chip ' + m.res + '"' + tipAttr(esc(m.map) + " · " + resWord(m) + " " + m.us + ":" + m.them + "<br>开局胜率 " + pct(m.fkShare)) + ">" + esc(m.map.slice(0, 2)) + "</span>"; }).join("") +
        '</span><span class="tiny" style="margin-left:auto">' + w + "胜 " + l + "负</span></div>";
    }).join("");
    // 当天第几把
    var cols = [1, 2, 3, 4];
    var rows = active.map(function (p) {
      var g = windowed(p.id);
      return "<tr><th class=\"rowh\">" + playerTag(p) + "</th>" + cols.map(function (c) {
        var gg = g.filter(function (x) { return c < 4 ? x.m.dayIdx === c : x.m.dayIdx >= 4; });
        if (!gg.length) return '<td class="muted">—</td>';
        var v = mean(gg.map(function (x) { return x.r.sc; }));
        return '<td class="' + heatByScore(v) + '"' + tipAttr(esc(p.id) + " · 当天第 " + c + (c === 4 ? "+" : "") + " 把<br>平均 " + f0(v) + "（" + gg.length + " 场）") + '><b class="num">' + f0(v) + '</b> <span class="tiny">' + gg.length + "场</span></td>";
      }).join("") + "</tr>";
    }).join("");
    $("dayIdxTable").innerHTML = '<thead><tr><th class="rowh">选手</th><th>第 1 把</th><th>第 2 把</th><th>第 3 把</th><th>第 4 把+</th></tr></thead><tbody>' + rows + "</tbody>";
  }
  function heatByScore(v) { return !isNum(v) ? "" : v >= 330 ? "heat4" : v >= 280 ? "heat3" : v >= 240 ? "heat2" : "heat1"; }

  // ---------------- 03 总表 ----------------
  var ROWS = [
    ["基础"],
    ["场次", function (o) { return o.n; }, f0, 0], ["战绩", function (o) { return o.w + "胜" + (o.d ? o.d + "平" : "") + o.l + "负"; }, null, 0], ["胜率", function (o) { return o.winRate; }, pct, 1],
    ["表现分"],
    ["均值", function (o) { return o.sc; }, f0, 1], ["中位数", function (o) { return o.med; }, f0, 1], ["波动（标准差，越小越稳）", function (o) { return o.sd; }, f0, -1],
    ["最低", function (o) { return o.min; }, f0, 1], ["最高", function (o) { return o.max; }, f0, 1], ["≥330 优秀场", function (o) { return o.good; }, f0, 1], ["<200 低分场", function (o) { return o.bad; }, f0, -1],
    ["胜局均分", function (o) { return o.wSc; }, f0, 1], ["败局均分", function (o) { return o.lSc; }, f0, 1], ["胜负差（胜局 − 败局）", function (o) { return o.gap; }, f0, 0],
    ["计分板 · 每回合"],
    ["击杀", function (o) { return o.kpr; }, f2, 1], ["死亡（越低越好）", function (o) { return o.dpr; }, f2, -1], ["助攻", function (o) { return o.apr; }, f2, 1], ["K/D", function (o) { return o.kd; }, f2, 1],
    ["首杀", function (o) { return o.fkpr; }, f3, 1], ["补枪", function (o) { return o.trpr; }, f3, 1], ["下包", function (o) { return o.plpr; }, f3, 1], ["拆包", function (o) { return o.dfpr; }, f3, 1],
    ["击杀占队伍比", function (o) { return o.kshare; }, pct, 1], ["首杀占队伍比", function (o) { return o.fkshare; }, pct, 1], ["参与率（击杀+助攻）/队伍击杀", function (o) { return o.kp; }, pct, 1],
    ["全场 10 人"],
    ["平均名次（越小越好）", function (o) { return o.lobby; }, f2, -1], ["全场前三场数", function (o) { return o.top3; }, f0, 1], ["全场后三场数", function (o) { return o.bot3; }, f0, -1],
    ["全场第一", function (o) { return o.mvp; }, f0, 1], ["队内第一", function (o) { return o.teamMvp; }, f0, 1], ["对位差（对面同位置）", function (o) { return o.mu; }, sgn, 1],
    ["位置"],
    ["主位置", function (o) { return o.mainRole + "（" + o.roles[o.mainRole] + "）"; }, null, 0], ["主英雄", function (o) { return o.mainHero + "（" + o.heroes[o.mainHero] + "）"; }, null, 0], ["英雄数", function (o) { return o.heroN; }, f0, 0],
    ["表现页（仅截了表现页的比赛）"],
    ["表现页场数", function (o) { return o.pfN; }, f0, 0], ["伤害 / 回合", function (o) { return o.adr; }, f0, 1], ["技能 / 回合", function (o) { return o.util; }, f2, 1],
    ["地图评分均值", function (o) { return o.mapR; }, f0, 1], ["残局（力克千钧）", function (o) { return o.clutch; }, f0, 1], ["王牌（五杀）", function (o) { return o.ace; }, f0, 1]
  ];
  function bestOf(vals, dir) {
    var nums = vals.filter(isNum);
    if (!dir || nums.length < 2) return null;
    var b = dir > 0 ? Math.max.apply(null, nums) : Math.min.apply(null, nums);
    return nums.every(function (v) { return v === b; }) ? null : b;
  }
  function renderTable() {
    var A = active.map(function (p) { return agg(windowed(p.id)); });
    $("tableSub").textContent = "统计范围：每人" + winLabel();
    var head = '<thead><tr><th class="rowh">指标</th>' + active.map(th).join("") + "</tr></thead>";
    var body = ROWS.map(function (r) {
      if (r.length === 1) return '<tr class="grp"><th colspan="' + (active.length + 1) + '">' + r[0] + "</th></tr>";
      var vals = A.map(function (o) { return r[1](o); });
      var best = bestOf(vals, r[3]);
      return '<tr><th class="rowh">' + r[0] + "</th>" + vals.map(function (v) {
        return '<td class="num' + (best != null && v === best ? " best" : "") + '">' + (r[2] ? r[2](v) : esc(v)) + "</td>";
      }).join("") + "</tr>";
    }).join("");
    $("sumTable").innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  // ---------------- 04 全场对比 ----------------
  function renderLobby() {
    var head = '<thead><tr><th class="rowh">选手</th>' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (k) { return "<th>" + k + "</th>"; }).join("") + "<th>平均</th></tr></thead>";
    var body = active.map(function (p) {
      var g = windowed(p.id), a = agg(g);
      return '<tr><th class="rowh">' + playerTag(p) + "</th>" + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (k) {
        var c = g.filter(function (x) { return x.r.lobby === k; }).length, r = c / g.length;
        var cls = !c ? "" : r >= 0.3 ? "heat4" : r >= 0.2 ? "heat3" : r >= 0.1 ? "heat2" : "heat1";
        return '<td class="num ' + cls + '"' + tipAttr(esc(p.id) + " · 全场第 " + k + " 名<br>" + c + " 场（" + pct(r) + "）") + ">" + (c || '<span class="muted">·</span>') + "</td>";
      }).join("") + '<td class="num"><b>' + f1(a.lobby) + "</b></td></tr>";
    }).join("");
    $("lobbyHeat").innerHTML = head + "<tbody>" + body + "</tbody>";
    // 对位差
    var A = active.map(function (p) { return { p: p, a: agg(windowed(p.id)) }; }).filter(function (o) { return isNum(o.a.mu); });
    var ext = Math.max(40, Math.max.apply(null, A.map(function (o) { return Math.abs(o.a.mu); }))) * 1.15;
    var W = cw("matchupChart"), rowH = 40, lw = 70, rw = 104, bw = W - lw - rw, H = A.length * rowH + 26, cx = lw + bw / 2;
    var x = function (v) { return cx + v / ext * (bw / 2); };
    var s = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="对位差">'];
    s.push('<line x1="' + cx + '" x2="' + cx + '" y1="0" y2="' + (H - 18) + '" stroke="var(--axis)"/>');
    s.push('<text x="' + cx + '" y="' + (H - 4) + '" text-anchor="middle">0 = 和对面同位置持平</text>');
    A.forEach(function (o, i) {
      var y = i * rowH + 6, v = o.a.mu, x0 = Math.min(x(0), x(v)), w = Math.abs(x(v) - x(0));
      s.push('<text class="lbl" x="0" y="' + (y + 19) + '">' + esc(o.p.id) + "</text>");
      s.push('<rect x="' + x0 + '" y="' + (y + 5) + '" width="' + Math.max(2, w) + '" height="' + (rowH - 18) + '" rx="4" fill="' + color(o.p) + '"' + tipAttr("<b>" + esc(o.p.id) + "</b><br>平均对位差 " + sgn(v) + "<br>" + o.a.muWin + " / " + o.a.muN + " 场高于对面同位置") + "/>");
      s.push('<text class="lbl-strong" x="' + (W - rw + 8) + '" y="' + (y + 19) + '">' + sgn(v) + ' <tspan class="tiny" style="fill:var(--muted);font-weight:400">' + o.a.muWin + "/" + o.a.muN + "场占优</tspan></text>");
    });
    s.push("</svg>");
    $("matchupChart").innerHTML = s.join("");
    // 哑铃图
    var B = active.map(function (p) { return { p: p, a: agg(windowed(p.id)) }; });
    var vals = [].concat.apply([], B.map(function (o) { return [o.a.wSc, o.a.lSc]; })).filter(isNum);
    var lo = Math.floor((Math.min.apply(null, vals.concat([250])) - 20) / 50) * 50, hi = Math.ceil((Math.max.apply(null, vals.concat([330])) + 20) / 50) * 50;
    var W2 = cw("dumbbell"), narrow = W2 < 560, rh = 42, l2 = narrow ? 52 : 70, r2 = narrow ? 70 : 150, pw = W2 - l2 - r2, H2 = B.length * rh + 30;
    var X = function (v) { return l2 + (v - lo) / (hi - lo) * pw; };
    var t = ['<svg viewBox="0 0 ' + W2 + " " + H2 + '" role="img" aria-label="胜局与败局均分">'];
    for (var v = lo; v <= hi; v += (narrow ? 100 : 50)) {
      t.push('<line x1="' + X(v) + '" x2="' + X(v) + '" y1="0" y2="' + (H2 - 22) + '" stroke="' + (v === 250 ? "var(--axis)" : "var(--grid)") + '"' + (v === 250 ? ' stroke-dasharray="4 4"' : "") + "/>");
      t.push('<text x="' + X(v) + '" y="' + (H2 - 6) + '" text-anchor="middle">' + v + (v === 250 ? " 平均" : "") + "</text>");
    }
    B.forEach(function (o, i) {
      var y = i * rh + rh / 2, a = o.a;
      t.push('<text class="lbl" x="0" y="' + (y + 4) + '">' + esc(o.p.id) + "</text>");
      if (isNum(a.wSc) && isNum(a.lSc)) t.push('<line x1="' + X(a.lSc) + '" x2="' + X(a.wSc) + '" y1="' + y + '" y2="' + y + '" stroke="' + color(o.p) + '" stroke-width="3" opacity="0.55"/>');
      if (isNum(a.lSc)) t.push('<circle cx="' + X(a.lSc) + '" cy="' + y + '" r="8" fill="var(--surface)" stroke="' + color(o.p) + '" stroke-width="2.5"' + tipAttr("<b>" + esc(o.p.id) + "</b><br>败局均分 " + f0(a.lSc) + "（" + a.l + " 场）") + "/>");
      if (isNum(a.wSc)) t.push('<circle cx="' + X(a.wSc) + '" cy="' + y + '" r="8" fill="' + color(o.p) + '" stroke="var(--surface)" stroke-width="2"' + tipAttr("<b>" + esc(o.p.id) + "</b><br>胜局均分 " + f0(a.wSc) + "（" + a.w + " 场）") + "/>");
      t.push('<text class="lbl" x="' + (W2 - r2 + 10) + '" y="' + (y + 4) + '">差 <tspan class="lbl-strong">' + f0(a.gap) + "</tspan>" + (narrow ? "" : " · 波动 " + f0(a.sd)) + "</text>");
    });
    t.push("</svg>");
    $("dumbbell").innerHTML = t.join("");
  }

  // ---------------- 05 位置与英雄池 ----------------
  function renderRoles() {
    var W = cw("roleBars"), rh = 40, lw = 70, rw = 90, bw = W - lw - rw, H = active.length * rh + 4;
    var s = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="位置分布">'];
    active.forEach(function (p, i) {
      var g = windowed(p.id), a = agg(g), y = i * rh + 4, x = lw;
      s.push('<text class="lbl" x="0" y="' + (y + 20) + '">' + esc(p.id) + "</text>");
      ROLES.concat(["未知"]).forEach(function (r) {
        var n = a.roles[r] || 0; if (!n) return;
        var w = n / a.n * bw;
        var heroes = Object.keys(a.heroes).filter(function (h) { return (ROLE[h] || "未知") === r; }).map(function (h) { return h + "×" + a.heroes[h]; }).join("、");
        s.push('<rect x="' + (x + 1) + '" y="' + (y + 4) + '" width="' + Math.max(2, w - 2) + '" height="' + (rh - 12) + '" rx="5" fill="' + rcolor(r) + '"' + tipAttr("<b>" + esc(p.id) + " · " + r + "</b><br>" + n + " 场（" + pct(n / a.n) + "）<br>" + esc(heroes)) + "/>");
        if (w > 64) s.push('<text x="' + (x + 10) + '" y="' + (y + 21) + '" style="fill:#fff;font-weight:700;font-size:12px">' + r + " " + n + "</text>");
        else if (w > 26) s.push('<text x="' + (x + w / 2) + '" y="' + (y + 21) + '" text-anchor="middle" style="fill:#fff;font-weight:700;font-size:12px">' + n + "</text>");
        x += w;
      });
      s.push('<text class="lbl" x="' + (W - rw + 10) + '" y="' + (y + 20) + '">' + a.heroN + " 个英雄</text>");
    });
    s.push("</svg>");
    $("roleBars").innerHTML = s.join("");
    tabs("heroTabs", state.heroTab, "data-hero");
    var p = byId[state.heroTab], g = windowed(p.id);
    var heroes = {};
    g.forEach(function (x) { (heroes[x.r.hero] = heroes[x.r.hero] || []).push(x); });
    var hs = Object.keys(heroes).sort(function (a, b) { return heroes[b].length - heroes[a].length || (agg(heroes[b]).sc - agg(heroes[a]).sc); });
    $("heroTable").innerHTML = '<thead><tr><th class="rowh">英雄</th><th>场次</th><th>胜负</th><th>均分</th><th>K/D</th><th>首杀/回合</th><th>助攻/回合</th><th>全场名次</th></tr></thead><tbody>' +
      hs.map(function (h) {
        var a = agg(heroes[h]);
        return '<tr><th class="rowh">' + roleTag(ROLE[h] || "未知", h) + '</th><td class="num">' + a.n + "</td><td>" + a.w + "-" + (a.d ? a.d + "-" : "") + a.l + '</td><td class="num ' + heatByScore(a.sc) + '"><b>' + f0(a.sc) + '</b></td><td class="num">' + f2(a.kd) + '</td><td class="num">' + f3(a.fkpr) + '</td><td class="num">' + f2(a.apr) + '</td><td class="num">' + f1(a.lobby) + "</td></tr>";
      }).join("") + "</tbody>";
    var maps = {};
    g.forEach(function (x) { maps[x.m.map] = (maps[x.m.map] || 0) + 1; });
    var ms = Object.keys(maps).sort(function (a, b) { return maps[b] - maps[a]; });
    $("heroMap").innerHTML = '<thead><tr><th class="rowh">英雄</th>' + ms.map(function (m) { return "<th>" + esc(m.slice(0, 2)) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      hs.map(function (h) {
        return '<tr><th class="rowh">' + esc(h) + "</th>" + ms.map(function (m) {
          var gg = heroes[h].filter(function (x) { return x.m.map === m; });
          if (!gg.length) return '<td class="muted">·</td>';
          var v = mean(gg.map(function (x) { return x.r.sc; }));
          return '<td class="num ' + heatByScore(v) + '"' + tipAttr(esc(p.id) + " · " + esc(h) + " @ " + esc(m) + "<br>均分 " + f0(v) + "（" + gg.length + " 场）<br>" + gg.map(function (x) { return esc(short(x.m.date)) + " " + resWord(x.m) + " " + x.r.sc; }).join("<br>")) + "><b>" + f0(v) + '</b><span class="tiny">(' + gg.length + ")</span></td>";
        }).join("") + "</tr>";
      }).join("") + "</tbody>";
  }

  // ---------------- 06 位置对标 ----------------
  var BENCH = {
    "决斗": { hint: "决斗看开局：首杀越多越好，但死亡不能太高；首杀占比说明是否承担了队伍的突破任务。",
      m: [["表现分", "sc", f0, 1], ["首杀/回合", "fkpr", f3, 1], ["击杀/回合", "kpr", f2, 1], ["死亡/回合", "dpr", f2, -1], ["首杀占队伍", "fkshare", pct, 1], ["助攻/回合", "apr", f2, 1]] },
    "先锋": { hint: "先锋看道具与团队：助攻、下包（带包开点）是本职，击杀是加分项。",
      m: [["表现分", "sc", f0, 1], ["助攻/回合", "apr", f2, 1], ["下包/回合", "plpr", f3, 1], ["击杀/回合", "kpr", f2, 1], ["死亡/回合", "dpr", f2, -1], ["首杀/回合", "fkpr", f3, 1]] },
    "控场": { hint: "控场看存活与协同：活得久才能持续放烟，助攻和下包体现团队贡献。",
      m: [["表现分", "sc", f0, 1], ["助攻/回合", "apr", f2, 1], ["死亡/回合", "dpr", f2, -1], ["下包/回合", "plpr", f3, 1], ["击杀/回合", "kpr", f2, 1], ["补枪/回合", "trpr", f3, 1]] },
    "哨卫": { hint: "哨卫看守点与收尾：死亡少、拆包多、能补枪。残局次数见个人体检的表现页数据。",
      m: [["表现分", "sc", f0, 1], ["死亡/回合", "dpr", f2, -1], ["拆包/回合", "dfpr", f3, 1], ["补枪/回合", "trpr", f3, 1], ["击杀/回合", "kpr", f2, 1], ["助攻/回合", "apr", f2, 1]] }
  };
  function renderBench() {
    $("roleTabs").innerHTML = ROLES.map(function (r) { return '<button type="button" role="tab" data-role="' + r + '" aria-selected="' + (r === state.role) + '" style="--c:' + rcolor(r) + '">' + r + "</button>"; }).join("");
    var cfg = BENCH[state.role], b = BASE[state.role];
    $("roleHint").textContent = cfg.hint;
    var rows = active.map(function (p) {
      var g = windowed(p.id).filter(function (x) { return x.r.role === state.role; });
      return { p: p, g: g, a: g.length ? agg(g) : null };
    }).filter(function (o) { return o.a; });
    var head = '<thead><tr><th class="rowh">选手</th><th>场次</th><th>英雄</th>' + cfg.m.map(function (m) { return "<th>" + m[0] + "</th>"; }).join("") + "</tr></thead>";
    var baseRow = '<tr><th class="rowh"><span class="muted">全场基准</span></th><td class="num muted">' + (b ? b.n : "—") + '</td><td class="muted">所有人</td>' + cfg.m.map(function (m) { return '<td class="num muted">' + m[2](b ? b[m[1]] : null) + "</td>"; }).join("") + "</tr>";
    var body = rows.map(function (o) {
      var hs = Object.keys(o.a.heroes).map(function (h) { return h + "×" + o.a.heroes[h]; }).join("、");
      return '<tr><th class="rowh">' + playerTag(o.p) + '</th><td class="num">' + o.a.n + '</td><td class="left tiny">' + esc(hs) + "</td>" + cfg.m.map(function (m) {
        var v = o.a[m[1]];
        return '<td class="num"><b>' + m[2](v) + "</b>" + deltaChip(v, b ? b[m[1]] : null, m[3] < 0) + "</td>";
      }).join("") + "</tr>";
    }).join("");
    $("benchTable").innerHTML = head + "<tbody>" + baseRow + (body || '<tr><td colspan="' + (cfg.m.length + 3) + '" class="muted">统计范围内没有人打这个位置</td></tr>') + "</tbody>";
  }

  // ---------------- 07 开局 ----------------
  function renderOpening() {
    var tw = teamWin();
    var W = cw("openChart"), lw = 40, pw = W - lw - 16, rows = ["W", "D", "L"], names = { W: "胜", D: "平", L: "负" }, rh = 46, H = rows.length * rh + 30;
    var X = function (v) { return lw + v * pw; };
    var s = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="开局胜率与比赛结果">'];
    [0, 0.25, 0.5, 0.75, 1].forEach(function (v) {
      s.push('<line x1="' + X(v) + '" x2="' + X(v) + '" y1="0" y2="' + (H - 22) + '" stroke="' + (v === 0.5 ? "var(--axis)" : "var(--grid)") + '"' + (v === 0.5 ? ' stroke-dasharray="4 4"' : "") + "/>");
      s.push('<text x="' + X(v) + '" y="' + (H - 6) + '" text-anchor="middle">' + Math.round(v * 100) + "%</text>");
    });
    rows.forEach(function (r, i) {
      var y = i * rh + rh / 2;
      s.push('<text class="lbl" x="0" y="' + (y + 4) + '">' + names[r] + "</text>");
      var ms = tw.filter(function (m) { return m.res === r; }).sort(function (a, b) { return a.fkShare - b.fkShare; });
      var lastX = -99, lane = 0;
      ms.forEach(function (m) {
        var cx = X(m.fkShare);
        lane = cx - lastX < 12 ? (lane + 1) % 3 : 0; lastX = cx;
        var cy = y + (lane === 0 ? 0 : lane === 1 ? -11 : 11);
        var col = r === "W" ? "var(--good)" : r === "L" ? "var(--bad)" : "var(--muted)";
        s.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy + '" r="7" fill="' + col + '" fill-opacity="0.85" stroke="var(--surface)" stroke-width="2"' +
          tipAttr("<b>" + esc(m.date) + " · " + esc(m.map) + "</b><br>" + resWord(m) + " " + m.us + ":" + m.them + "<br>首杀 " + m.teamFK["我"] + " / " + m.R + " 回合（" + pct(m.fkShare) + "）") + "/>");
      });
    });
    s.push("</svg>");
    $("openChart").innerHTML = s.join("");
    var bins = [[0.55, 1.01, "≥55%"], [0.45, 0.55, "45%–55%"], [0, 0.45, "<45%"]];
    $("openSummary").innerHTML = bins.map(function (b) {
      var ms = tw.filter(function (m) { return m.fkShare >= b[0] && m.fkShare < b[1] && m.res !== "D"; });
      var w = ms.filter(function (m) { return m.res === "W"; }).length;
      return "开局胜率 " + b[2] + "：<b>" + w + " / " + ms.length + "</b> 胜" + (ms.length ? "（" + pct(w / ms.length) + "）" : "");
    }).join(" · ");
    // 个人首杀
    var A = active.map(function (p) { return { p: p, a: agg(windowed(p.id)) }; });
    var max = Math.max.apply(null, A.map(function (o) { return Math.max(o.a.fkpr, o.a.base.fkpr); }).concat([0.1])) * 1.15;
    var W2 = cw("fkChart"), rh2 = 44, lw2 = 70, rw2 = 120, bw2 = W2 - lw2 - rw2, H2 = A.length * rh2 + 6;
    var t = ['<svg viewBox="0 0 ' + W2 + " " + H2 + '" role="img" aria-label="个人首杀">'];
    A.forEach(function (o, i) {
      var y = i * rh2 + 4, w = o.a.fkpr / max * bw2, bx = lw2 + o.a.base.fkpr / max * bw2;
      t.push('<text class="lbl" x="0" y="' + (y + 21) + '">' + esc(o.p.id) + "</text>");
      t.push('<rect x="' + lw2 + '" y="' + (y + 6) + '" width="' + Math.max(2, w) + '" height="' + (rh2 - 18) + '" rx="4" fill="' + color(o.p) + '"' + tipAttr("<b>" + esc(o.p.id) + "</b><br>首杀 " + o.a.fk + " 次 / " + o.a.R + " 回合 = " + f3(o.a.fkpr) + "<br>所打位置基准 " + f3(o.a.base.fkpr) + "<br>占队伍首杀 " + pct(o.a.fkshare)) + "/>");
      t.push('<line x1="' + bx + '" x2="' + bx + '" y1="' + (y + 1) + '" y2="' + (y + rh2 - 7) + '" stroke="var(--ink)" stroke-width="2"/>');
      t.push('<text class="lbl-strong" x="' + (W2 - rw2 + 8) + '" y="' + (y + 21) + '">' + f3(o.a.fkpr) + ' <tspan style="fill:var(--muted);font-weight:400">占队 ' + pct(o.a.fkshare) + "</tspan></text>");
    });
    t.push("</svg>");
    $("fkChart").innerHTML = t.join("");
  }

  // ---------------- 08 阵容 ----------------
  function renderComp() {
    var tw = teamWin();
    var structs = {};
    tw.forEach(function (m) {
      var c = {}; m.sb.forEach(function (r) { if (r.team === "我") c[r.role] = (c[r.role] || 0) + 1; });
      m.comp = c;
      var key = ROLES.map(function (r) { return (c[r] || 0); }).join("-");
      var o = structs[key] || (structs[key] = { key: key, n: 0, w: 0 }); o.n++; if (m.res === "W") o.w++;
    });
    var noCtrl = tw.filter(function (m) { return !m.comp["控场"]; }).length;
    var missing = ROLES.map(function (r) { return [r, tw.filter(function (m) { return !m.comp[r]; }).length]; });
    $("compSummary").innerHTML = '<div class="grid3">' +
      '<div><div class="tiny">阵容结构（决斗-先锋-控场-哨卫）</div>' + Object.keys(structs).sort(function (a, b) { return structs[b].n - structs[a].n; }).map(function (k) {
        var o = structs[k]; return '<div style="display:flex;gap:10px;align-items:baseline;margin:4px 0"><b class="num" style="font-size:20px">' + k + '</b><span class="sub">' + o.n + " 场 · " + o.w + " 胜</span></div>";
      }).join("") + "</div>" +
      '<div><div class="tiny">缺位置的场次</div>' + missing.map(function (x) { return '<div style="margin:4px 0">' + roleTag(x[0]) + ' <b class="num">' + x[1] + "</b> 场缺</div>"; }).join("") + "</div>" +
      '<div><div class="tiny">结论</div><p>' + (noCtrl === 0 && missing.every(function (x) { return x[1] === 0; }) ? "统计范围内每场都有完整的四个位置，阵容结构本身没有缺位。胜负差异更多来自个人在位置上的发挥（见「按位置对标」）。" : "有 " + missing.filter(function (x) { return x[1]; }).map(function (x) { return x[0] + " " + x[1] + " 场"; }).join("、") + " 缺位，注意选人。") + "</p></div></div>";
    var order = { "决斗": 0, "先锋": 1, "控场": 2, "哨卫": 3, "未知": 4 };
    $("compTable").innerHTML = '<thead><tr><th class="rowh">日期</th><th>地图</th><th>结果</th><th>结构</th><th>我方 5 人（英雄 · 谁）</th></tr></thead><tbody>' +
      tw.slice().reverse().map(function (m) {
        var us = m.sb.filter(function (r) { return r.team === "我"; }).sort(function (a, b) { return order[a.role] - order[b.role]; });
        return '<tr><td class="rowh num">' + esc(short(m.date)) + "</td><td>" + esc(m.map) + "</td><td>" + resHtml(m) + '</td><td class="num">' + ROLES.map(function (r) { return m.comp[r] || 0; }).join("-") + '</td><td class="left">' +
          us.map(function (r) { return roleTag(r.role, r.hero + " · " + (r.pid || "路人")); }).join(" ") + "</td></tr>";
      }).join("") + "</tbody>";
  }

  // ---------------- 09 走势 ----------------
  var trendGeo = null;
  function renderTrendLegend() {
    $("trendLegend").innerHTML = active.map(function (p) {
      return '<button type="button" data-series="' + esc(p.id) + '" aria-pressed="' + (!state.hidden[p.id]) + '" style="' + cstyle(p) + '"><span class="ln"></span>' + esc(p.id) + "</button>";
    }).join("");
  }
  function renderTrend() {
    var box = $("trend");
    var W = Math.max(320, Math.floor(box.clientWidth || 900));
    var H = W < 600 ? 260 : 340;
    var ms = teamWin();
    var ml = 34, mr = 64, mt = 10, mb = 28, pw = W - ml - mr, ph = H - mt - mb;
    var step = ms.length > 1 ? pw / (ms.length - 1) : 0;
    var x = function (k) { return ms.length > 1 ? ml + k * step : ml + pw / 2; };
    var y = function (v) { return mt + ph * (1 - Math.max(0, Math.min(500, v)) / 500); };
    var s = ['<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="表现分走势">'];
    for (var v = 0; v <= 500; v += 100) {
      s.push('<line x1="' + ml + '" x2="' + (ml + pw) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + (v === 0 ? "var(--axis)" : "var(--grid)") + '"/>');
      s.push('<text x="' + (ml - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + "</text>");
    }
    [[250, "250 平均"], [330, "330 优秀"], [420, "420 顶级"]].forEach(function (r) {
      s.push('<line x1="' + ml + '" x2="' + (ml + pw) + '" y1="' + y(r[0]) + '" y2="' + y(r[0]) + '" stroke="var(--muted)" stroke-dasharray="4 4" opacity="0.7"/>');
      s.push('<text x="' + (ml + pw + 6) + '" y="' + (y(r[0]) + 4) + '">' + r[1] + "</text>");
    });
    var lastX = -999;
    ms.forEach(function (m, k) {
      if (k === 0 || m.date !== ms[k - 1].date) {
        if (k > 0) s.push('<line x1="' + (x(k) - step / 2) + '" x2="' + (x(k) - step / 2) + '" y1="' + mt + '" y2="' + (mt + ph) + '" stroke="var(--grid)"/>');
        if (x(k) - lastX >= 40) { s.push('<text x="' + x(k) + '" y="' + (H - 8) + '" text-anchor="middle">' + short(m.date) + "</text>"); lastX = x(k); }
      }
    });
    active.forEach(function (p) {
      if (state.hidden[p.id]) return;
      var pts = [];
      ms.forEach(function (m, k) { if (m.byPid[p.id]) pts.push([x(k), y(m.byPid[p.id].sc), k]); });
      if (!pts.length) return;
      var solid = [], dashed = [];
      for (var j = 1; j < pts.length; j++) {
        var seg = "M" + pts[j - 1][0].toFixed(1) + " " + pts[j - 1][1].toFixed(1) + " L" + pts[j][0].toFixed(1) + " " + pts[j][1].toFixed(1);
        (pts[j][2] - pts[j - 1][2] === 1 ? solid : dashed).push(seg);
      }
      if (dashed.length) s.push('<path d="' + dashed.join(" ") + '" fill="none" stroke="' + color(p) + '" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.5"/>');
      if (solid.length) s.push('<path d="' + solid.join(" ") + '" fill="none" stroke="' + color(p) + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
      pts.forEach(function (q) { s.push('<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="4" fill="' + color(p) + '" stroke="var(--surface)" stroke-width="2"/>'); });
    });
    s.push('<line id="crosshair" x1="0" x2="0" y1="' + mt + '" y2="' + (mt + ph) + '" stroke="var(--ink-2)" visibility="hidden"/>');
    s.push('<rect id="hit" x="' + (ml - 10) + '" y="0" width="' + (pw + 20) + '" height="' + H + '" fill="transparent"/>');
    s.push("</svg>");
    box.innerHTML = s.join("");
    trendGeo = { ms: ms, x: x, step: step, ml: ml, W: W };
    var move = function (ev) {
      var rect = box.getBoundingClientRect();
      var px = (ev.clientX - rect.left) * (W / rect.width);
      var g = trendGeo; if (!g.ms.length) return;
      var k = g.step ? Math.round((px - g.ml) / g.step) : 0;
      k = Math.max(0, Math.min(g.ms.length - 1, k));
      var m = g.ms[k], cx = g.x(k), c = $("crosshair");
      c.setAttribute("x1", cx); c.setAttribute("x2", cx); c.setAttribute("visibility", "visible");
      var rows = active.filter(function (p) { return m.byPid[p.id] && !state.hidden[p.id]; })
        .sort(function (a, b) { return m.byPid[b.id].sc - m.byPid[a.id].sc; })
        .map(function (p) { var r = m.byPid[p.id]; return '<div class="t-row" style="' + cstyle(p) + '"><span class="dot"></span>' + esc(p.id) + ' <span class="tiny">' + esc(r.hero) + "</span><b>" + r.sc + "</b></div>"; }).join("");
      showTipAt('<div class="t-head">' + esc(m.date) + " · " + esc(m.map) + " · " + resHtml(m) + "</div>" + (rows || '<div class="muted">已隐藏</div>'), ev.clientX, ev.clientY);
    };
    $("hit").addEventListener("pointermove", move);
    $("hit").addEventListener("pointerdown", move);
    $("hit").addEventListener("pointerleave", function (ev) { if (ev.pointerType === "mouse") hideTip(); });
  }

  // ---------------- 10 个人体检 ----------------
  function tabs(elId, cur, attr) {
    $(elId).innerHTML = active.map(function (p) {
      return '<button type="button" role="tab" ' + attr + '="' + esc(p.id) + '" aria-selected="' + (p.id === cur) + '" style="' + cstyle(p) + '"><span class="dot"></span>' + esc(p.id) + "</button>";
    }).join("");
  }
  function list(arr) { return arr && arr.length ? "<ul>" + arr.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>" : '<p class="muted">暂无</p>'; }
  function teamRank(get, dir, id) {
    var vals = active.map(function (p) { var a = agg(windowed(p.id)); return { id: p.id, v: a ? get(a) : null }; }).filter(function (o) { return isNum(o.v); });
    var mine = vals.filter(function (o) { return o.id === id; })[0];
    if (!mine) return "";
    return "队内第 " + (1 + vals.filter(function (o) { return dir > 0 ? o.v > mine.v : o.v < mine.v; }).length) + " / " + vals.length;
  }
  function radar(a, c) {
    var b = BASE.all;
    var axes = [
      ["表现", a.sc / b.sc, f0(a.sc) + " vs 全场 " + f0(b.sc)],
      ["火力", a.kpr / b.kpr, "击杀 " + f2(a.kpr) + "/回合 vs " + f2(b.kpr)],
      ["生存", b.dpr / a.dpr, "死亡 " + f2(a.dpr) + "/回合 vs " + f2(b.dpr) + "（越少越好）"],
      ["开局", a.fkpr / b.fkpr, "首杀 " + f3(a.fkpr) + "/回合 vs " + f3(b.fkpr)],
      ["协同", a.apr / b.apr, "助攻 " + f2(a.apr) + "/回合 vs " + f2(b.apr)],
      ["补枪", a.trpr / b.trpr, "补枪 " + f3(a.trpr) + "/回合 vs " + f3(b.trpr)],
      ["战术", (a.plpr + a.dfpr) / (b.plpr + b.dfpr), "下包+拆包 " + f3(a.plpr + a.dfpr) + "/回合 vs " + f3(b.plpr + b.dfpr) + "（受位置影响大）"]
    ];
    var W = 480, H = 350, cx = W / 2, cy = H / 2 + 4, R = 118, n = axes.length;
    var pt = function (i, r) { var ang = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + r * Math.cos(ang), cy + r * Math.sin(ang)]; };
    var rad = function (v) { return Math.max(0, Math.min(2, v)) / 2 * R; };
    var s = ['<svg viewBox="0 0 ' + W + " " + H + '" style="max-width:' + W + 'px;margin:0 auto" role="img" aria-label="数据雷达">'];
    [0.5, 1, 1.5, 2].forEach(function (lv) {
      s.push('<polygon points="' + axes.map(function (x, i) { return pt(i, rad(lv)).join(","); }).join(" ") + '" fill="none" stroke="' + (lv === 1 ? "var(--ink-2)" : "var(--grid)") + '"' + (lv === 1 ? ' stroke-dasharray="4 4"' : "") + "/>");
    });
    axes.forEach(function (x, i) { var e = pt(i, R); s.push('<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0] + '" y2="' + e[1] + '" stroke="var(--grid)"/>'); });
    s.push('<polygon points="' + axes.map(function (x, i) { return pt(i, rad(x[1])).join(","); }).join(" ") + '" fill="' + c + '" fill-opacity="0.22" stroke="' + c + '" stroke-width="2.5" stroke-linejoin="round"/>');
    axes.forEach(function (x, i) {
      var q = pt(i, rad(x[1]));
      s.push('<circle cx="' + q[0] + '" cy="' + q[1] + '" r="5" fill="' + c + '" stroke="var(--surface)" stroke-width="2"' + tipAttr("<b>" + x[0] + " ×" + f2(x[1]) + "</b><br>" + esc(x[2])) + "/>");
      var l = pt(i, R + 22), cos = Math.cos(-Math.PI / 2 + i * 2 * Math.PI / n);
      var anchor = Math.abs(cos) < 0.25 ? "middle" : cos > 0 ? "start" : "end";
      s.push('<text class="lbl" x="' + l[0] + '" y="' + (l[1] + 4) + '" text-anchor="' + anchor + '">' + x[0] + ' <tspan class="lbl-strong">×' + f2(x[1]) + "</tspan></text>");
    });
    s.push('<text x="' + cx + '" y="' + (H - 2) + '" text-anchor="middle">虚线圈 = 全场平均（×1.00），外圈 = 2 倍</text></svg>');
    return s.join("");
  }
  function renderPlayer() {
    if (!state.tab) { $("playerPanel").innerHTML = '<p class="muted">暂无数据</p>'; return; }
    tabs("playerTabs", state.tab, "data-tab");
    var p = byId[state.tab], g = windowed(p.id), a = agg(g);
    $("playerSub").textContent = "数据统计范围：" + winLabel() + "（" + a.n + " 场）· 雷达图为数据对比，不是主观打分";
    var KS = [
      ["表现分", function (o) { return o.sc; }, f0, 1], ["全场名次", function (o) { return o.lobby; }, f1, -1], ["K/D", function (o) { return o.kd; }, f2, 1],
      ["首杀/回合", function (o) { return o.fkpr; }, f3, 1], ["死亡/回合", function (o) { return o.dpr; }, f2, -1], ["助攻/回合", function (o) { return o.apr; }, f2, 1],
      ["补枪/回合", function (o) { return o.trpr; }, f3, 1], ["伤害（表现页）", function (o) { return o.adr; }, f0, 1]
    ];
    var kv = KS.map(function (k) { return '<div><div class="k">' + k[0] + '</div><div class="v num">' + k[2](k[1](a)) + '</div><div class="r">' + teamRank(k[1], k[3], p.id) + "</div></div>"; }).join("");
    var goals = (p.目标 || []).map(function (gl) {
      var M = METRIC[gl.指标], cur = M ? M[0](a) : null, fmt = M ? M[1] : f2;
      var unknown = !isNum(cur), ok = !unknown && (gl.方向 === "<=" ? cur <= gl.值 : cur >= gl.值);
      var prog = unknown ? 0 : gl.方向 === "<=" ? Math.min(1, gl.值 / Math.max(cur, 1e-9)) : Math.min(1, cur / (gl.值 || 1));
      return '<div class="goal" style="' + cstyle(p) + '"><b>' + esc(gl.指标) + " " + (gl.方向 === "<=" ? "≤" : "≥") + " " + esc(fmt(gl.值)) + "</b>" +
        '<span class="sub">当前 ' + (unknown ? (M ? "暂无数据" : "指标名写错了") : fmt(cur)) + "</span>" +
        '<span class="st ' + (unknown ? "unk" : ok ? "ok" : "no") + '">' + (unknown ? "？" : ok ? "✓ 已达标" : "✗ 未达标") + "</span>" +
        '<div class="bar"><i style="width:' + Math.round(prog * 100) + '%"></i></div></div>';
    }).join("") || '<p class="muted">暂无目标（在 notes.js 里填写）</p>';
    var recent = g.slice(-8).reverse().map(function (x) {
      return '<span class="chip ' + x.m.res + '" style="min-width:44px"' + tipAttr(esc(x.m.date) + " · " + esc(x.m.map) + "<br>" + resWord(x.m) + " " + x.m.us + ":" + x.m.them + " · " + esc(x.r.hero) + "<br>K/D/A " + x.r.K + "/" + x.r.D + "/" + x.r.A + " · 全场第 " + x.r.lobby) + '><span class="num">' + x.r.sc + "</span></span>";
    }).join("");
    $("playerPanel").innerHTML =
      '<div class="pp-top" style="' + cstyle(p) + '">' +
        '<div class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">' +
          (p.known && p.名次 < 99 ? '<span class="badge">第 ' + p.名次 + " 名</span>" : "") + (p.档位 ? '<span class="badge">' + esc(p.档位) + "</span>" : "") +
          (isNum(p.评分) ? '<span class="badge">教练评分 ' + p.评分.toFixed(1) + " / 10</span>" : "") + roleTag(a.mainRole, "主位置 " + a.mainRole + " · " + a.mainHero) + "</div>" +
          '<div class="pp-name" style="margin:10px 0 4px">' + esc(p.id) + '</div><div class="sub">' + esc(p.定位 || "") + "</div>" +
          '<div class="quote">' + esc(p.一句话 || "") + "</div>" +
          '<div class="kv">' + kv + "</div>" +
          '<div class="tiny" style="margin-top:12px">最近 8 场（数字为表现分，新的在左）</div><div class="form">' + recent + "</div>" +
        "</div>" +
        '<div class="card"><h3>数据雷达 <span class="tiny">和全场所有玩家的平均值比（×1.00 = 平均）</span></h3>' + radar(a, color(p)) + "</div>" +
      "</div>" +
      '<div class="grid2" style="margin-top:14px">' +
        '<div class="card listbox plus"><h3>优点</h3>' + list(p.优点) + "</div>" +
        '<div class="card listbox minus"><h3>问题</h3>' + list(p.问题) + "</div>" +
      "</div>" +
      '<div class="grid2" style="margin-top:14px">' +
        '<div class="card listbox todo"><h3>体检结论</h3><p>' + esc(p.结论 || "暂无") + "</p><h3 style=\"margin-top:12px\">提升方案</h3>" + list(p.方案) + "</div>" +
        '<div class="card"><h3>目标追踪 <span class="tiny">按当前统计范围自动判断</span></h3>' + goals + "</div>" +
      "</div>";
  }

  // ---------------- 11 地图池 ----------------
  function renderMaps() {
    var tw = teamWin(), allMaps = {};
    matches.forEach(function (m) { allMaps[m.map] = (allMaps[m.map] || 0) + 1; });
    var arr = Object.keys(allMaps).sort(function (a, b) { return allMaps[b] - allMaps[a]; });
    var head = '<thead><tr><th class="rowh">地图</th><th>团队（范围内）</th>' + active.map(th).join("") + "</tr></thead>";
    var body = arr.map(function (mp) {
      var tm = tw.filter(function (m) { return m.map === mp; });
      var w = tm.filter(function (m) { return m.res === "W"; }).length, l = tm.filter(function (m) { return m.res === "L"; }).length;
      return '<tr><th class="rowh">' + esc(mp) + "</th><td>" + (tm.length ? w + "胜 " + l + "负" : '<span class="muted">—</span>') + "</td>" + active.map(function (p) {
        var all = gamesOf(p.id).filter(function (x) { return x.m.map === mp; });
        var rated = all.filter(function (x) { return x.p && isNum(x.p.地图评分); });
        var latest = rated.length ? rated[rated.length - 1].p.地图评分 : null;
        var win = windowed(p.id).filter(function (x) { return x.m.map === mp; });
        var avg = mean(win.map(function (x) { return x.r.sc; }));
        if (!all.length) return '<td class="muted">—</td>';
        var cls = !isNum(latest) ? "" : latest >= 420 ? "heat4" : latest >= 315 ? "heat3" : "heat1";
        var tierTxt = !isNum(latest) ? "无评分" : (latest >= 420 ? "S " : latest >= 315 ? "A " : "B ") + latest;
        return '<td class="' + cls + '"><b class="num">' + tierTxt + '</b><div class="tiny">' + (win.length ? "均分 " + f0(avg) + " · " + win.length + " 场" : "范围内未打") + "</div></td>";
      }).join("") + "</tr>";
    }).join("");
    $("mapTable").innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  // ---------------- 12 团队问题 ----------------
  function renderIssues() {
    $("issueSub").textContent = "教练评语 · 更新于 " + (NOTES.评语更新 || "—");
    var items = NOTES.团队问题 || [];
    $("teamIssues").innerHTML = items.length ? items.map(function (it, i) {
      return '<div class="issue"><b><span class="num muted" style="margin-right:8px">' + String(i + 1).padStart(2, "0") + "</span>" + esc(it.标题) + '</b><span class="sub">' + esc(it.内容) + "</span></div>";
    }).join("") : '<p class="muted">暂无</p>';
  }

  // ---------------- 13 逐场明细 ----------------
  function renderMatches() {
    var html = matches.slice().reverse().map(function (m) {
      var ours = active.filter(function (p) { return m.byPid[p.id]; }).map(function (p) { return '<span style="' + cstyle(p) + '">' + esc(p.id) + " " + m.byPid[p.id].sc + "</span>"; }).join("");
      var rows = m.sb.slice().sort(function (a, b) { return b.sc - a.sc; }).map(function (r) {
        var p = r.pid ? byId[r.pid] : null;
        return '<tr class="' + (r.team === "我" ? "us" : "them") + (p ? " mine" : "") + '"><td class="rowh">' + (p ? playerTag(p) : '<span class="muted">' + (r.team === "我" ? "路人队友" : "对手") + "</span>") + "</td><td>" + (r.team === "我" ? "我方" : "敌方") + "</td><td>" + roleTag(r.role, r.hero) + '</td><td class="num ' + heatByScore(r.sc) + '"><b>' + r.sc + '</b></td><td class="num">' + r.K + " / " + r.D + " / " + r.A + '</td><td class="num">' + r.tr + '</td><td class="num">' + r.fk + '</td><td class="num">' + r.pl + '</td><td class="num">' + r.df + '</td><td class="num">' + r.lobby + "</td></tr>";
      }).join("");
      var pf = Object.keys(m.perf).filter(function (id) { return byId[id]; }).map(function (id) {
        var s = m.perf[id], d = s.评分变化;
        return '<tr><td class="rowh">' + playerTag(byId[id]) + "</td>" + ["伤害", "击败", "阵亡", "补枪", "助攻", "技能", "下包", "拆包"].map(function (k) { return '<td class="num">' + (isNum(s[k]) ? s[k] : "—") + "</td>"; }).join("") +
          '<td class="num">' + (isNum(s.地图评分) ? s.地图评分 + ' <span class="tiny">(' + (d > 0 ? "+" : "") + d + ")</span>" : "—") + '</td><td class="left">' + (s.荣誉 ? esc(s.荣誉) : '<span class="muted">无</span>') + "</td></tr>";
      }).join("");
      return '<details class="mcard ' + m.res + '"' + (state.expanded ? " open" : "") + "><summary>" +
        '<span class="sc num ' + "res-" + m.res + '">' + m.us + ":" + m.them + "</span>" +
        '<span class="mi"><b>' + esc(m.map) + "</b> · " + esc(m.date) + (m.time ? " · " + esc(m.time) : "") + " · 第 " + m.dayIdx + " 把<br>开局胜率 " + pct(m.fkShare) + " · " + (m.stack >= 5 ? "五人齐排" : m.stack + " 人 + 路人") + "</span>" +
        '<span class="ours">' + ours + "</span></summary>" +
        '<div class="body"><div class="scroll"><table><thead><tr><th class="rowh">玩家</th><th>队伍</th><th>英雄</th><th>表现分</th><th>K / D / A</th><th>补枪</th><th>首杀</th><th>下包</th><th>拆包</th><th>全场名次</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
        (pf ? '<div class="tiny" style="margin:12px 0 6px">表现页（每回合）</div><div class="scroll"><table><thead><tr><th class="rowh">选手</th><th>伤害</th><th>击败</th><th>阵亡</th><th>补枪</th><th>助攻</th><th>技能</th><th>下包</th><th>拆包</th><th>地图评分</th><th>荣誉</th></tr></thead><tbody>' + pf + "</tbody></table></div>" : "") +
        "</div></details>";
    }).join("");
    $("matchList").innerHTML = html || '<p class="muted">暂无比赛</p>';
    $("expandAll").textContent = state.expanded ? "全部收起" : "全部展开";
  }

  // ---------------- 渲染 & 交互 ----------------
  function renderAll() {
    renderHero(); renderRank(); renderTeam(); renderTable(); renderLobby(); renderRoles(); renderBench();
    renderOpening(); renderComp(); renderTrendLegend(); renderTrend(); renderPlayer(); renderMaps(); renderIssues(); renderMatches();
  }
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  on("winSeg", "click", function (e) { var b = e.target.closest("button"); if (!b) return; state.win = +b.getAttribute("data-win"); renderAll(); });
  on("trendLegend", "click", function (e) { var b = e.target.closest("button"); if (!b) return; var id = b.getAttribute("data-series"); state.hidden[id] = !state.hidden[id]; renderTrendLegend(); renderTrend(); });
  on("playerTabs", "click", function (e) { var b = e.target.closest("button"); if (!b) return; state.tab = b.getAttribute("data-tab"); renderPlayer(); });
  on("heroTabs", "click", function (e) { var b = e.target.closest("button"); if (!b) return; state.heroTab = b.getAttribute("data-hero"); renderRoles(); });
  on("roleTabs", "click", function (e) { var b = e.target.closest("button"); if (!b) return; state.role = b.getAttribute("data-role"); renderBench(); });
  on("expandAll", "click", function () { state.expanded = !state.expanded; renderMatches(); });
  function gotoPlayer(id) { state.tab = id; state.heroTab = id; renderPlayer(); renderRoles(); $("s-player").scrollIntoView({ behavior: "smooth" }); }
  on("rankCards", "click", function (e) { var c = e.target.closest("[data-goto]"); if (c) gotoPlayer(c.getAttribute("data-goto")); });
  on("rankCards", "keydown", function (e) { if (e.key !== "Enter") return; var c = e.target.closest("[data-goto]"); if (c) gotoPlayer(c.getAttribute("data-goto")); });
  on("themeBtn", "click", function () {
    var root = document.documentElement, cur = root.getAttribute("data-theme") || "dark", next = cur === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (err) {}
  });
  var rt = null, lastW = 0;
  window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { var w = $("trend").clientWidth; if (w !== lastW) { lastW = w; renderTrend(); renderTeam(); renderLobby(); renderRoles(); renderOpening(); } }, 150); });

  // 滚动出现动画 & 目录高亮
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (ents) { ents.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }); }, { rootMargin: "0px 0px -8% 0px" });
    Array.prototype.forEach.call(document.querySelectorAll(".reveal"), function (el) { io.observe(el); });
    var links = {};
    Array.prototype.forEach.call(document.querySelectorAll("#toc a"), function (a) { links[a.getAttribute("href").slice(1)] = a; });
    var so = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { if (en.isIntersecting) { Object.keys(links).forEach(function (k) { links[k].classList.toggle("on", k === en.target.id); }); } });
    }, { rootMargin: "-45% 0px -50% 0px" });
    Array.prototype.forEach.call(document.querySelectorAll("section.blk"), function (s) { so.observe(s); });
  } else {
    Array.prototype.forEach.call(document.querySelectorAll(".reveal"), function (el) { el.classList.add("in"); });
  }

  if (!matches.length) showError("data.js 里还没有比赛数据。");
  renderAll();
})();
