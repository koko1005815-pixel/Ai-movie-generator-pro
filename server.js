const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true }));

// Upload directory
const uploadDir = path.join(__dirname, "uploads");

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// File upload
const upload = multer({
  dest: uploadDir,
  limits: {
    fileSize: 200 * 1024 * 1024
  }
});

// Frontend static files
const publicDir = path.join(__dirname, "public");
app.use(express.static(publicDir));

// Backend health checks
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    app: "AI MOVIE GENERATOR PRO"
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    app: "AI MOVIE GENERATOR PRO",
    version: "1.0.0"
  });
});

// Project API
app.post("/api/project", (req, res) => {
  const { title, script, duration, genre } = req.body;

  if (!script) {
    return res.status(400).json({
      success: false,
      error: "Script is required"
    });
  }

  res.json({
    success: true,
    message: "Project received",
    project: {
      title: title || "Untitled Movie",
      duration: duration || 5,
      genre: genre || "Romance",
      script
    }
  });
});

// Image and file upload API
app.post("/api/upload", upload.single("file"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      error: "No file uploaded"
    });
  }

  res.json({
    success: true,
    filename: req.file.filename,
    originalName: req.file.originalname,
    size: req.file.size
  });
});

// Start server
app.listen(PORT, "0.0.0.0", () => {
  console.log(
    `AI Movie Generator Pro running on port ${PORT}`
  );
});
