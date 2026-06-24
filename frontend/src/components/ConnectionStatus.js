// src/components/ConnectionStatus.js
import { useState, useEffect } from 'react';

function ConnectionStatus() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isElectron, setIsElectron] = useState(false);

  useEffect(() => {
    // Check if running in Electron
    setIsElectron(!!(window.electronAPI));

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Don't show anything if online
  if (isOnline) return null;

  return (
    <div style={{
      position: 'fixed',
      bottom: '20px',
      right: '20px',
      padding: '12px 20px',
      background: '#dc2626',
      color: 'white',
      borderRadius: '8px',
      fontSize: '0.9rem',
      fontWeight: 600,
      boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
      zIndex: 1000,
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      animation: 'pulse 2s infinite'
    }}>
      <span style={{ 
        width: '8px', 
        height: '8px', 
        background: 'white', 
        borderRadius: '50%',
        display: 'inline-block'
      }}></span>
      {isElectron ? '📱 Offline Mode - Working Locally' : '🌐 Offline - Limited Functionality'}
      
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.8; }
        }
      `}</style>
    </div>
  );
}

export default ConnectionStatus;