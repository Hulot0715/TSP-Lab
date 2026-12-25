import test from 'node:test';
import assert from 'node:assert/strict';
import {cities,experiment,schema} from '../web/engine.mjs';
import {readFileSync} from 'node:fs';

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
