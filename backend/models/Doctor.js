const mongoose = require("mongoose");

const DoctorSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  hospitalName: { type: String, default: "General Hospital" },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("Doctor", DoctorSchema);