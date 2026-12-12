/* 兼容层：只读新版 TEAM_DATA；不导入历史档案的比赛或评语。 */
(function () {
  'use strict';
  const source=window.TEAM_DATA||{}, input=Array.isArray(source.matches)?source.matches:[];
  const ids=['bsq','wzyyn','tbdh','sista','ssjss'], warnings=[];
  const fields=['acs','k','d','a','trades','firstKills','plants','defuses'];
  const detail=['damage','adjustedKills','adjustedDeaths','trades','assists','abilities','plants','defuses'];
  const chinese=['伤害','击败','阵亡','补枪','助攻','技能','下包','拆包'];
  const ok=v=>Number.isFinite(v)&&v>=0&&Number.isInteger(v);
  const real=v=>Number.isFinite(v)?v:null;
  const roles=Object.create(null);
  const matches=[];
  const seen=new Set();
  for(const [i,x] of input.entries()) {
    if(!x || (x.id!=null&&seen.has(x.id)) || !/^\d{4}-\d\d-\d\d$/.test(x.date)||!Array.isArray(x.score)||x.score.length!==2||!x.score.every(ok)||x.score[0]+x.score[1]===0||!x.map
      ||!Array.isArray(x.roster)||x.roster.length!==10||x.roster.filter(r=>r.side==='own').length!==5||x.roster.filter(r=>r.side==='opp').length!==5
      ||!x.roster.every(r=>fields.every(k=>ok(r[k])))) {
      warnings.push('第 '+(i+1)+' 条记录的整场数据重复或十人计分板不完整，此处暂不统计；已知字段仍可在新版总览核查。'); continue;
    }
    if(x.id!=null)seen.add(x.id);
    const board=x.roster.map(r=>{
      const own=r.side==='own';
      if(r.agent&&r.role&&['决斗','先锋','控场','哨卫'].includes(r.role))roles[r.agent]=r.role;
      return [own?'我':'敌',own&&ids.includes(r.id)?r.id:'',r.agent||'待核',...fields.map(k=>r[k])];
    });
    const pf=Object.create(null);
    for(const p of x.players||[]) {
      if(!ids.includes(p.id)||(!p.metrics&&!Number.isFinite(p.mapScore)))continue;
      const r={地图评分:real(p.mapScore),评分变化:real(p.ratingDelta??p.mapDelta),段位:p.mapRating||'',
        荣誉:(p.honors||[]).map(h=>typeof h==='string'?h:h.name+(h.value??'')+(h.unit||'')).join('/'),隐藏荣誉:p.hiddenHonors||0};
      detail.forEach((k,i)=>r[chinese[i]]=real(p.metrics?.[k]));
      if(detail.every(k=>[-2,-1,0,1,2].includes(p.arrows?.[k])))r.贡献=detail.map(k=>p.arrows[k]);
      pf[p.id]=r;
    }
    matches.push({日期:x.date,地图:x.map,我方:x.score[0],对方:x.score[1],时长:x.duration||'',计分板:board,表现页:pf,
      highPing:x.date>='2026-12-01'&&board.some(r=>r[1]==='bsq'),sourceIndex:i,startTime:x.time||null});
  }
  if(!Array.isArray(window.NOTES?.选手)||(window.NOTES.generatedAt&&window.NOTES.generatedAt!==source.generatedAt)){
    warnings.push('解读与数据不是同一版。旧结论、评分及训练目标已隐藏；数值按最新数据重算。');
    window.NOTES={标题:'深度复盘',选手:ids.map((id,i)=>({id,颜色:i+1,名次:99})),本质:{根因:['开局之后','先锋对位','常量变量'].map(图=>({图,标题:图}))}};
  }
  window.MATCHES=matches;
  window.DEEP_META={roles,warnings,version:source.generatedAt||'待确认',n:input.length};
})();
