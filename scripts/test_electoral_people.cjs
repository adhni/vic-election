/* Run with node scripts/test_electoral_people.cjs. Bismillah. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const australian=process.argv.includes('--australia');
class Path {
  constructor(){this.rings=[];}
  moveTo(x,y){this.rings.push([[x,y]]);}
  lineTo(x,y){this.rings.at(-1).push([x,y]);}
  closePath(){}
}
function isPointInPath(path,x,y){
  let hit=false;
  for(const ring of path.rings){let inside=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[i],b=ring[j];
      if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
    }
    if(inside)hit=!hit;
  }
  return hit;
}
let clips=0,mapFills=0,draws=0,vectorDraws=0,createdCanvases=0;
const noop=()=>{},hit={isPointInPath};
const context=new Proxy({isPointInPath(){throw Error('Collision checks must use the untransformed hit canvas');},clip(){clips++;},fill(p){if(p instanceof Path)mapFills++;},fillRect(){vectorDraws++;},drawImage(){draws++;},clearRect(){draws++;}},{get(t,k){return k in t?t[k]:noop;}});
const elements={},listeners={};
function element(id){return elements[id]??={style:{},dataset:{},classList:{toggle:noop},hidden:true,offsetWidth:268,offsetHeight:310,children:[],options:[],value:'',getContext:()=>context,getBoundingClientRect:()=>({width:1200,height:730,left:0,top:0}),append(...children){this.children.push(...children);this.options.push(...children);},replaceChildren(){this.children=[];},setAttribute:noop,addEventListener:noop,setPointerCapture:noop};}
let frame;
const media={matches:false,addEventListener:noop};
const sandbox={console,Path2D:Path,document:{body:{dataset:{election:australian?'australia-2025':''}},addEventListener:(type,fn)=>listeners[type]=fn,getElementById:element,createElement:tag=>{if(tag!=='canvas')return element(`node-${Math.random()}`);const index=createdCanvases++;return {width:300,height:150,getContext:()=>index===0?hit:context};}},URLSearchParams,location:{search:''},matchMedia:()=>media,devicePixelRatio:1,ResizeObserver:class{observe(){}},requestAnimationFrame:f=>frame=f,fetch:async url=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(root,url.replace('../','')),'utf8'))})};
const source=fs.readFileSync(path.join(root,'app/electoral-people.js'),'utf8').replace('  init();','  globalThis.inspect=()=>({states,people,paused,view,mode,canMove,selected,hovered}); init();');
vm.createContext(sandbox);vm.runInContext(source,sandbox);
setImmediate(()=>{
  assert.equal(typeof frame,'function','App initialized');
  if(australian){checkAustralia();return;}
  const expected={president:[538,312,226,0],house:[435,220,215,0],senate:[100,53,45,2]};
  const fills=sandbox.inspect().states.map(s=>s.blue);
  let timestamp=0;
  for(const [mode,counts] of Object.entries(expected)){
    elements.view.onchange({target:{value:mode}});
    const {states,people}=sandbox.inspect();
    assert.equal(states.length,51);assert.equal(people.length,counts[0]);
    ['Republican','Democratic','Independent'].forEach((party,i)=>assert.equal(people.filter(p=>p.party===party).length,counts[i+1]));
    assert.deepEqual(states.map(s=>s.blue),fills,'Presidential fills stay fixed');
    for(const s of states){assert(s.label.every(Number.isFinite));if(mode==='senate')assert.equal(people.filter(p=>p.state===s).length,s.code==='DC'?0:2);}
    const resident=people.find(p=>p.state.code==='TX'),event={clientX:resident.x,clientY:resident.y,pointerType:'mouse',pointerId:1};
    elements.map.onpointermove(event);
    frame(timestamp+=50);
    assert.equal(sandbox.inspect().hovered,'TX');assert.equal(elements['card-name'].textContent,'Texas');assert.equal(elements['state-card'].hidden,false);
    assert.equal(elements['card-total'].textContent,mode==='president'?40:mode==='house'?38:2);
    elements.map.onpointerdown(event);elements.map.onpointerup(event);
    assert.equal(sandbox.inspect().selected,'TX');assert.equal(elements['clear-state'].hidden,false);
    elements.map.onpointerleave();assert.equal(elements['state-card'].hidden,false,'Pinned card survives pointer leave');
    elements.view.onchange({target:{value:mode}});assert.equal(sandbox.inspect().selected,'TX','Pin survives mode change');
    listeners.keydown({key:'Escape'});assert.equal(elements['state-card'].hidden,true);assert.equal(sandbox.inspect().selected,'');
    elements['zoom-in'].onclick();elements['zoom-in'].onclick();
    elements.map.onpointerdown({clientX:100,clientY:100,pointerId:1});elements.map.onpointermove({clientX:170,clientY:120});elements.map.onpointerup({clientX:170,clientY:120});
    elements.speed.oninput({target:{value:'2'}});
    for(let i=0;i<120;i++){timestamp+=50;frame(timestamp);}
    for(const p of people)assert(isPointInPath(p.state.path,p.x,p.y),`${mode}: ${p.state.code} containment under zoom/pan`);
    elements.state.onchange({target:{value:'DC'}});
    if(mode!=='president')assert(elements['state-detail'].children[0].textContent.includes('0 people'));
    elements.reset.onclick();assert.equal(sandbox.inspect().view.scale,1);
    frame(timestamp+=50);
    const savedFills=mapFills,savedClips=clips,savedVectors=vectorDraws;
    frame(timestamp+=50);
    assert.equal(mapFills,savedFills,'Unchanged map fills are cached across animation frames');
    assert.equal(clips-savedClips,mode==='president'?51:50,'Clip once per occupied state, not per person');
    assert.equal(vectorDraws,savedVectors,'Walking poses reuse cached sprites');
  }
  elements.state.onchange({target:{value:'ME'}});
  assert(elements['state-detail'].children[1].textContent.includes('1 Independent'));
  media.matches=true;frame(timestamp+=50);assert(sandbox.inspect().paused,'Live reduced-motion changes pause the map');
  elements.pause.onclick();frame(timestamp+=50);assert(!sandbox.inspect().paused,'Explicit resume remains available');
  media.matches=false;frame(timestamp+=50);assert(!sandbox.inspect().paused);
  elements.pause.onclick();assert(sandbox.inspect().paused);
  frame(timestamp+=50);const pausedDraws=draws;frame(timestamp+=50);
  assert.equal(draws,pausedDraws,'Paused map does not repaint while idle');
  elements.labels.onchange({target:{checked:false}});frame(timestamp+=50);
  assert(draws>pausedDraws,'Paused controls still trigger a redraw');
  elements['clear-state'].onclick();assert.equal(sandbox.inspect().selected,'');assert.equal(elements['state-card'].hidden,true);
  sandbox.devicePixelRatio=2;frame(timestamp+=50);
  assert.equal(elements.map.width,2400,'Canvas resolution updates when display density changes');
  assert(clips>0,'People are clipped at their state outlines');
  // Endpoints on the same landmass, but the path crosses a narrow hole.
  const ring=[[0,0],[7,0],[7,7],[0,7]],hole=[[3,1],[3.01,1],[3.01,6],[3,6]];
  const pth=new Path();for(const r of [ring,hole]){r.forEach(([x,y],i)=>i?pth.lineTo(x,y):pth.moveTo(x,y));pth.closePath();}
  const edges=[ring,hole].flatMap(r=>r.map((p,i)=>[p,r[(i+1)%r.length]]));
  const state={path:pth,edges:new Map([['0,0',edges]])};
  assert(!sandbox.inspect().canMove({state,x:2,y:3},4,3),'Reject crossing even a very narrow hole');
  assert(sandbox.inspect().canMove({state,x:1,y:3},2,3),'Allow interior movement');
  assert(!sandbox.inspect().canMove({state,x:1,y:3},-1,3),'Reject crossing the state line');
  console.log('PASS: all 3 modes and allocations, exact containment, map caching, one clip per state, no paused repaint, paused controls, hover/pinning, zoom/pan and reduced-motion changes.');
});

function checkAustralia(){
  const {states,people}=sandbox.inspect(),regions={NSW:46,VIC:38,QLD:30,WA:16,SA:10,TAS:5,ACT:3,NT:2};
  const expected={'Australian Labor Party':94,Liberal:18,'Liberal National Party of Queensland':16,'The Nationals':9,Independent:10,'The Greens':1,'Centre Alliance':1,"Katter's Australian Party (KAP)":1};
  assert.equal(states.length,8);assert.equal(people.length,150);
  assert.equal(new Set(people.map(p=>p.member.division_id)).size,150,'One distinct elected member per figure');
  for(const [party,n] of Object.entries(expected))assert.equal(people.filter(p=>p.party===party).length,n);
  for(const s of states){assert.equal(s.people.length,regions[s.code]);assert(s.label.every(Number.isFinite));assert.equal(s.leader,s.code==='QLD'?'Coalition':'Labor');}
  let t=0;
  const qld=people.find(p=>p.state.code==='QLD'),event={clientX:qld.x,clientY:qld.y,pointerType:'mouse',pointerId:1};
  elements.map.onpointermove(event);frame(t+=50);assert.equal(elements['card-name'].textContent,'Queensland');assert.equal(elements['card-total'].textContent,30);
  assert(elements['card-winner'].textContent.includes('Coalition'));
  elements.map.onpointerdown(event);elements.map.onpointerup(event);assert.equal(sandbox.inspect().selected,'QLD');
  elements['zoom-in'].onclick();elements['zoom-in'].onclick();
  elements.map.onpointerdown({clientX:100,clientY:100,pointerId:1});elements.map.onpointermove({clientX:160,clientY:120});elements.map.onpointerup({clientX:160,clientY:120});
  elements.speed.oninput({target:{value:'2'}});
  for(let i=0;i<200;i++){frame(t+=50);if(i%20===0)for(const p of people)assert(isPointInPath(p.state.path,p.x,p.y),p.state.code+' boundary containment');}
  const savedClips=clips,savedFills=mapFills,savedVectors=vectorDraws;frame(t+=50);
  assert.equal(clips-savedClips,8);assert.equal(mapFills,savedFills);assert.equal(vectorDraws,savedVectors,'Eight-party sprites remain cached');
  elements.state.onchange({target:{value:'ACT'}});assert(elements['state-detail'].children[0].textContent.includes('3 people'));
  const act=states.find(s=>s.code==='ACT');assert(act.bounds[2]>35&&act.bounds[3]>50,'ACT has a usable inset');
  elements.pause.onclick();frame(t+=50);const before=draws;frame(t+=50);assert.equal(draws,before,'Paused Australia view does not repaint');
  elements.labels.onchange({target:{checked:false}});frame(t+=50);assert(draws>before,'Paused controls remain responsive');
  elements['clear-state'].onclick();assert.equal(elements['state-card'].hidden,true);
  elements.reset.onclick();assert.equal(sandbox.inspect().view.scale,1);
  console.log('PASS Australia: 150 named members, all 8 party totals and regional delegations, ACT inset, 200 frames of exact containment, hover/pin, zoom/pan, cached map/sprites and idle pause.');
}
