const fs = require('fs'), path = require('path'), crypto = require('crypto');
const app = require('fastify')({ bodyLimit: 80e6, logger: true });
const db = new (require('pg').Pool)({ connectionString: process.env.DATABASE_URL });
const { UPLOAD_KEY, ADMIN_KEY, DATA_DIR = './data' } = process.env;
const UUID = /^[0-9a-f-]{36}$/, FILE = /^(photo|clip|shot)-[0-9a-f-]{36}\.(jpg|webm)$/;
const same = (a = '', b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const admin = async (q, r) => { if (!same(q.headers.authorization, 'Bearer ' + ADMIN_KEY)) return r.code(401).send(); };

async function main() {
  if (!(UPLOAD_KEY?.length >= 24 && ADMIN_KEY?.length >= 24)) throw new Error('Set keys of 24+ characters');
  await db.query('create table if not exists sessions(id uuid primary key, roll text, link text, events jsonb, hold boolean default false, at timestamptz default now())');
  await app.register(require('@fastify/rate-limit'), { max: 1000, timeWindow: '1 minute' });

  app.post('/api/sessions', { onRequest: async (q, r) => { if (!same(q.headers['x-upload-key'], UPLOAD_KEY)) return r.code(401).send(); } }, async (q, r) => {
    const { id, roll, link, events, media } = q.body ?? {};
    if (!UUID.test(id) || !/^[\w-]{1,30}$/.test(roll) || typeof link !== 'string' || !Array.isArray(events) ||
      !Array.isArray(media) || !media.every(m => FILE.test(m.name) && typeof m.data === 'string')) return r.code(400).send();
    if ((await db.query('select 1 from sessions where id=$1', [id])).rowCount) return {};
    const dir = path.join(DATA_DIR, id);
    await fs.promises.mkdir(dir, { recursive: true });
    for (const m of media) await fs.promises.writeFile(path.join(dir, m.name), Buffer.from(m.data, 'base64'));
    await db.query('insert into sessions(id,roll,link,events) values($1,$2,$3,$4) on conflict do nothing', [id, roll, link, JSON.stringify(events)]);
    return {};
  });
  app.get('/api/sessions', { onRequest: admin }, async () => (await db.query(
    `select id, roll, at, events, count(*) over (partition by link) > 1 as duplicate from sessions order by at desc`)).rows);
  app.get('/api/media/:id/:name', { onRequest: admin }, async (q, r) => {
    const { id, name } = q.params;
    if (!UUID.test(id) || !FILE.test(name)) return r.code(404).send();
    r.type(name.endsWith('webm') ? 'video/webm' : 'image/jpeg');
    return fs.promises.readFile(path.join(DATA_DIR, id, name));
  });
  app.get('/', (q, r) => r.type('text/html').send(fs.readFileSync(path.join(__dirname, 'dashboard.html'))));

  const purge = async () => {
    const { rows } = await db.query("delete from sessions where not hold and at < now() - interval '30 days' returning id");
    for (const x of rows) await fs.promises.rm(path.join(DATA_DIR, x.id), { recursive: true, force: true });
  };
  await purge(); setInterval(() => purge().catch(e => app.log.error(e)), 86400000);
  await app.listen({ port: 3000, host: '0.0.0.0' });
}
main().catch(e => { console.error(e); process.exit(1); });
