const path = require("path");
const fs = require("fs");
const express = require("express");
const session = require("express-session");
const multer = require("multer");
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");
const { createTracker } = require("./tracking");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const ROOT = path.join(__dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const CONTENT_FILE = path.join(DATA_DIR, "content.json");
const EVENTS_FILE = path.join(DATA_DIR, "events.json");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const CV_DIR = path.join(UPLOADS_DIR, "cv");
const CERTS_DIR = path.join(UPLOADS_DIR, "certs");

[DATA_DIR, UPLOADS_DIR, CV_DIR, CERTS_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

const tracker = createTracker({ eventsFile: EVENTS_FILE });

const PORT = Number(process.env.PORT || 3000);
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "changeme";
const SESSION_SECRET = process.env.SESSION_SECRET || "dev-secret-change-me";

// Hash password once at startup (plain password from .env)
const passwordHash = bcrypt.hashSync(ADMIN_PASSWORD, 10);

function readContent() {
  if (!fs.existsSync(CONTENT_FILE)) {
    const empty = { cv: null, certifications: [] };
    fs.writeFileSync(CONTENT_FILE, JSON.stringify(empty, null, 2));
    return empty;
  }
  return JSON.parse(fs.readFileSync(CONTENT_FILE, "utf8"));
}

function writeContent(content) {
  fs.writeFileSync(CONTENT_FILE, JSON.stringify(content, null, 2));
}

function requireAuth(req, res, next) {
  if (req.session && req.session.authenticated) return next();
  return res.status(401).json({ error: "Unauthorized. Please log in." });
}

const app = express();
// text/plain included so navigator.sendBeacon JSON payloads are parsed reliably
app.use(express.json({ type: ["application/json", "text/plain"] }));
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    name: "anusha.sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 8, // 8 hours
    },
  })
);

// Block sensitive paths before static files
app.use((req, res, next) => {
  const p = req.path.toLowerCase();
  if (
    p.startsWith("/server") ||
    p.startsWith("/data") ||
    p.startsWith("/node_modules") ||
    p === "/.env" ||
    p.startsWith("/.env") ||
    p === "/package.json" ||
    p === "/package-lock.json"
  ) {
    return res.status(404).end();
  }
  next();
});

// Uploaded files — PDFs open inline in the browser viewer
app.use(
  "/uploads",
  express.static(UPLOADS_DIR, {
    setHeaders(res, filePath) {
      if (path.extname(filePath).toLowerCase() === ".pdf") {
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "inline");
      }
    },
  })
);

// Admin UI
app.use("/admin", express.static(path.join(ROOT, "admin")));

// Public portfolio (root static)
app.use(express.static(ROOT, { index: "index.html" }));

const cvUpload = multer({
  storage: multer.diskStorage({
    destination: CV_DIR,
    filename: (_req, file, cb) => {
      const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
      cb(null, `CV_${Date.now()}_${safe}`);
    },
  }),
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf")) {
      cb(null, true);
    } else {
      cb(new Error("CV must be a PDF file"));
    }
  },
  limits: { fileSize: 10 * 1024 * 1024 },
});

const certUpload = multer({
  storage: multer.diskStorage({
    destination: CERTS_DIR,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname) || (file.fieldname === "pdf" ? ".pdf" : ".png");
      const prefix = file.fieldname === "pdf" ? "cert_pdf" : "cert_img";
      cb(null, `${prefix}_${Date.now()}${ext}`);
    },
  }),
  fileFilter: (_req, file, cb) => {
    if (file.fieldname === "pdf") {
      if (file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf")) {
        return cb(null, true);
      }
      return cb(new Error("Certificate file must be a PDF"));
    }
    if (file.fieldname === "preview") {
      if (/^image\/(png|jpe?g|webp|gif)$/i.test(file.mimetype)) return cb(null, true);
      return cb(new Error("Optional cover image must be PNG, JPG, or WEBP"));
    }
    return cb(new Error("Unexpected file field"));
  },
  limits: { fileSize: 12 * 1024 * 1024 },
});

function removeUploadByUrl(fileUrl) {
  if (!fileUrl) return;
  const name = path.basename(fileUrl);
  const full = path.join(CERTS_DIR, name);
  if (name && fs.existsSync(full)) {
    try { fs.unlinkSync(full); } catch (_) {}
  }
}

// -------- Auth --------
app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  if (username === ADMIN_USERNAME && bcrypt.compareSync(String(password || ""), passwordHash)) {
    req.session.authenticated = true;
    req.session.username = username;
    return res.json({ ok: true, username });
  }
  return res.status(401).json({ error: "Invalid username or password" });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("anusha.sid");
    res.json({ ok: true });
  });
});

app.get("/api/me", (req, res) => {
  if (req.session && req.session.authenticated) {
    return res.json({ authenticated: true, username: req.session.username });
  }
  return res.json({ authenticated: false });
});

// -------- Public content --------
app.get("/api/content", (_req, res) => {
  const content = readContent();
  res.json(content);
});

// -------- Visitor tracking --------
app.post("/api/track", async (req, res) => {
  try {
    const result = await tracker.track(req, req.body || {});
    res.json(result);
  } catch (err) {
    console.error("Track error:", err);
    res.json({ ok: false });
  }
});

app.get("/api/analytics", requireAuth, (_req, res) => {
  res.json(tracker.getAnalytics());
});

// -------- CV management --------
app.post("/api/cv", requireAuth, (req, res) => {
  cvUpload.single("cv")(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: "No CV file uploaded" });

    const content = readContent();
    // Remove previous file if different
    if (content.cv && content.cv.filename) {
      const oldPath = path.join(CV_DIR, content.cv.filename);
      if (fs.existsSync(oldPath) && content.cv.filename !== req.file.filename) {
        try { fs.unlinkSync(oldPath); } catch (_) {}
      }
    }

    content.cv = {
      filename: req.file.filename,
      originalName: req.file.originalname,
      url: `/uploads/cv/${req.file.filename}`,
      updatedAt: new Date().toISOString(),
    };
    writeContent(content);
    res.json({ ok: true, cv: content.cv });
  });
});

app.delete("/api/cv", requireAuth, (req, res) => {
  const content = readContent();
  if (content.cv && content.cv.filename) {
    const oldPath = path.join(CV_DIR, content.cv.filename);
    if (fs.existsSync(oldPath)) {
      try { fs.unlinkSync(oldPath); } catch (_) {}
    }
  }
  content.cv = null;
  writeContent(content);
  res.json({ ok: true });
});

// -------- Certifications (PDF required, optional cover image) --------
app.post("/api/certifications", requireAuth, (req, res) => {
  certUpload.fields([
    { name: "pdf", maxCount: 1 },
    { name: "preview", maxCount: 1 },
  ])(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });

    const title = String(req.body.title || "").trim();
    const meta = String(req.body.meta || "").trim();
    const pdfFile = req.files?.pdf?.[0];
    const previewFile = req.files?.preview?.[0];

    if (!title) return res.status(400).json({ error: "Title is required" });
    if (!pdfFile) return res.status(400).json({ error: "Certificate PDF is required" });

    const content = readContent();
    const cert = {
      id: uuidv4(),
      title,
      meta,
      pdfUrl: `/uploads/certs/${pdfFile.filename}`,
      pdfName: pdfFile.originalname,
      previewUrl: previewFile ? `/uploads/certs/${previewFile.filename}` : null,
      updatedAt: new Date().toISOString(),
    };
    content.certifications = content.certifications || [];
    content.certifications.unshift(cert);
    writeContent(content);
    res.json({ ok: true, certification: cert });
  });
});

app.put("/api/certifications/:id", requireAuth, (req, res) => {
  certUpload.fields([
    { name: "pdf", maxCount: 1 },
    { name: "preview", maxCount: 1 },
  ])(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });

    const content = readContent();
    const idx = (content.certifications || []).findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: "Certification not found" });

    const current = content.certifications[idx];
    const title = String(req.body.title || current.title).trim();
    const meta = String(req.body.meta || current.meta || "").trim();
    const pdfFile = req.files?.pdf?.[0];
    const previewFile = req.files?.preview?.[0];

    if (pdfFile) {
      removeUploadByUrl(current.pdfUrl);
      current.pdfUrl = `/uploads/certs/${pdfFile.filename}`;
      current.pdfName = pdfFile.originalname;
    }

    if (previewFile) {
      removeUploadByUrl(current.previewUrl);
      current.previewUrl = `/uploads/certs/${previewFile.filename}`;
    }

    current.title = title;
    current.meta = meta;
    current.updatedAt = new Date().toISOString();
    content.certifications[idx] = current;
    writeContent(content);
    res.json({ ok: true, certification: current });
  });
});

app.delete("/api/certifications/:id", requireAuth, (req, res) => {
  const content = readContent();
  const idx = (content.certifications || []).findIndex((c) => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Certification not found" });

  const [removed] = content.certifications.splice(idx, 1);
  removeUploadByUrl(removed.pdfUrl);
  removeUploadByUrl(removed.previewUrl);
  writeContent(content);
  res.json({ ok: true });
});

// Block direct access to sensitive paths
app.use((req, res, next) => {
  const blocked = ["/server", "/data/content.json", "/.env", "/package.json"];
  if (blocked.some((b) => req.path.startsWith(b))) {
    return res.status(404).end();
  }
  next();
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || "Server error" });
});

app.listen(PORT, () => {
  console.log(`Portfolio running at http://localhost:${PORT}`);
  console.log(`Admin login at   http://localhost:${PORT}/admin`);
  console.log(`Username: ${ADMIN_USERNAME}`);
});
