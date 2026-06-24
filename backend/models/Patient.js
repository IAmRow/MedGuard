const mongoose = require("mongoose");

const visitSchema = new mongoose.Schema({
  date: { type: Date, default: Date.now },
  complaints: { type: String, default: "" },
  dx: { type: String, default: "" },
  investigations: { type: String, default: "" },
  labs: { type: String, default: "" },
  radiology: { type: String, default: "" },
  treatment: { type: String, default: "" },
  followUpNotes: { type: String, default: "" }
});

const ctResultsSchema = new mongoose.Schema({
  findings: { type: String, default: "" },
  impression: { type: String, default: "" },
  radiologist: { type: String, default: "" },
  date: { type: Date }
});

const aiResultsSchema = new mongoose.Schema({
  analyzedAt: { type: Date },
  // Legacy image fields (kept for backward compatibility)
  result2dImage: { type: String },
  result25dImage: { type: String },
  resultEnsembleImage: { type: String },
  detections2d: { type: Array, default: [] },
  detections25d: { type: Array, default: [] },
  detectionsEnsemble: { type: Array, default: [] },
  model2d_config: { type: Object },
  model25d_config: { type: Object },
  ensemble_config: { type: Object },
  // New DICOM fields
  isDicom: { type: Boolean, default: false },
  totalSlices: { type: Number, default: 0 },
  framesDir: { type: String },
  dicomSlices: { type: Array, default: [] }, // per-frame detection JSON (no images)
  detections3d: { type: Array, default: [] }, // 3D model detections (renamed from ensemble)
  dicomSummary: { type: Object },  // { totalSlices, slicesWithDetection, cancerPercentage, totalNodules, maxConfidenceOverall }
  summary: { type: Object },
  fullReport: { type: Object }
});

const patientSchema = new mongoose.Schema({
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false }, // Optional for now to keep existing data
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false }, // Link to authenticated user
  name: { type: String, required: true, trim: true },
  age: { type: String, required: true, trim: true },
  ageValue: { type: Number, required: true, min: 0 },
  ageUnit: { type: String, required: true, enum: ["weeks", "months", "years"] },
  gender: { type: String, required: true, enum: ["male", "female", "other"] },
  comorbidities: { type: [String], default: [] },
  visitHistory: { type: [visitSchema], default: [] },
  visitCount: { type: Number, default: 1 },
  doctorNotes: { type: String, default: "" },
  ctResults: { type: ctResultsSchema, default: () => ({}) },
  aiResults: { type: aiResultsSchema, default: undefined },
  lastScan: { type: String },
  
  status: { type: String, enum: ["pending", "active", "completed"], default: "active" }, // Changed default to active for legacy, but we will set to pending for new ones
  
  aiProgress: {
    current: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    status: { type: String, enum: ["idle", "processing", "completed", "failed"], default: "idle" }
  },
  
  _lastModified: { type: Number, default: () => Date.now() },
  _version: { type: Number, default: 1 },
  _source: { type: String, enum: ["web", "electron"], default: "web" },
  
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

patientSchema.index({ updatedAt: -1 });
patientSchema.index({ _lastModified: -1 });
patientSchema.index({ name: "text", doctorNotes: "text" });

// For document .save()
patientSchema.pre("save", function(next) {
  this.updatedAt = new Date();
  if (!this._lastModified || this.isModified('_lastModified') === false) {
    this._lastModified = Date.now();
  }
  this._version = (this._version || 0) + 1;
  next();
});

// For findOneAndUpdate / updateOne
patientSchema.pre("findOneAndUpdate", function(next) {
  const update = this.getUpdate();
  if (update) {
    update.updatedAt = new Date();
    if (!update._lastModified) {
      update._lastModified = Date.now();
    }
    update._version = (update._version || 0) + 1;
  }
  next();
});

module.exports = mongoose.model("Patient", patientSchema);