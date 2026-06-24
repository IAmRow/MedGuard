import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useTheme } from '../hooks/useTheme';

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

const getLocalDateString = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().split('T')[0];
};

const ReservationsView = () => {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const [reservations, setReservations] = useState([]);
  const [portalRequests, setPortalRequests] = useState([]); // NEW: unassigned portal registrations
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDoctor, setSelectedDoctor] = useState("");
  const [date, setDate] = useState(getLocalDateString());
  
  // New Reservation Form
  const [newRes, setNewRes] = useState({
    patientName: "",
    patientPhone: "",
    time: "10:00",
    notes: ""
  });

  const userRole = localStorage.getItem("userRole");
  const currentUserId = localStorage.getItem("userId");
  const currentDoctorId = localStorage.getItem("doctorId");

  const fetchDoctors = useCallback(async () => {
    try {
      if (!navigator.onLine) {
         const cached = JSON.parse(localStorage.getItem('cached_doctors') || '[]');
         setDoctors(cached);
         if (!selectedDoctor) {
             if (currentDoctorId) setSelectedDoctor(currentDoctorId);
             else if (cached.length > 0) setSelectedDoctor(cached[0]._id);
         }
         return;
      }
      const res = await axios.get(`${API_URL}/auth/doctors`);
      setDoctors(res.data);
      localStorage.setItem('cached_doctors', JSON.stringify(res.data));
      if (!selectedDoctor) {
        if (currentDoctorId) setSelectedDoctor(currentDoctorId);
        else if (res.data.length > 0) setSelectedDoctor(res.data[0]._id);
      }
    } catch (err) {
      const cached = JSON.parse(localStorage.getItem('cached_doctors') || '[]');
      setDoctors(cached);
      if (!selectedDoctor) {
          if (currentDoctorId) setSelectedDoctor(currentDoctorId);
          else if (cached.length > 0) setSelectedDoctor(cached[0]._id);
      }
    }
  }, [currentDoctorId, selectedDoctor]);

  const fetchReservations = useCallback(async () => {
    if (!selectedDoctor) return;
    setLoading(true);
    const key = `reservations_${selectedDoctor}_${date}`;
    try {
      if (!navigator.onLine) {
         const cached = JSON.parse(localStorage.getItem(key) || '[]');
         setReservations(cached);
         setLoading(false);
         return;
      }
      const res = await axios.get(`${API_URL}/reservations/doctor/${selectedDoctor}?date=${date}`);
      setReservations(res.data);
      localStorage.setItem(key, JSON.stringify(res.data));
    } catch (err) {
      const cached = JSON.parse(localStorage.getItem(key) || '[]');
      setReservations(cached);
    } finally {
      setLoading(false);
    }
  }, [selectedDoctor, date]);

  // Fetch unassigned portal registration requests (Secretary only)
  const fetchPortalRequests = useCallback(async () => {
    if (userRole !== 'secretary' && userRole !== 'admin') return;
    try {
      const res = await axios.get(`${API_URL}/reservations/pending-unassigned`);
      setPortalRequests(res.data || []);
    } catch (err) {
      console.error('Failed to fetch portal requests:', err);
    }
  }, [userRole]);

  const syncOfflineReservations = useCallback(async () => {
    if (!navigator.onLine) return;
    const queueKey = "pending_reservations";
    let pendingQueue = [];
    try { pendingQueue = JSON.parse(localStorage.getItem(queueKey) || '[]'); } catch(e){}
    if (pendingQueue.length === 0) return;

    let successfulSyncs = [];
    for (const res of pendingQueue) {
       try {
          const resData = { ...res };
          const isEdit = resData._isEdit;
          const idToSync = resData._id;
          
          if (isEdit && idToSync && !idToSync.startsWith('local_res_')) {
             delete resData._id;
             delete resData._isEdit;
             await axios.put(`${API_URL}/reservations/${idToSync}`, resData);
          } else {
             // New reservation or sync of a local-only edit
             const localIdToSync = idToSync;
             delete resData._id;
             delete resData._isEdit;
             await axios.post(`${API_URL}/reservations`, { ...resData, localId: localIdToSync });
          }
          successfulSyncs.push(res._id);
       } catch (err) {
          console.error("Failed to sync offline reservation:", err);
       }
    }
    
    if (successfulSyncs.length > 0) {
       const updatedQueue = pendingQueue.filter(r => !successfulSyncs.includes(r._id));
       localStorage.setItem(queueKey, JSON.stringify(updatedQueue));
       fetchReservations();
    }
  }, [fetchReservations]);

  useEffect(() => {
    fetchDoctors();
    syncOfflineReservations();
    fetchPortalRequests(); // Fetch unassigned portal requests
    window.addEventListener('online', syncOfflineReservations);

    // Listen for real-time updates from Electron
    if (window.electronAPI?.onServerUpdate) {
      window.electronAPI.onServerUpdate((data) => {
        if (data.type === 'reservation-updated' || data.type === 'patient_created' || data.type === 'reservation_created') {
          fetchPortalRequests();
          fetchReservations();
        }
      });
    }

    // Poll portal requests every 10 seconds for Secretary
    const portalPoll = setInterval(fetchPortalRequests, 10000);
    return () => {
      window.removeEventListener('online', syncOfflineReservations);
      clearInterval(portalPoll);
    };
  }, [fetchDoctors, syncOfflineReservations, fetchPortalRequests]);

  useEffect(() => {
    if (selectedDoctor) fetchReservations();
  }, [selectedDoctor, date, fetchReservations]);

  const handleAddReservation = async (e) => {
    e.preventDefault();
    if (!selectedDoctor) return;
    const isEdit = !!newRes._id;
    const resData = {
      ...newRes,
      doctorId: selectedDoctor,
      secretaryId: currentUserId,
      date: newRes.date || date,
      status: newRes.status || "pending"
    };
    try {
      if (!navigator.onLine) throw new Error("Offline Mode");
      if (isEdit) {
          const id = resData._id;
          delete resData._id;
          await axios.put(`${API_URL}/reservations/${id}`, resData);
      } else {
          await axios.post(`${API_URL}/reservations`, resData);
      }
      setNewRes({ patientName: "", patientPhone: "", time: "10:00", notes: "" });
      fetchReservations();
    } catch (err) {
      const key = `reservations_${selectedDoctor}_${resData.date}`;
      const cached = JSON.parse(localStorage.getItem(key) || '[]');
      
      let localId = isEdit ? newRes._id : `local_res_${Date.now()}`;
      const newLocalRes = { ...resData, _id: localId };

      if (isEdit) {
          const idx = cached.findIndex(r => r._id === localId);
          if (idx !== -1) cached[idx] = newLocalRes;
      } else {
          cached.push(newLocalRes);
      }
      localStorage.setItem(key, JSON.stringify(cached));
      
      // If we moved the date, we might want to remove it from the old date's cache
      if (isEdit && newRes.date && newRes.date !== date) {
          const oldKey = `reservations_${selectedDoctor}_${date}`;
          let oldCached = JSON.parse(localStorage.getItem(oldKey) || '[]');
          oldCached = oldCached.filter(r => r._id !== localId);
          localStorage.setItem(oldKey, JSON.stringify(oldCached));
      }
      
      const queueKey = "pending_reservations";
      const pendingQueue = JSON.parse(localStorage.getItem(queueKey) || '[]');
      
      if (isEdit) {
          newLocalRes._isEdit = true;
          const qIdx = pendingQueue.findIndex(r => r._id === localId);
          if (qIdx !== -1) pendingQueue[qIdx] = newLocalRes;
          else pendingQueue.push(newLocalRes);
      } else {
          pendingQueue.push(newLocalRes);
      }
      localStorage.setItem(queueKey, JSON.stringify(pendingQueue));

      setNewRes({ patientName: "", patientPhone: "", time: "10:00", notes: "" });
      fetchReservations();
      alert(`Reservation ${isEdit ? 'update' : 'saved'} offline. It will sync automatically when online.`);
    }
  };

  return (
    <div style={{ padding: '20px', display: 'grid', gridTemplateColumns: (userRole === 'secretary' || userRole === 'doctor' || userRole === 'admin') ? '1fr 350px' : '1fr', gap: '30px' }}>
      <div style={{ 
        background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
        borderRadius: theme.borderRadius.xl, 
        padding: '30px', 
        border: `1px solid ${theme.colors.border}`,
        backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
            <h2 style={{ color: theme.colors.textPrimary, margin: 0 }}>📅 Reservations List</h2>
            <div style={{ display: 'flex', gap: '15px' }}>
                <button 
                  onClick={() => setDate(getLocalDateString())}
                  style={{ padding: '10px', borderRadius: theme.borderRadius.md, border: `1px solid ${theme.colors.border}`, background: 'transparent', color: theme.colors.textPrimary, cursor: 'pointer' }}
                >Today</button>
                <input 
                    type="date" 
                    value={date} 
                    onChange={(e) => setDate(e.target.value)}
                    style={{ padding: '10px', borderRadius: theme.borderRadius.md, border: `1px solid ${theme.colors.border}`, background: theme.colors.inputBg, color: theme.colors.textPrimary }}
                />
                {userRole === 'secretary' && (
                    <select 
                        value={selectedDoctor} 
                        onChange={(e) => setSelectedDoctor(e.target.value)}
                        style={{ padding: '10px', borderRadius: theme.borderRadius.md, border: `1px solid ${theme.colors.border}`, background: theme.colors.inputBg, color: theme.colors.textPrimary }}
                    >
                        {doctors.map(d => (
                            <option key={d._id} value={d._id}>{d.name || d.username}</option>
                        ))}
                    </select>
                )}
            </div>
        </div>

        {/* SECRETARY: Portal Registration Requests (always visible, regardless of selected doctor) */}
        {(userRole === 'secretary' || userRole === 'admin') && (
          <div style={{ marginBottom: '30px', padding: '20px', background: 'rgba(52, 211, 153, 0.08)', borderRadius: theme.borderRadius.lg, border: `2px dashed ${theme.colors.success}` }}>
            <h4 style={{ color: theme.colors.success, marginTop: 0, marginBottom: '15px' }}>🔔 New Patient Registration Requests ({portalRequests.length})</h4>
            {portalRequests.length === 0 ? (
              <p style={{ fontSize: '0.9rem', color: theme.colors.textMuted }}>No new registration requests from the patient portal.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {portalRequests.map(r => (
                   <div key={r._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.06)', padding: '14px', borderRadius: '10px', border: `1px solid ${theme.colors.border}` }}>
                      <div>
                        <div style={{ color: theme.colors.textPrimary, fontWeight: 'bold', fontSize: '1rem' }}>👤 {r.patientName}</div>
                        <div style={{ color: theme.colors.textMuted, fontSize: '0.8rem', marginTop: '4px' }}>{r.patientPhone && `📞 ${r.patientPhone} · `}{r.notes}</div>
                        <div style={{ color: theme.colors.textMuted, fontSize: '0.75rem' }}>Registered: {new Date(r.createdAt).toLocaleString()}</div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                        <select
                          onChange={async (e) => {
                            const assignedDoctorId = e.target.value;
                            if (!assignedDoctorId) return;
                            try {
                              if (!navigator.onLine) throw new Error("Offline Mode");
                              // 1. Update reservation: assign doctor + confirm
                              await axios.put(`${API_URL}/reservations/${r._id}`, {
                                status: 'confirmed',
                                doctorId: assignedDoctorId,
                                time: 'Awaiting Doctor',
                                secretaryId: currentUserId,
                                notes: `${r.notes} — Confirmed by Secretary`
                              });
                              // 2. Link patient record to this doctor
                              if (r.patientId) {
                                await axios.put(`${API_URL}/patients/${r.patientId}`, {
                                  doctorId: assignedDoctorId,
                                  status: 'active'
                                });
                              }
                              fetchPortalRequests();
                              fetchReservations();
                              alert(`✅ Patient "${r.patientName}" confirmed and assigned to doctor!`);
                            } catch (e) {
                              if (!navigator.onLine) {
                                const updatedRes = { status: 'confirmed', doctorId: assignedDoctorId, time: 'Awaiting Doctor', secretaryId: currentUserId, notes: `${r.notes} — Confirmed by Secretary` };
                                const queueKey = "pending_reservations";
                                let pendingQueue = JSON.parse(localStorage.getItem(queueKey) || '[]');
                                pendingQueue.push({ ...r, _id: r._id, _isEdit: true, ...updatedRes });
                                localStorage.setItem(queueKey, JSON.stringify(pendingQueue));
                                
                                if (r.patientId && window.electronAPI) {
                                    window.electronAPI.queueAdd({ patientId: r.patientId, operationType: 'update', data: { doctorId: assignedDoctorId, status: 'active' }});
                                }
                                
                                setPortalRequests(prev => prev.filter(req => req._id !== r._id));
                                alert(`✅ Patient "${r.patientName}" assigned (Offline Mode)`);
                              } else {
                                alert('Assign failed: ' + (e.response?.data?.error || e.message));
                              }
                            }
                          }}
                          defaultValue=""
                          style={{ padding: '8px 12px', background: theme.colors.inputBg, color: theme.colors.textPrimary, border: `1px solid ${theme.colors.border}`, borderRadius: '6px', cursor: 'pointer' }}
                        >
                          <option value="">Assign to Doctor...</option>
                          {doctors.map(d => (
                            <option key={d._id} value={d._id}>{d.name || d.username}</option>
                          ))}
                        </select>
                      </div>
                   </div>
                ))}
              </div>
            )}
          </div>
        )}

        {loading ? (
            <p style={{ textAlign: 'center', color: theme.colors.textSecondary }}>Loading reservations...</p>
        ) : reservations.filter(r => (userRole === 'doctor' ? r.status === 'confirmed' : true)).length === 0 ? (
            <p style={{ textAlign: 'center', color: theme.colors.textSecondary }}>No {userRole === 'doctor' ? 'confirmed ' : ''}reservations for this date.</p>
        ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                {reservations.filter(r => (userRole === 'doctor' ? r.status === 'confirmed' : true)).map(res => (
                    <div key={res._id} style={{ 
                        padding: '15px 20px', 
                        background: 'rgba(255,255,255,0.05)', 
                        borderRadius: theme.borderRadius.lg,
                        borderLeft: `5px solid ${res.status === 'confirmed' ? theme.colors.success : theme.colors.primary}`,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                    }}>
                        <div>
                            <h4 style={{ margin: '0 0 5px 0', color: theme.colors.textPrimary }}>{res.patientName}</h4>
                            <p style={{ margin: 0, fontSize: '0.9rem', color: theme.colors.textSecondary }}>📞 {res.patientPhone || 'No phone'}</p>
                            {res.notes && <p style={{ margin: '5px 0 0 0', fontSize: '0.85rem', color: theme.colors.textMuted }}>📝 {res.notes}</p>}
                        </div>
                        <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '5px' }}>
                            <span style={{ fontSize: '1.2rem', fontWeight: 700, color: theme.colors.primary }}>{res.time}</span>
                            <div>
                                <span style={{ 
                                    padding: '3px 8px', 
                                    background: res.status === 'confirmed' ? theme.colors.success : theme.colors.badgePending, 
                                    borderRadius: '4px', 
                                    fontSize: '0.75rem', 
                                    color: 'white' 
                                }}>{res.status.toUpperCase()}</span>
                            </div>
                            {(userRole === 'doctor' || userRole === 'admin') && (
                                <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                                    <button 
                                        onClick={async () => {
                                            try {
                                                const resId = res._id;
                                                if (!resId || String(resId).startsWith('local_')) {
                                                    alert("This reservation is still syncing. Please wait a moment.");
                                                    return;
                                                }

                                                if (!navigator.onLine) throw new Error("Offline Mode");

                                                // 1. Mark reservation as completed
                                                await axios.put(`${API_URL}/reservations/${resId}`, { status: 'completed' });
                                                
                                                // 2. Find or create the patient record
                                                let targetPatientId = res.patientId;
                                                
                                                if (!targetPatientId) {
                                                    const searchRes = await axios.get(`${API_URL}/patients/search?q=${encodeURIComponent(res.patientName)}&type=name`);
                                                    if (searchRes.data.results?.length > 0) {
                                                        targetPatientId = searchRes.data.results[0]._id;
                                                    } else {
                                                        if (window.confirm(`No medical record for "${res.patientName}". Create one now?`)) {
                                                            const createRes = await axios.post(`${API_URL}/patients`, {
                                                                name: res.patientName,
                                                                phone: res.patientPhone || '',
                                                                age: 'unknown',
                                                                ageValue: 0,
                                                                ageUnit: 'years',
                                                                gender: 'other',
                                                                doctorId: currentDoctorId || currentUserId,
                                                                status: 'active'
                                                            });
                                                            targetPatientId = createRes.data._id;
                                                        }
                                                    }
                                                }

                                                if (!targetPatientId) return;

                                                // 3. 🔑 ASSIGN DOCTOR to patient — this makes them appear on doctor's home page
                                                const myDoctorId = currentDoctorId || currentUserId;
                                                await axios.put(`${API_URL}/patients/${targetPatientId}`, {
                                                    doctorId: myDoctorId,
                                                    status: 'active' // 🔑 Activate patient to show on home page
                                                });
                                                
                                                // 4. Link patientId back to reservation for future lookups
                                                await axios.put(`${API_URL}/reservations/${resId}`, { patientId: targetPatientId });
                                                
                                                // 4.5. ⚡ FOR ELECTRON: Quickly download and save to SQLite before navigation to prevent 'Patient Not Found' glitch
                                                if (typeof window !== 'undefined' && window.electronAPI) {
                                                    try {
                                                        const pRes = await axios.get(`${API_URL}/patients/${targetPatientId}`);
                                                        if (pRes.data) {
                                                            await window.electronAPI.patientSave({
                                                                ...pRes.data,
                                                                _lastModified: Date.now(),
                                                                synced: true,
                                                                pending_sync: 0
                                                            });
                                                        }
                                                    } catch (e) {
                                                        console.warn("Could not pre-fetch patient for SQLite", e);
                                                    }
                                                }

                                                // 5. Navigate to patient detail
                                                navigate(`/patient/${targetPatientId}`);
                                                fetchReservations();
                                            } catch (err) { 
                                                if (!navigator.onLine) {
                                                    const resId = res._id;
                                                    let targetPatientId = res.patientId;
                                                    if (!targetPatientId) {
                                                        if (!window.confirm(`No medical record for "${res.patientName}". Create one offline now?`)) return;
                                                        targetPatientId = `local_${Date.now()}`;
                                                        if (window.electronAPI) {
                                                            window.electronAPI.patientSave({
                                                                _id: targetPatientId,
                                                                id: targetPatientId,
                                                                name: res.patientName,
                                                                phone: res.patientPhone || '',
                                                                age: 'unknown',
                                                                ageValue: 0,
                                                                ageUnit: 'years',
                                                                gender: 'other',
                                                                doctorId: currentDoctorId || currentUserId,
                                                                status: 'active',
                                                                synced: false,
                                                                pending_sync: 1
                                                            });
                                                        }
                                                    } else {
                                                        if (window.electronAPI) {
                                                            window.electronAPI.queueAdd({
                                                                patientId: targetPatientId,
                                                                operationType: 'update',
                                                                data: { 
                                                                    doctorId: currentDoctorId || currentUserId,
                                                                    status: 'active'
                                                                }
                                                            });
                                                        }
                                                    }
                                                    
                                                    const updatedRes = { ...res, status: 'completed', patientId: targetPatientId, _id: resId, _isEdit: true };
                                                    const queueKey = "pending_reservations";
                                                    let pendingQueue = JSON.parse(localStorage.getItem(queueKey) || '[]');
                                                    const qIdx = pendingQueue.findIndex(r => r._id === resId);
                                                    if (qIdx !== -1) pendingQueue[qIdx] = updatedRes;
                                                    else pendingQueue.push(updatedRes);
                                                    localStorage.setItem(queueKey, JSON.stringify(pendingQueue));
                                                    
                                                    const key = `reservations_${selectedDoctor}_${date}`;
                                                    let cached = JSON.parse(localStorage.getItem(key) || '[]');
                                                    const rIdx = cached.findIndex(r => r._id === resId);
                                                    if (rIdx !== -1) cached[rIdx] = updatedRes;
                                                    localStorage.setItem(key, JSON.stringify(cached));
                                                    
                                                    alert(`✅ Moving to patient file (Offline Mode)`);
                                                    navigate(`/patient/${targetPatientId}`);
                                                } else {
                                                    console.error("Take Patient error:", err);
                                                    alert("Error: " + (err.response?.data?.message || err.message)); 
                                                }
                                            }
                                        }}
                                        style={{ padding: '6px 12px', background: theme.colors.success, color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 600 }}
                                    >
                                        ✅ Take Now
                                    </button>
                                    <button 
                                        onClick={async () => {
                                            const resId = res._id;
                                            if (!resId || String(resId).startsWith('local_')) {
                                                alert("Cannot postpone unsynced reservation. Wait for sync.");
                                                return;
                                            }

                                            // Use explicit local date math to avoid UTC jumps
                                            const currentD = new Date(date + 'T00:00:00');
                                            currentD.setDate(currentD.getDate() + 1);
                                            const nextDate = currentD.getFullYear() + '-' + 
                                                           String(currentD.getMonth() + 1).padStart(2, '0') + '-' + 
                                                           String(currentD.getDate()).padStart(2, '0');
                                            
                                            if (window.confirm(`Move ${res.patientName} to tomorrow (${nextDate})?`)) {
                                                try {
                                                    if (!navigator.onLine) throw new Error("Offline Mode");
                                                    await axios.put(`${API_URL}/reservations/${resId}`, { 
                                                        date: nextDate,
                                                        status: 'confirmed' 
                                                    });
                                                    alert(`✅ ${res.patientName} moved to ${nextDate}`);
                                                    fetchReservations();
                                                } catch (err) { 
                                                    if (!navigator.onLine) {
                                                        const queueKey = "pending_reservations";
                                                        let pendingQueue = JSON.parse(localStorage.getItem(queueKey) || '[]');
                                                        pendingQueue.push({ ...res, _id: resId, _isEdit: true, date: nextDate, status: 'confirmed' });
                                                        localStorage.setItem(queueKey, JSON.stringify(pendingQueue));
                                                        
                                                        const key = `reservations_${selectedDoctor}_${date}`;
                                                        let cached = JSON.parse(localStorage.getItem(key) || '[]');
                                                        cached = cached.filter(r => r._id !== resId);
                                                        localStorage.setItem(key, JSON.stringify(cached));
                                                        
                                                        const nextKey = `reservations_${selectedDoctor}_${nextDate}`;
                                                        let nextCached = JSON.parse(localStorage.getItem(nextKey) || '[]');
                                                        nextCached.push({ ...res, _id: resId, date: nextDate, status: 'confirmed' });
                                                        localStorage.setItem(nextKey, JSON.stringify(nextCached));
                                                        
                                                        alert(`✅ ${res.patientName} moved to ${nextDate} (Offline Mode)`);
                                                        fetchReservations();
                                                    } else {
                                                        console.error("Postpone error:", err);
                                                        alert("Error postponing: " + (err.response?.data?.message || err.message)); 
                                                    }
                                                }
                                            }
                                        }}
                                        style={{ padding: '6px 12px', background: theme.colors.warning, color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 600 }}
                                    >
                                        ⏭️ Postpone
                                    </button>
                                </div>
                            )}
                            {(userRole === 'secretary' || userRole === 'admin') && (
                                <>
                                <button 
                                    onClick={() => setNewRes(res)}
                                    style={{
                                        marginTop: '5px',
                                        padding: '4px 10px',
                                        background: 'transparent',
                                        color: theme.colors.primary,
                                        border: `1px solid ${theme.colors.primary}`,
                                        borderRadius: '4px',
                                        cursor: 'pointer',
                                        fontSize: '0.8rem'
                                    }}
                                >
                                    ✏️ Edit
                                </button>
                                <button 
                                    onClick={async () => {
                                        if (window.confirm(`Are you sure you want to delete the reservation for ${res.patientName}?`)) {
                                            try {
                                                await axios.delete(`${API_URL}/reservations/${res._id}`);
                                                fetchReservations();
                                            } catch (err) {
                                                console.error("Delete error:", err);
                                                alert("Error deleting reservation");
                                            }
                                        }
                                    }}
                                    style={{
                                        marginTop: '5px',
                                        marginLeft: '10px',
                                        padding: '4px 10px',
                                        background: 'transparent',
                                        color: theme.colors.error,
                                        border: `1px solid ${theme.colors.error}`,
                                        borderRadius: '4px',
                                        cursor: 'pointer',
                                        fontSize: '0.8rem'
                                    }}
                                >
                                    🗑️ Delete
                                </button>
                                </>
                            )}
                        </div>
                    </div>
                ))}
            </div>
        )}
      </div>

      {(userRole === 'secretary' || userRole === 'doctor' || userRole === 'admin') && (
        <div style={{ 
            background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
            borderRadius: theme.borderRadius.xl, 
            padding: '30px', 
            height: 'fit-content',
            border: `1px solid ${theme.colors.border}`,
            backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none'
        }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <h3 style={{ color: theme.colors.textPrimary, margin: 0 }}>{newRes._id ? '✏️ Edit Booking' : '➕ New Booking'}</h3>
                {newRes._id && (
                    <button 
                        onClick={() => setNewRes({ patientName: "", patientPhone: "", time: "10:00", notes: "" })}
                        style={{ background: 'transparent', border: 'none', color: theme.colors.textSecondary, cursor: 'pointer', fontSize: '0.9rem' }}
                    >
                        Cancel
                    </button>
                )}
            </div>
            <form onSubmit={handleAddReservation} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <input 
                    placeholder="Patient Name" 
                    value={newRes.patientName}
                    onChange={(e) => setNewRes({...newRes, patientName: e.target.value})}
                    required
                    style={{ padding: '12px', borderRadius: theme.borderRadius.md, border: `1px solid ${theme.colors.border}`, background: theme.colors.inputBg, color: theme.colors.textPrimary }}
                />
                <input 
                    placeholder="Phone Number" 
                    value={newRes.patientPhone || ""}
                    onChange={(e) => setNewRes({...newRes, patientPhone: e.target.value})}
                    style={{ padding: '12px', borderRadius: theme.borderRadius.md, border: `1px solid ${theme.colors.border}`, background: theme.colors.inputBg, color: theme.colors.textPrimary }}
                />
                <div style={{ display: 'flex', gap: '15px', marginBottom: '10px' }}>
                    <div style={{ flex: 1 }}>
                        <label style={{ display: 'block', marginBottom: '8px', color: theme.colors.textSecondary, fontSize: '0.9rem' }}>Select Date:</label>
                        <input 
                            type="date" 
                            value={newRes.date || date}
                            onChange={(e) => setNewRes({...newRes, date: e.target.value})}
                            required
                            style={{ width: '100%', padding: '12px', borderRadius: theme.borderRadius.md, border: `1px solid ${theme.colors.border}`, background: theme.colors.inputBg, color: theme.colors.textPrimary }}
                        />
                    </div>
                    <div style={{ flex: 1 }}>
                        <label style={{ display: 'block', marginBottom: '8px', color: theme.colors.textSecondary, fontSize: '0.9rem' }}>Select Time:</label>
                        <input 
                            type="time" 
                            value={newRes.time?.includes("TBD") ? "" : newRes.time}
                            onChange={(e) => setNewRes({...newRes, time: e.target.value})}
                            required
                            style={{ width: '100%', padding: '12px', borderRadius: theme.borderRadius.md, border: `1px solid ${theme.colors.border}`, background: theme.colors.inputBg, color: theme.colors.textPrimary }}
                        />
                    </div>
                </div>
                {newRes._id && (
                    <div style={{ marginBottom: '10px' }}>
                        <label style={{ display: 'block', marginBottom: '8px', color: theme.colors.textSecondary, fontSize: '0.9rem' }}>Status:</label>
                        <select 
                            value={newRes.status}
                            onChange={(e) => setNewRes({...newRes, status: e.target.value})}
                            style={{ width: '100%', padding: '12px', borderRadius: theme.borderRadius.md, border: `1px solid ${theme.colors.border}`, background: theme.colors.inputBg, color: theme.colors.textPrimary }}
                        >
                            <option value="pending">Pending</option>
                            <option value="confirmed">Confirmed</option>
                            <option value="cancelled">Cancelled</option>
                        </select>
                    </div>
                )}
                <textarea 
                    placeholder="Notes (Reason for visit)" 
                    value={newRes.notes || ""}
                    onChange={(e) => setNewRes({...newRes, notes: e.target.value})}
                    style={{ padding: '12px', borderRadius: theme.borderRadius.md, border: `1px solid ${theme.colors.border}`, background: theme.colors.inputBg, color: theme.colors.textPrimary, minHeight: '80px' }}
                />
                <button 
                    type="submit" 
                    style={{ padding: '15px', background: newRes._id ? theme.colors.primary : theme.colors.success, color: 'white', border: 'none', borderRadius: theme.borderRadius.md, fontWeight: 'bold', cursor: 'pointer' }}
                >
                    {newRes._id ? 'Update Reservation' : 'Create Reservation'}
                </button>
            </form>
        </div>
      )}
    </div>
  );
};

export default ReservationsView;
