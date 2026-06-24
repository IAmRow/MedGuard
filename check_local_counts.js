const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');

// Path to medical.db
const dbPath = path.join(os.homedir(), 'AppData', 'Roaming', 'medical-platform', 'medical.db');

try {
    const db = new Database(dbPath, { readonly: true });
    console.log('Connected to SQLite at:', dbPath);
    
    const count = db.prepare('SELECT COUNT(*) as count FROM patients').get().count;
    console.log('Total Patients in SQLite:', count);
    
    const statuses = db.prepare('SELECT status, COUNT(*) as count FROM patients GROUP BY status').all();
    console.log('Statuses:', statuses);
    
    const doctors = db.prepare("SELECT COUNT(*) as count FROM patients WHERE data LIKE '%\"doctorId\":\"%'").get().count;
    console.log('Patients with any doctorId assigned:', doctors);

    const example = db.prepare("SELECT data FROM patients LIMIT 5").all();
    example.forEach((row, i) => {
        const data = JSON.parse(row.data);
        console.log(`Example ${i+1}: Name: ${data.name} | DoctorId: ${data.doctorId} | Status: ${data.status}`);
    });

    db.close();
} catch (err) {
    console.error('Error:', err.message);
}
