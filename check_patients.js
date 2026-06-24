const mongoose = require('mongoose');
const Patient = require('./backend/models/Patient');
require('dotenv').config({ path: './backend/.env' });

async function check() {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');
    
    const latest = await Patient.find().sort({ updatedAt: -1 }).limit(10);
    console.log('Latest 10 patients:');
    latest.forEach(p => {
        console.log(`- ${p.name} | Status: ${p.status} | Doctor: ${p.doctorId} | Updated: ${p.updatedAt}`);
    });
    
    const pending = await Patient.find({ status: 'pending' });
    console.log(`\nTotal Pending: ${pending.length}`);
    
    const unassigned = await Patient.find({ status: 'active', doctorId: null });
    console.log(`Total Active & Unassigned: ${unassigned.length}`);

    await mongoose.disconnect();
}

check();
