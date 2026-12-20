const express = require("express");
const router = express.Router();

const jobs = new Map();

// Create video production job
router.post("/generate", (req, res) => {
  const { title, scenes, duration, aspectRatio } = req.body;

  if (!title || !Array.isArray(scenes) || scenes.length === 0) {
    return res.status(400).json({
      success: false,
      error: "Title and scenes are required"
    });
  }

  const id = Date.now().toString();

  const job = {
    id,
    title,
    duration: duration || 5,
    aspectRatio: aspectRatio || "16:9",
    scenes,
    status: "queued",
    progress: 0,
    videoUrl: null,
    message: "Waiting for video provider connection"
  };

  jobs.set(id, job);

  res.status(202).json({
    success: true,
    job
  });
});

// Check production status
router.get("/status/:id", (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({
      success: false,
      error: "Job not found"
    });
  }

  res.json({
    success: true,
    job
  });
});

module.exports = router;
