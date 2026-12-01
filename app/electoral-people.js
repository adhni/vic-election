/* Bismillah. Symbolic electoral delegations, inspired by the Flinders crowd lab. */
(() => {
  'use strict';
  const allocations = {
    AL:[9,0],AK:[3,0],AZ:[11,0],AR:[6,0],CA:[54,54],CO:[10,10],CT:[7,7],DE:[3,3],DC:[3,3],FL:[30,0],GA:[16,0],HI:[4,4],ID:[4,0],IL:[19,19],IN:[11,0],IA:[6,0],KS:[6,0],KY:[8,0],LA:[8,0],ME:[4,3],MD:[10,10],MA:[11,11],MI:[15,0],MN:[10,10],MS:[6,0],MO:[10,0],MT:[4,0],NE:[5,1],NV:[6,0],NH:[4,4],NJ:[14,14],NM:[5,5],NY:[28,28],NC:[16,0],ND:[3,0],OH:[17,0],OK:[7,0],OR:[8,8],PA:[19,0],RI:[4,4],SC:[9,0],SD:[3,0],TN:[11,0],TX:[40,0],UT:[6,0],VT:[3,3],VA:[13,13],WA:[12,12],WV:[4,0],WI:[10,0],WY:[3,0]
  };
  const $ = id => document.getElementById(id), canvas = $('map'), ctx = canvas.getContext('2d');
  // Hit testing uses a separate identity-transform canvas, independent of zoom/pan.
  const hit = document.createElement('canvas').getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches, labels = true, speed = 1, selected = '', states = [], people = [], last = 0;
  let mode = 'president', delegations;
  let view = {scale:1,x:0,y:0}, drag = null, moved = false;
  const W=1200,H=730, red='#cb665b',blue='#628fbd';
  const radians = Math.PI/180, n=.5*(Math.sin(29.5*radians)+Math.sin(45.5*radians));
  const C=Math.cos(29.5*radians)**2+2*n*Math.sin(29.5*radians);
  const rho0=Math.sqrt(C-2*n*Math.sin(38*radians))/n;
  function project([lon,lat]) {
    const rho=Math.sqrt(C-2*n*Math.sin(lat*radians))/n,theta=n*(lon+96)*radians;
    return [590+rho*Math.sin(theta)*1300,315-(rho0-rho*Math.cos(theta))*1300];
  }
  function inside(s,x,y) { return hit.isPointInPath(s.path,x,y,'evenodd'); }
  function point(s) {
    for(let i=0;i<30000;i++) {const x=s.bounds[0]+Math.random()*s.bounds[2],y=s.bounds[1]+Math.random()*s.bounds[3];if(inside(s,x,y))return [x,y];}
    throw new Error(`Unable to place a person in ${s.name}`);
  }
  function makeState(feature) {
    const code=feature.properties.constituency_code.split('-').pop(),name=feature.properties.district;
    const polygons=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
    let rings=polygons.flat().map(r=>r.map(project));
    if(['AK','HI','DC'].includes(code)) {
      const raw=polygons.flat().map(r=>r.map(([lon,lat])=>[lon<0?lon:lon-360,-lat]));
      const pts=raw.flat(),xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
      const minX=Math.min(...xs),minY=Math.min(...ys),rw=Math.max(...xs)-minX,rh=Math.max(...ys)-minY;
      const box=code==='AK'?[100,520,195,130]:code==='HI'?[340,577,145,80]:[552,584,46,56];
      const k=Math.min(box[2]/rw,box[3]/rh);
      rings=raw.map(r=>r.map(([x,y])=>[box[0]+(x-minX)*k,box[1]+(y-minY)*k]));
    }
    const path=new Path2D();rings.forEach(r=>{r.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath();});
    const pts=rings.flat(), xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
    const bounds=[Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)];
    const [votes,dem]=allocations[code],s={code,name,path,bounds,votes,dem,rep:votes-dem,blue:dem>votes/2,edges:new Map()};
    // Index exact boundary segments so a step cannot cut across a concave coast,
    // a hole, or a channel between islands, even when both endpoints are inside.
    for(const ring of rings) ring.forEach((a,i)=>{
      const b=ring[(i+1)%ring.length],edge=[a,b];
      for(let gx=Math.floor(Math.min(a[0],b[0])/8);gx<=Math.floor(Math.max(a[0],b[0])/8);gx++)
        for(let gy=Math.floor(Math.min(a[1],b[1])/8);gy<=Math.floor(Math.max(a[1],b[1])/8);gy++){
          const key=`${gx},${gy}`;if(!s.edges.has(key))s.edges.set(key,[]);s.edges.get(key).push(edge);
        }
    });
    // Label the largest polygon, so coastal islands do not move the label offshore.
    const largest=rings.reduce((a,b)=>Math.abs(area(a))>Math.abs(area(b))?a:b);
    const a=area(largest);let cx=0,cy=0;
    largest.forEach((p,i)=>{const q=largest[(i+1)%largest.length],f=p[0]*q[1]-q[0]*p[1];cx+=(p[0]+q[0])*f;cy+=(p[1]+q[1])*f;});
    s.label=[cx/(6*a),cy/(6*a)];
    return s;
  }
  function area(r){return r.reduce((sum,p,i)=>{const q=r[(i+1)%r.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2;}
  function resize(){const r=canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(r.width*d);canvas.height=Math.round(r.height*d);render(0);}
  function base(){const k=Math.min(canvas.width/W,canvas.height/H);ctx.setTransform(k,0,0,k,(canvas.width-W*k)/2,(canvas.height-H*k)/2);ctx.translate(view.x,view.y);ctx.scale(view.scale,view.scale);}
  const skins=['#d9a47d','#ae7653','#79503b','#e8bfa0','#5e4032'];
  function human(p,t){
    const stride=Math.sin(p.phase),size=p.size;ctx.save();ctx.translate(p.x,p.y);ctx.scale(size,size);
    ctx.fillStyle='#233d4933';ctx.beginPath();ctx.ellipse(0,1,2.9,1.2,0,0,Math.PI*2);ctx.fill();
    ctx.lineCap='round';ctx.lineWidth=1.3;ctx.strokeStyle='#253748';
    ctx.beginPath();ctx.moveTo(-.8,-3.8);ctx.lineTo(-1+stride*.9,.1);ctx.moveTo(.8,-3.8);ctx.lineTo(1-stride*.9,.1);ctx.stroke();
    ctx.strokeStyle=p.skin;ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(-1.9,-7);ctx.lineTo(-2.3-stride*.65,-3.7);ctx.moveTo(1.9,-7);ctx.lineTo(2.3+stride*.65,-3.7);ctx.stroke();
    ctx.fillStyle=partyColors[p.party];ctx.fillRect(-1.6,-8,3.2,4.6);
    if(p.backpack){ctx.fillStyle=p.party==='Democratic'?'#163a59':p.party==='Independent'?'#4b2d65':'#672c31';ctx.fillRect(-1,-7.4,2,2.6);}
    ctx.fillStyle=p.skin;ctx.beginPath();ctx.ellipse(0,-10,1.5,1.8,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#362d29';ctx.beginPath();ctx.ellipse(0,-11,1.5,.8,0,Math.PI,Math.PI*2);ctx.fill();ctx.restore();
  }
  function render(dt){
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);base();
    for(const s of states){ctx.fillStyle=s.blue?blue:red;ctx.globalAlpha=selected&&selected!==s.code?.4:1;ctx.fill(s.path,'evenodd');ctx.strokeStyle='#f5f8f8';ctx.lineWidth=1.4/view.scale;ctx.stroke(s.path);}
    ctx.globalAlpha=1;
    if(selected){const s=states.find(s=>s.code===selected);ctx.strokeStyle='#183f50';ctx.lineWidth=2.5/view.scale;ctx.stroke(s.path);}
    for(const p of people){
      if(!paused&&dt){p.phase+=dt*8*speed;const step=dt*6*speed;let x=p.x+Math.cos(p.angle)*step,y=p.y+Math.sin(p.angle)*step;
        if(canMove(p,x,y)){p.x=x;p.y=y;p.angle+=(Math.random()-.5)*.12;}else p.angle+=Math.PI*(.6+Math.random()*.8);
      }
    }
    people.sort((a,b)=>a.y-b.y);for(const p of people){ctx.globalAlpha=selected&&selected!==p.state.code?.35:1;ctx.save();ctx.clip(p.state.path,'evenodd');human(p);ctx.restore();}ctx.globalAlpha=1;
    if(labels){ctx.textAlign='center';ctx.textBaseline='middle';for(const s of states){ctx.font='bold 10px Arial';ctx.strokeStyle='#f3f7f8';ctx.lineWidth=3;const [x,y]=s.label;ctx.strokeText(s.code,x,y+9);ctx.fillStyle='#243e4b';ctx.fillText(s.code,x,y+9);}}
    ctx.font='10px Arial';ctx.fillStyle='#526f7b';ctx.textAlign='left';ctx.fillText('ALASKA',100,681);ctx.fillText('HAWAII',340,681);ctx.fillText('WASHINGTON, DC',536,660);
  }
  function tick(t){const dt=last?Math.min((t-last)/1000,.05):0;last=t;render(dt);requestAnimationFrame(tick);}
  const partyColors={Republican:'#9b302d',Democratic:'#205b9b',Independent:'#75469a'};
  const modes={
    president:{total:538,unit:'electoral vote',majority:270,source:'https://www.archives.gov/electoral-college/2024',sourceName:'National Archives',description:'The 2024 presidential election, brought to life. Each state takes its winner’s color. Its electoral votes become people, wandering within its borders.',note:'State color shows the 2024 statewide presidential winner. Maine split 3 Harris / 1 Trump; Nebraska split 4 Trump / 1 Harris. Each shirt shows the party receiving that electoral vote.'},
    house:{total:435,unit:'House seat',majority:218,source:'https://history.house.gov/Congressional-Overview/Profiles/119th/',sourceName:'U.S. House · 119th Congress',description:'All 435 voting House seats won in the 2024 election, one person per seat. Shirts show the representative’s party; state colors still show the 2024 presidential winner.',note:'House delegations reflect the 2024 election outcome: 220 Republicans and 215 Democrats. Later vacancies and special elections are excluded. DC and territorial nonvoting delegates are excluded.'},
    senate:{total:100,unit:'Senate seat',majority:51,source:'https://www.govinfo.gov/content/pkg/CCAL-119scal-2025-01-29/pdf/CCAL-119scal-2025-01-29-pt1.pdf',sourceName:'U.S. Senate · 119th Congress',description:'Two senators per state, 100 people across America. Shirts show party after the 2024 election, including continuing senators; state colors still show the 2024 presidential winner.',note:'Full post-2024 Senate: 53 Republicans, 45 Democrats and 2 Independents. Purple shirts represent Angus King (Maine) and Bernie Sanders (Vermont), who caucus with Democrats. DC has no senators.'}
  };
  function counts(s){return mode==='president'?{Republican:s.rep,Democratic:s.dem,Independent:0}:(delegations[mode][s.name]||{});}
  function canMove(p,x,y){
    if(!inside(p.state,x,y))return false;
    const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    const a=[p.x,p.y],b=[x,y],seen=new Set();
    for(let gx=Math.floor(Math.min(p.x,x)/8);gx<=Math.floor(Math.max(p.x,x)/8);gx++)
      for(let gy=Math.floor(Math.min(p.y,y)/8);gy<=Math.floor(Math.max(p.y,y)/8);gy++)
        for(const edge of p.state.edges.get(`${gx},${gy}`)||[]){
          if(seen.has(edge))continue;seen.add(edge);const [c,d]=edge;
          if(Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.min(a[0],b[0])>Math.max(c[0],d[0])||Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.min(a[1],b[1])>Math.max(c[1],d[1]))continue;
          if(cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0)return false;
        }
    return true;
  }
  function setMode(value){
    if(!modes[value]||!delegations)return;
    mode=value;$('view').value=value;people=[];
    const config=modes[mode],totals={Republican:0,Democratic:0,Independent:0};
    for(const s of states)for(const [party,count] of Object.entries(counts(s))){
      totals[party]+=count;
      for(let i=0;i<count;i++){const [x,y]=point(s);people.push({state:s,x,y,party,angle:Math.random()*Math.PI*2,phase:Math.random()*Math.PI*2,size:.8+Math.random()*.25,skin:skins[Math.floor(Math.random()*skins.length)],backpack:Math.random()<.25});}
    }
    const expected=mode==='president'?[312,226,0]:mode==='house'?[220,215,0]:[53,45,2];
    if(people.length!==config.total||['Republican','Democratic','Independent'].some((p,i)=>totals[p]!==expected[i]))throw Error('Delegation count mismatch');
    $('people-title').textContent=`${config.total} people.`;
    $('view-eyebrow').textContent=`ONE PERSON. ONE ${config.unit.toUpperCase()}.`;
    $('view-description').textContent=config.description;
    $('person-unit').textContent=`1 person = 1 ${config.unit}`;
    $('view-note').textContent=`${config.note} People stay within their own state. Figures are symbolic, not population counts. Map fills always show the 2024 presidential winner.`;
    $('view-source').href=config.source;$('view-source').textContent=`Source: ${config.sourceName}`;
    $('map').setAttribute('aria-label',`2024 presidential state colors and ${config.total} walking people representing ${config.unit}s. Use the state selector for accessible party counts.`);
    const president=mode==='president';
    $('totals').innerHTML=`<div class="candidate republican"><span>${president?'Donald Trump':'Republican'}</span><strong>${totals.Republican}</strong><small>${president?'REPUBLICAN · ELECTED':'SEATS'}</small></div><div class="candidate democrat"><span>${president?'Kamala Harris':'Democratic'}</span><strong>${totals.Democratic}</strong><small>${president?'DEMOCRATIC':'SEATS'}</small></div>${totals.Independent?`<div class="independent-total">${totals.Independent} Independent senators</div>`:''}<div class="bar" style="--majority:${config.majority/config.total*100}%"><i style="width:${totals.Republican/config.total*100}%"></i><i class="dem-segment" style="width:${totals.Democratic/config.total*100}%"></i><i class="ind-segment" style="width:${totals.Independent/config.total*100}%"></i></div><p>${config.total} ${config.unit}s <span>${config.majority} for ${president?'victory':'a majority'}</span></p>`;
    for(const option of $('state').options){const s=states.find(s=>s.code===option.value);if(s)option.textContent=`${s.name} · ${Object.values(counts(s)).reduce((a,b)=>a+b,0)} ${mode==='president'?'votes':'seats'}`;}
    document.title=`${config.total} people · ${mode==='president'?'President':mode==='house'?'House':'Senate'} · America 2024`;
    select(selected);
  }
  function select(code){
    selected=code;$('state').value=code;const s=states.find(s=>s.code===code);
    $('state-detail').replaceChildren();const h=document.createElement('h2'),p=document.createElement('p');
    const c=s?counts(s):{},total=Object.values(c).reduce((a,b)=>a+b,0);
    h.textContent=s?`${s.name} · ${total} people`:'Every seat has a place.';
    p.textContent=s?`2024 presidential winner: ${s.blue?'Kamala Harris':'Donald Trump'}. ${total?`${c.Republican||0} Republican · ${c.Democratic||0} Democratic${c.Independent?` · ${c.Independent} Independent`:''} ${mode==='president'?'electoral votes':'seats'}.`:mode==='senate'?'DC has no senators.':'DC has no voting House representative; its nonvoting delegate is excluded.'}`:'Select a state to see its delegation. Map color always shows its 2024 presidential winner.';
    $('state-detail').append(h,p);render(0);
  }
  function motion(){ $('pause').textContent=paused?'Resume motion':'Pause motion';$('pause').setAttribute('aria-pressed',String(paused));$('motion-label').textContent=paused?'THE ELECTORATE AT REST':'THE ELECTORATE IN MOTION';$('motion-dot').style.background=paused?'#899ba2':'#40866c';}
  $('view').onchange=e=>setMode(e.target.value);
  $('pause').onclick=()=>{paused=!paused;motion();};$('labels').onchange=e=>{labels=e.target.checked;render(0);};$('speed').oninput=e=>speed=Number(e.target.value);$('state').onchange=e=>select(e.target.value);
  function screen(e){const r=canvas.getBoundingClientRect(),k=Math.min(r.width/W,r.height/H);return [(e.clientX-r.left-(r.width-W*k)/2)/k,(e.clientY-r.top-(r.height-H*k)/2)/k];}
  function zoom(f,at=[W/2,H/2]){const old=view.scale,next=Math.max(1,Math.min(5,old*f));view.x=at[0]-(at[0]-view.x)*next/old;view.y=at[1]-(at[1]-view.y)*next/old;view.scale=next;if(next===1)view={scale:1,x:0,y:0};render(0);}
  $('zoom-in').onclick=()=>zoom(1.3);$('zoom-out').onclick=()=>zoom(1/1.3);$('reset').onclick=()=>{view={scale:1,x:0,y:0};select('');};
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.001),screen(e));},{passive:false});
  canvas.onpointerdown=e=>{drag=screen(e);moved=false;canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(!drag)return;const p=screen(e);if(Math.hypot(p[0]-drag[0],p[1]-drag[1])>2)moved=true;view.x+=p[0]-drag[0];view.y+=p[1]-drag[1];drag=p;render(0);};
  canvas.onpointerup=e=>{if(!moved){const p=screen(e),x=(p[0]-view.x)/view.scale,y=(p[1]-view.y)/view.scale;select([...states].reverse().find(s=>inside(s,x,y))?.code||'');}drag=null;};canvas.onpointercancel=()=>drag=null;
  reduced.addEventListener('change',e=>{paused=e.matches;motion();});
  async function init(){try{
    const [geo,data]=await Promise.all(['../data/us_president_state_boundaries.geojson','../data/us_2024_people_delegations.json'].map(async url=>{const response=await fetch(url);if(!response.ok)throw Error(`Unable to load ${url}`);return response.json();}));
    delegations=data;states=geo.features.map(makeState).sort((a,b)=>a.name.localeCompare(b.name));
    for(const s of states){const option=document.createElement('option');option.value=s.code;option.textContent=s.name;$('state').append(option);}
    setMode('president');$('loading').hidden=true;motion();resize();new ResizeObserver(resize).observe(canvas);requestAnimationFrame(tick);
  }catch(e){$('loading').textContent='Unable to load the map. Please refresh, or open this page through a local web server.';console.error(e);}}
  init();
})();
