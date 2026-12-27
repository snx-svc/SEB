# Secure Exam Browser (MVP draft of [PLAN.md](PLAN.md))

Not yet built or run. Not ready for a real drive.

## App (Windows 10/11, Node 22+, .NET 10 SDK)
Run these commands in Windows. The exam lockdown helper is Windows-only; Linux devcontainers/WSL are not supported for running the app.
    npm install @mediapipe/tasks-vision
    npm install -D electron@latest electron-builder typescript@5 @types/node
    npm run models
    npm run helper
    npm start          # npm run dist builds the installer
Set `approvedHosts`, `serverUrl` (HTTPS) and `uploadKey` in `config.json`. Do not commit the real key. End a test with Ctrl+Shift+E.

## Server
In `server/`, set DB_PASSWORD (letters and digits), UPLOAD_KEY, ADMIN_KEY (24+ characters) and DOMAIN in `.env`, then `docker compose up -d`. Open `https://DOMAIN`.

## Missing or simplified
- College Google/Microsoft login: students type a roll number. The shared upload key can be extracted from the app, so uploads can be forged.
- Signed drive settings, signed summaries, code signing
- Gaze calibration (head turn only), Silero speech detection (loudness only)
- VM and remote-desktop checks
- Reviewer notes, case hold button, drive management, percentage summary
- React and object storage (plain HTML and server disk instead)
- A test never ended with Ctrl+Shift+E is not uploaded
- Local media and logs are not deleted after upload
