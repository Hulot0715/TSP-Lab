import {createLab} from './lab.mjs?v=4';
import {benchmarkPanel} from './benchmark.mjs?v=3';
import {historyPanel} from './records.mjs?v=4';

const main=document.querySelector('main');
const links=[...document.querySelectorAll('.tabs a')];
const views=new Map();
let current;
function select(key){
  if(!views.has(key)){
    const root=document.createElement('div');
    root.className=key;
    let controller;
    if(key==='history') controller={enter:historyPanel(root,restore)};
    else if(key==='report') controller={enter:benchmarkPanel(root)};
    else controller=createLab(root,key==='compare');
    views.set(key,{root,...controller});
  }
  return views.get(key);
}

function restore(saved){
  const key=saved.config.solver?'compare':'live';
  const target=select(key);
  if(target.paused()&&!confirm('恢复记录将替换已暂停的实验，确定继续吗？'))return;
  target.restore(saved);
  location.hash=key;
}

function navigate(){
  const link=links.find(a=>a.hash===location.hash)??links[0];
  const key=link.hash.slice(1);
  if(current===key)return;
  if(current){
    const old=views.get(current);
    old.scroll=window.scrollY;
    old.leave?.();
  }
  current=key;
  for(const a of links){
    if(a===link)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
    a.classList.toggle('paused',a!==link&&!!views.get(a.hash.slice(1))?.paused?.());
  }
  const view=select(key);
  main.replaceChildren(view.root);
  document.title='TSP Lab · '+link.textContent;
  view.enter();
  window.scrollTo(0,view.scroll??0);
}

history.scrollRestoration='manual';
window.addEventListener('hashchange',navigate);
navigate();
