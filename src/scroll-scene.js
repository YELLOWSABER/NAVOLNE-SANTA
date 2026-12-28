import * as THREE from '../vendor/three.module.js';

const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const smooth = t => t * t * (3 - 2 * t);
const out = t => 1 - Math.pow(1 - t, 3);
const v = (x, y, z) => new THREE.Vector3(x, y, z);

function parchmentTexture() {
  const c = document.createElement('canvas'); c.width = 768; c.height = 512;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(c.width, c.height);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const edge = Math.min(x, c.width - x, y, c.height - y);
    const grain = (Math.random() - .5) * 17 + 3 * Math.sin(x * .032 + Math.sin(y * .055)) + 4 * Math.cos(y * .056 + x * .02);
    const age = Math.exp(-edge / 19) * (26 + 10 * Math.sin(x * .11 + y * .08));
    const i = (y * c.width + x) * 4;
    image.data[i] = 241 + grain - age;
    image.data[i + 1] = 220 + grain - age * 1.3;
    image.data[i + 2] = 176 + grain - age * 1.45;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

async function waxTextures() {
  const image = await new Promise((resolve, reject) => {
    const i = new Image(); i.onload = () => resolve(i); i.onerror = reject;
    i.src = new URL('../assets/navolne.png', import.meta.url).href;
  });
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const ctx = c.getContext('2d'); ctx.drawImage(image, 0, 0, 512, 512);
  const pixels = ctx.getImageData(0, 0, 512, 512).data;
  const color = ctx.createImageData(512, 512), depth = ctx.createImageData(512, 512);
  for (let y=0;y<512;y++) for(let x=0;x<512;x++) {
    const i=(y*512+x)*4, r=Math.hypot((x-255.5)/256,(y-255.5)/256);
    const logo=(1-(pixels[i]+pixels[i+1]+pixels[i+2])/765)*(pixels[i+3]/255);
    const inCircle=r<.86; const relief=inCircle?logo:0;
    const rim=Math.exp(-Math.pow((r-.91)/.034,2));
    const noise=(Math.random()-.5)*8;
    color.data[i]=138+38*relief+19*rim+noise;
    color.data[i+1]=20+8*relief+8*rim+noise*.3;
    color.data[i+2]=27+8*relief+7*rim+noise*.3;
    color.data[i+3]=255;
    depth.data[i]=depth.data[i+1]=depth.data[i+2]=100+relief*105+rim*36+noise;
    depth.data[i+3]=255;
  }
  ctx.putImageData(color,0,0);
  const map=new THREE.CanvasTexture(c); map.colorSpace=THREE.SRGBColorSpace;
  const b=document.createElement('canvas');b.width=b.height=512;b.getContext('2d').putImageData(depth,0,0);
  return {map,bumpMap:new THREE.CanvasTexture(b)};
}

function paperMesh(texture) {
  const columns=88, rows=100, positions=[], uv=[], indices=[];
  for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
    positions.push(0,0,0); uv.push(i/columns,j/rows);
    if(i<columns && j<rows) {const a=j*(columns+1)+i,b=a+columns+1;indices.push(a,b,a+1,b,b+1,a+1);}
  }
  const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);
  const paper=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:texture,side:THREE.DoubleSide,roughness:.88,metalness:0}));
  paper.frustumCulled=false;
  function deform(open) {
    const attr=geo.attributes.position;
    for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
      const u=i/columns,t=j/rows;
      const edge=.026*Math.sin(t*68)+.021*Math.cos(t*133)+.015*Math.sin(t*215);
      const x=(u-.5)*(4.45+edge*2)+Math.sin(t*16)*.009;
      const rag=.027*Math.sin(u*83)+.013*Math.cos(u*147)+.018*Math.sin(u*48);
      const angle=(t-.5)*Math.PI*4.2*(1-open)+.35;
      const radius=.49+.058*t;
      const y=Math.sin(angle)*radius*(1-open)+(t-.5)*4.65*open+rag*Math.pow(Math.abs(t-.5)*2,6);
      const z=Math.cos(angle)*radius*(1-open)+.06*Math.sin(u*7+t*11)*open+.20*open*Math.pow(Math.abs(t-.5)*2,12);
      attr.setXYZ(j*(columns+1)+i,x,y,z);
    }
    attr.needsUpdate=true;geo.computeVertexNormals();
  }
  deform(0);return {paper,deform};
}

// Wide curved satin strips retain an actual surface and thickness in the lighting.
function ribbon(path,width,material,roll=0) {
  const curve=new THREE.CatmullRomCurve3(path), points=[],uv=[],faces=[], N=64;
  let prev=v(1,0,0);
  for(let i=0;i<=N;i++){
    const t=i/N,p=curve.getPoint(t),tangent=curve.getTangent(t).normalize();
    let axis=v(0,0,1).cross(tangent).normalize();
    if(axis.lengthSq()<.05)axis=prev.clone();
    if(axis.dot(prev)<0)axis.negate();prev=axis.clone();
    axis.applyAxisAngle(tangent,roll*Math.sin(t*Math.PI));
    const w=width*(.96+.04*Math.sin(t*8));
    for(const delta of [-.5,.5]){const a=p.clone().addScaledVector(axis,w*delta);points.push(a.x,a.y,a.z);uv.push(delta+.5,t);}
    if(i<N){const a=i*2;faces.push(a,a+2,a+1,a+1,a+2,a+3);}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(faces);geo.computeVertexNormals();
  return new THREE.Mesh(geo,material);
}

function makeRibbon() {
  const group=new THREE.Group(), material=new THREE.MeshStandardMaterial({color:0xb9132d,roughness:.34,metalness:.15,side:THREE.DoubleSide});
  const bandPoints=[];for(let i=0;i<=30;i++){const a=i/30*Math.PI*2;bandPoints.push(v(0,.565*Math.sin(a),.565*Math.cos(a)));}
  // Width along the roll's axis, so the narrow silk band hugs the paper.
  group.add(ribbon(bandPoints,.35,material));
  const loop1=ribbon([v(0,0,.68),v(-.43,.57,.82),v(-.98,.42,.89),v(-.67,.04,.96),v(-.05,0,.73)],.25,material,.45);
  const loop2=ribbon([v(0,0,.69),v(.43,.58,.84),v(.98,.43,.89),v(.66,.02,.94),v(.04,-.01,.71)],.25,material,-.45);
  const left=ribbon([v(-.02,-.05,.75),v(-.37,-.36,.88),v(-.6,-.75,.71),v(-.36,-1.05,.54)],.25,material,.44);
  const right=ribbon([v(.04,-.03,.76),v(.38,-.37,.88),v(.72,-.66,.78),v(1,-.94,.55)],.27,material,-.58);
  const knot=new THREE.Mesh(new THREE.SphereGeometry(.22,24,16),material);knot.position.set(0,0,.78);knot.scale.set(1.05,.77,.53);
  group.add(loop1,loop2,left,right,knot);
  return {group,right,left,loop1,loop2,knot};
}

async function makeSeal() {
  const textures=await waxTextures();
  const top=new THREE.MeshStandardMaterial({ ...textures,bumpScale:.061,roughness:.36,metalness:.07,color:0xffffff });
  const side=new THREE.MeshStandardMaterial({color:0x9b192b,roughness:.37,metalness:.12});
  const pieces=[];const group=new THREE.Group();group.position.set(0,.01,1.02);
  const n=7, radius=.57, angles=Array.from({length:n+1},(_,i)=>i/n*Math.PI*2+.12+(i===0||i===n?0:Math.sin(i*9.1)*.1));
  const edge=a=>radius*(1+.055*Math.sin(a*9)+.045*Math.cos(a*13));
  function stamp(shape){
    const geo=new THREE.ExtrudeGeometry(shape,{depth:.085,bevelEnabled:true,bevelThickness:.025,bevelSize:.013,bevelSegments:3,steps:1});
    const pos=geo.attributes.position,uv=geo.attributes.uv;
    for(let j=0;j<pos.count;j++)uv.setXY(j,.5+pos.getX(j)/1.28,.5+pos.getY(j)/1.28);
    return new THREE.Mesh(geo,[top,side]);
  }
  const outline=new THREE.Shape();
  for(let i=0;i<=112;i++){const a=i/112*Math.PI*2,r=edge(a);if(i===0)outline.moveTo(Math.cos(a)*r,Math.sin(a)*r);else outline.lineTo(Math.cos(a)*r,Math.sin(a)*r);}
  outline.closePath();const intact=stamp(outline);group.add(intact);
  for(let i=0;i<n;i++){
    const start=angles[i],end=angles[i+1],shape=new THREE.Shape();shape.moveTo(0,0);
    // Each segment has a shared irregular edge and organic stamped outer rim.
    for(let j=0;j<=16;j++){const a=mix(start,end,j/16),r=edge(a);shape.lineTo(Math.cos(a)*r,Math.sin(a)*r);}
    shape.closePath();
    const mesh=stamp(shape);mesh.visible=false;group.add(mesh);
    const mid=(start+end)/2;pieces.push({mesh,angle:mid,dir:v(Math.cos(mid),Math.sin(mid),.4+Math.random()*.7),spin:v((Math.random()-.5)*6,(Math.random()-.5)*8,(Math.random()-.5)*9)});
  }
  return {group,pieces,intact};
}

function snowField() {
  const count=1050,coords=new Float32Array(count*3),speed=[];
  for(let i=0;i<count;i++){coords[i*3]=(Math.random()-.5)*18;coords[i*3+1]=(Math.random()-.5)*16;coords[i*3+2]=Math.random()*9-4;speed.push(.5+Math.random()*1.6);}
  const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,1,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.28,'rgba(241,248,255,.92)');g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(coords,3));
  const mat=new THREE.PointsMaterial({color:0xe9f7ff,size:.16,map:new THREE.CanvasTexture(c),transparent:true,opacity:.85,depthWrite:false,blending:THREE.AdditiveBlending});
  const points=new THREE.Points(geo,mat);points.frustumCulled=false;
  return {points,update(dt,wind){for(let i=0;i<count;i++){const j=i*3;coords[j]+=dt*wind*speed[i];coords[j+1]-=dt*speed[i]*.72;if(coords[j]>12)coords[j]=-12;if(coords[j]<-12)coords[j]=12;if(coords[j+1]<-8)coords[j+1]=8;}geo.attributes.position.needsUpdate=true;}};
}

export async function makeScroll(host) {
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.22;
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-5,5,5,-5,.1,100);camera.position.set(0,0,18);
  scene.add(new THREE.HemisphereLight(0xffefd7,0x4467a9,2.1));
  const key=new THREE.DirectionalLight(0xffedcd,3.8);key.position.set(-4,6,8);scene.add(key);
  const rim=new THREE.DirectionalLight(0x9fdaff,2.4);rim.position.set(5,1,-6);scene.add(rim);
  const fill=new THREE.DirectionalLight(0xffb978,.9);fill.position.set(3,-3,4);scene.add(fill);
  const root=new THREE.Group();scene.add(root);
  const paper=paperMesh(parchmentTexture());root.add(paper.paper);
  const ribbon=makeRibbon();root.add(ribbon.group);
  const seal=await makeSeal();root.add(seal.group);
  const snow=snowField();scene.add(snow.points);
  let width=1,height=1,span=7,frame=0,last=0,flight=0,cracks=0,impact=0,burst=-1,pull=0,unwrap=-1,disposed=false;
  const began=performance.now();
  let phase='flying';
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const resize=()=>{width=Math.max(host.clientWidth,1);height=Math.max(host.clientHeight,1);const aspect=width/height;span=Math.max(6.2,5.75/aspect);camera.left=-span*aspect/2;camera.right=span*aspect/2;camera.top=span/2;camera.bottom=-span/2;camera.updateProjectionMatrix();renderer.setSize(width,height,false);};
  const observer=new ResizeObserver(resize);observer.observe(host);host.append(renderer.domElement);resize();
  function tick(now){
    if(disposed)return;frame=requestAnimationFrame(tick);const elapsed=last?(now-last)/1000:.016;const dt=Math.min(.055,elapsed);last=now;flight=(now-began)/1000;
    const f=reduce?1:out(clamp(flight/1.65,0,1));
    root.position.x=mix(-span*width/height/2-3,0,f);
    root.position.y=mix(2.5,0,f)+Math.sin(now*.0018)*.055*(unwrap<0?1:0);
    root.rotation.z=mix(-1.5,-.09,f);root.rotation.y=mix(2.3,-.26,f);root.rotation.x=mix(.7,.15,f);
    if(impact>0){impact=Math.max(0,impact-dt*4.1);root.rotation.z+=Math.sin(impact*27)*impact*.055;root.position.y-=impact*.06;}
    if(burst>=0){burst+=elapsed;for(const p of seal.pieces){const t=burst;p.mesh.position.copy(p.dir).multiplyScalar(t*3);p.mesh.position.y-=t*t*2.85;p.mesh.rotation.set(p.spin.x*t,p.spin.y*t,p.spin.z*t);if(t>1.5)p.mesh.visible=false;}}
    else for(const p of seal.pieces){const gap=Math.pow(cracks/6,1.6)*.038;p.mesh.position.set(Math.cos(p.angle)*gap,Math.sin(p.angle)*gap,0);}
    if(unwrap<0){ribbon.right.rotation.z=-pull*.3;ribbon.right.position.set(pull*1.35,-pull*.33,-pull*.1);ribbon.loop2.scale.set(1-pull*.4,1-pull*.4,1);ribbon.knot.scale.x=1.05-pull*.3;}
    else if(phase!=='reading'){unwrap+=elapsed;const t=reduce?1:smooth(clamp(unwrap/1.5,0,1));ribbon.group.position.set(t*4.2,-t*1.65,t*.6);ribbon.group.rotation.z=t*-2.1;ribbon.group.scale.setScalar(1-t*.55);ribbon.group.visible=t<.98;if(phase!=='opened')paper.deform(t);root.rotation.z*=1-t;root.rotation.y*=1-t;root.rotation.x*=1-t;if(t>=1&&phase!=='opened'){phase='opened';}}
    snow.update(dt,phase==='flying'&&flight<1.6?9:unwrap>=0&&unwrap<1.5?5:.6);
    renderer.render(scene,camera);
  }
  tick(performance.now());
  return {crack(count){cracks=count;impact=1;seal.intact.visible=false;for(const p of seal.pieces)p.mesh.visible=true;if(count>=6){burst=0;phase='ribbon';}},pull(value){pull=value;},open(){if(unwrap<0){unwrap=0;phase='opening';}},reading(){root.visible=false;phase='reading';},dispose(){disposed=true;cancelAnimationFrame(frame);observer.disconnect();scene.traverse(o=>{o.geometry?.dispose();const materials=Array.isArray(o.material)?o.material:[o.material];for(const m of materials){if(!m)continue;m.map?.dispose();m.bumpMap?.dispose();m.dispose();}});renderer.dispose();renderer.forceContextLoss();host.replaceChildren();}};
}
