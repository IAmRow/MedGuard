import sqlite3
import os
from pathlib import Path

# Electron user data path for Windows
user_data_path = Path(os.path.expanduser("~")) / "AppData" / "Roaming" / "medical-platform"
db_path = user_data_path / "medical.db"

if not db_path.exists():
    print(f"❌ Database not found at: {db_path}")
    exit(1)

try:
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM patients")
    count = cursor.fetchone()[0]
    print(f"📊 Local SQLite contains {count} patients.")
    conn.close()
except sqlite3.Error as e:
    print(f"❌ SQLite error: {e}")
    exit(1)