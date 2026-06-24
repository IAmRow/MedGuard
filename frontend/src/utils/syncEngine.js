import axios from 'axios';
import localforage from 'localforage';

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

// Detect environment
const isElectron = () => {
  return window.electronAPI && window.electronAPI.isElectron;
};

// Get storage (Electron store or LocalForage)
const getStorage = async () => {
  if (isElectron()) {
    return {
      get: async (key) => {
        const result = await window.electronAPI.storeGet(key);
        return result;
      },
      set: async (key, value) => window.electronAPI.storeSet(key, value),
      remove: async (key) => window.electronAPI.storeDelete(key),
      clear: async () => window.electronAPI.storeClear()
    };
  }
  return {
    get: async (key) => localforage.getItem(key),
    set: async (key, value) => localforage.setItem(key, value),
    remove: async (key) => localforage.removeItem(key),
    clear: async () => localforage.clear()
  };
};

// ==================== DEEP MERGE HELPER ====================
const mergeAiResults = (localAi, apiAi) => {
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
};

// ==================== SYNC ENGINE ====================
class SyncEngine {
  constructor() {
    this.storage = null;
    this.initialized = false;
    this.syncInterval = null;
    this.listeners = [];
    this.syncInProgress = false;
    this.isElectronEnv = isElectron();
    this.unsubscribeEvents = [];
  }

  async init() {
    if (this.initialized) return this;
    
    this.storage = await getStorage();
    this.initialized = true;
    
    if (this.isElectronEnv) {
      await this.initializeLocalDB();
      this.setupElectronEventListeners();
    }
    
    this.startAutoSync();
    await this.sync();
    
    return this;
  }

  setupElectronEventListeners() {
    if (!window.electronAPI) return;

    const unsubOnline = window.electronAPI.onOnlineStatusChanged?.(({ online }) => {
      console.log('Online status changed:', online);
      if (online) {
        this.sync().catch(console.error);
      } else {
        this.notifyListeners({ type: 'offline', patients: this.getLocalPatients() });
      }
    });
    if (unsubOnline) this.unsubscribeEvents.push(unsubOnline);

    const unsubSync = window.electronAPI.onSyncRequired?.(({ reason }) => {
      console.log('Sync required from main process, reason:', reason);
      this.sync().catch(console.error);
    });
    if (unsubSync) this.unsubscribeEvents.push(unsubSync);

    const unsubRefresh = window.electronAPI.onForceRefresh?.(() => {
      console.log('Force refresh requested');
      this.forceSync().catch(console.error);
    });
    if (unsubRefresh) this.unsubscribeEvents.push(unsubRefresh);
  }

  async initializeLocalDB() {
    const patients = await this.storage.get('patients');
    if (!patients) await this.storage.set('patients', []);
    
    const lastSync = await this.storage.get('lastSync');
    if (!lastSync) await this.storage.set('lastSync', '1970-01-01T00:00:00.000Z');

    const pendingUploads = await this.storage.get('pendingUploads');
    if (!pendingUploads) await this.storage.set('pendingUploads', []);

    const pendingDeletions = await this.storage.get('pendingDeletions');
    if (!pendingDeletions) await this.storage.set('pendingDeletions', []);
    
    console.log('Local DB initialized for Electron');
  }

  onSync(callback) {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(l => l !== callback);
    };
  }

  notifyListeners(data) {
    this.listeners.forEach(cb => {
      try { cb(data); } catch (error) {
        console.error('Error in sync listener:', error);
      }
    });
  }

  async isOnline() {
    if (this.isElectronEnv) {
      try {
        const result = await window.electronAPI.checkOnline();
        return result.online;
      } catch {
        return false;
      }
    }
    try {
      await axios.get(`${API_URL}/health`, { timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }

  async getLocalPatients() {
    return (await this.storage.get('patients')) || [];
  }

  async saveLocalPatients(patients) {
    await this.storage.set('patients', patients);
    this.notifyListeners({ type: 'local-change', patients });
  }

  async getLastSync() {
    return (await this.storage.get('lastSync')) || '1970-01-01T00:00:00.000Z';
  }

  async saveLastSync(timestamp) {
    await this.storage.set('lastSync', timestamp);
  }

  async sync(force = false) {
    if (this.syncInProgress && !force) {
      console.log('Sync already in progress, skipping...');
      return { success: true, skipped: true };
    }

    this.syncInProgress = true;
    this.notifyListeners({ type: 'sync-start' });
    
    try {
      const online = await this.isOnline();
      
      if (this.isElectronEnv) {
        if (!online) {
          const patients = await this.getLocalPatients();
          this.notifyListeners({ type: 'offline', patients });
          return { success: true, offline: true, patients, source: 'local' };
        }
        return await this.performFullSync();
      }
      
      if (online) {
        return await this.fetchFromServer();
      } else {
        const patients = await this.getLocalPatients();
        this.notifyListeners({ type: 'offline', patients });
        return { success: true, offline: true, patients, source: 'cache' };
      }

    } catch (error) {
      console.error('Sync failed:', error);
      const localPatients = await this.getLocalPatients();
      this.notifyListeners({ type: 'sync-error', error: error.message, patients: localPatients });
      return { success: false, error: error.message, patients: localPatients, source: 'local-error' };
    } finally {
      this.syncInProgress = false;
    }
  }

  // ==================== DOWNLOAD AND CACHE CT SCAN IMAGE ====================
  async downloadAndSaveImage(patientId, serverUrl) {
    try {
      const response = await axios.get(serverUrl, { responseType: 'arraybuffer' });
      
      // Convert ArrayBuffer to base64
      const bytes = new Uint8Array(response.data);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      const mimeType = response.headers['content-type'] || 'image/png';
      const dataUrl = `data:${mimeType};base64,${base64}`;
      
      const urlParts = serverUrl.split('/');
      const filename = urlParts[urlParts.length - 1];
      
      if (window.electronAPI && window.electronAPI.saveLocalFile) {
        const result = await window.electronAPI.saveLocalFile({
          patientId,
          filename,
          data: dataUrl,
          type: 'scan'
        });
        if (result.success) {
          console.log(`[Sync] Cached CT scan for patient ${patientId}: ${result.path}`);
          return result.path; // e.g., "files/scan/patientId/filename"
        }
      }
      return null;
    } catch (error) {
      console.error(`[Sync] Failed to download image ${serverUrl}:`, error.message);
      return null;
    }
  }

  // ==================== DOWNLOAD AND SAVE AI RESULT IMAGE ====================
  async downloadAndSaveAIImage(patientId, imageUrl, type) {
    if (!imageUrl || imageUrl.startsWith('data:')) return imageUrl; // Already base64
    
    try {
      const response = await axios.get(imageUrl, { responseType: 'arraybuffer' });
      
      const bytes = new Uint8Array(response.data);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      const mimeType = response.headers['content-type'] || 'image/png';
      const dataUrl = `data:${mimeType};base64,${base64}`;
      
      // Save to images table via IPC (use saveLocalFile)
      if (window.electronAPI && window.electronAPI.saveLocalFile) {
        const filename = `${type}_${Date.now()}.png`;
        await window.electronAPI.saveLocalFile({ patientId, filename, data: dataUrl, type });
        console.log(`[Sync] Saved AI image (${type}) for patient ${patientId} as file`);
      }
      return dataUrl; // return base64 for storage (or could return path, but keep consistent with existing code)
    } catch (error) {
      console.error(`[Sync] Failed to download AI image ${imageUrl}:`, error.message);
      return imageUrl; // fallback to original
    }
  }

  // Perform full bidirectional sync (Electron only)
  async performFullSync() {
    const localPatients = await this.getLocalPatients();
    const lastSync = await this.getLastSync();
    const pendingDeletions = (await this.storage.get('pendingDeletions')) || [];
    
    console.log('Electron: Performing full sync. Last sync:', lastSync);
    console.log('Local patients count:', localPatients.length);
    console.log('Pending deletions:', pendingDeletions.length);

    // --- FIX: Clean local patients before sending to server ---
    const patientsToSend = localPatients.map(p => {
      const { _localImages, _localScanData, lastScan, ...rest } = p;
      // If lastScan is a local path (starts with files/ or local-file://), remove it
      if (lastScan && (lastScan.startsWith('files/') || lastScan.startsWith('local-file://'))) {
        return rest;
      }
      return { ...rest, lastScan };
    });

    try {
      const response = await axios.post(`${API_URL}/sync`, {
        patients: patientsToSend,      // ← use cleaned patients
        lastSync: lastSync,
        deletions: pendingDeletions
      }, { timeout: 60000 });

      const { 
        created, 
        updated, 
        serverChanges, 
        deleted,
        lastSync: newLastSync, 
        conflicts 
      } = response.data;
      
      console.log('Server sync response:', {
        created: created?.length || 0,
        updated: updated?.length || 0,
        serverChanges: serverChanges?.length || 0,
        deleted: deleted?.length || 0,
        conflicts: conflicts?.length || 0
      });

      // --- FETCH FULL SERVER LIST FOR PRUNING (with retry) ---
      let fullServerResponse;
      try {
        fullServerResponse = await axios.get(`${API_URL}/patients?limit=10000`, { timeout: 60000 });
      } catch (fetchErr) {
        console.warn('[Sync] First attempt to fetch full server list failed, retrying...', fetchErr.message);
        fullServerResponse = await axios.get(`${API_URL}/patients?limit=10000`, { timeout: 120000 });
      }
      const allServerPatients = fullServerResponse.data.patients || fullServerResponse.data || [];
      const serverIdSet = new Set(allServerPatients.map(p => p._id || p.id));
      console.log(`[Sync] Full server list: ${serverIdSet.size} patients`);

      // --- PRUNE LOCAL PATIENTS THAT ARE NOT ON SERVER AND NOT PENDING ---
      let updatedLocalPatients = [...localPatients];
      const patientsToKeep = updatedLocalPatients.filter(p => {
        const id = p._id || p.id;
        const isLocalId = id?.startsWith('local_');
        const hasPending = p._syncPending || p.pendingSync || p.pending_sync === 1;
        // Keep if: it's a local temp ID, or it has pending changes, or it exists on server
        return isLocalId || hasPending || serverIdSet.has(id);
      });

      if (patientsToKeep.length < updatedLocalPatients.length) {
        console.log(`[Sync] Pruned ${updatedLocalPatients.length - patientsToKeep.length} orphaned patients`);
        updatedLocalPatients = patientsToKeep;
        await this.saveLocalPatients(updatedLocalPatients);
      }

      // Start with the pruned local patients
      let mergedPatients = [...updatedLocalPatients];
      
      // Handle newly created patients from server
      if (created && created.length > 0) {
        for (const newPatient of created) {
          if (newPatient.clientTempId) {
            mergedPatients = mergedPatients.filter(p => p._id !== newPatient.clientTempId);
            const { clientTempId, ...realPatient } = newPatient;
            mergedPatients.push({
              ...realPatient,
              synced: true,
              pendingSync: false
            });
          } else {
            mergedPatients.push({
              ...newPatient,
              synced: true,
              pendingSync: false
            });
          }
        }
      }

      // Update local patients that were updated on server
      if (updated && updated.length > 0) {
        for (const updatedPatient of updated) {
          const idx = mergedPatients.findIndex(p => p._id === updatedPatient._id);
          if (idx >= 0) {
            mergedPatients[idx] = {
              ...updatedPatient,
              synced: true,
              pendingSync: false
            };
          }
        }
      }

      // Add server changes that are newer than local – with AI merge
      if (serverChanges && serverChanges.length > 0) {
        for (const serverPatient of serverChanges) {
          const idx = mergedPatients.findIndex(p => p._id === serverPatient._id);
          if (idx >= 0) {
            const localDate = new Date(mergedPatients[idx].updatedAt);
            const serverDate = new Date(serverPatient.updatedAt);
            if (serverDate > localDate) {
              // Merge AI results instead of overwriting
              const local = mergedPatients[idx];
              const mergedAi = mergeAiResults(local.aiResults, serverPatient.aiResults);
              mergedPatients[idx] = {
                ...local,
                ...serverPatient,
                aiResults: mergedAi,
                synced: true,
                pendingSync: false
              };
            }
          } else {
            mergedPatients.push({
              ...serverPatient,
              synced: true,
              pendingSync: false
            });
          }
        }
      }

      // Handle deletions from server
      if (deleted && deleted.length > 0) {
        mergedPatients = mergedPatients.filter(p => !deleted.includes(p._id));
      }

      // --- DOWNLOAD AND CACHE CT SCAN IMAGES (only for server URLs) ---
      for (const patient of mergedPatients) {
        if (patient.lastScan && !patient.lastScan.startsWith('local://') && !patient.lastScan.startsWith('files/')) {
          const serverUrl = `${API_URL}/uploads/${patient.lastScan}`;
          const localPath = await this.downloadAndSaveImage(patient._id, serverUrl);
          if (localPath) {
            patient.lastScan = localPath; // Replace with local path
          }
        }
        
        // Download AI result images if they are URLs (not base64)
        if (patient.aiResults) {
          if (patient.aiResults.result2dImage && patient.aiResults.result2dImage.startsWith('http')) {
            const base64 = await this.downloadAndSaveAIImage(patient._id, patient.aiResults.result2dImage, 'ai_2d');
            patient.aiResults.result2dImage = base64;
          }
          if (patient.aiResults.result25dImage && patient.aiResults.result25dImage.startsWith('http')) {
            const base64 = await this.downloadAndSaveAIImage(patient._id, patient.aiResults.result25dImage, 'ai_25d');
            patient.aiResults.result25dImage = base64;
          }
          if (patient.aiResults.resultEnsembleImage && patient.aiResults.resultEnsembleImage.startsWith('http')) {
            const base64 = await this.downloadAndSaveAIImage(patient._id, patient.aiResults.resultEnsembleImage, 'ai_ensemble');
            patient.aiResults.resultEnsembleImage = base64;
          }
        }
      }

      // Clear processed deletions
      await this.storage.set('pendingDeletions', []);

      // Remove duplicates and resolve conflicts (prefer newer)
      const patientMap = new Map();
      for (const p of mergedPatients) {
        if (!p || !p._id) continue;
        const existing = patientMap.get(p._id);
        if (!existing || new Date(p.updatedAt) > new Date(existing.updatedAt)) {
          patientMap.set(p._id, p);
        }
      }
      mergedPatients = Array.from(patientMap.values());

      // Ensure all patients have proper sync flags
      mergedPatients = mergedPatients.map(p => ({
        ...p,
        synced: p.pendingSync ? false : true
      }));

      await this.saveLocalPatients(mergedPatients);
      await this.saveLastSync(newLastSync);

      const totalChanges = (created?.length || 0) + 
                          (updated?.length || 0) + 
                          (serverChanges?.length || 0) +
                          (deleted?.length || 0);
      
      this.notifyListeners({ 
        type: 'sync-complete', 
        patients: mergedPatients,
        changes: totalChanges,
        created: created?.length || 0,
        updated: updated?.length || 0,
        serverChanges: serverChanges?.length || 0
      });

      // --- DISPATCH EVENT TO REFRESH UI ---
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('patient-list-updated', { detail: { source: 'sync' } }));
      }

      return {
        success: true,
        offline: false,
        patients: mergedPatients,
        source: 'synced',
        changes: totalChanges
      };

    } catch (error) {
      console.error('Full sync failed:', error);
      throw error;
    }
  }

  // Fetch from server (Web mode)
  async fetchFromServer() {
    try {
      const response = await axios.get(`${API_URL}/patients`, { timeout: 60000 });
      let patientsData = [];
      
      if (Array.isArray(response.data)) {
        patientsData = response.data;
      } else if (response.data.patients && Array.isArray(response.data.patients)) {
        patientsData = response.data.patients;
      }

      patientsData = patientsData.map(p => ({
        ...p,
        synced: true,
        pendingSync: false
      }));

      await this.saveLocalPatients(patientsData);
      await this.saveLastSync(new Date().toISOString());

      this.notifyListeners({ 
        type: 'sync-complete', 
        patients: patientsData,
        changes: patientsData.length,
        source: 'server'
      });

      // --- DISPATCH EVENT TO REFRESH UI ---
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('patient-list-updated', { detail: { source: 'sync' } }));
      }

      return {
        success: true,
        offline: false,
        patients: patientsData,
        source: 'server'
      };
    } catch (error) {
      throw error;
    }
  }

  async forceSync() {
    return await this.sync(true);
  }

  startAutoSync() {
    if (this.syncInterval) clearInterval(this.syncInterval);
    
    this.syncInterval = setInterval(async () => {
      const online = await this.isOnline();
      if (online && !this.syncInProgress) {
        await this.sync();
      }
    }, 30000);

    if (!this.isElectronEnv) {
      window.addEventListener('online', () => this.sync());
      window.addEventListener('offline', () => {
        this.notifyListeners({ type: 'offline', patients: this.getLocalPatients() });
      });
    }
  }

  stopAutoSync() {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
    this.unsubscribeEvents.forEach(unsub => unsub());
    this.unsubscribeEvents = [];
  }

  async getPatients() {
    if (this.isElectronEnv) {
      const local = await this.getLocalPatients();
      this.isOnline().then(online => {
        if (online) this.sync().catch(console.error);
      });
      return local;
    }
    const result = await this.sync();
    return result.patients || [];
  }

  async getPatient(id) {
    const patients = await this.getLocalPatients();
    return patients.find(p => p._id === id);
  }

  async createPatient(patientData) {
    const timestamp = new Date().toISOString();
    const online = await this.isOnline();
    
    if (this.isElectronEnv) {
      const tempId = `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const newPatient = {
        ...patientData,
        _id: tempId,
        createdAt: timestamp,
        updatedAt: timestamp,
        synced: false,
        pendingSync: true,
        source: 'desktop'
      };

      const patients = await this.getLocalPatients();
      patients.unshift(newPatient);
      await this.saveLocalPatients(patients);

      if (online) {
        try { await this.sync(); } catch (error) { console.log('Immediate sync failed'); }
      }

      return newPatient;
    }
    
    if (online) {
      const response = await axios.post(`${API_URL}/patients`, patientData);
      await this.sync();
      return response.data;
    } else {
      throw new Error('Cannot create patient while offline in web mode');
    }
  }

  async updatePatient(id, updates) {
    const timestamp = new Date().toISOString();
    const online = await this.isOnline();
    
    if (this.isElectronEnv) {
      const patients = await this.getLocalPatients();
      const idx = patients.findIndex(p => p._id === id);
      
      if (idx === -1) throw new Error('Patient not found');

      patients[idx] = {
        ...patients[idx],
        ...updates,
        _id: id,
        updatedAt: timestamp,
        synced: false,
        pendingSync: true
      };

      await this.saveLocalPatients(patients);

      if (online) {
        try { await this.sync(); } catch (error) { console.log('Immediate sync failed'); }
      }

      return patients[idx];
    }
    
    if (online) {
      const response = await axios.put(`${API_URL}/patients/${id}`, updates);
      await this.sync();
      return response.data;
    } else {
      throw new Error('Cannot update patient while offline in web mode');
    }
  }

  async deletePatient(id) {
    const online = await this.isOnline();
    
    if (this.isElectronEnv) {
      let patients = await this.getLocalPatients();
      const patientToDelete = patients.find(p => p._id === id);
      
      if (!patientToDelete) return false;
      
      patients = patients.filter(p => p._id !== id);
      await this.saveLocalPatients(patients);

      if (!id.startsWith('local_')) {
        const deletions = (await this.storage.get('pendingDeletions')) || [];
        deletions.push({ id, deletedAt: new Date().toISOString(), patientName: patientToDelete.name });
        await this.storage.set('pendingDeletions', deletions);
      }

      if (online) {
        try { await this.sync(); } catch (error) { console.log('Sync after delete failed'); }
      }

      return true;
    }
    
    if (online) {
      await axios.delete(`${API_URL}/patients/${id}`);
      await this.sync();
      return true;
    } else {
      throw new Error('Cannot delete patient while offline in web mode');
    }
  }

  async uploadFile(patientId, file) {
    const online = await this.isOnline();
    
    if (this.isElectronEnv && !online) {
      const base64Data = await fileToBase64(file);
      const pendingUploads = (await this.storage.get('pendingUploads')) || [];
      pendingUploads.push({
        patientId,
        file: base64Data,
        name: file.name,
        type: file.type,
        size: file.size,
        addedAt: new Date().toISOString()
      });
      await this.storage.set('pendingUploads', pendingUploads);
      
      try {
        await window.electronAPI.saveLocalFile({
          patientId,
          filename: file.name,
          data: base64Data
        });
      } catch (e) {
        console.log('Failed to save to local file system:', e);
      }
      
      return { success: true, offline: true, pending: true, filename: file.name };
    }
    
    if (online) {
      const formData = new FormData();
      formData.append("ct_scan", file);
      
      const response = await axios.post(`${API_URL}/patients/${patientId}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      
      await this.updatePatient(patientId, { lastScan: response.data.file });
      return { success: true, file: response.data.file, offline: false };
    }
    
    throw new Error('Cannot upload while offline');
  }

  async processPendingUploads() {
    const pendingUploads = (await this.storage.get('pendingUploads')) || [];
    if (pendingUploads.length === 0) return;

    console.log(`Processing ${pendingUploads.length} pending uploads...`);
    const remainingUploads = [];

    for (const item of pendingUploads) {
      try {
        const response = await fetch(item.file);
        const blob = await response.blob();
        const file = new File([blob], item.name, { type: item.type });

        const formData = new FormData();
        formData.append("ct_scan", file);

        await axios.post(`${API_URL}/patients/${item.patientId}/upload`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });

        console.log(`Uploaded pending file: ${item.name}`);
      } catch (error) {
        console.error(`Failed to upload ${item.name}:`, error);
        remainingUploads.push(item);
      }
    }

    await this.storage.set('pendingUploads', remainingUploads);
  }

  async getSyncStatus() {
    const patients = await this.getLocalPatients();
    const pendingUploads = (await this.storage.get('pendingUploads')) || [];
    const pendingDeletions = (await this.storage.get('pendingDeletions')) || [];
    const lastSync = await this.getLastSync();
    
    return {
      totalPatients: patients.length,
      pendingSync: patients.filter(p => p.pendingSync).length,
      pendingUploads: pendingUploads.length,
      pendingDeletions: pendingDeletions.length,
      lastSync,
      isOnline: await this.isOnline(),
      isElectron: this.isElectronEnv
    };
  }

  async clearLocalData() {
    await this.storage.clear();
    this.notifyListeners({ type: 'cleared' });
  }

  destroy() {
    this.stopAutoSync();
    this.listeners = [];
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = error => reject(error);
  });
}

const syncEngine = new SyncEngine();
syncEngine.init().catch(console.error);

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    syncEngine.destroy();
  });
}

export default syncEngine;