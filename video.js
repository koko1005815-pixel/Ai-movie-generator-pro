const express = require("express");
const fs = require("fs");
const path = require("path");
const { GoogleGenAI } = require("@google/genai");

const router = express.Router();
const jobs = new Map();

const outputDir = path.join(__dirname, "public", "generated");
fs.mkdirSync(outputDir, { recursive: true });

const apiKey = process.env.GEMINI_API_KEY;
const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

// Generate AI motion video
router.post("/ai-video", async (req, res) => {
  try {
    const { prompt, title, aspectRatio } = req.body;

    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({
        success: false,
        error: "Please enter a video prompt."
      });
    }

    if (!ai) {
      return res.status(500).json({
        success: false,
        error: "GEMINI_API_KEY is missing on Render."
      });
    }

    const id = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const job = {
      id,
      title: title || "AI Movie Scene",
      status: "generating",
      prompt,
      createdAt: new Date().toISOString()
    };

    jobs.set(id, job);

    const operation = await ai.models.generateVideos({
      model: "veo-3.1-fast-generate-001",
      prompt: prompt,
      config: {
        aspectRatio: aspectRatio === "9:16" ? "9:16" : "16:9",
        numberOfVideos: 1
      }
    });

    jobs.set(id, {
      ...job,
      status: "submitted",
      operationName: operation.name,
      operation
    });

    return res.json({
      success: true,
      message: "AI video generation started.",
      jobId: id,
      status: "submitted"
    });

  } catch (error) {
    console.error("AI VIDEO ERROR:", error);

    return res.status(500).json({
      success: false,
      error: error.message || "AI video generation failed."
    });
  }
});

// Check AI video status
router.get("/ai-video-status/:id", async (req, res) => {
  try {
    const job = jobs.get(req.params.id);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: "Job not found."
      });
    }

    if (!ai || !job.operation) {
      return res.json({
        success: true,
        job
      });
    }

    const operation = await ai.operations.get({
      operation: job.operation
    });

    const updatedJob = {
      ...job,
      status: operation.done ? "completed" : "processing",
      operation
    };

    if (operation.done) {
      const generatedVideo =
        operation.response?.generatedVideos?.[0]?.video;

      updatedJob.video = generatedVideo || null;
    }

    jobs.set(job.id, updatedJob);

    return res.json({
      success: true,
      job: updatedJob
    });

  } catch (error) {
    console.error("VIDEO STATUS ERROR:", error);

    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Health check
router.get("/health", (req, res) => {
  res.json({
    success: true,
    service: "AI Movie Generator",
    status: "online",
    aiVideoConfigured: !!apiKey,
    model: "veo-3.1-fast-generate-001",
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
