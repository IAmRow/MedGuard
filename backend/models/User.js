const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { 
    type: String, 
    enum: ["admin", "doctor", "secretary", "patient"], 
    required: true 
  },
  name: { type: String },
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, // For secretaries and patients
  doctors: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], // For secretaries working for multiple doctors
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("User", UserSchema);
