// 仅接受公开别名；所有汇总都从同一份逐场记录计算。空值不参与分母。
(function (root) {
  'use strict';
  const ids = ['bsq', 'wzyyn', 'tbdh', 'sista', 'ssjss'];
  const cutoff = '2026-12-01';
  const latency = [70, 90]; // 玩家本人所述区间，不是逐场网络测试。
  const isNum = x => typeof x === 'number' && Number.isFinite(x);
  const num = x => isNum(x) ? x : typeof x === 'string' && /^[-+]?\d+(?:\.\d+)?$/.test(x.trim()) ? Number(x) : null;
  const count = x => Number.isInteger(num(x)) && num(x) >= 0 ? num(x) : null;
  const txt = x => typeof x === 'string' && x.trim() ? x.trim() : '';
  const list = x => Array.isArray(x) ? x : [];
  const sum = a => a.reduce((s, x) => s + x, 0);
  const div = (x, y) => isNum(x) && isNum(y) && y > 0 ? x / y : null;
  const mean = a => { const z = a.filter(isNum); return div(sum(z), z.length); };
  const has = obj => !!obj && typeof obj === 'object' && Object.keys(obj).length > 0;
  const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
  const validTime = s => /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(s);
  function wilson(k, n) {
    if (!n || k < 0 || k > n) return null;
    const p = k / n, z = 1.95996398454, q = 1 + z*z/n;
    const mid = (p + z*z/(2*n)) / q, half = z * Math.sqrt((p*(1-p)+z*z/(4*n))/n) / q;
    return [Math.max(0, mid - half), Math.min(1, mid + half)];
  }
  function normalize(raw) {
    const matches = [], seen = new Set(), warnings = [];
    for (const [index, obj] of list(raw?.matches).entries()) {
      if (!obj || typeof obj !== 'object') { warnings.push('invalid'); continue; }
      const id = obj.id == null || obj.id === '' ? null : String(obj.id);
      if (id !== null && seen.has(id)) { warnings.push('duplicate'); continue; }
      if (id !== null) seen.add(id);
      const day = validDate(obj.date) ? obj.date : '';
      const time = validTime(obj.time) ? obj.time : '';
      const score = [count(obj.score?.[0]), count(obj.score?.[1])];
      const rounds = score.every(isNum) && sum(score) > 0 ? sum(score) : null;
      const diff = rounds ? score[0]-score[1] : null;
      const ps = [];
      for (const x of list(obj.players)) {
        if (!ids.includes(x?.id)) continue;
        if (ps.some(p => p.id === x.id)) { warnings.push('duplicate-player'); continue; }
        const p = {id:x.id, agent: txt(x.agent), role:txt(x.role), metrics:x.metrics, arrows:x.arrows, duels:x.duels, performanceScore:count(x.performanceScore),
          mapRating:num(x.mapScore)??num(x.mapRating), mapRank:txt(x.mapRank)||txt(x.mapRating), ratingDelta:num(x.ratingDelta??x.mapDelta), mapDeltaLabel:txt(x.mapDeltaLabel), honors:x.honors, honorCount:count(x.honorCount), hiddenHonors:count(x.hiddenHonors)};
        for (const key of ['acs','k','d','a','trades','firstKills','plants','defuses']) p[key] = count(x[key]);
        ps.push(p);
      }
      const present = ps.some(x => x.id === 'bsq');
      const period = !present ? 'absent' : !day ? 'unknown' : day < cutoff ? 'before' : 'after';
      const duration = /^(?:\d{1,2}:)?\d{1,3}:[0-5]\d$/.test(obj.duration) ? obj.duration : '';
      const roster = list(obj.roster).map((x,j)=>{
        if (!['own','opp'].includes(x?.side)) return null;
        const r = {side:x.side, row:count(x.row)??j, role:txt(x.role), id:x.side === 'own' && ids.includes(x.id)?x.id:null, agent:txt(x.agent)};
        for (const k of ['acs','k','d','a','trades','firstKills','plants','defuses']) r[k]=count(x[k]);
        return r;
      }).filter(Boolean);
      for (const p of ps) p.role ||= roster.find(x=>x.id===p.id)?.role || '';
      const timeline = obj.timeline && Array.isArray(obj.timeline.rounds) ? obj.timeline : null;
      matches.push({index, day, time, duration, roster, timeline, map:txt(obj.map), ps, period, score, rounds, diff, full:ps.length === ids.length,
        result:diff === null ? '?' : diff === 0 ? 'D' : diff > 0 ? 'W' : 'L'});
    }
    matches.sort((a,b)=> (a.day || '9999').localeCompare(b.day || '9999') || a.time.localeCompare(b.time) || a.index - b.index);
    return {matches,warnings};
  }
  function record(matches) {
    const valid = matches.filter(m => m.rounds);
    const n = valid.length, w = valid.filter(m => m.result === 'W').length, d = valid.filter(m => m.result === 'D').length;
    const rounds = sum(valid.map(m => m.rounds)), won = sum(valid.map(m => m.score[0]));
    return {n, w, d, l:n-w-d, win:div(w,n), ci:wilson(w,n), rounds, won, roundRate:div(won,rounds),
      full:matches.filter(m => m.full).length, hi:matches.filter(m => m.period === 'after').length};
  }
  function rows(matches,id) {
    return matches.flatMap(m => m.ps.filter(p => !id || id === p.id).map(p => ({m,p})));
  }
  function player(matches,id) {
    const entries = rows(matches,id);
    const rec = record(entries.map(e=>e.m));
    const defined = entries.filter(e=>isNum(e.p.acs));
    const kd = entries.filter(e=>isNum(e.p.k) && isNum(e.p.d));
    const rates = {};
    for (const k of ['k','d','a','trades','firstKills','plants','defuses']) {
      const have = entries.filter(({p,m})=> isNum(p[k]) && m.rounds);
      const total = sum(have.map(({p})=>p[k])), rounds = sum(have.map(({m})=>m.rounds));
      rates[k] = {n:have.length,total,rounds,rate:div(total*100,rounds)};
    }
    return {id, entries, count:entries.length, rec, defined, rates,
      acs:mean(defined.map(e=>e.p.acs)), kdCount:kd.length, kd:div(sum(kd.map(e=>e.p.k)),sum(kd.map(e=>e.p.d)))};
  }
  function split(array,fn) {
    const map = new Map();
    for (const item of array) {
      const k = fn(item);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(item);
    }
    return Array.from(map).sort((a,b)=>b[1].length-a[1].length);
  }
  function contrast(matches) {
    // 只在同场五人表现分完整时，计算个人与其余四人的场内差值。
    return ['before','after'].map(period => {
      const group = matches.filter(m=>m.period===period), agent = player(group,'bsq');
      const pairs = group.filter(m=>m.full && m.ps.every(p=>isNum(p.acs)));
      const relative = pairs.map(m=>m.ps.find(p=>p.id==='bsq').acs-mean(m.ps.filter(p=>p.id!=='bsq').map(p=>p.acs)));
      const any=group.filter(m=>m.ps.length>1 && m.ps.every(p=>isNum(p.acs)));
      const vsAny=any.map(m=>m.ps.find(p=>p.id==='bsq').acs-mean(m.ps.filter(p=>p.id!=='bsq').map(p=>p.acs)));
      return {rec:record(group),agent, n:pairs.length, diff:mean(relative), any:any.length,vsAny:mean(vsAny)};
    });
  }
  function adjacent(matches, current) {
    // 先按全部记录建立相邻关系，再筛选，避免把被过滤掉的对局直接跳过。
    const include = new Set(current.map(m=>m.index));
    const result = {first:[], other:[], win:[], loss:[]};
    for (const [day, group] of split(matches,m=>m.day)) {
      if (!day || group.length<2 || group.some(m=>!m.time) || new Set(group.map(m=>m.time)).size !== group.length) continue;
      group.forEach((m,i)=>{
        if (!include.has(m.index)) return;
        (i ? result.other : result.first).push(m);
        if (!i) return;
        const prev = group[i-1];
        if (prev.result === 'W') result.win.push(m);
        if (prev.result === 'L') result.loss.push(m);
      });
    }
    return result;
  }
  function teamRates(matches) {
    const eligible=matches.filter(m=>m.rounds && m.roster.length===10 && m.roster.filter(p=>p.side==='own').length===5);
    const keys=['firstKills','trades','a','plants','defuses'];
    const result=[];
    for (const key of keys) {
      let own=0,opp=0,rounds=0,n=0;
      let lo=0,hi=0,den=0,bounded=0;
      for(const m of eligible) {
        if(!m.roster.every(p=>isNum(p[key])))continue;
        const x=sum(m.roster.filter(p=>p.side==='own').map(p=>p[key]));
        const y=sum(m.roster.filter(p=>p.side==='opp').map(p=>p[key]));
        own+=x; opp+=y; rounds+=m.rounds; n++;
        if(key==='firstKills' && x+y===m.rounds) {
          lo+=Math.max(0,x+m.score[0]-m.rounds);
          hi+=Math.min(x,m.score[0]);den+=x;bounded++;
        }
      }
      result.push({key,own:div(own*100,rounds),opp:div(opp*100,rounds),rounds,n,lo,hi,den,bounded});
    }
    return result;
  }
  function byRole(a) {
    const same=[];
    for(const {m,p} of a.entries) {
      if(!p.role || !m.rounds)continue;
      const rivals=m.roster.filter(x=>x.side==='opp');
      if(rivals.length!==5 || rivals.some(x=>!x.role))continue;
      const peers=rivals.filter(x=>x.role===p.role);
      if(peers.length)same.push({p,m,peers});
    }
    return split(same,g=>g.p.role).map(([role,entries])=>{
      const metrics={};
      for (const key of ['acs','firstKills','trades','a']) {
        const valid=entries.filter(g=>isNum(g.p[key])&&g.peers.every(r=>isNum(r[key])));
        const den=key==='acs'?valid.length:sum(valid.map(g=>g.m.rounds))/100;
        const own=div(sum(valid.map(g=>g.p[key])),den);
        const opp=div(sum(valid.map(g=>mean(g.peers.map(r=>r[key])))),den);
        metrics[key]={own,opp,n:valid.length,diff:valid.length?own-opp:null};
      }
      return {role,n:entries.length,metrics};
    });
  }
  root.ReportStats = {teamRates,byRole,ids,cutoff,latency,isNum,num,txt,list,has,sum,div,mean,wilson,normalize,record,rows,player,split,contrast,adjacent};
})(typeof window !== 'undefined' ? window : globalThis);
