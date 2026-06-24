import { useState, useEffect } from 'react';
import { getSyncStatus, syncPendingChanges, forceSync } from '../utils/offlineApi';

function SyncStatus() {
  const [status, setStatus] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  useEffect(() => {
    updateStatus();
    const interval = setInterval(updateStatus, 5000);
    return () => clearInterval(interval);
  }, []);

  const updateStatus = async () => {
    const s = await getSyncStatus();
    setStatus(s);
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const result = await forceSync();
      setLastResult(result);
      await updateStatus();
    } catch (e) {
      setLastResult({ success: false, error: e.message });
    } finally {
      setSyncing(false);
    }
  };

  if (!status) return <div>Loading sync status...</div>;

  return (
    <div style={{
      position: 'fixed',
      bottom: '80px',
      right: '20px',
      background: 'white',
      padding: '20px',
      borderRadius: '12px',
      boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
      zIndex: 1000,
      minWidth: '250px'
    }}>
      <h4 style={{ margin: '0 0 15px 0', color: '#1e293b' }}>📊 Sync Status</h4>
      
      <div style={{ marginBottom: '10px', fontSize: '14px', color: '#64748b' }}>
        <div>Pending Patients: <strong>{status.pendingPatients || 0}</strong></div>
        <div>Pending Uploads: <strong>{status.pendingUploads || 0}</strong></div>
        <div>Environment: <strong>{status.isElectron ? 'Electron' : 'Web'}</strong></div>
        <div>Online: <strong>{status.isOnline ? 'Yes' : 'No'}</strong></div>
      </div>

      <button
        onClick={handleSync}
        disabled={syncing || !status.isOnline}
        style={{
          width: '100%',
          padding: '10px',
          background: syncing ? '#94a3b8' : '#3b82f6',
          color: 'white',
          border: 'none',
          borderRadius: '8px',
          cursor: syncing ? 'not-allowed' : 'pointer',
          fontWeight: 600
        }}
      >
        {syncing ? '⏳ Syncing...' : '🔄 Force Sync Now'}
      </button>

      {lastResult && (
        <div style={{
          marginTop: '10px',
          padding: '10px',
          background: lastResult.success ? '#dcfce7' : '#fee2e2',
          borderRadius: '8px',
          fontSize: '13px',
          color: lastResult.success ? '#166534' : '#991b1b'
        }}>
          {lastResult.message || lastResult.error}
        </div>
      )}
    </div>
  );
}

export default SyncStatus;