# fix_ghost_everywhere.py
import pymongo
import sqlite3
import os
from bson import ObjectId
import sys
from pathlib import Path

# --- CONFIGURATION ---
MONGO_URI = "mongodb+srv://antonyheshmat_db_user:1vThcDbOOSa6eFeM@cluster0.blqdirc.mongodb.net/doctor_platform_v3?retryWrites=true&w=majority&appName=Cluster0"
DB_NAME = "doctor_platform_v3"

# Attempt to find the Electron SQLite DB
# Usually: C:\Users\<Name>\AppData\Roaming\medical-platform\medical.db
USER_PROFILE = os.environ.get('USERPROFILE', '')
POSSIBLE_SQLITE_PATHS = [
    Path(USER_PROFILE) / "AppData" / "Roaming" / "medical-platform" / "medical.db",
    Path(USER_PROFILE) / "AppData" / "Roaming" / "medical-platform-current before mobile" / "medical.db",
    Path("d:/medical-platform-current before mobile/frontend/patients.db")
]

def cleanup_mongo(target):
    print(f"--- Cleaning up MongoDB for: {target}")
    try:
        client = pymongo.MongoClient(MONGO_URI)
        db = client[DB_NAME]
        patients = db["patients"]
        
        # Delete by ID
        if len(target) == 24:
            res = patients.delete_one({"_id": ObjectId(target)})
            if res.deleted_count > 0:
                print(f"  [OK] Deleted by ID from MongoDB")
                return True
        
        # Delete by Name
        res = patients.delete_many({"name": {"$regex": f"^{target}$", "$options": "i"}})
        if res.deleted_count > 0:
            print(f"  [OK] Deleted {res.deleted_count} record(s) by Name from MongoDB")
            return True
        
        print("  [WARN] Not found in MongoDB")
        return False
    except Exception as e:
        print(f"  [ERROR] MongoDB Error: {e}")
        return False

def cleanup_sqlite(target):
    print(f"--- Searching for local SQLite databases...")
    found_any = False
    for db_path in POSSIBLE_SQLITE_PATHS:
        if not db_path.exists():
            continue
            
        print(f"  [DB] Found DB: {db_path}")
        try:
            conn = sqlite3.connect(str(db_path))
            cursor = conn.cursor()
            
            # Delete by ID (matches 'id' or 'server_id')
            cursor.execute("DELETE FROM patients WHERE id = ? OR server_id = ?", (target, target))
            
            # Delete by Name (requires parsing the JSON 'data' column, but easier to just use LIKE)
            cursor.execute("DELETE FROM patients WHERE data LIKE ?", (f'%"{target}"%',))
            
            # Also clean up pending operations
            cursor.execute("DELETE FROM pending_operations WHERE patient_id = ?", (target,))
            
            if conn.total_changes > 0:
                print(f"    [OK] Deleted {conn.total_changes} record(s) from SQLite")
                found_any = True
            
            conn.commit()
            conn.close()
        except Exception as e:
            print(f"    [ERROR] SQLite Error: {e}")
    
    if not found_any:
        print("  [WARN] No matching records found in local SQLite databases")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python fix_ghost_everywhere.py <PatientID_or_Name>")
    else:
        target = sys.argv[1]
        cleanup_mongo(target)
        cleanup_sqlite(target)
        print("\nGhost removal process completed.")
