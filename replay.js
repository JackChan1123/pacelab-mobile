'use strict';
// Presentation only. Every forecast, price, ROI, and candidate was evaluated
// on the Mac from the recorded snapshot. The phone only selects a time.
window.paceReplay=(()=>{
  let mounted=null;
  const el=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text!=null)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const clock=(n,seconds=true)=>new Date(n*1000+28800000).toISOString().slice(11,seconds?19:16);
  const remain=s=>{
    const n=Math.max(0,Math.round(s.post-s.at));
    return Math.floor(n/60)+'分'+String(n%60).padStart(2,'0')+'秒';
  };
  const percent=p=>p==null?'—':p<1e-9?'<0.0000001%':
    (100*p).toFixed(p>=.001?2:Math.max(3,2-Math.floor(Math.log10(p*100))))+'%';
  const signed=p=>p==null?'—':(p<0?'−':'+')+(Math.abs(p)*100).toFixed(1)+'%';
  const odds=p=>p==null?'—':p===999?'999*':p<10?p.toFixed(1):String(p);
  const dayLabel=day=>day.slice(0,10).replaceAll('-',' / ')+'　'+(day.endsWith('ST')?'沙田':'跑馬地');
  const sources=race=>{
    const seen=new Set(race.samples.map(s=>s.source));
    return seen.size>1?'部分重算':seen.has('live')?'賽前保存':'事後重算';
  };
  const press=(btn,active)=>btn.setAttribute('aria-pressed',String(active));
  const button=(text,action,cls)=>{
    const btn=el('button',text,cls);
    btn.type='button';
    btn.onclick=action;
    return btn;
  };
  function selector(text,cls) {
    const label=el('label',null,cls),select=el('select');
    label.append(el('span',text),select);
    return [label,select];
  }
  function group(text,buttons) {
    const g=el('div',null,'pr-segment');
    g.setAttribute('role','group');
    g.setAttribute('aria-label',text);
    g.append(...buttons);
    return g;
  }
  const describe=(s,nos)=>{
    if(!nos)return ['—',''];
    if(nos.startsWith('='))return [nos==='=multi'?'並列首選':'並列 '+nos.slice(1)+' 項',''];
    if(nos.startsWith('R'))return [nos.split(' / ').join('\n'),''];
    const names=nos.split(/ [→+] /).map(no=>s.horses[no]||'');
    return [nos,names.join(nos.includes('→')?' → ':' + ')];
  };
  const pick=(s,nos)=>describe(s,nos).filter(Boolean).join('　');
  const partial=code=>['lost','missing','paused','offline','stale'].includes(code);
  function screening(s,row) {
    const [,,,,,code,a,quote,edge]=row;
    switch(code) {
      case 'candidate':return ['候選 '+pick(s,a),'當時賠率 '+odds(quote)+' · 最低估算回報 '+signed(edge)];
      case 'early':return ['觀望',clock(s.post-900,false)+' 才開始篩選候選'];
      case 'wait':return ['等待新盤','須收到最後 15 分鐘內的新盤'];
      case 'low':return ['無合資格組合','最高保守機率 '+percent(a)+'，低於 5%'];
      case 'lost':return ['無法判斷','當時的組合賠率未保存'];
      case 'prob':return ['只列機率','未核實全池組合賠率'];
      case 'multi':return ['只列機率','假設各關獨立，僅計全中'];
      case 'none':return ['觀望','沒有選項同時達到兩項門檻'];
      case 'tie':return ['觀望','多個候選並列'];
      case 'closed':return ['暫停','已到篩選截止時間'];
      case 'offline':return ['暫停','當時未能核對連線'];
      case 'stale':return ['暫停','當時報價已過期'];
      case 'history':return ['觀望','往績尚未核齊'];
      case 'lag':return ['觀望','欠同名單的 15 分鐘前報價'];
      case 'missing':return ['暫缺','模型或彩池資料不足'];
      default:return ['暫停','未能核對當時的資料'];
    }
  }
  function card(data,s,row) {
    const [code,nos,p,q,roi,state]=row;
    const item=el('article',null,'pr-item');
    const [main,names]=describe(s,nos);
    const lead=el('div',null,'pr-lead');
    lead.append(el('h3',data.pools[code]),el('b',main),el('strong',percent(p)));
    item.append(lead);
    if(names)item.append(el('p',names,'pr-names'));
    const prices=el('div',null,'pr-prices');
    const pairs=[['首選賠率',odds(q)],['打和賠率',p?(1/p).toFixed(2):'—'],['估算 ROI',signed(roi)]];
    for(const [name,value] of pairs){
      const column=el('div');
      column.append(el('span',name),el('b',value));
      prices.append(column);
    }
    item.append(prices);
    const decision=el('div',null,'pr-decision '+(state==='candidate'?'pr-found':partial(state)?'pr-gap':''));
    const [status,why]=screening(s,row);
    decision.append(el('b',status),el('span',why));
    item.append(decision);
    const sport=s.sport?.[code];
    if(sport) {
      const secondary=el('div',null,'pr-sport');
      secondary.append(el('span','無賠率 · '+sport[2]+' · '+clock(s.sportAt)+' 核對排位'),
        el('b',pick(s,sport[0])),el('strong',percent(sport[1])));
      item.append(secondary);
    }
    return item;
  }

  function clear() {
    if(mounted){
      mounted.replaceChildren();
      mounted.remove();
      mounted=null;
    }
  }
  function render(container,data) {
    clear();
    const root=mounted=el('section',null,'pace-replay');
    container.replaceChildren(root);
    if(!data?.days?.length) {
      root.append(el('p','暫無可供回顧的賽前紀錄。','pr-empty'));
      return;
    }
    let day=data.days[0],race=day.races[0],band=15,model='auto',current=[],active=0,cut=-1,first=-1,target=0;
    const title=el('div',null,'pr-title'),date=el('p');
    title.append(date);
    root.append(title);
    if(data.days.length>1) {
      const [label,select]=selector('賽日','pr-field');
      for(const d of data.days)select.add(new Option(dayLabel(d.day),d.day));
      select.onchange=()=>{day=data.days[select.selectedIndex];race=day.races[0];setRace();};
      root.append(label);
    }
    const strip=el('div',null,'pr-strip');
    strip.setAttribute('role','group');
    strip.setAttribute('aria-label','回顧場次');
    const heading=el('div',null,'pr-heading');
    const filters=el('div',null,'pr-filters');
    const hour=button('賽前 60 分鐘',()=>{band=60;setBand();});
    const quarter=button('賽前 15 分鐘',()=>{band=15;setBand();});
    const cutButton=button('截點',()=>draw(cut));
    const firstButton=button('首張新盤',()=>draw(first));
    const [when,selectTime]=selector('取盤時間','pr-field');
    const [which,selectModel]=selector('有賠率模型','pr-field');
    selectTime.onchange=()=>draw(+selectTime.value);
    selectModel.onchange=()=>{model=selectModel.value;log();draw(active);};
    const top=el('div',null,'pr-segments');
    top.append(group('預測時點',[hour,quarter]),group('回顧時間',[cutButton,firstButton]));
    filters.append(top,when,which);
    const snapshot=el('div',null,'pr-snapshot');
    snapshot.setAttribute('aria-live','polite');
    const summary=el('div',null,'pr-summary');
    const logBox=el('section',null,'pr-log'),cards=el('div',null,'pr-cards'),note=el('p',null,'pr-note');
    const method=el('details',null,'pr-method');
    method.append(el('summary','取盤時間、資料來源與篩選規則'),
      el('p','「截點」用當刻或以前可用的最後一張有效盤。「首張新盤」用進入時段後首次保存的有效紀錄。以香港時間及表定開跑時間為準。'),
      el('p','首選按模型機率排列。估算 ROI 用首選當時賠率乘機率減一，並非實際盈虧。999* 可能是封頂報價。缺價、封頂或首選並列時不列 ROI。'),
      el('p','賽前 60 分鐘只比較首選。最後 15 分鐘收到新盤後，候選的所有參與模型機率須至少 5%，最低估算回報至少 +5%，距開跑兩分鐘內停止。候選用最低估算回報篩選，可能與首選不同。'),
      el('p','賽前保存的快照保留當時輸出，按當時規則重現選擇。事後重算只依當時的獨贏及位置盤，假設往績核對完整，不使用賽果或最終賠率補價。沒有紀錄當時在瀏覽器使用的模型。'));
    root.append(strip,heading,filters,snapshot,summary,cards,logBox,note,method);
    root.append(el('p','歷史回顧 · 香港時間 · 僅供研究','pr-footer'));
    if(data.omitted)root.append(el('p','另有 '+data.omitted+' 筆紀錄未通過核對。','pr-footer'));

    function setRace() {
      date.textContent=dayLabel(day.day)+' · '+day.races.length+' 場';
      const scroll=strip.scrollLeft;
      strip.replaceChildren();
      for(const r of day.races) {
        const b=button(null,()=>{race=r;setRace();});
        b.append(el('b','R'+r.no),el('small',sources(r)));
        press(b,r===race);
        strip.append(b);
      }
      strip.scrollLeft=scroll;
      const chosen=strip.querySelector('[aria-pressed=true]');
      if(chosen){
        const frame=strip.getBoundingClientRect(),box=chosen.getBoundingClientRect();
        if(box.right>frame.right || box.left<frame.left)
          strip.scrollLeft+=box.left-frame.left+(box.width-frame.width)/2;
      }
      hour.disabled=!race.samples.some(s=>s.b60);
      quarter.disabled=!race.samples.some(s=>s.b15);
      if(hour.disabled)band=15;
      if(quarter.disabled)band=60;
      setBand();
    }
    function setBand() {
      current=race.samples.filter(s=>s['b'+band]);
      press(hour,band===60);press(quarter,band===15);
      target=current[0].post-band*60;
      const future=target>Date.now()/1000;
      cut=-1;
      current.forEach((s,i)=>{if(!future&&s.seen<=target&&target<s.expires)cut=i;});
      first=current.findIndex(s=>s.at>=target&&s.seen<s.post-120);
      cutButton.disabled=cut<0;
      cutButton.textContent=cut>=0?'截點':future?'未到截點':'截點缺盤';
      firstButton.disabled=first<0;
      selectTime.replaceChildren();
      current.forEach((s,i)=>{
        const remaining=remain(s).replace('分',':').replace('秒','');
        selectTime.add(new Option(clock(s.at)+' · −'+remaining,String(i)));
      });
      const available=new Set(current.flatMap(s=>Object.keys(s['b'+band])));
      selectModel.replaceChildren(new Option('自動 · 預設模型','auto'));
      for(const [id,name] of Object.entries(data.labels)) {
        const option=new Option(name+(available.has(id)?'':' · 暫缺'),id);
        option.disabled=!available.has(id);
        selectModel.add(option);
      }
      selectModel.value=model;
      log();
      draw(band===60&&cut>=0?cut:first>=0?first:current.length-1);
    }
    function log() {
      logBox.replaceChildren();
      logBox.hidden=band!==15;
      if(logBox.hidden)return;
      const events=[];
      let gaps=0,n=0;
      current.forEach((s,i)=>{
        if(s.at<s.post-900||s.seen>=s.post-120)return;
        n++;
        const rows=s.b15[model];
        if(!rows||rows.some(row=>row[5]!=='multi'&&partial(row[5])))gaps++;
        for(const row of rows||[]) if(row[5]==='candidate'){
          const b=button(null,()=>{
            draw(i);
            heading.scrollIntoView({block:'start'});
          });
          b.append(el('b',clock(s.at)),el('span',data.pools[row[0]]+' · '+pick(s,row[6])),
            el('strong',odds(row[7])+' 倍'));
          events.push(b);
        }
      });
      logBox.append(el('h3','最後 15 分鐘的候選紀錄 · '+events.length),
        el('p',(n?'篩選時段共 '+n+' 張盤，'+(events.length?'點選時間查看當時判斷。':'可核對的選項中沒有候選。'):'暫無篩選時段內的紀錄。')+
          (gaps?'其中 '+gaps+' 張缺少部分資料。':'')),...events);
    }
    function draw(i) {
      if(i<0||!current[i])return;
      active=i;
      const s=current[i],rebuilt=s.source==='rebuilt',isCut=i===cut&&i!==first;
      press(cutButton,isCut);press(firstButton,i===first);
      selectTime.value=String(i);
      heading.replaceChildren(el('h3','第 '+s.no+' 場　'+s.name),
        el('small',clock(s.post,false)+' 開跑'),el('b',rebuilt?'事後重算':'賽前保存',rebuilt?'pr-rebuilt':''));
      const period=isCut?clock(target)+' 截點':i===first?'首張新盤':'距開跑 '+remain(s);
      const gap=cut<0&&target<=Date.now()/1000?clock(target)+' 沒有有效截點盤。':'';
      const origin=rebuilt?'按保存的獨贏及位置盤重算，其他彩池欠缺當時賠率。':
        '按 '+clock(s.published)+' 發布的模型輸出與報價重現。';
      snapshot.replaceChildren(el('b',period),el('span',clock(s.at)+' 取盤 · 餘 '+remain(s)+' · '+s.window.toUpperCase()+' 參數'),
        el('p',gap+origin));
      const rows=((isCut&&s['c'+band])||s['b'+band])[model];
      summary.replaceChildren(el('h3','各彩池首選'),el('span','命中機率 · 當時報價'));
      cards.replaceChildren();
      if(!rows){
        cards.append(el('p','這張盤沒有 '+data.labels[model]+' 的紀錄。請切換模型。','pr-empty'));
      }else {
        for(const row of rows)cards.append(card(data,s,row));
      }
      const auto=s.mode==='rank'?'按當時每個彩池的自動排名選模。':
        '獨贏用 '+(s.mode==='mean'?'V5 四模型平均':data.labels[s.mode])+'，其他單場彩池用 V2 三模型平均。';
      note.textContent=(model==='auto'?auto:'有賠率線手動套用 '+data.labels[model]+'。')+
        (s.sport?'無賠率線獨立按當時排位和自動排名顯示。':'這張盤未保存可核對的無賠率首選。')+
        (rows?.some(r=>r[0]==='QTT')?'第四名按第三名權重推算。':'')+
        (rows?.some(r=>r[5]==='multi')?'多場只列本場起步、同一快照的指定關次。':'');
    }
    setRace();
  }
  return Object.freeze({render,clear});
})();
