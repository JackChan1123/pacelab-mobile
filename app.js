'use strict';
// Presentation only. All ticket lists and model choices arrive in display order.
(() => {
  const $ = selector => document.querySelector(selector);
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const labels = {price:'有賠率', sport:'無賠率'};
  const pools = [
    ['單場', ['WIN','PLA','QIN','QPL','FCT','TRI','TCE','QTT','FF']],
    ['跨場', ['DBL','TBL','DTR','TTR']]
  ];
  const rules = {
    WIN:'頭馬', PLA:'入位', QIN:'前二不限序', QPL:'兩匹入前三', FCT:'依次前二',
    TRI:'前三不限序', TCE:'依次前三', QTT:'依次前四', FF:'前四不限序',
    DBL:'兩關頭馬', TBL:'三關頭馬', DTR:'兩關前三', TTR:'三關前三'
  };
  const instant = n => new Date((n+28800)*1000).toISOString();
  const clock = (n, seconds=false) => n>0 ? instant(n).slice(11,seconds?19:16) : '—';
  const dateTag = n => instant(n).slice(5,10).replace('-','/');
  const probability = p => {
    if (p===undefined) return '—';
    if (p<1e-9) return '<0.0000001%';
    return (100*p).toFixed(p>=.1 ? 1 : p>=.001 ? 2 : 2-Math.floor(Math.log10(100*p)))+'%';
  };
  const eventId = event => event.legs.join('-');
  const raceName = event => event.legs.map(n=>'R'+n).join(' · ');
  const now = () => Date.now()/1000;
  const idle = 15*60*1000, cadence = 25000;
  let snapshot=null, selected='WIN', current='', sorting='price', model={price:'',sport:''};
  let generation=0, busy=false, lastActivity=0, lastFetch=0, boundary=0, warning='';
  let races=new Map();
  function showingPassword(show) {
    $('#password').type=show?'text':'password';
    $('#reveal').setAttribute('aria-pressed',String(show));
    $('#reveal').setAttribute('aria-label',show?'隱藏密碼':'顯示密碼');
  }
  function loading(value) {
    busy=value;
    $('#refresh').disabled=value;
    $('#unlock-button').disabled=value;
    $('#password').disabled=value;
    $('#reveal').disabled=value;
    $('#unlock-button span').textContent=value?'正在解鎖…':'解鎖查看';
  }
  function lock(note='') {
    generation++;
    $('#screen').hidden=true;
    if ($('#pools').open) $('#pools').close();
    window.vault?.lock();
    snapshot=null;
    races.clear();
    current=warning='';
    selected='WIN';
    model={price:'',sport:''};
    sorting='price';
    boundary=0;
    for (const key of ['sync','venue','date','notice','strip','pool-name','pool-list','empty','race-title','track',
                        'post span','pair','list-label','verdict','rankings','legend','stamp']) $('#'+key).replaceChildren();
    showingPassword(false);
    loading(false);
    $('#password').value='';
    $('#unlock-note').textContent=note;
    $('#gate').hidden=false;
  }
  function notice() {
    const node=$('#notice');
    node.textContent=[warning,snapshot.message,now()>=snapshot.next+90?'資料已過期，暫停顯示預測。':''].filter(Boolean).join('　');
    node.hidden=!node.textContent;
  }
  function expired() {
    if (snapshot && Date.now()-lastActivity>=idle) {
      lock('已自動鎖定，請重新輸入密碼。');
      return true;
    }
    return false;
  }
  async function retrieve(first) {
    if (busy || (!first && (!snapshot || expired()))) return;
    const token=generation;
    let request;
    try {
      if (!window.vault) throw new Error('未能載入解鎖功能，請重新載入頁面。');
      if (first) {
        $('#unlock-note').textContent='';
        request=window.vault.unlock($('#password').value);
        $('#password').value='';
        showingPassword(false);
      } else request=window.vault.refresh();
      loading(true);
      const d=await request;
      if (token!==generation || expired()) return;
      if (first || snapshot.published!==d.published) {
        if (d.date!==snapshot?.date || d.venue!==snapshot?.venue) current='';
        snapshot=d;
        races=new Map(d.races.map(r=>[r.no,r]));
        if (first) lastActivity=Date.now();
        warning='';
        $('#gate').hidden=true;
        $('#screen').hidden=false;
        render(true);
        if (first) window.scrollTo(0,0);
      } else {
        warning='';
        notice();
      }
    } catch (err) {
      if (token!==generation) return;
      const message=err instanceof Error ? err.message : '載入失敗，請稍後重試。';
      if (first) lock(message);
      else {
        warning=message;
        notice();
      }
    } finally {
      if (token===generation) {
        loading(false);
        lastFetch=Date.now();
      }
    }
  }
  function choosePool(key) {
    if (selected!==key) {
      const from=snapshot.pools[selected]?.events.find(e=>eventId(e)===current);
      const matches=snapshot.pools[key].events;
      if (from) {
        const next=matches.find(e=>eventId(e)===current) || matches.find(e=>e.legs[0]===from.legs[0]) ||
                   matches.find(e=>e.legs.includes(from.legs[0]));
        current=next?eventId(next):'';
      }
      selected=key;
      render(true);
    }
    $('#pools').close();
  }
  function poolList() {
    const menu=$('#pool-list');
    menu.replaceChildren();
    for (const [title,keys] of pools) {
      const group=el('div');
      for (const key of keys) {
        const pool=snapshot.pools[key];
        if (!pool) continue;
        const button=el('button',pool.name);
        button.setAttribute('aria-pressed',String(selected===key));
        button.append(el('small',rules[key]));
        button.onclick=()=>choosePool(key);
        group.append(button);
      }
      if (group.childElementCount) menu.append(el('h3',title),group);
    }
  }
  const singleHorse = () => selected==='WIN' || selected==='PLA';
  function ticket(node,key,event) {
    if (singleHorse()) {
      node.append(el(node.tagName==='TD'?'small':'strong',key));
      node.append(el('span',races.get(event.legs[0]).horses[key]||'','horse'));
    } else if (event.legs.length===1) {
      node.append(el('span',key));
    } else {
      key.split(' / ').forEach((leg,i)=>{
        const item=el('span',null,'leg');
        item.append(el('i','R'+event.legs[i]),el('span',leg));
        node.append(item);
      });
    }
  }
  function lineView(event,line,t) {
    const data=event[line], key=model[line]||data.auto;
    const names=snapshot.labels[line];
    const card=$('#line').content.firstElementChild.cloneNode(true);
    card.classList.add(line);
    card.querySelector('h3').textContent=labels[line];
    card.querySelector('.selection').textContent=model[line]?'手動':'自動';
    const pick=card.querySelector('.leader');
    const control=card.querySelector('select');
    const selectedName=names[key]||'等待模型';
    control.setAttribute('aria-label',labels[line]+'模型');
    control.append(new Option('自動'+(data.auto?' · '+names[data.auto]:''),''));
    for (const [id,name] of Object.entries(names)) {
      const unavailable=!data.picks[id]?.length;
      const option=new Option(name+(unavailable?' · 暫缺':''),id);
      option.disabled=unavailable;
      control.append(option);
    }
    control.value=model[line];
    card.querySelector('.choose span').textContent=selectedName;
    control.onchange=()=>{
      model[line]=control.value;
      render(false);
    };
    const stale=data.until>0 && !(t<data.until);
    const valid=data.until>t && data.at>0 && data.at<=t+5 && snapshot.published<=t+5 && snapshot.next+90>t;
    const rows=(valid && data.picks[key])||[];
    if (rows.length) {
      ticket(pick,rows[0][0],event);
      const text=probability(rows[0][1]);
      const rate=card.querySelector('.probability');
      rate.textContent=text;
      rate.classList.toggle('narrow',text.length>7);
      boundary=Math.min(boundary,data.until);
    } else {
      card.classList.add('waiting');
      pick.textContent=stale?'資料已過期':!valid?(data.message||'等待更新'):
        model[line]?'所選模型暫缺，請切換模型':'自動模型暫缺';
    }
    const time=data.at?(line==='price'?'取盤 ':'排位 ')+clock(data.at,true):'';
    const message=rows.length&&(!model[line] || data.message==='往績更新中')?data.message:'';
    card.querySelector('.seen').textContent=[time,message].filter(Boolean).join(' · ');
    $('#pair').append(card);
    return rows;
  }
  function table(event,results) {
    const multi=event.legs.length>1;
    const price=results.price, sport=results.sport;
    const box=$('#rankings');
    box.replaceChildren();
    const visible=price.length||sport.length;
    $('.comparison').hidden=!visible;
    if (!visible) return;
    const same=price[0]?.[0]===sport[0]?.[0];
    const both=price.length && sport.length;
    $('#verdict').textContent=both?(same?'首選相同':'首選不同'):'僅一線可用';
    $('#verdict').classList.toggle('diff',!!both&&!same);
    $('#list-label').textContent=singleHorse()?'逐馬機率':'組合排名';
    const table=el('table');
    table.setAttribute('aria-label',$('#list-label').textContent);
    const first=results[sorting].length?sorting:price.length?'price':'sport';
    const other=first==='price'?'sport':'price';
    const head=table.createTHead().insertRow();
    head.append(el('th',singleHorse()?'馬號及馬名':multi?'各關馬號':rules[selected]));
    const values={price:new Map(price),sport:new Map(sport)};
    for (const line of Object.keys(labels)) {
      const th=el('th');
      th.setAttribute('aria-sort',first===line?'descending':'none');
      const button=el('button',labels[line]+(first===line?' ↓':''));
      button.setAttribute('aria-label','按'+labels[line]+'機率排序');
      button.disabled=!results[line].length;
      button.onclick=()=>{sorting=line;tableView();};
      th.append(button);
      head.append(th);
    }
    function tableView() { render(false); }
    const body=table.createTBody();
    // Preserve each supplied list's order. Never manufacture a missing probability.
    const keys=new Set([...values[first].keys(),...values[other].keys()]);
    for (const key of keys) {
      const row=body.insertRow();
      ticket(row.insertCell(),key,event);
      for (const line of Object.keys(labels)) {
        const cell=row.insertCell();
        cell.textContent=probability(values[line].get(key));
        if (key===results[line][0]?.[0]) cell.className='top '+line;
      }
    }
    box.append(table);
    $('#legend').textContent='點選欄名切換排序。'+(singleHorse()?'底色標示各線首選。':
      '合併兩線各自前 '+(multi?'5':'10')+' 名。「—」表示未列入該線資料。');
  }
  function render(centre) {
    const d=snapshot, t=now();
    const previousDay=hkToday()!==instant(d.published).slice(0,10);
    $('#sync').textContent=clock(d.published,true);
    $('#refresh').setAttribute('aria-label','上次發布 '+clock(d.published,true)+'，重新整理');
    $('#stamp').textContent=(previousDay?dateTag(d.published)+' ':'')+clock(d.published,true)+' 發布 · 香港時間';
    $('#venue').textContent=({ST:'沙田 · 即場預測',HV:'跑馬地 · 即場預測'})[d.venue]||'即場預測';
    $('#date').textContent=d.date?d.date.replace(/-/g,' / '):'香港賽馬';
    const pool=d.pools[selected];
    $('#pool-name').textContent=pool.name;
    $('#pool').setAttribute('aria-label','選擇彩池，現為'+pool.name);
    notice();
    const stale=t>=d.next+90 || d.published>t+5;
    boundary=stale ? Infinity : d.next+90;
    const events=stale?[]:pool.events.filter(e=>e.legs.length && e.legs.every(n=>races.get(n)?.post>t));
    const active=events.find(e=>eventId(e)===current)||events[0];
    const strip=$('#strip');
    const scroll=strip.scrollLeft;
    strip.replaceChildren();
    $('#pair').replaceChildren();
    $('#rankings').replaceChildren();
    $('#empty').hidden=!!active;
    $('#event').hidden=!active;
    $('#strip').hidden=!active;
    if (!active) {
      $('#empty').replaceChildren(el('h2',stale?'等待有效更新':'暫無可查看場次'),
        el('p',stale?'請確認本機正在運行，稍後重新整理。':d.message||'請查看其他彩池，或等候新場次。'));
      return;
    }
    const moved=eventId(active)!==current;
    current=eventId(active);
    for (const event of events) {
      const post=races.get(event.legs[0]).post;
      boundary=Math.min(boundary,post);
      const button=el('button');
      button.setAttribute('aria-pressed',String(active===event));
      button.append(el('b',raceName(event)),el('span',clock(post)));
      button.onclick=()=>{current=eventId(event);render(true);};
      strip.append(button);
    }
    const target=strip.querySelector('[aria-pressed=true]');
    if (centre||moved) {
      const offset=target.getBoundingClientRect().left-strip.getBoundingClientRect().left;
      strip.scrollLeft=offset-(strip.clientWidth-target.offsetWidth)/2;
    } else strip.scrollLeft=scroll;
    const multi=active.legs.length>1;
    const race=races.get(active.legs[0]);
    $('#race-title').textContent=multi?raceName(active):'第 '+race.no+' 場　'+race.name;
    $('#track').textContent=multi?pool.name+' · '+rules[selected]:race.track;
    $('#post span').textContent=(multi?'首關 ':'')+clock(race.post);
    const results={};
    for (const line of Object.keys(labels)) results[line]=lineView(active,line,t);
    table(active,results);
  }
  const hkToday=()=>instant(now()).slice(0,10);
  $('#unlock').onsubmit=e=>{e.preventDefault();retrieve(true);};
  $('#reveal').onclick=()=>showingPassword($('#password').type==='password');
  $('#lock').onclick=()=>lock();
  $('#refresh').onclick=()=>retrieve(false);
  $('#pool').onclick=()=>{poolList();$('#pools').showModal();};
  $('#dismiss').onclick=()=>$('#pools').close();
  $('#pools').onclick=e=>{if(e.target===$('#pools'))$('#pools').close();};
  for (const event of ['pointerdown','keydown','touchstart','wheel']) {
    document.addEventListener(event,()=>{
      if (snapshot&&!expired()) lastActivity=Date.now();
    },{passive:true,capture:true});
  }
  window.addEventListener('pagehide',()=>lock());
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden && snapshot && !expired()) {
      render(false);
      retrieve(false);
    }
  });
  setInterval(()=>{
    if (!snapshot || expired() || document.hidden) return;
    if (now()>=boundary) render(false);
    if (!busy && Date.now()-lastFetch>=cadence) retrieve(false);
  },1000);
})();
