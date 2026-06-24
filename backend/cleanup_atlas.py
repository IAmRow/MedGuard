# cleanup_atlas.py
import pymongo
from pathlib import Path
import os

# Your Atlas connection string
MONGO_URI = "mongodb+srv://antonyheshmat_db_user:1vThcDbOOSa6eFeM@cluster0.blqdirc.mongodb.net/doctor_platform_v3?retryWrites=true&w=majority&appName=Cluster0"

# Path to your backend uploads folder
UPLOADS_DIR = Path(__file__).parent / "backend" / "uploads"

if not UPLOADS_DIR.exists():
    print(f"❌ Uploads folder not found at {UPLOADS_DIR}")
    print("Please adjust the path or run this script from the correct location.")
    exit(1)

print(f"📁 Uploads folder: {UPLOADS_DIR}")

def file_exists(filename):
    """Check if a file exists in the uploads folder."""
    if not filename:
        return False
    # URLs or data URLs are assumed to be valid (skip)
    if filename.startswith('http') or filename.startswith('data:'):
        return True
    # For local filenames, check existence
    return (UPLOADS_DIR / filename).exists()

# Connect to Atlas
print("🔗 Connecting to MongoDB Atlas...")
client = pymongo.MongoClient(MONGO_URI, serverSelectionTimeoutMS=10000)
try:
    client.admin.command('ping')
    print("✅ Connected to Atlas")
except Exception as e:
    print(f"❌ Connection failed: {e}")
    exit(1)

db = client.get_database()  # will use doctor_platform_v3
patients = db["patients"]

print("🔍 Scanning patients for invalid file references...")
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

print(f"\n✅ Cleaned {updated} patient records in MongoDB Atlas.")
client.close()