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
(() => {
  'use strict';

  const views = new WeakMap();
  const lineNames = {sport:'無賠率', odds:'有賠率'};
  const titles = {f23:'場地天氣', f24:'同場關聯', f25:'過關回測', f26:'指定球員', f27:'出勤入球', f30:'角球風險', f31:'主客和', f33:'入球角球'};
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
        note('按比賽及時段分別列出已核實兩隊角球數及各模型預測場次。個別主隊或客隊盤可有不同已知場數。本次 F30 研究未涵蓋 F7 半場角球。');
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

  const groups33 = r => ['F1_sport','F1_odds','F7_sport','F7_odds'].filter(k=>
    [r?.primary,r?.extension].some(y=>finite(r?.results?.[k]?.seasons?.[y]?.mixed?.conditional?.nll)));
  const groupName33 = key => key.split('_')[0]+' · '+lineNames[key.split('_')[1]];
  const time33 = (r,y) => (y===r.primary?'主測 ':'外推 ')+year30(y);
  function option33(legs) {
    return (Array.isArray(legs)?legs:[]).map(([m,s])=>{
      const [k,z] = m.split(':');
      const teams = {H:'主勝',A:'客勝',D:'和局'};
      if (k==='HAD'||k==='FHA') return (k==='FHA'?'半場':'全場')+teams[s];
      if (k==='BTTS') return '雙方入球';
      if (k==='HHA') return (s==='H'?'主隊':'客隊')+'贏兩球或以上';
      if (k==='CRS'||k==='FCS') return (k==='CRS'?'全場':'半場')+s;
      const side = (s==='O'?'大 ':'細 ')+z;
      if (families30[k]) return families30[k]+side+' 角';
      const goals = {FHL:'半場',HIL:'全場',HLH:'主隊',HLA:'客隊',FLH:'半場主隊',FLA:'半場客隊'};
      return goals[k]?goals[k]+side+' 球':m+' '+s;
    }).join(' ＋ ');
  }
  function summary33(r,keys,method,periods) {
    const rows = keys.map(k=>[groupName33(k),...periods.flatMap(y=>{
      const m=r.results[k].seasons?.[y]?.mixed;
      return [count(m?.n),precision(m?.[method]?.delta_nll,true),interval(m?.[method]?.interval,precision)];
    })]);
    const trend = prefix=>{
      const keys2=keys.filter(k=>k.startsWith(prefix));
      const improved=y=>keys2.every(k=>r.results[k].seasons?.[y]?.mixed?.[method]?.delta_nll<0);
      if (keys2.length!==2 || !improved(r.primary)) return '';
      if (improved(r.extension)) return prefix+' 兩線在主測及外推的 NLL 均下降。';
      if (keys2.every(k=>r.results[k].seasons?.[r.extension]?.mixed?.[method]?.delta_nll>0))
        return prefix+' 兩線在主測改善，外推反而上升，表現不穩定。';
      return '';
    };
    return note(trend('F1')+trend('F7')+'每場先平均可核對的混合項目，再用相同場次比較。四個對照不計入混合平均。')+
      table('F33 混合組合主測與外推',['版本及預測線','主測場數','主測 NLL 差','主測 95% 區間','外推場數','外推 NLL 差','外推 95% 區間'],rows);
  }
  function score33(samples,method,r,periods) {
    const usable = periods.filter(y=>finite(samples[y]?.[method]?.nll));
    if (!usable.length) return note('這組沒有可配對的預測和賽果，沒有評分。');
    const counts = usable.map(y=>{
      const x=samples[y], m=x[method];
      return [time33(r,y),count(x.n),count(x.scored)+' / '+count(x.attempts),pct(x.observed),pct(m.forecast),
        gap(x.SG1?.gap),gap(m.gap),pct(m.ece)];
    });
    const results = usable.map(y=>{
      const m=samples[y][method], base=samples[y].SG1;
      return [time33(r,y),precision(base?.nll),precision(m.nll),precision(m.delta_nll,true),interval(m.interval,precision),
        precision(difference(m.brier,base?.brier),true)];
    });
    return table('F33 樣本與全中機率偏差',['球季','場數','可評 / 項目','實際全中','模型估計','SG1 偏差','模型偏差','校準誤差'],counts)+
      note('偏差為預測全中機率減實際全中率，正值代表高估。校準誤差按預測機率分十組，按場次等權評估。')+
      table('F33 同一樣本對照 SG1',['球季','SG1 NLL','模型 NLL','NLL 差','差值 95% 區間','Brier 差'],results);
  }
  function combinations33(r,s) {
    const f=filters(), keys=groups33(r);
    const periods=[r.primary,r.extension];
    const templates=Object.keys(r.templates||{});
    const controls=new Set(r.controls||[]);
    const candidates=keys.flatMap(group=>templates.filter(k=>r.results[group]?.verdict?.[k]?.status==='forward_candidate')
      .map(k=>({group,key:k,title:option33(r.templates[k])})));
    const views=[['overall','兩期混合總覽'],['candidates','前瞻候選（'+candidates.length+'）'],['scores','逐項評分與偏差']];
    const view=f.add(s,'mixView','分析',views);
    const method=view==='candidates'?'conditional':f.add(s,'mixModel','關聯校準',[['conditional','F33 條件模型'],['pooled','共用關聯模型']]);
    const prefix=note('F33 · 同場入球與角球。以 '+season(r.training)+' 擬合，'+season(r.primary)+' 主測，'+year30(r.extension)+' 另作外推。缺同場組合歷史可售價格，不能推算馬會 ROI。');
    let body;
    if (view==='overall') {
      const pending=new Set(candidates.map(c=>c.key)).size;
      body=summary33(r,keys,method,periods)+
        note('預先指定的 F33 條件模型有 '+count(candidates.length)+' 個「版本、預測線、組合」達到前瞻核對門檻，涵蓋 '+count(pending)+' 種組合。切換至「前瞻候選」查看各項。');
    } else if (view==='candidates') {
      const list=candidates.map(c=>[groupName33(c.group),c.title,...periods.flatMap(y=>{
        const score=r.results[c.group].seasons?.[y]?.templates?.[c.key];
        return [count(score?.n),precision(score?.conditional?.delta_nll,true)];
      })]);
      body=table('F33 待前瞻核對的條件模型組合',['版本及預測線','同場組合','主測場數','主測 NLL 差','外推場數','外推 NLL 差'],list)+
        note('候選只表示值得另做賽前核對。主測混合及個別項目須通過多重比較修正，主測最少 500 場、30 次全中，外推最少 200 場、10 次全中。兩期 NLL 和 Brier 均須降低，平均絕對偏差不可增加。');
    } else {
      const version=f.add(s,'mixVersion','聯賽組',Object.entries(populations30).filter(([v])=>keys.some(k=>k.startsWith(v+'_'))));
      const line=f.add(s,'mixLine','預測線',Object.entries(lineNames).filter(([k])=>keys.includes(version+'_'+k)));
      const group=r.results[version+'_'+line];
      const choices=templates.map(k=>{
        const status=group.verdict?.[k]?.status;
        const tag=controls.has(k)?'對照 · ':status==='forward_candidate'?'條件版候選 · ':status==='unsupported'?'欠資料 · ':'';
        return [k,tag+option33(r.templates[k])];
      });
      const key=f.add(s,'mixTemplate','同場組合',[['mixed','可評混合組合平均'],...choices]);
      const samples=Object.fromEntries(periods.map(y=>[y,key==='mixed'?group.seasons?.[y]?.mixed:group.seasons?.[y]?.templates?.[key]]));
      const title=key==='mixed'?'可評混合組合平均':choices.find(([k])=>k===key)[1];
      body='<h3>'+esc(title)+'</h3>'+score33(samples,method,r,periods);
    }
    const foot=finite(r.dashboard_rows)?'逐場評分共 '+count(r.dashboard_rows)+' 行，包含重複賽事。':'';
    return f.render()+prefix+body+note('差值為'+(method==='conditional'?'條件模型':'共用關聯模型')+'減原始 SG1，負數較好。95% 區間按英國比賽日分組，少於 30 個有效日或沒有可估變異時留空。')+
      note('F33 沿用原版 F7，缺少半場角球資料，涉及半場角球的組合不作預測。'+foot);
  }

  function caption34(r,k) {
    if (k===r.primary) return '主比較 · 兩隊半場角球數';
    if (r.templates?.[k]) return option33(r.templates[k]);
    const [family,level]=k.split(':');
    return family==='FHC'?'半場角球讓球 · 主隊 '+(Number(level)>0?'+':'')+level:option33([[k,'O']]);
  }
  function half34(r,s) {
    if (!r?.primary || !Array.isArray(r.markets)) return '';
    const years=[r.test,r.extension].filter(finite);
    const lines=Object.entries(lineNames).filter(([k])=>Array.isArray(r.lines?.[k]?.eligible) &&
      Array.isArray(r.results?.[k]?.coverage) && years.some(y=>r.results[k].seasons?.[y]?.metrics?.[r.primary]?.n>0));
    if (!lines.length) return '';
    const f=filters();
    const line=f.add(s,'halfLine','預測線',lines);
    const d=r.results[line], info=r.lines[line];
    const data=years.map(y=>({title:year30(y)+(y===r.test?' 主測':' 外推'),metrics:d.seasons?.[y]?.metrics,
      coverage:d.coverage.filter(v=>v.season===y)}));
    const options=r.markets.filter(k=>data.some(t=>t.metrics?.[k]?.n>0)).map(k=>[k,caption34(r,k)]);
    options.splice(1,0,['coverage','按聯賽查看覆蓋']);
    const market=f.add(s,'halfMarket','角球研究',options);
    const trained=Object.values(info.train||{}), validated=Object.values(info.calibration||{});
    const sum=a=>a.length && a.every(finite)?count(a.reduce((n,x)=>n+x,0)):'—';
    const intro=note(lineNames[line]+'線沿用同線 F7 全場角球分布。2024 年用 '+sum(trained)+' 場訓練，2025 年上半年用 '+sum(validated)+' 場校準。'+
      '條件模型權重 '+pct(info.weight)+(info.weight===0?'，因此採用歷史平均份額 '+pct(info.global_ratio)+' 分配上半場角球。':'，歷史平均份額為 '+pct(info.global_ratio)+'。'));
    let body;
    if (market==='coverage') {
      const period=f.add(s,'halfPeriod','球季',data.map((t,i)=>[String(i),t.title]));
      const coverage=data[Number(period)].coverage;
      const rows=coverage.map(c=>[leagues[c.league]||c.league,!c.mapped?'未配對':c.eligible?'符合':'樣本不足',
        count(info.train?.[c.league]),count(info.calibration?.[c.league]),count(c.scheduled),count(c.predicted),count(c.labelled),count(c.matched)]);
      body=note('聯賽需最少 25 場訓練及 10 場校準。可核場次須同時具備該線預測及馬會確認的全場和半場分隊角球數。')+
        table('F34 聯賽及標籤覆蓋',['聯賽','資格','訓練','校準','賽程','有預測','有賽果','可核'],rows);
    } else {
      const primary=market===r.primary;
      const samples=data.filter(t=>t.metrics?.[market]?.n>0).map(t=>({...t,x:t.metrics[market]}));
      const rows=samples.map(({title,coverage,x})=>[title,count(x.n)+' / '+count(totals30(coverage,'predicted'))+' / '+count(totals30(coverage,'scheduled')),
        count(x.days),precision(x.fixed45?.nll),precision(x.conditional?.nll),precision(x.paired?.fixed45?.delta,true),interval(x.paired?.fixed45?.interval,precision)]);
      const uncertain=samples.length===2 && samples.every(({x})=>{
        const ci=x.paired?.fixed45?.interval;
        return finite(ci?.[0]) && finite(ci?.[1]) && ci[0]<=0 && ci[1]>=0;
      });
      body=note(primary?'主比較按兩隊各 0 至 7 角、8 角或以上，共 81 個組合評分。'+(uncertain?'兩期差值區間都跨過零，未能證明優於固定 45%。':''):
        caption34(r,market)+' · 探索項目。'+(r.templates?.[market]?'同一角球過程下計算兩項全中機率。':''))+
        table('F34 同線配對評分',['球季','可核 / 預測 / 賽程','比賽日','固定 45% NLL','F34 NLL','NLL 差','差值 95% 區間'],rows)+
        note('差值為 F34 減固定 45%，負數較好。按香港比賽日分組，至少 30 日才估算區間。');
      if (!primary) {
        const graded=samples.some(t=>t.x.observed_grades);
        const extra=samples.map(({title,x})=>[title,pct(x.conditional?.top1),fmt(x.conditional?.brier),...(graded?
          [pct(x.conditional?.forecast_grades?.push),pct(finite(x.observed_grades?.push)?x.observed_grades.push/x.n:null),gap(x.conditional?.push_gap)]:
          [pct(x.conditional?.forecast),pct(x.observed),gap(x.conditional?.gap)])]);
        body+=table('F34 盤口表現及預測減實際偏差',['球季','首選命中','Brier',graded?'預期走盤':'預期命中',graded?'實際走盤':'實際命中','預測減實際'],extra);
      }
    }
    const scope=info.eligible.map(k=>leagues[k]||k).join('、');
    return '<details id="fs34-review"><summary>F34 · 擴充聯賽半場角球 <span class="count">'+esc(scope)+'</span></summary>'+
      f.render()+intro+body+note('沒有馬會歷史可售及報價證據，不計 ROI。'+(finite(r.dashboard_rows)?'逐場評分 '+count(r.dashboard_rows)+' 行，含重複賽事。':''))+'</details>';
  }

  const scorerModels={fixed:'F26 固定分配',learned:'F26 學習分配',availability:'F27 出勤與分鐘',deep:'F27 完整',f35:'F35 個人入球'};
  const scorerGroups={rank1_2:'隊內第 1–2 名',rank3_6:'隊內第 3–6 名',rank7plus:'隊內第 7 名起',
    low_appearance:'預計出勤 < 50%',high_appearance:'預計出勤 ≥ 50%'};
  const scorerTasks={active_nll:'上陣後入球',appearance_nll:'有正分鐘',nll:'三態結果'};
  function active35(title,entries) {
    return table(title,['比較組別','有正分鐘人次','可評場次','F27 NLL','F35 NLL','NLL 差','差值 95% 區間'],
      entries.filter(([,x])=>x?.fixtures).map(([label,x])=>{
        const p=x.paired?.deep?.active_nll;
        return [label,count(x.active),count(p?.fixtures),precision(x.deep?.active_nll),precision(x.f35?.active_nll),
          precision(p?.delta,true),interval(p?.ci,precision)];
      }));
  }
  function known35(track) {
    const contrast=track.xi_minus_early?.f35;
    const rows=Object.entries(scorerTasks).flatMap(([k,title])=>{
      const p=contrast?.[k];
      return p?[[title,count(p.fixtures),count(p.days),precision(p.delta,true),interval(p.ci,precision)]]:[];
    });
    return note('回顧情境採用兩隊實際正選各 11 人，沒有公告時間，不能當作賽前封存。沿用早段候選、傷停及同線比分分布。下表為各情境的 F35 減 F27。')+
      active35('F35 兩個情境各自比較 F27',[['早段 · 未知正選',track.early.common],['回顧 · 已知正選',track.xi_retrospective.common]])+
      '<h3>只比較 F35 · 已知正選減早段</h3>'+
      note('以下另取兩個情境都能核對的同場同人。三態分為有入球、有正分鐘但未入球、未錄正分鐘。')+
      table('F35 已知正選與早段的同人配對',['預測任務','共同場次','比賽日','NLL 差','差值 95% 區間'],rows);
  }
  function methods35(x,metric) {
    const active=metric==='active_nll';
    const rows=Object.entries(scorerModels).filter(([k])=>x[k]).map(([k,label])=>{
      const m=x[k], p=x.paired?.[k]?.[metric];
      const est=active?m.active_estimate:metric==='appearance_nll'?m.no_positive_minutes:m.win;
      const hit=active?m.active_hit:metric==='appearance_nll'?m.unseen:m.hit;
      return [label,precision(m[metric]),pct(est),pct(hit),gap(difference(est,hit)),precision(p?.delta,true),interval(p?.ci,precision)];
    });
    const event=active?'正分鐘者入球':metric==='appearance_nll'?'未錄正分鐘':'無條件入球';
    return note('五種方法均用同場同人。機率及偏差欄看「'+event+'」，偏差為預測減實際。NLL 差為 F35 減該行方法。'+
      (metric==='nll'?'三態包括入球、有正分鐘但無入球、未錄正分鐘。':''))+
      table('F35 共同樣本模型對照',['方法','NLL','平均預測','實際比例','偏差','NLL 差','差值 95% 區間'],rows,scorerModels.f35);
  }
  function individual35(r,s) {
    if (r?.version!=='ags-1' || r.status!=='exploration_after_f26_f27') return '';
    const lines=Object.entries(lineNames).filter(([k])=>finite(r.summary?.[k]?.early?.common?.paired?.deep?.active_nll?.delta));
    if (!lines.length) return '';
    const f=filters();
    const views=[['main','早段主比較'],['groups','球季及候選分組'],['methods','五種模型比較'],['sample','樣本及校準']];
    const xi=lines.filter(([k])=>r.summary[k].xi_retrospective?.common?.fixtures && r.summary[k].xi_minus_early?.f35);
    if (xi.length) views.splice(1,0,['xi','回顧已知正選']);
    const view=f.add(s,'agsStudy','分析',views);
    const line=f.add(s,'agsStudyLine','預測線',view==='xi'?xi:lines);
    const track=r.summary[line];
    const horizons=[['early','早段 · 未知正選']];
    if (xi.some(([k])=>k===line)) horizons.push(['xi_retrospective','回顧 · 已知正選']);
    const phase=['methods','groups'].includes(view)?f.add(s,'agsStudyTime','情境',horizons):'early';
    const sample=track[phase], x=sample.common, baseline=sample.all;
    const early=phase==='early';
    const intro='<div class="football-studies card fs35"><details id="fs35-review"><summary>F35 · 任何時間入球球員 <span class="count">英超 · 單人研究</span></summary>'+
      note('解封後探索 · 2024/25 及 2025/26。只評估一名球員法定時間內至少入一球的機率，同場過關另見 F26、F27、F36。無同期馬會 AGS 售價及退款紀錄，不計 ROI。');
    let body;
    if (view==='main') {
      const top=x.groups?.rank1_2?.paired?.deep?.active_nll;
      const tip=top?.delta>0 && x.paired.deep.active_nll.delta<0?
        '整體 NLL 下降，但每隊預先排名首兩名的 NLL 差為 '+precision(top.delta,true)+'，未見同樣改善。':'';
      body=note('早段未知正選。主比較只看 FPL 錄得正分鐘的球員，核對上陣後入球機率。')+
        active35('F35 早段主比較',lines.map(([k,label])=>[label+'線',r.summary[k].early.common]))+
        '<h3>'+esc(lineNames[line])+'線 · 候選人次</h3>'+
        cards([['全部候選人次',count(baseline.players)],['補充資料不足',count(difference(baseline.players,x.players))],
          ['共同比較人次',count(x.players)],['其中未錄正分鐘',count(difference(x.players,x.active))]])+(tip?note(tip):'')+
        note('F35 在 F27 出勤估計上加入同季同隊較早的 FPL 進攻威脅、創造力及撲救紀錄。每線沿用自己的 F1 分段入球分布。未錄正分鐘可能包括補時上陣，不能推斷官方退款。');
    } else if (view==='xi') body=known35(track);
    else if (view==='groups') {
      const years=Object.entries(x.seasons||{}).map(([y,m])=>[season(y),m]);
      const groups=Object.entries(scorerGroups).map(([k,title])=>[title,x.groups?.[k]]);
      body=note('只看有正分鐘者。按隊內 F26 預計分鐘與入球權重固定排序。出勤分組另用 F26 賽前出勤率，各種分組重用同一批人次。')+
        active35('F35 按球季及候選分組',[...years,...groups]);
    } else if (view==='methods') {
      const metric=f.add(s,'agsStudyTask','預測任務',Object.entries(scorerTasks));
      body=methods35(x,metric);
    } else {
      const c=r.calibration;
      const costs=(c?.grid||[]).map((v,i)=>[fmt(v,1),precision(c.nll?.[i]),v===c.scale?'選用':'—']);
      body=cards([['完整候選場次',count(baseline.fixtures)],['共同場次',count(x.fixtures)],
        ['缺個人補充紀錄',count(difference(baseline.players,x.players))+' 人次'],['該線欠比分預測',count(r.audit?.[line+'_missing'])+' 場']])+
        note('英超同季最近八場曾上陣的候選中，F35 另要求同隊近六場的有效補充資料。原有四種模型保留全量結果，五種方法只在資料齊全的同人樣本比較。')+
        note('2019/20 至 2022/23 擬合，2023/24 以 '+count(c?.fixtures)+' 場選擇修正幅度。表內為開發期條件分數，不能直接與測試期相減。')+
        table('F35 開發期選擇',['修正倍數','正分鐘者 NLL','選擇'],costs,fmt(c?.scale,1))+
        note('核對逐場評分 '+count(r.dashboard_rows)+' 行及逐人預測 '+count(r.player_rows)+' 行，包含重複賽事、不同模型及情境。');
    }
    return intro+f.render()+(early?'':note('已知正選為賽後回顧，沒有歷史公告時間，並非賽前封存。'))+body+
      (view==='sample'?'':note((view==='methods'||view==='xi'?'':'NLL 差為 F35 減同線 F27 完整版。')+
        '負數較好。每場等權，按比賽日重抽 1,000 次估算探索性 95% 區間，少於 30 日留空。'))+'</details></div>';
  }

  const joint36Templates={
    same_team:'同隊首兩名都入球',both_teams:'兩隊首名都入球',
    winner:'首名入球及該隊勝',over:'首名入球及全場入球大 2.5',margin:'首名入球及該隊淨勝兩球或以上',
    stage_corner:'首名入球、半場入球大 1.5 及全場角球大 10.5',early_corner:'首名入球及半場角球大 4.5'
  };
  const tasks36={nll:'三態結果',active_nll:'全員上陣後全中',appearance_nll:'全員錄得正分鐘'};
  function comparison36(title,entries,metric) {
    const rows=entries.filter(([,c])=>c?.fixtures).map(([label,c])=>{
      const p=c.paired?.deep?.[metric],active=metric==='active_nll';
      return [label,count(active?c.supported_active:c.attempts),count(active?p?.fixtures:c.fixtures),
        precision(c.deep?.[metric]),precision(c.f36?.[metric]),precision(p?.delta,true),interval(p?.ci,precision)];
    });
    return table(title,['比較組別','評分項目','場次','F27 NLL','F36 NLL','NLL 差','差值 95% 區間'],rows);
  }
  function calibration36(x) {
    const rows=[['全中','win','hit','win'],['全員上陣後全中','active_estimate','active_hit','active'],
      ['退款代理','no_positive_minutes','unseen','absence_proxy']].map(([event,forecast,observed,k])=>
        [event,pct(x.deep[forecast]),pct(x.f36[forecast]),pct(x.f36[observed]),
          pct(x.deep.calibration?.[k]?.ece),pct(x.f36.calibration?.[k]?.ece)]);
    return note('同場先平均，再按場次等權。全員上陣後全中只計所有指定球員均錄得正分鐘，且五種方法都有條件機率的組合。')+
      table('F36 校準與退款代理',['結果','F27 預測','F36 預測','觀察比例','F27 ECE','F36 ECE'],rows)+
      note('ECE 以 10 個等寬機率區間，按各區權重平均預測與觀察比例的絕對差。越低表示校準越接近觀察結果。')+
      table('F36 同場評分',['模型','三態 Brier','三態首選命中','條件 Brier','出勤 NLL'],
        [['F27 完整',x.deep],['F36',x.f36]].map(([name,m])=>[name,precision(m.brier),pct(m.top1),
          precision(m.active_brier),precision(m.appearance_nll)]))+
      note('兩版沿用相同出勤機率。只要有一人未錄正分鐘，優先記作退款代理。補時上陣也可能沒有正分鐘，無法推斷官方退款。');
  }
  function joint36(r,s) {
    if (r?.version!=='ags-joint-1'||r.status!=='exploration_after_f27_f35') return '';
    const available=c=>c?.fixtures>0 && finite(c.deep?.nll) && finite(c.f36?.nll) && finite(c.paired?.deep?.nll?.delta);
    const lines=Object.entries(lineNames).filter(([k])=>available(r.summary?.[k]?.early?.common));
    if (!lines.length) return '';
    const f=filters();
    const line=f.add(s,'joint36Line','預測線',lines);
    const track=r.summary[line];
    const views=[['main','早段主比較'],['calibration','校準及退款'],['groups','球季、組合及順位']];
    const phases=[['early','早段 · 未知正選']];
    if (available(track.xi_retrospective?.common) && track.xi_minus_early?.f36?.nll) {
      views.push(['xi','已知正選的影響']);
      phases.push(['xi_retrospective','回顧 · 已知正選']);
    }
    const view=f.add(s,'joint36View','分析',views);
    const phase=['groups','calibration'].includes(view)?f.add(s,'joint36Time','情境',phases):'early';
    const {common:x,all}=track[phase];
    const intro='<div class="football-studies card fs36"><details id="fs36-review"><summary>F36 · 指定入球者同場過關 <span class="count">英超 · 2024/25 至 2025/26</span></summary>'+
      note('解封後探索 · F36 固定 F27 的出勤、人選和同線比分及角球分布，只調整每個入球歸屬哪位球員的機率。沒有同期馬會可售名單、報價及退款紀錄，不計 ROI。');
    const warning=view==='xi'||phase!=='early'?
      note('以兩隊各 11 名實際正選重建，沿用早段候選與比賽預測。無法核實名單公布時間，僅供賽後回顧，不能當作賽前封存。'):'';
    let body;
    if (view==='main') {
      const ci=x.paired.deep.nll.ci;
      const finding=!Array.isArray(ci)||ci.length!==2||!ci.every(finite)?'可用比賽日不足，未列區間。':
        ci[0]<=0&&ci[1]>=0?'三態差值區間包含零，未能分辨哪個模型較好。':
          '三態差值區間全在零'+(ci[1]<0?'以下，F36 的損失較低。':'以上，F27 的損失較低。');
      body=note('主比較用未知正選時的三態結果，分為全中、全員有正分鐘但未全中、至少一人未錄正分鐘。最後一類只作退款代理。')+
        comparison36('F36 早段三態主比較',lines.map(([k,label])=>[label+'線',r.summary[k].early.common]),'nll')+
        '<h3>'+esc(lineNames[line])+'線 · 共同樣本</h3>'+note(finding)+
        note('每場等權的全中比例為 '+pct(x.f36.hit)+'。F27 預測 '+pct(x.deep.win)+'，F36 預測 '+pct(x.f36.win)+
          '，F36 預測減實際為 '+bias(x.f36.win,x.f36.hit)+'。')+
        cards([['原有可評組合',count(all?.attempts)],['五種方法共同組合',count(x.attempts)],
          ['其中退款代理',count(difference(x.attempts,x.active))],['可評條件全中',count(x.supported_active)]])+
        note('兩個版本只比較同場、同人、同條件的共同組合。若所有指定人均錄得正分鐘，再評估全中機率。')+
        comparison36('F36 早段條件全中',[[tasks36.active_nll,x]],'active_nll')+
        note('條件機率以整組全中率除以全員出勤率。同隊兩人不能共用一個入球，兩隊球員也須沿用同一條比分路徑。');
    } else if (view==='calibration') {
      body=calibration36(x);
    } else if (view==='groups') {
      const metric=f.add(s,'joint36Task','預測任務',[['nll','三態結果'],['active_nll','全員上陣後全中']]);
      const entries=Object.entries(joint36Templates).map(([name,label])=>[label,x.templates?.[name]]);
      body=note('每隊按早段預計分鐘乘收縮入球率，固定排名首兩人。每場最多 13 組，欠缺標籤或預測的項目逐線留空。')+
        comparison36('F36 按球季比較',['2024','2025'].map(y=>[season(y),x.seasons?.[y]]),metric)+
        '<h3>同場組合</h3>'+comparison36('F36 同場過關模板',entries,metric)+
        '<h3>單人核對 · 不計入主比較</h3>'+
        comparison36('F36 高順位單人核對',[['隊內首名',x.templates?.single_1],['隊內第二名',x.templates?.single_2]],metric)+
        note('同一場可有多個組合，不能將分組場次相加。獨立重算核對了 F27 早段 '+count(r.audit?.f27_rows)+
          ' 行及 F35 高順位單人 '+count(r.audit?.f35_rows)+' 行，逐場評分共 '+count(r.dashboard_rows)+' 行，含不同模型及情境。');
    } else {
      const xi=track.xi_retrospective.common;
      const rows=Object.entries(tasks36).map(([k,label])=>{
        const p=track.xi_minus_early.f36[k];
        return [label,count(p?.fixtures),count(p?.days),precision(p?.delta,true),interval(p?.ci,precision)];
      });
      body=note('先在各情境比較 F36 與 F27 的三態結果。兩種情境可用的場次和組合可能不同。')+
        comparison36('F36 兩個情境的三態比較',[['早段',track.early.common],['已知正選',xi]],'nll')+
        '<h3>只比較 F36 · 已知正選減早段</h3>'+
        note('下表只取兩個情境共同可評的同場、同人、同一組合。差值為負，代表知道正選時的損失較低。')+
        table('F36 正選情境配對',['預測任務','共同場次','比賽日','NLL 差','差值 95% 區間'],rows);
    }
    const foot=view==='calibration'?'':note('模型間 NLL 差為 F36 減同線 F27 完整版，負數較好。每場等權，按英國比賽日重抽 1,000 次估算探索性 95% 區間，少於 30 日留空。');
    return intro+f.render()+warning+body+foot+'</details></div>';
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
    if (groups33(r.f33).length) pages.push(['f33',combinations33]);
    const extra = individual35(r.f35,state.f35)+joint36(r.f36,state.f36)+cross32(r.f32,state.f32);
    if (!pages.length && !extra) {
      if (el.firstChild) el.replaceChildren();
      state.html = '';
      return;
    }
    if (!state.page && pages.length) state.page = ['f33','f31','f30'].find(id=>pages.some(([k])=>k===id))||pages[0][0];
    const [key,component] = pages.find(([k])=>k===state.page) || pages[0] || [];
    state.current = key;
    const tabs = pages.map(([k])=>'<button type="button" data-fs-page="'+k+'" aria-pressed="'+(k===key)+'">'+
        '<span>'+k.toUpperCase()+'</span>'+titles[k]+'</button>').join('');
    const html = (component?'<div class="football-studies card"><div class="panel-head"><h2>延伸研究</h2>'+
      '<div class="seg" role="group" aria-label="研究項目">'+tabs+'</div></div>'+
      '<div class="fs-alert">解封後探索 · 歷史重建，尚未經獨立賽前驗證</div>'+
      (key==='f30'?half34(r.f34,state.f30):'')+component(r[key],state[key])+'</div>':'')+extra;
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
      state = {f23:{},f24:{},f25:{},f26:{},f27:{},f30:{},f31:{},f32:{},f33:{},f35:{},f36:{}};
      views.set(el,state);
      el.addEventListener('change',e=>{
        if (!e.target.matches('select[data-fs]')) return;
        const scope=['f32','f35','f36'].find(k=>e.target.closest('#fs'+k.slice(1)+'-review'))||state.current;
        state[scope][e.target.dataset.fs] = e.target.value;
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
// F38 reads already graded paper tickets. It never infers a pick from a result.
(() => {
  'use strict';
  const windows={first:'首次封存',t60:'賽前 60 分鐘',t15:'賽前 15 分鐘',t5:'賽前 5 分鐘'};
  const lines={sport:'無賠率線',odds:'有賠率線'};
  const views={overview:'集中度',fixtures:'逐場',families:'玩法',prices:'賠率'};
  const bands={lt2:'低於 2', '2_3':'2 至低於 3','3_5':'3 至低於 5','5_8':'5 至低於 8',ge8:'8 或以上'};
  const grades={win:'全贏',half_win:'半贏',push:'走盤',half_loss:'半輸',loss:'全輸'};
  const markets={
    HAD:'主客和',FHA:'半場主客和',HHA:'讓球主客和',HDC:'讓球',FHH:'半場讓球',
    HFT:'半全場',CRS:'波膽',FCS:'半場波膽',FTS:'第一隊入球',TTG:'總入球',OOE:'入球單雙',
    HIL:'入球大細',FHL:'半場入球大細',HLH:'主隊入球大細',HLA:'客隊入球大細',
    FLH:'半場主隊入球大細',FLA:'半場客隊入球大細',BTTS:'兩隊均入球',FOUL:'犯規大細',
    CHL:'角球大細',FCH:'半場角球大細',CHD:'角球讓球',FHC:'半場角球讓球',
    CHH:'主隊角球大細',CHA:'客隊角球大細',CFH:'半場主隊角球大細',CFA:'半場客隊角球大細'
  };
  const sides={H:'主勝',A:'客勝',D:'和局',Y:'是',N:'否',O:'大',U:'細',HO0:'主其他 · 客無入球',
    HO1:'主其他 · 客有入球',AO0:'客其他 · 主無入球',AO1:'客其他 · 主有入球',DO:'其他和局'};
  const rivals={H:'主',A:'客',D:'和'};
  const get=(map,key)=>Object.hasOwn(map,key)?map[key]:key;
  const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const finite=Number.isFinite;
  const list=x=>Array.isArray(x)?x:[];
  const count=n=>finite(n)?n.toLocaleString('en-US'):'—';
  function fmt(n,signed=false,suffix='') {
    if(!finite(n)) return '—';
    const x=Math.abs(n)<.005?0:n;
    return (x>0&&signed?'+':'')+x.toFixed(2).replace('-','−')+suffix;
  }
  const pct=(v,signed=true)=>finite(v)?fmt(v*100,signed,'%'):'—';
  const gap=v=>finite(v)?fmt(v*100,true,' 個百分點'):'—';
  const tone=n=>!finite(n)||Math.abs(n)<.005?'':n<0?'neg':'pos';
  const tag=(g)=>String(g.front_id||'')+'|'+String(g.kickoff||'');
  const note=(s,warn=false)=>'<p class="fr-note'+(warn?' fr-caution':'')+'">'+esc(s)+'</p>';
  const family=t=>String(t.market||'').split(':')[0];
  const market=t=>get(markets,family(t))+String(t.market||'').slice(family(t).length).replace(':',' ');
  function side(t) {
    const k=family(t),v=t.side;
    if(k==='HFT' && /^[HDA]{2}$/.test(v)) return rivals[v[0]]+'／'+rivals[v[1]];
    if(k==='OOE') return get({O:'單',E:'雙'},v);
    if(k==='FTS') return get({H:'主隊',A:'客隊',N:'無入球'},v);
    if(k==='TTG') return v==='7+'?'7 球或以上':v+' 球';
    if(['HDC','FHH','CHD','FHC'].includes(k)) return get({H:'主隊',A:'客隊'},v);
    return get(sides,v);
  }
  function when(iso) {
    if(typeof iso!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(iso)||!finite(Date.parse(iso))) return '—';
    return new Date(Date.parse(iso)+8*3600000).toISOString().slice(5,16).replace('T',' ');
  }
  function select(key,label,entries,value) {
    return '<label>'+esc(label)+'<select data-fr="'+key+'">'+entries.map(([k,text])=>'<option value="'+esc(k)+'"'+
      (value===k?' selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>';
  }
  const stats=items=>'<dl class="fr-stats">'+items.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';
  function table(title,columns,rows) {
    if(!rows.length) return note('尚無可核對的選注。');
    return '<div class="tablewrap fr-table" tabindex="0" role="region" aria-label="'+esc(title)+'"><table aria-label="'+esc(title)+'">'+
      '<thead><tr>'+columns.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')+'</tr></thead>'+
      '<tbody>'+rows.map(([k,...values])=>'<tr><th scope="row">'+esc(k)+'</th>'+
        values.map((v,i)=>'<td data-label="'+esc(columns[i+1])+'">'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  function lineCard(key,group,active) {
    const s=group?.ready===true?group.stats:null;
    const sub=!group?'沒有此線紀錄':!s?'未完成核對':!s.bets?'未有結算注項':count(s.bets)+' 注 · '+count(s.fixtures)+' 場';
    const cell=(name,val,cls='')=>'<span><small>'+name+'</small><strong class="'+cls+'">'+esc(val)+'</strong></span>';
    return '<button type="button" class="fr-line" data-fr-line="'+key+'" aria-pressed="'+(key===active)+'"'+
      (group?'':' disabled')+'><span class="fr-key"><b>'+lines[key]+'</b><small>'+sub+'</small></span>'+
      cell('預期 ROI',pct(s?.avg_ev))+cell('實際 ROI',pct(s?.roi),tone(s?.roi*100))+
      cell('淨損益',s?.bets?fmt(s.profit,true):'—',tone(s?.profit))+'</button>';
  }
  // These particular full-time selections all require a goalless match.
  const noGoal=t=>({FTS:'N',TTG:'0',CRS:'0:0','HIL:0.5':'U'})[t.market]===String(t.side);
  function repeated(game) {
    const map=new Map();
    const blanks=[];
    for(const t of list(game.tickets)) {
      if(noGoal(t)) blanks.push(t);
      const key=family(t)+'|'+t.side;
      if(!map.has(key)) map.set(key,[]);
      map.get(key).push(t);
    }
    return [blanks,...map.values()].filter(a=>new Set(a.map(t=>t.market)).size>1).sort((a,b)=>b.length-a.length);
  }
  function repeatText(tickets) {
    const x=tickets[0];
    const thresholds=tickets.map(t=>String(t.market).split(':')[1]).filter(Boolean).sort((a,b)=>Number(a)-Number(b));
    const net=tickets.every(t=>finite(t.profit))?tickets.reduce((n,t)=>n+t.profit,0):null;
    const label=tickets.every(noGoal)?'全場無入球（'+tickets.map(t=>market(t)+' '+side(t)).join('、')+'）':
      get(markets,family(x))+' · '+side(x)+' '+thresholds.join('、');
    return label+'，'+count(tickets.length)+' 注合計 '+fmt(net,true)+' 單位';
  }
  function fixtures(group,expanded) {
    const recent=list(group.recent);
    const rows=recent.map((g,i)=>{
      const token=tag(g),clusters=repeated(g);
      // The dashboard also restores open <details> by id after each data refresh.
      const id='fr-'+[group.version,group.horizon,group.line,g.front_id||i,g.kickoff].join('-').replace(/[^a-z0-9_-]/gi,'-');
      const label=[g.front_id,when(g.kickoff)].filter(Boolean).join(' · ');
      const tickets=list(g.tickets).map(t=>[market(t)+' · '+side(t),fmt(t.price),pct(t.ev),get(grades,t.outcome),fmt(t.profit,true)]);
      const fact=(k,v,cls='')=>'<span><small>'+k+'</small><b class="'+cls+'">'+esc(v)+'</b></span>';
      const heading=(g.home_ch||'主隊')+' 對 '+(g.away_ch||'客隊');
      return '<details class="fr-fixture" id="'+id+'" data-fr-id="'+esc(token)+'"'+(expanded.has(token)?' open':'')+'>'+
        '<summary><span class="fr-game"><small>'+esc(label)+'</small><b>'+esc(heading)+'</b></span>'+
        fact('注數',count(g.bets))+fact('預期 ROI',pct(g.avg_ev))+fact('實際 ROI',pct(g.roi))+
        fact('淨損益',fmt(g.profit,true),tone(g.profit))+'</summary>'+
        clusters.map(a=>note('同方向多盤 · '+repeatText(a)+'。',true)).join('')+
        table(heading+'封存逐注明細',['盤口及方向','封存價','預期 ROI','核算結果','淨損益'],tickets)+'</details>';
    });
    return note('最近 '+count(recent.length)+' 個有注場次，香港開賽時間。展開查閱封存原注，讓球盤線以主隊為準。')+
      (rows.join('')||note('暫無逐場明細。'));
  }
  function breakdown(group,key) {
    const family=key==='families';
    const rows=list(group[key]).filter(t=>t?.bets>0).slice().sort((a,b)=>family?a.profit-b.profit:
      Object.keys(bands).indexOf(a.band)-Object.keys(bands).indexOf(b.band));
    const data=rows.map(t=>[family?get(markets,t.family):get(bands,t.band),count(t.bets),count(t.fixtures),
      fmt(t.mean_price),pct(t.avg_ev),pct(t.roi),gap(t.gap),fmt(t.profit,true)]);
    return note(family?'同一玩法合併不同盤線，按淨損益由低至高列出。同場可出現多次，場數不可相加。':
      '按封存十進制賠率分組，每段包含下限。各組可能來自同一場，不能視為獨立樣本。')+
      table(family?'按玩法分析':'按封存賠率分析',[family?'玩法':'賠率','注數','場數','平均價','預期 ROI','實際 ROI','實際減預期','淨損益'],data);
  }
  function overview(group) {
    const s=group.stats;
    const avg=s.fixtures>0&&finite(s.profit)?s.profit/s.fixtures:null;
    const recent=list(group.recent);
    const combos=recent.map(g=>[g,repeated(g)]).filter(([,a])=>a.length);
    const heavy=combos.sort((a,b)=>b[1][0].length-a[1][0].length)[0];
    const total=s.bets;
    const weight=s.max_bets>0 && total>0?pct(s.max_bets/total,false):'—';
    let result=stats([['每場平均注數',fmt(s.per_fixture)],['單場最多',count(s.max_bets)+' 注 · '+weight],
      ['平均每場淨損益',fmt(avg,true)],['最低單場淨損益',fmt(s.worst_profit,true)]]);
    if(heavy) {
      const [g,[tickets]]=heavy;
      result+='<div class="fr-repeat"><div><b>最近 '+count(recent.length)+' 場中，'+count(combos.length)+' 場有同方向多盤</b>'+
        '<p>'+esc(g.front_id||when(g.kickoff))+' · '+esc(repeatText(tickets))+'。同一賽果可令多注同時輸贏。</p></div>'+
        '<button type="button" class="text" data-fr-game="'+esc(tag(g))+'">查閱原注 →</button></div>';
    }
    result+=note('每場先計 ROI 再平均為 '+pct(s.equal_roi)+'。按注數加權，實際 ROI 減預期回報為 '+gap(s.gap)+'。'+
      '同場選注的結果可能相關，'+count(s.bets)+' 注涉及 '+count(s.fixtures)+' 場，分布在 '+count(s.days)+' 個香港比賽日。');
    if(heavy) result+=note('同方向多盤只標示同一玩法不同盤線的相同選項，或同場多種玩法同樣預測全場無入球。不同組別可能重疊。');
    const facts=[['全贏',s.wins],['半贏',s.half_wins],['走盤',s.pushes],['半輸',s.half_losses],['全輸',s.losses]];
    result+='<div class="fr-grades">'+facts.map(([k,v])=>'<span>'+k+' <b>'+count(v)+'</b></span>').join('')+'</div>';
    return result;
  }
  function report(group,view,expanded) {
    if(!group) return '';
    if(!group.ready || !group.stats) return note('本組逐場核對未完成（'+count(group.matched)+' / '+count(group.confirmed)+' 場）。暫不顯示部分樣本的損益。',true);
    const s=group.stats;
    if(!s.bets) return note('已核對 '+count(group.confirmed)+' 場。此線沒有已結算的模擬注項，無法計算 ROI。');
    const ci=list(s.ci);
    const available=ci.length===2&&ci.every(finite);
    const confidence=available?
      '按場分組的 ROI 95% 區間為 '+pct(ci[0])+' 至 '+pct(ci[1])+'。':
      s.fixtures>=30&&s.effective_n>=20?'場次間的差異不足以估算 ROI 區間。':
      '樣本不足。至少要有 30 個有注場次，且有效場數達 20，才估算 ROI 的 95% 區間。';
    const tabs=Object.entries(views).map(([k,label])=>'<button type="button" data-fr-view="'+k+'" aria-pressed="'+(view===k)+'">'+label+'</button>').join('');
    return '<div class="fr-subhead"><h3>'+lines[group.line]+' <small>'+count(group.matched)+' 場已核對</small></h3>'+
      '<div class="seg" role="group" aria-label="診斷角度">'+tabs+'</div></div>'+
      note('按各場注數計算，有效場數 '+fmt(s.effective_n)+'。'+confidence,!available)+
      (view==='overview'?overview(group):view==='fixtures'?fixtures(group,expanded):breakdown(group,view));
  }

  function mount(root,risk,saved) {
    const groups=risk?.schema==='F38'?list(risk.groups).filter(g=>typeof g?.version==='string'&&Object.hasOwn(lines,g.line)&&Object.hasOwn(windows,g.horizon)):[];
    const state={version:saved?.version,horizon:saved?.horizon,line:saved?.line,view:Object.hasOwn(views,saved?.view)?saved.view:'overview'};
    let expanded=new Set(list(saved?.expanded));
    const save=()=>{
      if(root&&!root.hidden&&state.view==='fixtures') expanded=new Set([...root.querySelectorAll('[data-fr-id][open]')].map(n=>n.dataset.frId));
      return {...state,expanded:[...expanded]};
    };
    if(!root) return {save};
    root.onclick=null;
    root.onchange=null;
    root.hidden=!groups.length&&!(risk?.schema==='F38'&&risk.issues>0);
    if(root.hidden) {
      root.replaceChildren();
      return {save};
    }
    function draw() {
      const versions=[...new Set(groups.map(x=>x.version))].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
      if(!versions.includes(state.version)) state.version=groups.find(g=>g.ready&&g.stats?.bets>0)?.version||versions[0];
      const rows=groups.filter(g=>g.version===state.version);
      const periods=Object.entries(windows).filter(([k])=>rows.some(g=>g.horizon===k));
      if(!periods.some(([k])=>k===state.horizon)) state.horizon=periods[0]?.[0];
      const pair=rows.filter(g=>g.horizon===state.horizon);
      if(!pair.some(g=>g.line===state.line)) state.line=Object.keys(lines).find(k=>pair.some(g=>g.line===k));
      const selected=pair.find(g=>g.line===state.line);
      const filters=groups.length?'<div class="filterbar">'+select('version','版本',versions.map(v=>[v,v]),state.version)+
        select('horizon','封存時點',periods,state.horizon)+'</div>':'';
      const issue=risk.ready===false||risk.issues>0?note('已核對 '+count(risk.receipts)+' / '+count(risk.expected_receipts)+
        ' 份收據。'+(risk.issues>0?'另有 '+count(risk.issues)+' 項問題。':'')+'只展示已完整對帳的組別。',true):'';
      const grid=Object.keys(lines).map(k=>lineCard(k,pair.find(g=>g.line===k),state.line)).join('');
      const previous=root.contains(document.activeElement)?document.activeElement.dataset:null;
      root.innerHTML='<section class="fr-report card"><div class="panel-head"><h2>單盤損益診斷 <span class="count">F38</span></h2>'+filters+'</div>'+
        note('按封存報價核算，每線每盤達標最多一注，每注 1 單位。只計已核實的原有模擬注項，走盤計注，退款及待核不計。與跨場首選分開，線別、版本及時點不可相加。')+
        issue+(groups.length?'<div class="fr-lines" role="group" aria-label="選擇預測線">'+grid+'</div>'+report(selected,state.view,expanded):'')+'</section>';
      if(previous) {
        const prop=['fr','frView','frLine'].find(k=>previous[k]);
        if(prop) [...root.querySelectorAll('select,button')].find(n=>n.dataset[prop]===previous[prop])?.focus({preventScroll:true});
      }
    }
    root.onchange=e=>{
      const field=e.target.dataset.fr;
      if(!['version','horizon'].includes(field)) return;
      state[field]=e.target.value;
      expanded.clear();
      draw();
    };
    root.onclick=e=>{
      const button=e.target.closest('button');
      if(!button||button.disabled) return;
      const {frLine,frView,frGame}=button.dataset;
      save();
      if(frLine) {state.line=frLine;expanded.clear();}
      else if(frView) state.view=frView;
      else if(frGame) {state.view='fixtures';expanded=new Set([frGame]);}
      else return;
      draw();
      if(frGame) {
        const target=root.querySelector('[data-fr-id][open] summary');
        target?.focus({preventScroll:true});
        target?.scrollIntoView({block:'nearest'});
      }
    };
    draw();
    return {save};
  }
  window.PitchForwardRisk=mount;
})();

;
(() => {
  'use strict';
  const panels=new WeakMap(),finite=Number.isFinite;
  const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=(n,p=5,sign=false)=>finite(n)?(sign&&n>0?'+':'')+n.toFixed(p).replace('-','−'):'—';
  const count=n=>Number.isSafeInteger(n)?n.toLocaleString('en-US'):'—';
  const pct=(n,s=false)=>finite(n)?num(n*100,2,s)+'%':'—';
  const gap=n=>finite(n)?num(n*100,2,true)+' 個百分點':'—';
  const ci=v=>v?.length===2&&v.every(finite)?v.map(n=>num(n)).join(' 至 '):'—';
  const note=x=>'<p>'+esc(x)+'</p>';
  const heading=x=>'<h3>'+esc(x)+'</h3>';
  const cards=items=>'<dl>'+items.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';
  function table(label,cols,rows) {
    if (!rows.length) return note('未有可比較的分數。');
    return '<div class="tablewrap" role="region" tabindex="0" aria-label="'+esc(label)+'"><table aria-label="'+esc(label)+'"><thead><tr>'+
      cols.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(([name,...values])=>'<tr><th scope="row">'+esc(name)+'</th>'+
        values.map((v,i)=>'<td data-label="'+esc(cols[i+1])+'">'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  const tracks={sport:'無賠率',odds:'有賠率'};
  const tabs={FD:'海外價模擬',corner:'角球壓力測試',gate:'四項主試'};
  const options={
    version:['賽事範圍',{F1:'F1 · 五大聯賽',F7:'F7 · 擴充聯賽'}],
    season:['測試期',{2025:'2025/26 主測',2026:'2026/27 部分季'}],
    policy:['選腳規則',{both:'雙線交集',...tracks}],
    formula:['公式',{'2x1':'2×1','3x1':'3×1','3x4':'3×4'}],
    unit:['評分單位',{ticket:'整票',leg:'單腳'}],
    branch:['每腳門檻',{U15_90:'15.5 細 ≥ 90%',U15_95:'15.5 細 ≥ 95%',U13_90:'13.5 細 ≥ 90%',
      U14_90:'14.5 細 ≥ 90%',U15_14_90:'首腳 15.5、其餘 14.5 細 ≥ 90%'}]
  };
  function controls(ui) {
    const tabsHTML='<div class="seg" role="group" aria-label="F37 研究情境">'+Object.entries(tabs).map(([k,title])=>
      '<button type="button" data-sys-tab="'+k+'" aria-pressed="'+(ui.tab===k)+'">'+title+'</button>').join('')+'</div>';
    if (ui.tab==='gate') return tabsHTML;
    return tabsHTML+'<div class="filterbar sy-filters">'+Object.entries(options).filter(([k])=>k!=='branch'||ui.tab==='corner')
      .map(([k,[label,values]])=>'<label>'+label+'<select data-sys="'+k+'">'+Object.entries(values).map(([key,name])=>
        '<option value="'+key+'"'+(ui[k]===key?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>').join('')+'</div>';
  }
  function verdict(data) {
    const rows=[];
    for (const g of data.gates) {
      for (const p of g.periods||[]) {
        const result=k=>{
          const check=p.lines?.[k];
          if (!p.n||!check) return '—';
          return 'NLL '+(check.nll_lower?'通過':'未過')+' · 風險 '+(check.risk_not_worse?'通過':'未過');
        };
        rows.push([g.version+' · '+(g.branch==='FD'?'海外價':'15.5 細')+' · '+(p.season===2025?'主測':'部分季'),
          count(p.n),count(p.weeks),p.support?'足夠':'不足',result('sport'),result('odds'),p.passed?'通過':'未過']);
      }
    }
    return note('四項主試只看雙線交集每天第一組 2×1 整票。各版本分開測試海外價和角球 15.5 細每腳至少 90%。每項須同時通過 2025/26 主測及 2026/27 部分季。')+
      table('F37 預定條件',['版本及測期','可比票','週數','樣本','無賠率','有賠率','該期'],rows)+
      note('每期至少 100 張可比整票及 20 個有效週。兩線均須改善 NLL，且風險偏差沒有增加。沒有區間便不能確認改善。')+
      note('F37 減參照的 NLL 差，須在四項比較校正後的 98.75% 區間上限低於零。海外價比較淨利與原模型，角球比較全中與 F30。風險偏差看零派彩或無成功子組的實際比例與預測之差的絕對值。')+
      note('這是解封後的歷史重建，達標只供後續前瞻研究。未更改 AC1 或任何已封存建議。逐場評分 '+count(data.dashboard_rows)+' 行，模型與公式重用相同賽事。');
  }
  function scores(unit,priced,lines,target,risk,primary) {
    const methods=[];
    function row(id,label) {
      const m=unit.models?.[id];
      if (m) methods.push([label,pct(m.success),pct(m.risk),gap(m.risk_gap),num(m.nll),num(m.risk_nll),
        ...(priced?[pct(m.ev,true)]:[])]);
    }
    for (const k of lines) {
      row(k,tracks[k]+' · 原模型');
      if (!priced) row(k+'_f30',tracks[k]+' · F30');
      row(k+'_shrink',tracks[k]+' · F37');
    }
    row('baseline','聯賽基準');
    if (priced) row('market','海外價去水');
    const pairs=lines.flatMap(k=>{
      const p=unit.paired?.[k];
      return p?[[tracks[k],num(p.delta_nll,5,true),ci(p.ci),...(primary?[ci(p.corrected_ci)]:[]),
        num(p.delta_risk_nll,5,true),ci(p.risk_ci)]]:[];
    });
    return heading('同一組選腳 · 預測與實際')+
      table('F37 預測風險',[ '模型',target+'預測',risk+'預測','風險差',target+' NLL','風險 NLL',...(priced?['預計淨 ROI']:[])],methods)+
      note('風險差為實際比例減預測，正數表示低估風險。各方案按原選項比較，假設不同場次結果互相獨立。')+
      heading('F37 減'+(priced?'原模型':' F30')+' · NLL 差')+
      table('F37 配對比較',['預測線',target+'差','95% 區間',...(primary?['98.75% 區間']:[]),'風險差值','風險 95% 區間'],pairs)+
      note('NLL 衡量機率預測損失，負差較好。按英國曆週分組，少於 12 週或無法估計變異時不列區間。'+
        (primary?'主試另列四項比較校正後的區間。':'此組只作探索。'));
  }
  function coverage(c,u,priced,target,risk) {
    const k=u.kept||{},status=c.status||{};
    return heading('樣本與保留條件')+
      note('共 '+count(c.days)+' 個英國賽程日，'+count(c.candidates)+' 場達候選條件。'+count(status.short)+' 日腳數不足，'+
        (priced?count(status.cap)+' 日超派彩上限，'+count(status.edge)+' 日整票未達門檻，':'')+count(status.ok)+' 日完成組票。')+
      note('按所選單位，原選 '+count(u.selected)+' 項，已知結果 '+count(u.labelled)+' 項，預測齊備 '+count(u.supported)+
        ' 項。只評兩者交集，缺場不遞補。')+
      (priced?'':note('F30 通過 '+count(u.f30)+' 項，欠估計 '+count(u.f30_missing)+' 項。進一步要求 F37 也通過每腳門檻。'))+
      note('原選項中保留 '+count(u.retained)+' 項'+(u.selected?'（'+pct(u.retained/u.selected)+'）':'')+'，缺替代預測 '+count(u.unavailable)+' 項。'+
        (priced?'收縮後所需線的每腳及整票預期淨回報仍須達 +5%。':'')+'保留子組只作觀察，不重新排名。')+
      table('F37 保留子組',['樣本','可比數',target+'比例',risk+'比例',...(priced?['模擬淨 ROI']:[])],
        [['原選項',u],['保留子組',k]].map(([name,v])=>[name,count(v.n),pct(v.success),pct(v.risk),...(priced?[pct(v.roi,true)]:[])]));
  }
  function selection(data,c,unit,priced,target,risk) {
    const rows=Object.entries({...tracks,both:'雙線交集'}).flatMap(([policy,label])=>{
      const group=data.cells.find(x=>x.version===c.version&&x.season===c.season&&x.branch===c.branch&&
        x.formula===c.formula&&x.policy===policy);
      const s=group?.[unit];
      if (!s) return [];
      return [[label,count(s.selected),count(s.n),count(s.weeks),pct(s.success),pct(s.risk),...(priced?[pct(s.roi,true)]:[])]];
    });
    return heading('同一測期與公式 · 選腳規則比較')+
      table('F37 選腳規則',['選法','原選數','可比數','有效週',target+'比例',risk+'比例',...(priced?['模擬淨 ROI']:[])],rows)+
      note('兩條線各自選腳，雙線交集只取同一選項兩線均達標者。三列可能選中不同比賽，不能直接用結果差距判斷哪條線較準。');
  }
  function detail(data,ui) {
    const priced=ui.tab==='FD', ticket=ui.unit==='ticket',branch=priced?'FD':ui.branch;
    const c=data.cells.find(v=>v.version===ui.version && v.season===Number(ui.season) && v.policy===ui.policy &&
      v.formula===ui.formula && v.branch===branch);
    const u=c?.[ui.unit];
    if (!u) return note('此組資料未齊，不借用另一線的結果。');
    const primary=ticket&&ui.policy==='both'&&ui.formula==='2x1'&&(priced||branch==='U15_90');
    const lines=ui.policy==='both'?['sport','odds']:[ui.policy];
    const target=priced?'淨利':ticket?'全中':'命中';
    const risk=priced?'零派彩':ticket?'無成功子組':'失守';
    const scope=priced?
      '歷史模擬只用 Football-Data 的 Bet365 非收市報價，涵蓋主客和、入球 2.5 大細和亞洲讓球。沒有時間戳或同時可售證據，不能當成馬會成交或實際獲利。':
      '角球細盤只驗證機率，沒有當時報價或可售證據。每腳原估計須過指定門檻，不涉及任何金額。';
    let body=note(scope);
    body+=cards([['共同'+(ticket?'票數':'腳數'),count(u.n)],['有效週',count(u.weeks)],
      [target+'比例',pct(u.success)],[risk+'比例',pct(u.risk)],
      ...(priced?[['全贏比例',pct(u.full)],['模擬淨 ROI',pct(u.roi,true)]]:
        [ticket?['至少一腳失守',finite(u.full)?pct(1-u.full):'—']:['已知結果',count(u.labelled)],
          ['F30 通過 / 原選',count(u.f30)+' / '+count(u.selected)]])]);
    if (!u.n) body+=note('沒有同時具備結果與所有對照預測的樣本，比例和分數留空。');
    else if (u.n<10) body+=note('只有 '+count(u.n)+' 項可比結果，樣本極少，單一結果足以大幅改變比例。');
    else if (primary&&(u.n<100||u.weeks<20)) body+=note('可比票數或週數不足，未達主試的樣本要求。');
    if (priced) body+=note('原選每腳及整票預期淨回報皆至少 +5%。每子注 200 港元，3×4 共四子注。模擬按全贏、贏半、走、輸半或全輸逐腳計算。淨利指派彩高於本金，零派彩指本金全失。');
    else if (ticket) body+=note(ui.formula==='3x4'?'3×4 少於兩腳命中才算無成功子組。只中兩腳不算全中，也無法判定有淨利。':'全串只要有一腳失守就沒有成功子組。');
    body+=selection(data,c,ui.unit,priced,target,risk);
    if (u.n) {
      body+=note('下表按'+(ui.policy==='both'?'雙線交集的原選項，取兩線全贏率較低者排序，分線計分。':
        tracks[ui.policy]+'線的原選項獨立計分。'));
      body+=scores(u,priced,lines,target,risk,primary);
    }
    return body+coverage(c,u,priced,target,risk)+
      note('F37 混合 75% '+(priced?'原模型':'F30 角球分布')+'與 25% 的 2024/25 聯賽先驗。依英國曆日組票，與 AC1 時窗不同。跨公式會重用賽事，不宜合併樣本。'+
        (priced?'無賠率線先產生預測再用價格篩選。有賠率線可能已使用同一莊家資料。':''));
  }
  function draw(root,state) {
    const {data,ui}=state;
    const valid=data?.id==='F37'&&data.retrospective===true&&data.archived_pregame===false&&
      data.corner_prices===false&&data.price_timestamp===null&&Array.isArray(data.cells)&&data.cells.length&&
      Array.isArray(data.gates)&&data.gates.length===4;
    if (!valid) {
      root.replaceChildren();
      state.html='';
      return;
    }
    const passed=data.gates.filter(g=>g.passed===true).length;
    const html='<details class="card sy-study"><summary>F37 · 多場過關風險 <span class="count">歷史重建 · '+passed+
      '/4 主試達標</span></summary>'+controls(ui)+(ui.tab==='gate'?verdict(data):detail(data,ui))+'</details>';
    if (state.html===html&&root.firstElementChild) return;
    const open=root.firstElementChild?.open||false;
    const focus=root.contains(document.activeElement)?document.activeElement.dataset:null;
    root.innerHTML=state.html=html;
    root.firstElementChild.open=open;
    if (focus) Array.from(root.querySelectorAll('[data-sys],[data-sys-tab]')).find(el=>
      (focus.sys&&el.dataset.sys===focus.sys)||(focus.sysTab&&el.dataset.sysTab===focus.sysTab))?.focus({preventScroll:true});
  }
  function mount(root,data) {
    if (!root) return;
    let state=panels.get(root);
    if (!state) {
      const ui={tab:'FD',...Object.fromEntries(Object.entries(options).map(([k,[,v]])=>[k,Object.keys(v)[0]]))};
      state={ui};
      panels.set(root,state);
      root.addEventListener('click',e=>{
        const tab=e.target.closest('[data-sys-tab]')?.dataset.sysTab;
        if (Object.hasOwn(tabs,tab)) {ui.tab=tab;draw(root,state);}
      });
      root.addEventListener('change',e=>{
        const k=e.target.dataset.sys,v=e.target.value;
        if (Object.hasOwn(options,k)&&Object.hasOwn(options[k][1],v)) {ui[k]=v;draw(root,state);}
      });
    }
    state.data=data;
    draw(root,state);
  }
  window.PitchSystemStudy={mount};
})();
