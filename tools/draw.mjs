import { createHash, createHmac } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const privateDir=process.env.SANTA_PRIVATE_DIR || path.join(root,'.santa-local');

export async function loadPrivateEvent(directory=privateDir) {
  const [rosterText,seed]=await Promise.all([readFile(path.join(directory,'roster.json'),'utf8'),readFile(path.join(directory,'event.key'))]);
  const savedRoster = JSON.parse(rosterText);
  const config = Array.isArray(savedRoster) ? { originalRoster: savedRoster } : savedRoster;
  const { originalRoster, nameOverrides = {}, additions = [], extraGifts = [], excludedIds = [], recipientOverrides = {} } = config;
  const invalid = () => Error('Проверь закрытые настройки жеребьёвки.');
  if (seed.length !== 32 || !Array.isArray(originalRoster) || originalRoster.length < 2) throw invalid();

  const originalPeople = originalRoster.map((name, index) => {
    const id = 'p' + (index + 1);
    return { id, name: nameOverrides[id] ?? name };
  });
  const people = [...originalPeople, ...additions];
  const byId = new Map(people.map(person => [person.id, person.name]));
  if (people.length > 9000 || byId.size !== people.length ||
      new Set(byId.values()).size !== people.length ||
      people.some(({ id, name }) => typeof id !== 'string' || typeof name !== 'string' || !name.trim()) ||
      Object.keys(nameOverrides).some(id => !originalPeople.some(person => person.id === id))) throw invalid();
  const excluded = new Set(excludedIds);
  const active = people.filter(({ id }) => !excluded.has(id));
  if (active.length < 2 || excludedIds.some(id => !byId.has(id))) throw invalid();

  const mac=s=>createHmac('sha256',seed).update(s).digest();
  // Use the original roster as the seed input so edits never reissue existing codes or gifts.
  const digest=createHash('sha256').update(JSON.stringify(originalRoster)).digest('hex');
  const event=mac('event/'+digest).subarray(0,12).toString('hex');
  const order = originalPeople.map(({ id }) => ({ id, rank: mac('order/' + event + '/' + id) }))
    .sort((a, b) => Buffer.compare(a.rank, b.rank));
  const gifts = new Map(people.map(({ id }) => [id, []]));
  order.forEach(({ id }, index) => gifts.get(id).push(order[(index + 1) % order.length].id));
  for (const [giver, recipient] of extraGifts) {
    if (!gifts.has(giver) || !byId.has(recipient) || giver === recipient || gifts.get(giver).includes(recipient)) throw invalid();
    gifts.get(giver).push(recipient);
  }
  const received = new Map(active.map(({ id }) => [id, 0]));
  for (const [giver, recipients] of Object.entries(recipientOverrides)) {
    if (!received.has(giver) || !Array.isArray(recipients)) throw invalid();
    gifts.set(giver, recipients);
  }
  for (const { id } of active) {
    const recipients = gifts.get(id);
    if (!recipients.length || recipients.includes(id) || new Set(recipients).size !== recipients.length) throw invalid();
    for (const recipient of recipients) {
      if (!received.has(recipient)) throw invalid();
      received.set(recipient, received.get(recipient) + 1);
    }
  }
  const counts = [...received.values()];
  if (counts.some(count => count < 1 || count > 2) ||
      counts.filter(count => count === 2).length > active.length % 2) throw invalid();

  const rows = [];
  const byCode = new Map();
  const reserved = new Set();
  // Allocate in original order, including departed participants. Their codes stay retired.
  for (const { id, name } of people) {
    for (let n = 0; ; n++) {
      const value = mac('entry/v1/' + event + '/' + id + '/' + n).readUInt32BE();
      if (value >= 4294962000) continue;
      const code = String(1000 + value % 9000);
      if (reserved.has(code)) continue;
      reserved.add(code);
      if (!excluded.has(id)) {
        const row = { id, name, recipients: gifts.get(id).map(recipient => byId.get(recipient)), code };
        rows.push(row);
        byCode.set(code, row);
      }
      break;
    }
  }
  return {rows,byCode};
}

if(process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const event=await loadPrivateEvent();
  if(process.argv[2]==='codes' && process.argv[3]){
    const destination=path.resolve(process.argv[3]);
    const rel=path.relative(root,destination);
    if(!rel.startsWith('..'+path.sep) && !path.isAbsolute(rel))throw Error('Сохрани коды отдельно от каталога сайта.');
    const content='Тайный Санта · На Волне\r\nЛичные коды участников\r\n\r\n'+event.rows.map(row=>row.name+' — '+row.code).join('\r\n')+'\r\n';
    await writeFile(destination,'\uFEFF'+content,{flag:'wx',mode:0o600});
    console.log('Личные коды сохранены отдельно от сайта.');
  }else console.log('Жеребьёвка готова. Участников: '+event.rows.length+'.');
}
