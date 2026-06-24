import os
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('backend/.env')
client = MongoClient(os.getenv('MONGO_URI'))
db = client.get_database()
p = db.patients

print("Source distribution:")
for s in p.aggregate([{"$group": {"_id": "$_source", "count": {"$sum": 1}}}]):
    print(f"  {s['_id']}: {s['count']}")

client.close()
