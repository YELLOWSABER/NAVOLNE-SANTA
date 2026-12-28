import { makeScroll } from './scroll-scene.js?v=20261228b';

const $ = selector => document.querySelector(selector);
const dialog = $('#letter-dialog'), start = $('#letter-start'), form = $('#letter-form'), pin = $('#letter-pin');
const codeView = $('#letter-code-view'), sceneView = $('#letter-scene'), canvas = $('#letter-canvas');
const interact = $('#letter-interact'), controls = $('#letter-controls'), reader = $('#letter-reader'), untie = $('#letter-untie');
const hint = $('#letter-hint'), step = $('#letter-step'), action = $('#letter-action'), progress = $('.letter-progress span');
const error = $('#letter-error'), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const endpoint = location.origin === 'https://yellowsaber.github.io'
  ? 'https://navolne-santa-api.cosmic-elk-6750.chatgpt.site/api/letter'
  : new URL('../api/letter', import.meta.url).href;
let phase = 'closed', award = null, model = null, clicks = 0, drag = null, generation = 0, busy = false, previousScroll = 0;
const timers = new Set();
const delay = (fn, ms) => {const timer=setTimeout(()=>{timers.delete(timer);fn();},ms);timers.add(timer);};
const setPhase = value => {phase=value;dialog.dataset.phase=value;};
const setProgress = value => {progress.style.transform=`scaleX(${value})`;};

function close() {
  generation++;timers.forEach(clearTimeout);timers.clear();model?.dispose();model=null;award=null;drag=null;clicks=0;
  canvas.replaceChildren();canvas.classList.remove('letter-fallback');reader.hidden=true;untie.hidden=true;sceneView.hidden=true;codeView.hidden=false;controls.hidden=true;interact.disabled=true;keyboardPull=0;
  for(const id of ['award-greeting','award-body','award-signature'])$('#'+id).textContent='';
  error.textContent='';pin.value='';setPhase('closed');busy=false;form.querySelector('button').disabled=false;
  if(dialog.open)dialog.close();document.body.classList.remove('letter-open');document.body.style.top='';window.scrollTo(0,previousScroll);start.focus({preventScroll:true});
}
start.addEventListener('click',()=>{if(dialog.open)return;previousScroll=window.scrollY;document.body.style.top=`-${previousScroll}px`;document.body.classList.add('letter-open');setPhase('code');dialog.showModal();pin.focus();});
$('.letter-close').addEventListener('click',close);
dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
dialog.addEventListener('close',()=>{if(phase!=='closed')close();});
pin.addEventListener('input',()=>{pin.value=pin.value.replace(/\D/g,'').slice(0,4);error.textContent='';});

async function requestLetter(code) {
  let response;
  try {response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',credentials:'omit',body:JSON.stringify({code})});}
  catch {throw Error('Связь прервалась. Попробуй ещё раз.');}
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||'Письмо пока не удалось получить. Попробуй ещё раз.');
  if(!data.award?.greeting||!data.award?.body)throw Error('Не удалось получить письмо. Попробуй ещё раз.');
  return data.award;
}

form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!/^\d{4}$/.test(pin.value))return;
  const current=++generation;busy=true;const submit=form.querySelector('button');submit.disabled=true;error.textContent='Ищем твоё письмо…';
  try {
    const data=await requestLetter(pin.value);
    if(current!==generation)return;
    award=data;pin.value='';codeView.hidden=true;sceneView.hidden=false;setPhase('flying');
    step.textContent='ЗИМНЯЯ ПОЧТА';hint.textContent='Твоё письмо уже в пути…';interact.disabled=true;
    try {const created=await makeScroll(canvas,award);if(current!==generation){created.dispose();return;}model=created;}
    catch {if(current!==generation)return;canvas.classList.add('letter-fallback');canvas.textContent='✉';}
    delay(()=>{
      setPhase('seal');step.textContent='1 / 2';hint.textContent='Расколи восковую печать';action.textContent='Нажми несколько раз — печать начнёт трескаться';
      setProgress(0);controls.hidden=false;interact.disabled=false;interact.setAttribute('aria-label','Нажми, чтобы расколоть печать');interact.focus({preventScroll:true});
    },reduced?30:1550);
  }catch(e){if(current===generation){error.textContent=e.message;pin.focus();pin.select();}}
  finally{if(current===generation){busy=false;submit.disabled=false;}}
});

function crack() {
  if(phase!=='seal')return;clicks++;model?.crack(clicks);setProgress(clicks/6);
  if(clicks<6){action.textContent=clicks>=4?'Печать почти раскололась…':'Продолжай нажимать — появляются трещинки';return;}
  setPhase('breaking');interact.disabled=true;hint.textContent='Печать раскрылась!';action.textContent='';
  delay(()=>{setPhase('ribbon');step.textContent='2 / 2';hint.textContent='Потяни за красную ленту';action.textContent='Потяни ленту влево или вправо';setProgress(0);untie.hidden=false;interact.disabled=false;interact.setAttribute('aria-label','Потяни за ленту в сторону. С клавиатуры нажимай стрелки.');interact.focus({preventScroll:true});},reduced?30:780);
}
function open() {
  if(phase!=='ribbon')return;
  setPhase('opening');drag=null;interact.disabled=true;untie.hidden=true;hint.textContent='Письмо раскрывается…';action.textContent='';setProgress(1);model?.open();
  delay(()=>{
    if(!award)return;canvas.classList.remove('letter-fallback');if(!model)canvas.replaceChildren();
    $('#award-greeting').textContent=award.greeting;$('#award-body').textContent=award.body;$('#award-signature').textContent=award.signature;
    setPhase('reading');reader.hidden=false;reader.scrollTop=0;reader.focus({preventScroll:true});
    delay(()=>model?.reading(),reduced?10:430);
  },reduced?30:2700);
}
interact.addEventListener('click',()=>{if(phase==='seal')crack();});
untie.addEventListener('click',open);
interact.addEventListener('touchmove',e=>{if(phase==='ribbon'&&e.cancelable)e.preventDefault();},{passive:false});
interact.addEventListener('pointerdown',e=>{
  if(phase!=='ribbon'||!e.isPrimary||e.button!==0)return;
  e.preventDefault();interact.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};
});
interact.addEventListener('pointermove',e=>{
  if(phase!=='ribbon'||drag?.id!==e.pointerId)return;
  const distance=Math.hypot(e.clientX-drag.x,e.clientY-drag.y),target=Math.min(145,innerWidth*.32);
  const value=Math.min(1,distance/target);model?.pull(value,e.clientX-drag.x,drag.y-e.clientY);setProgress(value);if(value>=1)open();
});
for(const name of ['pointerup','pointercancel','lostpointercapture'])interact.addEventListener(name,e=>{if(drag?.id===e.pointerId){drag=null;model?.pull(0);setProgress(0);}});
let keyboardPull=0;
interact.addEventListener('keydown',e=>{
  if(phase!=='ribbon'||!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return;
  e.preventDefault();keyboardPull=Math.min(1,keyboardPull+.25);model?.pull(keyboardPull);setProgress(keyboardPull);if(keyboardPull>=1){keyboardPull=0;open();}
});
