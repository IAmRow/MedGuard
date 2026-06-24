import sqlite3
import requests
import json
import os
from datetime import datetime

# --- CONFIGURATION ---
API_URL = "http://localhost:5000/patients"

def fix_database():
    # Typical Windows AppData path for Electron
    db_path = os.path.join(os.environ['APPDATA'], 'medical-platform', 'medical.db')
    
    print(f"[INFO] Looking for database at: {db_path}")
    if not os.path.exists(db_path):
        # Try alternate path
        alt_path = os.path.join(os.environ['APPDATA'], 'medical-platform-data', 'medical.db')
        if os.path.exists(alt_path):
            db_path = alt_path
        else:
            print("[ERROR] Database not found! Please ensure Electron has been run at least once.")
            return

    try:
        # 1. Fetch data from Web API
        print(f"[NET] Fetching fresh data from {API_URL}...")
        try:
            response = requests.get(API_URL, params={"limit": 5000, "includePending": "true"}, timeout=10)
            response.raise_for_status()
        except Exception as api_err:
            print(f"[ERROR] API Error: {api_err}")
            print("[HINT] Make sure your backend server is running on port 5000.")
            return
        
        server_patients = response.json()
        if isinstance(server_patients, dict):
            server_patients = server_patients.get('patients', [])
        
        print(f"[INFO] Received {len(server_patients)} patients from server.")

        # 2. Connect to SQLite
        conn = sqlite3.connect(db_path)
        cursor = conn.cursor()

        # 3. Aggressive Wipe of server-linked data
        print("[DB] Cleaning local database (removing synced records)...")
        cursor.execute("DELETE FROM patients WHERE server_id IS NOT NULL OR id NOT LIKE 'local_%'")
        
        # 4. Insert server patients
        print("[DB] Inserting fresh server data...")
        count = 0
        for p in server_patients:
            p_id = p.get('_id') or p.get('id')
            if not p_id: continue
            
            # CRITICAL: Clean local paths before storing
            def is_local_path(p_val):
                if not p_val:
                    return False
                s = str(p_val).lower()
                return (s.startswith('files/') or s.startswith('files\\') or
                        'local-file://' in s)
            
            # Get and clean lastScan
            last_scan = p.get('lastScan') or p.get('last_scan')
            if is_local_path(last_scan):
                print(f"[CLEAN] Stripping local lastScan for {p.get('name', p_id)}: {str(last_scan)[:60]}")
                last_scan = None
            
            # Clean JSON data blob too (remove local paths from aiResults)
            p_clean = dict(p)
            if is_local_path(p_clean.get('lastScan')):
                p_clean['lastScan'] = None
            ai = p_clean.get('aiResults', {})
            if ai:
                ai_clean = dict(ai)
                for ai_field in ('result2dImage', 'result25dImage', 'resultEnsembleImage'):
                    if is_local_path(ai_clean.get(ai_field)):
                        print(f"[CLEAN] Stripping local {ai_field} for {p.get('name', p_id)}")
                        ai_clean[ai_field] = None
                p_clean['aiResults'] = ai_clean
            data_json = json.dumps(p_clean)
            
            created_at = p.get('createdAt') or p.get('created_at') or datetime.now().isoformat()
            updated_at = p.get('updatedAt') or p.get('updated_at') or created_at
            last_modified = int(datetime.now().timestamp() * 1000)
            status = p.get('status', 'active')
            
            # Clean JSON data blob too
            p_clean = dict(p)
            if is_local_path(p_clean.get('lastScan')):
                p_clean['lastScan'] = None
            ai = p_clean.get('aiResults', {})
            if ai:
                ai_clean = dict(ai)
                for ai_field in ('result2dImage', 'result25dImage', 'resultEnsembleImage'):
                    if is_local_path(ai_clean.get(ai_field)):
                        print(f"[CLEAN] Stripping local {ai_field} for {p.get('name', p_id)}")
                        ai_clean[ai_field] = None
                p_clean['aiResults'] = ai_clean
            data_json = json.dumps(p_clean)

            try:
                cursor.execute('''
                    INSERT OR REPLACE INTO patients 
                    (id, data, created_at, updated_at, pending_sync, synced, server_id, last_scan, _lastModified, status)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ''', (
                    p_id, 
                    data_json, 
                    created_at, 
                    updated_at, 
                    0,    # pending_sync = 0
                    1,    # synced = 1
                    p_id, # server_id
                    last_scan,
                    last_modified,
                    status
                ))
                count += 1
            except Exception as ins_err:
                print(f"[WARN] Error inserting {p_id}: {ins_err}")

        # 5. Reset lastSync store
        config_path = os.path.join(os.path.dirname(db_path), 'medical-platform-data.json')
        if not os.path.exists(config_path):
            config_path = os.path.join(os.path.dirname(db_path), 'config.json')

        if os.path.exists(config_path):
            try:
                with open(config_path, 'r') as f:
                    config = json.load(f)
                config['lastSync'] = int(datetime.now().timestamp() * 1000)
                with open(config_path, 'w') as f:
                    json.dump(config, f, indent=2)
                print("[INFO] Sync timestamp updated in config.")
            except:
                pass

        conn.commit()

        # Verify final counts
        cursor2 = conn.cursor()
        cursor2.execute('SELECT COUNT(*) FROM patients')
        final_total = cursor2.fetchone()[0]
        cursor2.execute("SELECT COUNT(*) FROM patients WHERE status = 'active'")
        final_active = cursor2.fetchone()[0]
        conn.close()

        print(f"[DONE] SUCCESS! {count} patients inserted/updated.")
        print(f"[VERIFY] SQLite now has {final_total} total rows ({final_active} active).")
        print("[HINT] Close and re-open your Electron app now.")

    except Exception as e:
        print(f"[FATAL] Fatal Error: {str(e)}")

if __name__ == "__main__":
    fix_database()
