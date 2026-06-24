import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import GalaxyBackground from '../components/GalaxyBackground';

const RoleSelection = () => {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const [showPatientOptions, setShowPatientOptions] = useState(false);

  const handleRoleSelect = (role) => {
    if (role === 'patient') {
      setShowPatientOptions(true);
    } else {
      navigate(`/login?role=${role}`);
    }
  };

  const roles = [
    { 
      id: 'admin', 
      title: 'Admin', 
      icon: '🔐', 
      desc: 'System management and settings',
      color: theme.colors.primary,
      gradient: theme.colors.gradientPurple || 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)'
    },
    { 
      id: 'doctor', 
      title: 'Doctor', 
      icon: '👨‍⚕️', 
      desc: 'Patient care and AI analysis',
      color: theme.colors.success,
      gradient: theme.colors.gradientGreen || 'linear-gradient(135deg, #10b981 0%, #34d399 100%)'
    },
    { 
      id: 'secretary', 
      title: 'Secretary', 
      icon: '📋', 
      desc: 'Reservations and daily schedule',
      color: theme.colors.info,
      gradient: theme.colors.headerBg || 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)'
    },
    { 
        id: 'patient', 
        title: 'Patient', 
        icon: '🏥', 
        desc: 'View notes and bookings',
        color: theme.colors.warning,
        gradient: theme.colors.gradientOrange || 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%)'
      }
  ];

  return (
    <div style={{ 
      minHeight: '100vh', 
      display: 'flex', 
      flexDirection: 'column', 
      alignItems: 'center', 
      justifyContent: 'center',
      background: theme.colors.pageBg,
      position: 'relative',
      padding: '20px'
    }}>
      {theme.special?.isGalaxy && <GalaxyBackground />}
      
      {!showPatientOptions ? (
        <>
          <div style={{ position: 'relative', zIndex: 1, textAlign: 'center', marginBottom: '50px' }}>
            <h1 style={{ 
              fontSize: '3.5rem', 
              fontWeight: 800, 
              color: theme.colors.textInverse,
              marginBottom: '10px',
              textShadow: theme.special?.isGalaxy ? '0 0 20px rgba(139, 92, 246, 0.8)' : '0 2px 4px rgba(0,0,0,0.2)'
            }}>
              Medical Platform
            </h1>
            <p style={{ 
              fontSize: '1.5rem', 
              color: theme.colors.textInverse, 
              opacity: 0.8,
              textShadow: theme.special?.isGalaxy ? '0 0 10px rgba(6, 182, 212, 0.6)' : 'none'
            }}>
              Choose your role to continue
            </p>
          </div>

          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', 
            gap: '30px', 
            maxWidth: '1200px', 
            width: '100%',
            position: 'relative',
            zIndex: 1
          }}>
            {roles.map((role) => (
              <div 
                key={role.id}
                onClick={() => handleRoleSelect(role.id)}
                style={{
                  background: role.gradient,
                  padding: '40px 30px',
                  borderRadius: theme.borderRadius.xxl,
                  cursor: 'pointer',
                  color: 'white',
                  textAlign: 'center',
                  boxShadow: theme.shadows.card,
                  transition: 'all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
                  border: theme.special?.isGalaxy ? '1px solid rgba(255,255,255,0.2)' : 'none',
                  transformStyle: 'preserve-3d',
                  position: 'relative',
                  overflow: 'hidden'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-15px) scale(1.05)';
                  e.currentTarget.style.boxShadow = `0 20px 40px rgba(0,0,0,0.3), 0 0 30px ${role.color}44`;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'translateY(0) scale(1)';
                  e.currentTarget.style.boxShadow = theme.shadows.card;
                }}
              >
                <div style={{ fontSize: '5rem', marginBottom: '20px', display: 'block' }}>{role.icon}</div>
                <h2 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '10px' }}>{role.title}</h2>
                <p style={{ fontSize: '1.1rem', opacity: 0.9 }}>{role.desc}</p>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div style={{ position: 'relative', zIndex: 1, textAlign: 'center', width: '100%', maxWidth: '600px' }}>
          <button 
            onClick={() => setShowPatientOptions(false)}
            style={{ 
              position: 'absolute', top: '-60px', left: '0', 
              background: 'transparent', border: 'none', color: theme.colors.textInverse, 
              cursor: 'pointer', fontSize: '1.2rem', fontWeight: 'bold' 
            }}
          >
            ← Back
          </button>
          <h1 style={{ color: theme.colors.textInverse, fontSize: '3rem', marginBottom: '40px' }}>Patient Access</h1>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div 
              onClick={() => navigate('/login?role=patient')}
              style={{
                background: theme.colors.gradientPurple || 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)',
                padding: '50px', borderRadius: theme.borderRadius.xl, cursor: 'pointer', color: 'white',
                transform: 'scale(1)', transition: 'transform 0.3s'
              }}
              onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.02)'}
              onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
            >
              <h2 style={{ fontSize: '2.5rem', marginBottom: '10px' }}>🔐 Login</h2>
              <p>Already have an account? Access your records.</p>
            </div>
            <div 
              onClick={() => navigate('/register-patient')}
              style={{
                background: theme.colors.gradientGreen || 'linear-gradient(135deg, #10b981 0%, #34d399 100%)',
                padding: '50px', borderRadius: theme.borderRadius.xl, cursor: 'pointer', color: 'white',
                transform: 'scale(1)', transition: 'transform 0.3s'
              }}
              onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.02)'}
              onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
            >
              <h2 style={{ fontSize: '2.5rem', marginBottom: '10px' }}>📝 Register</h2>
              <p>New patient? Create your medical profile and book visit.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RoleSelection;
