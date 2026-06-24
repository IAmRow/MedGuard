const express = require("express");
const router = express.Router();
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const { promisify } = require('util');
const writeFile = promisify(fs.writeFile);
const unlink = promisify(fs.unlink);
const mkdir = promisify(fs.mkdir);

const MAX_BUFFER_SIZE = 50 * 1024 * 1024; // 50MB
const AI_TIMEOUT = 600000; // 10 minutes for DICOM (many slices)

// ==================== HELPERS ====================

function isDicomFile(filename) {
  if (!filename) return false;
  const lower = filename.toLowerCase();
  return lower.endsWith('.dcm') || lower.endsWith('.dicom') || lower.startsWith('dicom_folders/');
}

// Global progress store for active analyses
const progressStore = {};

function spawnPython(pythonExec, args, cwd) {
  return spawn(pythonExec, args, {
    maxBuffer: MAX_BUFFER_SIZE,
    cwd
  });
}

async function runPythonScript(pythonExec, scriptPath, inputPath, outputPath, cwd, onProgress) {
  return new Promise((resolve, reject) => {
    const proc = spawnPython(pythonExec, ["-u", scriptPath, inputPath, outputPath], cwd);
    let stderr = '';
    let killed = false;

    const timer = setTimeout(() => {
      killed = true;
      proc.kill('SIGTERM');
      setTimeout(() => { if (!proc.killed) proc.kill('SIGKILL'); }, 5000);
    }, AI_TIMEOUT);

    let stdoutBuffer = '';
    proc.stdout.on('data', (d) => {
      process.stdout.write(d);
      if (onProgress) {
        stdoutBuffer += d.toString();
        const lines = stdoutBuffer.split('\n');
        stdoutBuffer = lines.pop(); // keep partial last line
        for (const line of lines) {
          const match = line.match(/PROGRESS:(\d+)\/(\d+)/);
          if (match) {
            const current = parseInt(match[1], 10);
            const total = parseInt(match[2], 10);
            onProgress(current, total);
          }
        }
      }
    });

    let stderrBuffer = '';
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
      process.stderr.write(d);
      if (onProgress) {
        stderrBuffer += d.toString();
        const lines = stderrBuffer.split('\n');
        stderrBuffer = lines.pop(); // keep partial last line
        for (const line of lines) {
          const match = line.match(/PROGRESS:(\d+)\/(\d+)/);
          if (match) {
            const current = parseInt(match[1], 10);
            const total = parseInt(match[2], 10);
            onProgress(current, total);
          }
        }
      }
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (killed) return reject(new Error("AI analysis timed out"));
      if (code !== 0) return reject(new Error(`AI process exited with code ${code}\n${stderr}`));
      resolve();
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`Failed to start AI process: ${err.message}`));
    });
  });
}

// ==================== GET DICOM FRAME ====================
router.get('/dicom-frame/:patientId/:frameIdx', (req, res) => {
  const { patientId, frameIdx } = req.params;
  const frameStr = String(frameIdx).padStart(4, '0');
  const filename = `frame_${frameStr}.jpg`;
  const framePath = path.join(__dirname, '..', 'uploads', 'dicom_frames', patientId, filename);

  if (!fs.existsSync(framePath)) {
    return res.status(404).send('Frame not found');
  }

  res.sendFile(framePath);
});

// ==================== DICOM ANALYSIS ROUTE ====================

router.post("/analyze/:patientId", async (req, res) => {
  let tempInputPath = null;
  let tempOutputPath = null;

  try {
    const Patient = require("../models/Patient");
    const patient = await Patient.findById(req.params.patientId);
    if (!patient) return res.status(404).json({ error: "Patient not found" });
    if (!patient.lastScan) return res.status(400).json({ error: "No CT scan uploaded for this patient" });

    const scanFilename = patient.lastScan;
    const uploadsDir = path.join(__dirname, "..", "uploads");
    const filePath = path.join(uploadsDir, scanFilename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "Scan file not found on server" });
    }

    const tempDir = path.join(uploadsDir, "temp");
    await mkdir(tempDir, { recursive: true });
    const timestamp = Date.now();
    const pid = req.params.patientId;

    tempInputPath  = path.join(tempDir, `ai_input_${pid}_${timestamp}.json`);
    tempOutputPath = path.join(tempDir, `ai_output_${pid}_${timestamp}.json`);

    const pythonExec = path.join(__dirname, "..", "..", ".venv", "Scripts", "python.exe");

    // Initialize progress store
    progressStore[pid] = { current: 0, total: 0, status: 'processing' };
    
    // Set initial database status
    await Patient.findByIdAndUpdate(pid, {
      $set: {
        status: 'pending',
        aiProgress: { current: 0, total: 0, status: 'processing' }
      }
    });

    if (req.app && req.app.broadcastUpdate) {
      req.app.broadcastUpdate({
        type: 'patient_updated',
        patientId: pid,
        timestamp: Date.now(),
        updateType: 'ai_analysis_started'
      });
    }

    // ==================== DICOM BRANCH ====================
    if (isDicomFile(scanFilename)) {
      console.log("🔬 DICOM file detected — running new 6models DICOM pipeline");

      const dicomScriptPath = path.join(__dirname, "..", "..", "ai", "app2_dicom.py");
      if (!fs.existsSync(dicomScriptPath)) {
        return res.status(500).json({ error: "DICOM AI script not found: ai/app2_dicom.py" });
      }

      await writeFile(tempInputPath, JSON.stringify({
        dicom_path: filePath,
        frames_save_dir: uploadsDir,
        patient_id: pid
      }));

      await runPythonScript(pythonExec, dicomScriptPath, tempInputPath, tempOutputPath,
                            path.dirname(dicomScriptPath),
                            async (current, total) => {
                              progressStore[pid] = { current, total, status: 'processing' };
                              // Update DB periodically to optimize DB performance
                              if (current === 1 || current === total || current % 3 === 0) {
                                try {
                                  await Patient.findByIdAndUpdate(pid, {
                                    $set: {
                                      "aiProgress.current": current,
                                      "aiProgress.total": total,
                                      "aiProgress.status": 'processing'
                                    }
                                  });
                                } catch (dbErr) {
                                  console.error("DB progress update error:", dbErr);
                                }
                              }
                            });

      if (!fs.existsSync(tempOutputPath)) {
        throw new Error("DICOM AI output file not created");
      }

      const raw = await fs.promises.readFile(tempOutputPath, 'utf8');
      const result = JSON.parse(raw);

      if (!result.success) throw new Error(result.error || "DICOM analysis failed");

      // Build aiResults — store ONLY detection JSON, not images (they're files on disk)
      const aiResults = {
        analyzedAt: new Date(),
        isDicom: true,
        totalSlices: result.totalSlices || 0,
        framesDir: result.framesDir || `dicom_frames/${pid}`,
        dicomSlices: result.slices || [],  // per-frame detection JSON
        dicomSummary: result.summary || {},
        // 3D detections = aggregated detections across all frames from 3D model
        detections3d: (result.slices || []).flatMap(s => s.detections3d || []),
        detections2d: (result.slices || []).flatMap(s => s.detections2d || []),
        detections25d: (result.slices || []).flatMap(s => s.detections25d || []),
        // Keep legacy fields null for DICOM patients
        result2dImage: null,
        result25dImage: null,
        resultEnsembleImage: null,
        detectionsEnsemble: [],
        summary: result.summary || {}
      };

      patient.aiResults = aiResults;
      patient.status = 'completed';
      patient.aiProgress = { current: result.totalSlices || 0, total: result.totalSlices || 0, status: 'completed' };
      await patient.save();

      try { await unlink(tempInputPath); } catch (e) {}
      try { await unlink(tempOutputPath); } catch (e) {}

      // Update progress store to completed
      progressStore[pid] = { current: result.totalSlices || 0, total: result.totalSlices || 0, status: 'completed' };

      if (req.app && req.app.broadcastUpdate) {
        req.app.broadcastUpdate({
          type: 'patient_updated',
          patientId: patient._id.toString(),
          timestamp: Date.now(),
          updateType: 'ai_analysis_dicom',
          hasResults: true
        });
      }

      console.log("✅ DICOM AI Results stored:", {
        totalSlices: aiResults.totalSlices,
        slicesWithDetection: aiResults.dicomSummary?.slicesWithDetection || 0,
        cancerPct: aiResults.dicomSummary?.cancerPercentage || 0
      });

      return res.json({
        success: true,
        message: `DICOM analysis complete: ${result.totalSlices} slices processed`,
        results: aiResults
      });
    }

    // ==================== LEGACY IMAGE BRANCH ====================
    console.log("🖼️  Image file detected — running legacy app2.py pipeline (old models stay, not used here)");

    const legacyScriptPath = path.join(__dirname, "..", "..", "ai", "app2.py");
    if (!fs.existsSync(legacyScriptPath)) {
      return res.status(500).json({ error: "Legacy AI script not found: ai/app2.py" });
    }

    await writeFile(tempInputPath, JSON.stringify({
      image_path: filePath,
      output_dir: tempDir
    }));

    progressStore[pid] = { current: 0, total: 1, status: 'processing' };
    await Patient.findByIdAndUpdate(pid, {
      $set: {
        "aiProgress.current": 0,
        "aiProgress.total": 1,
        "aiProgress.status": 'processing'
      }
    });

    await runPythonScript(pythonExec, legacyScriptPath, tempInputPath, tempOutputPath,
                          path.dirname(legacyScriptPath),
                          async (current, total) => {
                            progressStore[pid] = { current, total, status: 'processing' };
                            try {
                              await Patient.findByIdAndUpdate(pid, {
                                $set: {
                                  "aiProgress.current": current,
                                  "aiProgress.total": total,
                                  "aiProgress.status": 'processing'
                                }
                              });
                            } catch (dbErr) {
                              console.error("DB legacy progress update error:", dbErr);
                            }
                          });

    if (!fs.existsSync(tempOutputPath)) throw new Error("AI output file not created");

    const raw2 = await fs.promises.readFile(tempOutputPath, 'utf8');
    const results2 = JSON.parse(raw2);
    if (!results2.success) throw new Error(results2.error || "AI analysis failed");

    try { await unlink(tempInputPath); } catch (e) {}

    const resultTimestamp = Date.now();
    const result2dFilename       = `ai_2d_${pid}_${resultTimestamp}.png`;
    const result25dFilename      = `ai_25d_${pid}_${resultTimestamp}.png`;
    const resultEnsembleFilename = `ai_ensemble_${pid}_${resultTimestamp}.png`;

    if (results2.result_2d_base64) {
      await fs.promises.writeFile(
        path.join(uploadsDir, result2dFilename),
        Buffer.from(results2.result_2d_base64, 'base64')
      );
    }
    if (results2.result_25d_base64) {
      await fs.promises.writeFile(
        path.join(uploadsDir, result25dFilename),
        Buffer.from(results2.result_25d_base64, 'base64')
      );
    }
    if (results2.result_ensemble_base64) {
      await fs.promises.writeFile(
        path.join(uploadsDir, resultEnsembleFilename),
        Buffer.from(results2.result_ensemble_base64, 'base64')
      );
    }

    try { await unlink(tempOutputPath); } catch (e) {}

    const aiResults2 = {
      analyzedAt: new Date(),
      isDicom: false,
      result2dImage:       results2.result_2d_base64       ? result2dFilename       : null,
      result25dImage:      results2.result_25d_base64      ? result25dFilename      : null,
      resultEnsembleImage: results2.result_ensemble_base64 ? resultEnsembleFilename : null,
      detections2d:        results2.detection_report?.detections_2d       || [],
      detections25d:       results2.detection_report?.detections_25d      || [],
      detectionsEnsemble:  results2.detection_report?.detections_ensemble || [],
      detections3d:        [],
      model2d_config:  { model_name: "YOLOv8 2D (legacy)",  conf_threshold: 0.01, iou_threshold: 0.20 },
      model25d_config: { model_name: "YOLOv8 2.5D (legacy)", conf_threshold: 0.01, iou_threshold: 0.20 },
      ensemble_config: results2.detection_report?.ensemble_config || {},
      summary: results2.detection_report?.summary || {},
      fullReport: results2.detection_report || {}
    };

    patient.aiResults = aiResults2;
    patient.status = 'completed';
    patient.aiProgress = { current: 1, total: 1, status: 'completed' };
    await patient.save();

    progressStore[pid] = { current: 1, total: 1, status: 'completed' };

    if (req.app && req.app.broadcastUpdate) {
      req.app.broadcastUpdate({
        type: 'patient_updated',
        patientId: patient._id.toString(),
        timestamp: Date.now(),
        updateType: 'ai_analysis',
        hasResults: true
      });
    }

    console.log("✅ Legacy AI Results saved:", {
      hasEnsemble: !!aiResults2.resultEnsembleImage,
      ensembleCount: aiResults2.detectionsEnsemble.length
    });

    return res.json({
      success: true,
      message: "AI analysis complete with all three models",
      results: aiResults2
    });

  } catch (err) {
    console.error("AI route error:", err);
    if (tempInputPath)  { try { await unlink(tempInputPath);  } catch (e) {} }
    if (tempOutputPath) { try { await unlink(tempOutputPath); } catch (e) {} }
    
    const pid = req.params.patientId;
    if (pid) {
      progressStore[pid] = { current: 0, total: 0, status: 'failed', error: err.message };
      try {
        const Patient = require("../models/Patient");
        await Patient.findByIdAndUpdate(pid, {
          $set: {
            status: 'active',
            aiProgress: { current: 0, total: 0, status: 'failed' }
          }
        });
        if (req.app && req.app.broadcastUpdate) {
          req.app.broadcastUpdate({
            type: 'patient_updated',
            patientId: pid,
            timestamp: Date.now(),
            updateType: 'ai_analysis_failed'
          });
        }
      } catch (dbErr) {
        console.error("Failed to update fail status in DB:", dbErr);
      }
    }

    res.status(500).json({
      error: err.message,
      details: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });
  }
});

// ==================== GET DICOM FRAME (for lazy loading) ====================

router.get("/dicom-frame/:patientId/:frameIndex", async (req, res) => {
  try {
    const Patient = require("../models/Patient");
    const patient = await Patient.findById(req.params.patientId);
    if (!patient) return res.status(404).json({ error: "Patient not found" });
    if (!patient.aiResults?.isDicom) return res.status(400).json({ error: "Not a DICOM patient" });

    const frameIndex = parseInt(req.params.frameIndex, 10);
    const framesDir = patient.aiResults.framesDir;
    if (!framesDir) return res.status(404).json({ error: "No frames directory" });

    const filename = `frame_${String(frameIndex).padStart(4, '0')}.jpg`;
    const framePath = path.join(__dirname, "..", "uploads", framesDir, filename);

    if (!fs.existsSync(framePath)) {
      return res.status(404).json({ error: `Frame ${frameIndex} not found` });
    }

    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    fs.createReadStream(framePath).pipe(res);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== GET AI RESULTS ====================

router.get("/results/:patientId", async (req, res) => {
  try {
    const Patient = require("../models/Patient");
    const patient = await Patient.findById(req.params.patientId);
    if (!patient) return res.status(404).json({ error: "Patient not found" });
    if (!patient.aiResults) return res.status(404).json({ error: "No AI analysis results yet" });
    res.json({ success: true, results: patient.aiResults });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== GET AI PROGRESS ====================

router.get("/progress/:patientId", async (req, res) => {
  try {
    const { patientId } = req.params;
    
    // First check memory cache
    if (progressStore[patientId]) {
      return res.json(progressStore[patientId]);
    }
    
    // Fallback to database
    const Patient = require("../models/Patient");
    const patient = await Patient.findById(patientId);
    if (patient && patient.aiProgress) {
      return res.json(patient.aiProgress);
    }
    
    res.json({ current: 0, total: 0, status: 'idle' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== HEALTH CHECK ====================

router.get("/health", (req, res) => {
  res.json({ status: "ready", timestamp: new Date().toISOString() });
});

module.exports = router;