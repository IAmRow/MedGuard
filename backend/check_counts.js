const mongoose = require('mongoose');
const dotenv = require('dotenv');
const dns = require('dns');
dotenv.config();
dns.setServers(['8.8.8.8', '8.8.4.4']);
dns.setDefaultResultOrder('ipv4first');

const Patient = require('./models/Patient');

mongoose.connect(process.env.MONGO_URI, { family: 4, serverSelectionTimeoutMS: 15000 })
  .then(async () => {
    const total    = await Patient.countDocuments({});
    const active   = await Patient.countDocuments({ status: 'active' });
    const pending  = await Patient.countDocuments({ status: 'pending' });
    const completed = await Patient.countDocuments({ status: 'completed' });
    
    const todayStr = new Date().toISOString().split('T')[0]; // e.g. "2026-04-27"
    const todayDate = new Date(todayStr + 'T00:00:00.000Z');
    const today    = await Patient.countDocuments({ createdAt: { $gte: todayDate } });

    // Sample 5 patients to see their structure
    const samples = await Patient.find({}).limit(5).select('name status createdAt doctorId').lean();

    console.log('=== MONGODB PATIENT COUNTS ===');
    console.log('Total:', total);
    console.log('Active:', active);
    console.log('Pending:', pending);
    console.log('Completed:', completed);
    console.log('Created Today:', today);
    console.log('');
    console.log('=== SAMPLE PATIENTS ===');
    samples.forEach(p => console.log(JSON.stringify({ name: p.name, status: p.status, createdAt: p.createdAt, doctorId: p.doctorId })));
    
    process.exit(0);
  })
  .catch(e => {
    console.error('Connection error:', e.message);
    process.exit(1);
  });
