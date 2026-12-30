import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.161.0/build/three.module.js';

const canvas = document.querySelector('#scene');
const shell = document.querySelector('#game-shell');
const loading = document.querySelector('#loading');
const errorBox = document.querySelector('#error-message');
const $ = (id) => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const rnd = (a,b) => a + Math.random() * (b-a);

const cars = [
  {name:'GR Supra Track Edition',maker:'TOYOTA · JAPANESE COUPE',class:'S1 · 620 HP',color:0xe75e43,top:82,accel:24,steer:1.04},
  {name:'Veyron Grand Sport',maker:'BUGATTI · FRENCH HYPERCAR',class:'S2 · 1,001 HP',color:0x2875b8,top:102,accel:29,steer:.82},
  {name:'Huracán Evo',maker:'LAMBORGHINI · ITALIAN SUPERCAR',class:'S2 · 631 HP',color:0xd9ae3a,top:94,accel:26,steer:.94},
  {name:'Rally GT-R',maker:'NORTHLINE · MOUNTAIN SPEC',class:'A · 480 HP',color:0x9bacc0,top:76,accel:22,steer:1.18}
];
let scene, camera, renderer, clock, carRoot, wheels=[], roadCurve, roadSamples=[], terrain, water, started=false, cameraMode=0;
let activeCar=0, speed=0, steering=0, heading=0, carPos=new THREE.Vector3(), carDir=new THREE.Vector3(0,0,-1), soundOn=false, audioCtx, engineOsc, engineGain;
const keys = Object.create(null), touch = {gas:false,brake:false,left:false,right:false};

function heightAt(x,z){
  const ridge = (cx,cz,rx,rz,h) => h * Math.exp(-(((x-cx)/rx)**2 + ((z-cz)/rz)**2));
  const foothills = 2.4*Math.sin(x*.022 + z*.009) + 2.1*Math.cos(z*.026 - x*.011) + 1.2*Math.sin((x+z)*.055);
  return foothills + ridge(-230,-170,190,210,47) + ridge(250,220,220,180,51) + ridge(250,-270,240,170,39) + ridge(-250,260,170,220,35) + ridge(-5,-35,260,230,9);
}
function makeMat(color,roughness=.8,extra={}){return new THREE.MeshStandardMaterial({color,roughness,...extra});}

function init(){
  try{
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x9abdc5); scene.fog=new THREE.FogExp2(0x9abdc5,.00145);
    camera=new THREE.PerspectiveCamera(63,innerWidth/innerHeight,.1,1800);
    renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.8)); renderer.setSize(innerWidth,innerHeight); renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12; renderer.outputColorSpace=THREE.SRGBColorSpace;
    clock=new THREE.Clock();
    scene.add(new THREE.HemisphereLight(0xcbe5ee,0x35463c,2.25));
    const sun=new THREE.DirectionalLight(0xffdfb0,3.2); sun.position.set(-180,260,130); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-320;sun.shadow.camera.right=320;sun.shadow.camera.top=320;sun.shadow.camera.bottom=-320;sun.shadow.bias=-.0002;scene.add(sun);
    const fill=new THREE.DirectionalLight(0xa6c8dc,.75);fill.position.set(170,75,-210);scene.add(fill);
    buildTerrain(); buildMountains(); buildRoad(); carPos.copy(roadSamples[0].p); heading=Math.atan2(-roadSamples[0].tan.x,-roadSamples[0].tan.z); carDir.copy(roadSamples[0].tan); buildLake(); buildForest(); buildRoadside(); buildCar(activeCar); setupMap(); resize();
    addEvents(); animate();
    setTimeout(()=>loading.classList.add('done'),1200);
  }catch(err){console.error(err); errorBox.style.display='grid'; errorBox.textContent='The 3D scene could not start. Please open this game in a modern browser with WebGL enabled. '+err.message;}
}

function buildTerrain(){
  const size=1200, seg=112, geo=new THREE.PlaneGeometry(size,size,seg,seg); geo.rotateX(-Math.PI/2);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){p.setY(i,heightAt(p.getX(i),p.getZ(i))-.8);}
  geo.computeVertexNormals();
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
  const cols=[]; const low=new THREE.Color(0x435f4b), mid=new THREE.Color(0x6f7855), high=new THREE.Color(0x9a8f78), snow=new THREE.Color(0xd6d5cc);
  for(let i=0;i<p.count;i++){
    const h=p.getY(i), c=new THREE.Color();
    if(h<9)c.copy(low).lerp(mid,clamp((h+4)/16,0,1)); else if(h<31)c.copy(mid).lerp(high,(h-9)/22); else c.copy(high).lerp(snow,clamp((h-31)/24,0,.8));
    const variation=(Math.sin(p.getX(i)*.08+p.getZ(i)*.04)*.025); c.offsetHSL(0,0,variation); cols.push(c.r,c.g,c.b);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
  terrain=new THREE.Mesh(geo,mat);terrain.receiveShadow=true;scene.add(terrain);
}
function buildMountains(){
  const rock=makeMat(0x7d817a,1), snowMat=makeMat(0xcbd0c8,1);
  const peaks=[[-340,-175,120,190],[-240,10,82,125],[310,230,128,178],[275,-280,105,155],[-330,300,93,150],[80,410,67,140]];
  for(const [x,z,r,h] of peaks){
    const g=new THREE.ConeGeometry(r,h,7,3); g.translate(0,h*.48,0); const m=new THREE.Mesh(g,rock);m.position.set(x,heightAt(x,z)-10,z);m.rotation.y=rnd(0,6);m.castShadow=true;m.receiveShadow=true;scene.add(m);
    const cap=new THREE.Mesh(new THREE.ConeGeometry(r*.39,h*.31,7,1),snowMat);cap.position.set(x,m.position.y+h*.79,z);cap.rotation.y=m.rotation.y;scene.add(cap);
  }
  // Far blue ridge silhouettes layer the horizon without hiding the driveable valley.
  for(let i=0;i<9;i++){
    const x=-540+i*135, z=-520-rnd(0,75), h=rnd(120,235), r=rnd(110,175);
    const peak=new THREE.Mesh(new THREE.ConeGeometry(r,h,6,2),makeMat(i%2?0x718c91:0x81999b,1));
    peak.position.set(x,18+h*.43,z);peak.rotation.y=rnd(0,6);scene.add(peak);
  }
}
function createRoadCurve(){
  const pts=[[0,0,220],[115,0,195],[177,0,95],[155,0,-15],[75,0,-167],[-65,0,-207],[-170,0,-140],[-183,0,-20],[-125,0,110],[-50,0,205]].map(p=>new THREE.Vector3(...p));
  roadCurve=new THREE.CatmullRomCurve3(pts,true,'catmullrom',.16);
  const n=900; roadSamples=[];
  for(let i=0;i<=n;i++){const t=i/n, point=roadCurve.getPointAt(t), tan=roadCurve.getTangentAt(t).normalize();point.y=heightAt(point.x,point.z)+.42;roadSamples.push({t,p:point,tan});}
}
function buildRoad(){
  createRoadCurve(); const verts=[],uv=[],indices=[], edgeVerts=[], centerVerts=[]; const width=10.4;
  for(let i=0;i<roadSamples.length;i++){
    const {p,tan}=roadSamples[i], side=new THREE.Vector3(-tan.z,0,tan.x).normalize();
    for(const s of [-1,1]){const v=p.clone().addScaledVector(side,width/2*s);v.y=heightAt(v.x,v.z)+.5;verts.push(v.x,v.y,v.z);uv.push(i/18,s*.5+.5);}
    if(i<roadSamples.length-1){const a=i*2,b=a+1,c=a+2,d=a+3;indices.push(a,b,c,b,d,c);}
    const l=p.clone().addScaledVector(side,width/2-.35);l.y=heightAt(l.x,l.z)+.56;
    const r=p.clone().addScaledVector(side,-width/2+.35);r.y=heightAt(r.x,r.z)+.56;
    edgeVerts.push(l.x,l.y,l.z,r.x,r.y,r.z);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
  const asphalt=makeMat(0x333b3d,.92);const road=new THREE.Mesh(geo,asphalt);road.receiveShadow=true;road.renderOrder=1;scene.add(road);
  const eg=new THREE.BufferGeometry();eg.setAttribute('position',new THREE.Float32BufferAttribute(edgeVerts,3));const em=new THREE.LineBasicMaterial({color:0xd1bb8a});scene.add(new THREE.LineSegments(eg,em));
  // Dashes sit on the road center, following the sampled spline.
  const dashV=[];for(let i=0;i<roadSamples.length-1;i+=11){const a=roadSamples[i].p,b=roadSamples[Math.min(i+5,roadSamples.length-1)].p;dashV.push(a.x,a.y+.035,a.z,b.x,b.y+.035,b.z);}
  const dg=new THREE.BufferGeometry();dg.setAttribute('position',new THREE.Float32BufferAttribute(dashV,3));scene.add(new THREE.LineSegments(dg,new THREE.LineBasicMaterial({color:0xe8dfc7})));
}
function buildLake(){
  const x=268,z=-60,y=heightAt(x,z)-.1;
  const lakeGeo=new THREE.CircleGeometry(119,80);lakeGeo.rotateX(-Math.PI/2);water=new THREE.Mesh(lakeGeo,new THREE.MeshPhysicalMaterial({color:0x3f9299,roughness:.18,metalness:.18,clearcoat:1,clearcoatRoughness:.12,transparent:true,opacity:.94}));water.position.set(x,y,z);water.receiveShadow=true;scene.add(water);
  for(let r=34;r<116;r+=21){const ring=new THREE.Mesh(new THREE.RingGeometry(r,r+.22,96),new THREE.MeshBasicMaterial({color:0xb6d8d1,transparent:true,opacity:.18,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.set(x,y+.08,z);scene.add(ring);}
  const shore=new THREE.Mesh(new THREE.RingGeometry(119,125,80),makeMat(0x8e9b73,1,{side:THREE.DoubleSide}));shore.rotation.x=-Math.PI/2;shore.position.set(x,y-.05,z);scene.add(shore);
}
function nearestRoad(x,z){let min=1e9,best=roadSamples[0];for(let i=0;i<roadSamples.length;i+=3){const p=roadSamples[i].p, d=(p.x-x)**2+(p.z-z)**2;if(d<min){min=d;best=roadSamples[i];}}return Math.sqrt(min);}
function buildForest(){
  const trunkG=new THREE.CylinderGeometry(.28,.52,3.8,5), crownG=new THREE.ConeGeometry(2.7,8,6,3), crown2G=new THREE.ConeGeometry(2.05,6.2,6,2);
  const trunkM=makeMat(0x59483a), greens=[0x254b43,0x31564a,0x3c6252,0x456754].map(c=>makeMat(c,1));
  const trunk=new THREE.InstancedMesh(trunkG,trunkM,780), crowns=greens.map(m=>new THREE.InstancedMesh(crownG,m,780)), crowns2=greens.map(m=>new THREE.InstancedMesh(crown2G,m,780));
  const o=new THREE.Object3D();let count=0;const colorCounts=greens.map(()=>0);
  for(let tries=0;tries<5200&&count<780;tries++){
    const x=rnd(-470,470),z=rnd(-465,465), h=heightAt(x,z);
    if(nearestRoad(x,z)<13||((x-268)**2+(z+60)**2<127**2)||h>65)continue;
    const scale=rnd(.68,1.35), y=h-.5;o.position.set(x,y+1.9*scale,z);o.scale.setScalar(scale);o.rotation.y=rnd(0,6.28);o.updateMatrix();trunk.setMatrixAt(count,o.matrix);
    const ci=Math.floor(rnd(0,greens.length)),slot=colorCounts[ci]++;o.position.set(x,y+5.5*scale,z);o.scale.setScalar(scale);o.rotation.y=rnd(0,6.28);o.updateMatrix();crowns[ci].setMatrixAt(slot,o.matrix);
    o.position.set(x,y+8.1*scale,z);o.scale.setScalar(scale*.73);o.updateMatrix();crowns2[ci].setMatrixAt(slot,o.matrix);count++;
  }
  trunk.count=count;trunk.castShadow=true;trunk.receiveShadow=true;scene.add(trunk);for(let i=0;i<greens.length;i++){crowns[i].count=colorCounts[i];crowns2[i].count=colorCounts[i];crowns[i].castShadow=true;crowns2[i].castShadow=true;scene.add(crowns[i],crowns2[i]);}
}
function buildRoadside(){
  const postG=new THREE.CylinderGeometry(.1,.12,1.2,6), postM=makeMat(0xe4ddc8),reflectM=makeMat(0x9b4239,.4,{emissive:0x3a0c08});const posts=[];
  for(let i=12;i<roadSamples.length;i+=24){const {p,tan}=roadSamples[i],side=new THREE.Vector3(-tan.z,0,tan.x);for(const s of [-1,1])posts.push({p:p.clone().addScaledVector(side,s*6.4),tan});}
  const inst=new THREE.InstancedMesh(postG,postM,posts.length), reflect=new THREE.InstancedMesh(new THREE.BoxGeometry(.24,.18,.13),reflectM,posts.length),o=new THREE.Object3D();
  posts.forEach(({p},i)=>{o.position.set(p.x,heightAt(p.x,p.z)+.85,p.z);o.updateMatrix();inst.setMatrixAt(i,o.matrix);o.position.y+=.36;o.updateMatrix();reflect.setMatrixAt(i,o.matrix);});inst.castShadow=true;scene.add(inst);scene.add(reflect);
  // A small timber lookout is tucked beside the lake road.
  const deck=new THREE.Mesh(new THREE.BoxGeometry(15,.6,8),makeMat(0x765540));deck.position.set(178,heightAt(178,-75)+1,-75);deck.castShadow=true;scene.add(deck);
  for(let i=0;i<4;i++){const rail=new THREE.Mesh(new THREE.BoxGeometry(.16,.16,8),makeMat(0xb79770));rail.position.set(171+i*2.35,deck.position.y+1,-75);scene.add(rail);}
  const sign=new THREE.Mesh(new THREE.BoxGeometry(4,1.5,.18),makeMat(0x264d48));sign.position.set(6,heightAt(6,203)+2.4,203);sign.rotation.y=.12;scene.add(sign);
  const label=document.createElement('canvas');label.width=512;label.height=128;const ctx=label.getContext('2d');ctx.fillStyle='#f0dfb8';ctx.font='bold 42px sans-serif';ctx.fillText('KOOTENAY  /  04',18,78);const tex=new THREE.CanvasTexture(label);const board=new THREE.Mesh(new THREE.PlaneGeometry(3.8,.95),new THREE.MeshBasicMaterial({map:tex,transparent:true}));board.position.set(6,heightAt(6,203)+2.4,202.89);scene.add(board);
}

function buildCar(index){
  activeCar=index; const spec=cars[index]; if(carRoot)scene.remove(carRoot); wheels=[];carRoot=new THREE.Group();
  const paint=new THREE.MeshPhysicalMaterial({color:spec.color,roughness:.27,metalness:.68,clearcoat:1,clearcoatRoughness:.16}), dark=makeMat(0x161b1c,.36), glass=new THREE.MeshPhysicalMaterial({color:0x263e43,roughness:.12,metalness:.3,transparent:true,opacity:.8,clearcoat:1}), trim=makeMat(0xc8d1cc,.24,{metalness:.75}), tire=makeMat(0x111314,.92);
  const box=(w,h,d,mat,x,y,z)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d,2,1,2),mat);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;carRoot.add(mesh);return mesh;};
  box(2.12,.52,4.35,paint,0,.7,0);box(2.18,.27,1.35,paint,0,.73,-1.62);box(2.05,.22,.78,paint,0,.72,1.9);
  box(1.7,.58,1.95,paint,0,1.18,-.22);box(1.55,.47,1.52,glass,0,1.45,-.22);
  box(1.7,.1,1.72,dark,0,1.16,-.22);box(1.86,.13,.18,trim,0,.85,-2.16);box(1.78,.11,.14,trim,0,.83,2.18);
  box(.8,.09,.16,dark,0,1.07,2.08);box(1.92,.1,.24,paint,0,.94,-2.2);
  const lamp=new THREE.MeshStandardMaterial({color:0xffe6a8,emissive:0xffd57a,emissiveIntensity:2});
  for(const s of [-1,1]){
    box(.12,.17,.48,lamp,s*.72,.81,-2.14);box(.1,.14,.42,makeMat(0xc23c34,.35,{emissive:0x5b0b0b}),s*.76,.82,2.18);box(.055,.075,1.1,trim,s*1.04,.68,0);
  }
  for(const z of [-1.34,1.34])for(const x of [-1.02,1.02]){
    const pivot=new THREE.Group();pivot.position.set(x,.43,z);carRoot.add(pivot);
    const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.42,.42,.29,20),makeMat(0x111314,.92));wheel.rotation.z=Math.PI/2;wheel.castShadow=true;pivot.add(wheel);
    const hub=new THREE.Mesh(new THREE.CylinderGeometry(.19,.19,.3,12),makeMat(0xc8d1cc,.24,{metalness:.75}));hub.rotation.z=Math.PI/2;pivot.add(hub);
    for(let k=0;k<5;k++){const spoke=new THREE.Mesh(new THREE.BoxGeometry(.045,.3,.045),makeMat(0x161b1c,.36));spoke.position.y=.12;spoke.rotation.z=k*Math.PI/5;pivot.add(spoke);}
    wheels.push({pivot,front:z<0,spin:wheel,hub});
  }
  const spoiler=box(1.65,.08,.28,paint,0,1.24,2.04);spoiler.rotation.x=-.12;
  carRoot.position.copy(carPos);carRoot.rotation.y=heading;scene.add(carRoot);
}
function startAudio(){
  if(!soundOn)return;
  try{audioCtx ||= new AudioContext();if(!engineOsc){engineOsc=audioCtx.createOscillator();engineGain=audioCtx.createGain();engineOsc.type='sawtooth';engineGain.gain.value=.012;engineOsc.connect(engineGain).connect(audioCtx.destination);engineOsc.start();}audioCtx.resume();}catch(e){console.warn('Audio unavailable',e);}
}
function setupMap(){
  const map=$('map'),ctx=map.getContext('2d');ctx.clearRect(0,0,map.width,map.height);ctx.fillStyle='#19383a';ctx.fillRect(0,0,map.width,map.height);
  ctx.fillStyle='#2e6c6d';ctx.beginPath();ctx.ellipse(128,44,28,21,-.3,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#d2bd90';ctx.lineWidth=2;ctx.beginPath();
  roadSamples.forEach((s,i)=>{const x=78+s.p.x*.17,y=52-s.p.z*.15;if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.closePath();ctx.stroke();
  ctx.fillStyle='#ffffff18';for(let i=0;i<24;i++)ctx.fillRect((i*37)%156,(i*61)%100,1,1);
}
function updateCar(dt){
  const forward=keys.KeyW||keys.ArrowUp||touch.gas, reverse=keys.KeyS||keys.ArrowDown||touch.brake, left=keys.KeyA||keys.ArrowLeft||touch.left, right=keys.KeyD||keys.ArrowRight||touch.right, handbrake=keys.Space;
  const spec=cars[activeCar], max=spec.top/3.6;
  if(forward)speed+=spec.accel*dt;else if(reverse)speed-=spec.accel*.78*dt;else speed*=Math.pow(.985,dt*60);
  speed=clamp(speed,-max*.25,max);
  const turn=(left?1:0)-(right?1:0), turnFactor=clamp(Math.abs(speed)/7,.12,1);
  heading+=turn*spec.steer*turnFactor*dt*(speed<0?-1:1)*(handbrake?1.55:1);
  carDir.set(-Math.sin(heading),0,-Math.cos(heading));
  carPos.addScaledVector(carDir,speed*dt*(handbrake?.58:1));
  carPos.y=mix(carPos.y,heightAt(carPos.x,carPos.z)+.68,clamp(dt*7,0,1));
  carRoot.position.copy(carPos);carRoot.rotation.y=heading;
  for(const w of wheels){if(w.front)w.pivot.rotation.y=turn*.3;w.spin.rotation.x-=speed*dt/.42;}
  const speedKmh=Math.round(Math.abs(speed)*3.6);$('speed').textContent=String(speedKmh).padStart(3,'0');$('speed-fill').style.width=`${clamp(speedKmh/max/3.6*100,0,100)}%`;
  $('gear').textContent=speedKmh<2?'N':String(Math.min(7,Math.max(1,Math.floor(speedKmh/36)+1)));
  if(engineOsc&&audioCtx){engineOsc.frequency.setTargetAtTime(38+Math.abs(speed)*3.1+(forward?18:0),audioCtx.currentTime,.08);engineGain.gain.setTargetAtTime(soundOn?.018:0,audioCtx.currentTime,.1);}
}
function resetCar(){
  let nearest=roadSamples[0],min=Infinity;for(let i=0;i<roadSamples.length;i+=2){const p=roadSamples[i].p,d=p.distanceToSquared(carPos);if(d<min){min=d;nearest=roadSamples[i];}}
  carPos.copy(nearest.p);heading=Math.atan2(-nearest.tan.x,-nearest.tan.z);speed=0;carDir.copy(nearest.tan);carRoot.position.copy(carPos);carRoot.rotation.y=heading;notify('Back on the road.');
}
function updateCamera(dt){
  const target=new THREE.Vector3();
  if(cameraMode===1){target.copy(carPos).addScaledVector(carDir,1.1);target.y+=1.36;camera.position.lerp(target,.22);const look=carPos.clone().addScaledVector(carDir,15);look.y+=1.15;camera.lookAt(look);camera.fov=75;}
  else{target.copy(carPos).addScaledVector(carDir,-8.6);target.y+=4.5;camera.position.lerp(target,1-Math.pow(.0007,dt));const look=carPos.clone().addScaledVector(carDir,7);look.y+=1.15;camera.lookAt(look);camera.fov=62;}
  camera.updateProjectionMatrix();
}
let toastTimer;
function notify(msg){const el=$('toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2100);}
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.05);if(started)updateCar(dt);if(carRoot)updateCamera(dt);renderer.render(scene,camera);}
function resize(){if(!renderer)return;renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}
function setCar(index){buildCar(index);speed=0;const spec=cars[index];document.querySelectorAll('.car-option').forEach((el,i)=>el.classList.toggle('selected',i===index));notify(`${spec.name} ready to drive.`);}
function toggleGarage(force){const panel=$('car-panel');const open=typeof force==='boolean'?force:!panel.classList.contains('open');panel.classList.toggle('open',open);}
function addEvents(){
  addEventListener('resize',resize);
  addEventListener('keydown',e=>{keys[e.code]=true;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();if(e.repeat)return;if(e.code==='KeyR')resetCar();if(e.code==='KeyC')cameraMode=1-cameraMode;if(e.code==='KeyG')toggleGarage();if(/^Digit[1-4]$/.test(e.code))setCar(Number(e.code.slice(-1))-1);});
  addEventListener('keyup',e=>keys[e.code]=false);addEventListener('blur',()=>Object.keys(keys).forEach(k=>keys[k]=false));
  $('start-drive').addEventListener('click',()=>{started=true;$('intro').classList.add('hidden');$('drive-hud').classList.add('active');startAudio();notify('Easy on the throttle. The road is yours.');});
  $('garage-button').addEventListener('click',()=>toggleGarage());$('close-garage').addEventListener('click',()=>toggleGarage(false));
  $('sound-toggle').addEventListener('click',()=>{soundOn=!soundOn;$('sound-toggle').style.color=soundOn?'#e8c48d':'';if(soundOn)startAudio();notify(soundOn?'Engine audio on.':'Engine audio muted.');});
  const list=$('car-list');cars.forEach((c,i)=>{const b=document.createElement('button');b.className=`car-option${i===0?' selected':''}`;b.innerHTML=`<span class="car-swatch" style="--car-color:#${c.color.toString(16).padStart(6,'0')}">▰</span><span class="car-copy"><b>${c.name}</b><small>${c.maker}</small></span><span class="class-tag">${c.class.split(' · ')[0]}</span>`;b.addEventListener('click',()=>setCar(i));list.appendChild(b);});
  document.querySelectorAll('[data-control]').forEach(button=>{const key=button.dataset.control;const down=e=>{e.preventDefault();touch[key]=true;};const up=e=>{e.preventDefault();touch[key]=false;};button.addEventListener('pointerdown',down);button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);button.addEventListener('pointerleave',up);});
  if(matchMedia('(pointer:coarse)').matches)shell.classList.add('mobile');
}
init();
