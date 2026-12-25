import {experiment} from './engine.mjs';

let run;
self.onmessage=({data})=>{
  if(data.config) run=experiment(data.config);
  const frames=data.targets.map(n=>run.advance(n));
  self.postMessage({points:data.config?run.points:null,frames});
};
