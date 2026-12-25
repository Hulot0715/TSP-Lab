import {describe,seriesFor} from './compare.mjs?v=3';

const fmt=n=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export function ranking(first,frame){
  const rows=Object.entries(frame.results).map(([id,r])=>({
    id,best:r.best,elapsed:r.elapsed,initial:first.results[id].best,
    gain:100*(1-r.best/first.results[id].best)
  })).sort((a,b)=>a.best-b.best);
  let rank=1;
  for(let i=0;i<rows.length;i++){
    if(i&&rows[i].best-rows[i-1].best>1e-8)rank=i+1;
    rows[i].rank=rank;
  }
  return rows;
}
export function standings(config,first,frame,details=false){
  const series=seriesFor(config);
  const rows=ranking(first,frame);
  const body=rows.map(r=>{
    const info=series[r.id];
    const detail=details?describe(config,r.id,true):describe(config,r.id);
    return `<tr><td>${r.rank}</td><td><b style="color:${info.color}">${r.id}</b></td>
      <td>${detail||'相同参数'}</td><td>${fmt(r.initial)}</td><td><b>${fmt(r.best)}</b></td>
      <td>${r.gain.toFixed(2)}%</td><td>${fmt(r.elapsed)}</td></tr>`;
  }).join('');
  return `<div class="row"><h2>实验排名</h2><small>每组已评估 ${frame.used.toLocaleString('en-US')} 次</small></div>
    <div class="scroll"><table><thead><tr><th>排名</th><th>组别</th><th>${details?'参数设置':'差异参数'}</th>
    <th>初始距离</th><th>最优距离</th><th>改善幅度</th><th>计算耗时 / ms</th></tr></thead>
    <tbody>${body}</tbody></table></div>
    <small>按历史最短距离排名。改善幅度相对本组第一条路线。耗时为浏览器测得的累计搜索时间，不含播放等待，短时间值可能受计时精度影响。</small>`;
}

export function download({config,points,frames}){
  const last=frames.at(-1);
  const output={version:2,config,points,evaluations:last.used,results:last.results,
    ranking:ranking(frames[0],last),
    trace:frames.map(f=>({used:f.used,...Object.fromEntries(Object.entries(f.results).map(([id,r])=>[id,r.best]))}))};
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(output)],{type:'application/json'}));
  link.download='tsp-'+(config.solver||'live')+'-'+config.citySeed+'-'+config.seed+'-'+last.used+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),2000);
}

// Keep lightweight summaries separate from the full route playback data.
let database;
function openDB(){
  return database??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('tsp-lab-runs',1);
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('records',{keyPath:'id'});
      req.result.createObjectStore('summaries',{keyPath:'id'});
    };
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result);
  });
}
async function transaction(write,operation){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['records','summaries'],write?'readwrite':'readonly');
    tx.onabort=()=>reject(tx.error);
    const request=operation(tx.objectStore('records'),tx.objectStore('summaries'));
    tx.oncomplete=()=>resolve(request?.result);
  });
}
export async function storeRun(snapshot){
  const {config,frames,phase}=snapshot;
  const last=frames.at(-1),id=crypto.randomUUID(),date=Date.now();
  const summary={id,date,phase,config,used:last.used,leader:ranking(frames[0],last)[0]};
  await transaction(true,(records,summaries)=>{
    records.put({id,...snapshot});
    summaries.put(summary);
    const keys=summaries.getAll();
    keys.onsuccess=()=>{
      for(const old of keys.result.sort((a,b)=>b.date-a.date).slice(20)){
        records.delete(old.id);
        summaries.delete(old.id);
      }
    };
  });
}

export function historyPanel(root,restore){
  root.innerHTML=`<div class="heading"><h1>实验历史</h1><small>仅保存在此浏览器</small></div>
    <div class="panel records"><p>自动保存最近 20 次完成或主动停止的实验。恢复后可回看原始进度，或修改参数重新运行。</p>
    <div class="recordList"></div></div>`;
  const list=root.querySelector('.recordList');
  const read=id=>transaction(false,records=>records.get(id));
  async function reload(){
    try{
      const rows=await transaction(false,(_,summaries)=>summaries.getAll());
      list.replaceChildren();
      if(!rows.length){
        list.innerHTML='<div class="empty"><h2>还没有保存的实验</h2><p>预览不会计入历史。完成一次实验后，可在这里查看路线与参数。</p><a href="#compare">去做一次参数对比 →</a></div>';
      }
      for(const summary of rows.sort((a,b)=>b.date-a.date)){
        const {date,phase,id,config:c,used,leader}=summary;
        const keys=Object.keys(c.algorithms);
        const title=c.solver?c.solver+' 参数对比 · '+keys.length+' 组':keys.join(' / ')+' · 实时实验';
        const row=document.createElement('article');
        row.innerHTML=`<div class="row recordHead"><div><small>${new Date(date).toLocaleString('zh-CN')} · ${phase==='done'?'已完成':'已停止'}</small>
          <h2>${title}</h2><small>${c.n} 座城市 · 地图 ${c.citySeed} · 搜索 ${c.seed} · 评估 ${used} / ${c.budget}</small></div>
          <div><small>最短距离 · ${leader.id}</small><h2>${fmt(leader.best)}</h2></div>
          <div class="actions"><button data-action="view">查看</button><button data-action="restore">恢复</button>
          <button data-action="export">导出</button><button data-action="delete" class="link">删除</button></div></div>
          <div class="recordBody" hidden></div>`;
        row.onclick=async e=>{
          const action=e.target.closest('button')?.dataset.action;
          if(!action)return;
          try{
            if(action==='delete'){
              if(!confirm('从本机删除这条实验记录？'))return;
              await transaction(true,(records,summaries)=>{records.delete(id);summaries.delete(id)});
              await reload();return;
            }
            const saved=await read(id);
            if(!saved){await reload();return}
            if(action==='export')download(saved);
            if(action==='restore')restore(saved);
            if(action==='view'){
              const body=row.querySelector('.recordBody');
              body.hidden=!body.hidden;
              e.target.textContent=body.hidden?'查看':'收起';
              if(!body.hidden)body.innerHTML=standings(c,saved.frames[0],saved.frames.at(-1),true);
            }
          }catch{alert('无法读取这条记录，请检查浏览器存储权限。')}
        };
        list.append(row);
      }
    }catch{list.textContent='浏览器存储不可用。仍可运行实验并手动导出 JSON。'}
  }
  return reload;
}
