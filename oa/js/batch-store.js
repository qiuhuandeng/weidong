'use strict';
(() => {
  // 组织调整单含整组人员、回执和历次留档。只写本次变化的单，保留原有同步查询方式。
  const legacyKey='weid.oa.v1.org.handovers';
  const marker=legacyKey+'.migrated';
  const storeName='plans';
  let db, rows=[], revision=0;
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(legacyKey):null;
  const head='@index';
  function markStored() {
    // 容量耗尽时不让小型兼容标记影响已成功提交的数据。
    try { localStorage.setItem(marker,'1'); } catch {}
  }

  function transaction(mode,run) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(storeName,mode);
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error || Error('调整单保存已取消'));
      run(tx.objectStore(storeName));
    });
  }
  async function reload() {
    let request;
    await transaction('readonly',(store)=>{request=store.getAll();});
    const data=new Map(request.result.map((r)=>[r.id,r]));
    const index=data.get(head);
    if (index && index.revision>=revision) {
      rows=index.ids.map((id)=>data.get(id));
      revision=index.revision;
    }
  }
  async function initialize() {
    const legacy=localStorage.getItem(legacyKey);
    try {
      db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open(legacyKey,1);
        request.onupgradeneeded=()=>request.result.createObjectStore(storeName,{keyPath:'id'});
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
    } catch (error) {
      // 浏览器禁用数据库时仍可在原有存储模式下使用旧数据。
      if (!localStorage.getItem(marker)) return;
      throw error;
    }
    if (legacy) {
      const prior=JSON.parse(legacy);
      if (!Array.isArray(prior) || prior.some((b)=>!b?.id)) throw Error('旧调整记录无法读取，已保留原数据');
      await transaction('readwrite',(store)=>{
        store.get(head).onsuccess=({target})=>{
          const index=target.result || {ids:[],revision:0};
          const ids=new Set(index.ids);
          for (const b of prior) if (!ids.has(b.id)) {
            store.add(b);
            ids.add(b.id);
          }
          store.put({id:head,ids:[...ids],revision:index.revision+1});
        };
      });
      // 事务提交后才移除刚刚导入的旧副本。迁移期间其他页面写入的数据不动。
      if (localStorage.getItem(legacyKey)===legacy) localStorage.removeItem(legacyKey);
      markStored();
    }
    await reload();
    if (channel) channel.onmessage=async()=>{
      await reload();
      OA.org?.reloadBatches();
      window.dispatchEvent(new Event('oa-batches-updated'));
    };
  }
  async function save(changed) {
    if (!db) {
      const old=OA.read('org.handovers',[]);
      return OA.write('org.handovers',[...changed,...old.filter((b)=>!changed.some((x)=>x.id===b.id))]);
    }
    try {
      const ids=new Set(changed.map((b)=>b.id));
      let next;
      await transaction('readwrite',(store)=>{
        store.get(head).onsuccess=({target})=>{
          const index=target.result || {ids:[],revision:0};
          if (index.revision!==revision) {
            store.transaction.abort();
            return;
          }
          next={id:head,ids:[...ids,...index.ids.filter((id)=>!ids.has(id))],revision:revision+1};
          for (const b of changed) store.put(b);
          store.put(next);
        };
      });
      rows=[...changed,...rows.filter((b)=>!ids.has(b.id))];
      revision=next.revision;
      if (revision===1) markStored();
      channel?.postMessage(revision);
      return true;
    } catch (e) {
      OA.toast(e.name==='QuotaExceededError'?'当前设备可用空间不足，原调整记录已保留':'调整单未保存，'+e.message,true);
      return false;
    }
  }
  OA.batchStore={ready:initialize(),save,all:()=>db?rows:OA.read('org.handovers',[])};
})();
