const express = require("express");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const ffmpegPath = require("ffmpeg-static");

const router = express.Router();

const jobs = new Map();

// Correct upload and output folders
const uploadDir = path.join(__dirname, "uploads");
const outputDir = path.join(__dirname, "public", "generated");

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// Generate Movie MP4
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
        error: "Please upload Scene Images first."
      });
    }

    const movieDuration = Number(duration) === 10 ? 600 : 300;

    const id = Date.now().toString();

    const outputFile = path.join(
      outputDir,
      `movie-${id}.mp4`
    );

    const listFile = path.join(
      outputDir,
      `images-${id}.txt`
    );

    // Check image files
    const imagePaths = [];

    for (const image of images) {
      const imageName = path.basename(String(image));

      const imagePath = path.join(
        uploadDir,
        imageName
      );

      if (!fs.existsSync(imagePath)) {
        return res.status(404).json({
          success: false,
          error: "Image file not found",
          details: imageName,
          expectedPath: imagePath
        });
      }

      imagePaths.push(imagePath);
    }

    // Check optional audio
    let audioPath = null;

    if (audio) {
      const audioName = path.basename(String(audio));

      audioPath = path.join(uploadDir, audioName);

      if (!fs.existsSync(audioPath)) {
        return res.status(404).json({
          success: false,
          error: "Audio file not found",
          details: audioName
        });
      }
    }

    // Create FFmpeg image list
    const secondsPerImage =
      movieDuration / imagePaths.length;

    let listContent = "";

    for (const imagePath of imagePaths) {
      const safePath = imagePath.replace(/'/g, "'\\''");

      listContent += `file '${safePath}'\n`;
      listContent += `duration ${secondsPerImage}\n`;
    }

    // Repeat final image to keep duration correct
    const lastImage = imagePaths[imagePaths.length - 1]
      .replace(/'/g, "'\\''");

    listContent += `file '${lastImage}'\n`;

    fs.writeFileSync(
      listFile,
      listContent,
      "utf8"
    );

    const isPortrait = aspectRatio === "9:16";

    const width = isPortrait ? 720 : 1280;
    const height = isPortrait ? 1280 : 720;

    const ffmpegArgs = [
      "-y",

      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listFile,

      "-vf",
      `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24`,

      "-c:v",
      "libx264",

      "-preset",
      "ultrafast",

      "-pix_fmt",
      "yuv420p",

      "-t",
      String(movieDuration)
    ];

    if (audioPath) {
      ffmpegArgs.push(
        "-i",
        audioPath,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-shortest"
      );
    } else {
      ffmpegArgs.push("-an");
    }

    ffmpegArgs.push(
      "-movflags",
      "+faststart",
      outputFile
    );

    const job = {
      id,
      title: title || "AI Movie",
      status: "rendering",
      duration: movieDuration,
      aspectRatio: aspectRatio || "16:9",
      createdAt: new Date().toISOString()
    };

    jobs.set(id, job);

    const ffmpeg = spawn(
      ffmpegPath,
      ffmpegArgs
    );

    let errorOutput = "";

    ffmpeg.stderr.on("data", (data) => {
      errorOutput += data.toString();
    });

    ffmpeg.on("error", (error) => {
      jobs.set(id, {
        ...job,
        status: "failed",
        error: error.message
      });

      try {
        fs.unlinkSync(listFile);
      } catch (_) {}
    });

    ffmpeg.on("close", (code) => {
      try {
        fs.unlinkSync(listFile);
      } catch (_) {}

      if (code !== 0) {
        jobs.set(id, {
          ...job,
          status: "failed",
          error: errorOutput.slice(-2000)
        });

        return;
      }

      jobs.set(id, {
        ...job,
        status: "completed",
        videoUrl: `/generated/movie-${id}.mp4`
      });
    });

    return res.json({
      success: true,
      message: "Movie rendering started",
      jobId: id,
      title: title || "AI Movie",
      duration: movieDuration,
      aspectRatio: aspectRatio || "16:9",
      videoUrl: `/generated/movie-${id}.mp4`,
      downloadUrl: `/generated/movie-${id}.mp4`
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
