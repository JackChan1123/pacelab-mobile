'use strict';
// Only the open event is held here. A new revision invalidates every detail,
// even if the race number and model selections are unchanged.
window.liveDetail = (() => {
  const $=id=>document.getElementById(id);
  const set=(id,text)=>{$(id).textContent=text;};
  const labels={price:'有賠率',sport:'無賠率'};
  const lines=Object.keys(labels);
  const dual=['price','sport','gap'];
  const names={ticket:'組合',price:'有賠率',sport:'無賠率',gap:'差距',odds:'現價',even:'打和',ev:'估算 ROI',
    market:'市場勝率',win:'獨贏',pla:'位置',draw:'檔位',jockey:'騎師'};
  const sizes={QIN:2,QPL:2,FCT:2,TCE:3,TRI:3,QTT:4,FF:4};
  const perPage=25;
  const now=()=>Date.now()/1000;
  const positive=n=>Number.isFinite(n)&&n>0;
  const priced=n=>Number.isFinite(n)&&n>=1&&n<999;
  const odds=n=>n===999?'999*':priced(n)?(n<10?n.toFixed(1):String(n)):'—';
  const even=n=>positive(n)?n.toFixed(n>=100?0:2):'—';
  const signed=n=>Number.isFinite(n)?(n>0?'+':'')+(100*n).toFixed(1)+'%':'—';
  const activeKey=line=>ctx.model[line]||ctx.event[line].auto;
  const available=line=>ctx.results[line]?.length>0;
  const isOrdered=()=>['FCT','TCE','QTT'].includes(ctx.selected);
  const groupBase=()=>['DBL','TBL'].includes(ctx.selected)?'WIN':'TRI';
  const make=(tag,text,cls)=>ctx.el(tag,text,cls);
  const value=(line,p)=>Number.isFinite(p)?ctx.probability(p):'—';
  const stamp=t=>t?ctx.clock(t,true):'—';
  const activePost=()=>ctx.races.get(ctx.event.legs[0]).post;
  let ctx=null, eventId='', resource='', request=0, books=null, pending=false, error='', validThrough=0;
  let mode='dual', line='price', rankLine='price', order='price', desc=true, page=0, filters=[];
  const all=(selector,callback)=>document.querySelectorAll(selector).forEach(callback);
  const pressed=(node,yes)=>node.setAttribute('aria-pressed',String(yes));
  function options(select,entries,selected) {
    const signature=JSON.stringify(entries);
    if (signature!==select.dataset.items) {
      select.replaceChildren(...entries.map(([id,text])=>new Option(text,id)));
      select.dataset.items=signature;
    }
    if (select.value!==String(selected)) select.value=String(selected);
  }
  function invalidate() {
    request++;
    books=null; pending=false; error=''; resource='';
  }
  function clear() {
    invalidate();
    ctx=null; eventId=''; validThrough=0;
    mode='dual'; line=rankLine=order='price'; desc=true; page=0; filters=[];
    if ($('live-ranking').open) $('live-ranking').close();
    for (const id of ['live-summary','live-tools','live-pages','live-legs']) $(id).hidden=true;
    for (const id of ['live-clocks','live-reason','live-why','live-legs','live-rank-title','live-rank-body','live-size',
                       'live-loading','rankings','legend','verdict']) $(id).replaceChildren();
    for (const id of ['live-page','live-member','live-sort']) {
      $(id).replaceChildren();
      delete $(id).dataset.items;
    }
    $('live-numbers').value='';
    $('live-guidance').open=false;
    $('rankings').removeAttribute('class');
    $('rankings').removeAttribute('data-rows');
  }
  function outdated() {
    if (!ctx) return true;
    const t=now();
    return t>=activePost() || t>=ctx.snapshot.next+90 || ctx.snapshot.published>t+5 ||
      lines.some(key=>available(key)&&!ctx.fresh(ctx.event[key],t));
  }
  function rerenderIfExpired() {
    if (!outdated()) return false;
    ctx?.refresh();
    return true;
  }
  function decode(encoded,n) {
    const raw=atob(encoded);
    if (raw.length!==4*n) throw new Error('資料長度不符');
    const b=new Uint8Array(raw.length);
    for (let i=0;i<raw.length;i++) b[i]=raw.charCodeAt(i);
    const a=new Float32Array(b.buffer);
    if (!a.every(x=>x>0 && x<=1.000001)) throw new Error('機率無效');
    return a;
  }
  function unpack(detail,no) {
    if (!detail || detail.no!==no ||
        detail.date!==ctx.snapshot.date || detail.venue!==ctx.snapshot.venue) throw new Error('快照不符');
    const book=ctx.multi?detail.legs?.[groupBase()]:detail.pools?.[ctx.selected];
    if (!book || book.codec!=='f32' || !book.tickets?.length) throw new Error('沒有詳情');
    const tickets=book.tickets;
    const result={tickets, numbers:tickets.map(k=>k.split(/\s*(?:\+|→)\s*/).map(Number)),
      runners:available('price')?detail.runners:{}, odds:available('price')?book.odds:[]};
    for (const key of lines) {
      const arrays=new Map();
      if (available(key)) {
        for (const [model,encoded] of Object.entries(book[key]||{})) {
          if (!ctx.event[key].picks[model]?.length) continue;
          arrays.set(model,decode(encoded,tickets.length));
        }
        if (!arrays.has(activeKey(key))) throw new Error('名單或資料不符');
      }
      result[key]=arrays;
    }
    return result;
  }
  async function load() {
    if (!ctx || pending || books || !window.vault?.detail || document.hidden || $('live-view').hidden ||
        !lines.some(available) || outdated()) return;
    const id=++request, {legs}=ctx.event, code=ctx.selected;
    pending=true; error='';
    try {
      const result=await Promise.all(legs.map(no=>window.vault.detail(no,code)));
      if (id!==request || rerenderIfExpired()) return;
      books=result.map((d,i)=>unpack(d,legs[i]));
      validThrough=Math.min(activePost(),ctx.snapshot.next+90,...lines.filter(available).map(line=>ctx.event[line].until));
    } catch {
      if (id!==request) return;
      error='詳情暫未同步，先顯示本機首選。';
    } finally {
      if (id===request) {
        pending=false;
        if (!rerenderIfExpired()) draw();
      }
    }
  }
  function showRanking() {
    if (!ctx || rerenderIfExpired()) return;
    const group=ctx.event[rankLine], rank=group.rank;
    const panel=$('live-rank-body');
    const {stage,horizon}=panel.querySelector('.method-study')?.dataset||{};
    all('[data-live-rank]',b=>pressed(b,b.dataset.liveRank===rankLine));
    panel.replaceChildren();
    set('live-rank-title',ctx.snapshot.pools[ctx.selected].name+' · 同場回測');
    if (!rank?.order?.length) {
      panel.append(make('p','這條線暫未有同場回測。'));
      return;
    }
    const time=rankLine==='sport'?'同場':ctx.multi?'早市跨場':group.window==='am'?'早市':group.window?.toUpperCase()||'';
    panel.append(make('p',[rank.source,time,rank.n+(ctx.multi?' 組':' 場'),rank.days+' 賽日',
      rank.days<20?'樣本較少':''].filter(Boolean).join(' · ')));
    if(rankLine==='price')window.paceMethods(panel,rank,ctx.multi,stage,{
      current:group.window,horizon,studies:ctx.snapshot.pools[ctx.selected].studies,labels:ctx.snapshot.labels.price});
    const table=make('table',null,'backtest-table');
    const tr=table.createTHead().insertRow();
    for (const heading of ['排名','模型',rank.method==='adaptive'?'加權 NLL ↓':'NLL ↓']) tr.append(make('th',heading));
    const body=table.createTBody();
    rank.order.forEach((id,i)=>{
      const row=body.insertRow();
      row.insertCell().textContent=i+1;
      const cell=row.insertCell();
      cell.textContent=ctx.snapshot.labels[rankLine][id]||id;
      if (id===activeKey(rankLine)&&available(rankLine)) {
        cell.append(make('small','現用'));
        row.className='in-use';
      } else if (!group.picks[id]?.length || !ctx.fresh(group,now())) cell.append(make('small','暫缺'));
      row.insertCell().textContent=Number.isFinite(rank.nll?.[i])?rank.nll[i].toFixed(6):'—';
    });
    panel.append(table);
  }
  function summary() {
    const {price,sport}=ctx.event, t=now();
    $('live-summary').hidden=false;
    for (const key of lines) {
      const box=document.querySelector('#pair .'+key+' .live-metric');
      box.replaceChildren();
      if (!available(key)) continue;
      const model=activeKey(key), group=ctx.event[key], rank=group.rank;
      const ix=rank?.order?.indexOf(model)??-1;
      if (key==='price'&&rank?.method) box.append(make('span',rank.source.split(' · ')[0]));
      if (ix>=0 && Number.isFinite(rank.nll?.[ix])) {
        box.append(make('span','第 '+(ix+1)+' 名 · NLL '+rank.nll[ix].toFixed(4)));
      }
      const lead=group.lead?.[model];
      if (key==='price' && lead) {
        if (lead.odds!=null) box.append(make('span','現價 '+odds(lead.odds)+' · 打和 '+even(lead.even)));
        else box.append(make('span','打和 '+even(lead.even)));
        if (priced(lead.odds)&&Number.isFinite(lead.ev)) box.append(make('b','估算 ROI '+signed(lead.ev)));
      }
    }
    const clocks=[];
    if (available('price')) {
      if (price.window) clocks.push(price.window==='am'?'早市':price.window.toUpperCase());
      if (price.clocks?.length===2) clocks.push('獨贏 '+stamp(price.clocks[0]),'位置 '+stamp(price.clocks[1]));
      if (price.quoteAt && !ctx.single) clocks.push('組合盤 '+stamp(price.quoteAt));
    }
    if (ctx.multi) clocks.push('指定關次 · 各關全中');
    if (!clocks.length && available('sport')) clocks.push('排位核對 '+stamp(sport.at));
    set('live-clocks',clocks.join(' · ')||'等待有效預測');
    $('live-rank-button').hidden=!price.rank&&!sport.rank;
    const guidance=$('live-guidance');
    const pick=price.advice?.[ctx.model.price||'auto'];
    const lead=activePost()-t;
    const candidate=available('price') && !ctx.multi && lead>120 && lead<=900 && pick?.ticket;
    guidance.classList.toggle('has-candidate',!!candidate);
    const reason=$('live-reason');
    const notes=$('live-why');
    notes.replaceChildren();
    reason.replaceChildren();
    if (ctx.multi) {
      reason.append(make('b','跨場'),make('span','只列全中機率'));
      notes.append(make('p','假設各關獨立，以各關機率相乘。未核實逐組賠率，不計估算回報、候選、安慰獎或特殊派彩。'));
    } else if (candidate) {
      const horse=ctx.single?ctx.races.get(ctx.event.legs[0]).horses[pick.ticket]:'';
      reason.append(make('b','候選'),make('span',[pick.ticket,horse,'現價 '+odds(pick.odds)].filter(Boolean).join('　')));
      notes.append(make('p',pick.count+' 個模型最低估算機率 '+value('price',pick.low)+'，最低估算回報 '+signed(pick.edge)+'。'));
    } else {
      const why=!available('price')?'有賠率線暫缺，停止篩選。':lead<=120?'距開跑不足兩分鐘，停止篩選。':
        pick?.why||'未有合資格候選。';
      reason.append(make('b','觀望'),make('span',why));
    }
    if (!ctx.multi) notes.append(make('p','只在開跑前 15 至 2 分鐘評估有賠率候選。各參與模型的機率和估算回報均須達 5%，另須核實盤口、時效及往績。首選與符合門檻的候選可不同。'));
    notes.append(make('p','打和賠率 = 1 ÷ 機率。估算回報率 = 機率 × 現價 − 1。999* 可能封頂，不作回報計算。無賠率線不參與候選篩選。'));
    if ($('live-ranking').open) showRanking();
  }
  const modelId=key=>'m:'+key;
  const isModel=id=>id.startsWith('m:');
  const columnLabel=id=>isModel(id)?ctx.snapshot.labels[line][id.slice(2)]||id.slice(2):
    id==='ticket'&&ctx.single?'馬匹':names[id];
  function columns() {
    if (mode==='models') {
      const keys=Object.keys(ctx.event[line].picks).filter(key=>available(line)&&ctx.event[line].picks[key]?.length);
      const current=activeKey(line);
      return [current,...keys.filter(key=>key!==current)].filter(Boolean).map(modelId);
    }
    if (mode==='price') {
      const fields=['price','odds','even','ev'];
      if (ctx.single) fields.push('market',ctx.selected==='WIN'?'pla':'win','jockey','draw');
      return fields;
    }
    return dual;
  }
  function arrayFor(book,id) {
    return isModel(id)?book[line].get(id.slice(2)):book[id]?.get(activeKey(id));
  }
  function calc(id,p,s,quote) {
    if (id==='gap') return positive(p)&&positive(s)?s-p:null;
    if (id==='odds') return quote;
    if (id==='even') return positive(p)?1/p:null;
    if (id==='ev') return positive(p)&&priced(quote)?p*quote-1:null;
  }
  function display(id,n) {
    if (n==null || n==='') return '—';
    if (id==='ev') return signed(n);
    if (id==='even') return even(n);
    if (id==='gap') return Math.abs(n)<.0005?'0.0':(n>0?'+':'')+(n*100).toFixed(1);
    if (['odds','win','pla'].includes(id)) return odds(n);
    if (id==='draw'||id==='jockey') return n;
    return ctx.probability(n);
  }
  const numOrder=a=>a.reduce((n,v)=>n*100+v,0);
  function sortList(rows,get) {
    const values=new Map(rows.map(i=>[i,get(i,order)]));
    return rows.sort((a,b)=>{
      const x=values.get(a), y=values.get(b);
      if (x==null || y==null) return Number(x==null)-Number(y==null);
      return (desc?-1:1)*(typeof x==='number'?x-y:String(x).localeCompare(String(y),'zh-HK',{numeric:true})) ||
        get(a,'ticket')-get(b,'ticket');
    });
  }
  function readFilter() {
    const input=$('live-numbers');
    const raw=input.value.trim();
    const tokens=raw?raw.split(/[\s,，、+＋→>-]+/).filter(Boolean):[];
    const selected=tokens.map(Number);
    const max=sizes[ctx.selected];
    const horses=ctx.races.get(ctx.event.legs[0]).horses;
    const valid=!raw || (tokens.length && tokens.every(v=>/^\d{1,2}$/.test(v)) &&
        tokens.length<=max && new Set(selected).size===selected.length && selected.every(n=>horses[n]));
    input.setAttribute('aria-invalid',String(!valid));
    const member=Number($('live-member').value);
    return {problem:valid?'':'請輸入最多 '+max+' 個不重複的出賽馬號。',
      active:!!(raw||member),
      match:ns=>valid && (!member||ns.includes(member)) && selected.every((n,i)=>isOrdered()?ns[i]===n:ns.includes(n))};
  }
  function singleRows(filter) {
    const b=books[0], p=arrayFor(b,'price'), s=arrayFor(b,'sport');
    const ids=[];
    for (let i=0;i<b.tickets.length;i++) if (!filter.active || filter.match(b.numbers[i])) ids.push(i);
    const get=(i,id)=>{
      if (id==='ticket') return numOrder(b.numbers[i]);
      if (id==='price') return p?.[i];
      if (id==='sport') return s?.[i];
      if (isModel(id)) return arrayFor(b,id)?.[i];
      if (['market','draw','jockey','win','pla'].includes(id)) return b.runners?.[b.tickets[i]]?.[id];
      return calc(id,p?.[i],s?.[i],b.odds?.[i]);
    };
    return {rows:sortList(ids,get), get, total:b.tickets.length, title:i=>b.tickets[i]};
  }
  // Until the on-demand file arrives, show only the published shortlist.
  // Missing tickets in one shortlist never inherit another line's probability.
  function shortRows(filter,cols) {
    const table=new Map();
    for (const id of [...new Set([...lines,...cols.filter(isModel)])]) {
      const picks=isModel(id)?ctx.event[line].picks[id.slice(2)]:ctx.results[id];
      if (!available(isModel(id)?line:id)) continue;
      for (const [key,p] of picks||[]) {
        if (!table.has(key)) table.set(key,{ticket:numOrder(key.match(/\d+/g).map(Number))});
        table.get(key)[id]=p;
      }
    }
    const get=(key,id)=>{
      const row=table.get(key);
      return row[id]??calc(id,row.price,row.sport,null);
    };
    const ids=[...table.keys()].filter(key=>!filter.active ||
      (!ctx.multi && filter.match(key.match(/\d+/g).map(Number))));
    return {rows:sortList(ids,get), get, total:table.size, title:key=>key};
  }
  function legChoices() {
    return books.map((b,i)=>{
      const ids=[];
      b.numbers.forEach((ns,j)=>{if (filters[i].every(no=>ns.includes(no))) ids.push(j);});
      return ids;
    });
  }
  // Top K products need at most K partial products and K entries per leg:
  // all probabilities are nonnegative, so a lower entry cannot outrank K higher ones.
  function acrossRows(choices) {
    let rows=[{legs:[],p:1}], total=1;
    for (const [i,indices] of choices.entries()) {
      const arr=arrayFor(books[i],order);
      if (!arr) return {rows:[],total:0};
      total*=indices.length;
      const list=indices.slice().sort((a,b)=>desc?arr[b]-arr[a]:arr[a]-arr[b]).slice(0,perPage);
      const next=[];
      for (const row of rows) for (const j of list) next.push({legs:[...row.legs,j],p:row.p*arr[j]});
      rows=next.sort((a,b)=>desc?b.p-a.p:a.p-b.p).slice(0,perPage);
    }
    const get=(row,id)=>{
      if (id==='gap') return calc('gap',get(row,'price'),get(row,'sport'));
      if (!isModel(id)&&!available(id)) return null;
      const p=row.legs.reduce((x,j,i)=>x*arrayFor(books[i],id)?.[j],1);
      return positive(p)?p:null;
    };
    return {rows,get,total,title:row=>row.legs.map((j,i)=>books[i].tickets[j]).join(' / ')};
  }
  function horseNames(no,ns) {
    return ns.map(n=>ctx.races.get(no).horses[n]||n).join(isOrdered()?' → ':'、');
  }
  function renderLegs(choices) {
    const pane=$('live-legs');
    const max=groupBase()==='WIN'?1:3;
    const wrap=make('div',null,'live-leg-grid');
    const head=make('div',null,'live-leg-head');
    const reset=make('button','清除篩選');
    reset.disabled=!filters.some(l=>l.length);
    reset.onclick=resetFilter;
    head.append(make('b','逐關篩選 · 每關最多 '+max+' 匹'),reset);
    for (const [i,no] of ctx.event.legs.entries()) {
      const race=ctx.races.get(no), b=books?.[i];
      const article=make('article');
      const title=make('h3','R'+no+'　'+race.name);
      title.append(make('time',ctx.clock(race.post)));
      article.append(title);
      for (const side of lines) {
        const values=b&&arrayFor(b,side);
        const best=values&&choices[i].reduce((a,j)=>a==null||values[j]>values[a]?j:a,null);
        const row=make('div',null,'live-leg-'+side);
        row.append(make('span',labels[side]),make('b',best!=null?b.tickets[best]:'—'),
          make('strong',best!=null?ctx.probability(values[best]):'—'));
        if (best!=null) row.append(make('small',horseNames(no,b.numbers[best])));
        article.append(row);
      }
      const numbers=make('div',null,'live-runners');
      for (const [key,name] of Object.entries(race.horses)) {
        const n=Number(key), chosen=filters[i].includes(n);
        const button=make('button',key);
        button.title=name;
        button.setAttribute('aria-label','第 '+no+' 場 '+key+' '+name);
        pressed(button,chosen);
        button.disabled=!b || (!chosen&&max>1&&filters[i].length>=max);
        button.onclick=()=>{
          if (rerenderIfExpired()) return;
          if (chosen) filters[i]=filters[i].filter(x=>x!==n);
          else filters[i]=max===1?[n]:[...filters[i],n];
          page=0;
          draw();
        };
        numbers.append(button);
      }
      article.append(numbers);
      wrap.append(article);
    }
    pane.replaceChildren(head,wrap);
  }
  function sortBy(id) {
    if (rerenderIfExpired()) return;
    desc=id===order?!desc:!['draw','ticket','jockey','even'].includes(id);
    order=id; page=0;
    draw();
  }
  function drawTable(data,cols,sortable) {
    const container=$('rankings'), x=container.scrollLeft, y=container.scrollTop;
    const {rows,get,title}=data;
    const pages=Math.ceil(rows.length/perPage);
    // A slow detail response must not move a user back to the first page.
    if (books) page=Math.max(0,Math.min(page,pages-1));
    const current=books?page:0;
    $('live-pages').hidden=pages<2;
    if (pages>1) {
      $('live-prev').disabled=current===0;
      $('live-next').disabled=current===pages-1;
      options($('live-page'),Array.from({length:pages},(_,i)=>[String(i),String(i+1)]),current);
    }
    const table=make('table',null,'live-table');
    table.setAttribute('aria-label',ctx.snapshot.pools[ctx.selected].name+' · '+$('list-label').textContent);
    const header=table.createTHead().insertRow();
    const mark=id=>isModel(id)?line:lines.includes(id)?id:'';
    for (const id of ['ticket',...cols]) {
      const label=columnLabel(id);
      const th=make('th',null,mark(id));
      th.scope='col';
      if (sortable.includes(id)) {
        const button=make('button',label+(id===order?(desc?' ↓':' ↑'):''));
        if (order===id) th.setAttribute('aria-sort',desc?'descending':'ascending');
        button.onclick=()=>sortBy(id);
        th.append(button);
      } else th.textContent=label;
      header.append(th);
    }
    const body=table.createTBody();
    for (const i of rows.slice(current*perPage,(current+1)*perPage)) {
      const row=body.insertRow();
      const label=title(i), key=row.insertCell();
      ctx.ticket(key,label,ctx.event);
      if (!ctx.single&&!ctx.multi) {
        key.append(make('div',horseNames(ctx.event.legs[0],label.match(/\d+/g)),'live-members'));
      }
      for (const id of cols) {
        const cell=row.insertCell(), n=get(i,id);
        cell.textContent=display(id,n);
        const side=mark(id);
        if (side) {
          const model=isModel(id)?id.slice(2):activeKey(side);
          cell.className=side;
          if (available(side)&&ctx.event[side].picks[model]?.[0]?.[0]===label) cell.classList.add('top');
        } else if (id==='ev' && n>0) cell.className='live-positive';
      }
    }
    container.replaceChildren(table);
    container.className=mode+(ctx.multi?' grouped':'');
    container.dataset.rows=String(rows.length);
    container.scrollLeft=x; container.scrollTop=y;
  }
  function draw() {
    if (!ctx || rerenderIfExpired()) return;
    const has=lines.some(available);
    const both=lines.every(available);
    const same=both && ctx.results.price[0][0]===ctx.results.sport[0][0];
    const multi=ctx.multi;
    const combo=!multi&&!ctx.single;
    const member=$('live-member'), input=$('live-numbers');
    $('live-tools').hidden=!has;
    $('live-legs').hidden=!multi||!has;
    $('live-pages').hidden=true;
    $('live-loading').hidden=!!books||!has;
    set('live-loading',books?'':error||(pending?'正在同步完整組合…':'目前只顯示本機摘要。'));
    if (!has) {
      set('list-label','雙線排名');
      set('legend','等待有效預測');
      set('verdict','');
      $('rankings').replaceChildren();
      $('live-legs').replaceChildren();
      return;
    }
    if (!available('price') || multi) {
      if (mode==='price') mode='dual';
    }
    if (!available(line)) line=available('sport')?'sport':'price';
    set('list-label',mode==='dual'?(multi?'全中機率':'雙線排名'):mode==='price'?'賠率分析':'模型比較');
    set('verdict',both?(same?'首選一致':'首選不同'):'僅'+labels[line]+'線');
    $('verdict').classList.toggle('diff',both&&!same);
    all('[data-live-mode]',node=>{
      node.hidden=node.dataset.liveMode==='price'&&(multi||!available('price'));
      pressed(node,node.dataset.liveMode===mode);
    });
    $('live-model-lines').hidden=mode!=='models';
    all('[data-live-line]',node=>{
      node.disabled=!available(node.dataset.liveLine);
      pressed(node,node.dataset.liveLine===line);
    });
    $('live-filter').hidden=!combo;
    member.hidden=input.hidden=$('live-reset').hidden=!combo;
    if (combo) {
      const field=ctx.races.get(ctx.event.legs[0]).horses;
      options(member,[['','所有馬匹'],...Object.entries(field).map(([no,name])=>[no,'包含 '+no+' '+name])],
        field[member.value]?member.value:'');
      input.placeholder=(isOrdered()?'依次':'不限序')+'　'+[1,3,8,6].slice(0,sizes[ctx.selected]).join(' ');
    }
    const filter=combo?readFilter():{active:multi&&filters.some(leg=>leg.length)};
    $('live-reset').disabled=!filter.active;
    const cols=columns();
    const sortable=multi?cols.filter(id=>isModel(id)||available(id)):['ticket',...cols].filter(id=>
      !lines.includes(id)?id!=='gap'||both:available(id));
    if (!sortable.includes(order)) {
      order=sortable.find(id=>isModel(id)||lines.includes(id))||sortable[0];
      desc=true;
    }
    options($('live-sort'),sortable.map(id=>[id,columnLabel(id)]),order);
    set('live-dir',desc?'↓':'↑');
    $('live-dir').title=desc?'由高至低':'由低至高';
    const choices=multi&&books?legChoices():null;
    if (multi) renderLegs(choices);
    else $('live-legs').replaceChildren();
    const data=!books?shortRows(filter,cols):multi?acrossRows(choices):singleRows(filter);
    const count=data.rows.length;
    const prefix=multi&&data.total>count?(desc?'首 ':'末 ')+count+' / ':count!==data.total?count+' / ':'';
    set('live-size',prefix+data.total.toLocaleString('en-US')+(ctx.single?' 匹':' 組'));
    if (count) drawTable(data,cols,sortable);
    else {
      const msg=filter.problem||(!books&&filter.active?'詳情同步後可查看完整篩選結果。':'未有符合條件的組合。');
      $('rankings').replaceChildren(make('p',msg,'live-no-match'));
      $('rankings').dataset.rows='0';
    }
    const notes=[ctx.rule];
    if (mode==='dual'&&both) notes.push('差距 = 無賠率 − 有賠率（百分點）');
    if (mode==='price') notes.push('只按有賠率線估算回報率，999* 不計。市場勝率僅指獨贏。');
    if (mode==='models') notes.push('左右滑動比較各模型，點欄名排序。');
    if (combo) notes.push((isOrdered()?'由第一名起依次輸入':'輸入要包含的馬號')+'，用空格分隔。');
    if (filter.active) notes.push('篩選只影響下方詳情，頂部首選不變。');
    if (!books) notes.push('「—」為暫缺或未列入摘要。');
    set('legend',notes.join(' · '));
  }
  function resetFilter() {
    if (rerenderIfExpired()) return;
    page=0;
    filters=ctx.event.legs.map(()=>[]);
    $('live-member').value='';
    $('live-numbers').value='';
    draw();
  }
  function changePage(n) {
    if (rerenderIfExpired()) return;
    page=n;
    draw();
    $('rankings').scrollTop=0;
    const rect=$('rankings').getBoundingClientRect();
    if (rect.top<64) window.scrollBy(0,rect.top-68);
  }
  function update(next) {
    const key=[next.snapshot.date,next.snapshot.venue,next.selected,...next.event.legs].join('|');
    const changed=key!==eventId;
    ctx=next;
    if (changed) {
      eventId=key;
      if ($('live-ranking').open) $('live-ranking').close();
      $('live-rank-body').replaceChildren();
      $('live-numbers').value='';
      $('live-member').value='';
      $('rankings').scrollLeft=$('rankings').scrollTop=0;
      filters=next.event.legs.map(()=>[]);
      page=0;
    }
    const revision=[key,next.snapshot.published,...lines.map(available)].join('|');
    const keep=!changed && revision!==resource && !!books &&
      lines.every(side=>available(side)===(books[0][side].size>0)) &&
      lines.every(side=>!available(side)||books.every(b=>b[side].has(activeKey(side)))) &&
      now()<validThrough && !document.hidden && !$('live-view').hidden;
    if (revision!==resource) {
      invalidate();
      resource=revision;
    }
    summary();
    load();
    if (keep && pending) {
      // Retain the previous table, identified as such, only within its own
      // validity window and only until this revision's details arrive.
      $('live-loading').hidden=false;
      set('live-loading','詳情正在更新，表格暫留上次有效資料。');
      const id=request;
      setTimeout(()=>{if (id===request&&pending) draw();},Math.max(0,(validThrough-now())*1000));
    } else draw();
  }
  $('live-rank-button').onclick=()=>{
    if (rerenderIfExpired()) return;
    rankLine=ctx.event.price.rank?'price':'sport';
    showRanking();
    $('live-ranking').showModal();
    $('live-ranking').scrollTop=0;
  };
  $('live-rank-close').onclick=()=>$('live-ranking').close();
  $('live-ranking').onclick=e=>{if (e.target===$('live-ranking')) $('live-ranking').close();};
  all('[data-live-rank]',b=>b.onclick=()=>{rankLine=b.dataset.liveRank;showRanking();});
  all('[data-live-mode]',b=>b.onclick=()=>{
    mode=b.dataset.liveMode; page=0;
    $('rankings').scrollLeft=$('rankings').scrollTop=0;
    draw();
  });
  all('[data-live-line]',b=>b.onclick=()=>{
    line=b.dataset.liveLine; order=''; page=0;
    $('rankings').scrollLeft=$('rankings').scrollTop=0;
    draw();
  });
  $('live-reset').onclick=resetFilter;
  $('live-member').onchange=$('live-numbers').oninput=()=>{page=0;draw();};
  $('live-sort').onchange=e=>sortBy(e.target.value);
  $('live-dir').onclick=()=>sortBy(order);
  $('live-prev').onclick=()=>changePage(page-1);
  $('live-next').onclick=()=>changePage(page+1);
  $('live-page').onchange=e=>changePage(Number(e.target.value));
  return Object.freeze({clear,update});
})();
