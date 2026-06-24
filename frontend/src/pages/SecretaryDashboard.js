import React from 'react';
import ReservationsView from './ReservationsView';
import { useTheme } from '../hooks/useTheme';

const SecretaryDashboard = () => {
  const { theme } = useTheme();
  return (
    <div>
      <div style={{ textAlign: 'center', marginBottom: '40px' }}>
        <h1 style={{ color: theme.colors.textPrimary, fontSize: '2.5rem' }}>📋 Secretary Dashboard</h1>
        <p style={{ color: theme.colors.textSecondary }}>Manage patient reservations and daily schedules</p>
      </div>
      
      <ReservationsView />
      
      <div style={{ padding: '20px', marginTop: '40px' }}>
        <div style={{ 
            background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
            borderRadius: theme.borderRadius.xl, 
            padding: '30px', 
            border: `1px solid ${theme.colors.border}`,
            backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none'
        }}>
            <h2 style={{ color: theme.colors.textPrimary, marginBottom: '20px' }}>🔍 Manage Existing Patients</h2>
            <p style={{ color: theme.colors.textSecondary, marginBottom: '20px' }}>Search and update patient information directly from this panel.</p>
            {/* Added a simplified search/edit bridge for Secretary */}
            <button 
                onClick={() => window.location.href = '/search'}
                style={{
                    padding: '12px 25px',
                    background: theme.colors.primary,
                    color: 'white',
                    border: 'none',
                    borderRadius: theme.borderRadius.lg,
                    cursor: 'pointer',
                    fontWeight: 600
                }}
            >
                Open Patient Directory
            </button>
        </div>
      </div>
    </div>
  );
};

export default SecretaryDashboard;
