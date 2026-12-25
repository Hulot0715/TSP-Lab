import {experiment} from './engine.mjs?v=3';

let run;
self.onmessage=({data})=>{
  if(data.config) run=experiment(data.config,()=>performance.now());
  const frames=data.targets.map(n=>run.advance(n));
  self.postMessage({points:data.config?run.points:null,frames});
};
