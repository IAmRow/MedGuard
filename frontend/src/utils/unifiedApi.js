import axios from 'axios';

export const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

const isDesktop = () => {
  return typeof window !== 'undefined' && window.electronAPI !== undefined;
};

let onlineStatus = true;
let syncCallbacks = [];
let syncStatusCallbacks = [];
let patientUpdateCallbacks = [];

// ==================== CALLBACK REGISTRATION ====================
export const onSyncComplete = (callback) => {
  syncCallbacks.push(callback);
  return () => {
    syncCallbacks = syncCallbacks.filter(cb => cb !== callback);
  };
};

export const onSyncStatusChange = (callback) => {
  syncStatusCallbacks.push(callback);
  return () => {
    syncStatusCallbacks = syncStatusCallbacks.filter(cb => cb !== callback);
  };
};

export const onPatientRealTimeUpdate = (callback) => {
  patientUpdateCallbacks.push(callback);
  return () => {
    patientUpdateCallbacks = patientUpdateCallbacks.filter(cb => cb !== callback);
  };
};

const notifySyncComplete = (patients) => {
  syncCallbacks.forEach(callback => {
    try { callback(patients); } catch (e) { console.error('Error in sync callback:', e); }
  });
};

const notifySyncStatus = (status) => {
  syncStatusCallbacks.forEach(callback => {
    try { callback(status); } catch (e) { console.error('Error in sync status callback:', e); }
  });
};

const notifyPatientUpdate = (data) => {
  patientUpdateCallbacks.forEach(callback => {
    try { callback(data); } catch (e) { console.error('Error in patient update callback:', e); }
  });
};

// ==================== STORAGE HELPERS ====================
const localStore = {
  async get(key) {
    try {
      if (isDesktop() && window.electronAPI?.storeGet) {
        return await window.electronAPI.storeGet(key);
      }
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : null;
    } catch (error) {
      console.error(`[Storage GET Error] ${key}:`, error);
      return null;
    }
  },
  async set(key, value) {
    try {
      if (isDesktop() && window.electronAPI?.storeSet) {
        return await window.electronAPI.storeSet(key, value);
      }
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error(`[Storage SET Error] ${key}:`, error);
      return false;
    }
  },
  async remove(key) {
    try {
      if (isDesktop() && window.electronAPI?.storeDelete) {
        return await window.electronAPI.storeDelete(key);
      }
      localStorage.removeItem(key);
      return true;
    } catch (error) {
      console.error(`[Storage DELETE Error] ${key}:`, error);
      return false;
    }
  }
};

// ==================== ONLINE STATUS ====================
export const isOnline = async () => {
  if (isDesktop()) {
    try {
      const cached = await window.electronAPI.isOnline();
      return cached;
    } catch {
      try {
        const result = await window.electronAPI.checkOnline();
        onlineStatus = result;
        return result;
      } catch { return false; }
    }
  } else {
    try {
      await axios.get(`${API_URL}/health`, { timeout: 3000 });
      onlineStatus = true;
      return true;
    } catch { 
      onlineStatus = false;
      return false; 
    }
  }
};

export const getOnlineStatus = () => onlineStatus;

// ==================== REAL-TIME SYNC LISTENERS (NEW - CRITICAL) ====================
export const initRealTimeSync = () => {
  if (!isDesktop() || !window.electronAPI) return;

  // Listen for patient updates from server (via SSE in main process)
  if (window.electronAPI.onPatientUpdated) {
    const removePatientUpdated = window.electronAPI.onPatientUpdated((data) => {
      console.log('[UnifiedAPI] Real-time patient update:', data.patientId);
      notifyPatientUpdate(data);
      // Optionally refresh patient list
      notifySyncComplete(null); // null indicates partial update
    });
  }

  // Listen for sync status changes
  if (window.electronAPI.onSyncStatus) {
    const removeSyncStatus = window.electronAPI.onSyncStatus((status) => {
      console.log('[UnifiedAPI] Sync status:', status.message);
      notifySyncStatus(status);
    });
  }

  // Listen for sync completion
  if (window.electronAPI.onSyncCompleted) {
    const removeSyncCompleted = window.electronAPI.onSyncCompleted((stats) => {
      console.log('[UnifiedAPI] Sync completed:', stats);
      notifySyncStatus({ status: 'completed', ...stats });
      notifySyncComplete(null);
    });
  }

  // Listen for sync errors
  if (window.electronAPI.onSyncError) {
    const removeSyncError = window.electronAPI.onSyncError((err) => {
      console.error('[UnifiedAPI] Sync error:', err);
      notifySyncStatus({ status: 'error', error: err.message });
    });
  }

  // Listen for manual sync triggers
  if (window.electronAPI.onSyncTrigger) {
    const removeSyncTrigger = window.electronAPI.onSyncTrigger(() => {
      console.log('[UnifiedAPI] Sync triggered from main process');
      // Refresh data
      notifySyncComplete(null);
    });
  }

  console.log('[UnifiedAPI] Real-time sync listeners initialized');
};

// ==================== AUTHENTICATION ====================
export const login = async (doctorId, password) => {
  const timestamp = new Date().toISOString();
  if (isDesktop()) {
    const online = await isOnline();
    console.log(`[Login] Online: ${online}, Doctor: ${doctorId}`);
    if (online) {
      try {
        const response = await axios.post(`${API_URL}/auth/login`, { username: doctorId, password, role: 'doctor' }, { timeout: 10000 });
        const userData = response.data.user || response.data;
        await localStore.set('doctor', { ...userData, lastLogin: timestamp, synced: true, isOnlineLogin: true });
        const credentials = (await localStore.get('credentials')) || {};
        credentials[doctorId] = { password, lastLogin: timestamp, userData, role: userData.role };
        await localStore.set('credentials', credentials);
        localStorage.setItem('userId', userData.id);
        localStorage.setItem('doctorId', userData.role === 'doctor' ? userData.id : (userData.doctorId || ''));
        localStorage.setItem('userRole', userData.role);
        localStorage.setItem('doctorUsername', userData.name || doctorId);
        console.log('[Login] ✅ Online login successful');
        
        // Initialize real-time sync after login
        initRealTimeSync();
        
        return userData;
      } catch (err) {
        console.log('[Login] Server failed, trying offline:', err.message);
      }
    }
    console.log('[Login] Attempting offline login...');
    const credentials = await localStore.get('credentials');
    if (!credentials || Object.keys(credentials).length === 0) {
      if (doctorId === 'admin' && password === '123') {
        const defaultDoctor = { id: 'admin', doctorId: 'admin', name: 'Administrator', role: 'admin', createdAt: timestamp, lastLogin: timestamp };
        await localStore.set('doctor', defaultDoctor);
        await localStore.set('credentials', { admin: { password: '123', createdAt: timestamp, doctorData: defaultDoctor } });
        localStorage.setItem('doctorId', 'admin');
        localStorage.setItem('doctorUsername', 'Administrator');
        console.log('[Login] ✅ Default admin created (offline)');
        
        // Initialize real-time sync
        initRealTimeSync();
        
        return defaultDoctor;
      }
      throw new Error('No offline credentials. Please login online first or use admin/123.');
    }
    const storedCred = credentials[doctorId];
    if (storedCred && storedCred.password === password) {
      const doctorData = {
        ...(storedCred.doctorData || {}),
        id: doctorId,
        doctorId: doctorId,
        name: storedCred.doctorData?.name || (doctorId === 'admin' ? 'Administrator' : `Dr. ${doctorId}`),
        role: storedCred.doctorData?.role || (doctorId === 'admin' ? 'admin' : 'doctor'),
        lastLogin: timestamp,
        offline: true
      };
      await localStore.set('doctor', doctorData);
      localStorage.setItem('doctorId', doctorId);
      localStorage.setItem('doctorUsername', doctorData.name);
      console.log('[Login] ✅ Offline login successful');
      
      // Initialize real-time sync
      initRealTimeSync();
      
      return doctorData;
    }
    throw new Error('Invalid credentials');
  } else {
    const response = await axios.post(`${API_URL}/auth/login`, { username: doctorId, password, role: 'doctor' });
    const userData = response.data.user || response.data;
    localStorage.setItem('userId', userData.id);
    localStorage.setItem('doctorId', userData.role === 'doctor' ? userData.id : (userData.doctorId || ''));
    localStorage.setItem('userRole', userData.role);
    localStorage.setItem('doctorUsername', userData.name || doctorId);
    return userData;
  }
};

export const logout = async () => {
  await localStore.set('doctor', null);
  localStorage.removeItem('doctorId');
  localStorage.removeItem('doctorUsername');
};

export const getCurrentDoctor = async () => {
  if (isDesktop()) {
    const doctor = await localStore.get('doctor');
    if (doctor) return doctor;
  }
  const doctorId = localStorage.getItem('doctorId');
  if (!doctorId) return null;
  return { id: doctorId, doctorId, name: localStorage.getItem('doctorUsername') || doctorId };
};

// ==================== PATIENT OPERATIONS ====================
export const getPatients = async (searchQuery = '') => {
  if (isDesktop()) {
    if (window.electronAPI?.patientsGetAll) {
      const patients = await window.electronAPI.patientsGetAll();
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        return patients.filter(p => p.name?.toLowerCase().includes(query) || p._id?.toLowerCase().includes(query));
      }
      return patients;
    } else {
      let patients = (await localStore.get('patients')) || [];
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        patients = patients.filter(p => p.name?.toLowerCase().includes(query) || p._id?.toLowerCase().includes(query));
      }
      return patients;
    }
  } else {
    const doctorId = localStorage.getItem('doctorId');
    const role = localStorage.getItem('userRole');
    let url = searchQuery ? `${API_URL}/patients/search?q=${encodeURIComponent(searchQuery)}` : `${API_URL}/patients`;
    if (doctorId && role !== 'admin') {
      url += (url.includes('?') ? '&' : '?') + `doctorId=${doctorId}`;
    }
    const response = await axios.get(url, { timeout: 60000 });
    return response.data.patients || response.data || [];
  }
};

export const getPatient = async (id) => {
  if (isDesktop()) {
    if (window.electronAPI?.patientGet) {
      const patient = await window.electronAPI.patientGet(id);
      if (patient) {
        if (patient.aiResults) {
          console.log('📦 SQLite: Loaded patient with AI results:', {
            id: patient._id,
            hasEnsemble: !!patient.aiResults.resultEnsembleImage,
            ensembleDetections: patient.aiResults.detectionsEnsemble?.length || 0
          });
        }
        return patient;
      }
      
      // Fallback to API if not found in SQLite but online
      const online = await window.electronAPI.isOnline();
      if (online) {
        try {
          console.log(`🔍 [UnifiedAPI] Patient ${id} not in SQLite, falling back to API...`);
          const response = await axios.get(`${API_URL}/patients/${id}`, { timeout: 5000 });
          if (response.data) {
            // Optional: Save to local DB so it's cached for next time
            await window.electronAPI.patientSave({
              ...response.data,
              _lastModified: Date.now(),
              synced: true,
              pending_sync: 0
            });
            return response.data;
          }
        } catch (apiErr) {
          console.warn(`[UnifiedAPI] API fallback failed for ${id}:`, apiErr.message);
        }
      }
      return null;
    } else {
      const patients = (await localStore.get('patients')) || [];
      const patient = patients.find(p => p._id === id);
      
      if (patient) {
        if (patient.aiResults) {
          console.log('📦 electron-store: Loaded patient with AI results:', {
            id: patient._id,
            hasEnsemble: !!patient.aiResults.resultEnsembleImage,
            ensembleDetections: patient.aiResults.detectionsEnsemble?.length || 0
          });
        }
        return patient;
      }

      // Fallback to API for web/electron-store
      const online = navigator.onLine;
      if (online) {
        try {
          const response = await axios.get(`${API_URL}/patients/${id}`, { timeout: 5000 });
          return response.data;
        } catch (e) {}
      }
      return null;
    }
  } else {
    const response = await axios.get(`${API_URL}/patients/${id}`);
    console.log('🌐 API: Loaded patient with AI results:', {
      id,
      hasEnsemble: !!response.data?.aiResults?.resultEnsembleImage,
      ensembleDetections: response.data?.aiResults?.detectionsEnsemble?.length || 0
    });
    return response.data;
  }
};

// ==================== CREATE PATIENT ====================
export const createPatient = async (patientData) => {
  const timestamp = new Date().toISOString();
  const modTime = Date.now();
  
  if (isDesktop()) {
    const localId = `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newPatient = {
      ...patientData,
      _id: localId,
      id: localId,
      createdAt: timestamp,
      updatedAt: timestamp,
      _lastModified: modTime,
      visitHistory: patientData.visitHistory || [{
        date: timestamp, complaints: '', dx: '', investigations: '', labs: '', radiology: '', treatment: '', followUpNotes: 'Initial visit'
      }],
      visitCount: 1,
      ctScans: [],
      _syncPending: true,
      _synced: false,
      pending_sync: 1,
      synced: 0,
      server_id: null,
      source: 'desktop',
      doctorId: localStorage.getItem('doctorId')
    };
    
    if (window.electronAPI?.patientSave) {
      const result = await window.electronAPI.patientSave(newPatient);
      console.log('[Patient] 💾 Saved locally:', result.id, 'Pending sync:', result.pendingSync);
    } else {
      const patients = (await localStore.get('patients')) || [];
      patients.unshift(newPatient);
      await localStore.set('patients', patients);
    }
    
    const online = await isOnline();
    if (online && window.electronAPI?.syncTrigger) {
      console.log('[Patient] 🔄 Triggering sync to server...');
      await window.electronAPI.syncTrigger();
    }
    
    return newPatient;
  } else {
    const response = await axios.post(`${API_URL}/patients`, patientData);
    return response.data;
  }
};

// ==================== UPDATE PATIENT ====================
export const updatePatient = async (id, updates) => {
  const timestamp = new Date().toISOString();
  const modTime = Date.now();
  
  if (isDesktop()) {
    let currentPatient = null;
    if (window.electronAPI?.patientGet) {
      currentPatient = await window.electronAPI.patientGet(id);
    } else {
      const patients = (await localStore.get('patients')) || [];
      currentPatient = patients.find(p => p._id === id);
    }
    if (!currentPatient) throw new Error('Patient not found');

    if (updates.aiResults) {
      console.log('💾 Desktop: Saving AI results:', {
        hasEnsemble: !!updates.aiResults.resultEnsembleImage,
        ensembleDetections: updates.aiResults.detectionsEnsemble?.length || 0
      });
    }

    const updatedPatient = {
      ...currentPatient,
      ...updates,
      updatedAt: timestamp,
      _lastModified: modTime,
      _syncPending: true,
      pending_sync: 1,
      synced: 0
    };

    if (window.electronAPI?.patientSave) {
      await window.electronAPI.patientSave(updatedPatient);
    } else {
      const patients = (await localStore.get('patients')) || [];
      const index = patients.findIndex(p => p._id === id);
      if (index >= 0) patients[index] = updatedPatient;
      else patients.unshift(updatedPatient);
      await localStore.set('patients', patients);
    }

    if (window.electronAPI?.patientSave) {
      await window.electronAPI.patientSave(updatedPatient);
      // Removed direct axios.put here because electronAPI.patientSave
      // will trigger background sync, avoiding a race condition.
    } else {
      const patients = (await localStore.get('patients')) || [];
      const index = patients.findIndex(p => p._id === id);
      if (index >= 0) patients[index] = updatedPatient;
      else patients.unshift(updatedPatient);
      await localStore.set('patients', patients);
    }

    return updatedPatient;
  } else {
    const cleaned = cleanPatientForServer(updates);
    const response = await axios.put(`${API_URL}/patients/${id}`, cleaned);
    return response.data;
  }
};

// ==================== DELETE PATIENT ====================
export const deletePatient = async (id) => {
  if (isDesktop()) {
    if (window.electronAPI?.patientDelete) {
      await window.electronAPI.patientDelete(id);
    } else {
      const patients = (await localStore.get('patients')) || [];
      const filtered = patients.filter(p => p._id !== id);
      await localStore.set('patients', filtered);
    }
    
    if (!id.startsWith('local_')) {
      if (window.electronAPI?.addDeletedPatient) {
        await window.electronAPI.addDeletedPatient(id, 'deleted patient');
      } else {
        const deletions = (await localStore.get('pendingDeletions')) || [];
        deletions.push({ id, deletedAt: new Date().toISOString() });
        await localStore.set('pendingDeletions', deletions);
      }
      
      const online = await isOnline();
      if (online && window.electronAPI?.syncTrigger) {
        await window.electronAPI.syncTrigger();
      }
    }
    
    return { success: true };
  } else {
    await axios.delete(`${API_URL}/patients/${id}`);
    return { success: true };
  }
};

// ==================== SYNC OPERATIONS ====================
export const triggerSync = async () => {
  if (!isDesktop() || !window.electronAPI?.syncTrigger) {
    return { success: false, error: 'Not in Electron or sync not available' };
  }
  return await window.electronAPI.syncTrigger();
};

export const getSyncStatus = async () => {
  if (!isDesktop() || !window.electronAPI?.syncGetStatus) {
    return { 
      online: await isOnline(), 
      isElectron: false,
      totalPatients: 0,
      pendingPatients: 0,
      pendingOperations: 0,
      pendingDeletions: 0,
      lastSync: 0,
      syncing: false
    };
  }
  return await window.electronAPI.syncGetStatus();
};

export async function syncWithServer(force = false) {
  if (!isDesktop()) return null;
  
  if (window.electronAPI?.syncTrigger) {
    console.log('[Sync] Using new brother sync system...');
    await window.electronAPI.syncTrigger();
    
    const patients = await getPatients();
    notifySyncComplete(patients);
    return patients;
  }
  
  console.log('[Sync] Falling back to legacy sync...');
  return legacySyncWithServer(force);
}

async function legacySyncWithServer(force = false) {
  console.log('[Sync] Legacy sync not implemented in this version');
  return null;
}

// ==================== FILE OPERATIONS ====================
export const uploadFile = async (patientId, file) => {

  // ── DICOM Folder Upload (always goes to server, no FileReader) ──
  if (Array.isArray(file)) {
    if (file.length === 0) throw new Error('No files selected');
    console.log(`[Upload] DICOM folder upload: ${file.length} files for patient ${patientId}`);
    const formData = new FormData();
    file.forEach(f => formData.append('dicom_folder', f));
    const response = await axios.post(
      `${API_URL}/patients/${patientId}/upload-folder`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 300000 } // 5 min timeout
    );
    return response.data;
  }

  if (isDesktop()) {

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const result = await window.electronAPI.saveLocalFile({
            patientId,
            filename: `${Date.now()}_${file.name}`,
            data: reader.result,
            type: 'scan'
          });
          if (result.success) {
            let patient = null;
            if (window.electronAPI?.patientGet) {
              patient = await window.electronAPI.patientGet(patientId);
              if (patient) {
                patient.lastScan = result.path;
                patient._syncPending = true;
                patient.pending_sync = 1;
                patient.updatedAt = new Date().toISOString();
                patient._lastModified = Date.now();
                await window.electronAPI.patientSave(patient);
              }
            } else {
              const patients = (await localStore.get('patients')) || [];
              const index = patients.findIndex(p => p._id === patientId);
              if (index >= 0) {
                patient = patients[index];
                if (!patient.ctScans) patient.ctScans = [];
                patient.ctScans.push({ path: result.path, date: new Date().toISOString(), filename: result.filename });
                patient.lastScan = result.path;
                patient._syncPending = true;
                patient.pending_sync = 1;
                patient.updatedAt = new Date().toISOString();
                patient._lastModified = Date.now();
                await localStore.set('patients', patients);
              }
            }
            
            if (window.electronAPI?.syncTrigger) {
              await window.electronAPI.syncTrigger();
            }

            const pushedToServer = await (async () => {
              try {
                const online = await isOnline();
                if (!online) return false;

                const formData = new FormData();
                formData.append('ct_scan', file);
                
                const uploadId = (patient?.server_id && !patient.server_id.startsWith('local_')) 
                  ? patient.server_id 
                  : patientId;
                
                if (uploadId.startsWith('local_')) return false;

                console.log(`[Upload] Pushing to server for patient: ${uploadId}`);
                const uploadResponse = await axios.post(`${API_URL}/patients/${uploadId}/upload`, formData);
                
                if (uploadResponse.data?.success) {
                    const serverFilename = uploadResponse.data.file;
                    console.log(`[Upload] Server accepted file: ${serverFilename}`);
                    
                    if (patient) {
                        patient.lastScan = serverFilename;
                        
                        if (window.electronAPI?.reAssociateFile) {
                            await window.electronAPI.reAssociateFile({
                                patientId: uploadId,
                                oldFilename: result.filename,
                                newFilename: serverFilename,
                                type: 'scan'
                            });
                            
                            if (window.electronAPI?.patientSave) {
                                await window.electronAPI.patientSave(patient);
                            }
                        }
                    }
                    
                    await notifyServerChange(uploadId, 'image_uploaded');
                    return true;
                }
                return false;
              } catch (err) {
                console.error('[Upload] Server push failed:', err.message);
                return false;
              }
            })();
            
            resolve({ success: true, offline: !pushedToServer, path: result.path, synced: pushedToServer });
          } else {
            reject(new Error(result.error || 'File save failed'));
          }
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  } else {
    const formData = new FormData();
    if (Array.isArray(file)) {
      file.forEach(f => formData.append("dicom_folder", f));
      const response = await axios.post(`${API_URL}/patients/${patientId}/upload-folder`, formData);
      return response.data;
    } else {
      formData.append("ct_scan", file);
      const response = await axios.post(`${API_URL}/patients/${patientId}/upload`, formData);
      return response.data;
    }
  }
};

// ==================== AI OPERATIONS ====================
export const runAIAnalysis = async (patientId) => {
  try {
    const response = await axios.post(`${API_URL}/ai/analyze/${patientId}`, {}, {
      timeout: 600000 // 10 minutes timeout for large DICOM folders
    });
    return response.data;
  } catch (error) {
    console.error('AI Analysis error:', error);
    throw error;
  }
};

/**
 * Get the URL for a specific DICOM frame image.
 * Used by DicomViewer to lazy-load frames.
 */
export const getDicomFrameUrl = (patientId, frameIndex) => {
  return `${API_URL}/ai/dicom-frame/${patientId}/${frameIndex}`;
};

export const getAIProgress = async (patientId) => {
  try {
    const response = await axios.get(`${API_URL}/ai/progress/${patientId}`, { timeout: 5000 });
    return response.data;
  } catch (error) {
    console.error('Failed to get AI progress:', error);
    return { current: 0, total: 0, status: 'idle' };
  }
};

export const forceSaveAIResults = async (patientId, aiResults) => {
  console.log('💾 FORCE SAVING AI RESULTS:', { 
    patientId, 
    hasEnsemble: !!aiResults?.resultEnsembleImage, 
    ensembleDetections: aiResults?.detectionsEnsemble?.length || 0 
  });
  
  if (isDesktop()) {
    if (window.electronAPI?.patientGet && window.electronAPI?.patientSave) {
      const patient = await window.electronAPI.patientGet(patientId);
      if (patient) {
        patient.aiResults = aiResults;
        patient._syncPending = true;
        patient.pending_sync = 1;
        patient.updatedAt = new Date().toISOString();
        patient._lastModified = Date.now();
        await window.electronAPI.patientSave(patient);
        console.log('✅ Desktop: AI results saved to SQLite');
        
        // Trigger sync
        if (window.electronAPI?.syncTrigger) {
          await window.electronAPI.syncTrigger();
        }
      } else {
        console.error('❌ Patient not found in SQLite');
      }
    } else {
      const patients = (await localStore.get('patients')) || [];
      const index = patients.findIndex(p => p._id === patientId);
      if (index >= 0) {
        patients[index].aiResults = aiResults;
        patients[index]._syncPending = true;
        patients[index].pending_sync = 1;
        patients[index].updatedAt = new Date().toISOString();
        patients[index]._lastModified = Date.now();
        await localStore.set('patients', patients);
        console.log('✅ Desktop: AI results saved to electron-store');
      } else {
        console.error('❌ Patient not found in local store');
      }
    }
  } else {
    const cleaned = cleanPatientForServer({ aiResults });
    try {
      await axios.put(`${API_URL}/patients/${patientId}`, { aiResults: cleaned.aiResults });
      console.log('✅ Web: AI results saved to server');
    } catch (error) {
      console.error('❌ Web: Failed to save AI results:', error);
      throw error;
    }
  }
  return true;
};

// ==================== IMAGE CACHING ====================
export async function downloadAndSaveImage(patientId, imagePath, type) {
  try {
    // FIXED: Normalize path and ensure forward slashes for URL
    let remotePath = imagePath.replace(/\\/g, '/').replace(/^uploads\//, '');
    
    let url = remotePath;
    if (!remotePath.startsWith('http://') && !remotePath.startsWith('https://') && !remotePath.startsWith('data:')) {
      url = `${API_URL}/uploads/${remotePath}`;
    }

    console.log(`[downloadAndSaveImage] Downloading from: ${url}`);
    
    const response = await axios.get(url, { 
      responseType: 'arraybuffer',
      timeout: 60000 
    });

    const bytes = new Uint8Array(response.data);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    const base64 = btoa(binary);

    const mimeType = response.headers['content-type'] || 'image/png';
    const dataUrl = `data:${mimeType};base64,${base64}`;

    const urlParts = url.split('/');
    const originalFilename = urlParts[urlParts.length - 1] || `${type}_${Date.now()}.png`;
    const safeFilename = originalFilename.replace(/[^a-zA-Z0-9.-]/g, '_');

    if (window.electronAPI?.saveLocalFile) {
      const result = await window.electronAPI.saveLocalFile({
        patientId,
        filename: safeFilename,
        data: dataUrl,
        type
      });

      // FIXED: Verify file was saved and return correct path format
      const expectedPath = `files/${type}/${patientId}/${safeFilename}`;
      
      const checkResult = await window.electronAPI.getLocalFile({
        patientId,
        filename: safeFilename,
        type
      });

      if (checkResult.success) {
        console.log(`✅ Verified file exists at ${expectedPath}`);
        return expectedPath;
      } else if (result.success && result.path) {
        console.log(`✅ Saved ${type} image: ${result.path}`);
        return result.path;
      } else {
        console.error(`❌ File missing after save for ${safeFilename}`);
        return null;
      }
    } else {
      console.warn('saveLocalFile not available');
      return null;
    }
  } catch (err) {
    console.error(`Failed to download ${imagePath}:`, err.message);
    throw err;
  }
}

export const cacheAllImages = async () => {
  console.log('🚀 Starting cacheAllImages...');
  const online = await isOnline();
  if (!online) {
    console.log('📴 Offline, skipping image cache');
    return { cached: 0, errors: [] };
  }

  try {
    const response = await axios.get(`${API_URL}/patients?limit=10000`, { timeout: 60000 });
    const patients = response.data.patients || response.data || [];
    console.log(`📥 Fetched ${patients.length} patients from API`);

    let cached = 0;
    const errors = [];

    for (let i = 0; i < patients.length; i++) {
      const patient = patients[i];
      const patientId = patient._id || patient.id;
      if (!patientId) continue;

      console.log(`🔄 Processing patient ${i+1}/${patients.length}: ${patientId}`);

      try {
        let currentPatient = null;
        if (window.electronAPI?.patientGet) {
          currentPatient = await window.electronAPI.patientGet(patientId);
        }

        const updates = {};

        if (patient.lastScan && !patient.lastScan.startsWith('data:') && !patient.lastScan.startsWith('files/') && !patient.lastScan.startsWith('files\\')) {
          const scanUrl = patient.lastScan.startsWith('http')
            ? patient.lastScan
            : `${API_URL}/uploads/${patient.lastScan}`;
          console.log(`  ⬇️ Downloading scan: ${scanUrl}`);
          const localPath = await downloadAndSaveImage(patientId, scanUrl, 'scan');
          if (localPath) {
            updates.lastScan = localPath;
            console.log(`  ✅ Scan saved to ${localPath}`);
          }
          cached++;
        }

        if (patient.aiResults) {
          const ai = patient.aiResults;
          const newAi = { ...ai };
          let aiChanged = false;

          const processImage = async (field, type) => {
            const image = ai[field];
            if (image && !image.startsWith('data:') && !image.startsWith('files/') && !image.startsWith('files\\')) {
              const serverUrl = image.startsWith('http') ? image : `${API_URL}/uploads/${image}`;
              console.log(`  ⬇️ Downloading ${type} AI image`);
              const localPath = await downloadAndSaveImage(patientId, serverUrl, type);
              if (localPath) {
                newAi[field] = localPath;
                aiChanged = true;
                cached++;
              }
            }
          };

          await processImage('result2dImage', 'ai_2d');
          await processImage('result25dImage', 'ai_25d');
          await processImage('resultEnsembleImage', 'ai_ensemble');

          if (aiChanged) updates.aiResults = newAi;
        }

        if (Object.keys(updates).length > 0 && window.electronAPI?.patientSave) {
          const updatedPatient = {
            ...(currentPatient || {}),
            ...updates,
            _id: patientId,
            id: patientId,
            _lastModified: Date.now(),
            _syncPending: false,
            pending_sync: 0
          };
          await window.electronAPI.patientSave(updatedPatient);
          console.log(`✅ Updated patient ${patientId} with local file paths:`, updates);
        }
      } catch (err) {
        errors.push({ patientId, error: err.message });
      }
    }

    console.log(`✅ Cached ${cached} images as files and updated patient records`);
    return { cached, errors };
  } catch (err) {
    console.error('❌ cacheAllImages failed:', err);
    return { cached: 0, errors: [err.message] };
  }
};

export const notifyServerChange = async (patientId, type = 'patient_updated') => {
  try {
    await axios.post(`${API_URL}/api/notify-change`, { patientId, type });
    console.log(`📡 Notified server of change: ${type} for ${patientId}`);
  } catch (err) {
    console.warn('Failed to notify server:', err);
  }
};



// ==================== HELPER FUNCTIONS ====================
const cleanPatientForServer = (patient) => {
  const copy = { ...patient };
  if (copy.lastScan && (copy.lastScan.startsWith('files/') || copy.lastScan.startsWith('files\\'))) {
    const parts = copy.lastScan.split(/[\/\\]/);
    copy.lastScan = parts[parts.length - 1];
  }
  if (copy.aiResults) {
    const ai = copy.aiResults;
    ['result2dImage', 'result25dImage', 'resultEnsembleImage'].forEach(field => {
      if (ai[field] && (ai[field].startsWith('files/') || ai[field].startsWith('files\\'))) {
        const parts = ai[field].split(/[\/\\]/);
        ai[field] = parts[parts.length - 1];
      }
    });
  }
  return copy;
};

// ==================== EXPORT ====================
const unifiedApi = {
  // Auth
  login, logout, getCurrentDoctor,
  
  // Patients
  getPatients, getPatient, createPatient, updatePatient, deletePatient,
  
  // Files & AI
  uploadFile, runAIAnalysis, forceSaveAIResults, getAIProgress,
  downloadAndSaveImage, cacheAllImages, notifyServerChange,
  
  // Sync (NEW BROTHER SYNC)
  sync: syncWithServer,
  triggerSync,
  getSyncStatus,
  initRealTimeSync,
  onSyncComplete,
  onSyncStatusChange,
  onPatientRealTimeUpdate,
  
  // Network
  isOnline, getOnlineStatus,
  
  // Config
  baseURL: API_URL,
  isDesktop: isDesktop()
};
export default unifiedApi;