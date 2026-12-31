'use strict';
// A snapshot contains only a compressed, authenticated display payload. No
// cookies, stored keys, user input or model files are sent to the hosting site.
window.vault = (() => {
  const raw = 'https://raw.githubusercontent.com/JackChan1123/pacelab-mobile/refs/heads/feed/';
  const decoder = new TextDecoder('utf-8', {fatal:true});
  const encoder = new TextEncoder();
  const hex = bytes => Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const invalid = '資料未能核對，請重新整理。';
  let active = null, generation = 0, controller = null;
  const check = epoch => { if(epoch!==generation)throw new Error('已鎖定'); };
  function lock() {
    generation++;
    active=null;
    controller?.abort();
    controller=null;
  }
  async function read(path,limit,epoch) {
    check(epoch);
    const request = new AbortController();
    controller=request;
    const timer = setTimeout(()=>request.abort(),12500);
    try {
      const res = await fetch(raw+path,{cache:'no-store',credentials:'omit',
        referrerPolicy:'no-referrer',redirect:'error',signal:request.signal});
      if(!res.ok || Number(res.headers.get('Content-Length'))>limit)throw new Error(invalid);
      const data=new Uint8Array(await res.arrayBuffer());
      if(!data.length||data.length>limit)throw new Error(invalid);
      check(epoch);
      return data;
    } catch {
      throw new Error('暫時讀不到加密快照，請檢查連線後再試。');
    } finally {
      if(controller===request)controller=null;
      clearTimeout(timer);
    }
  }
  async function pull(epoch,secret) {
    if(!window.isSecureContext||!crypto.subtle||typeof DecompressionStream==='undefined')
      throw new Error('請用新版 Safari 或 Chrome 以 HTTPS 開啟。');
    const current=active;
    // Rotate the index path every 15s. A path recurs after 12 minutes,
    // comfortably outside the CDN's five-minute cache window.
    const stamp=decoder.decode(await read('tick-'+(Math.floor(Date.now()/15000)%48),128,epoch)).trim();
    if(!/^[0-9a-f]{64}$/.test(stamp))throw new Error(invalid);
    if(current?.stamp===stamp)return current.snapshot;
    const blob=await read(stamp+'.bin',4000000,epoch);
    if(blob.length<64||hex(new Uint8Array(await crypto.subtle.digest('SHA-256',blob)))!==stamp||
       decoder.decode(blob.slice(0,4))!=='PL01')throw new Error(invalid);
    const salt=blob.slice(4,20), iv=blob.slice(20,32), header=blob.slice(0,32);
    let key=current?.key;
    if(!key) {
      const source=await crypto.subtle.importKey('raw',encoder.encode(secret),'PBKDF2',false,['deriveKey']);
      secret=null;
      key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},source,
        {name:'AES-GCM',length:256},false,['decrypt']);
    }
    let packed;
    try {
      packed=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:header,tagLength:128},key,blob.slice(32));
    } catch {
      if(current)throw new Error('無法解密新快照，請鎖定後重新輸入查看密碼。');
      throw new Error('無法解鎖，請檢查查看密碼。');
    }
    let snapshot;
    try {
      const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
      snapshot=await new Response(stream).json();
      if(snapshot.v!==1||!Array.isArray(snapshot.races)||!snapshot.pools?.WIN||
         !Number.isFinite(snapshot.published)||!Number.isFinite(snapshot.next))throw new Error(invalid);
    } catch {throw new Error(invalid);}
    check(epoch);
    if(current&&snapshot.published<current.snapshot.published)throw new Error('收到較舊快照，保留現有資料。');
    active={snapshot,stamp,key};
    return snapshot;
  }
  async function unlock(password) {
    lock();
    const normalized=String(password).replace(/[\s-]/g,'').toUpperCase();
    if(!/^[A-HJ-NP-Z2-9]{24}$/.test(normalized))throw new Error('請輸入本機產生的 24 位查看密碼。');
    return pull(generation,normalized);
  }
  async function refresh(){
    if(!active)throw new Error('請先解鎖。');
    return pull(generation);
  }
  return Object.freeze({unlock,refresh,lock});
})();
