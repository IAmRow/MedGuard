#!/usr/bin/env python3
import sqlite3
import json
import os
import sys
from pathlib import Path
from datetime import datetime
import shutil

USER_DATA_PATH = Path(os.path.expanduser("~")) / "AppData" / "Roaming" / "medical-platform"
DB_PATH = USER_DATA_PATH / "medical.db"
BACKUP_DIR = USER_DATA_PATH / "backups" / f"cleanup_fixed_{datetime.now().strftime('%Y%m%d_%H%M%S')}"

def print_section(title):
    print("\n" + "=" * 70)
    print(f"  {title}")
    print("=" * 70)

def backup_sqlite():
    if not DB_PATH.exists():
        print(f"❌ SQLite database not found at {DB_PATH}")
        return False
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    backup_file = BACKUP_DIR / "medical.db"
    shutil.copy2(DB_PATH, backup_file)
    print(f"✅ SQLite backup saved to {backup_file}")
    return True

def normalize_path(path_str):
    """Convert Windows backslashes to forward slashes and return Path object."""
    return USER_DATA_PATH / path_str.replace('\\', '/')

def file_exists(file_path_str):
    """Check if a file exists, handling both relative and absolute paths."""
    if not file_path_str:
        return False
    # If it's a full URL or data URL, skip (we can't check locally)
    if file_path_str.startswith('http://') or file_path_str.startswith('https://') or file_path_str.startswith('data:'):
        return True  # assume exists, we can't verify
    # If it's a local path
    try:
        full_path = normalize_path(file_path_str)
        return full_path.exists()
    except Exception:
        return False

def clean_sqlite(conn):
    cursor = conn.cursor()
    print("\n🔍 Scanning SQLite for invalid file references...")

    # 1. Clean files table
    cursor.execute("SELECT file_id, file_path FROM files")
    files_rows = cursor.fetchall()
    deleted_files = 0
    for file_id, file_path in files_rows:
        if not file_exists(file_path):
            cursor.execute("DELETE FROM files WHERE file_id = ?", (file_id,))
            deleted_files += 1
            print(f"  🗑️ Deleted files entry: {file_path}")
    print(f"✅ Deleted {deleted_files} orphaned entries from files table.")

    # 2. Clean patients.data JSON
    cursor.execute("SELECT id, data FROM patients")
    patients = cursor.fetchall()
    updated_patients = 0
    for pid, data_json in patients:
        try:
            data = json.loads(data_json)
            changed = False

            # Check lastScan
            last_scan = data.get('lastScan')
            if last_scan and not file_exists(last_scan):
                print(f"  🗑️ Removing missing lastScan for {pid}: {last_scan}")
                data['lastScan'] = None
                changed = True

            # Check AI result images
            ai = data.get('aiResults')
            if ai and isinstance(ai, dict):
                ai_changed = False
                for field in ['result2dImage', 'result25dImage', 'resultEnsembleImage']:
                    img = ai.get(field)
                    if img and not file_exists(img):
                        print(f"  🗑️ Removing missing AI image {field} for {pid}: {img}")
                        ai[field] = None
                        ai_changed = True
                if ai_changed:
                    data['aiResults'] = ai
                    changed = True

            if changed:
                cursor.execute("UPDATE patients SET data = ? WHERE id = ?", (json.dumps(data), pid))
                updated_patients += 1
        except Exception as e:
            print(f"⚠️ Error processing patient {pid}: {e}")
    conn.commit()
    print(f"✅ Updated {updated_patients} patient records (removed missing file references).")

def main():
    print_section("MEDICAL PLATFORM DATA CLEANUP (FIXED)")
    print(f"SQLite database: {DB_PATH}")
    print(f"Backup directory: {BACKUP_DIR}")
    if not backup_sqlite():
        sys.exit(1)
    conn = sqlite3.connect(DB_PATH)
    clean_sqlite(conn)
    conn.close()
    print_section("CLEANUP COMPLETE")
    print(f"✅ Backup saved to: {BACKUP_DIR}")
    print("✅ You can now restart your Electron app.")

if __name__ == "__main__":
    main()
