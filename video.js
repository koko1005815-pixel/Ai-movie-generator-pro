const express = require("express");
const router = express.Router();

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ffmpegPath = require("ffmpeg-static");

const jobs = new Map();

const UPLOAD_DIR = path.join(__dirname, "server", "uploads");
const OUTPUT_DIR = path.join(__dirname, "public", "generated");

if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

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

// Render uploaded images into MP4 movie
router.post("/render", async (req, res) => {
  try {
    const {
      title,
      images,
      duration,
      aspectRatio,
      audio
    } = req.body;

    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({
        success: false,
        error: "Please provide uploaded image filenames"
      });
    }

    const movieDuration = Number(duration);

    if (![5, 10].includes(movieDuration)) {
      return res.status(400).json({
        success: false,
        error: "Duration must be 5 or 10 minutes"
      });
    }

    const imagePaths = images.map((filename) => {
      const safeName = path.basename(filename);
      return path.join(UPLOAD_DIR, safeName);
    });

    for (const imagePath of imagePaths) {
      if (!fs.existsSync(imagePath)) {
        return res.status(400).json({
          success: false,
          error: "Image file not found: " + path.basename(imagePath)
        });
      }
    }

    let audioPath = null;

    if (audio) {
      audioPath = path.join(UPLOAD_DIR, path.basename(audio));

      if (!fs.existsSync(audioPath)) {
        return res.status(400).json({
          success: false,
          error: "Audio file not found"
        });
      }
    }

    const id = Date.now().toString();

    const outputFile = path.join(
      OUTPUT_DIR,
      `movie-${id}.mp4`
    );

    const listFile = path.join(
      OUTPUT_DIR,
      `images-${id}.txt`
    );

    const totalSeconds = movieDuration * 60;
    const secondsPerImage = totalSeconds / imagePaths.length;

    let concatText = "";

    for (const imagePath of imagePaths) {
      const escapedPath = imagePath.replace(/\\/g, "/").replace(/'/g, "'\\''");

      concatText += `file '${escapedPath}'\n`;
      concatText += `duration ${secondsPerImage}\n`;
    }

    const lastImage = imagePaths[imagePaths.length - 1]
      .replace(/\\/g, "/")
      .replace(/'/g, "'\\''");

    concatText += `file '${lastImage}'\n`;

    fs.writeFileSync(listFile, concatText);

    const isPortrait = aspectRatio === "9:16";

    const width = isPortrait ? 720 : 1280;
    const height = isPortrait ? 1280 : 720;

    const videoFilter =
      `scale=${width}:${height}:force_original_aspect_ratio=increase,` +
      `crop=${width}:${height},` +
      `zoompan=z='min(zoom+0.0005,1.15)':d=1:` +
      `s=${width}x${height}:fps=25,` +
      `format=yuv420p`;

    const args = [
      "-y",
      "-f", "concat",
      "-safe", "0",
      "-i", listFile
    ];

    if (audioPath) {
      args.push("-i", audioPath);
    }

    args.push(
      "-vf", videoFilter,
      "-t", String(totalSeconds),
      "-r", "25",
      "-c:v", "libx264",
      "-preset", "ultrafast",
      "-pix_fmt", "yuv420p"
    );

    if (audioPath) {
      args.push(
        "-map", "0:v:0",
        "-map", "1:a:0",
        "-c:a", "aac",
        "-b:a", "128k",
        "-shortest"
      );
    } else {
      args.push("-an");
    }

    args.push("-movflags", "+faststart", outputFile);

    const ffmpeg = spawn(ffmpegPath, args);

    let errorOutput = "";

    ffmpeg.stderr.on("data", (data) => {
      errorOutput += data.toString();
    });

    ffmpeg.on("error", (error) => {
      try {
        fs.unlinkSync(listFile);
      } catch (_) {}

      return res.status(500).json({
        success: false,
        error: "FFmpeg failed: " + error.message
      });
    });

    ffmpeg.on("close", (code) => {
      try {
        fs.unlinkSync(listFile);
      } catch (_) {}

      if (code !== 0) {
        return res.status(500).json({
          success: false,
          error: "Movie rendering failed",
          details: errorOutput.slice(-2000)
        });
      }

      return res.json({
        success: true,
        message: "MP4 movie created successfully",
        title: title || "AI Movie",
        duration: movieDuration,
        aspectRatio: aspectRatio || "16:9",
        videoUrl: `/generated/movie-${id}.mp4`,
        downloadUrl: `/generated/movie-${id}.mp4`
      });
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
    ffmpegConfigured: !!ffmpegPath,
    providerConfigured: !!process.env.VIDEO_PROVIDER_URL,
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
