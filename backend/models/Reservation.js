const mongoose = require("mongoose");

const ReservationSchema = new mongoose.Schema({
  patientName: { type: String, required: true },
  patientPhone: { type: String },
  patientId: { type: mongoose.Schema.Types.ObjectId, ref: "Patient" }, // Added link to patient record
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false }, // Optional until secretary assigns
  secretaryId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  date: { type: Date, required: true },
  time: { type: String, required: true }, // e.g., "10:30 AM"
  status: { 
    type: String, 
    enum: ["pending", "confirmed", "completed", "cancelled"], 
    default: "pending" 
  },
  notes: { type: String },
  localId: { type: String, unique: true, sparse: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("Reservation", ReservationSchema);
