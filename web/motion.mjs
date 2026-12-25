// Compare undirected edges: reversing or rotating a cycle changes no roads.
export function roads(tour){
  const result=new Set();
  for(let i=0;i<tour.length;i++){
    const a=tour[i],b=tour[(i+1)%tour.length];
    result.add(Math.min(a,b)*256+Math.max(a,b));
  }
  return result;
}
function segments(a,b,coords){
  let path='';
  for(const edge of a){
    if(!b.has(edge))path+='M'+coords[edge>>8]+'L'+coords[edge&255];
  }
  return path;
}
export function routePainter(svg,coords){
  const line=svg.querySelector('.road');
  const retired=svg.querySelector('.retired');
  const fresh=svg.querySelector('.fresh');
  let previous;
  return (tour,animate)=>{
    const next=roads(tour);
    if(previous&&[...next].every(edge=>previous.has(edge)))return;
    line.setAttribute('points',tour.map(i=>coords[i]).join(' '));
    const tracer=svg.querySelector('.tracer');
    tracer.setAttribute('d','M'+line.getAttribute('points')+'Z');
    for(const path of [retired,fresh]){
      path.getAnimations().forEach(a=>a.cancel());
      path.removeAttribute('d');
    }
    if(previous&&animate){
      const old=segments(previous,next,coords);
      const added=segments(next,previous,coords);
      // For full replacements avoid layering two dense sets of crossing edges.
      const large=old.split('M').length>tour.length*0.4;
      if(old&&!large){
        retired.setAttribute('d',old);
        retired.animate([{opacity:.42},{opacity:0}],{duration:210,easing:'ease-out'});
      }
      if(added){
        fresh.setAttribute('d',added);
        fresh.animate([{opacity:large ? .16 : .72,strokeWidth:'14px'},{opacity:0,strokeWidth:'7px'}],
          {duration:large?115:320,easing:'ease-out'});
      }
    }
    previous=next;
  };
}

const num=x=>x.toLocaleString('en-US');
const fmt=x=>x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export function createChart($){
  let previous,hover;
  const svg=$('chart'),tip=$('tip');
  function inspect(){
    if(!previous||hover==null)return;
    const {data,min,max,left,right,series,names}=previous;
    const target=min+(hover-left)/(right-left)*(max-min);
    if(target>data.at(-1).used+(max-min)*0.015||hover<left){tip.hidden=true;return}
    const nearest=data.reduce((a,b)=>Math.abs(a.used-target)<Math.abs(b.used-target)?a:b);
    tip.innerHTML='评估 '+num(nearest.used)+names.map(n=>`<div><span class="dot" style="--accent:${series[n].color}"></span>${n}　${fmt(nearest.results[n].best)}</div>`).join('');
    tip.hidden=false;
    tip.style.top='4px';
    tip.style.left=Math.max(0,Math.min(right-tip.offsetWidth,hover+10))+'px';
  }
  svg.onpointermove=e=>{hover=e.clientX-svg.getBoundingClientRect().left;inspect()};
  svg.onpointerleave=()=>{hover=null;tip.hidden=true};

  return function draw(frames,cursor,names,series,budget,duration){
    const w=$('chartArea').clientWidth,h=$('chartArea').clientHeight;
    if(!frames.length||!w||!h){previous=null;return}
    const last=frames[cursor],zoom=$('zoom').checked;
    const start=zoom?frames.findIndex(f=>f.used>=last.used/2):0;
    const data=frames.slice(start,cursor+1),first=data[0];
    const left=52,right=w-15,height=h-43;
    const min=zoom?first.used:0,max=zoom?Math.max(min+1,last.used):budget;
    const high=Math.max(...names.map(n=>first.results[n].best));
    const low=zoom?Math.min(...names.map(n=>last.results[n].best)):0;
    const pad=Math.max((high-low)*.06,low*.001,1);
    const bottom=Math.max(0,low-pad);
    const divisions=h<175?4:5;
    const unit=10**Math.floor(Math.log10((high+pad-bottom)/divisions));
    const step=zoom?(high+pad-bottom)/divisions:Math.ceil((high+pad)/(unit*divisions)*2)*unit/2;
    const top=bottom+divisions*step;
    const X=v=>left+(right-left)*(v-min)/(max-min);
    const Y=v=>14+height*(top-v)/(top-bottom);
    const key=[w,h,min,max,bottom,top,...names].join('/');
    const reset=previous?.key!==key||previous?.frames!==frames;
    if(reset){
      let markup='<g font-size="11" fill="#617581">';
      for(let i=0;i<=divisions;i++){
        const v=bottom+step*i,y=Y(v);
        markup+=`<path d="M${left} ${y}H${right}" stroke="#dde6e8" stroke-dasharray="3 4"/><text x="${left-8}" y="${y+4}" text-anchor="end">${step<1?fmt(v):num(Math.round(v))}</text>`;
      }
      const ticks=Math.min(w<400?3:w<650?4:5,max-min);
      for(let i=0;i<=ticks;i++){
        const v=Math.round(min+(max-min)*i/ticks);
        markup+=`<text x="${X(v)}" y="${h-6}" text-anchor="${i===ticks?'end':'middle'}">${num(v)}</text>`;
      }
      markup+='</g><line class="playhead" y1="10" y2="'+(height+14)+'" stroke="#9bafba" stroke-dasharray="3 3"/>';
      for(const id of names){
        const color=series[id].color;
        markup+=`<polyline fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
          <g class="endPoint"><circle r="7" fill="${color}" opacity=".13"/><circle r="4" stroke="white" stroke-width="1.4" fill="${color}"/></g>`;
      }
      svg.innerHTML=markup;
    }
    const playhead=svg.querySelector('.playhead');
    const lines=svg.querySelectorAll('polyline'),dots=svg.querySelectorAll('.endPoint');
    const x=X(last.used);
    const smooth=!reset&&duration&&x>previous.x;
    playhead.setAttribute('x1',x);
    playhead.setAttribute('x2',x);
    if(smooth)playhead.animate([{transform:'translateX('+(previous.x-x)+'px)'},{transform:'translateX(0)'}],duration);
    names.forEach((name,i)=>{
      const line=lines[i],dot=dots[i];
      const y=Y(last.results[name].best);
      line.setAttribute('points',data.map(f=>X(f.used)+','+Y(f.results[name].best)).join(' '));
      dot.style.transform='translate('+x+'px,'+y+'px)';
      if(smooth){
        const oldY=Y(previous.data.at(-1).results[name].best);
        dot.animate([{transform:'translate('+previous.x+'px,'+oldY+'px)'},{transform:dot.style.transform}],duration);
        // Reveal only the appended length; clipping to a changing SVG bounding
        // box can hide the entire curve at the start of a run.
        const length=line.getTotalLength();
        const added=Math.hypot(x-previous.x,y-oldY);
        if(length>0)line.animate([
          {strokeDasharray:length+' '+length,strokeDashoffset:Math.min(length,added)},
          {strokeDasharray:length+' '+length,strokeDashoffset:0}
        ],duration);
      }
    });
    previous={key,frames,x,data,min,max,left,right,series,names};
    inspect();
  };
}
