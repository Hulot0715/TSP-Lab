import {schema} from './engine.mjs?v=3';
import {setupCompare,seriesFor} from './compare.mjs?v=3';
import {download,standings,storeRun} from './records.mjs?v=4';
import {packRound,unpackRound,seedFor,summaryView} from './repeats.mjs?v=4';


import {routePainter,createChart} from './motion.mjs?v=4';

const fmt=x=>x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const num=x=>x.toLocaleString('en-US');
const icons={
  copy:'M8 8H20V20H8ZM4 15V4H15',
  minus:'M5 12H19',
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

const common={
  n:['城市数量',50,4,150,1], citySeed:['地图种子',24341,0,4294967295,1],
  budget:['评估次数',20000,500,100000,1],seed:['搜索种子',42,0,4294967295,1]
};
const ids=Object.keys(schema);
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
// Each route keeps its own form, worker and playback state, even when detached.
export function createLab(root,compare){
  const $=id=>root.querySelector('#'+id);
  root.append(document.getElementById('lab-template').content.cloneNode(true));
  root.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
  $('basic').innerHTML=fields(common);
  for(const count of [1,5,10,30]){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=count+' 轮';
    button.value=count;
    button.onclick=()=>{$('repeats').value=count;previewSoon()};
    $('quickRepeats').append(button);
  }
  if(compare)root.querySelector('h1').textContent='同算法参数对比';
  const groups=compare?setupCompare({$,fields,values,icon,expand,preview:previewSoon}):null;
  if(!compare)for(const [id,s] of Object.entries(schema)){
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
    params.repeats=$('repeats').valueAsNumber;
    if(!$('repeats').validity.valid)throw Error('重复次数应为 1 到 100 之间的整数');
    if(compare)return {...params,...groups.read()};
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
  let rounds=[],roundIndex=0,latest=[],lastIndex=0;
  const at=()=>history[cursor];
  let series=schema;
  const workspace=root.querySelector('.workspace');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const chart=createChart($);
  const painters={};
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
    $('maps').classList.toggle('moving',state==='running');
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
    rounds=[];roundIndex=lastIndex=0;latest=history;
    $('stats').hidden=$('batch').hidden=$('roundPick').hidden=true;
    $('roundPick').replaceChildren();
    $('jump').disabled=true;
    $('seedRange').textContent='';
    for(const button of $('quickRepeats').children)button.setAttribute('aria-pressed',button.value===$('repeats').value);
    $('error').hidden=true;
    $('maps').replaceChildren();
    $('ranking').hidden=true;
    $('saveNote').textContent='';
    $('plots').removeAttribute('data-count');
    $('chart').replaceChildren();
    $('tip').hidden=true;
    for(const id of ['mapInfo','legend','counter','percent'])$(id).textContent='';
    $('timeline').value=0;
    $('timeline').style.cssText='--pos:0%;--end:0%';
    setPhase('loading');
    try{config=readConfig()}catch(e){fail(e.message);return false}
    const lastSeed=seedFor(config.seed,config.repeats-1);
    $('seedRange').textContent=config.repeats===1?'固定地图 · 单轮运行':
      '固定地图 · 种子 '+config.seed+(lastSeed<config.seed?' ↻ ':' – ')+lastSeed;
    $('batch').hidden=config.repeats===1;
    series=seriesFor(config);
    names=Object.keys(config.algorithms);
    $('plots').dataset.count=names.length;
    $('maps').style.setProperty('--count',names.length);
    $('mapInfo').textContent=(config.solver?config.solver+' · ':'')+config.n+' 座城市 · 种子 '+config.citySeed;
    $('best').setAttribute('aria-pressed',!currentMode);
    $('current').setAttribute('aria-pressed',currentMode);
    for(const id of names){
      const {name,color}=series[id];
      $('maps').insertAdjacentHTML('beforeend',`
        <figure class="map" style="--accent:${color}" id="map${id}">
          <figcaption>
            <div class="label"><span class="dot"></span><b>${id}</b><span class="variant" title="${name}">${name}</span></div>
            <div class="value"><strong id="score${id}">—</strong><small id="lead${id}" hidden>最短</small></div>
          </figcaption>
          <svg id="route${id}" role="img" viewBox="-48 -58 1096 1106" aria-label="${compare?id+' 组 ':''}${name}闭合路线"></svg>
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
      if(compare)groups.collapse();
      else ids.forEach(id=>expand(id,false));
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
      worker=new Worker(new URL('./worker.mjs?v=3',import.meta.url),{type:'module'});
    }catch{fail('无法启动计算线程，请通过网页服务器打开实验室。');return}
    const active=worker;
    active.onerror=()=>{if(worker===active)fail('计算线程无法运行，请刷新后重试。')};
    active.onmessage=({data})=>{
      if(worker!==active)return;
      busy=false;
      if(data.points){
        if(!points.length)buildMaps(data.points);
        roundIndex=rounds.length;
        history=[];cursor=0;
      }
      history.push(...data.frames);
      latest=history;lastIndex=roundIndex;
      if(phase!=='paused')cursor=history.length-1;
      if(!steps.length&&!preview){
        rounds.push(packRound(history,seedFor(config.seed,roundIndex)));
        updateStats();
      }
      if(preview||rounds.length===config.repeats){
        shutdown();
        cursor=history.length-1;
        setPhase(preview?'preview':'done');
        if(!preview){enableReplay();save()}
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
    const nextRound=!steps.length;
    timer=setTimeout(()=>{
      busy=true;
      const request={};
      if(nextRound){
        steps=checkpoints(config.budget);
        request.config={...config,seed:seedFor(config.seed,rounds.length)};
      }
      // Batch samples for repeats; the worker still records every checkpoint.
      const batch=!delay?12:config.repeats>1?(rounds.length===0?3:15):steps[0]<=200?3:1;
      request.targets=steps.splice(0,batch);
      worker.postMessage(request);
    },nextRound&&delay?delay*3:delay);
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
    if(compare)groups.reset();
    else ids.forEach(id=>expand(id,false));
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
    setPhase('stopped');enableReplay();render();save();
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
  $('help').onclick=()=>document.getElementById('guide').showModal();
  function snapshot(){return {config,points,frames:latest,rounds,phase}}
  function updateStats(){
    $('stats').hidden=false;
    $('jump').disabled=false;
    const open=$('stats').querySelector('details')?.open;
    const scroll=$('stats').querySelector('.scroll')?.scrollLeft||0;
    $('stats').innerHTML=summaryView(config,rounds);
    if(open)$('stats').querySelector('details').open=true;
    if(scroll)$('stats').querySelector('.scroll').scrollLeft=scroll;
  }
  function enableReplay(){
    const options=Array.from({length:lastIndex+1},(_,i)=>
      new Option('第 '+(i+1)+' 轮 · 种子 '+seedFor(config.seed,i)+(i>=rounds.length?'（未完成）':''),i));
    $('roundPick').replaceChildren(...options);
    $('roundPick').value=roundIndex;
    $('roundPick').hidden=options.length<2;
  }
  $('roundPick').onchange=()=>{
    roundIndex=Number($('roundPick').value);
    history=roundIndex===lastIndex?latest:unpackRound(rounds[roundIndex]);
    cursor=history.length-1;
    render();
  };
  $('jump').onclick=()=>$('stats').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  function save(){
    const saved=history;
    storeRun(snapshot()).then(()=>{
      if(latest===saved)$('saveNote').textContent='已保存至本机实验历史';
    }).catch(()=>{
      if(latest===saved)$('saveNote').textContent='本机存储不可用，请手动导出本次结果。';
    });
  }
  $('export').onclick=()=>download(snapshot());
  $('best').onclick=()=>{currentMode=false;renderRoute()};
  $('current').onclick=()=>{currentMode=true;renderRoute()};
  $('numbers').onchange=toggleNumbers;
  $('zoom').onchange=renderChart;

  // The map is shared. Only the route polygon and distance change between frames.
  function buildMaps(cities){
    points=cities;
    const coordinates=points.map(([x,y])=>x+','+(1000-y));
    const radius=points.length>80?10:points.length<25?16:13;
    const nodes=points.map(([x,y],i)=>
      `<circle cx="${x}" cy="${1000-y}" r="${radius}" stroke="white" stroke-width="3">
        <title>城市 ${i} · (${x.toFixed(1)}, ${y.toFixed(1)})</title></circle>`).join('');
    const labels=points.map(([x,y],i)=>
      `<text x="${x}" y="${1000-y-16}">${i}</text>`).join('');
    for(const id of names){
      $('route'+id).innerHTML=`<g fill="none" stroke="var(--accent)" stroke-linecap="round" stroke-linejoin="round">
        <path class="retired" opacity="0" stroke-width="6" stroke-dasharray="13 12"/>
        <polygon class="road" stroke-width="${points.length>80?5.2:7.5}"/>
        <path class="fresh" opacity="0"/>
        <path class="tracer" pathLength="1000" stroke="#fff" stroke-width="4" stroke-dasharray="18 982"/>
        <circle cx="${points[0][0]}" cy="${1000-points[0][1]}" r="${radius+10}" stroke-width="4" opacity=".55"/>
        </g><g fill="var(--accent)">${nodes}</g><g class="numbers" text-anchor="middle" font-size="42" font-weight="600"
         stroke="white" stroke-width="8" paint-order="stroke" fill="#153239">${labels}</g>`;
      painters[id]=routePainter($('route'+id),coordinates);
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
      painters[id](tour,phase==='running'&&!reduced.matches&&$('speed').value!=='0');
    }
  }

  function renderChart(){
    if(!at())return;
    const duration=phase==='running'&&!reduced.matches?Number($('speed').value):0;
    chart(history,cursor,names,series,phase==='preview'?200:config.budget,duration);
  }
  new ResizeObserver(renderChart).observe($('chartArea'));

  function render(){
    if(!at())return;
    const {used}=at();
    const limit=history.at(-1).used;
    const percent=used/config.budget*100;
    if(config.repeats>1){
      const preview=phase==='preview';
      const overall=preview?0:(lastIndex+latest.at(-1).used/config.budget)/config.repeats;
      $('overall').style.width=overall*100+'%';
      $('overall').style.transitionDuration=phase==='running'&&!reduced.matches?'.12s':'0s';
      $('roundInfo').textContent=preview?'计划 '+config.repeats+' 轮 · 预览首轮':
        $('roundPick').hidden?'第 '+(roundIndex+1)+' / '+config.repeats+' 轮 · 搜索种子 '+seedFor(config.seed,roundIndex):
        '已完成 '+rounds.length+' / '+config.repeats+' 轮';
      if(phase==='running')$('hint').textContent='总进度 '+(overall*100).toFixed(1)+'% · 已完成 '+rounds.length+' 轮';
    }
    $('counter').textContent='评估 '+num(used)+' / '+num(config.budget);
    $('percent').textContent=percent.toFixed(1)+'%';
    $('timeline').max=config.budget;
    $('timeline').value=used;
    $('timeline').style.cssText='--pos:'+percent+'%;--end:'+limit/config.budget*100+'%';
    $('export').disabled=false;
    renderRoute();renderChart();
    $('ranking').hidden=false;
    const scroll=$('ranking').querySelector('.scroll')?.scrollLeft||0;
    $('ranking').innerHTML=standings(config,history[0],at(),!compare,roundIndex+1);
    if(scroll)$('ranking').querySelector('.scroll').scrollLeft=scroll;
  }
  function restore(saved){
    const c=saved.config;
    shutdown();
    compact(false);
    $('config').reset();
    $('speed').value='55';
    for(const k of Object.keys(common))$(k).value=c[k];
    $('repeats').value=c.repeats??1;
    if(compare)groups.reset(c);
    else for(const id of ids){
      $(id).checked=!!c.algorithms[id];
      expand(id,false);
      for(const [k,v] of Object.entries(c.algorithms[id]||{}))$(id+k).value=v;
    }
    currentMode=false;
    $('numbers').checked=$('zoom').checked=false;
    if(!prepare())return;
    buildMaps(saved.points);
    history=latest=saved.frames;
    rounds=saved.rounds??(saved.phase==='done'?[packRound(history,c.seed)]:[]);
    roundIndex=lastIndex=rounds.length-(history.at(-1).used===config.budget?1:0);
    cursor=history.length-1;
    setPhase(saved.phase);
    if(rounds.length)updateStats();
    enableReplay();
    $('saveNote').textContent='已恢复本机记录，可拖动进度条回看或重新运行。';
    render();
  }
  function leave(){
    if(phase==='running'){
      clearTimeout(timer);
      setPhase('paused');
    }
  }
  return {restore,leave,paused:()=>phase==='paused',enter(){
    if(!phase)launch(true);
    else renderChart();
  }};
}
