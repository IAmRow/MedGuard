const express = require("express");
const router = express.Router();
const Patient = require("../models/Patient");

// POST /sync - Brother-like bidirectional sync
router.post('/', async (req, res) => {
  try {
    const { 
      patients: clientPatients, 
      lastSync, 
      deletions,
      source = 'electron',
      deviceId,
      doctorId
    } = req.body;
    
    console.log(`[SYNC] ${source} (${deviceId || 'unknown'}):`, {
      patients: clientPatients?.length || 0,
      lastSync: lastSync ? new Date(lastSync).toISOString() : 'never',
      deletions: deletions?.length || 0
    });

    const serverTimestamp = Date.now();
    const lastSyncTime = lastSync ? new Date(lastSync).getTime() : 0;

    const result = {
      success: true,
      created: [],      // Server created these (new from client)
      updated: [],      // Server updated these (client had newer)
      serverChanges: [], // Server has newer versions
      deleted: [],      // Server deleted these
      conflicts: [],    // Both changed - resolved
      lastSync: serverTimestamp
    };

    // 1. PROCESS DELETIONS FIRST (highest priority)
    if (deletions?.length > 0) {
      for (const deletion of deletions) {
        try {
          const deleted = await Patient.findByIdAndDelete(deletion.id);
          if (deleted) {
            result.deleted.push(deletion.id);
            console.log(`[SYNC] Deleted: ${deletion.id}`);
          }
        } catch (e) {
          console.error(`[SYNC] Deletion error for ${deletion.id}:`, e.message);
        }
      }
    }

    // 2. DEDUPLICATION MAP - Check for existing patients by fingerprint
    const fingerprintMap = new Map(); // name|age|gender -> serverPatient
    
    // Build fingerprint map from ALL server patients (for dedup)
    // Note: We don't filter by doctorId here to prevent cross-doctor duplicates
    const allServerPatients = await Patient.find({}).lean();
    for (const p of allServerPatients) {
      const fp = `${p.name}|${p.age}|${p.gender}`;
      fingerprintMap.set(fp, p);
    }

    // 3. PROCESS CLIENT CHANGES
    const processedIds = new Set();
    
    if (clientPatients && Array.isArray(clientPatients)) {
      for (const clientPatient of clientPatients) {
        try {
          // Skip if already processed (duplicate in payload)
          const clientId = clientPatient._id || clientPatient.id;
          if (!clientId || processedIds.has(clientId)) continue;
          processedIds.add(clientId);

          // Skip invalid
          if (!clientPatient.name || !clientPatient.gender) continue;

          const clientTime = clientPatient._lastModified || 
                            (clientPatient.updatedAt ? new Date(clientPatient.updatedAt).getTime() : 0);
          
          // A. NEW PATIENT (local_id) - Check for deduplication
          if (clientId.toString().startsWith('local_')) {
            const fp = `${clientPatient.name}|${clientPatient.age}|${clientPatient.gender}`;
            const existingByFp = fingerprintMap.get(fp);
            
            if (existingByFp) {
              // DEDUPLICATION: This patient already exists on server!
              console.log(`[SYNC] DEDUP: ${clientPatient.name} exists as ${existingByFp._id}`);
              
              const serverTime = existingByFp._lastModified || 
                                (existingByFp.updatedAt ? new Date(existingByFp.updatedAt).getTime() : 0);
              
              if (clientTime > serverTime) {
                // Client has newer data - update server
                const merged = await mergePatientData(existingByFp, clientPatient, true);
                const updated = await Patient.findByIdAndUpdate(
                  existingByFp._id,
                  { ...merged, _source: source, _lastModified: serverTimestamp },
                  { new: true }
                );
                result.updated.push({ oldId: clientId, newId: existingByFp._id, patient: updated });
              } else {
                // Server has newer - return server version
                result.updated.push({ oldId: clientId, newId: existingByFp._id, patient: existingByFp });
              }
            } else {
              // TRULY NEW - create on server
              const cleanedData = cleanLocalPaths(clientPatient);
              const newPatientData = { ...cleanedData };
              delete newPatientData._id;
              delete newPatientData.id;
              
              const newPatient = new Patient({
                ...newPatientData,
                _source: source,
                _lastModified: serverTimestamp,
                status: clientPatient.status || 'pending'
              });
              const saved = await newPatient.save();
              result.created.push({ oldId: clientId, newId: saved._id, patient: saved });
              
              // 📅 Automatically create a Reservation for synced new patients
              try {
                const Reservation = require("../models/Reservation");
                const resv = new Reservation({
                  patientName: saved.name,
                  patientId: saved._id,
                  date: new Date(),
                  time: "TBD",
                  status: "pending",
                  notes: `Synced from ${source}`
                });
                await resv.save();
              } catch (e) {}
            }
          } else {
            // B. EXISTING SERVER PATIENT - Check for updates
            const serverPatient = await Patient.findById(clientId);
            if (!serverPatient) {
              // Client thinks it exists, but server doesn't - maybe deleted?
              // Notify client to delete or re-create
              result.conflicts.push({
                id: clientId,
                resolution: 'deleted-on-server',
                clientData: clientPatient
              });
              continue;
            }

            const serverTime = serverPatient._lastModified || 
                              (serverPatient.updatedAt ? new Date(serverPatient.updatedAt).getTime() : 0);

            // CONFLICT DETECTION: Both modified since last sync
            const serverModifiedSinceSync = serverTime > lastSyncTime;
            const clientModifiedSinceSync = clientTime > lastSyncTime;

            if (serverModifiedSinceSync && clientModifiedSinceSync && clientTime !== serverTime) {
              // TRUE CONFLICT - Merge
              console.log(`[SYNC] CONFLICT on ${clientId}, merging...`);
              
              const merged = await mergePatientData(serverPatient.toObject(), clientPatient, false);
              const updated = await Patient.findByIdAndUpdate(
                clientId,
                { ...merged, _source: source, _lastModified: serverTimestamp },
                { new: true }
              );
              
              result.conflicts.push({
                id: clientId,
                resolution: 'merged',
                serverVersion: serverTime,
                clientVersion: clientTime
              });
              result.updated.push({ oldId: clientId, newId: clientId, patient: updated });
            } else if (clientTime > serverTime) {
              // Client wins - update server
              const merged = await mergePatientData(serverPatient.toObject(), clientPatient, true);
              const updated = await Patient.findByIdAndUpdate(
                clientId,
                { ...merged, _source: source, _lastModified: serverTimestamp },
                { new: true }
              );
              result.updated.push({ oldId: clientId, newId: clientId, patient: updated });
              console.log(`[SYNC] Updated: ${clientId} (client newer)`);
            }
          }
        } catch (err) {
          console.error(`[SYNC] Error processing client patient:`, err.message);
        }
      }
    }

    // 4. FIND SERVER-SIDE CHANGES FOR CLIENT
    let changesFilter = { _lastModified: { $gt: lastSyncTime } };
    
    const serverChanges = await Patient.find(changesFilter).lean();

    for (const serverPatient of serverChanges) {
      const serverId = serverPatient._id.toString();
      
      // Skip if we just updated this from client
      const wasJustUpdated = result.updated.some(u => 
        (u.newId?.toString?.() || u.newId) === serverId
      );
      if (wasJustUpdated) continue;

      // Check if client has this
      const clientVersion = clientPatients?.find(p => 
        (p._id === serverId || p.id === serverId)
      );

      if (!clientVersion) {
        // Client doesn't have this - new on server
        result.serverChanges.push(serverPatient);
      } else {
        const clientTime = clientVersion._lastModified || 0;
        const serverTime = serverPatient._lastModified || 0;
        
        if (serverTime > clientTime) {
          // Server wins - push to client
          result.serverChanges.push(serverPatient);
        }
      }
    }

    // 4.5. ADD ACTIVE SERVER IDS FOR OFFLINE DELETION RECONCILIATION
    const allServerIds = await Patient.find({}).select('_id').lean();
    result.activeServerIds = allServerIds.map(p => p._id.toString());

    // 5. NOTIFY VIA SSE
    if (global.sseClients?.length > 0) {
      const notification = {
        type: 'sync_completed',
        source: deviceId || source,
        timestamp: serverTimestamp,
        changes: {
          created: result.created.length,
          updated: result.updated.length,
          deleted: result.deleted.length
        }
      };
      
      global.sseClients.forEach(client => {
        if (client.deviceId !== deviceId) {
          try {
            client.res.write(`data: ${JSON.stringify(notification)}\n\n`);
          } catch (e) {}
        }
      });
    }

    console.log(`[SYNC] Result for ${source}:`, {
      created: result.created.length,
      updated: result.updated.length,
      serverChanges: result.serverChanges.length,
      deleted: result.deleted.length,
      conflicts: result.conflicts.length
    });

    res.json(result);

  } catch (error) {
    console.error("[SYNC] Fatal error:", error);
    res.status(500).json({ error: "Sync failed", details: error.message });
  }
});

// Helper: Deep merge client data into server data
async function mergePatientData(server, client, clientWinsAll = false) {
  // 🧹 CLEAN: Remove local Electron paths from client data before merging
  // This prevents "files/scan/..." from overwriting server basenames
  const cleanedClient = cleanLocalPaths(client);
  
  const merged = { ...server, ...cleanedClient };
  
  // Preserve server-only fields if client doesn't win all
  if (!clientWinsAll) {
    merged.visitHistory = mergeVisits(server.visitHistory || [], client.visitHistory || []);
  }
  
  // Stripping internal IDs to prevent MongoDB errors on update
  delete merged._id;
  delete merged.__v;
  delete merged.id;
  
  return merged;
}

function cleanLocalPaths(data) {
  if (!data) return data;
  const cleaned = { ...data };
  
  const isLocal = (p) => {
    if (!p) return false;
    const s = String(p).toLowerCase();
    // Catch common local path patterns
    return s.startsWith('files/') || 
           s.startsWith('files\\') || 
           s.startsWith('local-file://') || 
           s.includes(':\\') || 
           s.includes(':/');
  };

  if (cleaned.lastScan && isLocal(cleaned.lastScan)) {
    console.log(`[SYNC-CLEAN] Stripping local path from lastScan: ${cleaned.lastScan}`);
    delete cleaned.lastScan;
  }
  
  if (cleaned.aiResults) {
    const ai = { ...cleaned.aiResults };
    let aiChanged = false;
    ['result2dImage', 'result25dImage', 'resultEnsembleImage'].forEach(field => {
      if (ai[field] && isLocal(ai[field])) {
        console.log(`[SYNC-CLEAN] Stripping local path from ${field}: ${ai[field]}`);
        delete ai[field];
        aiChanged = true;
      }
    });
    if (aiChanged) cleaned.aiResults = ai;
  }
  return cleaned;
}

function mergeVisits(serverVisits, clientVisits) {
  const merged = [...serverVisits];
  for (const v of clientVisits) {
    const exists = merged.some(mv => 
      mv.date === v.date && 
      mv.complaints === v.complaints && 
      mv.dx === v.dx
    );
    if (!exists) merged.push(v);
  }
  return merged;
}

module.exports = router;