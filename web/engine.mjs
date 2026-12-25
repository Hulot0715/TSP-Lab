// Deterministic, DOM-free TSP engine. Each generator yields one evaluation.
export const schema = {
  SA: {name:'模拟退火', color:'#2763ce', fields:{
    cooling:['降温系数',0.95,0.01,1],
    temperature:['初温倍数',0.35,0.001,10],
    period:['每轮提案数',100,1,10000,1]
  }},
  GA: {name:'遗传算法', color:'#ca650a', fields:{
    size:['种群规模',80,3,300,1],
    crossover:['交叉概率',0.9,0,1],
    mutation:['变异概率',0.35,0,1],
    selection:['选择策略','tournament',{tournament:'锦标赛',rank:'排名',roulette:'轮盘赌'}]
  }},
  ACO: {name:'蚁群算法', color:'#00846b', fields:{
    size:['蚂蚁数量',40,2,300,1],
    evaporation:['挥发率',0.3,0,1],
    alpha:['信息素权重 α',1,0,5],
    beta:['距离权重 β',3,0,8]
  }},
  PSO: {name:'离散粒子群', color:'#8450c5', fields:{
    size:['粒子数量',40,2,300,1],
    inertia:['惯性保留率',0.35,0,1],
    personal:['个体学习上限',0.55,0,1],
    social:['群体学习上限',0.8,0,1],
    mutation:['扰动概率',0.25,0,1]
  }}
};

// MT19937 and the same two-word construction as NumPy RandomState.random_sample.
function randomSource(seed) {
  const mt = new Uint32Array(624);
  mt[0] = seed;
  for (let i=1; i<624; i++) {
    const prev = mt[i-1];
    mt[i] = Math.imul(1812433253, prev ^ (prev >>> 30)) + i;
  }
  let index = 624;
  function word() {
    if (index === 624) {
      for (let i=0; i<624; i++) {
        const z = (mt[i] & 0x80000000) | (mt[(i+1)%624] & 0x7fffffff);
        mt[i] = mt[(i+397)%624] ^ (z>>>1) ^ ((z&1) ? 0x9908b0df : 0);
      }
      index = 0;
    }
    let y = mt[index++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    return (y ^ (y >>> 18)) >>> 0;
  }
  return () => ((word()>>>5)*67108864 + (word()>>>6)) / 9007199254740992;
}

export function cities(n, seed) {
  const rng=randomSource(seed);
  const xs=Array.from({length:n},()=>rng()*1000);
  return xs.map(x=>[x,rng()*1000]);
}

function problem(points) {
  const n=points.length;
  const dist=points.map(([x,y])=>Float64Array.from(points,([a,b])=>Math.hypot(x-a,y-b)));
  const mean=dist.reduce((s,row)=>s+row.reduce((a,b)=>a+b,0),0)/(n*n);
  function length(path) {
    let sum=dist[path[n-1]][path[0]];
    for(let i=1;i<n;i++) sum+=dist[path[i-1]][path[i]];
    return sum;
  }
  return {n,dist,mean,length};
}

function permutation(n,random,start=0) {
  const p=Array.from({length:n},(_,i)=>i);
  for(let i=n-1;i>start;i--) {
    const j=start+Math.floor(random()*(i-start+1));
    [p[i],p[j]]=[p[j],p[i]];
  }
  return p;
}

function pair(n,random,start=0) {
  const i=start+Math.floor(random()*(n-start));
  let j=start+Math.floor(random()*(n-start-1));
  if(j>=i) j++;
  return i<j ? [i,j] : [j,i];
}

function reverse(path,i,j) {
  while(i<j) {
    [path[i],path[j]]=[path[j],path[i]];
    i++;j--;
  }
}

function* anneal({n,dist,mean,length},random,cfg) {
  const path=permutation(n,random);
  let temperature=mean*cfg.temperature, count=0, score=length(path);
  yield {path,score};
  for(;;) {
    const [i,j]=pair(n,random);
    if(i===0 && j===n-1) continue;
    const a=path[(i+n-1)%n], b=path[i], c=path[j], d=path[(j+1)%n];
    const delta=dist[a][c]+dist[b][d]-dist[a][b]-dist[c][d];
    if(delta<=0 || random()<Math.exp(-delta/temperature)) {
      reverse(path,i,j);
      score+=delta;
    }
    if(++count%cfg.period===0) temperature=Math.max(1e-10,temperature*cfg.cooling);
    yield {path,score};
  }
}

function crossover(a,b,random) {
  const n=a.length,[i,j]=pair(n,random),child=Array(n),used=new Uint8Array(n);
  for(let k=i;k<=j;k++) {
    child[k]=a[k];
    used[a[k]]=1;
  }
  let cursor=j+1;
  for(let k=1;k<=n;k++) {
    const city=b[(j+k)%n];
    if(!used[city]) child[cursor++%n]=city;
  }
  return child;
}

function* genetic({n,length},random,cfg) {
  let pop=[];
  for(let k=0;k<cfg.size;k++) {
    const path=permutation(n,random);
    pop.push({path,score:length(path)});
    yield pop[k];
  }
  for(;;) {
    pop.sort((a,b)=>a.score-b.score);
    const weights=pop.map((p,i)=>cfg.selection==='rank'?pop.length-i:1/p.score);
    const total=weights.reduce((a,b)=>a+b);
    function pick() {
      if(cfg.selection==='tournament') {
        let winner=pop.length;
        for(let i=0;i<4;i++) winner=Math.min(winner,Math.floor(random()*pop.length));
        return pop[winner].path;
      }
      let r=random()*total;
      for(let i=0;i<pop.length;i++) if((r-=weights[i])<=0) return pop[i].path;
      return pop.at(-1).path;
    }
    const next=pop.slice(0,2);
    while(next.length<cfg.size) {
      const path=random()<cfg.crossover?crossover(pick(),pick(),random):pick().slice();
      if(random()<cfg.mutation) reverse(path,...pair(n,random));
      next.push({path,score:length(path)});
      yield next.at(-1);
    }
    pop=next;
  }
}

function* colony({n,dist,mean,length},random,cfg) {
  const trails=new Float64Array(n*n).fill(1);
  const eta=Float64Array.from(trails,(_,k)=>
    (mean/Math.max(dist[Math.floor(k/n)][k%n],1e-9))**cfg.beta);
  const weights=new Float64Array(n*n), cumulative=new Float64Array(n);
  for(;;) {
    for(let k=0;k<weights.length;k++) weights[k]=trails[k]**cfg.alpha*eta[k];
    const ants=[];
    for(let a=0;a<cfg.size;a++) {
      const left=Array.from({length:n},(_,i)=>i);
      const path=[left.splice(Math.floor(random()*n),1)[0]];
      while(left.length) {
        const offset=path.at(-1)*n;
        let sum=0;
        for(let i=0;i<left.length;i++) cumulative[i]=(sum+=weights[offset+left[i]]);
        const draw=random()*sum;
        let i=0;
        while(i<left.length-1 && draw>=cumulative[i]) i++;
        path.push(left[i]);
        left[i]=left.at(-1);
        left.pop();
      }
      ants.push({path,score:length(path)});
      yield ants.at(-1);
    }
    for(let i=0;i<trails.length;i++) trails[i]*=1-cfg.evaporation;
    for(const {path,score} of ants) {
      const amount=mean/score;
      for(let i=0;i<n;i++) {
        const a=path[i], b=path[(i+1)%n];
        trails[a*n+b]+=amount;
        trails[b*n+a]+=amount;
      }
    }
    for(let i=0;i<trails.length;i++) trails[i]=Math.max(1e-6,trails[i]);
  }
}

function attract(path,target,strength,random,moves) {
  const where=new Uint16Array(path.length);
  path.forEach((city,i)=>where[city]=i);
  for(let i=1;i<path.length;i++) {
    const j=where[target[i]];
    if(i===j || random()>=strength) continue;
    where[path[i]]=j;
    where[path[j]]=i;
    [path[i],path[j]]=[path[j],path[i]];
    moves.push([i,j]);
  }
}

function* swarm({n,length},random,cfg) {
  const particles=[];
  for(let k=0;k<cfg.size;k++) {
    const path=permutation(n,random,1),score=length(path);
    particles.push({path,score,best:path.slice(),moves:[]});
    yield {path,score};
  }
  for(;;) {
    // Freeze the global leader for a whole generation.
    const leader=particles.reduce((a,b)=>a.score<b.score?a:b).best;
    for(const p of particles) {
      const path=p.path,moves=p.moves.filter(()=>random()<cfg.inertia);
      for(const [i,j] of moves) [path[i],path[j]]=[path[j],path[i]];
      attract(path,p.best,random()*cfg.personal,random,moves);
      attract(path,leader,random()*cfg.social,random,moves);
      p.moves=moves.slice(-n);
      if(!moves.length || random()<cfg.mutation) reverse(path,...pair(n,random,1));
      const score=length(path);
      if(score<p.score) {
        p.best=path.slice();
        p.score=score;
      }
      yield {path,score};
    }
  }
}

const solvers={SA:anneal,GA:genetic,ACO:colony,PSO:swarm};

export function experiment({n,citySeed,seed,algorithms,solver},clock) {
  const points=cities(n,citySeed), instance=problem(points);
  const searches=Object.entries(algorithms).map(([id,params])=>{
    // In comparison mode A–F are independent runs of the same solver.
    const stream=solvers[solver ?? id](instance,randomSource(seed),params);
    let best=Infinity,route,current,elapsed=0;
    return {id,advance(count) {
      const start=clock?.();
      for(let i=0;i<count;i++) {
        current=stream.next().value;
        if(current.score<best-1e-8) {
          best=instance.length(current.path);
          route=current.path.slice();
        }
      }
      if(clock)elapsed+=clock()-start;
      return {best,route,current:current.path.slice(),distance:instance.length(current.path),elapsed};
    }};
  });
  let used=0;
  return {points,advance(target) {
    if(!Number.isInteger(target)||target<=used) throw Error('Invalid checkpoint');
    const results=Object.fromEntries(searches.map(s=>[s.id,s.advance(target-used)]));
    used=target;
    return {used,results};
  }};
}
