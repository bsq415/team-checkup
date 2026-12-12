(() => {
'use strict';
const $=id=>document.getElementById(id);
const maps=window.BOOK_MAPS, B=window.BOOK_BUY, ids=B.ids, gear=B.gear;
const options=new URLSearchParams(location.search),param=(options.get('map')||'').toLowerCase();
const asRound=n=>Math.min(999,Math.max(1,Math.trunc(Number(n))||1));
let map=maps.find(m=>m.name===param||m.key===param)||maps[0];
let side=options.get('side')==='def'?'def':'atk',round=asRound(options.get('round')),prices={...B.price};
let prev='unknown',enemy='unknown',match='normal',force=false,pick=null,example=false;
let rows=B.defaults(map,round,prices);
const values={rifle:'狂徒 / 幻影',smg:'骇灵',light:'轻甲',heavy:'重甲',pistol:'手枪开局',ot:'加时开局'};
const kinds={pistol:'手枪局',convert:'反经济',bonus:'奖金局',save:'一起省钱',rifle:'全队长枪',force:'全队强起',check:'先报钱'};
const advice={pistol:'标配起手，先留关键道具，余钱够再补轻甲。贴着补，别为捡枪脱节。',convert:'先凑齐能打的枪和甲。两人清同一侧，别单走送枪。',bonus:'保下的枪继续用，没枪的贴着捡。绕过长线，找近角两人换一个，别把下回合长枪钱补光。',save:'保枪的带队，空手的贴着捡。别一个人把下把的长枪钱花了。',rifle:'有长枪就沿用，缺枪先申请。先留关键技能和甲，再看谁能发。',force:'能起多少起多少，先让有主枪的接触，枪差的人补。余钱优先补技能和甲。',check:'没报齐就先问谁能发，别一个人先买。第一位先问第二位能不能跟，没人能接就退。'};
const enemyText={unknown:'',eco:'对面可能省钱，查贴脸位，别追着送枪。',force:'提防对面强起，遇到长枪马上报枪和位置，别重复探。',full:'对面有长枪，过长线先遮视野，烟没到就不露。',stack:'上次这里人多，先给压力问道具，没空间就收队换路。',rush:'对面连续提速，先把入口队友接回来，留道具防第二波。'};
const title=s=>s==='atk'?'进攻':'防守';
const periods=r=>r<=12?0:r<=24?1:r-23;
const swap=s=>s==='atk'?'def':'atk';
const stage=r=>r>=25?'加时第 '+(r-24)+' 回合':(r<=12?'上':'下')+'半场第 '+((r-1)%12+1)+' 回合';
const getRoute=()=>pick??(enemy==='stack'||enemy==='rush'||prev==='loss'?1:0);
const cap=(n,lo=0)=>Math.min(9000,Math.max(lo,Math.round(Number(n))||0));
const money=(k,v,id,disabled=false,min=0)=>`<input type="number" aria-label="${id}" data-money="${k}" min="${min}" max="9000" inputmode="numeric" value="${v??''}" placeholder="未填"${disabled?' disabled':''}>`;
const choice=(k,labels,val,id,disabled)=>`<select data-money="${k}" aria-label="${id}"${disabled?' disabled':''}>${Object.entries(labels).map(([v,t])=>`<option value="${v}"${v===val?' selected':''}>${t}</option>`).join('')}</select>`;
function refreshTheme(name){
  const dark=name!=='light';
  document.documentElement.dataset.theme=dark?'dark':'light';
  document.querySelector('[name="theme-color"]').content=dark?'#111412':'#f3f4ee';
  $('theme').textContent=dark?'☼':'☾';$('theme').setAttribute('aria-label',dark?'切换浅色':'切换深色');
}
try{refreshTheme(localStorage.getItem('rounds-color'))}catch{refreshTheme('dark')}
$('theme').onclick=()=>{let v=document.documentElement.dataset.theme==='dark'?'light':'dark';refreshTheme(v);try{localStorage.setItem('rounds-color',v)}catch{}};
$('maps').innerHTML=maps.map(m=>`<button data-map="${m.key}">${m.name}<small>${m.key.toUpperCase()}</small></button>`).join('')+'<a href="#board" id="goPlan">看站位 ↓</a>';
function pressed(attr,val){
  document.querySelectorAll('[data-'+attr+']').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[attr]===String(val))));
}
function roundBar(){
  $('round').value=round;$('back').disabled=round===1;$('next').disabled=round>=999;
  pressed('side',side);pressed('map',map.key);pressed('prev',prev);
  const opening=round===1||round===13,ot=round>=25;
  $('last').querySelectorAll('button').forEach(b=>b.disabled=opening||ot);
  $('match').disabled=round<=12||ot;
  $('enemy').value=enemy;$('match').value=match;
  $('enemy').querySelectorAll('option').forEach(o=>o.disabled=(opening||ot)&&['full','force','eco'].includes(o.value));
  $('match').options[0].textContent=round===24?'赛点待确认':ot?'加时':'非赛点';
  $('force').checked=force;
  $('force').disabled=opening||ot||round%12===0||match==='them';
  $('presets').hidden=B.started(round);
  const start=round<=12?1:round<=24?13:Math.min(988,25+12*Math.floor((round-25)/12));
  $('rail').innerHTML=`<div class="seg" role="group" aria-label="选择半场">${[[1,'上半'],[13,'下半'],[25,'加时']].map(([r,t])=>`<button data-round="${r}" aria-pressed="${(r===1&&round<=12)||(r===13&&round>=13&&!ot)||(r===25&&ot)}">${t}</button>`).join('')}</div><div class="numbers">${Array.from({length:12},(_,i)=>`<button data-round="${i+start}" aria-label="第 ${i+start} 回合" aria-pressed="${round===i+start}">${i+start}</button>`).join('')}</div>`;
  $('phase').textContent=stage(round)+' · '+(ot?'逐回合换边，重置 '+prices.ot+'，领先两分取胜。':opening?(round===13?'换边后重新起手枪。':'排位直接起手枪，没有刀局。'):round%12===0?'半场最后一回合，不留钱。':'攻守按当前这回合选。')+' 切回合会清掉上把的钱和装备。';
}
function renderWallet(){
  const fixed=B.started(round);
  $('accounts').innerHTML=rows.map((r,i)=>`<div data-row="${i}" class="account">
    <div><strong>${r.id}</strong> <small>${r.hero}</small></div>
    <label>现有余额${money('cash',r.cash,r.id+' 现有余额',fixed)}</label>
    <label>留枪${choice('gun',{none:'无主枪',smg:'冲锋枪',rifle:'长枪'},r.gun,r.id+' 留枪',fixed)}</label>
    <label>身上甲${choice('armor',{none:'无 / 重买',light:'轻甲够用',heavy:'重甲够用'},r.armor,r.id+' 身上甲',fixed)}</label>
    <label>道具预留 · ${gear[r.hero][1]}${money('util',r.util,r.id+' 道具预留')}</label>
    <label>下把至少${money('min',r.min,r.id+' 下把至少',fixed||round%12===0||match==='them')}</label>
  </div>`).join('');
  $('prices').innerHTML=Object.keys(values).map(key=>`<label>${values[key]}${money(key,prices[key],values[key],false,1)}</label>`).join('');
}
function result(b,r,i) {
  if(!b.list)return '先报余额和留枪 · '+gear[r.hero][1]+'按需留 '+r.util;
  const x=b.list[i];
  const gun=x.gunPick==='none'?'沿用手枪':x.gunPick===r.gun?'留'+(r.gun==='smg'?'冲锋枪':'长枪'):(x.payer===r.id?'起':'找 '+x.payer+' 发')+values[x.gunPick];
  const armor=x.armorPick==='none'?'不买甲':(x.armorFee?'起':'留')+values[x.armorPick];
  const util=!r.util?'不另买技能':x.utilFee?'留 '+x.utilFee+' 道具':'不买付费道具';
  const gifts=x.gifts.map(id=>'给 '+id+' 发'+values[b.list.find(s=>s.id===id).gunPick]);
  return [gun,armor,util,...gifts,'余 '+(x.cash-x.cost)].join(' · ');
}
// Round calls
function describe(b){
  const that=side==='atk'?'拿到点就下包，别在点外追。':'站住交叉，别去对面家找最后一个。';
  const won=side==='atk'?'上把赢了，先看对面有没有换防；第一位拿到地就等跟枪。':'上把赢了，保留交叉，刚露过的角往后换一格。';
  const loss=side==='atk'?'上把输了，试着换入口；如果是没跟上，改成等两边报到才进。':'上把输了，先换接触点。队友被隔开就放点，回齐再打。';
  const base=prev==='win'?won:prev==='loss'?loss:that;
  if(b.ot)return '每回合重新买齐，按当局大招状态报技能。'+that;
  if(b.pistol)return round===13?'换边不带钱，也不沿用上把的枪。'+that:'先报哪边有烟、哪边有信息。'+that;
  if(b.last)return '输了就结束、换边或进加时，别留钱。'+base;
  if(b.half===2)return prev==='win'?'手枪拿了，先数能起几把主枪，别裸枪送回去。':prev==='loss'?'手枪掉了，先看下把最低钱；下过包也别一个人强起。':'先填手枪输赢，再看队友带回来的枪。';
  if(b.half===3)return b.kind==='bonus'?'保了冲锋枪，跟有枪的人走。上把赢但不知道保下几把，不能直接叫奖金局。':b.kind==='rifle'?'钱和代买够五把，按长枪回合打，不为第三把硬省。':base+' 第三把先数保下来的主枪，翻盘或掉枪多就重新算。';
  return base+' '+calls[b.half-1][side==='atk'?1:2];
}
function board(){
  if(round>=25)itinerary();
  const b=B.calculate({round,prev,enemy,match,force},rows,prices);
  const kind=kinds[b.kind],plan=map[side][getRoute()];
  const h=b.ot?'加时':match==='them'?'对面赛点':match==='us'?'我方赛点':b.half===12?'半场末局':'';
  const weak=b.list?.filter(v=>v.utilFee<v.util).map(v=>v.id)||[];
  const funds=rows.filter(x=>x.cash!==null).length;
  const msg=weak.length?weak.join('、')+' 没留够道具钱。先报缺什么；缺烟就等、缺探就两人清，别照口令空等技能。':'没买到的技能要报，改成人看或等队友补。';
  const tip=example?'试算金额，换成商店实数再照买。':b.unknown?'还差 '+(5-funds)+' 人报钱，先看站位，买枪只给方向。':B.started(round)?'已按回合起始金额填好，技能可以改。':'按当前填写金额算。甲和预留技能由本人出。';
  $('walletStatus').textContent=(example?'试算 · ':b.unknown?'待报钱 · ':'')+funds+'/5 人 · '+kind+' · 改钱和装备';
  $('costTip').textContent=tip+' 参考：步枪加重甲 '+(prices.rifle+prices.heavy)+'，另加技能。省钱或奖金局没填“下把至少”就不额外买。';
  const alt=side==='atk'?'输：若入口被守死就换路；若是掉人没人补，下一把缩短两人间距。':'输：若包点被夹先收回退路；若是转早了，下一把听到包再抽第二人。';
  const next=b.ot?'还没结束就换边重买，钱和枪都不带走。':b.half===12?(round===12?'下把换边，全队重新起手枪。':'打平才进加时；没打平就结束。'):match==='them'?'输了就结束；赢了先捡枪发枪，下一把还是得接住。':match==='us'?'赢了就结束；输了先看谁还保着枪，别一人强起。':b.pistol?'赢：一起起主枪和甲防翻。输：先算下把，留住五人长枪钱。':b.half===2?'赢：数保下几把枪，够用就打奖金。输：别按原计划硬买，看实际余额和谁能发。':'赢：先捡枪互发，被看过的开位换个角。'+alt;
  const enter=b.kind==='save'?(side==='atk'?'主路等后排靠近再动。副路只听前压，不单独进点。':'先让入口，守点两人缩到能补的近角，单人点见多就退。'):'';
  $('board').innerHTML=`<div class="statusRow"><div><div class="micro">R${String(round).padStart(2,'0')} · ${stage(round)} · ${title(side)}</div>
    <h2>${map.name} <span>／</span> ${plan.title}</h2></div><div class="routePicker" role="group" aria-label="打法"><button data-plan="auto" aria-pressed="${pick===null}">随局势</button>${map[side].map((r,i)=>`<button data-plan="${i}" aria-pressed="${pick===i}">${r.title}</button>`).join('')}</div></div>
    <div class="columns">
    <article class="play">
      <div class="battle"><div class="micro">${plan.shape} · 队内口令</div><h3>${plan.call}</h3></div>
      <div class="timeline"><div><b>卡住就换</b><p>${plan.counter}</p></div><div><b>${side==='atk'?'包下以后':'一起回防'}</b><p>${plan.finish}</p></div>
      <div><b>这把调整</b><p>${describe(b)} ${enemyText[enemy]}</p></div></div>
      <div class="follow"><b>打完再看</b><p>${next}</p></div>
    </article>
    <article class="orders">
      <div class="buyHeader"><div><div class="micro">${[h,example?'示例金额':b.unknown?'尚未报齐':'购买阶段'].filter(Boolean).join(' · ')}</div><h3>${kind}</h3></div><button id="editMoney">调余额和装备 ↗</button></div>
      <p class="helper">${advice[b.kind]} ${enter}</p>
      ${rows.map((r,i)=>`<div class="order"><div class="name"><strong>${r.id}</strong><small>${r.hero}</small></div><div><b>${plan.slots[i][0]}</b><p>${plan.slots[i][1]}</p><p class="cash">${result(b,r,i)}</p></div></div>`).join('')}
      <p class="help${weak.length?' warn':''}">${tip} ${msg}</p>
    </article></div>`;
  $('editMoney').onclick=()=>{$('wallet').open=true;$('wallet').scrollIntoView({block:'start'});$('wallet').querySelector('summary').focus({preventScroll:true})};
  const safeURL=new URL(location.href);safeURL.searchParams.set('map',map.key);safeURL.searchParams.set('side',side);safeURL.searchParams.set('round',round);
  try{history.replaceState(null,'',safeURL)}catch{}
}
// Map details
function squad(){
  const games=(window.TEAM_DATA?.matches||[]).filter(m=>m.map===map.name);
  const fives=games.filter(m=>ids.every(id=>m.players.some(p=>p.id===id)));
  const same=fives.filter(m=>rows.every(r=>m.players.some(p=>p.id===r.id&&p.agent===r.hero)));
  const ref=map.ref==='maps'?'https://playvalorant.com/en-us/maps/':'https://playvalorant.com/en-us/news/game-updates/valorant-patch-notes-'+map.ref+'/';
  $('squad').innerHTML=`<div class="micro">选人阶段 · ${map.name}</div><h2>这五个人怎么配</h2>
    <p>${games.length} 场记录，五人齐 ${fives.length} 场。${same.length?'这套首选阵容一起打过 '+same.length+' 场。':'这套首选是理论重组，本图没有五人同阵记录。'}${map.why}</p>
    <div class="roster">${rows.map((r,i)=>{
      const picks=games.filter(m=>m.players.some(p=>p.id===r.id&&p.agent===r.hero)).length;
      const [sub,tip]=map.alt.split('|')[i].split(':');
      const count=games.filter(m=>m.players.some(p=>p.id===r.id&&p.agent===sub)).length;
      return `<div><strong>${r.id}</strong><h3><a href="https://playvalorant.com/en-us/agents/${gear[r.hero][0]}/">${r.hero} ↗</a></h3><small>本图 ${picks} 场 · ${['先手','跟枪','二线 / 带包','控烟','侧后 / 接应'][i]}</small><p>${gear[r.hero][3]}</p><p class="sub"><b>备选 ${sub}</b> · ${count?count+' 场':'待练'}<br>${tip}</p></div>`;
    }).join('')}</div><p class="help">每人只换自己的一格，不能撞英雄。备选是训练方向，战术卡和道具预算按首选写。先比当局延迟。wzyyn 网络稳就先接，ssjss 跟枪。bsq 延迟高时不先探身；本人状态变化就先商量谁接第一波。</p>
    <div class="checks"><div><b>本图要留意</b><p>${map.note}</p></div><div><b>自定义房核对</b><p>${map.check}</p></div><div><b>自己查</b><p><a href="${ref}">Riot ${map.ref==='maps'?'地图说明':map.ref.replace('-','.')} ↗</a><br><a href="https://spikelab.pro/maps/${map.key}/callouts">英文小地图报点对照 ↗</a></p></div></div>`;
}
// 这些是开局问题，不是固定出招顺序。
  const calls=[
  ['手枪','先定入口和跟枪，带包别抢第一位。','两人同看一条线，单人点先活。'],
  ['看手枪结果','赢了带甲清近角，输了就贴着有枪的走。','赢了别推单边送枪，输了先让一段再接。'],
  ['清点留枪','保枪多打奖金，没保住就按余额重算。','短枪靠近角，长枪帮它看远，别反过来。'],
  ['第一次对起','长枪齐就拿两路，没齐只试近点。','对面长枪一露，先记哪条线有人架。'],
  ['复看前压','上次被前压，留两人等他；没有就照常。','对面爱慢摸，留侦察给第二波。'],
  ['换一条路','同一入口连续被封，换副路先拿地。','同一角被清两次，退到队友能接的地方。'],
  ['看大招','报谁有进点技能，再决定要不要提速。','对面有清点大招，留一条退路准备回防。'],
  ['问绕后','上次后路丢了就指定一个人看，别全回头。','上次转早了，先看见包再走第二人。'],
  ['再问经济','对面刚掉多把枪，先清贴脸位。','自己刚掉多把枪，先问代买再选交叉。'],
  ['打完首杀','多打一人先报拿到哪里，不单追。','少一人先收成互补，别单独找平。'],
  ['还剩末局','没到生死局，仍要看下把能不能一起买。','先看下把最低钱，再决定强起还是留枪。'],
  ['半场收尾','不留钱，优先跑配合熟的路线。','钱和能用的大招别留到换边。']];
function itinerary(){
  if(round>=25){
    $('rounds').innerHTML=`<div class="micro">按回合找打法</div><h2>加时第 ${round-24} 回合 · ${title(side)}</h2><p>每把换边、钱重置为 ${prices.ot}。加时领先两分结束，打平后按客户端投票结果决定是否继续。不要为下一把保枪。</p><div class="roundList"><button data-round="${round}" aria-pressed="true"><b>现在 · ${title(side)}</b><span>${map[side][getRoute()].call}</span></button>${round<999?`<button data-round="${round+1}"><b>若继续 · ${title(swap(side))}</b><span>${map[swap(side)][0].call}</span></button>`:''}</div><div class="presets"><button data-round="1">R1 上半场</button><button data-round="13">R13 下半场</button></div>`;
    return;
  }
  const start=round>12?13:1;
  $('rounds').innerHTML=`<div class="micro">按回合找打法</div><h2>${start===1?'上':'下'}半场提醒</h2><p>点回合号看这张图的开位。这里只是每把先问什么，不预设输赢。“随局势”通常先走第一套；上把输、遇重防或连续快打，给第二套作备选。实际打哪一套听队内报点。</p><div class="roundList">${calls.map(([tag,atk,def],i)=>`<button data-round="${i+start}" aria-pressed="${round===i+start}"><b>R${i+start} · ${tag}</b><span>攻　${atk}</span><span>守　${def}</span></button>`).join('')}</div>
    <div class="presets"><button data-round="1">R1 上半场</button><button data-round="13">R13 下半场</button><button data-round="25">R25+ 加时</button></div>`;
}
function update(){
  roundBar();renderWallet();board();squad();itinerary();
  document.querySelectorAll('a[href^="https:"]').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer'});
}
function changeRound(r,reset=false){
  r=asRound(r);
  if(r===round&&!reset)return;
  if((periods(round)-periods(r))%2)side=swap(side);
  round=r;prev=enemy='unknown';match='normal';pick=null;force=example=false;
  rows=B.defaults(map,round,prices);update();
}
$('round').onchange=e=>changeRound(e.target.value);
$('round').onblur=()=>{$('round').value=round};
$('back').onclick=()=>changeRound(round-1);$('next').onclick=()=>changeRound(round+1);
$('reset').onclick=()=>{prices={...B.price};changeRound(1,true);$('wallet').open=false};
$('match').onchange=e=>{match=e.target.value;if(match==='them')force=false;update()};
$('enemy').onchange=e=>{enemy=e.target.value;board()};
$('force').onchange=e=>{force=e.target.checked;board()};
$('wallet').oninput=e=>{
  const el=e.target,key=el.dataset.money;if(!key)return;
  const row=el.closest('[data-row]');
  if(row){
    const v=el.value;
    rows[+row.dataset.row][key]=el.tagName==='SELECT'?v:v===''&&key!=='util'?null:cap(v);
  }else if(el.value){
    prices[key]=cap(el.value,1);
    if(B.started(round)){
      rows.forEach(r=>r.cash=round>=25?prices.ot:prices.pistol);
      document.querySelectorAll('[data-money="cash"]').forEach(n=>n.value=rows[0].cash);
    }
    roundBar();
  }
  board();
};
$('wallet').onchange=e=>{
  const el=e.target,key=el.dataset.money;if(!key)return;
  $('wallet').oninput(e);
  if(el.tagName==='SELECT')return;
  const row=el.closest('[data-row]');
  el.value=(row?rows[+row.dataset.row][key]:prices[key])??'';
};
document.addEventListener('click',e=>{
  const btn=e.target.closest('button');if(!btn||btn.disabled)return;
  const d=btn.dataset;
  if(d.map){
    const next=maps.find(m=>m.key===d.map);
    if(next!==map){map=next;pick=null;example=false;rows=B.defaults(map,round,prices);update()}
  }
  if(d.side){side=d.side;roundBar();board()}
  if(d.prev){prev=d.prev;roundBar();board()}
  if(d.round){
    const jump=btn.closest('#rounds'),half=btn.closest('.seg');
    changeRound(+d.round);
    if(jump){$('main').focus({preventScroll:true});$('main').scrollIntoView()}
    else document.querySelector('#rail '+(half?'.seg':'.numbers')+' [data-round="'+d.round+'"]')?.focus({preventScroll:true});
  }
  if(d.plan){pick=d.plan==='auto'?null:+d.plan;board();document.querySelector('[data-plan="'+d.plan+'"]')?.focus({preventScroll:true})}
  if(d.set){
    const s=d.set;example=s!=='clear';
    rows=B.defaults(map,round,prices);
    if(example)rows.forEach((r,i)=>{
      r.cash=s==='drop'?[7500,1600,4500,4500,4500][i]:s==='bonus'?[3200,3300,3000,3100,3200][i]:s==='second'?3000:4500;
      if(s==='bonus'&&i<3){r.gun='smg';r.armor='light'}
      r.min=Math.min(9000,r.cash+1900);
    });
    update();
  }
});
update();
})();
