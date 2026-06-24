import requests
import datetime
import json

try:
    response = requests.get("http://localhost:5000/patients", params={"limit": 5000, "includePending": "true"})
    data = response.json()
    patients = data.get('patients', [])
    today = datetime.datetime.now().strftime('%Y-%m-%d')
    count = sum(1 for p in patients if p.get('createdAt', '').startswith(today))
    print(f"Server Report:")
    print(f"  Today: {count}")
    print(f"  Total (array length): {len(patients)}")
    print(f"  Total (metadata field): {data.get('total')}")
except Exception as e:
    print(f"Error: {e}")
