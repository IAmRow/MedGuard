import sqlite3
import json
import pymongo
from bson import ObjectId
from pathlib import Path
from datetime import datetime

SQLITE_DB = Path.home() / "AppData/Roaming/medical-platform/medical.db"
MONGO_URI = "mongodb+srv://antonyheshmat_db_user:1vThcDbOOSa6eFeM@cluster0.blqdirc.mongodb.net/doctor_platform_v3?retryWrites=true&w=majority&appName=Cluster0"

def convert_mongo_doc(obj):
    if isinstance(obj, dict):
        return {k: convert_mongo_doc(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [convert_mongo_doc(item) for item in obj]
    elif isinstance(obj, ObjectId):
        return str(obj)
    elif isinstance(obj, datetime):
        return obj.isoformat()
    else:
        return obj

def sync_patients():
    try:
        client = pymongo.MongoClient(MONGO_URI, serverSelectionTimeoutMS=10000)
        client.admin.command('ping')
        db = client.get_database()
        mongo_patients = list(db["patients"].find())
        mongo_ids = {str(p["_id"]) for p in mongo_patients}
        print(f"MongoDB patients: {len(mongo_ids)}")
    except Exception as e:
        print(f"MongoDB connection error: {e}")
        return

    if not SQLITE_DB.exists():
        print("SQLite DB not found, creating...")
        conn = sqlite3.connect(SQLITE_DB)
        conn.close()

    conn = sqlite3.connect(SQLITE_DB)
    cur = conn.cursor()
    cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='patients'")
    if not cur.fetchone():
        print("Creating patients table...")
        cur.execute('''
            CREATE TABLE patients (
                id TEXT PRIMARY KEY,
                data TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                pending_sync INTEGER DEFAULT 0,
                synced INTEGER DEFAULT 0,
                server_id TEXT,
                last_scan TEXT,
                _lastModified INTEGER DEFAULT 0
            )
        ''')
        conn.commit()

    cur.execute("SELECT id, pending_sync FROM patients")
    sqlite_rows = cur.fetchall()
    sqlite_ids = {row[0] for row in sqlite_rows}
    print(f"SQLite patients: {len(sqlite_ids)}")

    # Add missing patients
    missing_ids = mongo_ids - sqlite_ids
    if missing_ids:
        print(f"Adding {len(missing_ids)} missing patients...")
        for pid in missing_ids:
            mongo_patient = db["patients"].find_one({"_id": ObjectId(pid)})
            if not mongo_patient:
                continue
            data = convert_mongo_doc(mongo_patient)
            data["id"] = pid
            data["_id"] = pid
            if "_lastModified" not in data:
                data["_lastModified"] = int(datetime.now().timestamp() * 1000)
            json_data = json.dumps(data)
            cur.execute('''
                INSERT INTO patients (id, data, created_at, updated_at, _lastModified, pending_sync, synced, server_id, last_scan)
                VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?)
            ''', (pid, json_data, data.get("created_at", ""), data.get("updated_at", ""), data["_lastModified"], pid, data.get("lastScan")))
            print(f"  Added {pid} ({data.get('name', 'Unknown')})")
        conn.commit()

    # Remove orphaned patients (in SQLite but not in MongoDB)
    orphan_ids = sqlite_ids - mongo_ids
    if orphan_ids:
        print(f"Removing {len(orphan_ids)} orphaned patients from SQLite...")
        for pid in orphan_ids:
            cur.execute("DELETE FROM patients WHERE id = ?", (pid,))
            print(f"  Removed {pid}")
        conn.commit()

    # Reset stuck pending_sync flags
    cur.execute("UPDATE patients SET pending_sync = 0, synced = 1 WHERE pending_sync = 1")
    reset_count = cur.rowcount
    if reset_count > 0:
        print(f"Reset {reset_count} stuck pending_sync flags")
        conn.commit()

    conn.close()
    client.close()
    print("Sync complete. All patients reconciled.")

if __name__ == "__main__":
    sync_patients()
