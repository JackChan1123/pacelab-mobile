'use strict';
// Use only the published paired rows. Recompute descriptive statistics for
// the still-current subset, as each price document has its own deadline.
window.PitchPriceAudit = function({$,data,isExtra,esc,pct,count,signed,finite,number,option,table,row,dash,
  teamName,hkTime,stale,blockedLine,saved}) {
  const gap=data.market_gap, outer=$('gap'), picker=$('gap-match'), detail=$('gap-details');
  const ids=['F1','F8','F9'], names={H:'主勝',D:'和局',A:'客勝'}, keys=Object.keys(names);
  const list=isExtra?[]:data.matches.filter(m=>m.kickoff&&gap?.matches?.[m.id])
    .map(m=>({m,q:gap.matches[m.id],id:String(m.id)}));
  outer.hidden=!list.length;
  $('peer-gap').hidden=true;
  if (outer.hidden) return {refresh(){},link(){}};
  const threshold=finite(gap.threshold)?gap.threshold:.05;
  const avg=items=>{
    const a=items.filter(finite);
    return a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
  };
  const pp=x=>finite(x)?(x>0?'+':'')+number(x*100,2):'—';
  const sign=x=>finite(x)?(x>0?'+':'')+number(x,2):'—';
  const time=t=>finite(Date.parse(t))?hkTime(t)+' HKT':'—';
  const full=items=>keys.every(k=>finite(items?.[k]));
  const fresh=({m,q})=>{
    const now=Date.now();
    if (stale(m) || Date.parse(q.hk_at)!==Date.parse(m.captured_at) || Date.parse(q.kickoff)!==Date.parse(m.kickoff) ||
        !(Date.parse(q.peer_at)<=Date.parse(q.hk_at) && now<Date.parse(q.hk_expires_at) &&
          now<Date.parse(q.peer_expires_at) && now<Date.parse(q.modified_at)+48*3600000)) return false;
    return full(q.hk)&&full(q.peer)&&full(q.odds)&&keys.every(k=>q.odds[k]>1 && m.prices?.HAD?.[k]===q.odds[k]);
  };
  const raw=q=>full(q.median)&&full(q.best)&&full(q.price_gap)&&finite(q.peer_margin);
  const model=({m,q},id)=>!blockedLine(m,id,'odds') && q.models?.[id];
  let rows=[], version=null, selected=saved?.controls?.['gap-match']||'', focus;
  const group=$('gap-group');
  const stat=(label,score,note)=>'<div><small>'+label+'</small><strong>'+score+'</strong><span>'+note+'</span></div>';
  function grid(id,columns,entries) {
    $(id).innerHTML=table(columns,entries,'gap-table');
    for (const td of $(id).querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
  }
  function drawOptions(pool) {
    const byPrice=group.querySelector('[aria-pressed=true]').dataset.basis==='price';
    const bins=byPrice?[['低於 2',1,2],['2 至 <4',2,4],['4 或以上',4,Infinity]]:Object.entries(names).map(([k,label])=>[label,k]);
    const options=pool.flatMap(({q})=>keys.map(k=>({q,k})));
    const entries=bins.map(([label,j,end])=>{
      const items=options.filter(({q,k})=>byPrice?q.odds[k]>=j&&q.odds[k]<end:k===j);
      const available=items.filter(({q})=>raw(q));
      const mean=fn=>avg(items.map(({q,k})=>fn(q,k)));
      const price=key=>avg(available.map(({q,k})=>q[key][k]));
      return row(esc(label),[count(items.length),number(mean((q,k)=>q.odds[k])),number(price('median')),
        sign(price('price_gap')),number(price('best')),pct(mean((q,k)=>q.hk[k]),2),pct(mean((q,k)=>q.peer[k]),2),
        pp(mean((q,k)=>q.hk[k]-q.peer[k])),signed(mean((q,k)=>q.odds[k]*q.peer[k]-1),2)]);
    });
    grid('gap-options',[byPrice?'馬會賠率':'選項','項數','馬會價','海外中位','價差','海外最高','馬會去水','海外去水','差距（百分點）','海外機率估算'],entries);
    const models=ids.map(id=>{
      const pairs=pool.map(r=>({q:r.q,a:model(r,id)})).filter(({a})=>finite(a?.edge)&&full(a.p)&&keys.includes(a.pick));
      const both=pairs.filter(({q})=>raw(q));
      const diffs=both.map(({q,a})=>a.p[a.pick]*q.price_gap[a.pick]);
      const below=both.filter(({a},i)=>a.edge<threshold && a.edge-diffs[i]>=threshold).length;
      return row(id,[...(selected?[esc(names[pairs[0]?.a.pick]||'—')]:[count(pairs.length)]),
        pairs.length?count(pairs.filter(({a})=>a.edge>=threshold).length):'—',
        signed(avg(pairs.map(({a})=>a.edge)),2),signed(avg(both.map(({a},i)=>a.edge-diffs[i])),2),
        pp(avg(diffs)),both.length?count(below):'—']);
    });
    grid('gap-models',['版本',selected?'最高估算項':'配對場數','馬會達標','馬會估算','海外中位估算','差距（百分點）','換價才達標'],models);
    $('gap-source').textContent=(gap.note||'馬會比例去水機率與海外冪次去水機率比較。')+
      '各欄按組內可用資料取平均。海外機率估算按馬會原價乘海外去水機率減一。';
    $('gap-method').textContent='每線每場先按馬會報價選出估算淨回報最高的主客和選項，再以同一機率、同一選項改用海外中位價，達標門檻為 '+signed(threshold,0)+
      '。換價才達標指原價未達門檻、換價後達標的場數。只列有資料的有賠率線，屬賽前價格比較，不代表已實現 ROI。';
  }
  function render() {
    const pool=selected?rows.filter(r=>r.id===selected):rows;
    $('gap-count').textContent='有效配對 '+count(rows.length)+' / '+count(list.length)+' 場';
    detail.hidden=!pool.length;
    $('gap-options').replaceChildren();
    $('gap-models').replaceChildren();
    $('gap-times').textContent='';
    if (!pool.length) {
      $('gap-summary').innerHTML=dash('所選報價已過期或未能核實，暫停價差試算。');
      return;
    }
    const set=pool.map(r=>r.q), paired=set.filter(raw);
    const margin=key=>avg(paired.map(q=>q[key]));
    const gapMargin=avg(paired.map(q=>q.hk_margin-q.peer_margin));
    const prices=paired.flatMap(q=>Object.values(q.price_gap));
    const cheaper=prices.filter(x=>x<0).length;
    const lag=avg(set.map(q=>q.lag_minutes));
    $('gap-summary').innerHTML='<div class="stat-strip">'+[
      stat('馬會水位',pct(margin('hk_margin'),2),count(paired.length)+' 場有逐家原價'),
      stat('海外水位',pct(margin('peer_margin'),2),'每場取莊家中位數'),
      stat('水位差距',pp(gapMargin),'馬會減海外 · 百分點'),
      stat('馬會價低於海外中位',prices.length?count(cheaper)+' / '+count(prices.length):'—','按主、和、客分開比較')
    ].join('')+'</div>';
    const q=set[0];
    $('gap-times').textContent=(selected?'海外檔更新 '+time(q.modified_at)+'　海外擷取 '+time(q.peer_at)+'　馬會擷取 '+time(q.hk_at)+'。':
      '比較有效的主客和報價，不跟隨上方賽事篩選。')+(finite(lag)?'兩邊擷取'+(selected?'':'平均')+'相差 '+number(lag,1)+' 分鐘。':'')+
      '各家更新時間不同，不保證能同步取得報價。';
    drawOptions(pool);
  }
  function link(m,enabled) {
    focus=enabled?String(m.id):null;
    $('peer-gap').hidden=!focus||!rows.some(r=>r.id===focus);
  }
  function refresh() {
    const kept=list.filter(fresh);
    const next=kept.map(r=>r.id+':'+ids.filter(id=>model(r,id)).join('.')).join('|');
    if (version===next) return;
    rows=kept;
    version=next;
    const missing=selected&&!rows.some(r=>r.id===selected);
    picker.innerHTML=option('','全部有效配對')+(missing?option(selected,'所選賽事未有有效報價'):'')+rows.map(({m,id})=>
      option(id,teamName(m,'home')+' 對 '+teamName(m,'away'))).join('');
    picker.value=selected;
    $('peer-gap').hidden=!focus||!rows.some(r=>r.id===focus);
    render();
  }
  picker.onchange=()=>{ selected=picker.value; render(); };
  group.onclick=e=>{
    if (!e.target.dataset.basis) return;
    for (const b of group.children) b.setAttribute('aria-pressed',String(b===e.target));
    render();
  };
  $('peer-gap').onclick=()=>{
    refresh();
    if (!rows.some(r=>r.id===focus)) return;
    picker.value=selected=focus;
    detail.open=true;
    render();
    outer.scrollIntoView({block:'start'});
    picker.focus({preventScroll:true});
  };
  refresh();
  return {refresh,link};
};

;
/* Same-game presets are payable as a single outcome. Never multiply component prices. */
;(function (root) {
  'use strict';
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pct=p=>Number.isFinite(p)?(p*100).toFixed(Math.abs(p)<.01?2:1)+'%':'—';
  const signed=p=>(p>0?'+':'')+pct(p);
  const money=p=>Number.isFinite(p)?(p>=0?'+':'−')+'$'+Math.abs(p).toFixed(2):'—';
  const date=x=>Date.parse(x);
  const hk=x=>new Date(date(x)+28800000).toISOString().slice(5,16).replace('T',' ');
  const label=m=>(m.home_ch||m.home)+' 對 '+(m.away_ch||m.away);
  const valid=t=>Number.isFinite(t)&&t>0&&t<=1;
  const lines=['odds','sport'];
  const labels={odds:'有賠率',sport:'無賠率'};
  const size=12;
  const timeOk=(m,now)=>m.same_game?.source==='HKJC' && m.same_game?.schema==='SG1' &&
    date(m.captured_at)<=date(m.same_game.captured_at) && date(m.same_game.captured_at)<=now &&
    now<Math.min(date(m.kickoff),date(m.expires_at),date(m.same_game.expires_at),date(m.captured_at)+900000);
  function score(m,o,now) {
    if (!timeOk(m,now)||!(date(o.updated_at)<=date(m.same_game.captured_at)&&now<date(o.expires_at))||
        !Number.isFinite(o.price)||o.price<=1) return;
    const stats={};
    const reference=m.same_game.version==='F19';
    for(const line of lines) {
      const e=o[line];
      if ((reference&&line==='odds')||!valid(e?.p)||!o.legs?.length||e.marginals?.length!==o.legs.length) continue;
      if (!e.marginals.every(v=>valid(v)&&v>=e.p-1e-7)) continue;
      stats[line]={p:e.p,ev:e.p*o.price-1};
    }
    const complete=!!(stats.odds && stats.sport);
    const both=complete?Math.min(stats.odds.ev,stats.sport.ev):null;
    const chance=complete?Math.min(stats.odds.p,stats.sport.p):null;
    // Baseline goal and corner paths can share match conditions. Do not
    // promote an apparent edge that requires independence across families.
    const qualifies=!reference&&!o.cross&&complete&&both>=.05;
    const advice=qualifies?'雙線候選':!stats.odds&&!stats.sport?'只列原價':
      reference?'往績試算':o.cross?'跨類試算':!complete?'缺一線':'觀望';
    return {m,o,stats,complete,both,chance,qualifies,advice};
  }
  const opt=(v,t)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
  function drawLine(row,line) {
    const x=row.stats[line];
    if (!x) return '<div class="sg-metric '+line+'"><b>'+labels[line]+'</b><span>未有估算</span></div>';
    return '<div class="sg-metric '+line+'"><b>'+labels[line]+'</b><span>機率 <strong>'+pct(x.p)+'</strong></span>'+
      '<span>預計 ROI <strong class="'+(x.ev>=0?'pos':'neg')+'">'+signed(x.ev)+'</strong></span>'+
      '<span>每 $10 <strong>'+money(10*x.ev)+'</strong></span></div>';
  }
  function detail(row) {
    const {m,o,stats}=row;
    const note=o.reason==='player'?'含指定球員入球，暫缺可核實的球員入球模型。':
      o.reason?'個別關次未能完整核實。':!stats.sport&&!stats.odds?'未有足夠資料估計全部關次。':
      m.same_game.version==='F19'?'球隊往績試算。馬會單項去水價不足以估計完整路徑。':
      o.cross?'入球與角球分開估計，兩類之間暫假設獨立。只供研究。':'';
    let body='';
    for (const line of lines) if(stats[line]) {
      const d=o[line],delta=(d.p-d.independent)*100;
      body+='<div class="sg-detail '+line+'"><b>'+labels[line]+'</b>'+
        '<span>各關機率按原序為 '+d.marginals.map(pct).join('、')+'。假設獨立時為 '+pct(d.independent)+
        '，聯合估計 '+pct(d.p)+'，相差 '+(delta>0?'+':'')+delta.toFixed(2)+' 個百分點。</span>'+
        '<span>公平賠率 '+(1/d.p).toFixed(2)+' · 預計 ROI 達 +5% 所需賠率 '+(Math.ceil(105/d.p-1e-8)/100).toFixed(2)+'</span></div>';
    }
    const id='sgd-'+encodeURIComponent([m.id,o.key,o.name_ch].join('|'));
    return '<article class="sg-row">'+
      '<div class="sg-item"><div class="sg-meta"><b>'+esc(m.front_id)+'</b> · '+hk(m.kickoff)+' · '+esc(m.same_game.version)+' · '+esc(o.key)+'</div>'+
      '<button type="button" class="text" data-sg-match="'+esc(m.id)+'">'+esc(label(m))+' ↗</button>'+
      '<div class="sg-desc">'+esc(o.name_ch).replaceAll(' &amp; ',' <em>＋</em> ')+'</div></div>'+
      '<div class="sg-price"><span>馬會組合賠率</span><strong>'+o.price.toFixed(2)+'</strong><span>打和 '+pct(1/o.price)+'</span></div>'+
      '<div class="sg-prob">'+lines.map(t=>drawLine(row,t)).join('')+'</div>'+
      '<div class="sg-outcome"><b class="'+(row.qualifies?'pass':'')+'">'+row.advice+'</b></div>'+
      (note?'<p class="sg-note">'+note+'</p>':'')+
      '<details id="'+esc(id)+'"><summary>'+(body?'拆解聯合機率':'報價資料')+' · '+hk(m.same_game.captured_at).slice(-5)+' 擷取</summary>'+
      body+'<p>香港時間 '+hk(m.same_game.captured_at)+' 擷取 · 最遲 '+hk(m.same_game.expires_at)+' 失效。每 $10 欄為模型平均淨盈虧。</p></details></article>';
  }
  function create(matches,open,settings={}) {
    const fixture=$('sg-fixture'),filter=$('sg-filter'),sort=$('sg-order');
    const list=$('sg-rows'), today=()=>Date.now();
    const games=matches.filter(m=>m.same_game?.offers?.length && Number.isFinite(date(m.kickoff)))
      .sort((a,b)=>date(a.kickoff)-date(b.kickoff));
    let page=settings.page||0, next=0;
    fixture.innerHTML=opt('','全部場次')+games.map(m=>opt(m.id,[m.front_id,hk(m.kickoff),label(m)].filter(Boolean).join(' · '))).join('');
    for (const el of [fixture,filter,sort]) {
      if (settings[el.id]!==undefined && [...el.options].some(o=>o.value===settings[el.id])) el.value=settings[el.id];
      el.onchange=()=>{page=0;draw();};
    }
    function draw() {
      const now=today(),rows=[];
      next=Infinity;
      let stale=0,events=0;
      for (const m of games) {
        if (fixture.value&&String(m.id)!==fixture.value) continue;
        if (!timeOk(m,now)) { stale++;continue; }
        next=Math.min(next,date(m.expires_at),date(m.kickoff),date(m.same_game.expires_at),date(m.captured_at)+900000);
        const group=m.same_game.offers.map(o=>score(m,o,now)).filter(Boolean);
        if (group.length) {events++;rows.push(...group);}
      }
      const shown=rows.filter(r=>({both:r.qualifies,priced:r.complete,missing:!r.complete,
        two:r.o.legs?.length===2,three:r.o.legs?.length===3,all:true})[filter.value]);
      if (sort.value!=='date') {
        const key=sort.value;
        const val=r=>(key==='both'||key==='chance'?r[key]:r.stats[key]?.ev)??-Infinity;
        shown.sort((a,b)=>val(b)-val(a));
      }
      const pages=Math.ceil(shown.length/size);
      page=Math.max(0,Math.min(page,pages-1));
      const complete=rows.filter(t=>t.complete).length,good=rows.filter(t=>t.qualifies).length;
      $('sg-overview').innerHTML='<div><strong>'+events+'</strong> 場 · <strong>'+rows.length+'</strong> 組在售 · '+complete+
        ' 組有雙線 · <strong>'+good+'</strong> 組入選'+(stale?' · 已隱藏 '+stale+' 場過期報價':'')+'</div>'+
        '<p>同場各關按同一條半場至全場比賽路徑計算。兩線預計 ROI 均達 +5% 才列候選。涉及入球與角球兩類的組合、F19 及缺資料項目只作參考。尚未驗證可獲利。</p>';
      list.innerHTML=shown.slice(page*size,(page+1)*size).map(detail).join('')||
        '<p class="blank">'+(rows.length?'沒有符合篩選的組合，請更改篩選條件。':'這個範圍暫無有效同場過關報價。可切換至全部賽事或稍後更新。')+'</p>';
      $('sg-pages').hidden=pages<=1;
      $('sg-page').textContent=(page+1)+' / '+pages+'　共 '+shown.length+' 組';
      $('sg-prev').disabled=page<=0;
      $('sg-next').disabled=page+1>=pages;
    }
    list.onclick=e=>{const b=e.target.closest('[data-sg-match]');if (b) open(b.dataset.sgMatch);};
    for(const [id,n] of [['sg-prev',-1],['sg-next',1]]) $(id).onclick=()=>{
      page+=n;draw();$('offers').scrollIntoView({block:'start'});
    };
    return {draw,select(id){fixture.value=id||'';filter.value='all';sort.value='date';page=0;},
      check(){if(today()>=next)draw();},
      state(){return {page,[filter.id]:filter.value,[fixture.id]:fixture.value,[sort.id]:sort.value};}};
  }
  root.PitchSameGame={create,score};
})(typeof window==='undefined'?globalThis:window);

;
/* HKJC football pre-match cross-fixture all-ups.
 * No clock, account, network, state or DOM access. Pass the quote check time.
 */
(function (root, init) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = init();
  else root.PitchAccumulator = init();
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  const grades = ['win', 'half_win', 'push', 'half_loss', 'loss'];
  const handicaps = new Set(['HDC', 'FHH', 'CHD', 'FHC']);
  const totals = new Set('HIL FHL CHL FCH HLH HLA FLH FLA CHH CHA CFH CFA'.split(' '));
  const had = ['H', 'D', 'A'];
  const scores = ['HO0', 'HO1', 'AO0', 'AO1', 'DO'];
  for (let h=0; h<=5; ++h) for (let a=0; a<=5; ++a)
    if (Math.min(h,a)<=2 || h===3 && a===3) scores.push(h+':'+a);
  const simple = {
    HAD:had, FHA:had, FTS:['H','A','N'], HFT:had.flatMap(h=>had.map(a=>h+a)),
    TTG:['0','1','2','3','4','5','6','7+'], OOE:['O','E'], CRS:scores, FCS:scores
  };
  const object = x => !!x && typeof x==='object' && !Array.isArray(x);
  const prob = x => Number.isFinite(x) && x>=0 && x<=1;
  const sum = xs => xs.reduce((a,b)=>a+b,0);
  const maxAge = 15*60000;
  const threshold = 0.05;
  const stakeLimit = 50000, dailyLimit = 500000;
  const cap = n => n>=6 ? 10000000 : 5000000;
  const time = t => typeof t==='string' && /(?:Z|[+-]\d\d:\d\d)$/.test(t) ? Date.parse(t) : NaN;

  function sides(market) {
    if (typeof market!=='string') return [];
    if (Object.hasOwn(simple,market)) return simple[market].slice();
    const parts = /^([A-Z]+):(-?\d+(?:\.(?:25|5|75))?)$/.exec(market);
    if (!parts) return [];
    const [,code,s] = parts, x = Number(s);
    if (String(x)!==s || Math.abs(x)>100) return [];
    if (code==='HHA' && Number.isInteger(x)) return had.slice();
    if (handicaps.has(code)) return ['H','A'];
    return totals.has(code) && x>=0 ? ['O','U'] : [];
  }
  function supports(market, side) {
    const keys = sides(market);
    return side===undefined ? keys.length>0 : keys.includes(side);
  }
  function validPrice(q) {
    if (!Number.isFinite(q) || q<=1) return false;
    const u = Math.round(q*1e6);
    return Number.isSafeInteger(u) && u>1e6 && Math.abs(u/1e6-q)<=4*Number.EPSILON*q;
  }
  function complete(keys, book) {
    return keys.length>0 && object(book) && Object.keys(book).length===keys.length &&
      keys.every(k=>Object.hasOwn(book,k));
  }
  function validBook(market, prices) {
    const keys = sides(market);
    return complete(keys, prices) && keys.every(k=>validPrice(prices[k]));
  }

  // Integer scores imply at most one possible partial grade on a fixed side.
  // Its direction reverses for away/under and for handicaps vs totals.
  function middle(market, side) {
    const [code,raw] = market.split(':');
    if (!handicaps.has(code) && !totals.has(code)) return null;
    const q = Number(raw)*4*(side==='H' || side==='U' ? 1 : -1);
    return ['push','half_win',null,'half_loss'][(q%4+4)%4];
  }
  function vector(market, side, value) {
    const mid = middle(market,side);
    const g = value?.grades ?? value;
    if (object(g) && (Object.hasOwn(g,'win') || value?.grades!==undefined)) {
      const code = market.split(':')[0];
      if (!handicaps.has(code) && !totals.has(code)) return null;
      if (!grades.every(k=>prob(g[k]) && (k==='win' || k==='loss' || k===mid || g[k]===0))) return null;
      const total = sum(grades.map(k=>g[k]));
      if (Math.abs(total-1)>1e-6) return null;
      return grades.map(k=>g[k]/total);
    }
    const p = object(value) ? value.p : value;
    return !mid && prob(p) ? [p,0,0,0,1-p] : null;
  }
  function validProbabilities(market, dist) {
    const keys = sides(market);
    if (!complete(keys,dist)) return false;
    const rows = keys.map(k=>vector(market,k,dist[k]));
    if (rows.some(row=>!row)) return false;
    if (keys.length===2) return rows[0].every((p,i)=>Math.abs(p-rows[1][4-i])<=1e-6);
    return Math.abs(sum(rows.map(row=>row[0]))-1)<=1e-6;
  }

  // Each digit specifies a subset size included in the official system.
  // For instance 3x4 is 23 (three doubles and one treble), not four trebles.
  const systems = {
    2:['2','12'],
    3:['3','2','23','12','123'],
    4:['4','3','34','2','12','234','123','1234'],
    5:['5','4','45','2','12','345','23','123','2345','1234','12345'],
    6:['6','5','56','2','3','12','456','23','123','3456','234','1234','23456','12345','123456'],
    7:['7','6','67','5','4','234567','1234567'],
    8:['8','7','78','6','5','4','2345678','12345678']
  };
  function choose(n,k) {
    let x=1;
    for (let i=1;i<=k;++i) x=x*(n+1-i)/i;
    return x;
  }
  const formulas = new Map();
  for (const [count,systemsForCount] of Object.entries(systems)) {
    const n = Number(count);
    for (const s of systemsForCount) {
      const sizes = [...s].map(Number);
      const bets = sum(sizes.map(k=>choose(n,k)));
      formulas.set(n+'x'+bets, {n, sizes, bets});
    }
  }
  function limits(legs) {
    const rows = Array.isArray(legs) ? legs : [];
    const codes = rows.map(l=>String(l?.market).split(':')[0]);
    const maxLegs = codes.some(c=>['CRS','FCS','HFT'].includes(c)) ? 6 : 8;
    const minStake = codes.some(c=>c==='HDC' || c==='FHH') ? 200 : 10;
    const singles = rows.every(l=>l?.single===true);
    const list = [];
    if (rows.length<=maxLegs) for (const [key,info] of formulas)
      if (info.n===rows.length && (singles || !info.sizes.includes(1))) list.push(key);
    return {minStake,maxStake:stakeLimit,maxLegs,formulas:list,payoutLimit:cap(rows.length)};
  }

  // Decimal odds have at most six places. An extra factor of two represents
  // the split stake exactly. Round each complete sub-bet once, to HK$0.10.
  const scale = 2000000n;
  const denominators = Array.from({length:9},(_,i)=>scale**BigInt(i));
  function factor(price,outcome) {
    const win = 2n*BigInt(Math.round(price*1e6));
    switch (outcome) {
      case 'win': return win;
      case 'half_win': return (win+scale)/2n;
      case 'push': case 'void': return scale;
      case 'half_loss': return scale/2n;
      case 'loss': return 0n;
    }
  }
  const roundTenths = (amount,k) => (amount+denominators[k]/2n)/denominators[k];

  // Sum all winning combinations on a known result or on the all-win path.
  function cash(factors,unit,sizes) {
    let total = 0n, over = false;
    function visit(i,size,amount) {
      if (i===factors.length) {
        if (!sizes.includes(size)) return;
        const value = roundTenths(amount,size);
        if (amount>BigInt(cap(size)*10)*denominators[size]) over=true;
        total+=value;
        return;
      }
      visit(i+1,size,amount);
      if (factors[i]) visit(i+1,size+1,amount*factors[i]);
    }
    visit(0,0,BigInt(unit*10));
    return {payout:total<=BigInt(Number.MAX_SAFE_INTEGER) ? Number(total)/10 : null,over};
  }

  // Index each independent event by loss=0, full win=1, and if applicable
  // a partial grade=2. Each sub-bet's payoff is initially written once with
  // its omitted legs at 0. Sum over omitted legs to obtain the whole ticket
  // on every joint outcome. This preserves shared results across sub-bets.
  function payoutTable(legs,unit,sizes) {
    const axes = legs.map(l=>{
      const mid = middle(l.market,l.side);
      const values = [0n,factor(l.price,'win')];
      if (mid) values.push(factor(l.price,mid));
      return {mid,values};
    });
    let cells=1;
    for (const a of axes) {a.stride=cells; cells*=a.values.length;}
    const tenths = new Float64Array(cells);
    function fill(i,pos,size,amount) {
      if (i===axes.length) {
        if (sizes.includes(size)) tenths[pos]=Number(roundTenths(amount,size));
        return;
      }
      const a=axes[i];
      fill(i+1,pos,size,amount);
      for (let j=1;j<a.values.length;++j) fill(i+1,pos+j*a.stride,size+1,amount*a.values[j]);
    }
    fill(0,0,0,BigInt(unit*10));
    for (const {stride,values} of axes) {
      const width = stride*values.length;
      for (let i=0;i<cells;i+=width) for (let base=i;base<i+stride;++base)
        for (let j=1;j<values.length;++j) tenths[base+j*stride]+=tenths[base];
    }
    return {axes,tenths};
  }

  function analyse(legs,line,table,stake,trial) {
    const vectors = legs.map(l=>vector(l.market,l.side,l[line]));
    if (vectors.some(v=>!v)) return null;
    const {axes,tenths}=table;
    const weights = new Float64Array(tenths.length);
    weights[0]=1;
    let fullWin=1;
    for (let i=0;i<axes.length;++i) {
      const {mid,stride}=axes[i], v=vectors[i];
      fullWin*=v[0];
      for (let j=0;j<stride;++j) {
        const p=weights[j];
        weights[j+stride]=p*v[0];
        if (mid) weights[j+2*stride]=p*v[grades.indexOf(mid)];
        weights[j]=p*v[4];
      }
    }
    const outcomes = new Map();
    for (let i=0;i<weights.length;++i) if (weights[i]>0)
      outcomes.set(tenths[i],(outcomes.get(tenths[i])||0)+weights[i]);
    const total = sum([...outcomes.values()]);
    const distribution = [...outcomes].sort((a,b)=>a[0]-b[0])
      .map(([t,p])=>({p:p/total,payout:t/10}));
    let profit=0,even=0,loss=0,expectedPayout=0;
    for (const {p,payout} of distribution) {
      if (payout>stake) profit+=p;
      else if (payout===stake) even+=p;
      else loss+=p;
      expectedPayout+=p*payout;
    }
    const expectedProfit=expectedPayout-stake, roi=expectedProfit/stake;
    return {fullWin,profit,even,loss,wipeout:(outcomes.get(0)||0)/total,expectedPayout,expectedProfit,
      roi,qualifies:!trial && roi>=threshold-1e-12,distribution};
  }

  function check(legs,options) {
    const spec=limits(legs);
    const out={...spec,ok:false,odds:null,sport:null,capped:false};
    const fail=(error,message)=>({...out,error,message});
    if (!Array.isArray(legs) || legs.length<2) return fail('legs','請選至少兩場不同球賽。');
    if (legs.length>spec.maxLegs) return fail('legs','此組合最多可選 '+spec.maxLegs+' 場。');
    const now=options?.now;
    if (!Number.isFinite(now)) return fail('time','缺少報價核對時間。');
    const ids=new Set();
    let until=Infinity;
    for (const leg of legs) {
      if (!leg || !(typeof leg.id==='string' && leg.id.trim() || Number.isSafeInteger(leg.id)))
        return fail('id','無法識別場次。');
      const id=String(leg.id).trim();
      if (ids.has(id)) return fail('duplicate','每場只可選一項，同場過關不能再串場。');
      ids.add(id);
      if (leg.allUp===false || leg.all_up===false || leg.sameGame || !sides(leg.market).includes(leg.side))
        return fail('market','選項不適用於普通多場過關。');
      if (leg.quoted===false || !validPrice(leg.price) || leg.prices!==undefined &&
          (!validBook(leg.market,leg.prices) || leg.prices[leg.side]!==leg.price))
        return fail('price','報價缺漏或已變動，請重新核對。');
      const captured=time(leg.captured_at);
      until=Math.min(until,time(leg.expires_at),time(leg.kickoff),captured+maxAge);
      if (!(captured<=now && now<until))
        return fail('stale','報價未生效、已逾時或賽事已開始。');
    }
    const formula=options?.formula ?? legs.length+'x1';
    if (!spec.formulas.includes(formula)) return fail('formula','此組合不適用於所選公式，含單注須確認每場可售。');
    const {bets,sizes}=formulas.get(formula);
    const unitStake=options?.stake===undefined ? spec.minStake : options.stake;
    Object.assign(out,{formula,bets,sizes:sizes.slice(),expiresAt:until});
    if (!Number.isSafeInteger(unitStake) || unitStake<spec.minStake || unitStake>stakeLimit)
      return fail('stake','每注請輸入 HK$'+spec.minStake+' 至 HK$50,000 的整數金額。');
    const stake=unitStake*bets;
    Object.assign(out,{stake,unitStake});
    if (stake>dailyLimit) return fail('total','總額已超過每戶每日 HK$500,000 上限。');
    const allWin=cash(legs.map(l=>factor(l.price,'win')),unitStake,sizes);
    // Apply the published per-bet limit to each sub-bet. Also screen the
    // whole system conservatively, as the actual offer may be more limited.
    const capped=allWin.over || allWin.payout===null || allWin.payout>spec.payoutLimit;
    Object.assign(out,{fullOdds:legs.reduce((x,l)=>x*l.price,1),maxPayout:allWin.payout,capped});
    if (capped) return fail('payout','預計派彩超出試算上限，不能列為候選。');
    const trial=legs.some(l=>l.version==='F19' || l.scope==='other' || l.trial===true || l.verified===false);
    return {...out,ok:true,error:null,message:'',trial};
  }

  function evaluate(legs,options) {
    const result=check(legs,options);
    if (!result.ok) return result;
    const table=payoutTable(legs,result.unitStake,result.sizes);
    for (const line of ['odds','sport']) result[line]=analyse(legs,line,table,result.stake,result.trial);
    return result;
  }

  // Use the original pre-match check time and the official status of each
  // specific market. A missing or postponed result cannot imply a refund.
  function settle(legs,outcomes,options) {
    const result=check(legs,options);
    if (!result.ok) return result;
    const statuses=legs.map((leg,i)=>Array.isArray(outcomes) ? outcomes[i] : outcomes?.[leg.id]);
    if (statuses.some((k,i)=>k!=null && !['win','loss','void','pending',middle(legs[i].market,legs[i].side)].includes(k)))
      return {...result,ok:false,error:'outcome',message:'賽果與所選盤線不符。'};
    if (statuses.some(k=>k==null || k==='pending'))
      return {...result,status:'pending',payout:null,profit:null,roi:null};
    const {payout}=cash(legs.map((l,i)=>factor(l.price,statuses[i])),result.unitStake,result.sizes);
    const profit=payout-result.stake;
    return {...result,status:statuses.every(k=>k==='void')?'void':'settled',
      payout,profit,roi:profit/result.stake};
  }

  return Object.freeze({sides,supports,validBook,validProbabilities,limits,evaluate,settle});
});

;
// Shared, in-memory paper accumulator. Parent owns the tab, feed and refresh.
// PitchBuilder.mount(element, rawFootball, {engine?, now?, blocked?, onRefresh?})
// Repeated mounts on one element reuse its selection. Call destroy() on lock.
;(function (global, factory) {
  'use strict';
  const api = factory(global);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.PitchBuilder = api;
})(typeof window === 'undefined' ? globalThis : window, function (global) {
  'use strict';
  const instances = new WeakMap();
  const markets = {
    HAD:'主客和',HHA:'讓球主客和',HDC:'讓球',HIL:'入球大細',CRS:'波膽',TTG:'總入球',
    HFT:'半全場',OOE:'入球單雙',FTS:'第一隊入球',FHA:'半場主客和',FHH:'半場讓球',
    FHL:'半場入球大細',FCS:'半場波膽',HLH:'主隊入球大細',HLA:'客隊入球大細',
    FLH:'半場主隊入球大細',FLA:'半場客隊入球大細',CHL:'角球大細',FCH:'半場角球大細',
    CHD:'角球讓球',FHC:'半場角球讓球',CHH:'主隊角球大細',CHA:'客隊角球大細',
    CFH:'半場主隊角球大細',CFA:'半場客隊角球大細'
  };
  const names = {H:'主勝',D:'和局',A:'客勝',O:'大',U:'細',N:'無入球',HO0:'主其他 · 客無入球',
    HO1:'主其他 · 客有入球',AO0:'客其他 · 主無入球',AO1:'客其他 · 主有入球',DO:'其他和局'};
  const handicap = new Set(['HDC','FHH','CHD','FHC']);
  const rank = Object.keys(markets);
  const finite = Number.isFinite;
  const esc = x => String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = x => finite(x)?(x<0?'−':'')+'HK$'+Math.abs(x).toLocaleString('en-US',{
    minimumFractionDigits:Number.isInteger(x)?0:2,maximumFractionDigits:2}):'—';
  const signed = x => (x>0?'+':'')+x;
  const pct = (x,sign=false) => finite(x)?(sign&&x>0?'+':'')+(x*100).toFixed(1)+'%':'—';
  const price = x => finite(x)?x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6}):'—';
  const when = x => typeof x==='string' && /(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
  const hk = t => finite(t)?new Date(t+28800000).toISOString().slice(5,16).replace('T',' '):'—';
  const family = k => k.split(':')[0];
  const version = m => m.scope==='other'||m.group==='other'?'F19':m.group==='extended'?'F7':'F1';
  const teams = m => (m.home_ch||m.home||'主隊')+' 對 '+(m.away_ch||m.away||'客隊');
  const caption = m => [m.front_id,m.tournament_ch||m.league,hk(when(m.kickoff))].filter(Boolean).join(' · ');
  const identity = m => JSON.stringify([String(m.id),m.front_id,m.home_id||m.home||m.home_ch,
    m.away_id||m.away||m.away_ch,m.league,when(m.kickoff),version(m)]);
  const keyOf = leg => leg.market+'|'+leg.side;
  const norm = x => String(x).normalize('NFD').toLowerCase().replace(/[\s\u0300-\u036f]/g,'');
  const opt = (key,text,selected) => '<option value="'+esc(key)+'"'+(key===selected?' selected':'')+'>'+esc(text)+'</option>';
  const action = (name,label,attrs='',cls='') => '<button type="button" data-pb="'+name+'" class="'+cls+'" '+attrs+'>'+label+'</button>';
  const lineLabel = k => {
    const [kind,n] = k.split(':');
    return n==null ? markets[kind]||kind : (markets[kind]||kind)+' '+
      (handicap.has(kind)||kind==='HHA'?'主 '+signed(+n):n);
  };
  function sideLabel(leg) {
    const kind=family(leg.market), s=leg.side;
    const rivals={H:'主',D:'和',A:'客'};
    if (kind==='HFT') return rivals[s[0]]+'／'+rivals[s[1]];
    if (kind==='TTG') return s==='7+'?'7 球或以上':s+' 球';
    if (kind==='FTS') return {H:'主隊',A:'客隊',N:'無入球'}[s]||s;
    if (kind==='OOE') return s==='O'?'單':'雙';
    if (handicap.has(kind)) return rivals[s]+' '+signed((s==='H'?1:-1)*Number(leg.market.split(':')[1]));
    return names[s]||s;
  }
  const pickLabel = leg => (handicap.has(family(leg.market)) ? markets[family(leg.market)] : lineLabel(leg.market))+
    ' · '+sideLabel(leg);
  const expiry = m => Math.min(when(m.kickoff),when(m.expires_at),when(m.captured_at)+900000);
  function unavailable(m,now) {
    if (!m) return '已不在最新賽程';
    if (when(m.kickoff)<=now) return '賽事已開賽';
    if (m.quoted===false) return '未有馬會報價';
    if (m.allUp===false || m.all_up===false || m.sameGame) return '不適用於跨場過關';
    if (m.status && !/^賽前|^PREEVENT$/.test(m.status) || Object.keys(m.actual||{}).length) return '並非賽前賽程';
    if (!(when(m.captured_at)<=now && now<expiry(m))) return '報價已失效';
    return '';
  }
  function metric(leg,line) {
    const q=leg[line];
    if (finite(q)) return {p:q,roi:q*leg.price-1};
    if (q && finite(q.win)) return {p:q.win,roi:(q.win+q.half_win/2)*(leg.price-1)-q.loss-q.half_loss/2};
    return {p:null,roi:null};
  }
  // Keep the market's complete book separate from both model distributions.
  // Even when prices exist, a missing line or model stays unavailable.
  function catalogue(m,engine,now,blocked=()=>false) {
    const out = new Map(), rejected = new Set();
    if (!engine || unavailable(m,now)) return out;
    const v=version(m), forecast=v==='F1'?m:m.versions?.[v];
    const exclude = Object.fromEntries(['odds','sport'].map(l=>[l,blocked(m,v,l)===true]));
    function collect(k,book,split,alias) {
      if (!engine.validBook(k,book) || rejected.has(k)) return;
      const sides=engine.sides(k);
      if (!sides?.length || sides.some(s=>!engine.supports(k,s))) return;
      if (split && (!finite(split.line)||split.line!==Number(k.split(':')[1]))) return;
      if (out.has(k)) {
        const prior=out.get(k);
        if (prior.some(leg=>leg.price!==book[leg.side])) { out.delete(k); rejected.add(k); return; }
        if (!split) return;
      }
      const model=alias?forecast?.asian:forecast?.splits?.[k];
      const predictions = {};
      for (const line of ['odds','sport']) {
        if (exclude[line]) continue;
        const p=split ? (model?.line==null||model.line===split.line?model?.[line]:null) :
          (forecast?.predictions?.[line]??forecast?.[line])?.[k];
        if (p && engine.validProbabilities(k,p)) predictions[line]=p;
      }
      out.set(k,sides.map(side=>({id:String(m.id),market:k,side,price:book[side],prices:book,
        odds:predictions.odds?.[side]??null,sport:predictions.sport?.[side]??null,
        captured_at:m.captured_at,expires_at:m.expires_at,kickoff:m.kickoff,version:v,
        split:!!split,alias:!!alias})));
    }
    for (const [k,book] of Object.entries(m.prices||{})) collect(k,book);
    if (finite(m.asian?.line)) collect('HDC:'+m.asian.line,m.asian.prices,m.asian,true);
    for (const [k,bucket] of Object.entries(m.splits||{})) if (bucket) collect(k,bucket.prices,bucket);
    return new Map([...out].sort(([a],[b])=>rank.indexOf(family(a))-rank.indexOf(family(b)) ||
      Number(a.split(':')[1])-Number(b.split(':')[1])));
  }
  function conservative(leg) {
    const a=metric(leg,'odds'), b=metric(leg,'sport');
    if (!['F1','F7'].includes(leg.version) || !(a.roi>=.05-1e-12 && b.roi>=.05-1e-12)) return null;
    return {leg,p:Math.min(a.p,b.p),roi:Math.min(a.roi,b.roi)};
  }
  function recommend(groups,engine,stake,formula,now) {
    if (groups.length<2) return {message:'先選至少兩場。'};
    const legs=[];
    for (const {m,catalog,status} of groups) {
      if (status) return {message:'先處理已失效或待確認的盤口。'};
      if (version(m)==='F19') return {message:'不建議配搭。F19 僅供試算，未經驗證。'};
      const options=[...catalog.values()].flat().map(conservative).filter(Boolean)
        .sort((a,b)=>b.p-a.p || b.roi-a.roi);
      if (!options.length) return {message:'不建議配搭。'+(m.front_id||teams(m))+' 未有兩線預計 ROI 同達 +5% 的選項。'};
      const valid=options.filter(x=>{
        const limit=engine.limits([...legs,x.leg]);
        return limit.maxLegs>=groups.length && limit.minStake<=stake;
      });
      if (!valid.length) return {message:'不建議配搭。達標選項超出目前場數或每注金額限制。'};
      legs.push(valid[0].leg);
    }
    const result=engine.evaluate(legs,{stake,formula,now});
    if (!result.ok || !result.odds?.qualifies || !result.sport?.qualifies)
      return {message:result.message||'不建議配搭。整組未達雙線試算門檻。'};
    return {legs,result};
  }

  function mount(root,raw,options={}) {
    if (!root) throw Error('Missing PitchBuilder container');
    if (instances.has(root)) {
      const api=instances.get(root);
      api.update(raw,options);
      return api;
    }
    let data=raw, config={...options}, timer, next, active='', market='', filter='', stake='10', formula='';
    let note='', suggestion=null, current, destroyed=false, engine;
    const picks=new Map();
    root.classList.add('pitch-builder');
    const query = selector => root.querySelector(selector);
    const clock = () => (config.now||Date.now)();
    const amount = () => /^\d+$/.test(stake)?Number(stake):NaN;
    const source = () => (Array.isArray(data)?data:data?.matches)||[];
    function lookup(now) {
      const index=new Map(),games=[],fixtures=new Map();
      let change=Infinity;
      for (const m of source()) {
        if (!m?.kickoff || m.id==null) continue;
        const id=String(m.id);
        if (index.has(id)) index.set(id,null);
        else index.set(id,m);
        // Mobile IDs can be regenerated on a new publication. Never allow
        // the same official fixture under a second key on the same slip.
        if (m.front_id) {
          const key=JSON.stringify([m.front_id,when(m.kickoff)]);
          if (fixtures.has(key)) {
            index.set(fixtures.get(key),null);
            index.set(id,null);
          } else fixtures.set(key,id);
        }
      }
      for (const [id,m] of index) {
        if (!m) continue;
        if (when(m.captured_at)>now) change=Math.min(change,when(m.captured_at));
        if (unavailable(m,now)) continue;
        change=Math.min(change,expiry(m));
        const catalog=catalogue(m,engine,now,config.blocked);
        if (!catalog.size) continue;
        const name=[caption(m),teams(m),m.home,m.away].join(' ');
        games.push({m,id,catalog,search:norm(name)});
      }
      games.sort((a,b)=>when(a.m.kickoff)-when(b.m.kickoff)||a.id.localeCompare(b.id));
      const valid=new Map(games.map(g=>[g.id,g]));
      const selected=[];
      for (const [id,saved] of picks) {
        const row=valid.get(id), m=index.get(id);
        let status=unavailable(m,now), leg=null, confirm=false;
        const same=m && saved.identity===identity(m);
        if (!status && !same) status='場次資料有變，請移除後重選';
        if (!status && !row) status='未有完整報價';
        if (!status && when(m.captured_at)<saved.capture) status='快照較舊，等待新報價';
        if (!status && saved.leg) {
          const prior=saved.leg;
          leg=row.catalog.get(prior.market)?.find(l=>l.side===prior.side);
          if (!leg) {
            const alternatives=[...row.catalog.entries()].filter(([k])=>family(k)===family(prior.market));
            if (alternatives.length===1) leg=alternatives[0][1].find(l=>l.side===prior.side);
            if (!leg) status='原盤已停售，請重選';
          }
          if (leg && (leg.price!==prior.price || keyOf(leg)!==keyOf(prior) ||
              when(m.captured_at)>=saved.until)) saved.review=true;
          if (leg && saved.review) { status='盤口已更新'; confirm=true; }
        }
        if (!status) {
          saved.capture=when(m.captured_at);
          saved.until=expiry(m);
        }
        if (status && saved.leg) saved.review=true;
        selected.push({id,m:same?m:saved.m,leg,catalog:row?.catalog,status,confirm,saved});
      }
      return {index,games,valid,selected,change,now};
    }
    function setPick(game,leg) {
      const {id,m}=game;
      if (!picks.has(id) && picks.size>=8) { note='最多選八場，請先移除一場。'; return false; }
      if (!picks.has(id)) formula='';
      picks.set(id,{m,identity:identity(m),capture:when(m.captured_at),until:expiry(m),leg,review:false});
      return true;
    }
    function setActive(id,k) {
      active=id;
      const g=current.valid.get(id);
      const selected=picks.get(id)?.leg?.market;
      market=[k,selected,market,'HAD'].find(v=>g?.catalog.has(v))||g?.catalog.keys().next().value||'';
    }
    function results(groups) {
      const ready=groups.length>=2 && groups.every(x=>!x.status && x.leg);
      const legs=groups.map(x=>x.leg).filter(Boolean);
      const limits=engine.limits(legs);
      const formulas=ready?limits.formulas:[];
      const single=groups.length+'x1';
      if (!formula) formula=single;
      const result=ready?engine.evaluate(legs,{stake:amount(),formula,now:current.now}):null;
      return {ready,legs,limits,formulas,result,single};
    }

    function picker(games) {
      const game=games.find(g=>g.id===active);
      const chosen=picks.get(active);
      const selector='<div class="pb-filter"><input type="search" data-pb="search" autocomplete="off" aria-label="搜尋隊名、聯賽或場號" placeholder="搜尋隊名、聯賽或場號" value="'+esc(filter)+'">'+
        '<span>'+games.length+' 場</span></div>';
      if (!game) return selector+'<p class="pb-empty">'+(filter?'沒有相符賽事，請更改搜尋。':'暫無有效的賽前盤口。')+'</p>';
      const {m,catalog}=game;
      const keys=[...catalog.keys()], families=[...new Set(keys.map(family))];
      const lines=keys.filter(k=>family(k)===family(market));
      const cols=catalog.get(market)||[];
      const previously=current.selected.find(g=>g.id===active);
      const split=cols.some(l=>l.split);
      const choose='<select data-pb="fixture" aria-label="選擇賽事">'+games.map(g=>
        opt(g.id,(picks.has(g.id)?'✓ ':'')+[g.m.front_id,teams(g.m),hk(when(g.m.kickoff))].filter(Boolean).join(' · '),active)).join('')+'</select>';
      const heading='<div class="pb-fixture"><div><strong>'+esc(teams(m))+'</strong><small>'+esc(caption(m))+'</small></div>'+
        (chosen?action('next','下一場',next?'':'disabled','pb-light'):action('include','＋ 加入此場',picks.size>=8?'disabled':'','pb-light'))+'</div>';
      const menus='<div class="pb-markets"><select data-pb="family" aria-label="選擇玩法">'+
        families.map(k=>opt(k,markets[k]||k,family(market))).join('')+'</select>'+
        (market.includes(':')?'<select data-pb="market" aria-label="選擇盤線">'+lines.map(k=>
          opt(k,(handicap.has(family(k))||family(k)==='HHA'?'主 '+signed(Number(k.split(':')[1])):k.split(':')[1]),market)).join('')+'</select>':'')+'</div>';
      const estimates=(leg,l)=>{
        const value=metric(leg,l);
        return '<span class="pb-'+l+'">'+pct(value.p)+'<small>'+pct(value.roi,true)+'</small></span>';
      };
      const options=cols.map(leg=>{
        const picked=chosen?.leg && keyOf(chosen.leg)===keyOf(leg);
        const pending=previously?.confirm && keyOf(previously.leg)===keyOf(leg);
        return action('pick','<span class="pb-side">'+esc(sideLabel(leg))+'</span><strong>'+price(leg.price)+'</strong>'+
          estimates(leg,'odds')+estimates(leg,'sport'),
          'data-side="'+esc(leg.side)+'" aria-pressed="'+!!(picked&&!previously?.status)+'"'+
          ((pending||(!chosen&&picks.size>=8))?' disabled':''),'pb-option');
      }).join('');
      const pending=previously?.confirm?'<p class="pb-caution">此場盤口已更新，請在「我的配搭」確認或改選。</p>':'';
      return selector+choose+heading+menus+
        '<div class="pb-caption"><span>'+esc(lineLabel(market))+'</span><span>'+version(m)+' · 有效至 '+hk(expiry(m)).slice(6)+'</span></div>'+
        '<div class="pb-cols"><span>選項</span><span>馬會價</span><span>有賠率</span><span>無賠率</span></div>'+
        '<div class="pb-lines">'+options+'</div>'+pending+
        '<p class="pb-fine">'+(split?'上排全贏率，下排預計 ROI 已計入贏半、走盤及輸半。':'上排為機率，下排為預計淨 ROI。')+
        (version(m)==='F19'?' F19 為市場基準及未驗證試算。':'')+'</p>';
    }
    function selectedRow(g,i) {
      const {id,m,leg,status,confirm,saved}=g;
      const before=saved.leg;
      const text=before?esc(pickLabel(before))+' <b>× '+price(before.price)+'</b>':'請選投注項目';
      const attrs='data-match="'+esc(id)+'"';
      const detail=before && leg && !status?'<small class="pb-edge"><span class="pb-odds">有賠率 ROI '+pct(metric(leg,'odds').roi,true)+'</span>'+
        '<span class="pb-sport">無賠率 ROI '+pct(metric(leg,'sport').roi,true)+'</span></small>':'';
      const warning=status?'<div class="pb-alert"><span>'+esc(status)+(confirm?'，現為 '+esc(pickLabel(leg))+
        ' × '+price(leg.price):'')+'</span>'+(confirm?action('confirm','確認新盤',attrs,'pb-light'):'')+'</div>':'';
      return '<div class="pb-choice'+(id===active?' pb-here':'')+'"><div class="pb-leg"><span class="pb-num">'+(i+1)+'</span>'+
        action('edit','<strong>'+esc(teams(m))+'</strong><small>'+esc([m.front_id,version(m)].filter(Boolean).join(' · '))+
          '　'+text+'</small>'+detail,attrs+(!current.valid.has(id)?' disabled':''),'pb-edit')+
        action('remove','×',attrs+' aria-label="移除'+esc(teams(m))+'"','pb-remove')+'</div>'+warning+'</div>';
    }
    function proposal() {
      if (!suggestion) return '';
      const {legs,result}=suggestion;
      return '<div class="pb-proposal"><strong>試算配搭</strong>'+
        legs.map(l=>'<p>'+esc(current.valid.get(l.id)?.m.front_id||teams(current.valid.get(l.id).m))+
          ' · '+esc(pickLabel(l))+' × '+price(l.price)+'</p>').join('')+
        '<p>整組預計 ROI　有賠率 '+pct(result.odds.roi,true)+'　無賠率 '+pct(result.sport.roi,true)+'</p>'+
        action('apply','套用這組','','pb-primary')+action('cancel','取消','','pb-text')+'</div>';
    }
    function summary(groups,prepared) {
      const {ready,result,limits,legs}=prepared||results(groups);
      if (!ready) {
        const text=groups.some(g=>g.status)?'有盤口待處理，已暫停試算。':
          groups.length<2?'再選一場即可試算過關。':'尚有 '+(groups.length-legs.length)+' 場未選項目。';
        return '<p class="pb-empty">'+text+'</p>';
      }
      if (!result.ok) return '<p class="pb-alert">'+esc(result.message||'這個配搭暫時無法試算。')+
        (Number(stake)<limits.minStake?action('minimum','改為 '+money(limits.minStake),'','pb-light'):'')+'</p>';
      const pair=(title,fn,cls='')=>'<div class="pb-result-row '+cls+'"><span>'+title+'</span>'+
        ['odds','sport'].map(k=>'<b class="pb-'+k+'">'+(result[k]?fn(result[k]):'—')+'</b>').join('')+'</div>';
      const both=result.odds&&result.sport;
      const trial=legs.some(l=>l.version==='F19');
      const ok=both && !trial && result.odds.qualifies && result.sport.qualifies && legs.every(conservative);
      const advice=trial?'含 F19，僅供試算，暫不建議。':
        !both?'至少一場缺少完整模型機率，未能作雙線建議。':
        ok?'兩線各場及整組均達 +5% 試算門檻。':'不建議這組配搭。各場及整組均須兩線預計 ROI 達 +5%。';
      const lower=both?'兩線較低預計 ROI '+pct(Math.min(result.odds.roi,result.sport.roi),true)+'。':'';
      return '<div class="pb-total"><div><small>總模擬金額 · '+result.bets+' 注</small><strong>'+money(result.stake)+'</strong></div>'+
        '<div><small>全中派彩 · 連本金</small><strong>'+money(result.maxPayout)+'</strong></div></div>'+
        '<p class="pb-fine">'+(result.bets===1?'合計賠率':'全中回報倍數')+' × '+
        (result.bets===1?result.fullOdds:result.maxPayout/result.stake).toFixed(2)+'　最早到期 '+hk(result.expiresAt)+'</p>'+
        '<div class="pb-result-row pb-label"><span>整組試算</span><b>有賠率</b><b>無賠率</b></div>'+
        pair('預計 ROI',x=>pct(x.roi,true),'pb-return')+pair('預計淨損益',x=>(x.expectedProfit>0?'+':'')+money(x.expectedProfit))+
        pair('淨贏機率',x=>pct(x.profit))+pair('本金全失',x=>pct(x.wipeout))+
        '<details><summary>其他回報情景</summary>'+pair('全贏機率',x=>pct(x.fullWin))+
        pair('打和機率',x=>pct(x.even))+pair('淨輸機率',x=>pct(x.loss))+
        pair('預計派彩',x=>money(x.expectedPayout))+'</details>'+
        '<p class="'+(ok?'pb-good':'pb-caution')+'">'+esc(lower+advice)+'</p>';
    }
    function slip() {
      const groups=current.selected;
      const notice='<p class="pb-note" role="status" '+(!note?'hidden':'')+'>'+esc(note)+'</p>';
      if (!groups.length) return notice+'<div class="pb-empty pb-start"><span>＋</span><strong>選兩場或以上</strong>'+
        '<p>點選項目直接加入，或先加入幾場，再查看雙線配搭。</p></div>';
      const prepared=results(groups);
      const {formulas,limits,single}=prepared;
      const valid=formulas.includes(formula);
      const controls='<div class="pb-control"><label>過關方式<select data-pb="formula" '+(groups.length<2?'disabled':'')+'>'+
        (!valid?opt(formula,groups.length<2?'待選場次':formula.replace('x',' 串 '),formula):'')+
        (formulas.length?formulas:[single]).filter(k=>k!==formula||valid).map(k=>opt(k,k.replace('x',' 串 '),formula)).join('')+
        '</select></label><label>每注 HK$<input data-pb="stake" type="text" inputmode="decimal" autocomplete="off" value="'+esc(stake)+'"></label></div>';
      return '<div class="pb-choices">'+groups.map(selectedRow).join('')+'</div>'+controls+
        '<div class="pb-recommend"><span>每注最低 '+money(limits.minStake)+'</span>'+
        action('recommend','試配雙線建議',groups.length<2||groups.some(g=>g.status)?'disabled':'','pb-primary')+'</div>'+
        notice+'<div class="pb-candidate">'+proposal()+'</div><div class="pb-summary" aria-live="polite">'+summary(groups,prepared)+'</div>';
    }
    function schedule() {
      global.clearTimeout(timer);
      if (!finite(current.change)) return;
      timer=global.setTimeout(()=>refresh(),Math.max(20,Math.min(2147483647,current.change-clock()+5)));
      timer?.unref?.();
    }
    function draw() {
      if (destroyed) return;
      engine=config.engine||global.PitchAccumulator;
      if (!engine) {
        root.innerHTML='<p class="pb-empty">暫未載入過關試算工具。</p>';
        return;
      }
      const focused=root.ownerDocument?.activeElement;
      const saved=focused && root.contains(focused)?[focused.dataset.pb,focused.dataset.side,
        focused.dataset.match,focused.selectionStart,focused.selectionEnd]:null;
      const scroll=query('.pb-lines')?.scrollTop||0;
      current=lookup(clock());
      const games=current.games.filter(g=>g.search.includes(norm(filter)));
      const oldActive=active,oldMarket=market;
      setActive(games.some(g=>g.id===active)?active:games[0]?.id||'',market);
      next=games.find(g=>g.id!==active&&!picks.has(g.id));
      root.innerHTML='<div class="pb-title"><div><h2>自選過關</h2><span>私人模擬 · 香港時間</span></div>'+
        (config.onRefresh?action('reload','更新報價','','pb-light'):'')+'</div>'+
        '<div class="pb-grid"><div class="pb-picker">'+picker(games)+'</div>'+
        '<div class="pb-slip"><div class="pb-header"><h3>我的配搭 <span>'+picks.size+' 場</span></h3>'+
        (picks.size?action('clear','清空','','pb-text'):'')+'</div>'+
        slip()+'</div></div>'+
        '<div class="pb-bottom">每場限一項。同場過關不參與跨場配搭。試算假設場次獨立，未驗證可獲利，沒有下注功能。'+
        '<details><summary>配搭準則與風險</summary>每場只比較兩線預計淨 ROI 同達 +5% 的選項，按兩線較低全贏率排序，再比較較低 ROI。'+
        '不包含 F19。不同盤口的估計誤差會累積，逐場篩選亦有偏差。配搭只供比較，並非所有組合中的最優解。'+
        '報價會過期，馬會實際可售組合及限制以官方為準。</details></div>';
      const lines=query('.pb-lines');
      if (lines && oldActive===active && oldMarket===market) lines.scrollTop=scroll;
      if (saved?.[0]) {
        const match=[...root.querySelectorAll('[data-pb]')].find(el=>el.dataset.pb===saved[0]&&
          el.dataset.side===saved[1]&&el.dataset.match===saved[2]);
        match?.focus({preventScroll:true});
        if (saved[3]!=null) match?.setSelectionRange(saved[3],saved[4]);
      }
      schedule();
    }
    function refresh() {
      suggestion=null;
      note='';
      draw();
    }
    function add(id,k,side) {
      if (destroyed || !engine) return false;
      current=lookup(clock());
      id=String(id);
      const g=current.valid.get(id);
      if (!g) { note='這場沒有可用的賽前報價。'; draw(); return false; }
      if (k==='HDC') k='HDC:'+g.m.asian?.line;
      const leg=k && g.catalog.get(k)?.find(l=>l.side===side);
      if (side!=null && !leg) { note='這項盤口已不適用，請重選。'; draw(); return false; }
      filter='';
      setActive(id,k);
      suggestion=null;
      note='';
      const pending=current.selected.find(s=>s.id===id && s.confirm);
      if (pending && leg && keyOf(pending.leg)===keyOf(leg)) { draw(); return false; }
      const ok=picks.has(id)&&!leg || setPick(g,leg||null);
      draw();
      return ok;
    }
    function click(e) {
      const el=e.target.closest('button[data-pb]');
      if (!el || el.disabled || !root.contains(el) || !current) return;
      const {pb:cmd,match:id,side}=el.dataset;
      if (!['clear','remove','reload'].includes(cmd) && clock()>=current.change) {
        refresh();
        return;
      }
      const g=current.valid.get(active);
      const prev=suggestion;
      note='';
      suggestion=null;
      let jump=false;
      switch (cmd) {
        case 'reload': config.onRefresh?.(); return;
        case 'include': if (g) setPick(g,null); break;
        case 'next': if (next) setActive(next.id,'HAD'); break;
        case 'pick': return add(active,market,side);
        case 'edit':
          filter='';
          setActive(id,picks.get(id)?.leg?.market);
          jump=true;
          break;
        case 'remove': picks.delete(id); formula=''; break;
        case 'clear': picks.clear(); formula=''; break;
        case 'minimum':
          stake=String(engine.limits(current.selected.map(s=>s.leg).filter(Boolean)).minStake);
          break;
        case 'confirm': {
          const row=current.selected.find(s=>s.id===id);
          if (row?.confirm) setPick(current.valid.get(id),row.leg);
          break;
        }
        case 'recommend': {
          const answer=recommend(current.selected,engine,amount(),formula,clock());
          if (answer.legs) suggestion=answer;
          else note=answer.message;
          break;
        }
        case 'apply':
          if (prev) {
            for (const leg of prev.legs) setPick(current.valid.get(leg.id),leg);
            setActive(active,picks.get(active)?.leg?.market);
          }
          break;
        case 'cancel': break;
        default: return;
      }
      draw();
      if (jump) query('.pb-picker')?.scrollIntoView({block:'nearest'});
    }
    function change(e) {
      const {value,dataset}=e.target;
      if (!current || clock()>=current.change) return refresh();
      switch (dataset.pb) {
        case 'fixture': setActive(value,'HAD'); break;
        case 'family': market=[...current.valid.get(active).catalog.keys()].find(k=>family(k)===value); break;
        case 'market': market=value; break;
        case 'formula': formula=value; break;
        default: return;
      }
      refresh();
    }
    function input(e) {
      if (e.isComposing) return;
      const {value,dataset}=e.target;
      if (dataset.pb==='search') { filter=value; refresh(); }
      if (dataset.pb!=='stake') return;
      stake=value;
      if (!current || clock()>=current.change) return refresh();
      suggestion=null;
      note='';
      query('.pb-note').hidden=true;
      query('.pb-candidate').replaceChildren();
      query('.pb-summary').innerHTML=summary(current.selected);
    }
    function visible() {
      if (!root.ownerDocument.hidden && current && clock()>=current.change) refresh();
    }
    const handlers={click,change,input,compositionend:input};
    for (const [name,listener] of Object.entries(handlers)) root.addEventListener(name,listener);
    root.ownerDocument?.addEventListener('visibilitychange',visible);
    const api = Object.freeze({
      add,refresh,
      update(nextRaw,nextOptions={}) {
        if (destroyed) return;
        data=nextRaw;
        config={...config,...nextOptions};
        refresh();
      },
      destroy() {
        destroyed=true;
        global.clearTimeout(timer);
        root.ownerDocument?.removeEventListener('visibilitychange',visible);
        for (const [name,listener] of Object.entries(handlers)) root.removeEventListener(name,listener);
        root.replaceChildren();
        root.classList.remove('pitch-builder');
        instances.delete(root);
        picks.clear();
        data=current=next=suggestion=null;
        config={};
      }
    });
    instances.set(root,api);
    draw();
    return api;
  }

  return Object.freeze({mount,catalogue,recommend});
});
