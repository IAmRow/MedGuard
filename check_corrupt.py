import os
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('backend/.env')
client = MongoClient(os.getenv('MONGO_URI'))
db = client.get_database()
p = db.patients

print("Checking for patients with missing or null fields...")
all_p = list(p.find({}))
for doc in all_p:
    missing = []
    if not doc.get('name'): missing.append('name')
    if not doc.get('age'): missing.append('age')
    if not doc.get('gender'): missing.append('gender')
    if not doc.get('status'): missing.append('status')
    
    if missing:
        print(f"Patient {doc['_id']} is missing fields: {missing}")

print("\nDone.")
client.close()
