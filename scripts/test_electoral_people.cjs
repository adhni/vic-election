/* Run with node scripts/test_electoral_people.cjs. Bismillah. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..');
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
let clips=0;
const noop=()=>{},hit={isPointInPath};
const context=new Proxy({isPointInPath(){throw Error('Collision checks must use the untransformed hit canvas');},clip(){clips++;}},{get(t,k){return k in t?t[k]:noop;}});
const elements={};
function element(id){return elements[id]??={style:{},children:[],options:[],value:'',getContext:()=>context,getBoundingClientRect:()=>({width:1200,height:730,left:0,top:0}),append(...children){this.children.push(...children);this.options.push(...children);},replaceChildren(){this.children=[];},setAttribute:noop,addEventListener:noop,setPointerCapture:noop};}
let frame;
const sandbox={console,Path2D:Path,document:{getElementById:element,createElement:tag=>tag==='canvas'?{getContext:()=>hit}:{}},matchMedia:()=>({matches:false,addEventListener:noop}),devicePixelRatio:1,ResizeObserver:class{observe(){}},requestAnimationFrame:f=>frame=f,fetch:async url=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(root,url.replace('../','')),'utf8'))})};
const source=fs.readFileSync(path.join(root,'app/electoral-people.js'),'utf8').replace('  init();','  globalThis.inspect=()=>({states,people,paused,view,mode,canMove}); init();');
vm.createContext(sandbox);vm.runInContext(source,sandbox);
setImmediate(()=>{
  assert.equal(typeof frame,'function','App initialized');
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
    elements['zoom-in'].onclick();elements['zoom-in'].onclick();
    elements.map.onpointerdown({clientX:100,clientY:100,pointerId:1});elements.map.onpointermove({clientX:170,clientY:120});elements.map.onpointerup({clientX:170,clientY:120});
    elements.speed.oninput({target:{value:'2'}});
    for(let i=0;i<120;i++){timestamp+=50;frame(timestamp);}
    for(const p of people)assert(isPointInPath(p.state.path,p.x,p.y),`${mode}: ${p.state.code} containment under zoom/pan`);
    elements.state.onchange({target:{value:'DC'}});
    if(mode!=='president')assert(elements['state-detail'].children[0].textContent.includes('0 people'));
    elements.reset.onclick();assert.equal(sandbox.inspect().view.scale,1);
  }
  elements.state.onchange({target:{value:'ME'}});
  assert(elements['state-detail'].children[1].textContent.includes('1 Independent'));
  elements.pause.onclick();assert(sandbox.inspect().paused);
  assert(clips>0,'People are clipped at their state outlines');
  // Endpoints on the same landmass, but the path crosses a narrow hole.
  const ring=[[0,0],[7,0],[7,7],[0,7]],hole=[[3,1],[3.01,1],[3.01,6],[3,6]];
  const pth=new Path();for(const r of [ring,hole]){r.forEach(([x,y],i)=>i?pth.lineTo(x,y):pth.moveTo(x,y));pth.closePath();}
  const edges=[ring,hole].flatMap(r=>r.map((p,i)=>[p,r[(i+1)%r.length]]));
  const state={path:pth,edges:new Map([['0,0',edges]])};
  assert(!sandbox.inspect().canMove({state,x:2,y:3},4,3),'Reject crossing even a very narrow hole');
  assert(sandbox.inspect().canMove({state,x:1,y:3},2,3),'Allow interior movement');
  assert(!sandbox.inspect().canMove({state,x:1,y:3},-1,3),'Reject crossing the state line');
  console.log('PASS: all 3 modes, party totals, fixed presidential fills, DC exclusions, full Senate delegations, 360 animation frames at maximum pace with zoom/pan, pause/reset, sprite clipping and exact boundary crossing checks.');
});
