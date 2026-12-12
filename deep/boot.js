window.__errs = [];
  window.addEventListener("error", function (e) {
    var msg = (e && e.message) || "未知错误";
    var file = (e && e.filename) ? e.filename.split("/").pop() : "";
    window.__errs.push(file ? file + "：" + msg + (e.lineno ? "（第 " + e.lineno + " 行附近）" : "") : msg);
    var box = document.getElementById("error");
    if (box) { box.hidden = false; box.innerHTML = "<b>页面加载出错</b><p>" + window.__errs.map(x=>x.replaceAll("&","&amp;").replaceAll("<","&lt;")).join("<br>") + "</p><p>多半是 data.js 或 notes.js 格式写错了：检查逗号、引号、括号是否成对，是否误用了中文标点。</p>"; }
  });
  try { var t = localStorage.getItem("rounds-color"); if (t) document.documentElement.setAttribute("data-theme", t); } catch (e) {}
