const express = require("express");
const router = express.Router();
const User = require("../models/User");

// Hardcoded Admin Credentials
const ADMIN_USERNAME = "antonious";
const ADMIN_PASSWORD = "Aa2468";

// Login Route
router.post("/login", async (req, res) => {
  try {
    const { username, password, role } = req.body;

    // Check for hardcoded Admin
    if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD && role === "admin") {
      let admin = await User.findOne({ username: ADMIN_USERNAME, role: "admin" });
      if (!admin) {
        admin = new User({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD, role: "admin" });
        await admin.save();
      }
      return res.json({ 
        success: true, 
        user: { id: admin._id, username: admin.username, role: "admin" } 
      });
    }

    const user = await User.findOne({ username, password, role });
    if (user) {
      res.json({ 
        success: true, 
        user: { id: user._id, username: user.username, role: user.role, name: user.name } 
      });
    } else {
      res.status(401).json({ success: false, message: "Invalid credentials or role" });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Route to Create Users (Doctors/Secretaries)
router.post("/create-user", async (req, res) => {
  try {
    const { username, password, role, name, adminPassword } = req.body;
    
    if (adminPassword !== ADMIN_PASSWORD) {
        return res.status(403).json({ success: false, message: "Unauthorized" });
    }

    const existingUser = await User.findOne({ username });
    if (existingUser) {
        return res.status(400).json({ success: false, message: "Username already exists" });
    }

    const newUser = new User({ username, password, role, name });
    await newUser.save();
    res.status(201).json({ success: true, message: `${role} created successfully!` });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Public Patient Registration (and alias for legacy code)
router.post("/register-patient", async (req, res, next) => {
    req.url = "/register";
    next();
});

router.post("/register", async (req, res) => {
    try {
        const { username, password, name, phone, age, gender } = req.body;
        console.log("📝 Registering patient:", username);

        const existingUser = await User.findOne({ username });
        if (existingUser) {
            return res.status(400).json({ success: false, message: "Username already exists" });
        }

        // 1. Create User
        const newUser = new User({ username, password, role: 'patient', name });
        const savedUser = await newUser.save();

        // 2. Create Patient Record (Medical)
        const Patient = require("../models/Patient");
        const newPatient = new Patient({
            name,
            userId: savedUser._id,
            age: `${age} years`,
            ageValue: age,
            ageUnit: "years",
            gender: gender.toLowerCase(),
            phone,
            status: 'pending', // 🔑 Ensure portal registrations are pending
            _source: 'web'
        });
        await newPatient.save();
        
        // 3. Create initial Reservation (so they show up in Secretary's portal requests)
        const Reservation = require("../models/Reservation");
        const newReservation = new Reservation({
            patientName: name,
            patientPhone: phone,
            patientId: newPatient._id,
            doctorId: null, // Secretary will assign
            date: new Date().toISOString().split('T')[0],
            time: "Awaiting Secretary",
            status: "pending",
            notes: "Initial Registration Request",
            localId: `reg_${Date.now()}`
        });
        await newReservation.save();

        // 4. 🔔 Notify Secretary dashboards ONLY (not doctors)
        if (req.app.broadcastUpdate) {
            req.app.broadcastUpdate({
                type: 'reservation_created',
                patientName: name,
                timestamp: Date.now()
            });
        }

        res.status(201).json({ 
            success: true, 
            message: "Registration successful!",
            user: { id: savedUser._id, username: savedUser.username, role: savedUser.role, name: savedUser.name },
            patientId: newPatient._id
        });
    } catch (err) {
        console.error("❌ Registration error:", err);
        res.status(400).json({ success: false, error: err.message });
    }
});

// Admin: Get all users
router.get("/users", async (req, res) => {
    try {
        const { role } = req.query;
        let query = {};
        if (role) query.role = role;
        const users = await User.find(query).select("-password");
        res.json(users);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Admin: Edit user
router.put("/users/:id", async (req, res) => {
    try {
        const { username, password, role, name, adminPassword } = req.body;
        if (adminPassword !== ADMIN_PASSWORD) {
            return res.status(403).json({ success: false, message: "Unauthorized" });
        }
        const updateData = { username, role, name };
        if (password) updateData.password = password;
        const user = await User.findByIdAndUpdate(req.params.id, updateData, { new: true });
        res.json({ success: true, user });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// Admin: Delete user
router.delete("/users/:id", async (req, res) => {
    try {
        const { adminPassword } = req.query;
        if (adminPassword !== ADMIN_PASSWORD) {
            return res.status(403).json({ success: false, message: "Unauthorized" });
        }
        await User.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: "User deleted successfully" });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Get all doctors
router.get("/doctors", async (req, res) => {
    try {
        const doctors = await User.find({ role: "doctor" }).select("username name _id");
        res.json(doctors);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;