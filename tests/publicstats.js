// GET /api/public/stats — the home page numbers.
//   • counts only (no names, rolls or anything about one student)
//   • active semester only; inactive batches and demo accounts do not count
//   • one real student in two batches counts once
//   • another college's data never counts
//   • GET /api/health stays cheap and answers { ok: true }
//   npm run test:publicstats      (TEST_MONGO_URI=<throwaway db> to use your own)
process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';
const mongoose = require('mongoose');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name, extra); } };

(async () => {
  let mongod = null;
  if (!process.env.TEST_MONGO_URI) { const { MongoMemoryServer } = require('mongodb-memory-server'); mongod = await MongoMemoryServer.create(); }
  await mongoose.connect(process.env.TEST_MONGO_URI || mongod.getUri());
  if (process.env.TEST_MONGO_URI) await mongoose.connection.dropDatabase();
  const tenant = require('../services/tenant');
  const Organization = require('../models/Organization');
  const Semester = require('../models/Semester');
  const Batch = require('../models/Batch');
  const Student = require('../models/Student');
  const Cycle = require('../models/Cycle');
  const CycleMark = require('../models/CycleMark');

  // another college first, with plenty of data that must NOT be counted
  const other = await Organization.create({ name: 'Other College', shortName: 'OC', slug: 'other', hosts: ['other.example'] });
  await tenant.run(other._id, async () => {
    const s = await Semester.create({ name: 'Other sem', status: 'active' });
    const b = await Batch.create({ name: 'Other batch', track: 'Other Track', semester: s._id });
    await Student.create([1, 2, 3, 4, 5].map(i => ({ name: 'X' + i, roll: 'O' + i, batch: b._id, semester: s._id })));
  });

  const college = await require('./college').setup();
  const app = require('../app');
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (p) => { const r = await fetch(base + p); return { status: r.status, body: await r.json().catch(() => null), headers: r.headers }; };

  const health = await get('/api/health');
  ok('health answers ok: true without the database', health.status === 200 && health.body.ok === true && !health.body.db);

  const none = await get('/api/public/stats');
  ok('no active semester → zeros, not an error', none.status === 200 && none.body.students === 0 && Array.isArray(none.body.tracks));
  require('../routes/public')._clearCache();
  tenant.enter(college._id);          // back inside the test college to create its data

  const old = await Semester.create({ name: 'Old sem', status: 'archived' });
  const sem = await Semester.create({ name: 'Odd 2026', status: 'active' });
  const mern = await Batch.create({ name: 'Full Stack', track: 'MERN', semester: sem._id });
  const sb = await Batch.create({ name: 'Backend Dev', track: 'Spring Boot', semester: sem._id });
  const pf = await Batch.create({ name: 'BCA 1st A', track: '', semester: sem._id });
  const gone = await Batch.create({ name: 'Closed batch', track: 'Old Track', semester: sem._id, isActive: false });
  const oldB = await Batch.create({ name: 'Old batch', track: 'Old Track', semester: old._id });
  const pid = new mongoose.Types.ObjectId();
  const studs = await Student.create([
    { name: 'Aman', roll: '101', batch: mern._id, semester: sem._id, person: pid },
    { name: 'Aman', roll: '101', batch: sb._id, semester: sem._id, person: pid },      // same person, second batch
    { name: 'Riya', roll: '102', batch: mern._id, semester: sem._id },
    { name: 'Dev', roll: '103', batch: pf._id, semester: sem._id },
    { name: 'Demo', roll: 'TMP-1', batch: pf._id, semester: sem._id, demo: true },     // demo: never counts
    { name: 'Left', roll: '104', batch: gone._id, semester: sem._id },                 // inactive batch
    { name: 'Past', roll: '105', batch: oldB._id, semester: old._id },                  // old semester
  ]);
  const day = 864e5, now = Date.now();
  const top = (n) => Array.from({ length: n }, (_, i) => ({ rank: i + 1, name: 'S' + i, roll: 'R' + i }));
  const c1 = await Cycle.create({ semester: sem._id, batch: mern._id, number: 1, startDate: new Date(now - 40 * day), endDate: new Date(now - 20 * day), status: 'closed', report: { top3: top(3) } });
  await Cycle.create({ semester: sem._id, batch: sb._id, number: 1, startDate: new Date(now - 30 * day), endDate: new Date(now - 10 * day), status: 'active', report: { top3: top(2) } });
  await Cycle.create({ semester: sem._id, batch: pf._id, number: 2, startDate: new Date(now - 5 * day), endDate: new Date(now + 9 * day), status: 'active' });
  await Cycle.create({ semester: old._id, batch: oldB._id, number: 1, startDate: new Date(now - 200 * day), endDate: new Date(now - 180 * day), status: 'closed', report: { top3: top(3) } });
  await CycleMark.create([
    { cycle: c1._id, batch: mern._id, semester: sem._id, student: studs[0]._id, status: 'evaluated', project: 80 },
    { cycle: c1._id, batch: mern._id, semester: sem._id, student: studs[2]._id, status: 'evaluated', project: 60 },
    { cycle: c1._id, batch: mern._id, semester: sem._id, student: studs[3]._id, status: 'not-evaluated' },
  ]);

  const r = await get('/api/public/stats');
  const b = r.body || {};
  ok('stats answer without login', r.status === 200);
  ok('students: one real student counted once, no demo, no inactive batch, no old semester', b.students === 3, b.students);
  ok('batches: active ones of the active semester', b.batches === 3, b.batches);
  ok('cycles completed: closed or past their end date', b.cyclesCompleted === 2, b.cyclesCompleted);
  ok('projects evaluated: only Evaluated rows', b.projectsEvaluated === 2, b.projectsEvaluated);
  ok('Hall of Fame places this semester', b.hallOfFamePlaces === 5, b.hallOfFamePlaces);
  ok('tracks: named tracks of active batches, sorted', JSON.stringify(b.tracks) === JSON.stringify(['MERN', 'Spring Boot']), b.tracks);
  ok('semester name', b.semester === 'Odd 2026');
  const text = JSON.stringify(b);
  ok('no personal data in the answer', !/Aman|Riya|101|102|S0|R0/.test(text), text);
  ok('cacheable by browsers', /max-age=300/.test(r.headers.get('cache-control') || ''));

  tenant.enter(college._id);
  await Student.create({ name: 'New', roll: '106', batch: mern._id, semester: sem._id });
  ok('kept in memory for 5 minutes', (await get('/api/public/stats')).body.students === 3);
  require('../routes/public')._clearCache();
  ok('…then recounted', (await get('/api/public/stats')).body.students === 4);

  await Organization.updateOne({ _id: college._id }, { $set: { 'modules.hallOfFame': false } });
  require('../middleware/org').forget();
  ok('a college without the Hall of Fame module does not publish numbers', (await get('/api/public/stats')).status === 403);

  console.log(`\n${pass} passed, ${fail} failed`);
  server.close(); await mongoose.disconnect(); if (mongod) await mongod.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
