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

// Video production API
const videoRoutes = require("./video");
app.use("/api/video", videoRoutes);

// Upload directory
const uploadDir = path.join(__dirname, "uploads");

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Generated movie directory
const generatedDir = path.join(
  __dirname,
  "public",
  "generated"
);

if (!fs.existsSync(generatedDir)) {
  fs.mkdirSync(generatedDir, { recursive: true });
}

// File upload configuration
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },

  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname);
    const uniqueName =
      Date.now() + "-" +
      Math.random().toString(36).substring(2, 10) +
      ext;

    cb(null, uniqueName);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 200 * 1024 * 1024
  }
});

// Serve uploaded files
app.use("/uploads", express.static(uploadDir));

// Serve generated MP4 movies
app.use("/generated", express.static(generatedDir));

// Frontend
const publicDir = path.join(__dirname, "public");
app.use(express.static(publicDir));

// Root health check
app.get("/health", (req, res) => {
  res.json({
    success: true,
    status: "ok",
    app: "AI MOVIE GENERATOR PRO"
  });
});

// API health check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    status: "online",
    app: "AI MOVIE GENERATOR PRO",
    version: "1.2.0",
    videoAPI: "connected",
    uploadAPI: "connected",
    ffmpegAPI: "available"
  });
});

// Project API
app.post("/api/project", (req, res) => {
  const {
    title,
    script,
    duration,
    genre,
    characters,
    aspectRatio,
    language,
    visualStyle
  } = req.body;

  if (!script || !script.trim()) {
    return res.status(400).json({
      success: false,
      error: "Script is required"
    });
  }

  const movieDuration = Number(duration || 5);

  if (![5, 10].includes(movieDuration)) {
    return res.status(400).json({
      success: false,
      error: "Duration must be 5 or 10 minutes"
    });
  }

  res.json({
    success: true,
    message: "Movie project received",
    project: {
      title: title || "Untitled Movie",
      duration: movieDuration,
      genre: genre || "Romance",
      script,
      characters: characters || "",
      aspectRatio: aspectRatio || "16:9",
      language: language || "Myanmar",
      visualStyle: visualStyle || "Cinematic",
      createdAt: new Date().toISOString()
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
    size: req.file.size,
    url: "/uploads/" + req.file.filename
  });
});

// Upload multiple scene images
app.post(
  "/api/upload-scenes",
  upload.array("images", 100),
  (req, res) => {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        error: "No scene images uploaded"
      });
    }

    const files = req.files.map((file) => ({
      filename: file.filename,
      originalName: file.originalname,
      size: file.size,
      url: "/uploads/" + file.filename
    }));

    res.json({
      success: true,
      total: files.length,
      files
    });
  }
);

// Error handling
app.use((err, req, res, next) => {
  console.error("Server error:", err.message);

  res.status(err.status || 500).json({
    success: false,
    error: err.message || "Internal server error"
  });
});

// Start server
app.listen(PORT, "0.0.0.0", () => {
  console.log(
    "AI MOVIE GENERATOR PRO running on port " + PORT
  );
});
