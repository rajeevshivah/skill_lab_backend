const express   = require('express');
const CycleMark = require('../models/CycleMark');
const Cycle     = require('../models/Cycle');
const Batch     = require('../models/Batch');
const Student   = require('../models/Student');
const DailyLog  = require('../models/DailyLog');
const { protect, canAccessBatch } = require('../middleware/auth');
const perf = require('../services/performance');
const topThree = require('../services/topThree');
const router    = express.Router();

function dayKey(d) { const dt = new Date(d); dt.setHours(0,0,0,0); return dt; }

const countsForAttendance = (log) =>
  log.attendanceTaken || (Array.isArray(log.attendance) && log.attendance.length > 0);

// Per-student attendance % within a cycle's date range.
//
// The denominator is the number of sessions the BATCH held in the window — the
// same rule the roster and Placement Track use. It used to be per-student
// ("sessions where this student was listed"), so the same student showed one
// percentage on the batch page and a different one here.
async function studentAttendance(batchId, start, end) {
  const s = dayKey(start), e = dayKey(end); e.setHours(23,59,59,999);
  const logs = (await DailyLog.find({ batch: batchId, date: { $gte: s, $lte: e } }))
    .filter(countsForAttendance);
  const sessions = logs.length;
  const present = {};
  for (const log of logs) {
    for (const a of log.attendance) {
      const id = a.student.toString();
      present[id] = (present[id] || 0) + (a.present ? 1 : 0);
    }
  }
  return { sessions, pctFor: (id) => sessions ? Math.round(((present[id] || 0) / sessions) * 100) : null };
}

// GET /api/marks/:cycleId  — the marks sheet: every roster student + their mark row
router.get('/:cycleId', protect, async (req, res) => {
  try {
    const cycle = await Cycle.findById(req.params.cycleId)
      .populate({ path: 'batch', select: 'name track trainers rosterLocked', populate: { path: 'trainers', select: 'name' } });   // trainer names: result sheet footer
    if (!cycle) return res.status(404).json({ message: 'Cycle not found' });

    const students = await Student.find({ batch: cycle.batch._id }).select('name roll').sort('roll name');
    const marks = await CycleMark.find({ cycle: cycle._id });
    const markByStudent = {};
    marks.forEach(m => { markByStudent[m.student.toString()] = m; });

    const attendance = await studentAttendance(cycle.batch._id, cycle.startDate, cycle.endDate);
    const held = cycle.assessmentHeld !== false;

    const rows = students.map(s => {
      const m = markByStudent[s._id.toString()];
      return {
        student: s._id, name: s.name, roll: s.roll,
        attendancePct: attendance.pctFor(s._id.toString()),
        status: m ? m.status : 'not-evaluated',
        assessment: m ? m.assessment : null,
        project: m ? m.project : null,
        total: m && m.status === 'evaluated' ? CycleMark.scoreOf(m.assessment, m.project, held).total : null,
        category: m ? m.category : '',
        categoryOverridden: m ? m.categoryOverridden : false,
        remark: m ? m.remark : '',
      };
    });

    res.json({
      cycle: { _id: cycle._id, number: cycle.number, name: cycle.name, status: cycle.status,
               batch: cycle.batch, startDate: cycle.startDate, endDate: cycle.endDate,
               assessmentHeld: held, outOf: held ? 200 : 100 },
      rosterLocked: !!cycle.batch.rosterLocked,
      sessionsInCycle: attendance.sessions,
      rows,
    });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// PUT /api/marks/:cycleId  — save the whole sheet
// body: { rows: [{student, status, assessment, project, category?, categoryOverridden?, remark}] }
router.put('/:cycleId', protect, async (req, res) => {
  try {
    const r = await saveCycleMarks(req.user, req.params.cycleId, req.body.rows);
    res.status(r.status).json(r.body);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// Save logic shared by the route above and the MCP tool update_cycle_marks.
// Only the rows passed are touched; other students' marks stay as they are.
async function saveCycleMarks(user, cycleId, inputRows) {
    const req = { user };
    const cycle = await Cycle.findById(cycleId);
    if (!cycle) return { status: 404, body: { message: 'Cycle not found' } };
    if (!(await canAccessBatch(req.user, cycle.batch)))
      return { status: 403, body: { message: 'Not your batch' } };

    // only students of this cycle's batch can get marks here
    const roster = new Set((await Student.find({ batch: cycle.batch }).select('_id').lean()).map(x => String(x._id)));
    const all = Array.isArray(inputRows) ? inputRows : [];
    const strangers = all.filter(r => !roster.has(String(r?.student)));
    if (strangers.length) return { status: 400, body: { message: `${strangers.length} row(s) are for students who are not in this batch. Nothing was saved.` } };
    const rows = all;
    const held = cycle.assessmentHeld !== false;

    // Validate the WHOLE sheet before writing any of it. This used to be a
    // row-by-row loop, so one out-of-range mark threw halfway through and left
    // the sheet half-saved with a 500 and no indication of where it stopped.
    const errors = [], ops = [];
    const num = (v) => (v == null || v === '' ? 0 : Number(v));

    rows.forEach((r, i) => {
      if (!r.student) return;
      const label = r.name || r.roll || `row ${i + 1}`;
      let assessment = null, project = null, category = '';

      if (r.status === 'evaluated') {
        // No assessment this cycle → nothing to store for it.
        assessment = held ? num(r.assessment) : null;
        project    = num(r.project);
        if (held && (!Number.isFinite(assessment) || assessment < 0 || assessment > 100))
          errors.push(`${label}: assessment must be a number from 0 to 100`);
        if (!Number.isFinite(project) || project < 0 || project > 100)
          errors.push(`${label}: project must be a number from 0 to 100`);
        category = (r.categoryOverridden && r.category)
          ? r.category
          : CycleMark.categoryFromMarks(assessment, project, held);
        if (!['excellent', 'moderate', 'basic', 'zero'].includes(category))
          errors.push(`${label}: unknown category "${r.category}"`);
      }

      ops.push({
        updateOne: {
          filter: { cycle: cycle._id, student: r.student },
          update: { $set: {
            cycle: cycle._id, batch: cycle.batch, semester: cycle.semester, student: r.student,
            status: r.status === 'evaluated' ? 'evaluated' : 'not-evaluated',
            assessment, project, category,
            categoryOverridden: !!r.categoryOverridden,
            remark: String(r.remark || '').slice(0, 500),
            updatedBy: req.user._id,
          } },
          upsert: true,
        },
      });
    });

    if (errors.length)
      return { status: 400, body: {
        message: `Nothing was saved — ${errors.length} row(s) need fixing.`,
        errors: errors.slice(0, 20),
      } };

    if (ops.length) await CycleMark.bulkWrite(ops);
    // Accountability: marks count as done once every student has an entry.
    let top3Updated = false;
    if (ops.length && (cycle.track?.marks?.at || await perf.marksComplete(cycle))) {
      await perf.stamp(cycle, 'marks', req.user);
      // Marks complete → Top 3 (and so the Hall of Fame) follows automatically.
      top3Updated = await topThree.publish(cycle, req.user);
      await cycle.save();
    }
    return { status: 200, body: { saved: ops.length, top3Updated, top3: (cycle.report?.top3 || []).map(t => ({ rank: t.rank, name: t.name, roll: t.roll })) } };
}

// GET /api/marks/:cycleId/top3-suggestion  — top 3 by total marks (evaluated only)
router.get('/:cycleId/top3-suggestion', protect, async (req, res) => {
  try {
    const cycle = await Cycle.findById(req.params.cycleId);
    if (!cycle) return res.status(404).json({ message: 'Cycle not found' });
    if (!(await canAccessBatch(req.user, cycle.batch)))
      return res.status(403).json({ message: 'Not your batch' });
    const ranked = (await topThree.rank(cycle)).map(({ rank, student, name, roll, total }) => ({ rank, student, name, roll, total }));
    res.json({ top3: ranked });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET /api/marks/student/:studentId/history  — category trail across cycles (skips not-evaluated)
router.get('/student/:studentId/history', protect, async (req, res) => {
  try {
    const owner = await Student.findById(req.params.studentId).select('batch');
    if (!owner) return res.status(404).json({ message: 'Student not found' });
    const marks = await CycleMark.find({ student: req.params.studentId, status: 'evaluated' })
      .populate('cycle', 'number name startDate assessmentHeld')
      .sort('createdAt');
    const history = marks
      .filter(m => m.cycle)
      .sort((a,b) => new Date(a.cycle.startDate) - new Date(b.cycle.startDate))
      .map(m => ({ cycleNumber: m.cycle.number, cycleName: m.cycle.name,
                   ...CycleMark.scoreOf(m.assessment, m.project, m.cycle.assessmentHeld !== false),
                   category: m.category }));
    res.json({ history, baseline: history[0] || null, current: history[history.length-1] || null });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// PATCH /api/marks/:cycleId/assessment-held  body: { held: true|false }
// Was the MCQ assessment held this cycle? (It is optional.) Changing it
// re-computes every automatic category in the cycle; manual overrides stay.
router.patch('/:cycleId/assessment-held', protect, async (req, res) => {
  try {
    const r = await setAssessmentHeld(req.user, req.params.cycleId, req.body.held);
    res.status(r.status).json(r.body);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

async function setAssessmentHeld(user, cycleId, heldInput) {
  if (typeof heldInput !== 'boolean') return { status: 400, body: { message: 'held must be true or false' } };
  const cycle = await Cycle.findById(cycleId);
  if (!cycle) return { status: 404, body: { message: 'Cycle not found' } };
  if (!(await canAccessBatch(user, cycle.batch)))
    return { status: 403, body: { message: 'Not your batch' } };
  cycle.assessmentHeld = heldInput;
  await cycle.save();
  const marks = await CycleMark.find({ cycle: cycle._id, status: 'evaluated', categoryOverridden: { $ne: true } });
  if (marks.length) await CycleMark.bulkWrite(marks.map(m => ({
    updateOne: { filter: { _id: m._id }, update: { $set: {
      category: CycleMark.categoryFromMarks(m.assessment, m.project, heldInput), updatedBy: user._id } } },
  })));
  return { status: 200, body: { assessmentHeld: heldInput, recategorised: marks.length } };
}

// Shared with the MCP tools (mcp/tools.js) so the AI sees the exact same
// attendance numbers as the Marks Sheet, and saves through the same logic.
router.__shared = { studentAttendance, saveCycleMarks, setAssessmentHeld };

module.exports = router;
