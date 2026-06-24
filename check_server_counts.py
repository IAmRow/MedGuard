import requests

def check(doctor_id):
    params = {'limit': 10000, 'includePending': 'true'}
    if doctor_id:
        params['doctorId'] = doctor_id
    
    r = requests.get('http://localhost:5000/patients', params=params)
    data = r.json()
    print(f"Doctor {doctor_id}: Found {len(data['patients'])}, Total {data['total']}")

check(None)
check('69e0e064feba3288f9862a9f')
check('nonexistent')
