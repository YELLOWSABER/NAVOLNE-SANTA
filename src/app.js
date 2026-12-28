import {unlockCode,revealRecipient,closeSession} from './draw.js?v=20261208';
import {createSound} from './sound.js';
import {makeGlobe} from './globe.js';

const $=s=>document.querySelector(s);
const app=$('#app'),stage=$('#stage'),slot=$('#grab'),form=$('#code-form'),code=$('#code'),note=$('#code-note');
const gesture=$('#gesture'),meter=$('#meter'),hide=$('#hide'),fallbackOpen=$('#fallback-open');
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const state={energy:0,shake:0,reveal:-1,reduced:motion.matches};
const sound=createSound();
const lead=$('#lead'),initialLead=lead.textContent;
const warmup=9.2;
let globe=null,participant=null,recipients=[],phase='idle',pointer=null,keysHeld=false,keyTime=0;
const arrows=new Set();
let activeAfterLogin=0,lastMotion=0,lastJingle=-1,lastWhoosh=-1,warnings=0,lastFrame=0,lastPercent=-1;
let enabled=true,timer,keyboardNavigation=false;
window.addEventListener('keydown',e=>{if(e.key==='Tab'||e.key==='Enter'){keyboardNavigation=true;app.classList.add('keyboard-nav');}},{capture:true});
window.addEventListener('pointerdown',()=>{keyboardNavigation=false;app.classList.remove('keyboard-nav');},{capture:true});
try{enabled=localStorage.getItem('navolne.sound')!=='off';}catch{}
function soundButton(){
  sound.setEnabled(enabled);
  const b=$('#sound'),label=enabled?'Выключить звук':'Включить звук';
  b.setAttribute('aria-pressed',String(enabled));b.setAttribute('aria-label',label);b.title=label;
  b.querySelector('.sound-text').textContent=enabled?'Звук вкл.':'Звук выкл.';
}
soundButton();if(enabled)sound.startMusic?.();
const unlockAudio=()=>{if(enabled)sound.unlock();};
for(const name of ['pointerdown','keydown','click'])document.addEventListener(name,unlockAudio,{once:true,capture:true});
$('#sound').addEventListener('click',()=>{enabled=!enabled;soundButton();unlockAudio();try{localStorage.setItem('navolne.sound',enabled?'on':'off');}catch{}});
motion.addEventListener?.('change',()=>{state.reduced=motion.matches;});
const hint=text=>{if(gesture.textContent!==text)gesture.textContent=text;};
function notice(text){const n=$('#notice');clearTimeout(timer);n.textContent=text;n.hidden=false;timer=setTimeout(()=>{n.hidden=true;},4700);}
function clearCodeError(){note.classList.remove('error');note.textContent='';}
function release(){
  pointer=null;keysHeld=false;keyTime=0;arrows.clear();globe?.release();app.classList.remove('dragging');
}
async function openResult(){
  if(phase!=='idle'||!participant)return;
  phase='opening';
  try{
    const data=await revealRecipient();
    recipients=data.recipients ?? [data.recipient];
    release();globe?.burst(recipients);state.reveal=0;state.energy=1;state.shake=0;phase='reveal';
    app.classList.add('revealing');slot.setAttribute('aria-disabled','true');fallbackOpen.hidden=true;
    sound.pop();hint('Снег раскрывается…');
  }catch(error){
    phase='idle';notice(error.message);
    if(error.expired){participant=null;form.hidden=false;$('#hello').hidden=true;$('#hello').textContent='';lead.textContent=initialLead;fallbackOpen.hidden=true;hint('Введи свой код');}
  }
}
function shaken(seconds,power,turn){
  if(phase!=='idle')return;
  const now=performance.now()/1000;
  lastMotion=now;state.shake=Math.max(state.shake,power);
  if(now-lastJingle>(turn?.16:.235)){sound.jingle(.35+.65*power);lastJingle=now;}
  if(turn && power>.55 && now-lastWhoosh>.66){sound.whoosh(power*.79);lastWhoosh=now;}
  state.energy=Math.min(1,state.energy+seconds*(.60+.40*power)/warmup);
  if(state.energy>=.65 && warnings===0){sound.warning?.(.65);warnings=1;}
  if(state.energy>=.86 && warnings===1){sound.warning?.(.89);warnings=2;}
  if(participant)activeAfterLogin+=seconds;
  if(state.energy>=1){
    if(participant && activeAfterLogin>=.36)openResult();
    else hint(participant?'Ещё одно движение…':'Метель готова. Введи свой код');
  }else if(state.energy>.77)hint('Метель разыгралась. Ещё немного…');
  else if(state.energy>.32)hint('Метель набирает силу');
  else hint('Тряси шар в любую сторону');
}
app.addEventListener('pointerdown',e=>{
  if(!globe||pointer||phase!=='idle'||!e.isPrimary||e.button!==0||e.target.closest('button,input,form,label,header'))return;
  if(!globe.grab(e.clientX,e.clientY))return;
  unlockAudio();e.preventDefault();slot.setPointerCapture(e.pointerId);
  pointer={id:e.pointerId,x:e.clientX,y:e.clientY,last:e.timeStamp,dirX:0,dirY:0,path:0,travelX:0,travelY:0};
  app.classList.add('dragging');
});
slot.addEventListener('pointermove',e=>{
  if(!pointer||e.pointerId!==pointer.id||phase!=='idle')return;
  const p=pointer;globe.drag(e.clientX,e.clientY);
  const dx=e.clientX-p.x,dy=e.clientY-p.y,dist=Math.hypot(dx,dy);if(dist<1.6)return;
  const ms=Math.max(1,e.timeStamp-p.last);p.x=e.clientX;p.y=e.clientY;p.last=e.timeStamp;
  const power=Math.min(1,(dist/ms)/.65);
  const turn=p.path>16 && (dx*p.dirX+dy*p.dirY)/dist<.16;
  if(turn){p.path=0;p.travelX=p.travelY=0;}
  p.path+=dist;p.travelX+=dx;p.travelY+=dy;
  const len=Math.hypot(p.travelX,p.travelY);if(len>3){p.dirX=p.travelX/len;p.dirY=p.travelY/len;}
  // Only time spent moving counts. Holding still or one long jump cannot finish the storm.
  shaken(Math.min(ms/1000,.145),power,turn);
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])slot.addEventListener(type,e=>{if(pointer?.id===e.pointerId)release();});
slot.addEventListener('keydown',e=>{
  if(!globe||phase!=='idle')return;
  if(e.code==='Space'){e.preventDefault();keysHeld=true;unlockAudio();hint('Удерживай пробел и нажми стрелку');}
  if(e.key.startsWith('Arrow')){e.preventDefault();arrows.add(e.key);}
});
slot.addEventListener('keyup',e=>{if(e.code==='Space'){e.preventDefault();release();}else arrows.delete(e.key);});
slot.addEventListener('blur',()=>{if(keysHeld)release();});
window.addEventListener('blur',release);
form.addEventListener('submit',async e=>{
  e.preventDefault();if(form.dataset.busy==='yes')return;
  if(!/^\d{4}$/.test(code.value)){code.focus();return;}
  unlockAudio();form.dataset.busy='yes';const submit=form.querySelector('button');submit.disabled=true;
  try{
    participant=await unlockCode(code.value);activeAfterLogin=0;code.value='';form.hidden=true;
    const hello=$('#hello');hello.textContent='С наступающим, '+participant.name+'!';hello.hidden=false;
    lead.textContent='Встряхни шар, чтобы узнать,';
    hint(state.energy>=1?'Шар уже в метели. Встряхни ещё раз':'Зажми шар и тряси в любую сторону');
    $('#reader').textContent=hello.textContent+' Встряхни шар.';
    if(!globe)fallbackOpen.hidden=false;
    else if(keyboardNavigation)slot.focus({preventScroll:true});
  }catch(error){note.classList.add('error');note.textContent=error.message;code.focus();code.select();}
  finally{form.dataset.busy='';submit.disabled=false;}
});
code.addEventListener('input',()=>{code.value=code.value.replace(/\D/g,'').slice(0,4);if(note.classList.contains('error'))clearCodeError();});
fallbackOpen.addEventListener('click',openResult);
hide.addEventListener('click',async()=>{
  if(phase!=='result')return;
  phase='closing';hide.disabled=true;
  try{await closeSession();}catch{}
  phase='idle';recipients=[];participant=null;state.energy=state.shake=0;state.reveal=-1;warnings=0;activeAfterLogin=0;
  release();globe?.reset();app.classList.remove('revealing');hide.hidden=true;hide.disabled=false;
  $('#fallback-name').textContent='';$('#hello').textContent='';$('#hello').hidden=true;lead.textContent=initialLead;$('#intro').hidden=false;
  form.hidden=false;slot.setAttribute('aria-disabled',String(!globe));
  clearCodeError();hint('');$('#reader').textContent='Имя скрыто.';
});
function finishReveal(){
  phase='result';hide.hidden=false;hint('');
  $('#intro').hidden=true;
  const multiple=recipients.length>1;
  hide.textContent=multiple?'Скрыть имена':'Скрыть имя';
  const title=multiple?'Подарки получат':'Подарок получит';
  $('#reader').textContent=title+' '+recipients.join(' и ')+'.';
  if(!globe)$('#fallback-name').textContent=recipients.join('\n');
  sound.settle();
}
function frame(stamp){
  requestAnimationFrame(frame);if(document.hidden){lastFrame=0;return;}
  if(document.querySelector('#letter-dialog')?.open){lastFrame=0;return;}
  const dt=lastFrame?Math.min((stamp-lastFrame)/1000,.07):.016;lastFrame=stamp;
  if(phase==='idle'&&keysHeld&&arrows.size){
    keyTime+=dt;const horizontal=Number(arrows.has('ArrowRight'))-Number(arrows.has('ArrowLeft')),vertical=Number(arrows.has('ArrowUp'))-Number(arrows.has('ArrowDown'));
    if(horizontal||vertical){globe.keyboard(Math.sin(keyTime*11)*horizontal*.69,Math.sin(keyTime*11)*vertical*.48);shaken(dt,.90,Math.cos(keyTime*11)>.86);}
  }
  if(phase==='idle'&&state.energy<1&&stamp/1000-lastMotion>3.5)state.energy=Math.max(0,state.energy-dt*.017);
  state.shake*=Math.exp(-dt*3.4);
  if(state.reveal>=0)state.reveal+=dt;
  if(phase==='reveal'&&state.reveal>(state.reduced?.5:1.55))finishReveal();
  const percent=phase==='idle'?Math.floor(state.energy*100):0;
  if(percent!==lastPercent){lastPercent=percent;meter.classList.toggle('active',percent>0);meter.setAttribute('aria-valuenow',percent);meter.firstElementChild.style.transform='scaleX('+percent/100+')';}
  globe?.update(dt,state);
}
function fallback(){
  release();globe=null;stage.replaceChildren();$('#loading').hidden=true;$('#fallback').hidden=false;
  slot.setAttribute('aria-disabled','true');
  if(phase==='result')$('#fallback-name').textContent=recipients.join('\n');else if(participant)fallbackOpen.hidden=false;
}
async function boot(){
  try{
    globe=await makeGlobe(stage,slot);slot.setAttribute('aria-disabled','false');
    stage.querySelector('canvas').addEventListener('webglcontextlost',e=>{e.preventDefault();fallback();});
  }catch{fallback();}
  $('#loading').hidden=true;requestAnimationFrame(frame);
}
boot();
