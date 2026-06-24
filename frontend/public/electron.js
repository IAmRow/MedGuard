const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs').promises;
const fsSync = require('fs');
const sqlite3 = require('better-sqlite3');
const Store = require('electron-store');
const os = require('os');
const dns = require('dns');
const https = require('https');
const { autoUpdater } = require('electron-updater');
const axios = require('axios');
const EventSource = require('eventsource');

// app.disableHardwareAcceleration(); // Re-enabled for faster rendering

// Handle high DPI displays
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.commandLine.appendSwitch('high-dpi-support', '1');

const store = new Store({
  name: 'medical-platform-data',
  clearInvalidConfig: true,
  defaults: {
    credentials: {},
    doctor: null,
    settings: {},
    lastSync: 0
  }
});

let mainWindow;
let db;
let onlineStatus = true;
let onlineCheckInterval = null;

// Tray and background sync variables
let tray = null;
let backgroundSyncInterval = null;
let sseClient = null;
let isQuitting = false;


dns.setDefaultResultOrder('ipv4first');  // Add this at the very top of electron.js
const DOWNLOAD_TIMEOUT = 30000;
const API_URL = process.env.API_URL || "http://localhost:5000";

// --- CLEAN DATA HELPER ---
const cleanDataForSync = (data) => {
  if (!data) return data;
  const cleaned = { ...data };
  
  const isLocalPath = (path) => {
    if (!path) return false;
    const s = String(path).toLowerCase();
    return s.startsWith('files/') || s.startsWith('files\\') || s.startsWith('local-file://');
  };

  if (cleaned.lastScan && isLocalPath(cleaned.lastScan)) {
    delete cleaned.lastScan;
  }
  
  if (cleaned.aiResults) {
    const ai = { ...cleaned.aiResults };
    // Legacy image fields: strip local-only paths before sending to server
    ['result2dImage', 'result25dImage', 'resultEnsembleImage'].forEach(field => {
      if (ai[field] && isLocalPath(ai[field])) {
        delete ai[field];
      }
    });
    // DICOM: dicomSlices JSON is safe to sync (no local paths inside)
    // framesDir is a relative server path — keep it as-is
    cleaned.aiResults = ai;
  }
  
  return cleaned;
};


// ==================== SSE LISTENER (Web -> Electron Real-time) ====================
function startSSEListener() {
  if (sseClient) {
    sseClient.close();
    sseClient = null;
  }

  if (!onlineStatus) {
    console.log('[SSE] Offline, will retry when online');
    return;
  }

  try {
    const DEVICE_ID = `electron_${os.hostname()}`;
    const url = `${API_URL}/api/events?deviceId=${DEVICE_ID}`;
    sseClient = new EventSource(url);

    sseClient.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data);
        console.log('[SSE] Received:', data.type, data.patientId || '');

        if (data.type === 'patient_updated') {
          // Only update EXISTING patients — do NOT add new portal registrations to doctor home
          await fetchAndUpdatePatient(data.patientId);
          notifyRenderer('server-update', data);
        } else if (data.type === 'patient_created') {
          // Fetch the patient first to check its status
          try {
            const resp = await axios.get(`${API_URL}/patients/${data.patientId}`, { timeout: 8000 });
            const newPatient = resp.data;
            const status = newPatient?.status || 'active';
            if (status !== 'pending') {
              // Doctor-created patient (web or another desktop) — add to SQLite
              await mergeAndSavePatient(newPatient, 'sse-created');
              console.log('[SSE] New patient saved to SQLite:', data.patientId);
              notifyRenderer('server-update', { type: 'patient_updated', patientId: data.patientId });
            } else {
              // Portal registration — notify secretary only, don't show in doctor home
              console.log('[SSE] Portal patient registered, NOT adding to doctor home:', data.patientId);
              notifyRenderer('server-update', data);
            }
          } catch (err) {
            console.warn('[SSE] Could not fetch new patient:', err.message);
          }
        } else if (data.type === 'patient_deleted') {
          deleteLocalPatient(data.patientId, false);
          notifyRenderer('server-update', data);
        } else if (data.type === 'sync_completed') {
          notifyRenderer('server-update', { type: 'sync_completed' });
        }
      } catch (err) {
        console.error('[SSE] Parse error:', err);
      }
    };

    sseClient.onerror = (err) => {
      console.warn('[SSE] Connection lost, retrying in 5s...');
      sseClient.close();
      setTimeout(startSSEListener, 5000);
    };

    sseClient.onopen = () => {
      console.log('[SSE] Connected as', DEVICE_ID);
    };

  } catch (err) {
    console.error('[SSE] Failed to start:', err);
    setTimeout(startSSEListener, 10000);
  }
}

// Helper to notify renderer
function notifyRenderer(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

// Helper to fetch and update single patient
async function fetchAndUpdatePatient(patientId) {
  try {
    const response = await axios.get(`${API_URL}/patients/${patientId}`, { timeout: 10000 });
    const patient = response.data;
    
    // Download AI result images if needed (legacy image patients only)
    if (patient.aiResults && !patient.aiResults.isDicom) {
      const aiImages = [
        { field: 'result2dImage', type: 'ai_2d' },
        { field: 'result25dImage', type: 'ai_25d' },
        { field: 'resultEnsembleImage', type: 'ai_ensemble' }
      ];
      for (const { field, type } of aiImages) {
        const imageUrl = patient.aiResults[field];
        if (imageUrl && !imageUrl.startsWith('files/')) {
          console.log(`[FETCH] Downloading ${type} image for ${patientId}`);
          const localPath = await downloadAndSaveImage(patientId, imageUrl, type);
          if (localPath) {
            patient.aiResults[field] = localPath;
            console.log(`[FETCH] Saved ${type} to ${localPath}`);
          }
        }
      }
    } else if (patient.aiResults?.isDicom) {
      // DICOM: frames live on server, fetch and cache all of them offline for scrolling
      console.log(`[FETCH] DICOM patient ${patientId}: ${patient.aiResults.totalSlices} slices. Starting offline caching...`);
      await downloadAndSaveDicomFrames(patientId, patient.aiResults.totalSlices);
    }
    
    // Also download scan if needed
    if (patient.lastScan && !patient.lastScan.startsWith('files/')) {
      const scanPath = await downloadAndSaveImage(patientId, patient.lastScan, 'scan');
      if (scanPath) patient.lastScan = scanPath;
    }
    
    await mergeAndSavePatient(patient, 'server');
    return true;
  } catch (err) {
    console.error(`[FETCH] Failed to get ${patientId}:`, err.message);
    return false;
  }
}


// ==================== HELPER: NORMALIZE AGE ====================
function normalizeAge(age) {
  if (!age) return '';
  const match = String(age).match(/(\d+)\s*(year|month|week|day)?s?/i);
  if (!match) return String(age).toLowerCase().trim();
  const value = parseInt(match[1]);
  const unit = (match[2] || 'year').toLowerCase();
  return `${value} ${unit}${value !== 1 ? 's' : ''}`;
}

// ==================== SYNC LOCK HELPERS ====================
let syncInProgressFlag = false;
let syncLockTime = null;

function acquireSyncLock() {
  if (syncInProgressFlag) {
    const now = Date.now();
    if (syncLockTime && now - syncLockTime > 120000) {
      console.warn('[Sync] Force releasing stuck sync lock');
      syncInProgressFlag = false;
    } else {
      return false;
    }
  }
  syncInProgressFlag = true;
  syncLockTime = Date.now();
  return true;
}

function releaseSyncLock() {
  syncInProgressFlag = false;
  syncLockTime = null;
}

// ==================== FILE HANDLING HELPERS ====================
// --- RE-ASSOCIATE FILE ---
  ipcMain.handle('file-reassociate', async (event, { patientId, oldFilename, newFilename, type = 'scan' }) => {
    try {
      if (!patientId || !oldFilename || !newFilename) return { success: false, error: 'Missing parameters' };
      
      const userDataPath = app.getPath('userData');
      const filesDir = path.join(userDataPath, 'files', type, patientId);
      
      const oldPath = path.join(filesDir, oldFilename);
      const newPath = path.join(filesDir, newFilename);
      
      console.log(`[File] Reassociating ${oldFilename} -> ${newFilename} for patient ${patientId}`);
      
      if (fsSync.existsSync(oldPath)) {
        await fs.rename(oldPath, newPath);
      }

      db.prepare(`
        UPDATE files 
        SET filename = ?, file_path = ? 
        WHERE patient_id = ? AND filename = ?
      `).run(
        newFilename, 
        path.join('files', type, patientId, newFilename), 
        patientId, 
        oldFilename
      );
        
      return { success: true };
    } catch (err) {
      console.error('[file-reassociate]', err);
      return { success: false, error: err.message };
    }
  });

// ==================== SYNC OFFLINE PATIENTS (FIXED) ====================
async function syncOfflinePatients() {
  if (!onlineStatus) {
    console.log('[SYNC] Offline, skipping syncOfflinePatients');
    return 0;
  }
  
  if (!acquireSyncLock()) {
    console.log('[SYNC] Locked, skipping syncOfflinePatients');
    return 0;
  }

  console.log('[SYNC] Starting offline patient sync...');
  let syncCount = 0;

  try {
    // Get pending CREATE operations directly from DB
    let pendingCreates = new Set();
    try {
      const pendingRows = db.prepare(`
        SELECT patient_id FROM pending_operations WHERE operation_type = 'create'
      `).all();
      pendingCreates = new Set(pendingRows.map(r => r.patient_id));
    } catch (e) {
      console.warn('Could not get pending creates:', e);
    }

    const pendingPatients = db.prepare(`
      SELECT * FROM patients 
      WHERE pending_sync = 1 AND (server_id IS NULL OR server_id = '')
    `).all();

    console.log(`[SYNC] Found ${pendingPatients.length} patients to sync`);

    for (const row of pendingPatients) {
      const localPatient = JSON.parse(row.data);
      const localId = row.id;
      
      if (pendingCreates.has(localId)) {
        console.log(`[SYNC] Skipping ${localId} - already has pending CREATE in queue`);
        continue;
      }

      try {
        if (row.server_id && !row.server_id.startsWith('local_')) {
          console.log(`[SYNC] Patient ${localId} already linked, cleaning up`);
          db.prepare('UPDATE patients SET pending_sync = 0 WHERE id = ?').run(localId);
          continue;
        }

        const normalizedAge = normalizeAge(localPatient.age);
        const response = await axios.get(`${API_URL}/patients?limit=10000`, { timeout: 15000 });
        const serverPatients = Array.isArray(response.data) ? response.data : (response.data.patients || []);
        
        const existingServerPatient = serverPatients.find(p => {
          const serverAge = normalizeAge(p.age);
          return p.name === localPatient.name && 
                 serverAge === normalizedAge && 
                 p.gender === localPatient.gender;
        });

        if (existingServerPatient) {
          console.log(`[SYNC] Found existing server patient ${existingServerPatient._id}, linking...`);
          db.prepare('DELETE FROM patients WHERE id = ?').run(localId);
          const serverPatient = {
            ...existingServerPatient,
            _lastModified: Date.now(),
            _syncPending: false,
            pending_sync: 0,
            synced: 1,
            server_id: existingServerPatient._id || existingServerPatient.id
          };
          savePatientToDB(serverPatient);
          syncCount++;
          continue;
        }

        console.log(`[SYNC] Queueing CREATE for ${localId} (${localPatient.name})`);
        
        // Direct insert into pending_operations
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO pending_operations (patient_id, operation_type, data, created_at)
          VALUES (?, ?, ?, ?)
        `).run(localId, 'create', JSON.stringify({
          name: localPatient.name,
          age: localPatient.age,
          ageValue: localPatient.ageValue,
          ageUnit: localPatient.ageUnit,
          gender: localPatient.gender,
          comorbidities: localPatient.comorbidities || [],
          doctorNotes: localPatient.doctorNotes,
          visitHistory: localPatient.visitHistory,
          ctResults: localPatient.ctResults,
          aiResults: localPatient.aiResults,
          lastScan: localPatient.lastScan,
          createdAt: localPatient.createdAt
        }), now);
        
        pendingCreates.add(localId);
      } catch (err) {
        console.error(`[SYNC] Failed to process ${localId}:`, err.message);
      }
    }

    console.log(`[SYNC] Queued ${syncCount} patients for creation`);
   await processPendingOperations();
    
  } catch (err) {
    console.error('[SYNC] syncOfflinePatients failed:', err);
  } finally {
    releaseSyncLock();
  }
  
  return syncCount;
}

// Helper to delete local patient
function deleteLocalPatient(patientId, syncToServer = true) {
  try {
    // Find actual target ID if patientId is a server_id
    let targetId = patientId;
    try {
      const row = db.prepare('SELECT id FROM patients WHERE id = ? OR server_id = ?').get(patientId, patientId);
      if (row) targetId = row.id;
    } catch (e) {}

    // Record deletion for sync
    db.prepare(`INSERT OR REPLACE INTO deleted_patients (patient_id, deleted_at, synced) VALUES (?, ?, ?)`)
      .run(targetId, new Date().toISOString(), syncToServer ? 0 : 1);
      
    // If patientId is a server_id, also insert it into deleted_patients just to be safe
    if (targetId !== patientId) {
      db.prepare(`INSERT OR REPLACE INTO deleted_patients (patient_id, deleted_at, synced) VALUES (?, ?, ?)`)
        .run(patientId, new Date().toISOString(), syncToServer ? 0 : 1);
    }

    db.prepare('DELETE FROM patients WHERE id = ? OR server_id = ?').run(targetId, targetId);
    db.prepare('DELETE FROM patients WHERE id = ? OR server_id = ?').run(patientId, patientId);
    db.prepare('DELETE FROM pending_operations WHERE patient_id = ?').run(targetId);
    db.prepare('DELETE FROM pending_operations WHERE patient_id = ?').run(patientId);
    
    if (syncToServer && onlineStatus) {
      performSync();
    }
    return true;
  } catch (err) {
    console.error('[DELETE] Failed:', err);
    return false;
  }
}

// ==================== BACKUP SYSTEM ====================
function createBackup() {
  try {
    const userData = app.getPath('userData');
    const today = new Date().toISOString().split('T')[0];
    const backupDir = path.join(userData, 'backups', today);
    fsSync.mkdirSync(backupDir, { recursive: true });
    
    const dbPath = path.join(userData, 'medical_data', 'medical.db');
    if (fsSync.existsSync(dbPath)) {
      fsSync.copyFileSync(dbPath, path.join(backupDir, 'medical.db'));
    }
    
    const filesDir = path.join(userData, 'files');
    if (fsSync.existsSync(filesDir)) {
      fsSync.cpSync(filesDir, path.join(backupDir, 'files'), { recursive: true });
    }
    
    console.log(`✅ Backup created: ${backupDir}`);
    cleanupOldBackups(userData);
  } catch (err) {
    console.error('❌ Backup failed:', err);
  }
}

function cleanupOldBackups(userData) {
  const backupsDir = path.join(userData, 'backups');
  if (!fsSync.existsSync(backupsDir)) return;
  const now = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  fsSync.readdirSync(backupsDir).forEach(dir => {
    const dirPath = path.join(backupsDir, dir);
    const stat = fsSync.statSync(dirPath);
    if (stat.isDirectory() && (now - stat.mtimeMs > thirtyDaysMs)) {
      fsSync.rmSync(dirPath, { recursive: true, force: true });
      console.log(`🗑️ Removed old backup: ${dir}`);
    }
  });
}

// ==================== DELETION LOGGING ====================
function logDeletion(patientId, patientName = 'unknown') {
    try {
    const userData = app.getPath('userData');
    const logPath = path.join(userData, 'deletions.log');
    const entry = `${new Date().toISOString()} | Deleted patient ${patientId} (${patientName})\n`;
    fsSync.appendFileSync(logPath, entry);
  } catch (err) {
    console.error('Failed to log deletion:', err);
  }
}

// ==================== DATABASE INITIALIZATION ====================
// In electron.js - Fix initDatabase function
function initDatabase() {
  try {
    const userDataPath = app.getPath('userData');
    console.log('📁 User data path:', userDataPath);

    const dbPath = path.join(userDataPath, 'medical.db');
    console.log('📁 Database path:', dbPath);

    const dbDir = path.dirname(dbPath);
    fs.mkdir(dbDir, { recursive: true }).catch(console.error);

    db = new sqlite3(dbPath, {
      verbose: null, // Disable verbose logging for performance
      fileMustExist: false,
      timeout: 10000
    });
    
    // Performance Pragmas
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    db.pragma('cache_size = 5000'); // Increase cache to ~20MB (assuming 4KB pages)
    db.pragma('temp_store = MEMORY');
    db.pragma('mmap_size = 268435456'); // 256MB for memory mapping
    
    // Check if table exists first
    const tableExists = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='patients'"
    ).get();
    
    if (tableExists) {
      // Check and add missing columns to patients table
      const columns = db.prepare("PRAGMA table_info(patients)").all();
      const columnNames = columns.map(c => c.name);
      
      const migrationQueries = [
        { col: '_lastModified', sql: "ALTER TABLE patients ADD COLUMN _lastModified INTEGER DEFAULT 0" },
        { col: 'synced', sql: "ALTER TABLE patients ADD COLUMN synced INTEGER DEFAULT 0" },
        { col: 'server_id', sql: "ALTER TABLE patients ADD COLUMN server_id TEXT" },
        { col: 'pending_sync', sql: "ALTER TABLE patients ADD COLUMN pending_sync INTEGER DEFAULT 0" },
        { col: 'status', sql: "ALTER TABLE patients ADD COLUMN status TEXT DEFAULT 'active'" }
      ];

      for (const m of migrationQueries) {
        if (!columnNames.includes(m.col)) {
          try {
            db.exec(m.sql);
            console.log(`✅ Migration (patients): Added column ${m.col}`);
          } catch (e) {
            console.warn(`⚠️ Migration failed for patients.${m.col}:`, e.message);
          }
        }
      }

      // 🔄 Migration for deleted_patients (add synced column if missing)
      const delColumns = db.prepare("PRAGMA table_info(deleted_patients)").all();
      const delColumnNames = delColumns.map(c => c.name);
      if (!delColumnNames.includes('synced')) {
        try {
          db.exec("ALTER TABLE deleted_patients ADD COLUMN synced INTEGER DEFAULT 0");
          console.log(`✅ Migration (deleted_patients): Added column synced`);
        } catch (e) {
          console.warn(`⚠️ Migration failed for deleted_patients.synced:`, e.message);
        }
      }
    }
    
      // 🔄 Migration for images (add synced column if missing)
      const imgColumns = db.prepare("PRAGMA table_info(images)").all();
      const imgColumnNames = imgColumns.map(c => c.name);
      if (!imgColumnNames.includes('synced')) {
        try {
          db.exec("ALTER TABLE images ADD COLUMN synced INTEGER DEFAULT 0");
          console.log(`✅ Migration (images): Added column synced`);
        } catch (e) {
          console.warn(`⚠️ Migration failed for images.synced:`, e.message);
        }
      }

      // 🔄 Migration for files (add synced column if missing)
      const fileColumns = db.prepare("PRAGMA table_info(files)").all();
      const fileColumnNames = fileColumns.map(c => c.name);
      if (!fileColumnNames.includes('synced')) {
        try {
          db.exec("ALTER TABLE files ADD COLUMN synced INTEGER DEFAULT 0");
          console.log(`✅ Migration (files): Added column synced`);
        } catch (e) {
          console.warn(`⚠️ Migration failed for files.synced:`, e.message);
        }
      }
    // Now create tables if they don't exist
    db.exec(`
      PRAGMA foreign_keys = ON;
      
      CREATE TABLE IF NOT EXISTS patients (
        id              TEXT PRIMARY KEY,
        data            TEXT NOT NULL,
        created_at      TEXT NOT NULL,
        updated_at      TEXT NOT NULL,
        pending_sync    INTEGER DEFAULT 0,
        synced          INTEGER DEFAULT 0,
        server_id       TEXT,
        last_scan       TEXT,
        status          TEXT DEFAULT 'active'
      );
      
      CREATE TABLE IF NOT EXISTS pending_operations (
        op_id           INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id      TEXT NOT NULL,
        operation_type  TEXT NOT NULL,
        data            TEXT NOT NULL,
        created_at      TEXT NOT NULL,
        attempts        INTEGER DEFAULT 0,
        FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
      );
      
      CREATE TABLE IF NOT EXISTS images (
        image_id        TEXT PRIMARY KEY,
        patient_id      TEXT NOT NULL,
        filename        TEXT NOT NULL,
        data            TEXT NOT NULL,
        type            TEXT NOT NULL,
        created_at      TEXT NOT NULL,
        synced          INTEGER DEFAULT 0,
        FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
      );
      
      CREATE TABLE IF NOT EXISTS files (
        file_id         TEXT PRIMARY KEY,
        patient_id      TEXT NOT NULL,
        filename        TEXT NOT NULL,
        file_path       TEXT NOT NULL,
        mime_type       TEXT NOT NULL,
        size            INTEGER NOT NULL,
        created_at      TEXT NOT NULL,
        pending_upload  INTEGER DEFAULT 0,
        synced          INTEGER DEFAULT 0,
        FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
      );
      
      CREATE TABLE IF NOT EXISTS deleted_patients (
        patient_id      TEXT PRIMARY KEY,
        deleted_at      TEXT NOT NULL,
        patient_name    TEXT,
        synced          INTEGER DEFAULT 0
      );
      
      CREATE INDEX IF NOT EXISTS idx_patients_pending ON patients(pending_sync);
      CREATE INDEX IF NOT EXISTS idx_patients_server ON patients(server_id);
      CREATE INDEX IF NOT EXISTS idx_images_patient ON images(patient_id);
      CREATE INDEX IF NOT EXISTS idx_deleted_patients ON deleted_patients(patient_id);
    `);

    console.log('✅ SQLite database initialized at:', dbPath);
    
    // --- CLEANUP REDUNDANT LOCAL RECORDS ---
    try {
      // Find local_ IDs that have been linked to a server_id which now exists as its own record
      // This can happen if sync finished but the local-to-server ID swap failed mid-way
      const redundantLocal = db.prepare(`
        SELECT p1.id 
        FROM patients p1 
        JOIN patients p2 ON p1.server_id = p2.id 
        WHERE p1.id LIKE 'local_%' AND p2.id NOT LIKE 'local_%'
      `).all();
      
      if (redundantLocal.length > 0) {
        console.log(`🧹 Found ${redundantLocal.length} redundant local records, cleaning up...`);
        const deleteStmt = db.prepare('DELETE FROM patients WHERE id = ?');
        const deleteOps = db.prepare('DELETE FROM pending_operations WHERE patient_id = ?');
        
        db.transaction(() => {
          for (const r of redundantLocal) {
            deleteStmt.run(r.id);
            deleteOps.run(r.id);
          }
        })();
        console.log('✅ Redundant records removed.');
      }
    } catch (e) {
      console.warn('⚠️ Cleanup failed:', e.message);
    }

    return true;

  } catch (error) {
    console.error('❌ Database initialization failed:', error);
    return false;
  }
}

// ==================== FILE STORAGE SETUP ====================
async function ensureDirectories() {
  const userDataPath = app.getPath('userData');
  const dirs = [
    path.join(userDataPath, 'files', 'images'),
    path.join(userDataPath, 'files', 'scan'),
    path.join(userDataPath, 'files', 'ai_results')
  ];
  
  for (const dir of dirs) {
    try {
      await fs.mkdir(dir, { recursive: true });
      console.log('✅ Created directory:', dir);
    } catch (error) {
      console.error('❌ Failed to create directory:', dir, error);
    }
  }
}

// ==================== ONLINE STATUS CHECKING ====================
async function checkOnlineStatus() {
  return new Promise((resolve) => {
    dns.lookup('google.com', (err) => {
      if (!err) return resolve(true);
      const req = https.get('https://www.google.com/generate_204', { timeout: 3000 }, (res) => {
        resolve(res.statusCode === 204 || res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    });
  });
}

function startOnlineMonitoring() {
  checkOnlineStatus().then(status => {
    onlineStatus = status;
    notifyOnlineStatus(status);
  });

  onlineCheckInterval = setInterval(async () => {
    const newStatus = await checkOnlineStatus();
    if (newStatus !== onlineStatus) {
      onlineStatus = newStatus;
      console.log(`🌐 Network changed: ${newStatus ? 'ONLINE' : 'OFFLINE'}`);
      notifyOnlineStatus(newStatus);
      
      if (newStatus && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('sync-trigger');
        // Also perform background sync immediately in main process
        performSync().catch(console.error);
      }
    }
  }, 5000);
}

function notifyOnlineStatus(isOnline) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('network-status', isOnline);
  }
}

// ==================== WINDOW CREATION ====================
async function createWindow() {
  await ensureDirectories();
  
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1200,
    minHeight: 700,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      allowRunningInsecureContent: false,
      experimentalFeatures: false
    },
    icon: path.join(__dirname, 'favicon.ico'),
    show: false,
    backgroundColor: '#0a0a0f', // Match Galaxy/Dark theme to prevent white flash
    paintWhenInitiallyHidden: true
  });

  const isDev = !app.isPackaged;
  
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    const buildPath = path.join(__dirname, 'build', 'index.html');
    mainWindow.loadFile(buildPath).catch(() => {
      mainWindow.loadFile(path.join(__dirname, '../build/index.html'));
    });
  }

  mainWindow.once('ready-to-show', () => {
    if (!isDev) {
      mainWindow.maximize();
    }
    // Small delay to ensure maximize and render are stable
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
      }
    }, 100);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.on('focus', () => {
    if (mainWindow) mainWindow.webContents.send('window-focus');
  });

  startOnlineMonitoring();
  
  if (!isDev) {
    autoUpdater.checkForUpdatesAndNotify();
  }

  // TRIGGER INITIAL SYNC IMMEDIATELY
  setTimeout(() => {
    if (onlineStatus) {
      console.log('[Init] Triggering initial synchronization...');
      performSync().catch(err => console.error('[InitSync] Failed:', err));
    }
  }, 1000);

  // PERIODIC SYNC (Every 30 seconds)
  backgroundSyncInterval = setInterval(() => {
    if (onlineStatus) {
      console.log('[Background] Periodic sync trigger...');
      performSync().catch(err => console.error('[BackgroundSync] Failed:', err));
    }
  }, 30000);
}

// ==================== TRAY CREATION ====================
function createTray() {
  let trayIcon;
  const possiblePaths = [
    path.join(__dirname, 'icon.png'),
    path.join(__dirname, 'favicon.ico'),
    path.join(__dirname, 'build', 'icon.png')
  ];
  for (const p of possiblePaths) {
    if (fsSync.existsSync(p)) {
      trayIcon = p;
      break;
    }
  }
  if (!trayIcon) {
    const emptyImg = nativeImage.createEmpty();
    tray = new Tray(emptyImg);
    console.warn('No tray icon found, using empty image');
  } else {
    tray = new Tray(trayIcon);
  }
  
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Show App', click: () => mainWindow.show() },
    { label: 'Sync Now', click: () => performSync() },
    { label: 'Quit', click: () => { isQuitting = true; app.quit(); } }
  ]);
  if (tray) {
    tray.setToolTip('Medical Platform');
    tray.setContextMenu(contextMenu);
    tray.on('click', () => mainWindow.show());
  }
}

// ==================== BACKGROUND SYNC HELPERS ====================
function savePatientToDB(patientData) {
  try {
    const id = patientData.id || patientData._id;
    if (!id) throw new Error('Patient ID is required');

    const now = new Date().toISOString();
    const modTime = patientData._lastModified || Date.now();
    
    const { 
      _id, _createdAt, _updatedAt, _pendingSync, _synced, 
      _conflictResolved, ...cleanData 
    } = patientData;
    
    const jsonData = JSON.stringify(cleanData);

    const exists = db.prepare('SELECT 1 FROM patients WHERE id = ?').get(id);

    if (exists) {
      db.prepare(`
        UPDATE patients 
        SET data = ?, updated_at = ?, _lastModified = ?, pending_sync = ?, synced = ?, server_id = ?, last_scan = ?, status = ?
        WHERE id = ?
      `).run(
        jsonData, 
        now, 
        modTime,
        patientData.pending_sync ? 1 : 0, 
        patientData.synced ? 1 : 0,
        patientData.server_id || (id.startsWith('local_') ? null : id),
        patientData.lastScan || null,
        patientData.status || 'active',
        id
      );
    } else {
      db.prepare(`
        INSERT INTO patients (id, data, created_at, updated_at, _lastModified, pending_sync, synced, server_id, last_scan, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, 
        jsonData, 
        now, 
        now, 
        modTime,
        patientData.pending_sync ? 1 : 0, 
        patientData.synced ? 1 : 0, 
        patientData.server_id || (id.startsWith('local_') ? null : id),
        patientData.lastScan || null,
        patientData.status || 'active'
      );
    }

    return { success: true, id, _lastModified: modTime };
  } catch (error) {
    console.error('Error saving patient to DB:', error);
    return { success: false, error: error.message };
  }
}

async function saveLocalFileHandler({ patientId, filename, data, type = 'image' }) {
  try {
    if (!db || !db.open) {
        console.warn('[save-local-file] Database not open, skipping.');
        return { success: false, error: 'Database not open' };
    }
    const userDataPath = app.getPath('userData');
    const filesDir = path.join(userDataPath, 'files', type, patientId);
    await fs.mkdir(filesDir, { recursive: true });
    
    const filePath = path.join(filesDir, filename);
    
    let fileData = data;
    if (data.includes(',')) {
      fileData = data.split(',')[1];
    }
    
    await fs.writeFile(filePath, fileData, 'base64');
    
    // Check if patient exists before inserting file record (FK constraint)
    const patientExists = db.prepare('SELECT 1 FROM patients WHERE id = ?').get(patientId);
    if (!patientExists) {
      console.warn(`[save-local-file] Skipping DB record: Patient ${patientId} not found in SQLite yet.`);
      return {
        success: true,
        warning: 'Patient record missing from DB, file saved to disk only',
        path: path.join('files', type, patientId, filename),
        fullPath: filePath,
        filename
      };
    }
    
    const fileId = `${patientId}_${Date.now()}`;
    const stats = await fs.stat(filePath);
    
    db.prepare(`
      INSERT OR REPLACE INTO files (file_id, patient_id, filename, file_path, mime_type, size, created_at, pending_upload, synced)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0)
    `).run(
      fileId,
      patientId,
      filename,
      path.join('files', type, patientId, filename),
      'image/png',
      stats.size,
      new Date().toISOString()
    );
    
    return {
      success: true,
      fileId,
      path: path.join('files', type, patientId, filename),
      fullPath: filePath,
      filename
    };
  } catch (err) {
    console.error('[save-local-file]', err);
    return { success: false, error: err.message };
  }
}

async function downloadAndSaveImage(patientId, imageUrl, type) {
  try {
    if (!imageUrl || imageUrl.startsWith('files/')) return null;
    
    let fullUrl = imageUrl;
    if (!imageUrl.startsWith('http')) {
      const cleanPath = imageUrl.replace(/^uploads\//, '');
      fullUrl = `${API_URL}/uploads/${cleanPath}`;
    }
    
    const response = await axios.get(fullUrl, { responseType: 'arraybuffer', timeout: 15000 });
    const base64 = Buffer.from(response.data, 'binary').toString('base64');
    const mimeType = response.headers['content-type'] || 'image/png';
    const dataUrl = `data:${mimeType};base64,${base64}`;
    
    const urlParts = fullUrl.split('/');
    const filename = urlParts[urlParts.length - 1] || `image_${Date.now()}.png`;
    
    const result = await saveLocalFileHandler({ patientId, filename, data: dataUrl, type });
    return result.path;
  } catch (err) {
    console.error(`[Main] Failed to download image for ${patientId}:`, err.message);
    return null;
  }
}

async function downloadAndSaveDicomFrames(patientId, totalSlices) {
  try {
    const numSlices = parseInt(totalSlices, 10) || 0;
    if (numSlices <= 0) return true;
    console.log(`[Main] Starting local caching of ${numSlices} DICOM frames for patient ${patientId}...`);
    for (let i = 0; i < numSlices; i++) {
      const filename = `frame_${String(i).padStart(4, '0')}.jpg`;
      const url = `${API_URL}/ai/dicom-frame/${patientId}/${i}`;
      try {
        const response = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000 });
        const base64 = Buffer.from(response.data, 'binary').toString('base64');
        const dataUrl = `data:image/jpeg;base64,${base64}`;
        await saveLocalFileHandler({ patientId, filename, data: dataUrl, type: 'dicom_frames' });
      } catch (err) {
        console.warn(`[Main] Failed to download DICOM frame ${i} for ${patientId}:`, err.message);
      }
    }
    console.log(`[Main] Completed DICOM frame caching for ${patientId}`);
    return true;
  } catch (err) {
    console.error(`[Main] Failed to download DICOM frames for ${patientId}:`, err.message);
    return false;
  }
}

async function downloadMissingImages(patient) {
  const id = patient._id || patient.id;
  if (!id) return;
  
  if (patient.lastScan && !patient.lastScan.startsWith('files/')) {
    await downloadAndSaveImage(id, patient.lastScan, 'scan');
  }
  
  if (patient.aiResults) {
    // DICOM patients: cache all DICOM frame JPEGs offline
    if (patient.aiResults.isDicom) {
      console.log(`[CACHE] DICOM patient, downloading all frames offline`);
      await downloadAndSaveDicomFrames(id, patient.aiResults.totalSlices);
      return;
    }
    // Legacy image patients: download result PNGs
    const images = [
      { field: 'result2dImage', type: 'ai_2d' },
      { field: 'result25dImage', type: 'ai_25d' },
      { field: 'resultEnsembleImage', type: 'ai_ensemble' }
    ];
    for (const { field, type } of images) {
      const url = patient.aiResults[field];
      if (url && !url.startsWith('files/')) {
        await downloadAndSaveImage(id, url, type);
      }
    }
  }
}

async function processPatient(serverPatient) {
  const id = serverPatient._id || serverPatient.id;
  if (!id) return;

  let localPatient = null;
  try {
    const row = db.prepare('SELECT data FROM patients WHERE id = ?').get(id);
    if (row) localPatient = JSON.parse(row.data);
  } catch (err) {
    console.error('Error loading local patient:', err);
  }

  let modifiedPatient = { ...serverPatient };
  let updated = false;

  const isLocalPath = (url) => url && url.startsWith('files/');

  const getLocalPath = (field, type) => {
    if (localPatient) {
      if (field === 'lastScan' && localPatient.lastScan && isLocalPath(localPatient.lastScan))
        return localPatient.lastScan;
      if (localPatient.aiResults && localPatient.aiResults[type] && isLocalPath(localPatient.aiResults[type]))
        return localPatient.aiResults[type];
    }
    return null;
  };

  if (modifiedPatient.lastScan && !isLocalPath(modifiedPatient.lastScan)) {
    const existingLocal = getLocalPath('lastScan', 'scan');
    if (existingLocal) {
      modifiedPatient.lastScan = existingLocal;
      updated = true;
    } else {
      const localPath = await downloadAndSaveImage(id, modifiedPatient.lastScan, 'scan');
      if (localPath) {
        modifiedPatient.lastScan = localPath;
        updated = true;
      }
    }
  }

  if (modifiedPatient.aiResults) {
    // DICOM: download and cache all frame images offline
    if (modifiedPatient.aiResults.isDicom) {
      console.log(`[PROCESS] DICOM patient, caching frames offline`);
      await downloadAndSaveDicomFrames(id, modifiedPatient.aiResults.totalSlices);
    } else {
      // Legacy image patients: download and localize result images
      const types = [
        { field: 'result2dImage', type: 'ai_2d' },
        { field: 'result25dImage', type: 'ai_25d' },
        { field: 'resultEnsembleImage', type: 'ai_ensemble' }
      ];
      for (const { field, type } of types) {
        const url = modifiedPatient.aiResults[field];
        if (url && !isLocalPath(url)) {
          const existingLocal = getLocalPath(field, type);
          if (existingLocal) {
            modifiedPatient.aiResults[field] = existingLocal;
            updated = true;
          } else {
            const localPath = await downloadAndSaveImage(id, url, type);
            if (localPath) {
              modifiedPatient.aiResults[field] = localPath;
              updated = true;
            }
          }
        }
      }
    }
  }

  await mergeAndSavePatient(modifiedPatient, 'server');
}

async function fetchPatientsFromAPI() {
  try {
    const response = await axios.get(`${API_URL}/patients?limit=10000`, { timeout: 15000 });
    return Array.isArray(response.data) ? response.data : (response.data.patients || []);
  } catch (err) {
    console.error('[Main] API fetch failed:', err.message);
    return [];
  }
}

// ==================== PATIENT MERGE WITH CONFLICT RESOLUTION ====================
function mergeAndSavePatient(serverPatient, source = 'server') {
  const id = serverPatient._id || serverPatient.id;
  if (!id) return false;

  let localPatient = null;
  let localMeta = null;
  try {
    const row = db.prepare('SELECT data, updated_at, pending_sync, _lastModified FROM patients WHERE id = ?').get(id);
    if (row) {
      localPatient = JSON.parse(row.data);
      localMeta = row;
    }
  } catch (err) {
    console.error('[MERGE] Error loading local patient:', err);
  }

  if (!localPatient) {
    // CRITICAL FIX: Strip any stale server_id from the server patient data.
    // MongoDB docs can carry stale server_id fields from old sync operations.
    // Always set server_id to the patient's own _id to avoid false-positive deletions.
    const { server_id: _staleServerId, ...cleanServerData } = serverPatient;
    const toSave = {
      ...cleanServerData,
      server_id: id, // Always use the patient's own MongoDB _id as server_id
      _syncPending: false,
      pendingSync: false,
      pending_sync: 0,
      synced: true,
      _lastModified: serverPatient._lastModified || Date.now()
    };
    return savePatientToDB(toSave);
  }

  const localTime = localMeta?._lastModified || localPatient._lastModified || 0;
  const serverTime = serverPatient._lastModified || new Date(serverPatient.updatedAt).getTime() || 0;

  const lastSync = store.get('lastSync') || 0;
  const localModifiedSinceSync = localTime > lastSync;
  const serverModifiedSinceSync = serverTime > lastSync;

  let merged;
  if (localModifiedSinceSync && serverModifiedSinceSync) {
    console.log(`[MERGE] CONFLICT on ${id}, merging...`);
    merged = mergeConflictingPatients(localPatient, serverPatient);
    merged._conflictResolved = true;
  } else if (serverTime > localTime) {
    console.log(`[MERGE] Server wins for ${id}`);
    merged = { ...serverPatient };
    merged = preserveLocalImages(merged, localPatient);
  } else {
    console.log(`[MERGE] Local wins for ${id}`);
    merged = { ...localPatient };
    merged._syncPending = true;
  }

  merged = preserveLocalImages(merged, localPatient);

  merged._lastModified = Math.max(localTime, serverTime);
  merged._syncPending = false;
  merged.pendingSync = false;
  merged.pending_sync = 0;
  merged.synced = true;
  
  // CRITICAL FIX: Ensure ID is preserved and server_id is always the patient's own MongoDB _id
  // This prevents stale server_id values from causing false-positive deletions on next sync
  merged.id = id;
  merged._id = id;
  merged.server_id = id; // Always normalize server_id to the patient's own _id

  const result = savePatientToDB(merged);
  
  if (result.success && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('server-update', { 
      patientId: id, 
      type: merged._conflictResolved ? 'patient_merged' : 'patient_updated',
      conflict: merged._conflictResolved
    });
  }
  
  return result;
}

function mergeConflictingPatients(local, server) {
  const merged = { ...server };
  
  if (local.visitHistory?.length > 0) {
    const existingKeys = new Set(
      (merged.visitHistory || []).map(v => `${v.date}|${v.complaints}`)
    );
    
    for (const visit of local.visitHistory) {
      const key = `${visit.date}|${visit.complaints}`;
      if (!existingKeys.has(key)) {
        merged.visitHistory = merged.visitHistory || [];
        merged.visitHistory.push(visit);
      }
    }
    merged.visitHistory.sort((a, b) => new Date(a.date) - new Date(b.date));
    merged.visitCount = merged.visitHistory.length;
  }

  if (local.doctorNotes && local.doctorNotes !== server.doctorNotes) {
    if (!merged.doctorNotes.includes(local.doctorNotes)) {
      merged.doctorNotes = `${local.doctorNotes}\n\n--- Server Update ---\n${merged.doctorNotes || ''}`;
    }
  }

  if (local.ctResults?.findings && !server.ctResults?.findings) {
    merged.ctResults = { ...merged.ctResults, findings: local.ctResults.findings };
  }

  if (local.aiResults || server.aiResults) {
    merged.aiResults = { ...(server.aiResults || {}) };
    const localAi = local.aiResults || {};
    
    ['result2dImage', 'result25dImage', 'resultEnsembleImage'].forEach(field => {
      if (localAi[field] && !merged[field]) {
        merged[field] = localAi[field];
      }
    });
    
    ['detections2d', 'detections25d', 'detectionsEnsemble'].forEach(field => {
      if (localAi[field]?.length > 0 && !merged[field]?.length) {
        merged[field] = localAi[field];
      }
    });
  }

  if (local.comorbidities?.length > 0) {
    const combined = [...new Set([...local.comorbidities, ...(merged.comorbidities || [])])];
    merged.comorbidities = combined;
  }

  return merged;
}

function preserveLocalImages(merged, local) {
  if (local.lastScan && local.lastScan.startsWith('files/') && !merged.lastScan?.startsWith('files/')) {
    merged.lastScan = local.lastScan;
  }
  
  if (local.aiResults) {
    if (!merged.aiResults) merged.aiResults = {};
    ['result2dImage', 'result25dImage', 'resultEnsembleImage'].forEach(field => {
      if (local.aiResults[field] && local.aiResults[field].startsWith('files/')) {
        if (!merged.aiResults[field] || !merged.aiResults[field].startsWith('files/')) {
          merged.aiResults[field] = local.aiResults[field];
        }
      }
    });
  }
  
  return merged;
}

// ==================== RESUME SYNC HELPERS ====================
function getLastProcessedPatientId() {
  try {
    const row = db.prepare('SELECT value FROM sync_state WHERE key = ?').get('last_processed_patient_id');
    return row ? row.value : null;
  } catch (err) {
    return null;
  }
}

function setLastProcessedPatientId(patientId) {
  try {
    db.prepare(`
      INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)
    `).run('last_processed_patient_id', patientId);
  } catch (err) {
    console.error('Failed to save last processed ID:', err);
  }
}

// ==================== BIDIRECTIONAL SYNC (BROTHER MODEL) ====================
let syncInProgress = false;

async function processPendingOperations() {
  if (!onlineStatus) return;
  
  console.log('[Queue] Processing pending operations...');
  
  const pendingOps = db.prepare(`
    SELECT op_id, patient_id, operation_type, data FROM pending_operations
    ORDER BY created_at ASC
  `).all();
  
  for (const op of pendingOps) {
    try {
      const patientId = op.patient_id;
      const data = JSON.parse(op.data);
      
     if (op.operation_type === 'create') {
  const createResponse = await axios.post(`${API_URL}/patients`, data, { timeout: 8000 });
  const created = createResponse.data; // assume server returns the created patient
  if (created && created._id) {
    db.prepare('UPDATE patients SET server_id = ?, pending_sync = 0 WHERE id = ?')
      .run(created._id, patientId);
  }
} else if (op.operation_type === 'update_patient') {
        const patient = db.prepare('SELECT server_id FROM patients WHERE id = ?').get(patientId);
        if (patient?.server_id) {
          await axios.put(`${API_URL}/patients/${patient.server_id}`, data, { timeout: 8000 });
          db.prepare('UPDATE patients SET pending_sync = 0 WHERE id = ?').run(patientId);
        }
      }
      // Delete processed operation
      db.prepare('DELETE FROM pending_operations WHERE op_id = ?').run(op.op_id);
    } catch (err) {
      console.error(`[Queue] Failed for op ${op.op_id}:`, err.message);
    }
  }
}

async function performSync() {
  if (syncInProgress) {
    console.log('[SYNC] Already in progress, skipping');
    return;
  }

  const isOnline = await checkOnlineStatus();
  if (!isOnline) {
    onlineStatus = false;
    notifyRenderer('network-status', false);
    return;
  }

  if (!onlineStatus) {
    console.log('[NET] Back online');
    onlineStatus = true;
    notifyRenderer('network-status', true);
    startSSEListener();
  }

  syncInProgress = true;
  notifyRenderer('sync-status', { status: 'syncing', message: 'Syncing with server...' });

  try {
    const pendingPatients = db.prepare(`
      SELECT * FROM patients 
      WHERE pending_sync = 1
      ORDER BY _lastModified ASC
    `).all();

    const pendingDeletions = db.prepare(`
      SELECT * FROM deleted_patients WHERE synced = 0
    `).all();

    const syncPayload = {
      source: 'electron',
      deviceId: `electron_${os.hostname()}`,
      lastSync: store.get('lastSync') || 0,
      patients: pendingPatients.map(row => {
        const data = JSON.parse(row.data);
        return {
          ...cleanDataForSync(data),
          _id: row.id,
          _lastModified: row._lastModified || Date.now()
        };
      }),
      deletions: pendingDeletions.map(d => ({ 
        id: d.patient_id, 
        deletedAt: d.deleted_at 
      }))
    };

    console.log(`[SYNC] Pushing: ${syncPayload.patients.length} patients, ${syncPayload.deletions.length} deletions`);

    const response = await axios.post(`${API_URL}/sync`, syncPayload, {
      timeout: 60000,
      headers: { 'Content-Type': 'application/json' }
    });

    const result = response.data;
    if (!result.success) throw new Error(result.error);

    await processSyncResponse(result);

    // Parallelize image downloads with limited concurrency
    const allPatientsWithImages = [...(result.created || []).map(c => c.patient), ...(result.serverChanges || [])]
      .filter(p => p && (p.aiResults || (p.lastScan && !p.lastScan.startsWith('files/'))));

    const downloadQueue = [];
    for (const patient of allPatientsWithImages) {
      downloadQueue.push(downloadMissingImages(patient));
    }

    // Process in batches of 5 to avoid overwhelming the network/CPU
    const BATCH_SIZE = 5;
    for (let i = 0; i < downloadQueue.length; i += BATCH_SIZE) {
      await Promise.all(downloadQueue.slice(i, i + BATCH_SIZE));
    }

    notifyRenderer('sync-completed', {
      created: result.created.length,
      updated: result.updated.length,
      serverChanges: result.serverChanges.length,
      conflicts: result.conflicts.length
    });

    console.log(`[SYNC] Completed: +${result.created.length} ~${result.updated.length} ↓${result.serverChanges.length}`);

  } catch (err) {
    console.error('[SYNC] Failed:', err.message);
    notifyRenderer('sync-error', { message: err.message });
  } finally {
    syncInProgress = false;
  }
}

async function processSyncResponse(result) {
  const serverTimestamp = result.lastSync;
  
  for (const created of (result.created || [])) {
    const oldId = created.oldId;
    const newId = created.newId.toString();
    const serverPatient = created.patient;
    
    if (oldId && oldId !== newId) {
      const existing = db.prepare('SELECT * FROM patients WHERE id = ?').get(oldId);
      if (existing) {
        db.prepare('UPDATE pending_operations SET patient_id = ? WHERE patient_id = ?').run(newId, oldId);
        db.prepare('UPDATE images SET patient_id = ? WHERE patient_id = ?').run(newId, oldId);
        db.prepare('UPDATE files SET patient_id = ? WHERE patient_id = ?').run(newId, oldId);
        db.prepare('DELETE FROM patients WHERE id = ?').run(oldId);
        console.log(`[SYNC] Linked: ${oldId} -> ${newId}`);
        notifyRenderer('server-update', { type: 'patient_id_changed', oldId, newId });
      }
    }
    
    // Always save/update server version
    if (serverPatient) {
      await mergeAndSavePatient(serverPatient, 'sync-created');
    }
  }

  for (const updated of (result.updated || [])) {
    const oldId = updated.oldId;
    const newId = (updated.newId || updated._id || updated.id).toString();
    const serverPatient = updated.patient;

    if (oldId && oldId !== newId) {
      db.prepare('DELETE FROM patients WHERE id = ?').run(oldId);
    }
    
    if (serverPatient) {
      await mergeAndSavePatient(serverPatient, 'sync-updated');
    } else {
      db.prepare('UPDATE patients SET pending_sync = 0 WHERE id = ?').run(newId);
    }
    db.prepare('DELETE FROM pending_operations WHERE patient_id = ?').run(newId);
  }

  for (const serverPatient of (result.serverChanges || [])) {
    await mergeAndSavePatient(serverPatient, 'server-sync');
  }

  for (const delId of (result.deleted || [])) {
    db.prepare('DELETE FROM deleted_patients WHERE patient_id = ?').run(delId);
  }

  // 🔄 RECONCILE DELETIONS: Delete local patients that no longer exist on the server
  if (result.activeServerIds && Array.isArray(result.activeServerIds)) {
    try {
      const localPatients = db.prepare("SELECT id, server_id FROM patients WHERE server_id IS NOT NULL AND server_id != ''").all();
      const serverIdSet = new Set(result.activeServerIds);
      for (const p of localPatients) {
        // CRITICAL FIX: Only delete if BOTH the row's primary id AND its server_id are absent
        // from activeServerIds. This prevents deleting patients like "lola" whose stale
        // server_id happens to match a deleted record but whose own id is still on the server.
        const rowIdOnServer = serverIdSet.has(p.id);
        const serverIdOnServer = serverIdSet.has(p.server_id);
        if (!serverIdOnServer && !rowIdOnServer) {
          console.log(`[SYNC] Patient ${p.server_id} (local id: ${p.id}) was deleted on server. Removing locally.`);
          // Pass false so it doesn't try to sync this deletion back to the server
          deleteLocalPatient(p.id, false); 
        } else if (!serverIdOnServer && rowIdOnServer) {
          // The patient still exists on server under its row id, but has a stale server_id.
          // Clear the stale server_id so it no longer causes false-positive deletions.
          console.log(`[SYNC] Clearing stale server_id ${p.server_id} for patient ${p.id} (still active on server)`);
          db.prepare('UPDATE patients SET server_id = ? WHERE id = ?').run(p.id, p.id);
        }
      }
    } catch (err) {
      console.error("[SYNC] Error reconciling deletions:", err);
    }
  }

  // 🔄 RECONCILE MISSING: Fetch patients that exist on server but NOT in local SQLite
  // This catches patients added via web that predate the current lastSync timestamp
  if (result.activeServerIds && Array.isArray(result.activeServerIds)) {
    try {
      const localIds = db.prepare('SELECT id, server_id FROM patients').all();
      const localIdSet = new Set();
      for (const p of localIds) {
        localIdSet.add(p.id);
        if (p.server_id) localIdSet.add(p.server_id);
      }
      
      const missingIds = result.activeServerIds.filter(sid => !localIdSet.has(sid));
      if (missingIds.length > 0) {
        console.log(`[SYNC] Found ${missingIds.length} patients on server missing from SQLite, fetching...`);
        // Fetch in batches to avoid overwhelming the server
        const BATCH = 5;
        for (let i = 0; i < missingIds.length; i += BATCH) {
          const batch = missingIds.slice(i, i + BATCH);
          await Promise.all(batch.map(async (sid) => {
            try {
              const resp = await axios.get(`${API_URL}/patients/${sid}`, { timeout: 8000 });
              if (resp.data) {
                await mergeAndSavePatient(resp.data, 'missing-fetch');
                console.log(`[SYNC] Fetched missing patient: ${sid}`);
              }
            } catch (e) {
              console.warn(`[SYNC] Could not fetch missing patient ${sid}:`, e.message);
            }
          }));
        }
      }
    } catch (err) {
      console.error('[SYNC] Error fetching missing patients:', err);
    }
  }

  // CRITICAL: Set lastSync to Date.now() (not serverTimestamp) so that all patients
  // merged during this sync cycle (whose _lastModified = Math.max(local, server)) are
  // covered by the new lastSync value and won't be pushed to the server again next cycle.
  const newLastSync = Date.now();
  store.set('lastSync', newLastSync);
}

// ==================== IPC HANDLERS ====================
ipcMain.handle('patients:getAll', async (_, { limit = 0, offset = 0, includePending = false, role, doctorId } = {}) => {
  try {
    let query = `
      SELECT id, data, created_at, updated_at, pending_sync, synced, server_id, last_scan, _lastModified, status
      FROM patients
    `;
    
    let whereClauses = [];
    let params = [];

    if (!includePending) {
      whereClauses.push(" (status IS NULL OR status != 'pending') ");
    }
    
    // Role-based filtering: Doctors only see confirmed patients (not pending portal registrations)
    if (role === 'doctor') {
        whereClauses.push(" (status IS NULL OR status != 'pending') ");
    }

    if (whereClauses.length > 0) {
      query += ` WHERE ` + whereClauses.join(' AND ');
    }
    
    query += ` ORDER BY _lastModified DESC `;
    
    if (limit > 0) {
      query += ` LIMIT ${limit} OFFSET ${offset}`;
    }
    
    const rows = db.prepare(query).all(...params);
    
    return rows.map(row => {
      const patientData = JSON.parse(row.data);
      return {
        ...patientData,
        id: row.id,
        _id: row.id,
        _createdAt: row.created_at,
        _updatedAt: row.updated_at,
        _pendingSync: row.pending_sync === 1,
        _synced: row.synced === 1,
        _lastModified: row._lastModified,
        server_id: row.server_id,
        lastScan: row.last_scan
      };
    });
  } catch (error) {
    console.error('Error getting patients:', error);
    return [];
  }
});

ipcMain.handle('patients:get', async (_, patientId) => {
  try {
    const row = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
    if (!row) return null;
    
    const patientData = JSON.parse(row.data);
    
    const images = db.prepare(`
      SELECT image_id, filename, data, type, created_at
      FROM images
      WHERE patient_id = ?
      ORDER BY created_at DESC
    `).all(patientId);
    
    if (patientData.aiResults) {
      const aiResults = patientData.aiResults;
      for (const img of images) {
        if (img.type === 'ai_2d') {
          aiResults.result2dImage = img.data;
        } else if (img.type === 'ai_25d') {
          aiResults.result25dImage = img.data;
        } else if (img.type === 'ai_ensemble') {
          aiResults.resultEnsembleImage = img.data;
        }
      }
    }
    
    const scanImage = images.find(img => img.type === 'scan');
    if (scanImage) {
      patientData._localScanData = scanImage.data;
    }
    
    return {
      ...patientData,
      id: row.id,
      _id: row.id,
      _createdAt: row.created_at,
      _updatedAt: row.updated_at,
      _pendingSync: row.pending_sync === 1,
      _synced: row.synced === 1,
      _lastModified: row._lastModified,
      server_id: row.server_id,
      lastScan: row.last_scan,
      _localImages: images
    };
  } catch (error) {
    console.error('Error getting patient:', error);
    return null;
  }
});

ipcMain.handle('patients:saveBulk', async (_, patientsData) => {
  if (!Array.isArray(patientsData)) return { success: false, error: 'Data must be an array' };
  
  try {
    const now = new Date().toISOString();
    const modTime = Date.now();
    
    // Check which patients exist to decide between INSERT and UPDATE
    const ids = patientsData.map(p => p._id || p.id).filter(Boolean);
    const existingIds = new Set();
    
    // Chunk the existing ID check to avoid SQLite parameter limit (999)
    const CHUNK_SIZE = 900;
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
      const chunk = ids.slice(i, i + CHUNK_SIZE);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = db.prepare(`SELECT id FROM patients WHERE id IN (${placeholders})`).all(...chunk);
      rows.forEach(r => existingIds.add(r.id));
    }
    
    const insertStmt = db.prepare(`
      INSERT INTO patients (id, data, created_at, updated_at, _lastModified, pending_sync, synced, server_id, last_scan, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    const updateStmt = db.prepare(`
      UPDATE patients 
      SET data = ?, updated_at = ?, _lastModified = ?, pending_sync = ?, synced = ?, last_scan = ?, status = ?
      WHERE id = ?
    `);

    const transaction = db.transaction((patients) => {
      for (const p of patients) {
        const id = p._id || p.id;
        if (!id) continue;
        
        const { _id, id: _, _syncPending, _synced, _lastModified, ...cleanData } = p;
        const dataToStore = { ...cleanData, _id: id, id: id };
        const jsonData = JSON.stringify(dataToStore);
        const hasServerId = id && !id.startsWith('local_');
        const lastScan = p.lastScan || null;
        // CRITICAL FIX: Preserve original MongoDB createdAt so today-count is accurate
        const originalCreatedAt = p.createdAt || p.created_at || now;
        const originalUpdatedAt = p.updatedAt || p.updated_at || now;

        if (existingIds.has(id)) {
          updateStmt.run(
            jsonData,
            originalUpdatedAt,
            modTime,
            0, // pending_sync
            1, // synced
            lastScan,
            p.status || 'active',
            id
          );
        } else {
          insertStmt.run(
            id,
            jsonData,
            originalCreatedAt,
            originalUpdatedAt,
            modTime,
            0, // pending_sync
            1, // synced
            hasServerId ? id : null,
            lastScan,
            p.status || 'active'
          );
        }
      }
    });

    transaction(patientsData);
    
    db.pragma('wal_checkpoint(TRUNCATE)');
    console.log(`✅ Bulk saved ${patientsData.length} patients to SQLite`);
    return { success: true, count: patientsData.length };
  } catch (error) {
    console.error('Error in bulk patient save:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('patients:save', async (_, patientData) => {
  try {
    const id = patientData._id || patientData.id || `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const now = new Date().toISOString();
    const modTime = Date.now();
    
    const isOnline = await checkOnlineStatus();
    const hasServerId = id && !id.startsWith('local_');
    
    const { _id, id: _, _syncPending, _synced, _lastModified, ...cleanData } = patientData;
    const dataToStore = { ...cleanData, _id: id, id: id };
    
    // CRITICAL FIX: Preserve original MongoDB createdAt so today-count is accurate
    const originalCreatedAt = patientData.createdAt || patientData.created_at || now;
    const originalUpdatedAt = patientData.updatedAt || patientData.updated_at || now;
    
    const exists = db.prepare('SELECT 1 FROM patients WHERE id = ?').get(id);
    
    if (exists) {
      db.prepare(`
        UPDATE patients 
        SET data = ?, updated_at = ?, _lastModified = ?, pending_sync = ?, synced = ?, status = ?
        WHERE id = ?
      `).run(
        JSON.stringify(dataToStore), 
        originalUpdatedAt, 
        modTime, 
        hasServerId && isOnline ? 0 : 1,
        hasServerId && isOnline ? 1 : 0,
        patientData.status || 'active',
        id
      );
    } else {
      db.prepare(`
        INSERT INTO patients (id, data, created_at, updated_at, _lastModified, pending_sync, synced, server_id, last_scan, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        JSON.stringify(dataToStore),
        originalCreatedAt,
        originalUpdatedAt,
        modTime,
        hasServerId && isOnline ? 0 : 1,
        hasServerId && isOnline ? 1 : 0,
        hasServerId ? id : null,
        patientData.lastScan || null,
        patientData.status || 'active'
      );
    }
    
    if (db) {
      db.pragma('wal_checkpoint(TRUNCATE)');
      console.log('✅ Checkpoint forced after patient save');
    }
    
    if (patientData.aiResults) {
      const aiResults = patientData.aiResults;
      
      if (aiResults.result2dImage && aiResults.result2dImage.startsWith('data:')) {
        await saveImageToDB(id, 'ai_2d', aiResults.result2dImage);
      }
      if (aiResults.result25dImage && aiResults.result25dImage.startsWith('data:')) {
        await saveImageToDB(id, 'ai_25d', aiResults.result25dImage);
      }
      if (aiResults.resultEnsembleImage && aiResults.resultEnsembleImage.startsWith('data:')) {
        await saveImageToDB(id, 'ai_ensemble', aiResults.resultEnsembleImage);
      }
    }
    
    if (isOnline && hasServerId) {
      performSync();
    }
    
    return { success: true, id, pendingSync: !(hasServerId && isOnline) };
  } catch (error) {
    console.error('Error saving patient:', error);
    return { success: false, error: error.message };
  }
});

function saveImageToDB(patientId, type, base64Data) {
  try {
    const imageId = `${patientId}_${type}_${Date.now()}`;
    const now = new Date().toISOString();
    const filename = `${imageId}.png`;
    
    const existing = db.prepare(`
      SELECT image_id FROM images 
      WHERE patient_id = ? AND type = ? 
      ORDER BY created_at DESC LIMIT 1
    `).get(patientId, type);
    
    if (existing) {
      db.prepare(`
        UPDATE images 
        SET data = ?, created_at = ?
        WHERE image_id = ?
      `).run(base64Data, now, existing.image_id);
      console.log(`✅ Updated ${type} image for patient ${patientId}`);
    } else {
      db.prepare(`
        INSERT INTO images (image_id, patient_id, filename, data, type, created_at, synced)
        VALUES (?, ?, ?, ?, ?, ?, 0)
      `).run(imageId, patientId, filename, base64Data, type, now);
      console.log(`✅ Saved new ${type} image for patient ${patientId}`);
    }
    return true;
  } catch (error) {
    console.error('Error saving image:', error);
    return false;
  }
}

ipcMain.handle('patients:getImages', async (_, patientId) => {
  try {
    const rows = db.prepare(`
      SELECT image_id, filename, data, type, created_at
      FROM images
      WHERE patient_id = ?
      ORDER BY created_at DESC
    `).all(patientId);
    return rows;
  } catch (error) {
    console.error('Error getting images:', error);
    return [];
  }
});

ipcMain.handle('patients:getImage', async (_, patientId, type) => {
  try {
    const row = db.prepare(`
      SELECT data FROM images
      WHERE patient_id = ? AND type = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(patientId, type);
    return row ? row.data : null;
  } catch (error) {
    console.error('Error getting image:', error);
    return null;
  }
});

ipcMain.handle('patients:delete', async (_, patientId) => {
  try {
    let patientName = 'unknown';
    try {
      const row = db.prepare('SELECT data FROM patients WHERE id = ? OR server_id = ?').get(patientId, patientId);
      if (row) {
        const data = JSON.parse(row.data);
        patientName = data.name || 'unknown';
      }
    } catch (e) {}

    const success = deleteLocalPatient(patientId, true);
    
    if (success) {
      console.log('✅ Deleted patient:', patientId);
      logDeletion(patientId, patientName);
      return { success: true };
    } else {
      return { success: false, error: "Failed to delete local patient" };
    }
  } catch (error) {
    console.error('Error deleting patient:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('queue:add', async (_, { patientId, operationType, data }) => {
  try {
    const now = new Date().toISOString();
    const jsonData = JSON.stringify(data);
    const info = db.prepare(`
      INSERT INTO pending_operations (patient_id, operation_type, data, created_at)
      VALUES (?, ?, ?, ?)
    `).run(patientId, operationType, jsonData, now);
    
    if (db) {
      db.pragma('wal_checkpoint(TRUNCATE)');
      console.log('✅ Checkpoint forced after queue add');
    }
    
    return { success: true, opId: info.lastInsertRowid };
  } catch (error) {
    console.error('Error adding to queue:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('queue:getPending', async () => {
  try {
    const rows = db.prepare(`
      SELECT op_id, patient_id, operation_type, data, created_at, attempts
      FROM pending_operations
      ORDER BY created_at ASC
    `).all();
    return rows.map(r => ({
      id: r.op_id,
      patientId: r.patient_id,
      operationType: r.operation_type,
      data: JSON.parse(r.data),
      createdAt: r.created_at,
      attempts: r.attempts
    }));
  } catch (error) {
    console.error('Error getting pending operations:', error);
    return [];
  }
});

ipcMain.handle('queue:remove', async (_, opId) => {
  try {
    db.prepare('DELETE FROM pending_operations WHERE op_id = ?').run(opId);
    return { success: true };
  } catch (error) {
    console.error('Error removing from queue:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('add-deleted-patient', async (_, patientId, patientName) => {
  try {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT OR REPLACE INTO deleted_patients (patient_id, deleted_at, patient_name)
      VALUES (?, ?, ?)
    `).run(patientId, now, patientName || 'unknown');
    return { success: true };
  } catch (error) {
    console.error('Error adding deleted patient:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-deleted-patients', async () => {
  try {
    const rows = db.prepare('SELECT patient_id FROM deleted_patients').all();
    return rows.map(r => r.patient_id);
  } catch (error) {
    console.error('Error getting deleted patients:', error);
    return [];
  }
});

ipcMain.handle('remove-deleted-patient', async (_, patientId) => {
  try {
    db.prepare('DELETE FROM deleted_patients WHERE patient_id = ?').run(patientId);
    return { success: true };
  } catch (error) {
    console.error('Error removing deleted patient:', error);
    return { success: false, error: error.message };
  }
});

// --- SYNC IPC HANDLERS (NEW) ---
ipcMain.handle('sync:trigger', async () => {
  performSync();
  return { success: true };
});

ipcMain.handle('sync:reset', async () => {
  store.delete('lastSync');
  performSync();
  return { success: true };
});

// patients:repair removed per user request

ipcMain.handle('sync:getStatus', async (_, { role, doctorId } = {}) => {
  try {
    let totalCountQuery = 'SELECT COUNT(DISTINCT COALESCE(server_id, id)) as count FROM patients';
    let todayCountQuery = 'SELECT data FROM patients';
    let whereClauses = [];
    let params = [];

    if (role === 'doctor') {
      whereClauses.push(" (status IS NULL OR status != 'pending') ");
    }

    if (whereClauses.length > 0) {
        totalCountQuery += " WHERE " + whereClauses.join(" AND ");
        todayCountQuery += " WHERE " + whereClauses.join(" AND ");
    }

    const patients = db.prepare(totalCountQuery).get(...params);
    const pending = db.prepare('SELECT COUNT(*) as count FROM patients WHERE pending_sync = 1').get();
    const operations = db.prepare('SELECT COUNT(*) as count FROM pending_operations').get();
    const deletions = db.prepare('SELECT COUNT(*) as count FROM deleted_patients WHERE synced = 0').get();
    
    // Standardize "Today" to local date string to match App.js calculation
    const now = new Date();
    const todayLocal = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    
    const allRows = db.prepare(todayCountQuery).all(...params);
    let todayCount = 0;
    for (const row of allRows) {
      try {
        const data = JSON.parse(row.data);
        
        // Skip pending for doctors in today's count too
        if (role === 'doctor' && data.status === 'pending') continue;

        const dateStr = data.createdAt || data.created_at || '';
        if (dateStr) {
          const createDate = new Date(dateStr);
          const patientDateLocal = `${createDate.getFullYear()}-${String(createDate.getMonth()+1).padStart(2,'0')}-${String(createDate.getDate()).padStart(2,'0')}`;
          if (patientDateLocal === todayLocal) {
            todayCount++;
          }
        }
      } catch (e) { /* skip malformed rows */ }
    }
    
    return {
      totalPatients: patients.count,
      pendingPatients: pending.count,
      pendingOperations: operations.count,
      pendingDeletions: deletions.count,
      todayPatients: todayCount,
      lastSync: store.get('lastSync') || 0,
      online: onlineStatus,
      syncing: syncInProgress
    };
  } catch (error) {
    console.error('Error getting sync status:', error);
    return {
      totalPatients: 0,
      pendingPatients: 0,
      pendingOperations: 0,
      pendingDeletions: 0,
      error: error.message
    };
  }
});

ipcMain.handle('flush-database', async () => {
  try {
    if (db) {
      db.pragma('wal_checkpoint(TRUNCATE)');
      console.log('✅ Manual flush: WAL checkpointed');
      return { success: true };
    }
    return { success: false, error: 'No database connection' };
  } catch (err) {
    console.error('Flush failed:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('save-local-file', async (_, { patientId, filename, data, type = 'image' }) => {
  return saveLocalFileHandler({ patientId, filename, data, type });
});

ipcMain.handle('get-local-file', async (_, { patientId, filename, type = 'image' } = {}) => {
  try {
    const userDataPath = app.getPath('userData');
    const fullPath = path.join(userDataPath, 'files', type, patientId, filename);
    if (!fullPath.startsWith(userDataPath)) throw new Error('Path outside userData');
    await fs.access(fullPath);
    const data = await fs.readFile(fullPath, 'base64');
    const ext = path.extname(fullPath).toLowerCase();
    const mime = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp'
    }[ext] || 'application/octet-stream';
    return {
      success: true,
      data: `data:${mime};base64,${data}`,
      mimeType: mime
    };
  } catch (err) {
    console.error('[get-local-file]', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('delete-local-file', async (_, filePath) => {
  try {
    const userDataPath = app.getPath('userData');
    const fullPath = path.isAbsolute(filePath) ? filePath : path.join(userDataPath, filePath);
    if (!fullPath.startsWith(userDataPath)) throw new Error('Access denied');
    await fs.unlink(fullPath);
    return { success: true };
  } catch (err) {
    console.error('[delete-local-file]', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('save-image', async (_, { patientId, type, dataUrl }) => {
  try {
    const imageId = `${patientId}_${type}_${Date.now()}`;
    const now = new Date().toISOString();
    const filename = `${imageId}.png`;
    const existing = db.prepare(`
      SELECT image_id FROM images 
      WHERE patient_id = ? AND type = ? 
      ORDER BY created_at DESC LIMIT 1
    `).get(patientId, type);
    if (existing) {
      db.prepare(`
        UPDATE images 
        SET data = ?, created_at = ?
        WHERE image_id = ?
      `).run(dataUrl, now, existing.image_id);
      console.log(`✅ Updated ${type} image for patient ${patientId}`);
    } else {
      db.prepare(`
        INSERT INTO images (image_id, patient_id, filename, data, type, created_at, synced)
        VALUES (?, ?, ?, ?, ?, ?, 0)
      `).run(imageId, patientId, filename, dataUrl, type, now);
      console.log(`✅ Saved new ${type} image for patient ${patientId}`);
    }
    return { success: true };
  } catch (error) {
    console.error('Error saving image:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('check-online', async () => {
  const status = await checkOnlineStatus();
  onlineStatus = status;
  return status;
});

ipcMain.handle('is-online', () => onlineStatus);

ipcMain.handle('get-user-data-path', () => app.getPath('userData'));

ipcMain.handle('get-system-info', () => ({
  platform: process.platform,
  arch: process.arch,
  electron: process.versions.electron,
  node: process.versions.node,
  chrome: process.versions.chrome,
  userDataPath: app.getPath('userData')
}));

ipcMain.handle('get-app-version', () => app.getVersion());

autoUpdater.on('update-available', () => {
  mainWindow.webContents.send('update-available');
});

autoUpdater.on('update-downloaded', () => {
  mainWindow.webContents.send('update-downloaded');
});

ipcMain.handle('restart-app', () => {
  autoUpdater.quitAndInstall();
});

ipcMain.handle('store-get', async (_, key) => {
  try { return store.get(key); } catch (e) { return null; }
});

ipcMain.handle('store-set', async (_, key, value) => {
  try { store.set(key, value); return true; } catch (e) { return false; }
});

ipcMain.handle('store-delete', async (_, key) => {
  try { store.delete(key); return true; } catch (e) { return false; }
});

ipcMain.on('window-focus', (event) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('window-focus');
  }
});

// ==================== APP LIFECYCLE ====================
app.whenReady().then(() => {
  const dbInitialized = initDatabase();
  if (dbInitialized) {
    createBackup();
    setInterval(createBackup, 24 * 60 * 60 * 1000);
    
    createWindow();
    createTray();

    startSSEListener();
    
    backgroundSyncInterval = setInterval(performSync, 5000);
    setTimeout(performSync, 5000);
  } else {
    console.error('Failed to initialize database. App will exit.');
    app.quit();
  }
});

app.on('will-quit', () => {
  console.log('🛑 App quitting, saving database...');
  if (db) {
    try {
      db.pragma('wal_checkpoint(RESTART)');
      db.close();
      console.log('✅ Database closed and checkpointed');
    } catch (err) {
      console.error('Error closing database:', err);
    }
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

console.log('✅ Electron main process initialized with SQLite persistence and background sync');