import axios from 'axios';
import localforage from 'localforage';
import syncEngine from './syncEngine';

// Configure localforage
localforage.config({
  name: 'MedicalPlatform',
  storeName: 'patients',
  description: 'Offline patient data storage'
});

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

// Check server availability
const isServerOnline = async () => {
  try {
    await axios.get(`${API_URL}/health`, { timeout: 3000 });
    return true;
  } catch (error) {
    return false;
  }
};

// ==================== UNIFIED DATA LAYER ====================
// This ensures both web and desktop share the same data source

// Get the appropriate storage (Electron store or LocalForage)
const getStorage = async () => {
  const isElectron = window.electronAPI && window.electronAPI.isElectron;
  
  if (isElectron) {
    return {
      get: async (key) => window.electronAPI.storeGet(key),
      set: async (key, value) => window.electronAPI.storeSet(key, value),
      remove: async (key) => window.electronAPI.storeDelete(key)
    };
  }
  
  return {
    get: async (key) => localforage.getItem(key),
    set: async (key, value) => localforage.setItem(key, value),
    remove: async (key) => localforage.removeItem(key)
  };
};

// ==================== MERGED PATIENT OPERATIONS ====================

export const getPatients = async (forceRefresh = false) => {
  const storage = await getStorage();
  const isElectron = window.electronAPI && window.electronAPI.isElectron;
  
  // Step 1: Try to get from unified sync engine first
  try {
    const enginePatients = await syncEngine.getPatients();
    if (enginePatients && enginePatients.length > 0) {
      // Also update legacy cache for compatibility
      await localforage.setItem('patients_cache', enginePatients);
      return enginePatients;
    }
  } catch (e) {
    console.log('SyncEngine getPatients failed:', e);
  }

  // Step 2: Check if online and fetch from server
  const online = await isServerOnline();
  
  if (online || forceRefresh) {
    try {
      const response = await axios.get(`${API_URL}/patients`);
      const serverPatients = response.data.patients || response.data || [];
      
      // Step 3: Merge with local data (preserve local changes)
      const localPatients = await storage.get('patients') || 
                           await localforage.getItem('patients_cache') || 
                           [];
      
      // Create a map of all patients by ID, preferring newer versions
      const patientMap = new Map();
      
      // Add server patients first
      serverPatients.forEach(p => {
        patientMap.set(p._id, { ...p, source: 'server', synced: true });
      });
      
      // Merge local patients (prefer local if newer or pending sync)
      localPatients.forEach(p => {
        const existing = patientMap.get(p._id);
        if (!existing) {
          // Local-only patient (created offline)
          patientMap.set(p._id, { ...p, source: 'local', pendingSync: true });
        } else if (p.pendingSync || new Date(p.updatedAt) > new Date(existing.updatedAt)) {
          // Local is newer or has pending changes
          patientMap.set(p._id, { ...p, source: 'merged', synced: false, pendingSync: true });
        }
      });
      
      const mergedPatients = Array.from(patientMap.values());
      
      // Save to both storages for consistency
      await storage.set('patients', mergedPatients);
      await localforage.setItem('patients_cache', mergedPatients);
      
      // Trigger background sync if online
      if (online) {
        syncPendingChanges().catch(console.error);
      }
      
      return mergedPatients;
    } catch (error) {
      console.log('Server fetch failed, using local data:', error.message);
    }
  }
  
  // Step 4: Return local data (offline mode)
  const localData = await storage.get('patients') || 
                   await localforage.getItem('patients_cache') || 
                   [];
  return localData;
};

export const getPatient = async (id) => {
  // Try syncEngine first
  try {
    const enginePatient = await syncEngine.getPatient(id);
    if (enginePatient) return enginePatient;
  } catch (e) {
    console.log('SyncEngine getPatient failed:', e);
  }

  // Check unified storage
  const storage = await getStorage();
  const patients = await storage.get('patients') || 
                  await localforage.getItem('patients_cache') || 
                  [];
  const localPatient = patients.find(p => p._id === id);
  
  if (localPatient) {
    return localPatient;
  }

  // Fallback to server
  const online = await isServerOnline();
  if (online) {
    try {
      const response = await axios.get(`${API_URL}/patients/${id}`);
      return response.data;
    } catch (error) {
      console.log('Server error:', error.message);
    }
  }
  
  return null;
};

export const createPatient = async (patientData) => {
  const storage = await getStorage();
  const isElectron = window.electronAPI && window.electronAPI.isElectron;
  const timestamp = new Date().toISOString();
  
  // Generate ID (use server ID if online, local temp ID if offline)
  const online = await isServerOnline();
  const patientId = online ? undefined : `local_${timestamp}_${Math.random().toString(36).substr(2, 9)}`;
  
  const newPatient = {
    ...patientData,
    _id: patientId,
    createdAt: timestamp,
    updatedAt: timestamp,
    synced: false,
    pendingSync: true,
    source: isElectron ? 'desktop' : 'web'
  };

  // Step 1: Save to local storage immediately (always available offline)
  const existingPatients = await storage.get('patients') || 
                          await localforage.getItem('patients_cache') || 
                          [];
  const updatedPatients = [newPatient, ...existingPatients];
  
  await storage.set('patients', updatedPatients);
  await localforage.setItem('patients_cache', updatedPatients);
  
  // Step 2: Try syncEngine
  try {
    await syncEngine.createPatient(patientData);
  } catch (e) {
    console.log('SyncEngine create failed:', e);
  }

  // Step 3: If online, try to sync immediately with server
  if (online) {
    try {
      const response = await axios.post(`${API_URL}/patients`, patientData);
      const serverPatient = {
        ...response.data,
        synced: true,
        pendingSync: false
      };
      
      // Update local storage with server ID
      const patients = await storage.get('patients') || [];
      const index = patients.findIndex(p => p._id === patientId);
      if (index >= 0) {
        patients[index] = serverPatient;
        await storage.set('patients', patients);
        await localforage.setItem('patients_cache', patients);
      }
      
      return serverPatient;
    } catch (error) {
      console.log('Server save failed, kept locally:', error.message);
      // Keep local version with pendingSync flag
    }
  }
  
  return newPatient;
};

export const updatePatient = async (id, patientData) => {
  const storage = await getStorage();
  const timestamp = new Date().toISOString();
  
  // Get existing patient
  let existingPatient = {};
  try {
    existingPatient = await getPatient(id) || {};
  } catch (e) {
    console.log('Could not fetch existing patient');
  }
  
  const updatedPatient = {
    ...existingPatient,
    ...patientData,
    _id: id,
    updatedAt: timestamp,
    synced: false,
    pendingSync: true
  };

  // Step 1: Update local storage immediately
  const patients = await storage.get('patients') || 
                  await localforage.getItem('patients_cache') || 
                  [];
  const index = patients.findIndex(p => p._id === id);
  
  if (index >= 0) {
    patients[index] = updatedPatient;
  } else {
    patients.unshift(updatedPatient);
  }
  
  await storage.set('patients', patients);
  await localforage.setItem('patients_cache', patients);
  
  // Step 2: Try syncEngine
  try {
    await syncEngine.updatePatient(id, patientData);
  } catch (e) {
    console.log('SyncEngine update failed:', e);
  }

  // Step 3: If online, sync with server
  const online = await isServerOnline();
  if (online && !id.startsWith('local_')) {
    try {
      const response = await axios.put(`${API_URL}/patients/${id}`, patientData);
      const serverPatient = {
        ...response.data,
        synced: true,
        pendingSync: false
      };
      
      // Update local with server response
      const currentPatients = await storage.get('patients') || [];
      const idx = currentPatients.findIndex(p => p._id === id);
      if (idx >= 0) {
        currentPatients[idx] = serverPatient;
        await storage.set('patients', currentPatients);
        await localforage.setItem('patients_cache', currentPatients);
      }
      
      return serverPatient;
    } catch (error) {
      console.log('Server update failed:', error.message);
    }
  }
  
  return updatedPatient;
};

export const deletePatient = async (id) => {
  const storage = await getStorage();
  
  // Step 1: Remove from local storage immediately
  const patients = await storage.get('patients') || 
                  await localforage.getItem('patients_cache') || 
                  [];
  const filtered = patients.filter(p => p._id !== id);
  
  await storage.set('patients', filtered);
  await localforage.setItem('patients_cache', filtered);
  
  // Add to pending deletions
  const pendingDeletions = await storage.get('pendingDeletions') || [];
  pendingDeletions.push({ id, deletedAt: new Date().toISOString() });
  await storage.set('pendingDeletions', pendingDeletions);
  
  // Step 2: Try syncEngine
  try {
    await syncEngine.deletePatient(id);
  } catch (e) {
    console.log('SyncEngine delete failed:', e);
  }

  // Step 3: If online, delete from server
  const online = await isServerOnline();
  if (online && !id.startsWith('local_')) {
    try {
      await axios.delete(`${API_URL}/patients/${id}`);
      // Remove from pending deletions
      const deletions = await storage.get('pendingDeletions') || [];
      const updatedDeletions = deletions.filter(d => d.id !== id);
      await storage.set('pendingDeletions', updatedDeletions);
    } catch (error) {
      console.log('Server delete failed:', error.message);
    }
  }
  
  return true;
};

// ==================== FILE OPERATIONS ====================

export const uploadFile = async (patientId, file) => {
  const storage = await getStorage();
  const online = await isServerOnline();
  
  if (online) {
    try {
      const formData = new FormData();
      formData.append("ct_scan", file);
      
      const response = await axios.post(`${API_URL}/patients/${patientId}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      
      // Store file info in unified storage
      const fileInfo = {
        patientId,
        filename: response.data.file,
        fullUrl: `${API_URL}/uploads/${response.data.file}`,
        uploadedAt: new Date().toISOString(),
        synced: true
      };
      
      const files = await storage.get('file_cache') || {};
      files[patientId] = fileInfo;
      await storage.set('file_cache', files);
      await localforage.setItem('file_cache', files);
      
      // Update patient with new scan
      await updatePatient(patientId, { lastScan: response.data.file });
      
      return { ...response.data, offline: false };
    } catch (error) {
      console.log('Server upload failed, storing locally:', error.message);
    }
  }
  
  // Offline: Store file locally with unified storage
  const base64Data = await fileToBase64(file);
  const fileData = {
    patientId,
    name: file.name,
    type: file.type,
    size: file.size,
    lastModified: file.lastModified,
    uploadedAt: new Date().toISOString(),
    pendingUpload: true,
    data: base64Data
  };
  
  // Save to both storages
  const files = await storage.get('file_cache') || {};
  files[patientId] = fileData;
  await storage.set('file_cache', files);
  await localforage.setItem('file_cache', files);
  
  // Add to pending uploads
  const pendingUploads = await storage.get('pendingUploads') || [];
  pendingUploads.push(fileData);
  await storage.set('pendingUploads', pendingUploads);
  
  // Also save to Electron file system if available
  if (window.electronAPI && window.electronAPI.saveLocalFile) {
    try {
      await window.electronAPI.saveLocalFile({
        patientId,
        filename: file.name,
        data: base64Data
      });
    } catch (e) {
      console.log('Failed to save to Electron file system:', e);
    }
  }
  
  return {
    success: true,
    offline: true,
    filename: file.name,
    patientId,
    message: 'File saved locally. Will sync when online.'
  };
};

const fileToBase64 = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = error => reject(error);
  });
};

export const getFile = async (patientId, filename) => {
  const storage = await getStorage();
  
  // Try unified storage first
  const files = await storage.get('file_cache') || 
               await localforage.getItem('file_cache') || 
               {};
  
  if (files[patientId]) {
    return files[patientId];
  }
  
  // Try Electron local file system
  if (window.electronAPI && window.electronAPI.getLocalFile) {
    try {
      const result = await window.electronAPI.getLocalFile({ patientId, filename });
      if (result.success) {
        return { data: result.data, source: 'electron-local' };
      }
    } catch (e) {
      console.log('Electron local file not found:', e);
    }
  }
  
  // Fallback to server
  const online = await isServerOnline();
  if (online) {
    return {
      url: `${API_URL}/uploads/${filename}`,
      source: 'server'
    };
  }
  
  throw new Error('File not available offline');
};

// ==================== AI ANALYSIS ====================

export const runAIAnalysis = async (patientId) => {
  const online = await isServerOnline();
  
  if (!online) {
    throw new Error('AI Analysis requires server connection. Please connect to the network.');
  }
  
  try {
    const response = await axios.post(`${API_URL}/ai/analyze/${patientId}`);
    
    // Cache results in unified storage
    const results = {
      ...response.data,
      patientId,
      analyzedAt: new Date().toISOString(),
      cached: true
    };
    
    const storage = await getStorage();
    await storage.set(`ai_results_${patientId}`, results);
    await localforage.setItem(`ai_results_${patientId}`, results);
    
    return response.data;
  } catch (error) {
    throw new Error('AI Analysis failed: ' + (error.response?.data?.error || error.message));
  }
};

export const getAIResults = async (patientId) => {
  const storage = await getStorage();
  
  // Try unified storage first
  const cached = await storage.get(`ai_results_${patientId}`) ||
                await localforage.getItem(`ai_results_${patientId}`);
  
  if (cached) return cached;
  
  // Fetch from server if online
  const online = await isServerOnline();
  if (online) {
    try {
      const response = await axios.get(`${API_URL}/ai/results/${patientId}`);
      await storage.set(`ai_results_${patientId}`, response.data);
      await localforage.setItem(`ai_results_${patientId}`, response.data);
      return response.data;
    } catch (error) {
      console.log('Could not fetch AI results from server');
    }
  }
  
  return null;
};

// ==================== SYNC OPERATIONS ====================

export const syncPendingChanges = async () => {
  const storage = await getStorage();
  
  // Try syncEngine first
  try {
    const engineResult = await syncEngine.sync();
    if (engineResult && engineResult.success) {
      // After sync, refresh local data
      const refreshedPatients = await getPatients(true);
      return {
        synced: engineResult.changes || 0,
        failed: 0,
        patients: refreshedPatients,
        message: `Synced ${engineResult.changes || 0} items via sync engine`
      };
    }
  } catch (e) {
    console.log('SyncEngine sync failed, using legacy sync:', e);
  }

  // Legacy manual sync
  const online = await isServerOnline();
  if (!online) {
    return {
      synced: 0,
      failed: 0,
      message: 'Offline - no connection',
      patients: await getPatients()
    };
  }
  
  let synced = 0;
  let failed = 0;
  const errors = [];
  
  const patients = await storage.get('patients') || 
                  await localforage.getItem('patients_cache') || 
                  [];
  
  const pendingPatients = patients.filter(p => p.pendingSync);
  const pendingUploads = await storage.get('pendingUploads') || 
                        await localforage.getItem('pending_uploads') || 
                        [];
  
  // Sync patients
  for (const patient of pendingPatients) {
    try {
      const { _id, pendingSync, synced: wasSynced, source, ...patientData } = patient;
      
      if (_id && _id.startsWith('local_')) {
        // Create new patient on server
        const response = await axios.post(`${API_URL}/patients`, patientData);
        
        // Update local with server ID
        const newPatient = {
          ...response.data,
          synced: true,
          pendingSync: false
        };
        
        const currentPatients = await storage.get('patients') || [];
        const index = currentPatients.findIndex(p => p._id === _id);
        if (index >= 0) {
          currentPatients[index] = newPatient;
          await storage.set('patients', currentPatients);
          await localforage.setItem('patients_cache', currentPatients);
        }
        synced++;
      } else {
        // Update existing patient
        await axios.put(`${API_URL}/patients/${_id}`, patientData);
        
        // Mark as synced
        const currentPatients = await storage.get('patients') || [];
        const index = currentPatients.findIndex(p => p._id === _id);
        if (index >= 0) {
          currentPatients[index] = { ...currentPatients[index], synced: true, pendingSync: false };
          await storage.set('patients', currentPatients);
          await localforage.setItem('patients_cache', currentPatients);
        }
        synced++;
      }
    } catch (error) {
      failed++;
      errors.push(`Patient ${patient._id}: ${error.message}`);
    }
  }
  
  // Sync pending file uploads
  for (const item of pendingUploads) {
    try {
      const response = await fetch(item.data);
      const blob = await response.blob();
      const file = new File([blob], item.name, { type: item.type });
      
      const formData = new FormData();
      formData.append("ct_scan", file);
      await axios.post(`${API_URL}/patients/${item.patientId}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      synced++;
    } catch (error) {
      failed++;
      errors.push(`File upload for ${item.patientId}: ${error.message}`);
    }
  }
  
  await storage.set('pendingUploads', []);
  await localforage.setItem('pending_uploads', []);
  
  // Refresh patients after sync
  const refreshedPatients = await getPatients(true);
  
  return {
    synced,
    failed,
    total: pendingPatients.length + pendingUploads.length,
    patients: refreshedPatients,
    errors: errors.length > 0 ? errors : undefined,
    message: `Synced ${synced} items, ${failed} failed`
  };
};

export const getSyncStatus = async () => {
  const storage = await getStorage();
  
  // Try syncEngine first
  try {
    const engineStatus = await syncEngine.getSyncStatus();
    if (engineStatus) {
      return {
        ...engineStatus,
        isElectron: !!(window.electronAPI && window.electronAPI.isElectron)
      };
    }
  } catch (e) {
    console.log('SyncEngine getSyncStatus failed:', e);
  }

  // Legacy fallback
  const patients = await storage.get('patients') || 
                  await localforage.getItem('patients_cache') || 
                  [];
  
  const pendingPatients = patients.filter(p => p.pendingSync);
  const pendingUploads = await storage.get('pendingUploads') || 
                        await localforage.getItem('pending_uploads') || 
                        [];
  
  return {
    totalPatients: patients.length,
    pendingPatients: pendingPatients.length,
    pendingUploads: pendingUploads.length,
    totalPending: pendingPatients.length + pendingUploads.length,
    isOnline: await isServerOnline(),
    isElectron: !!(window.electronAPI && window.electronAPI.isElectron)
  };
};

// ==================== SEARCH ====================

export const searchPatients = async (query) => {
  const online = await isServerOnline();
  
  if (online) {
    try {
      const response = await axios.get(`${API_URL}/patients/search?q=${encodeURIComponent(query)}`);
      return response.data;
    } catch (error) {
      console.log('Server search failed, using local search');
    }
  }
  
  // Local search
  const patients = await getPatients();
  const lowerQuery = query.toLowerCase();
  return patients.filter(p =>
    p.name?.toLowerCase().includes(lowerQuery) ||
    p._id?.toLowerCase().includes(lowerQuery) ||
    p.comorbidities?.some(c => c.toLowerCase().includes(lowerQuery))
  );
};

// ==================== INITIALIZATION ====================

export const initializeOfflineStorage = async () => {
  const isElectron = !!(window.electronAPI && window.electronAPI.isElectron);
  
  // Initialize syncEngine first
  try {
    await syncEngine.init();
  } catch (e) {
    console.log('SyncEngine init failed:', e);
  }

  await localforage.ready();
  
  const version = await localforage.getItem('storage_version') || 0;
  const CURRENT_VERSION = 2; // Incremented for new sync logic
  
  if (version < CURRENT_VERSION) {
    // Migration: ensure data is in both storages
    const patients = await localforage.getItem('patients_cache') || [];
    if (patients.length > 0 && isElectron) {
      const storage = await getStorage();
      await storage.set('patients', patients);
    }
    await localforage.setItem('storage_version', CURRENT_VERSION);
  }
  
  // Initial sync if online
  const online = await isServerOnline();
  if (online) {
    try {
      await syncPendingChanges();
    } catch (e) {
      console.log('Initial sync failed:', e);
    }
  }
  
  return {
    ready: true,
    isElectron,
    version: CURRENT_VERSION,
    online
  };
};

// ==================== EXPORTS ====================

export const forceSync = () => syncEngine.forceSync();
export const isOnline = () => isServerOnline();
export const onSyncEvent = (callback) => syncEngine.onSync(callback);
export { syncEngine };