const express = require("express");
const router = express.Router();
const fs = require("fs");
const path = require("path");
const { GoogleGenAI } = require("@google/genai");
const { execFile } = require("child_process");
const util = require("util");

const execFileAsync = util.promisify(execFile);

const jobs = new Map();

const OUTPUT_DIR = path.join(__dirname, "generated");
const TEMP_DIR = path.join(__dirname, "video_temp");

fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.mkdirSync(TEMP_DIR, { recursive: true });

const MODEL =
  process.env.VEO_MODEL || "veo-3.1-fast-generate-001";

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getAI() {
  if (!process.env.GOOGLE_CLOUD_PROJECT) {
    throw new Error("GOOGLE_CLOUD_PROJECT is missing");
  }

  return new GoogleGenAI({
    vertexai: true,
    project: process.env.GOOGLE_CLOUD_PROJECT,
    location: process.env.GOOGLE_CLOUD_LOCATION || "global"
  });
}

async function generateScene(ai, prompt, aspectRatio, scenePath) {
  let operation = await ai.models.generateVideos({
    model: MODEL,
    source: {
      prompt
    },
    config: {
      aspectRatio,
      durationSeconds: 8,
      numberOfVideos: 1
    }
  });

  while (!operation.done) {
    await delay(15000);

    operation = await ai.operations.get({
      operation
    });
  }

  if (operation.error) {
    throw new Error(JSON.stringify(operation.error));
  }

  const videos = operation.response?.generatedVideos;

  if (!videos || videos.length === 0) {
    throw new Error("No generated video returned");
  }

  await ai.files.download({
    file: videos[0].video,
    downloadPath: scenePath
  });

  if (!fs.existsSync(scenePath)) {
    throw new Error("Generated scene file not found");
  }

  return scenePath;
}

async function renderMovie(job) {
  try {
    job.status = "processing";
    job.message = "Connecting to Google Veo...";
    job.progress = 1;

    const ai = getAI();

    const sceneFiles = [];

    for (let i = 0; i < job.scenes.length; i++) {
      const scene = job.scenes[i];

      const prompt =
        typeof scene === "string"
          ? scene
          : scene.prompt || scene.description || "";

      if (!prompt.trim()) {
        throw new Error(`Scene ${i + 1} has no prompt`);
      }

      job.message = `Generating scene ${i + 1} of ${job.scenes.length}`;
      job.progress = Math.round(
        ((i + 1) / job.scenes.length) * 80
      );

      const scenePath = path.join(
        TEMP_DIR,
        `${job.id}_scene_${i + 1}.mp4`
      );

      await generateScene(
        ai,
        prompt,
        job.aspectRatio,
        scenePath
      );

      sceneFiles.push(scenePath);
    }

    job.message = "Combining scenes into final MP4...";
    job.progress = 85;

    const listPath = path.join(
      TEMP_DIR,
      `${job.id}_list.txt`
    );

    const listContent = sceneFiles
      .map(file => `file '${file.replace(/'/g, "'\\''")}'`)
      .join("\n");

    fs.writeFileSync(listPath, listContent);

    const outputPath = path.join(
      OUTPUT_DIR,
      `${job.id}.mp4`
    );

    await execFileAsync("ffmpeg", [
      "-y",
      "-f", "concat",
      "-safe", "0",
      "-i", listPath,
      "-c", "copy",
      outputPath
    ]);

    job.status = "completed";
    job.progress = 100;
    job.videoUrl = `/generated/${job.id}.mp4`;
    job.message = "Movie completed successfully";

  } catch (error) {
    job.status = "failed";
    job.message = error.message;
    console.error("Movie generation failed:", error);

  } finally {
    job.updatedAt = new Date().toISOString();
  }
}

// Create movie generation job
router.post("/generate", (req, res) => {
  const {
    title,
    scenes,
    duration,
    aspectRatio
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
    duration: duration || 5,
    aspectRatio: aspectRatio || "16:9",
    scenes,
    status: "queued",
    progress: 0,
    videoUrl: null,
    message: "Job created",
    createdAt: new Date().toISOString()
  };

  jobs.set(id, job);

  res.status(202).json({
    success: true,
    job
  });

  renderMovie(job);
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
