import test from 'node:test';
import assert from 'node:assert/strict';
import {cities,experiment,schema} from '../web/engine.mjs';
import {readFileSync} from 'node:fs';
import {presets,groupsFor,differences} from '../web/compare.mjs';
import {ranking,exportData} from '../web/records.mjs';
import {packRound,unpackRound,seedFor,summarize,averageTrace} from '../web/repeats.mjs';
import {roads} from '../web/motion.mjs';

const defaults=Object.fromEntries(Object.entries(schema).map(([id,s])=>[
  id,Object.fromEntries(Object.entries(s.fields).map(([key,field])=>[key,field[1]]))
]));
const params={n:50,citySeed:24341,seed:42,algorithms:defaults};

test('Coordinates match all three Python benchmark maps',()=>{
  const data=JSON.parse(readFileSync(new URL('../results/results.json',import.meta.url)));
  for(const c of data.instances) assert.deepEqual(cities(data.n,c.city_seed),c.points);
});

function validate(points,path,cost) {
  assert.deepEqual(path.slice().sort((a,b)=>a-b),points.map((_,i)=>i));
  let total=0;
  path.forEach((v,k)=>{
    const [x,y]=points[v],[a,b]=points[path[(k+1)%path.length]];
    total+=Math.hypot(x-a,y-b);
  });
  assert.ok(Math.abs(total-cost)<1e-7);
}

test('Best and current routes stay valid, even between generations',()=>{
  for(const n of [4,19,150]){
    const run=experiment({...params,n,citySeed:4294967295,seed:0});
    const previous={};
    for(const target of [1,2,39,40,41,79,80,81,503,999]){
      const frame=run.advance(target);
      assert.equal(frame.used,target);
      for(const [id,r] of Object.entries(frame.results)){
        validate(run.points,r.route,r.best);
        validate(run.points,r.current,r.distance);
        assert.ok(r.best<=(previous[id]??Infinity));
        assert.ok(r.best<=r.distance+1e-7);
        previous[id]=r.best;
      }
    }
  }
});

test('Checkpoint spacing and other selected solvers do not affect a run',()=>{
  const run=experiment(params);
  run.advance(1);
  run.advance(200);
  const all=run.advance(20000);
  for(const [id,cfg] of Object.entries(defaults)){
    const solo=experiment({...params,algorithms:{[id]:cfg}});
    assert.deepEqual(solo.advance(20000).results[id],all.results[id]);
  }
});

test('Custom parameters and extreme probabilities produce valid tours',()=>{
  for(const selection of ['rank','roulette','tournament']){
    const algorithms={
      SA:{temperature:0.001,cooling:0.01,period:1},
      GA:{size:3,crossover:1,mutation:1,selection},
      ACO:{size:2,beta:8,alpha:5,evaporation:1},
      PSO:{size:2,personal:1,social:1,mutation:0,inertia:1}
    };
    const run=experiment({...params,algorithms,n:12});
    for(const r of Object.values(run.advance(537).results))validate(run.points,r.route,r.best);
  }
});

test('Changing search seed leaves the map untouched',()=>{
  const a=experiment(params),b=experiment({...params,seed:900});
  assert.deepEqual(a.points,b.points);
  assert.notDeepEqual(a.advance(1).results.SA.route,b.advance(1).results.SA.route);
});

test('Every preset changes one parameter and reproduces the corresponding solo runs',()=>{
  for(const [solver,choices] of Object.entries(presets)){
    assert.deepEqual(Object.keys(choices).sort(),Object.keys(schema[solver].fields).sort());
    for(const key of Object.keys(choices)){
      const rows=groupsFor(solver,key);
      assert.deepEqual(differences(rows),[key]);
      const algorithms={A:rows[0],B:rows[1],C:rows[2]};
      const run=experiment({...params,solver,algorithms});
      const start=run.advance(1);
      const end=run.advance(603);
      for(const [id,settings] of Object.entries(algorithms)){
        const solo=experiment({...params,algorithms:{[solver]:settings}});
        // ACO's distance weight already affects the first constructed tour.
        assert.deepEqual(start.results[id],solo.advance(1).results[solver]);
        assert.deepEqual(end.results[id],solo.advance(603).results[solver]);
      }
    }
  }
});

test('Six equal groups stay tied, elapsed time excludes intervals between samples',()=>{
  const algorithms=Object.fromEntries([...('ABCDEF')].map(id=>[id,defaults.SA]));
  let now=0;
  const run=experiment({...params,solver:'SA',algorithms},()=>++now);
  const start=run.advance(1);
  now+=9999;
  const end=run.advance(499);
  const rows=ranking(start,end);
  assert.equal(rows.length,6);
  for(const r of rows){
    assert.equal(r.rank,1);
    assert.equal(r.elapsed,2);
    assert.equal(r.gain,100*(1-end.results.A.best/start.results.A.best));
    assert.deepEqual(end.results[r.id].route,end.results.A.route);
  }
});

test('Ranking uses best distance, assigning equal ranks to ties',()=>{
  const frame=values=>({results:Object.fromEntries(values.map((best,i)=>[i,{best}]))});
  const rows=ranking(frame([100,100,100,100]),frame([90,50,50,25]));
  assert.deepEqual(rows.map(r=>r.rank),[1,2,2,4]);
  assert.deepEqual(rows.map(r=>r.id),['3','1','2','0']);
  assert.equal(rows[0].gain,75);
});

test('Round seeds wrap without repeating, maps and paired runs stay aligned',()=>{
  const start=4294967294;
  const seeds=Array.from({length:100},(_,i)=>seedFor(start,i));
  assert.deepEqual(seeds.slice(0,4),[4294967294,4294967295,0,1]);
  assert.equal(new Set(seeds).size,100);
  for(const seed of seeds.slice(0,4)){
    const run=experiment({...params,seed,solver:'GA',algorithms:{A:defaults.GA,B:defaults.GA}});
    assert.deepEqual(run.points,cities(params.n,params.citySeed));
    const {results}=run.advance(500);
    assert.deepEqual(results.A,results.B);
  }
});

test('Packed checkpoints preserve every tour and score at the largest city count',()=>{
  const run=experiment({...params,n:150});
  const frames=[1,5,87,200,503].map(k=>run.advance(k));
  const packed=packRound(frames,params.seed);
  assert.deepEqual(unpackRound(structuredClone(packed)),frames);
});

test('Aggregate ranks use mean, not best; SD uses n-1, and ties share a rank',()=>{
  const rounds=[10,20,30].map((best,i)=>({seed:42+i,results:{
    A:{best,elapsed:i+1},B:{best:15,elapsed:4},C:{best:15,elapsed:2}
  }}));
  assert.deepEqual(summarize([]),[]);
  assert.equal(summarize(rounds.slice(0,1))[0].std,null);
  const rows=summarize(rounds);
  assert.deepEqual(rows.map(r=>r.rank),[1,1,3]);
  assert.equal(rows[0].std,0);
  assert.deepEqual(rows[2],{id:'A',count:3,best:10,bestSeed:42,mean:20,std:10,
    meanMs:2,totalMs:6,rank:3});
});

test('Partial experiments never enter exported statistics or mean convergence',()=>{
  const config={...params,repeats:3,budget:501};
  const search=seed=>{
    const run=experiment({...config,seed});
    return [1,21,501].map(n=>run.advance(n));
  };
  const rounds=[42,43].map(seed=>packRound(search(seed),seed));
  const frames=search(44).slice(0,2);
  const data=exportData({config,points:cities(config.n,config.citySeed),frames,rounds,phase:'stopped'});
  assert.equal(data.completed,2);
  assert.equal(data.evaluations,21);
  assert.deepEqual(data.rounds.map(r=>r.seed),[42,43]);
  assert.equal(data.summary[0].count,2);
  for(const row of data.summary){
    assert.equal(averageTrace(rounds).at(-1)[row.id],row.mean);
    assert.equal(data.averageTrace[1][row.id],(search(42)[1].results[row.id].best+
      search(43)[1].results[row.id].best)/2);
  }
});

test('Route animation recognizes rotations and reversed edges, including closure',()=>{
  const cycle=roads([0,1,2,3]);
  assert.equal(cycle.size,4);
  assert.deepEqual(cycle,roads([2,1,0,3]));
  assert.notDeepEqual(cycle,roads([0,2,1,3]));
});
