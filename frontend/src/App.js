// src/App.js - FULL VERSION WITH 7-THEME SYSTEM, ENSEMBLE FIX, AND REAL-TIME SYNC
// Themes: 1.Original | 2.Dark Mode (Blue/Red) | 3.Emerald BabyBlue | 4.Pink Violet | 5.Midnight Ocean | 6.Monochrome | 7.Galaxy

import { Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import { useEffect, useState, useCallback, useRef, lazy, Suspense } from 'react';
import axios from 'axios';
import ConnectionStatus from './components/ConnectionStatus';
import { ThemeProvider, useTheme } from './hooks/useTheme';
import unifiedApi from './utils/unifiedApi';
import themes from './themes';
import GalaxyBackground from './components/GalaxyBackground';

// lazy load components for better startup speed
const PatientDetail = lazy(() => import('./components/PatientDetail'));
const Login = lazy(() => import('./pages/Login'));
const AIAnalysis = lazy(() => import('./pages/AIAnalysis'));
const SearchPatients = lazy(() => import('./pages/SearchPatients'));
const MyActivitiesView = lazy(() => import('./views/MyActivitiesView'));
const RoleSelection = lazy(() => import('./pages/RoleSelection'));
const ReservationsView = lazy(() => import('./pages/ReservationsView'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const SecretaryDashboard = lazy(() => import('./pages/SecretaryDashboard'));
const PatientPortal = lazy(() => import('./pages/PatientPortal'));
const PatientRegistration = lazy(() => import('./pages/PatientRegistration'));

window.unifiedApi = unifiedApi;

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

// ==================== AppContent DEFINITION ====================

// Theme Selector Component
const ThemeSelector = ({ theme, changeTheme }) => {
  const themeEmojis = {
    original: '🔵',
    darkMode: '🌙',
    emeraldBabyBlue: '💚',
    pinkViolet: '💗',
    midnightOcean: '🌊',
    monochrome: '⬛',
    galaxy: '🌌'
  };

  return (
    <select
      value={Object.keys(themes).find(k => themes[k].name === theme.name) || 'original'}
      onChange={(e) => changeTheme(e.target.value)}
      style={{
        padding: '8px 16px',
        borderRadius: theme.borderRadius.lg,
        border: `2px solid ${theme.colors.border}`,
        backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.15)',
        color: theme.colors.textInverse,
        fontSize: '0.9rem',
        fontWeight: 600,
        cursor: 'pointer',
        backdropFilter: 'blur(10px)'
      }}
    >
      {Object.entries(themes).map(([key, t]) => (
        <option key={key} value={key} style={{ color: '#1e293b' }}>
          {themeEmojis[key]} {t.name}
        </option>
      ))}
    </select>
  );
};

const LoadingSpinner = ({ theme }) => (
  <div style={{ 
    minHeight: '100vh', 
    display: 'flex', 
    alignItems: 'center', 
    justifyContent: 'center',
    background: theme.colors.pageBg,
    transition: 'background 0.3s ease',
    position: 'relative'
  }}>
    {theme.special?.isGalaxy && <GalaxyBackground />}
    <div style={{ textAlign: 'center', position: 'relative', zIndex: 1 }}>
      <div style={{
        width: '50px',
        height: '50px',
        border: `4px solid ${theme.colors.border}`,
        borderTopColor: theme.colors.primary,
        borderRadius: '50%',
        animation: 'spin 1s linear infinite',
        margin: '0 auto 20px',
        boxShadow: theme.special?.isGalaxy ? `0 0 20px ${theme.colors.primary}` : 'none'
      }} />
      <p style={{ 
        color: theme.colors.textSecondary,
        textShadow: theme.special?.isGalaxy ? '0 0 10px rgba(255,255,255,0.5)' : 'none'
      }}>
        Loading Medical Platform...
      </p>
    </div>
    <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
  </div>
);

function AppContent() {
  const { theme, changeTheme } = useTheme();
  const navigate = useNavigate();
  
  const [patients, setPatients] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const failedDownloads = useRef(new Set());
  const [name, setName] = useState('');
  const [ageValue, setAgeValue] = useState('');
  const [ageUnit, setAgeUnit] = useState('years');
  const [gender, setGender] = useState('');
  const [comorbidities, setComorbidities] = useState('');
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('success');
  const [todayCount, setTodayCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isElectron, setIsElectron] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [syncStats, setSyncStats] = useState({ local: 0, server: 0, pending: 0 });


  const userRole = localStorage.getItem("userRole");
  const userId = localStorage.getItem("userId");
  const doctorId = localStorage.getItem("doctorId");
  const doctorName = localStorage.getItem("doctorName") || localStorage.getItem("doctorUsername") || localStorage.getItem("username");
  

  // Re-sync isLoggedIn state with storage
  const [isLoggedIn, setIsLoggedIn] = useState(!!(userId || doctorId));

  // Update state if storage changes (e.g., from Login component)
  useEffect(() => {
    const checkAuth = () => {
      const currentUserId = localStorage.getItem("userId");
      const currentDoctorId = localStorage.getItem("doctorId");
      setIsLoggedIn(!!(currentUserId || currentDoctorId));
    };
    window.addEventListener('storage', checkAuth);
    // Also interval check for local changes since storage event only fires for other windows
    const interval = setInterval(checkAuth, 1000);
    return () => {
      window.removeEventListener('storage', checkAuth);
      clearInterval(interval);
    };
  }, []);

  // FORCE STARTUP TO CHOOSE ROLE (if first time in this browser session)
  useEffect(() => {
     const hasStarted = sessionStorage.getItem("hasStartedSession");
     if (!hasStarted) {
         sessionStorage.setItem("hasStartedSession", "true");
         // Optional: Clear old login data to be extra strict if requested, but redirecting is usually enough.
         if (window.location.pathname === "/") {
            navigate("/choose-role");
         }
     }
  }, [navigate]);

  const handleLogout = () => {
    localStorage.removeItem("isLoggedIn");
    localStorage.removeItem("userRole");
    localStorage.removeItem("username");
    localStorage.removeItem("doctorId");
    localStorage.removeItem("doctorUsername");
    setIsLoggedIn(false);
    navigate("/choose-role");
  };

  // Helper for Protected Routes - MUST be stable to prevent unmounting children
  const ProtectedRoute = useCallback(({ children, allowedRoles = [] }) => {
    if (!isLoggedIn) return <Navigate to="/choose-role" replace />;
    if (allowedRoles.length > 0 && !allowedRoles.includes(userRole)) {
      return <Navigate to="/choose-role" replace />;
    }
    return children;
  }, [isLoggedIn, userRole]);

  const lastFetchTime = useRef(0);
  const isLoadingRef = useRef(false);
  const isSyncingRef = useRef(false);
  const hasInitiallySynced = useRef(false);
  const loadAttempted = useRef(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    setIsElectron(!!(window.electronAPI));
  }, []);

  useEffect(() => {
    console.log('[Dashboard] patients state updated, count:', patients.length);
  }, [patients]);

  const calculateTodayCount = useCallback((patientsList) => {
    if (!Array.isArray(patientsList)) return 0;
    // Use local date string to avoid UTC/timezone mismatch
    const now = new Date();
    const todayLocal = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    return patientsList.filter(p => {
      const dateStr = p.createdAt || p.created_at || p._lastModified || p.updated_at || p.updatedAt;
      if (!dateStr) return false;
      try {
        // For ISO strings from MongoDB (e.g. "2026-04-27T04:18:24.144Z")
        // Convert to local date for comparison
        const d = new Date(dateStr);
        const patientLocal = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        return patientLocal === todayLocal;
      } catch {
        return false;
      }
    }).length;
  }, []);

  const savePatientToSQLite = useCallback(async (patient) => {
    if (!isElectron || !window.electronAPI?.patientSave) return false;
    try {
      const result = await window.electronAPI.patientSave(patient);
      return result?.success === true;
    } catch (e) {
      console.error('SQLite save error:', e);
      return false;
    }
  }, [isElectron]);

  const getAllPatientsFromSQLite = useCallback(async () => {
    if (!isElectron || !window.electronAPI?.patientsGetAll) return [];
    try {
      const userRole = localStorage.getItem('userRole');
      const doctorId = localStorage.getItem('doctorId');
      const patients = await window.electronAPI.patientsGetAll({ 
        includePending: userRole !== 'doctor',
        role: userRole,
        doctorId: doctorId
      });
      return Array.isArray(patients) ? patients : [];
    } catch (e) {
      console.error('SQLite get all error:', e);
      return [];
    }
  }, [isElectron]);

  const savePatientsBulkToSQLite = useCallback(async (patients) => {
    if (!isElectron || !window.electronAPI?.patientSaveBulk) return false;
    try {
      const result = await window.electronAPI.patientSaveBulk(patients);
      return result?.success === true;
    } catch (e) {
      console.error('SQLite bulk save error:', e);
      return false;
    }
  }, [isElectron]);

  const deletePatientFromSQLite = useCallback(async (patientId) => {
    if (!isElectron || !window.electronAPI?.patientDelete) {
      console.error('patientDelete IPC not available');
      return false;
    }
    try {
      const result = await window.electronAPI.patientDelete(patientId);
      console.log('[Dashboard] Deleted local patient:', patientId, result);
      return result?.success === true;
    } catch (e) {
      console.error('SQLite delete error:', e);
      return false;
    }
  }, [isElectron]);

  const addDeletedPatient = useCallback(async (patientId) => {
    try {
      const deleted = JSON.parse(localStorage.getItem('deleted_patients') || '[]');
      if (!deleted.includes(patientId)) {
        deleted.push(patientId);
        if (deleted.length > 100) deleted.shift();
        localStorage.setItem('deleted_patients', JSON.stringify(deleted));
      }
    } catch (e) {
      console.error('Failed to add to localStorage backup:', e);
    }

    if (isElectron && window.electronAPI?.addDeletedPatient) {
      try {
        await window.electronAPI.addDeletedPatient(patientId);
        console.log(`📝 Added patient ${patientId} to SQLite deleted list`);
      } catch (e) {
        console.error('Failed to add to SQLite deleted list:', e);
      }
    }
  }, [isElectron]);

  const getDeletedPatients = useCallback(async () => {
    if (!isElectron || !window.electronAPI?.getDeletedPatients) {
      try {
        return JSON.parse(localStorage.getItem('deleted_patients') || '[]');
      } catch (e) {
        return [];
      }
    }
    try {
      return await window.electronAPI.getDeletedPatients();
    } catch (e) {
      console.error('Failed to get deleted patients:', e);
      return [];
    }
  }, [isElectron]);

  const removeDeletedPatient = useCallback(async (patientId) => {
    if (!isElectron || !window.electronAPI?.removeDeletedPatient) {
      try {
        const deleted = JSON.parse(localStorage.getItem('deleted_patients') || '[]');
        const filtered = deleted.filter(id => id !== patientId);
        localStorage.setItem('deleted_patients', JSON.stringify(filtered));
      } catch (e) {
        console.error('Failed to remove deleted patient from localStorage:', e);
      }
      return;
    }
    try {
      await window.electronAPI.removeDeletedPatient(patientId);
    } catch (e) {
      console.error('Failed to remove deleted patient:', e);
    }
  }, [isElectron]);

  window.addDeletedPatient = addDeletedPatient;
  window.getDeletedPatients = getDeletedPatients;
  window.removeDeletedPatient = removeDeletedPatient;

  const getAllPatientsFromLocalStorage = useCallback(() => {
    try {
      const allPatients = localStorage.getItem('all_patients');
      if (!allPatients) return [];
      const parsed = JSON.parse(allPatients);
      return Object.values(parsed).map(p => ({
        ...p,
        id: p.id || p._id
      }));
    } catch (e) {
      console.error('Failed to parse all_patients:', e);
      return [];
    }
  }, []);

  const fetchPatientsFromAPI = useCallback(async (options = {}) => {
    const { retries = 3, forceIncludePending = false } = options;
    if (!isOnline) return [];
    const timeouts = [30000, 60000, 120000]; 
    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        const currentTimeout = timeouts[Math.min(attempt, timeouts.length - 1)];
        console.log(`[Dashboard] API fetch attempt ${attempt + 1}/${retries}, timeout: ${currentTimeout}ms`);
        
        const params = new URLSearchParams({ limit: 10000, includePending: 'true' });
        // NOTE: doctorId filter removed - we always want the full patient list
        // Both Web and Electron should see all patients
        const response = await axios.get(`${API_URL}/patients?${params.toString()}`, { timeout: currentTimeout });
        const responseData = response.data;
        const apiPatients = Array.isArray(responseData) 
          ? responseData 
          : (responseData.patients || []);
        
        console.log('[Dashboard] Fetched from API:', apiPatients.length, 'patients');
        return apiPatients;
      } catch (err) {
        console.error(`[Dashboard] API fetch attempt ${attempt + 1} failed:`, err.message);
        if (attempt < retries - 1) {
          const delay = Math.min(2000 * Math.pow(2, attempt), 10000); // 2s, 4s, 8s (max 10s)
          console.log(`[Dashboard] Retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }
    console.error('[Dashboard] All API fetch attempts failed');
    return [];
  }, [isOnline]);

  const mergeAiResults = useCallback((localAi, apiAi) => {
    if (!apiAi) return localAi;
    if (!localAi) return apiAi;
    return {
      ...localAi,
      ...apiAi,
      resultEnsembleImage: apiAi.resultEnsembleImage ?? localAi.resultEnsembleImage,
      detectionsEnsemble: apiAi.detectionsEnsemble ?? localAi.detectionsEnsemble,
      result2dImage: apiAi.result2dImage ?? localAi.result2dImage,
      result25dImage: apiAi.result25dImage ?? localAi.result25dImage,
      detections2d: apiAi.detections2d ?? localAi.detections2d,
      detections25d: apiAi.detections25d ?? localAi.detections25d,
    };
  }, []);

  const downloadMissingImagesForPatient = useCallback(async (patient) => {
    if (!patient) return;
    const id = patient._id || patient.id;
    if (!id) return;

    if (patient.lastScan && !patient.lastScan.startsWith('files/')) {
      console.log(`[Dashboard] Downloading missing scan for patient ${id}`);
      await unifiedApi.downloadAndSaveImage(id, patient.lastScan, 'scan').catch(err => 
        console.warn(`Failed to download scan for ${id}:`, err.message)
      );
    }

    if (patient.aiResults) {
      const types = [
        { field: 'result2dImage', type: 'ai_2d' },
        { field: 'result25dImage', type: 'ai_25d' },
        { field: 'resultEnsembleImage', type: 'ai_ensemble' }
      ];
      for (const { field, type } of types) {
        const imageUrl = patient.aiResults[field];
        if (imageUrl && !imageUrl.startsWith('files/') && !failedDownloads.current.has(imageUrl)) {
          console.log(`[Dashboard] Downloading missing ${type} image for patient ${id}`);
          await unifiedApi.downloadAndSaveImage(id, imageUrl, type).catch(err => {
            console.warn(`Failed to download ${type} for ${id}:`, err.message);
            if (err.response?.status === 404 || err.message.includes('404')) {
              failedDownloads.current.add(imageUrl);
            }
          });
        }
      }
    }
  }, []);

  const acquireSyncLock = useCallback(() => {
    if (window._syncRunning) {
      const lockTime = window._syncLockTime || 0;
      const now = Date.now();
      if (now - lockTime > 120000) {
        console.warn('[Sync] Force releasing stuck sync lock');
        window._syncRunning = false;
      } else {
        return false;
      }
    }
    window._syncRunning = true;
    window._syncLockTime = Date.now();
    return true;
  }, []);

  const releaseSyncLock = useCallback(() => {
    window._syncRunning = false;
    window._syncLockTime = null;
  }, []);

  const syncOfflinePatients = useCallback(async () => {
  if (!isOnline || !isElectron) return 0;
  if (!acquireSyncLock()) {
    console.log('[Dashboard] Sync locked, skipping syncOfflinePatients');
    return 0;
  }

  setIsSyncing(true);
  let syncCount = 0;

  try {
    console.log('[Dashboard] Starting offline patient sync...');
    
    // Get pending operations to avoid duplicates
    let pendingCreates = new Set();
    try {
      const pendingOps = await window.electronAPI.queueGetPending();
      pendingCreates = new Set(
        pendingOps.filter(op => op.operationType === 'create').map(op => op.patientId)
      );
    } catch (e) {
      console.warn('Could not get pending operations:', e);
    }

    const allPatients = await getAllPatientsFromSQLite();
    
    // Get server patients for fingerprint matching
    let serverPatients = [];
    try {
      const response = await axios.get(`${API_URL}/patients?limit=10000`, { timeout: 60000 });
      serverPatients = Array.isArray(response.data) ? response.data : (response.data.patients || []);
    } catch (e) {
      console.warn('[Dashboard] Could not fetch server patients (first attempt):', e.message);
      // Retry once with longer timeout
      try {
        console.log('[Dashboard] Retrying server patient fetch with 120s timeout...');
        const retryResponse = await axios.get(`${API_URL}/patients?limit=10000`, { timeout: 120000 });
        serverPatients = Array.isArray(retryResponse.data) ? retryResponse.data : (retryResponse.data.patients || []);
        console.log('[Dashboard] Retry succeeded:', serverPatients.length, 'patients');
      } catch (e2) {
        console.warn('[Dashboard] Retry also failed:', e2.message);
      }
    }

    // FIXED: Normalize age for comparison
    const normalizeAge = (age) => {
      if (!age) return '';
      const match = String(age).match(/(\d+)\s*(year|month|week|day)?s?/i);
      if (!match) return String(age).toLowerCase().trim();
      const value = parseInt(match[1]);
      const unit = (match[2] || 'year').toLowerCase();
      return `${value} ${unit}${value !== 1 ? 's' : ''}`;
    };

    const pendingPatients = allPatients.filter(p => {
      const patientId = p._id || p.id;
      const isLocalId = patientId?.startsWith('local_') || false;
      const hasPendingFlag = p._syncPending === true || p.pendingSync === true || p.pending_sync === 1;
      
      // Skip if already queued for creation
      if (pendingCreates.has(patientId)) {
        console.log(`[Dashboard] Skipping ${patientId} -- has pending CREATE in queue`);
        return false;
      }
      
      return isLocalId && hasPendingFlag;
    });

    console.log(`[Dashboard] Found ${pendingPatients.length} patients to sync`);

    for (const patient of pendingPatients) {
      const localId = patient._id || patient.id;
      
      try {
        // Try to find existing server patient by fingerprint
        let existingServerPatient = null;
        const normalizedLocalAge = normalizeAge(patient.age);
        
        if (patient.server_id && !patient.server_id.startsWith('local_')) {
          existingServerPatient = serverPatients.find(p => (p._id || p.id) === patient.server_id);
        }
        
        if (!existingServerPatient) {
          existingServerPatient = serverPatients.find(p => {
            const normalizedServerAge = normalizeAge(p.age);
            return p.name === patient.name && 
                   normalizedServerAge === normalizedLocalAge && 
                   p.gender === patient.gender;
          });
        }

        if (existingServerPatient) {
          console.log(`[Dashboard] Patient ${patient.name} exists on server as ${existingServerPatient._id}, linking...`);
          const serverId = existingServerPatient._id || existingServerPatient.id;
          
          // Delete local and save server version
          await deletePatientFromSQLite(localId);
          await savePatientToSQLite({
            ...existingServerPatient,
            _lastModified: Date.now(),
            _syncPending: false,
            pendingSync: false,
            pending_sync: 0,
            synced: true,
            server_id: serverId
          });
          syncCount++;
          continue;
        }

        // FIXED: NO DIRECT SERVER CREATION - Only queue the operation
        // This prevents duplicates from concurrent sync runs
        console.log(`[Dashboard] Queueing CREATE for ${localId} - letting queue system handle it`);
        
        if (!pendingCreates.has(localId) && window.electronAPI?.queueAdd) {
          await window.electronAPI.queueAdd({
            patientId: localId,
            operationType: 'create',
            data: {
              name: patient.name,
              age: patient.age,
              ageValue: patient.ageValue,
              ageUnit: patient.ageUnit,
              gender: patient.gender,
              comorbidities: patient.comorbidities || [],
              doctorNotes: patient.doctorNotes,
              visitHistory: patient.visitHistory,
              ctResults: patient.ctResults,
              aiResults: patient.aiResults,
              lastScan: patient.lastScan,
              createdAt: patient.createdAt
            }
          });
          pendingCreates.add(localId);
        }

      } catch (err) {
        console.error(`[Dashboard] Failed to sync patient ${patient.name}:`, err.message);
      }
    }

    console.log(`[Dashboard] Processed ${syncCount} patients, queued creations`);
    
    // Dispatch sync-completed event
    window.dispatchEvent(new CustomEvent('sync-completed', { 
      detail: { created: syncCount, updated: 0, type: 'offline_sync' }
    }));

  } catch (err) {
    console.error('[Dashboard] Sync process failed:', err);
  } finally {
    releaseSyncLock();
    setIsSyncing(false);
  }

  return syncCount;
}, [isOnline, isElectron, getAllPatientsFromSQLite, savePatientToSQLite, 
    deletePatientFromSQLite, acquireSyncLock, releaseSyncLock]);

  const backgroundSyncAllPatients = useCallback(async (providedServerPatients = null) => {
  try {
    const online = await unifiedApi.isOnline();
    if (!online) return;
    
    if (!acquireSyncLock()) {
      console.log('[Dashboard] Sync locked, skipping background sync');
      return;
    }

    console.log('[Dashboard] Starting background sync with timestamp comparison...');
    
    // Get pending operations
    let pendingDeletes = new Set();
    let pendingCreates = new Set();
    try {
      const pendingOps = await window.electronAPI.queueGetPending();
      pendingDeletes = new Set(
        pendingOps.filter(op => op.operationType === 'delete_patient')
          .map(op => op.data?.patientId || op.patientId)
      );
      pendingCreates = new Set(
        pendingOps.filter(op => op.operationType === 'create').map(op => op.patientId)
      );
    } catch (e) {
      console.warn('Could not get pending operations:', e);
    }

    // Get deleted patients
    let deletedPatients = new Set();
    try {
      const deleted = await getDeletedPatients();
      deletedPatients = new Set(deleted);
    } catch (e) {
      console.warn('Could not get deleted patients:', e);
    }

    // FIXED: Age normalization for matching
    const normalizeAge = (age) => {
      if (!age) return '';
      const match = String(age).match(/(\d+)\s*(year|month|week|day)?s?/i);
      if (!match) return String(age).toLowerCase().trim();
      const value = parseInt(match[1]);
      const unit = (match[2] || 'year').toLowerCase();
      return `${value} ${unit}${value !== 1 ? 's' : ''}`;
    };

    let serverPatients = providedServerPatients || await fetchPatientsFromAPI({ forceIncludePending: true });
    if (serverPatients.length === 0) {
      releaseSyncLock();
      return;
    }

    // Ensure timestamps
    serverPatients = serverPatients.map(p => {
      if (!p._lastModified) {
        p._lastModified = p.updatedAt ? new Date(p.updatedAt).getTime() :
          (p.createdAt ? new Date(p.createdAt).getTime() : Date.now());
      }
      return p;
    });

    // FIXED: Clean stale entries from deleted patients list
    // If a patient exists on the server, it's NOT deleted — remove from deleted list
    const serverIdSet = new Set(serverPatients.map(p => p._id || p.id));
    let cleanedCount = 0;
    for (const deletedId of deletedPatients) {
      if (serverIdSet.has(deletedId)) {
        await removeDeletedPatient(deletedId);
        deletedPatients.delete(deletedId);
        cleanedCount++;
      }
    }
    if (cleanedCount > 0) {
      console.log(`[Dashboard] Cleaned ${cleanedCount} stale entries from deleted patients list`);
    }

    const localPatients = await getAllPatientsFromSQLite();
    const localMap = new Map();
    localPatients.forEach(p => {
      const id = p._id || p.id;
      if (id) localMap.set(id, p);
    });

    // 🔥 PROACTIVE SCAN SYNC - If local has file but server doesn't, push it
    console.log('[Dashboard] Checking for local-only scans to push...');
    for (const lp of localPatients) {
      const serverId = lp.server_id || (!lp.id.startsWith('local_') ? lp.id : null);
      if (!serverId) continue;

      const sp = serverPatients.find(p => [p._id, p.id].includes(serverId));
      const hasLocalScan = lp.lastScan && (lp.lastScan.startsWith('files/') || lp.lastScan.startsWith('local://'));
      const serverNeedsScan = !sp || !sp.lastScan;

      if (hasLocalScan && serverNeedsScan) {
        try {
          console.log(`[Dashboard] Proactively pushing scan for patient ${serverId}`);
          const filename = lp.lastScan.split(/[/\\]/).pop();
          const pId = lp.id || lp._id;
          const fileData = await window.electronAPI.getLocalFile({ patientId: pId, filename, type: 'scan' });
          if (fileData.success) {
            const res = await fetch(fileData.data);
            const blob = await res.blob();
            const fileObj = new File([blob], filename, { type: 'image/png' });
            await unifiedApi.uploadFile(serverId, fileObj);
            console.log(`[Dashboard] Proactive push successful for ${serverId}`);
          }
        } catch (err) {
          console.error(`[Dashboard] Proactive push failed for ${serverId}:`, err.message);
        }
      }
    }

    let cachedCount = 0;
    let skippedCount = 0;
    let updatedFromServerCount = 0;
    const patientsToCache = [];

    const getPatientTimestamp = (patient) => {
      return patient._lastModified || 
        (patient.updatedAt ? new Date(patient.updatedAt).getTime() : 0) ||
        (patient.createdAt ? new Date(patient.createdAt).getTime() : 0);
    };

    // FIXED: Proper merge with timestamp comparison
    const mergePatientsWithTimestamps = (local, server, serverId) => {
      if (!local) {
        return {
          ...server,
          _lastModified: getPatientTimestamp(server),
          _syncPending: false,
          pendingSync: false,
          pending_sync: 0,
          synced: true,
          _cachedFromServer: true,
          server_id: serverId
        };
      }

      const localTime = getPatientTimestamp(local);
      const serverTime = getPatientTimestamp(server);
      const useLocalForFields = localTime > serverTime;

      // Merge visits with deduplication
      const localVisits = local.visitHistory || [];
      const serverVisits = server.visitHistory || [];
      const allVisits = [...localVisits, ...serverVisits];
      const mergedVisits = [];
      const seenVisits = new Set();
      
      for (const v of allVisits) {
        const key = `${v.date}|${v.complaints}|${v.dx}`;
        if (!seenVisits.has(key)) {
          seenVisits.add(key);
          mergedVisits.push(v);
        }
      }
      mergedVisits.sort((a, b) => new Date(b.date) - new Date(a.date));

      // Preserve local image paths
      const preserveLocalImages = (merged, local) => {
        if (local.lastScan && local.lastScan.startsWith('files/') &&
            (!merged.lastScan || !merged.lastScan.startsWith('files/'))) {
          merged.lastScan = local.lastScan;
        }
        if (local.aiResults) {
          if (!merged.aiResults) merged.aiResults = {};
          ['result2dImage', 'result25dImage', 'resultEnsembleImage'].forEach(field => {
            if (local.aiResults[field]?.startsWith('files/')) {
              merged.aiResults[field] = local.aiResults[field];
            }
          });
        }
        return merged;
      };

      const mergedPatient = {
        ...(useLocalForFields ? server : local), // Start with the older one
        ...(useLocalForFields ? local : server),  // Override with the newer one
        
        // Always preserve these if they exist locally
        ctScans: local.ctScans || server.ctScans || [],
        _id: serverId,
        id: serverId,
        server_id: serverId,
        
        // Merge specific fields carefully
        visitHistory: mergedVisits,
        visitCount: mergedVisits.length,
        
        _lastModified: Math.max(localTime, serverTime),
        _syncPending: useLocalForFields,
        pendingSync: useLocalForFields,
        pending_sync: useLocalForFields ? 1 : 0,
        synced: !useLocalForFields,
        _cachedFromServer: true
      };

      return preserveLocalImages(mergedPatient, local);
    };

    for (const serverPatient of serverPatients) {
      const serverId = serverPatient._id || serverPatient.id;
      
      if (pendingDeletes.has(serverId) || deletedPatients.has(serverId)) {
        console.log(`[Dashboard] Skipping ${serverId} -- deleted or pending delete`);
        skippedCount++;
        continue;
      }

      const local = localMap.get(serverId);
      const serverTime = getPatientTimestamp(serverPatient);

      // FIXED: Check if local has pending changes but server is newer
      if (local && (local.pending_sync === 1 || local._syncPending)) {
        const localTime = getPatientTimestamp(local);
        if (serverTime > localTime) {
          console.log(`[Dashboard] Server has newer data for ${serverId}, overriding local pending`);
          // Continue to merge, don't skip
        } else {
          console.log(`[Dashboard] Skipping ${serverId} -- local has pending changes and is newer`);
          skippedCount++;
          continue;
        }
      }

      // Check for unlinked local patient with matching fingerprint
      const matchingPendingLocal = localPatients.find(lp => {
        const isPending = lp.pending_sync === 1 || lp._syncPending;
        if (!isPending) return false;
        if ((lp._id || lp.id) === serverId) return false;
        
        // FIXED: Use normalized age for matching
        return lp.name === serverPatient.name &&
               normalizeAge(lp.age) === normalizeAge(serverPatient.age) &&
               lp.gender === serverPatient.gender;
      });

      if (matchingPendingLocal) {
        console.log(`[Dashboard] Linking pending local ${matchingPendingLocal.id} with server ${serverId}`);
        const merged = mergePatientsWithTimestamps(matchingPendingLocal, serverPatient, serverId);
        await deletePatientFromSQLite(matchingPendingLocal.id);
        await savePatientToSQLite(merged);
        
        // Remove from queue
        try {
          const pendingOps = await window.electronAPI.queueGetPending();
          const createOp = pendingOps.find(op => 
            op.patientId === matchingPendingLocal.id && op.operationType === 'create'
          );
          if (createOp) await window.electronAPI.queueRemove(createOp.id);
        } catch (e) {}
        
        cachedCount++;
        continue;
      }

      const mergedPatient = mergePatientsWithTimestamps(local, serverPatient, serverId);
      patientsToCache.push(mergedPatient);
      
      if (local && serverTime > getPatientTimestamp(local)) {
        updatedFromServerCount++;
      }
    }

    // Save all merged patients in bulk for maximum speed
    if (patientsToCache.length > 0) {
      console.log(`[Dashboard] Bulk caching ${patientsToCache.length} merged patients to SQLite...`);
      const saved = await savePatientsBulkToSQLite(patientsToCache);
      if (saved) cachedCount = patientsToCache.length;
    }

    // Download images in background - PRIORITIZE RECENT PATIENTS
    const recentPatients = [...serverPatients].sort((a, b) => {
      const dateA = new Date(a.updatedAt || a.createdAt || 0);
      const dateB = new Date(b.updatedAt || b.createdAt || 0);
      return dateB - dateA;
    });

    const runImageSync = async () => {
      console.log('[Dashboard] Starting prioritized image download sequence...');
      const limit = 50; // Max concurrent patient image syncs
      let activeCount = 0;
      let processed = 0;

      for (const sp of recentPatients) {
        const local = localMap.get(sp._id || sp.id);
        const needsDownload = !local ||
          (sp.lastScan && !sp.lastScan.startsWith('files/') && 
           (!local?.lastScan || !local.lastScan.startsWith('files/'))) ||
          (sp.aiResults && Object.values(sp.aiResults).some(url => url && !url.startsWith('files/')));
        
        if (needsDownload) {
          if (activeCount >= limit) {
             // Wait briefly if at limit
             await new Promise(r => setTimeout(r, 100));
             continue; 
          }
          
          activeCount++;
          downloadMissingImagesForPatient(sp).finally(() => {
            activeCount--;
          });
          processed++;
          
          // Small staggered start
          if (processed % 5 === 0) await new Promise(r => setTimeout(r, 50));
        }
      }
      console.log(`[Dashboard] Background image sync initiated for ${processed} patients`);
    };
    
    runImageSync().catch(err => console.error('Image sync error:', err));

    // Cleanup deleted patients - DISABLED to prevent accidental deletions during filtered syncs
    /*
    const serverIds = new Set(serverPatients.map(p => p._id || p.id));
    for (const localPatient of localPatients) {
      const localId = localPatient._id || localPatient.id;
      if (localId?.startsWith('local_')) continue;
      if (localPatient.pending_sync === 1 || localPatient._syncPending) continue;
      if (!serverIds.has(localId)) {
        console.log(`[Dashboard] Patient ${localId} not on server, deleting locally`);
        await deletePatientFromSQLite(localId);
        await addDeletedPatient(localId);
      }
    }
    */

    console.log(`[Dashboard] Cached ${cachedCount} patients, updated ${updatedFromServerCount} from server, skipped ${skippedCount}`);
    
    // FIXED: Always refresh UI after background sync to pick up newly synced patients
    if (cachedCount > 0 || updatedFromServerCount > 0) {
      console.log('[Dashboard] Sync brought changes, refreshing UI...');
      // Re-read from SQLite to get complete merged list
      const refreshedPatients = await getAllPatientsFromSQLite();
      if (refreshedPatients.length > 0) {
        const uniqueRefreshed = Array.from(
          new Map(refreshedPatients.map(p => [p._id || p.id, p])).values()
        ).sort((a, b) => {
          const dateA = new Date(a.createdAt || a.created_at || a._lastModified || 0);
          const dateB = new Date(b.createdAt || b.created_at || b._lastModified || 0);
          return dateB - dateA;
        });
        console.log(`[Dashboard] Post-sync refresh: ${uniqueRefreshed.length} patients`);
        
        // Directly update patients state instead of triggering an event that starts another sync
        setPatients(uniqueRefreshed);
        setTodayCount(calculateTodayCount(uniqueRefreshed));
        
        // Update total count from stats
        try {
          const stats = await window.electronAPI.getSyncStatus();
          if (stats && !stats.error) {
            setTotalCount(stats.totalPatients);
            if (stats.todayPatients !== undefined) {
              setTodayCount(stats.todayPatients);
            }
          }
        } catch (e) {}
      }
    }

  } catch (err) {
    console.error('[Dashboard] Background sync failed:', err);
  } finally {
    releaseSyncLock();
  }
}, [fetchPatientsFromAPI, savePatientToSQLite, getAllPatientsFromSQLite, 
    getDeletedPatients, deletePatientFromSQLite, addDeletedPatient, 
    downloadMissingImagesForPatient, acquireSyncLock, releaseSyncLock]);


  const processPendingOperations = useCallback(async () => {
    if (!isOnline || !isElectron) return;

    if (!acquireSyncLock()) {
      console.log('[Queue] Sync already running, skipping');
      return;
    }

    try {
      const pendingOps = await window.electronAPI.queueGetPending();
      if (!pendingOps || pendingOps.length === 0) {
        console.log('[Queue] No pending operations');
        return;
      }

      console.log(`[Queue] Processing ${pendingOps.length} pending operations`);

      const seenCreates = new Map();
      const deduplicatedOps = [];
      for (const op of pendingOps) {
        if (op.operationType === 'create') {
          const key = `${op.data?.name}|${op.data?.age}|${op.data?.gender}`;
          if (seenCreates.has(key)) {
            await window.electronAPI.queueRemove(op.id);
            console.log(`[Queue] Removed duplicate CREATE for ${key}`);
            continue;
          }
          seenCreates.set(key, op);
        }
        deduplicatedOps.push(op);
      }

      const opsByPatient = new Map();
      for (const op of deduplicatedOps) {
        if (!opsByPatient.has(op.patientId)) opsByPatient.set(op.patientId, []);
        opsByPatient.get(op.patientId).push(op);
      }

      for (const [originalId, ops] of opsByPatient.entries()) {
        try {
          const deleteOps = ops.filter(op => op.operationType === 'delete_patient');
          const createOps = ops.filter(op => op.operationType === 'create');
          const uploadOps = ops.filter(op => op.operationType === 'upload_scan');
          const updateOps = ops.filter(op => !['create', 'delete_patient', 'upload_scan'].includes(op.operationType));

          if (deleteOps.length > 0) {
            let realId = originalId;
            if (originalId.startsWith('local_')) {
              const localPatient = (await getAllPatientsFromSQLite()).find(p => 
                (p._id === originalId || p.id === originalId)
              );
              if (localPatient?.server_id) realId = localPatient.server_id;
            }
            
            try {
              await axios.delete(`${API_URL}/patients/${realId}`, { timeout: 8000 });
            } catch (err) {
              if (err.response?.status !== 404) throw err;
            }
            
            await deletePatientFromSQLite(originalId);
            await addDeletedPatient(realId);
            for (const op of ops) await window.electronAPI.queueRemove(op.id);
            continue;
          }

          let localPatient = (await getAllPatientsFromSQLite()).find(p => 
            (p._id === originalId || p.id === originalId)
          );
          let serverId = localPatient?.server_id || null;
          if (!serverId && originalId && !originalId.startsWith('local_')) {
            serverId = originalId;
          }

          if (!serverId && createOps.length > 0) {
            if (!localPatient) {
              for (const op of ops) await window.electronAPI.queueRemove(op.id);
              continue;
            }

            try {
              const serverPatients = await fetchPatientsFromAPI();
              const existingServerPatient = serverPatients.find(p => 
                p.name === localPatient.name && 
                p.age === localPatient.age && 
                p.gender === localPatient.gender
              );

              if (existingServerPatient) {
                serverId = existingServerPatient._id || existingServerPatient.id;
                await deletePatientFromSQLite(originalId);
                
                const mergedPatient = {
                  ...existingServerPatient,
                  doctorNotes: localPatient.doctorNotes || existingServerPatient.doctorNotes,
                  visitHistory: localPatient.visitHistory?.length > 0 
                    ? localPatient.visitHistory 
                    : existingServerPatient.visitHistory,
                  ctResults: localPatient.ctResults || existingServerPatient.ctResults,
                  lastScan: localPatient.lastScan?.startsWith('files/') 
                    ? localPatient.lastScan 
                    : existingServerPatient.lastScan,
                  aiResults: localPatient.aiResults || existingServerPatient.aiResults,
                  _lastModified: Date.now(),
                  _syncPending: false,
                  synced: true,
                  _cachedFromServer: true,
                  server_id: serverId
                };
                
                await savePatientToSQLite(mergedPatient);
                await window.electronAPI.queueRemove(createOps[0].id);
                localPatient = mergedPatient;
              }
            } catch (err) {
              console.log('[Queue] Could not check for existing server patient:', err.message);
            }

            if (!serverId) {
              const postData = {
                name: localPatient.name,
                age: localPatient.age,
                ageValue: localPatient.ageValue,
                ageUnit: localPatient.ageUnit,
                gender: localPatient.gender,
                comorbidities: localPatient.comorbidities || [],
                doctorNotes: localPatient.doctorNotes || '',
                visitHistory: localPatient.visitHistory || [],
                ctResults: localPatient.ctResults || {},
                aiResults: localPatient.aiResults || null,
                lastScan: localPatient.lastScan || null,
                createdAt: localPatient.createdAt || new Date().toISOString()
              };

              const postResponse = await axios.post(`${API_URL}/patients`, postData, { timeout: 8000 });
              const createdPatient = postResponse.data;
              serverId = createdPatient._id || createdPatient.id;
              console.log(`[Queue] Created patient on server: ${serverId}`);

              await deletePatientFromSQLite(originalId);
              await savePatientToSQLite({
                ...createdPatient,
                _lastModified: Date.now(),
                _syncPending: false,
                synced: true,
                _cachedFromServer: true,
                server_id: serverId
              });
              await window.electronAPI.queueRemove(createOps[0].id);
              localPatient = { ...createdPatient, server_id: serverId };
            }
          }

          if (!serverId) {
            console.log(`[Queue] No server ID for ${originalId}, skipping updates`);
            continue;
          }

          if (updateOps.length > 0) {
            let mergedData = {};
            const visitOps = [];
            
            for (const op of updateOps) {
              if (op.operationType === 'add_visit') visitOps.push(op);
              else if (op.operationType === 'update_notes') mergedData.doctorNotes = op.data.doctorNotes;
              else if (op.operationType === 'update_ct') mergedData.ctResults = op.data.ctResults;
              else if (op.data) {
                const cleaned = { ...op.data };
                if (cleaned.lastScan && (String(cleaned.lastScan).startsWith('files/') || String(cleaned.lastScan).startsWith('local-file://'))) {
                  delete cleaned.lastScan;
                }
                if (cleaned.aiResults) {
                  const cleanedAi = { ...cleaned.aiResults };
                  ['result2dImage', 'result25dImage', 'resultEnsembleImage'].forEach(f => {
                    if (cleanedAi[f] && (String(cleanedAi[f]).startsWith('files/') || String(cleanedAi[f]).startsWith('local-file://'))) {
                      delete cleanedAi[f];
                    }
                  });
                  cleaned.aiResults = cleanedAi;
                }
                mergedData = { ...mergedData, ...cleaned };
              }
            }

            if (visitOps.length > 0) {
              try {
                const currentServerPatient = await axios.get(`${API_URL}/patients/${serverId}`, { timeout: 8000 });
                let visitHistory = currentServerPatient.data.visitHistory || [];
                
                for (const visitOp of visitOps) {
                  const newVisit = visitOp.data;
                  const isDuplicate = visitHistory.some(v => 
                    v.date === newVisit.date && 
                    v.complaints === newVisit.complaints &&
                    v.dx === newVisit.dx
                  );
                  if (!isDuplicate) visitHistory.push(newVisit);
                }
                mergedData.visitHistory = visitHistory;
                mergedData.visitCount = visitHistory.length;
              } catch (err) {
                mergedData.visitHistory = localPatient?.visitHistory || [];
                mergedData.visitCount = mergedData.visitHistory.length;
              }
            }

            if (Object.keys(mergedData).length > 0) {
              const putResponse = await axios.put(`${API_URL}/patients/${serverId}`, mergedData, {
                timeout: 8000,
                headers: { 'Content-Type': 'application/json' }
              });
              
              if (putResponse.status === 200) {
                const updatedLocal = (await getAllPatientsFromSQLite()).find(p => 
                  p._id === serverId || p.id === serverId
                );
                if (updatedLocal) {
                  await savePatientToSQLite({
                    ...updatedLocal,
                    ...mergedData,
                    _lastModified: Date.now(),
                    _syncPending: false,
                    pendingSync: false,
                    pending_sync: 0,
                    synced: true
                  });
                }
              }
            }

            for (const op of updateOps) await window.electronAPI.queueRemove(op.id);
          }

          if (uploadOps.length > 0) {
            console.log(`[Queue] Processing ${uploadOps.length} scan uploads for ${originalId}`);
            for (const op of uploadOps) {
              try {
                const { filename } = op.data;
                const fileData = await window.electronAPI.getLocalFile({ 
                  patientId: originalId, 
                  filename, 
                  type: 'scan' 
                });
                
                if (fileData.success) {
                  const response = await fetch(fileData.data);
                  const blob = await response.blob();
                  const fileObj = new File([blob], filename, { type: 'image/png' });
                  
                  const result = await unifiedApi.uploadFile(serverId, fileObj);
                  if (!result.offline) {
                    await window.electronAPI.queueRemove(op.id);
                    console.log(`[Queue] Successfully uploaded scan for ${originalId}`);
                  }
                } else {
                  console.warn(`[Queue] Local file not found for ${originalId}: ${filename}`);
                  // If it's old, maybe remove it? Or just keep trying.
                }
              } catch (err) {
                console.error(`[Queue] Upload failed for ${originalId}:`, err.message);
              }
            }
          }

          window.dispatchEvent(new CustomEvent('patient-list-updated'));
        } catch (err) {
          console.error(`[Queue] Failed to sync ${originalId}:`, err);
          
          if (err.response?.status === 404 && !originalId.startsWith('local_')) {
            await deletePatientFromSQLite(originalId);
            await addDeletedPatient(originalId);
            for (const op of ops) await window.electronAPI.queueRemove(op.id);
          }
        }
      }
    } catch (err) {
      console.error('[Queue] Fatal error:', err);
    } finally {
      releaseSyncLock();
    }
  }, [isOnline, isElectron, getAllPatientsFromSQLite, savePatientToSQLite, deletePatientFromSQLite, addDeletedPatient, fetchPatientsFromAPI, acquireSyncLock, releaseSyncLock]);

  const removeDuplicates = (patients) => {
    const seenIds = new Set();
    return patients
      .filter(p => {
        const id = p._id || p.id;
        if (seenIds.has(id)) return false;
        
        /* 
        // DISABLED: UI-level doctor filtering is removed to allow Electron to act as a full mirror
        if (userRole === 'doctor') {
            const myDoctorId = doctorId || userId;
            if (p.doctorId && p.doctorId !== myDoctorId) {
                const isHardcodedFallback = myDoctorId === 'doctor_hardcoded' || myDoctorId === 'doctor_fixed';
                if (!isHardcodedFallback) {
                    return false;
                }
            }
        }
        */
        
        seenIds.add(id);
        return true;
      })
      .sort((a, b) => {
        const dateA = new Date(a.createdAt || a.created_at || a._lastModified || 0);
        const dateB = new Date(b.createdAt || b.created_at || b._lastModified || 0);
        return dateB - dateA;
      });
  };


  const loadPatients = useCallback(async (forceRefreshParam = false) => {
  const now = Date.now();
  if (!forceRefreshParam && (now - lastFetchTime.current < 2000 || isLoadingRef.current)) return;
  
  lastFetchTime.current = now;
  isLoadingRef.current = true;
  loadAttempted.current = true;

  try {
    if (isElectron) {
      // ⚡ ELECTRON: Only read from SQLite – do NOT trigger any sync here
      const initial = await window.electronAPI.patientsGetAll({ 
        includePending: true,
        role: userRole,
        doctorId: doctorId
      });
      if (Array.isArray(initial) && initial.length > 0) {
        const sortedInitial = removeDuplicates(initial);
        const filtered = userRole === 'doctor' 
          ? sortedInitial.filter(p => p.status !== 'pending' || p._id?.startsWith('local_'))
          : sortedInitial;
        setPatients(filtered);
        setTotalCount(filtered.length);
        setTodayCount(calculateTodayCount(filtered));
        setLoading(false);
      }

      // ✅ Count is already set correctly from filtered.length above (role-filtered).
      // Do NOT override with getSyncStatus — it returns unfiltered totals from SQLite.

      // ❌ DO NOT call syncOfflinePatients / backgroundSyncAllPatients here
      // Main process handles all sync automatically

    } else {
      // Web environment logic unchanged
      let webPatients = [];
      if (isOnline) {
        webPatients = await fetchPatientsFromAPI({});
        try {
          const allP = {};
          webPatients.forEach(p => allP[p._id || p.id] = p);
          localStorage.setItem('all_patients', JSON.stringify(allP));
        } catch(e) {}
      } else {
        webPatients = await getAllPatientsFromLocalStorage();
      }
      const sortedWeb = removeDuplicates(webPatients);
      const filteredWeb = userRole === 'doctor'
        ? sortedWeb.filter(p => p.status !== 'pending')
        : sortedWeb;
      setPatients(filteredWeb);
      setTotalCount(filteredWeb.length);
      setTodayCount(calculateTodayCount(filteredWeb));
      setLoading(false);
    }
  } catch (err) {
    console.error('[Dashboard] Load patients error:', err);
    if (!isElectron) {
      const local = await getAllPatientsFromLocalStorage();
      setPatients(removeDuplicates(local));
    }
  } finally {
    isLoadingRef.current = false;
    setLoading(false);
  }
}, [isElectron, isOnline, calculateTodayCount, fetchPatientsFromAPI, getAllPatientsFromLocalStorage, userRole, doctorId, userId]);

  // ==================== FORCE REFRESH ====================
  const forceRefresh = useCallback(async () => {
    if (isElectron && window.electronAPI?.syncReset) {
      console.log('[Dashboard] Deep refresh triggered, resetting lastSync timestamp...');
      await window.electronAPI.syncReset();
    }
    hasInitiallySynced.current = false;
    loadPatients(true);
  }, [isElectron, loadPatients]);

  // handleRepair removed per user request

  // ==================== ELECTRON SYNC TRIGGER ====================
  useEffect(() => {
    if (!isElectron || !window.electronAPI?.onSyncTrigger) return;
    const removeListener = window.electronAPI.onSyncTrigger(() => loadPatients(true));
    return removeListener;
  }, [isElectron, loadPatients]);

  // ==================== SYNC SCHEDULING ====================
  useEffect(() => {
    if (isLoggedIn && !hasInitiallySynced.current) {
      hasInitiallySynced.current = true;
      setLoading(true);
      loadPatients(true);
      
      const interval = setInterval(() => {
        if (document.visibilityState === 'visible' && !window._syncRunning) {
          loadPatients(false);
        }
      }, 60000);
      return () => clearInterval(interval);
    }
  }, [isLoggedIn, loadPatients]);

  // Online status change handler - GLOBAL SYNC (runs on role page or dashboard)
 // Online status change – only notify main process, never start sync from renderer
useEffect(() => {
  if (isOnline && isElectron) {
    console.log('[Dashboard] System online – main process will handle sync.');
    // Optionally refresh the view
    loadPatients(true);
  }
}, [isOnline, isElectron, loadPatients]);

  // Periodic sync every 30 seconds - GLOBAL

  // Real-time updates from other devices (SSE) via Electron
  useEffect(() => {
    if (!isElectron || !window.electronAPI?.onServerUpdate) return;
    const removeUpdate = window.electronAPI.onServerUpdate((data) => {
      console.log('[SSE] Server update received, refreshing list:', data.type);
      loadPatients(true);
    });
    return removeUpdate;
  }, [isElectron, loadPatients]);

  // ==================== WEB SSE LISTENER (auto-refresh when Electron syncs) ====================
  useEffect(() => {
    if (isElectron || !isLoggedIn) return; // Only for web browser, not Electron
    const deviceId = `web_${Date.now()}`;
    const sseUrl = `${API_URL}/api/events?deviceId=${deviceId}`;
    let es = null;
    let retryTimeout = null;
    let isMounted = true;

    const connect = () => {
      if (!isMounted) return;
      try {
        es = new EventSource(sseUrl);
        es.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            const refreshTypes = ['patient_updated', 'patient_created', 'sync_completed', 'patient_synced'];
            if (refreshTypes.includes(data.type)) {
              console.log('[Web SSE] Received event, refreshing list:', data.type);
              loadPatients(true);
            }
          } catch (e) {}
        };
        es.onerror = () => {
          es.close();
          // Retry connection after 5 seconds
          retryTimeout = setTimeout(() => { if (isMounted) connect(); }, 5000);
        };
      } catch (e) {
        console.warn('[Web SSE] Connection failed:', e);
      }
    };

    connect();
    return () => {
      isMounted = false;
      if (retryTimeout) clearTimeout(retryTimeout);
      if (es) es.close();
    };
  }, [isElectron, isLoggedIn, loadPatients]);

  // Handle sync completion events from background sync
  useEffect(() => {
    const handleSyncUpdate = async (event) => {
      console.log('[Dashboard] UI Refresh triggered by background sync:', event.detail);
      // Re-load from SQLite to get the latest merged data
      const refreshed = await getAllPatientsFromSQLite();
      if (refreshed && refreshed.length > 0) {
        const unique = removeDuplicates(refreshed);
        // Apply same role-based filtering as loadPatients to keep counts consistent
        const filtered = userRole === 'doctor'
          ? unique.filter(p => p.status !== 'pending' || p._id?.startsWith('local_'))
          : unique;
        setPatients(filtered);
        setTotalCount(filtered.length);
        setTodayCount(calculateTodayCount(filtered));
      }
    };
    window.addEventListener('patient-list-updated', handleSyncUpdate);
    return () => window.removeEventListener('patient-list-updated', handleSyncUpdate);
  }, [getAllPatientsFromSQLite, calculateTodayCount, userRole]);

// ==================== WINDOW FOCUS DETECTION (ELECTRON) ====================
useEffect(() => {
  if (!isElectron) return;

  const handleWindowFocus = () => {
    console.log('[Dashboard] Window focused, checking for updates...');
    // Force refresh when window comes to focus
    loadPatients(true);
  };

  // Listen for Electron's window-focus event
  if (window.electronAPI?.onWindowFocus) {
    const removeListener = window.electronAPI.onWindowFocus(handleWindowFocus);
    return removeListener;
  }
}, [isElectron, loadPatients]);



// ==================== SERVER UPDATE LISTENER (ELECTRON) ====================
useEffect(() => {
  if (!isElectron || !window.electronAPI?.onServerUpdate) return;

  const handleServerUpdate = (data) => {
    console.log('[Dashboard] Real-time server update received:', data);
    
    if (data.type === 'patient_updated') {
      // Only reload for updates to existing patients, NOT for new portal registrations
      setTimeout(() => {
        loadPatients(true);
      }, 500);
    }
    // patient_created = new portal registration -> handled by ReservationsView (Secretary only)
  };

  const removeListener = window.electronAPI.onServerUpdate(handleServerUpdate);
  return removeListener;
}, [isElectron, loadPatients]);


  const validateAge = () => {
    const value = Number(ageValue);
    if (isNaN(value) || value <= 0) {
      setMessageType('error');
      setMessage('Age must be greater than zero');
      return false;
    }
    return true;
  };

 const addPatient = async (e) => {
  e.preventDefault();
  e.stopPropagation();
  if (submitting) return;
  setSubmitting(true);
  const currentScroll = window.scrollY;
  setMessage('');
  setMessageType('success');

  if (!name.trim()) {
    setMessageType('error');
    setMessage('Please enter patient name');
    setSubmitting(false);
    return;
  }
  if (!validateAge()) {
    setSubmitting(false);
    return;
  }
  if (!gender) {
    setMessageType('error');
    setMessage('Please select gender');
    setSubmitting(false);
    return;
  }

  const now = new Date().toISOString();
  let newPatient;

  try {
    if (isOnline) {
      try {
        const patientData = {
          name: name.trim(),
          age: `${ageValue} ${ageUnit}`,
          ageValue: Number(ageValue),
          ageUnit: ageUnit,
          gender: gender.toLowerCase(),
          comorbidities: comorbidities.split(',').map(c => c.trim()).filter(c => c),
          doctorId: localStorage.getItem('doctorId') || localStorage.getItem('userId'),
          status: 'active',
          createdAt: now,
          updatedAt: now
        };
        const response = await axios.post(`${API_URL}/patients`, patientData, { timeout: 8000 });
        newPatient = response.data;
        setMessageType('success');
        setMessage('✅ Patient added successfully!');
        if (isElectron) {
          await savePatientToSQLite({
            ...newPatient,
            _lastModified: Date.now(),
            _syncPending: false,
            pendingSync: false,
            pending_sync: 0,
            synced: true
          });
        }
        try {
          const allPatients = JSON.parse(localStorage.getItem('all_patients') || '{}');
          allPatients[newPatient._id || newPatient.id] = {
            ...newPatient,
            _lastModified: Date.now(),
            _syncPending: false
          };
          localStorage.setItem('all_patients', JSON.stringify(allPatients));
        } catch (e) {
          console.warn('Could not save to localStorage:', e);
        }
      } catch (err) {
        if (isElectron) {
          console.log('API save failed, saving locally');
          const localId = `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          newPatient = {
            name: name.trim(),
            age: `${ageValue} ${ageUnit}`,
            ageValue: Number(ageValue),
            ageUnit: ageUnit,
            gender: gender.toLowerCase(),
            comorbidities: comorbidities.split(',').map(c => c.trim()).filter(c => c),
            createdAt: now,
            updatedAt: now,
            _id: localId,
            id: localId,
            _syncPending: true,
            pendingSync: true,
            pending_sync: 1,
            synced: false,
            status: 'active',                           // ✅ doctor-created
            doctorId: localStorage.getItem('doctorId')  // ✅ assign current doctor
          };
          await savePatientToSQLite(newPatient);
          setMessageType('warning');
          setMessage('💾 Patient saved locally (will sync when online)');

          try {
            if (window.electronAPI?.queueAdd) {
              await window.electronAPI.queueAdd({
                patientId: localId,
                operationType: 'create',
                data: {
                  name: newPatient.name,
                  age: newPatient.age,
                  ageValue: newPatient.ageValue,
                  ageUnit: newPatient.ageUnit,
                  gender: newPatient.gender,
                  comorbidities: newPatient.comorbidities,
                  status: 'active',
                  doctorId: newPatient.doctorId,
                  createdAt: newPatient.createdAt
                }
              });
              console.log(`[Dashboard] Queued CREATE operation for ${localId}`);
            }
          } catch (queueErr) {
            console.error('Failed to queue create operation:', queueErr);
          }
        } else {
          setMessageType('error');
          setMessage('❌ Failed to save patient. Please check your connection.');
          setSubmitting(false);
          return;
        }
      }
    } else {
      // OFFLINE MODE
      if (!isElectron) {
        const localId = `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        newPatient = {
          name: name.trim(),
          age: `${ageValue} ${ageUnit}`,
          ageValue: Number(ageValue),
          ageUnit: ageUnit,
          gender: gender.toLowerCase(),
          comorbidities: comorbidities.split(',').map(c => c.trim()).filter(c => c),
          createdAt: now,
          updatedAt: now,
          _id: localId,
          id: localId,
          _syncPending: true,
          pendingSync: true,
          pending_sync: 1,
          synced: false,
          status: 'pending'
        };
        try {
          const allPatients = JSON.parse(localStorage.getItem('all_patients') || '{}');
          allPatients[localId] = newPatient;
          localStorage.setItem('all_patients', JSON.stringify(allPatients));
          setMessageType('info');
          setMessage('💾 Patient saved locally (will sync when online)');
        } catch (e) {
          setMessageType('error');
          setMessage('❌ Failed to save locally');
          setSubmitting(false);
          return;
        }
      } else {
        // Electron offline
        const localId = `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        newPatient = {
          name: name.trim(),
          age: `${ageValue} ${ageUnit}`,
          ageValue: Number(ageValue),
          ageUnit: ageUnit,
          gender: gender.toLowerCase(),
          comorbidities: comorbidities.split(',').map(c => c.trim()).filter(c => c),
          createdAt: now,
          updatedAt: now,
          _id: localId,
          id: localId,
          _syncPending: true,
          pendingSync: true,
          pending_sync: 1,
          synced: false,
          status: 'active',                           // ✅ doctor-created even offline
          doctorId: localStorage.getItem('doctorId')  // ✅ assign doctor
        };
        await savePatientToSQLite(newPatient);
        setMessageType('info');
        setMessage('💾 Patient saved locally (will sync when online)');
      }
    }

    if (newPatient) {
      if (newPatient.status !== 'pending') {
        setPatients(prev => {
          const updated = [newPatient, ...prev];
          return updated.sort((a, b) => {
            const dateA = new Date(a.createdAt || a._lastModified || 0);
            const dateB = new Date(b.createdAt || b._lastModified || 0);
            return dateB - dateA;
          });
        });
        setTodayCount(prev => prev + 1);
      } else {
        setMessage('✅ Patient registered! Sent to secretary for confirmation.');
        setMessageType('info');
      }
      
      setTotalCount(prev => prev + 1);
      await unifiedApi.notifyServerChange(newPatient._id, 'patient_created');
      setTimeout(() => loadPatients(true), 1000);
    }

    setName('');
    setAgeValue('');
    setAgeUnit('years');
    setGender('');
    setComorbidities('');

    setTimeout(() => {
      window.scrollTo({ top: currentScroll, behavior: 'auto' });
    }, 10);
    setTimeout(() => setMessage(''), 4000);
  } finally {
    setSubmitting(false);
  }
};

  const formatDateTime = (dateString) => {
    if (!dateString) return 'N/A';
    try {
      return new Date(dateString).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      });
    } catch {
      return 'Invalid date';
    }
  };

  if (loading && !loadAttempted.current) {
    return <LoadingSpinner theme={theme} />;
  }

  return (
    <div style={{ 
      minHeight: '100vh', 
      background: theme.colors.pageBg,
      transition: 'background 0.3s ease',
      position: 'relative'
    }}>
      {theme.special?.isGalaxy && <GalaxyBackground />}
      
      <header style={{ 
        background: theme.colors.headerBg, 
        color: theme.colors.textInverse, 
        padding: '30px 20px', 
        textAlign: 'center',
        boxShadow: theme.shadows.elevated,
        transition: 'all 0.3s ease',
        position: 'relative',
        zIndex: 1,
        borderBottom: theme.special?.isGalaxy ? '1px solid rgba(139, 92, 246, 0.3)' : 'none'
      }}>
        <div style={{ position: 'absolute', top: '10px', left: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            {isLoggedIn && doctorName && (
                <div style={{ 
                    background: 'rgba(255,255,255,0.1)', 
                    padding: '5px 12px', 
                    borderRadius: theme.borderRadius.lg,
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    color: theme.colors.textInverse,
                    backdropFilter: 'blur(5px)',
                    border: '1px solid rgba(255,255,255,0.2)'
                }}>
                    User: {doctorName} ({userRole})
                </div>
            )}
        </div>
        <h1 
          onClick={() => {
            if (!isLoggedIn || !userRole) {
               // Do nothing or go to choose-role if not logged in
               navigate('/choose-role');
            } else {
               if (userRole === 'admin') navigate('/admin');
               else if (userRole === 'secretary') navigate('/secretary');
               else if (userRole === 'patient') navigate('/patient-portal');
               else navigate('/');
            }
          }}
          style={{ 
          margin: 0, 
          fontSize: '2.5rem', 
          fontWeight: 700,
          cursor: 'pointer',
          textShadow: theme.special?.isGalaxy ? '0 0 20px rgba(139, 92, 246, 0.8)' : '0 2px 4px rgba(0,0,0,0.2)'
        }}>
          🏥 Medical Platform
        </h1>
        <p style={{ 
          margin: '10px 0 0', 
          fontSize: '1.2rem', 
          opacity: 0.9,
          textShadow: theme.special?.isGalaxy ? '0 0 10px rgba(6, 182, 212, 0.6)' : 'none'
        }}>
          Doctor Dashboard • Patient Management System
        </p>
        
        {isLoggedIn && (
          <div style={{ 
            marginTop: '15px', 
            display: 'flex', 
            justifyContent: 'center', 
            gap: '20px', 
            alignItems: 'center', 
            flexWrap: 'wrap' 
          }}>
            <span style={{ 
              background: theme.special?.isGalaxy ? 'rgba(139, 92, 246, 0.2)' : 'rgba(255,255,255,0.15)', 
              padding: '8px 16px', 
              borderRadius: theme.borderRadius.xl,
              fontSize: '0.95rem',
              backdropFilter: 'blur(10px)',
              border: theme.special?.isGalaxy ? '1px solid rgba(139, 92, 246, 0.3)' : 'none',
              boxShadow: theme.special?.isGalaxy ? '0 0 15px rgba(139, 92, 246, 0.3)' : 'none'
            }}>
              📊 Today: <strong>{todayCount}</strong>
            </span>

            <span style={{ 
              background: theme.special?.isGalaxy ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255,255,255,0.15)', 
              padding: '8px 16px', 
              borderRadius: theme.borderRadius.xl,
              fontSize: '0.95rem',
              backdropFilter: 'blur(10px)',
              border: theme.special?.isGalaxy ? '1px solid rgba(6, 182, 212, 0.3)' : 'none',
              boxShadow: theme.special?.isGalaxy ? '0 0 15px rgba(6, 182, 212, 0.3)' : 'none'
            }}>
              👥 Total: <strong>{totalCount || patients.length}</strong>
            </span>
            
          <div style={{ display: 'flex', gap: '15px', alignItems: 'center' }}>
            {isLoggedIn && isElectron && (
              <>
                <span style={{ 
                  background: theme.special?.isGalaxy ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255,255,255,0.15)', 
                  padding: '8px 16px', 
                  borderRadius: theme.borderRadius.xl,
                  fontSize: '0.9rem',
                  color: isOnline ? (theme.special?.isGalaxy ? '#22d3ee' : '#86efac') : '#fca5a5',
                  backdropFilter: 'blur(10px)',
                  border: theme.special?.isGalaxy ? '1px solid rgba(6, 182, 212, 0.3)' : 'none',
                  boxShadow: theme.special?.isGalaxy ? '0 0 15px rgba(6, 182, 212, 0.3)' : 'none'
                }}>
                  {isOnline ? '● Online' : '○ Offline'}
                  {isSyncing && ' 🔄'}
                </span>
                
                <span style={{ 
                  background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.15)', 
                  padding: '8px 16px', 
                  borderRadius: theme.borderRadius.xl,
                  fontSize: '0.85rem',
                  color: theme.colors.textInverse,
                  backdropFilter: 'blur(10px)',
                  border: theme.special?.isGalaxy ? '1px solid rgba(255,255,255,0.2)' : 'none'
                }} title="Local / Server / Pending">
                  L:{syncStats.local} S:{syncStats.server} P:{syncStats.pending}
                </span>
              </>
            )}
            
            <ThemeSelector theme={theme} changeTheme={changeTheme} />
            
            {isLoggedIn && (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={forceRefresh}
                  style={{ 
                    color: theme.colors.textInverse, 
                    background: theme.special?.isGalaxy ? 'rgba(139, 92, 246, 0.2)' : 'rgba(255,255,255,0.15)',
                    border: theme.special?.isGalaxy ? '1px solid rgba(139, 92, 246, 0.3)' : 'none',
                    padding: '8px 16px',
                    borderRadius: theme.borderRadius.xl,
                    cursor: 'pointer',
                    fontSize: '0.9rem',
                    backdropFilter: 'blur(10px)',
                    boxShadow: theme.special?.isGalaxy ? '0 0 15px rgba(139, 92, 246, 0.2)' : 'none'
                  }}
                  title="Refresh patient list"
                >
                  🔄 Refresh
                </button>

                {/* Repair button removed per user request */}
              </div>
            )}
          </div>
            
            {isLoggedIn && (
              <>
                {(userRole === 'doctor' || userRole === 'admin') && (
                  <>
                    <Link to="/" style={{ 
                      color: theme.colors.textInverse, 
                      textDecoration: 'none',
                      background: theme.special?.isGalaxy ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255,255,255,0.15)',
                      padding: '8px 16px',
                      borderRadius: theme.borderRadius.xl,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      backdropFilter: 'blur(10px)',
                      border: theme.special?.isGalaxy ? '1px solid rgba(6, 182, 212, 0.3)' : 'none',
                      boxShadow: theme.special?.isGalaxy ? '0 0 15px rgba(6, 182, 212, 0.2)' : 'none'
                    }}>
                      🏠 Home
                    </Link>

                    <Link to="/search" style={{ 
                      color: theme.colors.textInverse, 
                      textDecoration: 'none',
                      background: theme.special?.isGalaxy ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255,255,255,0.15)',
                      padding: '8px 16px',
                      borderRadius: theme.borderRadius.xl,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      backdropFilter: 'blur(10px)',
                      border: theme.special?.isGalaxy ? '1px solid rgba(6, 182, 212, 0.3)' : 'none',
                      boxShadow: theme.special?.isGalaxy ? '0 0 15px rgba(6, 182, 212, 0.2)' : 'none'
                    }}>
                      🔍 Search
                    </Link>

                    <Link to="/ai-analysis" style={{ 
                      color: theme.colors.textInverse, 
                      textDecoration: 'none',
                      background: theme.special?.isGalaxy ? 'rgba(251, 191, 36, 0.2)' : 'rgba(255,255,255,0.15)',
                      padding: '8px 16px',
                      borderRadius: theme.borderRadius.xl,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      backdropFilter: 'blur(10px)',
                      border: theme.special?.isGalaxy ? '1px solid rgba(251, 191, 36, 0.3)' : 'none',
                      boxShadow: theme.special?.isGalaxy ? '0 0 15px rgba(251, 191, 36, 0.2)' : 'none'
                    }}>
                      🤖 AI Analysis
                    </Link>


                  </>
                )}

                {(userRole === 'doctor' || userRole === 'secretary' || userRole === 'admin') && (
                  <Link to="/reservations" style={{ 
                    color: theme.colors.textInverse, 
                    textDecoration: 'none',
                    background: theme.special?.isGalaxy ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255,255,255,0.15)',
                    padding: '8px 16px',
                    borderRadius: theme.borderRadius.xl,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    backdropFilter: 'blur(10px)',
                    border: theme.special?.isGalaxy ? '1px solid rgba(6, 182, 212, 0.3)' : 'none',
                    boxShadow: theme.special?.isGalaxy ? '0 0 15px rgba(6, 182, 212, 0.2)' : 'none'
                  }}>
                    📅 Reservations
                  </Link>
                )}

                {userRole === 'admin' && (
                  <Link to="/admin" style={{ 
                    color: theme.colors.textInverse, 
                    textDecoration: 'none',
                    background: theme.special?.isGalaxy ? 'rgba(139, 92, 246, 0.2)' : 'rgba(255,255,255,0.15)',
                    padding: '8px 16px',
                    borderRadius: theme.borderRadius.xl,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    backdropFilter: 'blur(10px)',
                    border: theme.special?.isGalaxy ? '1px solid rgba(139, 92, 246, 0.3)' : 'none',
                    boxShadow: theme.special?.isGalaxy ? '0 0 15px rgba(139, 92, 246, 0.2)' : 'none'
                  }}>
                    🛡️ Admin Panel
                  </Link>
                )}
                
                <button 
                  onClick={handleLogout} 
                  style={{ 
                    padding: '8px 20px', 
                    backgroundColor: 'transparent', 
                    color: theme.colors.textInverse, 
                    border: `1px solid ${theme.colors.textInverse}`, 
                    borderRadius: theme.borderRadius.md,
                    cursor: 'pointer',
                    fontSize: '0.9rem',
                    boxShadow: theme.special?.isGalaxy ? '0 0 10px rgba(244, 63, 94, 0.3)' : 'none'
                  }}
                >
                  Logout
                </button>
              </>
            )}
          </div>
        )}
      </header>

      <main style={{ maxWidth: '1280px', margin: '0 auto', padding: '40px 20px', position: 'relative', zIndex: 1 }}>
        <Suspense fallback={<LoadingSpinner theme={theme} />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/search" element={<ProtectedRoute allowedRoles={['doctor', 'admin']}><SearchPatients /></ProtectedRoute>} />
            <Route path="/patient/:id" element={<ProtectedRoute allowedRoles={['doctor', 'admin']}><PatientDetail /></ProtectedRoute>} />
            <Route path="/ai-analysis" element={<ProtectedRoute allowedRoles={['doctor', 'admin']}><AIAnalysis /></ProtectedRoute>} />

            <Route path="/choose-role" element={<RoleSelection />} />
            <Route path="/reservations" element={<ProtectedRoute allowedRoles={['doctor', 'secretary', 'admin']}><ReservationsView /></ProtectedRoute>} />
            <Route path="/admin" element={<ProtectedRoute allowedRoles={['admin']}><AdminDashboard /></ProtectedRoute>} />
            <Route path="/secretary" element={<ProtectedRoute allowedRoles={['secretary', 'admin']}><SecretaryDashboard /></ProtectedRoute>} />
            <Route path="/patient-portal" element={<ProtectedRoute allowedRoles={['patient']}><PatientPortal /></ProtectedRoute>} />
            <Route path="/register-patient" element={<PatientRegistration />} />
            
            <Route path="/" element={
            !isLoggedIn ? <Navigate to="/choose-role" replace /> :
            userRole === 'admin' ? <Navigate to="/admin" replace /> :
            userRole === 'secretary' ? <Navigate to="/secretary" replace /> :
            userRole === 'patient' ? <Navigate to="/patient-portal" replace /> :
            (
              <>
                {message && (
                  <div style={{ 
                    padding: '16px 24px', 
                    marginBottom: '32px', 
                    borderRadius: theme.borderRadius.xxl, 
                    textAlign: 'center', 
                    fontWeight: '600',
                    backgroundColor: messageType === 'success' ? theme.colors.success + '20' : 
                                    messageType === 'info' ? theme.colors.info + '20' :
                                    messageType === 'warning' ? theme.colors.warning + '20' : theme.colors.danger + '20',
                    color: messageType === 'success' ? theme.colors.success : 
                          messageType === 'info' ? theme.colors.info :
                          messageType === 'warning' ? theme.colors.warning : theme.colors.danger,
                    border: `2px solid ${messageType === 'success' ? theme.colors.success : 
                                        messageType === 'info' ? theme.colors.info :
                                        messageType === 'warning' ? theme.colors.warning : theme.colors.danger}`,
                    transition: 'all 0.3s ease',
                    backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none',
                    background: theme.special?.isGalaxy ? 
                      (messageType === 'success' ? 'rgba(16, 185, 129, 0.2)' : 
                       messageType === 'info' ? 'rgba(6, 182, 212, 0.2)' :
                       messageType === 'warning' ? 'rgba(251, 191, 36, 0.2)' : 'rgba(244, 63, 94, 0.2)') : undefined
                  }}>
                    {message}
                  </div>
                )}

                <div style={{ 
                  background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
                  borderRadius: theme.borderRadius.xxl, 
                  padding: '40px', 
                  boxShadow: theme.shadows.card, 
                  marginBottom: '40px',
                  border: `1px solid ${theme.colors.border}`,
                  transition: 'all 0.3s ease',
                  backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none'
                }}>
                  <h2 style={{ 
                    textAlign: 'center', 
                    fontSize: '1.8rem', 
                    marginBottom: '30px', 
                    color: theme.colors.textPrimary,
                    transition: 'color 0.3s ease',
                    textShadow: theme.special?.isGalaxy ? '0 0 20px rgba(139, 92, 246, 0.5)' : 'none'
                  }}>
                    Register New Patient
                  </h2>
                  
                  <form onSubmit={addPatient}>
                    <div style={{ 
                      display: 'grid', 
                      gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', 
                      gap: '20px' 
                    }}>
                      <div>
                        <label style={{ 
                          display: 'block', 
                          marginBottom: '6px', 
                          color: theme.colors.textSecondary, 
                          fontWeight: 500 
                        }}>
                          Full Name *
                        </label>
                        <input 
                          placeholder="Enter patient name" 
                          value={name} 
                          onChange={(e) => setName(e.target.value)} 
                          required
                          style={{ 
                            width: '100%',
                            padding: '14px', 
                            borderRadius: theme.borderRadius.lg, 
                            border: `1px solid ${theme.colors.border}`,
                            fontSize: '1rem',
                            backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                            color: theme.colors.textPrimary,
                            transition: 'all 0.3s ease',
                            backdropFilter: theme.special?.isGalaxy ? 'blur(5px)' : 'none'
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ 
                          display: 'block', 
                          marginBottom: '6px', 
                          color: theme.colors.textSecondary, 
                          fontWeight: 500 
                        }}>
                          Age *
                        </label>
                        <div style={{ display: 'flex', gap: '10px' }}>
                          <input 
                            type="number"
                            min="1"
                            placeholder="Age" 
                            value={ageValue} 
                            onChange={(e) => setAgeValue(e.target.value)} 
                            required
                            style={{ 
                              flex: 1,
                              padding: '14px', 
                              borderRadius: theme.borderRadius.lg, 
                              border: `1px solid ${theme.colors.border}`,
                              fontSize: '1rem',
                              backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                              color: theme.colors.textPrimary,
                              transition: 'all 0.3s ease',
                              backdropFilter: theme.special?.isGalaxy ? 'blur(5px)' : 'none'
                            }}
                          />
                          <select 
                            value={ageUnit} 
                            onChange={(e) => setAgeUnit(e.target.value)}
                            style={{ 
                              padding: '14px', 
                              borderRadius: theme.borderRadius.lg, 
                              border: `1px solid ${theme.colors.border}`,
                              backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                              fontSize: '1rem',
                              color: theme.colors.textPrimary,
                              transition: 'all 0.3s ease',
                              backdropFilter: theme.special?.isGalaxy ? 'blur(5px)' : 'none'
                            }}
                          >
                            <option value="years">Years</option>
                            <option value="months">Months</option>
                            <option value="weeks">Weeks</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label style={{ 
                          display: 'block', 
                          marginBottom: '6px', 
                          color: theme.colors.textSecondary, 
                          fontWeight: 500 
                        }}>
                          Gender *
                        </label>
                        <select 
                          value={gender} 
                          onChange={(e) => setGender(e.target.value)} 
                          required
                          style={{ 
                            width: '100%',
                            padding: '14px', 
                            borderRadius: theme.borderRadius.lg, 
                            border: `1px solid ${theme.colors.border}`,
                            backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                            fontSize: '1rem',
                            color: theme.colors.textPrimary,
                            transition: 'all 0.3s ease',
                            backdropFilter: theme.special?.isGalaxy ? 'blur(5px)' : 'none'
                          }}
                        >
                          <option value="">Select Gender</option>
                          <option value="male">Male</option>
                          <option value="female">Female</option>
                          <option value="other">Other</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ 
                          display: 'block', 
                          marginBottom: '6px', 
                          color: theme.colors.textSecondary, 
                          fontWeight: 500 
                        }}>
                          Comorbidities (optional)
                        </label>
                        <input 
                          placeholder="e.g., Diabetes, Hypertension" 
                          value={comorbidities} 
                          onChange={(e) => setComorbidities(e.target.value)} 
                          style={{ 
                            width: '100%',
                            padding: '14px', 
                            borderRadius: theme.borderRadius.lg, 
                            border: `1px solid ${theme.colors.border}`,
                            fontSize: '1rem',
                            backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                            color: theme.colors.textPrimary,
                            transition: 'all 0.3s ease',
                            backdropFilter: theme.special?.isGalaxy ? 'blur(5px)' : 'none'
                          }}
                        />
                      </div>
                    </div>

                    <button 
                      type="submit"
                      disabled={submitting}
                      style={{ 
                        marginTop: '25px',
                        width: '100%',
                        padding: '16px', 
                        background: theme.colors.primary, 
                        color: theme.colors.textInverse, 
                        border: 'none', 
                        borderRadius: theme.borderRadius.lg, 
                        fontWeight: '600', 
                        fontSize: '1.1rem',
                        cursor: 'pointer',
                        boxShadow: theme.shadows.button,
                        transition: 'all 0.3s ease',
                        textShadow: theme.special?.isGalaxy ? '0 0 10px rgba(255,255,255,0.5)' : 'none'
                      }}
                      onMouseEnter={(e) => {
                        e.target.style.background = theme.colors.primaryHover;
                        e.target.style.transform = 'translateY(-2px)';
                        if (theme.special?.isGalaxy) {
                          e.target.style.boxShadow = `0 0 30px ${theme.colors.primary}`;
                        }
                      }}
                      onMouseLeave={(e) => {
                        e.target.style.background = theme.colors.primary;
                        e.target.style.transform = 'translateY(0)';
                        e.target.style.boxShadow = theme.shadows.button;
                      }}
                    >
                      {submitting ? '⏳ Adding...' : '➕ Add Patient'}
                    </button>
                  </form>
                </div>

                <div style={{ 
                  display: 'grid', 
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', 
                  gap: '20px', 
                  marginBottom: '40px' 
                }}>
                  <div style={{ 
                    background: theme.colors.gradientGreen, 
                    color: 'white', 
                    padding: '25px', 
                    borderRadius: theme.borderRadius.xl, 
                    textAlign: 'center',
                    boxShadow: theme.shadows.cardHover,
                    transition: 'transform 0.3s ease',
                    border: theme.special?.isGalaxy ? '1px solid rgba(251, 191, 36, 0.3)' : 'none'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-5px)'}
                  onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}
                  >
                    <h3 style={{ margin: 0, fontSize: '2rem', textShadow: theme.special?.isGalaxy ? '0 0 10px rgba(0,0,0,0.3)' : 'none' }}>{todayCount}</h3>
                    <p style={{ margin: '5px 0 0', opacity: 0.9 }}>Patients Today</p>
                  </div>
                  <div style={{ 
                    background: theme.colors.gradientPurple, 
                    color: 'white', 
                    padding: '25px', 
                    borderRadius: theme.borderRadius.xl, 
                    textAlign: 'center',
                    boxShadow: theme.shadows.cardHover,
                    transition: 'transform 0.3s ease',
                    border: theme.special?.isGalaxy ? '1px solid rgba(139, 92, 246, 0.3)' : 'none'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-5px)'}
                  onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}
                  >
                    <h3 style={{ margin: 0, fontSize: '2rem', textShadow: theme.special?.isGalaxy ? '0 0 10px rgba(0,0,0,0.3)' : 'none' }}>{totalCount || patients.length}</h3>
                    <p style={{ margin: '5px 0 0', opacity: 0.9 }}>Total Patients</p>
                  </div>
                </div>

                <h2 style={{ 
                  textAlign: 'center', 
                  fontSize: '1.8rem', 
                  marginBottom: '25px', 
                  color: theme.colors.textPrimary,
                  transition: 'color 0.3s ease',
                  textShadow: theme.special?.isGalaxy ? '0 0 20px rgba(139, 92, 246, 0.5)' : 'none'
                }}>
                  Your Patients
                </h2>

                {patients.length === 0 ? (
                  <div style={{ 
                    textAlign: 'center', 
                    padding: '60px 20px', 
                    color: theme.colors.textSecondary,
                    background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg,
                    borderRadius: theme.borderRadius.xl,
                    border: `1px dashed ${theme.colors.border}`,
                    transition: 'all 0.3s ease',
                    backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none'
                  }}>
                    <p style={{ fontSize: '1.2rem' }}>
                      {isElectron && !isOnline 
                        ? "No offline patients available. Please connect to internet to sync patient data."
                        : "No patients found. Add your first patient above."
                      }
                    </p>
                  </div>
                ) : (
                  <div style={{ 
                    display: 'grid', 
                    gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', 
                    gap: '25px' 
                  }}>
                    {patients.slice(0, 50).map((p) => (
                      <Link
                        key={p._id || p.id}
                        to={`/patient/${p._id || p.id}`}
                        style={{ textDecoration: 'none' }}
                        onClick={() => {
                          sessionStorage.setItem('scrollPosition', window.scrollY);
                        }}
                      >
                        <div style={{ 
                          background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
                          padding: '25px', 
                          borderRadius: theme.borderRadius.xl, 
                          border: `1px solid ${theme.colors.border}`,
                          transition: 'all 0.25s ease',
                          cursor: 'pointer',
                          boxShadow: theme.shadows.card,
                          position: 'relative',
                          backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.transform = 'translateY(-5px)';
                          e.currentTarget.style.boxShadow = theme.shadows.cardHover;
                          e.currentTarget.style.borderColor = theme.colors.primary;
                          if (theme.special?.isGalaxy) {
                            e.currentTarget.style.background = 'rgba(255,255,255,0.1)';
                          }
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform = 'translateY(0)';
                          e.currentTarget.style.boxShadow = theme.shadows.card;
                          e.currentTarget.style.borderColor = theme.colors.border;
                          if (theme.special?.isGalaxy) {
                            e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                          }
                        }}
                        >
                          {(p._id?.startsWith('local_') || p.id?.startsWith('local_')) && 
                           (p._syncPending || p.pendingSync || p.pending_sync === 1) && (
                            <div style={{
                              position: 'absolute',
                              top: '10px',
                              right: '10px',
                              background: theme.colors.badgePending,
                              color: 'white',
                              padding: '4px 8px',
                              borderRadius: theme.borderRadius.sm,
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              zIndex: 1,
                              boxShadow: theme.special?.isGalaxy ? '0 0 10px rgba(251, 191, 36, 0.5)' : 'none'
                            }}>
                              ⏳ Pending Sync
                            </div>
                          )}
                          
                          {isElectron && p._cachedFromServer && (
                            <div style={{
                              position: 'absolute',
                              top: '10px',
                              right: '10px',
                              background: theme.colors.badgeCached,
                              color: 'white',
                              padding: '4px 8px',
                              borderRadius: theme.borderRadius.sm,
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              zIndex: 1,
                              boxShadow: theme.special?.isGalaxy ? `0 0 10px ${theme.colors.badgeCached}` : 'none'
                            }}>
                              💾 Cached
                            </div>
                          )}
                          
                          {!isElectron && !isOnline && p._cachedFromServer && (
                            <div style={{
                              position: 'absolute',
                              top: '10px',
                              right: '10px',
                              background: theme.colors.badgeOffline,
                              color: 'white',
                              padding: '4px 8px',
                              borderRadius: theme.borderRadius.sm
                            }}>
                              📴 Offline Cache
                            </div>
                          )}
                          
                          <h3 style={{ 
                            margin: '0 0 12px 0', 
                            color: theme.colors.textPrimary,
                            fontSize: '1.4rem',
                            paddingRight: '70px',
                            transition: 'color 0.3s ease',
                            textShadow: theme.special?.isGalaxy ? '0 0 10px rgba(139, 92, 246, 0.3)' : 'none'
                          }}>
                            {p.name}
                          </h3>
                          
                          <p style={{ color: theme.colors.textSecondary, margin: '8px 0', fontSize: '1.05rem' }}>
                            <strong>Age:</strong> {p.age}
                          </p>
                          <p style={{ 
                            color: theme.colors.textSecondary, 
                            margin: '8px 0', 
                            textTransform: 'capitalize' 
                          }}>
                            <strong>Gender:</strong> {p.gender || 'Unknown'}
                          </p>

                          {p.comorbidities && p.comorbidities.length > 0 && (
                            <p style={{ 
                              color: theme.colors.danger, 
                              margin: '8px 0', 
                              fontSize: '0.95rem',
                              textShadow: theme.special?.isGalaxy ? '0 0 5px rgba(244, 63, 94, 0.5)' : 'none'
                            }}>
                              <strong>⚠️ Comorbidities:</strong> {Array.isArray(p.comorbidities) ? p.comorbidities.join(', ') : p.comorbidities}
                            </p>
                          )}
                          
                          <div style={{ 
                            marginTop: '15px',
                            paddingTop: '15px',
                            borderTop: `1px solid ${theme.colors.border}`,
                            fontSize: '0.9rem',
                            color: theme.colors.textMuted,
                            transition: 'border-color 0.3s ease'
                          }}>
                            Added: {formatDateTime(p.createdAt || p.created_at || p._lastModified || p.updated_at)}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </>
            )
          } />
        </Routes>
      </Suspense>
      </main>

      <ConnectionStatus />
    </div>
  );
}

function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

export default App;
