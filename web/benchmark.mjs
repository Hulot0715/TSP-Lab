import {schema} from './engine.mjs?v=3';

export function benchmarkPanel(root){
  let loaded=false;
  return async function load(){
    if(loaded)return;
    loaded=true;
    root.innerHTML='<div class="heading"><h1>基准报告</h1></div><p>正在加载实验数据…</p>';
    try{
      const response=await fetch('./results.json');
      if(!response.ok) throw Error('Report unavailable');
      display(root,await response.json());
    }catch{
      loaded=false;
      root.innerHTML='<p>基准数据加载失败，请检查网络。</p><button>重试</button>';
      root.querySelector('button').onclick=load;
    }
  };
}

function display(root,data){
  const colors=Object.fromEntries(Object.entries(schema).map(([k,v])=>[k,v.color]));
  root.innerHTML=`<div class="heading"><h1>基准报告</h1><div class="actions"><label>城市种子 <select id="instance"></select></label><button id="print">打印报告</button></div></div>
<div id="methods" role="group" aria-label="选择实验"><b>选择实验</b></div>
<p id="intro" aria-live="polite"></p>
<section class="panel">
<div class="row"><h2>同等评估次数下的表现</h2><small>按原始均值升序 · 距离越小越好</small></div>
<div class="scroll"><table><thead><tr><th>算法</th><th>平均距离</th><th>标准差</th><th>中位数</th><th>最佳距离</th><th>高于下界</th><th>平均耗时 / ms</th><th>追加 2-opt 后均值</th></tr></thead><tbody id="scores"></tbody></table></div>
<small id="refs"></small>
</section>
<div class="grid">
<section class="panel"><div class="row"><h2>闭合路线</h2><div class="filters"><select aria-label="算法" id="algo"></select><select aria-label="运行" id="trial"></select></div></div>
<svg id="map" viewBox="-20 -20 1040 1040" role="img" aria-label="城市路线图"></svg>
<div class="row"><span id="detail"></span><label><input type="checkbox" id="refine"> 追加 2-opt</label></div></section>
<section class="panel"><h2>搜索过程</h2><div id="benchmarkLegend"></div>
<svg id="curve" viewBox="0 0 580 340" role="img" aria-label="各算法收敛曲线"></svg>
<small>纵轴为历次运行的平均历史最短距离，横轴为候选路线评估次数。曲线不包含额外的 2-opt 优化。</small></section></div>
<section class="panel" id="sweep"><div class="row"><h2>单因素参数对照</h2><select aria-label="参数" id="param"></select></div>
<p id="sweepNote"></p><div class="scroll"><table><thead><tr><th>取值</th><th>平均距离</th><th>标准差</th><th>最佳距离</th><th>平均耗时 / ms</th></tr></thead><tbody id="sweepRows"></tbody></table></div></section>
<section class="panel"><details><summary>实验方法与复现信息</summary><p id="method"></p><p>不同算法的单次评估成本不同。耗时只包含搜索，局部优化另计。</p><p>参考下界取带节点势的最小 1-树下界中的最大值。与下界的差距只给出相对误差上界，无法据此确认全局最优。</p><div id="settings"></div></details></section>
<footer id="version"></footer>`;
  root.querySelector('#print').onclick=()=>window.print();
  const el=id=>root.querySelector('#'+id), fmt=x=>x==null?'—':x.toFixed(2);
  const labels={SA:'模拟退火',GA:'遗传算法',ACO:'蚁群算法',PSO:'离散粒子群'};
  const methods={SA:'按温度接受部分较差路线',GA:'通过交叉和变异产生子代',ACO:'根据信息素和距离构造路径',PSO:'用交换序列更新排列'};
  const checks=Object.keys(data.settings).map(name=>{
   const label=document.createElement('label'), input=document.createElement('input');
   input.type='checkbox';input.value=name;input.checked=true;
   label.append(input,name+' '+labels[name]);el('methods').append(label);
   return input;
  });
  const options=(id,values)=>el(id).replaceChildren(...values.map(([value,text])=>new Option(text,value)));
  const cell=x=>'<td>'+x+'</td>';
  let current, runs;
  function showRoute(){
   const r=runs[+el('trial').value], opt=el('refine').checked, order=opt?r.refined:r.route;
   const xy=current.points.map(([x,y])=>[x,1000-y]);
   el('map').innerHTML='<polygon fill="none" stroke="'+colors[r.algorithm]+'" stroke-width="6" stroke-linejoin="round" points="'+order.map(i=>xy[i].join(',')).join(' ')+'"/>'+
   xy.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="10" fill="#173143" stroke="white" stroke-width="2"><title>城市 '+i+'</title></circle>').join('');
   el('detail').textContent='距离 '+fmt(opt?r.polished:r.length)+' · 种子 '+r.seed;
  }
  function choose(){
   runs=current.runs.filter(r=>r.algorithm===el('algo').value).sort((a,b)=>a.length-b.length);
   options('trial',runs.map((r,i)=>[i,(i===0?'原始最佳 · ':'种子 ')+r.seed]));
   showRoute();
  }
  function graph(names){
   const series=names.map(name=>{
     const group=current.runs.filter(r=>r.algorithm===name);
     return group[0].trace.map(([n],i)=>[n,group.reduce((s,r)=>s+r.trace[i][1],0)/group.length]);
   });
   const bottom=Math.floor(current.lower/1000)*1000, top=Math.ceil(Math.max(...series.map(a=>a[0][1]))/1000)*1000;
   const x=n=>68+485*(n-1)/Math.max(1,data.budget-1), y=v=>285-250*(v-bottom)/(top-bottom);
   let out='<g font-size="14" fill="#526c76"><text x="8" y="18">距离</text>';
   for(let i=0;i<=5;i++){
     const v=bottom+(top-bottom)*i/5;
     out+='<path d="M68 '+y(v)+'h485" stroke="#dfe8e7"/><text x="58" text-anchor="end" y="'+(y(v)+5)+'">'+Math.round(v)+'</text>';
   }
   const ticks=Math.min(4,data.budget-1);
   for(let i=0;i<=ticks;i++){
     const n=1+Math.round((data.budget-1)*i/Math.max(1,ticks));
     out+='<text text-anchor="middle" x="'+x(n)+'" y="308">'+n+'</text>';
   }
   out+='<text x="310" y="336" text-anchor="middle">评估次数</text></g>';
   series.forEach((a,i)=>{
     out+='<polyline fill="none" stroke="'+colors[names[i]]+'" stroke-linejoin="round" stroke-width="2.6" points="'+a.map(([n,v])=>x(n)+','+y(v)).join(' ')+'"/>';
     out+='<circle cx="'+x(data.budget)+'" cy="'+y(a[a.length-1][1])+'" r="4" fill="'+colors[names[i]]+'"/>';
   });
   el('curve').innerHTML=out;
   el('benchmarkLegend').innerHTML=names.map(n=>'<span style="color:'+colors[n]+'">━ '+n+'</span>').join('');
  }
  function sweep(){
   const rows=data.sweeps.filter(r=>r.algorithm+' / '+r.parameter===el('param').value);
   const best=Math.min(...rows.map(r=>r.mean));
   el('sweepRows').innerHTML=rows.map(r=>'<tr class="'+(r.mean===best?'highlight':'')+'">'+[r.value,fmt(r.mean),fmt(r.std),fmt(r.best),fmt(1000*r.seconds)].map(cell).join('')+'</tr>').join('');
   el('sweepNote').textContent='仅改变所选参数，每个取值使用相同的 '+rows[0].runs+' 个搜索种子。绿色标出本组最低均值。';
  }
  function refresh(){
   current=data.instances[+el('instance').value];
   const names=checks.filter(box=>box.checked).map(box=>box.value);
   const single=names.length===1;
   checks.forEach(box=>box.disabled=single&&box.checked);
   const rows=data.summary.filter(r=>r.city_seed===current.city_seed&&names.includes(r.algorithm)).sort((a,b)=>a.mean-b.mean);
   const first=rows[0], fast=rows.reduce((a,b)=>a.seconds<b.seconds?a:b);

   const result=single?'平均距离 '+fmt(first.mean)+'，最佳距离 '+fmt(first.best)+'。':
     first.algorithm+' 平均距离最短，'+fast.algorithm+' 平均耗时最低。';
   el('intro').textContent=data.n+' 座城市，每种算法运行 '+data.repeats+' 次，每次评估 '+data.budget.toLocaleString()+' 条候选路线。'+result;
   el('scores').innerHTML=rows.map(r=>'<tr class="'+(r===first?'highlight':'')+'">'+cell('<span style="color:'+colors[r.algorithm]+'">'+r.algorithm+' · '+labels[r.algorithm]+'</span>')+[fmt(r.mean),fmt(r.std),fmt(r.median),fmt(r.best),fmt(r.gap_pct)+'%',fmt(r.seconds*1000),fmt(r.polished)].map(cell).join('')+'</tr>').join('');
   el('refs').textContent='1-树下界 '+fmt(current.lower)+'　/　最近邻 '+fmt(current.nearest)+'　/　最近邻 + 2-opt '+fmt(current.baseline);
   const previous=el('algo').value;
   options('algo',names.map(n=>[n,n]));
   el('algo').value=names.includes(previous)?previous:first.algorithm;
   el('algo').disabled=single;el('refine').checked=false;
   choose();graph(names);
   const params=data.sweeps.filter(r=>names.includes(r.algorithm));
   const keys=[...new Set(params.map(r=>r.algorithm+' / '+r.parameter))];
   const key=el('param').value;
   options('param',keys.map(k=>[k,k]));
   if(keys.includes(key))el('param').value=key;
   el('sweep').hidden=+el('instance').value!==0||!keys.length;
   if(!el('sweep').hidden)sweep();
   el('settings').replaceChildren(...names.map(n=>{
     const p=document.createElement('p');
     p.textContent=n+' · '+methods[n]+'。'+Object.entries(data.settings[n]).map(([k,v])=>k+' = '+v).join('，');
     return p;
   }));
  }
  options('instance',data.instances.map((c,i)=>[i,c.city_seed]));
  el('version').textContent='TSP LAB　 /　 Python '+data.python+'　 /　 NumPy '+data.numpy+'　 /　 '+data.platform;
  el('method').textContent='搜索种子 '+data.seed+' 至 '+(data.seed+data.repeats-1)+'。坐标由独立随机源生成，距离为未取整的欧氏距离。标准差使用样本标准差，单次运行时留空。';
  for(const [id,handler] of Object.entries({methods:refresh,instance:refresh,algo:choose,trial:showRoute,refine:showRoute,param:sweep}))el(id).onchange=handler;
  refresh();
}
