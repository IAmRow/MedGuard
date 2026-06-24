#!/usr/bin/env python3
"""
Cleanup script for Medical Platform - removes invalid image references
from both Electron (SQLite) and Web (MongoDB) while keeping correct data.
"""

import sqlite3
import json
import os
import sys
from pathlib import Path
from datetime import datetime
import shutil

# ========== CONFIGURATION ==========
USER_DATA_PATH = Path(os.path.expanduser("~")) / "AppData" / "Roaming" / "medical-platform"
DB_PATH = USER_DATA_PATH / "medical.db"
BACKUP_DIR = USER_DATA_PATH / "backups" / f"cleanup_{datetime.now().strftime('%Y%m%d_%H%M%S')}"

# MongoDB (optional) – only if you have pymongo installed and MongoDB running
USE_MONGO = False
MONGO_URI = "mongodb://localhost:27017/medical-platform"  # change if needed

def print_section(title):
    print("\n" + "=" * 70)
    print(f"  {title}")
    print("=" * 70)

def backup_sqlite():
    """Create a backup of the SQLite database before changes."""
    if not DB_PATH.exists():
        print(f"❌ SQLite database not found at {DB_PATH}")
        return False
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    backup_file = BACKUP_DIR / "medical.db"
    shutil.copy2(DB_PATH, backup_file)
    print(f"✅ SQLite backup saved to {backup_file}")
    return True

def ensure_sqlite_schema(conn):
    """Ensure all required columns exist in patients table."""
    cursor = conn.cursor()
    cursor.execute("PRAGMA table_info(patients)")
    existing_cols = {row[1] for row in cursor.fetchall()}
    required_cols = {
        '_lastModified': 'INTEGER DEFAULT 0',
        'synced': 'INTEGER DEFAULT 0',
        'pending_sync': 'INTEGER DEFAULT 0',
        'server_id': 'TEXT'
    }
    for col, col_type in required_cols.items():
        if col not in existing_cols:
            try:
                cursor.execute(f"ALTER TABLE patients ADD COLUMN {col} {col_type}")
                print(f"✅ Added missing column: {col}")
            except Exception as e:
                print(f"⚠️ Could not add {col}: {e}")
    conn.commit()

def clean_sqlite_invalid_references(conn):
    """
    Remove references to image files that do not exist on disk.
    Updates:
        - files table: delete rows where file_path points to missing file
        - patients.data JSON: set lastScan and aiResults image fields to null if file missing
    """
    cursor = conn.cursor()
    print("\n🔍 Scanning SQLite for invalid file references...")

    # 1. Check files table
    cursor.execute("SELECT file_id, patient_id, file_path FROM files")
    files_rows = cursor.fetchall()
    deleted_files = 0
    for file_id, patient_id, file_path in files_rows:
        full_path = USER_DATA_PATH / file_path.replace('\\', '/')
        if not full_path.exists():
            cursor.execute("DELETE FROM files WHERE file_id = ?", (file_id,))
            deleted_files += 1
            print(f"  🗑️ Deleted files entry: {file_path} (missing file)")
    print(f"✅ Deleted {deleted_files} orphaned entries from files table.")

    # 2. Check patients.data JSON for missing lastScan / AI images
    cursor.execute("SELECT id, data FROM patients")
    patients = cursor.fetchall()
    updated_patients = 0
    for pid, data_json in patients:
        try:
            data = json.loads(data_json)
            changed = False

            # Check lastScan
            if data.get('lastScan'):
                last_scan = data['lastScan']
                # If it's a local file reference (starts with files/ or contains \)
                if 'files/' in last_scan or 'files\\' in last_scan:
                    full_path = USER_DATA_PATH / last_scan.replace('\\', '/')
                    if not full_path.exists():
                        print(f"  🗑️ Removing missing lastScan for {pid}: {last_scan}")
                        data['lastScan'] = None
                        changed = True

            # Check AI result images
            ai = data.get('aiResults')
            if ai and isinstance(ai, dict):
                for field in ['result2dImage', 'result25dImage', 'resultEnsembleImage']:
                    img_path = ai.get(field)
                    if img_path and ('files/' in img_path or 'files\\' in img_path):
                        full_path = USER_DATA_PATH / img_path.replace('\\', '/')
                        if not full_path.exists():
                            print(f"  🗑️ Removing missing AI image {field} for {pid}: {img_path}")
                            ai[field] = None
                            changed = True
                if changed:
                    data['aiResults'] = ai

            if changed:
                cursor.execute("UPDATE patients SET data = ? WHERE id = ?", (json.dumps(data), pid))
                updated_patients += 1
        except Exception as e:
            print(f"⚠️ Error processing patient {pid}: {e}")
    conn.commit()
    print(f"✅ Updated {updated_patients} patient records (removed missing file references).")

def clean_mongodb_invalid_references():
    """Connect to MongoDB and remove references to missing upload files."""
    if not USE_MONGO:
        print("\n⏭️ Skipping MongoDB cleanup (set USE_MONGO=True to enable).")
        return

    try:
        import pymongo
        client = pymongo.MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
        client.admin.command('ping')
        db = client.get_database()
        patients_col = db["patients"]
    except Exception as e:
        print(f"❌ Cannot connect to MongoDB: {e}")
        print("   Skipping MongoDB cleanup.")
        return

    print("\n🔍 Scanning MongoDB for invalid file references...")
    uploads_dir = Path(__file__).parent / "backend" / "uploads"
    if not uploads_dir.exists():
        uploads_dir = Path.cwd() / "uploads"   # fallback
        if not uploads_dir.exists():
            print("⚠️ Uploads folder not found; cannot verify server files.")
            return

    updated = 0
    for patient in patients_col.find({}, {"_id": 1, "lastScan": 1, "aiResults": 1}):
        changed = False
        pid = str(patient["_id"])
        updates = {}

        # Check lastScan
        last_scan = patient.get("lastScan")
        if last_scan and isinstance(last_scan, str) and not last_scan.startswith("http"):
            file_path = uploads_dir / last_scan
            if not file_path.exists():
                print(f"  🗑️ Removing missing lastScan for {pid}: {last_scan}")
                updates["lastScan"] = None
                changed = True

        # Check AI results
        ai = patient.get("aiResults")
        if ai and isinstance(ai, dict):
            ai_updates = {}
            for field in ['result2dImage', 'result25dImage', 'resultEnsembleImage']:
                img = ai.get(field)
                if img and isinstance(img, str) and not img.startswith("http"):
                    file_path = uploads_dir / img
                    if not file_path.exists():
                        print(f"  🗑️ Removing missing AI image {field} for {pid}: {img}")
                        ai_updates[field] = None
                        changed = True
            if ai_updates:
                updates["aiResults"] = {**ai, **ai_updates}

        if changed:
            patients_col.update_one({"_id": patient["_id"]}, {"$set": updates})
            updated += 1

    print(f"✅ Updated {updated} patient records in MongoDB.")

def main():
    print_section("MEDICAL PLATFORM DATA CLEANUP")
    print(f"SQLite database: {DB_PATH}")
    print(f"Backup directory: {BACKUP_DIR}")

    # 1. Backup SQLite
    if not backup_sqlite():
        print("❌ Cannot proceed without SQLite backup.")
        sys.exit(1)

    # 2. Connect to SQLite and fix schema + clean references
    conn = sqlite3.connect(DB_PATH)
    ensure_sqlite_schema(conn)
    clean_sqlite_invalid_references(conn)
    conn.close()

    # 3. Clean MongoDB if requested
    if USE_MONGO:
        clean_mongodb_invalid_references()

    print_section("CLEANUP COMPLETE")
    print(f"✅ Backup saved to: {BACKUP_DIR}")
    print("✅ You can now restart your Electron app and web backend.")
    print("   If everything works, you may delete the backup folder later.")

if __name__ == "__main__":
    main()