# Skill Lab (Pramakra) — sitemap

Where everything is and what it is for. Built from the code (`services/sitemap.js`); pages are listed by hand in `services/sitemapPages.js`.

## The two repos
- **skill_lab_backend** — Express + MongoDB API, hosted on Render. Entry: `server.js` (connect, seed) → `app.js` (middleware + every route). AI connection at `/mcp` (`mcp/`).
- **skilllab-vercel** — React + Vite website, hosted on Vercel. Entry: `src/main.jsx` → `src/App.jsx` (every page route). API clients: `src/api/index.js` (staff, token `sl_token`) and `src/api/student.js` (students, token `sl_student_token`). `VITE_API_URL` points at the backend's `/api`.

## How a request flows
1. `middleware/org.js` decides the college (token, else the web address) → every database query is limited to that college (`services/tenant.js`).
2. `requireModule(...)` refuses modules the college has not switched on (training, hallOfFame, studentApp, ai, placement).
3. `middleware/auth.js` `protect` loads the staff user and their role in this college: **superadmin** (college admin), **trainer**, **cotrainer**, **viewer** (management, read-only), **placement** (placement pages only). Students use a separate token (`routes/student.js`).
4. The route runs; services hold the shared rules.

## Data model in one line
College (Organization) → Semester → Batch (training group; trainers, roster of Student records) → Cycle (2–3 weeks, ends with project day) → CyclePlan (class rows), DailyLog (per class, attendance), CycleMark (per student), Top 3 (on the cycle) → Hall of Fame. A Person is one real student across batches and modules (placement uses it).

## AI connection (MCP)
- Address: `<backend>/mcp`. Personal tokens (`slmcp_…`) from Connect AI, or "Sign in with Skill Lab" (OAuth, superadmin only — `routes/oauth.js`) for Claude web/phone and ChatGPT.
- Every change: preview → the person says yes → save (`mcp/confirm.js`). Everything is logged (`McpAuditLog`).
- For anything without its own tool, superadmin uses `call_api` with a route from the API list below; `view_file` shows photos, screenshots and PDFs.

## Website pages (skilllab-vercel/src)

### / — Home (SHEAT Skill Lab + Hall of Fame)
- File: `src/pages/PublicPage.jsx` · Who: public
- Public home page in the SHEAT brand (styles/sheat-home*.css): hero with the latest rank-1 winners, live numbers for the active semester, how it works, tracks, then the Hall of Fame — each batch's newest Top 3 with photo or initials and project link, by semester, with track filter and name/roll search.
- Calls: `GET /api/org`, `GET /api/public/stats`, `GET /api/cycles/halloffame`, `GET /api/cycles/:id/photo/:rank`

### /login — Staff login
- File: `src/pages/LoginPage.jsx` · Who: public
- Email + password sign-in for staff (admin, trainers, management, placement officer).
- Calls: `POST /api/auth/login`

### /d/:slug — Drive share link
- File: `src/pages/ShareLinkPage.jsx` · Who: public
- The link the placement office shares on WhatsApp: a public card of one drive that sends students to sign in and apply.
- Calls: `GET /api/placement-public/:slug`

### /dashboard — Dashboard
- File: `src/pages/DashboardPage.jsx` · Who: staff
- Oversight of every batch the user can see: today's log status, plan progress, next topic.
- Calls: `GET /api/logs/oversight`

### /batches — Batches
- File: `src/pages/BatchesPage.jsx` · Who: staff
- List of batches (trainers see their own); admin creates, edits, deactivates batches and assigns trainers.
- Calls: `GET /api/batches`, `GET /api/batches/mine`, `POST /api/batches`, `PATCH /api/batches/:id`, `DELETE /api/batches/:id`, `GET /api/auth/users`

### /batch/:id — Batch workspace
- File: `src/pages/BatchPage.jsx` · Who: staff
- One batch: daily class log with roll-wise attendance (shows the planned class for the date), roster (add, bulk import, edit, merge, remove), student sign-in codes and password resets, roster lock, Top 3 history.
- Calls: `GET /api/batches/:id`, `GET /api/students`, `POST /api/students`, `POST /api/students/bulk`, `PUT /api/students/:id`, `DELETE /api/students/:id`, `POST /api/students/:id/merge`, `GET /api/logs/one`, `POST /api/logs`, `GET /api/cycleplans/for-date/lookup`, `PATCH /api/batches/:id/roster-lock`, `GET /api/toppers`, `GET /api/student-admin/batch/:id`, `POST /api/student-admin/batch/:id/join-code`, `POST /api/student-admin/student/:id/new-code`, `POST /api/student-admin/student/:id/reset-password`

### /cycles — Cycles
- File: `src/pages/CyclesPage.jsx` · Who: staff
- Every cycle by batch with links to its report, marks, result sheet and plan; admin edits dates, opens/closes the report window, deletes.
- Calls: `GET /api/cycles`, `PATCH /api/cycles/:id`, `POST /api/cycles/:id/open`, `POST /api/cycles/:id/close`, `DELETE /api/cycles/:id`

### /cycle/:id — Cycle report
- File: `src/pages/CycleReportPage.jsx` · Who: staff
- The end-of-cycle form the trainer fills: coverage, project, problems, standout/struggling students, reflection; auto-filled numbers from logs.
- Calls: `GET /api/cycles/:id`, `PUT /api/cycles/:id/report`, `GET /api/students`

### /cycle/:id/marks — Cycle marks
- File: `src/pages/CycleMarksPage.jsx` · Who: staff
- One row per student: status (evaluated / not evaluated), assessment and project marks, category, remark; project submission window (open/close), submitted code and screenshots; MCQ held or not.
- Calls: `GET /api/marks/:cycleId`, `PUT /api/marks/:cycleId`, `PATCH /api/marks/:cycleId/assessment-held`, `GET /api/student-admin/cycle/:id/submissions`, `POST /api/student-admin/cycle/:id/submission`, `GET /api/student-admin/submission/:id/code`, `GET /api/student-admin/submission/:id/screenshot`

### /cycle/:id/result-sheet — Result sheet (A4)
- File: `src/pages/ResultSheetPage.jsx` · Who: staff
- Printable A4 result sheet of one cycle for the notice board, from the saved marks.
- Calls: `GET /api/cycles/:id`, `GET /api/marks/:cycleId`

### /cycle/:id/plan — Cycle plan
- File: `src/pages/CyclePlanPage.jsx` · Who: staff
- Class-by-class plan of one cycle: title, trainer, date, time, notes; export / print for students.
- Calls: `GET /api/cycleplans/:cycleId`, `PUT /api/cycleplans/:cycleId`, `PATCH /api/cycleplans/board/open`

### /plans — All class plans
- File: `src/pages/PlanBoardPage.jsx` · Who: staff
- Every batch's cycle plan for one cycle period, day by day or by batch, with log status of past classes; admin opens plan editing for trainers.
- Calls: `GET /api/cycleplans/board`, `PATCH /api/cycleplans/board/open`, `POST /api/cycleplans/:cycleId/class`, `PATCH /api/cycleplans/:cycleId/class/:number`, `DELETE /api/cycleplans/:cycleId/class/:number`

### /top-students — Top students
- File: `src/pages/TopStudentsPage.jsx` · Who: staff
- Who is doing well, scored from marks, attendance and projects with the college's weights.
- Calls: `GET /api/students/top`

### /meeting — Meetings
- File: `src/pages/MeetingPage.jsx` · Who: staff
- Screens to run meetings: daily after-class review, end-of-cycle review per trainer, class health, student feedback (tab=feedback), meeting notes.
- Calls: `GET /api/meeting/day`, `GET /api/meeting/review`, `GET /api/meeting/health`, `POST /api/meeting/notes`, `PATCH /api/meeting/notes/:id`, `DELETE /api/meeting/notes/:id`, `GET /api/feedback/windows`, `POST /api/feedback/windows`, `PATCH /api/feedback/windows/:id`, `GET /api/feedback/windows/:id/results`

### /performance — Trainer performance
- File: `src/pages/PerformancePage.jsx` · Who: staff
- Trainer accountability: per cycle, whether report, marks, Top 3 and plan were done on time, late, or by admin; score; admin excuses and waivers.
- Calls: `GET /api/performance`, `PATCH /api/performance/cycle/:id`, `POST /api/performance/cycle/:id/wait`, `PATCH /api/performance/cycle/:id/wait/:waitId`, `PATCH /api/performance/period/:date`

### /connect-ai — Connect AI
- File: `src/pages/ConnectAIPage.jsx` · Who: staff
- Personal AI tokens (Claude Desktop/Code, Cursor, VS Code), the connector address for Claude web/phone, connected apps, and the log of what AI did.
- Calls: `GET /api/tokens`, `POST /api/tokens`, `DELETE /api/tokens/:id`, `GET /api/tokens/activity`, `DELETE /api/tokens/connections/:id`

### /planner — Cycle planner
- File: `src/pages/PlannerPage.jsx` · Who: admin
- The only place new cycles are made: groups of batches, dates, project days, holidays → preview → create cycles with dated empty plan rows.
- Calls: `GET /api/batches`, `GET /api/settings/timetables`, `GET /api/settings/holidays`, `POST /api/cycles/planner/preview`, `POST /api/cycles/planner`

### /settings — Settings
- File: `src/pages/SettingsPage.jsx` · Who: admin
- Holidays (preview, shift classes, undo), each batch's weekly timetable, top-student weights, student sign-up mode.
- Calls: `GET /api/settings/holidays`, `POST /api/settings/holidays/preview`, `POST /api/settings/holidays`, `DELETE /api/settings/holidays/:id`, `GET /api/settings/timetables`, `PUT /api/settings/timetables/:id`, `GET /api/settings/student-score`, `PUT /api/settings/student-score`, `GET /api/settings/student-signup`, `PUT /api/settings/student-signup`, `GET /api/batches`

### /semesters — Semesters
- File: `src/pages/SemestersPage.jsx` · Who: admin
- Create semesters, make one active, archive old ones.
- Calls: `GET /api/semesters`, `POST /api/semesters`, `PATCH /api/semesters/:id`

### /users — Users
- File: `src/pages/UsersPage.jsx` · Who: admin
- Staff accounts of this college: add (temporary password), change role, deactivate, sign out, remove.
- Calls: `GET /api/auth/users`, `POST /api/auth/create-user`, `PATCH /api/auth/users/:id`, `DELETE /api/auth/users/:id`, `POST /api/auth/users/:id/sign-out`, `POST /api/auth/sign-out-all`

### /duplicates — Duplicate students
- File: `src/pages/DuplicatesPage.jsx` · Who: admin
- Roll numbers that appear more than once: merge the two records or remove the wrong one.
- Calls: `GET /api/students/duplicates`, `POST /api/students/:id/merge`, `DELETE /api/students/:id`

### /feedback — Trainer feedback (now a Meetings tab)
- File: `src/pages/FeedbackPage.jsx` · Who: staff
- Redirects to /meeting?tab=feedback: open a feedback window for batches, see ratings per trainer.
- Calls: —

### /placement — Placement
- File: `src/pages/PlacementPage.jsx` · Who: placement
- Placement officer home: drives, companies, profile fields students fill, importing marks/values.
- Calls: `GET /api/placement/setup`, `POST /api/placement/setup/standard-fields`, `GET /api/placement/companies`, `POST /api/placement/companies`, `GET /api/placement/drives`, `POST /api/placement/import`, `GET /api/people/fields`, `POST /api/people/fields`

### /placement/drive/new — New drive
- File: `src/pages/DriveEditPage.jsx` · Who: placement
- Create a drive: company, role, CTC, who sees it (programme, branch, passing year), who may apply (rules), questions, JD upload, eligibility preview.
- Calls: `GET /api/placement/setup`, `POST /api/placement/companies`, `POST /api/placement/drives`, `POST /api/placement/drives/check`, `POST /api/placement/drives/:id/jd`

### /placement/drive/:id/edit — Edit drive
- File: `src/pages/DriveEditPage.jsx` · Who: placement
- Same form as New drive, for an existing drive.
- Calls: `GET /api/placement/drives/:id`, `PATCH /api/placement/drives/:id`, `POST /api/placement/drives/check`, `POST /api/placement/drives/:id/jd`

### /placement/drive/:id — Drive
- File: `src/pages/DrivePage.jsx` · Who: placement
- One drive: publish / close, share link and WhatsApp message, applicants, verifying student values, CSV and resume downloads.
- Calls: `GET /api/placement/drives/:id`, `POST /api/placement/drives/:id/status`, `GET /api/placement/drives/:id/applicants`, `POST /api/placement/verify`, `GET /api/placement/drives/:id/export.csv`, `GET /api/placement/drives/:id/resumes.zip`

### /platform — Owner console
- File: `src/pages/PlatformPage.jsx` · Who: owner
- Platform owner only: every college on Pramakra — web addresses, modules switched on, status, seats, adding a college admin.
- Calls: `GET /api/platform/orgs`, `POST /api/platform/orgs`, `PATCH /api/platform/orgs/:id`, `POST /api/platform/orgs/:id/admins`

### /student/login — Student sign-in
- File: `src/pages/StudentLoginPage.jsx` · Who: student
- Students activate their account with a setup/join code, then sign in with roll + password.
- Calls: `POST /api/student/activate`, `POST /api/student/login`

### /student — Student dashboard
- File: `src/pages/StudentHomePage.jsx` · Who: student
- The student's home: current cycle and plan, class check-in (covered / understood), project submission on project day, marks history, trainer feedback, profile and photo, placement drives.
- Calls: `GET /api/student/me`, `POST /api/student/pulse`, `POST /api/student/submission`, `POST /api/student/feedback`, `PUT /api/student/password`, `PUT /api/student/photo`, `GET /api/student/profile`, `PUT /api/student/profile`, `GET /api/student/placement/drives`, `POST /api/student/placement/documents`

### /student/drive/:slug — Drive (student view)
- File: `src/pages/StudentDrivePage.jsx` · Who: student
- One drive as a student sees it: the job, eligible or not and why, apply / withdraw, upload resume.
- Calls: `GET /api/student/placement/drives/:slug`, `POST /api/student/placement/drives/:slug/apply`, `POST /api/student/placement/drives/:slug/withdraw`, `POST /api/student/placement/documents`

## API routes (skill_lab_backend)

Access: module:x = the college must have module x · protect = signed-in staff · superadminOnly = college admin.

### /api/org
- `GET /api/org` — Which college this web address opens (name, modules) — public; the website asks this first. _[public; routes/org.js:7]_

### /api/platform
- `GET /api/platform/orgs` — Platform owner: every college with its modules and usage. _[public; routes/platform.js:51]_
- `POST /api/platform/orgs` — { name, slug, hosts[], modules{}, plan{}, admin: { name, email } } _[public; routes/platform.js:60]_
- `PATCH /api/platform/orgs/:id` — (name, hosts, modules, status, plan …) Platform owner: change a college. _[public; routes/platform.js:79]_
- `POST /api/platform/orgs/:id/admins` — Platform owner: add an admin to a college (returns a temporary password). _[public; routes/platform.js:107]_

### /api/auth
- `POST /api/auth/login` — Staff sign-in (email + password) for the college of this web address → 7-day token. _[public; routes/auth.js:21]_
- `GET /api/auth/me` — The signed-in staff user and their role in this college. _[protect; routes/auth.js:58]_
- `PUT /api/auth/password` — { current, password } — change my own password. Every other sign-in of mine ends; this one gets a fresh token. _[protect; routes/auth.js:64]_
- `POST /api/auth/create-user` — (college admin) Add a staff account (or give an existing person a place here); returns a temporary password. _[protect superadminOnly; routes/auth.js:91]_
- `GET /api/auth/users` — (college admin) — this college's staff only _[protect superadminOnly; routes/auth.js:117]_
- `PATCH /api/auth/users/:id` — (college admin) Change a staff member's name, role, on/off switch or password. _[protect superadminOnly; routes/auth.js:129]_
- `PUT /api/auth/sign-out-others` — end my other sign-ins; this device gets a fresh token _[protect; routes/auth.js:170]_
- `POST /api/auth/users/:id/sign-out` — (college admin) — end every sign-in of one person _[protect superadminOnly; routes/auth.js:180]_
- `POST /api/auth/sign-out-all` — { staff, students } (college admin) Everyone of THIS college signs in again. You stay signed in on this device. The platform owner and people who also work for another college are left alone (their sign-ins are shared with that college) — they are listed. _[protect superadminOnly; routes/auth.js:198]_
- `DELETE /api/auth/users/:id` — (college admin) — removes them from THIS college _[protect superadminOnly; routes/auth.js:227]_

### /api/people
- `GET /api/people/fields` — This college's extra profile fields (placement criteria and the like). _[public; routes/people.js:33]_
- `POST /api/people/fields` — { key, label, type, options[], group, editableBy, needsVerification, … } _[public; routes/people.js:47]_
- `PATCH /api/people/fields/:id` — the key and type stay (saved values depend on them) _[public; routes/people.js:57]_
- `POST /api/people/link` — { apply: false|true, merge: [[studentId…]] } _[superadminOnly; routes/people.js:74]_
- `GET /api/people` — People — one record per real student — filtered and paged. (query: q=&programme=&cohort=&section=&status=&unlinked=1&page=1) _[public; routes/people.js:92]_
- `GET /api/people/:id` — the person, their training places, and the college's profile fields _[public; routes/people.js:116]_
- `PATCH /api/people/:id` — { programme, branch, cohort, section, semesterNo, entry, status, contact{}, links{}, ids[], custom{} } _[public; routes/people.js:143]_

### /api/academics
- `GET /api/academics` — programmes, cohorts, and how many students each has _[public; routes/academics.js:25]_
- `POST /api/academics/programmes` — { name, code, level, durationYears, termsPerYear, department, branches[], aliases[] } _[superadminOnly; routes/academics.js:61]_
- `PATCH /api/academics/programmes/:id` — the code stays (imports match on it); add old spellings to aliases _[superadminOnly; routes/academics.js:71]_
- `POST /api/academics/cohorts` — { programme, branch, admissionYear, name?, sections[] } _[superadminOnly; routes/academics.js:101]_
- `PATCH /api/academics/cohorts/:id` — { name, sections[], isActive } — programme / branch / year stay _[superadminOnly; routes/academics.js:117]_

### /api/semesters
- `GET /api/semesters` — (public read — needed by public page) All semesters. _[module:training; routes/semesters.js:8]_
- `GET /api/semesters/active` — (public) The active semester. _[module:training; routes/semesters.js:19]_
- `POST /api/semesters` — (superadmin) — "Start New Semester" Archives any currently-active semester, then creates a fresh active one. _[module:training protect superadminOnly; routes/semesters.js:30]_
- `PATCH /api/semesters/:id` — (superadmin) — rename / archive / reactivate _[module:training protect superadminOnly; routes/semesters.js:52]_

### /api/batches
- `GET /api/batches` — (staff only — the public page uses /cycles/halloffame) Every batch (optionally of one semester) with its trainers. (query: semester=ID) _[module:training protect; routes/batches.js:13]_
- `GET /api/batches/mine` — (batches the logged-in user is assigned to, current active semester) _[module:training protect; routes/batches.js:28]_
- `GET /api/batches/:id` — One batch with trainers, semester and student count. _[module:training protect; routes/batches.js:46]_
- `POST /api/batches` — (superadmin) — create a batch; optionally seed plan from another batch _[module:training protect superadminOnly; routes/batches.js:73]_
- `PATCH /api/batches/:id` — (superadmin) — edit / assign trainers _[module:training protect superadminOnly; routes/batches.js:104]_
- `DELETE /api/batches/:id` — (superadmin) Removes the batch and EVERYTHING that points at it. Cycles, cycle marks and cycle plans used to survive here and were left dangling at a batch that no longer existed. _[module:training protect superadminOnly; routes/batches.js:129]_
- `PATCH /api/batches/:id/roster-lock` — (admin) — finalise/unfinalise the roster _[module:training protect superadminOnly; routes/batches.js:153]_

### /api/students
- `GET /api/students` — Staff only. Any signed-in trainer may READ any batch (other batches open read-only in the UI); writing is still limited to their own batches. (query: batch=ID) _[module:training protect; routes/students.js:52]_
- `GET /api/students/top` — who is doing well (services/topStudents.js). Trainers: their own batches. Admin and management: every batch. (query: semester=ID&batch=ID) _[module:training protect; routes/students.js:71]_
- `GET /api/students/duplicates` — A roll appearing twice anywhere — across two batches (track overlap) or twice inside one batch (a double import). (query: semester=ID) _[module:training protect; routes/students.js:79]_
- `POST /api/students/:id/merge` — { into, preview } (admin) :id is the duplicate record; everything it carries moves to `into`, then it is removed (services/studentMerge.js). preview=true only counts what would move. The batch's trainers may merge their own students too (not co-trainers). _[module:training protect noCotrainer; routes/students.js:116]_
- `POST /api/students/:id/move` — move a student to a different batch _[module:training protect; routes/students.js:142]_
- `GET /api/students/:id/photo` — A student's photo (address or data) for staff screens. _[module:training protect; routes/students.js:163]_
- `POST /api/students` — add one _[module:training protect; routes/students.js:173]_
- `POST /api/students/bulk` — Rows that fail validation, repeat inside the paste, or already exist in THIS batch are skipped and reported line by line. Rows whose roll exists in ANOTHER batch are imported and flagged as a track overlap. _[module:training protect; routes/students.js:223]_
- `PUT /api/students/:id` — edit roll / name / course / sem / section / flag / photo _[module:training protect; routes/students.js:316]_
- `DELETE /api/students/:id` — Refuses when the student carries real history (evaluated marks, a remark, or top-3 finishes) — fix details with PUT, or MERGE a duplicate instead. Empty "not evaluated" mark rows (a marks sheet saves one for every student) don't count and go with the student. A superadmin can pass ?force=1 to delete the student and their history together. Their attendance ticks, class check-ins and project submissions are removed too, so batch numbers stay right. _[module:training protect noCotrainer; routes/students.js:385]_

### /api/plans
- `GET /api/plans/:batchId` — (staff only) The batch-level topic plan (older list; cycles use /api/cycleplans). _[module:training protect; routes/plans.js:9]_
- `PUT /api/plans/:batchId` — replace whole topic list (used by the plan editor) body: { topics: [{title, order, status?}] } _[module:training protect; routes/plans.js:20]_
- `PATCH /api/plans/:batchId/topic/:topicId` — quick status change _[module:training protect; routes/plans.js:50]_

### /api/logs
- `GET /api/logs` — or ?semester=ID (recent logs) (query: batch=ID) _[module:training protect; routes/logs.js:25]_
- `GET /api/logs/oversight` — the "Today" page, per active-semester batch, from its CURRENT CYCLE (cycle plan + daily logs + holidays): classToday / holidayToday, loggedToday, classes due so far vs done, past classes with no log at all, next topic. _[module:training protect; routes/logs.js:45]_
- `GET /api/logs/one` — fetch a specific day's log (for editing) (query: batch=ID&date=YYYY-MM-DD) _[module:training protect; routes/logs.js:115]_
- `POST /api/logs` — create or update the day's log (upsert per batch+date) body: { batch, date, topicsCovered:[topicId], status, notes, prepLink, attendance:[{student,present}] } _[module:training protect; routes/logs.js:127]_
- `DELETE /api/logs/:id` — (superadmin or batch trainer — not co-trainers) _[module:training protect noCotrainer; routes/logs.js:222]_

### /api/toppers
- `GET /api/toppers` — Top 3 of every cycle of one batch (from the cycles, plus older Topper records). (query: batch=ID) _[module:hallOfFame protect; routes/toppers.js:17]_

### /api/cycles
- `GET /api/cycles/halloffame` — (PUBLIC) — newest cycle with a top-3 per batch. Without ?semester it uses the active one and also returns the semester list, so the public page needs ONE request. Photos are NOT inlined: each top-3 entry carries a small cacheable photo URL (see /:id/photo/:rank below). (query: semester=ID]) _[module:training; routes/cycles.js:62]_
- `GET /api/cycles/:id/photo/:rank` — (PUBLIC) — one top-3 photo as an image. The URL carries ?v=<last change>, so browsers may keep it for a year. _[module:training; routes/cycles.js:103]_
- `GET /api/cycles` — or ?semester=ID (query: batch=ID) _[module:training protect; routes/cycles.js:119]_
- `GET /api/cycles/:id` — includes live data if open, snapshot if closed _[module:training protect; routes/cycles.js:137]_
- `POST /api/cycles/planner/preview` — (admin) — { groups, holidays } → what would be created; saves nothing _[module:training protect superadminOnly; routes/cycles.js:154]_
- `POST /api/cycles/planner` — (admin) — create the cycles (+ holidays + dated class rows) _[module:training protect superadminOnly; routes/cycles.js:162]_
- `PATCH /api/cycles/:id` — (admin) — edit dates/number/name (not while closed) _[module:training protect superadminOnly; routes/cycles.js:171]_
- `POST /api/cycles/:id/open` — (admin) — open the report window for trainers _[module:training protect superadminOnly; routes/cycles.js:195]_
- `POST /api/cycles/:id/close` — (admin) — snapshot live numbers into the report and freeze _[module:training protect superadminOnly; routes/cycles.js:207]_
- `PUT /api/cycles/:id/report` — trainer (of the batch) or admin saves the report _[module:training protect; routes/cycles.js:229]_
- `DELETE /api/cycles/:id` — (admin) — also removes the cycle's marks and class plan, which used to be left behind pointing at a cycle that no longer existed. _[module:training protect superadminOnly; routes/cycles.js:316]_

### /api/public
- `GET /api/public/stats` — Numbers for the public home page (active semester of this college) — counts only, no personal data. _[module:hallOfFame; routes/public.js:58]_

### /api/marks
- `GET /api/marks/:cycleId` — the marks sheet: every roster student + their mark row _[module:training protect; routes/cyclemarks.js:39]_
- `PUT /api/marks/:cycleId` — save the whole sheet body: { rows: [{student, status, assessment, project, category?, categoryOverridden?, remark}] } _[module:training protect; routes/cyclemarks.js:81]_
- `GET /api/marks/:cycleId/top3-suggestion` — top 3 by total marks (evaluated only) _[module:training protect; routes/cyclemarks.js:166]_
- `GET /api/marks/student/:studentId/history` — category trail across cycles (skips not-evaluated) _[module:training protect; routes/cyclemarks.js:178]_
- `PATCH /api/marks/:cycleId/assessment-held` — body: { held: true|false } Was the MCQ assessment held this cycle? (It is optional.) Changing it re-computes every automatic category in the cycle; manual overrides stay. _[module:training protect; routes/cyclemarks.js:198]_

### /api/cycleplans
- `GET /api/cycleplans/board` — every batch's class plan for one cycle period, day by day (query: period=YYYY-MM-DD) _[module:training protect; routes/cycleplans.js:36]_
- `PATCH /api/cycleplans/board/open` — (admin) — { open: true|false, period } or { open, cycleId } Opens / locks plan editing for trainers. _[module:training protect superadminOnly; routes/cycleplans.js:115]_
- `GET /api/cycleplans/:cycleId` — the class-wise plan + the batch's trainers (for the picker) _[module:training protect; routes/cycleplans.js:132]_
- `PUT /api/cycleplans/:cycleId` — save the whole class list. body: { classes: [{number,title,notes,trainer,date,time}], version? } (version = the plan version you loaded) _[module:training protect; routes/cycleplans.js:158]_
- `POST /api/cycleplans/:cycleId/class` — One class at a time (Class plans board). Each sends the row's updatedAt it loaded; if someone changed that row since → 409 with the current row. POST /api/cycleplans/:cycleId/class { number, title, notes, date, time, trainer } — add PATCH /api/cycleplans/:cycleId/class/:number { …fields, baseUpdatedAt } — edit (number may change) DELETE /api/cycleplans/:cycleId/class/:number?baseUpdatedAt=… — remove _[module:training protect; routes/cycleplans.js:170]_
- `PATCH /api/cycleplans/:cycleId/class/:number` — Edit one class row of a cycle plan (same lock and conflict rules as saving the whole plan). _[module:training protect; routes/cycleplans.js:177]_
- `DELETE /api/cycleplans/:cycleId/class/:number` — Remove one class row from a cycle plan. _[module:training protect; routes/cycleplans.js:185]_
- `GET /api/cycleplans/for-date/lookup` — Returns the planned class (if any) for that batch/date, by scanning the cycle whose date range contains the date and matching the class entry's date. (query: batch=ID&date=YYYY-MM-DD) _[module:training protect; routes/cycleplans.js:195]_

### /api/search
- `GET /api/search` — searches students, batches, cycles. Trainers are scoped to their own batches; superadmin sees everything. (query: q=term) _[module:training protect; routes/search.js:10]_

### /api/performance
- `GET /api/performance` — (or ?number=4) Trainer accountability dashboard for one cycle period or round. (query: period=2026-10-17) _[module:training protect; routes/performance.js:128]_
- `PATCH /api/performance/cycle/:id` — (admin) { projectDate, deadline (IST 'YYYY-MM-DDTHH:mm' | null), excusedNote, tracked, lead: userId|null, owners: { report|marks|top3|plan: userId|null }, stamps: {...} } _[module:training protect superadminOnly; routes/performance.js:148]_
- `POST /api/performance/cycle/:id/wait` — the task's owner (or admin) says "waiting on <trainer>" { item: 'report'|'marks'|'top3', waitingOn: userId, note } _[module:training protect; routes/performance.js:197]_
- `PATCH /api/performance/cycle/:id/wait/:waitId` — (admin) — { status: 'approved' | 'rejected' } _[module:training protect superadminOnly; routes/performance.js:225]_
- `PATCH /api/performance/period/:date` — (admin) Change tracking, deadline or excuse for every cycle of one period. _[module:training protect superadminOnly; routes/performance.js:259]_
- `PATCH /api/performance/round/:number` — (admin) The same, for every cycle with this number. _[module:training protect superadminOnly; routes/performance.js:268]_

### /api/tokens
- `GET /api/tokens` — my active tokens, my signed-in AI apps, and the MCP URL to paste into AI apps. canSignIn: only superadmin may connect Claude web/phone or ChatGPT by signing in. _[module:ai protect; routes/tokens.js:34]_
- `DELETE /api/tokens/connections/:id` — sign one of MY connected AI apps out (it stops working at once) _[module:ai protect; routes/tokens.js:43]_
- `POST /api/tokens` — body: { name, expiresInDays } Returns the plain token ONCE. It can never be shown again. _[module:ai protect; routes/tokens.js:53]_
- `DELETE /api/tokens/:id` — revoke one of MY tokens (it stops working immediately) _[module:ai protect; routes/tokens.js:76]_
- `GET /api/tokens/activity` — recent AI tool calls. Trainers see their own; superadmin sees everyone's. _[module:ai protect; routes/tokens.js:88]_

### /api/placement
- `GET /api/placement/setup` — fields rules can use, programmes + branches, passing years, companies _[module:placement; routes/placement.js:40]_
- `POST /api/placement/setup/standard-fields` — 10th %, 12th %, CGPA, backlogs, marksheets (once) _[module:placement; routes/placement.js:54]_
- `GET /api/placement/companies` — Companies with how many drives each has. _[module:placement; routes/placement.js:69]_
- `POST /api/placement/companies` — Add a company. _[module:placement; routes/placement.js:78]_
- `PATCH /api/placement/companies/:id` — Edit a company. _[module:placement; routes/placement.js:88]_
- `GET /api/placement/drives` — Drives with applicant counts. (query: status=) _[module:placement; routes/placement.js:183]_
- `POST /api/placement/drives/check` — { audience, rules, verifiedOnly } — counts before saving _[module:placement; routes/placement.js:194]_
- `POST /api/placement/drives` — a new draft _[module:placement; routes/placement.js:203]_
- `GET /api/placement/drives/:id` — the drive, its counts, share text _[module:placement; routes/placement.js:217]_
- `PATCH /api/placement/drives/:id` — Edit a drive (audience, rules, questions, dates). _[module:placement; routes/placement.js:230]_
- `POST /api/placement/drives/:id/status` — { status: published | closed | draft } _[module:placement; routes/placement.js:243]_
- `POST /api/placement/drives/:id/jd` — { data: dataUrl, name } — the JD file (PDF / image) _[module:placement; routes/placement.js:262]_
- `GET /api/placement/drives/:id/applicants` — Applicants of a drive with their eligibility. (query: status=applied|withdrawn|all) _[module:placement; routes/placement.js:296]_
- `GET /api/placement/drives/:id/export.csv` — the list for the company (opens in Excel) _[module:placement; routes/placement.js:311]_
- `GET /api/placement/drives/:id/resumes.zip` — every applicant's resume, named like the list _[module:placement; routes/placement.js:335]_
- `GET /api/placement/documents/:id` — a student's resume / marksheet, a JD _[module:placement; routes/placement.js:356]_
- `POST /api/placement/verify` — { personId, keys: ['cgpa', …], verified: true|false } _[module:placement; routes/placement.js:370]_
- `POST /api/placement/import` — { rows: [{ roll, cgpa: 7.2, tenth_percent: 81, … }], apply: false|true } Marks from the college's own records: saved as VERIFIED. Preview first (apply=false). _[module:placement; routes/placement.js:393]_

### /api/student
- `GET /api/student/placement/drives` — open drives they can see, and every drive they applied to _[module:placement; routes/studentPlacement.js:39]_
- `GET /api/student/placement/drives/:slug` — (?src=share counts an open of the shared link) One drive as the signed-in student sees it (eligible or not, their application). _[module:placement; routes/studentPlacement.js:59]_
- `POST /api/student/placement/drives/:slug/apply` — { answers: {}, resumeId, declaration: true } _[module:placement; routes/studentPlacement.js:107]_
- `POST /api/student/placement/drives/:slug/withdraw` — before the last date _[module:placement; routes/studentPlacement.js:139]_
- `POST /api/student/placement/documents` — { kind: 'resume' | 'marksheet', name, data: dataUrl } _[module:placement; routes/studentPlacement.js:153]_
- `GET /api/student/placement/documents/:id` — their own file _[module:placement; routes/studentPlacement.js:163]_
- `POST /api/student/activate` — { roll, code, password } First sign-in. `code` = the student's personal setup code (college setting "personal", the default) or the batch code shown in class (setting "batch"). One answer for every wrong roll/code, so it can't be used to find out rolls. _[module:studentApp; routes/student.js:93]_
- `POST /api/student/login` — { roll, password } _[module:studentApp; routes/student.js:129]_
- `GET /api/student/me` — the whole student home page in one call (the training part — today, cycle, marks, project — for the current place, plus the frame) _[module:studentApp; routes/student.js:182]_
- `GET /api/student/profile` — what they have filled in, the college's fields for students, completion _[module:studentApp; routes/student.js:190]_
- `PUT /api/student/profile` — { phone, email, github, linkedin, portfolio, custom: {key: value}, consent: true (first time) } _[module:studentApp; routes/student.js:199]_
- `PUT /api/student/password` — { current, password } _[module:studentApp; routes/student.js:216]_
- `PUT /api/student/github` — { github } — same as the GitHub field of the profile _[module:studentApp; routes/student.js:230]_
- `PUT /api/student/photo` — { photo: "data:image/jpeg;base64,…" | null } The student's photo on every batch place — also on the Hall of Fame when they are Top 3. _[module:studentApp; routes/student.js:242]_
- `POST /api/student/submission` — Student submits their project (links, note, code files, screenshot) while submission is open; after the project day it is marked late. _[module:studentApp; routes/student.js:262]_
- `POST /api/student/pulse` — { covered: yes|partly|no, understanding: 1-5 } — today's class only _[module:studentApp; routes/student.js:293]_
- `POST /api/student/feedback` — { windowId, trainerId, ratings: {clarity,…}, comment } _[module:studentApp; routes/student.js:310]_

### /api/placement-public
- `GET /api/placement-public/:slug` — Public card of a published drive for the share link (only what the drive allows). _[public; routes/studentPlacement.js:177]_

### /api/student-admin
- `GET /api/student-admin/batch/:id` — how students set up (mode), the batch code, each not-yet-set-up student's personal code (trainers/admin only), who has set up _[module:studentApp protect; routes/studentAdmin.js:40]_
- `POST /api/student-admin/batch/:id/join-code` — make a new code (old one stops working) _[module:studentApp protect; routes/studentAdmin.js:61]_
- `POST /api/student-admin/student/:id/reset-password` — student sets up again with the join code _[module:studentApp protect; routes/studentAdmin.js:72]_
- `POST /api/student-admin/student/:id/new-code` — a new personal setup code (the old one stops working) _[module:studentApp protect; routes/studentAdmin.js:94]_
- `GET /api/student-admin/cycle/:id/submissions` — Project submissions of one cycle and its submission window (open/closed, project day). _[module:studentApp protect; routes/studentAdmin.js:122]_
- `GET /api/student-admin/submission/:id/screenshot` — → { dataUrl } _[module:studentApp protect; routes/studentAdmin.js:136]_
- `GET /api/student-admin/submission/:id/code` — → { files: [{ name, language, code }] } _[module:studentApp protect; routes/studentAdmin.js:148]_
- `POST /api/student-admin/cycle/:id/submission` — { open: true, minutes? } | { open: false } The trainer's switch. Opening without minutes keeps it open until midnight (India time). _[module:studentApp protect; routes/studentAdmin.js:159]_
- `GET /api/student-admin/pulse` — batch totals per class day (query: batch=ID&from=YYYY-MM-DD&to=YYYY-MM-DD) _[module:studentApp protect; routes/studentAdmin.js:181]_

### /api/feedback
- `GET /api/feedback/windows` — Feedback windows of the active semester (trainers: their batches). _[module:studentApp protect; routes/feedback.js:24]_
- `POST /api/feedback/windows` — (admin) { title, batchIds: [], hours } _[module:studentApp protect superadminOnly; routes/feedback.js:46]_
- `PATCH /api/feedback/windows/:id` — (admin) { close: true } or { hours } (extend from now) _[module:studentApp protect superadminOnly; routes/feedback.js:60]_
- `GET /api/feedback/windows/:id/results` — Ratings and comments of one feedback window, per trainer. _[module:studentApp protect; routes/feedback.js:73]_

### /api/settings
- `GET /api/settings/timetables` — (admin) Each batch's weekly class days (saved or guessed). _[module:training protect superadminOnly; routes/settings.js:28]_
- `PUT /api/settings/timetables/:id` — { days: [1,2,3] } _[module:training protect superadminOnly; routes/settings.js:39]_
- `GET /api/settings/holidays` — Holidays of the active semester and what each one moved. _[module:training protect; routes/settings.js:50]_
- `POST /api/settings/holidays/preview` — nothing is saved _[module:training protect superadminOnly; routes/settings.js:61]_
- `POST /api/settings/holidays` — mark the holiday (and move classes if mode = shift) _[module:training protect superadminOnly; routes/settings.js:69]_
- `DELETE /api/settings/holidays/:id` — remove it and move classes back _[module:training protect superadminOnly; routes/settings.js:78]_
- `GET /api/settings/student-score` — Top-student weights and cut-offs. _[module:training protect; routes/settings.js:92]_
- `PUT /api/settings/student-score` — { marks, attendance, projects, good, excellent } _[module:training protect superadminOnly; routes/settings.js:98]_
- `GET /api/settings/student-signup` — GET/PUT /api/settings/student-signup { mode: 'personal' | 'batch' } _[module:training protect; routes/settings.js:115]_
- `PUT /api/settings/student-signup` — (admin) How students get their sign-in code: personal code or batch join code. _[module:training protect superadminOnly; routes/settings.js:120]_
- `GET /api/settings/student-creation` — GET/PUT /api/settings/student-creation { mode: 'trainers' | 'admin' } _[module:training protect; routes/settings.js:131]_
- `PUT /api/settings/student-creation` — (admin) Who may add students: trainers, or admin only. _[module:training protect superadminOnly; routes/settings.js:136]_

### /api/meeting
- `GET /api/meeting/day` — Daily review: every class of a date with its log, attendance and student check-ins. _[module:training protect; routes/meeting.js:103]_
- `GET /api/meeting/review` — End-of-cycle review per trainer for one cycle period. _[module:training protect; routes/meeting.js:185]_
- `GET /api/meeting/notes` — Meeting notes of the active semester (open and done). _[module:training protect; routes/meeting.js:192]_
- `POST /api/meeting/notes` — body: { scope, date | period, batchId?, trainerId?, text } Admin: any note. Trainer: notes on their own batches (or about themselves). _[module:training protect; routes/meeting.js:211]_
- `PATCH /api/meeting/notes/:id` — body: { text?, status? 'open'|'done' } — text: author/admin; status: also the trainer/batch trainers concerned _[module:training protect; routes/meeting.js:237]_
- `DELETE /api/meeting/notes/:id` — Delete a meeting note (its author or admin). _[module:training protect; routes/meeting.js:257]_
- `GET /api/meeting/health` — Class health (services/classHealth.js) Everyone on staff sees every batch (same as the Class plans board); the page opens on "my batches". (query: from=&to=&batches=id,id&trainer=id) _[module:training protect; routes/meeting.js:269]_

### /.well-known/oauth-protected-resource
- `GET /.well-known/oauth-protected-resource` — OAuth discovery: what /mcp is and which server signs people in. _[public; routes/oauth.js:64]_
- `GET /.well-known/oauth-protected-resource/mcp` — Same, at the address MCP apps ask for. _[public; routes/oauth.js:66]_

### /.well-known/oauth-authorization-server
- `GET /.well-known/oauth-authorization-server` — OAuth discovery: this server's sign-in, token and registration addresses. _[public; routes/oauth.js:84]_
- `GET /.well-known/oauth-authorization-server/mcp` — Same, at the address MCP apps ask for. _[public; routes/oauth.js:86]_

### /.well-known/openid-configuration
- `GET /.well-known/openid-configuration` — Same, for apps that look here. _[public; routes/oauth.js:88]_

### /oauth/register
- `POST /oauth/register` — An AI app registers itself (its return address must be on MCP_REDIRECT_HOSTS). _[public; routes/oauth.js:96]_

### /oauth/authorize
- `GET /oauth/authorize` — The sign-in + allow page an AI app sends the person to (superadmin only). _[public; routes/oauth.js:176]_
- `POST /oauth/authorize` — Email + password (and college if several) → one-time code back to the AI app. _[public; routes/oauth.js:192]_

### /oauth/token
- `POST /oauth/token` — AI app swaps the code (+PKCE) for an access + refresh token, or refreshes. _[public; routes/oauth.js:283]_

### /oauth/revoke
- `POST /oauth/revoke` — The app signs out: the whole connection ends (refresh or access token accepted). _[public; routes/oauth.js:312]_

## Data models (skill_lab_backend/models)

### models/ApiToken.js
A personal access token that lets an AI app (Claude, ChatGPT, Cursor…) act AS one Skill Lab user through the /mcp endpoint. We never store the token itself — only its SHA-256 hash, exactly like a password. The plain token is shown to the user once, at creation. If it leaks, the user revokes it; their real password stays safe.
- ApiToken: user, name, hash, prefix, expiresAt, lastUsedAt, revokedAt, org

### models/Application.js
A student's application to a drive. `snapshot` keeps exactly what the student had in their profile when they applied (name, programme, marks …) so later edits never change what was sent to the company. `unverified` lists the values the college had not checked yet at that moment.
- Application: drive, person, status, answers, resume, snapshot, unverified, declaredAt, appliedAt, withdrawnAt, org

### models/Batch.js
Free-text description of who is in it, for reference
- Batch: name, semester, composition, track, trainers, isActive, rosterLocked, rosterLockedAt, joinCode, createdBy, org

### models/ClassPulse.js
A student's quick answer after a class: was today's planned topic covered, and how well did they understand it. Shown to staff only as batch totals.
- ClassPulse: batch, student, date, planClass, covered, understanding, org

### models/Cohort.js
A cohort: everyone admitted to one programme (+ branch) in one year — "BCA 2025–28", "B.Tech CSE 2024–28". Sections (A, B …) belong to it. A student's cohort never changes (a year-back student moves cohort explicitly), so it is the stable way to say "this year's 3rd years" in any module: the current semester is worked out from the term.
- Cohort: programme, branch, admissionYear, name, sections, isActive, createdBy, org

### models/Company.js
A company that hires from the college (placement module). One record per company per college; its drives point here.
- Company: name, website, industry, about, contacts, createdBy, org

### models/Cycle.js
The trainer-filled report for a cycle. Numbers are live while the cycle is open and frozen (snapshotted) when it is closed.
- Cycle: batch, semester, number, name, startDate, endDate, status, assessmentHeld, report, track, submitFrom, submitUntil, submitBy, planOpen, planOpenBy, planOpenAt, createdBy, closedAt, org

### models/CycleMark.js
One record per student per cycle.
- CycleMark: cycle, batch, semester, student, status, assessment, project, category, categoryOverridden, remark, updatedBy, org

### models/CyclePlan.js
One planned class within a cycle.
- CyclePlan: cycle, batch, semester, classes, updatedBy, changes, org

### models/DailyLog.js
Topics touched today (references into the Plan's topics) + how it went
- DailyLog: batch, semester, date, loggedBy, firstLoggedBy, topicsCovered, status, planClass, github, completeAt, notes, prepLink, attendance, attendanceTaken, contributors, org

### models/Document.js
A file a student (or staff) uploaded: resume, marksheet, a JD PDF … Stored in file storage (key) when it is set up, else inside this record (data, never sent in lists). services/documents.js reads and checks them.
- Document: owner, kind, name, contentType, size, data, key, uploadedBy, org

### models/Drive.js
A placement drive: one company hiring for one role (placement module). audience — who SEES it: programmes / branches / passing years (empty = all) rules — who may APPLY: conditions on profile fields, e.g. { field: 'cgpa', op: 'gte', value: 6.5 } (services/eligibility.js) verifiedOnly — only values the college has verified count questions — asked only for this drive ("Willing to relocate?") slug — the share link: /d/<slug>
- Drive: company, title, description, jd, location, mode, bond, schedule, applyBy, rules, verifiedOnly, resumeRequired, questions, status, slug, publicPreview, opens, publishedAt, createdBy, updatedBy, org

### models/Feedback.js
The admin opens a feedback window for some batches; students rate each of their trainers once per window. Trainers only ever see averages (5+ answers).
- FeedbackWindow: semester, title, batches, openFrom, openUntil, createdBy, org
- Feedback: window, batch, trainer, student, comment, org

### models/Holiday.js
A holiday / no-class period (one day or a range), for all batches or chosen ones. When marked with mode 'shift', the planned classes from that day on were moved to each batch's next class days; `moves` and `cycleChanges` record exactly what changed so the holiday can be removed (undone) later.
- Holiday: semester, from, to, title, batches, mode, makeupDate, moves, merges, cycleChanges, createdBy, org

### models/McpAuditLog.js
One row per tool call an AI app made through /mcp. Answers "what did the AI do, as whom, and when?" Rows delete themselves after 180 days (TTL index below).
- McpAuditLog: user, token, tokenName, tool, kind, args, ok, error, durationMs, org

### models/MeetingNote.js
Notes taken in meetings. scope 'day' — daily review after classes (date = that day). Open notes keep showing on later days until someone marks them done. scope 'cycle' — cycle review (period = the cycle period's deadline date, as on the Performance page), usually about one trainer. Visible to the admin, the note's author, the trainer it is about, and the trainers of its batch. Never anonymous, never hidden from the person concerned.
- MeetingNote: semester, scope, date, period, batch, trainer, text, status, createdBy, doneBy, doneAt, org

### models/OAuthClient.js
An AI app that registered itself to "Sign in with Skill Lab" (OAuth). Claude (web, phone, desktop), ChatGPT and similar register on their own the first time someone adds the connector (dynamic client registration). Platform-wide, not per college: the same Claude app can be used by any college. Which college and which person it acts for is decided when a person signs in (models/OAuthGrant.js).
- OAuthClient: clientId, name, redirectUris, authMethod, secretHash

### models/OAuthGrant.js
One "Sign in with Skill Lab" connection: a person allowed one AI app (models/OAuthClient.js) to act as them in one college. Life of a grant (routes/oauth.js): 1. they sign in on the consent page → a one-time code (5 minutes) 2. the AI app swaps the code → an access token (1 hour) + a refresh token (60 days) 3. the AI app refreshes → a new pair; the old refresh token stops working Revoking the grant (Connect AI page, or the app's revoke call) ends it at once. Only hashes of the code and refresh token are kept, never the values.
- OAuthGrant: clientId, clientName, user, redirectUri, codeHash, codeChallenge, codeExpiresAt, refreshHash, refreshExpiresAt, lastUsedAt, revokedAt, org

### models/Organization.js
A college (customer) on the platform. Everything a college owns carries its `org` id (services/tenant.js keeps every query inside one college). hosts — the web addresses that open this college (e.g. skilllab.sheat.ac.in) modules — what the college has bought; a switched-off module disappears from its menus and its API answers 403 status — 'suspended' blocks the college (subscription ended), data kept
- Organization: name, shortName, programName, slug, hosts, status, createdBy

### models/Person.js
THE student — one record per real student per college, shared by every module (training, placement, aptitude prep, workshops, academics …). A training "Student" record is this person's place in ONE batch (Student.person → here). One person can hold several places (two tracks, a new batch next semester) and keeps one history across all four years. Moving over in steps (see services/people.js): now — adding/editing goes through here (services/people.js), and the student sign-in lives here: one login for every module. later — staff screens read identity from here.
- Person: name, roll, rollTemporary, ids, status, custom, verified, demo, source, createdBy, updatedBy, org

### models/Plan.js
Filled when a daily log marks progress on this topic
- Plan: batch, semester, title, topics, updatedBy, org

### models/ProfileField.js
An extra field a college adds to its student profiles (no code change): "10th %", "Passport ready", "Preferred city" … Values live in Person.custom[key]. Modules (placement criteria, notices) read them the same way as built-in fields. editableBy — who may fill it: staff only, or the student too needsVerification — a student-filled value counts only once staff check it
- ProfileField: key, label, type, options, group, help, required, min, max, editableBy, needsVerification, order, isActive, createdBy, org

### models/Programme.js
A programme the college runs (B.Tech, BCA, MCA …) — part of the core academic structure every module shares (training, placement, prep, workshops, academics). Branches live inside it (B.Tech → CSE, AIML …). `aliases` are the other spellings imports and ERPs use ("BTECH", "B Tech") so every spelling lands on ONE programme.
- Programme: name, code, level, durationYears, termsPerYear, department, branches, aliases, isActive, createdBy, org

### models/ProjectSubmission.js
A student's project submission for one cycle (replaces the Google Form).
- ProjectSubmission: cycle, batch, student, githubUrl, liveUrl, note, files, submittedAt, late, org

### models/Semester.js
- Semester: name, startDate, endDate, status, notes, createdBy, org

### models/Student.js
A temporary ID made by the platform (TMP-XXXXX) for a student who has no roll number yet (lateral entry, late admission). They sign in with it; when the real roll is entered it replaces it and the sign-in keeps working.
- Student: name, roll, rollTemporary, course, sem, section, year, batch, semester, person, demo, flagged, github, addedBy, updatedBy, org

### models/Topper.js
One rank per batch per cycle
- Topper: student, batch, semester, rank, cycle, project, addedBy, org

### models/User.js
placement: the placement officer — sees only the placement module
- User: name, email, password, role, memberships, platformOwner, isActive, tokenVersion

## Services — shared rules (skill_lab_backend/services)

- `services/attendanceStats.js` — Per-student attendance counters (stats.presentCount / stats.totalSessions) for one batch, recomputed from its daily logs. Called whenever logs change (routes/logs.js) or students are merged (services/studentMerge.js).
- `services/calendar.js` — Batch timetables + holidays. Timetable: Batch.schedule.days (weekdays 0 Sun … 6 Sat). If not set, a guess is made from the dates in the batch's class plans and logs. Holiday: a day or range for all batches or chosen ones. mode 'shift' — every planned class from the first holiday day onward is moved to the batch's next class day (order kept, gaps kept). If classes go past the cycle end, the end date moves too; the project day moves with the project class; an explicitly set deadline moves to the Saturday after the new project day. Refused if that would run into the batch's next cycle. Classes already held (a log exists) never move. mode 'mark' — nothing moves; classes on those days are flagged for re-planning. mode 'keep' — like 'shift', but the project day (and the cycle end) stay put: classes move forward up to the day before the project day, and a class that no longer fits is MERGED into the last class before it (titles joined "A + B", notes kept). Refused if no class day is left. mode 'makeup' — one day off whose classes happen on another date instead (e.g. Monday's classes held on Saturday): only that day's classes move, to makeupDate (any weekday, inside the same cycle). Nothing else moves. Either way holiday days are not counted for logs/scores, students get no "did we cover it?" question, and the board shows the holiday. Removing a holiday undoes its moves (only where nobody changed them since).
- `services/classHealth.js` — Class health — every planned class of every batch in a date range, with what happened: the trainer's log (on time? complete?), attendance and what students said (covered %, understanding), plus flags. Summed per batch and over everything shown. Used by Meetings → Class health and the AI tool get_class_health. A day, a week, a whole cycle — any range up to 120 days. Admin and management see every batch; a trainer sees only their own. Per class `state`: holiday · upcoming · open (today, not logged yet) · missing (past, no log) no-class (admin) · done · partial · not-covered `flags` (what a coordinator should look at): late log · incomplete log · students disagree · low attendance (< 50%) more answers than present (students not marked present answered)
- `services/cyclePlanner.js` — The cycle planner — the ONE way cycles are created (calendar page and the plan_cycles AI tool both call this). Input: groups [{ name, batchIds[], start, end, projectDay?, projectDays?{batchId: ymd} }] holidays [{ from, to, title, batchIds[] (empty = all batches) }] For every batch it works out: the next cycle number, the class days (confirmed weekly timetable minus holidays — saved ones AND the new ones), the project day (given, or the last class day), and dated EMPTY plan rows numbered on from the batch's last class number. Trainers then only type topics. Problems that would break things later are errors (block create); things worth a look are warnings. create(): marks the new holidays ("mark" mode — nothing in existing plans moves; classes on them are flagged), creates the cycles (tracked from now, project day set) and their dated rows through the plan store.
- `services/documents.js` — Files people upload: resumes, marksheets, JD PDFs (models/Document.js). Only real PDF / JPG / PNG files (checked by their first bytes, not the name), at most 2 MB. Stored like photos (services/fileStore.js).
- `services/eligibility.js` — Placement eligibility: who SEES a drive (audience) and who may APPLY (rules over profile fields). One answer for the student's card, the officer's preview counts and the apply check. check(drive, person, ctx) → { state: 'hidden' not in the audience (programme / branch / passing year, or not studying) | 'incomplete' a value the rules need is missing → "complete your profile" | 'notEligible' a rule fails → reasons ("CGPA 6.1 — needs 6.5 or more") | 'needsVerification' eligible, but the drive takes verified values only and some are not | 'eligible', reasons[], missing[] (labels), unverified[] (field keys the rules used that are not verified) } ctx = await context() — programmes, cohorts and profile fields, loaded once.
- `services/exporter.js` — Downloads without extra packages: csv(rows) — a CSV that Excel opens correctly (UTF-8 mark, quoted cells, no formula injection: a cell starting with = + - @ is made text) zip(files) — a .zip of files as they are (PDFs/images are already compressed)
- `services/fileStore.js` — Where images live: Cloudflare R2 (or any S3-compatible storage) when it is set up, otherwise inside the database record as before. Records keep { data, contentType, key }: `key` = the file's name in storage, `data` = base64 kept in the record. Everything reads through has() / read() / publicUrl(), so both kinds work side by side (old images stay readable). Set up (Render → Environment): FILES_ENDPOINT https://<account id>.r2.cloudflarestorage.com FILES_BUCKET e.g. pramakra-files FILES_KEY_ID / FILES_SECRET an R2 API token (Object Read & Write) FILES_PUBLIC_URL the bucket's public address (r2.dev or your domain), used for photos shown on the public Hall of Fame Screenshots are never linked publicly: the server fetches and sends them.
- `services/logRule.js` — The daily-log rule (applies to class days from RULE_FROM onward). A class log is COMPLETE when it says: 1. which planned class it was (planClass — a class number of the cycle plan) 2. how it went (status: done / partial / not-covered) 3. whether students pushed to GitHub (github: all / most / few / none / na) 4. what was actually taught (notes) — required when it was not "done as planned" Scoring (services/performance.js): complete on the class day = full credit, complete later = half, saved on the day but incomplete = half, saved later and still incomplete = quarter. A day the admin marks "no class" (holiday, exam, cancelled) is not counted at all.
- `services/oauthTokens.js` — Small helpers shared by "Sign in with Skill Lab" (routes/oauth.js) and the /mcp door (middleware/mcpAuth.js). Access tokens are short JWTs signed with a key DERIVED from JWT_SECRET (never the website's own key), so an AI access token can never be used as a website login, and a website login can never be used at /mcp.
- `services/orgMigration.js` — One-time move to colleges (safe to run on every start: it only fills gaps). 1. No college yet → create the first one from the environment (BOOTSTRAP_ORG_NAME / _SHORT / _SLUG / _HOSTS; defaults are SHEAT's). 2. Exactly one college → every record without a college joins it. 3. Staff without memberships get one there, with their old role. 4. PLATFORM_OWNER_EMAIL (or, if unset, the first superadmin) becomes the platform owner when there is none.
- `services/people.js` — People: one Person per real student per college (models/Person.js), made from today's training records (models/Student.js — one per batch). link() — PLAN (nothing saved) or APPLY: • training records with the same roll + matching name → ONE person (a student in two tracks, or in last semester's batch too) • same roll, names that do NOT match → "doubtful": left unlinked until someone decides (fix the roll, or say they are the same → merge) • a temporary/near-identical roll with the same name → "possible same" warning (made separately, check them) • programmes (from the course text) and cohorts (programme + admission year, worked out from the semester) are created as needed Safe to run again: already-linked records keep their person, and the person's copied name / roll / place are refreshed from the latest record.
- `services/performance.js` — Trainer accountability: deadlines, who-did-what stamps, and the score. Each cycle carries cycle.track: tracked — only tracked cycles are scored (Cycle 1–3 were not) projectDate — the batch's project / evaluation day deadline — when report + marks + Top 3 are due (default: the Saturday after the project day, 7 PM IST) excusedNote — admin note; lateness in this cycle is not penalised report / marks / top3 / plan — FIRST completion: { at, by, admin } admin=true → done by someone who is not a trainer of the batch lateEdits — changes made after the deadline (kept for transparency) Score (out of 100, only over the parts that are already due): daily log same day 35 · report+marks+Top3 on time 30 (10 each) cycle plan before start 15 · attendance taken 10 · student outcomes 10 Anything done by an admin gives the trainer 0 for that part — except the cycle plan: a plan the admin made is not counted at all (planning can be done by either side). Who is scored for what (batches with several trainers): lead — one trainer per cycle (default: the batch's first trainer) owners.report/marks/top3/plan — who must do each task (default: the lead) daily logs — each class day belongs to the trainer planned for it in the cycle plan; if none is planned, to the trainer who logged it; a day nobody (or only an admin) logged with no planned trainer counts for every trainer of the batch outcomes — shared by all trainers of the batch waits — an owner can say "waiting on <trainer>"; once the admin approves it, lateness after that moment moves to that trainer
- `services/planStore.js` — The ONLY place that writes a cycle plan. Every path goes through here — website (whole-list save, one-row edits), AI tools, holiday moves and the cycle planner — so the rules below hold everywhere: • Access: superadmin, or a trainer of the batch. • Lock: a trainer may edit while the plan is still INCOMPLETE (some class has no topic yet — e.g. the dated empty rows the cycle planner creates) or while the admin has opened editing. A complete plan is locked. • Conflicts: optimistic concurrency. A whole-list save may send the plan `version` it started from; a one-row edit may send that row's `updatedAt`. If someone saved in between → 409 with the current data, never a silent overwrite. • History: every change is described in plan.changes (who, when, what). • Credit: the plan counts as done (track.plan stamp) the first time it becomes COMPLETE — every class has a topic — credited to whoever's save completed it (admin → "made by admin", not counted; see performance.js).
- `services/profile.js` — The student's own profile: what they may fill in, the checks, and how complete it is. Same answer for the student app and for staff. Built-in: photo, mobile, personal email, GitHub, LinkedIn, portfolio. Plus the college's extra fields that students may fill (ProfileField.editableBy = 'student'); the required ones count towards "complete". Mobile / email stay "not verified" until a one-time code confirms them (not built yet).
- `services/projectCode.js` — Code a student pastes with their project submission: up to MAX_FILES files, each with a name and a language (used for colouring on screen).
- `services/reqTiming.js` — Per-request timing, sent back in the standard `Server-Timing` header: Server-Timing: db;dur=412;desc="3 queries", app;dur=530 Browser dev tools show it under Network → Timing, and it is how slow pages were measured on the live site. Needs mongoose.connect(..., { monitorCommands: true }).
- `services/sitemap.js` — The sitemap — where everything is and what it is for, built from the code itself so it never goes stale: • API routes — read from app.js (where each router is mounted) and the route files (method, path, guards, the comment above it) • models — every mongoose model with its fields and header comment • services — the header comment of each services/*.js file • AI tools — every MCP tool (name, title, who sees it) • pages — the website's pages (services/sitemapPages.js, by hand) Used by the get_sitemap AI tool and by `npm run sitemap` (→ SITEMAP.md).
- `services/sitemapPages.js` — The website's pages (repo skilllab-vercel, src/App.jsx), for the sitemap (services/sitemap.js → get_sitemap AI tool, SITEMAP.md). The frontend is a separate repo, so this list is kept by hand: when you add or change a page there, update its row here (route, file, who, purpose, the API calls it makes). tests/sitemap.js checks that every API listed here really exists on the backend. who: public · student · staff (any signed-in staff) · admin (superadmin) · placement (admin, placement officer, management) · owner (platform owner)
- `services/studentAccess.js` — The student sign-in — ONE per real student (Person.login), for every module the college has (training today; placement, prep, events later). Before, the sign-in lived on each training record (Student.login, one per batch). moveLogins() copies those onto the person once (and again for any stragglers); sign-ins made before the move ({ sid }) keep working until they expire, and every sign-out / reset ends them too (bump()). Setup codes stay on the training record: the trainer of a batch hands them out (personal codes) or shows the batch code — see routes/student.js.
- `services/studentCodes.js` — Personal one-time setup codes for students (6 characters, no look-alikes).
- `services/studentMerge.js` — Merge two records of the SAME student in one batch (a double import, a typo in the name): everything the duplicate carries moves to the record you keep — marks, attendance, class check-ins, project submissions, feedback votes, Top-3 places, sign-in and photo — then the duplicate is removed. Where both have something for the same thing, the more complete one wins (an evaluated mark over a not-evaluated one; "present" over "absent"; the later project submission).
- `services/studentPhoto.js` — One profile photo per student — set by the student on their dashboard (or by a trainer on the batch page). It is the photo shown on the public Hall of Fame whenever the student is in a cycle's Top 3: • new Top 3 → takes the student's photo (services/topThree.js) • student changes / removes the photo → every Top 3 they are in (any cycle, open or closed) gets the new one, or none. The Hall of Fame photo URL carries the cycle's last-change time, so browsers fetch the new picture at once.
- `services/studentStats.js` — Per-student counters used by the Placement ranking, worked out from the real records (not typed in by hand): topperCount — cycles where the student is in the Top 3 (cycle reports) projectCount — projects the student submitted (project submissions)
- `services/studentView.js` — Shared helpers for the student side (routes/student.js) and the staff views of student activity (routes/studentAdmin.js, routes/feedback.js).
- `services/tempRoll.js` — Temporary student IDs (TMP-7K3QF) for students without a roll number yet — unique inside the college, easy to read out (no 0/O, 1/I).
- `services/tenant.js` — The college wall. Every request runs "inside" one college (org); a mongoose plugin adds `org` to every record a college owns and to EVERY query, update, delete, count and aggregate on those models — so a route that forgets to filter can never see or touch another college's data. No college context + a query on a college model = an error (never a silent "all colleges"). Platform-wide code (the owner console, the startup migration) opts out explicitly with .setOptions({ allOrgs: true }). How the college is found for a request: middleware/org.js
- `services/throttle.js` — Failed-attempt limits for sign-in, student sign-up and similar. Counted twice: per address (req.ip — the real client address, because app.js trusts Render's proxy, so a forged X-Forwarded-For does not help) AND per account (email / roll), so rotating addresses does not help either. In memory: enough for one server; counters reset when it restarts.
- `services/topStudents.js` — Top students — who is doing well, from the real records: marks average % over the cycles where the student was evaluated attendance sessions present ÷ sessions the batch held (roll call taken) projects projects submitted ÷ projects due (project day passed) Score out of 100 = the college's weights (Settings → Top students) over the parts that exist yet — a part with no data (no cycle marked yet) is left out rather than counted as zero. Labels: Excellent / Good from the cut-offs. A student with no evaluated cycle gets no label yet ("too early"). Trainers see their own batches; admin and management see every batch.
- `services/topThree.js` — Top 3 of a cycle — straight from the marks, so the Hall of Fame updates itself. Flow: trainer saves marks → once EVERY student of the batch has a mark (evaluated or not evaluated) the Top 3 is published on the cycle and the Hall of Fame shows that cycle for the batch. Until then the board keeps showing the batch's previous cycle. Ranking: total marks (high → low); ties go to the higher project mark, then the higher assessment, then roll number. Students with 0 total never rank. Each topper gets their submitted project link (else their GitHub profile) and keeps any photo / link a trainer already added. A trainer may still change the Top 3 by hand on the cycle report (report.top3Manual) — then new marks don't overwrite it, until the trainer presses "Back to automatic".
- `services/userCache.js` — Who-is-signed-in cache for the auth middleware. Without it every request spends one database round trip (~200 ms on a far-away database) just to look up the user. Entries live 60 s and are dropped the moment the user is saved or deleted (hooks in models/User.js), so role changes and deactivation still apply at once.

## AI tools (skill_lab_backend/mcp)

- `whoami` — Who am I · all staff
- `search` — Search students, batches, cycles · all staff
- `list_batches` — List batches · all staff
- `get_batch_roster` — Batch roster with attendance · all staff
- `list_cycles` — List cycles · all staff
- `get_cycle_marks` — Cycle marks sheet · all staff
- `get_cycle_plan` — Cycle class plan · all staff
- `get_daily_logs` — Daily class logs · all staff
- `get_student_profile` — Student profile · all staff
- `get_top_students` — Top students · all staff
- `get_today_overview` — Today overview · all staff
- `get_hall_of_fame` — Hall of Fame · all staff
- `get_trainer_performance` — Trainer performance · all staff
- `fill_cycle_report` — Fill the cycle report (cycle form) (changes data: preview first) · all staff
- `update_cycle_marks` — Update cycle marks (changes data: preview first) · all staff
- `set_assessment_held` — Was the assessment held this cycle? (changes data: preview first) · all staff
- `set_cycle_top3` — Set cycle Top 3 (changes data: preview first) · all staff
- `save_daily_log` — Save a daily class log (changes data: preview first) · all staff
- `save_cycle_plan_class` — Add or edit a class in the cycle plan (changes data: preview first) · all staff
- `list_users` — List users / trainers · admin
- `create_user` — Create a trainer / user account (changes data: preview first) · admin
- `sign_out_everywhere` — Sign people out on every device (changes data: preview first) · admin
- `update_user` — Update a user (rename, role, activate/deactivate, reset password) (changes data: preview first) · admin
- `create_semester` — Start a new semester (changes data: preview first) · admin
- `update_semester` — Rename / archive / reactivate a semester (changes data: preview first) · admin
- `create_batch` — Create a batch (changes data: preview first) · admin
- `update_batch` — Edit a batch / add or remove trainers (changes data: preview first) · admin
- `set_roster_lock` — Lock / unlock a batch roster (changes data: preview first) · admin
- `update_cycle` — Edit a cycle (changes data: preview first) · admin
- `save_cycle_plan_bulk` — Add many classes to a cycle plan (changes data: preview first) · admin
- `save_daily_logs_bulk` — Add many class logs to a batch (changes data: preview first) · admin
- `set_cycle_accountability` — Set deadline / on-time record for a cycle (changes data: preview first) · admin
- `set_cycle_status` — Open the report / close a cycle (changes data: preview first) · admin
- `add_students` — Add students to a batch (changes data: preview first) · all staff
- `edit_student` — Edit a student (changes data: preview first) · all staff
- `move_student` — Move a student to another batch (changes data: preview first) · admin
- `remove_student` — Remove students from a batch (changes data: preview first) · all staff
- `list_duplicate_students` — Find duplicate roll numbers · admin
- `merge_students` — Merge two records of the same student (changes data: preview first) · all staff
- `set_top_student_rules` — Change how top students are scored (changes data: preview first) · admin
- `set_batch_plan` — Edit a batch syllabus plan (changes data: preview first) · all staff
- `get_meeting_day` — Daily review (after classes) · all staff
- `get_class_health` — Class health (day, week or cycle) · all staff
- `get_cycle_review` — Cycle review (per trainer) · all staff
- `list_meeting_notes` — Meeting notes · all staff
- `list_holidays` — Holidays · all staff
- `get_student_access` — Student sign-in status of a batch · all staff
- `get_project_submissions` — Project submissions of a cycle · all staff
- `get_submission_code` — Code a student pasted with their project · all staff
- `get_feedback_results` — Student feedback on trainers · all staff
- `get_timetables` — Batch timetables · admin
- `add_meeting_note` — Add a meeting note (changes data: preview first) · all staff
- `update_meeting_note` — Mark a meeting note done / edit it (changes data: preview first) · all staff
- `set_project_submission` — Open / close student project submission (changes data: preview first) · all staff
- `reset_student_password` — Reset a student's sign-in (changes data: preview first) · all staff
- `new_join_code` — New batch join code (changes data: preview first) · all staff
- `set_student_signup` — How students set up their sign-in (changes data: preview first) · admin
- `set_student_creation` — Who can add NEW students to the college list (changes data: preview first) · admin
- `plan_cycles` — Plan new cycles (the cycle planner) (changes data: preview first) · admin
- `set_timetable` — Set a batch's class days (changes data: preview first) · admin
- `add_holiday` — Mark a holiday (changes data: preview first) · admin
- `undo_holiday` — Undo a holiday (changes data: preview first) · admin
- `open_feedback` — Open student feedback on trainers (changes data: preview first) · admin
- `close_feedback` — Close / extend a feedback form (changes data: preview first) · admin
- `set_plan_editing` — Let trainers edit plans / lock them (changes data: preview first) · admin
- `link_people` — Link training records to people (one per real student) (changes data: preview first) · admin
- `list_people` — Students as people (all modules) · admin
- `get_person` — One person (all modules) · admin
- `update_person` — Update a person's profile (changes data: preview first) · admin
- `get_academic_structure` — Programmes, branches, cohorts, sections · admin
- `save_programme` — Add or change a programme (changes data: preview first) · admin
- `save_cohort` — Add or change a cohort (changes data: preview first) · admin
- `list_profile_fields` — The college's extra profile fields · admin
- `save_profile_field` — Add or change an extra profile field (changes data: preview first) · admin
- `placement_setup` — Placement: what a drive can use · placement
- `list_drives` — Placement drives · placement
- `get_drive` — One drive in full · placement
- `list_applicants` — Applicants of a drive · placement
- `drive_share` — Share link + WhatsApp message for a drive · placement
- `add_standard_placement_fields` — Add the standard academic fields (changes data: preview first) · placement
- `save_company` — Add or change a company (changes data: preview first) · placement
- `save_drive` — Create or change a drive (e.g. from a JD) (changes data: preview first) · placement
- `set_drive_status` — Publish, close or un-publish a drive (changes data: preview first) · placement
- `verify_student_values` — Verify (or un-verify) a student's marks (changes data: preview first) · placement
- `import_marks` — Import marks from the college's records (saved as verified) (changes data: preview first) · placement
- `get_sitemap` — Sitemap: where everything is and what it is for · admin
- `call_api` — Call any website API route (superadmin) (changes data: preview first) · admin
- `view_file` — See an image or PDF (photos, project screenshots, resumes) · admin

---
Generated by `npm run sitemap` (skill_lab_backend) on 2026-12-19. Do not edit by hand.
