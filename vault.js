'use strict';
// Browser only. Authenticate the manifest before requesting any of its
// content-addressed detail sections. No key or plaintext leaves the device.
window.vault=(()=>{
  const raw='https://raw.githubusercontent.com/JackChan1123/pacelab-mobile/refs/heads/feed/';
  const decoder=new TextDecoder('utf-8',{fatal:true}),encoder=new TextEncoder();
  const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const valid=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
  const invalid='資料未能核對，請重新整理。';
  const requests=new Set(),cache=new Map();
  let active=null, generation=0;
  const check=epoch=>{if(epoch!==generation)throw Error('已鎖定');};
  function lock(){
    generation++;
    active=null;
    cache.clear();
    for(const req of requests)req.abort();
    requests.clear();
  }
  async function read(path,limit,epoch){
    check(epoch);
    const controller=new AbortController();
    requests.add(controller);
    const timer=setTimeout(()=>controller.abort(),16000);
    try{
      const res=await fetch(raw+path,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
        redirect:'error',signal:controller.signal});
      if(!res.ok||Number(res.headers.get('Content-Length'))>limit)throw Error(invalid);
      const bytes=new Uint8Array(await res.arrayBuffer());
      if(!bytes.length||bytes.length>limit)throw Error(invalid);
      check(epoch);
      return bytes;
    }catch{
      throw Error('暫時讀不到加密快照，請檢查連線後再試。');
    }finally{requests.delete(controller);clearTimeout(timer);}
  }
  async function binary(id,limit,epoch){
    if(!valid(id))throw Error(invalid);
    const bytes=await read(id+'.bin',limit,epoch);
    if(hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))!==id)throw Error(invalid);
    return bytes;
  }
  async function decode(blob,epoch,key,secret){
    const format=decoder.decode(blob.slice(0,4));
    if(blob.length<64||!['PL01','PL02'].includes(format))throw Error(invalid);
    const salt=blob.slice(4,20),iv=blob.slice(20,32),header=blob.slice(0,32);
    const first=!key;
    if(first){
      // Only the original generated code ignores case, spaces and dashes.
      secret=format==='PL01'?secret.replace(/[\s-]/g,'').toUpperCase():secret.normalize('NFC');
      if(!secret)throw Error('請輸入查看密碼。');
      const source=await crypto.subtle.importKey('raw',encoder.encode(secret),'PBKDF2',false,['deriveKey']);
      secret=null;
      key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},source,
        {name:'AES-GCM',length:256},false,['decrypt']);
    }
    check(epoch);
    let packed;
    try{
      packed=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:header,tagLength:128},key,blob.slice(32));
    }catch{
      throw Error(first?'無法解鎖，請檢查查看密碼。':'無法解密新快照，請鎖定後重新輸入查看密碼。');
    }
    let data;
    try{
      const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
      data=await new Response(stream).json();
      if(data.v!==1)throw Error(invalid);
    }catch{throw Error(invalid);}
    check(epoch);
    return {key,data};
  }
  async function pull(epoch,secret){
    if(!window.isSecureContext||!crypto.subtle||typeof DecompressionStream==='undefined')
      throw Error('請用新版 Safari 或 Chrome 以 HTTPS 開啟。');
    const current=active;
    // Reuse a path only after eight minutes. Some edges ignore URL parameters.
    const stamp=decoder.decode(await read('v3-'+(Math.floor(Date.now()/3000)%160),128,epoch)).trim();
    if(!valid(stamp))throw Error(invalid);
    if(current?.stamp===stamp)return current.snapshot;
    const blob=await binary(stamp,4000000,epoch);
    check(epoch);
    const keyTag=hex(blob.slice(0,20));
    if(current&&current.keyTag!==keyTag){
      lock();
      throw Object.assign(Error('查看密碼已更新，請用新密碼解鎖。'),{code:'KEY_CHANGED'});
    }
    const {key,data:snapshot}=await decode(blob,epoch,current?.key,secret);
    if(!Array.isArray(snapshot.races)||!snapshot.pools?.WIN||
        !Number.isFinite(snapshot.published)||!Number.isFinite(snapshot.next))throw Error(invalid);
    check(epoch);
    // A football-only release can share the racing publication timestamp.
    const previous=active?.snapshot;
    if(previous && (snapshot.published<previous.published ||
       (Number.isSafeInteger(previous.feedEpoch) &&
        (!Number.isSafeInteger(snapshot.feedEpoch) || snapshot.feedEpoch<previous.feedEpoch))))
      throw Error('收到較舊快照，保留現有資料。');
    active={snapshot,stamp,key,keyTag};
    return snapshot;
  }
  async function portion(ref,kind){
    if(!active)throw Error('請先解鎖。');
    const ids=typeof ref==='string'?ref.split('.'):[];
    if(!ids.length||ids.length>36||!ids.every(valid))throw Error(invalid);
    const {key}=active,epoch=generation,cacheKey=kind+'|'+ref;
    if(cache.has(cacheKey))return cache.get(cacheKey);
    const pending=(async()=>{
      const chunks=[];
      for(let i=0;i<ids.length;i+=4){
        chunks.push(...await Promise.all(ids.slice(i,i+4).map(id=>binary(id,920000,epoch))));
      }
      const blob=chunks.length===1?chunks[0]:new Uint8Array(await new Blob(chunks).arrayBuffer());
      const {data}=await decode(blob,epoch,key);
      if(data.kind!==kind||data.data==null)throw Error(invalid);
      return data.data;
    })();
    cache.set(cacheKey,pending);
    // Keep a small session-only cache for switching tabs and unchanged legs.
    if(cache.size>12)cache.delete(cache.keys().next().value);
    try{return await pending;}
    catch(err){if(cache.get(cacheKey)===pending)cache.delete(cacheKey);throw err;}
  }
  async function detail(no,pool){
    const now=active?.snapshot, refs=now?.details?.[no];
    if(!refs||!Number.isInteger(no))throw Error('暫無這場的明細。');
    const extra=pool==='QTT'||pool==='TCE'?refs[pool]:null;
    const epoch=generation;
    const [base,tickets,price,sport]=await Promise.all([
      portion(refs.base,'detail'),...(extra?['tickets','price','sport'].map((k,i)=>portion(extra[i],k)):[])
    ]);
    check(epoch);
    if(base.no!==no||base.date!==now.date||base.venue!==now.venue||
       active.snapshot.details?.[no]?.base!==refs.base||
       (extra&&extra.join('|')!==active.snapshot.details[no][pool]?.join('|')))throw Error('已換新盤，請重新讀取明細。');
    return extra?{...base,pools:{...base.pools,[pool]:{...tickets,price,sport}}}:base;
  }
  async function archive(kind,day){
    const library=active?.snapshot.library;
    if(!library||!['research','replay','football','footballStudy'].includes(kind))throw Error('暫無資料。');
    const ref=kind==='replay'?library.replay?.[day]:library[kind];
    const epoch=generation;
    const result=await portion(ref,kind);
    check(epoch);
    if(kind!=='replay'&&ref!==active.snapshot.library?.[kind])throw Error('資料已更新，請重新讀取。');
    return result;
  }
  async function unlock(password){
    lock();
    if(!password)throw Error('請輸入查看密碼。');
    return pull(generation,String(password));
  }
  async function refresh(){
    if(!active)throw Error('請先解鎖。');
    return pull(generation);
  }
  return Object.freeze({unlock,refresh,detail,archive,lock});
})();
