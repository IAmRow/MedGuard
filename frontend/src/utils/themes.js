// src/utils/themes.js - 7 COMPLETE THEME SYSTEMS (FIXED SYNTAX)

export const themes = {
  // ========== THEME 1: ORIGINAL (Your Current Blue/White) ==========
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
      scanBg: '#f1f5f9',
      gradientGreen: 'linear-gradient(135deg, #10b981 0%, #34d399 100%)',
      gradientPurple: 'linear-gradient(135deg, #8b5cf6 0%, #a78bfa 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#10b981',
      badgeOffline: '#64748b',
      searchBg: '#f8fafc',
      loginBg: '#f0f9ff'
    },
    shadows: {
      card: '0 10px 30px rgba(0,0,0,0.08)',
      cardHover: '0 20px 40px rgba(0,0,0,0.1)',
      elevated: '0 4px 15px rgba(0,0,0,0.1)',
      button: '0 4px 6px rgba(37, 99, 235, 0.2)',
      glow: '0 0 20px rgba(59, 130, 246, 0.3)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '16px',
      xl: '20px',
      xxl: '24px'
    }
  },

  // ========== THEME 2: DARK MODE (Black/Gray/Blue-Red) ==========
  darkMode: {
    name: 'Dark Mode',
    colors: {
      pageBg: '#0f172a',
      headerBg: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
      cardBg: '#1e293b',
      inputBg: '#334155',
      hoverBg: '#334155',
      textPrimary: '#f1f5f9',
      textSecondary: '#cbd5e1',
      textMuted: '#94a3b8',
      textInverse: '#0f172a',
      primary: '#3b82f6',
      primaryHover: '#2563eb',
      secondary: '#ef4444',
      success: '#22c55e',
      warning: '#f59e0b',
      danger: '#dc2626',
      info: '#06b6d4',
      border: '#334155',
      borderFocus: '#3b82f6',
      aiGreen: '#3b82f6',
      aiBlue: '#ef4444',
      noduleHover: '#60a5fa',
      scanBg: '#1e293b',
      gradientGreen: 'linear-gradient(135deg, #3b82f6 0%, #60a5fa 100%)',
      gradientPurple: 'linear-gradient(135deg, #ef4444 0%, #f87171 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#3b82f6',
      badgeOffline: '#64748b',
      searchBg: '#1e293b',
      loginBg: '#0f172a'
    },
    shadows: {
      card: '0 10px 30px rgba(0,0,0,0.5)',
      cardHover: '0 20px 40px rgba(59, 130, 246, 0.25)',
      elevated: '0 4px 15px rgba(0,0,0,0.4)',
      button: '0 4px 6px rgba(59, 130, 246, 0.3)',
      glow: '0 0 20px rgba(59, 130, 246, 0.5)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '16px',
      xl: '20px',
      xxl: '24px'
    }
  },

  // ========== THEME 3: EMERALD BABYBLUE ==========
  emeraldBabyBlue: {
    name: 'Emerald & Baby Blue',
    colors: {
      pageBg: '#f0fdf4',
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
      scanBg: '#f0f9ff',
      gradientGreen: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
      gradientPurple: 'linear-gradient(135deg, #60a5fa 0%, #93c5fd 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#059669',
      badgeOffline: '#6b7280',
      searchBg: '#f0f9ff',
      loginBg: '#ecfdf5'
    },
    shadows: {
      card: '0 10px 30px rgba(5, 150, 105, 0.1)',
      cardHover: '0 20px 40px rgba(5, 150, 105, 0.2)',
      elevated: '0 4px 15px rgba(6, 78, 59, 0.15)',
      button: '0 4px 6px rgba(5, 150, 105, 0.25)',
      glow: '0 0 20px rgba(5, 150, 105, 0.3)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '16px',
      xl: '20px',
      xxl: '24px'
    }
  },

  // ========== THEME 4: PINK VIOLET ==========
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
      scanBg: '#fdf4ff',
      gradientGreen: 'linear-gradient(135deg, #ec4899 0%, #f472b6 100%)',
      gradientPurple: 'linear-gradient(135deg, #8b5cf6 0%, #a78bfa 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#ec4899',
      badgeOffline: '#6b7280',
      searchBg: '#fdf4ff',
      loginBg: '#fdf2f8'
    },
    shadows: {
      card: '0 10px 30px rgba(236, 72, 153, 0.1)',
      cardHover: '0 20px 40px rgba(236, 72, 153, 0.2)',
      elevated: '0 4px 15px rgba(131, 24, 67, 0.15)',
      button: '0 4px 6px rgba(236, 72, 153, 0.25)',
      glow: '0 0 20px rgba(236, 72, 153, 0.3)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '16px',
      xl: '20px',
      xxl: '24px'
    }
  },

  // ========== THEME 5: MIDNIGHT OCEAN ==========
  midnightOcean: {
    name: 'Midnight Ocean',
    colors: {
      pageBg: '#f0f9ff',
      headerBg: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 100%)',
      cardBg: '#ffffff',
      inputBg: '#e0f2fe',
      hoverBg: '#bae6fd',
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
      scanBg: '#e0f2fe',
      gradientGreen: 'linear-gradient(135deg, #14b8a6 0%, #2dd4bf 100%)',
      gradientPurple: 'linear-gradient(135deg, #0ea5e9 0%, #38bdf8 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#14b8a6',
      badgeOffline: '#64748b',
      searchBg: '#e0f2fe',
      loginBg: '#f0f9ff'
    },
    shadows: {
      card: '0 10px 30px rgba(14, 165, 233, 0.15)',
      cardHover: '0 20px 40px rgba(14, 165, 233, 0.25)',
      elevated: '0 4px 15px rgba(12, 74, 110, 0.2)',
      button: '0 4px 6px rgba(14, 165, 233, 0.3)',
      glow: '0 0 20px rgba(14, 165, 233, 0.3)'
    },
    borderRadius: {
      sm: '8px',
      md: '12px',
      lg: '20px',
      xl: '24px',
      xxl: '32px'
    }
  },

  // ========== THEME 6: MONOCHROME ==========
  monochrome: {
    name: 'Monochrome',
    colors: {
      pageBg: '#f3f4f6',
      headerBg: 'linear-gradient(135deg, #111827 0%, #374151 50%, #6b7280 100%)',
      cardBg: '#ffffff',
      inputBg: '#f9fafb',
      hoverBg: '#e5e7eb',
      textPrimary: '#111827',
      textSecondary: '#4b5563',
      textMuted: '#6b7280',
      textInverse: '#ffffff',
      primary: '#4b5563',
      primaryHover: '#374151',
      secondary: '#9ca3af',
      success: '#22c55e',
      warning: '#f59e0b',
      danger: '#ef4444',
      info: '#3b82f6',
      border: '#d1d5db',
      borderFocus: '#4b5563',
      aiGreen: '#6b7280',
      aiBlue: '#9ca3af',
      noduleHover: '#d1d5db',
      scanBg: '#f9fafb',
      gradientGreen: 'linear-gradient(135deg, #374151 0%, #6b7280 100%)',
      gradientPurple: 'linear-gradient(135deg, #6b7280 0%, #9ca3af 100%)',
      badgePending: '#f59e0b',
      badgeCached: '#6b7280',
      badgeOffline: '#4b5563',
      searchBg: '#f9fafb',
      loginBg: '#f3f4f6'
    },
    shadows: {
      card: '0 10px 30px rgba(0,0,0,0.1)',
      cardHover: '0 20px 40px rgba(0,0,0,0.15)',
      elevated: '0 4px 15px rgba(0,0,0,0.1)',
      button: '0 4px 6px rgba(75, 85, 99, 0.3)',
      glow: '0 0 20px rgba(75, 85, 99, 0.3)'
    },
    borderRadius: {
      sm: '4px',
      md: '8px',
      lg: '12px',
      xl: '16px',
      xxl: '20px'
    }
  },

  // ========== THEME 7: GALAXY ==========
  galaxy: {
    name: 'Galaxy',
    colors: {
      pageBg: '#f5f3ff',
      headerBg: 'linear-gradient(135deg, #2e1065 0%, #5b21b6 50%, #7c3aed 100%)',
      cardBg: 'rgba(255,255,255,0.9)',
      inputBg: 'rgba(255,255,255,0.8)',
      hoverBg: 'rgba(139, 92, 246, 0.1)',
      textPrimary: '#2e1065',
      textSecondary: '#5b21b6',
      textMuted: '#7c3aed',
      textInverse: '#ffffff',
      primary: '#7c3aed',
      primaryHover: '#6d28d9',
      secondary: '#06b6d4',
      success: '#10b981',
      warning: '#fbbf24',
      danger: '#f43f5e',
      info: '#60a5fa',
      border: 'rgba(139, 92, 246, 0.3)',
      borderFocus: '#7c3aed',
      aiGreen: '#fbbf24',
      aiBlue: '#06b6d4',
      noduleHover: '#c084fc',
      scanBg: '#ede9fe',
      gradientGreen: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)',
      gradientPurple: 'linear-gradient(135deg, #7c3aed 0%, #06b6d4 100%)',
      badgePending: '#fbbf24',
      badgeCached: '#7c3aed',
      badgeOffline: '#60a5fa',
      searchBg: '#f5f3ff',
      loginBg: '#ede9fe'
    },
    shadows: {
      card: '0 10px 30px rgba(124, 58, 237, 0.15)',
      cardHover: '0 20px 40px rgba(124, 58, 237, 0.25)',
      elevated: '0 4px 15px rgba(46, 16, 101, 0.15)',
      button: '0 4px 6px rgba(124, 58, 237, 0.3)',
      glow: '0 0 20px rgba(124, 58, 237, 0.4)'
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

// Helper to get current theme
export const getCurrentTheme = () => {
  const saved = localStorage.getItem('medicalPlatformTheme');
  return themes[saved] || themes.original;
};

export const setTheme = (themeName) => {
  localStorage.setItem('medicalPlatformTheme', themeName);
  window.dispatchEvent(new Event('theme-changed'));
};

export const getAllThemes = () => Object.keys(themes).map(key => ({
  key,
  name: themes[key].name
}));