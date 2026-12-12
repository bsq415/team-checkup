(function () {
'use strict';
const S=window.ReportStats, $=id=>document.getElementById(id);
const {ids, cutoff, latency, isNum, num, txt, list, has, div, mean, record, player, rows, split}=S;
const source=window.TEAM_DATA, insights=window.TEAM_INSIGHTS||{};
const gameNames={bsq:'bsq0415',wzyyn:'旺仔椰椰奶',tbdh:'投币电话',sista:'Siesta',ssjss:'试试就逝世'};
const {matches:all, warnings}=S.normalize(source);
const maps=split(all,m=>m.map).map(([name])=>name);
const cutoffLabel=cutoff.slice(5).replace('-','/'), pingText=latency.join('–')+' ms';
const stale=(insights.generatedAt != null && insights.generatedAt !== source?.generatedAt)
  || (insights.matchCount != null && insights.matchCount !== all.length) || warnings.length>0;
const state={map:'all',team:'all',period:'all',id:'bsq',page:0};
let view=[], cursor=-1, active=null;
const pageSize=10;
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,d=0)=> isNum(x) ? x.toFixed(d) : '—';
const signed=(x,d=0)=> isNum(x) ? (x>0?'+':'')+fmt(x,d) : '—';
const pct=(x,d=1)=> isNum(x) ? (x*100).toFixed(d)+'%' : '—';
const interval=r=> r.ci ? r.ci.map(x=>(x*100).toFixed(0)+'%').join('–') : '—';
const score=m=>m.rounds?m.score.join(' : '):'— : —';
const date=s=>s?s.replaceAll('-','.'):'日期待核';
const stamp=m=> (m.day?m.day.slice(5).replace('-', '/'): '日期待核')+(m.time?' '+m.time.slice(0,5):'');
const mapName=m=>e(m.map||'地图待核');
const result=m=>({W:'胜',L:'负',D:'平','?':'待核'})[m.result];
const period=m=>({before:'此前',after:'高延迟',absent:'未见 bsq',unknown:'日期待核'})[m.period];
const recordText=r=>r.n ? `${r.w} 胜 · ${r.l} 负${r.d?' · '+r.d+' 平':''}`:'比分待核';
const line=m=>`${stamp(m)}　${mapName(m)}　${score(m)}　${result(m)}`;
const clauses=()=>Object.keys(state).filter(k=>['map','team','period'].includes(k)&&state[k]!=='all').length;
const svg=(p,size=18)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const icons={
  next:svg('<path d="m9 5 7 7-7 7"/>'),prev:svg('<path d="m15 5-7 7 7 7"/>'),
  arrow:svg('<path d="M4 12h16m-6-6 6 6-6 6"/>'),open:svg('<path d="M5 19 18 6M6 6h12v12"/>'),
  close:svg('<path d="m6 6 12 12M18 6 6 18"/>'),
  filter:svg('<path d="M4 8h8m4 0h4M4 16h4m4 0h8"/><circle cx="14" cy="8" r="2"/><circle cx="10" cy="16" r="2"/>'),
  sun:svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',20),
  moon:svg('<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z"/>',20),
  ping:svg('<path stroke-width="3" d="M4 19v-3m5 3v-7m5 7V8m5 11V4"/>',16),
  down:svg('<path d="m6 9 6 6 6-6"/>',15)
};
function theme(dark) {
  document.documentElement.dataset.theme=dark?'dark':'light';
  document.querySelector('meta[name="theme-color"]').content=dark?'#111412':'#f3f4ee';
  $('theme').innerHTML=dark?icons.sun:icons.moon;
  $('theme').title='切换到'+(dark?'浅':'深')+'色';
  $('theme').setAttribute('aria-label',$('theme').title);
}
let dark=true;
try { dark=localStorage.getItem('rounds-color')!=='light'; } catch {}
theme(dark);
$('theme').onclick=()=>{dark=!dark; theme(dark); try {localStorage.setItem('rounds-color',dark?'dark':'light');}catch{}};
const heading=(title,tag,extra='')=>`<div class="heading"><h2>${title}</h2><span class="section-tag">${tag}</span>${extra}</div>`;
const msg=(t)=>`<p class="note">${t}</p>`;
const metric=(label,val,sub='')=>`<div class="metric"><span>${label}</span><strong>${val}</strong>${sub?`<small>${sub}</small>`:''}</div>`;
function select(k,name,entries) {
  return `<label class="select"><span class="sr">${name}</span><select id="f-${k}" data-filter="${k}">${entries.map(([v,n])=>`<option value="${v}"${String(v)===state[k]?' selected':''}>${e(n)}</option>`).join('')}</select>${icons.down}</label>`;
}
function filters(open=false) {
  $('filters').innerHTML=`<button id="filter-toggle" class="control" aria-expanded="${open}" aria-controls="filter-list">${icons.filter} 筛选${clauses()?' ('+clauses()+')':''}</button>
    <div id="filter-list" class="filter-list${open?' opened':''}">${select('map','地图',[['all','全部地图'],...maps.map((m,i)=>[i,m||'地图待核'])])}
    ${select('team','成员出席',[['all','全部阵容'],['full','五人到齐'],['partial','未满五人'],...ids.map(id=>[id,id+' 在场'])])}
    ${select('period','bsq 延迟阶段',[['all','所有阶段'],['before','bsq · '+cutoffLabel+' 前'],['after','bsq · 高延迟'],['absent','未见 bsq'],...(all.some(m=>m.period==='unknown')?[['unknown','日期待核']]:[])])}
    <button class="reset" data-reset ${clauses()?'':'disabled'}>重置</button></div>`;
}
function range(ms) {
  const days=ms.filter(m=>m.day).map(m=>m.day);
  if(!days.length) return '日期待核';
  const first=days[0],last=days.at(-1);
  return date(first)+(first===last?'':' — '+date(last));
}
function pingChip(m) {
  return m.period==='after'?`<span class="high">${icons.ping} 高延迟期</span>`:'';
}
// Use the current selection, never a prefilled "first-kill conversion" estimate.
function fkPair(m) {
  if (!m.rounds || m.roster.length!==10 || m.roster.some(p=>!isNum(p.firstKills))) return null;
  const us=m.roster.filter(p=>p.side==='own');
  if(us.length!==5)return null;
  return [us,m.roster.filter(p=>p.side==='opp')].map(rs=>S.sum(rs.map(p=>p.firstKills)));
}
function duoSummary(m) {
  const pair=fkPair(m);
  if(!pair)return '';
  return `<p class="round-facts">首杀 <b>${pair.join(' : ')}</b>　·　${m.ps.map(p=>e(gameNames[p.id])).join('、')}<small>我方在左，首杀是整场合计。</small></p>`;
}
function openingBrief() {
  const pairs=view.map(m=>({m,pair:fkPair(m)})).filter(x=>x.pair);
  if(!pairs.length)return '';
  const by=sign=>pairs.filter(({pair:[a,b]})=>Math.sign(a-b)===sign);
  const row=(sign,label)=>{
    const group=by(sign), r=record(group.map(x=>x.m));
    if(!r.n)return '';
    return `<details class="opening-group"><summary><span>${label}</span><strong>${r.w} 胜 / ${r.n} 场</strong></summary>
      <div class="opening-list">${group.map(({m,pair})=>`<button data-match="${m.index}"><span>${stamp(m)}　${mapName(m)}</span><small>首杀 ${pair.join(':')}</small><b>${result(m)} ${score(m)}</b>${icons.next}</button>`).join('')}</div></details>`;
  };
  const losses=by(1).filter(({m})=>m.result==='L');
  const pick=losses.find(({m})=>m.full&&m.map==='莲华古城'&&m.day==='2026-12-06')||losses.find(({m})=>m.full)||losses[0];
  return `<article class="panel opening-brief" id="opening">
    <div class="track-label"><h3>首杀之后怎么接？</h3><a href="./deep/index.html#s-open">开局对比 ${icons.open}</a></div>
    <p class="note">点开看每场的比分和首杀总数。这里统计整场胜负，看不出首杀那一回合谁赢。</p>
    <div class="opening-groups">${row(1,'我方首杀更多')}${row(0,'双方一样多')}${row(-1,'对面首杀更多')}</div>
    ${pick?`<button class="example-game" data-match="${pick.m.index}"><span><b>${stamp(pick.m)}　${mapName(pick.m)}</b>　首杀 ${pick.pair.join(':')}，最后 ${pick.m.score.join(':')} 输了。</span><span>看计分板 ${icons.open}</span></button>`:''}
    <div class="act">${icons.arrow}<span>下一把先约好谁进、谁补。第一人拿到人就报位置，等队友跟上再清下一个角。</span></div>
  </article>`;
}
function hero() {
  const r=record(view), plotted=view.filter(m=>m.rounds);
  cursor=plotted.length?view.indexOf(plotted.at(-1)):view.length-1;
  const high=Math.max(1,...plotted.map(m=>Math.abs(m.diff)));
  const bars=view.map((m,i)=>{
    const side=m.result==='W'?'up':m.result==='L'?'loss':m.result==='D'?'draw':'missing';
    const label=`${line(m)}，${period(m)}`;
    return `<button class="bar ${side} ${m.period==='after'?'flag':''}" data-bar="${i}" data-match="${m.index}" style="--length:${isNum(m.diff)?Math.abs(m.diff)*45/high:0}%" aria-label="${label}，查看详情" tabindex="${cursor===i?'0':'-1'}" aria-current="${cursor===i}"><span></span></button>`;
  }).join('');
  const lead=view.filter(m=>{const pair=fkPair(m);return pair&&pair[0]>pair[1];});
  const behind=view.filter(m=>{const pair=fkPair(m);return pair&&pair[0]<pair[1];});
  const cue=lead.length&&behind.length?
    `<a href="#opening" class="opening-cue">整场首杀更多时 ${record(lead).w}/${lead.length} 胜，较少时 ${record(behind).w}/${behind.length} 胜 ↘</a>`:
    `${r.rounds.toLocaleString("zh-CN")} 回合　·　赢下 ${r.won.toLocaleString("zh-CN")} 回合`;
  const pctVal=r.n?fmt(r.win*100,1):'—';
  $('summary').innerHTML=`<div class="hero">
    <div class="hero-left">
      <div class="hero-label">${range(view)}</div>
      <div class="big-number">${pctVal}<span>${r.n?'%':''}</span></div>
      <div class="line-record"><b>比赛胜率</b><span>${recordText(r)}</span></div>
      <div class="hero-interval">${r.n?cue:'暂时无法计算胜率'}${view.length!==r.n?` · ${view.length-r.n} 场比分待核`:''}</div>
    </div>
    <div class="chart">
      <div class="chart-heading"><b>每场净胜回合</b><span><i class="key-win"></i>胜 <i class="key-loss"></i>负${r.d?'<i class="key-draw"></i>平':''}</span></div>
      <div class="chart-mid">
        <div class="ticks"><span>+${high}</span><span>0</span><span>−${high}</span></div>
        <div class="bars" role="group" aria-label="逐场净胜回合，按日期从早到晚；左右键移动，回车看详情">${bars}</div>
      </div>
      <div class="axis-note"><span>按日期 · 同日不分先后</span>${r.hi?'<span><i></i>bsq 高延迟期</span>':''}</div>
      <div class="peek"><button data-step="-1" class="icon" aria-label="上一场">${icons.prev}</button><button id="peek" aria-live="off"></button><button class="icon" data-step="1" aria-label="下一场">${icons.next}</button></div>
    </div>
    <div class="hero-foot">
      ${metric('记录场次',view.length,clauses()?'共 '+all.length+' 场':'全部对局')}
      ${metric('回合胜率',pct(r.roundRate),r.rounds?`${r.won} / ${r.rounds} 回合`:'比分待核')}
      ${metric('五人到齐',r.full+' 场',pct(div(r.full,view.length))+' 的对局')}
      ${metric('bsq 高延迟期',r.hi+' 场','自述 '+pingText)}
    </div>
  </div>
  ${openingBrief()}`;
  peek(cursor);
}
function peek(i,focus=false) {
  if(!view[i]) return;
  const old=document.querySelector('[data-bar="'+cursor+'"]');
  if(old) {old.setAttribute('aria-current','false');old.tabIndex=-1;}
  cursor=i;
  const btn=document.querySelector('[data-bar="'+i+'"]');
  if(btn) {btn.setAttribute('aria-current','true');btn.tabIndex=0;if(focus)btn.focus({preventScroll:true});}
  const m=view[i];
  $('peek').dataset.match=m.index;
  $('peek').innerHTML=`<span>${stamp(m)}</span> <b>${mapName(m)}</b> <strong>${score(m)}</strong>${m.period==='after'?icons.ping:''}${icons.open}`;
  $('peek').setAttribute('aria-label','查看 '+$('peek').textContent+' 详情，'+period(m));
  document.querySelector('[data-step="-1"]').disabled=!i;
  document.querySelector('[data-step="1"]').disabled=i===view.length-1;
}
function itemText(v) {
  if (typeof v==='string'||isNum(v)) return e(v);
  if (v&&typeof v==='object') return [v.label,v.value,v.text].filter(x=>x!==undefined&&x!==null).map(e).join(' ');
  return '';
}
const many=x=>Array.isArray(x)?x:x==null?[]:[x];
function tip(item) {
  if(typeof item==='string')return `<div class="advice"><p>${e(item)}</p></div>`;
  if(!item || typeof item!=='object')return '';
  const proof=many(item.evidence).map(itemText).filter(Boolean).join(' · ');
  return `<article class="advice">${item.title?`<h4>${e(item.title)}</h4>`:''}
    ${proof?`<p>${proof}</p>`:''}
    ${item.action?`<div class="act">${icons.arrow}<span>${many(item.action).map(itemText).join('；')}</span></div>`:''}
    ${item.detail?`<details><summary>看出场和分项</summary><small>${e(item.detail)} ${e(item.caveat)}</small></details>`:''}
    ${['s-open','s-maps','s-drivers'].includes(item.path)?`<a class="follow" href="./deep/index.html#${item.path}">${e(item.label)} ${icons.open}</a>`:''}</article>`;
}
const canShow=()=>!clauses()&&!stale;
function cards(tips) {
  if(!canShow()||!tips)return '';
  const html=many(tips).map(tip).join('');
  return html?`<div class="tips">${html}</div>`:'';
}
function comparison(label,group) {
  const r=record(group);
  return `<div class="split-row"><span>${label}<small>${r.n} 场</small></span>
    <div class="rate-track">${r.n?`<i style="left:0;width:${r.win*100}%"></i><b style="left:${r.win*100}%"></b>`:''}</div>
    <span><b>${pct(r.win)}</b><small>${r.w} 胜</small></span></div>`;
}
function matchups() {
  const by=S.adjacent(all,view);
  return `<article class="panel"><h3>五人到齐，真的更难赢？</h3><div class="track-label">比赛胜率 · 看固定五人有没有一起上场</div>
    ${comparison('五人到齐',view.filter(m=>m.full))}${comparison('未满五人',view.filter(m=>!m.full))}
    ${msg('队里谁上场、碰到哪张图和哪些对手都在变。先试着固定进点分工，别急着换人。')}
    ${by.other.length?`<h4>同日记录顺序</h4>${comparison('当日首场',by.first)}${comparison('当日后续',by.other)}${comparison('前场获胜',by.win)}${comparison('前场落败',by.loss)}
    ${msg('仅限能确认当日顺序且有多场的比赛。相邻记录不等于连续排队，也无法判断情绪。')}`:
    `<div class="question"><b>连打会下滑？输了会上头？</b>${msg('同日比赛缺少可靠的开局顺序。比赛时长不是开局时间，截图时间也不能代替。先不下结论。')}</div>`}
  </article>`;
}
function mapPanel() {
  const buckets=split(view,m=>m.map);
  return `<article class="panel"><h3>哪张图值得多练？</h3>
    <div class="track-label"><span>胜 / 负 / 平</span><span>回合胜率</span></div>
    <div class="map-rows">${buckets.map(([name,ms])=>{
      const r=record(ms);
      return `<button class="map-line" data-map="${maps.indexOf(name)}" aria-label="${state.map==='all'?'筛选 '+e(name):'取消地图筛选'}">
        <span><b>${e(name||'地图待核')}</b><small>${r.w} / ${r.l} / ${r.d}</small></span>
        <span class="map-track"><i style="width:${pct(r.roundRate||0)}"></i></span>
        <span class="map-number">${pct(r.roundRate)}<small>${r.won} / ${r.rounds}</small></span>${state.map==='all'?icons.next:icons.close}</button>`;
    }).join('')}</div>
    ${msg('点地图只看这张图的比赛。条越长，赢下的回合越多，刻线是 50%。')}</article>`;
}
function delay() {
  const [a,b]=S.contrast(view);
  const row=(label,fn)=>`<tr><th scope="row">${label}</th><td>${fn(a)}</td><td>${fn(b)}</td></tr>`;
  const text= (a.agent.defined.length&&b.agent.defined.length) ?
    `bsq 自述 12 月起延迟约 ${pingText}。他的场均表现分从 <b>${fmt(a.agent.acs,1)}</b> 变为 <b>${fmt(b.agent.acs,1)}</b>。`
    :'当前筛选没有覆盖两个阶段，无法比较 bsq 的前后表现。';
  return `<article class="panel latency" id="latency"><div><div class="eyebrow">${icons.ping} 玩家自述 · ${pingText}</div><h3>延迟变了，表现呢？</h3><p>${text}</p>
    ${msg('英雄、队友和对手也在变，分差不能全算在延迟上。下次让低延迟队友先探，bsq 留在第二身位给侦察，打五场再看。')}</div>
    <div class="scroller"><table><thead><tr><th>bsq 在场</th><th>${cutoffLabel} 前</th><th>${cutoffLabel} 起</th></tr></thead>
    <tbody>${row('比赛胜率',g=>pct(g.rec.win)+'<small>'+g.rec.n+' 场</small>')}
    ${row('全队回合胜率',g=>pct(g.rec.roundRate)+'<small>'+g.rec.rounds+' 回合</small>')}
    ${row('个人表现分',g=>fmt(g.agent.acs,1)+'<small>'+g.agent.defined.length+' 场</small>')}
    ${row('与队友均分差',g=>signed(g.vsAny,1)+'<small>'+g.any+' 场</small>')}
    ${row('仅五人齐时',g=>signed(g.diff,1)+'<small>'+g.n+' 场</small>')}</tbody></table></div>
  </article>`;
}
function boardPanel() {
  const rates=S.teamRates(view);
  if(!rates.some(r=>r.n))return '';
  const fk=rates[0], labels={firstKills:'首杀',trades:'补枪',a:'助攻',plants:'下包',defuses:'拆包'};
  const list=rates.map(r=>{
    const scale=Math.max(r.own||0,r.opp||0);
    return `<div class="duo-line"><span>${fmt(r.own,1)}</span>
      <div class="track-own"><i style="width:${pct(div(r.own,scale)||0)}"></i></div>
      <span>${labels[r.key]}<small>${r.n} 场</small></span>
      <div class="track-opp"><i style="width:${pct(div(r.opp,scale)||0)}"></i></div>
      <span>${fmt(r.opp,1)}</span></div>`;
  }).join('');
  return `<article class="panel face-off"><div><h3>每打 100 回合，两边各做了多少次</h3>
    <div class="track-label versus"><span>我方 · 含路人</span><span>对手</span></div>${list}
    ${msg('每项只纳入双方十人该项记录完整且有比分的对局。各行独立缩放，只比较同一行。')}</div>
    <div class="box-out"><h3>先拿人，这回合就赢了？</h3>
      <p>我方拿过 ${fk.den} 次首杀。计分板没有把首杀和回合输赢一一对应，算不出拿人后到底赢了几回合。</p>
      <p>下次记下首杀后 5 秒内有没有被换掉，再对照最后的回合结果。</p>
      ${fk.den?`<details><summary>怎么算 · 首杀后可能赢了多少回合</summary>
        <div class="bound">${pct(fk.lo/fk.den,1)}<span> 至 </span>${pct(fk.hi/fk.den,1)}</div>
        <p>${fk.bounded} 场双方首杀总数等于回合数。假设每回合恰好出现一次首杀，我方首杀的 ${fk.den} 个回合里，至少赢了 ${fk.lo} 个，至多 ${fk.hi} 个。这是可能的范围，不是实测胜率。</p>
        <p>每场的上限取首杀数和赢下回合数中较小的那个。下限用首杀数减去丢掉的回合数，最低取零。各场上下限分别相加，再除以我方首杀总数。</p></details>`:''}
    </div></article>`;
}
function roles(a) {
  const items=S.byRole(a);
  if(!items.length)return '';
  const names={acs:'表现分',firstKills:'首杀',trades:'补枪',a:'助攻'};
  return `<details><summary>同场同定位对照</summary>
    <div class="scroller" tabindex="0" role="region" aria-label="按英雄定位与同局对手对照">
      <table><thead><tr><th>定位</th><th>指标</th><th>本人</th><th>对方均值</th><th>差值</th><th>场次</th></tr></thead>
      <tbody>${items.map(g=>Object.entries(g.metrics).map(([k,x])=>`<tr><th scope="row">${e(g.role)}</th><td>${names[k]}</td><td>${fmt(x.own,1)}</td><td>${fmt(x.opp,1)}</td><td>${signed(x.diff,1)}</td><td>${x.n}</td></tr>`).join('')).join('')}</tbody></table>
    </div>
    ${msg('只看对手五人定位已知且有相同定位的场次。对方同定位多人先在场内取均值；表现分按场均，其余按每百回合。缺值逐项排除。英雄定位不等于实际打法，这组差值不衡量个人实力或胜负责任。')}</details>`;
}
function timeline(m) {
  const t=m.timeline;
  if(!t||!m.rounds||!Array.isArray(t.rounds)||t.rounds.length!==m.rounds||t.rounds.some(x=>typeof x?.win!=='boolean')||t.rounds.filter(x=>x.win).length!==m.score[0])return '';
  const end={defuse:'拆除',detonation:'引爆',elimination:'歼灭'};
  const halves=isNum(t.switchAfter)&&t.switchAfter>0&&t.switchAfter<t.rounds.length?[t.rounds.slice(0,t.switchAfter),t.rounds.slice(t.switchAfter)]:[t.rounds];
  return `<details class="match-rounds"><summary>回合时间线</summary>${halves.map((group,i)=>{
    const w=group.filter(x=>x.win).length;
    return `<div class="track-label"><b>${halves.length>1?(i?'换边后':'换边前'):'全场'}　${w} : ${group.length-w}</b></div>
    <div class="rounds">${group.map(x=>`<span class="${x.win?'positive':'negative'}" title="第 ${e(x.round)} 回合">${e(x.round)} ${x.win?'胜':'负'}<small>${end[x.endIcon]||'未核'}</small></span>`).join('')}</div>`;
  }).join('')}${msg('对照截图记录回合结果。未核实的攻守方不做推断。')}</details>`;
}
function honor(v) {
  if(typeof v==='string')return txt(v);
  if(!v?.name)return '';
  return txt(v.name)+(isNum(v.value)?' '+v.value+txt(v.unit):'');
}

function review() {
  const note=stale?msg('比赛记录有变，暂时只显示能核实的战绩。'):
    clauses()&&has(insights)?`<p class="note">只看了部分比赛。<button class="link" data-reset>看全部比赛和配合建议</button></p>`:'';
  $('review').innerHTML=heading('下一把怎么配合','TEAM PLAY')+note+cards(insights.team)+
    `<div class="double">${mapPanel()}${matchups()}</div>`+boardPanel()+delay();
}
function arrows(v) {
  if(![-2,-1,0,1,2].includes(num(v)))return '';
  const n=num(v),label=n===0?'持平':(n>0?'正向':'负向')+Math.abs(n)+' 档';
  return `<span title="${label}" aria-label="${label}" class="arrows ${n>0?'positive':n<0?'negative':''}">${n===0?'→':(n>0?'↑':'↓').repeat(Math.abs(n))}</span>`;
}
const metricNames={
  adjustedKills:'击败',adjustedDeaths:'阵亡',adr:'伤害',damage:'伤害',damagePerRound:'伤害',dmg:'伤害',kills:'击败',k:'击败',killsPerRound:'击败',kpr:'击败',
  deaths:'阵亡',d:'阵亡',deathsPerRound:'阵亡',dpr:'阵亡',trades:'补枪',trade:'补枪',tradesPerRound:'补枪',
  assists:'助攻',a:'助攻',assistsPerRound:'助攻',skills:'技能',abilities:'技能',ability:'技能',skill:'技能',
  uses:'技能',plants:'下包',plant:'下包',defuses:'拆包',defuse:'拆包',
  mapRating:'地图评分',mapScore:'地图评分',ratingDelta:'评分变化',mapDelta:'评分变化',
  firstKills:'首杀',firstDeaths:'首死',fk:'首杀',fd:'首死',wins:'胜',losses:'负',kda:'K/D/A',headshots:'爆头',hits:'命中',
  acs:'表现分',score:'分数',delta:'变化',hs:'爆头',head:'头部',body:'身体',legs:'腿部',damageDealt:'造成伤害',damageTaken:'承受伤害'
};
const metricOrder=['伤害','击败','阵亡','补枪','助攻','技能','下包','拆包'];
const fieldName=k=>Object.prototype.hasOwnProperty.call(metricNames,k)?metricNames[k]:k;
function metricEntries(p) {
  if(!has(p.metrics))return [];
  return Object.entries(p.metrics).flatMap(([k,v],i)=>{
    const name=Array.isArray(p.metrics)?metricOrder[i]:fieldName(k);
    const value=num(v?.value??v);
    const arrow=v?.arrow??(Array.isArray(p.arrows)?p.arrows[metricOrder.indexOf(name)]:p.arrows?.[k]);
    return name&&(isNum(value)||isNum(num(arrow))) ? [{name,value,arrow:num(arrow)}] : [];
  });
}
function technical(agent) {
  const allMetrics=agent.entries.flatMap(({p})=>metricEntries(p)).filter(f=>metricOrder.includes(f.name));
  if(!allMetrics.length)return '';
  const measures=split(allMetrics,f=>f.name).sort((x,y)=>metricOrder.indexOf(x[0])-metricOrder.indexOf(y[0]));
  return `<details><summary>表现页 · 场均与贡献箭头</summary>
    <div class="scroller"><table><thead><tr><th>分项</th><th>均值</th><th>有效场次</th><th>正向</th><th>持平</th><th>负向</th></tr></thead><tbody>
    ${measures.map(([name,fields])=>{
      const vals=fields.map(f=>f.value).filter(isNum), ar=fields.map(f=>f.arrow).filter(isNum);
      return `<tr><th scope="row">${e(name)}</th><td>${fmt(mean(vals),2)}</td><td>${vals.length}</td>
        <td>${ar.length?ar.filter(x=>x>0).length:'—'}</td><td>${ar.length?ar.filter(x=>!x).length:'—'}</td><td>${ar.length?ar.filter(x=>x<0).length:'—'}</td></tr>`;
    }).join('')}</tbody></table></div>
    ${msg('对各场表现页的每回合数值等权平均。箭头按方向数场次，不加倍，缺失不算持平。阵亡的方向沿用游戏评价。')}</details>`;
}
function teamTable() {
  const cols=[['acs','表现分'],['kd','K/D'],['firstKills','首杀'],['trades','补枪'],['a','助攻'],['plants','下包'],['defuses','拆包']];
  const players=ids.map(id=>player(view,id));
  function cell(a,key) {
    if(key==='acs')return [fmt(a.acs,1),a.defined.length];
    if(key==='kd')return [fmt(a.kd,2),a.kdCount];
    return [fmt(a.rates[key].rate,1),a.rates[key].n];
  }
  return `<article class="panel"><h3>同队对照</h3><p class="note">出场不同，不按表现分排名。首杀至拆包均按每百回合换算。</p>
    <div class="scroller" tabindex="0" role="region" aria-label="队员数据，可横向滚动">
      <table class="squad-table"><thead><tr><th>队员</th><th>出场</th><th>胜率</th>${cols.map(([,name])=>'<th>'+name+'</th>').join('')}</tr></thead>
      <tbody>${players.map(a=>`<tr class="${a.id===state.id?'chosen':''}"><th scope="row"><button data-player="${a.id}" class="link">${gameNames[a.id]} ${icons.open}</button></th>
        <td>${a.count}</td><td>${pct(a.rec.win)}${a.rec.n!==a.count?`<small>${a.rec.n} 场</small>`:''}</td>
        ${cols.map(([k])=>{const [v,n]=cell(a,k);return `<td>${v}${n!==a.count?`<small>${n} 场</small>`:''}</td>`;}).join('')}</tr>`).join('')}</tbody></table></div>
      ${msg('表现分为场均，K/D 为总击杀除以总阵亡。场次不同会单独标出。横线表示这项暂时算不出。')}
    </article>`;
}
function playerGraphic(a) {
  const pts=a.defined;
  if(!pts.length)return msg('暂无已核对的表现分。');
  const max=Math.max(1,...pts.map(x=>x.p.acs));
  return `<div class="player-graph" role="group" aria-label="逐场表现分，点柱形查看详情">
    <div class="track-label"><span>场内表现分 · ${pts.length} 场</span><span>最高 ${Math.max(...pts.map(x=>x.p.acs))}</span></div>
    <div class="strips">${pts.map(({m,p})=>`<button data-match="${m.index}" data-focus="${a.id}" style="--h:${p.acs/max*100}%" class="${m.period==='after'?'ping':''}" aria-label="${line(m)}，${a.id} 表现分 ${p.acs}" title="${stamp(m)} ${mapName(m)} · ${p.acs} 分"><i></i></button>`).join('')}</div>
    <div class="track-label"><span>${stamp(pts[0].m)}</span><span>${pts.some(x=>x.m.period==='after')?'斜纹为 bsq 高延迟场':''}</span><span>${stamp(pts.at(-1).m)}</span></div>
    </div>`;
}
function personalDetail() {
  const a=player(view,state.id), agents=split(a.entries,x=>x.p.agent);
  const ping=a.rec.hi?`其中 ${a.rec.hi} 场 bsq 处于高延迟阶段。${a.id==='bsq'?'跨阶段表现不宜直接归因于状态。':''}`:'';
  const summary=`<div class="player-picker" role="group" aria-label="选择队员">${ids.map(id=>`<button data-player="${id}" aria-pressed="${state.id===id}">${id}</button>`).join('')}</div>`;
  if(!a.count)return summary+`<div class="panel">${msg(gameNames[state.id]+' 在所选对局中没有出场记录。')}</div>`;
  const bullets=agents.map(([name,es])=>`<li><span>${e(name||'英雄待核')}</span><b>${es.length} 场</b></li>`);
  return summary+`<article class="panel profile">
    <div class="player-title"><h3>${e(gameNames[a.id])}<small>${a.id}</small></h3><span>出场 ${a.count} 场　/　${recordText(a.rec)}</span></div>
    <div class="player-core"><div>
      <div class="metric-row">${metric('场均表现分',fmt(a.acs,1),a.defined.length+' 场')}${metric('K/D',fmt(a.kd,2),a.kdCount+' 场')}${metric('首杀 / 百回合',fmt(a.rates.firstKills.rate,1),a.rates.firstKills.rounds+' 回合')}${metric('补枪 / 百回合',fmt(a.rates.trades.rate,1),a.rates.trades.rounds+' 回合')}</div>
      <ul class="agent-list">${bullets.slice(0,5).join('')}</ul>${bullets.length>5?`<details><summary>其余英雄</summary><ul class="agent-list">${bullets.slice(5).join('')}</ul></details>`:''}
    </div>${playerGraphic(a)}</div>
    ${ping?`<p class="mini-ping">${icons.ping} ${ping}</p>`:''}
    <a class="more-player" href="./deep/index.html?player=${a.id}#s-player">${gameNames[a.id]} 怎么打 · 对位与训练 ${icons.open}</a>
    ${cards(insights.players?.[state.id])}${roles(a)}${technical(a)}
    </article>`;
}
function squad() {
  $('squad').innerHTML=heading('队员档案','PLAYER FILES')+personalDetail()+teamTable();
}
function page() {
  const shown=[...view].reverse().slice(state.page*pageSize,(state.page+1)*pageSize);
  const pages=Math.ceil(view.length/pageSize);
  $('matches').innerHTML=heading('逐场记录','MATCH LOG',`<span class="section-count">${view.length} 场</span>`)+
    `<div class="panel log">${shown.map(m=>`<button class="match-row ${m.result}" data-match="${m.index}">
      <span class="outcome">${result(m)}</span>
      <span class="match-label"><b>${mapName(m)}</b><small>${stamp(m)}${m.duration?'　'+m.duration:''}</small></span>
      <span class="roster-mini">${m.ps.length?ids.filter(id=>m.ps.some(p=>p.id===id)).map(id=>`<span>${id}</span>`).join(''):'成员待核'}</span>
      <span class="network">${pingChip(m)}</span><strong>${score(m)}</strong>${icons.next}</button>`).join('')}
    ${pages>1?`<div class="pages"><button class="control" data-page="-1" ${state.page===0?'disabled':''}>${icons.prev} 上一页</button>
      <span>${state.page+1} / ${pages}</span><button class="control" data-page="1" ${state.page===pages-1?'disabled':''}>下一页 ${icons.next}</button></div>`:''}
    </div>${msg('按比赛日期由近到远，同日展示顺序不代表实际先后。比分左侧为我方，时长以分:秒显示。')}`;
}
function discrepancies(p) {
  const notices=[];
  if(isNum(p.acs)&&isNum(p.performanceScore)&&p.performanceScore!==p.acs)notices.push('表现分：计分板 '+p.acs+'，表现页 '+p.performanceScore);
  if(list(p.duels).length===5) {
    for(const [key,label] of [['k','击杀'],['d','阵亡'],['a','助攻']]) {
      if(!isNum(p[key])||!p.duels.every(x=>isNum(x?.[key])))continue;
      const total=S.sum(p.duels.map(x=>x[key]));
      if(total!==p[key])notices.push(label+'：计分板 '+p[key]+'，对位合计 '+total);
    }
  }
  return notices;
}
function exceptions(entries) {
  const cases=entries.map(({m,p})=>({m,p,notes:discrepancies(p)})).filter(x=>x.notes.length);
  if(!cases.length)return '';
  return `<details><summary>跨页读数不同 · ${cases.length} 人次</summary>
    ${msg('以下读数分别来自同场不同页面。计分板用于汇总，表现和对位保留各自数值，不把差异强行改成一致。点开可看详情。')}
    <div class="cases">${cases.map(({m,p,notes})=>`<button data-match="${m.index}" data-focus="${p.id}"><b>${stamp(m)}　${mapName(m)}　${p.id}</b><span>${e(notes.join('；'))}</span>${icons.open}</button>`).join('')}</div></details>`;
}
function about() {
  const entries=rows(view), perf=entries.filter(({p})=>metricEntries(p).some(x=>isNum(x.value))).length;
  const duels=entries.filter(({p})=>has(p.duels)).length;
  const boards=view.filter(m=>m.roster.length===10).length;
  const cover=[metric('十人计分板',boards+' 场','每场 10 行'),metric('队员出场',entries.length+' 人次','仅含小队成员'),
    metric('有表现分项',perf+' 人次','至少一项有值'),metric('有对位记录',duels+' 人次','仅统计有记录的页面')].join('');
  return heading('数据说明','FIELD NOTES')+`<article class="panel">
    <div class="metric-row">${cover}</div>
    <details><summary>这些数字怎么算？</summary><div class="explain">
      <p><b>胜率。</b>胜场数除以比分已核对的总场数，平局保留在分母。回合胜率按赢下的回合数除以双方总回合数，不对逐场百分比取平均。净胜回合是我方比分减去对方比分。</p>
      <p><b>胜率参考范围。</b>当前筛选 ${interval(record(view))}；五人齐 ${interval(record(view.filter(m=>m.full)))}；其余 ${interval(record(view.filter(m=>!m.full)))}。按二项 Wilson 95% 参考区间计算。多场可能来自同一天或同一套阵容，并非完全独立；区间可能偏窄，不能用来严格断言差异显著。</p>
      <p><b>样本。</b>按比赛页日期归档，不用截图时间。五人到齐须全部固定成员在场；其余表示未识别到全员，不推断具体开黑人数。个人图中的斜纹或信号图标指示延迟阶段，非网络实测。</p>
      <p><b>个人表现。</b>表现分沿用计分板，不改造成自定义实力分。每百回合指标只纳入该项与比分都已知的比赛，分母是这些比赛的回合总数。补枪次数不是补枪成功率，首杀也不等于整回合获胜。</p>
      <p><b>延迟对照。</b>只看 bsq 上场的比赛。每场用他的分数减去同场其他小队成员均分，再对这些分差取平均。最后一行只看五人齐的比赛。</p><p><b>计分板看不到的事。</b>下包、拆包只有次数，没有对应机会数。要判断守包、回防、攻防半场和经济决策，还需要时间线或录像；仅凭助攻、技能次数无法判断道具质量。</p>
      ${canShow()?many(insights.methods).map(x=>`<p>${typeof x==='string'?e(x):`<b>${e(x?.title)}</b> ${e(x?.text)}`}</p>`).join(''):''}
    </div></details>
    ${exceptions(entries)}
    ${!stale&&list(insights.missing).length?`<details><summary>下次还要补哪些证据？</summary><ul class="guides">${insights.missing.map(s=>`<li>${itemText(s)}</li>`).join('')}</ul></details>`:''}
    ${warnings.length?msg('数据校验发现 '+warnings.length+' 项记录格式或重复问题，异常记录已跳过。'):''}
    ${msg('本站仅展示队员游戏名、简称和匿名计分板，不含原始截图。')}<details><summary>比赛记录编号</summary>${source?.version||source?.dataVersion||source?.generatedAt?'<div class="version">数据版本　'+e(source.version||source.dataVersion||source.generatedAt)+'</div>':''}</details></article>`;
}
function anon(p) {return p.id||((p.side==='opp'?'对手':'路人')+' '+(p.row+1));}
function scoreboard(m) {
  const data=m.roster.length?m.roster:m.ps;
  if(!data.length)return msg('尚未录入计分板。');
  const header=['队员','英雄','表现分','击杀','阵亡','助攻','补枪','首杀','下包','拆包'];
  return `<div class="scroller" tabindex="0" role="region" aria-label="比赛计分板，可横向滚动"><table class="score-table"><thead>
    <tr>${header.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>
    ${data.map(p=>`<tr class="${p.side==='opp'?'other':p.id?'team':''}"><th scope="row">${e(anon(p))}</th><td>${e(p.agent||'—')}${p.role?'<small>'+e(p.role)+'</small>':''}</td>
      ${['acs','k','d','a','trades','firstKills','plants','defuses'].map(k=>'<td>'+fmt(p[k])+'</td>').join('')}</tr>`).join('')}
    </tbody></table></div>${msg(m.roster.length?'匿名编号为计分板原行号。左右滑动查看全部统计。':'本场仅展示已确认的小队选手。')}`;
}
function duelList(m,p) {
  const duels=list(p.duels);
  if(!duels.length)return '';
  const getRow=d=>m.roster.find(x=>x.row===num(d?.opponentRow??d?.rosterIndex)&&x.side==='opp');
  const keys=Array.from(new Set(duels.flatMap(d=>Object.keys(d||{})))).filter(k=>['k','d','a','firstKills','firstDeaths','damage','damageDealt','damageTaken','kills','deaths','assists'].includes(k)&&/^[a-zA-Z0-9_\u4e00-\u9fa5]{1,24}$/.test(k)&&duels.some(d=>isNum(num(d?.[k]))));
  if(!keys.length)return '';
  return `<h4>针锋相对</h4><div class="scroller" tabindex="0" role="region" aria-label="对位记录，可横向滑动"><table>
    <thead><tr><th>对位</th>${keys.map(k=>'<th>'+e(fieldName(k))+'</th>').join('')}</tr></thead><tbody>${duels.map(d=>{
      const r=getRow(d);
      return `<tr><th scope="row">${r?e(anon(r))+' · '+e(r.agent||'—'):'对位待核'} ${d?.star||d?.starColor?'<span class="'+(d.starColor==='gold'?'star-gold':'')+'" title="截图星标">★</span>':''}</th>${keys.map(k=>'<td>'+e(num(d?.[k])??'—')+'</td>').join('')}</tr>`;
    }).join('')}</tbody></table></div>`;
}
function playerPage(m,p) {
  const details=metricEntries(p);
  const conflicts=discrepancies(p);
  const special=[['表现分',p.performanceScore],['地图评分',p.mapRating],['评分变化',p.ratingDelta]].filter(([k,v])=>isNum(num(v))&&!details.some(x=>x.name===k));
  const duel=duelList(m,p);
  const honors=many(p.honors??p.metrics?.honors??p.metrics?.荣誉).map(honor).filter(Boolean).join(' · ');
  if(!details.length&&!special.length&&!duel&&!honors)return '';
  return `<details id="pm-${p.id}"><summary>${gameNames[p.id]}　${e(p.agent||'')} ${e(p.role)} <small>${details.length||special.length?'表现':''}${duel?'　对位':''}</small></summary>
    ${conflicts.length?'<p class="difference">'+e(conflicts.join('；'))+'。汇总采用计分板。</p>':''}
    <div class="details-fields">${details.map(x=>metric(e(x.name),e(x.value??'—')+arrows(x.arrow))).join('')}
      ${special.map(([k,v])=>metric(k,k==='评分变化'?e(p.mapDeltaLabel||signed(v)):e(v)+(k==='地图评分'&&p.mapRank?' · '+e(p.mapRank):''))).join('')}</div>
    ${honors?msg('荣誉：'+e(honors)+(p.hiddenHonors?'；另有 '+p.hiddenHonors+' 项截图未展开。':'')):''}${duel}</details>`;
}
function showMatch(index,focus) {
  const m=view.find(x=>x.index===index);
  if(!m)return;
  const dlg=$('detail');
  active=m;
  const sub=m.ps.map(p=>playerPage(m,p)).join('');
  dlg.innerHTML=`<div class="dialog-top"><span>比赛详情　/　${date(m.day)} ${m.time}</span>
      <button id="close-dialog" class="icon" aria-label="关闭详情" autofocus>${icons.close}</button></div>
    <div class="dialog-body">
      <div class="match-title"><h2 id="detail-title">${mapName(m)} <span>${score(m)}</span></h2><span class="outcome ${m.result}">${result(m)}</span></div>
      <div class="match-meta">${m.duration?'时长 '+m.duration+'　':''}${m.rounds?m.rounds+' 回合　':''}${m.ps.length} 名小队成员在场 ${pingChip(m)}</div>
      ${duoSummary(m)}${timeline(m)}${scoreboard(m)}${sub?`<h3>队员详情</h3>${sub}`:''}
      ${m.period==='after'?`<p class="mini-ping">${icons.ping} 本场 bsq 处于 ${pingText} 高延迟阶段，数据已照常计入。</p>`:''}
    </div>`;
  if(!dlg.open)dlg.showModal();
  document.documentElement.classList.add('modal');
  dlg.scrollTop=0;
  if(ids.includes(focus)&&$('pm-'+focus)){
    const target=$('pm-'+focus);target.open=true;
    dlg.scrollTop=Math.max(0,target.offsetTop-dlg.querySelector('.dialog-top').offsetHeight-8);
  }
}
$('detail').addEventListener('close',()=>{document.documentElement.classList.remove('modal');active=null;});
$('detail').addEventListener('click',ev=>{
  const b=$('detail').getBoundingClientRect();
  if (ev.target.closest('#close-dialog')||ev.clientX<b.left||ev.clientX>b.right||ev.clientY<b.top||ev.clientY>b.bottom)$('detail').close();
});
function render() {
  view=all.filter(m=>(state.map==='all'||m.map===maps[Number(state.map)])
    &&(state.team==='all'||(state.team==='full'?m.full:state.team==='partial'?!m.full:m.ps.some(p=>p.id===state.team)))
    &&(state.period==='all'||state.period===m.period));
  state.page=0;
  $('status').textContent='已选 '+view.length+' 场，共 '+all.length+' 场。';
  // 没有对局时只保留总览和筛选。移除 href，鼠标、回车和新标签都不会落到空节。
  document.querySelectorAll('.mast nav a').forEach(a=>{
    if(a.hash==='#overview')return;
    if(!view.length){
      if(a.hasAttribute('href'))a.dataset.resume=a.getAttribute('href');
      a.removeAttribute('href');
      a.setAttribute('role','link');
      a.setAttribute('aria-disabled','true');
      a.title=all.length?'清除筛选后可查看':'暂无比赛数据';
    }else if(a.dataset.resume){
      a.setAttribute('href',a.dataset.resume);
      delete a.dataset.resume;
      ['role','aria-disabled','title'].forEach(k=>a.removeAttribute(k));
    }
  });
  if(!view.length) {
    $('summary').innerHTML=all.length?`<div class="panel empty"><h2>没有符合条件的对局</h2><p>换个地图、阵容或延迟阶段试试。</p><button class="control" data-reset>清除筛选</button></div>`:
      '<div class="panel empty"><h2>等待比赛数据</h2><p>没有可读取的比赛。请检查本地数据文件是否完整。</p></div>';
    ['review','squad','matches','about'].forEach(id=>$(id).replaceChildren());
    nav();
    return;
  }
  hero();review();squad();page();$('about').innerHTML=about();
}
function refilter(focus='') {
  const expanded=$('filter-list')?.classList.contains('opened');
  filters(expanded);render();
  if(focus) $('f-'+focus)?.focus({preventScroll:true});
}
document.addEventListener('change',ev=>{
  const key=ev.target.dataset.filter;
  if(['map','team','period'].includes(key)){state[key]=ev.target.value;refilter(key);}
});
document.addEventListener('click',ev=>{
  const b=ev.target.closest('button');
  if(!b||b.disabled)return;
  const d=b.dataset;
  if(b.id==='filter-toggle'){
    b.setAttribute('aria-expanded',String($('filter-list').classList.toggle('opened')));
  }else if(d.reset!==undefined){
    state.map=state.team=state.period='all'; refilter();
    $('overview').scrollIntoView({block:'start'});
    ($('f-map')?.offsetWidth?$('f-map'):$('filter-toggle'))?.focus({preventScroll:true});
  }else if(d.step){peek(cursor+Number(d.step));}
  else if(d.match!==undefined)showMatch(Number(d.match),d.focus);
  else if(d.map!==undefined) {
    state.map=d.map===state.map?'all':d.map;
    refilter();$('overview').scrollIntoView({block:'start'});
  }else if(ids.includes(d.player)){
    const fromTable=!!b.closest('table');
    state.id=d.player; squad();
    if(fromTable)$('squad').scrollIntoView({block:'start'});
    document.querySelector('.player-picker [aria-pressed="true"]')?.focus({preventScroll:true});
  } else if(d.page){
    state.page=Math.max(0,Math.min(Math.ceil(view.length/pageSize)-1,state.page+Number(d.page)));
    page();$('matches').scrollIntoView({block:'start'});
    document.querySelector('.match-row')?.focus({preventScroll:true});
  }
});
document.addEventListener('pointerover',ev=>{
  const b=ev.target.closest('[data-bar]');
  if(b&&ev.pointerType!=='touch'&&!active&&cursor!==Number(b.dataset.bar))peek(Number(b.dataset.bar));
});
document.addEventListener('keydown',ev=>{
  if(!ev.target.closest('[data-bar]'))return;
  const i=({ArrowLeft:cursor-1,ArrowRight:cursor+1,Home:0,End:view.length-1})[ev.key];
  if(isNum(i)){ev.preventDefault();peek(i,true);}
});
let queued=false;
function nav(){
  queued=false;
  const links=Array.from(document.querySelectorAll('nav a'));
  const selected=links.filter(a=>{
    if(!a.hash)return false;
    const section=$(a.hash.slice(1));
    return section.children.length&&section.getBoundingClientRect().top<window.innerHeight*0.33;
  }).at(-1)||links[0];
  links.forEach(a=>a===selected?a.setAttribute('aria-current','location'):a.removeAttribute('aria-current'));
}
window.addEventListener('scroll',()=>{if(!queued){queued=true;requestAnimationFrame(nav);}},{passive:true});
filters();render();nav();
const entry=new URLSearchParams(location.search).get('match');
if(entry!==null&&/^\d+$/.test(entry)){
  const index=Number(entry), pos=view.findIndex(m=>m.index===index);
  if(pos<0)return;
  // 从复盘直达时也准备好本场所在的列表页，关窗后能接着看相邻比赛。
  state.page=Math.floor((view.length-1-pos)/pageSize);
  if(state.page)page();
  showMatch(index);
  const dlg=$('detail'), timeline=dlg.querySelector('.match-rounds');
  if(timeline&&new URLSearchParams(location.search).get('rounds')==='1')timeline.open=true;
  // 初始 #matches 的浏览器定位可能在 showModal 后抢走焦点，不覆盖用户后续操作。
  window.addEventListener('load',()=>requestAnimationFrame(()=>{
    if(dlg.open&&(!dlg.contains(document.activeElement)||document.activeElement===dlg)){
      $('close-dialog')?.focus({preventScroll:true});
    }
  }),{once:true});
  dlg.addEventListener('close',()=>{
    const row=document.querySelector('.match-row[data-match="'+index+'"]');
    row?.focus({preventScroll:true});
    row?.scrollIntoView({block:'center',behavior:'instant'});
  },{once:true});
}
})();
