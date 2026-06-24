const express = require('express');
const router = express.Router();
const Patient = require('../models/Patient');

// Helper: strip internal fields and convert local paths to null for server
const cleanUpdateData = (body) => {
  const copy = { ...body };
  const forbidden = ['_id', '__v', 'createdAt', 'pending_sync', 'synced', 'server_id', '_lastModified', '_syncPending', '_conflictResolved', '_localImages', '_localScanData', 'id', 'pendingSync'];
  forbidden.forEach(f => delete copy[f]);
  
  // Remove local file paths (Electron uses files/ or local-file://)
  const isLocal = (p) => {
    if (!p) return false;
    const s = String(p).toLowerCase();
    return s.includes('files/') || s.includes('files\\') || s.includes('local-file://') || s.includes(':\\');
  };

  if (copy.lastScan && isLocal(copy.lastScan)) {
    copy.lastScan = null;
  }
  if (copy.aiResults) {
    for (const field of ['result2dImage', 'result25dImage', 'resultEnsembleImage']) {
      if (copy.aiResults[field] && isLocal(copy.aiResults[field])) {
        copy.aiResults[field] = null;
      }
    }
  }
  return copy;
};

// GET all patients
router.get('/', async (req, res) => {
  try {
    const patients = await Patient.find().sort({ createdAt: -1 });
    res.json(patients);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET single patient
router.get('/:id', async (req, res) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    res.json(patient);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CREATE patient
router.post('/', async (req, res) => {
  try {
    const patientData = { ...req.body };
    if (!patientData.status) {
      patientData.status = 'pending';
    }
    const patient = new Patient(patientData);
    await patient.save();
    res.status(201).json(patient);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// UPDATE patient – CRITICAL FIX: strip internal fields
router.put('/:id', async (req, res) => {
  try {
    const cleanData = cleanUpdateData(req.body);
    const patient = await Patient.findByIdAndUpdate(
      req.params.id,
      { ...cleanData, updatedAt: new Date() },
      { new: true, runValidators: true }
    );
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    
    // Broadcast to Electron clients if function exists (set in server.js)
    if (req.app && req.app.broadcastUpdate) {
      req.app.broadcastUpdate({
        type: 'patient_updated',
        patientId: patient._id.toString(),
        timestamp: Date.now()
      });
    }
    
    res.json(patient);
  } catch (err) {
    console.error('PUT error:', err);
    res.status(400).json({ error: err.message });
  }
});

// DELETE patient
router.delete('/:id', async (req, res) => {
  try {
    await Patient.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;