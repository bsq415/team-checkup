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
  var ROLE = Object.create(null);
  "盖可 黑梦 铁臂 钛狐 K/O 斯凯 猎枭".split(" ").forEach(function (n) { ROLE[n] = "先锋"; });
  "钢锁 尚勃勒 零 奇乐 维斯 禁灭 贤者".split(" ").forEach(function (n) { ROLE[n] = "哨卫"; });
  "迷核 海神 蝰蛇 星礈 炼狱 暮蝶 幽影".split(" ").forEach(function (n) { ROLE[n] = "控场"; });
  "雷兹 遐思 不死鸟 壹决 霓虹 夜露 幻棱 芮娜 捷风".split(" ").forEach(function (n) { ROLE[n] = "决斗"; });
  Object.assign(ROLE, window.DEEP_META.roles);
  var ROLES = ["决斗", "先锋", "控场", "哨卫"];
  var ROLE_VAR = { "决斗": "--r-duel", "先锋": "--r-init", "控场": "--r-ctrl", "哨卫": "--r-sent", "未知": "--muted" };
  function rcolor(r) { return "var(" + (ROLE_VAR[r] || "--muted") + ")"; }
  function roleTag(r, text) { return '<span class="role-tag" style="--rc:' + rcolor(r) + '">' + esc(text || r) + "</span>"; }

  // 地图：英文名 · 包点数（来自 valorant-api.com 的官方地图数据）
  var MAPINFO = {
    "亚海悬城": "Ascent · A/B 两包点", "霓虹町": "Split · A/B 两包点", "裂变峡谷": "Fracture · A/B 两包点", "源工重镇": "Bind · A/B 两包点（传送门，无中路）",
    "微风岛屿": "Breeze · A/B 两包点", "幽邃地窟": "Abyss · A/B 两包点（边缘可坠落）", "莲华古城": "Lotus · A/B/C 三包点", "日落之城": "Sunset · A/B 两包点",
    "深海明珠": "Pearl · A/B 两包点", "天枢云阙": "Summit · A/B 两包点", "森寒冬港": "Icebox · A/B 两包点", "盐海矿镇": "Corrode · A/B 两包点", "隐世修所": "Haven · A/B/C 三包点"
  };
  var PF_NUM = ["伤害", "击败", "阵亡", "补枪", "助攻", "技能", "下包", "拆包", "地图评分", "评分变化"];
  var warnings = window.DEEP_META.warnings.slice();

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
      if (s.贡献 != null && !(Array.isArray(s.贡献) && s.贡献.length === 8 && s.贡献.every(function (v) { return v === -2 || v === -1 || v === 0 || v === 1 || v === 2; }))) {
        warnings.push(where + "：表现页 " + esc(id) + " 的 贡献 应该是 8 个 −2~2 的整数，已忽略。"); s = Object.assign({}, s); delete s.贡献;
      }
      perf[id] = s;
    });
    var R = m.我方 + m.对方;
    var teamK = { "我": 0, "敌": 0 }, teamFK = { "我": 0, "敌": 0 };
    sb.forEach(function (r) { teamK[r.team] += r.K; teamFK[r.team] += r.fk; });
    sb.forEach(function (r) {
      r.lobby = 1 + sb.filter(function (x) { return x.sc > r.sc; }).length;
      r.teamRank = 1 + sb.filter(function (x) { return x.team === r.team && x.sc > r.sc; }).length;
      r.kshare = teamK[r.team] ? r.K / teamK[r.team] : null;
      r.fkshare = teamFK[r.team] ? r.fk / teamFK[r.team] : null;
      var en = sb.filter(function (x) { return x.team !== r.team && x.role === r.role; });
      r.mu = en.length ? r.sc - en.reduce(function (t, x) { return t + x.sc; }, 0) / en.length : null;
    });
    var byPid = {};
    sb.forEach(function (r) { if (r.pid) byPid[r.pid] = r; });
    var res = m.我方 > m.对方 ? "W" : m.我方 < m.对方 ? "L" : "D";
    var tsum = function (t) { var o = { K: 0, D: 0, A: 0, tr: 0, fk: 0, pl: 0, df: 0 }; sb.forEach(function (r) { if (r.team === t) Object.keys(o).forEach(function (k) { o[k] += r[k]; }); }); return o; };
    matches.push({ highPing:m.highPing, sourceIndex:m.sourceIndex, startTime:m.startTime, i:i, date: m.日期, map: m.地图, us: m.我方, them: m.对方, time: m.时长 || "", R: R, res: res, sb: sb, byPid: byPid, perf: perf,
                   teamK: teamK, teamFK: teamFK, fkShare: R ? teamFK["我"] / R : 0, stack: Object.keys(byPid).length,
                   U: tsum("我"), E: tsum("敌"), rd: R ? (m.我方 - m.对方) / R : 0 });
    var mm = matches[matches.length - 1], atk = attackRounds(mm);
    mm.atkU = atk[0]; mm.atkE = atk[1]; mm.atkSure = atk[2];
  });
  matches.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i; });
  matches.forEach(function (m, k) { m.k = k; });
  // 同日没有可靠开局时间时，不以文件顺序或截图时刻补出场序。
  var groupsByDay = {};
  matches.forEach(function(m){(groupsByDay[m.date] ||= []).push(m);});
  Object.values(groupsByDay).forEach(function(ms){
    var known = ms.length>1 && ms.every(m=>/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(m.startTime||'')) && new Set(ms.map(m=>m.startTime)).size===ms.length;
    if(known)ms.sort((a,b)=>a.startTime.localeCompare(b.startTime));
    ms.forEach(function(m,i){m.dayIdx=known?i+1:null;m.prev=known && i?ms[i-1]:null;});
  });


  players.sort(function (a, b) { return ((a.名次 || 99) - (b.名次 || 99)) || ((a.颜色 || 99) - (b.颜色 || 99)); });
  var active = players.filter(function (p) { return matches.some(function (m) { return m.byPid[p.id]; }); });

  function color(p) { return "var(--s" + (((p.颜色 || 1) - 1) % 5 + 1) + ")"; }
  function cstyle(p) { return "--c:" + color(p); }

  // ---------------- 状态 ----------------
  var state = { win: 0, hidden: {}, tab: active.length ? active[0].id : null, heroTab: active.length ? active[0].id : null, role: "决斗", expanded: false };
  var requested=new URLSearchParams(location.search).get("player");
  if(active.some(p=>p.id===requested)){state.tab=requested;state.heroTab=requested;}
  state.exact=false;
  function clip(ms,n,day) {
    if(!n||ms.length<=n)return ms.slice();
    const start=day(ms[ms.length-n]);
    return state.exact?ms.slice(-n):ms.filter(x=>day(x)>=start);
  }
  function pingCount(ms){return ms.filter(m=>m.highPing).length;}
  function pingNote(ms){return pingCount(ms)+" 场 bsq 高延迟";}


  // ---------------- 统计 ----------------
  function sum(a) { return a.reduce(function (t, x) { return t + x; }, 0); }
  function mean(a) { a = a.filter(isNum); return a.length ? sum(a) / a.length : null; }
  function median(a) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }); var h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; }
  function sd(a) { var m = mean(a); if (m == null) return null; return Math.sqrt(mean(a.map(function (x) { return (x - m) * (x - m); }))); }
  function cw(id) { var el = $(id); return Math.max(300, Math.floor((el && el.clientWidth) || 560)); }
  function isNum(v) { return typeof v === "number" && !isNaN(v) && isFinite(v); }
  function countRe(str, re) { var t = 0, r; re.lastIndex = 0; while ((r = re.exec(str))) t += r[1] ? +r[1] : 1; return t; }
  function pctile(a, p) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }); var pos = (b.length - 1) * p, lo = Math.floor(pos), hi = Math.ceil(pos); return b[lo] + (b[hi] - b[lo]) * (pos - lo); }
  function corr(x, y) {
    var n = Math.min(x.length, y.length); if (n < 3) return null;
    var mx = mean(x), my = mean(y), a = 0, b = 0, c = 0;
    for (var i = 0; i < n; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) * (x[i] - mx); c += (y[i] - my) * (y[i] - my); }
    return b && c ? a / Math.sqrt(b * c) : null;
  }
  // 百分点差值：小于 10 个百分点时保留一位小数
  function ppDiff(v) { if (!isNum(v)) return "—"; var x = v * 100; return (x > 0 ? "+" : "") + (Math.abs(x) < 10 ? x.toFixed(1) : String(Math.round(x))) + "%"; }
  var ARROW_KEYS = ["伤害", "击败", "阵亡", "补枪", "助攻", "技能", "下包", "拆包"];
  // 估算双方各打了几个进攻回合：常规时间上半场 12 回合，先进攻的一方进攻 12 回合、另一方进攻 R−12 回合；
  // 哪一方下包次数超过 R−12，就只可能是先进攻的一方。判断不了（或加时）时各按一半。返回 [我方, 对方, 是否确定]
  function attackRounds(m) {
    var R = m.R, b = R - 12;
    if (R >= 24 || b <= 0) return [R / 2, R / 2, R >= 24 && R % 2 === 0];
    if (m.E.pl > b && m.U.pl <= b) return [b, 12, true];
    if (m.U.pl > b && m.E.pl <= b) return [12, b, true];
    return [R / 2, R / 2, false];
  }
  // 团队回合执行（一组比赛的合计）
  function teamAgg(ms) {
    var o = { n: ms.length, R: 0, us: 0, them: 0, U: { K: 0, D: 0, A: 0, tr: 0, fk: 0, pl: 0, df: 0 }, E: { K: 0, D: 0, A: 0, tr: 0, fk: 0, pl: 0, df: 0 } };
    o.atkU = 0; o.atkE = 0;
    ms.forEach(function (m) { o.R += m.R; o.us += m.us; o.them += m.them; o.atkU += m.atkU; o.atkE += m.atkE; Object.keys(o.U).forEach(function (k) { o.U[k] += m.U[k]; o.E[k] += m.E[k]; }); });
    o.w = ms.filter(function (m) { return m.res === "W"; }).length; o.l = ms.filter(function (m) { return m.res === "L"; }).length; o.d = o.n - o.w - o.l;
    o.fkRate = o.R ? o.U.fk / o.R : null;
    o.plRate = o.atkU ? o.U.pl / o.atkU : null; o.eplRate = o.atkE ? o.E.pl / o.atkE : null;
    o.retake = o.E.pl ? o.U.df / o.E.pl : null; o.eRetake = o.U.pl ? o.E.df / o.U.pl : null;
    o.hold = isNum(o.eRetake) ? 1 - o.eRetake : null;
    o.trade = o.U.D ? o.U.tr / o.U.D : null; o.eTrade = o.E.D ? o.E.tr / o.E.D : null;
    o.tradeDiff = isNum(o.trade) && isNum(o.eTrade) ? o.trade - o.eTrade : null;
    o.apk = o.U.K ? o.U.A / o.U.K : null; o.killRatio = o.E.K ? o.U.K / o.E.K : null; o.kd=o.U.D?o.U.K/o.U.D:null;
    o.winRate = o.n ? o.w / o.n : null;
    // 本质诊断用：对方先锋击杀率、先锋对位差、开局之后多赢的回合
    var iK = 0, iR = 0, gaps = [], posts = [], fit = globalFit();
    ms.forEach(function (m) {
      var a = roleRows(m, "我", "先锋"), b = roleRows(m, "敌", "先锋");
      b.forEach(function (r) { iK += r.K; iR += m.R; });
      if (a.length && b.length) gaps.push(avgSc(a) - avgSc(b));
      if (fit) posts.push(m.us - expRounds(m, fit));
    });
    o.eInitKpr = iR ? iK / iR : null; o.initGap = mean(gaps); o.postOpen = mean(posts);
    return o;
  }
  function roleRows(m, team, ro) { return m.sb.filter(function (r) { return r.team === team && r.role === ro; }); }
  function avgSc(rows) { return mean(rows.map(function (r) { return r.sc; })); }
  // 首杀转化：赢的回合 ≈ p1 × 我方首杀回合 + p0 × 对方首杀回合（最小二乘，无截距）
  function fkFit(ms) {
    var s11 = 0, s12 = 0, s22 = 0, t1 = 0, t2 = 0;
    ms.forEach(function (m) { var x1 = m.U.fk, x2 = m.R - m.U.fk; s11 += x1 * x1; s12 += x1 * x2; s22 += x2 * x2; t1 += x1 * m.us; t2 += x2 * m.us; });
    var det = s11 * s22 - s12 * s12;
    return ms.length >= 8 && det ? { p1: (t1 * s22 - t2 * s12) / det, p0: (s11 * t2 - s12 * t1) / det } : null;
  }
  var FIT = null;
  function globalFit() { if (FIT === null) FIT = fkFit(matches) || false; return FIT || null; }
  function expRounds(m, fit) { return fit.p1 * m.U.fk + fit.p0 * (m.R - m.U.fk); }
  var FACTORS = [
    // [名称, 合计取值, 单场取值, 格式, 方向(1 越高越好 / -1 越低越好), 说明]
    ["补枪率差（我 − 敌）", function (a) { return a.tradeDiff; }, function (m) { return m.U.D && m.E.D ? m.U.tr / m.U.D - m.E.tr / m.E.D : null; }, ppDiff, 1, "双方补枪数 ÷ 各自死亡数的差值"],
    ["对方下包率（估）", function (a) { return a.eplRate; }, function (m) { return m.atkE ? m.E.pl / m.atkE : null; }, null, -1, "对方下包数 ÷ 推断或估计的进攻回合"],
    ["我方下包率（估）", function (a) { return a.plRate; }, function (m) { return m.atkU ? m.U.pl / m.atkU : null; }, null, 1, "我方下包数 ÷ 推断或估计的进攻回合"],
    ["我方首杀占比", function (a) { return a.fkRate; }, function (m) { return m.R ? m.U.fk / m.R : null; }, null, 1, "每回合第一个击杀是我方拿的比例"],
    ["我方补枪 ÷ 阵亡", function (a) { return a.trade; }, function (m) { return m.U.D ? m.U.tr / m.U.D : null; }, null, 1, "我方补枪数 ÷ 我方阵亡数，非机会转化率"],
    ["对方补枪 ÷ 阵亡", function (a) { return a.eTrade; }, function (m) { return m.E.D ? m.E.tr / m.E.D : null; }, null, -1, "对方补枪数 ÷ 对方阵亡数，非机会转化率"],
    ["对方下包后拆掉", function (a) { return a.retake; }, function (m) { return m.E.pl ? m.U.df / m.E.pl : null; }, null, 1, "对方下包后，我方拆掉的比例"],
    ["我方下包后未被拆", function (a) { return a.hold; }, function (m) { return m.U.pl ? 1 - m.E.df / m.U.pl : null; }, null, 1, "我方下包后，没被对方拆掉的比例"]
  ];

  function gamesOf(id) { return matches.filter(function (m) { return m.byPid[id]; }).map(function (m) { return { m: m, r: m.byPid[id], p: m.perf[id] || null }; }); }
  function windowed(id){return clip(gamesOf(id),state.win,x=>x.m.date);}
  function teamWin(){return clip(matches,state.win,m=>m.date);}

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
    if(!hon.length){o.clutch=null;o.ace=null;}
    o.honorPages=hon.length;o.hiddenHonors=sum(g.map(x=>x.p?.隐藏荣誉||0));
    o.mapN=pm.length;
    // 稳定性 / 胜负手
    o.p20 = pctile(sc, 0.2); o.p80 = pctile(sc, 0.8);
    var hiG = g.filter(function (x) { return x.r.sc >= o.med; }), loG = g.filter(function (x) { return x.r.sc < o.med; });
    o.hiN = hiG.length; o.loN = loG.length;
    o.wrHi = hiG.length ? hiG.filter(function (x) { return x.m.res === "W"; }).length / hiG.length : null;
    o.wrLo = loG.length ? loG.filter(function (x) { return x.m.res === "W"; }).length / loG.length : null;
    o.corr = g.length >= 6 ? corr(sc, g.map(function (x) { return x.m.rd; })) : null;
    o.trPerD = o.D ? o.tr / o.D : null;
    // 伤害效率（表现页）：每回合伤害 ÷ 每回合击败
    var dk = pg.filter(function (x) { return isNum(x.p.击败) && x.p.击败 > 0; });
    o.dpk = dk.length ? sum(dk.map(function (x) { return x.p.伤害; })) / sum(dk.map(function (x) { return x.p.击败; })) : null;
    // 游戏分项评价（贡献箭头）
    var ag = g.filter(function (x) { return x.p && Array.isArray(x.p.贡献); });
    o.arN = ag.length;
    o.arr = ARROW_KEYS.map(function (k, j) { return ag.length ? mean(ag.map(function (x) { return x.p.贡献[j]; })) : null; });
    o.arrCnt = ARROW_KEYS.map(function (k, j) { var c = { "2": 0, "1": 0, "0": 0, "-1": 0, "-2": 0 }; ag.forEach(function (x) { c[String(x.p.贡献[j])]++; }); return c; });
    var rg = g.filter(function (x) { return x.p && isNum(x.p.评分变化); });
    o.ratingDelta = rg.length ? sum(rg.map(function (x) { return x.p.评分变化; })) : null; o.ratingN = rg.length;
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
  var pct = function (v) { return isNum(v) ? (v * 100).toFixed(1) + "%" : "—"; };
  var sgn = function (v) { return isNum(v) ? (v > 0 ? "+" : "") + Math.round(v) : "—"; };
  function short(d) { return d.length >= 10 ? d.slice(5) : d; }
  function resWord(m) { return m.res === "W" ? "胜" : m.res === "L" ? "负" : "平"; }
  function resHtml(m) { return '<span class="res-' + m.res + '">' + resWord(m) + " " + m.us + ":" + m.them + "</span>"; }
  function winLabel(){return !state.win?"全部比赛":("近 "+state.win+(state.exact?" 条（同日按记录顺序）":" 场，含同日其他比赛"));}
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
    "英雄数": [function (o) { return o.heroN; }, f0], "伤害": [function (o) { return o.adr; }, f0], "技能": [function (o) { return o.util; }, f2], "地图评分": [function (o) { return o.mapR; }, f0],
    "补枪/死亡": [function (o) { return o.trPerD; }, f2], "伤害/击杀": [function (o) { return o.dpk; }, f0], "下限": [function (o) { return o.p20; }, f0], "对位差": [function (o) { return o.mu; }, sgn]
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
  const drillLabel = name => ({
    '对方先锋击杀':'对方先锋每回合击杀','对方补枪率':'对方补枪数 ÷ 对方阵亡数',
    '开局后多赢回合':'首杀模型偏差（回合/场）','回防成功率':'拆包数 ÷ 对方下包数',
    '守包成功率':'下包后未被拆的比例','先锋对位差':'双方先锋表现分差'
  }[name] || name);
  const fold = (name,html) => '<details class="evidence"><summary>'+esc(name)+'</summary>'+html+'</details>';
  function openGroups(ms) {
    return [1,-1,0].map(sign=>{
      const group=ms.filter(m=>Math.sign(m.U.fk-m.E.fk)===sign);
      if(!group.length)return '';
      const won=group.filter(m=>m.res==="W").length;
      return '<span>'+(sign>0?'我方首杀更多':sign<0?'对面首杀更多':'首杀持平')+' <b>'+won+' 胜 / '+group.length+' 场</b></span>';
    }).join("");
  }
  function renderHero() {
    $("title").textContent = "比赛复盘";
    document.title = "比赛复盘 · 回合之间";
    $("kicker").textContent = "VALORANT  /  竞技模式";
    var first = matches.length ? matches[0].date : "—", last = matches.length ? matches[matches.length - 1].date : "—";
    var tw = teamWin();
    $("editionCount").textContent=matches.length+" 场";
    $("heroCount").textContent = tw.length+" 场 · "+short(tw[0]?.date||first)+" — "+short(tw.at(-1)?.date||last);
    $("meta").textContent = '个人只看自己打过的场次。排名、建议和逐场记录覆盖全部 '+matches.length+' 场。';
    $("scopeText").textContent=state.win?(state.exact?'只取 '+state.win+' 条，同日按记录顺序，不一定是最后打的几场。':'近 '+state.win+' 场连同当天其他比赛，共 '+tw.length+' 场。'):'同日比赛不分先后。';
    $("pingScope").innerHTML=pingCount(tw)?'其中 '+pingCount(tw)+' 场在 bsq 的高延迟期（自述 70–90 ms）。 <a href="../index.html#latency">看 12 月前后表现 ↗</a>':'';
    $("firstCall").innerHTML='<a href="#s-open">拿到首杀，接下来怎么打？ ↘</a><div>'+openGroups(tw)+'</div><p>这里比的是整场首杀和比赛结果。拿人先报点，等队友跟上再清下一个角。</p>';
    const timed=(window.TEAM_DATA?.matches||[]).map((m,i)=>({m,i})).filter(({m})=>m.timeline?.rounds?.length&&m.score?.[0]+m.score?.[1]===m.timeline.rounds.length);
    $("timelineLinks").innerHTML=timed.map(({m,i})=>`<a href="../index.html?match=${i}&amp;rounds=1#matches">${esc(short(m.date))} · ${esc(m.map)}　${m.score.join(":")}　看 ${m.timeline.rounds.length} 个回合 ↗</a>`).join("");
    $("footer").textContent="游戏内计分板与表现页 · "+first+" 至 "+last+" · "+matches.length+" 场";
    var W = tw.filter(function (m) { return m.res === "W"; }).length, L = tw.filter(function (m) { return m.res === "L"; }).length, D = tw.length - W - L;
    var ru = sum(tw.map(function (m) { return m.us; })), rt = sum(tw.map(function (m) { return m.them; }));
    var fk = sum(tw.map(function (m) { return m.teamFK["我"]; })), R = sum(tw.map(function (m) { return m.R; }));
    var kO = sum(tw.map(function (m) { return m.teamK["我"]; })), kE = sum(tw.map(function (m) { return m.teamK["敌"]; }));
    var ta = teamAgg(tw);
    var form = clip(tw,10,m=>m.date).map(function (m) { return '<span class="chip ' + m.res + '"' + tipAttr(esc(m.date) + " · " + esc(m.map) + " · " + resWord(m) + " " + m.us + ":" + m.them) + ">" + resWord(m) + "</span>"; }).join("");
    var k = [
      ["场次", tw.length, 0, "", "所选比赛 · " + winLabel()],
      ["胜率", tw.length ? W / tw.length * 100 : 0, 1, "%", W + " 胜 " + D + " 平 " + L + " 负"],
      ["赢下回合", ru, 0, "", "我方 " + ru + " : " + rt + " 对方"],
      ["首杀占比", R ? fk / R * 100 : 0, 1, "%", "首杀 " + fk + " / " + R + " 回合"],
      ["全队 K/D", ta.kd, 3, "", "击杀 / 阵亡 " + kO + " / " + ta.U.D],
      ["补枪次数", ta.U.tr, 0, "", "对手 " + ta.E.tr + " 次"]
    ];
    $("kpis").innerHTML = k.map(function (x, i) {
      return '<div class="kpi"><div class="k">' + x[0] + '</div><div class="v num" id="kpi' + i + '">—</div><div class="d">' + esc(x[4]) + "</div>" + (i === 1 ? '<div class="form">' + form + "</div>" : "") + "</div>";
    }).join("");
    k.forEach(function (x, i) { if(isNum(x[1]))countUp($("kpi" + i), x[1], x[2], x[3]); });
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

  // ---------------- 00 本质诊断 ----------------
  // 开局（首杀）带来的回合 vs 首杀之后多赢 / 少赢的回合
  function coreSplit(tw) {
    var fit = globalFit(); if (!fit) return null;
    var rows = tw.map(function (m) { var e = expRounds(m, fit); return { m: m, fk: e - m.R * (fit.p1 + fit.p0) / 2, post: m.us - e }; });
    var by = function (res) { var g = rows.filter(function (o) { return o.m.res === res; }); return { n: g.length, fk: mean(g.map(function (o) { return o.fk; })), post: mean(g.map(function (o) { return o.post; })) }; };
    return { fit: fit, rows: rows, W: by("W"), L: by("L"),
             r: corr(tw.map(function (m) { return m.U.fk - m.E.fk; }), tw.map(function (m) { return m.us - m.them; })) };
  }
  // 每个位置：对位差与净胜回合率的相关、双方该位置在胜局 / 败局的击杀率
  function roleSwing(tw) {
    return ROLES.map(function (ro) {
      var o = { role: ro }, gx = [], gy = [];
      ["W", "L"].forEach(function (res) {
        var uK = 0, uR = 0, eK = 0, eR = 0, gs = [];
        tw.forEach(function (m) {
          if (m.res !== res) return;
          var a = roleRows(m, "我", ro), b = roleRows(m, "敌", ro);
          a.forEach(function (r) { uK += r.K; uR += m.R; }); b.forEach(function (r) { eK += r.K; eR += m.R; });
          if (a.length && b.length) gs.push(avgSc(a) - avgSc(b));
        });
        o["u" + res] = uR ? uK / uR : null; o["e" + res] = eR ? eK / eR : null; o["g" + res] = mean(gs);
      });
      tw.forEach(function (m) { var a = roleRows(m, "我", ro), b = roleRows(m, "敌", ro); if (a.length && b.length) { gx.push(avgSc(a) - avgSc(b)); gy.push(m.rd); } });
      o.n = gx.length; o.r = gx.length >= 8 ? corr(gx, gy) : null;
      return o;
    }).sort(function (a, b) { return (isNum(b.r) ? b.r : -9) - (isNum(a.r) ? a.r : -9); });
  }
  function binomLE(k, n, p) { var t = 0, c = 1; for (var i = 0; i <= n; i++) { if (i > 0) c = c * (n - i + 1) / i; if (i <= k) t += c * Math.pow(p, i) * Math.pow(1 - p, n - i); } return t; }
  function verdictChip(v) {
    var map = { "不成立": "v-no", "证据不足": "v-weak", "多半是波动": "v-weak", "部分成立": "v-part", "成立": "v-yes", "场次少": "v-weak" };
    return '<span class="verdict ' + (map[v] || "v-weak") + '">' + esc(v) + "</span>";
  }
  function miniBars(items) { // [标签, 0~1 的值, 备注]
    return '<div class="mbars">' + items.map(function (it) {
      return '<div class="mb"><span class="ml">' + esc(it[0]) + '</span><span class="mt"><i style="width:' + Math.round(Math.max(0, Math.min(1, isNum(it[1]) ? it[1] : 0)) * 100) + '%"></i></span><b class="num">' + (isNum(it[1]) ? pct(it[1]) : "—") + '</b><span class="tiny">' + esc(it[2] || "") + "</span></div>";
    }).join("") + "</div>";
  }
  function wr(g) { return g.length ? g.filter(function (m) { return m.res === "W"; }).length / g.length : null; }
  function wl(g) { var w = g.filter(function (m) { return m.res === "W"; }).length, l = g.filter(function (m) { return m.res === "L"; }).length; return w + "胜" + (g.length - w - l ? (g.length - w - l) + "平" : "") + l + "负"; }
  function rshare(g) { var u = sum(g.map(function (m) { return m.us; })), R = sum(g.map(function (m) { return m.R; })); return R ? u / R : null; }
  function signed1(v) { return isNum(v) ? (v > 0 ? "+" : "") + f1(v) : "—"; }

  function renderCore() {
    var tw = teamWin(), C = NOTES.本质 || {}, N = tw.length, ta = teamAgg(tw);
    $("coreSub").textContent = "先选一个场景。下面的例子看全部 " + matches.length + " 场，图表看所选 " + N + " 场。";
    // ---- 开头：个人 vs 团队 ----
    var ours = [], opp = [], rnd = [];
    tw.forEach(function (m) { m.sb.forEach(function (r) { (r.team === "敌" ? opp : r.pid ? ours : rnd).push(r.sc); }); });
    var strip = [
      ["队员场均表现分", f0(mean(ours)), "对手 " + f0(mean(opp)) + " · 路人队友 " + f0(mean(rnd))],
      ["击杀", ta.U.K + " : " + ta.E.K, "全队 K/D " + f3(ta.kd) + " · 双方击杀比 " + f3(ta.killRatio)],
      ["首杀占比", pct(ta.fkRate), "首杀 " + ta.U.fk + " / " + ta.R + " 回合"],
      ["回合", ta.us + " : " + ta.them, "回合胜率 " + pct(ta.R ? ta.us / ta.R : null)],
      ["战绩", wl(tw), "胜率 " + pct(ta.winRate)]
    ];
    $("coreLead").innerHTML = (C.一句话 ? '<div class="lead">' + esc(C.一句话) + "</div>" : "") +
      '<div class="strip">' + strip.map(function (x) { return '<div><div class="k">' + x[0] + '</div><div class="v num">' + x[1] + '</div><div class="r">' + esc(x[2]) + "</div></div>"; }).join("") + "</div>" +
      (C.开头 ? '<p class="sub" style="margin:12px 0 0">' + esc(C.开头) + "</p>" : "");
    // ---- 冰山：现象在上，本质在下 ----
    var roots = C.根因 || [];
    $("coreIce").innerHTML = '<div class="ice-roots">' + roots.map((r,i)=>
      '<a href="#core-'+i+'"><span class="n num">0'+(i+1)+'</span><b>'+esc(r.标题)+'</b><span>'+esc(r.一句)+'</span><span class="expl">'+esc(r.解释现象)+'</span></a>').join("")+'</div>'+
      fold("更多复盘问题",'<div class="ice-chips">'+(C.现象||[]).map(t=>'<span>'+esc(t)+'</span>').join("")+'</div>');
    $("coreRoots").innerHTML = roots.map((r,i)=>`<article class="card ess" id="core-${i}">
        <div class="ess-no">配合练习 0${i+1}</div><h3>${esc(r.标题)}</h3>
        <div class="ess-grid"><div><p class="sub">${esc(r.现象)}</p><p>${esc(r.本质)}</p></div>
        <div class="game-step"><b>下一把</b><p>${esc(r.游戏里)}</p><p>${esc(r.抓手)}</p></div></div>
        ${fold(["看证据 · 首杀和比分","看证据 · 四个位置的胜负对比","看证据 · 五名队员的胜负表现"][i],
          '<p class="tiny">文字按全部比赛整理，图表随筛选变化。</p>'+list(r.证据)+'<div class="ess-viz" id="coreViz-'+esc(r.图||"")+'"></div>')}
      </article>`).join("");
    var need = function (id, n) { var el = $(id); if (!el) return false; if (N < n) { el.innerHTML = '<p class="muted">统计范围内只有 ' + N + " 场，至少需要 " + n + " 场才看得出规律。切到「全部」再看。</p>"; return false; } return true; };
    if (need("coreViz-开局之后", 10)) drawSplit(tw);
    if (need("coreViz-先锋对位", 10)) drawRoles(tw);
    if (need("coreViz-常量变量", 10)) drawConst(tw);
    renderChecks(tw);
    // ---- 抓手 ----
    $("coreLevers").innerHTML = (C.抓手 || []).map(function (lv, i) {
      var M = TEAM_METRIC[lv.指标], cur = M ? M[0](ta) : null, fmt = M ? M[1] : f2;
      var unknown = !isNum(cur), ok = !unknown && (lv.方向 === "<=" ? cur <= lv.值 : cur >= lv.值);
      return '<div class="lever"><div class="ln num">' + (i + 1) + "</div><div><b>" + esc(lv.标题) + '</b><p class="sub">' + esc(lv.内容 || "") + "</p>" +
        (lv.指标 ? fold("看训练目标",'<div class="goal" style="--c:var(--s1);margin:6px 0 0"><span>看这个数：<b>' + esc(drillLabel(lv.指标)) + " " + (lv.方向 === "<=" ? "≤" : "≥") + " " + esc(fmt(lv.值)) + "</b></span>" + (lv.说明 ? '<span class="tiny">' + esc(lv.说明) + "</span>" : "") +
          '<span class="sub">当前 ' + (unknown ? "—" : fmt(cur)) + '</span><span class="st ' + (unknown ? "unk" : ok ? "ok" : "no") + '">' + (unknown ? "？" : ok ? "✓ 已达标" : "✗ 未达标") + "</span></div>") : "") + "</div></div>";
    }).join("");
  }

  function drawSplit(tw) {
    var sp = coreSplit(tw), id = "coreViz-开局之后", el = $(id);
    if (!sp || !sp.W.n || !sp.L.n) { el.innerHTML = '<p class="muted">统计范围内胜局或败局太少。</p>'; return; }
    var rows = [["胜局 · 首杀项", sp.W.fk, "fk"], ["胜局 · 残差项", sp.W.post, "post"], ["败局 · 首杀项", sp.L.fk, "fk"], ["败局 · 残差项", sp.L.post, "post"]];
    var max = Math.max.apply(null, rows.map(function (r) { return Math.abs(r[1]); }).concat([1])) * 1.3;
    var W = cw(id), lw = 104, pw = W - lw - 8, rh = 32, H = rows.length * rh + 52;
    var X = function (v) { return lw + pw / 2 + v / max * pw / 2; };
    var s = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="首杀带来的回合与首杀之后的回合">'];
    var step = max > 4 ? 2 : 1;
    for (var t = -Math.floor(max); t <= Math.floor(max); t += step) {
      s.push('<line x1="' + X(t) + '" x2="' + X(t) + '" y1="2" y2="' + (H - 36) + '" stroke="' + (t === 0 ? "var(--axis)" : "var(--grid)") + '"/>');
      s.push('<text x="' + X(t) + '" y="' + (H - 22) + '" text-anchor="middle">' + (t > 0 ? "+" : "") + t + "</text>");
    }
    s.push('<text x="' + (lw + pw / 2) + '" y="' + (H - 4) + '" text-anchor="middle" class="lbl">← 少赢　平均每场回合　多赢 →</text>');
    rows.forEach(function (r, i) {
      var y = i * rh + 4 + (i >= 2 ? 8 : 0), x0 = X(0), x1 = X(r[1]), col = r[2] === "fk" ? "var(--s4)" : "var(--s1)";
      s.push('<text class="lbl" x="0" y="' + (y + 16) + '">' + r[0] + "</text>");
      s.push('<rect x="' + Math.min(x0, x1).toFixed(1) + '" y="' + (y + 4) + '" width="' + Math.max(2, Math.abs(x1 - x0)).toFixed(1) + '" height="' + (rh - 12) + '" rx="4" fill="' + col + '"' + (r[2] === "fk" ? ' fill-opacity="0.8"' : "") +
        tipAttr("<b>" + r[0] + "</b><br>平均每场 " + signed1(r[1]) + " 个回合") + "/>");
      s.push('<text class="lbl-strong" x="' + (r[1] >= 0 ? x1 + 6 : x1 - 6).toFixed(1) + '" y="' + (y + 18) + '" text-anchor="' + (r[1] >= 0 ? "start" : "end") + '">' + signed1(r[1]) + "</text>");
    });
    s.push("</svg>");
    var dPost = sp.W.post - sp.L.post, dFk = sp.W.fk - sp.L.fk, share = Math.abs(dPost) / ((Math.abs(dPost) + Math.abs(dFk)) || 1);
    var Lm = tw.filter(function (m) { return m.res === "L"; }), Wm = tw.filter(function (m) { return m.res === "W"; });
    var lMore = Lm.filter(function (m) { return m.U.fk >= m.E.fk; }).length, wLess = Wm.filter(function (m) { return m.U.fk < m.E.fk; }).length;
    var aw = teamAgg(Wm), al = teamAgg(Lm);
    el.innerHTML = '<div class="legend-row" style="margin:0 0 8px"><span><span class="sw" style="background:var(--s4)"></span>首杀拟合项</span><span><span class="sw" style="background:var(--s1)"></span>残差项（无法从比分还原发生时间）</span></div>' + s.join("") +
      '<div class="facts"><div><b class="num">' + pct(share) + "</b><span>胜负组分解中，残差项所占比例</span></div>" +
      '<div><b class="num">' + pct(isNum(sp.r) ? sp.r * sp.r : null) + "</b><span>首杀差能解释的回合差（r = " + f2(sp.r) + "）</span></div>" +
      '<div><b class="num">' + lMore + " / " + Lm.length + "</b><span>败局里首杀不比对面少</span></div>" +
      '<div><b class="num">' + pct(aw.eTrade) + " → " + pct(al.eTrade) + "</b><span>对方补枪数 ÷ 阵亡数：胜局 → 败局</span></div></div>" +
      '<p class="tiny" style="margin-top:8px">全样本无截距拟合系数：我方首杀项 '+pct(sp.fit.p1)+'，对方首杀项 '+pct(sp.fit.p0)+'。实际赢下回合减去拟合值是残差，包含未观测因素，不是逐回合还原，也不证明失误发生在首杀后。另有 '+wLess+' 个胜局我方首杀少于对手。</p>';
  }

  function drawRoles(tw) {
    var rs = roleSwing(tw), id = "coreViz-先锋对位", el = $(id);
    var W = cw(id), narrow = W < 560, lw = 44, gap = 22;
    // 宽屏：左条右点同一行；窄屏：条在上、点在下
    var c1 = narrow ? W - lw - 46 : Math.round((W - lw - gap) * 0.4);
    var x2 = narrow ? lw : lw + c1 + gap, c2 = narrow ? W - lw - 56 : W - lw - gap - c1 - 44;
    var rh = narrow ? 100 : 56, top = narrow ? 40 : 26, H = rs.length * rh + top;
    var kmax = Math.max.apply(null, rs.map(function (o) { return Math.max(o.eW || 0, o.eL || 0); }).concat([0.5])) * 1.08;
    var X2 = function (v) { return x2 + v / kmax * c2; };
    var s = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="各位置对位与输赢">'];
    if (narrow) {
      s.push('<text class="lbl" x="0" y="12">条：对位差 ↔ 净胜回合率（相关）</text>');
      s.push('<text class="lbl" x="0" y="30">点：对面这个位置的击杀 / 回合</text>');
    } else {
      s.push('<text class="lbl" x="' + lw + '" y="12">对位差 ↔ 净胜回合率（相关）</text>');
      s.push('<text class="lbl" x="' + x2 + '" y="12">对面这个位置的击杀 / 回合</text>');
    }
    rs.forEach(function (o, i) {
      var y = top + i * rh, mid = y + 16, mid2 = narrow ? y + 62 : mid, rc = rcolor(o.role);
      s.push('<text class="lbl-strong" x="0" y="' + (mid + 4) + '" style="fill:' + rc + '">' + o.role + "</text>");
      s.push('<rect x="' + lw + '" y="' + (mid - 10) + '" width="' + c1 + '" height="20" rx="5" fill="var(--surface-3)"/>');
      var w = isNum(o.r) ? Math.max(3, Math.max(0, o.r) * c1) : 0;
      s.push('<rect x="' + lw + '" y="' + (mid - 10) + '" width="' + w.toFixed(1) + '" height="20" rx="5" fill="' + rc + '"' + tipAttr("<b>" + o.role + "</b><br>我方 − 对方 同位置表现分 与 净胜回合率 的相关 r = " + f2(o.r) + "（" + o.n + " 场）<br>对位差：胜局 " + sgn(o.gW) + " · 败局 " + sgn(o.gL)) + "/>");
      s.push('<text class="lbl-strong" x="' + (lw + Math.max(w, 0) + 6).toFixed(1) + '" y="' + (mid + 4) + '">' + (isNum(o.r) ? f2(o.r) : "—") + "</text>");
      s.push('<text x="' + lw + '" y="' + (mid + 26) + '">对位差 胜局 ' + sgn(o.gW) + " / 败局 " + sgn(o.gL) + "</text>");
      if (isNum(o.eW) && isNum(o.eL)) {
        var xa = X2(o.eW), xb = X2(o.eL), ch = o.eW ? (o.eL - o.eW) / o.eW : null, cm = (xa + xb) / 2, near = Math.abs(xa - xb) < 40;
        s.push('<line x1="' + x2 + '" x2="' + (x2 + c2) + '" y1="' + mid2 + '" y2="' + mid2 + '" stroke="var(--grid)"/>');
        s.push('<line x1="' + xa.toFixed(1) + '" x2="' + xb.toFixed(1) + '" y1="' + mid2 + '" y2="' + mid2 + '" stroke="var(--ink-2)" stroke-width="3" opacity="0.45"/>');
        s.push('<circle cx="' + xa.toFixed(1) + '" cy="' + mid2 + '" r="7" fill="var(--good)" stroke="var(--surface)" stroke-width="2"' + tipAttr("<b>对面" + o.role + "</b><br>我们赢的比赛里：" + f2(o.eW) + " 击杀 / 回合") + "/>");
        s.push('<circle cx="' + xb.toFixed(1) + '" cy="' + mid2 + '" r="7" fill="var(--bad)" stroke="var(--surface)" stroke-width="2"' + tipAttr("<b>对面" + o.role + "</b><br>我们输的比赛里：" + f2(o.eL) + " 击杀 / 回合") + "/>");
        var lab = function (x, other, v, col) {
          var anc = !near ? "middle" : x <= other ? "end" : "start", lx = !near ? x : x <= other ? cm - 3 : cm + 3;
          return '<text x="' + lx.toFixed(1) + '" y="' + (mid2 + 22) + '" text-anchor="' + anc + '" style="fill:' + col + '">' + f2(v) + "</text>";
        };
        s.push(lab(xa, xb, o.eW, "var(--good)")); s.push(lab(xb, xa, o.eL, "var(--bad)"));
        s.push('<text class="lbl-strong" x="' + (Math.max(xa, xb) + 12).toFixed(1) + '" y="' + (mid2 + 4) + '">' + (isNum(ch) ? (ch > 0 ? "+" : "") + Math.round(ch * 100) + "%" : "") + "</text>");
      }
    });
    s.push("</svg>");
    var px = [], py = [], pz = [];
    tw.forEach(function (m) { var b = roleRows(m, "敌", "先锋"); if (b.length && m.E.D) { px.push(sum(b.map(function (r) { return r.K; })) / b.length / m.R); py.push(m.E.pl / m.R); pz.push(m.E.tr / m.E.D); } });
    var init = rs.filter(function (o) { return o.role === "先锋"; })[0];
    el.innerHTML = '<div class="legend-row" style="margin:0 0 8px"><span><span class="sw" style="background:var(--good)"></span>我们赢的比赛</span><span><span class="sw" style="background:var(--bad)"></span>我们输的比赛</span><span class="tiny">左条越长 = 这个位置的对位越决定输赢</span></div>' + s.join("") +
      '<div class="facts"><div><b class="num">' + (init ? f2(init.eW) + " → " + f2(init.eL) : "—") + "</b><span>对面先锋击杀 / 回合：我们赢时 → 我们输时</span></div>" +
      '<div><b class="num">' + (init ? sgn(init.gW) + " / " + sgn(init.gL) : "—") + "</b><span>先锋对位差：胜局 / 败局（表现分）</span></div>" +
      '<div><b class="num">' + (px.length >= 8 ? f2(corr(px, py)) : "—") + "</b><span>对手先锋击杀与对手下包（相关）</span></div>" +
      '<div><b class="num">' + (px.length >= 8 ? f2(corr(px, pz)) : "—") + "</b><span>对手先锋击杀与对手补枪（相关）</span></div></div>";
  }

  function drawConst(tw) {
    var el = $("coreViz-常量变量");
    var rows = active.map(function (p) {
      var g = tw.filter(function (m) { return m.byPid[p.id]; });
      var part = function (res) {
        var gg = g.filter(function (m) { return m.res === res; }), R = sum(gg.map(function (m) { return m.R; }));
        var t = function (k) { return R ? sum(gg.map(function (m) { return m.byPid[p.id][k]; })) / R : null; };
        return { n: gg.length, K: t("K"), D: t("D"), fk: t("fk"), sc: mean(gg.map(function (m) { return m.byPid[p.id].sc; })) };
      };
      var r = g.length >= 8 ? corr(g.map(function (m) { return m.byPid[p.id].sc; }), g.map(function (m) { return m.rd; })) : null;
      return { p: p, n: g.length, r: r, W: part("W"), L: part("L") };
    }).filter(function (o) { return o.n; });
    var tag = function (r) { return !isNum(r) ? '<span class="verdict v-weak">场次少</span>' : r >= 0.5 ? '<span class="verdict v-yes">变量 · 胜负手</span>' : Math.abs(r) < 0.35 ? '<span class="verdict v-no">常量</span>' : '<span class="verdict v-part">半相关</span>'; };
    var cell = function (a, b, fmt, lowerBetter) {
      if (!isNum(a) || !isNum(b)) return '<td class="num muted">—</td>';
      var d = b - a, rel = a ? d / a : 0, cls = Math.abs(rel) < 0.1 ? "flat" : (d > 0) !== !!lowerBetter ? "up" : "down";
      return '<td class="num">' + fmt(a) + " → <b>" + fmt(b) + '</b><span class="delta ' + cls + '">' + (rel > 0 ? "+" : "") + (a?Math.round(rel * 100)+"%":"—") + "</span></td>";
    };
    el.innerHTML = '<div class="scroll"><table><thead><tr><th class="rowh">选手</th><th>表现分 ↔ 净胜回合率</th><th>表现分<div class="tiny">胜局 → 败局</div></th><th>击杀 / 回合<div class="tiny">胜局 → 败局</div></th><th>首杀 / 回合<div class="tiny">胜局 → 败局</div></th><th>死亡 / 回合<div class="tiny">胜局 → 败局</div></th><th>判定</th></tr></thead><tbody>' +
      rows.map(function (o) {
        var rw = isNum(o.r) ? Math.max(0, Math.min(1, Math.abs(o.r))) : 0;
        return '<tr><th class="rowh">' + playerTag(o.p) + '<div class="tiny">' + o.n + " 场 · " + o.W.n + "胜 " + o.L.n + "负</div></th>" +
          '<td class="num"><span style="display:inline-block;width:56px;height:6px;border-radius:3px;background:var(--surface-3);vertical-align:middle;margin-right:6px;overflow:hidden"><i style="display:block;height:100%;width:' + Math.round(rw * 100) + "%;background:" + color(o.p) + '"></i></span><b>' + f2(o.r) + "</b></td>" +
          cell(o.W.sc, o.L.sc, f0) + cell(o.W.K, o.L.K, f2) + cell(o.W.fk, o.L.fk, f3) + cell(o.W.D, o.L.D, f2, true) + "<td>" + tag(o.r) + "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      '<p class="tiny" style="margin-top:8px">分组规则：|r| &lt; 0.35 为「常量」，r ≥ 0.50 为「变量」，其余为「半相关」。这里是表现分与净胜回合率的样本相关，不是对发挥稳定性或个人责任的因果判断；相关性只在至少 8 场时展示。</p>';
  }

  function renderChecks(tw) {
    var N = tw.length, out = [];
    // 1 连打下滑
    (function () {
      var ordered = tw.filter(m=>isNum(m.dayIdx));
      if(!ordered.length){out.push({q:"连着打会越打越差吗？",v:"无法检验",body:miniBars([["第 1 把",null,"次序缺失"],["第 2 把",null,"次序缺失"],["第 3 把",null,"次序缺失"],["第 4 把及以后",null,"次序缺失"]]),so:"缺可靠开局时间。不能把同日文件的显示顺序当作真实第几把。补全时间后再看场序与净胜回合率。"});return;}
      var g = [[1, 1, "第 1 把"], [2, 2, "第 2 把"], [3, 3, "第 3 把"], [4, 99, "第 4 把及以后"]].map(function (b) { var gg = ordered.filter(function (m) { return m.dayIdx >= b[0] && m.dayIdx <= b[1]; }); return [b[2], wr(gg), wl(gg)]; });
      var r=corr(ordered.map(m=>m.dayIdx),ordered.map(m=>m.rd));
      var v = ordered.length < 12 || !isNum(r) ? "场次少" : r <= -0.2 ? "成立" : "不成立";
      out.push({ q: "连着打会越打越差吗？", v: v, body: miniBars(g) + '<p class="tiny">当天第几把 与 净胜回合率 的相关 r = ' + f2(r) + "</p>",
        so: "以 r ≤ −0.20 作为负向描述阈值，不证明疲劳导致下滑。" });
    })();
    // 2 输了上头
    (function () {
      var aW = [], aL = [];
      tw.forEach(function(m){if(m.prev && tw.includes(m.prev)) (m.prev.res==="W"?aW:aL).push(m);});
      if(!aW.length&&!aL.length){out.push({q:"输完一把，下一把更难赢吗？",v:"无法检验",body:miniBars([["上一把赢了",null,"无可靠场序"],["上一把没赢",null,"无可靠场序"]]),so:"只看同日相邻两场，比较前一场赢与未赢后的胜率。缺少可靠场序，也无法从胜负读取情绪。"});return;}
      var a = wr(aW), b = wr(aL), v = aL.length < 5 || aW.length < 5 ? "场次少" : b < a - 0.15 ? "成立" : "不成立";
      out.push({ q: "输完一把，下一把更难赢吗？", v: v, body: miniBars([["上一把赢了", a, wl(aW)], ["上一把没赢", b, wl(aL)]]) + '<p class="tiny">只看同一天里相邻的两把</p>',
        so:"两组至少各 5 场；参考线为未胜后胜率低超过 15 个百分点。即使满足，也不能判断情绪。" });
    })();
    // 3 五排不如带路人
    (function () {
      var a = tw.filter(function (m) { return m.stack >= 5; }), b = tw.filter(function (m) { return m.stack < 5; });
      var close = function (g) { var c = g.filter(function (m) { return Math.abs(m.us - m.them) <= 3; }); return c.filter(function (m) { return m.res === "W"; }).length + " 胜 / " + c.length + " 场"; };
      var d = isNum(rshare(a)) && isNum(rshare(b)) ? rshare(b) - rshare(a) : null;
      var v = N < 12 || a.length < 6 || b.length < 6 || !isNum(d) ? "场次少" : Math.abs(d) < 0.05 ? "证据不足" : d > 0 ? "成立" : "不成立";
      out.push({ q: "五个人一起，反而更难赢？", v: v, body: miniBars([["五人齐 · 胜率", wr(a), wl(a)], ["人没齐 · 胜率", wr(b), wl(b)], ["五人齐 · 回合胜率", rshare(a), "焦灼局 " + close(a)], ["人没齐 · 回合胜率", rshare(b), "焦灼局 " + close(b)]]) + '<p class="tiny">焦灼局 = 比分差 ≤ 3</p>',
        so:"沿用回合胜率差 5 个百分点作为描述阈值。五人齐只指固定成员都在，不代表对手组排方式，更不能排除地图与延迟混杂。" });
    })();
    // 4 最近连败
    (function () {
      if (N < 20) { out.push({ q: "最近几场状态怎么样？", v: "场次少", body: '<p class="tiny">需要统计范围 ≥ 20 场，切到「全部」。</p>', so: "" }); return; }
      var last = clip(tw,10,m=>m.date), before = tw.slice(0,tw.length-last.length), w = last.filter(function (m) { return m.res === "W"; }).length;
      var p = binomLE(w, last.length, 0.5), A = teamAgg(last), B = teamAgg(before);
      var luck = p >= 0.1, real = isNum(A.postOpen) && isNum(B.postOpen) && A.postOpen - B.postOpen <= -1;
      var v=before.length?"仅看阶段":"不可比较";
      out.push({q:"最近几场状态怎么样？",v:v,body:'<div class="kv2"><div><b class="num">'+w+' / '+last.length+'</b><span>近期记录中的胜场</span></div><div><b class="num">'+pct(p)+'</b><span>每场独立且胜率 50% 时，不超过该胜场数的概率</span></div><div><b class="num">'+pct(B.fkRate)+' → '+pct(A.fkRate)+'</b><span>首杀占比：此前 → 近期</span></div><div><b class="num">'+signed1(B.postOpen)+' → '+signed1(A.postOpen)+'</b><span>首杀模型残差 / 场：此前 → 近期</span></div></div>',
        so:"按目标近 10 条的当前边界规则取样。未核实连败顺序；二项下尾概率与残差只刻画波动，不能判定状态崩溃。"});



    })();
    // 5 英雄池
    (function () {
      var top2 = {};
      active.forEach(function (p) { var c = {}; matches.forEach(function (m) { var r = m.byPid[p.id]; if (r) c[r.hero] = (c[r.hero] || 0) + 1; }); top2[p.id] = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; }).slice(0, 2); });
      var xs = tw.map(function (m) { var ids = Object.keys(m.byPid); return ids.length ? ids.filter(function (id) { return top2[id] && top2[id].indexOf(m.byPid[id].hero) < 0; }).length / ids.length : 0; });
      var r = corr(xs, tw.map(function (m) { return m.rd; }));
      var lo = tw.filter(function (m, i) { return xs[i] <= 0.25; }), hi = tw.filter(function (m, i) { return xs[i] > 0.25; });
      var v = N < 12 || !isNum(r) ? "场次少" : r <= -0.2 ? "成立" : "不成立";
      out.push({ q: "换掉常用英雄，成绩差很多吗？", v: v, body: miniBars([["常用英雄为主", rshare(lo), "回合胜率 · " + wl(lo)], ["非常用英雄较多", rshare(hi), "回合胜率 · " + wl(hi)]]) + '<p class="tiny">拿手英雄 = 每人出场最多的 2 个；非常用英雄占比 与 净胜回合率 r = ' + f2(r) + "</p>",
        so:"非高频英雄占比超过 25% 归入第二组；只看负向相关是否达到 −0.20。高频不等于熟练，不能据此认定输赢原因。" });
    })();
    // 6 决斗死得多
    (function () {
      var share = function (g) { var d = 0, t = 0; g.forEach(function (m) { m.sb.forEach(function (r) { if (r.team === "我") { t += r.D; if (r.role === "决斗") d += r.D; } }); }); return t ? d / t : null; };
      var Wm = tw.filter(function (m) { return m.res === "W"; }), Lm = tw.filter(function (m) { return m.res === "L"; }), a = share(Wm), b = share(Lm);
      var v = N < 10 || Wm.length < 3 || Lm.length < 3 ? "场次少" : Math.abs(a - b) < 0.05 ? "不成立" : b > a ? "成立" : "不成立";
      out.push({ q: "输的场次，决斗占了更多阵亡吗？", v: v, body: miniBars([["胜局 · 决斗位死亡占全队", a, ""], ["败局 · 决斗位死亡占全队", b, ""]]),
        so:"计入含路人的完整五人。以胜败组死亡占比差 5 个百分点分组；决斗人数和输掉回合数也会影响死亡。" });
    })();
    const notes=[
      '同一天哪一把先打还不清楚。下次把开局时间记上，再看越打越累的感觉准不准。',
      '场次顺序不明，也没有当时的心态记录。先把休息时长和下一场的表现记下来。',
      '五人齐 '+wl(tw.filter(m=>m.stack===5))+'，其他 '+wl(tw.filter(m=>m.stack<5))+'。谁和谁一起上场，并不能说明对手有多强。',
      N<20?'选满 20 场再比前后两段。':'近期这组是 '+wl(clip(tw,10,m=>m.date))+'。同一天的先后不明，不代表连胜或连败。',
      '每个人出场最多的两个算常用英雄。换英雄前先说清楚，这把谁给侦察、谁交烟。',
      '先看决斗倒下时，队友能不能立刻补枪。只看总阵亡数，分不清是开出空间还是白给。'
    ];
    const labels=['当天场次','相邻两场','五人出场','近期战绩','常用英雄','决斗阵亡'];
    $("coreChecks").innerHTML=out.map((c,i)=>'<div class="chk"><div class="q">'+esc(c.q)+'</div><p class="sub">'+esc(notes[i])+'</p>'+
      fold("看证据 · "+labels[i],verdictChip(c.v==="成立"?"达到参考线":c.v==="不成立"?"未达参考线":c.v)+c.body+(c.so?'<p class="so">'+esc(c.so)+'</p>':""))+'</div>').join("");
  }

  // ---------------- 01 排名 ----------------
  function renderRank() {
    $("rankCards").innerHTML = active.map(function (p) {
      var g = windowed(p.id), a = agg(g);
      return '<div class="pcard" style="' + cstyle(p) + '" data-goto="' + esc(p.id) + '" role="button" tabindex="0">' +
        '<div class="rk num">' + (p.known && p.名次 < 99 ? p.名次 : "–") + "</div>" +
        '<div class="score">' + (isNum(p.评分) ? '<b class="num">' + p.评分.toFixed(2) + "</b><span>参考评分 / 10</span>" : "<span>本期无参考分</span>") + (p.档位 ? '<span class="badge" style="margin-top:4px">' + esc(p.档位) + "</span>" : "") + "</div>" +
        '<div class="nm"><span class="dot"></span>' + esc(p.id) + '<small class="alias">' + esc(p.游戏名||"") + "</small></div>" +
        '<div class="role">' + roleTag(a.mainRole, a.mainRole + " · " + a.mainHero) + " <span>" + esc(p.定位 || "") + "</span></div>" +
        '<div class="stats"><div><div class="k">均分</div><div class="v num">' + f0(a.sc) + '</div></div><div><div class="k">全场名次</div><div class="v num">' + f1(a.lobby) + '</div></div><div><div class="k">K/D</div><div class="v num">' + f2(a.kd) + "</div></div></div>" +
        sparkline(g.map(function (x) { return x.r.sc; }), color(p)) +
        '<div class="tiny">' + a.n + " 场 · " + a.w + "胜" + (a.d ? a.d + "平" : "") + a.l + "负"+(p.id==="bsq"?" · 高延迟 "+pingCount(g.map(x=>x.m))+" 场":"")+" · 虚线 = 250 参考线</div>" +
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
    }).join("") + '<p class="tiny">这里只看自己队里有谁，不能确定对面的组排方式。</p>';
    // 每日战绩
    var days = {};
    tw.forEach(function (m) { (days[m.date] = days[m.date] || []).push(m); });
    $("dayBox").innerHTML = Object.keys(days).map(function (d) {
      var ms = days[d], w = ms.filter(function (m) { return m.res === "W"; }).length, l = ms.filter(function (m) { return m.res === "L"; }).length;
      return '<div style="display:flex;align-items:center;gap:10px;margin:7px 0;flex-wrap:wrap"><span class="num" style="width:54px;color:var(--ink-2)">' + esc(short(d)) + '</span><span class="form" style="margin:0">' +
        ms.map(function (m) { return '<span class="chip ' + m.res + '"' + tipAttr(esc(m.map) + " · " + resWord(m) + " " + m.us + ":" + m.them + "<br>首杀占比 " + pct(m.fkShare)) + ">" + esc(m.map.slice(0, 2)) + "</span>"; }).join("") +
        '</span><span class="tiny" style="margin-left:auto">' + w + "胜 " + l + "负"+(ms.length-w-l?" "+(ms.length-w-l)+"平":"")+(pingCount(ms)?" · 高延迟 "+pingCount(ms):"")+"</span></div>";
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
    $("dayExplain").textContent="第几把只用可核实同日顺序的记录。本窗口有 "+tw.filter(m=>isNum(m.dayIdx)).length+" 场可排次；没有可靠开局时间的格子为 —，不是 0 分。";
  }
  function heatByScore(v) { return !isNum(v) ? "" : v >= 330 ? "heat4" : v >= 280 ? "heat3" : v >= 240 ? "heat2" : "heat1"; }

  // ---------------- 03 总表 ----------------
  var ROWS = [
    ["基础"],
    ["场次", function (o) { return o.n; }, f0, 0], ["战绩", function (o) { return o.w + "胜" + (o.d ? o.d + "平" : "") + o.l + "负"; }, null, 0], ["胜率", function (o) { return o.winRate; }, pct, 1],
    ["表现分"],
    ["均值", function (o) { return o.sc; }, f0, 1], ["中位数", function (o) { return o.med; }, f0, 1], ["波动（标准差，越小越稳）", function (o) { return o.sd; }, f0, -1],
    ["最低", function (o) { return o.min; }, f0, 1], ["最高", function (o) { return o.max; }, f0, 1], ["≥330 优秀场", function (o) { return o.good; }, f0, 1], ["<200 低分场", function (o) { return o.bad; }, f0, -1],
    ["低分参考（第 20 百分位）", function (o) { return o.p20; }, f0, 1], ["高分参考（第 80 百分位）", function (o) { return o.p80; }, f0, 1],
    ["胜局均分", function (o) { return o.wSc; }, f0, 1], ["败局均分", function (o) { return o.lSc; }, f0, 1], ["胜负差（胜局 − 败局）", function (o) { return o.gap; }, f0, 0],
    ["计分板 · 每回合"],
    ["击杀", function (o) { return o.kpr; }, f2, 1], ["死亡（越低越好）", function (o) { return o.dpr; }, f2, -1], ["助攻", function (o) { return o.apr; }, f2, 1], ["K/D", function (o) { return o.kd; }, f2, 1],
    ["首杀", function (o) { return o.fkpr; }, f3, 1], ["补枪", function (o) { return o.trpr; }, f3, 1], ["下包", function (o) { return o.plpr; }, f3, 1], ["拆包", function (o) { return o.dfpr; }, f3, 1],
    ["补枪 ÷ 自己死亡", function (o) { return o.trPerD; }, f2, 1],
    ["击杀占队伍比", function (o) { return o.kshare; }, pct, 1], ["首杀占队伍比", function (o) { return o.fkshare; }, pct, 1], ["参与率（击杀+助攻）/队伍击杀", function (o) { return o.kp; }, pct, 1],
    ["全场 10 人"],
    ["平均名次（越小越好）", function (o) { return o.lobby; }, f2, -1], ["全场前三场数", function (o) { return o.top3; }, f0, 1], ["全场后三场数", function (o) { return o.bot3; }, f0, -1],
    ["全场第一", function (o) { return o.mvp; }, f0, 1], ["队内第一", function (o) { return o.teamMvp; }, f0, 1], ["对位差（对面同位置）", function (o) { return o.mu; }, sgn, 1],
    ["胜负手"],
    ["≥自己中位数时胜率", function (o) { return o.wrHi; }, pct, 0], ["<自己中位数时胜率", function (o) { return o.wrLo; }, pct, 0], ["表现分与净胜回合率相关", function (o) { return o.corr; }, f2, 0],
    ["位置"],
    ["主位置", function (o) { return o.mainRole + "（" + o.roles[o.mainRole] + "）"; }, null, 0], ["主英雄", function (o) { return o.mainHero + "（" + o.heroes[o.mainHero] + "）"; }, null, 0], ["英雄数", function (o) { return o.heroN; }, f0, 0],
    ["表现页（仅截了表现页的比赛）"],
    ["表现分项场数", function (o) { return o.pfN; }, f0, 0], ["伤害 / 回合", function (o) { return o.adr; }, f0, 1], ["技能 / 回合", function (o) { return o.util; }, f2, 1],
    ["伤害 ÷ 击杀（表现页调整量）", function (o) { return o.dpk; }, f0, -1],
    ["地图评分场数",function(o){return o.mapN;},f0,0],["荣誉可读页数",function(o){return o.honorPages;},f0,0],["荣誉未展开项",function(o){return o.honorPages?o.hiddenHonors:null;},f0,0],
    ["地图评分均值", function (o) { return o.mapR; }, f0, 1], ["地图评分累计变化", function (o) { return o.ratingDelta; }, sgn, 1], ["残局（力克千钧）", function (o) { return o.clutch; }, f0, 1], ["王牌（五杀）", function (o) { return o.ace; }, f0, 1],
    ["游戏分项评价（箭头均值 −2~+2）"]
  ].concat(ARROW_KEYS.map(function (k, j) { return [k, function (o) { return o.arr[j]; }, function (v) { return isNum(v) ? (v > 0 ? "+" : "") + v.toFixed(2) : "—"; }, 1]; }));
  function bestOf(vals, dir) {
    var nums = vals.filter(isNum);
    if (!dir || nums.length < 2) return null;
    var b = dir > 0 ? Math.max.apply(null, nums) : Math.min.apply(null, nums);
    return nums.every(function (v) { return v === b; }) ? null : b;
  }
  function renderTable() {
    var A = active.map(function (p) { return agg(windowed(p.id)); });
    $("tableSub").textContent = "每人按自己的出场计算："+winLabel()+"。荣誉只数看得见的。没记录显示横线，记录里没出现记 0。";
    var head = '<thead><tr><th class="rowh">指标</th>' + active.map(th).join("") + "</tr></thead>";
    var groupLabel="";
    var body = ROWS.map(function (r) {
      if(r.length===1)groupLabel=r[0];
      const extra=groupLabel==="胜负手"||/标准差|百分位|中位数/.test(r[0]);
      if (r.length === 1) return '<tr class="grp'+(extra?' extra-data':'')+'"><th colspan="' + (active.length + 1) + '">' + r[0] + "</th></tr>";
      var vals = A.map(function (o) { return r[1](o); });
      var best = bestOf(vals, r[3]);
      return '<tr'+(extra?' class="extra-data"':'')+'><th class="rowh">' + esc(r[0]) + "</th>" + vals.map(function (v) {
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
      t.push('<text x="' + X(v) + '" y="' + (H2 - 6) + '" text-anchor="middle">' + v + (v === 250 ? " 参考" : "") + "</text>");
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
    // 胜负手
    var I = active.map(function (p) { return { p: p, a: agg(windowed(p.id)) }; }).sort(function (x, y) { return (isNum(y.a.corr) ? y.a.corr : -9) - (isNum(x.a.corr) ? x.a.corr : -9); });
    $("impactTable").innerHTML = '<thead><tr><th class="rowh">选手</th><th>场次</th><th>中位数</th><th>低分参考 P20</th><th>高分参考 P80</th><th>≥中位数时胜率</th><th>&lt;中位数时胜率</th><th>胜率差</th><th>与净胜回合率相关</th></tr></thead><tbody>' +
      I.map(function (o) {
        var a = o.a, dd = isNum(a.wrHi) && isNum(a.wrLo) ? a.wrHi - a.wrLo : null, r = a.corr;
        var bar = isNum(r) ? '<span style="display:inline-block;width:60px;height:6px;border-radius:3px;background:var(--surface-3);vertical-align:middle;margin-right:6px;position:relative;overflow:hidden"><i style="position:absolute;top:0;bottom:0;' + (r >= 0 ? "left:50%;width:" + (r * 50) + "%" : "right:50%;width:" + (-r * 50) + "%") + ';background:' + color(o.p) + '"></i></span>' : "";
        return '<tr><th class="rowh">' + playerTag(o.p) + '</th><td class="num">' + a.n + '</td><td class="num">' + f0(a.med) + '</td><td class="num ' + heatByScore(a.p20) + '">' + f0(a.p20) + '</td><td class="num ' + heatByScore(a.p80) + '">' + f0(a.p80) + '</td><td class="num">' + pct(a.wrHi) + ' <span class="tiny">' + a.hiN + "场</span></td>" +
          '<td class="num">' + pct(a.wrLo) + ' <span class="tiny">' + a.loN + "场</span></td>" + '<td class="num"><b>' + (isNum(dd) ? (dd > 0 ? "+" : "") + Math.round(dd * 100) + "%" : "—") + '</b></td><td class="num">' + bar + "<b>" + f2(r) + "</b></td></tr>";
      }).join("") + "</tbody>";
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
    "哨卫": { hint: "哨卫先看能不能拖到队友回防。拆包和补枪只记次数，残局荣誉见五人数据总表。",
      m: [["表现分", "sc", f0, 1], ["死亡/回合", "dpr", f2, -1], ["拆包/回合", "dfpr", f3, 1], ["补枪/回合", "trpr", f3, 1], ["击杀/回合", "kpr", f2, 1], ["助攻/回合", "apr", f2, 1]] }
  };
  function renderBench() {
    $("roleTabs").innerHTML = ROLES.map(function (r) { return '<button type="button" data-role="' + r + '" aria-pressed="' + (r === state.role) + '" style="--c:' + rcolor(r) + '">' + r + "</button>"; }).join("");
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
    var s = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="首杀占比与比赛结果">'];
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
    var bins = [[0.55, 1.01, "≥55%"], [0.45, 0.55, "45% 至不足 55%"], [0, 0.45, "<45%"]];
    $("openSummary").innerHTML = bins.map(function (b) {
      var ms = tw.filter(function (m) { return m.fkShare >= b[0] && m.fkShare < b[1] && m.res !== "D"; });
      var w = ms.filter(function (m) { return m.res === "W"; }).length;
      return "首杀占比 " + b[2] + "：<b>" + w + " / " + ms.length + "</b> 胜" + (ms.length ? "（" + pct(w / ms.length) + "）" : "");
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
    const losses = tw.filter(m=>m.U.fk>m.E.fk&&m.res==="L").reverse();
    $("openExamples").innerHTML=losses.length?losses.map(m=>
      `<a href="../index.html?match=${m.sourceIndex}#matches"><b>${esc(short(m.date))}　${esc(m.map)}</b><span>首杀 ${m.U.fk}:${m.E.fk}　比分 ${m.us}:${m.them} ↗</span></a>`).join(""):'所选比赛里，没有首杀更多却输掉的场次。';
    var valid=tw.filter(m=>m.U.fk+m.E.fk===m.R), fks=sum(valid.map(m=>m.U.fk)), lo=sum(valid.map(m=>Math.max(0,m.U.fk+m.us-m.R))), hi=sum(valid.map(m=>Math.min(m.U.fk,m.us)));
    $("fkBounds").innerHTML="<b>首杀转化的可行范围</b> · "+(fks?(100*lo/fks).toFixed(1)+"%–"+(100*hi/fks).toFixed(1)+"%":"—")+"。假设每回合恰一次首杀，"+valid.length+" 场我方 "+fks+" 次首杀中，至少赢 "+lo+" 回合，至多赢 "+hi+" 回合。下方回归系数来自整场估算，不是逐回合观测。";
    $("openSummary").insertAdjacentHTML("beforeend","<br>上述分档胜率排除平局，图中仍显示平局。");
    // 首杀转化（回归估算）
    var s11 = 0, s12 = 0, s22 = 0, t1 = 0, t2 = 0;
    tw.forEach(function (m) { var x1 = m.U.fk, x2 = m.R - m.U.fk; s11 += x1 * x1; s12 += x1 * x2; s22 += x2 * x2; t1 += x1 * m.us; t2 += x2 * m.us; });
    var det = s11 * s22 - s12 * s12;
    if (tw.length < 8 || !det) { $("fkConv").innerHTML = '<p class="muted">比赛太少（至少 8 场），暂不估算。</p>'; return; }
    var pa = (t1 * s22 - t2 * s12) / det, pb = (s11 * t2 - s12 * t1) / det;
    var ta = teamAgg(tw), per10 = 0.1 * (ta.R / ta.n) * (pa - pb);
    var bar = function (v, c, label) { return '<div style="margin:8px 0"><div style="display:flex;justify-content:space-between;font-size:13px"><span>' + label + '</span><b class="num">' + pct(v) + '</b></div><div class="bar" style="height:10px;--c:' + c + '"><i style="width:' + Math.max(0, Math.min(1, v)) * 100 + '%"></i></div></div>'; };
    $("fkConv").innerHTML = '<div class="grid2"><div>' + bar(pa, "var(--good)", "我方首杀项 · 回归系数") + bar(pb, "var(--bad)", "对方首杀项 · 回归系数") + "</div>" +
      '<div class="sub"><p>统计范围 ' + tw.length + " 场、" + ta.R + " 回合：我方首杀占比 <b>" + pct(ta.fkRate) + "</b>，回合胜率 " + pct(ta.us / ta.R) + "。</p>" +
      "<p>按整场模型，首杀占比高 10 个百分点时，场均拟合胜回合变化 <b>"+signed1(per10)+"</b>（场均 "+f1(ta.R/ta.n)+" 回合）。这不是改变打法的因果收益，系数也不保证落在 0–100% 内。</p></div></div>";
  }

  // ---------------- 08 回合胜负因素 ----------------
  function scatter(elId, pts, xfmt, xlabel) {
    var W = cw(elId), H = W < 520 ? 260 : 300, ml = 40, mr = 14, mt = 24, mb = 34, pw = W - ml - mr, ph = H - mt - mb;
    var xs = pts.map(function (p) { return p.x; }), lo = Math.min.apply(null, xs), hi = Math.max.apply(null, xs), pad = (hi - lo) * 0.08 || 0.05;
    lo -= pad; hi += pad;
    var X = function (v) { return ml + (v - lo) / (hi - lo) * pw; }, Y = function (v) { return mt + (13 - v) / 26 * ph; };
    var s = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(xlabel) + '">'];
    [-13, -6, 0, 6, 13].forEach(function (v) {
      s.push('<line x1="' + ml + '" x2="' + (ml + pw) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="' + (v === 0 ? "var(--axis)" : "var(--grid)") + '"/>');
      s.push('<text x="' + (ml - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + (v > 0 ? "+" : "") + v + "</text>");
    });
    var ticks = 5;
    for (var i = 0; i <= ticks; i++) {
      var v = lo + (hi - lo) * i / ticks;
      s.push('<text x="' + X(v) + '" y="' + (H - 18) + '" text-anchor="middle">' + xfmt(v) + "</text>");
    }
    if (lo < 0 && hi > 0) s.push('<line x1="' + X(0) + '" x2="' + X(0) + '" y1="' + mt + '" y2="' + (mt + ph) + '" stroke="var(--axis)" stroke-dasharray="4 4"/>');
    s.push('<text x="' + (ml + pw / 2) + '" y="' + (H - 2) + '" text-anchor="middle" class="lbl">' + esc(xlabel) + "</text>");
    s.push('<text x="2" y="11">↑ 净胜回合</text>');
    // 回归线
    var ys = pts.map(function (p) { return p.y; }), mx = mean(xs), my = mean(ys), sxx = 0, sxy = 0;
    pts.forEach(function (p) { sxx += (p.x - mx) * (p.x - mx); sxy += (p.x - mx) * (p.y - my); });
    if (sxx) {
      var k = sxy / sxx, c0 = my - k * mx, x1 = lo, x2 = hi;
      s.push('<line x1="' + X(x1) + '" y1="' + Y(Math.max(-13, Math.min(13, c0 + k * x1))) + '" x2="' + X(x2) + '" y2="' + Y(Math.max(-13, Math.min(13, c0 + k * x2))) + '" stroke="var(--ink-2)" stroke-width="1.5" stroke-dasharray="6 4" opacity="0.8"/>');
    }
    pts.forEach(function (p) {
      var col = p.res === "W" ? "var(--good)" : p.res === "L" ? "var(--bad)" : "var(--muted)";
      s.push('<circle cx="' + X(p.x).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="6.5" fill="' + col + '" fill-opacity="0.85" stroke="var(--surface)" stroke-width="2"' + tipAttr(p.tip) + "/>");
    });
    s.push("</svg>");
    var r = corr(xs, ys);
    $(elId).innerHTML = s.join("") + '<div class="tiny">虚线 = 趋势线 · 相关系数 r = <b>' + f2(r) + "</b>（" + pts.length + " 场）</div>";
  }
  function renderDrivers() {
    var tw = teamWin(), ta = teamAgg(tw);
    $("tradeCall").textContent="整场合计，补枪我方 "+ta.U.tr+" 次，对方 "+ta.E.tr+" 次。看不到有几次能补却没补。";
    $("holdCall").textContent="我方下包 "+ta.U.pl+" 次，对手拆掉 "+ta.E.df+" 次。";
    $("retakeCall").textContent="对手下包 "+ta.E.pl+" 次，我们拆掉 "+ta.U.df+" 次。";
    var imputed=tw.filter(m=>!m.atkSure),shortGames=tw.filter(m=>m.R<=12);
    $("roundAssumptions").innerHTML="<b>哪些是估算？</b> "+imputed.length+" / "+tw.length+" 场攻守分母按总回合各半估计（其中 "+shortGames.length+" 场总回合不超过 12），其余依据赛制或下包次数推断，均非直接观测。回防 = 拆除 ÷ 对手下包；守包 = 1 − 对手拆除 ÷ 我方下包。补枪率 = 补枪数 ÷ 己方死亡数，不是补枪机会成功率。<br>无需攻守分母：每百回合下包，我方 "+f1(ta.U.pl*100/ta.R)+" / 对方 "+f1(ta.E.pl*100/ta.R)+"；拆包，我方 "+f1(ta.U.df*100/ta.R)+" / 对方 "+f1(ta.E.df*100/ta.R)+"。";
    var k = [
      ["我方下包率（估）", ta.plRate, "进攻回合里下包 · 对手 " + pct(ta.eplRate)],
      ["对方下包率（估）", ta.eplRate, "防守回合被下包 · 越低越好"],
      ["对方下包后拆掉", ta.retake, "对方下包后拆掉 · 对手 " + pct(ta.eRetake)],
      ["我方下包后未被拆", ta.hold, "我方下包后没被拆 · 对手 " + pct(isNum(ta.retake) ? 1 - ta.retake : null)],
      ["我方补枪 ÷ 阵亡", ta.trade, "对手 " + pct(ta.eTrade)],
      ["助攻 / 击杀", ta.apk, "对手 " + f2(ta.E.K ? ta.E.A / ta.E.K : null) + " · 不直接衡量道具效果"]
    ];
    $("drvKpis").innerHTML = k.map(function (x, i) {
      return '<div class="kpi"><div class="k">' + x[0] + '</div><div class="v num">' + (i === 5 ? f2(x[1]) : pct(x[1])) + '</div><div class="d">' + esc(x[2]) + "</div></div>";
    }).join("");
    // 因素表
    var W = tw.filter(function (m) { return m.res === "W"; }), L = tw.filter(function (m) { return m.res === "L"; });
    var aw = teamAgg(W), al = teamAgg(L);
    var rows = FACTORS.map(function (f) {
      var pm = tw.map(function (m) { return { v: f[2](m), rd: m.rd }; }).filter(function (o) { return isNum(o.v); });
      return { f: f, w: W.length ? f[1](aw) : null, l: L.length ? f[1](al) : null, all: f[1](ta), r: corr(pm.map(function (o) { return o.v; }), pm.map(function (o) { return o.rd; })), n: pm.length };
    }).sort(function (a, b) { return Math.abs(isNum(b.r) ? b.r : 0) - Math.abs(isNum(a.r) ? a.r : 0); });
    $("factorTable").innerHTML = '<thead><tr><th class="rowh">因素</th><th>全部</th><th>胜局（' + W.length + '）</th><th>败局（' + L.length + '）</th><th>胜 − 败</th><th>与净胜回合率的相关</th><th class="left">含义</th></tr></thead><tbody>' +
      rows.map(function (o) {
        var fmt = o.f[3] || pct, d = isNum(o.w) && isNum(o.l) ? o.w - o.l : null, good = isNum(d) ? d * o.f[4] > 0 : null;
        var r = o.r, rw = isNum(r) ? Math.abs(r) : 0;
        return '<tr><th class="rowh">' + esc(o.f[0]) + (o.f[4] < 0 ? ' <span class="tiny">越低越好</span>' : "") + '</th><td class="num">' + fmt(o.all) + '</td><td class="num"><b>' + fmt(o.w) + '</b></td><td class="num"><b>' + fmt(o.l) + "</b></td>" +
          '<td class="num"><span class="delta ' + (good === null ? "flat" : good ? "up" : "down") + '">' + (isNum(d) ? (d > 0 ? "+" : "") + Math.round(d * 100) + "%" : "—") + "</span></td>" +
          '<td class="num"><span style="display:inline-block;width:80px;height:6px;border-radius:3px;background:var(--surface-3);vertical-align:middle;margin-right:6px;overflow:hidden"><i style="display:block;height:100%;width:' + Math.round(rw * 100) + '%;background:' + (isNum(r) && r * o.f[4] > 0 ? "var(--good)" : "var(--bad)") + '"></i></span><b>' + f2(r) + '</b></td><td class="left tiny">' + esc(o.f[5]) + "</td></tr>";
      }).join("") + "</tbody>";
    // 散点
    var tipM = function (m, extra) { return "<b>" + esc(m.date) + " · " + esc(m.map) + "</b><br>" + resWord(m) + " " + m.us + ":" + m.them + "<br>" + extra; };
    scatter("tradeScatter", tw.filter(function (m) { return m.U.D && m.E.D; }).map(function (m) {
      var a = m.U.tr / m.U.D, b = m.E.tr / m.E.D;
      return { x: a - b, y: m.us - m.them, res: m.res, tip: tipM(m, "补枪率 我 " + pct(a) + " · 敌 " + pct(b)) };
    }), function (v) { return (v > 0 ? "+" : "") + Math.round(v * 100) + "%"; }, "补枪率差（我方 − 对方）");
    scatter("defScatter", tw.map(function (m) {
      return { x: m.E.pl / m.atkE, y: m.us - m.them, res: m.res, tip: tipM(m, "对方下包 " + m.E.pl + " 次 / " + (m.atkSure ? "" : "约 ") + f1(m.atkE) + " 个进攻回合<br>我方拆包 " + m.U.df + " 次") };
    }), function (v) { return Math.round(v * 100) + "%"; }, "对方下包率");
    // 分地图
    var maps = {};
    tw.forEach(function (m) { (maps[m.map] = maps[m.map] || []).push(m); });
    var arr = Object.keys(maps).sort(function (a, b) { return maps[b].length - maps[a].length; });
    var cell = function (v, ref, dir) {
      var cls = "";
      if (isNum(v) && isNum(ref)) { var d = (v - ref) * dir; cls = d >= 0.12 ? ' style="background:var(--good-bg);color:var(--good);font-weight:700"' : d <= -0.12 ? ' style="background:var(--bad-bg);color:var(--bad);font-weight:700"' : ""; }
      return "<td class=\"num\"" + cls + ">" + pct(v) + "</td>";
    };
    $("mapExec").innerHTML = '<thead><tr><th class="rowh">地图</th><th>场次</th><th>胜负</th><th>回合</th><th>首杀占比</th><th>我方下包率（估）</th><th>对方下包率（估）</th><th>对方下包后拆掉</th><th>我方下包后未被拆</th><th>我方补枪/阵亡</th><th>对方补枪/阵亡</th></tr></thead><tbody>' +
      arr.map(function (mp) {
        var a = teamAgg(maps[mp]);
        return '<tr><th class="rowh">' + esc(mp) + '<div class="tiny">' + esc((MAPINFO[mp] || "").split(" · ")[0]) + '</div></th><td class="num">' + a.n + "</td><td>" + a.w + "胜" + (a.d ? a.d + "平" : "") + a.l + "负</td>" +
          '<td class="num">' + a.us + ":" + a.them + "</td>" + cell(a.fkRate, 0.5, 1) + cell(a.plRate, a.eplRate, 1) + cell(a.eplRate, a.plRate, -1) + cell(a.retake, a.eRetake, 1) + cell(a.hold, isNum(a.retake) ? 1 - a.retake : null, 1) + cell(a.trade, a.eTrade, 1) + '<td class="num">' + pct(a.eTrade) + "</td></tr>";
      }).join("") + "</tbody>";
  }

  // ---------------- 09 游戏分项评价 ----------------
  function arrowCell(v, cnt, title) {
    if (!isNum(v)) return '<td class="muted">—</td>';
    var c = v >= 0 ? "var(--good)" : "var(--bad)", pctv = Math.round(Math.min(1, Math.abs(v) / 2) * 60);
    var tip = esc(title) + "<br>平均 " + (v > 0 ? "+" : "") + v.toFixed(2) + "<br>双绿 " + cnt["2"] + " · 单绿 " + cnt["1"] + " · 持平 " + cnt["0"] + " · 单红 " + cnt["-1"] + " · 双红 " + cnt["-2"];
    return '<td class="num" style="background:color-mix(in srgb,' + c + " " + pctv + '%,transparent)"' + tipAttr(tip) + "><b>" + (v > 0 ? "+" : "") + v.toFixed(1) + "</b></td>";
  }
  function renderArrows() {
    var head = '<thead><tr><th class="rowh">选手</th>' + ARROW_KEYS.map(function (k) { return "<th>" + k + "</th>"; }).join("") + "<th>场次</th></tr></thead>";
    $("arrowTable").innerHTML = head + "<tbody>" + active.map(function (p) {
      var a = agg(windowed(p.id));
      return '<tr><th class="rowh">' + playerTag(p) + "</th>" + ARROW_KEYS.map(function (k, j) { return arrowCell(a.arr[j], a.arrCnt[j], p.id + " · " + k); }).join("") + '<td class="num tiny">' + a.arN + " 场</td></tr>";
    }).join("") + "</tbody>";
  }

  // ---------------- 10 分段环境 ----------------
  function renderMeta() {
    var tw = teamWin();
    $("metaSub").textContent = winLabel() + "，共 " + tw.length + " 场。只看这批比赛，不是全服英雄强度榜。";
    var H = {};
    tw.forEach(function (m) {
      var seen = {}, top = m.sb.filter(function (r) { return r.team === "敌"; }).sort(function (a, b) { return b.sc - a.sc; })[0];
      m.sb.forEach(function (r) {
        var o = H[r.hero] || (H[r.hero] = { hero: r.hero, n: 0, ms: 0, sc: [], en: 0, enL: 0, top: 0, ours: 0 });
        o.n++; o.sc.push(r.sc); if (!seen[r.hero]) { o.ms++; seen[r.hero] = 1; }
        if (r.team === "敌") { o.en++; if (m.res === "L") o.enL++; }
        if (r.pid) o.ours++;
      });
      if (top) H[top.hero].top++;
    });
    var arr = Object.keys(H).map(function (k) { return H[k]; }).sort(function (a, b) { return b.ms - a.ms || b.n - a.n; });
    $("metaHeroes").innerHTML = '<thead><tr><th class="rowh">英雄</th><th>出场率</th><th>次数</th><th>均分</th><th>对面用</th><th>我方败率</th><th>对面MVP</th><th>五人用</th></tr></thead><tbody>' +
      arr.map(function (o) {
        var avg = mean(o.sc), ms = o.ms / tw.length;
        return '<tr><th class="rowh">' + roleTag(ROLE[o.hero] || "未知", o.hero) + '</th><td class="num"><span style="display:inline-block;width:46px;height:6px;border-radius:3px;background:var(--surface-3);vertical-align:middle;margin-right:6px;overflow:hidden"><i style="display:block;height:100%;width:' + Math.round(ms * 100) + '%;background:' + rcolor(ROLE[o.hero] || "未知") + '"></i></span>' + pct(ms) + '</td><td class="num">' + o.n + '</td><td class="num ' + heatByScore(avg) + '">' + f0(avg) + '</td><td class="num">' + o.en + '</td><td class="num">' + (o.en >= 3 ? pct(o.enL / o.en) : '<span class="muted">场次少</span>') + '</td><td class="num">' + (o.top || '<span class="muted">·</span>') + '</td><td class="num">' + (o.ours || '<span class="muted">·</span>') + "</td></tr>";
      }).join("") + "</tbody>";
    // 对面 MVP
    var tops = arr.filter(function (o) { return o.top; }).sort(function (a, b) { return b.top - a.top; });
    var max = Math.max.apply(null, tops.map(function (o) { return o.top; }).concat([1]));
    var W = cw("enemyTop"), rh = 28, lw = 64, rw = 110, bw = W - lw - rw, Hh = tops.length * rh + 4;
    var s = ['<svg viewBox="0 0 ' + W + " " + Hh + '" role="img" aria-label="对面表现分最高的英雄">'];
    tops.forEach(function (o, i) {
      var y = i * rh + 2, w = o.top / max * bw, role = ROLE[o.hero] || "未知";
      s.push('<text class="lbl" x="0" y="' + (y + 17) + '">' + esc(o.hero) + "</text>");
      s.push('<rect x="' + lw + '" y="' + (y + 5) + '" width="' + Math.max(2, w) + '" height="' + (rh - 10) + '" rx="4" fill="' + rcolor(role) + '"' + tipAttr("<b>" + esc(o.hero) + "</b>（" + role + "）<br>对面全队最高分 " + o.top + " 次 / " + tw.length + " 场") + "/>");
      s.push('<text class="lbl-strong" x="' + (lw + w + 6) + '" y="' + (y + 17) + '">' + o.top + ' <tspan style="fill:var(--muted);font-weight:400">' + pct(o.top / tw.length) + "</tspan></text>");
    });
    s.push("</svg>");
    var byRole = {};
    tops.forEach(function (o) { var r = ROLE[o.hero] || "未知"; byRole[r] = (byRole[r] || 0) + o.top; });
    $("enemyTop").innerHTML = s.join("") + '<div class="legend-row">' + Object.keys(byRole).sort(function (a, b) { return byRole[b] - byRole[a]; }).map(function (r) { return roleTag(r, r + " " + byRole[r] + " 次"); }).join("") + "</div>";
    // 阵容
    var comp = function (m, t) { var c = {}; m.sb.forEach(function (r) { if (r.team === t) c[r.role] = (c[r.role] || 0) + 1; }); return ROLES.map(function (r) { return c[r] || 0; }).join("-"); };
    var ec = {}, oc = {};
    tw.forEach(function (m) {
      var e = comp(m, "敌"), u = comp(m, "我");
      ec[e] = (ec[e] || 0) + 1;
      var o = oc[u] || (oc[u] = { n: 0, w: 0 }); o.n++; if (m.res === "W") o.w++;
    });
    var ctrlFrag = arr.filter(function (o) { return ROLE[o.hero] === "控场"; });
    $("metaComps").innerHTML = '<div class="grid2"><div><div class="tiny">对面</div>' + Object.keys(ec).sort(function (a, b) { return ec[b] - ec[a]; }).map(function (k) { return '<div style="margin:4px 0"><b class="num" style="font-size:18px">' + k + '</b> <span class="sub">' + ec[k] + " 场</span></div>"; }).join("") + "</div>" +
      '<div><div class="tiny">我方（含路人）</div>' + Object.keys(oc).sort(function (a, b) { return oc[b].n - oc[a].n; }).map(function (k) { return '<div style="margin:4px 0"><b class="num" style="font-size:18px">' + k + '</b> <span class="sub">' + oc[k].n + " 场 · " + oc[k].w + " 胜</span></div>"; }).join("") + "</div></div>" +
      '<p class="tiny" style="margin-top:8px">控场英雄平均表现分：' + ctrlFrag.map(function (o) { return esc(o.hero) + " " + f0(mean(o.sc)) + "（" + o.n + "）"; }).join("、") + "</p>";
  }

  // ---------------- 16 行动计划 ----------------
  var TEAM_METRIC = {
    "胜率": [function (a) { return a.winRate; }, pct], "首杀占比": [function (a) { return a.fkRate; }, pct], "我方下包率": [function (a) { return a.plRate; }, pct],
    "对方下包率": [function (a) { return a.eplRate; }, pct], "回防成功率": [function (a) { return a.retake; }, pct], "守包成功率": [function (a) { return a.hold; }, pct],
    "补枪率": [function (a) { return a.trade; }, pct], "补枪率差": [function (a) { return a.tradeDiff; }, ppDiff],
    "全队K/D": [function (a) { return a.kd; }, f2],
    "对方补枪率": [function (a) { return a.eTrade; }, pct], "对方先锋击杀": [function (a) { return a.eInitKpr; }, f2],
    "先锋对位差": [function (a) { return a.initGap; }, sgn], "开局后多赢回合": [function (a) { return a.postOpen; }, function (v) { return isNum(v) ? (v > 0 ? "+" : "") + v.toFixed(1) : "—"; }]
  };
  function renderPlan() {
    var P = NOTES.行动计划 || {};
    $("planRules").innerHTML = list(P.团队约定);
    $("planTrain").innerHTML = list(P.训练安排);
    var ta = teamAgg(teamWin());
    $("planGoals").innerHTML = (P.团队目标 || []).map(function (gl) {
      var M = TEAM_METRIC[gl.指标], cur = M ? M[0](ta) : null, fmt = M ? M[1] : f2;
      var unknown = !isNum(cur), ok = !unknown && (gl.方向 === "<=" ? cur <= gl.值 : cur >= gl.值);
      var prog = unknown ? 0 : gl.方向 === "<=" ? Math.min(1, gl.值 / Math.max(cur, 1e-9)) : Math.min(1, Math.max(0, cur) / (gl.值 || 1));
      return '<div class="goal" style="--c:var(--s1)"><b>' + esc(drillLabel(gl.指标)) + " " + (gl.方向 === "<=" ? "≤" : "≥") + " " + esc(fmt(gl.值)) + "</b>" + (gl.说明 ? '<span class="tiny">' + esc(gl.说明) + "</span>" : "") +
        '<span class="sub">当前 ' + (unknown ? (M ? "暂无数据" : "暂未记录") : fmt(cur)) + "</span>" +
        '<span class="st ' + (unknown ? "unk" : ok ? "ok" : "no") + '">' + (unknown ? "？" : ok ? "✓ 已达标" : "✗ 未达标") + "</span>" +
        '<div class="bar"><i style="width:' + Math.round(prog * 100) + '%"></i></div></div>';
    }).join("") || '<p class="muted">暂无目标</p>';
  }

  // ---------------- 11 阵容 ----------------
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
      '<div><div class="tiny">结论</div><p>' + (noCtrl === 0 && missing.every(function (x) { return x[1] === 0; }) ? "统计范围内每场都有完整的四个位置，阵容结构本身没有缺位。不能据此确认具体位置对胜负的影响。" : "有 " + missing.filter(function (x) { return x[1]; }).map(function (x) { return x[0] + " " + x[1] + " 场"; }).join("、") + " 缺位，注意选人。") + "</p></div></div>";
    var order = { "决斗": 0, "先锋": 1, "控场": 2, "哨卫": 3, "未知": 4 };
    $("compTable").innerHTML = '<thead><tr><th class="rowh">日期</th><th>地图</th><th>结果</th><th>结构</th><th>我方 5 人（英雄 · 谁）</th></tr></thead><tbody>' +
      tw.slice().reverse().map(function (m) {
        var us = m.sb.filter(function (r) { return r.team === "我"; }).sort(function (a, b) { return order[a.role] - order[b.role]; });
        return '<tr><td class="rowh num">' + esc(short(m.date)) + "</td><td>" + esc(m.map) + "</td><td>" + resHtml(m) + '</td><td class="num">' + ROLES.map(function (r) { return m.comp[r] || 0; }).join("-") + '</td><td class="left">' +
          us.map(function (r) { return roleTag(r.role, r.hero + " · " + (r.pid || "路人")); }).join(" ") + "</td></tr>";
      }).join("") + "</tbody>";
  }

  // ---------------- 09 走势 ----------------
  var trendGeo = null, trendMode = "auto";
  function dailyTrend(rows) {
    const daily = new Map();
    rows.forEach(m=>{if(!daily.has(m.date)) daily.set(m.date,[]);daily.get(m.date).push(m);});
    return Array.from(daily,([date,ms])=>{
      const byPid={};
      active.forEach(p=>{
        const sc=ms.map(m=>m.byPid[p.id]?.sc).filter(isNum);
        if(sc.length) byPid[p.id]={sc:mean(sc),hero:sc.length+" 场"};
      });
      return {date,byPid,map:ms.length+" 场",highPing:ms.some(m=>m.highPing),record:wl(ms)};
    });
  }
  function renderTrendLegend() {
    $("trendLegend").innerHTML = active.map(function (p) {
      return '<button type="button" data-series="' + esc(p.id) + '" aria-pressed="' + (!state.hidden[p.id]) + '" style="' + cstyle(p) + '"><span class="ln"></span>' + esc(p.id) + "</button>";
    }).join("");
  }
  function renderTrend() {
    var box = $("trend");
    var daily=trendMode==="auto"?box.clientWidth<680:trendMode==="day";
    var raw=teamWin(), ms=daily?dailyTrend(raw):raw;
    var W = Math.max(300,Math.floor(box.clientWidth||900),98+Math.max(0,ms.length-1)*(daily?13:17));
    $("trendMode").querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String((b.dataset.mode==="day")===daily)));
    $("trendScope").textContent=(daily?"按日均分 · 每人按当天实际出场等权平均，点图查看场数。":"逐场分数 · 同日排列只供查阅，不代表实际先后。")+(W>box.clientWidth+5?" 可左右滑动。":"");
    var H = box.clientWidth < 600 ? 260 : 340;
    box.style.overflowX = "auto";
    var ml = 34, mr = 64, mt = 10, mb = 28, pw = W - ml - mr, ph = H - mt - mb;
    var step = ms.length > 1 ? pw / (ms.length - 1) : 0;
    var x = function (k) { return ms.length > 1 ? ml + k * step : ml + pw / 2; };
    var y = function (v) { return mt + ph * (1 - Math.max(0, Math.min(500, v)) / 500); };
    var s = ['<svg style="width:' + W + 'px" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="表现分走势">'];
    ms.forEach((m,k)=>{if(m.highPing)s.push('<rect x="'+Math.max(ml,x(k)-step*.46)+'" y="'+mt+'" width="'+Math.max(2,step*.92)+'" height="'+ph+'" fill="var(--gold)" opacity=".13"/>');});
    for (var v = 0; v <= 500; v += 100) {
      s.push('<line x1="' + ml + '" x2="' + (ml + pw) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + (v === 0 ? "var(--axis)" : "var(--grid)") + '"/>');
      s.push('<text x="' + (ml - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + "</text>");
    }
    [[250, "250 参考"], [330, "330 优秀"], [420, "420 顶级"]].forEach(function (r) {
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
      var rect = box.querySelector("svg").getBoundingClientRect();
      var px = (ev.clientX - rect.left) * (W / rect.width);
      var g = trendGeo; if (!g.ms.length) return;
      var k = g.step ? Math.round((px - g.ml) / g.step) : 0;
      k = Math.max(0, Math.min(g.ms.length - 1, k));
      var m = g.ms[k], cx = g.x(k), c = $("crosshair");
      c.setAttribute("x1", cx); c.setAttribute("x2", cx); c.setAttribute("visibility", "visible");
      var rows = active.filter(function (p) { return m.byPid[p.id] && !state.hidden[p.id]; })
        .sort(function (a, b) { return m.byPid[b.id].sc - m.byPid[a.id].sc; })
        .map(function (p) { var r = m.byPid[p.id]; return '<div class="t-row" style="' + cstyle(p) + '"><span class="dot"></span>' + esc(p.id) + ' <span class="tiny">' + esc(r.hero) + "</span><b>" + (daily?f1(r.sc):r.sc) + "</b></div>"; }).join("");
      showTipAt('<div class="t-head">' + esc(m.date) + " · " + esc(m.map) + " · " + (daily?esc(m.record):resHtml(m)) + (m.highPing?" · bsq 高延迟":"") + "</div>" + (rows || '<div class="muted">已隐藏</div>'), ev.clientX, ev.clientY);
    };
    $("hit").addEventListener("pointermove", move);
    $("hit").addEventListener("pointerdown", move);
    $("hit").addEventListener("pointerleave", function (ev) { if (ev.pointerType === "mouse") hideTip(); });
  }

  // ---------------- 10 队员训练 ----------------
  function tabs(elId, cur, attr) {
    $(elId).innerHTML = active.map(function (p) {
      return '<button type="button" ' + attr + '="' + esc(p.id) + '" aria-pressed="' + (p.id === cur) + '" style="' + cstyle(p) + '"><span class="dot"></span>' + esc(p.id) + "</button>";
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
    $("playerSub").textContent = winLabel() + "，出场 " + a.n + " 次。雷达图看当前比赛，建议按全部出场写。"+pingNote(g.map(x=>x.m))+"。";
    var KS = [
      ["表现分", function (o) { return o.sc; }, f0, 1], ["全场名次", function (o) { return o.lobby; }, f1, -1], ["K/D", function (o) { return o.kd; }, f2, 1],
      ["首杀/回合", function (o) { return o.fkpr; }, f3, 1], ["死亡/回合", function (o) { return o.dpr; }, f2, -1], ["助攻/回合", function (o) { return o.apr; }, f2, 1],
      ["补枪/回合", function (o) { return o.trpr; }, f3, 1], ["伤害（表现页）", function (o) { return o.adr; }, f0, 1],
      ["伤害/击杀", function (o) { return o.dpk; }, f0, -1], ["低分场参考", function (o) { return o.p20; }, f0, 1],
      ["技能/回合", function (o) { return o.util; }, f2, 1], ["地图评分累计", function (o) { return o.ratingDelta; }, sgn, 1]
    ];
    var kv = KS.map(function (k) { return '<div><div class="k">' + k[0] + '</div><div class="v num">' + k[2](k[1](a)) + '</div><div class="r">' + teamRank(k[1], k[3], p.id) + "</div></div>"; }).join("");
    var goals = (p.目标 || []).map(function (gl) {
      var M = METRIC[gl.指标], cur = M ? M[0](a) : null, fmt = M ? M[1] : f2;
      var unknown = !isNum(cur), ok = !unknown && (gl.方向 === "<=" ? cur <= gl.值 : cur >= gl.值);
      var prog = unknown ? 0 : gl.方向 === "<=" ? Math.min(1, gl.值 / Math.max(cur, 1e-9)) : Math.min(1, cur / (gl.值 || 1));
      return '<div class="goal" style="' + cstyle(p) + '"><b>' + esc(drillLabel(gl.指标)) + " " + (gl.方向 === "<=" ? "≤" : "≥") + " " + esc(fmt(gl.值)) + "</b>" +
        '<span class="sub">当前 ' + (unknown ? (M ? "暂无数据" : "暂未记录") : fmt(cur)) + "</span>" +
        '<span class="st ' + (unknown ? "unk" : ok ? "ok" : "no") + '">' + (unknown ? "？" : ok ? "✓ 已达标" : "✗ 未达标") + "</span>" +
        '<div class="bar"><i style="width:' + Math.round(prog * 100) + '%"></i></div></div>';
    }).join("") || '<p class="muted">暂无目标</p>';
    var recent = clip(g,8,x=>x.m.date).reverse().map(function (x) {
      return '<span class="chip ' + x.m.res + '" style="min-width:44px"' + tipAttr(esc(x.m.date) + " · " + esc(x.m.map) + "<br>" + resWord(x.m) + " " + x.m.us + ":" + x.m.them + " · " + esc(x.r.hero) + "<br>K/D/A " + x.r.K + "/" + x.r.D + "/" + x.r.A + " · 全场第 " + x.r.lobby) + '><span class="num">' + x.r.sc + "</span></span>";
    }).join("");
    $("playerPanel").innerHTML =
      '<div class="pp-top" style="' + cstyle(p) + '">' +
        '<div class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">' +
          (p.known && p.名次 < 99 ? '<span class="badge">第 ' + p.名次 + " 名</span>" : "") + (p.档位 ? '<span class="badge">' + esc(p.档位) + "</span>" : "") +
          (isNum(p.评分) ? '<span class="badge">参考评分 ' + p.评分.toFixed(2) + " / 10</span>" : "") + roleTag(a.mainRole, "主位置 " + a.mainRole + " · " + a.mainHero) + "</div>" +
          '<div class="pp-name" style="margin:10px 0 4px">' + esc(p.id) + '</div><div class="sub">' + esc((p.游戏名?p.游戏名+" · ":"")+(p.定位 || "")) + "</div>" +
          '<div class="quote">' + esc(p.一句话 || "") + "</div>" +
          '<div class="kv">' + kv + "</div>" + fold("怎么算 · 低分场与伤害","<p>低分场参考取表现分第 20 百分位。伤害和击败来自表现页，击败为游戏调整后的数值；相除不是补伤害成功率。</p>") +
          '<div class="tiny" style="margin-top:12px">近期表现分（目标 8 场，按日期倒序，同日无序）</div><div class="form">' + recent + "</div>" +
        "</div>" +
        '<div class="card"><h3>数据雷达 <span class="tiny">和全场所有玩家的平均值比（×1.00 = 平均）</span></h3>' + radar(a, color(p)) + "</div>" +
      "</div>" +
      '<div class="grid2" style="margin-top:14px">' +
        '<div class="card listbox plus"><h3>值得保持</h3><p>' + esc(p.亮点||"") + "</p>" + fold("看证据 · 对位、分项和名次",list(p.优点)) + "</div>" +
        '<div class="card listbox minus"><h3>回放先看这里</h3><p>' + esc(p.复盘||"") + "</p>" + fold("看证据 · 英雄、地图和低分场",list(p.问题)) + "</div>" +
      "</div>" +
      '<div class="grid2" style="margin-top:14px">' +
        '<div class="card"><h3>游戏怎么评价你 <span class="tiny">表现页分项箭头平均（' + a.arN + " 场），右 = 加分，左 = 扣分</span></h3>" + arrowBars(a, color(p)) + "</div>" +
        '<div class="card"><h3>位置细分 <span class="tiny">打每个位置时 vs 全场同位置基准</span></h3>' + roleSplit(g) + "</div>" +
      "</div>" +
      '<div class="grid2" style="margin-top:14px">' +
        '<div class="card listbox todo"><h3>常用位置</h3><p>' + esc(p.结论 || "暂无") + "</p><h3 style=\"margin-top:12px\">下一把试试</h3>" + list(p.方案) + "</div>" +
        '<div class="card"><h3>个人训练目标</h3><p class="sub">按所选比赛更新。这里只看练习进度，不是段位要求。</p>' + goals + "</div>" +
      "</div>" +
      ((p.打法 && p.打法.length) || (p.训练 && p.训练.length) ? '<div class="grid2" style="margin-top:14px">' +
        '<div class="card listbox todo"><h3>英雄与打法要点 <span class="tiny">结合本批英雄与地图</span></h3>' + list(p.打法) + "</div>" +
        '<div class="card listbox todo"><h3>个人训练清单</h3>' + list(p.训练) + "</div>" +
      "</div>" : "");
  }
  function arrowBars(a, c) {
    if (!a.arN) return '<p class="muted">统计范围内没有带箭头的表现页。</p>';
    var W = 460, rh = 30, lw = 54, mid = lw + (W - lw - 50) / 2, half = (W - lw - 50) / 2, H = ARROW_KEYS.length * rh + 20;
    var s = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="游戏分项评价">'];
    s.push('<line x1="' + mid + '" x2="' + mid + '" y1="0" y2="' + (H - 16) + '" stroke="var(--axis)"/>');
    [-2, -1, 1, 2].forEach(function (v) { var x = mid + v / 2 * half; s.push('<line x1="' + x + '" x2="' + x + '" y1="0" y2="' + (H - 16) + '" stroke="var(--grid)"/><text x="' + x + '" y="' + (H - 3) + '" text-anchor="middle">' + (v > 0 ? "+" : "") + v + "</text>"); });
    ARROW_KEYS.forEach(function (k, i) {
      var v = a.arr[i], y = i * rh + 4; if (!isNum(v)) return;
      var w = Math.abs(v) / 2 * half, x = v >= 0 ? mid : mid - w, cnt = a.arrCnt[i];
      s.push('<text class="lbl" x="0" y="' + (y + 16) + '">' + k + "</text>");
      s.push('<rect x="' + x + '" y="' + (y + 4) + '" width="' + Math.max(2, w) + '" height="' + (rh - 12) + '" rx="4" fill="' + (v >= 0 ? "var(--good)" : "var(--bad)") + '" opacity="0.85"' + tipAttr("<b>" + k + "</b> 平均 " + (v > 0 ? "+" : "") + v.toFixed(2) + "<br>双绿 " + cnt["2"] + " · 单绿 " + cnt["1"] + " · 持平 " + cnt["0"] + " · 单红 " + cnt["-1"] + " · 双红 " + cnt["-2"]) + "/>");
      s.push('<text class="lbl-strong" x="' + (W - 44) + '" y="' + (y + 16) + '">' + (v > 0 ? "+" : "") + v.toFixed(1) + "</text>");
    });
    s.push("</svg>");
    return s.join("");
  }
  function roleSplit(g) {
    var rows = ROLES.map(function (r) { var gg = g.filter(function (x) { return x.r.role === r; }); return { r: r, a: gg.length ? agg(gg) : null }; }).filter(function (o) { return o.a; });
    if (!rows.length) return '<p class="muted">暂无</p>';
    return '<div class="scroll" style="border:0"><table><thead><tr><th class="rowh">位置</th><th>场次</th><th>均分</th><th>击杀</th><th>死亡</th><th>助攻</th><th>首杀</th><th>胜负</th></tr></thead><tbody>' + rows.map(function (o) {
      var b = BASE[o.r], a = o.a, hs = Object.keys(a.heroes).map(function (h) { return h + "×" + a.heroes[h]; }).join("、");
      return '<tr><th class="rowh">' + roleTag(o.r) + '<div class="tiny">' + esc(hs) + '</div></th><td class="num">' + a.n + '</td><td class="num ' + heatByScore(a.sc) + '"><b>' + f0(a.sc) + "</b>" + deltaChip(a.sc, b && b.sc) + '</td><td class="num">' + f2(a.kpr) + deltaChip(a.kpr, b && b.kpr) + '</td><td class="num">' + f2(a.dpr) + deltaChip(a.dpr, b && b.dpr, true) + '</td><td class="num">' + f2(a.apr) + deltaChip(a.apr, b && b.apr) + '</td><td class="num">' + f3(a.fkpr) + deltaChip(a.fkpr, b && b.fkpr) + "</td><td>" + a.w + "-" + (a.d ? a.d + "-" : "") + a.l + "</td></tr>";
    }).join("") + "</tbody></table></div>";
  }

  // ---------------- 11 地图池 ----------------
  function playLinks(mp) {
    if(!document.querySelector("[data-playbook]"))return "";
    const route="../playbook/index.html?map="+encodeURIComponent(mp)+"&amp;side=";
    return '<div class="play-sides"><a href="'+route+'atk">进攻 ↗</a><a href="'+route+'def">防守 ↗</a></div>';
  }
  function renderMaps() {
    var tw = teamWin(), allMaps = {};
    matches.forEach(function (m) { allMaps[m.map] = (allMaps[m.map] || 0) + 1; });
    var arr = Object.keys(allMaps).sort(function (a, b) { return allMaps[b] - allMaps[a]; });
    var head = '<thead><tr><th class="rowh">地图</th><th>团队（范围内）</th>' + active.map(th).join("") + "</tr></thead>";
    var body = arr.map(function (mp) {
      var tm = tw.filter(function (m) { return m.map === mp; });
      var w = tm.filter(function (m) { return m.res === "W"; }).length, l = tm.filter(function (m) { return m.res === "L"; }).length;
      var ta = teamAgg(tm);
      return '<tr><th class="rowh">' + esc(mp) + '<div class="tiny">' + esc(MAPINFO[mp] || "") + "</div>"+playLinks(mp)+"</th><td>" + (tm.length ? w + "胜 " + (tm.length>w+l?(tm.length-w-l)+"平 ":"") + l + "负<div class=\"tiny\">" + ta.us + ":" + ta.them + " · 首杀占比 " + pct(ta.fkRate) + "</div>" : '<span class="muted">—</span>') + "</td>" + active.map(function (p) {
        var all = gamesOf(p.id).filter(function (x) { return x.m.map === mp; });
        var rated = all.filter(function (x) { return x.p && isNum(x.p.地图评分); });
        var lastDay=rated.length?rated[rated.length-1].m.date:null;
        var values=rated.filter(x=>x.m.date===lastDay).map(x=>x.p.地图评分);
        var low=values.length?Math.min(...values):null,high=values.length?Math.max(...values):null;
        var latest=low===high?low:null;
        var win = windowed(p.id).filter(function (x) { return x.m.map === mp; });
        var avg = mean(win.map(function (x) { return x.r.sc; }));
        if (!all.length) return '<td class="muted">—</td>';
        var cls = !isNum(latest) ? "" : latest >= 420 ? "heat4" : latest >= 315 ? "heat3" : "heat1";
        var tierTxt = !isNum(latest) ? "无评分" : (latest >= 420 ? "S " : latest >= 315 ? "A " : "B ") + latest;
        if(values.length && low!==high)tierTxt=low+"–"+high+" · 同日";
        if(values.length && low===high){var rank=rated.find(x=>x.m.date===lastDay&&x.p.段位);if(rank)tierTxt=rank.p.段位+" "+low;}
        if(lastDay)tierTxt=esc(tierTxt)+'<div class="tiny">'+esc(short(lastDay))+' · '+values.length+' 场</div>';
        return '<td class="' + cls + '"><b class="num">' + tierTxt + '</b><div class="tiny">' + (win.length ? "均分 " + f0(avg) + " · " + win.length + " 场" : "范围内未打") + "</div></td>";
      }).join("") + "</tr>";
    }).join("");
    $("mapTable").innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  // ---------------- 12 团队问题 ----------------
  function renderIssues() {
    $("issueSub").textContent = "这 "+matches.length+" 场能看出什么？每个问题都能展开看依据。";
    var items = NOTES.团队问题 || [];
    $("teamIssues").innerHTML = items.length ? items.map(function (it, i) {
      return '<div class="issue"><b><span class="num muted" style="margin-right:8px">' + String(i + 1).padStart(2, "0") + "</span>" + esc(it.标题) + '</b><span class="sub">' + esc(it.内容) + "</span>" + (it.证据?fold("看证据", "<p>"+esc(it.证据)+"</p>"):"")+"</div>";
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
          '<td class="num">' + (isNum(s.地图评分) ? s.地图评分 + ' <span class="tiny">(' + (d > 0 ? "+" : "") + (isNum(d)?d:"—") + ")</span>" : "—") + '</td><td class="left">' + (s.荣誉 ? esc(s.荣誉)+(s.隐藏荣誉?"（另 "+s.隐藏荣誉+" 项未展开）":"") : '<span class="muted">无</span>') + "</td>" +
          '<td class="left" style="letter-spacing:-0.5px">' + (Array.isArray(s.贡献) ? s.贡献.map(function (v, j) { return '<span title="' + ARROW_KEYS[j] + '" style="color:' + (v > 0 ? "var(--good)" : v < 0 ? "var(--bad)" : "var(--muted)") + ';font-weight:700;margin-right:3px">' + (v === 2 ? "⇈" : v === 1 ? "↑" : v === 0 ? "–" : v === -1 ? "↓" : "⇊") + "</span>"; }).join("") : '<span class="muted">—</span>') + "</td></tr>";
      }).join("");
      var ta = teamAgg([m]);
      var exec = "下包 我 " + m.U.pl + " / 敌 " + m.E.pl + " · 拆包 我 " + m.U.df + " / 敌 " + m.E.df + " · 补枪/阵亡 我 " + pct(ta.trade) + " / 敌 " + pct(ta.eTrade) + " · 首杀 " + m.U.fk + " : " + m.E.fk + (m.time && m.R ? " · 平均每回合 " + (function () { var t = m.time.split(":"); return Math.round((+t[0] * 60 + +t[1]) / m.R); })() + " 秒" : "");
      return '<details class="mcard ' + m.res + '"' + (state.expanded ? " open" : "") + "><summary>" +
        '<span class="sc num ' + "res-" + m.res + '">' + m.us + ":" + m.them + "</span>" +
        '<span class="mi"><b>' + esc(m.map) + "</b> · " + esc(m.date) + (m.time ? " · " + esc(m.time) : "") + (m.dayIdx?" · 第 "+m.dayIdx+" 把":"")+(m.highPing?" · <span class=ping-mark>bsq 高延迟</span>":"")+"<br>首杀占比 " + pct(m.fkShare) + " · " + (m.stack >= 5 ? "五人齐" : "队里 " + m.stack + " 人在场") + "</span>" +
        '<span class="ours">' + ours + "</span></summary>" +
        '<div class="body"><div class="tiny" style="margin:0 0 8px">' + exec + ' · <a class="detail-link" href="../index.html?match='+m.sourceIndex+'#matches">查看完整表现与对位 ↗</a></div><div class="scroll"><table><thead><tr><th class="rowh">玩家</th><th>队伍</th><th>英雄</th><th>表现分</th><th>K / D / A</th><th>补枪</th><th>首杀</th><th>下包</th><th>拆包</th><th>全场名次</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
        (pf ? '<div class="tiny" style="margin:12px 0 6px">表现页（每回合）</div><div class="scroll"><table><thead><tr><th class="rowh">选手</th><th>伤害</th><th>击败</th><th>阵亡</th><th>补枪</th><th>助攻</th><th>技能</th><th>下包</th><th>拆包</th><th>地图评分</th><th>荣誉</th><th class="left">游戏分项评价</th></tr></thead><tbody>' + pf + "</tbody></table></div>" : "") +
        "</div></details>";
    }).join("");
    $("matchList").innerHTML = html || '<p class="muted">暂无比赛</p>';
    $("expandAll").textContent = state.expanded ? "全部收起" : "全部展开";
  }

  // ---------------- 渲染 & 交互 ----------------
  function renderAll() {
    renderHero(); renderCore(); renderRank(); renderTeam(); renderTable(); renderLobby(); renderRoles(); renderBench();
    renderOpening(); renderDrivers(); renderArrows(); renderMeta(); renderComp(); renderTrendLegend(); renderTrend(); renderPlayer(); renderMaps(); renderIssues(); renderPlan(); renderMatches();
  }
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  on("winSeg", "click", function (e) { var b = e.target.closest("button"); if (!b) return; state.win = +b.getAttribute("data-win"); renderAll(); });
  on("exactWindow","change",function(e){state.exact=e.target.checked;renderAll();});
  function focusControl(group,attr,value) {
    const button=Array.from($(group).querySelectorAll("button")).find(b=>b.dataset[attr]===value);
    button?.focus({preventScroll:true});
  }
  for(const group of ["heroTabs","roleTabs","playerTabs","trendLegend"]) {
    on(group,"keydown",e=>{
      const all=Array.from($(group).querySelectorAll("button")), index=all.indexOf(e.target);
      if(index<0)return;
      const dir={ArrowLeft:-1,ArrowRight:1,Home:-index,End:all.length-1-index}[e.key];
      if(dir===undefined)return;
      e.preventDefault();
      const next=all[(index+dir+all.length)%all.length];
      if(group==="trendLegend")next.focus({preventScroll:true});else next.click();
    });
  }
  on("trendLegend", "click", function (e) { var b = e.target.closest("button"); if (!b) return; var id = b.getAttribute("data-series"); state.hidden[id] = !state.hidden[id]; renderTrendLegend(); renderTrend(); focusControl("trendLegend","series",id); });
  on("trendMode","click",function(e){const b=e.target.closest("[data-mode]");if(!b)return;trendMode=b.dataset.mode;renderTrend();$("trend").scrollLeft=0;hideTip();});
  on("playerTabs", "click", function (e) { var b = e.target.closest("button"); if (!b) return; state.tab = b.getAttribute("data-tab"); renderPlayer(); focusControl("playerTabs","tab",state.tab); });
  on("heroTabs", "click", function (e) { var b = e.target.closest("button"); if (!b) return; state.heroTab = b.getAttribute("data-hero"); renderRoles(); focusControl("heroTabs","hero",state.heroTab); });
  on("roleTabs", "click", function (e) { var b = e.target.closest("button"); if (!b) return; state.role = b.getAttribute("data-role"); renderBench(); focusControl("roleTabs","role",state.role); });
  on("expandAll", "click", function () { state.expanded = !state.expanded; renderMatches(); });
  function gotoPlayer(id) { state.tab = id; state.heroTab = id; renderPlayer(); renderRoles(); focusControl("playerTabs","tab",id); $("s-player").scrollIntoView({ behavior: "auto" }); }
  on("rankCards", "click", function (e) { var c = e.target.closest("[data-goto]"); if (c) gotoPlayer(c.getAttribute("data-goto")); });
  on("rankCards", "keydown", function (e) { if (e.key !== "Enter"&&e.key!==" ") return; e.preventDefault();var c = e.target.closest("[data-goto]"); if (c) gotoPlayer(c.getAttribute("data-goto")); });
  on("themeBtn", "click", function () {
    var root = document.documentElement, cur = root.getAttribute("data-theme") || "dark", next = cur === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("rounds-color", next); } catch (err) {}
  });
  // Closed panels have no measurable width. Redraw only the relevant chart on expansion.
  document.addEventListener("toggle",function(event){
    const el=event.target;
    if(!el.open||!el.classList.contains("evidence"))return;
    const viz=el.querySelector(".ess-viz"), tw=teamWin();
    if(viz&&tw.length>=10){
      const draw={"coreViz-开局之后":drawSplit,"coreViz-先锋对位":drawRoles,"coreViz-常量变量":drawConst}[viz.id];
      if(draw)draw(tw);
    }
    if(el.querySelector("#tradeScatter"))renderDrivers();
  },true);
  var rt = null, lastW = 0;
  window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { var w = $("trend").clientWidth; if (w !== lastW) { lastW = w; renderCore(); renderTrend(); renderTeam(); renderLobby(); renderRoles(); renderOpening(); renderDrivers(); renderMeta(); } }, 150); });

  // 顶栏实际高度随分栏、缩放和字体改变。展开的目录浮层不计入锚点偏移。
  var bar = document.querySelector(".topbar"), toggle = $("tocToggle");
  function closeToc() { toggle.setAttribute("aria-expanded", "false"); }
  function syncBar() {
    document.documentElement.style.setProperty("--bar-height", bar.offsetHeight + "px");
    if (!toggle.offsetWidth) closeToc();
  }
  syncBar();
  if ("ResizeObserver" in window) new ResizeObserver(syncBar).observe(bar);
  else window.addEventListener("resize", syncBar);
  on("tocToggle", "click", function () {
    toggle.setAttribute("aria-expanded", toggle.getAttribute("aria-expanded") !== "true");
  });
  on("tocLinks", "click", function (e) { if (e.target.closest("a")) closeToc(); });
  function dismissToc(e) { if (!$("toc").contains(e.target)) closeToc(); }
  document.addEventListener("click", dismissToc);
  document.addEventListener("focusin", dismissToc);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
      closeToc(); toggle.focus({ preventScroll: true });
    }
  });
  document.querySelector('a[href="#topics"]').addEventListener("click", function () { $("topics").open = true; });
  document.querySelectorAll("section.blk").forEach(function (s) { s.tabIndex = -1; });

  // 滚动出现动画 & 目录高亮
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (ents) { ents.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }); }, { rootMargin: "0px 0px -8% 0px" });
    Array.prototype.forEach.call(document.querySelectorAll(".reveal"), function (el) { io.observe(el); });
    var links = {};
    Array.prototype.forEach.call(document.querySelectorAll("#toc a"), function (a) { links[a.getAttribute("href").slice(1)] = a; });
    // Short final sections cannot reach the viewport midpoint or scroll any further.
    const sections=Array.from(document.querySelectorAll("section.blk"));
    let current="", raf=0;
    function syncSection() {
      raf=0;
      const line=bar.getBoundingClientRect().bottom+Math.min(75,innerHeight*0.15);
      const atEnd=document.documentElement.scrollHeight-innerHeight-scrollY<2;
      const active=atEnd?sections.at(-1):sections.findLast(s=>s.getBoundingClientRect().top<=line);
      const next=active?.id||"";
      if(next===current)return;
      current=next;
      Object.entries(links).forEach(([k,a])=>{
        a.classList.toggle("on",k===current);
        if(k===current)a.setAttribute("aria-current","location");
        else a.removeAttribute("aria-current");
      });
    }
    function queueSection(){if(!raf)raf=requestAnimationFrame(syncSection);}
    ["scroll","resize","hashchange","load"].forEach(name=>window.addEventListener(name,queueSection,{passive:true}));
    if(window.ResizeObserver)new ResizeObserver(queueSection).observe(document.querySelector(".wrap"));
    document.addEventListener("toggle",queueSection,true);
    syncSection();
  } else {
    Array.prototype.forEach.call(document.querySelectorAll(".reveal"), function (el) { el.classList.add("in"); });
  }

  if (!matches.length) showError("data.js 里还没有比赛数据。");
  renderAll();
})();
