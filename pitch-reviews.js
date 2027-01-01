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
// SGB1 is an archival display. It reads no current fixtures or ticket state.
;(function(global){
  'use strict';
  const saved=new WeakMap();
  const windows={first:'首次',t60:'T−60',t15:'T−15',t5:'T−5'};
  const versions=['SG1-F1','SG1-F7','SG1-F19','F26-F1','F27-F1','F36-F1','F33-F1','F33-F7','F34-F7'];
  const lines={odds:'有賠率',sport:'無賠率'};
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number=Number.isFinite, text=s=>typeof s==='string'&&s.trim();
  const when=t=>typeof t==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(t)?Date.parse(t):NaN;
  const hk=(t,full=false)=>number(when(t))?new Date(when(t)+28800000).toISOString().slice(full?0:5,full?16:19).replace('T',' '):'未提供';
  const signed=x=>(x>0?'+':'')+x.toFixed(2).replace('-','−');
  const pct=(p,sign=false)=>number(p)?(sign?signed(p*100):(p*100).toFixed(2))+'%':'—';
  const delta=(x,y,scale=100)=>number(x)&&number(y)?signed((x-y)*scale):'—';
  const price=q=>number(q)?q.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6,useGrouping:false}):'缺價';
  const tag=o=>JSON.stringify([o.key,o.name_ch,o.name_en]);
  const eventKey=e=>JSON.stringify([e.front_id,when(e.kickoff),e.home,e.away,e.home_ch,e.away_ch]);
  const title=e=>[e.front_id,hk(e.kickoff,true),e.home_ch||e.home,'對',e.away_ch||e.away].join(' ');
  const opts=(rows,key)=>rows.map(([k,t])=>'<option value="'+esc(k)+'"'+(k===key?' selected':'')+'>'+esc(t)+'</option>').join('');
  const field=(name,label,rows,key)=>'<label>'+label+'<select data-sgb="'+name+'">'+opts(rows,key)+'</select></label>';

  // A threshold crossing and an archived selection are different facts.
  function line(t,price){
    const ratio=p=>number(p)&&p>=0&&p<=1;
    if(!ratio(t?.p)||!ratio(t.loss)||!(t.refund===null||ratio(t.refund))||
        Math.abs(t.p+t.loss+(t.refund||0)-1)>1e-7)return null;
    const ok=number(price)&&number(t.ev)&&Math.abs(t.ev-(price*t.p+(t.refund||0)-1))<1.01e-8+5.01e-10*price;
    return {p:t.p,refund:t.refund,loss:t.loss,ev:ok?t.ev:null,
      passes:ok&&typeof t.passes==='boolean'&&t.passes===(t.ev>=.05)?t.passes:null};
  }

  function quote(o,v){
    const q=number(o.price)&&o.price>1?o.price:null;
    const odds=v.version==='SG1-F19'?null:line(o.odds,q),sport=line(o.sport,q);
    const active=v.version==='SG1-F1'||v.version==='SG1-F7';
    const chosen=active&&['both','sport','odds'].every(k=>typeof o.selected?.[k]==='boolean')?o.selected:null;
    return {o,q,v,odds,sport,chosen,active};
  }

  function book(e,version){
    const terms=new Map(),cuts={};
    for(const at of Object.keys(windows)){
      const views=e.views.filter(v=>v?.version===version&&v.horizon===at);
      if(views.length!==1)continue;
      const v=views[0],c=when(v.captured_at),g=when(v.generated),a=when(v.archived_at),end=when(v.expires_at);
      if(!(c<=g&&g<=a&&a<end&&end<=when(e.kickoff))||!Array.isArray(v.offers))continue;
      const set=new Map(),duplicates=new Set();
      for(const o of v.offers){
        if(!/^SGA[1-9]\d*$/.test(o?.key)||!text(o.name_en)||!text(o.name_ch))continue;
        if(set.has(o.key))duplicates.add(o.key);
        set.set(o.key,o);
      }
      cuts[at]=new Map();
      for(const [key,o] of set){
        if(duplicates.has(key)||o.updated_at!=null&&!(when(o.updated_at)<=c))continue;
        const id=tag(o);
        if(!terms.has(id))terms.set(id,{id,key,ch:o.name_ch,en:o.name_en});
        cuts[at].set(key,quote(o,v));
      }
    }
    const list=[...terms.values()].sort((a,b)=>Number(a.key.slice(3))-Number(b.key.slice(3)));
    for(const item of list){
      const group=list.filter(o=>o.key===item.key);
      item.label=item.key+(group.length>1?' 〔條件 '+(group.indexOf(item)+1)+'/'+group.length+'〕':'');
      item.changed=group.length>1;
    }
    return {list,cuts};
  }

  function model(row,prev,k){
    const t=row[k],p=prev?.[k];
    const begin='<div class="sgb-model" data-sgb-line="'+k+'"><b>'+lines[k]+'</b>';
    if(!t)return begin+'<span class="sgb-none">'+(row.v.version==='SG1-F19'&&k==='odds'?'未設此線':'缺線')+'</span></div>';
    const pass=t.passes===true?'達標':t.passes===false?'未達標':'未核';
    const pick=!row.active?'觀察':!row.chosen?'選注未知':row.chosen[k]?'已入選':'未入選';
    return begin+'<span>'+pct(t.p)+'<small>'+delta(t.p,p?.p)+'</small></span>'+
      '<span>'+pct(t.ev,true)+'<small>'+delta(t.ev,p?.ev)+'</small></span>'+
      '<span>'+pass+'<small>'+pick+'</small></span>'+
      (t.refund!==null?'<small class="sgb-part">落空 '+pct(t.loss)+' · 退款 '+pct(t.refund)+'</small>':'')+'</div>';
  }

  function card(at,r,prev,kickoff){
    const {o,v,q,active,chosen}=r;
    const provisional=at!=='first'&&Date.now()<when(kickoff)-Number(at.slice(1))*60000;
    const expired=Date.now()>=when(v.expires_at);
    const same=prev&&when(prev.v.archived_at)===when(v.archived_at);
    const origin=prev?(same?'同批 · ':'')+'較'+windows[prev.v.horizon]:'首筆';
    const badge=!active?'只供觀察':!chosen?'有封存估值，沒有選注紀錄':chosen.both?'雙線同選':'雙線規則未選';
    return '<article data-sgb-at="'+at+'"><div class="sgb-top"><b>'+windows[at]+(provisional?' · 暫列':'')+'</b>'+
      '<span>'+origin+(prev?' '+delta(q,prev.q,1):'')+'</span><strong class="sgb-price">'+price(q)+'</strong></div>'+
      '<div class="sgb-model sgb-head"><span>模型</span><span>全中率</span><span>預計 ROI</span><span>當時</span></div>'+
      Object.keys(lines).map(k=>model(r,prev,k)).join('')+
      '<div class="sgb-policy"><b>'+badge+'</b><span>'+(expired?'已過期 · ':'')+'不可投注</span></div>'+
      '<dl class="sgb-times">'+[['馬會更新',o.updated_at],['收到',v.captured_at],['生成',v.generated],['封存',v.archived_at],['當時期限',v.expires_at]]
        .map(([label,t])=>'<div><dt>'+label+'</dt><dd>'+hk(t)+'</dd></div>').join('')+'</dl></article>';
  }

  function track(item,cuts){
    let previous=null;
    return Object.entries(windows).map(([at,label])=>{
      const r=cuts[at]?.get(item.key);
      if(!r||tag(r.o)!==item.id){
        const reason=r?'同編號的條件不同':!cuts[at]?'未有此時點封存':'未見此組合';
        return {at,label,reason};
      }
      const prev=previous;
      previous=r;
      return {at,label,r,prev};
    });
  }

  function mount(root,data){
    if(!root)return;
    const state=saved.get(root)||{};
    saved.set(root,state);
    const games=data?.schema==='SGB1'&&Array.isArray(data.events)?data.events.filter(e=>
      /^FB\d+$/.test(e?.front_id)&&number(when(e.kickoff))&&Array.isArray(e.views)&&
      e.views.some(v=>versions.includes(v?.version)&&Array.isArray(v.offers)&&v.offers.length)):[];
    function render(){
      const active=root.ownerDocument?.activeElement;
      const focus=root.contains?.(active)?active?.dataset?.sgb:null;
      const box=root.querySelector?.('.sgb-box');
      if(box)state.open=box.open;
      root.hidden=!games.length;
      if(root.hidden){root.innerHTML='';root.onchange=null;return;}
      let e,books;
      do{
        e=games.find(g=>eventKey(g)===state.event)||games[0];
        books=versions.filter(v=>e.views.some(row=>row?.version===v)).map(k=>[k,book(e,k)]).filter(([,b])=>b.list.length);
        if(!books.length)games.splice(games.indexOf(e),1);
      }while(!books.length&&games.length);
      const selected=books.find(([v])=>v===state.version)||books[0];
      if(!selected){root.hidden=true;root.innerHTML='';root.onchange=null;return;}
      const [version,{list,cuts}]=selected;
      const item=list.find(o=>o.id===state.offer)||list[0],rows=track(item,cuts);
      const present=rows.filter(r=>r.r);
      if(!present.some(r=>r.at===state.cut))state.cut='all';
      Object.assign(state,{event:eventKey(e),offer:item.id,version});
      const shown=rows.filter(r=>r.r&&(state.cut==='all'||state.cut===r.at));
      const missing=rows.filter(r=>r.reason).map(r=>r.label+' '+r.reason);
      const named=present.some(({r})=>Object.keys(lines).some(k=>number(r[k]?.refund)));
      root.innerHTML='<details class="sgb-box"'+(state.open?' open':'')+'><summary>同場賽前走勢 <small>'+games.length+' 場 · 只供核對</small></summary>'+
        '<p>歷史封存，不可投注。香港時間。暫列的時點會在截點前採用最新合資格封存。T−5 為開賽前五分鐘的窗口，不代表收市價。</p>'+
        '<div class="sgb-controls">'+field('event','賽事',games.map((g,i)=>[i,title(g)]),games.indexOf(e))+
        field('version','版本',books.map(([v])=>[v,v]),version)+
        field('offer','馬會預設組合',list.map((o,i)=>[i,o.label+' · '+o.ch]),list.indexOf(item))+
        field('cut','封存時點',[['all','全部時點'],...present.map(({at,label})=>[at,label])],state.cut)+'</div>'+
        '<div class="sgb-event">'+esc(title(e))+' · '+version+'</div>'+
        '<h4>'+esc(item.label)+' · '+esc(item.ch)+'</h4><p lang="en">'+esc(item.en)+'</p>'+
        (item.changed?'<p class="sgb-warning">同編號曾有不同條件，按中英文全文分開核對。</p>':'')+
        '<p>封存價旁為價差，機率和預計 ROI 下方為百分點變化，均與上一筆同條件封存比較。達標指當時預計 ROI ≥ 5%，入選另按當時封存規則。</p>'+
        '<p>'+(named?'球員組合分全中、落空及退款，預計 ROI 已計退款。':'全中率及預計 ROI 按沒有退款的情況計算。')+
        (version==='SG1-F19'?' F19 只有低信心無賠率線。':'')+'</p>'+
        '<div class="sgb-grid">'+shown.map(({at,r,prev})=>card(at,r,prev,e.kickoff)).join('')+'</div>'+
        (missing.length?'<p class="sgb-missing">'+missing.join(' · ')+'</p>':'')+'</details>';
      root.onchange=ev=>{
        const value=ev.target.value;
        switch(ev.target.dataset?.sgb){
          case 'event': if(!games[value])return; state.event=eventKey(games[value]);break;
          case 'version': if(!books.some(([v])=>v===value))return;state.version=value;break;
          case 'offer': if(!list[value])return;state.offer=list[value].id;break;
          case 'cut': state.cut=value;break;
          default:return;
        }
        render();
      };
      if(focus)Array.from(root.querySelectorAll('select')).find(el=>el.dataset.sgb===focus)?.focus({preventScroll:true});
    }
    render();
  }
  global.PitchSgBefore=Object.freeze({mount});
})(typeof window==='object'?window:globalThis);

;
// AC1 only reads the published paper ledger. There is no link to the private bet builder.
(() => {
  'use strict';
  const instances = new WeakMap();
  const versions = {F1:'F1 · 五大聯賽', F7:'F7 · 擴充聯賽'};
  const policies = {both:'雙線達標', sport:'無賠率', odds:'有賠率'};
  const formulas = {'2x1':'2 串 1','3x1':'3 串 1','3x4':'3 串 4'};
  const stages = {pending:'待核對',review:'賽果爭議',settled:'已核算',void:'全票退款',unresolved:'未能核實'};
  const results = {win:'全贏',half_win:'半贏',push:'退回本金',half_loss:'半輸',loss:'全輸',void:'退款',review:'賽果爭議'};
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
        '<div class="ac-price"><b>'+price(leg.price)+'</b><small'+(leg.outcome==='review'?' class="ac-review"':'')+'>'+
        esc(pick(results,leg.outcome,'待核對'))+'</small></div></li>';
    }).join('')+'</ol>';
  }
  function mostRecent(latest,coverage,ticket,formula) {
    if (!latest) return '<div class="ac-empty">未收到已鎖定的每日預設組合。</div>';
    const review = ticket?.status==='review'||array(ticket?.legs).some(leg=>leg.outcome==='review');
    const status = review?'review':ticket?.status;
    const title = '<div class="ac-subhead"><h3>最近鎖定 · '+esc(latest.day)+'</h3>'+
      (ticket?'<span class="badge'+(review?' ac-review':'')+'">'+esc(pick(stages,status,'狀態未明'))+'</span>':'')+'</div>'+
      (review?'<p class="ac-hold" role="status">有賽果爭議，整票暫停核算。所有子注和同票單注對照均不計入實績。以下機率及預計淨 ROI 沿用封存時的估算。</p>':'');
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
    const done = status==='settled'||status==='void';
    const amounts = metrics([['模擬本金',money(ticket.stake)],['最高派彩',money(ticket.max_payout)],
      ['核算派彩',done?money(ticket.payout):'—'],['核算盈虧',done?money(ticket.profit):'—']],'ac-cash');
    const actual = status==='settled' && finite(ticket.profit) && ticket.stake>0 ?
      note('本票過關淨 ROI '+pct(ticket.profit/ticket.stake,true)+'，相同選項單注淨 ROI '+pct(ticket.singles_roi,true)+'。'):'';
    return title+flow+note('已採用場數包括此選法的所有過關方式。以下為 '+formulas[formula]+' 的賽前封存價及核對狀態。')+
      '<div class="ac-ticket"><div>'+legs(ticket)+'</div><div>'+amounts+
      probabilities(ticket,'最近鎖定的預測')+'</div></div>'+actual+stamp;
  }

  function cumulative(all,rule,formula) {
    if (!all.length) return '';
    const headers = ['方式','鎖定票數','待核','爭議','已結算','單注淨 ROI','過關淨 ROI','回報差','盈利票率','全失票率'];
    function reconciled(q) {
      const values = [q.pending,q.review??0,q.bets,q.void,q.unresolved];
      return values.every(n=>Number.isInteger(n)&&n>=0)&&values.reduce((a,b)=>a+b,0)===q.selected;
    }
    const rows = Object.entries(formulas).map(([k,name])=>{
      const row = all.find(x=>x.formula===k);
      if (!row) return '';
      const n = row.bets>0 && reconciled(row);
      const values = [count(row.selected),count(row.pending),count(row.review),count(row.bets),n?pct(row.singles_roi,true):'—',
        n?pct(row.roi,true):'—',n?points(row.delta):'—',n?pct(row.hit):'—',n?pct(row.wipeout):'—'];
      return '<tr'+(formula===k?' class="outcome"':'')+'><th scope="row">'+name+'</th>'+
        values.map((v,i)=>'<td data-label="'+headers[i+1]+'"'+(i===2&&row.review>0?' class="ac-review"':'')+'>'+esc(v)+'</td>').join('')+'</tr>';
    }).join('');
    const selected = all.find(q=>q.formula===formula);
    let detail = '';
    if (selected) {
      const q = selected;
      detail = '<h4>'+formulas[formula]+' · 結算明細</h4>'+
        note('共 '+count(q.days)+' 日，場次不足 '+count(q.insufficient)+' 日，超派彩上限 '+count(q.capped)+
          ' 日，全票退款 '+count(q.void)+' 票，未能核實 '+count(q.unresolved)+' 票。')+
        (!reconciled(q)?note('票數未能對上，暫不顯示回報及比率。'):
          q.bets>0?'<div class="ac-audit">'+metrics([['結算票數',count(q.bets)],['計入子注',count(q.subbets)],
          ['累計本金',money(q.stake)],['累計盈虧',money(q.profit)]],'ac-cash')+
          probabilities(q.models,'已結算組合在鎖定時的平均預測',rule)+'</div>'+
          note('上列預測是同一批已結算模擬票在鎖定時的平均估算。場次間假設獨立，樣本少時實績可大幅波動。'):
          note('未有完整結算票，暫不計算 ROI。'));
    }
    return '<div class="ac-history"><h3>累計核算 · 相同選項單注對照</h3>'+
      note('每種方式每日最多一票。各行可能重複使用同一場比賽，請勿相加。回報差為過關減相同選項逐場單注的淨 ROI。')+
      note('盈虧、ROI、盈利及全失票率只計已結算票。待核與爭議分開列出，均不計入分母。'+
        (all.some(q=>q.review==null)?'舊資料未分列爭議票，以「—」表示。':''))+
      '<div class="tablewrap ac-table" tabindex="0" role="region" aria-label="累計過關表現"><table><thead><tr>'+
      headers.map(k=>'<th scope="col">'+k+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+detail+'</div>';
  }

  function instructions(summary,open) {
    const unit = money(summary?.unit??200);
    return '<details id="ac-method"'+(open?' open':'')+'><summary>鎖定及核算方法</summary>'+
      note('香港時間每日凌晨零時至上午 11 時前，只鎖定首份已確認封存的有效完整批次。賽事由當日中午 12 時起，至翌日中午 12 時前開賽。鎖定後不會按新價格更換。')+
      note('F1 與 F7 分開。每場最多取一項，每項及整票預計淨回報均須達 '+pct(summary?.threshold??0.05)+'。先按全贏機率，再按預計淨回報排序。雙線達標須兩邊都過門檻，排序時兩項指標各取較低值。兩關取首兩場，三關取首三場。多盤篩選可能高估回報。')+
      note('每注 '+unit+'，3 串 4 包括三組 2 串 1 及一組 3 串 1。跨場預測假設各場獨立。盈利指派彩高於本金，全失指零派彩。馬會掛牌價未經受注或成交核證。')+
      note('退款一關按 1 倍，半贏及半輸按分注核算，每個子注派彩四捨五入至一角再相加。末關開賽後七日仍欠賽果會列為未能核實。若任何一關有爭議，整票優先列為爭議。全票退款、待核對、爭議及未能核實均不計入 ROI。')+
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
      '<p class="ac-disclosure">只核算系統預設的賽前模擬票。私人自選由這部裝置獨立核算，不會上傳或納入報告，系統不會下注。</p>'+board;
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
      const provisional=cut!=='first'&&Date.now()<Date.parse(m.kickoff)-Number(cut.slice(1))*60000;
      pane.innerHTML='<b>'+esc(game(m))+'</b> · '+states[v.status]+
        (provisional?'<p>暫列資料，截點前仍可更新。</p>':'')+'<p>香港時間 '+hk(m.kickoff)+' 開賽<br><strong>封存 '+hk(v.archived_at,true)+'</strong><br>原試算有效至 '+hk(v.expires_at,true)+'</p>'+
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
  const monthGroups={main:'全部 · 兩季',active:'已啟用校準 · 兩季',before:'全部 · 2024/25',after:'全部 · 2025/26',
    early:'已啟用校準 · 2024/25',late:'已啟用校準 · 2025/26',static:'固定校準對照 · 2025/26',
    single:'單人入球',same_team:'同隊兩人入球',both_teams:'兩隊各一人入球'};
  const sampleKeys={main:['sg1','all'],active:['updated','all'],before:['sg1','2024'],after:['sg1','2025'],
    early:['updated','2024'],late:['updated','2025']};
  function monthly(data,s={}){
    if(data?.version!=='F52'||data.archived_pregame!==false||data.deployed!==false||data.roi!==null||
       data.historical_sga_price!==null||data.wait_days!==35||data.primary!=='f52-f27')return '';
    const first=data.windows.find(w=>w.enabled);
    const period=control(options(s,'同場樣本','period',monthGroups));
    const line=k=>{
      const v=data.lines[k],group=s.period;
      const r=Object.hasOwn(sampleKeys,group)?sampleKeys[group].reduce((x,f)=>x[f],v):v[group];
      const control=group==='static'?'static':'f27',ref=r.models[control],model=r.models.f52;
      const cmp=r.paired['f52-'+control],name=control==='static'?'固定版':'F27';
      const missing=x=>percent(x.no_positive_minutes);
      return '<section class="pf-'+k+'"><h3>'+labels[k]+' · '+count(r.n)+' 場 · '+count(r.offers)+' 項</h3>'+
        table([['出勤校準','F52',name],['三態 NLL',number(model.nll),number(ref.nll)],
          ['三態 Brier',number(model.brier),number(ref.brier)],['缺正分鐘',missing(model),missing(ref)],
          ['全員上陣後預計命中',percent(model.active_estimate),percent(ref.active_estimate)]])+
        note('實際有 '+percent(model.unseen)+' 的組合至少一人沒有正分鐘。全員上陣後命中率為 '+percent(model.active_hit)+'。')+
        '<h4>F52 減 '+name+' · NLL 差</h4>'+
        bandChart(Object.entries(rules).map(([key,title])=>({title,subtitle:count(cmp[key].n)+' 場',
          v:cmp[key].delta,ci:cmp[key].week975})))+
        note('三態按日重抽區間為 '+band(cmp.nll.day975)+'。'+
          (r.paired['f52-f48']?'相對 F48 的三態 NLL 差為 '+delta(r.paired['f52-f48'].nll.delta)+'。':''))+'</section>';
    };
    const main=data.lines.sport.sg1.all.models,changed=data.lines.sport.updated.all.models;
    const judge=Object.keys(labels).filter(k=>data.lines[k].decision.candidate);
    return body('F52 · 每月校準球員出勤','英超同場組合 · '+count(data.fixtures)+' 場',
      '<p>以 F27 估算為起點，按月更新兩名指定球員一同上陣的機率。'+
      (judge.length?'尚待前瞻驗證。':'兩季結果未達升級條件，繼續用 F27。')+'</p>'+
      kpis([['啟用每月調整',count(data.updated)+' 場'],['資料不足沿用 F27',count(data.fallback)+' 場']])+
      '<h3>至少一人沒有正分鐘</h3>'+table([['樣本','全期','只計已啟用'],
        ['原 F27',percent(main.f27.no_positive_minutes),percent(changed.f27.no_positive_minutes)],
        ['更新 F52',percent(main.f52.no_positive_minutes),percent(changed.f52.no_positive_minutes)],
        ['實際',percent(main.f52.unseen),percent(changed.f52.unseen)]])+
      note('兩線同用運動資料判斷出勤。全期平均更接近實際，單看真正啟用校準的場次卻有更大偏差。')+
      period+'<div class="pf-cols">'+line('sport')+line('odds')+'</div>'+
      note('橫線為按賽週重抽的 97.5% 區間，零線左方較好。三態分別是全部錄得正分鐘且全中、全部錄得正分鐘但未全中，以及有人沒有正分鐘。')+
      note('每月初重估，往績延遲 '+count(data.wait_days)+' 日，至少 '+count(data.min_games)+' 場及 '+count(data.min_days)+
        ' 個比賽日。'+(first&&/^\d{4}-\d\d-01$/.test(first.month)?'首次啟用 '+first.month+'，有 '+count(first.n)+' 場。':'')+
        '固定版只使用 2025 年 7 月初可用的校準資料。資料延遲屬假設。沒有當時足智彩價格，不能估計退款及已實現回報。'));
  }
  const filters={both:'雙線均通過',sport:'只按無賠率線',odds:'只按有賠率線'};
  const steps={all:'全體選項',pool:'限合格比賽',pass:'限合格選項',best:'每場首選',chosen:'入選各腳均值',ticket:'原過關票',uniform:'均勻配搭'};
  const shifts={pool:'限比賽',threshold:'篩選 +5%',option:'場內選首項',rank:'跨場排名',compound:'串成一票',ticket_rank:'原票減均勻'};
  function selection(data,s={}){
    if(data?.version!=='F53-selection-1'||data.branch!=='FD'||data.archived_pregame!==false||
      data.reselected!==false||data.hkjc_prices!==false||data.retrospective!==true||data.price_timestamp!==null||
      data.threshold!==.05||data.cells?.length!==48)return '';
    const menu=control(options(s,'比賽範圍','population',{F1:'F1 · 五大聯賽',F7:'F7 · 擴充聯賽'})+
      options(s,'測試球季','year',{2025:'2025/26',2026:'2026/27 · 部分季'})+
      options(s,'入選條件','policy',filters)+options(s,'公式','formula',{'2x1':'2 串 1','3x1':'3 串 1','3x4':'3 串 4'})+
      options(s,'估值模型','valuation',labels,s.policy==='both'?null:new Set([s.policy])));
    const r=data.cells.find(x=>x.version===s.population&&x.season===+s.year&&x.policy===s.policy&&
      x.formula===s.formula&&x.line===s.valuation);
    if(!r)return '';
    const main=kpis([['原票可核',count(r.labelled)+' 日'],['完整對照',count(r.n)+' 日 · '+count(r.weeks)+' 週']]);
    const causal=note('只在原策略有票的日子比較，不能推論其他日子同樣適用。兩線交集是同一批票。每一天等權，3 串 4 逐注捨入。');
    const source=note('已解封的 F37 重播，只含 Football-Data 非收市 Bet365 主客和、入球 2.5 大細及讓球。未核實當時可買時間，不能當作足智彩派彩或你的模擬票回報。');
    let detail='';
    if(r.n){
      const rows=Object.keys(steps).map(k=>[steps[k],percent(r.stages[k].ev,true),percent(r.stages[k].roi,true)]);
      const pts=x=>Number.isFinite(x)?delta(x*100,2)+' 個百分點':'—';
      detail='<h3>在哪一步開始高估回報？</h3>'+table([['每日本金相同','預計 ROI','回測 ROI'],...rows])+
        note('先限有合格選項的比賽，再只看過 +5% 門檻的選項。每場取全贏率較高的一項，按同一規則挑選比賽，最後才過關。')+
        '<h4>預計與實際的差距</h4>'+kpis([['入選各腳均值',pts(r.stages.chosen.gap)],['串成一票',pts(r.stages.ticket.gap)]])+
        bandChart(Object.entries(shifts).map(([key,title])=>({title,subtitle:key==='ticket_rank'?'相同公式對照':'較上一步',
          v:r.changes[key].gap,ci:r.changes[key].ci})))+
        note('差距為預計減回測 ROI。圖中 0.01 等於 1 個百分點，右側代表更樂觀。區間按英國賽週聚類。缺區間表示未能估算不確定性。')+
        '<h4>如果不按排名挑場次</h4><p>保留每場合格首選，逐日列舉 '+count(r.counts.combinations)+
        ' 個同公式配搭。原票回測 ROI 減均勻配搭為 '+pts(r.changes.ticket_rank.roi)+'。同一天的配搭共享賽果，不能累加為獨立票數。</p>';
    }else detail='<p>這組沒有完整對照日，無法比較回報差距。</p>';
    return body('F53 · 過關回報為何落後預期','篩選、排序與過關 · 歷史拆解',
      menu+main+note('原有 '+count(r.days)+' 個測試日。選項不足 '+count(r.status.short)+' 日，金額限制 '+
      count(r.status.cap)+' 日，整張票未達標 '+count(r.status.edge)+' 日。')+
      (r.original?note('全部已核原票預計 ROI '+percent(r.original.ev,true)+'，回測 '+percent(r.original.roi,true)+
        '。下表再限制為當天全部對照均可核實的日子。'):'')+detail+causal+source);
  }
  function reprice(data,s={}){
    if(data?.version!=='F55-result-1'||data.id!=='F55'||data.parent!=='F37'||data.threshold!==.05||
      data.retrospective!==true||data.archived_pregame!==false||data.hkjc_prices!==false||
      data.price_timestamp!==null||data.price_source!=='Football-Data non-closing Bet365'||data.tickets?.length!==48||
      data.events?.length!==8||data.singles?.length!==16||data.gates?.length!==4||data.alpha!==.0125)return '';
    const menu=control(options(s,'比賽範圍','population',{F1:'F1 · 五大聯賽',F7:'F7 · 擴充聯賽'})+
      options(s,'測試球季','year',{2025:'2025/26',2026:'2026/27 · 部分季'})+
      options(s,'入選條件','policy',filters)+options(s,'估值模型','valuation',labels,s.policy==='both'?null:new Set([s.policy]))+
      options(s,'比較對象','formula',{'2x1':'2 串 1','3x1':'3 串 1','3x4':'3 串 4',best:'每場一項'}));
    const single=s.formula==='best',unit=single?'場':'日',qty=single?'項':'票';
    const inScope=x=>x.version===s.population&&x.season===+s.year&&x.line===s.valuation;
    const e=data.events.find(inScope),r=(single?data.singles:data.tickets)
      .find(x=>inScope(x)&&x.policy===s.policy&&(single||x.formula===s.formula));
    if(!e||!r)return '';
    const a=single?r.best:r.fixed,b=single?r.best55:r.reselected;
    const old=a.models.parent,p=a.models.f55,next=b.models.f55,d=r.decision,c=d.counts;
    const main=s.population==='F1'&&s.year==='2025'&&
      (single?s.policy===s.valuation:s.formula==='2x1'&&s.policy==='both');
    const test=main&&data.gates.find(g=>g.line===s.valuation&&g.task===s.formula);
    if(main&&!test)return '';
    const pts=v=>Number.isFinite(v)?delta(100*v,2)+' 個百分點':'—';
    const how=test?(test.candidate?'達到前瞻觀察門檻':'未達前瞻觀察門檻'):'延伸比較';
    const observed=k=>percent(a[k]);
    const rate=(r,k)=>percent(r?.[k]);
    const h=k=>percent(k,true);
    const scores=a.n?table([['固定原選','原估值','F55 校準'],
      ['預計 ROI',h(old.ev),h(p.ev)],['淨利機率',rate(old,'success'),rate(p,'success')],
      ['零派彩機率',rate(old,'risk'),rate(p,'risk')],['全贏機率',rate(old,'full'),rate(p,'full')],
      [single?'五態 NLL':'淨利 NLL',number(old.nll,6),number(p.nll,6)]])+
      note('原選實際淨利 '+observed('success')+'，零派彩 '+observed('risk')+'，全贏 '+observed('full')+
        '。校準後預計 ROI 減實績仍相差 '+pts(p.gap)+'。')+
      bandChart([{title:'原選 NLL 差',subtitle:(main?'98.75%':'95%')+' 週聚類區間',...a.paired.f55,v:a.paired.f55.mean}])+
      note('F55 減原估值，越低越準。區間若跨零，暫時無法確認改善。'+
        (main?'主檢驗另要求回報誤差縮小、全體 18 種比分狀態的 NLL 不增加、至少 80 項及 20 週。':'這組只作描述。')):
      '<p>沒有可核原選，固定選項的機率與回報均留空。</p>';
    const summary=kpis([['固定原選 · '+count(a.n)+' '+qty,h(a.roi)],['重新選擇 · '+count(b.n)+' '+qty,h(b.roi)]]);
    const compare=table([['實際結果','固定原選','校準後重選'],['已核／入選',count(a.n)+'／'+count(a.selected),count(b.n)+'／'+count(b.selected)],
      ['淨利率',observed('success'),percent(b.success)],['零派彩',observed('risk'),percent(b.risk)],
      ['預計 ROI',h(old?.ev),h(next?.ev)],['回測 ROI',h(a.roi),h(b.roi)]]);
    const change=d.delta?('<p>把沒有入選的'+(single?'場次':'日子')+'按零盈虧計算，'+count(d.paired)+' '+unit+
      '可配對。每個機會平均損益由 '+h(d.before)+' 變為 '+h(d.after)+'，差 '+pts(d.delta.mean)+'。</p>'+
      note(d.delta.ci?'差值的 95% 週聚類區間為 '+h(d.delta.ci[0])+' 至 '+h(d.delta.ci[1])+
        (d.delta.ci[0]<=0&&d.delta.ci[1]>=0?'，仍包括零。':'。'):'不足以估算差值區間。')):note('沒有可配對的觀察。');
    const family=single&&a.families?'<h4>各場原選按玩法分開</h4>'+table([['玩法 · 已核','原預計 ROI','回測 ROI'],
      ...[['HAD','主客和'],['draw','其中和局'],['HDC','讓球'],['HIL','入球大細']].map(([k,v])=>{
        const f=a.families[k];return [v+' · '+count(f.n),h(f.models?.parent?.ev),h(f.roi)];
      })])+note('和局已計入主客和。各盤取自同一批場內首選。'):'';
    return body('F55 · 改估機率與重新選注',how+' · 海外歷史重播',
      menu+'<h3>兩種選法的回測 ROI</h3>'+summary+
      note('固定原選只重算機率，已知賽果和原價下的派彩不變。重新選擇會改變樣本，兩個 ROI 不能直接當成改善幅度。')+
      '<h4>同一批原選 · '+count(a.weeks)+' 週</h4>'+scores+family+
      '<h4>允許換選項後</h4>'+compare+change+
      note('共 '+count(d.opportunities)+' '+unit+'，照舊 '+count(c.same)+'、更換 '+count(c.changed)+'、退出 '+count(c.exit)+
        '、新增 '+count(c.added)+'、兩次均沒有入選 '+count(c.none)+'。缺結果 '+count(d.missing)+'。')+
      '<h4>不先篩選賽事</h4>'+table([['全體 NLL','原估值','F55 校準'],
        ...[['joint_nll','18 種狀態'],['had_nll','主客和'],['hil_nll','入球大細']].map(([k,v])=>
          [v,number(e.models.parent?.[k],6),number(e.models.f55?.[k],6)])])+
      note('本線可評 '+count(e.n)+'／'+count(e.fixtures)+' 場。以 2024/25 整季校準淨勝球與總入球分布，機率先分線封存，再用同一 +5% 準則挑選。')+
      note('僅用 Football-Data 非收市 Bet365 主客和、亞洲讓球及入球 2.5 大細。報價時刻不詳。兩線共識共用同一批結果。主檢驗只評機率，不能確認馬會投注回報。'));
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
        if(!['cohort','contrast','market','window','stratum','right','outcome','line','period',
             'valuation','year','policy','population','formula'].includes(field))return;
        s.choice[field]=v;
        if(field==='contrast')s.choice.right=undefined;
        render(el,s);
      });
    }
    s.data=data;render(el,s);
  }
  root.PitchReplayStudy=Object.freeze({minutes:(el,data)=>mount(el,data,minutes),cross:(el,data)=>mount(el,data,cross),
    monthly:(el,data)=>mount(el,data,monthly),selection:(el,data)=>mount(el,data,selection),
    reprice:(el,data)=>mount(el,data,reprice),shape:(el,data)=>mount(el,data,shape)});
  if(typeof module==='object'&&module.exports)module.exports={minutes,cross,shape,monthly,selection,reprice};
})(typeof window==='object'?window:globalThis);

;
/* F54 audited historical aggregates only. No link to a live quote or forecast. */
;(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.PaceHalvesStudy=api;
})(typeof window==='object'?window:null,function(){
  'use strict';
  const tasks={full:'全部比分路徑',grid125:'小比分 125 格'};
  const secondary={HFT:'半全場九類',forms31:'31 種等權',supply159:'159 項加權'};
  const series={sport:'無賠率線',odds:'有賠率線'};
  const main={sport:'other',odds:'FD'};
  const seasons={'2024':'2024/25','2025':'2025/26','2026':'2026/27 <span>至 12 月</span>'};
  const n=Number.isFinite, count=x=>Number.isSafeInteger(x)&&x>=0?x.toLocaleString('en-US'):'—';
  const fixed=x=>n(x)?x.toFixed(1):'—';
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  const delta=x=>{
    if(!n(x))return '—';
    if(x===0)return '0';
    const a=Math.abs(x);
    return (x<0?'−':'+')+(a<.00001?a.toExponential(3):a.toPrecision(4)).replace('e-','e−');
  };
  const interval=(ci,scale=1)=>Array.isArray(ci)&&ci.length===2&&ci.every(n)?
    ci.map(x=>'<span>'+delta(x*scale)+'</span>').join(' 至 '):'未有區間';
  const note=t=>'<p class="hs-note">'+t+'</p>';
  const fold=(key,label,inside)=>'<details class="hs-'+key+'"><summary>'+label+'</summary>'+inside+'</details>';
  const row=(a,b,c)=>'<div class="hs-row"><span>'+a+'</span><span>'+b+'</span><span>'+c+'</span></div>';
  const grid=(head,body)=>'<div class="hs-table">'+row(...head)+body+'</div>';
  const pair=(x,k='path-parent')=>x?.pairs?.[k];

  // Zero is always centred. Each task has its own scale shared by both tracks.
  function band(p,max){
    if(!p.ci||!max)return '';
    const at=x=>(100+x/max*92).toFixed(3);
    return '<svg viewBox="0 0 200 17" preserveAspectRatio="none" aria-hidden="true">'+
      '<path d="M0 8.5H200 M100 0V17" stroke="var(--muted)" stroke-width=".8"/>'+
      '<path d="M'+at(p.ci[0])+' 8.5H'+at(p.ci[1])+'" stroke="currentColor" stroke-linecap="round" stroke-width="4"/>'+
      '<path d="M'+at(p.nll)+' 2v13" stroke="var(--ink)" stroke-width="2"/></svg>';
  }
  function primary(m,task,max){
    const cell=m[task].both,p=pair(cell);
    return '<div class="hs-primary" data-hs-task="'+task+'"><div><b>'+tasks[task]+'</b><strong><small>NLL 差</small> '+delta(p.nll)+'</strong></div>'+
      band(p,max)+note('98.75% 區間　'+interval(p.ci))+
      note('Brier 差　'+delta(p.brier))+'</div>';
  }
  function samples(r,k){
    const scopes=k==='sport'?['F1','F7','EPL','SFL','AD1','AD1W']:['EPL','SFL','AD1','AD1W'];
    const groups=scopes.map(s=>{
      const a=r.coverage[s].both,m=r.metrics[s];
      return row(s+'<small>'+count(a.complete)+' 場</small>',...Object.keys(tasks).map(t=>delta(pair(m[t]?.both)?.nll)));
    }).join('');
    return fold('samples','其他組別的兩季樣本',
      grid(['NLL 差','全部路徑','125 格'],groups)+
      note('按各組合資格場次另計。賽事代碼可能與其他組別重疊，不應合計。未能配對的賽事以橫線表示。'));
  }
  function periods(r,k,m){
    const season=Object.keys(seasons).map(y=>{
      const a=m.full[y],b=m.grid125[y];
      return row(seasons[y]+'<small>'+count(a.n)+' 場 · <span>'+count(a.weeks)+' 週</span></small>',delta(pair(a).nll),delta(pair(b).nll));
    }).join('');
    const checks=[['原 F21',t=>t.models.parent.nll],['F54',t=>t.models.path.nll],
      ['F54 減只調時段比例',t=>pair(t,'path-split').nll]];
    const cells=checks.map(([label,fn])=>row(label,...Object.keys(tasks).map(task=>{
      const x=fn(m[task].both);return label.startsWith('F54 減')?delta(x):x.toPrecision(7);
    }))).join('');
    const missing=(r.empty_months||[]).filter(t=>/^\d{4}-\d\d$/.test(t));
    return fold('periods','分季結果及比較基準',
      grid(['NLL 差','全部路徑','125 格'],season)+
      note('2026/27 只作延伸觀察，未納入兩季主比較。'+(missing.length?'此線沒有完整樣本的月份為 '+missing.join('、')+'。':'')+'微小差值以科學記數法顯示，1e−6 代表百萬分之一。')+
      grid(['兩季 NLL','全部路徑','125 格'],cells)+
      note('每項須兩季各至少 500 場及 20 週，兩季均改善，合計區間上限低於零、Brier 不變差，並優於只調時段比例。兩項均通過才列作前瞻候選。')+
      note(k==='sport'?'賽前 60 分鐘截點。兩折前序估計共 '+count(r.n)+' 場，不使用賠率。':
        '兩折前序估計共 '+count(r.n)+' 場。Football-Data 的 Bet365 報價並非收市價，當年實際報價時間未核實。'));
  }
  function calibration(c){
    const v=c.models.path, names=['< 0.5%','0.5–1%','1–2%','2–5%','≥ 5%'];
    const cells=sum(Object.values(c.hits));
    const rows=v.bins.grid125.map((b,i)=>row(names[i]+(b.sparse?'<small>稀疏</small>':''),
      fixed(b.expected),count(b.hits))).join('');
    return fold('calibration','小比分範圍及命中校準',
      '<p>全場每隊最多 4 球、合計不多於 6 球，且半場合計不多於 3 球，共 125 種半場到全場的比分。每場逐格判斷有否命中，再等權平均。</p>'+
      note('兩季實際落入 125 格有 '+count(cells)+' 場。另有 '+count(c.central_other)+' 場半場入球較多，'+
        count(c.tail)+' 場全場超出範圍。後者保留原模型預測。')+
      grid(['F54 機率','預計命中','實際命中'],rows)+
      note('每格按自身機率分組，下限計入、上限不計。'+count(v.sparse.length)+' 格預期少於 20 次或不足 20 週，逐格結論要保留。'));
  }
  function related(m,c,supply){
    const basic=Object.entries(secondary).map(([key,label])=>{
      const x=pair(m[key].both);
      return row(label,delta(x.nll),delta(x.brier));
    }).join('');
    const examples=Object.entries(supply.combinations).filter(([key])=>/^\d{4}$/.test(key))
      .sort(([a,x],[b,y])=>y-x||Number(a)-Number(b)).slice(0,4).map(([k,freq])=>{
        const name=k[0]+'–'+k[1]+' → '+k[2]+'–'+k[3];
        return row(name+'<small>快照 '+count(freq)+' 項</small>',fixed(c.models.path.expected[k]),count(c.hits[k]));
      }).join('');
    return fold('related','同場波膽形態及半全場',
      grid(['兩季附加比較','NLL 差','Brier 差'],basic)+
      note('半全場九類只分主、和、客。波膽另按 31 種形態等權計算，再按快照 159 項的出現次數重算。這些屬附加觀察。')+
      '<h4>快照最常見的四種形態</h4>'+grid(['半場 → 全場','預計命中','實際命中'],examples)+
      note('命中數來自這條線的兩季樣本。快照只用於選擇和加權形態，不能推論當年有售或增加獨立樣本數。'));
  }
  function card(d,k,max){
    const r=d.lines[k],scope=main[k],m=r.metrics[scope],c=r.calibration[scope],a=m.full.both;
    const qualified=r.gate.candidate;
    const failBoth=Object.keys(tasks).every(t=>!r.gate.criteria[t].both);
    const change=Object.keys(tasks).every(t=>pair(m[t]['2024']).nll>0&&pair(m[t]['2025']).nll<0)?
      '兩項在 2024/25 變差、2025/26 改善。':Object.keys(tasks).every(t=>pair(m[t]['2024']).nll<0&&pair(m[t]['2025']).nll>0)?
        '兩項在 2024/25 改善、2025/26 變差。':'';
    return '<section data-hs-line="'+k+'"><h3>'+series[k]+' <small>'+(k==='sport'?'其他賽事':'海外報價配對')+'</small></h3>'+
      '<p class="hs-total">'+count(a.n)+' 場 · '+count(a.weeks)+' 週　<b>'+(qualified?'通過研究門檻':'未通過研究門檻')+'</b></p>'+
      Object.keys(tasks).map(t=>primary(m,t,max[t])).join('')+
      (failBoth&&change?'<p>'+change+'</p>':'')+
      periods(r,k,m)+calibration(c)+related(m,c,d.supply)+samples(r,k)+'</section>';
  }
  function build(d){
    if(d?.id!=='F54'||d.version!=='F54-1'||d.retrospective!==true||d.exploratory!==true||
      d.archived_pregame!==false||d.price_timestamp!==null||d.hkjc_prices!==false||d.roi!==false||
      d.target!=='FCS/CRS'||d.alpha!==.0125||d.supply?.count!==159||Object.keys(d.supply.combinations).length!==31)return '';
    const max={full:0,grid125:0};
    let passes=0,unclear=true;
    for(const k of Object.keys(series)){
      const r=d.lines[k],s=main[k],c=r.calibration[s],a=r.coverage[s].both;
      if(d.main[k]!==s||!(a.complete>0)||a.complete!==c.n||Object.keys(c.hits).length!==125||
          c.models.path.bins.grid125.length!==5||typeof r.gate.candidate!=='boolean')return '';
      if(r.gate.candidate)passes++;
      for(const t of Object.keys(tasks)){
        const m=r.metrics[s][t].both,p=pair(m);
        if(m.n!==c.n||m.weeks!==c.weeks||!n(p.nll)||!n(p.brier)||p.alpha!==d.alpha)return '';
        if(p.ci){
          if(!(p.ci.length===2&&p.ci.every(n)&&p.ci[0]<=p.nll&&p.nll<=p.ci[1]))return '';
          max[t]=Math.max(max[t],...p.ci.map(Math.abs));
        }
        unclear=unclear&&p.nll<0&&p.brier>0&&p.ci?.[1]>0;
      }
    }
    const lead=!passes&&unclear?'兩線的兩項 NLL 均略降，但區間都跨過零，Brier 分數也變差，未能確認穩定改善。':'';
    return '<details id="halves-study" class="card"><summary>F54 · 半場與全場波膽 <small>解封後探索 · '+passes+' / 2 線通過</small></summary>'+
      '<div class="hs-body"><p>同場組合可以同時要求半場 1–0、全場 2–0。F54 固定 F21 的每個全場比分機率，再估計兩隊如何在上下半場分配入球。全場主客和及大小機率不變。</p>'+
      (lead?'<p><b>'+lead+'</b></p>':'')+
      note('主比較涵蓋 2024/25、2025/26。分數差為 F54 減 F21，負值較佳。橫線是按香港開賽週估算的 NLL 差區間，中央為零，粗刻度為估計值。兩線樣本不同，請各自對照基準。')+
      '<div class="hs-lines">'+Object.keys(series).map(k=>card(d,k,max)).join('')+'</div>'+
      note('香港 2027 年 1 月 2 日的快照共 '+count(d.supply.matches)+' 場、'+count(d.supply.offers)+' 個同場組合，當中 159 項只含半場和全場波膽。歷史賽果缺 '+count(d.gap)+' 筆。沒有同期馬會同場組合價，無法計算 ROI。這是歷史重建，未套用到即場預測。')+'</div></details>';
  }
  function html(study){
    try{return build(study?.f54??study);}
    catch{return '';}
  }
  return Object.freeze({html});
});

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
