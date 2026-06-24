// src/utils/syncManager.js
import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

class SyncManager {
  constructor() {
    this.isSyncing = false;
    this.syncCallbacks = [];
    this.isElectron = !!(window.electronAPI);
  }

  onSync(callback) {
    this.syncCallbacks.push(callback);
    return () => {
      this.syncCallbacks = this.syncCallbacks.filter(cb => cb !== callback);
    };
  }

  notify(type, data) {
    this.syncCallbacks.forEach(cb => {
      try {
        cb({ type, data, timestamp: new Date().toISOString() });
      } catch (e) {
        console.error('Sync callback error:', e);
      }
    });
  }

  async checkOnline() {
    try {
      await axios.get(`${API_URL}/health`, { timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }

  async syncWithServer() {
    if (this.isSyncing) return { success: false, message: 'Sync already in progress' };
    
    this.isSyncing = true;
    this.notify('sync-start', null);

    try {
      const online = await this.checkOnline();
      
      if (!online) {
        this.notify('offline', null);
        return { success: false, message: 'Offline - no connection' };
      }

      // Get local patients from Electron store
      let localPatients = [];
      if (this.isElectron && window.electronAPI) {
        localPatients = await window.electronAPI.storeGet('patients') || [];
      }

      // Get pending deletions
      let pendingDeletions = [];
      if (this.isElectron && window.electronAPI) {
        pendingDeletions = await window.electronAPI.storeGet('pendingDeletions') || [];
      }

      // Send to server
      const response = await axios.post(`${API_URL}/sync`, {
        patients: localPatients,
        deletions: pendingDeletions,
        lastSync: await this.getLastSync()
      });

      if (response.data.success) {
        // Update local patients with server data
        const mergedPatients = response.data.patients || [];
        
        if (this.isElectron && window.electronAPI) {
          await window.electronAPI.storeSet('patients', mergedPatients);
          await window.electronAPI.storeSet('pendingDeletions', []);
          await this.setLastSync(response.data.lastSync);
        }

        this.notify('sync-complete', {
          patients: mergedPatients,
          changes: response.data.changes || 0
        });

        return {
          success: true,
          patients: mergedPatients,
          changes: response.data.changes || 0
        };
      }

      return { success: false, message: 'Sync failed' };

    } catch (error) {
      console.error('Sync error:', error);
      this.notify('sync-error', { error: error.message });
      return { success: false, message: error.message };
    } finally {
      this.isSyncing = false;
    }
  }

  async getLastSync() {
    if (this.isElectron && window.electronAPI) {
      return await window.electronAPI.storeGet('lastSync') || '1970-01-01T00:00:00.000Z';
    }
    return localStorage.getItem('lastSync') || '1970-01-01T00:00:00.000Z';
  }

  async setLastSync(timestamp) {
    if (this.isElectron && window.electronAPI) {
      await window.electronAPI.storeSet('lastSync', timestamp);
    }
    localStorage.setItem('lastSync', timestamp);
  }

  async syncPendingPatient(patient) {
    if (!patient.pendingSync) return patient;

    try {
      const online = await this.checkOnline();
      if (!online) return patient;

      let response;
      if (patient._id.startsWith('local_')) {
        // Create new patient
        const { _id, pendingSync, synced, ...patientData } = patient;
        response = await axios.post(`${API_URL}/patients`, patientData);
      } else {
        // Update existing patient
        const { pendingSync, synced, ...patientData } = patient;
        response = await axios.put(`${API_URL}/patients/${patient._id}`, patientData);
      }

      const syncedPatient = {
        ...response.data,
        synced: true,
        pendingSync: false
      };

      // Update in Electron store
      if (this.isElectron && window.electronAPI) {
        const patients = await window.electronAPI.storeGet('patients') || [];
        const index = patients.findIndex(p => p._id === patient._id);
        if (index >= 0) {
          patients[index] = syncedPatient;
          await window.electronAPI.storeSet('patients', patients);
        }
      }

      return syncedPatient;
    } catch (error) {
      console.error('Failed to sync patient:', error);
      return patient;
    }
  }
}

export default new SyncManager();