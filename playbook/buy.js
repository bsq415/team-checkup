// 钱和枪均只取当前购买阶段。请求代买的是枪，甲与技能不能互发。
(() => {
const ids=['wzyyn','ssjss','bsq','tbdh','sista'];
const gear = {
  不死鸟:['phoenix','火墙',150,'先报拐角闪，队友背闪后再出，火墙别挡住自己人的补枪线。'],
  幻棱:['waylay','位移',300,'先留撤回位置，进点别飞出队友视野。'],
  雷兹:['raze','小车',300,'小车先清近角，人跟在后面，别把没扫到当没人。'],
  霓虹:['neon','震',200,'震落后再过门，别滑到第一位前面。'],
  芮娜:['reyna','眼',250,'等队友能跟再给眼，眼被打掉也要报。'],
  捷风:['jett','一颗烟',200,'烟给过点，第一波留在能补队友的位置。'],
  猎枭:['sova','无人机',400,'先报能探哪一片。箭看不到遮挡后，开机时叫人护。'],
  黑梦:['fade','一只狗',250,'眼看视野内，狗补清近点，报没看过的角。'],
  铁臂:['breach','一颗闪',250,'先报震线，闪前让队友背，别把震当侦察。'],
  幽影:['omen','第二烟',150,'先遮第一条枪线，第二烟按进点报点给。'],
  炼狱:['brimstone','两颗加购烟',200,'进范围再报烟，保留一颗给回防或守包。'],
  星礈:['astra','两颗加购星',300,'先放星，前排喊进再起烟，别两边同时用光。'],
  零:['cypher','一条绊线',200,'线用来报人，坏了叫人补看。'],
  维斯:['vyse','金属墙',200,'墙响先报，花闪要先叫队友背。'],
  尚勃勒:['chamber','警报',200,'留意警报范围，走远了就找人接。'],
  贤者:['sage','冰墙',300,'先跟枪再起墙，别把自己第一位堵在外面。']
};
const price={rifle:2900,smg:1600,light:400,heavy:1000,pistol:800,ot:5000};
const started=(r)=>r===1||r===13||r>=25;
function defaults(map,r,p) {
  return map.lineup.split(' ').map((hero,i)=>({hero,id:ids[i],cash:started(r)?(r>=25?p.ot:p.pistol):null,armor:'none',gun:'none',util:gear[hero][2],min:null}));
}
function attempt(rows,p,gun) {
  // 只有五个人。遍历轻重甲组合，整把申请；优先保重甲数量，其次前两位。
  let best=null;
  for(let mask=31;mask>=0;mask--) {
    const list=rows.map((r,i)=>{
      let armor=r.armor==='none'?(mask&(16>>i)?'heavy':'light'):r.armor;
      let fee=r.armor==='none'?p[armor]:0;
      return {...r,armorFee:fee,armorPick:armor,utilFee:r.util,gunPick:r.gun==='rifle'||(gun==='smg'&&r.gun==='smg')?r.gun:gun,spare:r.cash-r.util-fee,payer:null,gifts:[]};
    });
    if(list.some(r=>r.spare<0))continue;
    const need=list.filter(r=>r.gunPick!==r.gun);
    if(list.reduce((t,r)=>t+Math.floor(r.spare/p[gun]),0)<need.length)continue;
    const buy=(r,payer)=>{r.payer=payer.id;payer.spare-=p[gun];if(payer!==r)payer.gifts.push(r.id)};
    need.filter(x=>x.spare>=p[gun]).forEach(x=>buy(x,x));
    for(const r of need.filter(x=>!x.payer))buy(r,[...list].sort((a,b)=>b.spare-a.spare)[0]);
    const quality = list.reduce((v,r,i)=>v+(r.armorPick==='heavy'?100+(16>>i):0)-r.gifts.length,0);
    if(!best||quality>best.quality)best={quality,list};
  }
  return best?.list;
}
function partial(rows,p,type) {
  const save=['bonus','save'].includes(type);
  const list=rows.map(r=>{
    let left=save?Math.min(r.cash,Math.max(0,(r.min||0)-p.rifle-p.heavy-Math.max(r.util,gear[r.hero][2]))):r.cash;
    const take=cost=>{if(cost>left)return 0;left-=cost;return cost};
    const utilFee=take(r.util);
    const desired=r.armor!=='none'?r.armor:(type==='pistol'||save?'light':left>=p.heavy+(r.gun==='none'?p.smg:0)?'heavy':'light');
    const armorFee=r.armor==='none'?take(p[desired]):0;
    const armorPick=r.armor!=='none'||armorFee?desired:'none';
    return {...r,armorPick,armorFee,utilFee,gunPick:r.gun,spare:left,payer:null,gifts:[]};
  });
  if(type==='force'||type==='bonus'||type==='convert'){
    for(const r of list.filter(x=>x.gunPick==='none')) {
      const top=[...list].sort((a,b)=>b.spare-a.spare)[0];
      const payer=r.spare>=p.smg?r:top;
      if(payer.spare<p.smg)continue;
      payer.spare-=p.smg;r.gunPick='smg';r.payer=payer.id;
      if(payer!==r)payer.gifts.push(r.id);
    }
    // 不拆队友的保枪。全队先有主武器，再把富余的钱留给能补步枪的人。
    if(!save && list.every(r=>r.gunPick!=='none')) for (const r of list) {
      if(r.gunPick!=='smg'||!r.payer)continue;
      const payer=list.find(x=>x.id===r.payer);
      if(payer.spare>=p.rifle-p.smg){payer.spare-=p.rifle-p.smg;r.gunPick='rifle'}
    }
  }
  return list;
}
function calculate(ctx,rows,p) {
  const {round,prev,enemy,match,force}=ctx;
  const ot=round>=25,pistol=round===1||round===13,half=(round-1)%12+1;
  const last=ot||half===12||match==='them';
  const short=rows.filter(x=>x.gun==='smg').length;
  const unknown=rows.some(x=>x.cash===null);
  const rifles=unknown?null:attempt(rows,p,'rifle');
  const compact=unknown?null:attempt(rows,p,'smg');
  let kind;
  if(pistol)kind='pistol';
  else if(unknown)kind=last||force?'force':half===2&&prev==='win'?'convert':half===2&&prev==='loss'?'save':half===3&&prev==='win'&&short?'bonus':'check';
  else if(last||force)kind=rifles?'rifle':'force';
  else if(half===2&&prev==='win')kind=rifles?'rifle':'convert';
  else if(half===2&&prev==='loss')kind=rifles?'rifle':'save';
  else if(half===3&&short>=2&&prev==='win')kind='bonus';
  else if(rifles)kind='rifle';
  else if(half===3&&short&&prev==='win')kind='bonus';
  else if(compact&&enemy==='eco')kind='convert';
  else kind='save';
  let list=unknown?null:kind==='rifle'?rifles:kind==='convert'&&compact?compact:partial(rows,p,kind);
  if(list)for(const r of list) {
    r.cost=r.armorFee+r.utilFee+(r.payer===r.id?p[r.gunPick]:0)+list.reduce((t,x)=>t+(x.payer===r.id&&x!==r?p[x.gunPick]:0),0);
  }
  return {kind,list,ot,pistol,half,last,unknown,short};
}
window.BOOK_BUY={ids,gear,price,defaults,calculate,started};
})();
