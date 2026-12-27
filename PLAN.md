# Secure Exam Browser for Placement Drives

## 1. Goal
Reduce cheating in placement tests run on third-party sites (e.g. Aon) without their own camera or tab protection, on students' Windows laptops.

**Limits:** installer and installed app under 500 MB. Camera and mic are analysed live on the laptop. Full video is never saved. Only a summary, a start photo, focus-loss screenshots and short abnormal clips are stored, and they upload after the test.

## 2. Roles
| Role | Does |
|---|---|
| Student | Logs in, selects the drive, pastes their test link, takes the test |
| Admin | Creates drives, approves test domains, reviews summaries and clips |

## 3. Student flow
1. Log in and accept the monitoring consent screen. The drive settings download now, or earlier during practice.
2. Select the drive and paste the personal test link.
3. The app checks that the link is HTTPS and on an approved domain.
4. Compatibility check: camera (no virtual cameras), mic, network, single display, no VM, remote-desktop or screen-sharing apps, no suspicious overlay windows, CPU/RAM.
5. Close other apps when asked. The app clears the clipboard.
6. Short gaze calibration, then a start photo.
7. Test opens full screen, with the face popup on top.
8. Test ends on the submission page or the End button.
9. The summary, start photo, screenshots and clips upload.

## 4. Features
### Lockdown
- Navigation limited to approved domains, including required redirect domains.
- Block Alt+Tab and the Windows key where possible; log every focus loss and show warnings. The test is never auto-ended.
- Refuse to start with a second display; log and cover any added later.

### Hidden helper apps
Some cheating tools float a nearly invisible window over the test, so the student never switches tabs.
- Require other apps to be closed and clear the clipboard at start.
- Check for virtual cameras and for overlay windows (always on top, transparent or hidden from screen capture), at start and repeatedly during the test.
- Allow known harmless windows, including the face popup. Log anything else with the process name for review.
- Detection will not catch every tool.

### Face popup
Small, silent, draggable window with the student's live face, a status dot and a short reason.

| Signal | Amber | Red |
|---|---|---|
| Looking away | Over 5 seconds | Repeatedly within a few minutes |
| Phone | Brief or uncertain | Clearly visible for 2+ seconds |
| Face | Partly out of frame | Missing 10+ seconds, or second face |
| Voice | Short speech | Sustained talking |
| Focus loss | Once | Three or more |

Thresholds are starting values.

### Summary
Example:

    Focused 91% | Away 6% | 1 red flag
    10:00-10:14  Focused
    10:14-10:15  Looking away
    10:32        Phone detected (clip)
    10:47        Left test window (screenshot)
    10:48-12:00  Focused

It also records the start photo, test link, final page, start and end times and completion status. It is encrypted and signed on the laptop, queued if offline and sent after the test.

**A flag is an indicator, not proof.** It should not disqualify a student on its own.

### Abnormal clips
- Saved only for red flags: a 10-second camera and audio clip, including a few seconds before the flag (held in a rolling memory buffer).
- Focus loss saves a screenshot. Amber events appear in the timeline only.
- Up to 20 clips per student; later flags are still listed in the timeline.
- Encrypted and signed with the summary, queued if offline, and deleted after 30 days unless a case is open.

### Start photo
- One photo taken just before the test opens, to record who began it.
- Encrypted and signed, uploaded with the summary, and deleted on the same schedule as clips.

### Crash and power-cut recovery
- Flags, timeline and saved clips are written to disk, encrypted, as the test runs. The unsaved rolling buffer is lost.
- The student can reopen the app and resume with the same link, if the test company's site allows it.
- The gap appears in the timeline. On its own it is not treated as cheating.

### Working without the server
- Drive settings, including approved domains, are downloaded at login or earlier and signed so they cannot be edited.
- Uploads are queued and retried, so a server outage does not stop an ongoing drive. The test site itself still needs internet.

### Practice mode
- Available a few days before the drive: the full compatibility check and a dummy test.
- Exposes camera, antivirus and Windows warning problems early. Practice recordings are not uploaded.

### Admin dashboard
- Drives and approved domains.
- Student list with green/amber/red and upload status.
- Timeline per student with start photo and playable clips.
- Duplicate-link alerts and reviewer notes.

## 5. Stack
| Part | Choice |
|---|---|
| Desktop app | Electron + TypeScript |
| Windows lockdown | C# helper on .NET 10, talking to Electron over standard input/output |
| Face and gaze | MediaPipe Face Landmarker |
| Phone | EfficientDet-Lite |
| Voice | Silero VAD |
| Model runtimes | MediaPipe Tasks (face, phone), ONNX Runtime Web (voice) |
| Clip recording | MediaRecorder |
| Local storage | Encrypted files, key protected by Electron `safeStorage` |
| Login | College Google or Microsoft accounts |
| Installer | electron-builder (NSIS), code-signed |
| Backend | Node.js (Fastify) + PostgreSQL |
| Hosting | Oracle Cloud Always Free (Heroku as fallback) |
| Dashboard | React |

The stack is provisional until Phase 2 runs well on a weak laptop.

### Windows warnings
An unsigned `.exe` will trigger SmartScreen warnings, and antivirus tools may flag the keyboard blocking. Budget for a code-signing certificate and test the signed installer early. Signing alone may not remove SmartScreen warnings at first.

Estimated installed size: 250-370 MB. Uploads for 500 students: up to about 5 GB per drive (about 10 MB each at most).

### Deployment
The college will not host the server, so it runs on a free or credit-funded service.

| Part | Option A: Oracle (preferred) | Option B: Heroku (fallback) |
|---|---|---|
| API | Fastify in Docker Compose on one Ubuntu VM | One Basic dyno (about $7 a month) |
| Database | PostgreSQL on the same VM | Heroku Postgres Essential-0 (about $5 a month) |
| Clips, photos, screenshots | Oracle Object Storage, temporary upload links | External storage such as Cloudflare R2; dyno files are not kept |
| Dashboard | Static files served by Caddy | Served by Fastify |
| HTTPS | Caddy with Let's Encrypt | Included |
| Backups | Nightly database dump to Object Storage | Heroku Postgres backups |

- Installer downloads come from GitHub Releases.
- Point the app at a domain we control, so changing hosts does not need a new installer.
- Use an S3-compatible storage interface and keep settings in environment variables, to make switching easy.

**Oracle limits**
- The Arm server allowance is 2 OCPUs and 12 GB of memory.
- Object storage is 20 GB on free-only accounts, about four drives at 5 GB each within 30 days, less with backups.
- Idle servers may be reclaimed after 7 days, so check before each drive.
- Signup needs a payment card.

**Heroku limits**
- The GitHub Student Developer Pack gives $13 a month for 24 months ($312 total), not a lump sum. Unused credit expires.
- The student must be 18 or older and add a card. Usage above $13 a month is charged.
- The account belongs to one student, so plan the handover when they graduate.
- Heroku announced in February 2026 that it is focusing on maintenance rather than new features.
- R2 has about 10 GB free, roughly two drives within 30 days.

## 6. Build phases
| Phase | Scope | Done when |
|---|---|---|
| 1 | Link check, locked browser, focus warnings, display and overlay checks, clipboard clear, local log, crash recovery, early antivirus and SmartScreen test | A mock test runs end to end on one laptop, including after a forced restart |
| 2 | Camera, mic, virtual camera check, start photo, face popup and rolling buffer | Runs smoothly for 2 hours on a weak laptop |
| 3 | AI flags, clips and summary timeline | Tested against real phone and gaze poses |
| 4 | Backend, login, cached drive settings, upload queue, dashboard | Admin can play a flagged clip; a test completes with the server off |
| 5 | Hardening, practice mode, signed installer, mock drive | 20-30 volunteers, then a larger batch; thresholds tuned |

Get the current AI signals accurate in the mock drive before adding more.

## 7. Known limits
- Only flagged moments are kept, so a missed event cannot be reviewed.
- The start photo shows who began the test, not who sat it throughout.
- Some hidden helper apps may go undetected.
- Resuming after a crash depends on the test company's site.
- Phones or helpers outside the camera's view can be missed.
- Some HDMI splitters or capture cards look like a single display.
- Ctrl+Alt+Del cannot be blocked this way.
- A student with full control of their laptop may tamper with the app or summary.
- The app must be mandatory, with session logs matched against the company's attempt list.

## 8. Before launch
- [ ] Placement cell approval
- [ ] Confirm test companies allow a custom browser, that their site works in Electron, whether a link can be reopened, and which redirect domains they use
- [ ] College IT: enough Wi-Fi capacity, and no firewall or lab antivirus blocking the app
- [ ] Student survey: Windows version, RAM and camera; plan for Mac or Linux users and disability accommodations
- [ ] Consent text (including the start photo and app checks), access rules and deletion period (main DPDP duties are scheduled for 13 May 2027; check requirements for any student under 18)
- [ ] A process for students to dispute a flag
- [ ] Check the server is running and the credit or free limits are sufficient before each drive
- [ ] Fallback for students whose laptop fails the check
- [ ] Code-signing certificate budgeted and bought
- [ ] Practice window announced a few days before the drive
