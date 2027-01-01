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
  const idle = 15*60*1000;
  function cadence(t) {
    let lead=Infinity;
    for (const race of races.values()) if (race.post>t) lead=Math.min(lead,race.post-t);
    return lead<=615?3000:lead<=4500?10000:25000;
  }
  let snapshot=null, selected='WIN', current='', model={price:'',sport:''};
  let generation=0, busy=false, lastActivity=0, lastFetch=0, boundary=0, warning='';
  let races=new Map(), follow=true;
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
    window.pitchShell?.clear();
    if ($('#pools').open) $('#pools').close();
    window.vault?.lock();
    window.liveDetail?.clear();
    window.mobileSections?.clear();
    snapshot=null;
    races.clear();
    current=warning='';
    follow=true;
    selected='WIN';
    model={price:'',sport:''};
    boundary=0;
    for (const key of ['live-count','sync','venue','date','notice','strip','pool-name','pool-list','empty','race-title','track',
                        'post span','pair','list-label','verdict','rankings','legend','stamp']) $('#'+key).replaceChildren();
    showingPassword(false);
    loading(false);
    $('#password').value='';
    $('#unlock-note').textContent=note;
    $('#live-route').hidden=true;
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
  function activity() {
    if(snapshot&&!expired()) lastActivity=Date.now();
  }
  async function retrieve(first,manual=false) {
    if (busy || (!first && (!snapshot || expired()))) return;
    const token=generation;
    lastFetch=Date.now();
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
      if (!first && snapshot.published>d.published) return;
      if (first || snapshot.published!==d.published) {
        if (d.date!==snapshot?.date || d.venue!==snapshot?.venue) {
          current='';
          follow=true;
        }
        snapshot=d;
        races=new Map(d.races.map(r=>[r.no,r]));
        if (first) lastActivity=Date.now();
        warning='';
        $('#gate').hidden=true;
        $('#screen').hidden=false;
        window.mobileSections?.update(snapshot);
        render(first);
        if (first) window.scrollTo(0,0);
      } else {
        warning='';
        notice();
      }
      // The two encrypted football parts can change between race publications.
      window.pitchShell?.update(d.library,activity,manual);
    } catch (err) {
      if (token!==generation) return;
      const message=err instanceof Error ? err.message : '載入失敗，請稍後重試。';
      if (first || err?.code==='KEY_CHANGED') lock(message);
      else {
        warning=message;
        window.pitchShell?.offline();
        notice();
      }
    } finally {
      if (token===generation) loading(false);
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
  function fresh(data,t) {
    return data.until>t && data.at>0 && data.at<=t+5 && snapshot?.published<=t+5 && snapshot?.next+90>t;
  }
  function lineView(event,line,t) {
    const data=event[line], key=model[line]||data.auto;
    const names=snapshot.labels[line];
    let card=$('#pair .pick.'+line);
    if (!card) {
      card=$('#line').content.firstElementChild.cloneNode(true);
      $('#pair').append(card);
    }
    card.classList.remove('waiting');
    card.querySelector('.leader').replaceChildren();
    card.querySelector('.probability').textContent='';
    card.querySelector('.live-metric').textContent='';
    card.classList.add(line);
    card.querySelector('h3').textContent=labels[line];
    card.querySelector('.selection').textContent=model[line]?'手動':'自動';
    const pick=card.querySelector('.leader');
    const control=card.querySelector('select');
    const selectedName=names[key]||'等待模型';
    control.setAttribute('aria-label',labels[line]+'模型');
    const signature=JSON.stringify([data.auto,Object.keys(data.picks),names]);
    if (control.dataset.options!==signature) {
      control.dataset.options=signature;
      control.replaceChildren();
      control.append(new Option('自動'+(data.auto?' · '+names[data.auto]:''),''));
      for (const [id,name] of Object.entries(names)) {
        const unavailable=!data.picks[id]?.length;
        const option=new Option(name+(unavailable?' · 暫缺':''),id);
        option.disabled=unavailable;
        control.append(option);
      }
    }
    if (control.value!==model[line]) control.value=model[line];
    card.querySelector('.choose span').textContent=selectedName;
    control.onchange=()=>{
      model[line]=control.value;
      render(false);
    };
    const stale=data.until>0 && !(t<data.until);
    const valid=fresh(data,t);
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
    return rows;
  }
  function eventLeaders(event,t) {
    const picks={};
    for (const line of Object.keys(labels)) {
      const d=event[line];
      if (!fresh(d,t)) continue;
      boundary=Math.min(boundary,d.until);
      picks[line]=d.picks[model[line]||d.auto]?.[0];
    }
    return picks;
  }
  function compactTicket(key) {
    return key?.replace(/ +/g,'')||'—';
  }
  function render(centre) {
    const d=snapshot, t=now();
    const previousDay=hkToday()!==instant(d.published).slice(0,10);
    $('#sync').textContent=clock(d.published,true);
    if(!window.pitchShell?.active)$('#refresh').setAttribute('aria-label','上次發布 '+clock(d.published,true)+'，重新整理');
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
    const chosen=events.find(e=>eventId(e)===current);
    if (!chosen) follow=true;
    const active=follow?events[0]:chosen;
    const strip=$('#strip');
    const scroll=strip.scrollLeft;
    strip.replaceChildren();
    $('#live-route').hidden=!active;
    $('#empty').hidden=!!active;
    $('#event').hidden=!active;
    $('#strip').hidden=!active;
    if (!active) {
      window.liveDetail.clear();
      for (const id of ['pair','rankings','verdict','legend','race-title','track','post span','live-count']) $('#'+id).replaceChildren();
      $('#empty').replaceChildren(el('h2',stale?'等待有效更新':'暫無可查看場次'),
        el('p',stale?'請確認本機正在運行，稍後重新整理。':d.message||'請查看其他彩池，或等候新場次。'));
      return;
    }
    const moved=eventId(active)!==current;
    current=eventId(active);
    const multi=active.legs.length>1;
    let priceCount=0,sportCount=0,disagree=0;
    for (const event of events) {
      const post=races.get(event.legs[0]).post;
      boundary=Math.min(boundary,post);
      const button=el('button');
      button.setAttribute('aria-pressed',String(active===event));
      button.append(el('b',raceName(event)),el('span',clock(post)));
      const picks=eventLeaders(event,t);
      if (picks.price) priceCount++;
      if (picks.sport) sportCount++;
      if (picks.price&&picks.sport&&picks.price[0]!==picks.sport[0]) {
        disagree++;
        button.classList.add('live-diff');
      }
      if (!multi) {
        for (const key of Object.keys(labels)) {
          const title=compactTicket(picks[key]?.[0]);
          const text=singleHorse() ? races.get(event.legs[0])?.horses[title]||title : title;
          const item=el('small',text,'strip-'+key);
          item.title=labels[key]+' · '+text+(picks[key]?' '+probability(picks[key][1]):'');
          button.append(item);
        }
      }
      button.onclick=()=>{follow=false;current=eventId(event);render(true);};
      strip.append(button);
    }
    $('#live-count').textContent='有賠率 '+priceCount+' · 無賠率 '+sportCount+(disagree?' · 分歧 '+disagree:'');
    $('#live-follow').setAttribute('aria-pressed',String(follow));
    const target=strip.querySelector('[aria-pressed=true]');
    if (centre||moved) {
      const offset=target.getBoundingClientRect().left-strip.getBoundingClientRect().left;
      strip.scrollLeft+=offset-(strip.clientWidth-target.offsetWidth)/2;
    } else strip.scrollLeft=scroll;
    const race=races.get(active.legs[0]);
    for (const span of [120,900]) if (race.post-span>t) boundary=Math.min(boundary,race.post-span);
    $('#race-title').textContent=multi?raceName(active):'第 '+race.no+' 場　'+race.name;
    $('#track').textContent=multi?pool.name+' · '+rules[selected]:race.track;
    $('#post span').textContent=(multi?'首關 ':'')+clock(race.post);
    const results={};
    for (const line of Object.keys(labels)) results[line]=lineView(active,line,t);
    window.liveDetail.update({
      snapshot:d,races,event:active,results,selected,
      rule:rules[selected], single:singleHorse(), multi, model:{...model},
      dateTag,clock,probability, ticket, fresh, el, refresh:()=>render(false)
    });
  }
  const hkToday=()=>instant(now()).slice(0,10);
  $('#unlock').onsubmit=e=>{e.preventDefault();retrieve(true);};
  $('#reveal').onclick=()=>showingPassword($('#password').type==='password');
  $('#lock').onclick=()=>lock();
  $('#live-follow').onclick=()=>{follow=true;render(true);};
  $('#refresh').onclick=()=>retrieve(false,true);
  $('#pool').onclick=()=>{poolList();$('#pools').showModal();};
  $('#dismiss').onclick=()=>$('#pools').close();
  $('#pools').onclick=e=>{if(e.target===$('#pools'))$('#pools').close();};
  for (const event of ['pointerdown','keydown','touchstart','wheel']) {
    document.addEventListener(event,activity,{passive:true,capture:true});
  }
  window.addEventListener('pagehide',()=>lock());
  window.addEventListener('pace-show-live',()=>{if(snapshot && !expired()) render(false);});
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden && snapshot && !expired()) {
      render(false);
      retrieve(false);
    }
  });
  setInterval(()=>{
    if (!snapshot || expired()) return;
    const t=now();
    if (t>=boundary) render(false);
    if (!document.hidden && !busy && Date.now()-lastFetch>=cadence(t)) retrieve(false);
  },1000);
})();
