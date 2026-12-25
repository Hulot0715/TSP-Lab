import {schema} from './engine.mjs?v=3';

const colors=['#2763ce','#ca650a','#00846b','#8450c5','#be406f','#137c97'];
const letters='ABCDEF';
export const presets={
  GA:{size:[60,120,180],selection:['tournament','rank','roulette'],mutation:[0.1,0.35,0.6],crossover:[0.7,0.9,0.95]},
  SA:{cooling:[0.9,0.95,0.99],temperature:[0.1,0.35,0.8],period:[50,100,200]},
  ACO:{evaporation:[0.1,0.3,0.6],beta:[2,3,5],alpha:[0.5,1,2],size:[20,40,80]},
  PSO:{inertia:[0.15,0.35,0.7],size:[20,40,80],personal:[0.25,0.55,0.85],social:[0.4,0.6,0.8],mutation:[0.1,0.25,0.5]}
};
const definitions=id=>schema[id].fields;
const defaults=id=>Object.fromEntries(Object.entries(definitions(id)).map(([k,s])=>[k,s[1]]));
export function groupsFor(solver,key,base=defaults(solver)){
  return presets[solver][key].map(value=>({...base,[key]:value}));
}
export function differences(groups){
  return Object.keys(groups[0]).filter(key=>groups.some(g=>g[key]!==groups[0][key]));
}
export function describe(config,id,all=false){
  const solver=config.solver??id, params=config.algorithms[id];
  const keys=all?Object.keys(params):differences(Object.values(config.algorithms));
  return keys.map(key=>{
    const [label,,options]=definitions(solver)[key];
    return label+' '+(typeof options==='object'?options[params[key]]:params[key]);
  }).join(' · ');
}
export function seriesFor(config){
  if(!config.solver)return schema;
  const entries=Object.keys(config.algorithms).map((id,i)=>[id,{
    name:describe(config,id)||config.solver+' 同参数',color:colors[i]
  }]);
  return Object.fromEntries(entries);
}

export function setupCompare({$,fields,values,icon,expand,preview}){
  const panel=$('algorithms');
  $('config').querySelector('.sectionTitle').innerHTML='<h2>参数对比</h2><small>每次 2–6 组</small>';
  panel.innerHTML=`
    <label class="solverPick">算法<select id="solver" aria-label="对比算法"></select></label>
    <div class="presets"><select id="preset" aria-label="对照变量"></select>
      <button type="button" id="generate" title="以 A 组为基础生成单变量实验，替换现有分组">生成三组</button>
    </div>
    <div class="row groupTitle"><b id="groupCount"></b><button type="button" class="link" id="addGroup">＋ 添加组</button></div>
    <div id="groups"></div>
    <small id="differences"></small>`;
  for(const [id,s] of Object.entries(schema))$('solver').add(new Option(id+' · '+s.name,id));
  let ids=[];
  const solver=()=>$('solver').value;
  const read=id=>values(definitions(solver()),id);
  function labels(){
    const groups=ids.map(read), diff=differences(groups);
    const same=new Set(groups.map(g=>JSON.stringify(g))).size<groups.length;
    const text=diff.map(key=>definitions(solver())[key][0]).join('、');
    $('differences').textContent=(text?'差异项 · '+text+'。':'')+(same?'有重复配置，曲线将重合。':'');
    const config={solver:solver(),algorithms:Object.fromEntries(ids.map((k,j)=>[k,groups[j]]))};
    ids.forEach((id,i)=>{
      for(const key of Object.keys(groups[i])){
        $(id+key).closest('.field').classList.toggle('diff',diff.includes(key));
      }
      const label=describe(config,id)||'参数相同';
      $('summary'+id).textContent=label;
      $('summary'+id).title=label;
    });
    return config;
  }
  // Preserve partially edited fields when copying or removing another group.
  function raw(){
    return ids.map(id=>Object.fromEntries(Object.keys(definitions(solver())).map(k=>[k,$(id+k).value])));
  }
  function draw(groups,opened=-1){
    ids=[...letters.slice(0,groups.length)];
    $('groups').replaceChildren();
    $('groupCount').textContent='实验组 · '+ids.length;
    $('addGroup').disabled=ids.length>=6;
    ids.forEach((id,i)=>{
      $('groups').insertAdjacentHTML('beforeend',`
        <div class="method group" style="--accent:${colors[i]}">
          <div class="row">
            <button type="button" id="toggle${id}" aria-label="编辑 ${id} 组" aria-controls="params${id}" aria-expanded="false">
              <b>${id}</b><span id="summary${id}"></span>${icon('down')}
            </button>
            <button type="button" id="copy${id}" aria-label="复制 ${id} 组" title="复制 ${id} 组">${icon('copy')}</button>
            <button type="button" id="remove${id}" aria-label="删除 ${id} 组" title="删除 ${id} 组">${icon('minus')}</button>
          </div>
          <div class="inputs" id="params${id}" hidden>${fields(definitions(solver()),id)}</div>
        </div>`);
      for(const key of Object.keys(groups[i]))$(id+key).value=groups[i][key];
      $('toggle'+id).onclick=()=>expand(id,$('params'+id).hidden);
      $('copy'+id).disabled=ids.length>=6;
      $('remove'+id).disabled=ids.length<=2;
      $('copy'+id).onclick=()=>{
        const rows=raw();
        draw([...rows,rows[i]],rows.length);
        preview();
      };
      $('remove'+id).onclick=()=>{draw(raw().filter((_,k)=>k!==i));preview()};
      if(i===opened)expand(id,true);
    });
  }
  function reset(config,algorithm='GA'){
    $('solver').value=config?.solver??algorithm;
    const id=solver();
    $('preset').replaceChildren(...Object.keys(presets[id]).map(k=>new Option(definitions(id)[k][0],k)));
    draw(config?Object.values(config.algorithms):groupsFor(id,$('preset').value));
  }
  $('solver').oninput=e=>{
    e.stopPropagation();
    reset(null,solver());
    preview();
  };
  $('preset').oninput=e=>e.stopPropagation();
  $('generate').onclick=()=>{
    let base;
    try{base=read('A')}catch{preview();return}
    draw(groupsFor(solver(),$('preset').value,base));
    preview();
  };
  $('addGroup').onclick=()=>{draw([...raw(),defaults(solver())],ids.length);preview()};
  reset();
  return {read:labels,reset,collapse:()=>ids.forEach(id=>expand(id,false))};
}
