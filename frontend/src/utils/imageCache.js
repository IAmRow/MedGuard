// src/utils/imageCache.js
const imageCache = new Map();

export async function getLocalImage(patientId, filename, type) {
  const cacheKey = `${patientId}_${type}_${filename}`;
  if (imageCache.has(cacheKey)) return imageCache.get(cacheKey);

  if (!window.electronAPI?.getLocalFile) return null;
  const result = await window.electronAPI.getLocalFile({ patientId, filename, type });
  if (result.success) {
    imageCache.set(cacheKey, result.data);
    return result.data;
  }
  return null;
}