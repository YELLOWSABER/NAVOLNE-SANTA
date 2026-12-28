import * as THREE from '../vendor/three.module.js';

const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const smooth = t => t * t * (3 - 2 * t);
const out = t => 1 - Math.pow(1 - t, 3);
const v = (x, y, z) => new THREE.Vector3(x, y, z);

function parchmentTexture(award) {
  const c = document.createElement('canvas'); c.width = 896; c.height = 1056;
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
  if (award) {
    const w=c.width,h=c.height;
    ctx.strokeStyle='#a97b46';ctx.lineWidth=2;ctx.strokeRect(45,48,w-90,h-96);
    ctx.strokeStyle='#c39865';ctx.lineWidth=1;ctx.strokeRect(54,57,w-108,h-114);
    ctx.textAlign='center';ctx.fillStyle='#a36c3d';ctx.font='34px Georgia';ctx.fillText('✦  ❄  ✦',w/2,112);
    ctx.fillStyle='#8c2528';ctx.font='bold 55px Georgia';ctx.fillText(award.greeting,w/2,190);
    ctx.textAlign='left';ctx.fillStyle='#593822';
    const wrap=(content,font)=>{ctx.font=font;const lines=[];for(const paragraph of content.split('\n')){let line='';for(const word of paragraph.split(/\s+/)){const next=line?line+' '+word:word;if(line&&ctx.measureText(next).width>w-172){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);}return lines;};
    let size=33,lines=wrap(award.body,`${size}px Georgia`);
    while(lines.length*size*1.45>h-390&&size>23){size--;lines=wrap(award.body,`${size}px Georgia`);}
    let y=255;for(const line of lines){ctx.fillText(line,86,y);y+=size*1.45;}
    const closing=wrap(award.signature,'italic 28px Georgia');ctx.textAlign='right';y+=36;
    for(const line of closing){ctx.fillText(line,w-86,y);y+=39;}
    ctx.textAlign='center';ctx.font='30px Georgia';ctx.fillStyle='#a36c3d';ctx.fillText('✦',w/2,h-84);
  }
  const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

async function waxRelief() {
  const image = await new Promise((resolve, reject) => {
    const i = new Image(); i.onload = () => resolve(i); i.onerror = reject;
    i.src = new URL('../assets/navolne.png', import.meta.url).href;
  });
  const c=document.createElement('canvas');c.width=c.height=320;
  const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,320,320);ctx.filter='blur(1.4px)';ctx.drawImage(image,0,0,320,320);
  const pixels=ctx.getImageData(0,0,320,320).data;
  // Sample the mark into the actual surface height, including the beveled walls of each letter.
  return (x,y)=>{
    const u=.5+x/1.03,w=.5-y/1.03;
    if(Math.hypot(u-.5,w-.5)>.435)return 0;
    const ix=clamp(Math.round(u*319),0,319),iy=clamp(Math.round(w*319),0,319);
    const i=(iy*320+ix)*4;
    return clamp((1-(pixels[i]+pixels[i+1]+pixels[i+2])/765)*1.12,0,1);
  };
}

function paperMesh(texture,printed) {
  const columns=72, rows=150, positions=[], uv=[], indices=[];
  for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
    positions.push(0,0,0); uv.push(i/columns,1-j/rows);
    if(i<columns && j<rows) {const a=j*(columns+1)+i,b=a+columns+1;indices.push(a,b,a+1,b,b+1,a+1);}
  }
  const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);
  const material=new THREE.MeshStandardMaterial({map:texture,side:THREE.DoubleSide,roughness:.83,metalness:0});
  const paper=new THREE.Mesh(geo,material);paper.frustumCulled=false;
  function deform(open) {
    const length=5.28,unrolled=length*open,top=mix(0,length/2,open);
    const radius=mix(.51,.23,open),front=mix(.53,.07,open);
    const attr=geo.attributes.position;
    for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
      const u=i/columns,t=j/rows,s=t*length;
      const edge=.041*Math.sin(t*68)+.035*Math.cos(t*133)+.023*Math.sin(t*215)+.029*Math.sin(t*26);
      const x=(u-.5)*(4.45+edge*2)+Math.sin(t*16)*.013;
      const rag=.051*Math.sin(u*83)+.019*Math.cos(u*147)+.035*Math.sin(u*48);
      const remaining=Math.max(0,s-unrolled),angle=remaining/radius;
      const coilRadius=radius*Math.max(.76,1-remaining*.036);
      const y=s<=unrolled?top-s:top-unrolled-coilRadius*Math.sin(angle);
      const curl=s<=unrolled?front:front-radius+coilRadius*Math.cos(angle);
      const edgeLift=.10*Math.pow(Math.abs(u-.5)*2,6)*open;
      const z=curl+edgeLift+.035*Math.sin(u*8+t*13)*open;
      attr.setXYZ(j*(columns+1)+i,x,y+rag*Math.pow(Math.abs(t-.5)*2,8),z);
    }
    attr.needsUpdate=true;geo.computeVertexNormals();
    if(open>.12&&material.map!==printed){material.map=printed;material.needsUpdate=true;}
  }
  deform(0);return {paper,deform,texture,printed};
}

function makeRibbon() {
  const group=new THREE.Group();
  const material=new THREE.MeshPhysicalMaterial({color:0xa30e25,roughness:.31,metalness:.08,side:THREE.DoubleSide,sheen:1,sheenColor:0xe05058,sheenRoughness:.35,clearcoat:.22});
  const N=180,columns=4,vertices=new Float32Array((N+1)*(columns+1)*3),indices=[];
  for(let i=0;i<N;i++)for(let j=0;j<columns;j++){const a=i*(columns+1)+j,b=a+columns+1;indices.push(a,b,a+1,b,b+1,a+1);}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(vertices,3).setUsage(THREE.DynamicDrawUsage));geo.setIndex(indices);
  const mesh=new THREE.Mesh(geo,material);mesh.frustumCulled=false;group.add(mesh);

  // The entire ribbon is one uninterrupted surface: tail, bow, wrap, bow, tail.
  function update(progress,direction=v(1,-.6,0),time=0){
    const bow=1-smooth(clamp(progress/.48,0,1));
    const unwind=smooth(clamp((progress-.43)/.57,0,1));
    const path=[];
    const center=v(0,0,.61),radius=.57;
    const dir=direction.clone().normalize();if(dir.lengthSq()<.01)dir.set(1,-.6,0).normalize();
    const tailPull=progress*1.35;
    path.push(v(-.45-.85*(1-bow),-1.10-.16*(1-bow),.66),v(-.65-.1*(1-bow),-.55,.74));
    if(bow>.025){path.push(v(-.12,-.05,.79),v(-.76*bow,.08,.91),v(-1.04*bow,.49*bow,.87),v(-.47*bow,.64*bow,.81),v(-.06,.08,.75));}
    path.push(center.clone());
    const arc=Math.PI*2*(1-unwind);
    if(arc>.02)for(let i=1;i<=38;i++){const a=arc*i/38;path.push(v(.035*Math.sin(a),radius*Math.sin(a),.04+radius*Math.cos(a)));}
    const end=path[path.length-1].clone();
    if(bow>.025){path.push(v(.04,.04,.75),v(.46*bow,.61*bow,.85),v(1.02*bow,.49*bow,.90),v(.65*bow,.055,.96),v(.12,-.055,.79));}
    const trailing=1.16+tailPull+unwind*2.7;
    const trailingDirection=bow>.15?v(mix(1,dir.x,progress),mix(-.67,dir.y,progress),0).normalize():dir;
    const anchor=bow>.025?path[path.length-1]:end;
    for(let i=1;i<=10;i++){
      const t=i/10;
      const p=anchor.clone().addScaledVector(trailingDirection,trailing*t);
      p.z+=.055+.065*Math.sin(t*Math.PI)+unwind*(.19+.20*Math.sin(t*8-time*6));
      p.y+=unwind*.19*Math.sin(t*9-time*5);
      path.push(p);
    }
    const curve=new THREE.CatmullRomCurve3(path,false,'centripetal');
    const samples=curve.getSpacedPoints(N),attr=geo.attributes.position;
    let prev=v(1,0,0);
    for(let i=0;i<=N;i++){
      const p=samples[i],tangent=samples[Math.min(N,i+1)].clone().sub(samples[Math.max(0,i-1)]).normalize();
      let axis=v(0,0,1).cross(tangent).normalize();
      if(axis.lengthSq()<.05)axis=prev.clone();if(axis.dot(prev)<0)axis.negate();
      prev=axis.clone();axis.applyAxisAngle(tangent,.42*Math.sin(i/N*Math.PI*3)*unwind);
      const normal=tangent.clone().cross(axis).normalize(),width=.29;
      for(let j=0;j<=columns;j++){const u=j/columns-.5,p2=p.clone().addScaledVector(axis,width*u).addScaledVector(normal,.024*Math.cos(u*Math.PI));attr.setXYZ(i*(columns+1)+j,p2.x,p2.y,p2.z);}
    }
    attr.needsUpdate=true;geo.computeVertexNormals();
  }
  update(0);
  return {group,update};
}

async function makeSeal() {
  const relief=await waxRelief();
  const wax=new THREE.MeshPhysicalMaterial({color:0x9c1023,vertexColors:true,roughness:.39,metalness:.025,clearcoat:.48,clearcoatRoughness:.43,side:THREE.DoubleSide});
  const pieces=[];const group=new THREE.Group();group.position.set(0,.01,1.02);
  const n=7, radius=.615, angles=Array.from({length:n+1},(_,i)=>i/n*Math.PI*2+.12+(i===0||i===n?0:Math.sin(i*9.1)*.1));
  const edge=a=>radius*(1+.038*Math.sin(a*9)+.035*Math.cos(a*13)+.02*Math.sin(a*5));
  function stamp(start,end,whole=false){
    const positions=[],colors=[],indices=[],radial=92,angular=whole?350:Math.ceil((end-start)/Math.PI*175);
    function vertex(x,y,z,shade=1){positions.push(x,y,z);colors.push(shade,shade,shade);return positions.length/3-1;}
    // The imprint is carved into geometry. A low face, raised wax rim and deeply recessed letters
    // receive their own highlights and shadows when the seal rotates.
    for(let r=0;r<=radial;r++)for(let j=0;j<=angular;j++){
      const a=mix(start,end,j/angular),t=r/radial,rr=t*edge(a),x=rr*Math.cos(a),y=rr*Math.sin(a);
      const logo=relief(x,y),ring=Math.exp(-Math.pow((t-.805)/.043,2));
      const bevel=.045*smooth(clamp((t-.94)/.06,0,1));
      const z=.115+.035*ring-.060*logo-bevel+.0025*Math.sin(x*49+y*39);
      vertex(x,y,z,1-.28*logo-.10*bevel/.045);
      if(r<radial&&j<angular){const i=r*(angular+1)+j,b=i+angular+1;indices.push(i,b,i+1,i+1,b,b+1);}
    }
    function wall(topIndices){
      const bottom=[];for(const i of topIndices)bottom.push(vertex(positions[i*3],positions[i*3+1],-.035,.74));
      for(let j=0;j<topIndices.length-1;j++){const a=topIndices[j],b=topIndices[j+1],c=bottom[j],d=bottom[j+1];indices.push(a,c,b,b,c,d);}
    }
    wall(Array.from({length:angular+1},(_,j)=>radial*(angular+1)+j));
    if(!whole){wall(Array.from({length:radial+1},(_,j)=>j*(angular+1)));wall(Array.from({length:radial+1},(_,j)=>j*(angular+1)+angular));}
    const back=vertex(0,0,-.035,.74);
    for(let j=0;j<angular;j++){const a=mix(start,end,j/angular),b=mix(start,end,(j+1)/angular);const i=vertex(edge(a)*Math.cos(a),edge(a)*Math.sin(a),-.035,.74),k=vertex(edge(b)*Math.cos(b),edge(b)*Math.sin(b),-.035,.74);indices.push(back,k,i);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();
    return new THREE.Mesh(geo,wax);
  }
  const intact=stamp(angles[0],angles[n],true);group.add(intact);
  for(let i=0;i<n;i++){
    const start=angles[i],end=angles[i+1];
    const mesh=stamp(start,end);mesh.visible=false;group.add(mesh);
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

function festiveField() {
  const group=new THREE.Group(),flakes=[];
  const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d');ctx.translate(48,48);ctx.strokeStyle='#fff4d0';ctx.lineWidth=2.8;ctx.lineCap='round';
  for(let i=0;i<6;i++){
    ctx.save();ctx.rotate(i*Math.PI/3);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-29);ctx.moveTo(-8,-19);ctx.lineTo(0,-12);ctx.lineTo(8,-19);ctx.stroke();ctx.restore();
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  for(let i=0;i<34;i++){
    const material=new THREE.SpriteMaterial({map:texture,color:i%3===0?0xffdda0:0xc2eaff,transparent:true,opacity:.27+Math.random()*.38,depthWrite:false});
    const sprite=new THREE.Sprite(material);sprite.position.set((Math.random()-.5)*17,(Math.random()-.5)*12,-2.5+Math.random()*1.5);
    sprite.scale.setScalar(.12+Math.random()*.25);group.add(sprite);flakes.push({sprite,speed:.11+Math.random()*.16,spin:(Math.random()-.5)*.8});
  }
  return {group,update(dt){for(const {sprite,speed,spin} of flakes){sprite.position.y-=speed*dt;sprite.material.rotation+=spin*dt;if(sprite.position.y<-6)sprite.position.y=6;}}};
}

export async function makeScroll(host,award) {
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-5,5,5,-5,.1,100);camera.position.set(0,0,18);
  scene.add(new THREE.HemisphereLight(0xffefd7,0x4467a9,1.65));
  const key=new THREE.DirectionalLight(0xffedcd,3.4);key.position.set(-5,5,4);scene.add(key);
  const rim=new THREE.DirectionalLight(0x9fdaff,2.4);rim.position.set(5,1,-6);scene.add(rim);
  const fill=new THREE.DirectionalLight(0xffb978,.9);fill.position.set(3,-3,4);scene.add(fill);
  const root=new THREE.Group();scene.add(root);
  const paper=paperMesh(parchmentTexture(),parchmentTexture(award));root.add(paper.paper);
  const ribbon=makeRibbon();root.add(ribbon.group);
  const seal=await makeSeal();root.add(seal.group);
  const snow=snowField();scene.add(snow.points);const festive=festiveField();scene.add(festive.group);
  let width=1,height=1,span=7,frame=0,last=0,flight=0,cracks=0,impact=0,burst=-1,pull=0,unwrap=-1,disposed=false;
  let pullDirection=v(1,-.6,0),renderedPull=-1;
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
    if(unwrap<0){if(renderedPull!==pull){ribbon.update(pull*.43,pullDirection,now/1000);renderedPull=pull;}}
    else if(phase!=='reading'){
      unwrap+=elapsed;
      const release=reduce?1:smooth(clamp(unwrap/1.05,0,1));
      const drift=reduce?1:smooth(clamp((unwrap-1.0)/.85,0,1));
      ribbon.update(mix(.43,1,release),pullDirection,now/1000);
      ribbon.group.position.copy(pullDirection).multiplyScalar(drift*6.8);ribbon.group.position.z=drift*.9;ribbon.group.rotation.z=drift*.35;
      ribbon.group.visible=drift<.99;
      const opening=reduce?1:smooth(clamp((unwrap-.85)/1.70,0,1));
      if(phase!=='opened')paper.deform(opening);
      root.rotation.z*=1-opening;root.rotation.y*=1-opening;root.rotation.x*=1-opening;
      if(opening>=1&&phase!=='opened')phase='opened';
    }
    snow.update(dt,phase==='flying'&&flight<1.6?9:unwrap>=0&&unwrap<2.6?5:.6);festive.update(dt);
    renderer.render(scene,camera);
  }
  tick(performance.now());
  return {
    crack(count){cracks=count;impact=1;seal.intact.visible=false;for(const p of seal.pieces)p.mesh.visible=true;if(count>=6){burst=0;phase='ribbon';}},
    pull(value,dx=1,dy=-.6){pull=value;if(value>0)pullDirection.set(dx,dy,0).normalize();renderedPull=-1;},
    open(){if(unwrap<0){unwrap=0;phase='opening';}},
    reading(){root.visible=false;phase='reading';},
    dispose(){disposed=true;cancelAnimationFrame(frame);observer.disconnect();paper.texture.dispose();paper.printed.dispose();scene.traverse(o=>{o.geometry?.dispose();const materials=Array.isArray(o.material)?o.material:[o.material];for(const m of materials){if(!m)continue;m.map?.dispose();m.bumpMap?.dispose();m.dispose();}});renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();}
  };
}
