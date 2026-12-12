
import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import sharp from "sharp";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import rateLimit from "express-rate-limit";
import { DateTime } from "luxon";
import db from "./db.js";

const app = express();
const PORT = Number(process.env.PORT || 4000);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";
const MAX_BYTES = Number(process.env.MAX_UPLOAD_BYTES || 5 * 1024 * 1024);
const MIN_VOTES = Number(process.env.MIN_VOTES_TO_QUALIFY || 3);
const REPORT_LIMIT = Number(process.env.REPORT_HIDE_THRESHOLD || 6);

const uploadDir = path.resolve("server/uploads");
const distDir = path.resolve("dist");

fs.mkdirSync(uploadDir, { recursive: true });

app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json({ limit: "100kb" }));

app.use("/uploads", express.static(uploadDir, { maxAge: "1d" }));

app.use("/api", rateLimit({
  windowMs: 60_000,
  limit: 180,
  standardHeaders: true,
  legacyHeaders: false
}));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    cb(
      allowed.includes(file.mimetype)
        ? null
        : new Error("Only JPG, PNG and WEBP images are accepted."),
      allowed.includes(file.mimetype)
    );
  }
});

const randomHandle = () => {
  const animals = [
    "ShadowWolf",
    "NeonTiger",
    "QuietFox",
    "PixelRaven",
    "CosmicPanda",
    "SilverHawk",
    "VelvetOtter",
    "MidnightLynx"
  ];

  return `${animals[Math.floor(Math.random() * animals.length)]}_${Math.floor(10 + Math.random() * 90)}`;
};

function ensureUser(req, res, next) {
  const id = String(req.header("x-session-id") || "");

  if (!/^[a-f0-9-]{36}$/i.test(id)) {
    return res.status(401).json({
      error: "A valid anonymous session is required."
    });
  }

  let user = db.prepare("SELECT * FROM users WHERE id = ?").get(id);

  if (!user) {
    const requested = String(req.header("x-display-name") || "")
      .trim()
      .replace(/[<>]/g, "")
      .slice(0, 24);

    const handle = requested || randomHandle();

    db.prepare("INSERT INTO users (id, handle) VALUES (?, ?)")
      .run(id, handle);

    user = { id, handle };
  } else {
    const requested = String(req.header("x-display-name") || "")
      .trim()
      .replace(/[<>]/g, "")
      .slice(0, 24);

    if (requested && requested !== user.handle) {
      db.prepare("UPDATE users SET handle = ? WHERE id = ?")
        .run(requested, id);

      user.handle = requested;
    }
  }

  req.user = user;
  next();
}

app.use("/api", ensureUser);

function weekInfo(now = new Date()) {
  const tz = process.env.APP_TIMEZONE || "Asia/Kolkata";
  const localNow = DateTime.fromJSDate(now).setZone(tz);

  return {
    key: localNow.startOf("week").toISODate(),
    weekday: localNow.toFormat("ccc"),
    tz
  };
}

function nextSundayEnd(now = new Date()) {
  const tz = process.env.APP_TIMEZONE || "Asia/Kolkata";

  return DateTime.fromJSDate(now)
    .setZone(tz)
    .endOf("week")
    .toUTC()
    .toISO();
}

function photoStats(photoId, userId) {
  return db.prepare(`
    SELECT COUNT(*) AS votes,
    COALESCE(ROUND(AVG(score),1),0) AS average,
    MAX(CASE WHEN user_id = ? THEN 1 ELSE 0 END) AS mine
    FROM votes
    WHERE photo_id = ?
  `).get(userId, photoId);
}

function photoView(row, userId) {
  const stats = photoStats(row.id, userId);

  return {
    id: row.id,
    imageUrl: `/uploads/${row.filename}`,
    caption: row.caption,
    weekKey: row.week_key,
    createdAt: row.created_at,
    average: stats.average,
    votes: stats.votes,
    mine: Boolean(stats.mine),
    owner: row.user_id === userId
  };
}

// API ROUTES

app.get("/api/me", (req, res) => {
  res.json({
    id: req.user.id,
    handle: req.user.handle,
    week: weekInfo().key
  });
});

app.get("/api/feed", (req, res) => {
  const week = weekInfo().key;

  const rows = db.prepare(`
    SELECT p.*
    FROM photos p
    WHERE p.week_key = ?
    AND p.hidden = 0
    AND p.user_id != ?
    AND NOT EXISTS (
      SELECT 1 FROM votes v
      WHERE v.photo_id = p.id
      AND v.user_id = ?
    )
    ORDER BY RANDOM()
    LIMIT 30
  `).all(week, req.user.id, req.user.id);

  res.json({
    photos: rows.map(r => photoView(r, req.user.id)),
    week,
    remaining: rows.length
  });
});

app.post("/api/photos", upload.single("photo"), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: "Choose an image to upload."
      });
    }

    const metadata = await sharp(req.file.buffer, {
      limitInputPixels: 30_000_000
    }).metadata();

    if (!["jpeg", "png", "webp"].includes(metadata.format)) {
      return res.status(400).json({
        error: "Unsupported image format."
      });
    }

    const id = crypto.randomUUID();
    const filename = `${id}.webp`;

    await sharp(req.file.buffer)
      .rotate()
      .resize({
        width: 1800,
        height: 1800,
        fit: "inside",
        withoutEnlargement: true
      })
      .webp({ quality: 86 })
      .toFile(path.join(uploadDir, filename));

    const caption = String(req.body.caption || "")
      .trim()
      .slice(0, 140);

    db.prepare(`
      INSERT INTO photos (id,user_id,filename,caption,week_key)
      VALUES (?,?,?,?,?)
    `).run(id, req.user.id, filename, caption, weekInfo().key);

    res.status(201).json({
      photo: {
        id,
        imageUrl: `/uploads/${filename}`,
        caption
      },
      message: "Your photo entered this week's arena."
    });
  } catch (e) {
    next(e);
  }
});

app.post("/api/photos/:id/vote", (req, res) => {
  const photo = db.prepare(
    "SELECT * FROM photos WHERE id = ? AND hidden = 0"
  ).get(req.params.id);

  if (!photo) {
    return res.status(404).json({
      error: "Photo not found."
    });
  }

  if (photo.user_id === req.user.id) {
    return res.status(403).json({
      error: "You cannot rate your own photo."
    });
  }

  const score = Number(req.body.score);

  if (!Number.isInteger(score) || score < 1 || score > 10) {
    return res.status(400).json({
      error: "Score must be a whole number from 1 to 10."
    });
  }

  try {
    db.prepare(
      "INSERT INTO votes (photo_id,user_id,score) VALUES (?,?,?)"
    ).run(photo.id, req.user.id, score);
  } catch (e) {
    if (String(e.code).includes("CONSTRAINT")) {
      return res.status(409).json({
        error: "You have already rated this photo."
      });
    }

    throw e;
  }

  res.json({
    stats: photoStats(photo.id, req.user.id),
    message: "Rating submitted."
  });
});

app.post("/api/photos/:id/report", (req, res) => {
  const photo = db.prepare(
    "SELECT id FROM photos WHERE id = ? AND hidden = 0"
  ).get(req.params.id);

  if (!photo) {
    return res.status(404).json({
      error: "Photo not found."
    });
  }

  try {
    db.prepare(
      "INSERT INTO reports (photo_id,user_id,reason) VALUES (?,?,?)"
    ).run(
      photo.id,
      req.user.id,
      String(req.body.reason || "Inappropriate content").slice(0, 120)
    );
  } catch (e) {
    if (String(e.code).includes("CONSTRAINT")) {
      return res.status(409).json({
        error: "You have already reported this photo."
      });
    }

    throw e;
  }

  const count = db.prepare(
    "SELECT COUNT(*) AS n FROM reports WHERE photo_id = ?"
  ).get(photo.id).n;

  if (count >= REPORT_LIMIT) {
    db.prepare("UPDATE photos SET hidden = 1 WHERE id = ?")
      .run(photo.id);
  }

  res.json({
    message: count >= REPORT_LIMIT
      ? "Photo hidden after community reports."
      : "Report received."
  });
});

app.get("/api/leaderboard", (req, res) => {
  const requestedWeek = String(req.query.week || weekInfo().key);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedWeek)) {
    return res.status(400).json({
      error: "Invalid week."
    });
  }

  const rows = db.prepare(`
    SELECT p.id,p.filename,p.caption,p.created_at,p.week_key,
    COUNT(v.id) AS votes,
    ROUND(AVG(v.score),1) AS average
    FROM photos p
    LEFT JOIN votes v ON v.photo_id=p.id
    WHERE p.week_key=? AND p.hidden=0
    GROUP BY p.id
    ORDER BY
      CASE WHEN COUNT(v.id) >= ? THEN 0 ELSE 1 END,
      average DESC,
      votes DESC,
      p.created_at ASC
  `).all(requestedWeek, MIN_VOTES);

  const weeks = db.prepare(
    "SELECT DISTINCT week_key FROM photos ORDER BY week_key DESC"
  ).all().map(x => x.week_key);

  res.json({
    week: requestedWeek,
    currentWeek: weekInfo().key,
    minVotes: MIN_VOTES,
    weeks,
    photos: rows.map((r, i) => ({
      id: r.id,
      imageUrl: `/uploads/${r.filename}`,
      caption: r.caption,
      votes: r.votes,
      average: r.average || 0,
      qualified: r.votes >= MIN_VOTES,
      rank: i + 1
    }))
  });
});

app.get("/api/arena", (_req, res) => {
  res.json({
    week: weekInfo().key,
    timezone: weekInfo().tz,
    revealAt: nextSundayEnd(),
    minVotes: MIN_VOTES
  });
});

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

// SERVE REACT FRONTEND

app.use(express.static(distDir));

// Return JSON for unknown API routes
app.use("/api", (req, res) => {
  res.status(404).json({
    error: "API route not found"
  });
});

// Send React homepage for frontend routes
app.get("*", (req, res) => {
  res.sendFile(path.join(distDir, "index.html"));
});

// ERROR HANDLER

app.use((err, _req, res, _next) => {
  console.error(err);

  const status = err instanceof multer.MulterError ? 400 : 500;

  res.status(status).json({
    error: err.message || "Unexpected server error."
  });
});

app.listen(PORT, () => {
  console.log(`Weekly Arena running on port ${PORT}`);
});
