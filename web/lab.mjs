import {schema} from './engine.mjs';

const $=id=>document.getElementById(id);
const fmt=x=>x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const num=x=>x.toLocaleString('en-US');
const icons={
  play:'M6 4L20 12L6 20Z', pause:'M8 5V19M16 5V19', stop:'M5 5H19V19H5Z',
  external:'M7 17L18 6M7 6H18V17',down:'M6 9L12 15L18 9',
  download:'M12 3V15M7 10L12 15L17 10M4 16V20H20V16',
  nodes:'M6 7L15 5M19 8L17 16M13 19L6 16M3 13V9M7 6a3 3 0 1 1-6 0a3 3 0 1 1 6 0M21 5a3 3 0 1 1-6 0a3 3 0 1 1 6 0M19 19a3 3 0 1 1-6 0a3 3 0 1 1 6 0M7 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  chart:'M3 3V21H21M6 6L11 13L15 11L21 16',
  sliders:'M3 6H8M12 6H21M3 18H12M16 18H21M12 6A2 2 0 1 1 8 6A2 2 0 1 1 12 6M16 18A2 2 0 1 1 12 18A2 2 0 1 1 16 18',
  help:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M9 9A3 3 0 1 1 13 12Q12 12 12 14M12 17V17.2',
  reset:'M3 4V10H9M4 9A9 9 0 1 1 4 16',
  shuffle:'M3 6H6C11 6 13 18 18 18H21M18 15L21 18L18 21M3 18Q7 18 9 15M14 9Q16 6 18 6H21M18 3L21 6L18 9'
};
const icon=k=>'<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[k]+'"/></svg></i>';
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
const common={
  n:['城市数量',50,4,150,1], citySeed:['地图种子',24341,0,4294967295,1],
  budget:['评估次数',20000,500,100000,1],seed:['搜索种子',42,0,4294967295,1]
};
function fields(defs,prefix='') {
  return Object.entries(defs).map(([key,[label,value,min,max,step]])=>{
    const id=prefix+key;
    const control=typeof value==='number'
      ? `<input type="number" id="${id}" value="${value}" min="${min}" max="${max}" step="${step||'any'}" title="${min} – ${max}" required>`
      : `<select id="${id}">${Object.entries(min).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select>`;
    const shuffle=id==='citySeed'?'<button type="button" id="shuffle" aria-label="随机地图" title="随机地图">'+icon('shuffle')+'</button>':'';
    return `<div class="field"><label for="${id}">${label}</label>${control}${shuffle}</div>`;
  }).join('');
}
$('basic').innerHTML=fields(common);
const ids=Object.keys(schema);
for(const [id,s] of Object.entries(schema)){
  $('algorithms').insertAdjacentHTML('beforeend',`
    <div class="method" style="--accent:${s.color}">
      <div class="row"><label><input type="checkbox" id="${id}" checked><b>${id}</b>${s.name}</label>
      <button type="button" aria-label="${id} 参数" aria-expanded="false" aria-controls="params${id}" id="toggle${id}">${icon('down')}</button></div>
      <div class="inputs" id="params${id}" hidden>${fields(s.fields,id)}</div>
    </div>`);
  $('toggle'+id).onclick=()=>expand(id,$('params'+id).hidden);
}
function expand(id,open){
  $('params'+id).hidden=!open;
  $('toggle'+id).setAttribute('aria-expanded',open);
}
function values(defs,prefix=''){
  return Object.fromEntries(Object.entries(defs).map(([key,[label,value,min,max,step]])=>{
    const input=$(prefix+key);
    if(!input.validity.valid){
      if(prefix)expand(prefix,true);
      throw Error(label+'应为 '+min+' 到 '+max+' 之间的'+(step?'整数':'数值'));
    }
    return [key,typeof value==='number'?input.valueAsNumber:input.value];
  }));
}
function readConfig(){
  const params=values(common);
  const algorithms={};
  for(const id of ids){
    const active=$(id).checked;
    $('params'+id).querySelectorAll('input,select').forEach(el=>el.disabled=!active);
    if(active)algorithms[id]=values(schema[id].fields,id);
  }
  if(!Object.keys(algorithms).length)throw Error('请至少选择一种算法');
  return {...params,algorithms};
}

const phases={
  loading:['准备中','准备实验','正在生成城市和初始路线'],
  preview:['预览','开始实验','已试算前 200 次，点击开始查看完整过程'],
  running:['运行中','暂停实验','各路线与收敛曲线按评估次数同步更新'],
  paused:['已暂停','继续实验','拖动回看，继续时从最新进度开始'],
  stopped:['已停止','重新运行','可拖动回看，或修改参数重新运行'],
  done:['已完成','重新运行','拖动进度条回看路线与收敛过程'],
  error:['待调整','开始实验','请检查实验设置']
};
let worker,timer,phase,config,names=[],points=[],history=[],cursor=0;
let currentMode=false,steps=[],busy=false;
const at=()=>history[cursor];
const workspace=document.querySelector('.workspace');
const mobile=matchMedia('(max-width:740px)');

function compact(enabled){
  workspace.classList.toggle('compact',enabled);
  $('edit').hidden=!enabled||!$('stop').hidden;
}
mobile.onchange=()=>compact(false);
$('edit').onclick=()=>compact(false);

function setPhase(state){
  phase=state;
  const [status,action,hint]=phases[state];
  $('status').textContent=status;
  $('status').dataset.phase=state;
  $('run').innerHTML=icon(state==='running'?'pause':'play')+action;
  $('run').disabled=state==='error';
  $('hint').textContent=hint;
  $('stop').hidden=!['paused','running'].includes(state);
  $('edit').hidden=!workspace.classList.contains('compact')||!$('stop').hidden;
  $('fields').disabled=!$('stop').hidden;
  $('timeline').disabled=!['stopped','done','paused'].includes(state)||history.length<2;
  $('export').disabled=!history.length;
}
function shutdown(){
  clearTimeout(timer);
  worker?.terminate();
  worker=null;
  busy=false;
}
function fail(message){
  shutdown();
  compact(false);
  $('error').hidden=false;
  $('error').textContent=message;
  setPhase('error');
}
function prepare(){
  shutdown();
  history=[];points=[];cursor=0;
  $('error').hidden=true;
  $('maps').replaceChildren();
  $('plots').removeAttribute('data-count');
  $('chart').replaceChildren();
  $('tip').hidden=true;
  for(const id of ['mapInfo','legend','counter','percent'])$(id).textContent='';
  $('timeline').value=0;
  $('timeline').style.cssText='--pos:0%;--end:0%';
  setPhase('loading');
  try{config=readConfig()}catch(e){fail(e.message);return false}
  names=Object.keys(config.algorithms);
  $('plots').dataset.count=names.length;
  $('maps').style.setProperty('--count',names.length);
  $('mapInfo').textContent=config.n+' 座城市 · 种子 '+config.citySeed;
  $('best').setAttribute('aria-pressed',!currentMode);
  $('current').setAttribute('aria-pressed',currentMode);
  for(const id of names){
    const {name,color}=schema[id];
    $('maps').insertAdjacentHTML('beforeend',`
      <figure class="map" style="--accent:${color}" id="map${id}">
        <figcaption>
          <div class="label"><span class="dot"></span><b>${id}</b> ${name}</div>
          <div class="value"><strong id="score${id}">—</strong><small id="lead${id}" hidden>最短</small></div>
        </figcaption>
        <svg id="route${id}" role="img" viewBox="-48 -58 1096 1106" aria-label="${name}闭合路线"></svg>
      </figure>`);
    $('legend').insertAdjacentHTML('beforeend',`
      <span style="--accent:${color}"><span class="dot"></span>${id} <b id="best${id}">—</b></span>`);
  }
  return true;
}

// Exact early samples make the rapid initial changes visible even on large budgets.
function checkpoints(budget) {
  const targets=[1];
  for(let n=5;n<=200;n+=5) targets.push(n);
  for(let i=1;i<=200;i++) targets.push(200+Math.round((budget-200)*i/200));
  return targets;
}
function launch(preview){
  if(!prepare())return;
  steps=checkpoints(config.budget);
  if(preview)steps=steps.filter(n=>n<=200);
  else {
    ids.forEach(id=>expand(id,false));
    setPhase('running');
    if(mobile.matches){
      compact(true);
      workspace.scrollIntoView({block:'start'});
    }else if($('results').getBoundingClientRect().top<0 ||
             $('results').getBoundingClientRect().bottom>innerHeight){
      $('results').scrollIntoView({block:'start'});
    }
  }
  try {
    worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});
  }catch{fail('无法启动计算线程，请通过网页服务器打开实验室。');return}
  const active=worker;
  active.onerror=()=>{if(worker===active)fail('计算线程无法运行，请刷新后重试。')};
  active.onmessage=({data})=>{
    if(worker!==active)return;
    busy=false;
    if(data.points)buildMaps(data.points);
    history.push(...data.frames);
    if(phase!=='paused')cursor=history.length-1;
    if(!steps.length){
      shutdown();
      setPhase(preview?'preview':'done');
    }else if(phase==='paused')setPhase('paused');
    render();
    schedule();
  };
  busy=true;
  worker.postMessage({config,targets:steps.splice(0,preview?steps.length:1)});
}
function schedule(){
  clearTimeout(timer);
  if(phase!=='running'||busy||!worker)return;
  const delay=Number($('speed').value);
  timer=setTimeout(()=>{
    busy=true;
    worker.postMessage({targets:steps.splice(0,delay?1:4)});
  },delay);
}
function previewSoon(){
  if(prepare())timer=setTimeout(()=>launch(true),220);
}
$('config').noValidate=true;
$('config').oninput=previewSoon;
$('config').onsubmit=e=>{
  e.preventDefault();
  if(phase==='running'){
    clearTimeout(timer);
    setPhase('paused');
  }else if(phase==='paused'){
    cursor=Math.max(0,history.length-1);
    setPhase('running');
    render();schedule();
  }else launch(false);
};
$('shuffle').onclick=()=>{$('citySeed').value=Math.floor(Math.random()*1000000);previewSoon()};
$('defaults').onclick=()=>{
  $('config').reset();
  ids.forEach(id=>expand(id,false));
  currentMode=false;
  $('speed').value='55';
  $('zoom').checked=$('numbers').checked=false;
  launch(true);
};
$('speed').onchange=schedule;
$('stop').onclick=()=>{
  shutdown();
  if(!history.length){launch(true);return}
  cursor=history.length-1;
  setPhase('stopped');render();
};
$('timeline').oninput=()=>{
  const target=Number($('timeline').value);
  if(target<at().used){
    while(cursor>0&&at().used>target)cursor--;
  }else{
    while(cursor<history.length-1&&at().used<target)cursor++;
  }
  render();
};
$('help').onclick=()=>$('guide').showModal();
$('export').onclick=()=>{
  const last=history.at(-1);
  const output={version:1,config,points,evaluations:last.used,results:last.results,
    trace:history.map(f=>({used:f.used,...Object.fromEntries(names.map(n=>[n,f.results[n].best]))}))};
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(output)],{type:'application/json'}));
  link.download='tsp-'+config.citySeed+'-'+config.seed+'-'+last.used+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),2000);
};
$('best').onclick=()=>{currentMode=false;renderRoute()};
$('current').onclick=()=>{currentMode=true;renderRoute()};
$('numbers').onchange=toggleNumbers;
$('zoom').onchange=renderChart;

// The map is shared. Only the route polygon and distance change between frames.
let coordinates=[];
function buildMaps(cities){
  points=cities;
  coordinates=points.map(([x,y])=>x+','+(1000-y));
  const radius=points.length>80?9:13;
  const nodes=points.map(([x,y],i)=>
    `<circle cx="${x}" cy="${1000-y}" r="${radius}" stroke="white" stroke-width="3">
      <title>城市 ${i} · (${x.toFixed(1)}, ${y.toFixed(1)})</title></circle>`).join('');
  const labels=points.map(([x,y],i)=>
    `<text x="${x}" y="${1000-y-16}">${i}</text>`).join('');
  for(const id of names){
    $('route'+id).innerHTML=`<polygon fill="none" stroke="var(--accent)" stroke-width="7" stroke-linejoin="round"/>
      <g fill="var(--accent)">${nodes}</g><g class="numbers" text-anchor="middle" font-size="42" font-weight="600"
       stroke="white" stroke-width="8" paint-order="stroke" fill="#153239">${labels}</g>`;
  }
  toggleNumbers();
}
function toggleNumbers(){
  $('maps').classList.toggle('numbered',$('numbers').checked);
}
function renderRoute(){
  if(!at())return;
  const results=at().results;
  const key=currentMode?'distance':'best';
  const shortest=Math.min(...names.map(id=>results[id][key]));
  $('best').setAttribute('aria-pressed',!currentMode);
  $('current').setAttribute('aria-pressed',currentMode);
  for(const id of names){
    const r=results[id], tour=currentMode?r.current:r.route;
    $('score'+id).textContent=fmt(r[key]);
    $('best'+id).textContent=fmt(r.best);
    $('lead'+id).hidden=names.length===1||r[key]>shortest+1e-8;
    $('route'+id).querySelector('polygon').setAttribute('points',tour.map(i=>coordinates[i]).join(' '));
  }
}

let chartBounds;
function renderChart(){
  if(!at())return;
  const w=$('chartArea').clientWidth,h=$('chartArea').clientHeight;
  if(!w||!h)return;
  const series=history.slice(0,cursor+1);
  const start=$('zoom').checked?series.findIndex(frame=>frame.used>=at().used/2):0;
  const first=series[start],last=at();
  const low=Math.min(...names.map(n=>last.results[n].best));
  const high=Math.max(...names.map(n=>first.results[n].best));
  const pad=Math.max((high-low)*0.07,low*0.001,1);
  const bottom=Math.max(0,low-pad),top=high+pad;
  const left=51,right=w-12,height=h-43;
  const min=$('zoom').checked?first.used:0,max=Math.max(min+1,last.used);
  const X=v=>left+(right-left)*(v-min)/(max-min);
  const Y=v=>14+height*(top-v)/(top-bottom);
  let svg='<g font-size="11" fill="#617581">';
  for(let i=0;i<=5;i++){
    const v=bottom+(top-bottom)*i/5,y=Y(v);
    svg+=`<path d="M${left} ${y}H${right}" stroke="#e2e9eb" stroke-dasharray="4 3"/><text x="${left-7}" y="${y+4}" text-anchor="end">${num(Math.round(v))}</text>`;
  }
  const ticks=Math.min(w<360?3:4,max-min);
  for(let i=0;i<=ticks;i++){
    const v=Math.round(min+(max-min)*i/ticks);
    svg+=`<text x="${X(v)}" y="${h-6}" text-anchor="${i===ticks?'end':'middle'}">${num(v)}</text>`;
  }
  svg+='</g>';
  for(const name of names){
    const points=series.slice(start).map(f=>X(f.used)+','+Y(f.results[name].best)).join(' ');
    const color=schema[name].color;
    svg+=`<polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="${X(last.used)}" cy="${Y(last.results[name].best)}" r="3.6" fill="${color}"/>`;
  }
  $('chart').innerHTML=svg;
  chartBounds={start,min,max,left,right};
  $('tip').hidden=true;
}
$('chart').onpointermove=e=>{
  if(!at()||!chartBounds)return;
  const {start,min,max,left,right}=chartBounds;
  const x=e.clientX-$('chart').getBoundingClientRect().left;
  const target=min+(x-left)/(right-left)*(max-min);
  const nearest=history.slice(start,cursor+1).reduce((a,b)=>Math.abs(a.used-target)<Math.abs(b.used-target)?a:b);
  const tip=$('tip');
  tip.innerHTML='评估 '+num(nearest.used)+names.map(n=>`<div><span class="dot" style="--accent:${schema[n].color}"></span>${n}　${fmt(nearest.results[n].best)}</div>`).join('');
  tip.hidden=false;
  tip.style.top='4px';
  tip.style.left=Math.max(0,Math.min(right-tip.offsetWidth,x+10))+'px';
};
$('chart').onpointerleave=()=>$('tip').hidden=true;
new ResizeObserver(renderChart).observe($('chartArea'));

function render(){
  if(!at())return;
  const {used}=at();
  const limit=history.at(-1).used;
  const percent=used/config.budget*100;
  $('counter').textContent='评估 '+num(used)+' / '+num(config.budget);
  $('percent').textContent=percent.toFixed(1)+'%';
  $('timeline').max=config.budget;
  $('timeline').value=used;
  $('timeline').style.cssText='--pos:'+percent+'%;--end:'+limit/config.budget*100+'%';
  $('export').disabled=false;
  renderRoute();renderChart();
}
launch(true);
