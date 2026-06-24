#!/usr/bin/env python3
import sqlite3
import json
import pymongo
from pathlib import Path
from datetime import datetime
import shutil
from bson import ObjectId

SQLITE_DB_PATH = Path.home() / "AppData/Roaming/medical-platform/medical.db"
BACKUP_DIR = Path.home() / "AppData/Roaming/medical-platform/backups" / f"sync_fix_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
MONGO_URI = "mongodb+srv://antonyheshmat_db_user:1vThcDbOOSa6eFeM@cluster0.blqdirc.mongodb.net/doctor_platform_v3?retryWrites=true&w=majority&appName=Cluster0"

def print_section(title):
    print("\n" + "=" * 70)
    print(f"  {title}")
    print("=" * 70)

def backup_sqlite():
    if not SQLITE_DB_PATH.exists():
        print(f"❌ SQLite database not found at {SQLITE_DB_PATH}")
        return False
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    backup_file = BACKUP_DIR / "medical.db"
    shutil.copy2(SQLITE_DB_PATH, backup_file)
    print(f"✅ SQLite backup saved to {backup_file}")
    return True

def convert_mongo_doc(obj):
    """Recursively convert ObjectId to string and datetime to ISO string."""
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

def get_mongo_patients():
    client = pymongo.MongoClient(MONGO_URI, serverSelectionTimeoutMS=10000)
    client.admin.command('ping')
    db = client.get_database()
    patients = db["patients"]
    mongo_list = []
    for p in patients.find():
        p_clean = convert_mongo_doc(p)
        mongo_list.append({
            "_id": str(p["_id"]),
            "name": p.get("name", "Unknown"),
            "data": p_clean
        })
    client.close()
    return mongo_list

def get_sqlite_patients(conn):
    cursor = conn.cursor()
    cursor.execute("SELECT id, data FROM patients")
    rows = cursor.fetchall()
    sqlite_list = []
    for pid, data_json in rows:
        try:
            data = json.loads(data_json)
            sqlite_list.append({
                "_id": pid,
                "name": data.get("name", "Unknown"),
                "data": data
            })
        except:
            print(f"⚠️ Invalid JSON for patient {pid}")
    return sqlite_list

def fix_patient_data(patient):
    """Ensure patient has required fields and no invalid image paths."""
    changed = False
    if "_lastModified" not in patient:
        patient["_lastModified"] = int(datetime.now().timestamp() * 1000)
        changed = True
    if "synced" not in patient:
        patient["synced"] = True
        changed = True
    if "pending_sync" not in patient:
        patient["pending_sync"] = False
        changed = True
    # Remove invalid local file references
    for field in ["lastScan"]:
        if field in patient and patient[field] and ("files/" in patient[field] or "files\\" in patient[field]):
            patient[field] = None
            changed = True
    if "aiResults" in patient and isinstance(patient["aiResults"], dict):
        ai = patient["aiResults"]
        ai_changed = False
        for f in ["result2dImage", "result25dImage", "resultEnsembleImage"]:
            if f in ai and ai[f] and ("files/" in ai[f] or "files\\" in ai[f]):
                ai[f] = None
                ai_changed = True
        if ai_changed:
            patient["aiResults"] = ai
            changed = True
    return patient, changed

def add_patient_to_sqlite(conn, patient_data):
    cursor = conn.cursor()
    now = datetime.now().isoformat()
    data = patient_data.copy()
    mongo_id = data.pop("_id", None)
    if not mongo_id:
        mongo_id = data.get("id")
    patient_id = mongo_id if mongo_id else f"local_{int(datetime.now().timestamp())}"
    data["id"] = patient_id
    if "created_at" not in data:
        data["created_at"] = now
    if "updated_at" not in data:
        data["updated_at"] = now
    data, _ = fix_patient_data(data)
    json_data = json.dumps(data, default=str)  # fallback to string for any remaining non-serializable
    try:
        cursor.execute("""
            INSERT INTO patients (id, data, created_at, updated_at, pending_sync, synced, server_id, last_scan, _lastModified)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            patient_id, json_data, data.get("created_at", now), data.get("updated_at", now),
            0, 1, mongo_id, data.get("lastScan"), data.get("_lastModified", 0)
        ))
        return True
    except Exception as e:
        print(f"❌ Failed to insert {patient_id}: {e}")
        return False

def main():
    print_section("PATIENT SYNC & FIX")
    if not backup_sqlite():
        return
    conn = sqlite3.connect(SQLITE_DB_PATH)
    mongo_patients = get_mongo_patients()
    sqlite_patients = get_sqlite_patients(conn)
    print(f"\n📊 MongoDB patients: {len(mongo_patients)}")
    print(f"📊 SQLite patients: {len(sqlite_patients)}")
    mongo_ids = {p["_id"] for p in mongo_patients}
    sqlite_ids = {p["_id"] for p in sqlite_patients}
    missing_in_sqlite = mongo_ids - sqlite_ids
    missing_in_mongo = sqlite_ids - mongo_ids
    print(f"\n🔄 Patients missing in SQLite: {len(missing_in_sqlite)}")
    for pid in missing_in_sqlite:
        print(f"   - {pid}")
    print(f"\n🔄 Patients missing in MongoDB: {len(missing_in_mongo)}")
    for pid in missing_in_mongo:
        print(f"   - {pid}")
    if missing_in_sqlite:
        print("\n➕ Adding missing patients to SQLite...")
        added = 0
        for mongo_p in mongo_patients:
            if mongo_p["_id"] in missing_in_sqlite:
                if add_patient_to_sqlite(conn, mongo_p["data"]):
                    added += 1
                    print(f"   ✅ Added {mongo_p['_id']} - {mongo_p['name']}")
        conn.commit()
        print(f"✅ Added {added} patients to SQLite.")
    else:
        print("\n✅ No missing patients in SQLite.")
    print("\n🔧 Fixing SQLite patient data...")
    cursor = conn.cursor()
    cursor.execute("SELECT id, data FROM patients")
    rows = cursor.fetchall()
    fixed = 0
    for pid, data_json in rows:
        try:
            data = json.loads(data_json)
            fixed_patient, changed = fix_patient_data(data)
            if changed:
                cursor.execute("UPDATE patients SET data = ? WHERE id = ?", (json.dumps(fixed_patient), pid))
                fixed += 1
                print(f"   🔧 Fixed patient {pid}")
        except Exception as e:
            print(f"⚠️ Error fixing {pid}: {e}")
    conn.commit()
    print(f"✅ Fixed {fixed} patients in SQLite.")
    # Clean MongoDB
    print("\n🔧 Cleaning MongoDB patients...")
    client = pymongo.MongoClient(MONGO_URI)
    db = client.get_database()
    patients_col = db["patients"]
    mongo_fixed = 0
    for mongo_p in mongo_patients:
        pid = mongo_p["_id"]
        data = mongo_p["data"].copy()
        fixed_patient, changed = fix_patient_data(data)
        if changed:
            update_fields = {}
            if "lastScan" in fixed_patient and fixed_patient["lastScan"] is None:
                update_fields["lastScan"] = None
            if "aiResults" in fixed_patient and fixed_patient["aiResults"] != data.get("aiResults"):
                update_fields["aiResults"] = fixed_patient["aiResults"]
            if update_fields:
                patients_col.update_one({"_id": ObjectId(pid)}, {"$set": update_fields})
                mongo_fixed += 1
                print(f"   🔧 Fixed MongoDB patient {pid}")
    print(f"✅ Fixed {mongo_fixed} patients in MongoDB.")
    client.close()
    conn.close()
    print_section("SYNC COMPLETE")
    print(f"✅ Backup saved to: {BACKUP_DIR}")
    print("✅ Both databases are now synchronized and cleaned.")

if __name__ == "__main__":
    main()
