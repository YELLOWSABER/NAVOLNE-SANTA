import * as THREE from '../vendor/three.module.js';
import { createOffice } from './office.js';
import { createWeather } from './weather.js';

const clamp = THREE.MathUtils.clamp;
const ease = THREE.MathUtils.smoothstep;
const centerY = 1.28;
const radius = 1.99;

function finishTexture(canvas, renderer) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(4,renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function studioEnvironment(renderer) {
  const c=document.createElement('canvas');c.width=512;c.height=256;
  const ctx=c.getContext('2d');
  const wash=ctx.createLinearGradient(0,0,0,256);
  wash.addColorStop(0,'#7dbec5');wash.addColorStop(.38,'#416877');wash.addColorStop(.55,'#1c3037');wash.addColorStop(1,'#193d4a');
  ctx.fillStyle=wash;ctx.fillRect(0,0,512,256);
  ctx.fillStyle='#effff9';ctx.fillRect(60,40,26,105);ctx.fillRect(94,57,14,80);
  ctx.fillStyle='#b9e8ff';ctx.fillRect(361,25,61,97);
  ctx.fillStyle='#ffd598';ctx.fillRect(203,109,42,18);
  const texture=finishTexture(c,renderer);texture.mapping=THREE.EquirectangularReflectionMapping;
  const pmrem=new THREE.PMREMGenerator(renderer);
  const target=pmrem.fromEquirectangular(texture);texture.dispose();pmrem.dispose();
  return target;
}

function globeGlass() {
  return new THREE.ShaderMaterial({
    uniforms:{uOpen:{value:0},uEnergy:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 vNorm;varying vec3 vWorld;varying vec3 vLocal;
      void main(){vLocal=position;vNorm=normalize(mat3(modelMatrix)*normal);
        vec4 p=modelMatrix*vec4(position,1.);vWorld=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}
    `,
    fragmentShader:`
      uniform float uOpen; uniform float uEnergy; varying vec3 vNorm;varying vec3 vWorld;varying vec3 vLocal;
      float panel(vec3 r,vec3 dir,vec3 up,float w,float h,float blur){
        vec3 side=normalize(cross(dir,up));vec3 vert=normalize(cross(side,dir));
        float facing=dot(r,dir);vec2 p=vec2(dot(r,side),dot(r,vert))/max(.05,facing);
        vec2 d=abs(p)-vec2(w,h);float sd=length(max(d,0.))+min(max(d.x,d.y),0.);
        return (1.-smoothstep(-blur,blur,sd))*smoothstep(.15,.55,facing);
      }
      void main(){
        vec3 N=normalize(vNorm),V=normalize(cameraPosition-vWorld),R=reflect(-V,N);
        float fr=pow(1.-clamp(dot(N,V),0.,1.),2.5);
        float a=panel(R,normalize(vec3(-.78,.60,.07)),vec3(.17,1.,0.),.048,.48,.045);
        float b=panel(R,normalize(vec3(.90,.44,-.13)),vec3(-.22,1.,.1),.073,.50,.085);
        float c=panel(R,normalize(vec3(-.58,.72,-.18)),vec3(0.,1.,0.),.28,.025,.048);
        float rim=pow(fr,2.1);
        float edge=uOpen*4.9-2.45;
        float veil=1.-smoothstep(.0,.32,edge-(vLocal.y+.08*sin(vLocal.x*4.)));
        float lightBand=(1.-smoothstep(.01,.20,abs(edge-vLocal.y)))*step(.015,uOpen);
        float alpha=(.019+.35*fr+.38*rim+.27*a+.21*b+.16*c+.32*lightBand)*veil;
        vec3 col=mix(vec3(.36,.79,.90),vec3(.92,.99,1.),clamp(a+b+c+rim,0.,1.));
        col=mix(col,vec3(1.,.86,.59),lightBand*.7);
        gl_FragColor=vec4(col,clamp(alpha+uEnergy*.014*veil,0.,.93));
      }
    `
  });
}

function baseOfGlobe(world) {
  const mat=(color,metalness,roughness)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
  const enamel=mat(0x0052ab,.53,.23), dark=mat(0x008cb3,.49,.30), gilt=mat(0xe4b978,.78,.26);
  const profile=[[0,-.55],[1.37,-.55],[1.47,-.53],[1.55,-.49],[1.57,-.435],[1.57,-.38],[1.55,-.35],[1.53,-.30],[1.53,-.18],[1.55,-.13],[1.58,-.095],[1.59,-.04],[1.57,0],[1.51,.045],[0,.045]];
  const body=new THREE.Mesh(new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),96),enamel);
  world.add(body);
  function ring(rad,tube,y,material){
    const obj=new THREE.Mesh(new THREE.TorusGeometry(rad,tube,8,96),material);
    obj.rotation.x=Math.PI/2;obj.position.y=y;world.add(obj);
  }
  ring(1.553,.021,-.45,gilt);ring(1.563,.017,-.37,dark);ring(1.575,.029,-.05,gilt);
  const snow=new THREE.Mesh(new THREE.CylinderGeometry(1.54,1.55,.085,80),mat(0xe8f5f4,.04,.69));
  snow.position.y=.045;snow.receiveShadow=true;world.add(snow);
}

function greetingTag(renderer) {
  const g=new THREE.Group(),faceW=3.0,faceH=1.30,r=.14,w=faceW/2,h=faceH/2;
  const s=new THREE.Shape();
  s.moveTo(-w+r,-h);s.lineTo(w-r,-h);s.quadraticCurveTo(w,-h,w,-h+r);s.lineTo(w,h-r);s.quadraticCurveTo(w,h,w-r,h);s.lineTo(-w+r,h);s.quadraticCurveTo(-w,h,-w,h-r);s.lineTo(-w,-h+r);s.quadraticCurveTo(-w,-h,-w+r,-h);
  const body=new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth:.062,bevelEnabled:true,bevelThickness:.026,bevelSize:.034,bevelSegments:3,curveSegments:12}),new THREE.MeshStandardMaterial({color:0xe1b477,metalness:.63,roughness:.27}));g.add(body);
  const c=document.createElement('canvas');c.width=1024;c.height=448;
  const tex=finishTexture(c,renderer);
  const surface=new THREE.Mesh(new THREE.PlaneGeometry(faceW,faceH),new THREE.MeshBasicMaterial({map:tex,transparent:true,toneMapped:false,depthWrite:false}));
  surface.position.z=.091;surface.renderOrder=8;g.add(surface);
  const pin=new THREE.Mesh(new THREE.TorusGeometry(.062,.014,7,24),new THREE.MeshStandardMaterial({color:0xd9a65a,metalness:.7,roughness:.3}));
  pin.position.set(-1.25,.36,.105);g.add(pin);
  const ribbonPoints=[[-1.28,.39,.11],[-1.42,.70,.14],[-1.71,.78,.05],[-1.76,.61,-.03],[-1.47,.60,.02],[-1.33,.46,.12],[-1.59,.48,.15],[-1.74,.35,.19]];
  const ribbon=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribbonPoints.map(p=>new THREE.Vector3(...p))),40,.026,6,false),new THREE.MeshStandardMaterial({color:0xbc3746,roughness:.38}));g.add(ribbon);
  function label(recipients) {
    const ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);
    if (!recipients.length) { tex.needsUpdate=true; return; }
    const multiple=recipients.length>1;
    const fill=ctx.createLinearGradient(0,0,900,450);fill.addColorStop(0,'#fff8df');fill.addColorStop(1,'#f4e3bf');
    ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(0,0,1024,448,45);ctx.fill();
    ctx.strokeStyle='#c89c57';ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(17,17,990,414,34);ctx.stroke();
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#296070';
    ctx.font='600 40px Graphik, Arial';
    ctx.fillText(multiple?'Подарки получат':'Подарок получит',512,multiple?88:133);
    let size=multiple?100:140;
    ctx.fillStyle='#103a46';
    ctx.font='400 '+size+'px Coolvetica, Arial';
    while(size>44 && recipients.some(name=>ctx.measureText(name).width>866)){
      size-=2;
      ctx.font='400 '+size+'px Coolvetica, Arial';
    }
    recipients.forEach((name,index)=>ctx.fillText(name,512,multiple?199+index*118:259,866));
    ctx.fillStyle='#b48e53';ctx.fillRect(460,multiple?397:360,104,3);
    tex.needsUpdate=true;
  }
  g.visible=false;return {mesh:g,label};
}

export async function makeGlobe(mount,slot) {
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  mount.appendChild(renderer.domElement);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(35,1,.1,65);
  const env=studioEnvironment(renderer);scene.environment=env.texture;
  scene.add(new THREE.HemisphereLight(0xd1efff,0x3b6373,.78));
  const key=new THREE.DirectionalLight(0xffddb5,2.55);key.position.set(-3.2,5.6,3.4);scene.add(key);
  key.castShadow=true;
  const shadowSize=matchMedia('(pointer:coarse)').matches?512:1024;
  key.shadow.mapSize.set(shadowSize,shadowSize);
  Object.assign(key.shadow.camera,{left:-2.2,right:2.2,top:2.4,bottom:-2.1,near:.6,far:13});
  key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.012;key.shadow.bias=-.0002;
  const rim=new THREE.DirectionalLight(0x91e5ff,1.58);rim.position.set(3.2,3.8,-2.4);scene.add(rim);
  const world=new THREE.Group();scene.add(world);
  const logo=await new THREE.TextureLoader().loadAsync(new URL('../assets/navolne.png',import.meta.url).href);
  logo.colorSpace=THREE.SRGBColorSpace;logo.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  baseOfGlobe(world);
  const office=createOffice(logo);office.position.y=.09;world.add(office);
  office.traverse(part=>{if(part.isMesh&&!part.material.transparent){part.castShadow=true;part.receiveShadow=true;}});
  const lantern=new THREE.PointLight(0xffad59,1.6,2.3,1.7);
  lantern.position.set(-.12,.80,.32);world.add(lantern);
  const glassMat=globeGlass();
  const glass=new THREE.Mesh(new THREE.SphereGeometry(radius,80,54,0,2*Math.PI,0,Math.acos((.03-centerY)/radius)),glassMat);
  glass.position.y=centerY;glass.renderOrder=4;world.add(glass);
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=128;
  const ctx=shadowCanvas.getContext('2d'),shadowGrad=ctx.createRadialGradient(64,64,5,64,64,64);
  shadowGrad.addColorStop(0,'rgba(0,8,14,.86)');shadowGrad.addColorStop(.55,'rgba(0,12,22,.55)');shadowGrad.addColorStop(1,'rgba(0,14,22,0)');ctx.fillStyle=shadowGrad;ctx.fillRect(0,0,128,128);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(3.83,3.55),new THREE.MeshBasicMaterial({map:finishTexture(shadowCanvas,renderer),opacity:.46,transparent:true,depthWrite:false,toneMapped:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=-.581;world.add(shadow);
  const weather=createWeather(scene,world,{camera});
  const tag=greetingTag(renderer);world.add(tag.mesh);
  let time=0,twist=0;
  const destination=new THREE.Vector3(),prior=new THREE.Vector3(),velocity=new THREE.Vector3();
  const cursor=new THREE.Vector2(),ray=new THREE.Raycaster(),plane=new THREE.Plane(),hitPoint=new THREE.Vector3(),startPoint=new THREE.Vector3(),startPosition=new THREE.Vector3(),normal=new THREE.Vector3();
  let held=false;
  function resize(){
    const w=mount.clientWidth,h=mount.clientHeight;if(!w||!h)return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,window.matchMedia('(pointer:coarse)').matches?1.65:1.9));
    renderer.setSize(w,h,false);
    const surface=mount.getBoundingClientRect(),anchor=slot.getBoundingClientRect();
    const sw=anchor.width,sh=anchor.height;
    if(!sw||!sh)return;
    camera.clearViewOffset();camera.aspect=sw/sh;
    const wide=camera.aspect>1.16;
    const vertical=Math.max(wide?5.05:4.68,4.65/camera.aspect);
    const dist=vertical/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
    const target=new THREE.Vector3(0,wide?1.13:1.33,0);
    camera.position.copy(target).add(new THREE.Vector3(.13,.185,1).normalize().multiplyScalar(dist));camera.lookAt(target);
    // Expand this view to the entire page, keeping the resting globe above its control.
    camera.setViewOffset(sw,sh,surface.left-anchor.left,surface.top-anchor.top,w,h);
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
  }
  const observer=new ResizeObserver(resize);observer.observe(mount);observer.observe(slot);resize();
  function update(dt,state){
    time+=dt;
    prior.copy(world.position);
    world.position.lerp(destination,1-Math.exp(-dt*(held?36:8.5)));
    if(!held&&world.position.lengthSq()<.000003)world.position.set(0,0,0);
    velocity.copy(world.position).sub(prior).divideScalar(Math.max(dt,.001));
    const t=state.reveal, opening=t<0?0:ease(t,0,.76);
    const motion=state.reduced?.15:1;
    twist=THREE.MathUtils.damp(twist,held?clamp(-velocity.x*.045,-.32,.32):0,13,dt);
    world.rotation.z=motion*twist;
    world.rotation.y=THREE.MathUtils.damp(world.rotation.y,held?motion*clamp(velocity.x*.024,-.24,.24):0,12,dt);
    world.rotation.x=THREE.MathUtils.damp(world.rotation.x,held?motion*clamp(velocity.y*.035,-.23,.23):0,12,dt);
    shadow.material.opacity=held?.22:.45;
    glassMat.uniforms.uOpen.value=opening;glassMat.uniforms.uEnergy.value=state.energy;
    glass.visible=t<0||t<.83;glass.scale.setScalar(1+opening*.075);
    weather.update(dt,{...state,time});
    if(t>=0){
      const progress=ease(t,state.reduced?.06:.28,state.reduced?.35:1.38);
      tag.mesh.visible=progress>.02;
      tag.mesh.position.set(.13*(1.11+.69*progress),.37+progress*1.35,1.11+.69*progress);
      tag.mesh.scale.setScalar((.26+.74*progress)*.91);
      tag.mesh.quaternion.copy(camera.quaternion);
      tag.mesh.rotateZ((1-progress)*-.27+.015*motion*Math.sin(time*1.2));
    }
    renderer.render(scene,camera);
  }
  function release(){held=false;destination.set(0,0,0);}
  function reset(){weather.reset();tag.mesh.visible=false;tag.label([]);release();}
  function burst(recipients){tag.label(recipients);weather.burst();release();}
  const hull=new THREE.Sphere(new THREE.Vector3(),2.13);
  function cast(clientX,clientY){
    const bounds=mount.getBoundingClientRect();
    cursor.set((clientX-bounds.left)/bounds.width*2-1,-(clientY-bounds.top)/bounds.height*2+1);
    ray.setFromCamera(cursor,camera);
  }
  function grab(clientX,clientY){
    cast(clientX,clientY);hull.center.copy(world.position);hull.center.y+=1.13;
    if(!ray.ray.intersectsSphere(hull))return false;
    camera.getWorldDirection(normal);plane.setFromNormalAndCoplanarPoint(normal,hull.center);
    if(!ray.ray.intersectPlane(plane,startPoint))return false;
    startPosition.copy(world.position);destination.copy(world.position);held=true;return true;
  }
  function drag(clientX,clientY){
    if(!held)return;
    cast(clientX,clientY);
    if(ray.ray.intersectPlane(plane,hitPoint))destination.copy(hitPoint).sub(startPoint).add(startPosition);
  }
  function keyboard(dx,dy){held=true;destination.set(dx,dy,0);}
  return {grab,drag,keyboard,release,update,burst,reset};
}
