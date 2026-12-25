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

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Generate AI Video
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

    const id = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const safeTitle = (title || "AI Movie Scene")
      .replace(/[^a-zA-Z0-9-_]/g, "_")
      .substring(0, 50);

    const filename = `${id}.mp4`;

    const job = {
      id,
      title: safeTitle,
      prompt,
      status: "queued",
      progress: "Waiting for AI...",
      videoUrl: null,
      downloadUrl: null,
      error: null,
      createdAt: new Date().toISOString()
    };

    jobs.set(id, job);

    // Return job ID immediately.
    res.json({
      success: true,
      jobId: id,
      status: "queued",
      message: "Video generation started."
    });

    // Run generation in background.
    (async () => {
      try {
        jobs.set(id, {
          ...job,
          status: "generating",
          progress: "AI is generating your video..."
        });

        let operation = await ai.models.generateVideos({
          model: "veo-3.1-fast-generate-001",
          prompt: prompt,
          config: {
            numberOfVideos: 1,
            aspectRatio: aspectRatio === "9:16" ? "9:16" : "16:9"
          }
        });

        // Poll generation status.
        while (!operation.done) {
          await sleep(10000);

          operation = await ai.operations.get({
            operation: operation
          });

          jobs.set(id, {
            ...jobs.get(id),
            status: "generating",
            progress: "Waiting for AI video to finish..."
          });
        }

        if (operation.error) {
          throw new Error(
            operation.error.message || "AI video generation failed."
          );
        }

        const generatedVideo =
          operation.response?.generatedVideos?.[0]?.video;

        if (!generatedVideo || !generatedVideo.uri) {
          throw new Error("AI did not return a video file.");
        }

        jobs.set(id, {
          ...jobs.get(id),
          status: "downloading",
          progress: "Downloading generated MP4..."
        });

        const videoUri = generatedVideo.uri;

        const separator = videoUri.includes("?") ? "&" : "?";

        const downloadUrl =
          `${videoUri}${separator}key=${encodeURIComponent(apiKey)}`;

        const response = await fetch(downloadUrl);

        if (!response.ok) {
          throw new Error(
            `Video download failed: HTTP ${response.status}`
          );
        }

        const buffer = Buffer.from(
          await response.arrayBuffer()
        );

        const filePath = path.join(outputDir, filename);

        fs.writeFileSync(filePath, buffer);

        const videoUrl = `/generated/${filename}`;

        jobs.set(id, {
          ...jobs.get(id),
          status: "completed",
          progress: "Video generated successfully.",
          videoUrl,
          downloadUrl: videoUrl,
          fileSize: buffer.length,
          completedAt: new Date().toISOString()
        });

      } catch (error) {
        console.error("AI VIDEO JOB ERROR:", error);

        jobs.set(id, {
          ...jobs.get(id),
          status: "failed",
          progress: "Video generation failed.",
          error: error.message || "Unknown AI video error."
        });
      }
    })();

  } catch (error) {
    console.error("AI VIDEO ERROR:", error);

    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        error: error.message || "AI video generation failed."
      });
    }
  }
});

// Check Video Job Status
router.get("/ai-video-status/:id", (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({
      success: false,
      error: "Job not found."
    });
  }

  return res.json({
    success: true,
    job
  });
});

// Health Check
router.get("/health", (req, res) => {
  res.json({
    success: true,
    service: "AI Movie Generator Pro",
    status: "online",
    aiVideoConfigured: !!apiKey,
    model: "veo-3.1-fast-generate-001",
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
