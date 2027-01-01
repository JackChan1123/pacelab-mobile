(() => {
  'use strict';
  const mounted=new WeakMap(),finite=Number.isFinite;
  const esc=x=>String(x??'—').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
  const fmt=(x,d=2,sign=false)=>!finite(x)?'—':(sign&&x>0?'+':'')+x.toFixed(d).replace('-','−');
  const pct=(x,d=2)=>finite(x)?fmt(x*100,d)+'%':'—';
  const pp=(x,d=2)=>finite(x)?fmt(x*100,d,true):'—';
  const count=x=>Number.isSafeInteger(x)?x.toLocaleString('en-US'):'—';
  const money=x=>finite(x)?x.toLocaleString('en-US',{maximumFractionDigits:1}).replace('-','−'):'—';
  const range=(v,f=pct)=>Array.isArray(v?.ci)&&v.ci.length===2?v.ci.map(x=>f(x)).join(' 至 '):'—';
  const note=x=>'<p>'+esc(x)+'</p>';
  const h=x=>'<h3>'+esc(x)+'</h3>';
  const stats=list=>'<dl>'+list.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';
  function table(name,cols,rows) {
    return '<div class="tablewrap" tabindex="0" role="region" aria-label="'+esc(name)+'"><table aria-label="'+esc(name)+'"><thead><tr>'+
      cols.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(([label,...r])=>'<tr><th scope="row">'+esc(label)+'</th>'+r.map((v,i)=>
        '<td data-label="'+esc(cols[i+1])+'">'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  const policies={both:'雙線交集',sport:'無賠率',odds:'有賠率'};
  const models={sport:'無賠率',odds:'有賠率',sport_shrink:'無賠率 · F37',odds_shrink:'有賠率 · F37',baseline:'聯賽基準',market:'去水基準'};
  const seasons={2025:'2025/26 主測',2026:'2026/27 部分季'};
  const names={position:{1:'首腳',2:'次腳',3:'第三腳'},
    option:{'HAD/H':'主勝','HAD/D':'和局','HAD/A':'客勝','HDC/H':'讓球主','HDC/A':'讓球客','HIL/O':'2.5 大','HIL/U':'2.5 細'},
    price_band:{'<1.5':'低於 1.5','1.5-2':'1.5 至 <2','2-3':'2 至 <3','3+':'3 或以上'},
    water_band:{'<0':'低於 0%','0-3%':'0 至 <3%','3-5%':'3 至 <5%','5%+':'5% 或以上'}};
  const filters={
    view:['分析',{split:'回報拆解',zero:'共同失守',compare:'三種選法及兩期',group:'逐腳貢獻',bias:'預測偏差',week:'週波動'}],
    version:['範圍',{F1:'F1 · 五大聯賽',F7:'F7 · 擴充聯賽'}],
    formula:['公式',{'2x1':'2×1','3x1':'3×1','3x4':'3×4'}],
    policy:['選腳',policies],season:['測試期',seasons],
    group:['分組',{position:'原選次序',option:'玩法與方向',price_band:'十進制賠率',water_band:'水位'}]
  };
  function controls(s) {
    return '<div class="filterbar ta-controls">'+Object.entries(filters).filter(([k])=>
      (k!=='group'||s.view==='group')&&(s.view!=='compare'||!['policy','season'].includes(k))).map(([k,[label,opts]])=>
      '<label>'+label+'<select data-ta="'+k+'">'+Object.entries(opts).map(([key,title])=>
        '<option value="'+key+'"'+(key===s[k]?' selected':'')+'>'+esc(title)+'</option>').join('')+'</select></label>').join('')+'</div>';
  }
  function compare(cells) {
    const rows=Object.entries(seasons).flatMap(([year,period])=>Object.entries(policies).map(([policy,title])=>{
      const c=cells.find(v=>v.policy===policy&&v.season===Number(year));
      return [period+' · '+title,count(c?.n),count(c?.weeks),pct(c?.split?.independent?.mean),
        pp(c?.split?.dependence?.mean),pct(c?.roi?.mean),range(c?.roi)];
    }));
    return note('雙線交集要求同一選項在兩條線都通過。兩條單線各自排名，三種選法可以挑中不同賽事。部分季另列，不能合併各列計算投資回報。')+
      table('F42 兩期與三種選法',['測試期及選腳','票數','週數','獨立合成','共變等項（點）','模擬 ROI','95% 區間'],rows)+
      note('共變等項是同票回報相對獨立合成的差額，單位為百分點，尚未加派彩取整差。小樣本可因一張票大幅波動。');
  }
  function split(c) {
    const s=c.split,two=c.formula==='2x1',system=c.formula==='3x4';
    const positions=Object.entries(c.groups.position).map(([k,v])=>names.position[k]+' '+pct(v.raw,5));
    const parts=[['各腳平均的加總',s.linear],['平均回報的乘積項',s.products_of_means],
      [two?'兩腳回報共變':'各對回報共變',s.pair_cov]];
    if (!two) parts.push(['其餘腳平均 × 共變',s.mean_cov],['三腳中心積',s.centred_triple]);
    parts.push(['子注派彩取整差',s.rounding]);
    const scope=system?'3×4 按三個雙關與一個三關平均。單腳、兩腳及三腳項的權重分別為 ¾、½、¼。':
      two?'把兩個平均相加，再加兩者乘積，得到獨立合成回報。':'3×1 的乘積項包括三對平均回報的乘積及三者的乘積。';
    const intervals=s.dependence.ci;
    return h('先看原位置，再看同一張票')+
      note('未取整單腳淨回報的平均為'+positions.join('、')+'。'+scope)+
      stats([['獨立合成 ROI',pct(s.independent.mean,5)],['共變等項（百分點）',pp(s.dependence.mean,5)],
        ['取整差（百分點）',pp(s.rounding.mean,5)],['模擬 ROI',pct(c.roi.mean,5)]])+
      note('獨立合成假設每個位置的回報互相獨立。同票結果相對這個基準的差額，再加取整差，即得原票模擬回報。')+
      table('F42 原票回報分項',['相加項目','貢獻（百分點）','95% 區間（百分點）'],
        parts.map(([label,v])=>[label,pp(v.mean,5),range(v,x=>pp(x,5))]))+
      note('共變等項的 95% 區間為 '+range(s.dependence,pp)+(intervals?' 個百分點。':'。')+
        (intervals&&intervals[0]<=0&&intervals[1]>=0?'區間涵蓋零，差值方向未能確定。':'')+
        '共變可能反映選腳次序、價位、時段和樣本波動，不能推斷兩場賽事互相影響。')+
      note('如拆成等額單注，平均模擬 ROI 為 '+pct(s.single_average.mean)+'。每子注 200 港元，派彩逐注取整至一角。');
  }
  function zero(c) {
    const rows=Object.entries(c.pairs),pair=k=>'第 '+k.replace('-','、')+' 腳';
    return stats(Object.entries(c.zero_legs).map(([k,n])=>[k+' 腳零派彩',count(n)+' 張']))+
      note('整票零派彩率 '+pct(c.risk.mean)+'。'+(c.formula==='3x4'?'3×4 要至少兩腳零派彩才會整票全失。':'全串只需一腳零派彩就會整票全失。')+
        '下表的共同失守只計指定兩腳都零派彩。輸半仍有部分派彩。')+
      table('F42 共同零派彩',['位置','共同失守','邊際比例乘積','差額（點）','95% 區間（點）','同為負回報'],
        rows.map(([k,p])=>[pair(k),pct(p.joint_zero.mean),pct(p.zero_product.mean),pp(p.excess_zero.mean),
          range(p.excess_zero,pp),pct(p.joint_loss.mean)]))+
      note('差額以實際共同失守減兩腳各自失守率的乘積，單位是百分點。回報共變還包括贏注賠率、半贏與半輸，兩者可以方向不同。')+
      h('逐票預測與共同失守')+
      table('F42 逐票失守預測',['位置及原線','兩腳機率乘積平均','實際減預測（點）','殘差乘積平均'],
        rows.flatMap(([k,p])=>Object.entries(p.models).map(([line,v])=>
          [pair(k)+' · '+models[line],pct(v.predicted),pp(v.gap.mean),fmt(v.residual_product.mean,5,true)])))+
      note('逐票先乘兩腳的預測失守率再取平均，與上表先平均再相乘的算法不同。殘差是失守指標減預測機率，校準偏差也會影響兩腳的殘差乘積。');
  }
  function groups(c,dimension) {
    const data=c.groups[dimension];
    const rows=Object.entries(names[dimension]).filter(([k])=>data[k]).map(([k,label])=>{
      const v=data[k];
      return [label,count(v.n),fmt(v.price),pct(v.water),pct(v.single.mean),pp(v.contribution.mean),range(v.contribution,pp)];
    });
    return note('每類單注回報除以該類腳數。整票貢獻把乘積項平均分給相關腳，再除以全部可比票數。各列貢獻加上取整差即可還原模擬 ROI。')+
      table('F42 原票逐腳貢獻',['組別','腳數','平均價','平均水位','單注 ROI','貢獻（點）','95% 區間（點）'],rows)+
      note('貢獻以百分點計，同一腳可出現在多種分組，不能跨分組相加。水位為同盤各價倒數總和減一。')+
      note('只換成按比例去水的理論價，取整前 ROI 為 '+pct(c.split.fair_roi.mean)+'，比原價變動 '+pp(c.split.fair_uplift.mean)+
        ' 個百分點。這只測試價格敏感度，沒有證據可按理論價成交。');
  }
  function bias(c) {
    const entries=Object.entries(models).filter(([k])=>c.models[k]).map(([k,label])=>[label,c.models[k]]);
    return note('原票模擬淨利比例 '+pct(c.success.mean)+'，零派彩率 '+pct(c.risk.mean)+'。各版固定同票逐一核對，F37 收縮後不重新揀票。')+
      table('F42 預測偏差',['模型','預計 ROI','預計淨利率','預計零派彩率','零派彩低估（點）','回報高估（點）','高估 95% 區間（點）'],
        entries.map(([label,m])=>[label,pct(m.ev),pct(m.success),pct(m.risk),pp(m.risk_under.mean),pp(m.optimism.mean),range(m.optimism,pp)]))+
      h('模擬回報減預測 · 百分點')+
      table('F42 回報預測誤差',['模型','單腳誤差','交互誤差','取整差','合計'],
        entries.map(([label,m])=>[label,pp(m.single_error.mean),pp(m.interaction_error.mean),pp(m.rounding_error.mean,5),pp(-m.optimism.mean)]))+
      note('上表的高估為預測減實際。下表相反，先將單腳預測誤差逐項傳到整票，再加多腳誤差一起出現的部分與取整差。結果只適用於原選樣本。');
  }
  function weeks(c) {
    const x=c.extremes;
    return note('以香港元計算模擬盈虧，按英國星期一開始的週次分組。最好、最差週按現金盈虧排列，全部保留在樣本內。')+
      table('F42 週盈虧',['按現金盈虧','週起始日','張數','零派彩票','盈虧','週 ROI','貢獻（點）'],
        [['最高',x.best],['最低',x.worst]].map(([label,v])=>[label,v.week,count(v.n),count(v.zero),money(v.profit),pct(v.roi),pp(v.contribution)]))+
      table('F42 週集中度',['類別','週數','合計盈虧','最大三週佔比'],
        [['盈利週',x.positive],['虧損週',x.negative]].map(([label,v])=>[label,count(v.weeks),money(v.profit),pct(v.top3_share)]))+
      note('佔比只在相同盈虧方向內計算。週貢獻是該週盈虧除以全期模擬本金，單位為百分點。');
  }
  function body(data,s) {
    const cells=data.cells.filter(c=>c.version===s.version&&c.formula===s.formula);
    if (s.view==='compare') return compare(cells);
    const c=cells.find(v=>v.policy===s.policy&&v.season===Number(s.season));
    if (!c) return note('此組資料未齊。');
    const counts='原選 '+count(c.selected)+' 張，已有結果 '+count(c.labelled)+' 張，對照預測齊備 '+count(c.supported)+' 張。';
    if (!c.n) return note(counts+'沒有可比整票，不列回報。');
    const content={split,zero,group:groups,bias,week:weeks}[s.view](c,s.group);
    return stats([['可比票 / 週數',count(c.n)+' / '+count(c.weeks)],['模擬盈虧（港元）',money(c.profit)],
      ['模擬 ROI',pct(c.roi.mean)],['週群集 95% 區間',range(c.roi)]])+
      (c.n<10?note('樣本極少，單一結果可大幅改變比例。'):'')+content+note(counts+'只取兩者齊備的原票，保留全部原選位置。');
  }
  function draw(root,state) {
    const {data,ui}=state;
    if (data?.id!=='F42'||data.parent!=='F37'||data.branch!=='FD'||data.reselected!==false||data.archived_pregame!==false||
        data.retrospective!==true||data.price_timestamp!==null||!Array.isArray(data.cells)||data.cells.length!==36) {
      root.replaceChildren();state.html='';return;
    }
    const html='<details class="card ta-study"><summary>F42 · 原票回報歸因 <span class="count">F37 海外價 · 歷史重建</span></summary>'+
      note('沿用 F37 的 Football-Data Bet365 非收市價。無逐筆時間戳及同步成交證據，僅為歷史模擬，不能當成馬會實際回報或下注建議。')+
      controls(ui)+body(data,ui)+note('區間按英國曆週分組，用 t 分布估算，乘積及中心項採一階近似。少於 12 週或變異不足時留空。所有區間只作描述。')+'</details>';
    if (root.firstElementChild&&html===state.html) return;
    const open=root.firstElementChild?.open||false;
    const focus=root.contains(document.activeElement)?document.activeElement.dataset.ta:null;
    root.innerHTML=state.html=html;
    root.firstElementChild.open=open;
    if (focus) Array.from(root.querySelectorAll('[data-ta]')).find(el=>el.dataset.ta===focus)?.focus({preventScroll:true});
  }
  function mount(root,data) {
    if (!root) return;
    let state=mounted.get(root);
    if (!state) {
      state={ui:Object.fromEntries(Object.entries(filters).map(([k,[,v]])=>[k,Object.keys(v)[0]]))};
      mounted.set(root,state);
      root.addEventListener('change',e=>{
        const k=e.target.dataset.ta,v=e.target.value;
        if (Object.hasOwn(filters,k)&&Object.hasOwn(filters[k][1],v)) {state.ui[k]=v;draw(root,state);}
      });
    }
    state.data=data;draw(root,state);
  }
  window.PitchAttribution={mount};
})();

;
// F40 paired HAD replays. No prices enter either chart or the sample selector.
;(function(global){
  'use strict';
  const registry=new WeakMap();
  const tests={main:'對手的其他比賽',continuity:'跨場陣容延續性',fixed:'固定兩季與 F17 比較'};
  const titles={main:['graph','one'],continuity:['roster','graph'],fixed:['graph','f17_control']};
  const names={one:'A　球隊往績',graph:'B　加入對手往績',roster:'C　再加陣容延續性',f5:'F5 對照',f17_control:'F17 不含 xG'};
  const tracks=['odds','sport'],labels={odds:'有賠率',sport:'無賠率'};
  const years=Array.from({length:8},(_,i)=>String(2018+i));
  const season=y=>y+'/'+String(+y+1).slice(-2);
  const n=x=>Number.isSafeInteger(x)?x.toLocaleString('en-US'):'—';
  const fixed=x=>Number.isFinite(x)?x.toFixed(6):'—';
  const sign=x=>(x>0?'+':'')+fixed(x);
  const pct=(x,plus=false)=>Number.isFinite(x)?(x>0&&plus?'+':'')+(100*x).toFixed(2)+'%':'—';
  const interval=v=>Array.isArray(v)&&v.length===2?v.map(sign).join(' 至 '):'樣本不足';
  function available(s){
    return s&&s.version==='F40'&&s.market==='HAD'&&s.archived_pregame===false&&s.retrospective===true&&
      s.price_timestamp===null&&s.edge===.05&&s.price_source==='Football-Data non-closing Bet365'&&Number.isSafeInteger(s.dashboard_rows);
  }
  function sample(d,line,mode,y){
    const data=d?.lines?.[line];
    const x=mode==='fixed'?data?.fixed?.f17_control?.all:data?.rolling?.[mode]?.[y];
    const [a,b]=titles[mode];
    if(!x||!x.n||x.pair?.target!==a||x.pair.baseline!==b||!Number.isFinite(x.pair?.nll)||
      !(Math.abs(x.models?.[a]?.nll-x.models?.[b]?.nll-x.pair.nll)<1e-8))return null;
    return x;
  }
  function select(mode,y){
    const sets={primary:'主測 · 2024/25 至 2025/26',all:'八季 · 2018/19 至 2025/26',
      ...Object.fromEntries(years.map(k=>[k,season(k)]))};
    return '<div class="gr-controls"><label>研究問題<select data-gr="question">'+Object.keys(tests).map(k=>
      '<option value="'+k+'"'+(k===mode?' selected':'')+'>'+tests[k]+'</option>').join('')+'</select></label>'+
      (mode==='fixed'?'<p>固定 2024/25 參數，連同下一季重播</p>':
        '<label>測試時段<select data-gr="window">'+['primary','all',...years.slice().reverse()].map(k=>
          '<option value="'+k+'"'+(y===k?' selected':'')+'>'+sets[k]+'</option>').join('')+'</select></label>')+'</div>';
  }
  function detail(dataset,line,mode,y){
    const x=sample(dataset,line,mode,y);
    const header='<h4>'+labels[line]+'</h4>';
    if(!x)return '<div>'+header+'<p>這條線未有同樣本對照。</p></div>';
    const [a,b]=titles[mode];
    const {day95,season95,nll}=x.pair;
    const delta=day95==null?'可用日期不足':day95[1]<0?'日區間低於零':day95[0]>0?'日區間高於零':'日區間包含零';
    const rows=[a,b,...Object.keys(x.models).filter(k=>k!==a&&k!==b&&(['base','f5','one'].includes(k)))];
    const tab=rows.map(k=>{
      const v=x.models[k],label=k==='base'?(line==='sport'?'F5 未校準':'同業去水中位'):names[k];
      return '<div class="gr-model"><b>'+label+'</b><strong>NLL '+fixed(v.nll)+'</strong>'+
        '<span>Brier '+fixed(v.brier)+' · 首選命中 '+pct(v.top1)+'</span>'+
        '<span>模擬 '+n(v.bets)+' 注 · 淨 ROI '+pct(v.roi,true)+'</span></div>';
    }).join('');
    let concentration='';
    if(mode!=='fixed'&&(y==='all'||y==='primary')){
      const parts=years.slice(y==='all'?0:6).map(k=>[k,sample(dataset,line,mode,k)?.models?.[a]?.bets||0]);
      const largest=parts.sort((a,b)=>b[1]-a[1])[0];
      if(x.models[a].bets&&largest[1]/x.models[a].bets>.65)
        concentration='<p class="gr-note">'+season(largest[0])+' 佔 '+names[a].slice(0,1)+' 的 '+n(largest[1])+
          ' / '+n(x.models[a].bets)+' 注，回報集中於單一球季。</p>';
    }
    return '<section class="gr-track gr-'+line+'"><div class="gr-head">'+header+'<small>'+n(x.n)+' 場 · '+n(x.days)+' 日</small></div>'+
      '<div class="gr-delta"><span>配對 NLL 差</span><strong>'+sign(nll)+'</strong></div>'+
      '<p>按日 95% 區間　'+interval(day95)+'<br>'+delta+(season95?'<br>按季 95% 區間　'+interval(season95):'')+'</p>'+
      tab+concentration+'</section>';
  }
  function history(d,mode,chosen){
    if(mode==='fixed')return '';
    const vals=years.map(y=>tracks.map(l=>sample(d,l,mode,y)?.pair));
    const scale=Math.max(1e-7,...vals.flat().flatMap(v=>[v?.nll,...(v?.day95||[])]).filter(Number.isFinite).map(Math.abs));
    const px=v=>+(100+v*94/scale).toFixed(3);
    function plot(v,line){
      if(!v)return '<span>—</span>';
      const ci=v.day95;
      return '<span class="gr-'+line+'"><svg viewBox="0 0 200 18" preserveAspectRatio="none" aria-hidden="true">'+
        '<path d="M100 0V18" stroke="currentColor" opacity=".42"/>'+
        (ci?'<path d="M'+px(ci[0])+' 9H'+px(ci[1])+'" stroke="currentColor" stroke-width="2.5" opacity=".6"/>':'')+
        '<rect x="'+(px(v.nll)-2.5)+'" y="3" width="5" height="12" rx="2" fill="currentColor"/></svg>'+
        '<span>'+sign(v.nll)+'</span><span class="gr-sr">按日 95% 區間 '+interval(ci)+'</span></span>';
    }
    return '<section class="gr-history"><h4>每季配對差</h4><p>中線為零，左側表示新模型分數較好。橫線為按日重抽的 95% 區間。按球季查看兩線。</p>'+
      '<div class="gr-strip"><span>球季</span><b class="gr-odds">有賠率</b><b class="gr-sport">無賠率</b></div>'+
      years.map((y,i)=>'<button class="gr-strip" type="button" data-gr-year="'+y+'" aria-pressed="'+(y===chosen)+'"><b>'+
        season(y)+'</b>'+tracks.map((l,j)=>plot(vals[i][j],l)).join('')+'</button>').join('')+'</section>';
  }
  function paint(root,state){
    const {data:d,mode,y}=state;
    if(!available(d)){root.hidden=true;root.replaceChildren();state.html='';return;}
    const [a,b]=titles[mode];
    const intro=mode==='main'?'A 看球隊本季最近八場及上季最後四場。B 再看過往對手在交手前後各三場的表現，只用預測日前已完成的其他比賽。':
      mode==='continuity'?'C 以最近一至三場的正選及上陣時間，評估舊往績仍有多少相同球員。只在雙方均可核實歷史連繫的場次比較。首輪缺資料不當作球員離隊。':
      'B 使用與主測第一季相同的訓練及校準參數，第二季只更新往績。對照同線 F17 不含預期入球的版本。';
    const decision=tracks.map(k=>labels[k]+(d.lines?.[k]?.candidate===true?'達研究門檻':
      d.lines?.[k]?.candidate===false?'未達門檻':'資料不足')).join(' · ');
    const html='<details class="card gr-study"><summary>F40 · 主客和與對手往績 <small>歷史重建</small></summary>'+
      '<div class="gr-panel"><p><b>'+decision+'</b>。門檻只檢驗 B 相對 A 的配對改善，沒有按回報選模。</p>'+
      select(mode,y)+'<p>'+intro+'</p><p><b>'+names[a]+' 減 '+names[b]+'</b>。差值為負表示 NLL 較低。</p>'+
      '<div class="gr-grid">'+tracks.map(l=>detail(d,l,mode,y)).join('')+'</div>'+
      '<p class="gr-note">兩線各自選樣。無賠率先完成預測才配對報價。有賠率須至少三家其他公司報價。按各線最高預計 ROI 達 +5% 試算，採用 Football-Data 的 Bet365 非收市價，缺少同步成交時間，不能推算馬會實際回報。</p>'+
      history(d,mode,y)+'<p>逐季用前一季校準，訓練資料再往前截止。球場、休息、旅程及可核對的英超傷停和天氣均依時點使用。天氣歷史檔沒有完整發報紀錄。'+
      '共核對 '+n(d.dashboard_rows)+' 行評分，同一場可在不同模型與測試重複出現。</p></div></details>';
    root.hidden=false;
    if(state.html===html)return;
    const wasOpen=root.firstElementChild?.open;
    const focused=root.ownerDocument?.activeElement;
    const keep=focused&&root.contains(focused)?focused.dataset:{};
    root.innerHTML=state.html=html;
    root.firstElementChild.open=!!wasOpen;
    if(keep.gr||keep.grYear)Array.from(root.querySelectorAll('[data-gr],[data-gr-year]')).find(el=>
      keep.gr?el.dataset.gr===keep.gr:el.dataset.grYear===keep.grYear)?.focus({preventScroll:true});
  }
  function mount(root,data){
    if(!root)return;
    let state=registry.get(root);
    if(!state){
      state={mode:'main',y:'primary'};registry.set(root,state);
      root.addEventListener('change',e=>{
        const v=e.target.value;
        if(e.target.dataset.gr==='question'&&Object.hasOwn(tests,v))state.mode=v;
        if(e.target.dataset.gr==='window'&&['all','primary',...years].includes(v))state.y=v;
        paint(root,state);
      });
      root.addEventListener('click',e=>{
        const v=e.target.closest('button[data-gr-year]')?.dataset.grYear;
        if(!years.includes(v))return;
        state.y=v;paint(root,state);
        root.querySelector('.gr-controls').scrollIntoView({block:'start'});
      });
    }
    state.data=data;paint(root,state);
  }
  global.PitchGraph=Object.freeze({mount});
})(typeof window==='object'?window:globalThis);

;
// Historical, anonymous single-player evaluation. Never joins against live offers.
(() => {
  'use strict';
  const state=new WeakMap();
  const names={I1:'意甲',SP1:'西甲',E1:'英冠'};
  const lines={sport:'無賠率',odds:'有賠率'};
  const goals={three_way:'三態結果',scored:'入球',if_play:'上陣後入球'};
  const roles={appearance:'有上陣',starter:'正選',sheet_positive:'名單正分鐘',stats_positive:'統計正分鐘'};
  const views={main:'兩線主比較',stages:'逐段評分',roles:'出勤及分鐘',pool:'名冊缺口',source:'來源排除'};
  const stages={fixed:'固定先驗',attendance:'加出勤校正',minutes:'再加分鐘',f41:'再加入球分配'};
  const groups={both:'兩隊均合資格',single:'單邊合資格',exact:'兩分鐘欄一致',late:'含核實 0／1',legacy:'原 F39 人選交集'};
  const reasons={entry_conflict:'上場資料矛盾',ft_score:'比分',kickoff_mismatch:'開賽時間',player_day_conflict:'同日跨隊身分',
    scorer_conflict:'入球者矛盾',event_clock:'換人事件時間',statistics_keys:'統計對應',entry_clock_conflict:'上場時間矛盾',
    minutes_conflict:'分鐘矛盾',other_minutes:'其他分鐘問題',unknown_or_duplicate_player:'球員未知或重複',
    ambiguous_entry:'出場不清',incomplete_xi:'正選不齊',appearance_missing:'出場資料缺失'};
  const safe=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const finite=Number.isFinite;
  const count=n=>finite(n)?n.toLocaleString('en-US'):'—';
  const fmt=(n,k=5,sign=false)=>finite(n)?(sign&&n>.5/10**k?'+':'')+(Math.abs(n)<.5/10**k?0:n).toFixed(k).replace('-','−'):'—';
  const pct=n=>finite(n)?fmt(n*100,2)+'%':'—';
  const diff=(a,b)=>finite(a)&&finite(b)?fmt(a-b,6,true):'—';
  const ci=x=>x?.length===2&&x.every(finite)?x.map(v=>fmt(v,6)).join(' 至 '):'—';
  const note=t=>'<p>'+safe(t)+'</p>';
  const cards=items=>'<dl>'+items.map(([a,b])=>'<div><dt>'+safe(a)+'</dt><dd>'+count(b)+'</dd></div>').join('')+'</dl>';
  function table(title,headers,rows) {
    return '<div class="tablewrap" tabindex="0" role="region" aria-label="'+safe(title)+'"><table aria-label="'+safe(title)+'">'+
      '<thead><tr>'+headers.map(v=>'<th scope="col">'+safe(v)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(([k,...a])=>'<tr><th scope="row">'+safe(k)+'</th>'+a.map((v,i)=>'<td data-key="'+safe(headers[i+1])+'">'+safe(v)+'</td>').join('')+'</tr>').join('')+
      '</tbody></table></div>';
  }
  const cn='以同場同人比較，每場等權。NLL 和 Brier 越低越好。配對差的探索性 95% 區間按週分組，不足 12 週或變異太小時留空。';
  function main(c,x,old) {
    const rows=Object.keys(lines).map(k=>{
      const d=x(k,'three_way'),p=d?.paired.fixed;
      return [lines[k],count(d?.fixtures),count(d?.n),fmt(d?.models.fixed.nll),fmt(d?.models.f41.nll),fmt(p?.delta_nll,6,true),ci(p?.ci)];
    });
    const comparison=Object.keys(lines).map(k=>{
      const d=x(k,'three_way')?.subgroups.legacy,prior=old.find(r=>r.line===k);
      return [lines[k],count(prior?.fixtures),count(prior?.n),fmt(prior?.models.f39.nll),
        count(d?.fixtures),count(d?.n),fmt(d?.nll.f41)];
    });
    return note('主比較把球員分為入球、上陣無入球、缺陣三類。差值為 F41 減同一線的固定先驗。')+
      table('三態主比較',['預測線','可評場次','候選人次','固定 NLL','F41 NLL','差值','95% 區間'],rows)+
      note(cn)+'<h3>F39 原樣本與 F41 交集</h3>'+
      note('F39 要求兩隊資料都齊備。F41 容許只評資料足夠的一隊。下表另列 F41 可核對的原有人選，分母可能不同，不能直接相減。')+
      table('F39 原樣本及交集',['預測線','原場次','原人次','F39 NLL','交集場次','交集人次','交集 F41 NLL'],comparison);
  }
  function stage(x) {
    const rows=Object.entries(stages).map(([k,label],i)=>{
      const d=x.models[k],prev=x.models[Object.keys(stages)[i-1]],p=x.paired[k];
      return [label,fmt(d.nll,6),diff(d.nll,prev?.nll),fmt(d.brier),pct(d.top1),fmt(p?.delta_nll,6,true),ci(p?.ci)];
    });
    return table('逐段加入運動資料',['階段','NLL','較上段','Brier','首選命中','F41 減該段','95% 區間'],rows)+
      note('「較上段」為本段 NLL 減前一段。最後兩欄比較最終模型與該段。'+cn);
  }
  function details(x) {
    if(!x) return note('此組未有可核對資料。');
    const cal=x.models.f41.calibration;
    const events=x.task==='three_way'?[['入球',cal.goal],['上陣無入球',cal.played_without_goal],['缺陣',cal.absent]]:
      [[goals[x.task]||roles[x.task],cal]];
    return note(count(x.fixtures)+' 場 · '+count(x.teams)+' 隊次 · '+count(x.n)+' 人次。'+
      (x.task==='if_play'?'只在實際上陣者中評分，不能當作全體入球機率。':''))+stage(x)+
      table('F41 機率校準',['F41 結果','平均預測','實際比例','校準誤差'],events.map(([label,d])=>[label,pct(d.predicted),pct(d.observed),pct(d.ece)]))+
      note('校準誤差為預測機率分十組後，按權重計算的平均絕對偏差。');
  }
  function minutes(x) {
    if(!x?.models?.f41) return note('這組缺少可核實的上陣時間。');
    const rows=Object.entries(stages).map(([k,label])=>{
      const d=x.models[k];
      return [label,fmt(d.xi_hits,2),fmt(d.minutes.mae,2),fmt(d.minutes.rmse,2),fmt(d.stats_minutes.mae,2),fmt(d.stats_minutes.rmse,2)];
    });
    const r=x.models.f41;
    return table('出場時間及正選估計',['階段','11 人中命中','名單 MAE','名單 RMSE','統計 MAE','統計 RMSE'],rows)+
      note('每隊取預計正選機率最高的 11 人。分鐘誤差列平均絕對值及均方根，實際分鐘以 90 為上限。')+
      note('在可評候選中，已上場但名單為零分鐘有 '+count(r.played_0_sheet)+' 人次，統計為零有 '+count(r.played_0_stats)+
        ' 人次。兩欄為 0／1 且有換人紀錄的有 '+count(r.played_01)+' 人次。');
  }
  function pool(c,line,x) {
    const p=c.parents[line];
    if(!p||!x) return note('此線缺少名冊資料。');
    const pairs=[['正選','starters'],['上陣','appearances'],['入球','goals'],['名單 0 分鐘上陣','sheet_0'],['統計 0 分鐘上陣','stats_0']];
    return cards([['有預測場次',p.prior],['可核場次',p.fixtures],['預測候選人次',p.candidates],['可核候選人次',p.labelled]])+
      note('只用同季同隊較早比賽建立名冊。未入選候選池的人仍可能上陣或入球，以下計入可核對隊伍的全部球員。')+
      table('名冊以外的實際參與',['項目','實際總數','名冊以外','漏列比例'],pairs.map(([title,key])=>
        [title,count(p[key]),count(p['unknown_'+key]),p[key]?pct(p['unknown_'+key]/p[key]):'—']))+
      table('樣本分組',['三態評分','場次','人次','固定 NLL','F41 NLL','差值'],Object.entries(groups).map(([k,label])=>{
        const d=x.subgroups[k];
        return [label,count(d.fixtures),count(d.n),fmt(d.nll.fixed),fmt(d.nll.f41),diff(d.nll.f41,d.nll.fixed)];
      }))+note('分組只供描述，同一場可屬不同組別，數量不能相加。');
  }
  function source(c) {
    const r=c.source;
    return cards([['賽程場次',c.fixtures],['完整紀錄',c.complete],['有預測隊次',c.ready_sides],['可核隊次',c.label_sides]])+
      note('來源核對後，F39 原有 '+count(r.f39_complete)+' 場完整紀錄，F41 增加 '+count(r.added)+' 場，另排除 '+count(r.lost)+' 場。'+
        '其中已上場、名單及統計同為零分鐘有 '+count(r.zero_both)+' 人次。')+
      note('名單 0 分鐘、統計 1 分鐘的 '+count(r.late_count)+' 人次有第 90 分鐘或以後的換人紀錄，涉及 '+count(r.late_goals)+
        ' 球。不能一概當作補時入替，也不能推斷官方退款。')+
      '<h3>排除原因 · '+count(c.fixtures-c.complete)+' 場</h3>'+
      note(Object.entries(r.exclusions).sort((a,b)=>b[1]-a[1]).map(([k,n])=>(reasons[k]||'其他')+' '+count(n)).join('、'))+
      note('預測名冊不看當日完整性。前期 120 日內最多看八場，至少三場、最近一場不超過 21 日，45 日內最少 14 人曾出場。雙隊合資格 '+count(c.both_sides_ready)+
        ' 場，單邊合資格 '+count(c.single_sides)+' 場。');
  }
  function render(root,s) {
    const r=s.report;
    const pick=(id,label,map)=>{
      const v=Object.hasOwn(map,s[id])?s[id]:Object.keys(map)[0];
      s[id]=v;
      controls+='<label>'+label+'<select data-es="'+id+'">'+Object.entries(map).map(([k,t])=>
        '<option value="'+safe(k)+'"'+(v===k?' selected':'')+'>'+safe(t)+'</option>').join('')+'</select></label>';
      return v;
    };
    let controls='';
    const key=c=>c.league+'-'+c.season;
    const value=pick('period','聯賽及球季',Object.fromEntries(r.coverage.map(c=>[key(c),names[c.league]+' '+c.season+'/'+String(c.season+1).slice(2)])));
    const c=r.coverage.find(row=>key(row)===value),old=r.f39.metrics.filter(row=>key(row)===value);
    const view=pick('view','分析',views);
    const x=(line,task)=>r.metrics.find(row=>key(row)===value&&row.line===line&&row.task===task);
    let body;
    if(view==='main') body=main(c,x,old);
    if(view==='roles') body=note('出勤獨立評分，不按入球模型有否預測篩選。正分鐘兩欄沿用同一上陣估計，但改用不同的分鐘標籤。')+
      details(x('independent',pick('role','出勤口徑',roles)))+minutes(x('independent','appearance'));
    if(view==='stages') body=details(x(pick('line','預測線',lines),pick('goal','入球任務',goals)));
    if(view==='source') body=source(c);
    if(view==='pool') {
      const k=pick('line','預測線',lines);
      body=pool(c,k,x(k,'three_way'));
    }
    const lead=c.league==='E1'?'英冠只作跨聯賽外推，使用 F7 的入球分布。':'意甲、西甲使用 F1 的入球分布。2019/20 至 2022/23 擬合，2023/24 校準。';
    const opened=root.querySelector('details')?.open,active=root.contains(document.activeElement)&&document.activeElement.dataset.es;
    const html='<details class="es41 card" id="es41-study"><summary>F41 · 非英超球員 <span class="count">意甲、西甲、英冠</span></summary>'+
      note('11footy 歷史重建 · 解封後探索。'+lead+'球員層只用運動資料。有賠率線的價格時間未核實，缺少球員歷史售價，不計 ROI。')+
      '<div class="filterbar">'+controls+'</div>'+body+
      note('逐場評分共 '+count(r.rows)+' 行，涵蓋重複賽事、模型及任務。')+'</details>';
    if(s.html===html && root.firstElementChild) return;
    s.html=html;
    root.innerHTML=html;
    root.firstElementChild.open=!!opened;
    if(active) root.querySelector('[data-es="'+active+'"]')?.focus({preventScroll:true});
  }
  function mount(root,r) {
    if(!root) return;
    if(!state.has(root)) {
      const s={};
      state.set(root,s);
      root.addEventListener('change',e=>{
        if(!e.target.matches('select[data-es]')) return;
        s[e.target.dataset.es]=e.target.value;
        render(root,s);
      });
    }
    const s=state.get(root);
    root.hidden=!(r?.id==='F41'&&r.version==='F41-side-1'&&r.retrospective===true&&r.ags_prices===false&&
      r.archived_pregame===false&&r.deployed===false&&r.primary==='three_way'&&r.coverage?.length&&r.metrics?.length&&r.f39?.metrics?.length);
    if(root.hidden) {root.replaceChildren();s.report=null;return;}
    s.report=r;
    render(root,s);
  }
  window.PitchEleven={mount};
})();

;
// The saved selection and the official result are separate facts. Never
// choose bets from the displayed probabilities, or total across rules.
;(function(global){
  'use strict';
  const n=Number.isFinite, close=(a,b)=>n(a)&&n(b)&&Math.abs(a-b)<1e-6;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const hk=t=>n(Date.parse(t))?new Date(Date.parse(t)+28800000).toISOString().slice(0,16).replace('T',' '):'—';
  const fmt=(p,sign=false)=>n(p)?(sign&&p>0?'+':'')+(100*p).toFixed(Math.abs(p)<.01?2:1).replace('-','−')+'%':'—';
  const amount=(p,sign=true)=>n(p)?(p<0?'−':sign&&p>0?'+':'')+'$'+Math.abs(10*p).toFixed(2):'—';
  const rules={both:'雙線同選',odds:'有賠率',sport:'無賠率'};
  const lines=['odds','sport'];
  const outcomes={win:'全中',loss:'落空',refund:'全退',pending:'待核',review:'爭議',missing:'資料不齊'};
  const choices={all:'全部組合',picked:'任何規則入選',both:'雙線同選',odds:'有賠率入選',sport:'無賠率入選',...outcomes};
  const states={complete:'已核對',partial:'部分核對',void:'全數退款',review:'有爭議'};
  const size=6;
  const active=model=>model==='SG1-F1'||model==='SG1-F7';
  const option=(k,v,selected)=>'<option value="'+k+'"'+(selected?' selected':'')+'>'+esc(v)+'</option>';
  const source=x=>x?.schema==='SGH1'&&x.unit===1&&Array.isArray(x.events)?x.events:[];
  const sort=(a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff);
  function first(data,rows){
    for(const m of source(data).slice().sort(sort)){
      const available=rows.filter(r=>Array.isArray(m.views)&&m.views.some(v=>v?.version===r.model&&v.horizon===r.horizon));
      const r=available.find(r=>r.model.startsWith('SG1-'))||available[0];
      if(r)return r;
    }
  }
  const ratio=p=>n(p)&&p>=0&&p<=1;
  function quote(o){
    return n(o.price)&&o.price>1?o.price:null;
  }
  function estimate(t,price){
    if(!t||!ratio(t.p)||!ratio(t.loss)||!(t.refund===null||ratio(t.refund))||
       !close(t.p+t.loss+(t.refund||0),1))return;
    const ok=price&&n(t.ev)&&Math.abs(t.ev-(price*t.p+(t.refund||0)-1))<1.01e-8+5.01e-10*price;
    return {...t,ev:ok?t.ev:null,passes:ok?t.passes:null};
  }
  function check(o,model){
    const price=quote(o);
    const info={odds:model==='SG1-F19'?null:estimate(o.odds,price),sport:estimate(o.sport,price)};
    let status=typeof o.status==='string'&&Object.hasOwn(outcomes,o.status)?o.status:'missing';
    if(status!=='pending'&&status!=='review'){
      const due=status==='win'?price:status==='refund'?1:0;
      if(!price||!close(o.payout,due)||!close(o.profit,due-1))status='missing';
    }
    const frozen=active(model)&&Object.keys(rules).every(k=>typeof o.selected?.[k]==='boolean');
    const selected=frozen?o.selected:null;
    const settled=['win','loss'].includes(status);
    const posted=k=>settled&&selected?.[k]&&price&&close(o.profits?.[k],o.profit)&&
      (k==='both'?lines:[k]).every(l=>info[l]&&n(info[l].ev));
    return {o,info,status,price,selected,posted,settled};
  }
  function card(r,model){
    const {o,info,status,price,selected}=r;
    const paid=r.settled||status==='refund';
    const named=lines.some(k=>ratio(info[k]?.refund));
    function line(k){
      const t=info[k];
      const mark=model==='SG1-F19'&&k==='odds'?'未設':!t?'缺線':selected?.[k]?'已入選':!price?'缺價':!selected?'觀察':
        t.passes===true?'達標':t.passes===false?'未達標':'—';
      return '<div class="sgh-line"><b class="'+k+'">'+rules[k]+'</b>'+
        '<span>'+fmt(t?.p)+'</span><span>'+fmt(t?.ev,true)+'</span><span>'+mark+'</span>'+
        (named&&t?'<small>落空 '+fmt(t.loss)+' · 退款 '+fmt(t.refund)+'</small>':'')+'</div>';
    }
    const tag=!active(model)?'只供觀察':!selected?'未封存選注':selected.both?'雙線同選':
      selected.odds||selected.sport?'單線入選':'未入選';
    const missing=r.settled&&Object.keys(rules).some(k=>selected?.[k]&&!r.posted(k));
    const result=paid?'派彩 '+amount(o.payout,false)+' · 淨額 '+amount(o.profit):'未列派彩或損益';
    return '<article><div class="sgh-name"><small>'+esc(o.key)+'　'+tag+'</small><h4>'+
      esc(o.name_ch||o.name_en||'未有組合名稱')+'</h4><span>封存價 <b>'+(price?price.toFixed(2):'暫缺')+'</b></span></div>'+
      '<div class="sgh-detail"><div class="sgh-line"><span>模型</span><span>全中率</span><span>預計 ROI</span><span>當時</span></div>'+
      lines.map(line).join('')+'</div><div class="sgh-paid"><strong class="sgh-'+status+'">'+outcomes[status]+'</strong>'+
      '<b>'+result+'</b>'+(missing?'<small>入帳資料不齊，暫不計回報。</small>':'')+
      (paid&&hk(o.observed_at)!=='—'?'<small>賽果擷取 '+hk(o.observed_at)+'</small>':'')+'</div></article>';
  }
  function totals(list){
    return '<div class="sgh-totals">'+Object.keys(rules).map(k=>{
      const picked=list.filter(x=>x.selected?.[k]);
      const done=picked.filter(x=>x.posted(k));
      const profit=done.reduce((sum,x)=>sum+x.o.profits[k],0);
      return '<div><b class="'+k+'">'+rules[k]+'</b><span>入選 '+picked.length+' · 已結 '+done.length+'</span>'+
        '<strong>'+(done.length?amount(profit)+' · ROI '+fmt(profit/done.length,true):'無已結輸贏')+'</strong></div>';
    }).join('')+'</div>';
  }
  function entries(data,model,cut){
    const out=[];
    for(const m of source(data)){
      const matches=Array.isArray(m?.views)?m.views.filter(v=>v?.version===model&&v.horizon===cut):[];
      if(matches.length!==1||!m.front_id||!n(Date.parse(m.kickoff)))continue;
      const v=matches[0],raw=Array.isArray(v.offers)?v.offers:[];
      const seen=new Map();
      for (const x of raw)if(x?.key)seen.set(x.key,seen.has(x.key)?null:x);
      const list=[...seen.values()].filter(Boolean).map(o=>check(o,model));
      out.push({id:m.front_id+'|'+m.kickoff,front:m.front_id,kickoff:m.kickoff,
        teams:[m.home_ch||m.home||'主隊',m.away_ch||m.away||'客隊'].join(' 對 '),v,list});
    }
    return out.sort(sort);
  }
  function mount(root,data,{model,cut,saved}={}){
    if(!root)return;
    const games=entries(data,model,cut);
    root.hidden=!source(data).length||!model;
    root.onchange=root.onclick=null;
    if(root.hidden||!games.length){
      root.innerHTML=root.hidden?'':'<p>此版本及時點尚無可逐項核對的賽事。請切換上方選單。</p>';
      return;
    }
    const last=games.find(m=>m.id===saved?.id);
    let game=last||games[0];
    const restore=last&&saved.model===model&&saved.cut===cut;
    const clockOpen=()=>!!root.querySelector?.('.sgh-time')?.open;
    let filter=restore?saved.filter:'all',page=restore&&Number.isSafeInteger(saved.page)?saved.page:0;
    function draw(focus){
      const {v,list}=game;
      const counts={};
      for(const k of Object.keys(choices)){
        counts[k]=list.filter(x=>k==='all'||k===x.status||(k==='picked'?
          Object.values(x.selected||{}).some(Boolean):x.selected?.[k]===true));
      }
      if(!Object.hasOwn(choices,filter)||!counts[filter].length)filter='all';
      const rows=counts[filter],pages=Math.ceil(rows.length/size);
      page=Math.max(0,Math.min(page,pages-1));
      const summary=Object.keys(outcomes).filter(k=>counts[k].length)
        .map(k=>'<span>'+outcomes[k]+' '+counts[k].length+'</span>').join(' · ');
      const frozen=list.some(o=>o.selected);
      const partial=Number.isSafeInteger(v.targets)&&v.targets!==list.length;
      const advice=model==='SG1-F19'?'F19 僅有無賠率線。封存時只供觀察，沒有投注建議。':
        !active(model)?'此版只作觀察，沒有投注建議。':!frozen?'未封存選注規則，保留原預測供核對。':
        !counts.picked.length?(partial?'已列項目未有入選。':'這場沒有入選組合。'):'';
      const buttons=pages>1?'<div class="sgh-pages"><button type="button" class="outline" data-sgh="prev"'+
        (page?'':' disabled')+'>上一頁</button>'+(page+1)+' / '+pages+
        '<button type="button" class="outline" data-sgh="next"'+(page+1>=pages?' disabled':'')+'>下一頁</button></div>':'';
      const state=Object.hasOwn(states,v.status)?states[v.status]:'回顧';
      root.innerHTML='<div class="sgh-top"><h3>逐場回顧 <small>最近 '+games.length+' 場</small></h3>'+
        '<select data-sgh="event" aria-label="回顧賽事">'+games.map((g,i)=>
          option(i,g.front+' · '+hk(g.kickoff).slice(5)+'　'+g.teams,g===game)).join('')+'</select></div>'+
        '<h4>'+esc(game.teams)+' <span>'+state+'</span></h4>'+
        '<details class="sgh-time"'+((focus?clockOpen():restore&&saved.open)?' open':'')+'><summary>'+
        esc(game.front)+' · 開賽 '+hk(game.kickoff)+' HKT</summary>'+
        '報價擷取 '+hk(v.captured_at)+' · 產生預測 '+hk(v.generated)+'<br>封存 '+hk(v.archived_at)+
        ' · 帳簿查核 '+hk(v.checked_at)+'</details>'+
        '<p class="sgh-count"><b>'+list.length+' 項可回顧</b>'+(summary?'　'+summary:'')+'</p>'+
        (partial?'<p class="sgh-review">原有 '+v.targets+' 項預測。此處只列可核對的回條，未列項目不作落空處理。</p>':'')+
        (list.length?'<p>'+advice+(frozen?'各規則可重疊。下列合計只計全場入選且已核實輸贏的項目。':'')+'</p>':'')+
        (frozen?totals(list):'')+
        (counts.review.length?'<p class="sgh-review">賽果有分歧，爭議組合暫不列入回報或評分。</p>':'')+
        '<div class="sgh-top"><select aria-label="篩選回顧組合" data-sgh="filter">'+Object.keys(choices)
          .filter(k=>k==='all'||counts[k].length).map(k=>option(k,choices[k]+' · '+counts[k].length,k===filter)).join('')+
        '</select><small>按馬會賽果與封存價每項 HK$10 試算，並無實際下注。</small></div>'+
        '<small>'+(frozen?'達標指預計 ROI 至少 +5%，入選以當時封存為準。':'')+
        '同場組合可共用賽果，各時點不可相加。</small>'+
        '<div class="sgh-list">'+rows.slice(page*size,(page+1)*size).map(x=>card(x,model)).join('')+'</div>'+buttons;
      if(focus){
        const el=root.querySelector('[data-sgh="'+focus+'"]');
        if(el&&!el.disabled)el.focus({preventScroll:true});
      }
    }
    root.onchange=e=>{
      const key=e.target.dataset.sgh;
      if(key==='event'&&games[e.target.value]){game=games[e.target.value];filter='all';}
      else if(key==='filter')filter=e.target.value;
      else return;
      page=0;draw(key);
    };
    root.onclick=e=>{
      const k=e.target.dataset.sgh;
      if(k!=='prev'&&k!=='next')return;
      page+=k==='prev'?-1:1;
      draw(k);
      root.querySelector('[data-sgh="filter"]').scrollIntoView({block:'center'});
    };
    draw();
    return {save:()=>({model,cut,id:game.id,filter,page,open:clockOpen()})};
  }
  global.PitchSGHistory={mount,first};
})(typeof window==='undefined'?globalThis:window);

;
// F45. All figures refer to frozen retrospective selections, never live prices.
;(function(global){
  'use strict';
  const cache=new WeakMap(),labels={sport:'無賠率',odds:'有賠率'};
  const years=['2021','2022','2023','2024','2025'];
  const n=x=>Number.isSafeInteger(x)?x.toLocaleString('en-US'):'—';
  const f=(x,d=2,sign=false)=>Number.isFinite(x)?(sign&&x>0?'+':'')+x.toFixed(d):'—';
  const pct=(x,s=true)=>Number.isFinite(x)?f(100*x,2,s)+'%':'—';
  const pp=x=>Number.isFinite(x)?f(100*x,2,true)+' 個百分點':'—';
  const delta=x=>f(x,5,true);
  const ci=(x,fmt=delta)=>Array.isArray(x?.ci)&&x.ci.length===2?x.ci.map(v=>fmt(v)).join(' 至 '):'有效週不足或無變異';
  const block=(name,body)=>'<details class="tl-more"><summary>'+name+'</summary>'+body+'</details>';
  const row=(name,a,b,c)=>'<div class="tl-row"><b>'+name+'</b><span>'+a+'</span><span>'+b+'</span><span>'+c+'</span></div>';
  const tip=x=>'<p class="tl-note">'+x+'</p>';
  function bars(a){
    const values=[['原估',a.models.graph.predicted],['F45',a.models.f45.predicted],['實際',a.hit]];
    if(!values.every(([,v])=>Number.isFinite(v)&&v>=0&&v<=1))throw Error();
    return '<div class="tl-rates" aria-label="同注命中率比較">'+values.map(([k,v])=>
      '<div><span>'+k+'</span><progress aria-label="'+k+'命中率" value="'+f(v,6)+'" max="1"></progress><b>'+
      pct(v,false)+'</b></div>').join('')+'</div>';
  }
  function head(d,k){
    const x=d.lines[k].primary.high,a=x.models.graph,b=x.models.f45;
    return '<div class="tl-head"><h4>'+labels[k]+' · '+n(x.n)+' 注</h4>'+
      '<div class="tl-numbers"><span>原估 ROI<b>'+pct(a.ev)+'</b></span><span>同注實際<b>'+pct(x.roi)+'</b></span></div>'+
      '<p>原估高出 '+f(100*a.optimism)+' 個百分點。F45 改估 <b>'+pct(b.ev)+'</b>，差距'+
      (Math.abs(b.optimism)<Math.abs(a.optimism)?'縮小 ':'增加 ')+
      f(100*Math.abs(Math.abs(a.optimism)-Math.abs(b.optimism)))+' 個百分點。</p></div>';
  }
  function compare(x,k){
    const a=x.high,b=a.models.graph,c=a.models.f45;
    const choices={graph:'F40 原圖網',flat:'僅校機率格',f45:'F45 分層',f31:'F31',f9:'F9',fair:'比例去水'};
    const common=x.common;
    const rows=Object.keys(choices).map(m=>{
      const z=common.models[m];return row(choices[m],pct(z.predicted,false),pct(z.ev),f(z.nll,5));
    }).join('');
    return '<h4>固定原來的 '+n(a.n)+' 注，估值改了多少？</h4>'+
      '<p>平均賠率 '+f(a.price)+' 倍，實際命中 '+n(Math.round(a.hit*a.n))+' 注。估計命中率高出的幅度由 '+
      f(100*b.gap)+' 降至 '+f(100*c.gap)+' 個百分點。改估不改原來的注項和損益。</p>'+bars(a)+
      '<div class="tl-box">'+row('同注比較','估計命中','估計 ROI','二元 NLL')+rows+'</div>'+
      tip('同場同方向 '+n(common.n)+' 注。NLL 量度預測誤差，愈低愈好。比例去水只供對照。'+
        (k==='sport'?'運動線的擬合和預測均無賠率，凍結後才看價格。':'F40 已用其他莊家去水概率，F31 亦曾用 Bet365。'))+
      '<p>F45 減原圖網的 NLL 為 <b>'+delta(a.delta.mean)+'</b>，97.5% 區間 '+ci(a.delta)+
      '。'+(a.delta.ci?.[1]<0?'該區間低於零。':'未能確認改善。')+'</p>'+
      tip('按 '+n(a.weeks)+' 個賽程週分組。F45 高估回報的幅度為 '+pp(c.optimism)+'，95% 區間 '+
        ci(x.errors.f45.optimism,pct)+'。區間若跨零，差異方向仍不確定。');
  }
  function policies(x,k){
    const p=x.policy,orig=p.original;
    const names={original:'全部保留',keep:'校準再篩',cost:'加成本篩'};
    const rows=Object.keys(names).map(m=>row(names[m],n(p[m].bets),f(p[m].profit,2,true),pct(p[m].roi))).join('');
    const impacts=['keep','cost'].map(m=>{
      const z=p[m];
      return '<p><b>'+names[m]+'</b> 略過 '+n(orig.bets-z.bets)+' 注，這批原損益 '+f(orig.profit-z.profit,2,true)+
        ' 單位。每次原機會的損益差 '+f(z.profit_delta.mean,3,true)+'，95% 區間 '+ci(z.profit_delta,v=>f(v,3,true))+'。</p>';
    }).join('');
    return '<h4>保留原方向再篩選，盈虧如何改變？</h4><p>每注 1 單位。校準後仍達 +5% 才保留，放棄時不換方向。下表均按原報價結算。</p>'+
      '<div class="tl-box">'+row('規則','保留注數','淨損益','實際 ROI')+rows+'</div>'+
      tip('加成本篩假設正淨獎金扣 3%，仍達 +5% 且用 1% 資產試算的預期對數增長大於零。這是壓力測試。')+
      (k==='odds'&&p.cost.roi>0?'<p class="tl-caution">加成本篩只剩 '+n(p.cost.bets)+' 注。少數高賠命中足以左右小樣本回報，這組正收益仍需新賽季驗證。</p>':'')+
      block('避開的損益及成本風險',impacts+
        tip('每次機會均以原 '+n(orig.bets)+' 注為分母，略過計零。上表 ROI 的分母則為保留注數。')+
        '<div class="tl-box">'+row('假設扣款','成本後 ROI','每注對數','對數差')+
        Object.keys(names).map(m=>row(names[m],pct(p[m].cost_roi),delta(p[m].log_growth),delta(p[m].log_delta?.mean))).join('')+'</div>'+
        tip('對數差按每次原機會與全部保留比較。加成本篩 95% 區間 '+ci(p.cost.log_delta)+'。'));
  }
  function diagnostics(d,k){
    const data=d.lines[k],x=data.primary;
    const bands={lt2:'低於 2', '2_3':'2 至不足 3','3_4':'3 至不足 4','4_6':'4 至不足 6',ge6:'6 倍或以上'};
    const line=(name,z)=>row(name,n(z.n),pct(z.models.graph.ev),pct(z.roi));
    const before=x.low.models.graph,gates=d.gates[k];
    const issues={support:'樣本量',overestimated:'原估偏高',primary:'誤差區間',both_years:'兩季均改善',
      calibration:'命中偏差收窄',overall:'全部場次誤差不升'};
    return block('選樣、賠率區間與網絡分歧',
      '<p>'+n(x.fixtures)+' 場中 '+n(x.available)+' 場可預測、'+n(x.priced)+' 場有完整三價，'+n(x.original)+
      ' 場最高預期 ROI 達 +5%。當中 '+n(x.high.n)+' 場選項至少 4 倍。</p>'+
      '<div class="tl-box">'+row('原賠率','注數','原估 ROI','實際 ROI')+
      Object.keys(bands).map(b=>line(bands[b],x.bands[b])).join('')+'</div>'+
      '<div class="tl-box">'+row('高賠分歧','注數','原估 ROI','實際 ROI')+
      line('較高',x.strata.unstable)+line('較低',x.strata.stable)+'</div>'+
      '<p>不按價篩選時，每場取圖網預測最低且不超過 20% 的方向。'+n(x.low.n)+' 項原估命中 '+
      pct(before.predicted,false)+'，實際 '+pct(x.low.hit,false)+'。選樣不同，不能把兩組差距全歸因於選價。</p>'+
      tip('F45 按歷年機率格、主和客、開季及網絡分歧，將細格修正向較大樣本收縮。分歧用兩種網絡的差距加種子標準差，以上季及更早同格的第 75 百分位分組。'))+
      block('逐年重播與預先設定的門檻',
      '<p>2018/19 至 2020/21 起步，之後每季只用更早賽果重估。首三季作診斷，末兩季為主測，沒有另用 2026/27 獨立盲驗。</p>'+
      '<div class="tl-box">'+row('賽季','高賠注數','原注 ROI','NLL 差')+years.map(y=>{
        const z=data[y].high;
        return row(y+'/'+String(+y+1).slice(-2),n(z.n),pct(z.roi),delta(z.delta.mean));
      }).join('')+'</div>'+
      '<p>全體 '+n(x.available)+' 場三向 NLL 差 '+delta(x.all_delta.mean)+'，95% 區間 '+ci(x.all_delta)+'。負值代表改善。</p>'+
      '<p>未達標項目包括 '+Object.keys(issues).filter(q=>!gates.tests[q]).map(q=>issues[q]).join('、')+'。</p>'+
      tip('至少 100 注，每季至少 30 注。主測需兩季均改善，合併 97.5% 區間上界低於零，同時收窄偏高的命中估計，全部場次誤差不升。少於 20 週或無變異不報區間。'));
  }
  function paint(root,state){
    const d=state.data,k=state.line;
    let html;
    try{
      if(d?.id!=='F45'||d.retrospective!==true||d.archived_pregame!==false||d.price_timestamp!==null||
        d.price_source!=='Football-Data non-closing Bet365'||d.threshold!==.05||d.high!==4||
        d.friction!==.03||d.fraction!==.01||d.primary_alpha!==.025||d.market!=='HAD'||
        !Object.keys(labels).every(m=>d.gates[m].candidate===false&&d.lines[m].primary.high.n>0))throw Error();
      const x=d.lines[k].primary;
      html='<details class="card tl-study"><summary>F45 · 為何最高預期 ROI 仍然虧損？ <small>主客和 · 歷史重播</small></summary>'+
        '<div class="tl-body"><p>每場挑估計回報最高的一項，容易挑中高估的選項。賠率愈高，估錯的代價愈大。以 6 倍為例，命中率高估 4 個百分點，預期 ROI 就會高估 24 個百分點。</p>'+
        '<h4>主測 2024/25 至 2025/26 · 原選至少 4 倍</h4>'+
        '<div class="tl-grid">'+head(d,'sport')+head(d,'odds')+'</div>'+
        tip('兩線各自選注，樣本不同。兩線均未達前瞻門檻。採 Football-Data 的 Bet365 非收市價，報價時點未知，未有足智彩賽前成交證據。')+
        '<div class="tl-switch" role="group" aria-label="選擇研究線">'+Object.keys(labels).map(m=>
          '<button type="button" data-tail="'+m+'" aria-pressed="'+(m===k)+'">'+labels[m]+'詳情</button>').join('')+'</div>'+
        compare(x,k)+policies(x,k)+diagnostics(d,k)+'</div></details>';
    }catch{root.hidden=true;root.replaceChildren();state.html='';return;}
    root.hidden=false;
    if(html===state.html)return;
    const open=!!root.firstElementChild?.open;
    const flags=Array.from(root.querySelectorAll('.tl-more'),x=>x.open);
    root.innerHTML=state.html=html;
    root.firstElementChild.open=open;
    root.querySelectorAll('.tl-more').forEach((x,i)=>{x.open=!!flags[i];});
  }
  function mount(root,data){
    if(!root)return;
    let state=cache.get(root);
    if(!state){
      state={line:'sport'};cache.set(root,state);
      root.addEventListener('click',e=>{
        const key=e.target.closest('button[data-tail]')?.dataset.tail;
        if(!Object.hasOwn(labels,key))return;
        state.line=key;paint(root,state);
        root.querySelector('button[aria-pressed="true"]')?.focus({preventScroll:true});
      });
    }
    state.data=data;paint(root,state);
  }
  global.PitchTail=Object.freeze({mount});
})(typeof window==='object'?window:globalThis);

;
(() => {
  'use strict';
  const mounted=new WeakMap();
  const periods=[['primary','主測 · 2024/25、2025/26'],['all','四季 · 2022/23 至 2025/26'],
    ['2025','2025/26'],['2024','2024/25'],['2023','2023/24'],['2022','2022/23']];
  const tests=[
    ['weather','C − B　當期預報與可得性','當期預報齊全的場次，檢查加入氣溫、風速及雨量後，主客和機率有沒有改善。'],
    ['control','C − D　當期與兩週前','兩期都齊全的場次，把當期預報換成同區早 14 天、同一 UTC 鐘點的預報作負對照。兩期天氣可能相關。'],
    ['matched','C − B　兩期齊全','限與負對照完全相同的場次，再比較當期預報與只加入可得性的模型。'],
    ['availability','B − A　預報可得性','全部有同線基礎預測的場次，只加入當期預報是否齊全的標記。'],
    ['missing','B − A　當期缺報','只看當期預報不齊全的場次。缺報不能解讀為沒有降雨。']
  ];
  const choices={period:['賽季',periods],test:['對照',tests]};
  const number=x=>Number.isFinite(x)?x.toLocaleString('en-US'):'—';
  const value=x=>Number.isFinite(x)?x.toFixed(6).replace('-','−'):'—';
  const delta=x=>(x>0?'+':'')+value(x);
  function controls(s) {
    return '<div class="wx-filters">'+Object.entries(choices).map(([key,[title,list]])=>
      '<label>'+title+'<select data-wx="'+key+'">'+list.map(([code,label])=>
        '<option value="'+code+'"'+(code===s[key]?' selected':'')+'>'+label+'</option>').join('')+
      '</select></label>').join('')+'</div>';
  }
  function range(label,n,ci,d,limit) {
    const unit=number(n)+label;
    if (!ci) return '<div class="wx-interval">'+unit+' · 不足 30 組，無區間</div>';
    const x=a=>(140+128*a/limit).toFixed(2);
    return '<div class="wx-interval"><div>'+unit+'<span>'+delta(ci[0])+' 至 '+delta(ci[1])+'</span></div>'+
      '<svg viewBox="0 0 280 18" aria-hidden="true">'+
      '<path d="M4 9 H276 M140 0 V18" stroke="var(--soft)" stroke-width="1" fill="none"/>'+
      '<line x1="'+x(ci[0])+'" y1="9" x2="'+x(ci[1])+'" y2="9" stroke="currentColor" stroke-width="3"/>'+
      '<circle cx="'+x(d)+'" cy="9" r="4.5" fill="currentColor" stroke="var(--card)" stroke-width="1.5"/></svg></div>';
  }
  function card(label,track,s,total,limit) {
    const p=track.periods[s.period],c=p[s.test];
    const [left,right]=tests.find(t=>t[0]===s.test)[1].split('　')[0].split(' − ');
    const direction=c.nll===0?'相同':c.nll<0?'較低':'較高';
    return '<section><h3>'+label+'<span>'+number(c.n)+' 場比較</span></h3>'+
      '<p>有效 '+number(p.availability.n)+' / '+number(total)+' 場 · 當期齊 '+number(p.weather.n)+
      ' · 兩週前齊 '+number(p.lag)+' · 兩期齊 '+number(p.control.n)+'</p>'+
      '<div class="wx-result"><strong>'+delta(c.nll)+'</strong> '+left+' 的 NLL '+direction+'</div>'+
      '<p>'+left+'　'+value(c.left)+'　／　'+right+'　'+value(c.right)+'</p>'+
      range(' 日',c.days,c.day95,c.nll,limit)+range(' 週',c.weeks,c.week95,c.nll,limit)+
      (p.unchanged?'<p>四組在前季校準都選擇零修正，沿用同線基礎預測。</p>':'')+'</section>';
  }
  function render(data,s) {
    if (data?.version!=='F43'||data.market!=='HAD'||data.league!=='E0'||data.hours!==72||
        data.placebo_days!==14||data.weather_source!=='Open-Meteo JMA GSM previous_day3'||
        data.retrospective!==true||data.archived_pregame!==false||data.price_timestamp!==null||
        data.strict_timestamp_rows!==0||!Number.isSafeInteger(data.dashboard_rows)||data.dashboard_rows<=0) return '';
    const tracks=[data.lines?.sport,data.lines?.odds];
    const limits=[];
    for(const line of tracks) {
      if(typeof line?.candidate!=='boolean') return '';
      for(const [period] of periods) {
        const p=line.periods?.[period];
        if(!Number.isSafeInteger(p?.lag)||typeof p.unchanged!=='boolean') return '';
        for(const [k] of tests) {
          const c=p[k];
          if(!c||![c.n,c.days,c.weeks].every(v=>Number.isSafeInteger(v)&&v>0)||
             ![c.left,c.right,c.nll].every(Number.isFinite)||Math.abs(c.left-c.right-c.nll)>1e-9) return '';
          for(const [units,ci] of [[c.days,c.day95],[c.weeks,c.week95]]) {
            if(units<30?ci!==null:!Array.isArray(ci)||ci.length!==2||!ci.every(Number.isFinite)||ci[0]>ci[1]) return '';
            if(period===s.period&&k===s.test)limits.push(c.nll,...(ci||[]));
          }
        }
      }
    }
    const limit=Math.max(1e-9,...limits.map(Math.abs));
    const total=s.period==='primary'?760:s.period==='all'?1520:380;
    const verdict=tracks.every(t=>!t.candidate)?'兩線均未通過前瞻驗證門檻':
      ['無賠率','有賠率'].filter((_,i)=>tracks[i].candidate).join('、')+'可再作前瞻驗證';
    const primary=tracks.map(t=>t.periods.primary.weather);
    const crosses=primary.every(c=>c.nll<0&&[c.day95,c.week95].every(ci=>ci&&ci[0]<0&&ci[1]>0));
    return '<details class="card wx-study"><summary>F43 · 天氣預報有助預測英超主客和嗎？ '+
      '<span class="count">歷史重建 · '+verdict+'</span></summary><div class="wx-body">'+
      (crosses?'<p>主測兩季加入當期天氣後，兩線的平均損失都略低，但按日及按週計的區間都跨過零，未能確認改善。</p>':'')+
      '<p class="wx-time"><b>可核實賽前封存 0 場。</b>欠逐筆初版、公開及實收時間，不能當成賽前封存或投注成績。</p>'+
      controls(s)+'<p>'+tests.find(t=>t[0]===s.test)[2]+' NLL 是平均對數損失，差值為前者減後者，負值代表前者較好。</p>'+
      '<div class="wx-pair" aria-live="polite">'+
      card('無賠率',tracks[0],s,total,limit)+card('有賠率',tracks[1],s,total,limit)+'</div>'+
      '<p>圓點為差值，中線為零。橫線為 95% 區間，在各線內按英國賽日及週一起計的曆週，分別配對重抽 4,000 次。兩線有效場次不同。</p>'+
      '<details class="wx-method"><summary>時間核對、模型與通過條件</summary>'+
      '<p>開賽時間向下取 UTC 整點。取最近區域的 Open-Meteo JMA GSM 預報，名義時間為該整點前 72 小時，須早於英國前一天 18 時。六小時累積雨量可能跨批次。負對照取同區同鐘點早 14 天的預報。</p>'+
      '<p>無賠率只用球賽資料作基礎。有賠率須有至少三家合格海外非收市報價，報價也缺逐筆時間。兩線從 2019/20 起逐季獨立重訓，前季校準，缺值不互補。</p>'+
      '<p>A 只用比賽背景與同線基礎機率，B 加預報可得性，C 再加當期氣溫、風速、每小時及六小時雨量，D 改用兩週前的預報。</p>'+
      '<p>當期齊全的 C − B 和兩期齊全的 C − D 都須在兩個主測季各自改善，主測及四季的日、週區間上限均小於零，逐一刪去一季後仍改善。共 '+
      number(data.dashboard_rows)+' 筆評分，同場可重複入組。</p></details></div></details>';
  }
  function draw(root,s) {
    const html=render(s.data,s);
    if(!html){root.replaceChildren();s.html='';return;}
    if(root.firstElementChild&&html===s.html)return;
    const open=root.firstElementChild?.open||false;
    const method=root.querySelector('.wx-method')?.open||false;
    const focus=root.contains(document.activeElement)?document.activeElement.dataset.wx:null;
    root.innerHTML=s.html=html;
    root.firstElementChild.open=open;
    root.querySelector('.wx-method').open=method;
    if(focus&&Object.hasOwn(choices,focus))root.querySelector('[data-wx="'+focus+'"]').focus({preventScroll:true});
  }
  function mount(root,data) {
    if(!root)return;
    let s=mounted.get(root);
    if(!s){
      s={period:'primary',test:'weather'};
      mounted.set(root,s);
      root.addEventListener('change',e=>{
        const {dataset:{wx},value}=e.target;
        if(Object.hasOwn(choices,wx)&&choices[wx][1].some(([k])=>k===value)){s[wx]=value;draw(root,s);}
      });
    }
    s.data=data;draw(root,s);
  }
  window.PitchWeather={mount};
})();

;
// F44 historical player roles. Independent of live prices, squad news and scorers.
(() => {
  'use strict';
  const states=new WeakMap();
  const views={overview:'五組主比較',coverage:'候選與分鐘',scores:'各階段評分'};
  const tasks={appearance:'上陣',starter:'正選',role:'角色三態'};
  const cohorts={paired:'共同候選',all:'全部可評',added:'新增可評'};
  const arms={f41:'F41 原預測',fixed:'固定先驗',roles:'角色與近況',masked:'加入可核分鐘',f44:'F44 名額校準'};
  const names={'I1-2024':'意甲 24/25','I1-2025':'意甲 25/26','SP1-2024':'西甲 24/25','SP1-2025':'西甲 25/26','E1-2025':'英冠 25/26'};
  const key=c=>c?.league+'-'+c?.season;
  const count=n=>Number.isInteger(n)?n.toLocaleString('en-US'):'—';
  const num=(n,d=5,sign=false)=>Number.isFinite(n)?
    (sign&&n>=.5/10**d?'+':'')+(Math.abs(n)<.5/10**d?0:n).toFixed(d).replace('-','−'):'—';
  const pct=n=>Number.isFinite(n)?num(100*n,2)+'%':'—';
  const ci=a=>a?.length===2&&a.every(Number.isFinite)?a.map(v=>num(v,5)).join(' 至 '):'—';
  const label=x=>'<p>'+x+'</p>';
  const pair=p=>p?'<b>'+num(p.delta_nll,6,true)+'</b><small>'+ci(p.ci)+'</small>':'—';
  const cards=items=>'<dl>'+items.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>';
  const table=(title,heads,rows)=>'<div class="tablewrap" tabindex="0" role="region" aria-label="'+title+'">'+
    '<table><thead><tr>'+heads.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(([h,...cells])=>'<tr><th scope="row">'+h+'</th>'+cells.map((v,i)=>'<td data-rl="'+heads[i+1]+'">'+v+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div>';
  const find=(r,c,t,g)=>r.metrics.find(x=>key(x)===key(c)&&x.task===t&&x.cohort===g);
  const method=label('NLL 越低越好。差值為 F44 減對照，負值表示改善。每場等權，95% 區間按曆週分組，含零代表變化方向未明。');
  function overview(r) {
    const sum=f=>count(r.coverage.reduce((s,x)=>s+f(x),0));
    const diff=(c,t)=>find(r,c,t,'paired').paired.f41;
    const below=t=>r.coverage.filter(c=>diff(c,t)?.ci?.[1]<0).length;
    const through=t=>r.coverage.filter(c=>diff(c,t)?.ci?.[0]<=0&&diff(c,t)?.ci?.[1]>=0).length;
    return cards([['可評場次 · F41 → F44',sum(c=>c.f41.scored)+' → '+sum(c=>c.f44.scored)],
      ['共同球員場次',sum(c=>c.candidates.paired)],['新增可評人次',sum(c=>c.candidates.added)],['流失可評人次',sum(c=>c.candidates.lost)]])+
      label('主比較只用同場、同隊、同球員且兩版均有結果的紀錄。上陣有 '+below('appearance')+
        ' 組差值區間完全低於零，正選有 '+through('starter')+' 組區間包含零。')+
      table('F44 與 F41 共同候選',['測試組','可評場次 F41 → F44','共同比較人次','上陣 NLL 差及 95% 區間','正選 NLL 差及 95% 區間'],
        r.coverage.map(c=>[names[key(c)],count(c.f41.scored)+' → '+count(c.f44.scored),count(c.candidates.paired),
          pair(diff(c,'appearance')),pair(diff(c,'starter'))]))+
      method+label('五組共 '+sum(c=>c.fixtures)+' 場賽程。F44 保留可確認的上陣紀錄，將不可靠的分鐘留空，共 '+sum(c=>c.uncertain)+
        ' 人次。新增樣本只作描述，未核實的結果不作缺陣。英冠只作跨聯賽外推。');
  }
  function coverage(c) {
    const a=c.candidates;
    const sides=(title,fn)=>[title,...[c.f41,c.f44].map(v=>count(fn(v)))];
    const calendar=(title,k)=>[title,...[c.f41,c.f44].map(v=>{
      const q=v.common_calendar;
      const n=k?q.starter:q.participants,x=k?q.named_starters:q.named;
      return count(x)+' / '+count(n)+'<small>'+(n?pct(x/n):'—')+'</small>';
    })];
    return cards([['共同可評人次',count(a.paired)],['新增人次',count(a.added)],['流失人次',count(a.lost)],['分鐘留空人次',count(c.uncertain)]])+
      label('共 '+count(c.fixtures)+' 場賽程。兩版都有完整紀錄的共 '+count(c.common_complete)+' 場，F44 新增 '+count(c.gained)+
        ' 場，另失去 '+count(c.lost)+' 場。仍須有足夠較早日的同隊紀錄，才會產生候選。')+
      table('球員名冊覆蓋',['範圍','F41','F44'],[
        sides('完整場次',v=>v.complete),sides('有候選場次',v=>v.prior),sides('可評場次',v=>v.scored),
        sides('可評隊次',v=>v.labelled_sides),['候選人次',count(a.old),count(a.new)],['可評人次',count(a.old_label),count(a.label)],
        calendar('上陣者覆蓋',false),calendar('正選覆蓋',true)])+
      label('覆蓋率按兩版均有完整紀錄的賽事統計。分子是名冊已列的人次，分母包括名冊漏列的實際出場者。')+
      label('分鐘留空的 '+count(c.uncertain)+' 人次中，'+count(c.unknown)+' 人次涉及換入、換出兩端的時鐘衝突，其餘 '+count(c.uncertain-c.unknown)+
        ' 人次為兩欄分鐘不符。只確認上陣，計平均分鐘時略去。若兩欄一致記零且已上陣，保留零分鐘。');
  }
  function scores(x) {
    if(!x.n) return label('這組沒有新增可評候選，無法計分。');
    const list=Object.keys(arms).filter(k=>x.models[k]);
    const names={starter:'正選',sub:'後備上場',absent:'缺陣'};
    const labels=x.task==='role'?names:{binary:tasks[x.task]};
    const rows=list.map(k=>[arms[k],num(x.models[k].nll,6),pair(x.paired[k])]);
    const cal=[];
    const detailed=['f41','f44'].filter(k=>x.models[k]).map(k=>{
      const m=x.models[k];
      for(const [code,name] of Object.entries(labels)){
        const q=code==='binary'?m.calibration:m.calibration[code];
        cal.push([k.toUpperCase()+' · '+name,pct(q.predicted),pct(q.observed),pct(q.ece)]);
      }
      return k.toUpperCase()+' 的 Brier 為 '+num(m.brier)+'，首選命中率 '+pct(m.top1)+'。';
    });
    return label(count(x.fixtures)+' 場 · '+count(x.teams)+' 隊次 · '+count(x.n)+' 人次。'+
      (x.cohort==='paired'?'只在共同人選上與 F41 比較。':'此組只比較 F44 的各階段。')+
      (x.task==='role'?'角色分正選、後備上場和缺陣。':''))+
      table('各階段 NLL',['階段','NLL','F44 減該段及 95% 區間'],rows)+method+
      table('校準誤差',['版本及結果','估計機率','實際比例','校準誤差'],cal)+
      label('校準誤差按十個機率組別加權。'+detailed.join(''))+
      (x.task==='starter'&&x.cohort==='all'?label('完整候選中，按 F44 估計揀出的 11 人平均命中 '+num(x.models.f44.xi_hits,2)+' 人。'):'');
  }

  function render(root,s) {
    const r=s.data;
    let controls='';
    const select=(field,title,map)=>{
      const v=s[field]=Object.hasOwn(map,s[field])?s[field]:Object.keys(map)[0];
      controls+='<label>'+title+'<select data-r44="'+field+'">'+Object.entries(map).map(([k,t])=>
        '<option value="'+k+'"'+(v===k?' selected':'')+'>'+t+'</option>').join('')+'</select></label>';
      return v;
    };
    const view=select('view','分析',views);
    let content;
    if(view==='overview') content=overview(r);
    else {
      const season=select('season','測試組',names);
      const c=r.coverage.find(y=>key(y)===season);
      content=view==='coverage'?coverage(c):scores(find(r,c,select('task','目標',tasks),select('cohort','範圍',cohorts)));
    }
    const body='<details id="r44-study" class="r44 card"><summary>F44 · 上陣與正選 <span class="count">對照 F41</span></summary>'+
      label('11footy 歷史重建 · 解封後探索。只用過往運動資料，沒有賠率或 ROI，未用於即場預測。')+
      '<div class="filterbar">'+controls+'</div>'+content+
      label('意甲及西甲 2019/20 至 2022/23 擬合，2023/24 校準。'+count(r.rows)+' 行逐場評分包含重複賽事、目標及模型。')+'</details>';
    if(body===s.body&&root.firstElementChild)return;
    const opened=root.firstElementChild?.open,focus=root.contains(document.activeElement)&&document.activeElement.dataset.r44;
    root.innerHTML=body;
    root.firstElementChild.open=!!opened;
    if(focus)root.querySelector('[data-r44="'+focus+'"]')?.focus({preventScroll:true});
    s.body=body;
  }
  function ready(r) {
    if(r?.id!=='F44'||r.version!=='F44-roles-1'||r.primary!=='paired-appearance'||r.prices!==false||
      r.retrospective!==true||r.archived_pregame!==false||r.deployed!==false||!Array.isArray(r.coverage)||r.coverage.length!==5||
      !Array.isArray(r.metrics)||r.metrics.length!==45||!Number.isInteger(r.rows))return false;
    const integers=a=>a.every(n=>Number.isInteger(n)&&n>=0);
    return Object.keys(names).every(id=>{
      const c=r.coverage.find(x=>key(x)===id),p=c?.candidates;
      if(!p||!integers([p.added,p.lost,p.paired,p.new,p.old,c.fixtures,c.unknown,c.uncertain,c.common_complete,c.gained,c.lost])||
        p.added+p.paired!==p.label||p.lost+p.paired!==p.old_label||p.paired===0||c.unknown>c.uncertain)return false;
      for(const v of [c.f41,c.f44]){
        const b=v?.common_calendar;
        if(!b||!integers([v.complete,v.scored,v.prior,v.labelled_sides,b.participants,b.starter,b.named,b.named_starters])||
            b.named_starters>b.starter||b.named>b.participants||v.scored>v.prior||v.scored>v.complete)return false;
      }
      if(c.common_complete+c.gained!==c.f44.complete||c.common_complete+c.lost!==c.f41.complete)return false;
      return Object.keys(cohorts).every(g=>Object.keys(tasks).every(t=>{
        const x=find(r,c,t,g);
        const ref=find(r,c,'appearance',g);
        if(!x||x.line!=null||x.n!==p[g==='all'?'label':g]||!x.models||!x.paired||
          !integers([x.teams,x.fixtures])||x.teams!==ref?.teams||x.fixtures!==ref.fixtures)return false;
        const test=g==='paired';
        if(!x.n)return g==='added'&&!x.teams&&!x.fixtures&&!Object.keys(x.models).length&&!Object.keys(x.paired).length;
        if(!x.fixtures||x.fixtures>x.teams||x.teams>x.n||g==='all'&&x.fixtures!==c.f44.scored)return false;
        return ['fixed','roles','masked','f44',...(test?['f41']:[])].every(k=>{
          const m=x.models[k],pair=x.paired[k];
          if(!Number.isFinite(m?.nll))return false;
          if(k==='f44'||k==='f41'){
            const parts=t==='role'?['starter','sub','absent'].map(i=>m.calibration?.[i]):[m.calibration];
            if(!parts.every(q=>q&&[q.predicted,q.observed,q.ece].every(Number.isFinite)))return false;
          }
          return k==='f44'||Number.isFinite(pair?.delta_nll)&&Math.abs(x.models.f44?.nll-m.nll-pair.delta_nll)<1e-9&&
            (pair.ci===null||Array.isArray(pair.ci)&&pair.ci.length===2&&pair.ci.every(Number.isFinite)&&pair.ci[0]<=pair.ci[1]);
        })&&test===!!x.models.f41;
      }));
    });
  }
  function mount(root,r) {
    if(!root)return;
    if(!states.has(root)){
      const s={};
      states.set(root,s);
      root.addEventListener('change',e=>{
        const k=e.target.dataset.r44;
        if(s.data&&['view','season','task','cohort'].includes(k)){
          s[k]=e.target.value;
          render(root,s);
        }
      });
    }
    const s=states.get(root);
    if(ready(r)){
      s.data=r;
      root.hidden=false;
      render(root,s);
    }else{
      s.data=null;
      root.hidden=true;
      root.replaceChildren();
    }
  }
  window.PitchRoles={mount};
})();

;
// Historical F46 only. Every comparison stays within one season, cohort and line.
;(() => {
  'use strict';
  const states=new WeakMap();
  const groups={'I1-2024':'意甲 2024/25','I1-2025':'意甲 2025/26','SP1-2024':'西甲 2024/25',
    'SP1-2025':'西甲 2025/26','E1-2025':'英冠 2025/26 · 外推'};
  const fields={
    view:['分析',{split:'改善來自哪裏？',scores:'球員評分',pairs:'同隊兩人均入球'}],
    group:['測試組',groups],
    cohort:['候選',{paired:'兩版共同',all:'F46 全部可評',added:'F46 新增可評'}],
    task:['評分',{three_way:'三種結果',appearance:'是否上陣',if_play:'只看已上陣者入球'}]
  };
  const names={sport:'無賠率',odds:'有賠率'};
  const arms={f46:'F46',f41:'F41',swap:'只換出勤',rate:'簡化入球率',masked:'出勤未校準',product:'兩人機率相乘'};
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const n=x=>count(x)?x.toLocaleString('en-US'):'—';
  const value=(x,sign=false)=>Number.isFinite(x)?
    (sign&&x>=5e-7?'+':'')+(Math.abs(x)<5e-7?0:x).toFixed(6).replace('-','−'):'—';
  const diff=v=>value(v,true);
  const ci=p=>p.ci?p.ci.map(diff).join(' 至 '):'區間未能估算';
  const pct=x=>(100*x).toFixed(1)+'%';
  const note=t=>'<p>'+t+'</p>';
  const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-9;
  const valid=p=>Number.isFinite(p?.delta_nll)&&(p.ci===null||Array.isArray(p.ci)&&p.ci.length===2&&
    p.ci.every(Number.isFinite)&&p.ci[0]<=p.delta_nll&&p.delta_nll<=p.ci[1]);
  function read(data,group,line,cohort,task) {
    const same=x=>x?.line===line&&x.league+'-'+x.season===group;
    const rows=data.metrics.filter(x=>same(x)&&x.cohort===cohort&&x.task===task);
    const matched=data.coverage.filter(same);
    const v=rows[0],c=matched[0];
    if(rows.length!==1||matched.length!==1||![c.common,c.scored,c.gained,c.lost,c.teams,c.scored_fixtures,
       v.n,v.fixtures,v.teams].every(count)||c.common+c.gained!==c.scored||v.fixtures>v.teams||
       v.teams>v.n||v.fixtures>c.scored_fixtures||!v.models||!v.paired)return;
    const main=cohort==='paired',joint=cohort==='research_pair';
    const support=joint?c.teams:main?c.common:cohort==='all'?c.scored:c.gained;
    if(task==='if_play'?v.n>support:v.n!==support)return;
    if(!v.n)return !Object.keys(v.models).length&&!Object.keys(v.paired).length?{v,c}:null;
    if(!v.fixtures||joint&&(!count(v.events)||v.events>v.n))return;
    for(const arm of ['f46','masked','rate',...(main?['f41','swap']:joint?['product']:[])]){
      const loss=v.models[arm]?.nll;
      if(!Number.isFinite(loss)||loss<0)return;
      if(arm!=='f46'&&(!valid(v.paired[arm])||!near(v.paired[arm].delta_nll,v.models.f46.nll-loss)))return;
    }
    if(main&&task==='three_way') {
      const a=v.decomposition?.attendance,b=v.decomposition?.scoring;
      if(!valid(a)||!valid(b)||!near(a.delta_nll+b.delta_nll,v.paired.f41.delta_nll)||
         !near(b.delta_nll,v.paired.swap.delta_nll))return;
    }
    return {v,c};
  }
  function highlights(data) {
    const shares=[],strong=[];
    for(const key of Object.keys(groups)) {
      const pair=Object.keys(names).map(line=>read(data,key,line,'paired','three_way')?.v);
      if(!pair.every(x=>x?.n&&x.paired.f41.delta_nll<0&&x.decomposition.attendance.delta_nll<0&&
          x.decomposition.scoring.delta_nll<=0))return '';
      for(const x of pair)shares.push(x.decomposition.attendance.delta_nll/x.paired.f41.delta_nll);
      if(pair.every(x=>x.decomposition.scoring.ci?.[1]<0))strong.push(groups[key]);
    }
    return note('<b>主要改善來自預測誰會上陣。</b>五個測試組分開比較，兩線的三態損失都下降。'+
      '出勤佔各組各線改善的 '+pct(Math.min(...shares))+' 至 '+pct(Math.max(...shares))+'（點估計）。'+
      (strong.length?'入球部分，只有'+strong.join(' 和 ')+' 的兩線區間都低於零。':''));
  }
  function filter(s,k) {
    const [title,options]=fields[k];
    return '<label>'+title+'<select data-fin="'+k+'">'+Object.entries(options).map(([key,text])=>
      '<option value="'+key+'"'+(s[k]===key?' selected':'')+'>'+text+'</option>').join('')+'</select></label>';
  }
  function scale(rows) {
    const values=[0];
    for(const r of rows)if(r?.v.n)for(const p of Object.values(r.v.decomposition))
      values.push(p.delta_nll,...(p.ci||[]));
    const lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;
    return v=>(14+252*(v-lo)/span).toFixed(3);
  }
  function bar(label,p,x) {
    const zero=x(0),spot=x(p.delta_nll);
    return '<div class="fin-bar"><div><b>'+label+'</b><b>'+diff(p.delta_nll)+'</b></div>'+
      '<svg viewBox="0 0 280 20" aria-hidden="true">'+
      '<path d="M4 10 H276 M'+zero+' 0 V20" stroke="var(--soft)" fill="none"/>'+
      (p.ci?'<path d="M'+x(p.ci[0])+' 10 H'+x(p.ci[1])+'" stroke="currentColor" stroke-width="3"/>':'')+
      '<circle cx="'+spot+'" cy="10" r="5" fill="currentColor" stroke="var(--card)" stroke-width="1.5"/></svg>'+
      '<small>'+ci(p)+'</small></div>';
  }
  function breakdown(v,x) {
    const {attendance,scoring}=v.decomposition,full=v.paired.f41;
    const share=full.delta_nll<0&&attendance.delta_nll<=0&&scoring.delta_nll<=0?
      ' · 出勤佔 '+pct(attendance.delta_nll/full.delta_nll):'';
    return '<div class="fin-total">三態 NLL 差'+share+'<strong>'+diff(full.delta_nll)+'</strong><small>'+ci(full)+'</small></div>'+
      bar('出勤',attendance,x)+bar('上陣後入球',scoring,x)+
      note('F41 原值 '+value(v.models.f41.nll)+'，只換出勤後 '+value(v.models.swap.nll)+'，F46 為 '+value(v.models.f46.nll)+'。');
  }
  function scores(v,c) {
    if(!v.n)return note('這組沒有可評人次，未能計分。');
    const joint=v.task==='both_score';
    const keys=joint?['f46','product','rate','masked']:['f46',...(v.cohort==='paired'?['f41','swap']:[]),'rate','masked'];
    return (joint?note('<b>兩人均入球 '+n(v.events)+' 次</b>，共 '+n(v.n)+' 對。'):
      note('F46 可評 '+n(c.scored)+' 人次，其中共同 '+n(c.common)+'、新增 '+n(c.gained)+'。另有 '+n(c.lost)+' 人次只有 F41 可評。'))+
      '<dl>'+keys.map(k=>{
        const p=v.paired[k];
        return '<div><dt>'+arms[k]+'</dt><dd>'+value(v.models[k].nll)+'</dd>'+
          (k==='f46'?'':'<dd>差 '+diff(p.delta_nll)+'<small>'+ci(p)+'</small></dd>')+'</div>';
      }).join('')+'</dl>';
  }
  function body(data,s) {
    const split=s.view==='split',joint=s.view==='pairs';
    const cohort=joint?'research_pair':split?'paired':s.cohort;
    const task=joint?'both_score':split?'three_way':s.task;
    const rows=Object.keys(names).map(k=>read(data,s.group,k,cohort,task));
    const axis=split?scale(rows):null;
    const cards=rows.map((r,i)=>{
      const v=r?.v;
      const units=v?.n?n(v.fixtures)+' 場 · '+n(v.n)+(joint?' 對':' 人次'):'';
      return '<section><h3>'+Object.values(names)[i]+'<span>'+units+'</span></h3>'+
        (!v?note('此線資料未齊。'):split&&v.n?breakdown(v,axis):scores(v,r.c))+'</section>';
    }).join('');
    const splitNote='兩線用同一批候選，逐場、逐隊、逐人對照 F41。先換成 F44 的上陣機率，再改用 F46 的條件入球機率。兩項差值相加就是三態差。';
    const pairsNote='假設球隊入兩球，按簡化入球率模型選出同隊最有機會入球的兩人，再驗證兩人是否都入球。只作聯合機率檢驗，不代表馬會有售組合，也不預測首名入球員。';
    const playerNote=task==='if_play'?'只計實際上陣者，按每場的上陣人次取平均。分母與主分解不同。':
      task==='appearance'?'只評是否上陣。部分對照沿用同一出勤機率，因此差值為零。':'三態分為有入球、上陣無入球、缺席。';
    return '<div class="fin-filters">'+filter(s,'group')+filter(s,'view')+
      (s.view==='scores'?filter(s,'cohort')+filter(s,'task'):'')+'</div>'+
      note((split?splitNote:joint?pairsNote:playerNote)+' NLL 是平均對數損失，F46 減'+
        (split?' F41':'各對照')+'，負值代表改善。')+
      '<div class="fin-cards" aria-live="polite">'+cards+'</div>'+
      (split?note('圓點是差值，橫線是 95% 區間，直線為零。分項經四捨五入。上陣後入球一項只在有出場時產生損失，分母仍是每場全體共同候選。'):
        note('首行為 F46 的 NLL，其餘各列另附差值與 95% 區間。簡化版以位置和歷史入球率分配入球，未校準版則保留原出勤估計。'))+
      (joint?note('直接相乘忽略全隊入球總數限制。事件很少，兩線使用相同的指定球員，不能把兩線事件數相加。'):'');
  }
  function render(root,s) {
    const data=s.data;
    const html='<details class="card fin-study"><summary>F46 · 射手預測改善在哪裏？ <span class="count">歷史重建 · 對照 F41</span></summary>'+
      '<div class="fin-body">'+highlights(data)+
      note('模型區分有入球、上陣無入球、缺席。<b>缺席不等於官方退款。</b>沒有馬會射手報價或結算，不能計算 ROI。')+
      body(data,s)+note('先在場內平均，再每場等權。區間按曆週分組，少於 12 週或無變異時留空。區間含零則方向未明。')+
      note('英冠只作外推。球員層沿用歷史資料，兩線分別加入球隊入球分布。有賠率線使用海外非收市價，缺逐筆時間。測期曾用於其他研究，未作賽前封存或即場部署。')+
      '</div></details>';
    if(root.firstElementChild&&html===s.html)return;
    const open=!!root.firstElementChild?.open;
    const focus=root.contains(document.activeElement)?document.activeElement.dataset.fin:null;
    root.innerHTML=s.html=html;
    root.firstElementChild.open=open;
    if(focus&&Object.hasOwn(fields,focus))root.querySelector('[data-fin="'+focus+'"]')?.focus({preventScroll:true});
  }
  function mount(root,data) {
    if(!root)return;
    let s=states.get(root);
    if(!s) {
      s={view:'split',group:'I1-2024',cohort:'paired',task:'three_way'};
      states.set(root,s);
      root.addEventListener('change',e=>{
        const {dataset:{fin},value}=e.target;
        if(s.data&&Object.hasOwn(fields,fin)&&Object.hasOwn(fields[fin][1],value)){
          s[fin]=value;render(root,s);
        }
      });
    }
    const ready=data?.id==='F46'&&data.version==='F46-1'&&data.primary==='paired-three_way'&&
      data.retrospective===true&&['archived_pregame','deployed','ags_prices','official_pair','first_scorer'].every(k=>data[k]===false)&&
      Array.isArray(data.coverage)&&Array.isArray(data.metrics)&&Object.keys(groups).some(g=>
        Object.keys(names).some(k=>read(data,g,k,'paired','three_way')?.v.n));
    root.hidden=!ready;
    if(!ready){s.data=null;s.html='';root.replaceChildren();return;}
    s.data=data;render(root,s);
  }
  window.PitchFinishers={mount};
})();

;
// F47. Common score paths and retrospective templates, no ticket creation.
;(function(global){
  'use strict';
  const store=new WeakMap();
  const titles={sport:'無賠率',odds:'有賠率'},names={parent:'原路徑',static:'固定交互',deep:'深度模型'};
  const tasks={path:'完整比分路徑',grid:'125 格二元評分'};
  const leagues={E0:'英超',I1:'意甲',SP1:'西甲',D1:'德甲',F1:'法甲'};
  const exact=('0001 0002 0003 0010 0011 0020 0030 0101 0102 0111 0113 0202 0203 0212 0304 '+
    '1010 1011 1020 1030 1031 1113 1122 1131 1213 1214 2020 2021 2030 2131 2141 3040').split(' ');
  const others=['半場 0:0，完場兩隊都有入球','半場主隊至少 2 球，全場主隊至少 4 球',
    '半場客隊有入球，全場主隊贏至少 2 球','半場 0:0，全場主隊贏至少 2 球',
    '半場至少 3 球，全場至少 5 球','半場和，全場主隊贏至少 2 球',
    '半場客隊至少 2 球，全場客隊至少 4 球','半場主隊有入球，全場客隊贏至少 2 球',
    '半場 0:0，全場客隊贏至少 2 球','半場主隊至少 2 球，全場客隊有入球','半場和，全場主隊贏 1 球'];
  const labels=Object.fromEntries([...exact.map(k=>[k,'半場 '+k[0]+':'+k[1]+' → 全場 '+k[2]+':'+k[3]]),
    ...others.map((name,i)=>['other'+(i+1),name])]);
  const num=v=>Number.isSafeInteger(v)?v.toLocaleString('en-US'):'—';
  const fmt=(v,d=5)=>Number.isFinite(v)?v.toFixed(d):'—';
  const diff=(v,d=6)=>Number.isFinite(v)?(v>0?'+':'')+v.toFixed(d):'—';
  const pct=v=>Number.isFinite(v)?fmt(v*100,3)+'%':'—';
  const interval=(x,d)=>Array.isArray(x)&&x.length===2?x.map(v=>diff(v,d)).join(' 至 '):'未滿 30 組';
  const row=(a,b,c,d)=>'<div class="ps-row"><b>'+a+'</b><span>'+b+'</span><span>'+c+'</span><span>'+d+'</span></div>';
  const box=rows=>'<div class="ps-box">'+rows+'</div>';
  const fold=(label,body)=>'<details class="ps-fold"><summary>'+label+'</summary>'+body+'</details>';
  const note=x=>'<p class="ps-note">'+x+'</p>';
  const season=y=>y+'/'+String(+y+1).slice(-2);
  const options=(o,active)=>Object.keys(o).map(k=>'<option value="'+k+'"'+(active===k?' selected':'')+'>'+o[k]+'</option>').join('');
  const select=(name,key,o,value)=>'<label>'+name+'<select data-ps="'+key+'">'+options(o,value)+'</select></label>';
  function card(v,k){
    const m=v.F1.path.all;
    return '<div class="ps-head"><b>'+titles[k]+' · 未過關</b><div>深度模型的完整路徑 NLL 差</div>'+
      '<div class="ps-values"><span>較原路徑<strong>'+diff(m.pairs.parent.nll)+'</strong></span>'+
      '<span>較固定交互<strong>'+diff(m.pairs.static.nll)+'</strong></span></div>'+
      '<small>原路徑對照 · 兩季合計 '+num(m.n)+' 場</small></div>';
  }
  function chart(c,digits){
    const series=['parent','static'].flatMap(k=>['day975','week975'].map(f=>({
      tag:names[k]+(f==='day975'?' · 日':' · 週'),ci:c.pairs[k][f],value:c.pairs[k].nll})));
    const scale=Math.max(1e-12,...series.flatMap(x=>[x.value,...(x.ci||[])]).map(Math.abs));
    const x=v=>fmt(145+125*v/scale,3);
    return '<div class="ps-chart"><div class="ps-axis"><span>改善</span><b>0</b><span>變差</span></div>'+
      series.map(({tag,ci,value})=>'<div class="ps-range"><div><b>'+tag+'</b><span>'+interval(ci,digits)+'</span></div>'+
        (ci?'<svg viewBox="0 0 290 15" aria-hidden="true"><path class="ps-zero" d="M145 0V15"/>'+
          '<path d="M'+x(ci[0])+' 7.5H'+x(ci[1])+'"/><circle cx="'+x(value)+'" cy="7.5" r="3.2"/></svg>':'')+
        '</div>').join('')+'</div>';
  }
  function fixed(v,k){
    const sample=v.F1[k],c=sample.all,grid=k==='grid',d=grid?7:6;
    const flags=v.gate.criteria[k+'_deep-parent'];
    return '<h4>'+tasks[k]+' · 兩季固定測試</h4>'+
      (grid?'<p>把每格當作「發生／未發生」，先在每場平均 125 格。罕見比分通常不發生，二元準確率不能當作波膽命中率。</p>':
        '<p>每場按實際半場與全場比分組合計分，保留 '+num(v.coverage.tails)+' 場大比分等區外結果。</p>')+
      box(row('同場比較','NLL','Brier',grid?'平均預測':'首選命中')+Object.keys(names).map(m=>{
        const y=c.models[m];return row(names[m],fmt(y.nll,d),fmt(y.brier,d),pct(grid?y.forecast:y.top1));
      }).join(''))+
      (grid?note('每格平均實際發生率 '+pct(c.models.deep.observed)+'。全格 Brier 需兩季及合計均不變差。'):'')+
      box(row('NLL 差','2024/25','2025/26','兩季合計')+['parent','static'].map(ref=>
        row('較'+names[ref],...['2024','2025','all'].map(y=>diff(sample[y].pairs[ref].nll,d)))).join(''))+
      '<h4>差異有多穩定？</h4>'+note('每點是深度模型減對照的 NLL，橫線為 97.5% 區間。按 '+
        num(c.pairs.parent.days)+' 日或 '+num(c.pairs.parent.weeks)+' 週整組重抽，各 4,000 次。')+chart(c,d)+
      '<p>過關需逐季優勝、日及週區間上界均低於零。'+(flags.support?'樣本量達標。':'樣本不足。')+'</p>'+
      box(row('對照','兩季均勝','日及週','Brier')+['parent','static'].map(ref=>{
        const f=v.gate.criteria[k+'_deep-'+ref],ok=x=>x?'達標':'未過';
        return row(names[ref],ok(f.both_seasons),ok(f.date&&f.week),grid?ok(f.brier):'不適用');
      }).join(''))+
      note('逐線每季最少 1,000 場、30 週。兩項評分均需勝過兩個對照，125 格另檢查 Brier。');
  }
  function detail(v,k){
    const rowFor=(label,group)=>row(label,num(group.n),diff(group.pairs.parent.nll,k==='path'?6:7),
      diff(group.pairs.static.nll,k==='path'?6:7));
    return fold('按聯賽看固定測試',box(row('聯賽','場數','較原路徑','較固定交互')+
      Object.keys(leagues).map(l=>rowFor(leagues[l],v.F1[k][l])).join(''))+note('指標為'+tasks[k]+'的 NLL 差，分組只作觀察。'))+
      fold('另看逐季滾動代理',note('以 F40 同線主客和與分段入球比例建代理路徑，每年用前一季校準。與固定 F1 樣本有重疊，不可相加或代替主檢驗。')+
        box(row('賽季','場數','較原路徑','較固定交互')+['2021','2022','2023','2024','2025'].map(y=>
          rowFor(season(y),v.proxy[k][y])).join(''))+note('按'+tasks[k]+'的 NLL 差比較。'));
  }
  function templates(v,chosen){
    const t=v.templates[chosen],n=v.coverage.scored;
    return fold('探索 31 個波膽組合與 11 個其他條件',
      '<p>把每個條件套用到同一批歷史賽事，每場權重相等。原模板只用來定義事件，當時是否開售、售價與退款均未核實。</p>'+
      box(row('模板類別','實際','原路徑','深度模型')+['exact31','other11'].map(k=>{
        const m=v.F1[k].all.models;
        return row(k==='exact31'?'31 個波膽':'11 個其他',pct(m.deep.observed),pct(m.parent.forecast),pct(m.deep.forecast));
      }).join(''))+
      note('表中為每個模板平均發生率。以下可單獨選擇條件，不以歷史表現排名。')+
      select('查閱條件','template',labels,chosen)+'<p><b>'+labels[chosen]+'</b> · 實際 '+num(Math.round(t.observed*n))+
      ' / '+num(n)+' 場（'+pct(t.observed)+'）</p>'+
      box(row('同一條件','平均預測','二元 NLL','預測誤差')+Object.keys(names).map(m=>{
        const r=t.models[m];
        return row(names[m],pct(r.forecast),fmt(r.nll,6),diff(100*(r.forecast-t.observed),3));
      }).join(''))+
      note('預測誤差為估計減實際，單位為百分點。深度模型較原路徑 NLL 差，日區間 '+
        interval(t.day975,6)+'，週區間 '+interval(t.week975,6)+'。僅屬探索，不參與模型判定。'));
  }
  function render(root,s){
    const d=s.data;
    let html;
    try{
      if(d?.version!=='F47'||d.primary!=='F1-SG1'||d.fixed!==2024||d.observational!==true||
        d.archived_pregame!==false||d.roi!==null||d.historical_sga_price!==null||d.alpha!==.025||
        d.legal!==125||!Object.keys(titles).every(k=>d.lines[k].gate.candidate===false))throw Error();
      const v=d.lines[s.line];
      html='<details class="card ps-study"><summary>F47 · 半場比分怎樣連到全場？ <small>兩線未過關</small></summary>'+
        '<div class="ps-body"><p>固定 2024/25 與 2025/26 的 F1 測試中，深度模型首季勝過原路徑，次季稍差。兩季合計仍未勝過固定交互模型，維持原模型。</p>'+
        '<div class="ps-grid">'+card(d.lines.sport,'sport')+card(d.lines.odds,'odds')+'</div>'+
        note('NLL 衡量預測誤差，差值為負表示改善。歷史模板沒有同步的馬會同場過關報價，不能推算 ROI。')+
        '<div class="ps-controls">'+select('模型線','line',titles,s.line)+select('評分方法','task',tasks,s.task)+'</div>'+
        fixed(v,s.task)+templates(v,s.template)+detail(v,s.task)+
        fold('資料範圍與方法','<p>按歷史賽前資料重建 '+num(v.coverage.predicted)+' 場預測，'+num(v.coverage.scored)+
        ' 場有兩段賽果。每場只調整 125 個合法比分格，其他格保留原分布。實際有 '+num(v.coverage.inside)+' 場落入這 125 格。</p>'+
        '<p>例如半場 1:0，完場主隊不能回到零球。固定交互模型只用六種比分關係，深度模型再按聯賽、強弱及節奏調整。兩者都把半場及全場各自的比分機率配回原值，只改兩者的關係。</p>'+
        '<p>2018/19 至 2022/23 的歷史代理路徑用於訓練，2023/24 校準，參數凍結後轉至 F1。兩線分開訓練，無賠率線不讀賠率，有賠率線使用海外市場代理。兩線均未以本場半場賽果作預測輸入。這兩季曾用於其他研究，今次只屬歷史重播。</p>')+
        '</div></details>';
    }catch{root.hidden=true;root.replaceChildren();s.html='';return;}
    root.hidden=false;
    if(s.html===html)return;
    const opened=!!root.firstElementChild?.open;
    const sub=Array.from(root.querySelectorAll('.ps-fold'),v=>v.open);
    const focus=root.ownerDocument?.activeElement;
    const key=root.contains?.(focus)&&focus?.dataset?.ps;
    root.innerHTML=s.html=html;
    root.firstElementChild.open=opened;
    root.querySelectorAll('.ps-fold').forEach((e,i)=>{e.open=!!sub[i];});
    if(key)Array.from(root.querySelectorAll('[data-ps]')).find(e=>e.dataset.ps===key)?.focus({preventScroll:true});
  }
  function mount(root,data){
    if(!root)return;
    let s=store.get(root);
    if(!s){
      s={line:'sport',task:'path',template:'1010'};
      store.set(root,s);
      root.addEventListener('change',e=>{
        const k=e.target.dataset.ps,v=e.target.value;
        const choices={line:titles,task:tasks,template:labels};
        if(!Object.hasOwn(choices,k)||!Object.hasOwn(choices[k],v))return;
        s[k]=v;render(root,s);
      });
    }
    s.data=data;render(root,s);
  }
  global.PitchPaths=Object.freeze({mount});
})(typeof window==='object'?window:globalThis);

;
// F49 compares allocations over identical verified singles. No reselection.
;(() => {
  'use strict';
  const states=new WeakMap();
  const windows={first:'首次封存',t60:'賽前 60 分鐘',t15:'賽前 15 分鐘',t5:'賽前 5 分鐘'};
  const periods={prior:'界線前已記錄',new:'界線起首次記錄'};
  const views={results:'回報與集中度',pairs:'兩兩比較',audit:'場次與登帳核對'};
  const lines={sport:'無賠率線',odds:'有賠率線'};
  const methods={ticket:'每注平均',fixture:'每場平均',family:'每場每類平均'};
  const pairs={fixture_ticket:'每場減每注',family_fixture:'每場每類減每場',family_ticket:'每場每類減每注'};
  const exclusions={open:'尚待核實',partial:'部分核實',skipped:'有略過盤口',other:'其他未核實結案',
    no_line:'明示缺少本線',no_bet:'無入選或無登帳票'};
  const count=x=>Number.isSafeInteger(x)&&x>=0;
  const n=x=>count(x)?x.toLocaleString('en-US'):'—';
  const fixed=(x,signed=false)=>Number.isFinite(x)?(signed&&x>=.005?'+':'')+
    (Math.abs(x)<.005?0:x).toFixed(2).replace('-','−'):'—';
  const net=x=>fixed(x,true);
  const pct=x=>net(x*100)+'%';
  const share=x=>fixed(x*100)+'%';
  const points=x=>net(x*100);
  const note=text=>'<p>'+text+'</p>';
  const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
  const close=(x,y)=>Math.abs(x-y)<1e-8+Math.abs(y)*1e-10;
  function valid(g) {
    if(typeof g?.version!=='string'||!/^F(?:[1-9]|1[0-8]|20|22|30|34|(?:4|11|22)-XI|30-EXT)$/.test(g.version)||
       ![windows,periods,lines].every((m,i)=>{const k=[g.horizon,g.period,g.line][i];return typeof k==='string'&&Object.hasOwn(m,k);})||
       !record(g.excluded)||!Object.keys(exclusions).every(k=>count(g.excluded[k]))||
       ![g.registered,g.confirmed,g.posted_bets,g.excluded_bets,g.fixtures,g.bets,g.families,g.repeated,g.weeks].every(count)||
       g.registered!==g.fixtures+Object.keys(exclusions).reduce((s,k)=>s+g.excluded[k],0)||
       g.confirmed!==g.registered-g.excluded.open-g.excluded.other||g.posted_bets!==g.bets+g.excluded_bets||
       ![g.posted_profit,g.excluded_profit].every(Number.isFinite)||
       g.weeks>g.fixtures||g.fixtures>g.families||g.families>g.bets||g.repeated>g.families)return false;
    if(!g.bets)return g.weights===null&&g.pairs===null&&close(g.posted_profit,g.excluded_profit);
    if(!g.weeks||!Object.keys(methods).every(k=>{
      const v=g.weights?.[k];
      return v&&[v.profit,v.roi,v.ev,v.worst_profit,v.max_share,v.max_family_share,v.effective_n].every(Number.isFinite)&&
        close(v.profit,v.roi*g.bets)&&v.max_share>0&&v.max_share<=1+1e-9&&v.max_family_share>0&&v.max_family_share<=v.max_share+1e-9;
    }))return false;
    return close(g.posted_profit,g.excluded_profit+g.weights.ticket.profit)&&Object.keys(pairs).every(k=>{
      const v=g.pairs?.[k],[a,b]=k.split('_');
      return v&&Number.isFinite(v.turnover)&&v.turnover>=0&&v.turnover<=1+1e-9&&Number.isFinite(v.delta)&&
        close(v.delta,g.weights[a].roi-g.weights[b].roi)&&(v.ci===null||g.weeks>=30&&Array.isArray(v.ci)&&
          v.ci.length===2&&v.ci.every(Number.isFinite)&&v.ci[0]<=v.delta&&v.ci[1]>=v.delta);
    });
  }
  function example() {
    const allocations={ticket:[6,6,6,6],fixture:[4,4,4,12],family:[3,3,6,12]};
    return '<details class="fx49-example" open><summary>同樣 24 單位，四注怎樣分？</summary>'+
      note('示例由左至右，甲場兩條入球大細盤（2.5、3.5）和一注主客和，乙場一注主客和。')+
      Object.entries(allocations).map(([k,a])=>'<div class="fx49-strip"><b>'+methods[k]+'</b>'+
        '<span>甲 '+(24-a[3])+' · 乙 '+a[3]+'</span><div>'+
        a.map(v=>'<span class="fx49-u'+v+'">'+v+'</span>').join('')+'</div></div>').join('')+
      note('每注平均時，甲場佔四分之三。每場平均先各分 12，再於場內平分。每場每類平均則讓甲場的入球大細和主客和各分 6，兩條大細盤各得 3。')+'</details>';
  }
  function results(g) {
    const row=(label,key,fmt)=>'<div class="fx49-row"><span>'+label+'</span>'+
      Object.keys(methods).map(k=>'<b>'+(key?fmt(g.weights[k][key]):methods[k])+'</b>').join('')+'</div>';
    return '<div class="fx49-grid">'+row('分法')+row('核算 ROI','roi',pct)+row('淨損益','profit',net)+
      row('預期 ROI','ev',pct)+row('單場最高佔比','max_share',share)+row('場內一類最高','max_family_share',share)+
      row('最低單場損益','worst_profit',net)+row('有效場數','effective_n',x=>fixed(x))+'</div>'+
      note('共 '+n(g.families)+' 個場內玩法組，其中 '+n(g.repeated)+' 組有多注。'+
        (g.fixtures===1?'只有一場，無法分散到其他場次。':''));
  }
  function contrasts(g) {
    return Object.entries(pairs).map(([k,label])=>{
      const p=g.pairs[k];
      return '<div class="fx49-pair"><b>'+label+'</b><strong>'+points(p.delta)+' 個百分點</strong>'+
        '<span>重新分配 '+share(p.turnover)+' 本金</span>'+
        (p.ci?'<span>95% 區間 '+p.ci.map(points).join(' 至 ')+' 個百分點</span>':'')+'</div>';
    }).join('')+note(g.weeks<30?'少於 30 週，暫不列區間。':'變異不足的比較不列區間。');
  }
  function audit(g) {
    const item=(a,b)=>'<div><dt>'+a+'</dt><dd>'+b+'</dd></div>';
    const balance=(label,k,profit)=>item(label,n(k)+' 注'+(k?' · '+net(profit)+' 單位':''));
    return '<dl>'+item('已登記 / 有核實紀錄',n(g.registered)+' / '+n(g.confirmed)+' 場')+
      item('納入比較',n(g.fixtures)+' 場')+
      Object.entries(exclusions).map(([k,v])=>item('排除 · '+v,n(g.excluded[k])+' 場')).join('')+
      balance('原登帳',g.posted_bets,g.posted_profit)+balance('排除',g.excluded_bets,g.excluded_profit)+
      balance('保留',g.bets,g.weights?.ticket.profit)+'</dl>';
  }
  function card(g,view) {
    const title=n(g.fixtures)+' 場 · '+n(g.bets)+' 注 · '+n(g.weeks)+' 週';
    const content=view==='audit'?audit(g):!g.bets?note('這條線尚無完整可比的注項，回報留空。'):
      note('每種分法的總本金均為 '+n(g.bets)+' 單位。')+(view==='pairs'?contrasts(g):results(g));
    return '<section><h3>'+lines[g.line]+'<span>'+title+'</span></h3>'+content+'</section>';
  }
  function body(data,s) {
    if(!data.ready)return note(data.issues?'收據或帳目核對未通過，暫不列回報。':'尚無可核對的普通單盤。');
    let rows=data.groups;
    function control(key,label,options) {
      const list=Object.entries(options).filter(([v])=>key==='view'||rows.some(g=>g[key]===v));
      if(!list.some(([v])=>v===s[key]))s[key]=list[0][0];
      if(key!=='view')rows=rows.filter(g=>g[key]===s[key]);
      return '<label>'+label+'<select data-fx49="'+key+'">'+list.map(([k,v])=>
        '<option value="'+k+'"'+(s[key]===k?' selected':'')+'>'+v+'</option>').join('')+'</select></label>';
    }
    const models=Object.fromEntries([...new Set(rows.map(g=>g.version))].sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).map(v=>[v,v]));
    const filters=control('version','版本',models)+control('horizon','時點',windows)+
      control('period','分期',periods)+control('view','查看',views);
    return note('沿用同一批已核實的模擬單盤，只改注額。三種分法的總本金相同，不改原帳或選項。')+
      example()+'<div class="fx49-filters">'+filters+'</div>'+
      note('香港時間 2027 年 1 月 2 日 03:00 為界，按該場跨普通版本與時點最早留存的報價擷取時間分期。'+
        (s.period==='prior'?'界線前已記錄的場次即使稍後才開賽，仍歸入本期。':'這批場次在界線起才首次記錄，只作觀察。'))+
      '<div class="fx49-cards" aria-live="polite">'+Object.keys(lines).map(k=>card(rows.find(g=>g.line===k),s.view)).join('')+'</div>'+
      note(s.view==='audit'?'F38 可計已派彩部分。這裡整場排除部分核實或有略過盤口的場次。排除損益只列已登帳部分，未核實的注項不當作輸或零回報。':
        s.view==='pairs'?'差值為前一種分法的 ROI 減後一種。重新分配比例是逐注本金佔比差的絕對值總和的一半。按香港開賽週分組估算 95% 配對區間，只供描述。':
        '損益以紙上單位計。「場內一類最高」是單場同一玩法佔全部本金的最大比例。有效場數按各場本金佔比平方和的倒數計算，只反映集中度。')+
      note('不同玩法仍可同時輸贏。兩線、版本、時點和分期分開比較。整場可否核實及總注數要到賽後才知道，結果不能當作事前可執行的策略。');
  }
  function draw(root,s) {
    const html='<details class="card fx49-study"><summary>F49 · 單盤本金怎樣分配？ '+
      '<span class="count">同一批注項 · 事後比較</span></summary><div class="fx49-body">'+body(s.data,s)+'</div></details>';
    if(root.firstElementChild&&s.html===html)return;
    const open=root.firstElementChild?.open||false,show=root.querySelector('.fx49-example')?.open??true;
    const focus=root.contains(document.activeElement)?document.activeElement.dataset.fx49:null;
    root.innerHTML=s.html=html;
    root.firstElementChild.open=open;
    const ex=root.querySelector('.fx49-example');
    if(ex)ex.open=show;
    if(['version','horizon','period','view'].includes(focus))root.querySelector('[data-fx49="'+focus+'"]')?.focus({preventScroll:true});
  }
  function mount(root,data) {
    if(!root)return;
    let s=states.get(root);
    if(!s) {
      s={view:'results',horizon:'first',period:'prior'};
      states.set(root,s);
      root.addEventListener('change',e=>{
        const {dataset:{fx49:k},value}=e.target;
        if(s.data?.ready&&['version','horizon','period','view'].includes(k)){s[k]=value;draw(root,s);}
      });
    }
    const byKey=new Set();
    const ok=data?.schema==='F49'&&data.start==='2027-01-02T03:00:00+08:00'&&count(data.issues)&&
      typeof data.ready==='boolean'&&Array.isArray(data.groups)&&(!data.ready||!data.issues&&data.groups.length&&
        data.groups.every(g=>{
          if(!valid(g))return false;
          byKey.add([g.version,g.horizon,g.period,g.line].join('|'));return true;
        })&&byKey.size===data.groups.length&&data.groups.every(g=>
          byKey.has([g.version,g.horizon,g.period,g.line==='sport'?'odds':'sport'].join('|'))));
    root.hidden=!ok;
    if(!ok){s.data=null;s.html='';root.replaceChildren();return;}
    s.data=data;draw(root,s);
  }
  window.PitchExposure={mount};
})();
