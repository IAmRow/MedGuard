import Constants from 'expo-constants';

// For development, use your machine's IP address. 
// 10.0.2.2 is the localhost for Android emulator.
// Change this to your local network IP (e.g., 192.168.1.5) for real device testing.
const DEV_API_URL = 'http://192.168.1.23:5000'; 

export const API_URL = DEV_API_URL;

export const COLORS = {
  primary: '#3b82f6',
  secondary: '#64748b',
  success: '#10b981',
  danger: '#ef4444',
  warning: '#f59e0b',
  info: '#3b82f6',
  light: '#f8fafc',
  dark: '#0f172a',
  white: '#ffffff',
  transparent: 'transparent',
  
  // Premium Gradients
  primaryGradient: ['#3b82f6', '#2563eb'],
  galaxyGradient: ['#0f172a', '#1e1b4b', '#312e81'],
  emeraldGradient: ['#059669', '#10b981'],
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const BORDER_RADIUS = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 20,
  full: 9999,
};
