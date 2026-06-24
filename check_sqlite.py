import sqlite3
import os
import json

db_path = os.path.join(os.environ['APPDATA'], 'medical-platform', 'medical.db')
print('DB path:', db_path)
print('DB exists:', os.path.exists(db_path))

conn = sqlite3.connect(db_path)
cur = conn.cursor()

# Total count
cur.execute('SELECT COUNT(*) FROM patients')
print('\nTotal rows:', cur.fetchone()[0])

# Status distribution
cur.execute('SELECT status, COUNT(*) as c FROM patients GROUP BY status')
print('\nStatus distribution:')
for row in cur.fetchall():
    print(' ', row)

# Not pending (what dashboard shows)
cur.execute("SELECT COUNT(*) FROM patients WHERE status IS NULL OR status != 'pending'")
print('\nNot-pending count (what patientsGetAll(includePending=false) returns):', cur.fetchone()[0])

# Check last_scan column vs JSON blob lastScan for first 5 rows
cur.execute('SELECT id, last_scan, data FROM patients ORDER BY created_at DESC LIMIT 5')
print('\nSample last_scan column vs JSON lastScan:')
for row in cur.fetchall():
    patient_id = row[0]
    last_scan_col = row[1]
    try:
        data = json.loads(row[2])
        json_lastscan = data.get('lastScan')
    except:
        json_lastscan = 'PARSE_ERROR'
    print(f'  ID ...{patient_id[-8:]}: col={repr(last_scan_col)[:50]}  json={repr(json_lastscan)[:50] if json_lastscan else None}')

# Check for any patients with 'pending' in JSON data but different in status column
cur.execute("SELECT COUNT(*) FROM patients WHERE status = 'pending'")
print('\nPending count:', cur.fetchone()[0])

# Check created_at format - are they ISO strings?
cur.execute('SELECT created_at FROM patients LIMIT 3')
print('\nSample created_at values:')
for row in cur.fetchall():
    print(' ', row[0])

conn.close()
print('\nDone.')
