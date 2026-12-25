const express = require("express");
const fs = require("fs");
const path = require("path");
const { GoogleGenAI } = require("@google/genai");

const router = express.Router();

const jobs = new Map();

const outputDir = path.join(__dirname, "public", "generated");

fs.mkdirSync(outputDir, { recursive: true });

const apiKey = process.env.GEMINI_API_KEY;

const ai = apiKey
  ? new GoogleGenAI({ apiKey })
  : null;

// Generate one AI motion video
router.post("/ai-video", async (req, res) => {
  try {
    const {
      prompt,
      title,
      aspectRatio
    } = req.body;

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

    const id =
      `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const job = {
      id,
      title: title || "AI Movie Scene",
      status: "generating",
      prompt,
      createdAt: new Date().toISOString()
    };

    jobs.set(id, job);

    // Submit video generation request
    const interaction = await ai.interactions.create({
      model: "gemini-omni-1.2-flash",
      input: prompt,
      response_format: {
        type: "video",
        duration: "8s",
        resolution: "720p",
        aspect_ratio: aspectRatio === "9:16"
          ? "9:16"
          : "16:9"
      }
    });

    jobs.set(id, {
      ...job,
      status: interaction.status || "submitted",
      interactionId: interaction.id
    });

    return res.json({
      success: true,
      message: "AI video generation request submitted.",
      jobId: id,
      interactionId: interaction.id,
      status: interaction.status || "submitted"
    });

  } catch (error) {
    console.error("AI VIDEO ERROR:", error);

    return res.status(500).json({
      success: false,
      error: error.message || "AI video generation failed."
    });
  }
});

// Check AI video job status
router.get("/ai-video-status/:id", async (req, res) => {
  try {
    const job = jobs.get(req.params.id);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: "Job not found."
      });
    }

    if (!ai || !job.interactionId) {
      return res.json({
        success: true,
        job
      });
    }

    const interaction = await ai.interactions.get(
      job.interactionId
    );

    const updatedJob = {
      ...job,
      status: interaction.status,
      interaction
    };

    jobs.set(job.id, updatedJob);

    return res.json({
      success: true,
      job: updatedJob
    });

  } catch (error) {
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
    model: "gemini-omni-1.2-flash",
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
