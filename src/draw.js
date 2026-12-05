// Kept in this tab only, so another person opening a second tab cannot switch its result.
let ticket='';
const publishedOrigin='https://yellowsaber.github.io';
const apiRoot=location.origin===publishedOrigin
  ? new URL('https://navolne-santa-api.cosmic-elk-6750.chatgpt.site/api/')
  : new URL('../api/',import.meta.url);
async function post(action, data={}) {
  let response;
  try {
    const headers={'Content-Type':'application/json'};
    if(ticket)headers.Authorization='Bearer '+ticket;
    response=await fetch(new URL(action,apiRoot),{method:'POST',credentials:'omit',cache:'no-store',headers,body:JSON.stringify(data)});
  } catch {throw Error('Связь прервалась. Попробуй ещё раз.');}
  const body=await response.json().catch(()=>({}));
  if(!response.ok){const error=Error(body.error || 'Сервис временно недоступен. Попробуй ещё раз.');error.expired=response.status===401;throw error;}
  return body;
}
export async function unlockCode(code){
  const result=await post('unlock',{code});ticket=result.ticket;
  return {name:result.name};
}
export const revealRecipient=()=>post('reveal');
export async function closeSession(){try{await post('close');}finally{ticket='';}}
