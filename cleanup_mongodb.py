# cleanup_mongodb.py
import pymongo
import os
from pathlib import Path

MONGO_URI = "mongodb://localhost:27017/medical-platform"  # change if different
UPLOADS_DIR = Path(__file__).parent / "backend" / "uploads"

if not UPLOADS_DIR.exists():
    UPLOADS_DIR = Path.cwd() / "uploads"
    if not UPLOADS_DIR.exists():
        print("❌ Uploads folder not found. Please set the correct path.")
        exit(1)

def file_exists(filename):
    if not filename or filename.startswith('http') or filename.startswith('data:'):
        return True  # assume valid if it's a URL or data URL
    return (UPLOADS_DIR / filename).exists()

client = pymongo.MongoClient(MONGO_URI)
db = client.get_database()
patients = db["patients"]

print("🔍 Scanning MongoDB for invalid file references...")
updated = 0

for patient in patients.find():
    changed = False
    updates = {}

    # Check lastScan
    last_scan = patient.get("lastScan")
    if last_scan and not file_exists(last_scan):
        print(f"  🗑️ Removing lastScan for {patient['_id']}: {last_scan}")
        updates["lastScan"] = None
        changed = True

    # Check AI results
    ai = patient.get("aiResults")
    if ai and isinstance(ai, dict):
        ai_updates = {}
        for field in ["result2dImage", "result25dImage", "resultEnsembleImage"]:
            img = ai.get(field)
            if img and not file_exists(img):
                print(f"  🗑️ Removing AI image {field} for {patient['_id']}: {img}")
                ai_updates[field] = None
                changed = True
        if ai_updates:
            updates["aiResults"] = {**ai, **ai_updates}

    if changed:
        patients.update_one({"_id": patient["_id"]}, {"$set": updates})
        updated += 1

print(f"✅ Cleaned {updated} patient records in MongoDB.")
client.close()