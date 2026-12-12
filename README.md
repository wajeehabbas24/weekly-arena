# Weekly Arena

A responsive anonymous photo-rating league with a weekly scoreboard.

## Requirements
- Node.js 20.18+ (Node 22 LTS recommended)
- npm

## Run locally
```bash
# 1. Extract this project and enter its directory
cd weekly-arena

# 2. Install dependencies
npm install

# 3. Create your local environment file
cp .env.example .env
# Windows PowerShell alternative:
Copy-Item .env.example .env

# 4. Start the API and Vite frontend together
npm run dev
```
Open **http://localhost:5173**. The API runs at **http://localhost:4000**.
SQLite tables are created automatically on first server start. Uploaded, re-encoded images are stored in `server/uploads`; database file is `server/data/arena.sqlite`.

## Production-style local build
```bash
npm run build
npm start
```
The API is started by `npm start`. For deployment, serve the built `dist` directory from a static host or add a static-file middleware / reverse proxy for the frontend. Keep the API and `/uploads` on the same origin or configure `CLIENT_ORIGIN` and the frontend API base accordingly.

## Environment variables
| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | API port |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `APP_TIMEZONE` | `Asia/Kolkata` | Weekly cycle and countdown timezone |
| `MIN_VOTES_TO_QUALIFY` | `3` | Minimum votes for podium eligibility |
| `MAX_UPLOAD_BYTES` | `5242880` | Upload limit (5 MB) |
| `REPORT_HIDE_THRESHOLD` | `6` | Unique reports before auto-hide |

## How it works
- First visit creates a random UUID in browser `localStorage`; the API assigns an anonymous handle.
- Optional alias is stored in localStorage and sent as a display-name header.
- The server stores only the session UUID and display handle, not email or profile details.
- A unique database constraint prevents a session voting twice on one photo. The API rejects self-votes.
- Images are decoded and re-encoded to WebP with Sharp. This removes EXIF and other source metadata.
- Reports are unique per session/photo; a photo is hidden after the configured threshold.
- Weeks begin Monday in `APP_TIMEZONE`; photos are ranked by average score, with a minimum vote requirement for the podium. Past photo weeks are available in the archive selector.

## Important production hardening
This is a working local starter, not a hardened public moderation platform:
1. `localStorage` session IDs can be cleared or changed. For stronger integrity, issue signed, HttpOnly server cookies and add rate limits per IP / session; do not treat browser fingerprinting as reliable identity.
2. Add a moderation review queue, abuse monitoring, image scanning, and an appeal process before public launch. Automatic reports can be abused to hide legitimate content.
3. Local disk uploads and SQLite are suitable for development/small demos only. For deployment, use object storage (S3 / Cloudinary), managed PostgreSQL, backups, HTTPS, and a CDN.
4. Add CSRF protection if moving to cookie-based sessions, and configure trusted proxy / rate-limit behavior carefully.
5. Obtain consent and publish clear retention, reporting, copyright, and content policies. Anonymous uploads can still contain identifying visual information even after EXIF removal.
6. The weekly boundary and Sunday 23:59:59 countdown use Luxon with `APP_TIMEZONE`, including daylight-saving transitions.

## Folder structure
```text
weekly-arena/
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── vite.config.js
├── README.md
├── server/
│   ├── db.js
│   ├── index.js
│   ├── data/          # created automatically
│   └── uploads/       # created automatically
└── src/
    ├── App.jsx
    ├── main.jsx
    └── styles.css
```

## API overview
- `GET /api/me` — anonymous identity
- `GET /api/arena` — current week, timezone, reveal time
- `GET /api/feed` — randomized unrated photos for current week
- `POST /api/photos` — multipart image upload (`photo`, optional `caption`)
- `POST /api/photos/:id/vote` — submit integer score 1–10
- `POST /api/photos/:id/report` — report a photo
- `GET /api/leaderboard?week=YYYY-MM-DD` — current or archived week rankings
- `GET /api/health` — health check
