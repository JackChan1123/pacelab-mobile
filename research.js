'use strict';
// Historical display only. No models, raw market feeds, storage or network calls.
(() => {
  const unique = list => [...new Set(list)];
  const season = date => {
    const y=+date.slice(0,4)-(+date.slice(5,7)<8?1:0);
    return y+'/'+String(y+1).slice(-2);
  };
  const available = (list,key,fallback) => list.includes(key)?key:list.includes(fallback)?fallback:list[0];
  const filter = (date,v,s) => (s.season==='all'||season(date)===s.season)&&(s.venue==='all'||v===s.venue);
  const byKey = rows => Object.fromEntries(rows.map(r=>[r.key,r]));
  const expand = (data,[r,b]) => [...data.events[r],...data.slips[b].map(i=>data.picks[i])];

  // Same fixed-stake settlement as the desktop. An absent ticket is never a loss.
  function ticket(code,dividends){
    if(code==null||!dividends.length)return null;
    let paid=0,refund=0;
    if(typeof code==='string')paid=dividends[0][1]*Number(code.slice(1));
    else {
      const choices=Array.isArray(code)?code:[code];
      for(const n of choices){
        if(n<0)refund++;
        else paid+=dividends.find(entry=>entry[0]===n)?.[1]||0;
      }
      refund=10*refund/choices.length;
      paid/=choices.length;
    }
    const stake=10-refund;
    return {stake,refund,paid,profit:paid-stake};
  }
  function ledger(rows,key,name,index,detail=false){
    let bets=0, stake=0, refund=0, paid=0, hit=0, peak=0, drawdown=0;
    const series=[];
    for(const row of rows){
      const t=ticket(row[3+index],row[2]);
      if(t){
        bets++;stake+=t.stake;refund+=t.refund;paid+=t.paid;hit+=Number(t.paid>0);
        peak=Math.max(peak,paid-stake);
        drawdown=Math.max(drawdown,peak-(paid-stake));
      }
      if(detail)series.push({t,profit:bets?paid-stake:null,roi:stake?(paid-stake)/stake:null});
    }
    return {key,name,index,bets,stake,refund,paid,hit,drawdown,profit:bets?paid-stake:null,
      roi:stake?(paid-stake)/stake:null,series};
  }
  function settlement(data,view,batch,s){
    const bets=batch?{keys:Object.keys(batch.models),rows:batch.races.filter(r=>r.bet).map(r=>r.bet)}:view.bets;
    if(!bets)return null;
    const names=batch?batch.models:{...view.models,...bets.added};
    const sample=bets.rows.filter(([i])=>batch||filter(data.events[i][0],data.events[i][1],s)).map(row=>expand(data,row));
    if(batch)sample.sort((a,b)=>a[0].localeCompare(b[0]));
    const keys=bets.keys, eligible=keys.filter((k,j)=>sample.some(r=>r[3+j]!=null));
    const cols=eligible.map(k=>3+keys.indexOf(k));
    const common=sample.filter(r=>cols.length&&cols.every(c=>r[c]!=null));
    const rows=s.scope==='common'?common:sample;
    const focus=available(eligible,s.betFocus,batch?.base||s.focus);
    const lines=unique([focus,...s.betPins]).filter(k=>eligible.includes(k));
    const models=keys.map((k,i)=>ledger(rows,k,names[k],i,lines.includes(k)));
    return {models,by:byKey(models),rows,names,focus,eligible,lines,common:common.length,total:batch?batch.races.length:sample.length};
  }
  // Cells contain daily means. All aggregates, including month and season, are race weighted.
  function scores(data,view,base,days=view.days){
    const keys=Object.keys(view.models), j=3+keys.indexOf(base);
    const n=days.reduce((total,d)=>total+d[2],0);
    const rows=keys.map((key,i)=>{
      const daily=days.map(d=>{
        const [nll,br,hit]=data.scores[d[i+3]];
        return {nll,br,hit,gain:data.scores[d[j]][0]-nll};
      });
      const row={key,name:view.models[key],daily,won:daily.filter(x=>x.gain>1e-12).length};
      for(const field of view.full?['nll','gain','br','hit']:['nll','gain']){
        row[field]=daily.reduce((total,item,i)=>total+item[field]*days[i][2],0)/n;
      }
      return row;
    }).sort((a,b)=>a.nll-b.nll);
    rows.forEach((r,i)=>{r.rank=i&&Math.abs(r.nll-rows[i-1].nll)<1e-12?rows[i-1].rank:i+1;});
    return {rows,by:byKey(rows),n,days};
  }
  function curves(summary,keys,metric,step){
    const labels=[], values=keys.map(()=>[]);
    let count=0, totals=keys.map(()=>0);
    summary.days.forEach(([d,v,n],i)=>{
      count+=n;
      keys.forEach((k,j)=>{totals[j]+=summary.by[k].daily[i][metric]*n;});
      if(step==='month'&&summary.days[i+1]?.[0].slice(0,7)===d.slice(0,7))return;
      labels.push(step==='month'?d.slice(0,7):d+' · '+venues[v]);
      values.forEach((xs,j)=>xs.push(totals[j]/count));
      if(step!=='cum'){totals.fill(0);count=0;}
    });
    return {labels,values};
  }
  const groupsToCompare=['test','recent','tony','modern','unconfirmed','published'];
  const options={fixed:'同場比較 · 不同樣本',clocks:'同場比較 · 不同時點',added:'V4 · 新增場次',short:'V4 · 短窗重訓',smooth:'V4 · 價格平滑',phase:'V4 · 分段變動',v2:'V2 · 不同時點',form:'V1 · 往績逐季',closing:'V1 · 收盤逐季',pools:'V1 · 三重彩逐季'};
  const horizons={d2:'賽前兩日',eve:'前晚 23:00',am:'早上 09:00',t60:'賽前 60 分鐘',t15:'賽前 15 分鐘',t5:'賽前 5 分鐘',tierce:'三重彩',trio:'單 T',forecast:'二重彩',quinella:'連贏',full:'全期'};
  const hz=h=>horizons[h]||(/^t\d+$/.test(h)?'賽前 '+h.slice(1)+' 分鐘':h);
  const venues={all:'全部馬場',ST:'沙田',HV:'跑馬地'};
  function comparison(data,s){
    const cols=[], set=s.compareSet, names=['2017/18','2026 主樣本','12 月補充','12 月六池','10 月補充','提交核查'];
    function add(id,h,label,term='all'){
      const g=data.groups[id],v=g?.views[h];
      if(!v)return;
      const days=v.days.filter(row=>term==='all'||season(row[0])===term);
      cols.push({id,h,label,term,base:g.base,...scores(data,v,g.base,days)});
    }
    if(set==='fixed')groupsToCompare.forEach((id,i)=>add(id,s.compareH,names[i]));
    else if(['added','short','smooth','phase'].includes(set)){
      const more=set==='added',h=more?s.compareH:set==='smooth'?'t15':'t5';
      groupsToCompare.forEach((id,i)=>{if(i<4||set==='smooth')add(more?id:set+'_'+id,h,names[i]);});
      if(more||set==='short'){
        const prefix=more?'new_':'short_';
        add(prefix+'readbarapp_capture',h,'新增 · 抓取');
        add(prefix+'readbarapp_git',h,'新增 · 提交');
        if(!more)add('short_readbarapp_by5','t5','截止前提交');
      }
    } else if(set==='clocks'||set==='v2'){
      const id=set==='v2'?'v2_test':s.clock;
      unique([...Object.keys(horizons),...Object.keys(data.groups[id].views)]).forEach(h=>add(id,h,hz(h)));
    } else {
      const h=set==='pools'?'tierce':'full';
      unique(data.groups[set].views[h].days.map(d=>season(d[0]))).forEach(y=>add(set,h,y,y));
    }
    return cols;
  }
  if(typeof module!=='undefined' && module.exports){
    module.exports={scores,settlement,ticket,ledger,curves,comparison,options};
    return;
  }

  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=x=>x.toLocaleString('en-US');
  const dash='—';
  const fixed=(x,d=5,plus=false)=>x==null?dash:(+(Math.abs(x)).toFixed(d)===0?'':x<0?'−':plus?'+':'')+Math.abs(x).toFixed(d);
  const pct=(x,plus=false)=>x==null?dash:fixed(x*100,2,plus)+'%';
  const cash=(x,plus=false)=>x==null?dash:(Math.abs(x)<.005?'':x<0?'−':plus?'+':'')+'$'+Math.abs(x).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const tone=x=>x==null||Math.abs(x)<1e-10?'':x>0?'pr-pos':'pr-neg';
  const value=(m,x)=>m==='profit'?cash(x,true):m==='roi'?pct(x,true):m==='hit'?pct(x):fixed(x,5,m==='gain');
  const change=(text,x)=>'<span class="'+tone(x)+'">'+text+'</span>';
  const pairs=(keys,fn)=>Object.fromEntries(keys.map(k=>[k,fn(k)]));
  const context=(x)=>'<p class="pr-note">'+x+'</p>';
  const segment=(field,items,selected)=>'<div class="pr-switch">'+Object.entries(items).map(([k,v])=>'<button data-pr="'+field+'" data-id="'+esc(k)+'" aria-pressed="'+(k===selected)+'">'+esc(v)+'</button>').join('')+'</div>';
  const select=(field,title,values,selected,wide=false)=>'<label class="pr-select'+(wide?' pr-wide':'')+'"><span>'+esc(title)+'</span><select data-pr="'+field+'" aria-label="'+esc(title)+'">'+Object.entries(values).map(([k,v])=>'<option value="'+esc(k)+'"'+(String(selected)===k?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
  const filters=(text)=>'<div class="pr-filters">'+text+'</div>';
  const card=(body)=>'<section class="pr-card">'+body+'</section>';
  const heading=(title,right='')=>'<div class="pr-heading"><h2>'+title+'</h2>'+right+'</div>';
  const button=(field,id,label,cls='')=>'<button class="pr-btn '+cls+'" data-pr="'+field+'" data-id="'+esc(id)+'">'+label+'</button>';
  const stat=(title,x,sub='',cls='')=>'<div class="pr-stat '+cls+'"><small>'+title+'</small><strong>'+x+'</strong><small>'+sub+'</small></div>';
  const stats=(...items)=>'<section class="pr-stats">'+items.join('')+'</section>';
  const table=(headers,lines)=>'<div class="pr-scroll" tabindex="0"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+lines.join('')+'</tbody></table></div>';
  const tr=(xs,active=false)=>'<tr'+(active?' class="pr-chosen"':'')+'>'+xs.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
  const dates=rows=>unique([rows[0]?.[0],rows.at(-1)?.[0]].filter(Boolean).map(d=>d.slice(0,10))).join(' – ');
  const raceName=id=>'R'+Number(id.slice(-2));
  const pickCode=c=>c==null?'未結算':typeof c==='string'?'命中份額 '+pct(+c.slice(1)):[c].flat().map(n=>n<0?(-n)+' 退':String(n)).join(' / ');
  const tabs={returns:'模擬回報',overview:'模型總覽',compare:'跨樣本',rank:'十三池',sealed:'沙田賽果'};
  const metrics={gain:'NLL 改善',nll:'NLL',hit:'首選命中率',br:'Brier 分數'};
  const blank=()=>({tab:'returns',group:'recent',version:'all',h:'t15',season:'all',venue:'all',
    focus:'fusion',base:'cross',metric:'gain',step:'daily',pins:['price','v2'],
    batch:'',race:'',predict:'',ref:'',basis:'history',betMetric:'profit',betStep:'race',
    scope:'full',betFocus:'',betPins:['nobrainer','fan','uniform'],sort:'',ascending:false,page:0,
    compareSet:'fixed',compareH:'t15',compareMetric:'gain',clock:'recent',compareFocus:'',
    pool:'WIN',line:'price',cohort:'',period:'t15'});
  let element,data,s,activeChart,downloads,compareCols;
  const choose=(list,field,fallback)=>s[field]=available(list,s[field],fallback);
  const modelLabel=(obj,k)=>esc(obj[k]||k);
  function sorted(rows,initial,asc){
    const field=s.sort||initial, direction=(s.sort?s.ascending:asc)?1:-1;
    return [...rows].sort((a,b)=>{
      if(a[field]==null||b[field]==null)return Number(a[field]==null)-Number(b[field]==null);
      return direction*(field==='name'?a.name.localeCompare(b.name):a[field]-b[field]);
    });
  }
  function headers(labels,sort,asc){
    return Object.entries(labels).map(([k,v])=>button('sort',k,v+((s.sort||sort)===k?((s.sort?s.ascending:asc)?' ↑':' ↓'):'')));
  }
  function chooseSample(){
    const versions=unique(Object.values(data.groups).map(g=>g.version)).sort((a,b)=>+a.slice(1).split('–')[0]- +b.slice(1).split('–')[0]);
    const ids=Object.keys(data.groups).filter(id=>s.version==='all'||data.groups[id].version===s.version);
    const group=data.groups[choose(ids,'group','recent')], view=group.views[choose(Object.keys(group.views),'h','t15')];
    const seasons=unique(view.days.map(d=>season(d[0]))), term=choose(['all',...seasons],'season','all');
    const tracks=unique(view.days.filter(d=>term==='all'||season(d[0])===term).map(d=>d[1]));
    choose(['all',...tracks],'venue','all');
    choose(Object.keys(view.models),'focus',group.focus);
    choose(Object.keys(view.models),'base',group.base);
    const content=filters(
      select('group','研究樣本',pairs(ids,id=>data.groups[id].version+' · '+data.groups[id].title),s.group,true)+
      select('version','研究版本',{all:'全部版本',...pairs(versions,k=>k)},s.version)+
      select('h',s.group==='pools'?'彩池':'預測時點',pairs(Object.keys(group.views),hz),s.h)+
      (seasons.length>1?select('season','馬季',{all:'全部馬季',...pairs(seasons,k=>k)},term):'')+
      select('venue','馬場',pairs(['all',...tracks],k=>venues[k]),s.venue,seasons.length<=1));
    return {group,view,content};
  }
  function chooseBatch(){
    const keys=data.batches.map((b,i)=>String(i));
    const batch=data.batches[choose(keys,'batch',keys.at(-1))];
    return {batch,control:select('batch','沙田封存批次',pairs(keys,k=>data.batches[k].title),s.batch,true)};
  }

  function csv(key,title,cols,rows){
    downloads[key]={title,cols,rows};
    return button('csv',key,'匯出 CSV');
  }
  function download(key){
    const d=downloads[key];
    if(!d||!window.confirm('匯出的 CSV 沒有加密，請保存在私人裝置。繼續匯出？'))return;
    const cell=x=>{
      const raw=String(x??'').replaceAll('"','""');
      return '"'+(typeof x==='string'&&/^\s*[=+@-]/.test(raw)?"'":'')+raw+'"';
    };
    const text=[d.cols,...d.rows].map(line=>line.map(cell).join(',')).join('\r\n');
    const link=document.createElement('a');
    const url=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/csv;charset=utf-8'}));
    link.href=url;link.download='PaceLab-'+d.title+'.csv';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  // Interactive chart. Keep source values separate from drawing coordinates.
  function plot(labels,values,metric,keys,names,extra=''){
    if(!values.some(xs=>xs.some(Number.isFinite)))return context('這個範圍沒有可繪製的數值。');
    const nums=values.flat().filter(Number.isFinite);
    if(['gain','profit','roi'].includes(metric))nums.push(0);
    const lo=Math.min(...nums), hi=Math.max(...nums);
    const x=i=>labels.length===1?160:2+316*i/(labels.length-1);
    const y=v=>hi===lo?69:130-122*(v-lo)/(hi-lo);
    const series=values.map((ys,j)=>{
      let line='',connected=false,points='';
      ys.forEach((v,i)=>{
        if(!Number.isFinite(v)){connected=false;return;}
        const a=x(i).toFixed(2),b=y(v).toFixed(2);
        line+=(connected?'L':'M')+a+' '+b;
        if(labels.length<24)points+='<circle cx="'+a+'" cy="'+b+'" r="2.4"/>';
        connected=true;
      });
      return '<g class="pr-c'+j+'"><path d="'+line+'" />'+points+'</g>';
    }).reverse().join('');
    activeChart={labels,values,metric,keys,names,x};
    const pinField=s.tab==='returns'?'betPins':'pins';
    const choices=Object.keys(names).filter(k=>k!==keys[0]);
    const picker=choices.length?'<details class="pr-lines"><summary>比較模型 · 選取最多四條參照線</summary><div>'+
      choices.map(k=>'<label><input data-pr="'+pinField+'" type="checkbox" value="'+esc(k)+'" '+(keys.includes(k)?'checked':keys.length>=5?'disabled':'')+'>'+modelLabel(names,k)+'</label>').join('')+'</div></details>':'';
    return '<div class="pr-chart">'+extra+
      '<div class="pr-y"><span>'+value(metric,hi)+'</span><small>最高／最低</small><span>'+value(metric,lo)+'</span></div>'+
      '<svg viewBox="0 0 320 138" preserveAspectRatio="none" aria-label="歷史走勢" role="img">'+
      [8,69,130].map(pos=>'<line x1="0" y1="'+pos+'" x2="320" y2="'+pos+'"/>').join('')+
      (lo<0&&hi>0?'<line class="pr-zero" x1="0" y1="'+y(0)+'" x2="320" y2="'+y(0)+'"/>':'')+
      series+'<line data-marker class="pr-marker" x1="318" x2="318" y1="2" y2="136"/></svg>'+
      '<input type="range" min="0" max="'+(labels.length-1)+'" value="'+(labels.length-1)+'" data-pr="scrub" aria-label="查看走勢上的賽日或場次">'+
      '<div class="pr-x">'+[labels[0],labels.at(-1)].map(l=>'<span>'+esc(l.split(' · ')[0])+'</span>').join('')+'</div>'+
      '<div data-current></div>'+picker+'</div>';
  }
  function scrub(i){
    const {labels,values,metric,keys,names,x}=activeChart;
    const marker=element.querySelector('[data-marker]');
    marker.setAttribute('x1',x(i));marker.setAttribute('x2',x(i));
    element.querySelector('[data-current]').innerHTML='<b>'+esc(labels[i])+'</b>'+
      keys.map((k,j)=>'<div class="pr-legend pr-c'+j+'"><i></i><span>'+modelLabel(names,k)+'</span><b>'+value(metric,values[j][i])+'</b></div>').join('');
  }
  function returnsPage(){
    const historic=s.basis==='history', {group,view,content}=chooseSample();
    const {batch,control}=chooseBatch();
    const body=segment('basis',{history:'歷史回測',forward:'12/26 沙田封存'},s.basis)+
      card((historic?content:filters(control))+context(esc(historic?group.note:batch.note||'2026/12/26 沙田 · 只計本批次已核實的派彩。')));
    const book=settlement(data,view,historic?null:batch,s);
    if(!book)return body+card(heading('沒有獨贏結算')+context('此組評估排名或組合彩池，沒有可直接結算的獨贏首選。')+button('tab','overview','查看模型分數 →'));
    const scope=segment('scope',{full:'全部可結算',common:'共同場次 · '+num(book.common)},s.scope);
    if(!book.focus||!book.rows.length)return body+scope+card(heading('暫無可結算場次')+
      context('缺少可核對的首選、實際派彩或共同場次。可切回全部可結算，或改選樣本和預測時點。')+button('recent','','查看近期獨贏樣本 →'));
    const {models,by,names,rows,eligible,lines,focus}=book, f=by[focus];
    s.betFocus=focus;
    const choices=pairs(eligible,k=>names[k]);
    const kpis=stats(stat('投資回報率 ROI',pct(f.roi,true),num(f.bets)+' / '+num(book.total)+' 場結算','pr-primary'),
      stat('累計盈虧',change(cash(f.profit,true),f.profit),'總派彩 '+cash(f.paid)),
      stat('有效本金',cash(f.stake),'退款 '+cash(f.refund)),
      stat('最大回撤',cash(f.drawdown),'有派彩 '+num(f.hit)+' 場'));
    const points=rows.map((r,i)=>i).filter(i=>s.betStep==='race'||rows[i][0].slice(0,10)!==rows[i+1]?.[0].slice(0,10));
    const plotLabels=points.map(i=>rows[i][0].slice(0,10)+' · '+venues[rows[i][1]]+' '+(s.betStep==='race'?raceName(rows[i][0]):'日終'));
    const chart=card(heading('回報走勢')+plot(plotLabels,lines.map(k=>points.map(i=>by[k].series[i][s.betMetric])),s.betMetric,lines,choices,
      filters(select('betMetric','累計指標',{profit:'盈虧（港元）',roi:'ROI'},s.betMetric)+select('betStep','間距',{race:'逐場',day:'逐日'},s.betStep))));
    const fields={name:'模型',roi:'ROI',profit:'盈虧',bets:'結算場數',paid:'總派彩',stake:'有效本金',refund:'退款',hit:'有派彩場數',drawdown:'最大回撤'};
    const sortedRows=sorted(models,'profit',false).sort((a,b)=>Number(!a.bets)-Number(!b.bets));
    const modelTable=card(heading('各模型回報',csv('summary','WIN',['模型代號',...Object.values(fields)],models.map(r=>[r.key,...Object.keys(fields).map(k=>!r.bets&&k!=='name'?null:r[k])])))+
      context('按模型名稱追蹤及查看明細，按欄名排序。向左滑動可看其餘欄位。')+
      table(headers(fields,'profit',false),sortedRows.map(m=>tr([
        m.bets?button('betFocus',m.key,esc(m.name)):esc(m.name),change(pct(m.roi,true),m.roi),change(cash(m.profit,true),m.profit),num(m.bets),
        ...['paid','stake','refund'].map(k=>m.bets?cash(m[k]):dash),m.bets?num(m.hit):dash,m.bets?cash(m.drawdown):dash],m.key===focus))));
    const factNames=['賽日及場次','首選馬號','每 $10 獨贏派彩','本場盈虧','有效本金','退款','收回派彩','累計盈虧','累計 ROI'];
    const facts=rows.map(([id,v,paid,...picks],i)=>{
      const {t,profit,roi}=f.series[i];
      return [id.slice(0,10)+' '+venues[v]+' '+raceName(id),pickCode(picks[f.index]),paid.map(([n,x])=>n+' 號 '+cash(x)).join('、')||dash,t?.profit,t?.stake,t?.refund,t?.paid,profit,roi];
    });
    const pageSize=30, pages=Math.ceil(facts.length/pageSize);
    s.page=Math.min(s.page,pages-1);
    const pager=pages<2?'':'<div class="pr-pager">'+button('page',Math.max(0,s.page-1),'上一頁')+select('page','頁碼',pairs(Array.from({length:pages},(_,i)=>i),i=>(i+1)+' / '+pages),s.page)+button('page',Math.min(pages-1,s.page+1),'下一頁')+'</div>';
    const detail=card(heading('逐場結算',csv('detail','WIN-detail',factNames,facts))+context(esc(f.name)+' · 退代表退出退款。')+pager+
      table(factNames,facts.slice(s.page*pageSize,(s.page+1)*pageSize).map(row=>tr(row.map((x,j)=>j<3?esc(x):j===8?change(pct(x,true),x):j===3||j===7?change(cash(x,true),x):cash(x))))));
    return body+scope+filters(select('betFocus','回報追蹤模型',choices,focus,true))+kpis+
      context(dates(rows)+' · 每場 $10 首選獨贏，按實際派彩模擬。')+
      '<details class="pr-help"><summary>結算方式與可比範圍</summary>'+
      context('每場只用 $10，並列首選均分。等機率顯示隨機選馬的期望回報。已知退賽按份額退款，不補選；並頭按馬會公布派彩結算，不計回贈。只保留命中份額的模型，僅結算可以核對派彩且沒有退出的場次。')+
      context('有效本金為結算場數乘 $10 減退款。盈虧為總派彩減有效本金，ROI 為累計盈虧除以有效本金，本金為零時留空。最大回撤為累計盈虧從此前高位下跌的最大金額。有派彩場數包括部分命中的均分注。')+
      context('共同場次只計有資料的模型均能結算的場次。缺少首選或派彩時略過。歷史模擬不代表未來回報。')+'</details>'+
      chart+modelTable+detail;
  }
  function scoreTable(summary,focus,base,field,meeting=false){
    const full=summary.rows[0]?.hit!=null;
    const labels={name:'模型',rank:'排名',nll:'NLL',gain:'NLL 改善',...(full?{br:'Brier',hit:'首選命中率'}:{}),won:meeting?'勝過基線場數':'勝過基線日數'};
    const rows=sorted(summary.rows,'nll',true);
    return card(heading(meeting?'全日實績':'模型排名',csv('scores','scores',['模型代號',...Object.values(labels)],rows.map(r=>[r.key,...Object.keys(labels).map(k=>r[k])])))+
      context('點模型追蹤，按欄名排序。NLL 和 Brier 越低越好。')+
      table(headers(labels,'nll',true),rows.map(r=>tr([button(field,r.key,esc(r.name)+(r.key===base?' · 基線':'')),r.rank,fixed(r.nll),
        r.key===base?dash:change(fixed(r.gain,5,true),r.gain),...(full?[fixed(r.br),pct(r.hit)]:[]),r.key===base?dash:r.won+' / '+summary.days.length],r.key===focus))));
  }
  function overviewPage(){
    const {group,view,content}=chooseSample();
    const days=view.days.filter(d=>filter(d[0],d[1],s));
    const summary=scores(data,view,s.base,days), f=summary.by[s.focus], names=view.models;
    const chartMetrics=view.full?metrics:{gain:'NLL 改善',nll:'NLL'};
    choose(Object.keys(chartMetrics),'metric',Object.keys(names).length===1?'nll':'gain');
    const keys=unique([s.focus,...s.pins]).filter(k=>Object.hasOwn(names,k));
    const {labels,values}=curves(summary,keys,s.metric,s.step);
    const ci=view.ci[s.base+'|'+s.focus], inverse=view.ci[s.focus+'|'+s.base];
    const interval=ci||(inverse&&[-inverse[1],-inverse[0],inverse[2]]);
    const statCI=interval&&s.venue==='all'&&s.season==='all'?context('NLL 改善 95% 區間 '+fixed(interval[0],5,true)+' 至 '+fixed(interval[1],5,true)+(interval[2]!=null?' · Holm p = '+fixed(interval[2]):'')):'';
    const dailyCols=['賽日','馬場','場數',...Object.values(chartMetrics)];
    const dayTable=days.map((d,i)=>[d[0],venues[d[1]],d[2],...Object.keys(chartMetrics).map(k=>f.daily[i][k])]);
    return card(content+context(esc(group.note)))+
      filters(select('focus','追蹤模型',names,s.focus,true)+select('base','比較基線',names,s.base,true))+
      stats(stat('NLL 排名',f.rank+' / '+summary.rows.length,num(summary.n)+' 場 · '+days.length+' 日','pr-primary'),
        stat('平均 NLL',fixed(f.nll),days.length<30?'小樣本 · 僅供參考':dates(days)),
        stat('相對基線 NLL',change(fixed(f.gain,5,true),f.gain),'勝過基線 '+f.won+' / '+days.length+' 日'),
        view.full?stat('首選命中率',pct(f.hit),'Brier '+fixed(f.br)):stat('平均 NLL · 基線',fixed(summary.by[s.base].nll),'此組只比較 NLL'))+
      statCI+card(heading('模型走勢')+plot(labels,values,s.metric,keys,names,filters(
        select('metric','指標',chartMetrics,s.metric)+select('step','間距',{daily:'逐日',month:'逐月',cum:'累計'},s.step)))+
      context('以場數加權。NLL 改善為基線減追蹤模型，正數較佳。'))+
      scoreTable(summary,s.focus,s.base,'focus')+
      card(heading('逐日分數',csv('daily','daily',dailyCols,dayTable))+context(esc(f.name)+' · '+hz(s.h))+
        table(dailyCols,dayTable.map(r=>tr([...r.slice(0,3).map(esc),...Object.keys(chartMetrics).map((k,i)=>value(k,r[i+3]))]))));
  }
  function comparePage(){
    const set=s.compareSet, clocks=set==='clocks';
    const periods=set==='added'?['t15','t5']:Object.keys(data.groups.test.views);
    choose(periods,'compareH','t15');
    const controls=filters(select('compareSet','比較範圍',options,set,true)+
      (['added','fixed'].includes(set)?select('compareH','預測時點',pairs(periods,hz),s.compareH):
      clocks?select('clock','比較樣本',pairs(groupsToCompare,k=>data.groups[k].title),s.clock):'')+
      select('compareMetric','比較指標',{gain:'NLL 改善',hit:'命中率差',br:'Brier 改善'},s.compareMetric));
    const cols=compareCols=comparison(data,s);
    if(!cols.length)return card(controls+context('此時點沒有對應樣本。'));
    const first=cols[0],keys=Object.keys(first.by).filter(k=>k!==first.base&&cols.every(c=>Object.hasOwn(c.by,k)));
    if(!keys.length)return card(controls+context('沒有可比的共同模型。'));
    const focus=choose(keys,'compareFocus',data.groups[first.id].focus);
    const measure=(c,k)=>{
      const r=c.by[k],base=c.by[c.base];
      if(s.compareMetric==='gain')return r.gain;
      return r.hit==null?null:s.compareMetric==='hit'?100*(r.hit-base.hit):base.br-r.br;
    };
    const score=(c,k,j)=>{
      const x=measure(c,k);
      return x==null?dash:button('open',j+'|'+k,change(s.compareMetric==='hit'?fixed(x,2,true)+' pp':fixed(x,5,true),x));
    };
    return card(controls+select('compareFocus','比較模型',pairs(keys,k=>first.by[k].name),focus,true)+
      context('相對各組基線的差值。正數較好，pp 為百分點。按分數開啟對應的模型總覽。'))+
      card(heading('相對表現')+context(esc(first.by[focus].name))+table(['樣本','改善','場數','基線'],cols.map((c,i)=>tr([
        esc(c.label),score(c,focus,i),num(c.n),esc(c.by[c.base].name)]))))+
      card(heading('共同模型')+table(['模型',...cols.map(c=>esc(c.label))],keys.map(k=>tr([
        button('compareFocus',k,esc(first.by[k].name)),...cols.map((c,j)=>score(c,k,j))],k===focus)))+
        context('各來源及時點分開比較。賽事可能重疊，不合併計分。2026/27 馬季只計至 2026 年 12 月 23 日。'));
  }

  const pools={WIN:'獨贏',PLA:'位置',QIN:'連贏',QPL:'位置 Q',FCT:'二重彩',TRI:'單 T',TCE:'三重彩',QTT:'四重彩',FF:'四連環',DBL:'孖寶',DTR:'孖 T',TBL:'三寶',TTR:'三 T'};
  const labels={
    inverse:'V1 去水獨贏',v1power:'V1 冪次',v1blend:'V1 名次融合',
    joint:'V2 聯合次序',joint_move:'V2 動態次序',rank_cross:'V2 分名次雙池',power:'V2 分名次冪次',
    v2fusion:'V2 融合',v2mean:'V2 三模型平均',v3fusion:'V3 融合',v4blend:'V4 融合',
    v5mean:'V5 模型平均',levels:'V5 雙池＋往績',separate:'V5 分池平滑',dynamic:'V5 動態平滑',
    win_only:'V5 獨贏變動',halfway:'V5 五五平滑',place_only:'V5 位置變動',four:'V5 四係數',cross:'V5 雙池基線',
    v6:'V6 逐季',v7_ABC:'V7 ABC 逐季',order8:'V8 Order 逐季',
    fixed7_A:'V7 A',fixed7_B:'V7 B',fixed7_C:'V7 C',fixed7_AB:'V7 AB',fixed7_AC:'V7 AC',
    fixed7_BC:'V7 BC',fixed7_ABC:'V7 ABC 固定',fixed8_rank8:'V8 Rank',fixed8_trio8:'V8 Trio',
    fixed8_win8:'V8 Win',fixed8_order8:'V8 Order 固定',S:'V9 S',M:'V9 M',C:'V9 C',MC:'V9 MC',original:'V6 原版'};
  const cohort=t=>t.sample.slice(0,-1-t.pool.length);
  const primary=t=>t.sample.includes('2526')||t.sample.includes('1718')||
    (t.sample.startsWith('有賠率')&&['DBL','DTR','TBL','TTR'].includes(t.pool));
  function rankings(){
    const list=data.rankings.filter(x=>x.sample.startsWith(s.line==='price'?'有賠率':'無賠率')&&x.pool===s.pool);
    if(!list.length)return context('此彩池尚無完整回測。');
    const times=unique(list.map(t=>t.h));
    const when=choose(times,'period','t15');
    const group=list.filter(t=>t.h===when);
    const target=choose(group.map(cohort),'cohort',cohort(group.find(primary)||group[0]));
    const set=group.find(t=>cohort(t)===target);
    const best=set.rows.find(r=>r.rank===1)||set.rows[0], original=labels[set.base]||set.base;
    const fields=['模型','排名','NLL','對舊版改善','早段 NLL','後段 NLL','早段首選'];
    const rows=set.rows.map(r=>[labels[r.key]||r.key,r.rank,r.nll,-r.delta,r.early,r.late,r.chosen?'是':'']);
    return segment('line',{price:'有賠率',sport:'無賠率'},s.line)+
      card(heading('V10 · 十三池原始回測')+context('有賠率自動選模已更新。請到即場預測的「比較排名」查看 V11 各時段的選模和回報。')+filters(select('pool','彩池',pools,s.pool)+select('period','預測時點',pairs(times,hz),when)+
        select('cohort','同場樣本',pairs(group.map(cohort),k=>k+(primary(group.find(t=>cohort(t)===k))?' · V10 主排名':' · 對照')),target,true))+
        context(set.first+' – '+set.last+' · '+num(set.n)+' 場或組 · '+num(set.days)+' 個賽日'))+
      stats(stat('同場 NLL 最低',modelLabel(labels,best.key),fixed(best.nll),s.line==='price'?'pr-primary':'pr-secondary'),
        stat('相對舊版改善',change(fixed(-best.delta,5,true),-best.delta),esc(original)))+
      card(heading('全期及分期排名',csv('ranks','V10-'+s.pool,fields,rows))+
        context('早段 '+num(set.earlyN)+' 場或組，後段自 '+set.audit+' 起共 '+num(set.lateN)+' 場或組。')+
        table(fields,set.rows.map(r=>tr([modelLabel(labels,r.key),r.rank,fixed(r.nll),change(fixed(-r.delta,5,true),-r.delta),fixed(r.early),fixed(r.late),r.chosen?'是':dash],r.rank===1)))+
        context('按同線、同彩池、同時點的平均 NLL 選模。改善為舊版 NLL 減本模型。這些賽果來自歷史重建，不能推算盈利。兩線樣本期不同，請分開解讀。'));
  }
  function forward(){
    const {batch,control}=chooseBatch();
    if(!batch)return context('暫無封存批次。');
    const keys=Object.keys(batch.models);
    const focus=choose(keys,'predict',keys[0]),base=choose(keys,'ref',batch.base);
    const race=batch.races.find(r=>r.no===+s.race)||batch.races[0];
    s.race=String(race.no);
    const raw=[],days=batch.races.filter(r=>r.scores).map(r=>['R'+r.no,'ST',1,...keys.map((k,j)=>raw.push(r.scores.slice(3*j,3*j+3))-1)]);
    const totals=days.length?scores({scores:raw},{days,models:batch.models,full:true},base):null;
    const pos=2+keys.indexOf(focus),ref=2+keys.indexOf(base);
    const selected=[...race.rows].sort((a,b)=>b[pos]-a[pos]);
    const results={scored:'已計分',unmatched_starter:'替補不符 · 不計分',void:'賽事取消'};
    const byNo=Object.fromEntries(race.rows.map(r=>[r[0],r]));
    const score=race.scores?.slice((pos-2)*3,(pos-1)*3);
    const metrics=totals?.by[focus];
    const fields=['批次','場次','表定時間','頭馬','退出','模型','NLL','Brier','首選命中份額'];
    const all=data.batches.flatMap(b=>b.races.filter(r=>r.scores).flatMap(r=>Object.values(b.models).map((name,i)=>
      [b.title,r.no,r.time,r.winners.join('/'),r.scratched.join('/'),name,...r.scores.slice(i*3,i*3+3)])));
    return card(heading('2026/12/26 · 沙田',button('forward','','模擬回報 →'))+
      filters(control+select('predict','預測模型',batch.models,focus)+select('ref','比較基線',batch.models,base))+
      context('全日核實 '+data.confirmed+' / 11 場 · 本批 '+batch.races.length+' 場。'+esc(batch.note)))+
      (metrics?stats(stat('平均 NLL',fixed(metrics.nll),num(days.length)+' 場計分','pr-primary'),stat('首選命中率',pct(metrics.hit),'Brier '+fixed(metrics.br))):'')+
      card(heading('第 '+race.no+' 場 · '+esc(race.time),'<small>'+esc(results[race.status]||'已封存 · 待計分')+'</small>')+
        segment('race',pairs(batch.races.map(r=>r.no),k=>'R'+k),s.race)+
        (score?context('頭馬 '+race.winners.map(n=>n+' 號 '+esc(byNo[n]?.[1])).join('、')+' · 本場 NLL '+fixed(score[0])+' · 首選命中份額 '+pct(score[2])):'')+
        table(['馬號及馬名','追蹤模型','基線','機率差'],selected.map(row=>tr([row[0]+' '+esc(row[1])+(race.scratched.includes(row[0])?' · 退出':''),pct(row[pos]),pct(row[ref]),fixed(100*(row[pos]-row[ref]),2,true)+' pp'],race.winners.includes(row[0]))))+
        context((race.stale?'此場有報價超過 120 秒未更新。':'')+'模型使用賽前封存機率，簡單基線按同批資料另算。'+(batch.base==='form_simple'?'V1 計分剔除退出馬並重新歸一。':'計分保留退出馬原有機率。')+'並頭平分。')+
        (race.shortlist.length?'<details class="pr-help"><summary>馬迷版 · 三大熱門近績</summary>'+table(['馬匹','獨贏','近三仗','調整'],race.shortlist.map(h=>tr([h.no+' '+esc(byNo[h.no]?.[1]),h.win.toFixed(1),h.places.map(n=>n||'未完成').join(' · ')||dash,h.boosted?'+25%':dash])))+'</details>':''))+
      (totals?scoreTable(totals,focus,base,'predict',true)+csv('sealed','ST-20261226',fields,all):'');
  }
  function draw(){
    downloads={};activeChart=null;compareCols=[];
    const pages={returns:returnsPage,overview:overviewPage,compare:comparePage,rank:rankings,sealed:forward};
    const body=pages[s.tab]();
    element.innerHTML=segment('tab',tabs,s.tab)+body+
      context('歷史研究 · '+new Date(data.revision+28800000).toISOString().slice(0,16).replace('T',' ')+' 香港時間');
    if(activeChart)scrub(activeChart.labels.length-1);
    for(const item of element.querySelectorAll('.pr-switch [aria-pressed="true"]')){
      const box=item.parentElement;
      if(box.scrollWidth>box.clientWidth)box.scrollLeft=Math.max(0,item.offsetLeft-(box.clientWidth-item.offsetWidth)/2);
    }
  }
  function action(event){
    const target=event.target.closest('[data-pr]');
    if(!target||!element.contains(target))return;
    const k=target.dataset.pr, pressed=target.tagName==='BUTTON';
    if(pressed!==(event.type==='click'))return;
    const id=pressed?target.dataset.id:target.value;
    if(k==='scrub'){scrub(+id);return;}
    if(event.type==='input')return;
    if(k==='csv'){download(id);return;}
    const scroll=['tab','open','betFocus','focus','predict','forward','recent'].includes(k)&&pressed;
    if(k==='sort'){
      const old=s.sort||(s.tab==='returns'?'profit':'nll');
      const ascending=s.sort?s.ascending:s.tab!=='returns';
      s.ascending=id===old?!ascending:['name','rank','nll','br'].includes(id);
      s.sort=id;
    } else if(k==='open'){
      const [index,key]=id.split('|'), col=compareCols[+index];
      Object.assign(s,{tab:'overview',group:col.id,h:col.h,focus:key,base:col.base,season:col.term,venue:'all',version:'all',sort:'',metric:s.compareMetric});
    } else if(k==='forward')Object.assign(s,{tab:'returns',basis:'forward',betFocus:s.predict,sort:''});
    else if(k==='recent')Object.assign(s,{group:'recent',h:'t15',venue:'all',season:'all',scope:'full',version:'all',betFocus:'',focus:'fusion'});
    else if(k==='page')s.page=+id;
    else if(k==='pins'||k==='betPins'){
      const focus=k==='pins'?s.focus:s.betFocus;
      const selected=[...element.querySelectorAll('input[type=checkbox]:checked')].map(input=>input.value);
      s[k]=selected.filter(x=>x!==focus).slice(0,4);
    } else if(Object.hasOwn(s,k)){
      if(k==='tab'||k==='group'||k==='version'||k==='h')s.sort='';
      if(k==='group'||k==='version')Object.assign(s,{season:'all',venue:'all',focus:'',base:'',betFocus:''});
      if(k==='focus'||k==='betFocus'){
        const pins=k==='focus'?'pins':'betPins';
        if(s[pins].includes(id))s[pins]=unique(s[pins].map(x=>x===id?s[k]:x));
      }
      if(k==='line'||k==='pool')s.cohort='';
      if(k==='batch')Object.assign(s,{ref:'',predict:'',race:'',betFocus:''});
      s[k]=id;
    }
    if(k!=='page')s.page=0;
    const keep=target.closest('.pr-card');
    const offset=keep?.getBoundingClientRect().top;
    const prior=Array.from(element.querySelectorAll('.pr-card')).indexOf(keep);
    draw();
    if(scroll)element.scrollIntoView({block:'start'});
    else if(k==='betPins'||k==='pins')element.querySelector('.pr-lines').open=true;
    else if(k==='page'||k==='sort'||k==='race'){
      const after=element.querySelectorAll('.pr-card')[prior];
      if(after&&offset!=null)window.scrollBy(0,after.getBoundingClientRect().top-offset);
    }
  }
  function clear(){
    if(element){
      for(const name of ['click','change','input'])element.removeEventListener(name,action);
      element.replaceChildren();element.remove();
    }
    element=data=s=activeChart=downloads=compareCols=null;
  }
  function render(container,snapshot){
    if(element?.parentNode===container&&data===snapshot)return;
    clear();
    if(!snapshot?.groups||!Array.isArray(snapshot?.rankings))throw new Error('無法讀取研究資料');
    element=document.createElement('div');element.className='pr';
    container.replaceChildren(element);
    data=snapshot;s=blank();
    for(const name of ['click','change','input'])element.addEventListener(name,action);
    draw();
  }
  window.paceResearch=Object.freeze({render,clear});
})();
