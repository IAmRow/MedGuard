import os
from pymongo import MongoClient
from dotenv import load_dotenv

# Try to find .env in current or backend dir
env_path = os.path.join('backend', '.env')
if os.path.exists(env_path):
    load_dotenv(env_path)
else:
    load_dotenv()

uri = os.getenv('MONGO_URI')
if not uri:
    print("Error: MONGO_URI not found in environment or .env")
    exit(1)

# Extract DB name from URI (handle various formats)
# e.g. mongodb+srv://user:pass@host/dbname?options
# e.g. mongodb://host:port/dbname
import re
match = re.search(r'/([^/?]+)(\?|$)', uri)
if match:
    db_name = match.group(1)
else:
    db_name = "test" # Default fallback

client = MongoClient(uri)
db = client[db_name]
p = db.patients

print(f"Database: {db_name}")
print(f"Total patients: {p.count_documents({})}")
print(f"Pending patients: {p.count_documents({'status': 'pending'})}")
print(f"Active/Other patients: {p.count_documents({'status': {'$ne': 'pending'}})}")

# Check for doctorId distribution
docs = p.aggregate([
    {"$group": {"_id": "$doctorId", "count": {"$sum": 1}}}
])
print("\nDoctorId distribution:")
for d in docs:
    print(f"  {d['_id']}: {d['count']}")

client.close()
