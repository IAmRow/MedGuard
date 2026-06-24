const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

dotenv.config();

// ==================== CREATE APP FIRST ====================
const app = express();

// ==================== DNS SETTINGS ====================
// Fix for MongoDB SRV connection issues (ECONNREFUSED querySrv)
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
  console.log("🌐 DNS servers set to Google (8.8.8.8)");
} catch (e) {
  console.warn("⚠️ Failed to set DNS servers:", e.message);
}
dns.setDefaultResultOrder('ipv4first');

// ==================== IMPORT ROUTES ====================
const patientRoutes = require("./routes/patients");
const authRoutes = require("./routes/auth");
const aiRoutes = require("./routes/ai");
const syncRoutes = require("./routes/sync");
const reservationRoutes = require("./routes/reservations");

// ==================== MANUAL CORS ====================
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", req.headers.origin || "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  res.header("Access-Control-Allow-Credentials", "false");
  
  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }
  next();
});

// ==================== BODY PARSING ====================
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// ==================== STATIC FILES ====================
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
// Serve DICOM frame images (annotated JPEGs per slice)
app.use("/dicom_frames", express.static(path.join(__dirname, "uploads", "dicom_frames")));

// ==================== HEALTH CHECK ====================
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ==================== MONGODB ====================
const connectWithRetry = () => {
  console.log("🔄 Attempting to connect to MongoDB...");
  mongoose.connect(process.env.MONGO_URI, { family: 4 })
    .then(() => console.log("✅ MongoDB connected successfully"))
    .catch((err) => {
      console.error("❌ MongoDB connection failed:", err.message);
      console.log("🔄 Retrying in 5 seconds...");
      setTimeout(connectWithRetry, 5000);
    });
};

connectWithRetry();

// ==================== UPLOADS SETUP ====================
const uploadsDir = path.join(__dirname, "uploads");
const tempDir = path.join(uploadsDir, "temp");

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  console.log("✅ Created uploads folder");
}
if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir, { recursive: true });
  console.log("✅ Created temp folder");
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    cb(null, Date.now() + "-" + safeName);
  },
});

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB for DICOM files
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      'image/jpeg', 'image/png', 'image/gif', 'image/webp',
      'image/dicom', 'application/dicom',
      'application/octet-stream' // DICOM files often have this MIME
    ];
    const originalName = (file.originalname || '').toLowerCase();
    const isDicom = originalName.endsWith('.dcm') || originalName.endsWith('.dicom');
    if (isDicom || allowedMimes.includes(file.mimetype) || file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only images and DICOM files allowed.'), false);
    }
  }
});

const dicomStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const patientId = req.params.id;
    const dir = path.join(uploadsDir, "dicom_folders", patientId);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_'));
  }
});

const uploadDicomFolder = multer({ 
  storage: dicomStorage,
  limits: { fileSize: 200 * 1024 * 1024 }
});

// ==================== MODELS ====================
const Patient = require("./models/Patient");
const Reservation = require("./models/Reservation");

// ==================== ROUTES ====================
// app.use("/patients", patientRoutes); // Disabled: routes defined at root level below
app.use("/auth", authRoutes);
app.use("/ai", aiRoutes);
app.use("/sync", syncRoutes);
app.use("/reservations", reservationRoutes);

// ==================== SSE (Server-Sent Events) ====================
// Real-time updates for Electron brothers

global.sseClients = []; // Store connected clients

// SSE endpoint for desktop clients
app.get('/api/events', (req, res) => {
  const deviceId = req.query.deviceId || `electron_${Date.now()}`;
  
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no' // Disable nginx buffering if present
  });
  
  // Send initial connection ack
  res.write(`data: ${JSON.stringify({ 
    type: 'connected', 
    deviceId,
    timestamp: Date.now() 
  })}\n\n`);

  const client = { 
    id: Date.now(), 
    deviceId,
    res,
    connectedAt: Date.now()
  };
  
  global.sseClients.push(client);
  console.log(`[SSE] Client connected: ${deviceId} (total: ${global.sseClients.length})`);

  // Keep-alive ping every 30 seconds
  const pingInterval = setInterval(() => {
    res.write(`:ping\n\n`);
  }, 30000);

  req.on('close', () => {
    clearInterval(pingInterval);
    global.sseClients = global.sseClients.filter(c => c.id !== client.id);
    console.log(`[SSE] Client disconnected: ${deviceId} (total: ${global.sseClients.length})`);
  });

  req.on('error', (err) => {
    console.error(`[SSE] Error for ${deviceId}:`, err);
  });
});

// Helper: Broadcast to all clients except sender
function broadcastUpdate(data, excludeDeviceId = null) {
  const message = `data: ${JSON.stringify(data)}\n\n`;
  let sent = 0;
  const deadClients = [];
  
  if (!global.sseClients) return 0;

  global.sseClients.forEach((client, index) => {
    if (excludeDeviceId && client.deviceId === excludeDeviceId) return;
    
    try {
      if (client.res.writableEnded || client.res.finished) {
        deadClients.push(index);
        return;
      }
      client.res.write(message);
      sent++;
    } catch (err) {
      console.warn(`[SSE] Failed to send to ${client.deviceId}, marking as dead:`, err.message);
      deadClients.push(index);
    }
  });

  // Cleanup dead clients
  if (deadClients.length > 0) {
    for (let i = deadClients.length - 1; i >= 0; i--) {
      global.sseClients.splice(deadClients[i], 1);
    }
  }
  
  console.log(`[SSE] Broadcast to ${sent}/${global.sseClients.length + deadClients.length} clients`);
  return sent;
}

// Web app notifies server of changes (for Web -> Electron push)
app.post('/api/notify-change', express.json(), (req, res) => {
  const { patientId, type, deviceId } = req.body;
  
  if (!patientId) {
    return res.status(400).json({ error: 'patientId required' });
  }

  broadcastUpdate({
    type: type || 'patient_updated',
    patientId,
    timestamp: Date.now(),
    source: 'web'
  }, deviceId);

  res.json({ success: true, broadcasted: global.sseClients.length });
});

// Export for use in other routes
app.broadcastUpdate = broadcastUpdate;

// ==================== PATIENT ROUTES - ALL AT ROOT LEVEL ====================

// GET /patients - Get all patients
app.get("/patients", async (req, res) => {
  try {
    const { limit = 500, skip = 0, sortBy = "updatedAt", order = "desc" } = req.query;
    
    const sortObj = {};
    sortObj[sortBy] = order === "asc" ? 1 : -1;

    const doctorId = req.query.doctorId;
    const includePending = req.query.includePending === 'true';
    let filter = {};

    // Base filter: exclude pending patients by default
    if (!includePending) {
      filter.status = { $ne: "pending" };
    }

    if (doctorId) {
      filter.$and = [
        ...(filter.$and || []),
        {
          $or: [
            { doctorId: doctorId },
            { doctorId: null },
            { doctorId: { $exists: false } }
          ]
        }
      ];
    }

    const patients = await Patient.find(filter)
      .sort(sortObj)
      .skip(parseInt(skip))
      .limit(parseInt(limit));

    const total = await Patient.countDocuments(filter);



    res.json({
      patients: patients,
      total: total,
      limit: parseInt(limit),
      skip: parseInt(skip)
    });
  } catch (error) {
    console.error("GET /patients error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.post("/patients", async (req, res) => {
  try {
    // 1. Validation
    const { name, ageValue, gender, doctorId, userId } = req.body;
    if (!name || ageValue === undefined || !gender) {
      return res.status(400).json({ error: "Missing required fields: name, ageValue, gender" });
    }

    // 🔥 Fix: Ensure IDs are valid MongoDB ObjectIds or null/undefined
    const mongoose = require("mongoose");
    const cleanBody = { ...req.body };
    if (doctorId && !mongoose.Types.ObjectId.isValid(doctorId)) delete cleanBody.doctorId;
    if (userId && !mongoose.Types.ObjectId.isValid(userId)) delete cleanBody.userId;

    // 2. Check for existing patient (idempotency)
    const existing = await Patient.findOne({ 
      name: req.body.name,
      age: req.body.age,
      gender: req.body.gender
    });
    if (existing) {
      console.log("♻️ Patient already exists, using existing record:", existing.name);
      return res.status(200).json(existing);
    }

    // 3. Create new
    const patient = new Patient({
      status: "pending", // Default status
      ...cleanBody
    });
    await patient.save();

    // 3.5. Automatically create a Reservation for this patient
    try {
      const reservation = new Reservation({
        patientName: patient.name,
        patientId: patient._id,
        date: new Date(), // Default to today
        time: "TBD",
        status: "pending",
        notes: "Auto-created from registration"
      });
      await reservation.save();
      console.log('📅 Auto-created reservation for:', patient.name);
    } catch (resErr) {
      console.warn('⚠️ Failed to create auto-reservation:', resErr.message);
    }
    
    // 4. Broadcast for real-time updates
    if (app.broadcastUpdate) {
      app.broadcastUpdate({
        type: 'patient_created',
        patientId: patient._id.toString(),
        timestamp: Date.now()
      });
    }
    
    console.log('✅ Patient created successfully:', patient._id);
    res.status(201).json(patient);
  } catch (error) {
    console.error("POST /patients error:", error);
    res.status(400).json({ error: error.message });
  }
});
// GET /patients/search - Search patients
app.get("/patients/search", async (req, res) => {
  try {
    const { q, type, startDate, endDate } = req.query;
    
    if (!q || q.trim() === "") {
      return res.status(400).json({ error: "Search query is required" });
    }

    let query = {};
    const searchTerm = q.trim();
    const searchRegex = new RegExp(searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

    switch (type) {
      case "name":
        query = { name: searchRegex };
        break;
      case "userId":
        query = { userId: q }; // Use exact match for userId
        break;
      case "date":
        const dateQuery = {};
        if (startDate) dateQuery.$gte = new Date(startDate);
        if (endDate) dateQuery.$lte = new Date(endDate);
        
        if (Object.keys(dateQuery).length > 0) {
          query = {
            $or: [
              { createdAt: dateQuery },
              { "visitHistory.date": dateQuery },
              { "aiResults.analyzedAt": dateQuery }
            ]
          };
        }
        break;
      case "diagnosis":
        query = {
          $or: [
            { "visitHistory.dx": searchRegex },
            { "ctResults.impression": searchRegex },
            { "ctResults.findings": searchRegex }
          ]
        };
        break;
      default:
        query = {
          $or: [
            { name: searchRegex },
            { "visitHistory.dx": searchRegex },
            { "visitHistory.complaints": searchRegex },
            { doctorNotes: searchRegex },
            { comorbidities: searchRegex },
            { "ctResults.impression": searchRegex },
          ]
        };
    }

    // Always exclude pending patients from search unless requested
    if (req.query.includePending !== 'true') {
      query = {
        $and: [
          query,
          { status: { $ne: "pending" } }
        ]
      };
    }

    const patients = await Patient.find(query)
      .sort({ updatedAt: -1 })
      .limit(50);

    const scoredPatients = patients.map(patient => {
      let score = 0;
      const nameLower = patient.name.toLowerCase();
      const searchLower = searchTerm.toLowerCase();

      if (nameLower === searchLower) score += 100;
      else if (nameLower.startsWith(searchLower)) score += 80;
      else if (nameLower.includes(searchLower)) score += 60;
      else score += 40;

      return { ...patient.toObject(), relevanceScore: score };
    });

    scoredPatients.sort((a, b) => b.relevanceScore - a.relevanceScore);

    res.json({
      results: scoredPatients,
      count: scoredPatients.length,
      query: searchTerm,
      type: type || "all"
    });

  } catch (error) {
    console.error("Search error:", error);
    res.status(500).json({ error: "Search failed", details: error.message });
  }
});

// GET /patients/:id - Get single patient
app.get("/patients/:id", async (req, res) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return res.status(404).json({ message: "Patient not found" });
    res.json(patient);
  } catch (err) {
    res.status(500).json({ message: "Error fetching patient" });
  }
});




// PUT /patients/:id - Update patient
app.put("/patients/:id", async (req, res) => {
  try {
    if (req.body.lastScan) {
      if (req.body.lastScan.includes('/') || req.body.lastScan.includes('\\')) {
        console.warn(`Rejecting invalid lastScan in update: ${req.body.lastScan}`);
        req.body.lastScan = null;
      }
    }

    const patient = await Patient.findByIdAndUpdate(
      req.params.id,
      { ...req.body, updatedAt: Date.now() },
      { new: true, runValidators: true }
    );
    if (!patient) return res.status(404).json({ message: "Patient not found" });
    
    // 🔥 BROADCAST TO ELECTRON BROTHERS
    if (app.broadcastUpdate) {
      app.broadcastUpdate({
        type: 'patient_updated',
        patientId: patient._id.toString(),
        timestamp: Date.now()
      });
    }
    
    res.json(patient);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE /patients/:id - Delete patient
app.delete("/patients/:id", async (req, res) => {
  try {
    const patient = await Patient.findByIdAndDelete(req.params.id);
    if (!patient) return res.status(404).json({ message: "Patient not found" });
    
    // 🔥 BROADCAST TO ELECTRON BROTHERS
    if (app.broadcastUpdate) {
      app.broadcastUpdate({
        type: 'patient_deleted',
        patientId: req.params.id,
        timestamp: Date.now()
      });
    }
    
    res.json({ success: true, message: "Patient deleted successfully" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /patients/:id/upload-folder - Upload DICOM folder (multiple files)
// Middleware: clear old DICOM files before multer saves new ones
const clearDicomFolder = (req, res, next) => {
  const dir = path.join(uploadsDir, "dicom_folders", req.params.id);
  if (fs.existsSync(dir)) {
    const oldFiles = fs.readdirSync(dir);
    for (const f of oldFiles) {
      try { fs.unlinkSync(path.join(dir, f)); } catch(e) { /* ignore */ }
    }
    console.log(`🧹 Cleared ${oldFiles.length} old files from ${dir}`);
  }
  next();
};

app.post("/patients/:id/upload-folder", clearDicomFolder, uploadDicomFolder.array("dicom_folder", 1000), async (req, res) => {
  try {
    console.log("📤 DICOM Folder upload request received for patient:", req.params.id);
    console.log("Files received:", req.files?.length);

    const patient = await Patient.findById(req.params.id);
    if (!patient) {
      console.log("❌ Patient not found:", req.params.id);
      return res.status(404).json({ message: "Patient not found" });
    }

    if (!req.files || req.files.length === 0) {
      console.log("❌ No files uploaded");
      return res.status(400).json({ message: "No files uploaded" });
    }

    patient.lastScan = `dicom_folders/${req.params.id}`;
    await patient.save();

    if (app.broadcastUpdate) {
      app.broadcastUpdate({
        type: 'patient_updated',
        patientId: patient._id.toString(),
        timestamp: Date.now(),
        updateType: 'image_upload',
        fileName: `dicom_folders/${req.params.id}`
      });
    }

    console.log("✅ DICOM folder upload successful. Saved under dicom_folders/", req.params.id);
    res.json({
      success: true,
      file: `dicom_folders/${req.params.id}`,
      message: "DICOM folder uploaded successfully"
    });
  } catch (err) {
    console.error("❌ Folder upload error:", err);
    res.status(500).json({ message: err.message });
  }
});

// POST /patients/:id/upload - Upload CT Scan
app.post("/patients/:id/upload", upload.single("ct_scan"), async (req, res) => {
  try {
    console.log("📤 Upload request received for patient:", req.params.id);
    console.log("File received:", req.file);

    const patient = await Patient.findById(req.params.id);
    if (!patient) {
      console.log("❌ Patient not found:", req.params.id);
      return res.status(404).json({ message: "Patient not found" });
    }

    if (!req.file) {
      console.log("❌ No file uploaded");
      return res.status(400).json({ message: "No file uploaded" });
    }

    patient.lastScan = req.file.filename;
    await patient.save();

    // 🔥 FIXED: BROADCAST TO ELECTRON CLIENTS (image update)
    if (app.broadcastUpdate) {
      app.broadcastUpdate({
        type: 'patient_updated',
        patientId: patient._id.toString(),
        timestamp: Date.now(),
        updateType: 'image_upload',
        fileName: req.file.filename
      });
    }

    console.log("✅ Upload successful. File saved as:", req.file.filename);
    res.json({
      success: true,
      file: req.file.filename,
      message: "File uploaded successfully"
    });
  } catch (err) {
    console.error("❌ Upload error:", err);
    res.status(500).json({ message: err.message });
  }
});

// ==================== ERROR HANDLING ====================
app.use((req, res) => {
  console.log("❌ 404 - Route not found:", req.method, req.path);
  res.status(404).json({ error: "Route not found", path: req.path, method: req.method });
});

app.use((err, req, res, next) => {
  console.error("❌ Global error:", err);
  res.status(500).json({ 
    error: "Internal server error",
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// ==================== START SERVER ====================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`\n✅ Server listening on port ${PORT}`);
  console.log(`→ http://localhost:${PORT}/`);
  console.log(`→ Available routes:`);
  console.log(`   GET  /patients`);
  console.log(`   POST /patients`);
  console.log(`   GET  /patients/:id`);
  console.log(`   PUT  /patients/:id`);
  console.log(`   POST /patients/:id/upload`);
  console.log(`   GET  /patients/search`);
  console.log(`   POST /auth/login
   POST /auth/register
   POST /auth/create-user
   POST /ai/analyze/:patientId
   GET  /ai/results/:patientId
   POST /sync
   GET  /sync/patients/since/:timestamp
   GET  /sync/time
   GET  /api/events (SSE for desktop clients)
   POST /api/notify-change (web notifies desktop)`);
});