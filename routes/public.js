// ─────────────────────────────────────────────────────────────────────
//  Public numbers for the home page (no login).
//
//  GET /api/public/stats → { semester, students, batches, cyclesCompleted,
//                            projectsEvaluated, hallOfFamePlaces, tracks }
//  for the college of this web address and its ACTIVE semester.
//
//  Counts only: never a name, roll number, email or anything about one
//  student. Every query is limited to this college by the college wall
//  (services/tenant.js). Kept in memory for 5 minutes per college, so a
//  room full of phones opening the home page costs one set of queries.
// ─────────────────────────────────────────────────────────────────────
const express = require('express');
const Semester = require('../models/Semester');
const Batch = require('../models/Batch');
const Student = require('../models/Student');
const Cycle = require('../models/Cycle');
const CycleMark = require('../models/CycleMark');

const router = express.Router();
const TTL_MS = 5 * 60 * 1000;
const cache = new Map();          // college id → { at, body }

const EMPTY = { semester: null, students: 0, batches: 0, cyclesCompleted: 0, projectsEvaluated: 0, hallOfFamePlaces: 0, tracks: [] };

async function compute() {
  const sem = await Semester.findOne({ status: 'active' }).select('name').lean();
  if (!sem) return EMPTY;
  const live = { semester: sem._id, isActive: { $ne: false } };
  const batchIds = await Batch.find(live).distinct('_id');
  // One real student counts once, even if they sit in two batches (same person record);
  // records not yet linked to a person count by roll number. Demo accounts never count.
  const inTraining = { semester: sem._id, batch: { $in: batchIds }, demo: { $ne: true } };
  const [persons, unlinkedRolls, tracks, cyclesCompleted, projectsEvaluated, places] = await Promise.all([
    Student.distinct('person', { ...inTraining, person: { $ne: null } }),
    Student.distinct('roll', { ...inTraining, person: null }),
    Batch.distinct('track', { ...live, track: { $nin: [null, ''] } }),
    Cycle.countDocuments({ semester: sem._id, $or: [{ status: 'closed' }, { endDate: { $lt: new Date() } }] }),
    CycleMark.countDocuments({ semester: sem._id, status: 'evaluated' }),
    Cycle.aggregate([
      { $match: { semester: sem._id, 'report.top3.0': { $exists: true } } },
      { $unwind: '$report.top3' },
      { $count: 'n' },
    ]),
  ]);
  return {
    semester: sem.name,
    students: persons.length + unlinkedRolls.length,
    batches: batchIds.length,
    cyclesCompleted,
    projectsEvaluated,
    hallOfFamePlaces: places[0]?.n || 0,
    tracks: tracks.map(String).sort((a, b) => a.localeCompare(b)),
  };
}

// Numbers for the public home page (active semester of this college) — counts only, no personal data.
router.get('/stats', async (req, res) => {
  try {
    const key = String(req.org?._id || 'none');
    const hit = cache.get(key);
    let body;
    if (hit && Date.now() - hit.at < TTL_MS) body = hit.body;
    else {
      body = req.org ? await compute() : EMPTY;
      cache.set(key, { at: Date.now(), body });
    }
    res.set('Cache-Control', 'public, max-age=300');
    res.json(body);
  } catch (err) {
    console.error('[public] stats:', err);
    res.status(500).json({ message: 'Numbers are not available right now.' });
  }
});

router._clearCache = () => cache.clear();   // tests
module.exports = router;
