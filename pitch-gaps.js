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
  function playerStat(player,line,price) {
    const d=player?.[line];
    if(!d||![d.win,d.loss,d.refund].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||
       Math.abs(d.win+d.loss+d.refund-1)>1e-7) return;
    const active=1-d.refund, conditional=active>1e-12?d.win/active:null;
    if(conditional!==null && (!Number.isFinite(d.conditional)||Math.abs(d.conditional-conditional)>1e-7)) return;
    return {p:d.win,ev:d.win*price+d.refund-1,loss:d.loss,refund:d.refund,
      conditional,fair:d.win>1e-12?active/d.win:null};
  }
  const participant=(m,x,version,now)=>m.same_game.version==='F1' && x?.version===version &&
    date(m.same_game.captured_at)<=date(x.captured_at) && date(x.captured_at)<=now &&
    now<date(x.expires_at) && date(x.expires_at)<=date(m.same_game.expires_at);
  function score(m,o,now,version='F26') {
    if (!timeOk(m,now)||!(date(o.updated_at)<=date(m.same_game.captured_at)&&now<date(o.expires_at))||
        !Number.isFinite(o.price)||o.price<=1) return;
    const stats={};
    const reference=m.same_game.version==='F19';
    const named=o.reason==='player';
    const picked=version==='F27'?o.player_deep:o.player;
    const active=named && participant(m,picked,version,now);
    const alternate=version==='F27'?o.player:o.player_deep;
    const compare=named&&participant(m,alternate,version==='F27'?'F26':'F27',now)?alternate:null;
    for(const line of lines) {
      if(named) {
        const v=active && playerStat(picked,line,o.price);
        if(v) stats[line]=v;
        continue;
      }
      const e=o[line];
      if ((reference&&line==='odds')||!valid(e?.p)||!o.legs?.length||e.marginals?.length!==o.legs.length) continue;
      if (!e.marginals.every(v=>valid(v)&&v>=e.p-1e-7)) continue;
      stats[line]={p:e.p,ev:Number(e.p.toFixed(9))*o.price-1};
    }
    const complete=!!(stats.odds && stats.sport);
    const both=complete?Math.min(stats.odds.ev,stats.sport.ev):null;
    const chance=complete?Math.min(stats.odds.p,stats.sport.p):null;
    // Baseline goal and corner paths can share match conditions. Do not
    // promote an apparent edge that requires independence across families.
    const eligible=['F1','F7'].includes(m.same_game.version)&&!named&&o.cross===false;
    const pass=lines.filter(k=>eligible&&stats[k]?.ev>=.05);
    const qualifies=pass.length===2;
    const advice=qualifies?'雙線候選':!stats.odds&&!stats.sport?'只列原價':
      named?'球員試算':reference?'往績試算':o.cross?'跨類試算':pass.length?labels[pass[0]]+'達標':!complete?'缺一線':'觀望';
    return {m,o,stats,complete,both,chance,qualifies,advice,named,active,pass,picked,compare,version};
  }
  const opt=(v,t)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
  function drawLine(row,line) {
    const x=row.stats[line];
    if (!x) return '<div class="sg-metric '+line+'"><b>'+labels[line]+'</b><span>未有估算</span></div>';
    return '<div class="sg-metric '+line+'"><b>'+labels[line]+'</b><span>'+(row.named?'全中機率':'機率')+' <strong>'+pct(x.p)+'</strong></span>'+
      '<span>預計 ROI <strong class="'+(x.ev>=0?'pos':'neg')+'">'+signed(x.ev)+'</strong></span>'+
      '<span>每 $10 <strong>'+money(10*x.ev)+'</strong></span></div>';
  }
  function detail(row) {
    const {m,o,stats,picked,compare,version}=row;
    const hasPlayer=row.named&&(stats.sport||stats.odds);
    const note=hasPlayer?(version==='F27'?'F27 出場與入球 · ':'F26 固定權重 · ')+(picked.news?'已納入傷停消息':'暫無有效傷停消息')+' · '+
      (!picked.confirmed?'正選待確認':picked.confirmed+' 人已確認正選，共指定 '+picked.count+' 人')+
      '。任一指定球員沒有上場則整組退款。只供研究。':
      row.named?(picked&&!row.active?'球員資料已失效。保留有效組合報價。':compare?version+' 暫無估算，展開可看另一版本。':'指定球員的身分或近期上陣紀錄不足，暫無估算。'):
      o.reason?'個別關次未能完整核實。':!stats.sport&&!stats.odds?'未有足夠資料估計全部關次。':
      m.same_game.version==='F19'?'球隊往績試算。馬會單項去水價不足以估計完整路徑。':
      o.cross?'入球與角球分開估計，兩類之間暫假設獨立。只供研究。':'';
    let body='';
    for (const line of lines) if(stats[line]) {
      if(row.named) {
        const d=stats[line];
        body+='<div class="sg-detail '+line+'"><b>'+labels[line]+'</b>'+
          '<span>全中 '+pct(d.p)+' · 落空 '+pct(d.loss)+' · 退款 '+pct(d.refund)+'</span>'+
          '<span>不退款時命中率 '+pct(d.conditional)+' · 公平賠率 '+(d.fair?.toFixed(2)??'—')+
          ' · 打和所需全中率 '+pct((1-d.refund)/o.price)+'</span></div>';
        continue;
      }
      const d=o[line],delta=(d.p-d.independent)*100;
      body+='<div class="sg-detail '+line+'"><b>'+labels[line]+'</b>'+
        '<span>各關機率按原序為 '+d.marginals.map(pct).join('、')+'。假設獨立時為 '+pct(d.independent)+
        '，聯合估計 '+pct(d.p)+'，相差 '+(delta>0?'+':'')+delta.toFixed(2)+' 個百分點。</span>'+
        '<span>公平賠率 '+(1/d.p).toFixed(2)+' · 預計 ROI 達 +5% 所需賠率 '+(Math.ceil(105/d.p-1e-8)/100).toFixed(2)+'</span></div>';
    }
    if(compare) {
      body+='<div class="sg-compare"><strong>同價比較 · '+(compare.version==='F26'?'F26 固定權重':'F27 出場與入球')+'</strong>';
      for(const line of lines) {
        const x=playerStat(compare,line,o.price);
        body+='<div class="sg-detail '+line+'"><b>'+labels[line]+'</b><span>'+(x?
          '全中 '+pct(x.p)+' · 落空 '+pct(x.loss)+' · 退款 '+pct(x.refund)+' · 預計 ROI '+signed(x.ev)+' · 公平賠率 '+(x.fair?.toFixed(2)??'—'):'未有估算')+'</span></div>';
      }
      body+='</div>';
    }
    const deep=row.active&&version==='F27'?picked:compare?.version==='F27'?compare:null;
    if(deep) {
      body+='<p>F27 三次獨立訓練的全中機率標準差為 '+lines.filter(k=>deep[k]).map(k=>labels[k]+' '+pct(deep[k].win_std)).join('、')+'。只反映訓練差異，未涵蓋資料與模型偏差。</p>';
    }
    if(hasPlayer||compare) body+='<p>預計 ROI ＝ 全中機率 × 組合賠率 ＋ 退款機率 − 1。球員是否上陣按近期出場、正選及傷停估計。歷史 FPL 記錄為零分鐘，仍可能在補時入替。球員資料最遲於 '+hk((hasPlayer?picked:compare).expires_at)+' 失效。</p>';
    const id='sgd-'+encodeURIComponent([m.id,o.key,o.name_ch].join('|'));
    return '<article class="sg-row">'+
      '<div class="sg-item"><div class="sg-meta"><b>'+esc(m.front_id)+'</b> · '+hk(m.kickoff)+' · '+esc(m.same_game.version)+' · '+esc(o.key)+'</div>'+
      '<button type="button" class="text" data-sg-match="'+esc(m.id)+'">'+esc(label(m))+' ↗</button>'+
      '<div class="sg-desc">'+esc(o.name_ch).replaceAll(' &amp; ',' <em>＋</em> ')+'</div></div>'+
      '<div class="sg-price"><span>馬會組合賠率</span><strong>'+o.price.toFixed(2)+'</strong><span>'+(row.named?'有效注打和 ':'打和 ')+pct(1/o.price)+'</span></div>'+
      '<div class="sg-prob">'+lines.map(t=>drawLine(row,t)).join('')+'</div>'+
      '<div class="sg-outcome"><b class="'+(row.qualifies?'pass':'')+'">'+row.advice+'</b></div>'+
      (note?'<p class="sg-note">'+note+'</p>':'')+
      '<details id="'+esc(id)+'"><summary>'+(body?'拆解聯合機率':'報價資料')+' · '+hk(m.same_game.captured_at).slice(-5)+' 擷取</summary>'+
      body+'<p>香港時間 '+hk(m.same_game.captured_at)+' 擷取 · 最遲 '+hk(m.same_game.expires_at)+' 失效。每 $10 欄為模型平均淨盈虧。</p></details></article>';
  }
  function archive(rows,settings) {
    const pane=$('sg-archive'),version=$('sg-version'),cut=$('sg-window'),box=$('sg-results');
    if(!pane||!version||!cut||!box) return ()=>({});
    const titles={'SG1-F1':'主要聯賽 · F1','SG1-F7':'擴充聯賽 · F7',
      'SG1-F19':'其他賽事 · F19','F26-F1':'球員入球 · F26','F27-F1':'球員入球 · F27'};
    const windows={first:'首次封存',t60:'賽前 60 分鐘',t15:'賽前 15 分鐘',t5:'賽前 5 分鐘'};
    const menu=(node,map,values,preferred)=>{
      node.innerHTML=Object.keys(map).filter(k=>values.has(k)).map(k=>opt(k,map[k])).join('');
      if(values.has(preferred)) node.value=preferred;
    };
    menu(version,titles,new Set(rows.map(r=>r.model)),settings.version);
    pane.open=!!settings.expanded;
    pane.querySelector('.actions').hidden=!version.value;
    const fmt=x=>Number.isFinite(x)?x.toFixed(4):'—';
    function render(){
      const r=rows.find(x=>x.model===version.value&&x.horizon===cut.value);
      if(!r) {box.innerHTML='<p>此範圍尚未有符合時點的賽前封存。</p>';return;}
      const player=['F26-F1','F27-F1'].includes(r.model),observe=player||r.model==='SG1-F19';
      const metrics=['both','odds','sport'].map(k=>r.metrics.find(v=>v.rule===k)).filter(Boolean)
        .filter(x=>!observe||x.rule==='sport'||(player&&x.rule==='odds'));
      const advice=player?'球員模型計算全中、落空及退款三種結果。以馬會逐項派彩為準，零分鐘無法確定沒有後備上陣。':
        observe?'F19 只評估無賠率線的預測。':'候選門檻為該線預計 ROI 至少 +5%，雙線需同時達標。兩類統計有重疊，請分開比較。';
      box.innerHTML='<p><strong>'+r.matches+' 場 · '+r.targets+' 項有預測</strong>，其中 '+r.verified+
        ' 項已核實輸贏，'+r.refunds+' 項退款。'+(Number.isInteger(r.review)&&r.review>0?
        '另有 '+r.review+' 項賽果記錄有分歧，暫不計入回報。':'')+(observe?'只作觀察，沒有入選回報。':
          r.frozen+' 場在封存時已鎖定篩選規則。較早紀錄只評估預測。')+'</p>'+
        '<div class="sg-scorecards">'+metrics.map(x=>'<div class="'+x.rule+'"><b>'+(labels[x.rule]||'雙線同選')+'</b>'+
          (observe?'':'<span>入選 '+x.selected+' · 已結 '+x.bets+' · 中 '+x.won+'</span>'+
          '<span>實際 ROI <strong>'+signed(x.roi)+'</strong> · 原預計 '+signed(x.avg_ev)+'</span>'+
          '<span>淨盈虧 '+(x.bets?money(x.profit*10):'—')+'（每項 $10）</span>')+
          (x.n?'<span>全部 '+x.n+' 項 · 預測 '+pct(x.forecast)+' · 實中 '+pct(x.actual)+'</span>'+
          '<span>NLL '+fmt(x.nll)+' · Brier '+fmt(x.brier)+'</span>':
            x.rule==='both'?'':'<span>待核實賽果</span>')+'</div>').join('')+'</div>'+
        '<p>'+advice+' 未核實或全退的項目不計入投注 ROI。各個時點分開統計。</p>';
    }
    function options(preferred) {
      menu(cut,windows,new Set(rows.filter(r=>r.model===version.value).map(r=>r.horizon)),preferred);render();
    }
    version.onchange=()=>options(cut.value);
    cut.onchange=render;
    options(settings.cut);
    return ()=>({version:version.value,cut:cut.value,expanded:pane.open});
  }
  function create(matches,open,settings={},history=[]) {
    const fixture=$('sg-fixture'),filter=$('sg-filter'),sort=$('sg-order'),model=$('sg-model');
    const review=archive(history,settings);
    const list=$('sg-rows'), today=()=>Date.now();
    const games=matches.filter(m=>m.same_game?.offers?.length && Number.isFinite(date(m.kickoff)))
      .sort((a,b)=>date(a.kickoff)-date(b.kickoff));
    let page=settings.page||0, next=0;
    fixture.innerHTML=opt('','全部場次')+games.map(m=>opt(m.id,[m.front_id,hk(m.kickoff),label(m)].filter(Boolean).join(' · '))).join('');
    model.value=games.some(m=>m.same_game.offers.some(o=>o.player_deep))?'F27':'F26';
    for (const el of [fixture,filter,sort,model]) {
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
        const group=m.same_game.offers.map(o=>score(m,o,now,model.value)).filter(Boolean);
        for (const row of group) {
          if(row.active) next=Math.min(next,date(row.picked.expires_at));
          if(row.compare) next=Math.min(next,date(row.compare.expires_at));
        }
        if (group.length) {events++;rows.push(...group);}
      }
      const shown=rows.filter(r=>({both:r.qualifies,sport:r.pass.includes('sport'),odds:r.pass.includes('odds'),
        priced:r.complete,missing:!r.complete,
        player:r.named,two:(r.o.legs?.length||r.o.name_ch?.split(' & ').length)===2,
        three:(r.o.legs?.length||r.o.name_ch?.split(' & ').length)===3,all:true})[filter.value]);
      if (sort.value!=='date') {
        const key=sort.value;
        const val=r=>(key==='both'||key==='chance'?r[key]:r.stats[key]?.ev)??-Infinity;
        shown.sort((a,b)=>val(b)-val(a));
      }
      const pages=Math.ceil(shown.length/size);
      page=Math.max(0,Math.min(page,pages-1));
      const complete=rows.filter(t=>t.complete).length,good=rows.filter(t=>t.qualifies).length;
      $('sg-model-choice').hidden=!rows.some(t=>t.named&&(t.o.player||t.o.player_deep))||
        ['sport','odds','both'].includes(filter.value);
      $('sg-overview').innerHTML='<div><strong>'+events+'</strong> 場 · <strong>'+rows.length+'</strong> 組在售 · '+complete+
        ' 組有雙線<br>雙線同選 <strong>'+good+'</strong> · 僅有賠率線達標 '+rows.filter(t=>t.pass.length===1&&t.pass[0]==='odds').length+
        ' · 僅無賠率線達標 '+rows.filter(t=>t.pass.length===1&&t.pass[0]==='sport').length+
        (stale?' · 已隱藏 '+stale+' 場過期報價':'')+'</div>'+
        '<p>按同一條半場至全場比賽路徑估計各關。預計 ROI 達 +5% 為單線達標，兩線均達標才列雙線候選。球員入球、跨入球與角球及 F19 只供參考。尚未驗證可獲利。</p>';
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
      state(){return {...review(),page,[filter.id]:filter.value,[fixture.id]:fixture.value,[sort.id]:sort.value,[model.id]:model.value};}};
  }
  root.PitchSameGame={create,score};
})(typeof window==='undefined'?globalThis:window);

;
(() => {
  'use strict';

  const views = new WeakMap();
  const lineNames = {sport:'無賠率', odds:'有賠率'};
  const titles = {f23:'場地天氣', f24:'同場關聯', f25:'過關回測', f26:'指定球員', f27:'出勤入球', f30:'角球風險', f31:'主客和'};
  const esc = x => String(x ?? '—').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));
  const finite = Number.isFinite;
  const fmt = (n, places = 4, signed = false) => finite(n)
    ? (signed && n > 0 ? '+' : '') + n.toFixed(places).replace('-', '−') : '—';
  const count = n => finite(n) ? n.toLocaleString('en-US',{maximumFractionDigits:2}) : '—';
  const pct = (n, signed = false) => finite(n) ? fmt(100*n,2,signed)+'%' : '—';
  const gap = n => finite(n) ? fmt(100*n,2,true)+' 個百分點' : '—';
  const interval = (pair, format) => Array.isArray(pair) && pair.length === 2 && pair.every(finite)
    ? pair.map(x => format(x)).join(' 至 ') : '—';
  const note = s => '<p class="fs-note">'+esc(s)+'</p>';
  const cards = pairs => '<dl class="fs-stats">'+pairs.map(([k,v]) =>
    '<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';
  const table = (title, cols, rows, chosen) => !rows.length ? note('這組沒有可比較的資料。') :
    '<div class="tablewrap fs-table" tabindex="0" role="region" aria-label="'+esc(title)+'"><table aria-label="'+esc(title)+'">'+
    '<thead><tr>'+cols.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(([k,...values])=>'<tr'+(k===chosen?' class="outcome"':'')+'><th scope="row">'+esc(k)+'</th>'+
      values.map((v,i)=>'<td data-label="'+esc(cols[i+1])+'">'+esc(v)+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div>';
  const filters = () => {
    const controls = [];
    function add(s, key, label, entries) {
      if (!entries.length) return '';
      const value = entries.find(([id])=>id===s[key])?.[0] ?? entries[0][0];
      controls.push('<label>'+esc(label)+'<select data-fs="'+key+'">'+entries.map(([id,text])=>
        '<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>');
      return value;
    }
    return {add, render:()=>'<div class="filterbar fs-controls">'+controls.join('')+'</div>'};
  };

  const groups = {e0_weather:'英超 · 有天氣',major4:'德法意西 · 四大聯賽',f7:'F7 · 擴充聯賽'};
  const leagues = {E0:'英超',D1:'德甲',F1:'法甲',I1:'意甲',SP1:'西甲',B1:'比甲',D2:'德乙',E1:'英冠',E2:'英甲',E3:'英乙',F2:'法乙',G1:'希超',I2:'意乙',N1:'荷甲',P1:'葡超',SC0:'蘇超',SP2:'西乙',T1:'土超'};
  const variants = {base:'基本模型',add_calendar:'再加賽期',add_rest:'再加休息',add_venue:'再加場地',add_travel:'再加旅程',
    full:'完整模型',drop_calendar:'剔除賽期',drop_rest:'剔除休息',drop_venue:'剔除場地',drop_travel:'剔除旅程'};
  const targets = {nll:'主客和',over:'入球大細 2.5',joint:'主客和 × 入球大細'};
  const ready23 = t => finite(t?.metrics?.full?.nll) && finite(t?.metrics?.base?.nll);
  const pools23 = r => Object.entries(groups).filter(([key])=>Object.values(r?.groups?.[key]?.lines || {}).some(ready23));
  const season = year => String(year)+'/'+String(Number(year)+1).slice(-2);
  function travel(r,s) {
    const f = filters();
    const pool = f.add(s,'pool','聯賽組',pools23(r));
    const g = r.groups[pool], weather = pool==='e0_weather';
    const lines = Object.entries(lineNames).filter(([k])=>ready23(g.lines[k]));
    if (finite(g.common?.sport?.nll) && finite(g.common?.odds?.nll)) lines.push(['common','兩線共同樣本']);
    const line = f.add(s,'line','模型',lines);
    const d = g.lines[line], common = line==='common';
    const samples = [['all','全期 · 配對比較'],['variants','全期 · 所有模型']];
    if (d) {
      for (const y of Object.keys(d.seasons||{})) samples.push([y,season(y)]);
      for (const lg of Object.keys(d.leagues||{})) samples.push([lg,leagues[lg]||lg]);
      for (const k of Object.keys(d.reference||{})) samples.push(['ref-'+k,'配對 · '+(k==='market'?'去水市場':k.toUpperCase())]);
    }
    const sample = common ? 'all' : f.add(s,'sample','樣本',samples);
    const reference = sample.startsWith('ref-') ? d?.reference?.[sample.slice(4)] : null;
    const feature = weather?'天氣':'旅程';
    const pairs = Object.entries(d?.contrasts||{}).map(([k])=>{
      const [a,b] = k.split('_minus_');
      return [k,(variants[a]||a)+' − '+(variants[b]||b)];
    });
    const allPeriod = sample==='all' || sample==='variants';
    const pairKey = !common && allPeriod ? f.add(s,'compare','比較',pairs) : '';
    const delta = common ? g.common.sport_minus_odds : reference ? reference.full_minus_reference :
      d?.contrasts?.[pairKey];
    const refName = sample==='ref-market'?'去水市場':sample.slice(4).toUpperCase();
    const scores = common ? {sport:g.common.sport,odds:g.common.odds} : reference ?
      {reference:reference.reference,full:reference.full} : allPeriod ? d.metrics :
        d.seasons?.[sample] || d.leagues?.[sample] || {};
    const names = {...variants,...lineNames,reference:refName,full:'完整 · 加'+feature};
    const comparison = pairKey.split('_minus_');
    const scored = Object.entries(scores).filter(([k,v])=>finite(v?.nll) &&
      (sample!=='all' || !pairKey || comparison.includes(k)));
    const selected = scores[comparison[0]] || scores.full || scores.sport;
    const title = common ? '共同場次的無賠率減有賠率' : reference ? '完整模型減'+refName :
      pairKey ? pairs.find(p=>p[0]===pairKey)?.[1] : '完整模型減基本模型';
    const diff = delta?.nll?.delta ?? (finite(scores.full?.nll) && finite(scores.base?.nll) ? scores.full.nll-scores.base.nll : null);
    const coverage = (g.coverage||[]).filter(x=>[2024,2025].includes(x.season) &&
      (allPeriod||reference||String(x.season)===sample||x.league===sample));
    const eligible = coverage.reduce((sum,v)=>sum+v.rows,0);
    const overview = cards([['評分場次 / 原場次',count(selected?.n)+' / '+(eligible?count(eligible):'—')],
      ['主客和 NLL 差',fmt(diff,5,true)],['差值 95% 區間',interval(delta?.nll?.ci,x=>fmt(x,5))],
      ['訓練 / 校準場次',common?'兩線獨立':count(d.n?.train)+' / '+count(d.n?.validation)]]);
    const effects = Object.entries(targets).filter(([k])=>finite(delta?.[k]?.delta));
    const rows = scored.map(([key,v])=>[names[key]||key,count(v.n),fmt(v.nll,5),fmt(v.over,5),fmt(v.joint,5),pct(v.top1),count(v.bets),v.bets?pct(v.roi):'—',v.bets?interval(v.ci,pct):'—']);
    return f.render()+note('F23 · 原測試 '+r.test+'，訓練 '+r.train+'，驗證 '+r.validation+'。三組分開擬合。'+
      (weather?'英超加入歷史天氣預報，欠缺當時實際發報時間。':'這組只加賽期、休息、場地和旅程，不含天氣。'))+
      overview+note(title+'。NLL 越低越好，負差表示前者較好。區間按日期重抽，跨越零代表方向未明。')+
      (effects.length?table('F23 配對結果',['配對項目','場數','NLL 差','差值 95% 區間'],effects.map(([k,label])=>[
        label,count(delta[k].n),fmt(delta[k].delta,5,true),interval(delta[k].ci,x=>fmt(x,5))])):'')+
      table('F23 逐步加入及剔除因素',['模型','場數','主客和 NLL','大細 NLL','六格 NLL','首選命中','注數','淨 ROI','ROI 95% 區間'],rows,names[comparison[0]]||names.full)+
      note('六格為主客和與 2.5 球大細的聯合結果。逐步加入因素後，亦分別剔除單項重訓。主客和每場取預計淨回報最高且達 5% 的一項試算。球隊往績截至賽前兩日，Bet365 非收市報價未核實同步。');
  }

  const types = {score:'半全場波膽',stages:'半全場賽果',first:'先入球及淨勝',corners:'角球',mixed:'入球及角球',control:'對照組'};
  const examples = {
    zero_btts:'半場 0:0 ＋ 雙方入球', draw_home:'半場和 ＋ 全場主勝',
    first_home_margin:'主先入球 ＋ 主贏兩球或以上',first_away_margin:'客先入球 ＋ 客贏兩球或以上',
    corners_over:'半場大 4.5 角 ＋ 全場大 10.5 角', corners_under:'半場細 4.5 角 ＋ 全場細 10.5 角',
    home_corners:'主隊半場大 2.5 角 ＋ 全場大 5.5 角',away_corners:'客隊半場大 2.5 角 ＋ 全場大 5.5 角',
    both_home_over:'雙方入球 ＋ 主勝 ＋ 全場大 10.5 角',
    all_over:'半場大 1.5 球 ＋ 全場大 2.5 球 ＋ 全場大 10.5 角',
    home_double_over:'主勝 ＋ 全場大 2.5 球 ＋ 全場大 10.5 角',
    early_home:'半場主勝 ＋ 主隊半場入球 ＋ 主隊半場大 2.5 角',
    home_margin_corners:'主贏兩球或以上 ＋ 主隊大 4.5 角',
    both_home:'雙方入球 ＋ 主勝',both_corners:'主客各大 4.5 角'
  };
  function template(key) {
    return examples[key] || key.replace(/^score_(\d)(\d)_(\d)(\d)$/,'半場 $1:$2 ＋ 全場 $3:$4');
  }
  const methods = {base:'原路徑',within:'同類事件調整',cross:'入球與角球聯動',both:'兩項調整'};
  const ready24 = v => v?.scored>0 && finite(v.base?.nll) && finite(v.both?.nll);
  function sameGame(r,s) {
    const f = filters();
    const modes = {overall:'全部組合',by_group:'事件類別',by_template:'個別組合',by_fold:'分期回測'};
    const options = mode => Object.entries(r[mode]||{}).filter(([,v])=>ready24(v)).map(([k])=>[
      k,mode==='by_template'?template(k):types[k]||k]);
    const mode = f.add(s,'view','評分範圍',Object.entries(modes).filter(([k])=>k==='overall'||options(k).length));
    const key = mode==='overall'?'':f.add(s,mode,modes[mode],options(mode));
    const v = mode==='overall'?r.overall:r[mode][key];
    const series = Object.entries(methods).filter(([k])=>finite(v[k]?.nll));
    const folds = Object.keys(r.by_fold || {}).sort();
    const sample = mode==='by_fold' ? key : [folds[0],r.end].filter(Boolean).join(' 至 ');
    const chosen = mode==='by_template'?' · '+template(key):'';
    const summary = cards([['已評分場次',count(v.fixtures)],['組合樣本 / 可檢查',count(v.scored)+' / '+count(v.attempts)],
      ['實際全中率',pct(v.observed)],['兩項調整 NLL 差',fmt(v.both.delta,6,true)]]);
    const rows = series.map(([k,title])=>{
      const m = v[k];
      return [title,pct(m.forecast),fmt(m.nll,6),k==='base'?'基準':fmt(m.delta,6,true),
        k==='base'?'—':interval(m.interval,x=>fmt(x,6)),fmt(m.brier,5),pct(m.ece)];
    });
    const labels = ['調整方式','預測全中率','NLL','較原路徑','差值 95% 區間','Brier','校準誤差'];
    return f.render()+note('F24 · 馬會賽事 '+sample+' · 開賽前 60 分鐘無賠率重建'+chosen+'。沒有歷史可售組合及派彩資料，不能估算投注回報。')+
      summary+table('F24 同場全中機率比較',labels,rows,methods.both)+
      note('原路徑已保留同一場的賽事規則。同類調整處理同一類事件之間的關係，另一項連結入球與角球。NLL 差為調整後減原路徑，負數較好。區間按日期重抽。')+
      note('同場多個組合先取平均，每場權重相同。共 '+count(v.days)+' 個比賽日，欠賽果 '+count(v.missing_y)+' 組，欠預測 '+count(v.missing_forecast)+' 組，其中兩者皆欠 '+count(v.both_missing)+' 組。分組結果不可相加。');
  }

  const periods = {'2426':'原測試 · 2024/25–2025/26','2627':'解封後探索 · 2026/27'};
  const windows = {selected:'單注',kickoff:'同時開賽',day:'同日'};
  const policies = {...lineNames,both:'雙線同時達標'};
  const formTitle = x => x.formula==='single'?'全部單注':windows[x.window]+' · '+x.formula.replace('x','×');
  const formKey = x => x.window+'-'+x.formula;
  const ready25 = v => v && Object.hasOwn(periods,v.period) && ['F1','F7'].includes(v.version) &&
    Object.hasOwn(policies,v.policy) && Object.hasOwn(windows,v.window) &&
    ['single','2x1','3x1','3x4'].includes(v.formula) && finite(v.bets);
  function coupons(r,s) {
    const f = filters();
    let rows = r.rows.filter(ready25);
    for (const [key,label,map] of [['version','模型組',{F1:'F1 · 五大聯賽',F7:'F7 · 擴充聯賽'}],['period','樣本',periods],['policy','選項規則',policies]]) {
      const value = f.add(s,key,label,Object.entries(map).filter(([k])=>rows.some(v=>v[key]===k)));
      rows = rows.filter(v=>v[key]===value);
    }
    const key = f.add(s,'ticket','詳細核算',rows.map(v=>[formKey(v),formTitle(v)]));
    const v = rows.find(row=>formKey(row)===key);
    const c = (r.coverage||[]).find(x=>x.version===v.version && x.period===v.period);
    const models = Object.entries({sport:'無賠率',odds:'有賠率',market:'去水市場',baseline:'聯賽平均'}).filter(([k])=>finite(v.models?.[k]?.nll));
    const rollup = rows.map(q=>[formTitle(q),count(q.bets),count(q.days),q.bets?pct(q.roi):'—',
      q.bets?interval(q.ci,pct):'—',q.bets?pct(q.singles_roi):'—',q.bets?gap(q.delta):'—',q.bets?pct(q.hit):'—',q.bets?pct(q.wipeout):'—']);
    const forecast = models.map(([k,label])=>{
      const x = v.models[k];
      return [label,pct(x.p_profit),pct(x.p_full),pct(x.p_wipeout),pct(x.ev),fmt(x.nll,5),fmt(x.brier,5)];
    });
    const stake = cards([['已結算 / 已組合',count(v.bets)+' / '+count(v.groups)],['總本金',v.bets?count(v.stake):'—'],
      ['淨盈虧',v.bets?count(v.profit):'—'],['全部選項全贏',v.bets?pct(v.full_win):'—']]);
    return f.render()+note('F25 · '+periods[v.period]+(c?.first && c?.last?'（'+c.first+' 至 '+c.last+'）':'')+
      '。採用海外 Bet365 非收市價，假設倫敦時間早上 9 時選注，未能核實同時有價。沒有採用馬會歷史價或實際派彩。')+
      note('每場在主客和、2.5 球大細及亞洲讓球中，取預計淨回報達 '+pct(r.threshold)+' 且全贏機率最高的一項。雙線達標時按較低的機率排序。'+
        (c?'有價 '+count(c.priced)+' / '+count(c.schedule)+' 場，':'')+'入選 '+count(v.selected)+' 場。')+
      table('F25 過關與相同選項單注',['組合方式','結算票數','日數','淨 ROI','ROI 95% 區間','同選項單注','回報差','盈利票率','全失票率'],rollup,formTitle(v))+
      note('回報差為過關減相同選項各自單注，按本金比較。每注 '+count(r.unit)+' 單位，3×4 為三組二串一加一組三串一。各行會重用比賽，不能直接合計。')+
      '<h3>'+esc(formTitle(v))+' · 模擬核算</h3>'+stake+
      note('已結算 '+count(v.subbets)+' 注，未配成組 '+count(v.unmatched)+' 場，超限 '+count(v.capped)+' 票，待核對 '+count(v.pending)+' 票。'+
        (v.formula==='single'?'':'回報差 95% 區間為 '+interval(v.delta_ci,gap)+'。')+
        '按英國日期重抽，未滿 '+count(r.bootstrap?.min_days)+' 日不列區間。')+
      (forecast.length?table('F25 已結算票的預測',['預測來源','盈利機率','全贏機率','全失機率','預計淨 ROI','盈利 NLL','盈利 Brier'],forecast)+
        note('各場按獨立事件估算，未計跨場關聯。盈利指派彩高於本金，全失指沒有派彩。讓球盤按全贏、半贏、退款、半輸、全輸核算。'):'');
  }

  const scorerCases = {
    single_1:'首選入球',single_2:'次選入球',winner:'首選入球 ＋ 該隊勝',over:'首選入球 ＋ 全場大 2.5 球',
    margin:'首選入球 ＋ 該隊贏兩球或以上',stage_corner:'首選入球 ＋ 半場大 1.5 球 ＋ 全場大 10.5 角',
    early_corner:'首選入球 ＋ 半場大 4.5 角',same_team:'同隊首兩人各入球',both_teams:'兩隊首選各入球'
  };
  const scorerMethods = {uniform:'按分鐘分配',fixed:'固定收縮入球率',learned:'學習入球權重'};
  const ready26 = v => v?.fixtures>0 && finite(v.learned?.nll) && finite(v.fixed?.nll) && finite(v.uniform?.nll);
  const lines26 = r => Object.entries(lineNames).filter(([line])=>ready26(r?.summary?.[line]?.sga));
  function scorers(r,s) {
    const f = filters();
    const line = f.add(s,'playerLine','模型',lines26(r));
    const group = r.summary[line];
    const samples = [['sga','同場過關 · 全期',group.sga]];
    const sides = {H:'主隊 · 包括單項',A:'客隊 · 包括單項',both:'雙方球員'};
    for (const [dimension,title] of [['by_season',k=>season(k)+' · 同場過關'],['by_side',k=>sides[k]],['by_template',k=>scorerCases[k]]]) {
      for (const [key,score] of Object.entries(group[dimension]||{})) {
        if (ready26(score) && title(key)) samples.push([dimension+'-'+key,title(key),score]);
      }
    }
    const key = f.add(s,'selection','評分樣本',samples);
    const [,name,v] = samples.find(([k])=>k===key);
    const facts = cards([['評分場次',count(v.fixtures)],['試算項目',count(v.attempts)],
      ['實際命中率',pct(v.learned.hit)],['無正分鐘紀錄',pct(v.learned.unseen)]]);
    const methods = Object.entries(scorerMethods);
    const results = methods.map(([k,label])=>{
      const m = v[k], pair = v.paired?.[k];
      return [label,pct(m.win),pct(m.no_positive_minutes),fmt(m.nll,5),fmt(m.brier,5),
        k==='learned'?'—':fmt(pair?.delta,5,true),interval(pair?.interval,x=>fmt(x,5))];
    });
    const active = methods.map(([k,label])=>[label,count(v[k].active_fixtures),pct(v[k].active_estimate),pct(v[k].active_hit),fmt(v[k].active_nll,5)]);
    const coverage = ['2024','2025'].filter(y=>r.coverage?.[y]).map(y=>{
      const x = r.coverage[y];
      return [season(y),count(x.fixtures),count(x.candidates),count(x.news),count(x.evaluatable)];
    });
    const audit = r.audit;
    return f.render()+note('F26 · 英超原測試 2024/25 至 2025/26 · '+name+'。以 FPL 上陣分鐘及 F1 同線機率重建指定球員在任何時間入球，未使用當場正選。')+
      note('沒有正上陣分鐘紀錄可能包括補時才入場的球員，無法確認正式退款。欠缺歷史可售組合及報價，不計 ROI。')+
      facts+table('F26 球員入球與同場組合',['入球分配','預測命中','預測無正分鐘','三態 NLL','Brier','學習權重減本列','差值 95% 區間'],results,scorerMethods.learned)+
      note('三態指命中、未命中、至少一名指定球員沒有正上陣分鐘紀錄。各場等權。NLL 差為學習權重減對照，負差較好，區間按日期重抽。')+
      '<h3>只計所有指定球員均有正上陣分鐘的項目</h3>'+
      table('F26 已有正上陣分鐘紀錄的項目',['入球分配','場數','條件預測','實際命中','二元 NLL'],active,scorerMethods.learned)+
      (key==='sga' && coverage.length?'<h3>兩線共用的球員資料覆蓋</h3>'+
        table('F26 英超球員資料覆蓋',['球季','原場次','候選名單可用','有消息紀錄','可評估場次'],coverage)+
        (finite(audit?.[line+'_matches'])?note('這條線有 '+count(audit[line+'_matches'])+' 場取得 F1 基礎預測。再按各組合所需賽果和預測是否齊備篩選。'):''):'');
  }

  const variants27 = {fixed:'F26 固定收縮',learned:'F26 學習比例',availability:'F27 只調出勤',deep:'F27 校準後'};
  const modes27 = {
    fixed:'兩項修正均退回固定分配',
    availability_only:'只調出勤和分鐘，入球分配退回固定',
    scoring_only:'只調入球分配，出勤和分鐘退回原估算',
    joint:'同時調整出勤、分鐘和入球分配'
  };
  const ready27 = v => v?.fixtures>0 && finite(v.paired?.fixed?.delta) &&
    Object.keys(variants27).every(k=>finite(v[k]?.nll) && finite(v[k].attendance_nll));
  const lines27 = r => Object.entries(lineNames).filter(([line])=>ready27(r?.summary?.[line]?.sga));
  const difference = (a,b) => finite(a) && finite(b) ? a-b : null;
  const bias = (a,b) => gap(difference(a,b));
  const strength = x => finite(x)?x+' 倍':'—';
  const precision = (x,signed=false) => fmt(finite(x) && Math.abs(x)<0.0000005?0:x,6,signed);
  function compare27(v) {
    // All-fixture NLL is the participation loss plus the conditional result loss
    // on the same denominator. active_nll has a different denominator.
    const contrasts = [
      ['校準後 − 固定收縮','deep','fixed',v.paired.fixed],
      ['只調出勤 − 固定收縮','availability','fixed',v.availability_vs_fixed],
      ['校準後 − 只調出勤','deep','availability',v.paired.availability],
      ['校準後 − F26 學習比例','deep','learned',v.paired.learned]
    ];
    const paired = contrasts.filter(([,,,d])=>finite(d?.delta)).map(([label,to,from,d])=>{
      const participation = v[to].attendance_nll-v[from].attendance_nll;
      return [label,precision(d.delta,true),interval(d.interval,precision),precision(participation,true),
        precision(d.delta-participation,true)];
    });
    const rows = Object.entries(variants27).map(([k,name])=>{
      const m = v[k];
      return [name,precision(m.nll),precision(m.attendance_nll),precision(m.nll-m.attendance_nll),fmt(m.brier,5),pct(m.win),pct(m.hit)];
    });
    const ci = v.paired.fixed.interval;
    const attendance = v.deep.attendance_nll-v.fixed.attendance_nll;
    const goals = v.paired.fixed.delta-attendance;
    const shift = x => Math.abs(x)<0.0000005?'持平':x<0?'下降':'上升';
    const leading = Math.abs(Math.abs(attendance)-Math.abs(goals))<0.0000005 ? '' :
      (Math.abs(attendance)>Math.abs(goals)?'主要變化來自出勤部分。':'主要變化來自命中部分。');
    const explanation = '相對 F26 固定收縮，出勤損失'+shift(attendance)+'，命中損失'+shift(goals)+'。'+leading;
    const extra = v.paired.availability?.interval;
    const inconclusive = Array.isArray(extra) && extra[0]<0 && extra[1]>0 ?
      '這項修正的差值區間跨零，未能確認有額外改善。':'';
    const uncertainty = Array.isArray(ci) && ci[0]===0 && ci[1]===0 ? '主要差值及區間均為零。' :
      Array.isArray(ci) && ci.length===2 && ci.every(finite)
      ? (ci[0]<=0 && ci[1]>=0?'主要差值區間包含零，方向未明。':
        '主要差值區間在零'+(ci[1]<0?'以下':'以上')+'，仍需前瞻驗證。'):'未有足夠資料估計主要差值區間。';
    return note(explanation+uncertainty+'每場等權，NLL 差為前者減後者，負數較好。')+
      table('F27 三態 NLL 配對變化',['逐場對照','三態 NLL 差','差值 95% 區間','出勤部分差','命中部分差'],paired,paired[0][0])+
      note('三態為命中、未命中、至少一人未錄正上陣分鐘。先評估所有指定球員是否均有正分鐘，再計入有正分鐘時命中與否的損失。兩部分均按全樣本分攤，相加為三態 NLL。區間按日期重抽，只適用於三態總差。')+
      table('F27 各版本損失及命中率',['分配方式','三態 NLL','出勤部分','命中部分','Brier','預測命中','實際命中'],rows,variants27.deep)+
      note('出勤修正亦會改變預計分鐘和入球份額。「校準後 − 只調出勤」保持同樣出勤估計，量度另加入球修正的變化。'+inconclusive);
  }

  function attendance27(v) {
    const arms = Object.entries(variants27);
    const available = arms.map(([k,name])=>{
      const m = v[k];
      return [name,pct(m.no_positive_minutes),pct(m.unseen),bias(m.no_positive_minutes,m.unseen),
        fmt(m.attendance_nll,5),pct(m.calibration?.appearance_proxy?.ece)];
    });
    const active = arms.map(([k,name])=>{
      const m = v[k];
      return [name,count(m.active_fixtures),pct(m.active_estimate),pct(m.active_hit),bias(m.active_estimate,m.active_hit),
        fmt(m.active_nll,5),pct(m.calibration?.active?.ece)];
    });
    return '<h3>未錄正上陣分鐘 · 至少一名指定球員</h3>'+
      table('F27 未錄正上陣分鐘誤差',['分配方式','預測比例','觀察比例','預測減觀察','出勤 NLL','校準誤差'],available,variants27.deep)+
      note('正偏差代表高估未錄正分鐘的機會。FPL 零分鐘可能包括補時才上陣的球員。')+
      '<h3>只計所有指定球員都錄得正分鐘的項目</h3>'+
      table('F27 正上陣分鐘條件命中',['分配方式','可評場次','預測命中','實際命中','預測減觀察','條件 NLL','校準誤差'],active,variants27.deep)+
      note('條件 NLL 只對有正分鐘的項目計平均。校準誤差按預測機率每 10 個百分點分組，按每場等權計算，只提供全期同場過關樣本。');
  }

  function training27(r,v) {
    const history = Array.isArray(r.training?.history)?r.training.history.filter(t=>finite(t?.seed)):[];
    const schema = r.schema || {}, c = schema.calibration;
    const grid = Array.isArray(c?.scales) && c.scales.every(finite) ? c.scales : [];
    const arms = ['availability','deep'].map(k=>{
      const m = v[k];
      return [variants27[k],pct(m.win_std),pct(m.refund_std),pct(m.conditional_std),pct(m.calibration?.win?.ece)];
    });
    return '<h3>所選樣本 · 不同種子的平均分歧</h3>'+
      table('F27 各種子預測標準差',['分配方式','命中率標準差','未錄正分鐘標準差','條件命中標準差','命中校準誤差'],arms,variants27.deep)+
      note('標準差只反映各次訓練的機率分歧，不能當作置信區間。校準誤差只提供全期同場過關樣本。')+
      '<h3>兩線共用 · 2019/20 至 2022/23 訓練，2023/24 驗證</h3>'+
      (history.length?table('F27 各種子驗證',['隨機種子','最佳輪次','驗證損失'],history.map(t=>[t.seed,count(t.best_epoch),fmt(t.best,5)])):'')+
      note('球員模型用 GRU 讀取最近最多八場紀錄，以隊內注意力和對手資料估算角色、分鐘及入球份額。訓練沒有使用賠率。三個種子先各自產生完整機率，再等權平均。訓練的驗證損失包含多項任務，與測試季三態 NLL 分開解讀。')+
      (grid.length && Array.isArray(c.joint) ?
        table('F27 驗證季修正倍數比較',['出勤修正','出勤 NLL',...grid.map(b=>'入球 × '+b+' 三態 NLL')],
          grid.map((x,i)=>[strength(x),precision(c.attendance?.[i]),...grid.map((_,j)=>precision(c.joint[i]?.[j]))]),strength(schema.roles))+
        note('按驗證季 '+count(c.fixtures)+' 場先選出勤 NLL 最低的一行，再在該行選三態 NLL 最低的入球修正。若同分取較小倍數，零代表保留原有估計。'):'');
  }

  function players27(r,s) {
    const f = filters();
    const line = f.add(s,'deepLine','模型',lines27(r));
    const group = r.summary[line];
    const news = {True:'有賽前消息',False:'無合格賽前消息','1':'有賽前消息','0':'無合格賽前消息'};
    const samples = [['sga','同場過關 · 全期',group.sga]];
    for (const [dimension,title] of [['by_season',k=>season(k)+' · 同場過關'],['by_news',k=>news[k]],['by_template',k=>scorerCases[k]]]) {
      for (const [key,score] of Object.entries(group[dimension]||{})) {
        if (ready27(score) && title(key)) samples.push([dimension+'-'+key,title(key),score]);
      }
    }
    const selection = f.add(s,'selection','評分樣本',samples);
    const view = f.add(s,'assessment','分析',[['paired','三態評分差異'],['attendance','上陣與命中偏差'],['training','種子及校準']]);
    const [,name,v] = samples.find(([k])=>k===selection);
    const pair = v.paired.fixed;
    const schema = r.schema||{};
    const detail = Object.hasOwn(modes27,schema.mode)?modes27[schema.mode]:'';
    const mode = detail ? note('驗證季選定出勤修正 '+strength(schema.roles)+'、入球修正 '+strength(schema.goals)+'。'+detail+'。'):'';
    const stats = cards([['場次 / 項目',count(v.fixtures)+' / '+count(v.attempts)],['較 F26 固定收縮 NLL 差',precision(pair.delta,true)],
      ['差值 95% 區間',interval(pair.interval,precision)],['未錄正分鐘 · 預測減觀察',bias(v.deep.no_positive_minutes,v.deep.unseen)]]);
    return f.render()+note('F27 · 英超 2024/25 至 2025/26 · '+name+'。沿用 F26 相同球員和選項，在同一條線內配對比較。'+
      'FPL 正上陣分鐘只作出勤指標，無法核實退款及 ROI。')+
      mode+stats+(view==='training'?training27(r,v):view==='attendance'?attendance27(v):compare27(v));
  }

  const populations30 = {F1:'F1 · 五大聯賽',F7:'F7 · 擴充聯賽'};
  const perspectives30 = {pairs:'兩場配對',tails:'單場高信心',metrics:'單場全部',spread:'角球波動',coverage:'資料覆蓋'};
  const families30 = {CHL:'全場',CHH:'主隊',CHA:'客隊',FCH:'半場',CFH:'半場主隊',CFA:'半場客隊'};
  const sources30 = {original:'原模型',f30:'F30 校準',baseline:'聯賽平均'};
  const year30 = y => season(y)+(Number(y)===2026?' 季中':'');
  const bet30 = code => {
    const [prefix,n] = String(code).split(':');
    return (families30[prefix]||prefix)+'細 '+n+' 角';
  };
  const case30 = x => x.a+'|'+x.b;
  const pairName30 = code => code.split('|').map(bet30).join(' ＋ ');
  const unique30 = items => [...new Set(items)];
  const ready30 = r => Array.isArray(r?.pairs) && r.pairs.some(v=>v?.n>0 && finite(v.f30?.expected_failed));
  const totals30 = (rows,key) => rows.length && rows.every(v=>finite(v[key])) ?
    rows.reduce((n,v)=>n+v[key],0) : null;
  function mean30(rows,read) {
    const valid = rows.filter(v=>v.n>0);
    const n = totals30(valid,'n');
    return n && valid.every(v=>finite(read(v))) ? valid.reduce((s,v)=>s+read(v)*v.n,0)/n : null;
  }
  // One pair per UK date. Pool counts for Wilson intervals, never t bounds.
  function wilson30(n,hits) {
    if (!n || !finite(hits)) return null;
    const p=hits/n,z=1.959963984540054,d=1+z*z/n;
    const centre=(p+z*z/(2*n))/d;
    const margin=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
    return [Math.max(0,centre-margin),Math.min(1,centre+margin)];
  }
  function pool30(rows) {
    const usable = rows.filter(x=>x.n>0);
    const n = totals30(usable,'n')||0;
    const failures = totals30(usable,'failures');
    const both = mean30(usable,x=>x.both_failed);
    const lost = finite(both)?Math.round(n*both):null;
    const daily = usable.every(x=>x.n===x.days) && unique30(usable.map(v=>v.season)).length===usable.length;
    const stats = {n,failures,lost,failed:n && finite(failures)?failures/n:null,days:totals30(usable,'days'),
      both_failed:both,leg_failed:mean30(usable,x=>x.leg_failed),
      failed_ci:daily && finite(both)?wilson30(n,failures):null,both_ci:daily?wilson30(n,lost):null,
      delta_nll:mean30(usable,x=>x.delta_nll)};
    for (const key of Object.keys(sources30)) {
      stats[key]={};
      for (const field of ['expected_failed','expected_leg_failed','independent_both_failed','residual_product','nll','brier','top1']) {
        stats[key][field]=mean30(usable,x=>x[key]?.[field]);
      }
    }
    return stats;
  }
  const confidence30 = ci => interval(ci,x=>fmt(x*100,2))+(ci?.length===2?' 百分點':'');
  function riskRows30(rows,paired) {
    const all = rows.filter(x=>x.n>0);
    if (!all.length) return '';
    const data = all.map(x=>[year30(x.season),count(x.n),count(x.failures),pct(x.failed),
      pct(x.original?.expected_failed),pct(x.f30?.expected_failed),fmt(x.delta_nll,5,true),interval(x.delta_ci,y=>fmt(y,5))]);
    return table('F30 逐季失守與配對分數',['球季',paired?'組數':'場次','失守','實失率','原估失守','F30 估失守','NLL 差','差值 95% 區間'],data)+
      note('NLL 差為 F30 減原模型，負數較好。各季區間按英國日期分組計算，少於 30 個有效日或無可估計變異時留空。三季總數按有效樣本加權，區間不跨季平均。');
  }
  function accuracy30(total,rows,pair) {
    const base = rows.length===1 ? rows[0] : null;
    const compare = Object.entries(sources30).map(([id,title])=>{
      const q = total[id];
      const cells = [title,pct(q.expected_failed),bias(total.failed,q.expected_failed),fmt(q.nll,5),fmt(q.brier,5),pct(q.top1)];
      if (base?.f30?.gap_ci || base?.original?.gap_ci) cells.push(confidence30(base[id]?.gap_ci));
      return cells;
    });
    return table('F30 同樣本風險比較',['模型','估計失守率','實失減預計','NLL','Brier','首選命中率','誤差 95% 區間'].slice(0,compare[0].length),compare,sources30.f30)+
      note('實失減預計為正，表示低估風險。'+(pair?'兩場估算假設各場獨立。':'各模型在同一組已知賽果計分。'));
  }
  function pairRisk30(total,rows,line,alternate) {
    const one = rows.length===1 ? rows[0] : null;
    const counts = cards([['已核對組數',count(total.n)],['至少一場失守',count(total.failures)+' 組 · '+pct(total.failed)],
      ['實失率 95% 區間',interval(total.failed_ci,pct)],['兩場同失',count(total.lost)+' 組 · '+pct(total.both_failed)]]);
    const entries = [[line,total]];
    if (alternate?.n && total.n===alternate.n && total.failures===alternate.failures && total.lost===alternate.lost) {
      entries.push([line==='sport'?'odds':'sport',alternate]);
    }
    const overview = entries.sort(([a],[b])=>Number(a==='odds')-Number(b==='odds')).map(([k,t])=>{
      const old = t.original.expected_failed, next = t.f30.expected_failed;
      const out = !finite(old) || !finite(next)?'—':Math.abs(t.failed-next)<0.00005?'接近實績':
        next<t.failed?(next>old?'較接近，仍低估':'低估失守率'):(next<old?'較接近，仍高估':'高估失守率');
      return [lineNames[k],pct(old),pct(next),pct(t.failed),bias(t.failed,next),out];
    });
    const risk = [
      ['每場平均',total.leg_failed,'expected_leg_failed',one?.leg_ci],
      ['至少一場失守',total.failed,'expected_failed',total.failed_ci],
      ['兩場同失',total.both_failed,'independent_both_failed',total.both_ci]
    ].map(([label,failed,field,ci])=>[label,pct(failed),interval(ci,pct),
      ...Object.keys(sources30).map(k=>pct(total[k][field]))]);
    const chosen = '<h3>'+esc(lineNames[line])+'線 · 固定入選場次</h3>';
    const extra = one?.f30?.residual_ci?' 殘差乘積 95% 區間為 '+interval(one.f30.residual_ci,precision)+'。':'';
    return counts+table('F30 至少一場失守的估計',['評分線','原估失守率','F30 估失守率','實際失守率','實失減 F30','樣本觀察'],overview,lineNames[line])+
      note('每個英國日最多一組。'+count(totals30(rows,'scheduled_days'))+' 日有足夠賽程，選出 '+count(totals30(rows,'selected'))+' 組，欠完整資料不補選。'+
        (entries.length===2?'雙線使用同一批組合，只計一次。':'')+'差值按未四捨五入的機率計算。')+
      chosen+table('F30 獨立假設與兩場同失',['失守口徑','實際','實際 95% 區間','原估計','F30 估計','聯賽平均'],risk)+
      note('若兩場細角機率為 p 和 q，獨立估算至少一失為 1 − pq，同失為 (1 − p)(1 − q)。每組先算再平均。至少一失及同失的實績採 Wilson 區間，個別比賽日仍可能相關。')+
      note('F30 兩場預測殘差乘積平均 '+precision(total.f30.residual_product)+'。'+extra+'共同預測偏差也會影響此值，不能單憑它判定兩場相關。')+
      riskRows30(rows,true)+accuracy30(total,rows,true);
  }
  function spread30(rows,coverage) {
    const names = Object.keys(sources30);
    if (coverage) {
      return table('F30 角球資料覆蓋',['樣本','賽程','有雙方角球結果','原模型','F30','聯賽平均'],rows.map(x=>[
        year30(x.season)+' · '+(x.scope==='full'?'全場':'半場'),count(x.scheduled),count(x.labelled),...names.map(k=>count(x[k]))]))+
        note('按比賽及時段分別列出已核實兩隊角球數及各模型預測場次。個別主隊或客隊盤可有不同已知場數。F7 未有足夠半場證據。');
    }
    const ratio = x => finite(x)?fmt(x,3):'—';
    const data = rows.map(v=>[year30(v.season),count(v.n),fmt(v.observed_mean,2),...names.map(k=>ratio(v[k]?.error_ratio))]);
    const details = names.map(k=>{
      const mse=mean30(rows,x=>x[k]?.mse), variance=mean30(rows,x=>x[k]?.variance);
      return [sources30[k],fmt(mean30(rows,x=>x[k]?.mean),3),fmt(variance,3),fmt(mse,3),
        ratio(finite(mse) && variance>0?mse/variance:null)];
    });
    return cards([['評分場次',count(totals30(rows,'n'))],['實際角球均值',fmt(mean30(rows,x=>x.observed_mean),3)],
      ['原模型誤差比',details[0][4]],['F30 誤差比',details[1][4]]])+
      table('F30 預估波動與實際誤差',['估計','預測均值','平均預測方差','均方誤差','誤差比'],details,sources30.f30)+
      table('F30 逐季角球波動',['球季','場次','實際均值','原模型誤差比','F30 誤差比','聯賽平均誤差比'],data)+
      note('誤差比為角球數均方誤差除以平均預測方差。高於 1 可能來自預測均值有偏差，亦可能是低估波動。');
  }

  function corners30(r,s) {
    const f = filters();
    const modes = Object.entries(perspectives30).filter(([k])=>Array.isArray(r[k]) && r[k].length);
    const view = f.add(s,'risk','分析',modes);
    const isPair = view==='pairs', tail = view==='tails';
    let rows = r[view];
    const version = f.add(s,'version','組別',Object.entries(populations30).filter(([k])=>rows.some(x=>x.version===k)));
    rows = rows.filter(x=>x.version===version);
    const years = unique30(rows.map(x=>x.season)).sort();
    const chosen = f.add(s,'period','球季',[['all',years.length+' 季合計'],...years.map(y=>[String(y),year30(y)])]);
    if (chosen!=='all') rows = rows.filter(x=>String(x.season)===chosen);
    let title = '', policy, threshold;
    if (isPair) {
      const pairs = unique30(rows.map(case30));
      const preferred = 'CHL:15.5|CHL:14.5';
      const sorted = pairs.includes(preferred)?[preferred,...pairs.filter(k=>k!==preferred)]:pairs;
      policy = f.add(s,'policy','原模型選場',[['both','雙線同達標'],...Object.entries(lineNames)]);
      const key = f.add(s,'pair','兩場盤口',sorted.map(k=>[k,pairName30(k)]));
      rows = rows.filter(x=>case30(x)===key && x.policy===policy);
      title = pairName30(key);
    } else if (tail || view==='metrics') {
      const markets = unique30(rows.map(x=>x.market));
      const preferred = 'CHL:15.5';
      const sorted = markets.includes(preferred)?[preferred,...markets.filter(k=>k!==preferred)]:markets;
      const market = f.add(s,'market','盤口',sorted.map(k=>[k,bet30(k)]));
      rows = rows.filter(x=>x.market===market);
      title = bet30(market);
      if (tail) {
        const sel = f.add(s,'choose','選場機率',[['original','原模型'],['f30','F30 校準']]);
        rows = rows.filter(x=>x.selection===sel);
      }
    } else if (view==='spread') {
      const family = f.add(s,'family','範圍',unique30(rows.map(x=>x.family)).map(k=>[k,families30[k]+'角球']));
      rows = rows.filter(x=>x.family===family);
      title=families30[family]+'角球';
    }
    if (isPair || tail) {
      threshold = f.add(s,'threshold',isPair?'每場細角機率':'細角機率',
        unique30(rows.map(x=>x.threshold)).sort().map(n=>[String(n),'至少 '+Math.round(100*n)+'%']));
      rows = rows.filter(x=>x.threshold===Number(threshold));
    }
    const options = Object.entries(lineNames).filter(([k])=>rows.some(x=>x.line===k));
    const line = options.length>1?f.add(s,'riskLine',isPair?'詳細評分':'預測線',options):options[0]?.[0];
    const data = rows.filter(x=>x.line===line);
    const start = f.render()+note('F30 · 角球細盤失守風險。沿用 2023/24 校準，2024/25 至 2026/27 季中為歷史重建。沒有同期馬會可售及報價證據，不代表可買或獲利，不影響 AC1 封存。');
    const end = finite(r.dashboard_rows)?note('研究逐場評分共 '+count(r.dashboard_rows)+' 行，包含不同模型、盤口及配對，並非獨立比賽數。'):'';
    if (view==='spread'||view==='coverage') return start+spread30(data,view==='coverage')+end;
    const total = pool30(data);
    const alt = policy==='both'?pool30(rows.filter(x=>x.line!==line)):null;
    const head = '<h3>'+esc(title)+(threshold?' · 每場 ≥ '+Math.round(100*Number(threshold))+'%':'')+'</h3>';
    const caution = isPair ? note('只取英國時間 09:00 後開賽的不同場次。原模型先按第一盤細角機率選最高一場，再按第二盤選另一場，雙線達標用兩線較低值。F30 在原選項評分，未按賽果更換。每場門檻不等於整組命中率。') :
      tail?note('單場高信心只列四個主要盤口。按不同模型或門檻選出的樣本可以不同，組別可能重疊。'):note('按盤口在舊模型、F30、聯賽平均及已核實角球結果均齊備的場次計分。');
    if (!total.n) return start+head+note('這組未有足夠可核對結果，無法計算失守率。')+caution+end;
    if (isPair) return start+head+pairRisk30(total,data,line,alt)+caution+end;
    return start+head+cards([['已核對場次',count(total.n)],['失守次數',count(total.failures)],['實際失守率',pct(total.failed)],['F30 估失守率',pct(total.f30.expected_failed)]])+
      accuracy30(total,data,false)+riskRows30(data,false)+caution+end;
  }

  const periods31 = {rolling:'原測試 · 2024/25–2025/26',extension:'季中外推 · 2026/27'};
  const strategies31 = {f31:'F31',f9cal:'F9 校準',f9:'F9 原始',mean:'三模型等權',f8:'F8',f20:'F20',guard:'F31 保守',agree:'F31 保守＋一致'};
  const views31 = {pressure:'原價及水位壓力',paired:'固定選項的機率偏差',stability:'回報與時間穩定性',closing:'收市對照 · CLV',groups:'賠率及方向分組',scores:'全樣本預測評分'};
  const slice31 = (r,line,period) => r?.lines?.[line]?.[period]?.periods?.[period==='rolling'?'test':'extension'];
  const strategiesFor31 = p => p?.pressure?.original?.strategies;
  const sample31 = (r,l,p) => strategiesFor31(slice31(r,l,p))?.f31?.reselected;
  const lines31 = r => ['odds','sport'].filter(l=>Object.keys(periods31).some(p=>strategiesFor31(slice31(r,l,p))));
  const profit31 = v => v?.bets>0 ? pct(v.roi,true) : '—';
  const units31 = v => finite(v) ? fmt(v,2,true) : '—';
  const roi31 = v => finite(v?.bets) ? (v.bets>0 ? count(v.bets)+' 注 · '+profit31(v) : '0 注 · 無 ROI') : '欠資料';
  const odds31 = x => finite(x)?fmt(x,2):'—';
  const money31 = x => finite(x)?fmt(x,5,true):'—';
  const gapCI31 = pair => Array.isArray(pair)&&pair.length===2&&pair.every(finite)?
    pair.map(v=>fmt(v*100,2)).join(' 至 ')+' 百分點':'—';
  function overview31(r) {
    const odds=sample31(r,'odds','rolling'), next=sample31(r,'odds','extension');
    const pure=sample31(r,'sport','rolling'), extension=sample31(r,'sport','extension');
    const intro = ['F31 · 主客和。只按海外 Bet365 非收市價回放，不能視為馬會投注 ROI。'];
    if (odds?.bets>0 && odds.dates<30) intro.push('有賠率線原測試僅 '+count(odds.bets)+' 注、'+count(odds.dates)+' 日，樣本不足以確認盈利。');
    if (next?.bets===0) intro.push('其外推沒有達標注，無從計算 ROI。');
    if (pure?.roi<0 && extension?.roi<0) intro.push('無賠率線兩段均錄得虧損。');
    return '<h3>F31 原價選注 · 兩段分開核算</h3>'+
      cards([['有賠率 · 原測試',roi31(odds)],['有賠率 · 外推',roi31(next)],['無賠率 · 原測試',roi31(pure)],['無賠率 · 外推',roi31(extension)]])+
      note(intro.join(''));
  }

  function pricing31(period,key,obs) {
    const rows=[['原價',roi31(obs),roi31(obs)]];
    const stats = (name,v) => [name,count(v?.bets),odds31(v?.mean_price),pct(v?.p),pct(v?.hit),gap(v?.bias),pct(v?.ev,true),gap(v?.ev_error)];
    const estimates=[stats('原價',obs)],changes=[];
    let dropped=0;
    for (const level of [108,110,113,116]) {
      const alt=period.pressure[level]?.strategies?.[key];
      if (!alt) continue;
      const {fixed,reselected:re}=alt;
      rows.push([level+'%',roi31(fixed),roi31(re)]);
      estimates.push(stats(level+'%',re));
      if (re?.bets===0) dropped++;
      const compared = alt.original_bets>0 || re?.bets>0;
      changes.push([level+'%',count(alt.original_bets),count(alt.skipped_bets),
        alt.original_bets>0?pct(alt.retention):'—',compared?units31(alt.price_delta):'—',compared?units31(alt.selection_delta):'—']);
    }
    const warning = dropped===4 && obs?.bets>0 ? '四個水位按新價重選均為零注，固定回報只供比較。' : '';
    return note('保留預測，只改三價倒數和。固定欄沿用原注，重選欄按新價再套用原規則。'+warning)+
      '<div class="fs-pressure">'+table('F31 主客和價格壓力',['水位','固定 · 注數及 ROI','重選 · 注數及 ROI'],rows,'原價')+'</div>'+
      note('任一新價不高於 1，整場略過。模擬水位不代表實際可買價格。')+
      (changes.length?'<details id="fs31-changes"><summary>改價與重選的淨盈虧變化</summary>'+
        table('F31 改價與重新選注的影響',['水位','原注數','略過原注','留存率','改價影響','重選影響'],changes)+
        note('每注一單位。改價影響比較有效原注在改價前後的總盈虧，重選影響再比較重選與固定的總盈虧。留存率以全部原注為分母。')+'</details>':'')+
      '<details id="fs31-estimates"><summary>各水位重選後的命中率與預測偏差</summary>'+
      table('F31 逐檔重選偏差',['水位','注數','均價','預計命中','命中率','機率偏差','預計 ROI','回報誤差'],estimates)+
      note('偏差及回報誤差均為估計減實際，正值代表高估。')+'</details>';
  }

  function bias31(strategy,label) {
    const v=strategy?.same_side;
    if (!v?.n) return note('此方法沒有入選項目可供逐注比較。');
    const rows = [['原方法 · '+label,'original'],['F31 同一選項','f31']].map(([name,k])=>[
      name,precision(v[k+'_nll']),gap(v[k+'_bias']),gapCI31(v.ci?.date?.[k+'_bias']),
      gap(v[k+'_ev_error']),gapCI31(v.ci?.date?.[k+'_ev_error'])]);
    return note('在 '+count(v.n)+' 個原選項固定同一場、同一方向和同一價格，比較兩份預測。F31 不重選，這裏比較的是該選項命中與否的二元 NLL。')+
      table('F31 固定方向的逐注偏差',['模型','二元 NLL','機率偏差','偏差 95% 區間','回報估值誤差','誤差 95% 區間'],rows,'F31 同一選項')+
      note('F31 減原方法的 NLL 差 '+precision(v.delta_nll,true)+'，按日重抽 95% 區間 '+interval(v.ci?.date?.delta_nll,precision)+'。負差表示 F31 較好。')+
      note('機率偏差為預測機率減命中率。回報估值誤差為預計淨回報減實際淨回報。正值表示高估。');
  }
  function closing31(q) {
    if (!(q?.closing_n>0)) return note('沒有可核對的收市報價樣本。');
    return cards([['可配對收市價',count(q.closing_n)+' 注'],['收市去水估值',pct(q.closing_roi,true)],
      ['去水機率變化',gap(q.move_p)],['配對注實際 ROI',pct(q.actual_on_closing_roi,true)]])+
      note('CLV 以同一選項的收市去水機率乘原價再減一估算。原先同批的比例去水估值為 '+pct(q.fair_on_closing_roi,true)+'。機率變化為收市減原先，只作事後核對。')+
      table('F31 全部原注的模型與去水估值',['原注','模型預計 ROI','比例去水估值','冪次去水估值','實際 ROI'],
        [[count(q.bets)+' 注',pct(q.ev,true),pct(q.fair_roi,true),pct(q.power_roi,true),profit31(q)]])+
      note('收市資料未用於選注。去水估值取決於所用方法，與真正成交回報有別。');
  }

  function stability31(q,paired) {
    if (!(q?.bets>0)) return note('沒有入選注，無法評估回報或波動。');
    const rows = [['日',q.dates,q.without_best_date,q.ci?.date],['季',q.seasons,q.without_best_season,q.ci?.season]].map(([title,n,omit,ci])=>
      ['按'+title,count(n),interval(ci?.roi,pct),omit?.removed && title==='季'?season(omit.removed):omit?.removed,
        count(omit?.remaining),omit?.remaining>0?pct(omit.roi,true):'—']);
    const ref = strategies31[paired?.reference];
    return cards([['實際淨 ROI',profit31(q)],['盈虧單位',units31(q.profit)],['日終最大回撤',fmt(q.drawdown,2)],['虧損日 / 入選日',count(q.losing_dates)+' / '+count(q.dates)]])+
      table('F31 按日期及球季重抽',['區間','活躍組數','ROI 95% 區間','剔除最佳','餘下注數','餘下 ROI'],rows)+
      note('按日及按季分別重抽。少於 30 個活躍日或 4 個活躍季，不報相應區間。最佳日或季按總淨利選出，再移除整組檢查結果是否集中。')+
      (ref&&finite(paired.per_match_delta)?note('按全部可比賽事計算，包括沒有下注的場次。與 '+ref+' 相比，每場淨利差 '+money31(paired.per_match_delta)+' 單位，按日 95% 區間 '+interval(paired.ci?.date?.delta,money31)+'。'):'');
  }

  function groups31(groups,grouping) {
    const ranges = {
      price:{lt2:'低於 2','2_3':'2 至低於 3','3_5':'3 至低於 5','5_8':'5 至低於 8',ge8:'8 或以上'},
      side:{H:'主勝',D:'和局',A:'客勝'},split:{high:'高分歧',ordinary:'一般'}
    };
    const rows = Object.entries(ranges[grouping]).filter(([id])=>groups?.[id]).map(([id,label])=>{
      const v=groups[id];
      return [label,count(v.bets),count(v.wins),odds31(v.mean_price),pct(v.p),pct(v.hit),gap(v.bias),
        pct(v.ev,true),profit31(v),units31(v.bets>0?v.profit:null)];
    });
    return table('F31 分組選注偏差',['分組','注數','命中','均價','預計命中','命中率','預測減命中','預計 ROI','實際 ROI','淨盈虧'],rows)+
      note('各分類都以本策略在原價下選中的項目計算。正偏差表示高估命中率。一注會同時屬於賠率、方向和模型分歧三個類別，各類不能相加。');
  }

  function scores31(p) {
    const full=p.full;
    if (!full?.n) return note('此線沒有完整預測可評分。');
    const rows=Object.entries(strategies31).filter(([k])=>finite(full[k]?.nll)).map(([k,name])=>{
      const m=full[k];
      return [name,precision(m.nll),fmt(m.brier,5),pct(m.top1),k==='f31'?'基準':precision(m.f31_minus_nll,true),
        k==='f31'?'—':interval(full.paired_ci?.date?.[k],precision)];
    });
    return table('F31 全樣本主客和預測',['模型','三項 NLL','Brier','首選命中','F31 減本列 NLL','差值 95% 區間'],rows,'F31')+
      note('全樣本評分包含沒有模擬下注的場次，按日重抽區間。F31 減本列為負，代表 F31 在相同場次的三項 NLL 較好，未必改善投注回報。');
  }

  function had31(r,s) {
    const f=filters();
    const view=f.add(s,'review','分析',Object.entries(views31));
    const line=f.add(s,'hadLine','預測線',lines31(r).map(k=>[k,lineNames[k]]));
    const period=f.add(s,'window','時段',Object.entries(periods31).filter(([k])=>strategiesFor31(slice31(r,line,k))));
    const p=slice31(r,line,period),strategies=strategiesFor31(p);
    const pickSet=view==='paired'?['f9cal','mean','f9','f8','f20']:Object.keys(strategies31);
    const choices=pickSet.filter(k=>strategies[k]).map(k=>[k,strategies31[k]]);
    const key=view==='scores'?'':f.add(s,view==='paired'?'reference':'rule',view==='paired'?'固定選項':'選注方法',choices);
    const group=view==='groups'?f.add(s,'bucket','分組',[['price','原賠率'],['side','主和客'],['split','模型分歧']]):'';
    const method=strategies[key], q=method?.reselected;
    const controls=f.render();
    const scope=note(lineNames[line]+'線 · '+periods31[period]+' · 賽程 '+count(p.total)+' 場，完整預測 '+count(p.full?.n)+' 場，有效三價 '+count(p.pressure.original.eligible)+' 場。'+
      (line==='odds'?'F8 和 F20 使用過 Bet365 非收市價，預測與結算來源有重疊。':'賠率只用於選注及評價，沒有用作模型輸入。'));
    let body;
    if (view==='scores') body=scores31(p);
    else if (!method) body=note('未有完整策略記錄。');
    else if (view==='pressure') body=pricing31(p,key,q);
    else if (view==='paired') body=bias31(method,strategies31[key]);
    else if (view==='closing') body=closing31(q);
    else if (view==='groups') body=groups31(method.groups,group);
    else body=stability31(q,method.paired);
    const label = key && method ? '<h3>'+esc(strategies31[key])+' · 原價 '+esc(roi31(q))+'</h3>':'';
    const rule = key==='guard' || key==='agree' ? note('保守規則還須扣除 1.645 倍模型不確定度後達標。'+
      (key==='agree'?'一致規則另要求三個母模型對同一方向的估計回報均非負。':'')+'未達標不改選第二項。'):'';
    return overview31(r)+controls+scope+label+rule+body+
      note('每場最多一注，選估計淨回報最高且達 '+pct(r.threshold)+' 的方向。沒有入選注時 ROI 留空。'+
        (finite(r.dashboard_rows)?'跨季完整樣本及配價對照共 '+count(r.dashboard_rows)+' 行逐場評分，當中有重複賽事。':''));
  }

  const targets32 = {CHL15_90:'全場細 15.5 角 ≥ 90%',HAD:'主客和機率首選',CHL14_90:'全場細 14.5 角 ≥ 90%',
    CHL13_90:'全場細 13.5 角 ≥ 90%',CHL15_95:'全場細 15.5 角 ≥ 95%'};
  function cross32(r,s) {
    if (!Array.isArray(r?.rows) || !r.rows.length) return '';
    let rows = r.rows.filter(x=>x && finite(x.n) && x.target in targets32);
    if (!rows.length) return '';
    const f = filters();
    const choose = (field,label,options) => {
      const available = options.filter(([key])=>rows.some(x=>String(x[field])===key));
      const selected = f.add(s,'cross_'+field,label,available);
      rows = rows.filter(x=>String(x[field])===selected);
    };
    choose('scope','配對',[['day','同日'],['league_day','同日同聯賽']]);
    choose('version','版本',Object.entries(populations30));
    choose('line','預測線',Object.entries(lineNames));
    choose('season','測試季',unique30(rows.map(x=>x.season)).sort().map(y=>[String(y),year30(y)]));
    choose('target','目標',Object.entries(targets32));
    const v = rows[0];
    if (!v) return '';
    const gates = Array.isArray(r.decision)?r.decision.filter(t=>typeof t?.candidate==='boolean'):[];
    const gate = v.scope==='day' && gates.find(x=>x.line===v.line && x.target===v.target && x.version===v.version);
    const passed = gates.filter(d=>d.candidate).length;
    const status = gates.length?count(passed)+' / '+count(gates.length)+' 主組通過':'未完成評估';
    const totals = '累計配對 '+count(r.pairs??totals30(r.rows,'selected'))+' 組，可核對 '+count(totals30(r.rows,'n'))+
      ' 組。不同方案會重用賽事，不能視為獨立樣本。';
    const intro = '<div class="football-studies card fs32"><details id="fs32-review"><summary>F32 · 跨場關聯對照 <span class="count">'+status+'</span></summary>'+
      note('解封後探索 · '+totals+'缺同期馬會報價，不估計歷史 ROI。')+f.render();
    const end = '</details></div>';
    if (!v.n || !v.models?.f32 || !v.models?.[v.reference]) return intro+note('這組欠缺完整配對成績。')+end;
    const models = {original:'原模型 · 獨立',f30:'F30 · 獨立',f32:'F32 · 關聯修正'};
    const rows32 = Object.entries(models).filter(([k])=>v.models[k]).map(([k,label])=>{
      const m=v.models[k];
      return [label,pct(m.hit),pct(m.wipeout),pct(m.both_lost),precision(m.joint?.nll),precision(m.survival?.nll)];
    });
    const comparison = [['四種結果',v.joint],['兩場同中與否',v.survival]].map(([name,m])=>[
      name,precision(m?.delta,true),interval(m?.ci,precision),interval(m?.adjusted_ci,precision)]);
    const desc = gate ? (gate.candidate?'這個主組通過兩期門檻。':'這個主組未通過兩期門檻。'):'此為探索分組，不計入主組通過數。';
    return intro+cards([['可核對 / 入選',count(v.n)+' / '+count(v.selected)],['有效週數',count(v.weeks)],
      ['至少一場失守',pct(v.wipeout)],['兩場同失',pct(v.both_lost)]])+
      table('F32 同批配對的聯合機率',['模型','估兩場同中','估至少一失','估兩場同失','四格 NLL','同中 NLL'],rows32,models.f32)+
      note('四格為兩場同中、只中第一場、只中第二場或兩場同失。以下 NLL 差是 F32 減「'+models[v.reference]+'」，負數較好。')+
      table('F32 以英國曆週分組的差值區間',['評分','NLL 差','95% 區間','八組校正後區間'],comparison)+
      note(desc+'每個主要同日組須在兩期各有 200 對和 20 個有效週，兩項校正區間上限均低於零，失守與同失偏差不增加，並通過訓練檢查。')+
      note('以 '+season(r.train)+' 擬合關聯。同一英國日內按預定次序相鄰配對，落單不補，'+
        '並在同一聯賽內另配一次。區間按英國曆週分組，少於 12 週或沒有變異時留空。'+
        (finite(r.dashboard_rows)?'各模型與目標共 '+count(r.dashboard_rows)+' 行評分。':''))+end;
  }

  function render(el,state) {
    const r = state.data || {};
    const pages = [];
    if (pools23(r.f23).length && r.f23.train && r.f23.validation && r.f23.test) pages.push(['f23',travel]);
    if (ready24(r.f24?.overall) && r.f24.line==='sport' && r.f24.end) pages.push(['f24',sameGame]);
    if (Array.isArray(r.f25?.rows) && r.f25.rows.some(ready25) && finite(r.f25.threshold) && finite(r.f25.unit)) pages.push(['f25',coupons]);
    if (lines26(r.f26).length) pages.push(['f26',scorers]);
    if (lines27(r.f27).length) pages.push(['f27',players27]);
    if (ready30(r.f30)) pages.push(['f30',corners30]);
    if (lines31(r.f31).length) pages.push(['f31',had31]);
    const extra = cross32(r.f32,state.f32);
    if (!pages.length && !extra) {
      if (el.firstChild) el.replaceChildren();
      state.html = '';
      return;
    }
    if (!state.page && pages.length) state.page = pages.some(([k])=>k==='f31')?'f31':pages.some(([k])=>k==='f30')?'f30':pages[0][0];
    const [key,component] = pages.find(([k])=>k===state.page) || pages[0] || [];
    state.current = key;
    const tabs = pages.map(([k])=>'<button type="button" data-fs-page="'+k+'" aria-pressed="'+(k===key)+'">'+
        '<span>'+k.toUpperCase()+'</span>'+titles[k]+'</button>').join('');
    const html = (component?'<div class="football-studies card"><div class="panel-head"><h2>延伸研究</h2>'+
      '<div class="seg" role="group" aria-label="研究項目">'+tabs+'</div></div>'+
      '<div class="fs-alert">解封後探索 · 歷史重建，尚未經獨立賽前驗證</div>'+
      component(r[key],state[key])+'</div>':'')+extra;
    if (state.html===html && el.firstElementChild) return;
    const active = el.contains(document.activeElement) ? document.activeElement.dataset : null;
    const opened = new Set([...el.querySelectorAll('details[open]')].map(d=>d.id));
    const offsets = Array.from(el.querySelectorAll('.fs-table'),t=>t.scrollLeft);
    el.innerHTML = html;
    el.querySelectorAll('details').forEach(d=>{d.open=opened.has(d.id);});
    state.html = html;
    if (active) {
      const next = [...el.querySelectorAll('[data-fs],[data-fs-page]')].find(b=>
        (active.fs && b.dataset.fs===active.fs) || (active.fsPage && b.dataset.fsPage===active.fsPage));
      next?.focus({preventScroll:true});
    }
    el.querySelectorAll('.fs-table').forEach((t,i)=>{t.scrollLeft=offsets[i]||0;});
  }

  function mount(el,study) {
    if (!el) return;
    let state = views.get(el);
    if (!state) {
      state = {f23:{},f24:{},f25:{},f26:{},f27:{},f30:{},f31:{},f32:{}};
      views.set(el,state);
      el.addEventListener('change',e=>{
        if (!e.target.matches('select[data-fs]')) return;
        state[e.target.closest('#fs32-review')?'f32':state.current][e.target.dataset.fs] = e.target.value;
        render(el,state);
      });
      el.addEventListener('click',e=>{
        const button = e.target.closest('button[data-fs-page]');
        if (!button) return;
        state.page = button.dataset.fsPage;
        render(el,state);
      });
    }
    state.data = study;
    render(el,state);
  }

  window.PitchStudies = {mount};
})();

;
// AC1 only reads the published paper ledger. There is no link to the private bet builder.
(() => {
  'use strict';
  const instances = new WeakMap();
  const versions = {F1:'F1 · 五大聯賽', F7:'F7 · 擴充聯賽'};
  const policies = {both:'雙線達標', sport:'無賠率', odds:'有賠率'};
  const formulas = {'2x1':'2 串 1','3x1':'3 串 1','3x4':'3 串 4'};
  const stages = {pending:'待核對',settled:'已核算',void:'全票退款',unresolved:'未能核實'};
  const results = {win:'全贏',half_win:'半贏',push:'退回本金',half_loss:'半輸',loss:'全輸',void:'退款'};
  const markets = {
    HAD:'主客和',FHA:'半場主客和',HHA:'讓球主客和',HDC:'讓球',FHH:'半場讓球',
    CRS:'波膽',FCS:'半場波膽',TTG:'總入球',HFT:'半全場',FTS:'第一隊入球',OOE:'入球單雙',
    HIL:'入球大細',FHL:'半場入球大細',HLH:'主隊入球大細',HLA:'客隊入球大細',
    FLH:'半場主隊入球大細',FLA:'半場客隊入球大細',CHL:'角球大細',FCH:'半場角球大細',
    CHD:'角球讓球',FHC:'半場角球讓球',CHH:'主隊角球大細',CHA:'客隊角球大細',
    CFH:'半場主隊角球大細',CFA:'半場客隊角球大細'
  };
  const sides = {H:'主勝',A:'客勝',D:'和局',O:'大',U:'細',HO0:'主其他 · 客無入球',
    HO1:'主其他 · 客有入球',AO0:'客其他 · 主無入球',AO1:'客其他 · 主有入球',DO:'其他和局'};
  const finite = Number.isFinite;
  const esc = x => String(x ?? '—').replace(/[&<>"']/g,c=>({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));
  const pick = (map,k,fallback) => Object.hasOwn(map,k)?map[k]:fallback;
  const count = n => finite(n)?n.toLocaleString('en-US'):'—';
  const signed = n => n>0?'+'+n:String(n).replace('-','−');
  const pct = (n,sign=false) => finite(n)?(sign&&n>0?'+':'')+(100*n).toFixed(2).replace('-','−')+'%':'—';
  const points = n => finite(n)?(n>0?'+':'')+(100*n).toFixed(2).replace('-','−')+' 個百分點':'—';
  const money = n => finite(n)?(n<0?'−':'')+'HK$'+Math.abs(n).toLocaleString('en-US',{maximumFractionDigits:2}):'—';
  const price = n => finite(n)?n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6}):'—';
  const time = (iso,short=false) => {
    if (typeof iso!=='string'||!/(Z|[+-]\d{2}:\d{2})$/.test(iso)||!finite(Date.parse(iso))) return '—';
    return new Date(Date.parse(iso)+8*3600000).toISOString().slice(short?5:0,short?16:19).replace('T',' ');
  };
  const note = text => '<p class="ac-note">'+esc(text)+'</p>';
  const array = v => Array.isArray(v)?v.filter(x=>x&&typeof x==='object'):[];
  function legName({market,side}) {
    const [kind,line] = String(market||'').split(':');
    const label = pick(markets,kind,kind);
    const team = {H:'主隊',A:'客隊',N:'無入球'};
    const result = {H:'主',D:'和',A:'客'};
    const h = Number(line);
    if (['HDC','CHD','FHH','FHC'].includes(kind) && finite(h) && ['H','A'].includes(side))
      return label+' · '+team[side]+' '+signed(side==='A'?-h:h);
    if (kind==='HFT' && /^[HDA]{2}$/.test(side)) return label+' · '+result[side[0]]+'／'+result[side[1]];
    if (kind==='OOE') return label+' · '+pick({O:'單',E:'雙'},side,side);
    if (kind==='FTS') return label+' · '+pick(team,side,side);
    if (kind==='TTG') return label+' · '+(side==='7+'?'7 球或以上':side+' 球');
    const mark = kind==='HHA' && finite(h)?'（主 '+signed(h)+'）':line?' '+line:'';
    return label+mark+' · '+pick(sides,side,side);
  }
  const metrics = (pairs,cls='') => '<dl class="ac-stats '+cls+'">'+pairs.map(([k,v])=>
    '<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';

  function choices(key,label,items,current) {
    return '<div class="seg" role="group" aria-label="'+label+'">'+Object.entries(items).map(([code,name])=>
      '<button type="button" data-ac="'+key+'" data-value="'+code+'" aria-pressed="'+(current===code)+'">'+name+'</button>').join('')+'</div>';
  }
  function probabilities(values,scope,rule=values?.policy) {
    const headers = ['盈利機率','全失機率','預計淨 ROI'];
    return '<div class="ac-probs" role="group" aria-label="'+esc(scope)+'">'+
      ['sport','odds'].filter(line=>rule==='both' || rule===line).map(line=>{
        const v = values?.[line];
        const missing = !v || ![v.p_profit,v.p_wipeout,v.ev].some(finite);
        return '<div class="ac-line ac-'+line+'"><b>'+policies[line]+'</b>'+
          (missing?'<span>此線未有預測</span>':metrics([[headers[0],pct(v.p_profit)],[headers[1],pct(v.p_wipeout)],[headers[2],pct(v.ev,true)]]))+
          '</div>';
      }).join('')+'</div>';
  }
  function legs(ticket) {
    return '<ol class="ac-legs">'+array(ticket.legs).map((leg,i)=>{
      const teams = [leg.home_ch,leg.away_ch].filter(Boolean).join(' 對 ');
      const event = [leg.front_id,time(leg.kickoff,true)].filter(Boolean).join(' · ');
      return '<li><span class="ac-index">'+(i+1)+'</span><div><small>'+esc(event)+'</small>'+
        (teams?'<b>'+esc(teams)+'</b>':'')+'<span>'+esc(legName(leg))+'</span></div>'+
        '<div class="ac-price"><b>'+price(leg.price)+'</b><small>'+esc(pick(results,leg.outcome,'待核對'))+'</small></div></li>';
    }).join('')+'</ol>';
  }
  function mostRecent(latest,coverage,ticket,formula) {
    if (!latest) return '<div class="ac-empty">未收到已鎖定的每日預設組合。</div>';
    const title = '<div class="ac-subhead"><h3>最近鎖定 · '+esc(latest.day)+'</h3>'+
      (ticket?'<span class="badge">'+esc(pick(stages,ticket.status,'狀態未明'))+'</span>':'')+'</div>';
    const stamp = note('香港時間 · 預測完成 '+time(latest.generated)+'，封存確認 '+time(latest.archived_at)+'，正式鎖定 '+time(latest.registered_at)+'。');
    const flow = coverage?metrics([['總場數',count(coverage.fixtures)],['有報價',count(coverage.priced)],
      ['可估算',count(coverage.eligible)],['達標',count(coverage.candidates)],['已採用',count(coverage.selected)]],'ac-flow'):'';
    if (!ticket || array(ticket.legs).length!==Number(formula[0])) {
      const needed = formula==='2x1'?2:3;
      const reason = !coverage?'當日沒有這組選法的封存資料。':
        coverage.capped?.includes(formula)?'預計最高派彩超出上限，未有組票。':
        coverage.candidates<needed?'只有 '+count(coverage.candidates)+' 場達標，未滿 '+needed+' 場。':
        '當日未有這個過關方式的完整封存票。';
      return title+flow+'<div class="ac-empty">'+esc(reason)+'</div>'+stamp;
    }
    const amounts = metrics([['模擬本金',money(ticket.stake)],['最高派彩',money(ticket.max_payout)],
      ['核算派彩',money(ticket.payout)],['核算盈虧',money(ticket.profit)]],'ac-cash');
    const actual = ticket.status==='settled' && finite(ticket.profit) && ticket.stake>0 ?
      note('本票過關淨 ROI '+pct(ticket.profit/ticket.stake,true)+'，相同選項單注淨 ROI '+pct(ticket.singles_roi,true)+'。'):'';
    return title+flow+note('已採用場數包括此選法的所有過關方式。以下為 '+formulas[formula]+' 的賽前封存價及核對狀態。')+
      '<div class="ac-ticket"><div>'+legs(ticket)+'</div><div>'+amounts+
      probabilities(ticket,'最近鎖定的預測')+'</div></div>'+actual+stamp;
  }

  function cumulative(all,rule,formula) {
    if (!all.length) return '';
    const headers = ['方式','鎖定票數','待核','已結算','單注淨 ROI','過關淨 ROI','回報差','盈利票率','全失票率'];
    const rows = Object.entries(formulas).map(([k,name])=>{
      const row = all.find(x=>x.formula===k);
      if (!row) return '';
      const n = row.bets>0;
      const values = [count(row.selected),count(row.pending),count(row.bets),n?pct(row.singles_roi,true):'—',
        n?pct(row.roi,true):'—',n?points(row.delta):'—',n?pct(row.hit):'—',n?pct(row.wipeout):'—'];
      return '<tr'+(formula===k?' class="outcome"':'')+'><th scope="row">'+name+'</th>'+
        values.map((v,i)=>'<td data-label="'+headers[i+1]+'">'+esc(v)+'</td>').join('')+'</tr>';
    }).join('');
    const selected = all.find(q=>q.formula===formula);
    let detail = '';
    if (selected) {
      const q = selected;
      detail = '<h4>'+formulas[formula]+' · 結算明細</h4>'+
        note('共 '+count(q.days)+' 日，場次不足 '+count(q.insufficient)+' 日，超派彩上限 '+count(q.capped)+
          ' 日，全票退款 '+count(q.void)+' 票，未能核實 '+count(q.unresolved)+' 票。')+
        (q.bets>0?'<div class="ac-audit">'+metrics([['結算票數',count(q.bets)],['計入子注',count(q.subbets)],
          ['累計本金',money(q.stake)],['累計盈虧',money(q.profit)]],'ac-cash')+
          probabilities(q.models,'已結算組合在鎖定時的平均預測',rule)+'</div>'+
          note('上列預測是同一批已結算模擬票在鎖定時的平均估算。場次間假設獨立，樣本少時實績可大幅波動。'):
          note('未有完整結算票，暫不計算 ROI。'));
    }
    return '<div class="ac-history"><h3>累計核算 · 相同選項單注對照</h3>'+
      note('每種方式每日最多一票。各行可能重複使用同一場比賽，請勿相加。回報差為過關減相同選項逐場單注的淨 ROI。')+
      '<div class="tablewrap ac-table" tabindex="0" role="region" aria-label="累計過關表現"><table><thead><tr>'+
      headers.map(k=>'<th scope="col">'+k+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+detail+'</div>';
  }

  function instructions(summary,open) {
    const unit = money(summary?.unit??200);
    return '<details id="ac-method"'+(open?' open':'')+'><summary>鎖定及核算方法</summary>'+
      note('香港時間每日凌晨零時至上午 11 時前，只鎖定首份已確認封存的有效完整批次。賽事由當日中午 12 時起，至翌日中午 12 時前開賽。鎖定後不會按新價格更換。')+
      note('F1 與 F7 分開。每場最多取一項，每項及整票預計淨回報均須達 '+pct(summary?.threshold??0.05)+'。先按全贏機率，再按預計淨回報排序。雙線達標須兩邊都過門檻，排序時兩項指標各取較低值。兩關取首兩場，三關取首三場。多盤篩選可能高估回報。')+
      note('每注 '+unit+'，3 串 4 包括三組 2 串 1 及一組 3 串 1。跨場預測假設各場獨立。盈利指派彩高於本金，全失指零派彩。馬會掛牌價未經受注或成交核證。')+
      note('退款一關按 1 倍，半贏及半輸按分注核算，每個子注派彩四捨五入至一角再相加。末關開賽後七日仍欠賽果會列為未能核實。只計完整結算票，全票退款、待核對及未能核實均不計入 ROI。')+
      (summary?.first_registered_at?note('首次封存確認 '+time(summary.first_archived_at)+'，首次正式鎖定 '+time(summary.first_registered_at)+'（香港時間）。'):'')+
      '</details>';
  }

  function render(el,state) {
    const data = state.summary;
    const latest = data?.latest;
    const hasRecords = !!latest?.day || data?.days>0;
    const {version,policy,formula} = state;
    const belongs = t=>t.version===version && t.policy===policy;
    const group = array(data?.rows).filter(belongs);
    const coverage = array(latest?.coverage).find(belongs);
    const ticket = array(latest?.tickets).find(t=>belongs(t) && t.formula===formula);
    const stamp = hasRecords?'已鎖定 '+count(data.days)+' 日':'等待首次鎖定';
    const board = hasRecords ?
      '<div class="ac-controls">'+choices('version','過關模型組',versions,version)+
      choices('policy','預設組合選法',policies,policy)+choices('formula','過關方式',formulas,formula)+'</div>'+
      mostRecent(latest,coverage,ticket,formula)+cumulative(group,policy,formula):
      note('暫無已鎖定模擬票。香港時間每日零時至上午 11 時前，等候首份有效完整封存，用於當日中午至翌日中午前開賽的場次。');
    const body = '<div class="ac-report card"><div class="panel-head"><h2>每日預設多場過關 <small>AC1</small></h2>'+
      '<span class="count">'+stamp+'</span></div>'+
      '<p class="ac-disclosure">只核算系統預設的賽前模擬票。私人自選不會儲存或納入報告，系統不會下注。</p>'+board;
    const signature = body+instructions(data,false);
    if (signature===state.body && el.firstElementChild) return;
    const focus = el.contains(document.activeElement)?document.activeElement:null;
    const method = el.querySelector('#ac-method');
    const prev = el.querySelector('.ac-table')?.scrollLeft || 0;
    el.innerHTML = body+instructions(data,method?.open)+'</div>';
    state.body = signature;
    const table = el.querySelector('.ac-table');
    if (table) table.scrollLeft=prev;
    if (focus) {
      const button = [...el.querySelectorAll('[data-ac]')].find(b=>b.dataset.ac===focus.dataset.ac &&
        b.dataset.value===focus.dataset.value);
      (button || (focus.tagName==='SUMMARY'?el.querySelector('summary'):table))?.focus({preventScroll:true});
    }
  }

  // Repeated calls preserve the active version, selection rule and formula.
  function create(el,summary) {
    if (!el) return;
    let api = instances.get(el);
    if (!api) {
      const state = {version:'F1',policy:'both',formula:'2x1'};
      function update(input) {
        state.summary=input?.schema==='AC1'?input:null;
        render(el,state);
        el.hidden=false;
      }
      function choose(event) {
        const button=event.target.closest('button[data-ac]');
        if (!button) return;
        const {ac,value}=button.dataset;
        const values=pick({version:versions,policy:policies,formula:formulas},ac,null);
        if (!values || !Object.hasOwn(values,value)) return;
        state[ac]=value;
        render(el,state);
      }
      el.addEventListener('click',choose);
      api={update,destroy() {
        el.removeEventListener('click',choose);
        instances.delete(el);
        state.summary=null;
        state.body='';
        el.replaceChildren();
        el.hidden=true;
      }};
      instances.set(el,api);
    }
    api.update(summary);
    return api;
  }
  window.PitchAccReview = {create};
})();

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
  const corners = new Set(['CHL','FCH','CHD','FHC','CHH','CHA','CFH','CFA']);
  const tracks = ['odds','sport'];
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
  // A shadow forecast belongs to this exact fixture and line. It is never
  // included in the candidate ordering and cannot supply a primary forecast.
  function cornerForecast(m,v,k,book,engine,exclude,blocked) {
    if (!corners.has(family(k)) || !['F1','F7'].includes(v)) return null;
    const name=v==='F1'?'F30':'F30-EXT', model=m.versions?.[name];
    const out={name};
    if (!model) return out;
    const split=model.splits?.[k];
    const sameBook=prices=>engine.validBook(k,prices) && engine.sides(k).every(s=>prices[s]===book[s]);
    const sameTimes=part=>['captured_at','expires_at','kickoff'].every(t=>
      !Object.hasOwn(part,t) || when(part[t])===when(m[t]));
    if (!sameTimes(model) || model.prices?.[k]!==undefined && !sameBook(model.prices[k])) return out;
    if (split && (!sameTimes(split) || split.line!==Number(k.split(':')[1]) ||
        !sameBook(split.prices))) return out;
    for (const line of tracks) {
      if (exclude[line] || blocked(m,name,line)===true) continue;
      const p=split ? split[line] : model.predictions?.[line]?.[k];
      if (p && engine.validProbabilities(k,p)) out[line]=p;
    }
    return out;
  }

  function compareCorners(legs,engine,original,now) {
    const changed=legs.filter(l=>l.corner);
    if (!changed.length || !original?.ok || original.trial || !(now<original.expiresAt)) return null;
    const revised=legs.map(l=>l.corner?{...l,odds:l.corner.odds?.[l.side]??null,
      sport:l.corner.sport?.[l.side]??null}:l);
    const ticket=engine.evaluate(revised,{stake:original.unitStake,formula:original.formula,now});
    if (!ticket.ok) return null;
    const result={count:changed.length,models:[...new Set(changed.map(l=>l.corner.name))]};
    for (const line of tracks) {
      const before=original[line], after=ticket[line];
      if (!before || !after) { result[line]=null; continue; }
      const below=[];
      revised.forEach((l,i)=>{ if (!(metric(l,line).roi>=.05-1e-12)) below.push(i+1); });
      result[line]={roi:after.roi,wipeout:after.wipeout,deltaROI:after.roi-before.roi,
        deltaWipeout:after.wipeout-before.wipeout,below,qualifies:after.qualifies && !below.length};
    }
    result.missing=tracks.some(l=>!result[l]);
    result.failed=tracks.some(l=>result[l]?.qualifies===false);
    result.qualifies=!result.missing && !result.failed;
    return result;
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
      const sameTime=part=>part&&['captured_at','expires_at','kickoff'].every(t=>
        !Object.hasOwn(part,t)||when(part[t])===when(m[t]));
      const aligned=sameTime(forecast)&&(!split||sameTime(model)&&
        model.line===split.line&&engine.validBook(k,model.prices)&&sides.every(s=>model.prices[s]===book[s]));
      for (const line of ['odds','sport']) {
        if (exclude[line]||!aligned) continue;
        const p=split ? model[line] :
          (forecast?.predictions?.[line]??forecast?.[line])?.[k];
        if (p && engine.validProbabilities(k,p)) predictions[line]=p;
      }
      const corner=cornerForecast(m,v,k,book,engine,exclude,blocked);
      out.set(k,sides.map(side=>({id:String(m.id),market:k,side,price:book[side],prices:book,
        odds:predictions.odds?.[side]??null,sport:predictions.sport?.[side]??null,
        captured_at:m.captured_at,expires_at:m.expires_at,kickoff:m.kickoff,version:v,
        split:!!split,alias:!!alias,...(corner?{corner}:{})})));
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
    const comparison=compareCorners(legs,engine,result,now);
    return comparison?{legs,result,comparison}:{legs,result};
  }

  function calibrationView(check) {
    if (!check) return '';
    const difference=n=>(Math.abs(n)<.0005?'0.0':(n>0?'+':'−')+(Math.abs(n)*100).toFixed(1));
    const row=(label,content)=>'<div class="pb-result-row"><span>'+label+'</span>'+
      tracks.map(l=>'<b class="pb-'+l+'">'+(check[l]?content(check[l]):'—')+'</b>').join('')+'</div>';
    const status=line=>!line?'缺少核算':line.qualifies?'達標':line.below.length?
      '第 '+line.below.join('、')+' 腳未達標':'整組未達標';
    const note=check.failed?'校準後未達標，審慎觀望。':check.missing?
      '校準資料不足，未能確認兩線均達標。':'校準後兩線各腳及整組均達 +5% 試算門檻。';
    return '<div class="pb-calibration" aria-label="角球校準對照"><div class="pb-cal-head">'+
      '<strong>角球校準對照</strong><span>'+esc(check.models.join(' · '))+'　'+check.count+' 腳</span></div>'+
      '<div class="pb-result-row pb-label"><span>同場同價</span><b>有賠率</b><b>無賠率</b></div>'+
      row('預計 ROI',x=>pct(x.roi,true)+'<small>('+difference(x.deltaROI)+')</small>')+
      row('本金全失',x=>pct(x.wipeout)+'<small>('+difference(x.deltaWipeout)+')</small>')+
      '<div class="pb-result-row pb-check"><span>+5% 門檻</span>'+tracks.map(l=>
        '<b class="'+(check[l]?.qualifies?'pb-'+l:'pb-incomplete')+'">'+status(check[l])+'</b>').join('')+'</div>'+
      '<small>括號內為較原估算相差的百分點。非角球選項沿用原模型。</small>'+
      '<div class="'+(check.qualifies?'pb-good':'pb-caution')+'">'+note+'</div></div>';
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
      const {legs,result,comparison}=suggestion;
      if (current.now>=result.expiresAt || legs.some(l=>!current.valid.has(l.id))) return '';
      return '<div class="pb-proposal"><strong>試算配搭</strong>'+
        legs.map(l=>'<p>'+esc(current.valid.get(l.id)?.m.front_id||teams(current.valid.get(l.id).m))+
          ' · '+esc(pickLabel(l))+' × '+price(l.price)+'</p>').join('')+
        '<p>整組預計 ROI　有賠率 '+pct(result.odds.roi,true)+'　無賠率 '+pct(result.sport.roi,true)+'</p>'+
        (comparison?'<p>本金全失　有賠率 '+pct(result.odds.wipeout)+'　無賠率 '+pct(result.sport.wipeout)+'</p>'+
          calibrationView(comparison):'')+
        action('apply','套用這組','',comparison&&!comparison.qualifies?'pb-light':'pb-primary')+
        action('cancel','取消','','pb-text')+'</div>';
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
      const comparison=compareCorners(legs,engine,result,current.now);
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
        (comparison?'<p class="pb-fine">原模型　'+esc(lower+advice)+'</p>'+calibrationView(comparison):
          '<p class="'+(ok?'pb-good':'pb-caution')+'">'+esc(lower+advice)+'</p>');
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

  return Object.freeze({mount,catalogue,recommend,compareCorners});
});
