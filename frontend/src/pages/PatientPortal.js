import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useTheme } from '../hooks/useTheme';
import { useNavigate } from 'react-router-dom';
import ZoomableImage from '../components/ZoomableImage';
import { downloadAndSaveImage } from '../utils/unifiedApi';

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

const getLocalDateString = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().split('T')[0];
};

const PatientPortal = () => {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const [patientData, setPatientData] = useState(null);
  const [reservations, setReservations] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const linkedRef = useRef(false); // prevent confirm dialog from repeating on polls

  const username = localStorage.getItem("username");
  const userId = localStorage.getItem("userId");
  const userRole = localStorage.getItem("userRole");

  useEffect(() => {
    if (!userId || userRole !== 'patient') {
      navigate("/choose-role");
      return;
    }

    const fetchPatientData = async () => {
      try {
        // 1. Try to find patient linked to this userId
        let patientRecord = null;
        try {
          if (!navigator.onLine) throw new Error("Offline Mode");
          const byId = await axios.get(`${API_URL}/patients/search?q=${encodeURIComponent(userId)}&type=userId`);
          
          if (byId.data.results.length > 0) {
            patientRecord = byId.data.results[0];
          } else if (!linkedRef.current) {
            // 2. Fallback: search by name
            linkedRef.current = true;
            const patientName = localStorage.getItem("doctorName") || username; 
            const byName = await axios.get(`${API_URL}/patients/search?q=${encodeURIComponent(patientName)}&type=name`);
            if (byName.data.results.length > 0) {
              patientRecord = byName.data.results[0];
              if (!patientRecord.userId) {
                await axios.put(`${API_URL}/patients/${patientRecord._id}`, { userId });
              }
            }
          }
        } catch(err) {
          const cached = JSON.parse(localStorage.getItem(`portal_patient_data_${userId}`) || localStorage.getItem('portal_patient_data') || 'null');
          const expectedName = localStorage.getItem("doctorName") || username;
          if (cached && (cached.userId === userId || (cached.name && cached.name.toLowerCase() === expectedName.toLowerCase()))) {
            patientRecord = cached;
          } else {
            patientRecord = null;
          }
        }

        if (patientRecord) {
          let fresh;
          try {
             if (!navigator.onLine) throw new Error("Offline Mode");
             const freshRes = await axios.get(`${API_URL}/patients/${patientRecord._id}`);
             fresh = freshRes.data;
             localStorage.setItem(`portal_patient_data_${userId}`, JSON.stringify(fresh));
             
             // Background caching of images for offline use
             if (typeof window !== 'undefined' && window.electronAPI) {
                 if (fresh.lastScan && !fresh.lastScan.startsWith('files/')) {
                     const scanUrl = fresh.lastScan.startsWith('http') ? fresh.lastScan : `${API_URL}/uploads/${fresh.lastScan}`;
                     downloadAndSaveImage(fresh._id, scanUrl, 'scan').catch(e => console.warn("Failed to cache scan", e));
                 }
                 if (fresh.aiResults) {
                     ['result2dImage', 'result25dImage', 'resultEnsembleImage'].forEach(field => {
                         if (fresh.aiResults[field] && !fresh.aiResults[field].startsWith('files/')) {
                             const type = field.includes('2d') ? 'ai_2d' : field.includes('25d') ? 'ai_25d' : 'ai_ensemble';
                             const url = fresh.aiResults[field].startsWith('http') ? fresh.aiResults[field] : `${API_URL}/uploads/${fresh.aiResults[field]}`;
                             downloadAndSaveImage(fresh._id, url, type).catch(e => console.warn(`Failed to cache ${field}`, e));
                         }
                     });
                 }
             }
          } catch(e) {
             const cached = JSON.parse(localStorage.getItem(`portal_patient_data_${userId}`) || localStorage.getItem('portal_patient_data') || 'null');
             const expectedName = localStorage.getItem("doctorName") || username;
             if (cached && (cached.userId === userId || (cached.name && cached.name.toLowerCase() === expectedName.toLowerCase()))) {
                fresh = cached;
             } else {
                fresh = patientRecord;
             }
          }
          if (fresh) setPatientData(fresh);

          let resDataList = [];
          try {
             if (!navigator.onLine) throw new Error("Offline Mode");
             const resData = await axios.get(
               `${API_URL}/reservations/patient/${fresh._id}?name=${encodeURIComponent(fresh.name)}`
             );
             resDataList = resData.data || [];
             localStorage.setItem(`portal_reservations_${userId}`, JSON.stringify(resDataList));
          } catch(e) {
             resDataList = JSON.parse(localStorage.getItem(`portal_reservations_${userId}`) || localStorage.getItem('portal_reservations') || '[]');
          }
          setReservations(resDataList);
        }
      } catch (err) {
        console.error("Portal fetch error", err);
      } finally {
        setLoading(false);
      }
    };

    const fetchDoctors = async () => {
      try {
        const res = await axios.get(`${API_URL}/auth/doctors`);
        setDoctors(res.data);
      } catch (err) {
        console.error("Failed to fetch doctors", err);
      }
    };

    fetchDoctors().then(fetchPatientData);

    // Real-time polling every 8 seconds
    const interval = setInterval(fetchPatientData, 8000);
    return () => clearInterval(interval);
  }, [username, userId, userRole, navigate]);

  // Sync offline portal reservations
  useEffect(() => {
    const syncOfflineReservations = async () => {
      if (!navigator.onLine) return;
      const queueKey = "pending_reservations";
      let pendingQueue = JSON.parse(localStorage.getItem(queueKey) || '[]');
      if (pendingQueue.length === 0) return;

      let successfulSyncs = [];
      for (const res of pendingQueue) {
         try {
            const resData = { ...res };
            const isEdit = resData._isEdit;
            const idToSync = resData._id || resData.localId;
            
            if (isEdit && idToSync && !String(idToSync).startsWith('local_res_')) {
               delete resData._id;
               delete resData._isEdit;
               await axios.put(`${API_URL}/reservations/${idToSync}`, resData);
            } else {
               delete resData._id;
               delete resData._isEdit;
               await axios.post(`${API_URL}/reservations`, { ...resData, localId: idToSync });
            }
            successfulSyncs.push(res._id || res.localId);
         } catch (err) {
            console.error("Failed to sync offline portal request:", err);
         }
      }
      
      if (successfulSyncs.length > 0) {
         const updatedQueue = pendingQueue.filter(r => !successfulSyncs.includes(r._id || r.localId));
         localStorage.setItem(queueKey, JSON.stringify(updatedQueue));
      }
    };
    
    syncOfflineReservations();
    window.addEventListener('online', syncOfflineReservations);
    return () => window.removeEventListener('online', syncOfflineReservations);
  }, []);

  const handleRequestAppointment = async () => {
    if (!patientData) return;
    if (!window.confirm("Request a new appointment for today?")) return;

    const newReq = {
        patientName: patientData.name,
        patientPhone: patientData.phone || "N/A",
        patientId: patientData._id,
        doctorId: patientData.doctorId || (doctors.length > 0 ? doctors[0]._id : undefined),
        date: getLocalDateString(),
        time: "Awaiting Secretary",
        status: 'pending',
        notes: "Self-Requested via Portal",
        localId: `portal_${Date.now()}`
    };

    try {
      if (!navigator.onLine) throw new Error("Offline Mode");
      await axios.post(`${API_URL}/reservations`, newReq);
      alert("✅ Request sent! Our secretary will assign a time shortly.");
      
      const resData = await axios.get(
        `${API_URL}/reservations/patient/${patientData._id}?name=${encodeURIComponent(patientData.name)}`
      );
      setReservations(resData.data || []);
      localStorage.setItem(`portal_reservations_${userId}`, JSON.stringify(resData.data || []));
    } catch (err) {
      if (!navigator.onLine) {
         const queueKey = "pending_reservations";
         let pendingQueue = JSON.parse(localStorage.getItem(queueKey) || '[]');
         pendingQueue.push(newReq);
         localStorage.setItem(queueKey, JSON.stringify(pendingQueue));
         
         const cached = JSON.parse(localStorage.getItem(`portal_reservations_${userId}`) || localStorage.getItem('portal_reservations') || '[]');
         cached.push({ ...newReq, _id: newReq.localId });
         localStorage.setItem(`portal_reservations_${userId}`, JSON.stringify(cached));
         setReservations(cached);
         
         alert("✅ Request saved locally! It will be sent to the secretary when you reconnect.");
      } else {
         alert("Failed to send request: " + (err.response?.data?.error || err.message));
      }
    }
  };

  if (loading) return (
    <div style={{ background: theme.colors.pageBg, color: theme.colors.textPrimary, textAlign: 'center', padding: '100px', minHeight: '100vh' }}>
      <div style={{ fontSize: '2rem', marginBottom: '20px' }}>🏥</div>
      <p>Accessing your medical records...</p>
    </div>
  );

  const lastVisit = patientData?.visitHistory?.length > 0
    ? patientData.visitHistory[patientData.visitHistory.length - 1]
    : null;

  const upcomingReservations = reservations.filter(r => r.status !== 'completed' && r.status !== 'cancelled');
  const pastReservations = reservations.filter(r => r.status === 'completed');

  return (
    <div style={{ background: theme.colors.pageBg, minHeight: '100vh', padding: '40px 20px' }}>
      <div style={{ maxWidth: '1100px', margin: '0 auto' }}>

        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <h1 style={{ color: theme.colors.textPrimary, fontSize: '2.5rem', marginBottom: '8px' }}>
            👋 Hello, {patientData?.name || username}
          </h1>
          <p style={{ color: theme.colors.textSecondary, fontSize: '1.1rem' }}>Your Personal Medical Dashboard</p>
        </div>

        {/* No Record Warning */}
        {!patientData && (
          <div style={{ textAlign: 'center', padding: '50px', background: 'rgba(255,255,255,0.05)', borderRadius: theme.borderRadius.xl, marginBottom: '30px' }}>
            <div style={{ fontSize: '3rem', marginBottom: '15px' }}>⏳</div>
            <h3 style={{ color: theme.colors.textPrimary }}>Your Medical Record is Being Prepared</h3>
            <p style={{ color: theme.colors.textSecondary }}>
              Your registration has been received. The secretary will confirm your appointment shortly, and your full medical record will appear here once the doctor begins your consultation.
            </p>
          </div>
        )}

        {patientData && (
          <>
            {/* Top Summary Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '30px' }}>

              {/* Profile Card */}
              <div style={{ background: theme.colors.cardBg, borderRadius: theme.borderRadius.xl, padding: '25px', border: `1px solid ${theme.colors.border}`, boxShadow: theme.shadows.card }}>
                <h3 style={{ color: theme.colors.primary, marginTop: 0, marginBottom: '20px', borderBottom: `2px solid ${theme.colors.primary}`, paddingBottom: '10px' }}>🧬 Your Profile</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {[
                    { label: 'Full Name', value: patientData.name },
                    { label: 'Age', value: patientData.age || 'N/A' },
                    { label: 'Gender', value: patientData.gender || 'N/A' },
                    { label: 'Comorbidities', value: (patientData.comorbidities || []).join(', ') || 'None' },
                  ].map(({ label, value }) => (
                    <div key={label} style={{ background: 'rgba(255,255,255,0.04)', padding: '10px 14px', borderRadius: '8px' }}>
                      <div style={{ color: theme.colors.textMuted, fontSize: '0.75rem', textTransform: 'uppercase', marginBottom: '3px' }}>{label}</div>
                      <div style={{ color: theme.colors.textPrimary, fontWeight: '600', textTransform: 'capitalize' }}>{value}</div>
                    </div>
                  ))}
                  <div style={{ background: `linear-gradient(135deg, #10b981, #34d399)`, padding: '15px', borderRadius: '10px', color: 'white' }}>
                    <div style={{ fontSize: '0.75rem', opacity: 0.8, marginBottom: '4px' }}>LAST VISIT</div>
                    <div style={{ fontWeight: 'bold', fontSize: '1.1rem' }}>
                      {lastVisit ? new Date(lastVisit.date).toLocaleDateString() : 'No visits yet'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Appointments Card */}
              <div style={{ background: theme.colors.cardBg, borderRadius: theme.borderRadius.xl, padding: '25px', border: `1px solid ${theme.colors.border}`, boxShadow: theme.shadows.card }}>
                <h3 style={{ color: theme.colors.primary, marginTop: 0, marginBottom: '20px', borderBottom: `2px solid ${theme.colors.primary}`, paddingBottom: '10px' }}>📅 Appointments</h3>
                {upcomingReservations.length === 0 ? (
                  <p style={{ color: theme.colors.textMuted, fontSize: '0.9rem' }}>No upcoming appointments.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '15px' }}>
                    {upcomingReservations.map(r => (
                      <div key={r._id} style={{ padding: '12px', borderRadius: '8px', borderLeft: `4px solid ${r.status === 'confirmed' ? theme.colors.success : theme.colors.warning}`, background: 'rgba(255,255,255,0.04)' }}>
                        <div style={{ fontWeight: 'bold', color: theme.colors.textPrimary }}>{new Date(r.date).toLocaleDateString()}</div>
                        <div style={{ color: theme.colors.textSecondary, fontSize: '0.85rem' }}>🕐 {r.time} — <span style={{ textTransform: 'uppercase', fontWeight: '600', color: r.status === 'confirmed' ? theme.colors.success : theme.colors.warning }}>{r.status}</span></div>
                        {r.notes && <div style={{ color: theme.colors.textMuted, fontSize: '0.8rem', marginTop: '4px' }}>{r.notes}</div>}
                      </div>
                    ))}
                  </div>
                )}
                <button
                  onClick={handleRequestAppointment}
                  style={{ width: '100%', padding: '12px', background: theme.colors.primary, color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', fontSize: '0.95rem' }}
                >
                  ➕ Book New Visit
                </button>
              </div>
            </div>

            {/* ---- VISIT HISTORY ---- */}
            <div style={{ background: theme.colors.cardBg, borderRadius: theme.borderRadius.xl, padding: '25px', border: `1px solid ${theme.colors.border}`, marginBottom: '25px' }}>
              <h3 style={{ color: theme.colors.primary, marginTop: 0, marginBottom: '20px' }}>📋 Full Visit History</h3>
              {patientData.visitHistory?.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                  {patientData.visitHistory.slice().reverse().map((visit, idx) => (
                    <div key={idx} style={{ padding: '18px', background: 'rgba(255,255,255,0.04)', borderRadius: '10px', borderLeft: `4px solid ${theme.colors.primary}` }}>
                      <div style={{ fontWeight: 'bold', color: theme.colors.primary, marginBottom: '10px', fontSize: '1rem' }}>
                        🗓 {new Date(visit.date).toLocaleDateString()}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px', fontSize: '0.9rem', color: theme.colors.textSecondary }}>
                        {visit.complaints && <div><strong style={{ color: theme.colors.textPrimary }}>Complaints:</strong> {visit.complaints}</div>}
                        {visit.dx && <div><strong style={{ color: theme.colors.textPrimary }}>Diagnosis:</strong> {visit.dx}</div>}
                        {visit.investigations && <div><strong style={{ color: theme.colors.textPrimary }}>Investigations:</strong> {visit.investigations}</div>}
                        {visit.labs && <div><strong style={{ color: theme.colors.textPrimary }}>Labs:</strong> {visit.labs}</div>}
                        {visit.radiology && <div><strong style={{ color: theme.colors.textPrimary }}>Radiology:</strong> {visit.radiology}</div>}
                        {visit.treatment && <div><strong style={{ color: theme.colors.textPrimary }}>Treatment:</strong> {visit.treatment}</div>}
                        {visit.followUpNotes && <div><strong style={{ color: theme.colors.textPrimary }}>Follow-up:</strong> {visit.followUpNotes}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p style={{ color: theme.colors.textMuted }}>No visits recorded yet. Your history will appear here after your first consultation.</p>}
            </div>

            {/* ---- DOCTOR NOTES & CT ---- */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '25px' }}>
              <div style={{ background: theme.colors.cardBg, borderRadius: theme.borderRadius.xl, padding: '25px', border: `1px solid ${theme.colors.border}` }}>
                <h3 style={{ color: theme.colors.primary, marginTop: 0, marginBottom: '15px' }}>📝 Doctor's Notes</h3>
                <div style={{ color: theme.colors.textPrimary, whiteSpace: 'pre-wrap', lineHeight: '1.7', fontSize: '0.95rem' }}>
                  {patientData.doctorNotes || <span style={{ color: theme.colors.textMuted }}>No general notes recorded yet.</span>}
                </div>
              </div>
              <div style={{ background: theme.colors.cardBg, borderRadius: theme.borderRadius.xl, padding: '25px', border: `1px solid ${theme.colors.border}` }}>
                <h3 style={{ color: theme.colors.primary, marginTop: 0, marginBottom: '15px' }}>🩻 CT Findings</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.9rem' }}>
                  <div><strong style={{ color: theme.colors.textPrimary }}>Findings: </strong><span style={{ color: theme.colors.textSecondary }}>{patientData.ctResults?.findings || 'Awaiting radiologist report...'}</span></div>
                  <div><strong style={{ color: theme.colors.textPrimary }}>Impression: </strong><span style={{ color: theme.colors.textSecondary }}>{patientData.ctResults?.impression || 'N/A'}</span></div>
                  {patientData.ctResults?.radiologist && <div><strong style={{ color: theme.colors.textPrimary }}>Radiologist: </strong><span style={{ color: theme.colors.textMuted }}>{patientData.ctResults.radiologist}</span></div>}
                </div>
              </div>
            </div>

            {/* ---- MEDICAL IMAGING ---- */}
            {(patientData.lastScan || patientData.aiResults?.result2dImage || patientData.aiResults?.resultEnsembleImage) && (
              <div style={{ background: theme.colors.cardBg, borderRadius: theme.borderRadius.xl, padding: '25px', border: `1px solid ${theme.colors.border}` }}>
                <h3 style={{ color: theme.colors.primary, marginTop: 0, marginBottom: '20px' }}>🖼️ Medical Imaging & AI Analysis</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px' }}>
                  {patientData.lastScan && (
                    <div style={{ textAlign: 'center' }}>
                      <p style={{ color: theme.colors.textSecondary, marginBottom: '8px', fontSize: '0.85rem' }}>CT SCAN</p>
                      <div style={{ borderRadius: '10px', overflow: 'hidden', background: '#000', width: '100%' }}>
                        <ZoomableImage patientId={patientData._id} src={patientData.lastScan.startsWith('http') ? patientData.lastScan : `${API_URL}/uploads/${patientData.lastScan}`} />
                      </div>
                    </div>
                  )}
                  {patientData.aiResults?.result2dImage && (
                    <div style={{ textAlign: 'center' }}>
                      <p style={{ color: theme.colors.textSecondary, marginBottom: '8px', fontSize: '0.85rem' }}>AI 2D ANALYSIS</p>
                      <div style={{ borderRadius: '10px', overflow: 'hidden', background: '#000', width: '100%' }}>
                        <ZoomableImage patientId={patientData._id} src={patientData.aiResults.result2dImage.startsWith('http') ? patientData.aiResults.result2dImage : `${API_URL}/uploads/${patientData.aiResults.result2dImage}`} />
                      </div>
                    </div>
                  )}
                  {patientData.aiResults?.resultEnsembleImage && (
                    <div style={{ textAlign: 'center' }}>
                      <p style={{ color: theme.colors.textSecondary, marginBottom: '8px', fontSize: '0.85rem' }}>ENSEMBLE MODEL</p>
                      <div style={{ borderRadius: '10px', overflow: 'hidden', background: '#000', width: '100%' }}>
                        <ZoomableImage patientId={patientData._id} src={patientData.aiResults.resultEnsembleImage.startsWith('http') ? patientData.aiResults.resultEnsembleImage : `${API_URL}/uploads/${patientData.aiResults.resultEnsembleImage}`} />
                      </div>
                    </div>
                  )}
                </div>
                {patientData.aiResults?.summary?.findings && (
                  <div style={{ marginTop: '20px', padding: '15px', background: 'rgba(16,185,129,0.1)', borderRadius: '10px', borderLeft: `4px solid ${theme.colors.success}` }}>
                    <strong style={{ color: theme.colors.success }}>AI Summary: </strong>
                    <span style={{ color: theme.colors.textPrimary, fontSize: '0.9rem' }}>{patientData.aiResults.summary.findings}</span>
                  </div>
                )}
              </div>
            )}

            {/* Past Visits Summary */}
            {pastReservations.length > 0 && (
              <div style={{ background: theme.colors.cardBg, borderRadius: theme.borderRadius.xl, padding: '25px', border: `1px solid ${theme.colors.border}`, marginTop: '25px' }}>
                <h3 style={{ color: theme.colors.primary, marginTop: 0, marginBottom: '15px' }}>✅ Past Appointments ({pastReservations.length})</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {pastReservations.slice(-5).reverse().map(r => (
                    <div key={r._id} style={{ padding: '10px 14px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: theme.colors.textPrimary }}>{new Date(r.date).toLocaleDateString()}</span>
                      <span style={{ color: theme.colors.textMuted, fontSize: '0.85rem' }}>{r.time}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default PatientPortal;
