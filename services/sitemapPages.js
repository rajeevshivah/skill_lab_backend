// ─────────────────────────────────────────────────────────────────────
//  The website's pages (repo skilllab-vercel, src/App.jsx), for the sitemap
//  (services/sitemap.js → get_sitemap AI tool, SITEMAP.md).
//
//  The frontend is a separate repo, so this list is kept by hand: when you add
//  or change a page there, update its row here (route, file, who, purpose, the
//  API calls it makes). tests/sitemap.js checks that every API listed here
//  really exists on the backend.
//
//  who: public · student · staff (any signed-in staff) · admin (superadmin) ·
//       placement (admin, placement officer, management) · owner (platform owner)
// ─────────────────────────────────────────────────────────────────────
module.exports = [
  // ── public ──
  { route: '/', file: 'pages/PublicPage.jsx', who: 'public', title: 'Home (SHEAT Skill Lab + Hall of Fame)',
    purpose: 'Public home page in the SHEAT brand (styles/sheat-home*.css): hero with the latest rank-1 winners, live numbers for the active semester, how it works, tracks, then the Hall of Fame — each batch\'s newest Top 3 with photo or initials and project link, by semester, with track filter and name/roll search.',
    apis: ['GET /api/org', 'GET /api/public/stats', 'GET /api/cycles/halloffame', 'GET /api/cycles/:id/photo/:rank'] },
  { route: '/login', file: 'pages/LoginPage.jsx', who: 'public', title: 'Staff login',
    purpose: 'Email + password sign-in for staff (admin, trainers, management, placement officer).',
    apis: ['POST /api/auth/login'] },
  { route: '/d/:slug', file: 'pages/ShareLinkPage.jsx', who: 'public', title: 'Drive share link',
    purpose: 'The link the placement office shares on WhatsApp: a public card of one drive that sends students to sign in and apply.',
    apis: ['GET /api/placement-public/:slug'] },

  // ── staff: everyday training ──
  { route: '/dashboard', file: 'pages/DashboardPage.jsx', who: 'staff', title: 'Dashboard',
    purpose: 'Oversight of every batch the user can see: today\'s log status, plan progress, next topic.',
    apis: ['GET /api/logs/oversight'] },
  { route: '/batches', file: 'pages/BatchesPage.jsx', who: 'staff', title: 'Batches',
    purpose: 'List of batches (trainers see their own); admin creates, edits, deactivates batches and assigns trainers.',
    apis: ['GET /api/batches', 'GET /api/batches/mine', 'POST /api/batches', 'PATCH /api/batches/:id', 'DELETE /api/batches/:id', 'GET /api/auth/users'] },
  { route: '/batch/:id', file: 'pages/BatchPage.jsx', who: 'staff', title: 'Batch workspace',
    purpose: 'One batch: daily class log with roll-wise attendance (shows the planned class for the date), roster (add, bulk import, edit, merge, remove), student sign-in codes and password resets, roster lock, Top 3 history.',
    apis: ['GET /api/batches/:id', 'GET /api/students', 'POST /api/students', 'POST /api/students/bulk', 'PUT /api/students/:id', 'DELETE /api/students/:id', 'POST /api/students/:id/merge',
      'GET /api/logs/one', 'POST /api/logs', 'GET /api/cycleplans/for-date/lookup', 'PATCH /api/batches/:id/roster-lock', 'GET /api/toppers',
      'GET /api/student-admin/batch/:id', 'POST /api/student-admin/batch/:id/join-code', 'POST /api/student-admin/student/:id/new-code', 'POST /api/student-admin/student/:id/reset-password'] },
  { route: '/cycles', file: 'pages/CyclesPage.jsx', who: 'staff', title: 'Cycles',
    purpose: 'Every cycle by batch with links to its report, marks, result sheet and plan; admin edits dates, opens/closes the report window, deletes.',
    apis: ['GET /api/cycles', 'PATCH /api/cycles/:id', 'POST /api/cycles/:id/open', 'POST /api/cycles/:id/close', 'DELETE /api/cycles/:id'] },
  { route: '/cycle/:id', file: 'pages/CycleReportPage.jsx', who: 'staff', title: 'Cycle report',
    purpose: 'The end-of-cycle form the trainer fills: coverage, project, problems, standout/struggling students, reflection; auto-filled numbers from logs.',
    apis: ['GET /api/cycles/:id', 'PUT /api/cycles/:id/report', 'GET /api/students'] },
  { route: '/cycle/:id/marks', file: 'pages/CycleMarksPage.jsx', who: 'staff', title: 'Cycle marks',
    purpose: 'One row per student: status (evaluated / not evaluated), assessment and project marks, category, remark; project submission window (open/close), submitted code and screenshots; MCQ held or not.',
    apis: ['GET /api/marks/:cycleId', 'PUT /api/marks/:cycleId', 'PATCH /api/marks/:cycleId/assessment-held', 'GET /api/student-admin/cycle/:id/submissions',
      'POST /api/student-admin/cycle/:id/submission', 'GET /api/student-admin/submission/:id/code', 'GET /api/student-admin/submission/:id/screenshot'] },
  { route: '/cycle/:id/result-sheet', file: 'pages/ResultSheetPage.jsx', who: 'staff', title: 'Result sheet (A4)',
    purpose: 'Printable A4 result sheet of one cycle for the notice board, from the saved marks.',
    apis: ['GET /api/cycles/:id', 'GET /api/marks/:cycleId'] },
  { route: '/cycle/:id/plan', file: 'pages/CyclePlanPage.jsx', who: 'staff', title: 'Cycle plan',
    purpose: 'Class-by-class plan of one cycle: title, trainer, date, time, notes; export / print for students.',
    apis: ['GET /api/cycleplans/:cycleId', 'PUT /api/cycleplans/:cycleId', 'PATCH /api/cycleplans/board/open'] },
  { route: '/plans', file: 'pages/PlanBoardPage.jsx', who: 'staff', title: 'All class plans',
    purpose: 'Every batch\'s cycle plan for one cycle period, day by day or by batch, with log status of past classes; admin opens plan editing for trainers.',
    apis: ['GET /api/cycleplans/board', 'PATCH /api/cycleplans/board/open', 'POST /api/cycleplans/:cycleId/class', 'PATCH /api/cycleplans/:cycleId/class/:number', 'DELETE /api/cycleplans/:cycleId/class/:number'] },
  { route: '/top-students', file: 'pages/TopStudentsPage.jsx', who: 'staff', title: 'Top students',
    purpose: 'Who is doing well, scored from marks, attendance and projects with the college\'s weights.',
    apis: ['GET /api/students/top'] },
  { route: '/meeting', file: 'pages/MeetingPage.jsx', who: 'staff', title: 'Meetings',
    purpose: 'Screens to run meetings: daily after-class review, end-of-cycle review per trainer, class health, student feedback (tab=feedback), meeting notes.',
    apis: ['GET /api/meeting/day', 'GET /api/meeting/review', 'GET /api/meeting/health', 'POST /api/meeting/notes', 'PATCH /api/meeting/notes/:id', 'DELETE /api/meeting/notes/:id',
      'GET /api/feedback/windows', 'POST /api/feedback/windows', 'PATCH /api/feedback/windows/:id', 'GET /api/feedback/windows/:id/results'] },
  { route: '/performance', file: 'pages/PerformancePage.jsx', who: 'staff', title: 'Trainer performance',
    purpose: 'Trainer accountability: per cycle, whether report, marks, Top 3 and plan were done on time, late, or by admin; score; admin excuses and waivers.',
    apis: ['GET /api/performance', 'PATCH /api/performance/cycle/:id', 'POST /api/performance/cycle/:id/wait', 'PATCH /api/performance/cycle/:id/wait/:waitId', 'PATCH /api/performance/period/:date'] },
  { route: '/connect-ai', file: 'pages/ConnectAIPage.jsx', who: 'staff', title: 'Connect AI',
    purpose: 'Personal AI tokens (Claude Desktop/Code, Cursor, VS Code), the connector address for Claude web/phone, connected apps, and the log of what AI did.',
    apis: ['GET /api/tokens', 'POST /api/tokens', 'DELETE /api/tokens/:id', 'GET /api/tokens/activity', 'DELETE /api/tokens/connections/:id'] },

  // ── admin ──
  { route: '/planner', file: 'pages/PlannerPage.jsx', who: 'admin', title: 'Cycle planner',
    purpose: 'The only place new cycles are made: groups of batches, dates, project days, holidays → preview → create cycles with dated empty plan rows.',
    apis: ['GET /api/batches', 'GET /api/settings/timetables', 'GET /api/settings/holidays', 'POST /api/cycles/planner/preview', 'POST /api/cycles/planner'] },
  { route: '/settings', file: 'pages/SettingsPage.jsx', who: 'admin', title: 'Settings',
    purpose: 'Holidays (preview, shift classes, undo), each batch\'s weekly timetable, top-student weights, student sign-up mode.',
    apis: ['GET /api/settings/holidays', 'POST /api/settings/holidays/preview', 'POST /api/settings/holidays', 'DELETE /api/settings/holidays/:id', 'GET /api/settings/timetables',
      'PUT /api/settings/timetables/:id', 'GET /api/settings/student-score', 'PUT /api/settings/student-score', 'GET /api/settings/student-signup', 'PUT /api/settings/student-signup', 'GET /api/batches'] },
  { route: '/semesters', file: 'pages/SemestersPage.jsx', who: 'admin', title: 'Semesters',
    purpose: 'Create semesters, make one active, archive old ones.',
    apis: ['GET /api/semesters', 'POST /api/semesters', 'PATCH /api/semesters/:id'] },
  { route: '/users', file: 'pages/UsersPage.jsx', who: 'admin', title: 'Users',
    purpose: 'Staff accounts of this college: add (temporary password), change role, deactivate, sign out, remove.',
    apis: ['GET /api/auth/users', 'POST /api/auth/create-user', 'PATCH /api/auth/users/:id', 'DELETE /api/auth/users/:id', 'POST /api/auth/users/:id/sign-out', 'POST /api/auth/sign-out-all'] },
  { route: '/duplicates', file: 'pages/DuplicatesPage.jsx', who: 'admin', title: 'Duplicate students',
    purpose: 'Roll numbers that appear more than once: merge the two records or remove the wrong one.',
    apis: ['GET /api/students/duplicates', 'POST /api/students/:id/merge', 'DELETE /api/students/:id'] },
  { route: '/feedback', file: 'pages/FeedbackPage.jsx', who: 'staff', title: 'Trainer feedback (now a Meetings tab)',
    purpose: 'Redirects to /meeting?tab=feedback: open a feedback window for batches, see ratings per trainer.',
    apis: [] },

  // ── placement ──
  { route: '/placement', file: 'pages/PlacementPage.jsx', who: 'placement', title: 'Placement',
    purpose: 'Placement officer home: drives, companies, profile fields students fill, importing marks/values.',
    apis: ['GET /api/placement/setup', 'POST /api/placement/setup/standard-fields', 'GET /api/placement/companies', 'POST /api/placement/companies', 'GET /api/placement/drives',
      'POST /api/placement/import', 'GET /api/people/fields', 'POST /api/people/fields'] },
  { route: '/placement/drive/new', file: 'pages/DriveEditPage.jsx', who: 'placement', title: 'New drive',
    purpose: 'Create a drive: company, role, CTC, who sees it (programme, branch, passing year), who may apply (rules), questions, JD upload, eligibility preview.',
    apis: ['GET /api/placement/setup', 'POST /api/placement/companies', 'POST /api/placement/drives', 'POST /api/placement/drives/check', 'POST /api/placement/drives/:id/jd'] },
  { route: '/placement/drive/:id/edit', file: 'pages/DriveEditPage.jsx', who: 'placement', title: 'Edit drive',
    purpose: 'Same form as New drive, for an existing drive.',
    apis: ['GET /api/placement/drives/:id', 'PATCH /api/placement/drives/:id', 'POST /api/placement/drives/check', 'POST /api/placement/drives/:id/jd'] },
  { route: '/placement/drive/:id', file: 'pages/DrivePage.jsx', who: 'placement', title: 'Drive',
    purpose: 'One drive: publish / close, share link and WhatsApp message, applicants, verifying student values, CSV and resume downloads.',
    apis: ['GET /api/placement/drives/:id', 'POST /api/placement/drives/:id/status', 'GET /api/placement/drives/:id/applicants', 'POST /api/placement/verify',
      'GET /api/placement/drives/:id/export.csv', 'GET /api/placement/drives/:id/resumes.zip'] },

  // ── platform owner ──
  { route: '/platform', file: 'pages/PlatformPage.jsx', who: 'owner', title: 'Owner console',
    purpose: 'Platform owner only: every college on Pramakra — web addresses, modules switched on, status, seats, adding a college admin.',
    apis: ['GET /api/platform/orgs', 'POST /api/platform/orgs', 'PATCH /api/platform/orgs/:id', 'POST /api/platform/orgs/:id/admins'] },

  // ── student side ──
  { route: '/student/login', file: 'pages/StudentLoginPage.jsx', who: 'student', title: 'Student sign-in',
    purpose: 'Students activate their account with a setup/join code, then sign in with roll + password.',
    apis: ['POST /api/student/activate', 'POST /api/student/login'] },
  { route: '/student', file: 'pages/StudentHomePage.jsx', who: 'student', title: 'Student dashboard',
    purpose: 'The student\'s home: current cycle and plan, class check-in (covered / understood), project submission on project day, marks history, trainer feedback, profile and photo, placement drives.',
    apis: ['GET /api/student/me', 'POST /api/student/pulse', 'POST /api/student/submission', 'POST /api/student/feedback', 'PUT /api/student/password', 'PUT /api/student/photo',
      'GET /api/student/profile', 'PUT /api/student/profile', 'GET /api/student/placement/drives', 'POST /api/student/placement/documents'] },
  { route: '/student/drive/:slug', file: 'pages/StudentDrivePage.jsx', who: 'student', title: 'Drive (student view)',
    purpose: 'One drive as a student sees it: the job, eligible or not and why, apply / withdraw, upload resume.',
    apis: ['GET /api/student/placement/drives/:slug', 'POST /api/student/placement/drives/:slug/apply', 'POST /api/student/placement/drives/:slug/withdraw', 'POST /api/student/placement/documents'] },
];
