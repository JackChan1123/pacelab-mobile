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
