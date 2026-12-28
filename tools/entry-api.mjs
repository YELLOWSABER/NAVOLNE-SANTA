import {randomBytes} from 'node:crypto';
const sessionLife=6*60*60*1000;
const limitWindow=10*60*1000;

export function createEntryApi(event, letters = new Map()) {
  const sessions=new Map(), failures=new Map();
  function reply(res,status,data,headers={}){
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
    res.end(JSON.stringify(data));
  }
  function clean(now){
    for(const [key,s] of sessions)if(s.expires<=now)sessions.delete(key);
    for(const [key,bucket] of failures)if(bucket.expires<=now)failures.delete(key);
  }
  return async function api(req,res,path){
    if(!['/api/unlock','/api/reveal','/api/close','/api/letter'].includes(path)){reply(res,404,{});return;}
    if(req.method!=='POST'){reply(res,405,{});return;}
    const origin=req.headers.origin;
    if(origin && origin!=='http://'+req.headers.host && origin!=='https://'+req.headers.host){reply(res,403,{});return;}
    const now=Date.now();clean(now);
    const token=/^Bearer ([\da-f]{48})$/.exec(req.headers.authorization || '')?.[1];
    if(path==='/api/close'){
      sessions.delete(token);reply(res,200,{ok:true});return;
    }
    if(path==='/api/reveal'){
      const auth=sessions.get(token);
      if(!auth){reply(res,401,{error:'Введи свой код ещё раз.'});return;}
      const {recipients}=auth.person;
      reply(res,200,{recipient:recipients.join(' и '),recipients});return;
    }
    let text='';
    for await(const chunk of req){text+=chunk;if(text.length>512){reply(res,413,{});return;}}
    let payload;
    try {payload=JSON.parse(text);}catch{reply(res,400,{});return;}
    const code=payload?.code;
    const addr=req.socket.remoteAddress || 'local';
    const bucket=failures.get(addr) || {count:0,expires:now+limitWindow};
    if(bucket.count>=8){reply(res,429,{error:'Слишком много попыток. Попробуй через несколько минут.'},{'Retry-After':String(Math.max(1,Math.ceil((bucket.expires-now)/1000)))});return;}
    if(path==='/api/letter'){
      const award=typeof code==='string' && /^\d{4}$/.test(code)?letters.get(code):null;
      if(!award){bucket.count++;failures.set(addr,bucket);reply(res,403,{error:'Для этого кода письмо не найдено. Проверь четыре цифры.'});return;}
      reply(res,200,{award});return;
    }
    const person=typeof code==='string' && /^\d{4}$/.test(code)?event.byCode.get(code):null;
    if(!person){bucket.count++;failures.set(addr,bucket);reply(res,403,{error:'Код не подошёл. Проверь четыре цифры.'});return;}
    sessions.delete(token);
    const ticket=randomBytes(24).toString('hex');sessions.set(ticket,{person,expires:now+sessionLife});
    reply(res,200,{name:person.name,ticket});
  };
}
