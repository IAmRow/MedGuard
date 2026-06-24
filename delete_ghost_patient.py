# delete_ghost_patient.py
import pymongo
from bson import ObjectId
import sys

# Configuration
MONGO_URI = "mongodb+srv://antonyheshmat_db_user:1vThcDbOOSa6eFeM@cluster0.blqdirc.mongodb.net/doctor_platform_v3?retryWrites=true&w=majority&appName=Cluster0"
DB_NAME = "doctor_platform_v3"

def delete_patient(identifier):
    try:
        client = pymongo.MongoClient(MONGO_URI)
        db = client[DB_NAME]
        patients = db["patients"]

        # 1. Try to delete by ID
        try:
            if len(identifier) == 24: # Probable ObjectId
                res = patients.delete_one({"_id": ObjectId(identifier)})
                if res.deleted_count > 0:
                    print(f"[OK] Successfully deleted ghost patient with ID: {identifier}")
                    return
        except Exception:
            pass

        # 2. Try to delete by Name (Case Insensitive)
        res = patients.delete_many({"name": {"$regex": f"^{identifier}$", "$options": "i"}})
        if res.deleted_count > 0:
            print(f"[OK] Successfully deleted {res.deleted_count} ghost patient(s) with name: {identifier}")
        else:
            print(f"[WARN] No patient found with ID or Name matching: {identifier}")

    except Exception as e:
        print(f"[ERROR] Error: {e}")
    finally:
        client.close()

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python delete_ghost_patient.py <PatientID_or_Name>")
        print("Example: python delete_ghost_patient.py 65f2a1b...")
        print("Example: python delete_ghost_patient.py 'John Doe'")
    else:
        target = sys.argv[1]
        delete_patient(target)
