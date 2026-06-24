const express = require("express");
const router = express.Router();
const Reservation = require("../models/Reservation");

// Get all pending unassigned reservations (portal requests for Secretary)
router.get("/pending-unassigned", async (req, res) => {
  try {
    const reservations = await Reservation.find({
      status: "pending",
      $or: [{ doctorId: null }, { doctorId: { $exists: false } }]
    }).sort({ createdAt: -1 });
    res.json(reservations);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get reservations for a specific doctor
router.get("/doctor/:doctorId", async (req, res) => {
  try {
    const { date } = req.query;
    let query = { doctorId: req.params.doctorId };
    
    if (date) {
      // Standardize to local date comparison
      const start = new Date(date);
      start.setUTCHours(0, 0, 0, 0);
      const end = new Date(date);
      end.setUTCHours(23, 59, 59, 999);
      query.date = { $gte: start, $lte: end };
    }

    const reservations = await Reservation.find(query).sort({ date: 1, time: 1 });
    res.json(reservations);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get reservations for a specific patient
router.get("/patient/:id", async (req, res) => {
    try {
        const reservations = await Reservation.find({ 
            $or: [
                { patientId: req.params.id },
                { patientName: req.query.name } // Fallback to name
            ]
        }).sort({ date: -1 });
        res.json(reservations);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Create a reservation
router.post("/", async (req, res) => {
  try {
    // Check if reservation with this localId already exists (idempotency for offline sync)
    if (req.body.localId) {
      const existing = await Reservation.findOne({ localId: req.body.localId });
      if (existing) {
        return res.json(existing); // Return existing instead of creating duplicate
      }
    }
    
    const reservation = new Reservation(req.body);
    await reservation.save();

    // SSE Broadcast
    if (req.app.broadcastUpdate) {
      req.app.broadcastUpdate({
        type: 'reservation_created',
        reservationId: reservation._id,
        patientName: reservation.patientName,
        timestamp: Date.now(),
        source: 'web'
      });
    }

    res.status(201).json(reservation);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Update reservation status
router.put("/:id", async (req, res) => {
  try {
    const reservation = await Reservation.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true }
    );

    // SSE Broadcast
    if (req.app.broadcastUpdate) {
      req.app.broadcastUpdate({
        type: 'reservation_updated',
        reservationId: reservation._id,
        patientName: reservation.patientName,
        status: reservation.status,
        timestamp: Date.now(),
        source: 'web'
      });
    }

    res.json(reservation);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Delete reservation
router.delete("/:id", async (req, res) => {
  try {
    const reservation = await Reservation.findByIdAndDelete(req.params.id);
    if (!reservation) return res.status(404).json({ error: "Reservation not found" });

    // SSE Broadcast
    if (req.app.broadcastUpdate) {
      req.app.broadcastUpdate({
        type: 'reservation_deleted',
        reservationId: req.params.id,
        patientName: reservation.patientName,
        timestamp: Date.now(),
        source: 'web'
      });
    }

    res.json({ success: true, message: "Reservation deleted" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
