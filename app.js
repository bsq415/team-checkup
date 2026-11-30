// 页面逻辑：一般不需要改。数据改 data.js，评语改 notes.js。
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function showError(msg) {
    var b = $("error"); b.hidden = false;
    b.innerHTML = "<b>页面加载出错</b><p>" + msg + "</p>";
  }

  var RAW = window.MATCHES, NOTES = window.NOTES;
  if (!Array.isArray(RAW)) { showError("读取不到比赛数据（data.js）。请检查 data.js 的格式：逗号、引号、括号是否成对，是否误用了中文标点。"); return; }
  if (!NOTES || !Array.isArray(NOTES.选手)) { showError("读取不到教练评语（notes.js）。请检查 notes.js 的格式。"); return; }

  var FIELDS = ["表现分", "伤害", "击败", "阵亡", "补枪", "助攻", "技能", "下包", "拆包", "地图评分", "评分变化"];
  var warnings = [];

  // ---------- 选手 ----------
  var players = NOTES.选手.map(function (p) { var o = Object.assign({}, p); o.known = true; return o; });
  var byId = {};
  players.forEach(function (p) { byId[p.id] = p; });

  // ---------- 比赛 ----------
  var matches = [];
  RAW.forEach(function (m, i) {
    var where = "data.js 第 " + (i + 1) + " 场（" + esc(m && m.日期) + " " + esc(m && m.地图) + "）";
    if (!m || typeof m.日期 !== "string" || typeof m.地图 !== "string" ||
        typeof m.我方 !== "number" || typeof m.对方 !== "number" || !m.选手 || typeof m.选手 !== "object") {
      warnings.push(where + "：缺少 日期 / 地图 / 我方 / 对方 / 选手，已跳过这场。");
      return;
    }
    var stats = {};
    Object.keys(m.选手).forEach(function (id) {
      var s = m.选手[id] || {};
      var bad = FIELDS.filter(function (f) { return typeof s[f] !== "number" || isNaN(s[f]); });
      if (bad.length) { warnings.push(where + "：选手 " + esc(id) + " 的 " + bad.join("、") + " 缺失或不是数字，这一行已跳过。"); return; }
      if (!byId[id]) {
        var np = { id: id, 颜色: players.length + 1, 名次: 99, known: false };
        players.push(np); byId[id] = np;
        warnings.push("选手 " + esc(id) + " 不在 notes.js 里，已自动加入（暂无评语）。");
      }
      stats[id] = s;
    });
    matches.push({ i: i, date: m.日期, map: m.地图, us: m.我方, them: m.对方, time: m.时长 || "",
                   win: m.我方 > m.对方, draw: m.我方 === m.对方, stats: stats });
  });
  matches.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i; });
  players.sort(function (a, b) { return ((a.名次 || 99) - (b.名次 || 99)) || ((a.颜色 || 99) - (b.颜色 || 99)); });
  var active = players.filter(function (p) { return matches.some(function (m) { return m.stats[p.id]; }); });
  var core = players.filter(function (p) { return p.known; });

  function color(p) { var n = ((p.颜色 || 1) - 1) % 8 + 1; return "var(--s" + n + ")"; }
  function cstyle(p) { return "--c:" + color(p); }

  // ---------- 状态 ----------
  var state = { win: 10, sharedAll: false, hidden: {}, tab: active.length ? active[0].id : null, dtab: active.length ? active[0].id : null };

  // ---------- 计算 ----------
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function median(a) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }); var h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; }
  function sd(a) { var m = mean(a); if (m == null) return null; return Math.sqrt(mean(a.map(function (x) { return (x - m) * (x - m); }))); }
  function sumRe(str, re) { var t = 0, r; re.lastIndex = 0; while ((r = re.exec(str))) t += r[1] ? +r[1] : 1; return t; }

  function gamesOf(id) {
    return matches.filter(function (m) { return m.stats[id]; }).map(function (m) { return { m: m, s: m.stats[id] }; });
  }
  function windowed(id) { var g = gamesOf(id); return state.win ? g.slice(-state.win) : g; }

  function agg(g) {
    if (!g.length) return null;
    var f = function (k) { return g.map(function (x) { return x.s[k]; }); };
    var sc = f("表现分");
    var W = g.filter(function (x) { return x.m.win; }), L = g.filter(function (x) { return !x.m.win && !x.m.draw; });
    var o = { n: g.length, w: W.length, l: L.length };
    o.胜率 = W.length / g.length;
    o.表现分 = mean(sc); o.中位数 = median(sc); o.波动 = sd(sc);
    o.最低表现分 = Math.min.apply(null, sc); o.最高表现分 = Math.max.apply(null, sc);
    o.优秀局 = sc.filter(function (v) { return v >= 330; }).length;
    o.低分局 = sc.filter(function (v) { return v < 250; }).length;
    o.胜局均分 = mean(W.map(function (x) { return x.s.表现分; }));
    o.败局均分 = mean(L.map(function (x) { return x.s.表现分; }));
    ["伤害", "击败", "阵亡", "补枪", "助攻", "技能", "下包", "拆包", "地图评分"].forEach(function (k) { o[k] = mean(f(k)); });
    o.击败阵亡比 = o.阵亡 ? o.击败 / o.阵亡 : null;
    o.最低伤害 = Math.min.apply(null, f("伤害"));
    var hon = g.map(function (x) { return String(x.s.荣誉 || ""); });
    o.MVP = hon.reduce(function (t, h) { return t + sumRe(h, /MVP()/g); }, 0);
    o.残局 = hon.reduce(function (t, h) { return t + sumRe(h, /力克千钧\D{0,2}(\d*)/g); }, 0);
    o.王牌 = hon.reduce(function (t, h) { return t + sumRe(h, /王牌精锐\D{0,2}(\d*)/g); }, 0);
    o.无荣誉 = hon.filter(function (h) { return !h.trim(); }).length;
    return o;
  }

  // 全员同局：notes.js 里所有选手都在场的比赛
  function sharedGames() {
    var ids = core.map(function (p) { return p.id; });
    var g = matches.filter(function (m) { return ids.length > 1 && ids.every(function (id) { return m.stats[id]; }); });
    return state.win ? g.slice(-state.win) : g;
  }
  function rankIn(m, id) {
    var mine = m.stats[id].表现分, r = 1;
    Object.keys(m.stats).forEach(function (k) { if (byId[k] && byId[k].known && m.stats[k].表现分 > mine) r++; });
    return r;
  }

  // ---------- 格式 ----------
  function isNum(v) { return typeof v === "number" && !isNaN(v) && isFinite(v); }
  var f0 = function (v) { return isNum(v) ? String(Math.round(v)) : "—"; };
  var f1 = function (v) { return isNum(v) ? String(Math.round(v * 10) / 10) : "—"; };
  var f2 = function (v) { return isNum(v) ? v.toFixed(2) : "—"; };
  var pct = function (v) { return isNum(v) ? Math.round(v * 100) + "%" : "—"; };
  function fmtMetric(k, v) {
    if (k === "胜率") return pct(v);
    if (k === "表现分" || k === "最低表现分" || k === "地图评分") return f0(v);
    if (k === "伤害" || k === "最低伤害") return f1(v);
    return f2(v);
  }
  function band(v) { return v >= 420 ? "b3" : v >= 330 ? "b2" : v >= 250 ? "b1" : ""; }
  function tier(v) { return v >= 420 ? ["S", "b3"] : v >= 315 ? ["A", "b2"] : ["B", "b1"]; }
  function short(d) { return d.length >= 10 ? d.slice(5) : d; }
  function resHtml(m) { return m.draw ? "平 " + m.us + ":" + m.them : '<span class="' + (m.win ? "res-w" : "res-l") + '">' + (m.win ? "胜" : "负") + " " + m.us + ":" + m.them + "</span>"; }
  function winLabel() { return state.win ? "每人最近 " + state.win + " 场" : "全部比赛"; }

  // ---------- 头部 ----------
  function renderHead() {
    $("title").textContent = NOTES.标题 || "战队体检看板";
    document.title = NOTES.标题 || "战队体检看板";
    var first = matches.length ? matches[0].date : "—", last = matches.length ? matches[matches.length - 1].date : "—";
    $("meta").textContent = "数据 " + first + " ~ " + last + " · 共 " + matches.length + " 场 · 评语更新于 " + (NOTES.评语更新 || "—") +
      (NOTES.评语依据 ? "（依据：" + NOTES.评语依据 + "）" : "");
    Array.prototype.forEach.call($("winSeg").querySelectorAll("button"), function (b) {
      b.setAttribute("aria-pressed", String(+b.getAttribute("data-win") === state.win));
    });
    if (warnings.length) {
      var w = $("warnings"); w.hidden = false;
      w.innerHTML = "<b>数据提醒（不影响其他内容显示）</b><ul>" + warnings.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul>";
    }
  }

  // ---------- 小走势图 ----------
  function sparkline(scores, c) {
    var W = 130, H = 34, n = scores.length;
    if (!n) return "";
    var x = function (i) { return n === 1 ? W / 2 : 3 + i * (W - 6) / (n - 1); };
    var y = function (v) { return 3 + (H - 6) * (1 - Math.max(0, Math.min(500, v)) / 500); };
    var pts = scores.map(function (v, i) { return x(i).toFixed(1) + "," + y(v).toFixed(1); }).join(" ");
    var last = scores[n - 1];
    return '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" aria-hidden="true">' +
      '<line x1="0" x2="' + W + '" y1="' + y(250) + '" y2="' + y(250) + '" stroke="var(--axis)" stroke-dasharray="3 3" stroke-width="1"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="' + c + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + x(n - 1) + '" cy="' + y(last) + '" r="3.5" fill="' + c + '" stroke="var(--surface)" stroke-width="1.5"/></svg>';
  }

  // ---------- 排名卡片 ----------
  function renderRank() {
    var html = active.map(function (p) {
      var a = agg(windowed(p.id));
      var g = windowed(p.id).map(function (x) { return x.s.表现分; });
      return '<div class="pcard" style="' + cstyle(p) + '">' +
        '<div class="row1"><span class="rk">' + (p.known && p.名次 < 99 ? "#" + p.名次 : "—") + '</span>' +
        '<span class="nm"><span class="dot"></span>' + esc(p.id) + '</span>' +
        (p.档位 ? '<span class="badge">' + esc(p.档位) + '</span>' : "") +
        '<span class="score">' + (isNum(p.评分) ? '<b>' + p.评分.toFixed(1) + '</b><span class="sub"> / 10</span>' : '<span class="sub">暂无评分</span>') + '</span></div>' +
        '<div class="sub">' + esc(p.定位 || "暂无定位") + '</div>' +
        '<div class="stats"><span>均分 <b>' + f0(a.表现分) + '</b></span><span>中位 <b>' + f0(a.中位数) + '</b></span><span><b>' + a.w + '</b>胜<b>' + a.l + '</b>负</span><span>' + a.n + ' 场</span></div>' +
        sparkline(g, color(p)) +
        '<p style="font-size:13px">' + esc(p.一句话 || "暂无评语") + '</p></div>';
    }).join("");
    $("rankCards").innerHTML = html || '<p class="muted">暂无数据</p>';
    $("rankNotes").innerHTML = (NOTES.排名说明 || []).map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") || "<li>暂无</li>";
  }

  // ---------- 数据总表 ----------
  var ROWS = [
    ["场次", "n", f0, 0], ["战绩", "rec", null, 0], ["胜率", "胜率", pct, 1],
    ["表现分均值", "表现分", f0, 1], ["表现分中位数", "中位数", f0, 1], ["波动（越小越稳）", "波动", f0, -1],
    ["最低表现分", "最低表现分", f0, 1], ["最高表现分", "最高表现分", f0, 1],
    ["≥330 优秀局", "优秀局", f0, 1], ["<250 低分局", "低分局", f0, -1],
    ["胜局均分", "胜局均分", f0, 1], ["败局均分", "败局均分", f0, 1],
    ["伤害（每回合）", "伤害", f1, 1], ["击败", "击败", f2, 1], ["阵亡（越低越好）", "阵亡", f2, -1],
    ["击败阵亡比", "击败阵亡比", f2, 1], ["补枪", "补枪", f2, 1], ["助攻", "助攻", f2, 1],
    ["技能使用", "技能", f2, 1], ["下包", "下包", f2, 1], ["拆包", "拆包", f2, 1],
    ["地图评分均值", "地图评分", f0, 1], ["MVP", "MVP", f0, 1], ["残局（力克千钧）", "残局", f0, 1],
    ["王牌", "王牌", f0, 1], ["无荣誉场次", "无荣誉", f0, -1]
  ];
  function bestSet(vals, dir) {
    var nums = vals.filter(isNum);
    if (!dir || nums.length < 2) return null;
    var b = dir > 0 ? Math.max.apply(null, nums) : Math.min.apply(null, nums);
    if (nums.every(function (v) { return v === b; })) return null;
    return b;
  }
  function renderTable() {
    var A = {}; active.forEach(function (p) { A[p.id] = agg(windowed(p.id)); });
    $("tableSub").textContent = "统计范围：" + winLabel();
    var head = '<thead><tr><th class="rowh">指标</th>' + active.map(function (p) {
      return '<th style="' + cstyle(p) + '"><span class="dot"></span>' + esc(p.id) + "</th>";
    }).join("") + "</tr></thead>";
    var body = ROWS.map(function (r) {
      var vals = active.map(function (p) { return r[1] === "rec" ? null : A[p.id][r[1]]; });
      var best = bestSet(vals, r[3]);
      return '<tr><th class="rowh">' + r[0] + "</th>" + active.map(function (p, i) {
        if (r[1] === "rec") return "<td>" + A[p.id].w + "胜" + A[p.id].l + "负</td>";
        var v = vals[i];
        return '<td class="' + (best != null && v === best ? "best" : "") + '">' + r[2](v) + "</td>";
      }).join("") + "</tr>";
    });
    // 全员同局平均名次
    var sg = sharedGames();
    if (sg.length) {
      var ranks = active.map(function (p) {
        if (!p.known) return null;
        return mean(sg.map(function (m) { return rankIn(m, p.id); }));
      });
      var avgs = active.map(function (p) { return p.known ? mean(sg.map(function (m) { return m.stats[p.id].表现分; })) : null; });
      var b1 = bestSet(avgs, 1), b2 = bestSet(ranks, -1);
      body.push('<tr><th class="rowh">全员同局均分（' + sg.length + ' 场）</th>' + avgs.map(function (v) { return '<td class="' + (b1 != null && v === b1 ? "best" : "") + '">' + f0(v) + "</td>"; }).join("") + "</tr>");
      body.push('<tr><th class="rowh">全员同局平均名次</th>' + ranks.map(function (v) { return '<td class="' + (b2 != null && v === b2 ? "best" : "") + '">' + f1(v) + "</td>"; }).join("") + "</tr>");
    }
    $("sumTable").innerHTML = head + "<tbody>" + body.join("") + "</tbody>";
  }

  // ---------- 走势图 ----------
  var trendGeo = null;
  function renderTrendLegend() {
    $("trendLegend").innerHTML = active.map(function (p) {
      return '<button type="button" data-series="' + esc(p.id) + '" aria-pressed="' + (!state.hidden[p.id]) + '" style="' + cstyle(p) + '"><span class="sw-line"></span>' + esc(p.id) + "</button>";
    }).join("");
  }
  function renderTrend() {
    var box = $("trend");
    var W = Math.max(300, Math.floor(box.clientWidth || 800));
    var H = W < 600 ? 250 : 300;
    var ms = matches.slice(-30);
    var ml = 34, mr = 58, mt = 10, mb = 26, pw = W - ml - mr, ph = H - mt - mb;
    var step = ms.length > 1 ? pw / (ms.length - 1) : 0;
    var x = function (k) { return ms.length > 1 ? ml + k * step : ml + pw / 2; };
    var y = function (v) { return mt + ph * (1 - Math.max(0, Math.min(500, v)) / 500); };
    var s = [];
    s.push('<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="表现分走势图">');
    for (var v = 0; v <= 500; v += 100) {
      s.push('<line x1="' + ml + '" x2="' + (ml + pw) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + (v === 0 ? "var(--axis)" : "var(--grid)") + '" stroke-width="1"/>');
      s.push('<text x="' + (ml - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + "</text>");
    }
    [[250, "250 平均"], [330, "330 优秀"], [420, "420 顶级"]].forEach(function (r) {
      s.push('<line x1="' + ml + '" x2="' + (ml + pw) + '" y1="' + y(r[0]) + '" y2="' + y(r[0]) + '" stroke="var(--muted)" stroke-dasharray="4 4" stroke-width="1" opacity="0.7"/>');
      s.push('<text x="' + (ml + pw + 6) + '" y="' + (y(r[0]) + 4) + '">' + r[1] + "</text>");
    });
    var lastX = -999;
    ms.forEach(function (m, k) {
      if (k === 0 || m.date !== ms[k - 1].date) {
        if (x(k) - lastX >= 40) { s.push('<text x="' + x(k) + '" y="' + (H - 8) + '" text-anchor="middle">' + short(m.date) + "</text>"); lastX = x(k); }
        if (k > 0) s.push('<line x1="' + (x(k) - step / 2) + '" x2="' + (x(k) - step / 2) + '" y1="' + mt + '" y2="' + (mt + ph) + '" stroke="var(--grid)" stroke-width="1"/>');
      }
    });
    active.forEach(function (p) {
      if (state.hidden[p.id]) return;
      var pts = [];
      ms.forEach(function (m, k) { if (m.stats[p.id]) pts.push([x(k), y(m.stats[p.id].表现分), k]); });
      if (!pts.length) return;
      // 连续打的场次用实线；中间缺席了别的比赛就用虚线
      var solid = [], dashed = [];
      for (var j = 1; j < pts.length; j++) {
        var seg = "M" + pts[j - 1][0].toFixed(1) + " " + pts[j - 1][1].toFixed(1) + " L" + pts[j][0].toFixed(1) + " " + pts[j][1].toFixed(1);
        (pts[j][2] - pts[j - 1][2] === 1 ? solid : dashed).push(seg);
      }
      if (dashed.length) s.push('<path d="' + dashed.join(" ") + '" fill="none" stroke="' + color(p) + '" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.55"/>');
      if (solid.length) s.push('<path d="' + solid.join(" ") + '" fill="none" stroke="' + color(p) + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
      pts.forEach(function (q) { s.push('<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="4" fill="' + color(p) + '" stroke="var(--surface)" stroke-width="2"/>'); });
    });
    s.push('<line id="crosshair" x1="0" x2="0" y1="' + mt + '" y2="' + (mt + ph) + '" stroke="var(--ink-2)" stroke-width="1" visibility="hidden"/>');
    s.push('<rect id="hit" x="' + (ml - 10) + '" y="0" width="' + (pw + 20) + '" height="' + H + '" fill="transparent"/>');
    s.push("</svg>");
    box.innerHTML = s.join("") + '<div class="tip" id="tip" hidden></div>';
    trendGeo = { ms: ms, x: x, step: step, ml: ml, pw: pw, W: W };
    var hit = $("hit");
    var move = function (ev) {
      var rect = box.getBoundingClientRect();
      var px = (ev.clientX - rect.left) * (W / rect.width);
      showTip(px);
    };
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerdown", move);
    hit.addEventListener("pointerleave", function (ev) { if (ev.pointerType === "mouse") hideTip(); });
  }
  function hideTip() { var t = $("tip"), c = $("crosshair"); if (t) t.hidden = true; if (c) c.setAttribute("visibility", "hidden"); }
  function showTip(px) {
    var g = trendGeo; if (!g || !g.ms.length) return;
    var k = g.step ? Math.round((px - g.ml) / g.step) : 0;
    k = Math.max(0, Math.min(g.ms.length - 1, k));
    var m = g.ms[k], cx = g.x(k);
    var c = $("crosshair"); c.setAttribute("x1", cx); c.setAttribute("x2", cx); c.setAttribute("visibility", "visible");
    var rows = active.filter(function (p) { return m.stats[p.id] && !state.hidden[p.id]; })
      .sort(function (a, b) { return m.stats[b.id].表现分 - m.stats[a.id].表现分; })
      .map(function (p) { return '<div class="t-row" style="' + cstyle(p) + '"><span class="dot"></span>' + esc(p.id) + "<b>" + m.stats[p.id].表现分 + "</b></div>"; }).join("");
    var t = $("tip"); t.hidden = false;
    t.innerHTML = '<div class="t-head">' + esc(m.date) + " · " + esc(m.map) + " · " + resHtml(m) + "</div>" + (rows || '<div class="muted">已隐藏的选手</div>');
    var box = $("trend"), scale = box.getBoundingClientRect().width / g.W;
    var left = cx * scale + 14, tw = t.offsetWidth;
    if (left + tw > box.clientWidth) left = cx * scale - tw - 14;
    t.style.left = Math.max(0, left) + "px"; t.style.top = "8px";
  }

  // ---------- 同局对比 ----------
  function renderShared() {
    var list = matches.slice().reverse();
    var limit = 15, shown = state.sharedAll ? list : list.slice(0, limit);
    var btn = $("sharedToggle");
    btn.hidden = list.length <= limit;
    btn.textContent = state.sharedAll ? "只看最近 " + limit + " 场" : "显示全部 " + list.length + " 场";
    var head = '<thead><tr><th class="rowh">日期</th><th>地图</th><th>比分</th>' + active.map(function (p) {
      return '<th style="' + cstyle(p) + '"><span class="dot"></span>' + esc(p.id) + "</th>";
    }).join("") + "<th>本场最佳</th></tr></thead>";
    var body = shown.map(function (m) {
      var ids = active.filter(function (p) { return m.stats[p.id]; }).map(function (p) { return p.id; });
      var top = ids.length ? Math.max.apply(null, ids.map(function (id) { return m.stats[id].表现分; })) : null;
      var bestIds = ids.filter(function (id) { return m.stats[id].表现分 === top; });
      return '<tr><td class="rowh">' + short(m.date) + "</td><td>" + esc(m.map) + "</td><td>" + resHtml(m) + "</td>" +
        active.map(function (p) {
          var s = m.stats[p.id];
          if (!s) return '<td class="muted">—</td>';
          var isBest = ids.length > 1 && s.表现分 === top;
          return '<td class="' + band(s.表现分) + (isBest ? " best" : "") + '">' + s.表现分 + "</td>";
        }).join("") + "<td>" + (ids.length > 1 ? bestIds.map(esc).join("、") : "—") + "</td></tr>";
    }).join("");
    $("sharedTable").innerHTML = head + "<tbody>" + body + "</tbody>";
    $("bandLegend").innerHTML = '<span><i class="sw b3"></i>≥420 顶级</span><span><i class="sw b2"></i>330–419 优秀</span><span><i class="sw b1"></i>250–329 平均以上</span><span><i class="sw"></i>&lt;250 低于平均</span><span>· 加粗带下划线 = 本场队内最高</span>';
  }

  // ---------- 雷达图 ----------
  function radar(obj, c) {
    var keys = Object.keys(obj || {});
    if (keys.length < 3) return '<p class="muted">暂无雷达评分（在 notes.js 里填写）</p>';
    var W = 320, H = 280, cx = W / 2, cy = H / 2 + 4, R = 92, n = keys.length;
    var pt = function (i, r) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
    var s = ['<svg width="100%" viewBox="0 0 ' + W + " " + H + '" style="max-width:' + W + 'px" role="img" aria-label="能力雷达">'];
    [2, 4, 6, 8, 10].forEach(function (lv) {
      s.push('<polygon points="' + keys.map(function (k, i) { return pt(i, R * lv / 10).join(","); }).join(" ") + '" fill="none" stroke="var(--grid)" stroke-width="1"/>');
    });
    keys.forEach(function (k, i) { var e = pt(i, R); s.push('<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0] + '" y2="' + e[1] + '" stroke="var(--grid)" stroke-width="1"/>'); });
    var vals = keys.map(function (k) { return Math.max(0, Math.min(10, +obj[k] || 0)); });
    s.push('<polygon points="' + vals.map(function (v, i) { return pt(i, R * v / 10).join(","); }).join(" ") + '" fill="' + c + '" fill-opacity="0.18" stroke="' + c + '" stroke-width="2" stroke-linejoin="round"/>');
    vals.forEach(function (v, i) { var q = pt(i, R * v / 10); s.push('<circle cx="' + q[0] + '" cy="' + q[1] + '" r="3.5" fill="' + c + '" stroke="var(--surface)" stroke-width="1.5"/>'); });
    keys.forEach(function (k, i) {
      var q = pt(i, R + 18), cos = Math.cos(-Math.PI / 2 + i * 2 * Math.PI / n);
      var anchor = Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end";
      s.push('<text class="lbl" x="' + q[0] + '" y="' + (q[1] + 4) + '" text-anchor="' + anchor + '">' + esc(k) + " " + vals[i] + "</text>");
    });
    s.push("</svg>");
    return s.join("");
  }

  // ---------- 个人体检 ----------
  var KEY_STATS = [["表现分", 1], ["伤害", 1], ["击败", 1], ["阵亡", -1], ["补枪", 1], ["助攻", 1], ["技能", 1], ["击败阵亡比", 1]];
  function teamRank(k, dir, id) {
    var vals = active.map(function (p) { var a = agg(windowed(p.id)); return { id: p.id, v: a ? a[k] : null }; }).filter(function (o) { return isNum(o.v); });
    var mine = vals.filter(function (o) { return o.id === id; })[0];
    if (!mine) return "";
    var r = 1 + vals.filter(function (o) { return dir > 0 ? o.v > mine.v : o.v < mine.v; }).length;
    return "队内第 " + r + " / " + vals.length;
  }
  function tabs(elId, cur, attr) {
    $(elId).innerHTML = active.map(function (p) {
      return '<button type="button" role="tab" ' + attr + '="' + esc(p.id) + '" aria-selected="' + (p.id === cur) + '" style="' + cstyle(p) + '"><span class="dot"></span>' + esc(p.id) + "</button>";
    }).join("");
  }
  function list(arr) { return arr && arr.length ? "<ul>" + arr.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>" : '<p class="muted">暂无</p>'; }
  function renderPlayer() {
    if (!state.tab) { $("playerPanel").innerHTML = '<p class="muted">暂无数据</p>'; return; }
    tabs("playerTabs", state.tab, "data-tab");
    var p = byId[state.tab], a = agg(windowed(p.id));
    $("playerSub").textContent = "数据统计范围：" + winLabel();
    var kv = KEY_STATS.map(function (ks) {
      return '<div><div class="k">' + ks[0] + (ks[1] < 0 ? "（越低越好）" : "") + '</div><div class="v">' + fmtMetric(ks[0], a[ks[0]]) + '</div><div class="r">' + teamRank(ks[0], ks[1], p.id) + "</div></div>";
    }).join("");
    var goals = (p.目标 || []).map(function (gl) {
      var cur = a[gl.指标];
      if (gl.指标 === "胜率") cur = a.胜率;
      var ok = isNum(cur) && (gl.方向 === "<=" ? cur <= gl.值 : cur >= gl.值);
      var unknown = !isNum(cur);
      return '<div class="goal"><b>' + esc(gl.指标) + " " + (gl.方向 === "<=" ? "≤" : "≥") + " " + esc(fmtMetric(gl.指标, gl.值)) + "</b>" +
        '<span class="sub">当前 ' + (unknown ? "无法计算（指标名写错了？）" : fmtMetric(gl.指标, cur)) + "</span>" +
        '<span class="st ' + (ok ? "ok" : "no") + '">' + (unknown ? "？ 未知" : ok ? "✓ 已达标" : "✗ 未达标") + "</span></div>";
    }).join("") || '<p class="muted">暂无目标（在 notes.js 里填写）</p>';
    $("playerPanel").innerHTML =
      '<div class="pp-head" style="' + cstyle(p) + '"><span class="nm"><span class="dot"></span>' + esc(p.id) + "</span>" +
      (p.known && p.名次 < 99 ? '<span class="badge">第 ' + p.名次 + " 名</span>" : "") +
      (p.档位 ? '<span class="badge">' + esc(p.档位) + "</span>" : "") +
      (isNum(p.评分) ? '<span class="badge">教练评分 ' + p.评分.toFixed(1) + " / 10</span>" : "") +
      '<span class="sub">' + esc(p.定位 || "") + "</span></div>" +
      "<p>" + esc(p.一句话 || "") + "</p>" +
      '<div class="grid2"><div class="box"><h3>能力雷达（教练评估）</h3>' + radar(p.雷达, color(p)) + "</div>" +
      '<div class="box"><h3>关键数据（' + a.n + " 场 · " + a.w + "胜" + a.l + "负）</h3>" + '<div class="kv">' + kv + "</div>" +
      "<h3>目标追踪</h3>" + goals + "</div></div>" +
      '<div class="grid2" style="margin-top:14px"><div class="box"><h3>优点</h3>' + list(p.优点) + "</div>" +
      '<div class="box"><h3>问题</h3>' + list(p.问题) + "</div></div>" +
      '<div class="box" style="margin-top:14px"><h3>体检结论</h3><p>' + esc(p.结论 || "暂无") + "</p><h3>提升方案</h3>" + list(p.方案) + "</div>";
  }

  // ---------- 地图池 ----------
  function renderMaps() {
    var maps = {};
    matches.forEach(function (m) {
      var o = maps[m.map] || (maps[m.map] = { name: m.map, w: 0, l: 0, n: 0 });
      o.n++; if (m.win) o.w++; else if (!m.draw) o.l++;
    });
    var arr = Object.keys(maps).map(function (k) { return maps[k]; }).sort(function (a, b) { return b.n - a.n; });
    var head = '<thead><tr><th class="rowh">地图</th><th>全部对局</th>' + active.map(function (p) {
      return '<th style="' + cstyle(p) + '"><span class="dot"></span>' + esc(p.id) + "</th>";
    }).join("") + "</tr></thead>";
    var body = arr.map(function (mp) {
      return '<tr><td class="rowh">' + esc(mp.name) + "</td><td>" + mp.w + "胜" + mp.l + "负</td>" + active.map(function (p) {
        var all = gamesOf(p.id).filter(function (x) { return x.m.map === mp.name; });
        if (!all.length) return '<td class="muted">—</td>';
        var latest = all[all.length - 1].s.地图评分, t = tier(latest);
        var win = windowed(p.id).filter(function (x) { return x.m.map === mp.name; });
        var avg = mean(win.map(function (x) { return x.s.表现分; }));
        return '<td class="' + t[1] + '"><b>' + t[0] + " " + latest + '</b><div class="sub">' + (win.length ? "均分 " + f0(avg) + " · " + win.length + " 场" : "范围内未打") + "</div></td>";
      }).join("") + "</tr>";
    }).join("");
    $("mapTable").innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  // ---------- 团队问题 ----------
  function renderTeam() {
    $("teamSub").textContent = "评语更新于 " + (NOTES.评语更新 || "—");
    var items = NOTES.团队问题 || [];
    $("teamIssues").innerHTML = items.length ? items.map(function (it) {
      return '<div class="issue"><b>' + esc(it.标题) + "</b>" + esc(it.内容) + "</div>";
    }).join("") : '<p class="muted">暂无</p>';
  }

  // ---------- 逐场明细 ----------
  function renderDetail() {
    if (!state.dtab) { $("detailTable").innerHTML = ""; return; }
    tabs("detailTabs", state.dtab, "data-dtab");
    var g = gamesOf(state.dtab).slice().reverse();
    var cols = ["表现分", "伤害", "击败", "阵亡", "补枪", "助攻", "技能", "下包", "拆包"];
    var head = '<thead><tr><th class="rowh">日期</th><th>地图</th><th>比分</th><th>时长</th>' + cols.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "<th>地图评分</th><th>荣誉</th></tr></thead>";
    var body = g.map(function (x) {
      var s = x.s, d = s.评分变化;
      return '<tr><td class="rowh">' + short(x.m.date) + "</td><td>" + esc(x.m.map) + "</td><td>" + resHtml(x.m) + "</td><td>" + esc(x.m.time) + "</td>" +
        cols.map(function (c) { return '<td class="' + (c === "表现分" ? band(s[c]) : "") + '">' + s[c] + "</td>"; }).join("") +
        "<td>" + s.地图评分 + ' <span class="sub">(' + (d > 0 ? "+" : "") + d + ")</span></td>" +
        '<td class="wrap-cell">' + (s.荣誉 ? esc(s.荣誉) : '<span class="muted">无</span>') + "</td></tr>";
    }).join("");
    $("detailTable").innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  // ---------- 总渲染 & 事件 ----------
  function renderAll() {
    renderHead(); renderRank(); renderTable(); renderTrendLegend(); renderTrend();
    renderShared(); renderPlayer(); renderMaps(); renderTeam(); renderDetail();
  }

  $("winSeg").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    state.win = +b.getAttribute("data-win"); renderAll();
  });
  $("trendLegend").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var id = b.getAttribute("data-series"); state.hidden[id] = !state.hidden[id];
    renderTrendLegend(); renderTrend();
  });
  $("sharedToggle").addEventListener("click", function () { state.sharedAll = !state.sharedAll; renderShared(); });
  $("playerTabs").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return; state.tab = b.getAttribute("data-tab"); renderPlayer();
  });
  $("detailTabs").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return; state.dtab = b.getAttribute("data-dtab"); renderDetail();
  });
  $("themeBtn").addEventListener("click", function () {
    var root = document.documentElement;
    var cur = root.getAttribute("data-theme") || (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    var next = cur === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (err) {}
  });
  document.addEventListener("pointerdown", function (e) { if (!e.target.closest("#trend")) hideTip(); });
  var rt = null, lastW = 0;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () { var w = $("trend").clientWidth; if (w !== lastW) { lastW = w; renderTrend(); } }, 150);
  });

  if (!matches.length) { showError("data.js 里还没有比赛数据。"); }
  renderAll();
})();
