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
// The only link to live data is an event reference. No live book, player
// identity, recommendation or builder action enters this receipt viewer.
;(function(global){
  'use strict';
  const versions={'AGS-F27':'F27','AGS-F35':'F35'};
  const cuts={first:'首次封存',t60:'賽前 60 分鐘',t15:'賽前 15 分鐘',t5:'賽前 5 分鐘'};
  const states={pending:'待核',complete:'已核實',void:'全部退款',partial:'部分核實',review:'有爭議'};
  const grades={win:'入球',loss:'出場無入球',refund:'退款',pending:'待核',review:'爭議',missing:'缺資料'};
  const rules={both:'雙線同選',odds:'有賠率',sport:'無賠率'};
  const filters={all:'全部球員',both:'雙線同選',odds:'有賠率入選',sport:'無賠率入選',neither:'未入選',
    gaps:'缺一線',...grades};
  const lines=['odds','sport'],size=8;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const n=Number.isFinite,eq=(x,y)=>n(x)&&n(y)&&Math.abs(x-y)<1e-7;
  const time=s=>typeof s==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(s)?Date.parse(s):NaN;
  const hk=(s,seconds=false)=>n(time(s))?new Date(time(s)+28800000).toISOString().slice(0,seconds?19:16).replace('T',' '):'—';
  const valid=x=>n(x)&&x>=0&&x<=1;
  const num=(x,sign,d=2)=>n(x)?(sign&&x>0?'+':'')+x.toFixed(d).replace('-','−'):'—';
  const pct=(x,sign=false)=>n(x)?num(x*100,sign,Math.abs(x)<.01?2:1)+'%':'—';
  const norm=x=>x.normalize('NFKD').replace(/[\p{M}\s.-]/gu,'').toLowerCase();
  const identity=m=>m.front_id+'|'+time(m.kickoff);
  const club=(m,s)=>s==='H'?m.home_ch||m.home||'主隊':m.away_ch||m.away||'客隊';
  const game=m=>m.front_id+' · '+club(m,'H')+' 對 '+club(m,'A');
  const label=o=>o.name_ch||o.name_en||'未有球員名稱';
  function accepted(m,v){
    if(!Object.hasOwn(versions,v?.version)||!Object.hasOwn(cuts,v.horizon)||!Object.hasOwn(states,v.status)||
       !Array.isArray(v.offers)||!v.offers.length||v.offers.length!==v.targets||
       !v.offers.every(o=>['H','A'].includes(o?.side)&&(o.name_en||o.name_ch)))return false;
    const [quote,proof,gen,lock,expiry,start]=[v.captured_at,v.evidence_at,v.generated,v.archived_at,v.expires_at,m.kickoff].map(time);
    const cut=v.horizon==='first'?lock:start-Number(v.horizon.slice(1))*60000;
    return Math.max(quote,proof)<=gen&&gen<=lock&&lock<=cut&&cut<Math.min(expiry,start);
  }
  function games(data){
    if(data?.schema!=='AGH1'||data.unit!==1||!Array.isArray(data.events))return [];
    const counts=new Map(),list=[];
    for(const m of data.events){
      if(!/^FB\d{3,6}$/.test(m?.front_id)||!n(time(m.kickoff))||!Array.isArray(m.views))continue;
      const id=identity(m);
      counts.set(id,(counts.get(id)||0)+1);
      const views=m.views.filter(v=>accepted(m,v)&&m.views.filter(t=>t?.version===v.version&&t.horizon===v.horizon).length===1);
      if(views.length)list.push({...m,id,views});
    }
    return list.filter(m=>counts.get(m.id)===1);
  }
  function track(t,price){
    if(!t||![t.p,t.refund,t.loss].every(valid)||!eq(t.p+t.refund+t.loss,1))return;
    const ok=price&&eq(t.ev,t.p*price+t.refund-1);
    return {...t,ev:ok?t.ev:null};
  }
  function row(o,v){
    const price=n(o.price)&&o.price>1?o.price:null;
    const q={odds:track(o.odds,price),sport:track(o.sport,price)};
    const picks=o.selected;
    const selected=Object.keys(rules).every(k=>typeof picks?.[k]==='boolean')&&
      picks.both===(picks.odds&&picks.sport)&&lines.every(k=>!picks[k]||q[k]?.passes===true&&n(q[k].ev))?picks:null;
    let status=Object.hasOwn(grades,o.status)?o.status:'missing';
    if(status!=='review'&&v.status==='pending')status='pending';
    if(['win','loss','refund'].includes(status)){
      const due=status==='win'?price:status==='refund'?1:0;
      if(!price||!eq(due,o.payout)||!eq(due-1,o.profit))status='missing';
    }
    const settled=status==='win'||status==='loss';
    const posted=k=>settled&&selected?.[k]&&eq(o.profits?.[k],o.profit);
    return {o,price,q,selected,status,settled,posted};
  }
  function card(r,m){
    const {o,price,q,status,settled,selected}=r;
    const paid=settled||status==='refund';
    const part=(title,value)=>'<span>'+title+'<b>'+value+'</b></span>';
    const stats=k=>'<div class="agh-line"><strong class="'+k+'">'+rules[k]+
      '<small>'+(!q[k]?'缺線':!selected?'未核':selected[k]?'入選':'未選')+'</small></strong>'+
      (q[k]?part('入球',pct(q[k].p))+part('無入球',pct(q[k].loss))+part('退款',pct(q[k].refund))+
      part('原估 ROI',pct(q[k].ev,true)):'<small>此線沒有可核對的預測</small>')+'</div>';
    return '<article><div class="agh-name"><small>'+esc((o.side==='H'?'主 · ':'客 · ')+club(m,o.side))+'</small>'+
      '<b>'+esc(label(o))+'</b>'+(o.name_ch&&o.name_en?'<small>'+esc(o.name_en)+'</small>':'')+'</div>'+
      '<div class="agh-price">封存價<b>'+num(price)+'</b></div><div class="agh-metrics">'+lines.map(stats).join('')+'</div>'+
      '<div class="agh-paid"><b class="agh-'+status+'">'+grades[status]+'</b>'+
      (paid?'<span>派彩 '+num(o.payout)+' · 淨額 '+num(o.profit,true)+'</span>':'<span>未列派彩或損益</span>')+
      (paid&&n(time(o.observed_at))?'<small>賽果擷取 '+hk(o.observed_at)+'</small>':'')+'</div></article>';
  }
  function totals(list){
    return '<div class="agh-totals">'+Object.keys(rules).map(k=>{
      const picked=list.filter(r=>r.selected?.[k]),done=picked.filter(r=>r.posted(k));
      const sum=done.reduce((s,r)=>s+r.o.profits[k],0);
      return '<div><b class="'+k+'">'+rules[k]+'</b><span>入選 '+picked.length+' · 已結 '+done.length+'</span>'+
        (done.length?'<strong>淨額 '+num(sum,true)+' · ROI '+pct(sum/done.length,true)+'</strong>':'')+'</div>';
    }).join('')+'</div>';
  }
  function mount(root,notice,data,saved={}){
    const events=games(data);
    if(!root||!notice||!events.length)return;
    const find=id=>events.find(m=>m.id===id);
    let m=find(saved.id)||events[0],model=saved.model,cut=saved.cut;
    let side=saved.side||'all',filter=saved.filter||'all',query=String(saved.query||'').slice(0,80);
    let page=Number.isSafeInteger(saved.page)?saved.page:0,v,rows;
    const menu=(id,title)=>'<select data-agh="'+id+'" aria-label="'+title+'"></select>';
    root.hidden=false;
    root.innerHTML='<summary>逐人回顧 · 賽前封存</summary><div class="agh-panel">'+
      '<h3>賽前封存 · 只供歷史核對</h3><div class="agh-tools">'+menu('event','歷史球員場次')+
      menu('model','封存模型')+menu('cut','封存時點')+'</div><div class="agh-proof"></div>'+
      '<div class="agh-tools">'+menu('team','歷史主客隊')+menu('rule','歷史入選及核算篩選')+
      '<input type="search" aria-label="搜尋封存球員" data-agh="search" placeholder="搜尋封存球員中英文名" autocomplete="off" maxlength="80"></div>'+
      '<div class="agh-count" role="status"></div><div class="agh-cards"></div>'+
      '<div class="agh-paging"><button data-agh="prev" type="button" class="outline">上一頁</button><span></span>'+
      '<button data-agh="next" type="button" class="outline">下一頁</button></div>'+
      '<p>無入球指有出場但未入球。按封存原價，每人試算 1 單位。全場合計只計紙上入選且已核實輸贏的項目。退款、待核、爭議均不計入 ROI。各時點、版本及規則有重疊，請勿相加。</p>'+
      '<button type="button" class="text" data-agh="back">返回即時清單 ↑</button></div>';
    root.open=!!saved.open;
    const el=k=>root.querySelector('[data-agh="'+k+'"]');
    const set=(id,opts,pref)=>{
      el(id).innerHTML=Object.entries(opts).map(([k,x])=>'<option value="'+k+'">'+esc(x)+'</option>').join('');
      if(Object.hasOwn(opts,pref))el(id).value=pref;
      return el(id).value;
    };
    set('event',events.map(e=>game(e)+' · '+hk(e.kickoff).slice(5)),events.indexOf(m));
    side=set('team',{all:'主客兩隊',H:'主隊',A:'客隊'},side);
    filter=set('rule',filters,filter);
    el('search').value=query;
    const reset=()=>{side=el('team').value='all';filter=el('rule').value='all';query=el('search').value='';page=0;};
    function draw(){
      const key=norm(query);
      const list=rows.filter(x=>{
        if(side!=='all'&&x.o.side!==side||key&&!norm([x.o.name_en,x.o.name_ch].join(' ')).includes(key))return false;
        if(filter==='gaps')return !x.q.odds||!x.q.sport;
        if(filter==='neither')return x.selected&&!x.selected.odds&&!x.selected.sport;
        return filter==='all'||x.status===filter||x.selected?.[filter]===true;
      });
      const pages=Math.ceil(list.length/size);
      page=Math.min(Math.max(0,pages-1),Math.max(0,page));
      root.querySelector('.agh-count').textContent='封存 '+versions[model]+' · '+cuts[cut]+' · '+list.length+' / '+rows.length+' 人';
      root.querySelector('.agh-cards').innerHTML=list.slice(size*page,size*(page+1)).map(r=>card(r,m)).join('')||
        '<p>這份封存沒有符合篩選的球員。</p>';
      root.querySelector('.agh-paging').hidden=pages<2;
      root.querySelector('.agh-paging span').textContent=(page+1)+' / '+pages;
      el('prev').disabled=!page;
      el('next').disabled=page+1>=pages;
    }
    function choose(){
      const opts=(map,test)=>Object.fromEntries(Object.entries(map).filter(([k])=>m.views.some(t=>test(t,k))));
      model=set('model',opts(versions,(t,k)=>t.version===k),model);
      cut=set('cut',opts(cuts,(t,k)=>t.version===model&&t.horizon===k),cut);
      v=m.views.find(x=>x.version===model&&x.horizon===cut);
      rows=v.offers.map(o=>row(o,v));
      const counts=Object.keys(grades).map(k=>[k,rows.filter(r=>r.status===k).length])
        .filter(([,n])=>n).map(([k,n])=>grades[k]+' '+n).join(' · ');
      const pane=root.querySelector('.agh-proof');
      const open=pane.querySelector('details')?.open??saved.proof;
      pane.innerHTML='<b>'+esc(game(m))+'</b> · '+states[v.status]+
        '<p>香港時間 '+hk(m.kickoff)+' 開賽<br><strong>封存 '+hk(v.archived_at,true)+'</strong><br>原試算有效至 '+hk(v.expires_at,true)+'</p>'+
        '<details'+(open?' open':'')+'><summary>核對封存時間</summary>馬會報價擷取 '+hk(v.captured_at,true)+
        '<br>球員資料核實 '+hk(v.evidence_at,true)+'<br>預測完成 '+hk(v.generated,true)+'<br>賽果查核 '+hk(v.checked_at,true)+'</details>'+
        '<p>'+counts+' · 每人 1 單位</p>'+totals(rows)+
        (rows.some(r=>r.status==='review')?'<p class="agh-review">爭議項目待覆核，暫不列派彩或損益。</p>':'');
      draw();
    }
    el('event').onchange=()=>{m=events[+el('event').value];reset();choose();};
    el('model').onchange=()=>{model=el('model').value;page=0;choose();};
    el('cut').onchange=()=>{cut=el('cut').value;page=0;choose();};
    el('rule').onchange=el('team').onchange=el('search').oninput=()=>{
      side=el('team').value;filter=el('rule').value;query=el('search').value;page=0;draw();
    };
    for(const k of ['prev','next'])el(k).onclick=()=>{
      page+=k==='prev'?-1:1;draw();el('rule').scrollIntoView({block:'center'});
    };
    el('back').onclick=()=>{root.open=false;notice.scrollIntoView({block:'center'});};
    choose();
    function context(id,available){
      const match=id&&find(identity(id));
      const shown=match||(!id?events[0]:null);
      const stamps=shown?Object.keys(versions).map(k=>{
        const list=shown.views.filter(t=>t.version===k);
        const entry=list.find(t=>t.horizon==='first')||list[0];
        return entry?versions[k]+' '+cuts[entry.horizon]+' '+entry.targets+' 人':'';
      }).filter(Boolean).join(' · '):'';
      notice.hidden=false;
      notice.innerHTML='<div><b>'+(shown?esc(game(shown)):'逐人歷史封存')+'</b>'+
        (shown&&!available&&time(shown.kickoff)>Date.now()?' · 即時預測暫缺':'')+'<br>'+(shown?stamps:
          (id?'本場沒有匹配的封存。':'')+'可查閱 '+events.length+' 場歷史紀錄。')+
        '</div><button class="outline" type="button">'+(match?'查看較早封存':'查看封存紀錄 · '+events.length+' 場')+' ↓</button>';
      notice.querySelector('button').onclick=()=>{
        if(shown){
          m=shown;el('event').value=String(events.indexOf(m));
          model='AGS-'+(id?.model||'F27');cut='first';reset();choose();
        }
        root.open=true;
        root.scrollIntoView({block:'start'});
      };
    }
    return {context,save:()=>({id:m.id,model,cut,filter,side,page,query,open:root.open,
      proof:root.querySelector('.agh-proof details').open})};
  }
  global.PitchAGSHistory={mount,games,row};
})(typeof window==='undefined'?globalThis:window);

;
// Aggregate-only panels. No event identifiers, prices for today's matches,
// inferred stakes, or shared state between studies.
;(function(root) {
  'use strict';
  const labels={sport:'無賠率',odds:'有賠率'};
  const count=x=>Number.isSafeInteger(x)&&x>=0?x.toLocaleString('en-US'):'—';
  const number=(x,d=5)=>Number.isFinite(x)?x.toFixed(d):'—';
  const delta=(x,d=5)=>Number.isFinite(x)?(x>0?'+':'')+number(x,d):'—';
  const percent=(x,s=false)=>Number.isFinite(x)?(s?delta:number)(100*x,2)+'%':'—';
  const prob=x=>Number.isFinite(x)?x<.0001?'&lt;0.0001':number(x,4):'—';
  const band=x=>Array.isArray(x)&&x.length===2&&x.every(Number.isFinite)?x.map(v=>delta(v)).join(' 至 '):'資料不足';
  const pick=(mapping,key)=>Object.hasOwn(mapping,key)?mapping[key]:'—';
  const options=(state,label,key,choices,available)=>{
    const ok=Object.keys(choices).filter(k=>!available||available.has(k));
    if(!ok.length)throw Error('Missing study labels');
    if(!ok.includes(state[key]))state[key]=ok[0];
    return '<label>'+label+'<select data-pf="'+key+'"'+(ok.length===1?' disabled':'')+'>'+
      ok.map(k=>'<option value="'+k+'"'+(k===state[key]?' selected':'')+'>'+choices[k]+'</option>').join('')+'</select></label>';
  };
  const control=html=>'<div class="pf-controls">'+html+'</div>';
  const note=html=>'<p class="pf-note">'+html+'</p>';
  const kpis=rows=>'<div class="pf-kpi">'+rows.map(([key,val])=>'<div>'+key+'<strong>'+val+'</strong></div>').join('')+'</div>';
  const table=rows=>'<div class="pf-data" role="table">'+rows.map(([a,b,c],i)=>
    '<div class="pf-line" role="row"><b role="'+(i?'rowheader':'columnheader')+'">'+a+'</b>'+
    [b,c].map(x=>'<span role="'+(i?'cell':'columnheader')+'">'+x+'</span>').join('')+'</div>').join('')+'</div>';
  const bandChart=rows=>{
    const extent=Math.max(.00001,...rows.flatMap(r=>[r.v,...(r.ci||[])]).filter(Number.isFinite).map(Math.abs));
    const x=v=>number(160+143*v/extent,2);
    return '<div class="pf-bands">'+rows.map(({title,subtitle,v,ci})=>{
      const shown=Array.isArray(ci)&&ci.length===2&&ci.every(Number.isFinite);
      return '<div class="pf-band"><div><b>'+title+'</b><small>'+subtitle+'</small></div>'+
        '<svg aria-hidden="true" viewBox="0 0 320 26" preserveAspectRatio="none">'+
        '<path d="M8 13H312 M160 1V25" stroke="currentColor" opacity=".35"/>'+
        (shown?'<path d="M'+x(ci[0])+' 7v12m0-6H'+x(ci[1])+'m0-6v12" fill="none" stroke="currentColor" stroke-width="2"/>':'')+
        (Number.isFinite(v)?'<rect x="'+x(v)+'" y="8" width="6" height="10" rx="2" transform="translate(-3 0)" fill="currentColor"/>':'')+
        '</svg><div><strong>'+delta(v)+'</strong><small>'+band(ci)+'</small></div></div>';
    }).join('')+'</div>';
  };
  const body=(name,caption,content)=>'<details class="card pf-study"><summary>'+name+'　<small>'+caption+
    '</small></summary><div class="pf-body">'+content+'</div></details>';

  const groups={all:'13 種同場組合 · 兩季',2024:'13 種同場組合 · 2024/25',2025:'13 種同場組合 · 2025/26',
    single:'單人入球 · 兩季',same_team:'同隊兩人入球 · 兩季',both_teams:'兩隊各一人入球 · 兩季',
    supplement:'個人進攻資料齊備 · 兩季',updated:'重估出場機率 · 2025/26'};
  const gates={sample:'每季至少 300 場',both_years:'兩季分別改善',nll:'三態日週區間均改善',
    appearance_nll:'出場日週區間均改善',conditional:'均有上場後的分數無惡化',brier:'三態 Brier 無惡化'};
  const roles={f27:'F27',slots:'只限名額',fixed_count:'固定換入數',f48:'F48',f36:'F36',f48_35:'F48 ＋ F35',rolling:'逐季校準'};
  const rules={nll:'三態',appearance_nll:'有否上陣',active_nll:'全員上陣後'};
  function playerLine(line,data,group){
    const selected=Object.hasOwn(data.sg1,group)?data.sg1[group]:data[group];
    const comparison=group==='supplement'?'f48_35-f36':group==='updated'?'rolling-f48':'f48-f27';
    const [l,r]=comparison.split('-'),left=selected.models[l],right=selected.models[r];
    const p=selected.paired[comparison];
    const score=(k,fmt=number,d=5)=>[fmt(left[k],d),fmt(right[k],d)];
    const rate=k=>[percent(left[k]),percent(right[k])];
    return '<section class="pf-'+line+'"><h3>'+labels[line]+' · '+count(selected.n)+' 場</h3>'+
      '<p>'+count(selected.offers)+' 個測試選項，當中 '+count(selected.active)+' 個有全員正分鐘紀錄。'+
      '條件評分可用 '+count(selected.supported_active)+' 個。</p>'+
      table([['較低較好',roles[l],roles[r]],['三態 NLL',...score('nll')],['出場 NLL',...score('appearance_nll')],
        ['上陣後 NLL',...score('active_nll')],['三態 Brier',...score('brier')]])+
      table([['機率對照',roles[l],roles[r]],['估計缺席',...rate('no_positive_minutes')],['未見正分鐘',...rate('unseen')],
        ['上陣後估算',...rate('active_estimate')],['上陣後命中',...rate('active_hit')]])+
      '<h4>'+roles[l]+' 減 '+roles[r]+' · NLL 差</h4>'+
      bandChart(Object.keys(rules).map(k=>({title:rules[k],subtitle:count(p[k].n)+' 場',v:p[k].delta,ci:p[k].week975})))+
      (p.nll.week975?note('橫線是按賽週重抽的 97.5% 區間。中央直線為零，左側代表分數改善。按日重抽的三態區間為 '+
        band(p.nll.day975)+'。'):note('這一組只有點估計。每場先平均組合分數，再平均所有場次。'))+
      (left===selected.models.f48&&selected.models.slots?'<h4>名額限制與校準</h4>'+table([
        ['三態 NLL','先限制名額','固定換入數'],['對照模型',number(selected.models.slots.nll),number(selected.models.fixed_count.nll)]]) : '')+
      (group==='updated'?note('逐季校準相對 F27 的三態 NLL 差為 '+delta(selected.paired['rolling-f27'].nll.delta)+'。'):'')+'</section>';
  }
  function minutes(data,s){
    if(data?.version!=='F48'||data.archived_pregame!==false||data.official_settlement!==false||
       data.roi!==null||data.historical_sga_price!==null||data.primary!=='f48-f27')return '';
    const list=Object.keys(labels);
    const decisions=list.map(k=>{
      const decision=data.lines[k].decision;
      const fail=Object.keys(gates).filter(g=>decision.checks[g]!==true).map(g=>gates[g]);
      if(decision.candidate!==!fail.length)throw Error('Inconsistent evidence');
      const main=data.lines[k].sg1.all;
      const absence=[main.models.f27.no_positive_minutes,main.models.f48.no_positive_minutes,main.models.f48.unseen];
      return '<section class="pf-'+k+'"><b>'+labels[k]+' · '+(fail.length?'未通過':'可作前瞻觀察')+'</b>'+
        kpis([['三態 NLL 差',delta(main.paired['f48-f27'].nll.delta)],['通過條件',String(6-fail.length)+' / 6']])+
        '<p>至少一人缺席的估計由 '+percent(absence[0])+' 變為 '+percent(absence[1])+
        '。實際未見上陣分鐘的比例為 '+percent(absence[2])+'。</p>'+
        note(fail.length?'未通過的條件包括'+fail.join('、')+'。':'只通過歷史檢驗，未改動即場選擇。')+'</section>';
    });
    // Use an explicit default. Integer-like object keys otherwise sort first.
    if(!Object.hasOwn(groups,s.cohort))s.cohort='all';
    const choose=control(options(s,'選擇測試範圍','cohort',groups));
    return body('球員出場與同場過關','F48 · 英超 '+count(data.fixtures)+' 場',
      '<p>限制每隊 11 人正選及最多 5 人換入後，球員是否上陣的估算會否更準？保留 F27 的入球分配，分開檢驗出場及全員上陣後的命中率。</p>'+
      '<h3>兩季主檢驗 · F48 對 F27</h3><div class="pf-cols">'+decisions.join('')+'</div>'+
      note('主檢驗固定為 2024/25 及 2025/26 的 13 種組合。下方篩選只會改動明細。')+choose+
      '<div class="pf-cols">'+list.map(k=>playerLine(k,data.lines[k],s.cohort)).join('')+'</div>'+
      note('三態指全中、落空或至少一名指定球員未見上陣分鐘。FPL 的正分鐘只作出勤代理，可能漏計補時上陣。'+
        '這是賽前條件的歷史重建，沒有當時馬會球員組合價或逐人退款證據，不能計算實際 ROI。'));
  }
  const models={F19:'F19 無賠率','F21-sport':'F21 無賠率','F28-sport':'F28 無賠率','F21-odds':'F21 有賠率',
    'F28-odds':'F28 有賠率',global:'訓練期頻率',Bet365:'Bet365 去水'};
  const contrasts={'21-19':'F21 對 F19','28-21':'F28 對 F21','28-19':'F28 對 F19',
    '28cold-19':'F28 冷啟動對 F19','21-base':'F21 對整體頻率','28-base':'F28 對整體頻率',
    '28cold-base':'F28 冷啟動對整體頻率',FD21:'海外報價 · F21',FD28:'海外報價 · F28',FD28cold:'海外報價 · F28 冷啟動'};
  const windows={both:'2024/25 及 2025/26',2024:'2024/25',2025:'2025/26',2026:'探索 · 2026/27 至 11 月',dec:'探索 · 2026 年 12 月'};
  const strata={all:'全部相配場次',three:'三版均有預測',few:'任一隊少於 8 場',regular:'兩隊各有 8 場或以上',
    unseen:'未見球隊',new:'新增覆蓋',cup_cup:'可辨認盃賽',cup_no:'可辨認非盃賽',cup_unknown:'盃賽身分不明',
    tier_same:'盃賽 · 有同級證據',tier_cross:'盃賽 · 有跨級證據',tier_unknown:'盃賽 · 級別不明'};
  const markets={HAD:'主客和','HIL:2.5':'入球大細 2.5',FHA:'半場主客和','FHL:1.5':'半場入球大細 1.5',
    'CHL:10.5':'角球大細 10.5','FCH:4.5':'半場角球大細 4.5','SG:H+O2.5':'主勝兼入球大 2.5',SCORE:'比分分組',HDC:'讓球'};
  const mains=['21-19','28-21','28-19'];
  function mainStudy(data){
    const rows=mains.map(id=>data.comparisons.find(x=>x.contrast===id&&x.market==='HAD'&&x.stratum==='all'&&x.window==='both'));
    if(rows.some(r=>!r||!Number.isFinite(r.holm)))throw Error('No main comparisons');
    return '<section><h3>其他賽事 · 兩季主客和</h3>'+
      bandChart(rows.map(r=>({title:contrasts[r.contrast],subtitle:count(r.n)+' 場 · 校正 p '+prob(r.holm),v:r.delta,ci:r.simultaneous})))+
      note('數值是前者減後者的 NLL，越低越好。中央直線為零，左側代表前者較準。'+
        '按賽週計算，橫線是三組同時比較的 Bonferroni 區間，p 值使用 Holm 校正。三組均為無賠率線。')+'</section>';
  }
  function priceDetail(r){
    const {left,right}=r.price;
    const metric=(k,f)=>[f(left[k]),f(right[k])];
    const pct=x=>percent(x,true);
    return '<section><h4>海外價紙上結果</h4>'+
      table([['同一批場次',models[r.left],models[r.right]],['入選注數',...metric('bets',count)],
        ['平均賠率',...metric('price',x=>number(x,2))],['預計 ROI',...metric('edge',pct)],
        ['模擬 ROI',...metric('roi',pct)],['淨損益',...metric('profit',x=>delta(x,2))],
        ['每場損益',...metric('per_event',x=>delta(x,4))]])+
      note('每場每種玩法最多選一項，預計淨回報至少 +5% 才試算一單位。沒入選的場次計零損益，沒有入選注時 ROI 留空。')+
      '<p>同一選項 '+count(r.price.same_pick)+' 場。每場損益差 '+delta(r.price.delta_per_event)+' 單位，按週 95% 區間 '+
      band(r.price.delta_week.ci)+'。</p></section>';
  }
  function detail(r){
    if(!r.n)return '<p>這一組沒有可比場次，保留空值。</p>';
    const [a,b]=[pick(models,r.left),pick(models,r.right)],p=r.heterogeneity;
    return '<div class="pf-cols"><section><h4>'+count(r.n)+' 場 · 配對準確度</h4>'+
      table([['模型',a,b],['NLL',number(r.nll[0]),number(r.nll[1])],['Brier',number(r.brier[0]),number(r.brier[1])],
        ['首選命中',percent(r.top1[0]),percent(r.top1[1])]])+
      kpis([['NLL 差',delta(r.delta)],['首選差（百分點）',delta(r.delta_top1*100,2)]])+
      '<p>按日 95% 區間　'+band(r.daily.ci)+'<br>按週 95% 區間　'+band(r.weekly.ci)+'</p>'+
      note('共 '+count(r.daily.groups)+' 日、'+count(r.weekly.groups)+' 週。'+(r.adequate?'日週區間未校正其他測試。':'場次、週數或差異變化不足，僅供描述。'))+
      '</section>'+
      (r.price?priceDetail(r):'<section><h4>如何理解差異</h4>'+
        (p?'<p>'+count(p.codes)+' 個賽事代碼中有 '+count(p.improved)+' 個的前者 NLL 較低。各代碼等權平均差為 '+delta(p.code_mean)+'。</p>'+
          (p.leave_one_out?'<p>每次略去一個代碼後，整體差異介乎 '+band(p.leave_one_out)+'。</p>':''):'')+
        (r.normal_sensitivity?'<p>以差異接近零為先驗，收縮後的 NLL 差為 '+delta(r.normal_sensitivity.mean)+'，標準差 '+number(r.normal_sensitivity.sd)+'。</p>':'')+
        '<p>這一組使用球隊往績，沒有同步的馬會賠率，無法計算當時的投注回報。</p>'+
        note('冷啟動代表至少一方往績較少。跨級別須有開賽前兩隊當季聯賽紀錄支持，不能以賽季最終排名判定。')+'</section>')+
      '</div>';
  }
  function cross(data,s){
    if(data?.version!=='F50'||data.mode!=='paired_reconstruction'||data.hkjc_prices!==false||
       data.pregame_archive!==false||data.odds_timestamp!==null||data.price_threshold!==.05||!Array.isArray(data.comparisons))return '';
    let rows=data.comparisons,buttons='';
    for(const [key,name,choices] of [['contrast','比較組',contrasts],['market','玩法',markets],['right','對照模型',models],
        ['window','賽季',windows],['stratum','樣本',strata]]){
      const opt=new Set(rows.map(x=>x[key]));
      const picker=options(s,name,key,choices,opt);
      if(opt.size>1)buttons+=picker;
      rows=rows.filter(x=>x[key]===s[key]);
    }
    if(rows.length!==1)throw Error('Ambiguous study group');
    const r=rows[0];
    return body('主客和與其他聯賽','F50 · 三版配對及海外回報',
      '<p>用同一場比賽比較球隊往績、跨聯賽攻守和深度比分模型。主檢驗採 2024/25 及 2025/26，其他賽季和細分組只作探索。</p>'+
      mainStudy(data)+'<h3>逐組比較</h3>'+control(buttons)+
      '<p><strong>'+models[r.left]+' 對 '+models[r.right]+'</strong>　'+markets[r.market]+' · '+windows[r.window]+' · '+strata[r.stratum]+'</p>'+
      detail(r)+note((r.contrast.startsWith('FD')?'海外報價取自 Football-Data 的 Bet365 非收市價。取價時間未知，未證實可於賽前一小時成交。每注損益不代表馬會回報。':
        '運動比較不以報價篩選。主勝兼大只測事件機率，比分以每隊 0 至 4 及 5 球以上分組，均未對應馬會組合原價。')+
        ' 2025 年 1 月缺 '+count(data.gap)+' 場。已重用過往測試賽季，沒有回寫為賽前封存。'));
  }
  const outcomes={HAD:'主客和',HFT:'半全場九類',score:'全場比分',draw:'和局',
    home0:'主隊零球',away0:'客隊零球',home4:'主隊四球以上',away4:'客隊四球以上',home_over:'主勝兼大 2.5'};
  const variants={parent:'F21 原版',shape:'調整零球及多球',joint:'再調整和局',anchor:'貼近市場',market:'三向去水'};
  const seasons={both:'2024/25 及 2025/26',2024:'2024/25',2025:'2025/26',2026:'探索 · 2026/27 至 12 月'};
  function shape(data,s={}){
    if(data?.id!=='F51'||data.version!=='F51-paths-1'||data.retrospective!==true||
       data.archived_pregame!==false||data.hkjc_prices!==false||data.price_timestamp!==null||
       data.alpha!==.0125||data.odds_threshold!==.05||data.lines?.sport?.scope!=='other'||
       data.lines?.odds?.scope!=='FD')return '';
    const main=Object.keys(labels).flatMap(k=>['HAD','HFT'].map(t=>{
      const l=data.lines[k], row=l.metrics[t].both,p=row.pairs['joint-parent'];
      return {title:labels[k]+' · '+outcomes[t],v:p.nll,ci:p.ci,passed:l.gate.criteria[t].passed,
        subtitle:count(row.n)+' 場 · '+(l.gate.criteria[t].passed?'通過':'未通過')};
    }));
    const line=options(s,'樣本','line',{sport:'無賠率 · 其他賽事',odds:'有賠率 · 海外配對'});
    const target=options(s,'比較項目','outcome',outcomes);
    const l=data.lines[s.line],metric=l.metrics[s.outcome];
    if(!s.window)s.window='both';
    const filter=control(line+target+options(s,'測試期','window',seasons,new Set(Object.keys(metric))));
    const r=metric[s.window],p=r.pairs['joint-parent'];
    const rows=Object.keys(variants).filter(k=>r.models[k]).map(k=>[variants[k],r.models[k]]);
    const stake=rows.some(([,x])=>x.paper);
    const probTable=rows.some(([,x])=>Number.isFinite(x.forecast));
    const passed=main.filter(r=>r.passed).map(r=>r.title);
    const decision=Object.keys(labels).some(k=>data.lines[k].gate.candidate)?
      '達標的模型仍需前瞻驗證。':'兩條線都未同時達到兩個目標，保留現有預測。';
    return body('F51 · 零球、多球與和局','半全場與主客和 · 歷史重建',
      '<p>兩季合計，'+(passed.length?passed.join('、')+'通過檢驗。':'沒有項目通過檢驗。')+decision+'</p>'+
      bandChart(main)+note('F51 相對 F21 的 NLL 差，零線左方較好。橫線為四項比較校正後的 98.75% 週聚類區間。兩線賽事不同，請在同一線內比較。')+
      '<h3>逐步比較調整效果</h3>'+filter+
      kpis([['樣本',count(r.n)+' 場 · '+count(r.weeks)+' 週'],['NLL 差',delta(p.nll)],['Brier 差',delta(p.brier)]])+
      note('先調整兩隊零球與四球以上的機率，保持平均入球。再調整和局機率，保持各隊入球分布。半全場沿用同一比分路徑。')+
      table([['模型','NLL ↓','Brier ↓'],...rows.map(([name,x])=>[name,number(x.nll),number(x.brier)])])+
      note('兩項調整合計相對原版的 NLL 差，'+percent(1-p.alpha)+' 區間為 '+band(p.ci)+'。')+
      (probTable?table([['事件機率','預測','實際'],...rows.map(([name,x])=>[name,percent(x.forecast),percent(x.observed)])]):'')+
      (stake?'<h4>主客和按海外原價試算</h4>'+
        table([['每場最多一注','預計 ROI','回測 ROI'],...rows.map(([name,x])=>
          [name+' · '+count(x.paper.bets)+' 注',percent(x.paper.ev,true),percent(x.paper.roi,true)])])+
        note('各模型分別挑選預計淨回報最高且達 +5% 的一項，所選場次有別。貼近市場採 '+percent(l.state.weight)+
          ' 去水比重，注數少，不能用回報判定勝過市場。Football-Data 的 Bet365 非收市價缺同步時間，沒有足智彩實盤 ROI。'):
        note('此項只比較機率，不推算投注回報。'))+
      note('2023/24 重用校準資料。2025 年 1 月缺 '+count(data.gap)+' 場。運動資料按開賽前 60 分鐘重建，測試季已看過，沒有賽前封存。'));
  }
  const store=new WeakMap();
  function render(el,s){
    let html='';
    try{html=s.format(s.data,s.choice);}catch{html='';}
    el.hidden=!html;
    if(s.html===html)return;
    const opened=!!el.firstElementChild?.open,focus=el.ownerDocument?.activeElement;
    const key=el.contains?.(focus)&&focus?.dataset?.pf;
    el.innerHTML=s.html=html;
    if(el.firstElementChild)el.firstElementChild.open=opened;
    if(key)Array.from(el.querySelectorAll('[data-pf]')).find(e=>e.dataset.pf===key)?.focus({preventScroll:true});
  }
  function mount(el,data,format){
    if(!el)return;
    let s=store.get(el);
    if(!s){
      s={choice:{cohort:'all',window:'both',contrast:'21-19',market:'HAD',stratum:'all'},format};
      store.set(el,s);
      el.addEventListener('change',e=>{
        const field=e.target?.dataset?.pf, v=e.target?.value;
        if(!['cohort','contrast','market','window','stratum','right','outcome','line'].includes(field))return;
        s.choice[field]=v;
        if(field==='contrast')s.choice.right=undefined;
        render(el,s);
      });
    }
    s.data=data;render(el,s);
  }
  root.PitchReplayStudy=Object.freeze({minutes:(el,data)=>mount(el,data,minutes),cross:(el,data)=>mount(el,data,cross),
    shape:(el,data)=>mount(el,data,shape)});
  if(typeof module==='object'&&module.exports)module.exports={minutes,cross,shape};
})(typeof window==='object'?window:globalThis);

;
// PSG1 records one complete HKJC preset as one paper unit. PP1 owns all
// storage and locks. Never export a token, or pass a preset to the builder.
;(function(root){
  'use strict';
  const day=86400000,stake=10,ttl=900000,lines=['odds','sport'],names={odds:'有賠率',sport:'無賠率'};
  const statuses={pending:'待核',review:'待覆核',settled:'已核算',void:'退款'};
  const fields=['front_id','home','away','home_ch','away_ch'];
  const players={F26:'player',F27:'player_deep',F36:'player_joint'};
  const token=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{22}$/.test(x);
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const text=x=>typeof x==='string'&&x.length<=500&&!!x.trim()&&!/[\x00-\x1f]/.test(x);
  const when=s=>typeof s==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(s)?Date.parse(s):NaN;
  const n=Number.isFinite;
  const stock=x=>n(x)&&x>1&&Number.isSafeInteger(Math.round(x*1e6))&&+x.toFixed(6)===x;
  const chance=x=>n(x)&&x>=0&&x<=1;
  const near=(a,b)=>n(a)&&n(b)&&Math.abs(a-b)<1e-7;
  const unique=(xs,test)=>{const matched=xs.filter(test);return matched.length===1?matched[0]:null;};
  const demand=(condition,why='invalid')=>{if(!condition)throw Error(why);};
  const kinds=(base,named)=>named&&base==='F1'?['F26-F1','F27-F1','F36-F1']:
    named?[]:base==='F19'?['SG1-F19']:base==='F7'?['SG1-F7','F33-F7','F34-F7']:base==='F1'?['SG1-F1','F33-F1']:[];
  const roi=(x,price)=>(x.refund===null?+x.p.toFixed(9):x.p)*price+(x.refund||0)-1;
  const identity=(event,l)=>fields.every(k=>event[k]===l[k])&&when(event.kickoff)===when(l.kickoff);
  const open=(x,event=false)=>x&&
    ['quoted','single','singleBet','singleAllowed','single_allowed','selling','available','isSingleBetAllowed',
     'isInteractiveServiceAvailable','onSale','active'].every(k=>!Object.hasOwn(x,k)||x[k]===true)&&
    ['suspended','withdrawn','inplay','inPlay','expired','closed','stopped'].every(k=>!Object.hasOwn(x,k)||x[k]===false)&&
    !x.runningResult&&!x.runningResultExtra&&(!x.actual||typeof x.actual==='object'&&!Array.isArray(x.actual)&&!Object.keys(x.actual).length)&&
    (!Object.hasOwn(x,'status')||(event?['PREEVENT','賽前試算']:['PREEVENT','AVAILABLE','SELLINGSTARTED']).includes(x.status));
  const at=(m,o,now)=>{
    const sg=m.same_game;
    const [start,cap,stop,rec,end,upd,until]=[m.kickoff,m.captured_at,m.expires_at,sg.captured_at,
      sg.expires_at,o.updated_at,o.expires_at].map(when);
    return cap<=rec&&upd<=rec&&rec<=now&&now<end&&end<=until&&until<=Math.min(start,stop,cap+ttl);
  };
  // Convert only estimates already accepted by the same-game viewer. Requiring
  // the joint law avoids interpreting a product of marginal prices as a quote.
  function collect(m,o,now,chosen){
    const sg=m.same_game;
    const named=o.reason==='player';
    const base=m.scope==='other'||m.group==='other'?'F19':m.group==='extended'?'F7':'F1';
    demand(sg?.schema==='SG1'&&sg.source==='HKJC'&&sg.version===base&&token(o.paper_token)&&
      /^SGA[1-9]\d{0,3}$/.test(o.key)&&m.quoted===true&&open(m,true)&&open(sg)&&open(o)&&
      at(m,o,now)&&stock(o.price)&&text(o.name_ch)&&
      [...fields,'kickoff'].every(k=>!Object.hasOwn(sg,k)||sg[k]===m[k]),'staleSG');
    const parts=o.name_ch.split(' & ');
    demand([2,3].includes(parts.length)&&parts.every(text)&&
      (named?o.legs===null&&base==='F1'&&['英超','E0'].includes(m.league):
      !o.reason&&Array.isArray(o.legs)&&o.legs.length===parts.length&&
      o.legs.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(text))&&
      new Set(o.legs.map(([k])=>k)).size===parts.length),'staleSG');
    const score=root.PitchSameGame.score(m,o,now,chosen?.split('-')[0]);
    demand(score,'staleSG');
    const models={};
    function add(key,src,proof){
      const stats={};
      for(const line of lines){
        const t=src?.[line];
        if(!t||!chance(t.p)||!n(t.ev))continue;
        if(named){
          if(!chance(t.refund)||!chance(t.loss)||!near(t.refund+t.p+t.loss,1))continue;
        }else{
          const original=(key.startsWith('F34')?o.half:o)?.[line];
          const a=original?.marginals;
          if(!Array.isArray(a)||a.length!==parts.length||!a.every(chance)||
            !near(original.independent,a.reduce((s,x)=>s*x,1))||
            t.p>Math.min(...a)+1e-7||t.p<a.reduce((s,x)=>s+x,1-a.length)-1e-7)continue;
        }
        const q={p:t.p,refund:named?t.refund:null,roi:t.ev};
        if(near(q.roi,roi(q,o.price)))stats[line]=q;
      }
      if(stats.odds||stats.sport)models[key]=proof?{...stats,captured_at:proof.captured_at,expires_at:proof.expires_at}:stats;
    }
    if(named){
      for(const [k,field] of Object.entries(players)){
        const input=o[field];
        if(score.players[k]&&[1,2].includes(input?.count)&&input.count<=parts.length&&open(input))
          add(k+'-F1',score.players[k].stats,input);
      }
    }else{
      add('SG1-'+base,score.stats);
      if(score.joint)add('F33-'+base,score.joint);
      if(score.half)add('F34-F7',score.half);
    }
    demand(Object.hasOwn(models,chosen),'staleSG');
    return {...Object.fromEntries(fields.map(k=>[k,m[k]])),event:o.paper_token,market:'SGA',key:o.key,name:o.name_ch,
      kickoff:m.kickoff,price:o.price,count:parts.length,version:chosen,base,named,cross:o.cross===true,
      updated_at:o.updated_at,captured_at:sg.captured_at,expires_at:sg.expires_at,models};
  }
  const preset=s=>s?.formula==='PSG1';
  const fingerprint=s=>'PSG1:'+s.legs[0].event;
  function validate(s,now=Date.now()){
    demand(s?.version==='PP1'&&preset(s)&&s.stake===stake&&Number.isSafeInteger(s.now)&&s.now<=now&&
      Array.isArray(s.legs)&&s.legs.length===1);
    const l=s.legs[0];
    demand(l?.market==='SGA'&&token(l.event)&&/^FB\d{3,6}$/.test(l.front_id)&&
      fields.every(k=>text(l[k]))&&l.home!==l.away&&l.home_ch!==l.away_ch&&stock(l.price)&&
      /^SGA[1-9]\d{0,3}$/.test(l.key)&&text(l.name)&&[2,3].includes(l.count)&&
      l.name.split(' & ').length===l.count&&typeof l.named==='boolean'&&typeof l.cross==='boolean'&&
      when(l.updated_at)<=when(l.captured_at)&&when(l.captured_at)<=s.now&&s.now<when(l.expires_at)&&
      when(l.expires_at)<=Math.min(when(l.kickoff),when(l.captured_at)+ttl)&&l.models&&Object.hasOwn(l.models,l.version));
    for(const [model,d] of Object.entries(l.models)){
      demand(kinds(l.base,l.named).includes(model)&&(d.sport||d.odds)&&
        (model!=='SG1-F19'||!d.odds)&&(!model.startsWith('F33')||l.cross));
      if(l.named)demand(when(l.captured_at)<=when(d.captured_at)&&when(d.captured_at)<=s.now&&
        s.now<when(d.expires_at)&&when(d.expires_at)<=when(l.expires_at));
      for(const k of lines)if(d[k]!=null){
        const q=d[k];
        demand(chance(q.p)&&(l.named?chance(q.refund)&&q.p+q.refund<=1+1e-7:q.refund===null)&&near(roi(q,l.price),q.roi));
        if(model.startsWith('F33'))demand(l.models['SG1-'+l.base]?.[k]);
        if(model==='F34-F7')demand(!l.models['SG1-F7']?.[k]);
        if(model==='F36-F1')demand(near(l.models['F27-F1']?.[k]?.refund,q.refund));
      }
    }
    const primary=l.models[l.version];
    return {stake,bets:1,sga:true,odds:primary.odds||null,sport:primary.sport||null};
  }
  // The button retains an immutable description, not an object from the feed.
  function request(row,model,now=Date.now()){
    const {m,o}=row;
    const l=collect(m,o,now,model);
    const shown=model.startsWith('F33-')?row.joint:model==='F34-F7'?row.half:row.stats;
    if(l.named)demand(model===row.version+'-F1'&&row.active,'staleSG');
    for(const k of lines){
      const t=l.models[model][k],d=shown?.[k];
      demand(!d&&!t||d&&t&&t.p===d.p&&d.ev===t.roi&&(t.refund??null)===(d.refund??null),'staleSG');
    }
    validate({version:'PP1',formula:'PSG1',stake,now,legs:[l]},now);
    return Object.freeze({id:m.id,token:l.event,model,stamp:JSON.stringify(l)});
  }
  function capture(r,raw,now=Date.now()){
    demand(token(r?.token)&&Array.isArray(raw?.matches),'receipt');
    const m=unique(raw.matches,e=>e.id===r.id);
    const o=unique(m?.same_game?.offers||[],t=>t.paper_token===r.token);
    demand(o&&unique(m.same_game.offers,t=>t.key===o.key)&&
      unique(raw.matches,e=>e.front_id===m.front_id&&when(e.kickoff)===when(m.kickoff))&&
      !raw.matches.some(e=>e.paper?.token===r.token||e.ags?.offers?.some(a=>a.token===r.token)||
        e!==m&&e.same_game?.offers?.some(x=>x.paper_token===r.token)),'staleSG');
    const l=collect(m,o,now,r.model);
    if(Object.hasOwn(raw,'generated')){
      const end=when(raw.generated);
      demand(when(l.captured_at)<=end&&end<=now&&Object.values(l.models).every(v=>!l.named||when(v.captured_at)<=end),'staleSG');
    }
    demand(JSON.stringify(l)===r.stamp,'staleSG');
    const slip={version:'PP1',formula:'PSG1',stake,now,legs:[l]};
    validate(slip,now);
    return slip;
  }
  function grade(s,raw,now=Date.now()){
    const view=validate(s,now),l=s.legs[0],start=when(l.kickoff);
    const data=raw?.forward?.paper_sga;
    const claims=data?.schema==='PSG1'&&Array.isArray(data.events)?
      data.events.filter(m=>m?.outcomes&&Object.hasOwn(m.outcomes,l.event)):[];
    const g={view,statuses:['pending'],status:'pending',payout:null,profit:null,roi:null};
    if(!claims.length)return g;
    const e=claims[0],state=e.outcomes[l.event],at=when(e.verified_at);
    if(claims.length!==1||!identity(e,l)||!(start<at&&at<=now&&now<start+14*day)||
      !['win','loss','refund'].includes(state))return {...g,statuses:['review'],status:'review'};
    if(state==='refund')return {...g,statuses:[state],status:'void',payout:stake,profit:0};
    const payout=state==='win'?+(stake*l.price).toFixed(6):0,profit=+(payout-stake).toFixed(6);
    return {...g,statuses:[state],status:'settled',payout,profit,roi:profit/stake};
  }
  const hk=x=>new Date(x+28800000).toISOString().slice(0,19).replace('T',' ');
  const price=x=>x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6});
  const money=x=>n(x)?(x<0?'−':'')+'HK$'+price(Math.abs(x)):'—';
  const pct=(x,s=false)=>n(x)?(s&&x>0?'+':'')+(100*x).toFixed(2).replace('-','−')+'%':'—';
  const action=(key,label)=>'<button type="button" data-pp="'+key+'">'+label+'</button>';
  function render(s,g,index,opened,removing){
    const l=s.legs[0],state=g.status;
    const graded={win:'全中',loss:'落空',refund:'整票退款',review:'結果待覆核',pending:'等候正式賽果'};
    const one=(v,k)=>{
      const x=l.models[v][k];
      return '<div class="psg-line"><b class="'+k+'">'+names[k]+'</b>'+(x?
        '<span>全中 '+pct(x.p)+'</span>'+(x.refund===null?'':'<span>退款 '+pct(x.refund)+'</span>')+
        '<span>原估 ROI '+pct(x.roi,true)+'</span>':'<span>此線暫缺</span>')+'</div>';
    };
    const all=[l.version,...Object.keys(l.models).filter(x=>x!==l.version)];
    return '<details class="pp-slip psg-slip" data-slip="'+index+'"'+(opened?' open':'')+'>'+
      '<summary><span><b>同場過關 · HK$10</b><small>'+esc(l.front_id)+' · '+esc(l.key)+' · '+l.version+
      '</small></span><span class="pp-state">'+statuses[state]+(state==='settled'?' · '+pct(g.roi,true):'')+'</span></summary>'+
      '<div class="pp-body"><b>'+esc(l.home_ch+' 對 '+l.away_ch)+'</b><p>'+esc(l.name)+'　× '+price(l.price)+'</p>'+
      '<small>'+hk(s.now)+' 記錄 · '+hk(when(l.captured_at))+' 取價 · '+hk(when(l.kickoff))+' 開賽</small>'+
      '<div class="pp-result"><b>'+graded[g.statuses[0]]+'</b><span>模擬派彩 '+money(g.payout)+' · 淨額 '+money(g.profit)+'</span></div>'+
      all.map((v,i)=>'<div class="psg-chart"><b>'+v+(i?' · 同價對照':' · 當時查看')+'</b>'+
        lines.map(k=>one(v,k)).join('')+'</div>').join('')+
      '<small>自選紙上票，觀察模型只供比較。每個預設組合只計一注，按記錄的馬會組合價試算。退款、待核及待覆核不計 ROI。</small>'+
      '<div class="pp-actions"><small>'+hk(when(l.kickoff)+14*day)+' 到期</small>'+
      (removing?action('cancel','取消')+action('delete-'+index,'確定刪除'):action('remove-'+index,'移除這張票'))+'</div></div></details>';
  }
  function summary(grades){
    const done=grades.filter(g=>g.status==='settled');
    const profit=done.reduce((a,g)=>a+g.profit,0);
    const extra=['pending','review','void'].map(k=>[k,grades.filter(g=>g.status===k).length])
      .filter(([,n])=>n).map(([k,n])=>statuses[k]+' '+n).join(' · ');
    return '<div class="psg-total"><b>同場模擬 · '+grades.length+' 張</b>'+(extra?'<span>'+extra+'</span>':'')+
      '<span>已核算 '+done.length+' · 已核算本金 '+(done.length?money(done.length*stake):'—')+'</span><span>淨額 '+(done.length?money(profit):'—')+
      ' · ROI '+pct(done.length?profit/(done.length*stake):null,true)+'</span></div>';
  }
  function selector(controls){
    if(!controls?.save)return;
    const refs=new Map();
    let next=0;
    function button(row,kind='main'){
      const v=row.m.same_game.version;
      const model=kind==='joint'?'F33-'+v:kind==='half'?'F34-F7':
        row.named?row.version+'-F1':'SG1-'+v;
      let ref;
      try{ref=request(row,model);}catch{return '';}
      const id=String(++next);
      refs.set(id,ref);
      return '<div class="psg-add"><button type="button" data-psg="'+id+'" aria-label="記錄 '+model+
        ' 同場模擬票 HK$10 · '+esc(row.o.name_ch)+'">'+model+' · 記模擬票 $10</button></div>';
    }
    async function click(button){
      if(!button.isConnected||button.disabled)return;
      const ref=refs.get(button.dataset.psg);
      if(!ref)return;
      const wrap=button.parentElement;
      button.disabled=true;
      let notice;
      try{notice=await controls.save(ref);}catch{}
      if(!wrap.isConnected||refs.get(button.dataset.psg)!==ref)return;
      button.disabled=false;
      wrap.querySelector('.psg-reply')?.remove();
      const reply=document.createElement('span');
      reply.className='psg-reply';reply.setAttribute('role','status');
      reply.textContent=notice?.message||'未能記錄，請核對最新組合。';
      if(controls.show&&(notice?.ok||notice?.duplicate)){
        const open=document.createElement('button');
        open.type='button';open.className='text';open.textContent='查看模擬票 ↗';
        open.onclick=controls.show;reply.append(open);
      }
      wrap.append(reply);
    }
    return {button,click,clear:()=>refs.clear()};
  }
  root.PitchPaperSGA=Object.freeze({selector,preset,fingerprint,request,capture,validate,grade,render,summary});
})(typeof window==='undefined'?globalThis:window);
