// src/hooks/useTheme.js
import React, { useContext, createContext, useState, useEffect } from 'react';

// ==================== 7 COMPLETE THEME SYSTEMS ====================
const themes = {
  // THEME 1: ORIGINAL (Blue/White - Your Current)
  original: {
    name: 'Original',
    colors: {
      pageBg: '#f8fafc',
      headerBg: 'linear-gradient(135deg, #1e40af 0%, #3b82f6 100%)',
      cardBg: '#ffffff',
      inputBg: '#ffffff',
      hoverBg: '#eff6ff',
      textPrimary: '#1e293b',
      textSecondary: '#64748b',
      textMuted: '#94a3b8',
      textInverse: '#ffffff',
      primary: '#2563eb',
      primaryHover: '#1d4ed8',
      secondary: '#8b5cf6',
      success: '#10b981',
      warning: '#f59e0b',
      danger: '#ef4444',
      info: '#06b6d4',
      border: '#e2e8f0',
      borderFocus: '#3b82f6',
      aiGreen: '#22c55e',
      aiBlue: '#3b82f6',
      noduleHover: '#8b5cf6',
      gradientGreen: 'linear-gradient(135deg, #10b981 0%, #34d399 100%)',
      gradientPurple: 'linear-gradient(135deg, #8b5cf6 0%, #a78bfa 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#10b981',
      badgeOffline: '#64748b'
    },
    shadows: {
      card: '0 10px 30px rgba(0,0,0,0.08)',
      cardHover: '0 20px 40px rgba(0,0,0,0.1)',
      elevated: '0 4px 15px rgba(0,0,0,0.1)',
      button: '0 4px 6px rgba(37, 99, 235, 0.2)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '16px',
      xl: '20px',
      xxl: '24px'
    }
  },

  // THEME 2: DARK MODE (Black/Gray/Blue-Red)
  darkMode: {
    name: 'Dark Mode',
    colors: {
      pageBg: '#0a0a0f',
      headerBg: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
      cardBg: '#1a1a2e',
      inputBg: '#162032',
      hoverBg: '#1e293b',
      textPrimary: '#e2e8f0',
      textSecondary: '#94a3b8',
      textMuted: '#64748b',
      textInverse: '#0a0a0f',
      primary: '#3b82f6',
      primaryHover: '#2563eb',
      secondary: '#ef4444',
      success: '#22c55e',
      warning: '#f59e0b',
      danger: '#dc2626',
      info: '#06b6d4',
      border: '#1e293b',
      borderFocus: '#3b82f6',
      aiGreen: '#3b82f6',
      aiBlue: '#ef4444',
      noduleHover: '#60a5fa',
      gradientGreen: 'linear-gradient(135deg, #3b82f6 0%, #60a5fa 100%)',
      gradientPurple: 'linear-gradient(135deg, #ef4444 0%, #f87171 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#3b82f6',
      badgeOffline: '#64748b'
    },
    shadows: {
      card: '0 10px 30px rgba(0,0,0,0.5)',
      cardHover: '0 20px 40px rgba(59, 130, 246, 0.25)',
      elevated: '0 4px 15px rgba(0,0,0,0.4)',
      button: '0 4px 6px rgba(59, 130, 246, 0.3)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '16px',
      xl: '20px',
      xxl: '24px'
    }
  },

  // THEME 3: EMERALD BABYBLUE (Emerald + Baby Blue)
  emeraldBabyBlue: {
    name: 'Emerald & Baby Blue',
    colors: {
      pageBg: '#ecfdf5',
      headerBg: 'linear-gradient(135deg, #059669 0%, #10b981 50%, #60a5fa 100%)',
      cardBg: '#ffffff',
      inputBg: '#f0f9ff',
      hoverBg: '#d1fae5',
      textPrimary: '#064e3b',
      textSecondary: '#065f46',
      textMuted: '#6b7280',
      textInverse: '#ffffff',
      primary: '#059669',
      primaryHover: '#047857',
      secondary: '#60a5fa',
      success: '#10b981',
      warning: '#f59e0b',
      danger: '#ef4444',
      info: '#3b82f6',
      border: '#a7f3d0',
      borderFocus: '#059669',
      aiGreen: '#059669',
      aiBlue: '#60a5fa',
      noduleHover: '#34d399',
      gradientGreen: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
      gradientPurple: 'linear-gradient(135deg, #60a5fa 0%, #93c5fd 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#059669',
      badgeOffline: '#6b7280'
    },
    shadows: {
      card: '0 10px 30px rgba(5, 150, 105, 0.1)',
      cardHover: '0 20px 40px rgba(5, 150, 105, 0.2)',
      elevated: '0 4px 15px rgba(6, 78, 59, 0.15)',
      button: '0 4px 6px rgba(5, 150, 105, 0.25)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '16px',
      xl: '20px',
      xxl: '24px'
    }
  },

  // THEME 4: PINK VIOLET (Pink + Violet)
  pinkViolet: {
    name: 'Pink & Violet',
    colors: {
      pageBg: '#fdf2f8',
      headerBg: 'linear-gradient(135deg, #ec4899 0%, #db2777 50%, #8b5cf6 100%)',
      cardBg: '#ffffff',
      inputBg: '#fdf4ff',
      hoverBg: '#fce7f3',
      textPrimary: '#831843',
      textSecondary: '#9d174d',
      textMuted: '#6b7280',
      textInverse: '#ffffff',
      primary: '#ec4899',
      primaryHover: '#db2777',
      secondary: '#8b5cf6',
      success: '#10b981',
      warning: '#f59e0b',
      danger: '#ef4444',
      info: '#06b6d4',
      border: '#fbcfe8',
      borderFocus: '#ec4899',
      aiGreen: '#ec4899',
      aiBlue: '#8b5cf6',
      noduleHover: '#f472b6',
      gradientGreen: 'linear-gradient(135deg, #ec4899 0%, #f472b6 100%)',
      gradientPurple: 'linear-gradient(135deg, #8b5cf6 0%, #a78bfa 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#ec4899',
      badgeOffline: '#6b7280'
    },
    shadows: {
      card: '0 10px 30px rgba(236, 72, 153, 0.1)',
      cardHover: '0 20px 40px rgba(236, 72, 153, 0.2)',
      elevated: '0 4px 15px rgba(131, 24, 67, 0.15)',
      button: '0 4px 6px rgba(236, 72, 153, 0.25)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '16px',
      xl: '20px',
      xxl: '24px'
    }
  },

  // THEME 5: MIDNIGHT OCEAN (Deep Blue Cyan)
  midnightOcean: {
    name: 'Midnight Ocean',
    colors: {
      pageBg: '#0c4a6e',
      headerBg: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 100%)',
      cardBg: '#f0f9ff',
      inputBg: '#ffffff',
      hoverBg: '#e0f2fe',
      textPrimary: '#0c4a6e',
      textSecondary: '#0369a1',
      textMuted: '#64748b',
      textInverse: '#ffffff',
      primary: '#0ea5e9',
      primaryHover: '#0284c7',
      secondary: '#06b6d4',
      success: '#14b8a6',
      warning: '#f59e0b',
      danger: '#f43f5e',
      info: '#8b5cf6',
      border: '#bae6fd',
      borderFocus: '#0ea5e9',
      aiGreen: '#14b8a6',
      aiBlue: '#0ea5e9',
      noduleHover: '#22d3ee',
      gradientGreen: 'linear-gradient(135deg, #14b8a6 0%, #2dd4bf 100%)',
      gradientPurple: 'linear-gradient(135deg, #0ea5e9 0%, #38bdf8 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#14b8a6',
      badgeOffline: '#64748b'
    },
    shadows: {
      card: '0 10px 30px rgba(14, 165, 233, 0.15)',
      cardHover: '0 20px 40px rgba(14, 165, 233, 0.25)',
      elevated: '0 4px 15px rgba(12, 74, 110, 0.2)',
      button: '0 4px 6px rgba(14, 165, 233, 0.3)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '20px',
      xl: '24px',
      xxl: '32px'
    }
  },

  // THEME 6: MONOCHROME (Black Gray LightGray)
  monochrome: {
    name: 'Monochrome',
    colors: {
      pageBg: '#000000',
      headerBg: 'linear-gradient(135deg, #000000 0%, #1f2937 50%, #4b5563 100%)',
      cardBg: '#1f2937',
      inputBg: '#374151',
      hoverBg: '#4b5563',
      textPrimary: '#f9fafb',
      textSecondary: '#d1d5db',
      textMuted: '#9ca3af',
      textInverse: '#000000',
      primary: '#6b7280',
      primaryHover: '#4b5563',
      secondary: '#9ca3af',
      success: '#22c55e',
      warning: '#f59e0b',
      danger: '#ef4444',
      info: '#3b82f6',
      border: '#374151',
      borderFocus: '#6b7280',
      aiGreen: '#9ca3af',
      aiBlue: '#d1d5db',
      noduleHover: '#e5e7eb',
      gradientGreen: 'linear-gradient(135deg, #374151 0%, #6b7280 100%)',
      gradientPurple: 'linear-gradient(135deg, #6b7280 0%, #9ca3af 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#6b7280',
      badgeOffline: '#4b5563'
    },
    shadows: {
      card: '0 10px 30px rgba(0,0,0,0.5)',
      cardHover: '0 20px 40px rgba(107, 114, 128, 0.3)',
      elevated: '0 4px 15px rgba(0,0,0,0.4)',
      button: '0 4px 6px rgba(107, 114, 128, 0.3)'
    },
    borderRadius: {
      sm: '4px',
      md: '8px',
      lg: '12px',
      xl: '16px',
      xxl: '20px'
    }
  },

  // THEME 7: GALAXY (Space theme with stars/dots)
  galaxy: {
    name: 'Galaxy',
    colors: {
      pageBg: '#0f0c29',
      headerBg: 'linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%)',
      cardBg: 'rgba(255,255,255,0.05)',
      inputBg: 'rgba(255,255,255,0.1)',
      hoverBg: 'rgba(255,255,255,0.15)',
      textPrimary: '#e0e7ff',
      textSecondary: '#a5b4fc',
      textMuted: '#818cf8',
      textInverse: '#0f0c29',
      primary: '#8b5cf6',
      primaryHover: '#7c3aed',
      secondary: '#06b6d4',
      success: '#10b981',
      warning: '#fbbf24',
      danger: '#f43f5e',
      info: '#60a5fa',
      border: 'rgba(139, 92, 246, 0.3)',
      borderFocus: '#8b5cf6',
      aiGreen: '#fbbf24',
      aiBlue: '#06b6d4',
      noduleHover: '#c084fc',
      gradientGreen: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)',
      gradientPurple: 'linear-gradient(135deg, #8b5cf6 0%, #06b6d4 100%)',
      badgePending: '#fbbf24',
      badgeCached: '#8b5cf6',
      badgeOffline: '#60a5fa'
    },
    shadows: {
      card: '0 10px 30px rgba(139, 92, 246, 0.2), inset 0 0 20px rgba(139, 92, 246, 0.05)',
      cardHover: '0 20px 40px rgba(139, 92, 246, 0.3), 0 0 30px rgba(6, 182, 212, 0.2)',
      elevated: '0 4px 15px rgba(0,0,0,0.5), 0 0 20px rgba(139, 92, 246, 0.1)',
      button: '0 4px 6px rgba(139, 92, 246, 0.4), 0 0 10px rgba(139, 92, 246, 0.3)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '20px',
      xl: '28px',
      xxl: '36px'
    },
    special: {
      isGalaxy: true,
      starColor: '#fbbf24'
    }
  }
};

// Create context
const ThemeContext = createContext();

// Theme Provider Component
export function ThemeProvider({ children }) {
  const [currentTheme, setCurrentTheme] = useState(() => {
    const saved = localStorage.getItem('medicalPlatformTheme');
    return themes[saved] || themes.original;
  });

  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === 'medicalPlatformTheme') {
        const saved = localStorage.getItem('medicalPlatformTheme');
        setCurrentTheme(themes[saved] || themes.original);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  useEffect(() => {
    // Apply theme colors to CSS variables for global visibility
    const root = document.documentElement;
    const { colors } = currentTheme;
    Object.keys(colors).forEach(key => {
      root.style.setProperty(`--theme-${key}`, colors[key]);
    });
    
    // Also set body background and text for extra safety
    document.body.style.backgroundColor = colors.pageBg;
    document.body.style.color = colors.textPrimary;
  }, [currentTheme]);

  const changeTheme = (themeKey) => {
    localStorage.setItem('medicalPlatformTheme', themeKey);
    setCurrentTheme(themes[themeKey]);
  };

  return (
    <ThemeContext.Provider value={{ theme: currentTheme, changeTheme, allThemes: themes }}>
      {children}
    </ThemeContext.Provider>
  );
}

// Custom hook to use theme
export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}