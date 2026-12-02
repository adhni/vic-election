/* Bismillah. Symbolic electoral delegations, inspired by the Flinders crowd lab. */
(() => {
  'use strict';
  const allocations = {
    AL:[9,0],AK:[3,0],AZ:[11,0],AR:[6,0],CA:[54,54],CO:[10,10],CT:[7,7],DE:[3,3],DC:[3,3],FL:[30,0],GA:[16,0],HI:[4,4],ID:[4,0],IL:[19,19],IN:[11,0],IA:[6,0],KS:[6,0],KY:[8,0],LA:[8,0],ME:[4,3],MD:[10,10],MA:[11,11],MI:[15,0],MN:[10,10],MS:[6,0],MO:[10,0],MT:[4,0],NE:[5,1],NV:[6,0],NH:[4,4],NJ:[14,14],NM:[5,5],NY:[28,28],NC:[16,0],ND:[3,0],OH:[17,0],OK:[7,0],OR:[8,8],PA:[19,0],RI:[4,4],SC:[9,0],SD:[3,0],TN:[11,0],TX:[40,0],UT:[6,0],VT:[3,3],VA:[13,13],WA:[12,12],WV:[4,0],WI:[10,0],WY:[3,0]
  };
  const isAustralia = document.body?.dataset.election === 'australia-2025';
  const $ = id => document.getElementById(id), canvas = $('map'), ctx = canvas.getContext('2d');
  // Hit testing uses a separate identity-transform canvas, independent of zoom/pan.
  const hit = document.createElement('canvas').getContext('2d');
  const districtBackground=document.createElement('div');districtBackground.className='map-background';districtBackground.hidden=true;
  if(isAustralia)canvas.before?.(districtBackground);
  let backgroundStates=null;
  const mapLayer = document.createElement('canvas'), labelLayer = document.createElement('canvas');
  const mapCtx = mapLayer.getContext('2d'), labelCtx = labelLayer.getContext('2d');
  const spriteSheet = document.createElement('canvas'), spriteCtx = spriteSheet.getContext('2d');
  let spriteScale = 0, spriteWidth = 0, spriteHeight = 0, stylesPerColumn = 30;
  const spriteRows = new Map(), walkFrames = 24;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let motionPreference = reduced.matches;
  let paused = reduced.matches, labels = true, speed = 1, selected = '', states = [], people = [], last = 0;
  let mode = isAustralia?'house':'president', delegations, countryData, australiaFit, hovered = '', cardAnchor = null, cardKey = '';
  let geography = 'state', stateGeo, districtGeo, actFit;
  const regionData = code => geography === 'district' ? districtRegions[code] : countryData.regions[code];
  let districtRegions = {};
  const geometryCache = new Map(), districtLayouts = new Map();
  const relaxed = () => isAustralia && geography === 'district';
  let layoutKey = '', cityGroups = [];
  let dragOrigin = null;
  let needsRender = true, pendingHover = null, layerKey = '', renderDpr = 0;
  let view = {scale:1,x:0,y:0}, drag = null, moved = false;
  const W=1200,H=730, red='#d28d83',blue='#88aac9';
  const radians = Math.PI/180, n=.5*(Math.sin(29.5*radians)+Math.sin(45.5*radians));
  const C=Math.cos(29.5*radians)**2+2*n*Math.sin(29.5*radians);
  const rho0=Math.sqrt(C-2*n*Math.sin(38*radians))/n;
  function australianRaw([lon,lat]) {
    const a=.5*(Math.sin(-18*radians)+Math.sin(-36*radians));
    const c=Math.cos(-18*radians)**2+2*a*Math.sin(-18*radians);
    const r0=Math.sqrt(c-2*a*Math.sin(-28*radians))/a,r=Math.sqrt(c-2*a*Math.sin(lat*radians))/a,t=a*(lon-134)*radians;
    return [r*Math.sin(t),-(r0-r*Math.cos(t))];
  }
  function fitAustralia(geo){
    const coords=[];
    const visit=value=>{if(typeof value[0]==='number')coords.push(australianRaw(value));else value.forEach(visit);};
    geo.features.forEach(f=>visit(f.geometry.coordinates));
    const xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]),left=Math.min(...xs),top=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-top;
    const k=Math.min(1020/width,620/height);australiaFit={left,top,k,x:(W-width*k)/2,y:40};
  }
  function project([lon,lat]) {
    if(isAustralia){const [x,y]=australianRaw([lon,lat]),f=australiaFit;return [f.x+(x-f.left)*f.k,f.y+(y-f.top)*f.k];}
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
    if(isAustralia&&(code==='ACT'||(geography==='district'&&regionData(code).state==='ACT'))){
      if(geography==='state'){
        const points=rings.flat(),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
        const x=Math.min(...xs),y=Math.min(...ys),k=Math.min(62/(Math.max(...xs)-x),85/(Math.max(...ys)-y));actFit={x,y,k};
      }
      // Bean also includes Norfolk Island: keep it in a separate visible inset.
      const offshore=geography==='district'?polygons.flat().map((r,i)=>r[0][0]>160?i:-1).filter(i=>i>=0):[];
      let islandFit;
      if(offshore.length){const points=offshore.flatMap(i=>rings[i]),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);islandFit={x:Math.min(...xs),y:Math.min(...ys),k:Math.min(25/(Math.max(...xs)-Math.min(...xs)),25/(Math.max(...ys)-Math.min(...ys)))};}
      rings=rings.map((r,i)=>r.map(p=>offshore.includes(i)?[1130+(p[0]-islandFit.x)*islandFit.k,460+(p[1]-islandFit.y)*islandFit.k]:[1040+(p[0]-actFit.x)*actFit.k,520+(p[1]-actFit.y)*actFit.k]));
    }
    if(!isAustralia&&['AK','HI','DC'].includes(code)) {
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
    const [votes,dem]=isAustralia?[Object.values(regionData(code).counts).reduce((a,b)=>a+b,0),0]:allocations[code],s={code,name,path,bounds,votes,dem,rep:votes-dem,blue:dem>votes/2,edges:new Map()};
    if(isAustralia){s.fill=regionData(code).fill;s.leader=regionData(code).leader;}
    // Index exact boundary segments so a step cannot cut across a concave coast,
    // a hole, or a channel between islands, even when both endpoints are inside.
    if(!relaxed())for(const ring of rings) ring.forEach((a,i)=>{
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
    if(relaxed())s.svgPath=rings.map(r=>r.map(([x,y],i)=>`${i?'L':'M'}${x.toFixed(2)},${y.toFixed(2)}`).join('')+'Z').join('');
    if(relaxed()){s.anchor=feature.properties.anchor?project(feature.properties.anchor):s.label;if(regionData(code).state==='ACT'){const [x,y]=s.anchor;s.anchor=[1040+(x-actFit.x)*actFit.k,520+(y-actFit.y)*actFit.k];}}
    return s;
  }
  function area(r){return r.reduce((sum,p,i)=>{const q=r[(i+1)%r.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2;}
  function invalidate(){needsRender=true;}
  function resize(){
    const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;renderDpr=Math.min(devicePixelRatio||1,2);
    const width=Math.round(r.width*renderDpr),height=Math.round(r.height*renderDpr);
    if(canvas.width!==width||canvas.height!==height){
      canvas.width=mapLayer.width=labelLayer.width=width;
      canvas.height=mapLayer.height=labelLayer.height=height;layerKey='';
    }
    invalidate();positionCard();
  }
  function base(target=ctx){const k=Math.min(canvas.width/W,canvas.height/H);target.setTransform(k,0,0,k,(canvas.width-W*k)/2,(canvas.height-H*k)/2);target.translate(view.x,view.y);target.scale(view.scale,view.scale);}
  const skins=['#d9a47d','#ae7653','#79503b','#e8bfa0','#5e4032'];
  function paintHuman(target,p,stride){
    const size=p.size;target.save();target.translate(p.x,p.y);target.scale(size,size);
    target.fillStyle='#233d491c';target.beginPath();target.ellipse(0,1,2.9,1.2,0,0,Math.PI*2);target.fill();
    target.lineCap='round';target.lineWidth=1.5;target.strokeStyle='#273647';
    target.beginPath();target.moveTo(-.8,-3.8);target.lineTo(-1+stride*.9,.1);target.moveTo(.8,-3.8);target.lineTo(1-stride*.9,.1);target.stroke();
    target.strokeStyle=p.skin;target.lineWidth=1.1;target.beginPath();target.moveTo(-1.9,-7);target.lineTo(-2.3-stride*.65,-3.7);target.moveTo(1.9,-7);target.lineTo(2.3+stride*.65,-3.7);target.stroke();
    target.fillStyle=partyColors[p.party];target.fillRect(-1.85,-8.2,3.7,4.9);
    target.fillStyle='#ffffff50';target.fillRect(-1.5,-8,2.9,.65);
    if(p.backpack){target.fillStyle=isAustralia?'#314651':p.party==='Democratic'?'#163a59':p.party==='Independent'?'#4b2d65':'#672c31';target.fillRect(-.8,-7.2,1.6,2.4);}
    target.fillStyle=p.skin;target.beginPath();target.ellipse(0,-10,1.5,1.8,0,0,Math.PI*2);target.fill();target.fillStyle='#362d29';target.beginPath();target.ellipse(0,-11,1.5,.8,0,Math.PI,Math.PI*2);target.fill();target.restore();
  }
  function prepareSprites(){
    // Share walking poses across clothing/skin combinations instead of repainting
    // every limb each frame. State clipping and movement still use exact outlines.
    const k=Math.min(canvas.width/W,canvas.height/H)*view.scale;
    const scale=Math.max(1,Math.min(isAustralia?4:8,2**Math.ceil(Math.log2(k*(relaxed()?(people[0]?.size||1):1.5)))));
    if(scale===spriteScale)return;
    spriteScale=scale;spriteWidth=10*scale;spriteHeight=17*scale;spriteRows.clear();
    const styles=Object.keys(partyColors).length*skins.length*2;
    const columns=Math.max(1,Math.round(Math.sqrt(styles*spriteHeight/(spriteWidth*(walkFrames+1)))));
    stylesPerColumn=Math.ceil(styles/columns);
    spriteSheet.width=spriteWidth*(walkFrames+1)*columns;spriteSheet.height=spriteHeight*stylesPerColumn;
  }
  function human(p){
    const key=`${p.party}:${p.skin}:${p.backpack}`;
    let row=spriteRows.get(key);
    if(row===undefined){
      row=spriteRows.size;spriteRows.set(key,row);
      const template={...p,x:0,y:0,size:1};
      for(let pose=0;pose<=walkFrames;pose++){
        spriteCtx.setTransform(spriteScale,0,0,spriteScale,(Math.floor(row/stylesPerColumn)*(walkFrames+1)+pose)*spriteWidth+5*spriteScale,(row%stylesPerColumn)*spriteHeight+14*spriteScale);
        paintHuman(spriteCtx,template,pose===walkFrames?0:Math.sin(pose*Math.PI*2/walkFrames));
      }
    }
    const pose=p.pauseFor>0?walkFrames:Math.round(p.phase/(Math.PI*2)*walkFrames)%walkFrames;
    ctx.drawImage(spriteSheet,(Math.floor(row/stylesPerColumn)*(walkFrames+1)+pose)*spriteWidth,(row%stylesPerColumn)*spriteHeight,spriteWidth,spriteHeight,p.x-5*p.size,p.y-14*p.size,10*p.size,17*p.size);
  }
  function cacheMap(active){
    const key=[canvas.width,canvas.height,view.x,view.y,view.scale,active,labels].join(':');
    const screenScale=Math.min(canvas.getBoundingClientRect().width/W,canvas.getBoundingClientRect().height/H)*view.scale;
    if(key===layerKey)return;
    layerKey=key;
    for(const target of [mapCtx,labelCtx]){
      target.setTransform(1,0,0,1,0,0);target.clearRect(0,0,canvas.width,canvas.height);base(target);
    }
    drawMap(active,mapCtx,labelCtx);
  }
  function drawMap(active,mapCtx,labelCtx,labelsOnly=false){
    const screenScale=Math.min(canvas.getBoundingClientRect().width/W,canvas.getBoundingClientRect().height/H)*view.scale;
    if(!labelsOnly)for(const s of states){
      mapCtx.fillStyle=s.fill||(s.blue?blue:red);mapCtx.globalAlpha=relaxed()?(active===s.code?.65:.22):active&&active!==s.code?.68:1;mapCtx.fill(s.path,'evenodd');
      mapCtx.strokeStyle='#f5f8f8';mapCtx.lineWidth=1.2/view.scale;mapCtx.stroke(s.path);
    }
    mapCtx.globalAlpha=1;
    if(relaxed()&&labels){
      mapCtx.font=`${11/screenScale}px Arial`;mapCtx.textAlign='center';
      for(const group of cityGroups){
        mapCtx.strokeStyle='#6b879455';mapCtx.lineWidth=1/screenScale;
        mapCtx.beginPath();mapCtx.moveTo(...group.anchor);mapCtx.lineTo(group.x,group.y);mapCtx.stroke();
        const width=(group.name.length*7+14)/screenScale;
        mapCtx.fillStyle='#f4f8faee';mapCtx.fillRect(group.x-width/2,group.y-10/screenScale,width,15/screenScale);
        mapCtx.fillStyle='#476573';mapCtx.fillText(group.name,group.x,group.y+1/screenScale);
      }
    }
    if(active){const s=states.find(s=>s.code===active);if(s){labelCtx.strokeStyle='#244956';labelCtx.lineWidth=relaxed()?1.5/screenScale:2/view.scale;labelCtx.stroke(s.path);}}
    if(labels){
      labelCtx.textAlign='center';labelCtx.textBaseline='middle';
      for(const s of states){
        labelCtx.globalAlpha=active&&active!==s.code?.55:1;labelCtx.font=`${active===s.code?'bold':'500'} ${relaxed()?12/screenScale:11}px Arial`;
        labelCtx.strokeStyle='#f3f7f899';labelCtx.lineWidth=relaxed()?3/screenScale:2.5;
        const [x,y]=s.label;if(relaxed()&&active!==s.code)continue;
        const label=geography==='district'?s.name:s.code;labelCtx.strokeText(label,x,y+9);labelCtx.fillStyle='#243e4b';labelCtx.fillText(label,x,y+9);
      }
    }
    labelCtx.globalAlpha=1;labelCtx.font='10px Arial';labelCtx.fillStyle='#526f7b';labelCtx.textAlign='left';
    if(isAustralia){labelCtx.fillText('ACT · ENLARGED',1025,632);if(geography==='district')labelCtx.fillText('NORFOLK I. · BEAN',1045,447);}
    else{labelCtx.fillText('ALASKA',100,681);labelCtx.fillText('HAWAII',340,681);labelCtx.fillText('WASHINGTON, DC',536,660);}
  }
  function layoutDistrictPeople(){
    // Zoom is a camera transform. Only a viewport resize can change this layout.
    const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const cssScale=Math.min(rect.width/W,rect.height/H);
    const key=[rect.width,rect.height].join(':');if(layoutKey===key)return;layoutKey=key;
    const apply=layout=>{cityGroups=layout.groups;people.forEach((p,i)=>{const c=layout.homes[i];p.homeX=p.x=c[0];p.homeY=p.y=c[1];p.layoutSize=p.size=c[2];});};
    const cached=districtLayouts.get(key);if(cached){apply(cached);layerKey='';return;}
    const size=(rect.width<600?1.15:1.45)/cssScale,dx=12*size,dy=18*size;
    const cities=[['Sydney',151.21,-33.87,.9,.65],['Melbourne',144.96,-37.81,.9,.6],['SE QLD',153,-27.7,.8,1.4],['Perth',115.86,-31.95,.7,.65],['Adelaide',138.6,-34.93,.65,.6]];
    const groups=new Map();
    for(const p of people){
      const coord=districtGeo.features.find(f=>f.properties.district===p.state.name).properties.anchor;
      const city=regionData(p.state.code).state==='ACT'?null:cities.find(c=>Math.hypot((coord[0]-c[1])/c[3],(coord[1]-c[2])/c[4])<=1);
      const id=city?city[0]:p.state.code;
      if(!groups.has(id)){const anchor=city?project([city[1],city[2]]):p.state.anchor;groups.set(id,{name:city?city[0]:'',anchor,x:anchor[0],y:anchor[1],members:[]});}
      groups.get(id).members.push(p);
    }
    const blocks=[...groups.values()];
    for(const g of blocks){
      const cols=Math.ceil(Math.sqrt(g.members.length*1.2)),rows=Math.ceil(g.members.length/cols);
      g.width=cols*dx+4*size;g.height=rows*dy+(g.name?16:4)*size;
      g.members.forEach((p,i)=>{p.offsetX=(i%cols-(cols-1)/2)*dx;p.offsetY=(Math.floor(i/cols)-(rows-1)/2)*dy+(g.name?5*size:0);});
    }
    const extraY=Math.max(0,(rect.height/cssScale-H)/2);
    // Move whole city groups, keeping their figures together and their names clear.
    for(let pass=0;pass<240;pass++){
      if(pass<140)for(const g of blocks){g.x+=(g.anchor[0]-g.x)*.015;g.y+=(g.anchor[1]-g.y)*.015;}
      for(let i=0;i<blocks.length;i++)for(let j=i+1;j<blocks.length;j++){
        const a=blocks[i],b=blocks[j],x=b.x-a.x,y=b.y-a.y;
        const ox=(a.width+b.width)/2+3*size-Math.abs(x),oy=(a.height+b.height)/2+3*size-Math.abs(y);
        if(ox<=0||oy<=0)continue;
        if(ox<oy){const step=(ox+.01)*.5*(x<0?-1:1);a.x-=step;b.x+=step;}
        else{const step=(oy+.01)*.5*(y<0?-1:1);a.y-=step;b.y+=step;}
      }
      for(const g of blocks){g.x=Math.max(g.width/2+10,Math.min(W-g.width/2-10,g.x));g.y=Math.max(-extraY+g.height/2+10,Math.min(H+extraY-g.height/2-10,g.y));}
    }
    for(const g of blocks)for(const p of g.members){p.homeX=p.x=g.x+p.offsetX;p.homeY=p.y=g.y+p.offsetY;p.layoutSize=p.size=size;}
    cityGroups=blocks.filter(g=>g.name).map(g=>({name:g.name,x:g.x,y:g.y-g.height/2+8*size,anchor:g.anchor}));
    if(districtLayouts.size>=4)districtLayouts.delete(districtLayouts.keys().next().value);
    districtLayouts.set(key,{groups:cityGroups,homes:people.map(p=>[p.homeX,p.homeY,p.size])});layerKey='';
  }
  function updateDistrictBackground(){
    districtBackground.hidden=!relaxed();if(!relaxed())return;
    const rect=canvas.getBoundingClientRect(),k=Math.min(rect.width/W,rect.height/H);
    districtBackground.style.height=`${rect.height}px`;
    if(backgroundStates!==states){
      districtBackground.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" aria-hidden="true">${states.map(s=>`<path d="${s.svgPath}" fill="${s.fill}" fill-opacity=".22" fill-rule="evenodd" stroke="#f5f8f8" stroke-width="1.2"/>`).join('')}</svg>`;
      backgroundStates=states;
    }
    const x=(rect.width-W*k)/2*(1-view.scale)+view.x*k,y=(rect.height-H*k)/2*(1-view.scale)+view.y*k;
    const svg=districtBackground.firstElementChild;
    if(svg)svg.style.transform=`translate(${x}px,${y}px) scale(${view.scale})`;
  }
  function render(dt){
    if(!canvas.width||!canvas.height)return;
    const active=selected||hovered;updateDistrictBackground();if(relaxed()){layoutDistrictPeople();for(const p of people)p.size=p.layoutSize*Math.min(view.scale,2)/view.scale;}if(!relaxed())cacheMap(active);prepareSprites();
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
    if(relaxed()){base();drawMap(selected,ctx,ctx,true);}else{ctx.drawImage(mapLayer,0,0);base();}
    for(const p of people){
      if(relaxed()){
        if(!paused&&dt&&p.state.code!==selected){
          p.motionClock+=dt*speed;const cycle=p.motionClock%24;
          p.pauseFor=cycle<3?0:1;p.phase=cycle*4;
          const step=cycle<3?Math.sin(cycle/3*Math.PI*2)*p.size*.75:0;
          p.x=p.homeX+step;p.y=p.homeY;
        }
        if(p.state.code===selected)p.pauseFor=1;
        continue;
      }
      if(!paused&&dt){
        if(p.pauseFor>0){p.pauseFor=Math.max(0,p.pauseFor-dt*speed);continue;}
        p.wanderFor-=dt*speed;
        if(p.wanderFor<=0){p.wanderFor=3+Math.random()*7;p.turnRate=(Math.random()-.5)*.45;if(Math.random()<.3){p.pauseFor=.6+Math.random()*1.4;continue;}}
        p.phase+=dt*8*speed;p.angle+=p.turnRate*dt*speed;
        const step=dt*6*speed,x=p.x+Math.cos(p.angle)*step,y=p.y+Math.sin(p.angle)*step;
        if(canMove(p,x,y)){p.x=x;p.y=y;}else p.angle+=Math.PI*(.6+Math.random()*.8);
      }
    }
    if(relaxed()){
      const focused=people.find(p=>p.state.code===active);
      if(focused){
        const screenScale=Math.min(canvas.getBoundingClientRect().width/W,canvas.getBoundingClientRect().height/H)*view.scale;
        if(!selected){ctx.strokeStyle='#315b70';ctx.lineWidth=1.5/screenScale;ctx.stroke(focused.state.path);}
        ctx.strokeStyle='#315b70';ctx.lineWidth=1.5/screenScale;ctx.setLineDash([4/screenScale,4/screenScale]);
        ctx.beginPath();ctx.moveTo(...focused.state.anchor);ctx.lineTo(focused.x,focused.y-5*focused.size);ctx.stroke();ctx.setLineDash([]);
        ctx.fillStyle='#315b70';ctx.beginPath();ctx.arc(...focused.state.anchor,3/screenScale,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#ffffff';ctx.beginPath();ctx.ellipse(focused.x,focused.y-6*focused.size,7*focused.size,10*focused.size,0,0,Math.PI*2);ctx.fill();
      }
      for(const p of [...people].sort((a,b)=>a.y-b.y)){
        ctx.globalAlpha=1;human(p);
      }
    }
    // States never overlap, so each delegation can share one exact clipping path.
    if(!relaxed())for(const s of states){
      if(!s.people.length)continue;
      ctx.save();ctx.clip(s.path,'evenodd');ctx.globalAlpha=active&&active!==s.code?.5:1;
      s.people.sort((a,b)=>a.y-b.y);for(const p of s.people)human(p);ctx.restore();
    }
    ctx.globalAlpha=1;ctx.setTransform(1,0,0,1,0,0);if(!relaxed())ctx.drawImage(labelLayer,0,0);
  }
  function tick(t){
    syncMotionPreference();
    if(renderDpr!==Math.min(devicePixelRatio||1,2))resize();
    if(pendingHover){const event=pendingHover;pendingHover=null;hover(event);}
    const dt=last?Math.min((t-last)/1000,.05):0;last=t;
    if(!paused||needsRender){needsRender=false;render(dt);}
    requestAnimationFrame(tick);
  }
  let partyColors={Republican:'#c33131',Democratic:'#1562bf',Independent:'#7e40bd'};
  let modes={
    president:{total:538,unit:'electoral vote',majority:270,source:'https://www.archives.gov/electoral-college/2024',sourceName:'National Archives',description:'The 2024 presidential election, brought to life. Each state takes its winner’s color. Its electoral votes become people, wandering within its borders.',note:'State color shows the 2024 statewide presidential winner. Maine split 3 Harris / 1 Trump; Nebraska split 4 Trump / 1 Harris. Each shirt shows the party receiving that electoral vote.'},
    house:{total:435,unit:'House seat',majority:218,source:'https://history.house.gov/Congressional-Overview/Profiles/119th/',sourceName:'U.S. House · 119th Congress',description:'All 435 voting House seats won in the 2024 election, one person per seat. Shirts show the representative’s party; state colors still show the 2024 presidential winner.',note:'House delegations reflect the 2024 election outcome: 220 Republicans and 215 Democrats. Later vacancies and special elections are excluded. DC and territorial nonvoting delegates are excluded.'},
    senate:{total:100,unit:'Senate seat',majority:51,source:'https://www.govinfo.gov/content/pkg/CCAL-119scal-2025-01-29/pdf/CCAL-119scal-2025-01-29-pt1.pdf',sourceName:'U.S. Senate · 119th Congress',description:'Two senators per state, 100 people across America. Shirts show party after the 2024 election, including continuing senators; state colors still show the 2024 presidential winner.',note:'Full post-2024 Senate: 53 Republicans, 45 Democrats and 2 Independents. Purple shirts represent Angus King (Maine) and Bernie Sanders (Vermont), who caucus with Democrats. DC has no senators.'}
  };
  function counts(s){if(isAustralia)return regionData(s.code).counts;return mode==='president'?{Republican:s.rep,Democratic:s.dem,Independent:0}:(delegations[mode][s.name]||{});}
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
    if(!modes[value]||(isAustralia?!countryData:!delegations))return;
    mode=value;$('view').value=value;people=[];pendingHover=null;
    for(const s of states)s.people=[];
    const config=modes[mode],totals=Object.fromEntries(Object.keys(partyColors).map(p=>[p,0]));
    for(const s of states)for(const [party,count] of Object.entries(counts(s))){
      totals[party]+=count;
      for(let i=0;i<count;i++){
        const [x,y]=relaxed()?s.anchor:point(s),p={state:s,x,y,party,angle:Math.random()*Math.PI*2,phase:Math.random()*Math.PI*2,size:(mode==='senate'?1.25:1)+Math.random()*.2,pauseFor:0,wanderFor:3+Math.random()*7,turnRate:0,skin:skins[Math.floor(Math.random()*skins.length)],backpack:Math.random()<.25};
        if(relaxed()){p.motionClock=people.length*1.618%24;p.pauseFor=1;}
        if(isAustralia)p.member=regionData(s.code).members.filter(m=>m.party===party)[i];
        people.push(p);s.people.push(p);
      }
    }
    layoutKey='';
    if(relaxed())layoutDistrictPeople();
    const expected=mode==='president'?[312,226,0]:mode==='house'?[220,215,0]:[53,45,2];
    if(people.length!==config.total||(isAustralia?Object.keys(partyColors).some(p=>totals[p]!==countryData.totals[p]):['Republican','Democratic','Independent'].some((p,i)=>totals[p]!==expected[i])))throw Error('Delegation count mismatch');
    $('people-title').textContent=`${config.total} people.`;
    $('view-eyebrow').textContent=`ONE PERSON. ONE ${config.unit.toUpperCase()}.`;
    $('view-description').textContent=config.description;
    $('person-unit').textContent=`1 person = 1 ${config.unit}`;
    $('view-note').textContent=`${isAustralia&&geography==='district'?'The final 2025 election outcome: 150 districts, 94 Labor, 43 Coalition and 13 crossbench seats. Liberal, LNP and Nationals remain distinct. These are seats, not vote shares or current membership.':config.note} ${relaxed()?'Figures are spaced around their electorate for readability; select one to reveal its exact location.':'People stay within their own state.'} Figures are symbolic, not population counts. ${isAustralia&&geography==='district'?'Map fills show each district’s elected party.':isAustralia?'Map fills show the party or bloc winning the most House seats in each state or territory.':'Map fills always show the 2024 presidential winner.'}`;
    $('view-source').href=config.source;$('view-source').textContent=`Source: ${config.sourceName}`;
    $('map').setAttribute('aria-label',`${isAustralia?'2025 regional seat-leading party/bloc colors':'2024 presidential state colors'} and ${config.total} walking people representing ${config.unit}s. Use the state selector for accessible party counts.`);
    const president=mode==='president';
    if(isAustralia)renderAustralianTotals(totals);
    else $('totals').innerHTML=`<div class="candidate republican"><span>${president?'Donald Trump':'Republican'}</span><strong>${totals.Republican}</strong><small>${president?'REPUBLICAN · ELECTED':'SEATS'}</small></div><div class="candidate democrat"><span>${president?'Kamala Harris':'Democratic'}</span><strong>${totals.Democratic}</strong><small>${president?'DEMOCRATIC':'SEATS'}</small></div>${totals.Independent?`<div class="independent-total">${totals.Independent} Independent senators</div>`:''}<div class="bar" style="--majority:${config.majority/config.total*100}%"><i style="width:${totals.Republican/config.total*100}%"></i><i class="dem-segment" style="width:${totals.Democratic/config.total*100}%"></i><i class="ind-segment" style="width:${totals.Independent/config.total*100}%"></i></div><p>${config.total} ${config.unit}s <span>${config.majority} for ${president?'victory':'a majority'}</span></p>`;
    for(const option of $('state').options){const s=states.find(s=>s.code===option.value);if(s)option.textContent=`${s.name} · ${Object.values(counts(s)).reduce((a,b)=>a+b,0)} ${mode==='president'?'votes':Object.values(counts(s)).reduce((a,b)=>a+b,0)===1?'seat':'seats'}`;}
    document.title=`${config.total} people · ${mode==='president'?'President':mode==='house'?'House':'Senate'} · ${isAustralia?'Australia 2025':'America 2024'}`;
    select(selected);
  }
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function renderAustralianTotals(totals){
    const coalition=Object.entries(countryData.palette).filter(([,p])=>p.bloc==='Coalition').reduce((n,[party])=>n+totals[party],0);
    const segments=Object.entries(countryData.palette).map(([party,p])=>`<i style="width:${totals[party]/150*100}%;background:${p.color}"></i>`).join('');
    $('totals').innerHTML=`<div class="candidate republican"><span>Labor</span><strong>${totals['Australian Labor Party']}</strong><small>SEATS · GOVERNMENT</small></div><div class="candidate democrat"><span>Coalition</span><strong>${coalition}</strong><small>LIBERAL · LNP · NATIONALS</small></div><div class="crossbench-total">13 crossbench · 10 Independent + 3 minor-party seats</div><div class="bar" style="--majority:${76/150*100}%">${segments}</div><p>150 House seats <span>76 for a majority</span></p>`;
  }
  function regionDescription(s){if(isAustralia&&geography==='district')return `Elected · ${regionData(s.code).members[0].name}`;return isAustralia?`Most House seats · ${s.leader}`:`2024 president · ${s.blue?'Harris':'Trump'}`;}
  function stateAt(event){
    const p=screen(event),x=(p[0]-view.x)/view.scale,y=(p[1]-view.y)/view.scale;
    if(relaxed()){
      let nearest=null,distance=Infinity;
      for(const person of people){const dx=(x-person.x)/(7*person.size),dy=(y-(person.y-6*person.size))/(10*person.size),d=dx*dx+dy*dy;if(d<1&&d<distance){nearest=person;distance=d;}}
      return nearest?nearest.state.code:'';
    }
    for(let i=states.length-1;i>=0;i--){
      const s=states[i],[left,top,width,height]=s.bounds;
      if(x>=left&&x<=left+width&&y>=top&&y<=top+height&&inside(s,x,y))return s.code;
    }
    return '';
  }
  function positionCard(){
    const card=$('state-card');if(card.hidden)return;
    const wrap=$('map-wrap').getBoundingClientRect(),s=states.find(s=>s.code===(selected||hovered));
    if(!s)return;
    const k=Math.min(wrap.width/W,wrap.height/H);
    const figure=relaxed()?s.people[0]:null;
    const anchor=cardAnchor||(figure?[(wrap.width-W*k)/2+(figure.x*view.scale+view.x)*k,(wrap.height-H*k)/2+(figure.y*view.scale+view.y)*k]:null)||[(wrap.width-W*k)/2+(s.label[0]*view.scale+view.x)*k,(wrap.height-H*k)/2+(s.label[1]*view.scale+view.y)*k];
    const width=card.offsetWidth,height=card.offsetHeight,gap=18,pad=12;
    let x=anchor[0]+gap,y=anchor[1]-30;
    if(x+width>wrap.width-pad)x=anchor[0]-width-gap;
    if(relaxed()&&wrap.width>=600){x=wrap.width-width-18;y=18;}
    if(wrap.width<600){x=pad;y=wrap.height-height-pad;}
    card.style.transform=`translate3d(${Math.max(pad,Math.min(x,wrap.width-width-pad))}px,${Math.max(pad,Math.min(y,wrap.height-height-pad))}px,0)`;
  }
  function updateCard(){
    const code=selected||hovered,card=$('state-card'),s=states.find(s=>s.code===code);
    const tip=$('figure-tip');
    if(isAustralia){tip.hidden=!relaxed()||!hovered||Boolean(selected);if(!tip.hidden&&s){
      tip.textContent=`${s.name} · ${countryData.palette[s.people[0].party].short}`;
      const rect=canvas.getBoundingClientRect(),width=tip.offsetWidth||200,anchor=cardAnchor||[12,12];
      tip.style.transform=`translate(${Math.max(8,Math.min(rect.width-width-8,anchor[0]+14))}px,${Math.max(8,anchor[1]-38)}px)`;
    }}
    card.hidden=!s||(relaxed()&&!selected);
    if(card.hidden){cardKey='';return;}
    const key=`${mode}:${code}:${Boolean(selected)}`;
    if(cardKey!==key){
      cardKey=key;
      const c=counts(s),total=Object.values(c).reduce((a,b)=>a+b,0);
      card.classList.toggle('is-pinned',Boolean(selected));
      $('clear-state').hidden=!selected;
      $('card-context').textContent=selected?`PINNED ${geography==='district'?'DISTRICT':'STATE'}`:`${geography==='district'?'DISTRICT':'STATE'} SPOTLIGHT`;
      $('card-name').textContent=s.name;$('card-code').textContent=relaxed()?regionData(s.code).state:s.code;
      $('card-winner').textContent=regionDescription(s);
      $('card-winner').dataset.party=isAustralia?s.leader:s.blue?'Democratic':'Republican';
      if(isAustralia)$('card-winner').setAttribute('style',`--region-color:${s.fill}`);
      $('card-total').textContent=total;
      $('card-unit').textContent=`${modes[mode].unit}${total===1?'':'s'}`;
      $('card-parties').replaceChildren();
      if(relaxed()){const result=document.createElement('p'),m=regionData(s.code).members[0];result.textContent=`Final count: ${m.final_share.toFixed(1)}% · lead ${m.lead_pct.toFixed(1)} points over runner-up`; $('card-parties').append(result);}
      for(const [party,count] of Object.entries(c)){
        if(!count)continue;
        const row=document.createElement('div'),label=document.createElement('span'),number=document.createElement('strong');
        row.className='card-party';row.dataset.party=party;label.textContent=isAustralia?countryData.palette[party].short:party;number.textContent=count;
        row.title=party;if(isAustralia)row.setAttribute('style',`--party-color:${partyColors[party]}`);row.append(label,number);$('card-parties').append(row);
      }
      if(!total){const note=document.createElement('p');note.textContent=mode==='senate'?'DC has no senators.':'Nonvoting delegates are excluded.';$('card-parties').append(note);}
      $('card-hint').textContent=selected?($('map-wrap').getBoundingClientRect().width<600?`Tap another ${geography==='district'?'district':'state'}, or close to clear`:`Esc to clear · click another ${geography==='district'?'district':'state'} to switch`):`Click or tap to pin this ${geography==='district'?'district':'state'}`;
    }
    positionCard();
  }
  function hover(event){
    if(selected)return;
    const code=stateAt(event),r=canvas.getBoundingClientRect();
    cardAnchor=[event.clientX-r.left,event.clientY-r.top];
    if(hovered!==code)invalidate();
    hovered=code;canvas.style.cursor=code?'pointer':'grab';updateCard();
  }
  function clearState(){hovered='';pendingHover=null;cardAnchor=null;canvas.style.cursor='grab';select('');}
  function select(code){
    selected=code;hovered='';pendingHover=null;$('state').value=code;const s=states.find(s=>s.code===code);
    $('state-detail').replaceChildren();const h=document.createElement('h2'),p=document.createElement('p');
    const c=s?counts(s):{},total=Object.values(c).reduce((a,b)=>a+b,0);
    h.textContent=s?`${s.name} · ${total} ${total===1?'person':'people'}`:'Every seat has a place.';
    p.textContent=s?`2024 presidential winner: ${s.blue?'Kamala Harris':'Donald Trump'}. ${total?`${c.Republican||0} Republican · ${c.Democratic||0} Democratic${c.Independent?` · ${c.Independent} Independent`:''} ${mode==='president'?'electoral votes':'seats'}.`:mode==='senate'?'DC has no senators.':'DC has no voting House representative; its nonvoting delegate is excluded.'}`:'Select a state to see its delegation. Map color always shows its 2024 presidential winner.';
    if(isAustralia)p.textContent=s?`${regionDescription(s)}. ${Object.entries(c).map(([party,count])=>`${count} ${countryData.palette[party].short}`).join(' · ')}. ${relaxed()?'Figure spaced for readability. Final count: '+regionData(s.code).members[0].final_share.toFixed(1)+'% · lead '+regionData(s.code).members[0].lead_pct.toFixed(1)+' points over runner-up.':'Figures stay within '+s.name+'.'}`:geography==='district'?'Each person represents a district, spaced out so you can see every seat. Select a figure to reveal its electorate, elected member and final vote result.':'Select a state or territory to explore its elected House delegation. Shirts show each member’s party; fills show the regional seat-leading party or bloc.';
    $('state-detail').append(h,p);updateCard();invalidate();
  }
  function motion(){ $('pause').textContent=paused?'Resume motion':'Pause motion';$('pause').setAttribute('aria-pressed',String(paused));$('motion-label').textContent=paused?'THE ELECTORATE AT REST':'THE ELECTORATE IN MOTION';$('motion-dot').style.background=paused?'#899ba2':'#40866c';}
  function populateRegions(){
    if(!geometryCache.has(geography))geometryCache.set(geography,(geography==='district'?districtGeo:stateGeo).features.map(makeState).sort((a,b)=>a.name.localeCompare(b.name)));
    states=geometryCache.get(geography);
    $('state').replaceChildren();const all=document.createElement('option');all.value='';all.textContent=geography==='district'?'All districts':'All states and territories';$('state').append(all);
    for(const s of states){const option=document.createElement('option');option.value=s.code;option.textContent=s.name;$('state').append(option);}
  }
  async function setGeography(value){
    if(!isAustralia||!['state','district'].includes(value)||$('geography').disabled)return;
    const picker=$('geography');picker.disabled=true;
    if(value==='district'&&!districtGeo){$('loading').textContent='Preparing district view…';$('loading').hidden=false;}
    try{
      if(value==='district'&&!districtGeo){
        const response=await fetch('../data/australia_2025_people_districts.geojson');if(!response.ok)throw Error('Unable to load district boundaries');
        const geo=await response.json();
        const members=new Map(Object.entries(countryData.regions).flatMap(([state,r])=>r.members.map(m=>[m.division,{...m,state}])));
        if(geo.features.length!==150)throw Error('Expected 150 districts');
        const seen=new Set();
        for(const f of geo.features){
          const member=members.get(f.properties.district);if(!member||seen.has(member.division_id))throw Error('District/member mismatch');seen.add(member.division_id);
          const code=String(member.division_id);f.properties.constituency_code=`AU-${code}`;
          districtRegions[code]={counts:{[member.party]:1},members:[member],state:member.state,leader:member.party,fill:partyColors[member.party]};
        }
        districtGeo=geo;
      }
      geography=value;document.body.dataset.geography=value;layoutKey='';selected='';hovered='';pendingHover=null;cardKey='';cardAnchor=null;layerKey='';view={scale:1,x:0,y:0};
      populateRegions();setMode(mode);$('loading').hidden=true;
      $('boundary-source').textContent=value==='district'?'AEC 2025':'ABS ASGS 2021';
      $('boundary-source').href=value==='district'?'https://www.aec.gov.au/Electorates/files/2025/AUS-March-2025-esri.zip':'https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3/jul2021-jun2026';
      $('labels-text').textContent=value==='district'?'Place labels':'State labels';
      $('clear-state').setAttribute('aria-label',`Clear pinned ${value}`);
      $('map-help').textContent=relaxed()?'Hover to identify a seat. Tap or click for results. Drag to pan; scroll or double-click to zoom.':`Hover a ${value} to explore. Click or tap to pin. Drag to pan; scroll to zoom.`;
      $('state').setAttribute('aria-label',`Choose a ${value}`);
      $('state-card').setAttribute('aria-label',`${value} details`);
      $('map').setAttribute('aria-label',`150 people, one per House seat. ${relaxed()?'Figures spaced around their electorate for readability.':'People stay inside their state.'} Use the region selector for accessible results.`);
      $('geography-label').textContent=value==='district'?'EXPLORE A DISTRICT':'EXPLORE A STATE OR TERRITORY';
      $('view-description').textContent=value==='district'?'One person per electorate. Shirts show the winning party; select a person to explore the result.':modes.house.description;
    }catch(error){picker.value=geography;$('loading').hidden=false;$('loading').textContent='Unable to load districts. Please try again.';console.error(error);}
    finally{picker.disabled=false;}
  }
  if(isAustralia)$('geography').onchange=e=>setGeography(e.target.value);
  $('view').onchange=e=>setMode(e.target.value);
  $('pause').onclick=()=>{paused=!paused;motion();invalidate();};$('labels').onchange=e=>{labels=e.target.checked;invalidate();};$('speed').oninput=e=>speed=Number(e.target.value);$('state').onchange=e=>{cardAnchor=null;select(e.target.value);};
  $('clear-state').onclick=clearState;
  document.addEventListener('keydown',e=>{if(e.key==='Escape')clearState();});
  function screen(e){const r=canvas.getBoundingClientRect(),k=Math.min(r.width/W,r.height/H);return [(e.clientX-r.left-(r.width-W*k)/2)/k,(e.clientY-r.top-(r.height-H*k)/2)/k];}
  function zoom(f,at=[W/2,H/2]){const old=view.scale,next=Math.max(1,Math.min(relaxed()?12:5,old*f));view.x=at[0]-(at[0]-view.x)*next/old;view.y=at[1]-(at[1]-view.y)*next/old;view.scale=next;if(next===1)view={scale:1,x:0,y:0};hovered='';pendingHover=null;cardAnchor=null;updateCard();invalidate();}
  canvas.ondblclick=e=>{if(relaxed())zoom(2,screen(e));};
  $('zoom-in').onclick=()=>zoom(1.3);$('zoom-out').onclick=()=>zoom(1/1.3);$('reset').onclick=()=>{view={scale:1,x:0,y:0};clearState();};
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.001),screen(e));},{passive:false});
  canvas.onpointerdown=e=>{
    if(e.button!==undefined&&e.button!==0)return;
    drag=screen(e);dragOrigin=drag;pendingHover=null;moved=false;canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
  };
  canvas.onpointermove=e=>{
    if(!drag){if(e.pointerType!=='touch'&&!selected)pendingHover={clientX:e.clientX,clientY:e.clientY};return;}
    const p=screen(e);
    if(Math.hypot(p[0]-dragOrigin[0],p[1]-dragOrigin[1])>5)moved=true;
    if(moved){
      view.x+=p[0]-drag[0];view.y+=p[1]-drag[1];hovered='';cardAnchor=null;updateCard();
    }
    drag=p;invalidate();
  };
  canvas.onpointerup=e=>{
    if(!drag)return;
    if(!moved){
      const code=stateAt(e),r=canvas.getBoundingClientRect();
      cardAnchor=[e.clientX-r.left,e.clientY-r.top];
      if(code&&code!==selected)select(code);else clearState();
    }
    drag=null;dragOrigin=null;canvas.style.cursor=selected?'pointer':'grab';
  };
  canvas.onpointerleave=()=>{pendingHover=null;if(!drag&&!selected){hovered='';updateCard();invalidate();canvas.style.cursor='grab';}};
  canvas.onpointercancel=()=>{drag=null;dragOrigin=null;hovered='';pendingHover=null;updateCard();invalidate();canvas.style.cursor='grab';};
  canvas.onlostpointercapture=()=>{drag=null;dragOrigin=null;};
  function syncMotionPreference(){
    // Read the current preference, including when a browser delays its change event.
    if(motionPreference===reduced.matches)return;
    motionPreference=reduced.matches;paused=motionPreference;motion();invalidate();
  }
  reduced.addEventListener('change',syncMotionPreference);
  async function init(){try{
    const load=async url=>{const response=await fetch(url);if(!response.ok)throw Error(`Unable to load ${url}`);return response.json();};
    let geo;
    if(isAustralia){
      [geo,countryData]=await Promise.all([load('../data/australia_senate_state_boundaries.geojson'),load('../data/australia_2025_people.json')]);
      fitAustralia(geo);partyColors=Object.fromEntries(Object.entries(countryData.palette).map(([party,p])=>[party,p.color]));
      modes={house:{total:150,majority:76,unit:'House seat',source:countryData.source,sourceName:'Australian Electoral Commission',description:'The 2025 federal election, one person per House seat. Shirts show each elected member’s party. State and territory colors show the party or bloc winning the most seats there.',note:'The final election outcome: 94 Labor, 43 Coalition and 13 crossbench seats. Liberal, LNP and Nationals shirts remain distinct; those parties are grouped as the Coalition for map fills. These are seats, not popular-vote shares or current membership.'}};
      $('shirt-legend').innerHTML=Object.entries(countryData.palette).map(([party,p])=>`<span title="${esc(party)}"><i style="background:${p.color}"></i>${esc(p.short)}</span>`).join('');
    }else{
      [geo,delegations]=await Promise.all([load('../data/us_president_state_boundaries.geojson'),load('../data/us_2024_people_delegations.json')]);
    }
    stateGeo=geo;
    const params=new URLSearchParams(location.search),requested=params.get('view');
    if(isAustralia&&params.get('geography')==='district'){
      // Only ACT's inset needs preparing before the district view. State movement
      // indexes can wait until the user actually opens the state view.
      makeState(geo.features.find(f=>f.properties.constituency_code.endsWith('-ACT')));
      $('geography').value='district';await setGeography('district');
    }else{
      states=geo.features.map(makeState).sort((a,b)=>a.name.localeCompare(b.name));
      geometryCache.set('state',states);
      for(const s of states){const option=document.createElement('option');option.value=s.code;option.textContent=s.name;$('state').append(option);}
      setMode(requested&&Object.hasOwn(modes,requested)?requested:isAustralia?'house':'president');
    }
    $('loading').hidden=true;motion();resize();new ResizeObserver(resize).observe(canvas);requestAnimationFrame(tick);
  }catch(e){$('loading').textContent='Unable to load the map. Please refresh, or open this page through a local web server.';console.error(e);}}
  init();
})();
