import {describe,seriesFor} from './compare.mjs?v=3';

const fmt=x=>x==null?'—':x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export const seedFor=(start,index)=>(start+index)>>>0;

// Compact playback: city indices are 0–149. Keep exact floating-point costs and
// times separately, so reviewing an earlier round never runs the search again.
export function packRound(frames,seed){
  const {results}=frames.at(-1);
  const ticks=Uint32Array.from(frames,f=>f.used);
  const samples={};
  for(const [id,last] of Object.entries(results)){
    const n=last.route.length;
    const paths=new Uint8Array(n*2*ticks.length);
    const values=new Float64Array(3*ticks.length);
    frames.forEach(({results},i)=>{
      const r=results[id];
      paths.set(r.route,2*i*n);
      paths.set(r.current,(2*i+1)*n);
      values.set([r.best,r.distance,r.elapsed],3*i);
    });
    samples[id]={paths,values};
  }
  return {seed,results,ticks,samples};
}

export function unpackRound({results,ticks,samples}){
  const ids=Object.keys(results), n=results[ids[0]].route.length;
  return Array.from(ticks,(used,i)=>{
    const frame={used,results:{}};
    for(const id of ids){
      const {values,paths}=samples[id];
      const start=i*2*n;
      frame.results[id]={best:values[i*3],distance:values[i*3+1],elapsed:values[i*3+2],
        route:Array.from(paths.subarray(start,start+n)),current:Array.from(paths.subarray(start+n,start+2*n))};
    }
    return frame;
  });
}

export function summarize(rounds){
  const count=rounds.length;
  if(!count)return [];
  const rows=Object.keys(rounds[0].results).map(id=>{
    let best=Infinity,bestSeed,totalMs=0,mean=0,m2=0;
    rounds.forEach(({seed,results},i)=>{
      const r=results[id];
      if(r.best<best){best=r.best;bestSeed=seed}
      const delta=r.best-mean;
      mean+=delta/(i+1);
      m2+=delta*(r.best-mean);
      totalMs+=r.elapsed;
    });
    return {id,count,best,bestSeed,mean,std:count>1?Math.sqrt(Math.max(0,m2)/(count-1)):null,
      meanMs:totalMs/count,totalMs};
  }).sort((a,b)=>a.mean-b.mean);
  let rank=1;
  rows.forEach((r,i)=>{
    if(i&&r.mean-rows[i-1].mean>1e-8)rank=i+1;
    r.rank=rank;
  });
  return rows;
}

export function exportRounds(rounds){
  return rounds.map(({seed,results,ticks,samples})=>({
    seed,results,trace:Array.from(ticks,(used,i)=>({
      used,...Object.fromEntries(Object.keys(samples).map(id=>[id,samples[id].values[i*3]]))
    }))
  }));
}

export function averageTrace(rounds){
  if(!rounds.length)return [];
  const {ticks,samples}=rounds[0];
  return Array.from(ticks,(used,i)=>{
    const means={};
    for(const id of Object.keys(samples)){
      let sum=0;
      for(const r of rounds)sum+=r.samples[id].values[3*i];
      means[id]=sum/rounds.length;
    }
    return {used,...means};
  });
}

function meanChart(rounds,series,rows){
  if(rounds.length<2)return '';
  const trace=averageTrace(rounds);
  const high=Math.max(...rows.map(r=>trace[0][r.id]))*1.04;
  const low=Math.min(...rows.map(r=>r.mean))*0.94;
  const last=trace.at(-1).used;
  const x=n=>1000*n/last, y=v=>8+148*(high-v)/(high-low);
  const grid=Array.from({length:5},(_,i)=>
    `<line x1="0" x2="1000" y1="${8+i*37}" y2="${8+i*37}" stroke="#dce5e5" stroke-dasharray="4 5"/>`).join('');
  const lines=rows.map(({id})=>{
    const points=trace.map(f=>x(f.used)+','+y(f[id])).join(' ');
    return `<polyline points="${points}" fill="none" stroke="${series[id].color}" stroke-linejoin="round"
       vector-effect="non-scaling-stroke" stroke-width="2.2"><title>${id} · 平均收敛</title></polyline>`;
  }).join('');
  const ticks=Array.from({length:5},(_,i)=>`<span>${Math.round(high-(high-low)*i/4).toLocaleString('en-US')}</span>`).join('');
  const labels=Array.from({length:5},(_,i)=>`<span>${Math.round(last*i/4).toLocaleString('en-US')}</span>`).join('');
  return `<div class="statChart meanChart"><div class="row"><h3>平均收敛曲线</h3>
    <div class="meanLegend">${rows.map(({id})=>`<b style="color:${series[id].color}">━ ${id}</b>`).join('')}</div></div>
    <small>同一评估次数下，取各轮历史最短距离的均值</small>
    <div class="meanPlot"><div class="yLabels">${ticks}</div>
    <svg viewBox="0 0 1000 164" preserveAspectRatio="none" role="img" aria-label="所有完整轮次的平均收敛曲线">${grid}${lines}</svg>
    <div class="xLabels">${labels}</div></div><small>评估次数</small></div>`;
}

function distribution(rows,rounds,series){
  const values=rows.flatMap(r=>rounds.map(t=>t.results[r.id].best)
    .concat([r.mean-r.std,r.mean+r.std]));
  const min=Math.min(...values),max=Math.max(...values);
  const margin=Math.max(1,(max-min)*0.07);
  const low=min-margin,high=max+margin;
  const x=v=>100*(v-low)/(high-low);
  const body=rows.map(r=>{
    const left=x(Math.max(0,r.mean-r.std)),right=x(r.mean+r.std);
    const dots=rounds.map(({seed,results},i)=>{
      const v=results[r.id].best;
      return `<i class="observation" style="left:${x(v)}%;top:${50+((i*3)%7-3)*8}%" title="种子 ${seed} · ${fmt(v)}"></i>`;
    }).join('');
    return `<div class="statLine" style="--accent:${series[r.id].color}"><b>${r.id}</b>
      <div class="statScale">${dots}<span class="spread" style="left:${left}%;width:${right-left}%"></span>
      <span class="meanDot" style="left:${x(r.mean)}%"></span></div><strong>${fmt(r.mean)}</strong></div>`;
  }).join('');
  return `<div class="statChart"><h3>路线距离分布</h3><small>浅点为各轮结果，实点为均值，横线为均值 ± 1 个标准差</small>
    ${body}<div class="statTicks"><span>${fmt(low)}</span><span>${fmt(high)}</span></div></div>`;
}

function durations(rows,series){
  const max=Math.max(...rows.map(r=>r.meanMs));
  const body=rows.map(r=>`<div class="statLine" style="--accent:${series[r.id].color}"><b>${r.id}</b>
    <div class="statScale"><span class="timeBar" style="width:${max?100*r.meanMs/max:0}%"></span></div>
    <strong>${fmt(r.meanMs)}</strong></div>`).join('');
  return `<div class="statChart"><h3>平均计算耗时 <small>ms</small></h3>
    <small>从零开始，条形越短表示单轮用时越少</small>${body}
    <div class="statTicks"><span>0</span><span>${fmt(max)}</span></div></div>`;
}

export function summaryView(config,rounds){
  if(!rounds.length)return '<p>还没有完整轮次，暂不计算汇总。</p>';
  const rows=summarize(rounds);
  const series=seriesFor(config);
  const table=rows.map(r=>`<tr class="${r.rank===1?'highlight':''}">
    <td>${r.rank}</td><td><b style="color:${series[r.id].color}">${r.id}</b></td>
    <td>${config.solver?describe(config,r.id)||'参数相同':series[r.id].name}</td>
    <td>${fmt(r.best)}</td><td>${r.bestSeed}</td><td><b>${fmt(r.mean)}</b></td><td>${fmt(r.std)}</td>
    <td>${fmt(r.meanMs)}</td><td>${fmt(r.totalMs)}</td></tr>`).join('');
  const raw=rounds.map((t,i)=>`<tr><td>${i+1}</td><td>${t.seed}</td>${rows.map(({id})=>
    `<td>${fmt(t.results[id].best)}</td><td>${fmt(t.results[id].elapsed)}</td>`).join('')}</tr>`).join('');
  return `<div class="row"><h2>重复实验统计</h2><small>已完成 ${rounds.length} / ${config.repeats} 轮 · 按平均距离排名</small></div>
    <div class="statCharts">${distribution(rows,rounds,series)}${durations(rows,series)}</div>
    ${meanChart(rounds,series,rows)}
    <div class="scroll"><table><thead><tr><th>排名</th><th>组别</th><th>${config.solver?'差异参数':'算法'}</th>
    <th>最优距离</th><th>最佳种子</th><th>平均距离</th><th>标准差</th><th>平均耗时 / ms</th><th>总耗时 / ms</th></tr></thead>
    <tbody>${table}</tbody></table></div>
    <small>每轮取最终最短距离。样本标准差按 n − 1 计算，只有一轮时显示「—」。耗时不含动画和暂停时间。仅统计完整轮次。</small>
    <details><summary>逐轮结果与搜索种子</summary><div class="scroll"><table><thead><tr><th>轮次</th><th>种子</th>
    ${rows.map(r=>`<th>${r.id} 距离</th><th>${r.id} 耗时 / ms</th>`).join('')}</tr></thead><tbody>${raw}</tbody></table></div></details>`;
}
