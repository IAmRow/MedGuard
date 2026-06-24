// utils/role.js
export function getCurrentRole() {
  const isElectron = !!window.electronAPI;
  const isOnline = navigator.onLine;  // or from unifiedApi.isOnline()
  
  if (!isElectron) return 'web';
  if (isOnline) return 'electron_slave';
  return 'electron_master';
}