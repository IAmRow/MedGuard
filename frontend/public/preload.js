const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // ==================== STORE (for credentials only) ====================
  storeGet: (key) => ipcRenderer.invoke('store-get', key),
  storeSet: (key, value) => ipcRenderer.invoke('store-set', key, value),
  storeDelete: (key) => ipcRenderer.invoke('store-delete', key),

  // ==================== PATIENT OPERATIONS ====================
  patientsGetAll: (args) => ipcRenderer.invoke('patients:getAll', args),
  patientGet: (id) => ipcRenderer.invoke('patients:get', id),
  patientSave: (patientData) => ipcRenderer.invoke('patients:save', patientData),
  patientSaveBulk: (patientsData) => ipcRenderer.invoke('patients:saveBulk', patientsData),
  patientDelete: (id) => ipcRenderer.invoke('patients:delete', id),
  patientRepair: () => ipcRenderer.invoke('patients:repair'),
  patientGetImages: (patientId) => ipcRenderer.invoke('patients:getImages', patientId),
  patientGetImage: (patientId, type) => ipcRenderer.invoke('patients:getImage', patientId, type),
  // NEW: Save image directly to SQLite
  patientSaveImage: (args) => ipcRenderer.invoke('save-image', args),

  // ==================== SYNC QUEUE ====================
  queueAdd: (payload) => ipcRenderer.invoke('queue:add', payload),
  queueGetPending: () => ipcRenderer.invoke('queue:getPending'),
  queueRemove: (opId) => ipcRenderer.invoke('queue:remove', opId),

  // ==================== SYNC STATUS ====================
  getSyncStatus: () => ipcRenderer.invoke('sync:getStatus'),
  syncTrigger: () => ipcRenderer.invoke('sync:trigger'),
  syncReset: () => ipcRenderer.invoke('sync:reset'),

  // ==================== FILE SYSTEM ====================
  saveLocalFile: (args) => ipcRenderer.invoke('save-local-file', args),
  getLocalFile: (args) => ipcRenderer.invoke('get-local-file', args),
  deleteLocalFile: (path) => ipcRenderer.invoke('delete-local-file', path),

  // ==================== NETWORK ====================
  isOnline: () => ipcRenderer.invoke('is-online'),
  checkOnline: () => ipcRenderer.invoke('check-online'),

  // ==================== SYSTEM ====================
  getUserDataPath: () => ipcRenderer.invoke('get-user-data-path'),
  getSystemInfo: () => ipcRenderer.invoke('get-system-info'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),

  // ==================== AUTO UPDATER ====================
  onUpdateAvailable: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('update-available', handler);
    return () => ipcRenderer.removeListener('update-available', handler);
  },
  onUpdateDownloaded: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('update-downloaded', handler);
    return () => ipcRenderer.removeListener('update-downloaded', handler);
  },
  restartApp: () => ipcRenderer.invoke('restart-app'),

  // ==================== EVENT LISTENERS ====================
  onNetworkStatus: (callback) => {
    const handler = (_, isOnline) => callback(isOnline);
    ipcRenderer.on('network-status', handler);
    return () => ipcRenderer.removeListener('network-status', handler);
  },

  onWindowFocus: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('window-focus', handler);
    return () => ipcRenderer.removeListener('window-focus', handler);
  },

  onSyncTrigger: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('sync-trigger', handler);
    return () => ipcRenderer.removeListener('sync-trigger', handler);
  },

  onServerUpdate: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('server-update', handler);
    return () => ipcRenderer.removeListener('server-update', handler);
  },

    removeAllListeners: () => {
    ['network-status', 'window-focus', 'sync-trigger', 'server-update', 'update-available', 'update-downloaded'].forEach(channel => {
      ipcRenderer.removeAllListeners(channel);
    });
  }
});

// Platform info
contextBridge.exposeInMainWorld('platform', {
  isElectron: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node
  }
});

console.log('✅ Preload script loaded with SQLite persistence');

