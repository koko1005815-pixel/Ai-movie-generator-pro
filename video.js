const express = require("express");
const router = express.Router();

const jobs = new Map();

// Create movie production job
router.post("/generate", async (req, res) => {
  try {
    const {
      title,
      scenes,
      duration,
      aspectRatio,
      language,
      visualStyle
    } = req.body;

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
      duration: duration || 10,
      aspectRatio: aspectRatio || "16:9",
      language: language || "English",
      visualStyle: visualStyle || "Cinematic",
      scenes: scenes.map((scene, index) => ({
        sceneNumber: index + 1,
        prompt:
          typeof scene === "string"
            ? scene
            : scene.prompt || scene.description || "",
        status: "pending",
        videoUrl: null
      })),
      totalScenes: scenes.length,
      completedScenes: 0,
      progress: 0,
      status: "queued",
      videoUrl: null,
      error: null,
      createdAt: new Date().toISOString(),
      message: "Movie production job created"
    };

    jobs.set(id, job);

    return res.status(202).json({
      success: true,
      message: "Movie production job created",
      job
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Get production job status
router.get("/status/:id", (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({
      success: false,
      error: "Job not found"
    });
  }

  return res.json({
    success: true,
    job
  });
});

// Get all production jobs
router.get("/jobs", (req, res) => {
  return res.json({
    success: true,
    total: jobs.size,
    jobs: Array.from(jobs.values())
  });
});

// Delete production job
router.delete("/jobs/:id", (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({
      success: false,
      error: "Job not found"
    });
  }

  jobs.delete(req.params.id);

  return res.json({
    success: true,
    message: "Production job deleted"
  });
});

// Health check
router.get("/health", (req, res) => {
  return res.json({
    success: true,
    service: "AI Movie Production API",
    status: "online",
    providerConfigured: !!process.env.VIDEO_PROVIDER_URL,
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
