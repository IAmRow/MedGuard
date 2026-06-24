const mongoose = require('mongoose');
require('dotenv').config({ path: './.env' });

const patientSchema = new mongoose.Schema({}, { strict: false });
const Patient = mongoose.models.Patient || mongoose.model('Patient', patientSchema);

async function check() {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('Connected to MongoDB');
        
        const latest = await Patient.find().sort({ updatedAt: -1 }).limit(10).lean();
        console.log('Latest 10 patients:');
        latest.forEach(p => {
            console.log(`- ${p.name} | Status: ${p.status} | Doctor: ${p.doctorId} | Updated: ${p.updatedAt}`);
        });
        
        const pending = await Patient.countDocuments({ status: 'pending' });
        console.log(`\nTotal Pending: ${pending}`);
        
        const unassigned = await Patient.countDocuments({ status: 'active', doctorId: { $in: [null, ""] } });
        console.log(`Total Active & Unassigned: ${unassigned}`);

        const total = await Patient.countDocuments({});
        console.log(`Total Patients: ${total}`);

    } catch (err) {
        console.error(err);
    } finally {
        await mongoose.disconnect();
    }
}

check();
