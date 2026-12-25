const express = require("express");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const ffmpegPath = require("ffmpeg-static");

const router = express.Router();
const jobs = new Map();

const uploadDir = path.join(__dirname, "uploads");
const outputDir = path.join(__dirname, "public", "generated");

fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(outputDir, { recursive: true });

function safeFilename(name) {
  return path.basename(String(name || ""));
}

function fileExists(file) {
  try {
    return fs.existsSync(file) && fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

// Render MP4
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

    if (!ffmpegPath || !fileExists(ffmpegPath)) {
      return res.status(500).json({
        success: false,
        error: "FFmpeg is not installed correctly."
      });
    }

    const movieDuration = Number(duration) === 10 ? 600 : 300;
    const id = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const outputFile = path.join(outputDir, `movie-${id}.mp4`);
    const tempFile = path.join(outputDir, `movie-${id}-temp.mp4`);
    const listFile = path.join(outputDir, `images-${id}.txt`);

    const imagePaths = [];

    for (const image of images) {
      const imageName = safeFilename(image);
      const imagePath = path.join(uploadDir, imageName);

      if (!fileExists(imagePath)) {
        return res.status(404).json({
          success: false,
          error: "Image file not found",
          details: imageName,
          expectedPath: imagePath
        });
      }

      imagePaths.push(imagePath);
    }

    let audioPath = null;

    if (audio) {
      audioPath = path.join(uploadDir, safeFilename(audio));

      if (!fileExists(audioPath)) {
        return res.status(404).json({
          success: false,
          error: "Audio file not found",
          details: safeFilename(audio)
        });
      }
    }

    const secondsPerImage = movieDuration / imagePaths.length;

    let listContent = "";

    for (const imagePath of imagePaths) {
      const safePath = imagePath.replace(/'/g, "'\\''");
      listContent += `file '${safePath}'\n`;
      listContent += `duration ${secondsPerImage}\n`;
    }

    const lastImage = imagePaths[imagePaths.length - 1]
      .replace(/'/g, "'\\''");

    listContent += `file '${lastImage}'\n`;

    fs.writeFileSync(listFile, listContent, "utf8");

    const portrait = aspectRatio === "9:16";
    const width = portrait ? 720 : 1280;
    const height = portrait ? 1280 : 720;

    const ffmpegArgs = [
      "-y",
      "-f", "concat",
      "-safe", "0",
      "-i", listFile
    ];

    if (audioPath) {
      ffmpegArgs.push("-i", audioPath);
    }

    ffmpegArgs.push(
      "-vf",
      `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24`,
      "-t", String(movieDuration),
      "-c:v", "libx264",
      "-preset", "ultrafast",
      "-pix_fmt", "yuv420p"
    );

    if (audioPath) {
      ffmpegArgs.push(
        "-map", "0:v:0",
        "-map", "1:a:0",
        "-c:a", "aac",
        "-b:a", "128k",
        "-af", "apad",
        "-t", String(movieDuration)
      );
    } else {
      ffmpegArgs.push("-an");
    }

    ffmpegArgs.push(
      "-movflags", "+faststart",
      tempFile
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

    const ffmpeg = spawn(ffmpegPath, ffmpegArgs);

    let errorOutput = "";

    ffmpeg.stderr.on("data", data => {
      errorOutput += data.toString();

      // Avoid unlimited memory usage
      if (errorOutput.length > 10000) {
        errorOutput = errorOutput.slice(-10000);
      }
    });

    ffmpeg.on("error", error => {
      cleanup();

      jobs.set(id, {
        ...job,
        status: "failed",
        error: error.message
      });

      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          error: "FFmpeg could not start",
          details: error.message
        });
      }
    });

    function cleanup() {
      try {
        if (fs.existsSync(listFile)) fs.unlinkSync(listFile);
      } catch (_) {}

      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch (_) {}
    }

    ffmpeg.on("close", code => {
      try {
        if (fs.existsSync(listFile)) fs.unlinkSync(listFile);
      } catch (_) {}

      if (code !== 0 || !fileExists(tempFile)) {
        try {
          if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch (_) {}

        jobs.set(id, {
          ...job,
          status: "failed",
          error: errorOutput.slice(-3000)
        });

        if (!res.headersSent) {
          return res.status(500).json({
            success: false,
            error: "Movie rendering failed",
            details: errorOutput.slice(-3000)
          });
        }

        return;
      }

      const fileSize = fs.statSync(tempFile).size;

      if (fileSize < 10000) {
        try {
          fs.unlinkSync(tempFile);
        } catch (_) {}

        jobs.set(id, {
          ...job,
          status: "failed",
          error: "MP4 file is too small"
        });

        if (!res.headersSent) {
          return res.status(500).json({
            success: false,
            error: "Generated MP4 file is invalid"
          });
        }

        return;
      }

      try {
        fs.renameSync(tempFile, outputFile);
      } catch (error) {
        jobs.set(id, {
          ...job,
          status: "failed",
          error: error.message
        });

        if (!res.headersSent) {
          return res.status(500).json({
            success: false,
            error: "Could not save rendered MP4",
            details: error.message
          });
        }

        return;
      }

      const videoUrl = `/generated/movie-${id}.mp4`;

      jobs.set(id, {
        ...job,
        status: "completed",
        videoUrl,
        fileSize
      });

      if (!res.headersSent) {
        return res.json({
          success: true,
          message: "MP4 movie created successfully",
          title: title || "AI Movie",
          duration: movieDuration,
          aspectRatio: aspectRatio || "16:9",
          videoUrl,
          downloadUrl: videoUrl,
          fileSize
        });
      }
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Check job status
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

// Get all jobs
router.get("/jobs", (req, res) => {
  res.json({
    success: true,
    total: jobs.size,
    jobs: Array.from(jobs.values())
  });
});

// Delete job
router.delete("/jobs/:id", (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({
      success: false,
      error: "Job not found"
    });
  }

  jobs.delete(req.params.id);

  res.json({
    success: true,
    message: "Production job deleted"
  });
});

// Health check
router.get("/health", (req, res) => {
  res.json({
    success: true,
    service: "AI Movie Production API",
    status: "online",
    ffmpegConfigured: !!ffmpegPath,
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
