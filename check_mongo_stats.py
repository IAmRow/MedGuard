import os
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('backend/.env')
client = MongoClient(os.getenv('MONGO_URI'))
db = client.get_database()
p = db.patients

print("Status distribution:")
for s in p.aggregate([{"$group": {"_id": "$status", "count": {"$sum": 1}}}]):
    print(f"  {s['_id']}: {s['count']}")

print("\nPatients missing name, age, or gender:")
missing = p.count_documents({"$or": [{"name": {"$exists": False}}, {"age": {"$exists": False}}, {"gender": {"$exists": False}}]})
print(f"  Count: {missing}")

client.close()
