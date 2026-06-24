#!/usr/bin/env python3
import sqlite3, json, pymongo, requests, time
from pathlib import Path
from datetime import datetime
from bson import ObjectId

SQLITE_DB = Path.home() / "AppData/Roaming/medical-platform/medical.db"
BACKEND = "http://127.0.0.1:5000"
MONGO_URI = "mongodb+srv://antonyheshmat_db_user:1vThcDbOOSa6eFeM@cluster0.blqdirc.mongodb.net/doctor_platform_v3?retryWrites=true&w=majority&appName=Cluster0"

def section(t): print("\n" + "="*70 + f"\n  {t}\n" + "="*70)

section("BACKEND & SSE")
try:
    r = requests.get(f"{BACKEND}/health", timeout=3)
    print(f"✅ Backend: {BACKEND} (status {r.status_code})")
except Exception as e:
    print(f"❌ Backend unreachable: {e}\nStart backend first!")
    exit(1)
try:
    r = requests.get(f"{BACKEND}/api/events", stream=True, timeout=3, headers={"Accept":"text/event-stream"})
    print("✅ SSE endpoint responds (200)" if r.status_code==200 else f"⚠️ SSE status {r.status_code}")
except: print("❌ SSE endpoint error")

section("MONGODB ATLAS")
try:
    client = pymongo.MongoClient(MONGO_URI, serverSelectionTimeoutMS=8000)
    client.admin.command('ping')
    db = client.get_database()
    patients = db["patients"]
    mongo = {str(p["_id"]): {"name":p.get("name","?"), "mod":p.get("_lastModified",0)} for p in patients.find()}
    print(f"✅ MongoDB connected – {len(mongo)} patients")
except Exception as e:
    print(f"❌ MongoDB error: {e}")
    mongo = {}

section("SQLITE (ELECTRON)")
if not SQLITE_DB.exists():
    print(f"❌ SQLite not found at {SQLITE_DB}")
    sqlite = {}
else:
    conn = sqlite3.connect(SQLITE_DB)
    cur = conn.cursor()
    cur.execute("SELECT id, data, _lastModified, pending_sync, synced FROM patients")
    sqlite = {}
    for pid, data_json, mod, pending, synced in cur.fetchall():
        try:
            data = json.loads(data_json)
            sqlite[pid] = {"name":data.get("name","?"), "mod":mod or 0, "pending":pending, "synced":synced}
        except: pass
    conn.close()
    print(f"✅ SQLite – {len(sqlite)} patients")

section("COMPARISON & PENDING")
all_ids = set(mongo.keys()) | set(sqlite.keys())
print(f"Total unique patients: {len(all_ids)}")
print(f"  In MongoDB: {len(mongo)}")
print(f"  In SQLite:  {len(sqlite)}")
missing_in_sqlite = set(mongo.keys()) - set(sqlite.keys())
missing_in_mongo = set(sqlite.keys()) - set(mongo.keys())
if missing_in_sqlite:
    print(f"\n⚠️ {len(missing_in_sqlite)} patients in MongoDB but NOT in SQLite:")
    for pid in list(missing_in_sqlite)[:5]: print(f"   - {pid} ({mongo[pid]['name']})")
if missing_in_mongo:
    print(f"\n⚠️ {len(missing_in_mongo)} patients in SQLite but NOT in MongoDB:")
    for pid in list(missing_in_mongo)[:5]: print(f"   - {pid} ({sqlite[pid]['name']})")

pending = [pid for pid, d in sqlite.items() if d.get("pending") == 1]
if pending:
    print(f"\n⏳ Patients with pending_sync=1 in SQLite: {len(pending)}")
    for pid in pending[:5]: print(f"   - {pid} ({sqlite[pid]['name']})")
else:
    print("\n✅ No pending_sync patients in SQLite")

# Check if backend sync endpoint is responding
try:
    r = requests.post(f"{BACKEND}/sync", json={"patients":[], "deletions":[], "lastSync":0}, timeout=5)
    print(f"\n✅ Sync endpoint responds (status {r.status_code})")
except Exception as e:
    print(f"\n❌ Sync endpoint error: {e}")

section("RECENT UPDATES (last 10 min)")
cutoff = (datetime.now().timestamp() * 1000) - 10*60*1000
recent_mongo = [pid for pid, d in mongo.items() if d["mod"] > cutoff]
recent_sqlite = [pid for pid, d in sqlite.items() if d["mod"] > cutoff]
print(f"Modified in MongoDB in last 10 min: {len(recent_mongo)}")
print(f"Modified in SQLite in last 10 min: {len(recent_sqlite)}")

if len(recent_sqlite) > 0:
    print("\n🔍 Last 3 modified in SQLite:")
    sorted_sqlite = sorted(sqlite.items(), key=lambda x: x[1]["mod"], reverse=True)[:3]
    for pid, d in sorted_sqlite:
        print(f"   {pid} ({d['name']}) mod={d['mod']} pending={d['pending']}")

section("RECOMMENDATIONS")
print("""1. If patients are missing in SQLite → run sync in Electron (click 'Sync Now').
2. If pending_sync patients exist → check backend connectivity and sync logs.
3. If timestamps differ → run the full sync fix script (sync_and_fix_patients.py).
4. For real-time updates: ensure 'eventsource' is installed in frontend (npm install eventsource).
5. Check Electron DevTools (Ctrl+Shift+I) for any sync or network errors.""")
