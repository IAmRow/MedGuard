import sqlite3
import json
import pymongo
from bson import ObjectId
from pathlib import Path
from datetime import datetime

def convert_to_serializable(obj):
    """Convert datetime and ObjectId to serializable types"""
    if isinstance(obj, datetime):
        return obj.isoformat()
    if isinstance(obj, ObjectId):
        return str(obj)
    if isinstance(obj, dict):
        return {k: convert_to_serializable(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [convert_to_serializable(item) for item in obj]
    return obj

SQLITE_DB = Path.home() / "AppData/Roaming/medical-platform/medical.db"
MONGO_URI = "mongodb+srv://antonyheshmat_db_user:1vThcDbOOSa6eFeM@cluster0.blqdirc.mongodb.net/doctor_platform_v3?retryWrites=true&w=majority&appName=Cluster0"

# Connect to MongoDB
client = pymongo.MongoClient(MONGO_URI)
db = client.get_database()
patients_mongo = db["patients"]

# Connect to SQLite
conn = sqlite3.connect(SQLITE_DB)
cur = conn.cursor()

# 1. Add missing patient "alfons" (69dea2436265e6132ad527bc)
try:
    missing_patient = patients_mongo.find_one({"_id": ObjectId("69dea2436265e6132ad527bc")})
except Exception as e:
    print(f"Error finding patient: {e}")
    missing_patient = None

if missing_patient:
    pid = str(missing_patient["_id"])
    # Convert to serializable
    data = convert_to_serializable(missing_patient.copy())
    data["_id"] = pid
    data["id"] = pid
    # Ensure _lastModified
    if "_lastModified" not in data:
        if "updatedAt" in data:
            # updatedAt is now string from conversion
            try:
                dt = datetime.fromisoformat(data["updatedAt"].replace('Z', '+00:00'))
                data["_lastModified"] = int(dt.timestamp() * 1000)
            except:
                data["_lastModified"] = int(datetime.now().timestamp() * 1000)
        else:
            data["_lastModified"] = int(datetime.now().timestamp() * 1000)
    json_data = json.dumps(data)
    cur.execute('''
        INSERT INTO patients (id, data, created_at, updated_at, _lastModified, pending_sync, synced, server_id, last_scan)
        VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?)
    ''', (pid, json_data, data.get("created_at", ""), data.get("updated_at", ""), data["_lastModified"], pid, data.get("lastScan")))
    print(f"✅ Added missing patient: {pid} ({data.get('name')})")
else:
    print("⚠️ Patient not found in MongoDB")

# 2. Reset stuck pending_sync = 1 to 0
cur.execute("UPDATE patients SET pending_sync = 0, synced = 1 WHERE pending_sync = 1")
print(f"✅ Reset {cur.rowcount} stuck pending_sync patients")

conn.commit()
conn.close()
client.close()
print("\n✅ Database sync complete. Restart Electron.")
