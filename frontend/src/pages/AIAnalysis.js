// src/pages/AIAnalysis.js - Only shows patients with existing AI results
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useTheme } from '../hooks/useTheme';
import unifiedApi from '../utils/unifiedApi';
import DicomViewer from '../components/DicomViewer';

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

// ==================== DETECT ENVIRONMENT & STORAGE ====================
const isDesktopApp = () => {
  return typeof window !== 'undefined' && window.electronAPI !== undefined;
};

const createStorage = () => {
  const useSqlite = isDesktopApp() && window.electronAPI?.patientGet;

  return {
    get: async (key) => {
      try {
        if (useSqlite) {
          if (key.startsWith('patient_')) {
            const patientId = key.replace('patient_', '');
            return await window.electronAPI.patientGet(patientId);
          }
          if (key === 'all_patients') {
            return await window.electronAPI.patientsGetAll();
          }
          return await window.electronAPI.storeGet(key);
        }
        const item = localStorage.getItem(key);
        return item ? JSON.parse(item) : null;
      } catch (e) {
        console.error('Storage get error:', key, e);
        return null;
      }
    },
    set: async (key, value) => {
      try {
        if (useSqlite) {
          if (key.startsWith('patient_')) {
            const result = await window.electronAPI.patientSave(value);
            return result?.success === true;
          }
          return await window.electronAPI.storeSet(key, value);
        }
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        console.error('Storage set error:', key, e);
        return false;
      }
    }
  };
};
const storage = createStorage();

// ==================== DEEP MERGE HELPER ====================
const mergeAiResults = (localAi, apiAi) => {
  if (!apiAi) return localAi;
  if (!localAi) return apiAi;
  return {
    ...localAi,
    ...apiAi,
    resultEnsembleImage: apiAi.resultEnsembleImage ?? localAi.resultEnsembleImage,
    detectionsEnsemble: apiAi.detectionsEnsemble ?? localAi.detectionsEnsemble,
    result2dImage: apiAi.result2dImage ?? localAi.result2dImage,
    result25dImage: apiAi.result25dImage ?? localAi.result25dImage,
    detections2d: apiAi.detections2d ?? localAi.detections2d,
    detections25d: apiAi.detections25d ?? localAi.detections25d,
  };
};

// ==================== ZOOMABLE IMAGE COMPONENT (unchanged) ====================
function ZoomableImage({
  src,
  alt,
  detections = [],
  borderColor,
  modelType = '2D',
  showDetections = true,
  onHoverNodule = null,
  hoveredNoduleId = null,
  localScanData = null,
  patientId = null
}) {
  const { theme } = useTheme();
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [internalHoveredNodule, setInternalHoveredNodule] = useState(null);
  const [showCoords, setShowCoords] = useState(true);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [actualSrc, setActualSrc] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [naturalSize, setNaturalSize] = useState({ width: 512, height: 512 });
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  const containerRef = useRef(null);
  const imageRef = useRef(null);
  const lastMoveTime = useRef(0);

  const hoveredNodule = hoveredNoduleId !== null ? detections.find(d => d.id === hoveredNoduleId) : internalHoveredNodule;

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let isActive = true;

    const loadImageSource = async () => {
      setImageLoaded(false);
      setLoadError(false);

      if (localScanData && localScanData.startsWith('data:')) {
        if (isActive) setActualSrc(localScanData);
        return;
      }

      if (!src) {
        setActualSrc(null);
        return;
      }

      try {
        if (src.startsWith('data:') || (src.startsWith('http') && !src.includes('localhost'))) {
          if (isActive) setActualSrc(src);
          return;
        }

        if (isDesktopApp()) {
          const normalizedSrc = src.replace(/\\/g, '/');
          if (normalizedSrc.startsWith('files/')) {
            const parts = normalizedSrc.split('/');
            if (parts.length >= 4) {
              const type = parts[1];
              const pid = parts[2];
              const filename = parts.slice(3).join('/');
              if (window.electronAPI?.getLocalFile) {
                const result = await window.electronAPI.getLocalFile({ patientId: pid, filename, type });
                if (result.success && isActive) {
                  setActualSrc(result.data);
                  return;
                } else {
                  if (isActive) setLoadError(true);
                  return;
                }
              }
            }
          }

          if (src.startsWith('local://') || src.startsWith('local-file://')) {
            const cleanPath = src.replace('local://', '').replace('local-file://', '');
            const parts = cleanPath.split('/');
            if (parts.length >= 2 && window.electronAPI?.getLocalFile) {
              const pid = parts[0];
              const filename = parts.slice(1).join('/');
              const result = await window.electronAPI.getLocalFile({ patientId: pid, filename, type: 'image' });
              if (result.success && isActive) {
                setActualSrc(result.data);
                return;
              } else {
                if (isActive) setLoadError(true);
                return;
              }
            }
          }

          if (src.startsWith('http://localhost:5000/uploads/') && patientId) {
            const filename = src.split('/').pop();
            const types = ['scan', 'ai_2d', 'ai_25d', 'ai_ensemble'];
            for (const type of types) {
              const result = await window.electronAPI.getLocalFile({ patientId, filename, type });
              if (result.success && isActive) {
                setActualSrc(result.data);
                return;
              }
            }
            if (isActive) setLoadError(true);
            return;
          }
        }

        if (isOnline) {
          if (src.startsWith('uploads/')) {
            if (isActive) setActualSrc(`http://localhost:5000/${src}`);
          } else if (!src.startsWith('http')) {
            if (isActive) setActualSrc(`http://localhost:5000/uploads/${src}`);
          } else {
            if (isActive) setActualSrc(src);
          }
        } else {
          if (patientId && src) {
            const filename = src.split('/').pop();
            if (window.electronAPI?.getLocalFile) {
              const result = await window.electronAPI.getLocalFile({ patientId, filename, type: 'scan' });
              if (result.success && isActive) {
                setActualSrc(result.data);
                return;
              }
              const types = ['ai_2d', 'ai_25d', 'ai_ensemble'];
              for (const type of types) {
                const aiResult = await window.electronAPI.getLocalFile({ patientId, filename, type });
                if (aiResult.success && isActive) {
                  setActualSrc(aiResult.data);
                  return;
                }
              }
            }
            if (isActive) setLoadError(true);
          } else {
            if (isActive) setLoadError(true);
          }
        }
      } catch (err) {
        if (isActive) {
          console.error('Error loading image source:', err);
          setLoadError(true);
        }
      }
    };

    loadImageSource();
    return () => { isActive = false; };
  }, [src, localScanData, patientId, isOnline]);

  const handleImageLoad = () => {
    if (imageRef.current) {
      setNaturalSize({
        width: imageRef.current.naturalWidth || 512,
        height: imageRef.current.naturalHeight || 512
      });
      setImageLoaded(true);
      setLoadError(false);
    }
  };

  const handleImageError = () => {
    setLoadError(true);
    setImageLoaded(false);
  };

  const calculateCoordinates = useCallback((clientX, clientY) => {
    if (!containerRef.current || !imageRef.current) return { x: 0, y: 0 };
    const containerRect = containerRef.current.getBoundingClientRect();
    const containerAspect = containerRect.width / containerRect.height;
    const imageAspect = naturalSize.width / naturalSize.height;
    let displayedWidth, displayedHeight;
    if (containerAspect > imageAspect) {
      displayedHeight = containerRect.height;
      displayedWidth = displayedHeight * imageAspect;
    } else {
      displayedWidth = containerRect.width;
      displayedHeight = displayedWidth / imageAspect;
    }
    const imageLeft = containerRect.left + (containerRect.width - displayedWidth) / 2;
    const imageTop = containerRect.top + (containerRect.height - displayedHeight) / 2;
    const relativeX = (clientX - imageLeft - position.x) / scale;
    const relativeY = (clientY - imageTop - position.y) / scale;
    const originalX = (relativeX / displayedWidth) * naturalSize.width;
    const originalY = (relativeY / displayedHeight) * naturalSize.height;
    const clampedX = Math.max(0, Math.min(Math.round(originalX), naturalSize.width));
    const clampedY = Math.max(0, Math.min(Math.round(originalY), naturalSize.height));
    return { x: clampedX, y: clampedY };
  }, [scale, position, naturalSize]);

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setScale(Math.min(Math.max(scale * delta, 0.5), 5));
  };

  const zoomIn = () => setScale(prev => Math.min(prev * 1.2, 5));
  const zoomOut = () => setScale(prev => Math.max(prev / 1.2, 0.5));
  const resetZoom = () => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
  };

  const handleMouseDown = (e) => {
    if (scale > 1) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
    }
  };

  const handleMouseMove = useCallback((e) => {
    const now = Date.now();
    if (now - lastMoveTime.current < 50) return;
    lastMoveTime.current = now;
    const coords = calculateCoordinates(e.clientX, e.clientY);
    setMousePos(coords);
    let hovered = null;
    if (detections.length > 0 && naturalSize.width > 0) {
      for (const d of detections) {
        const center = d.center;
        if (!center || (!center.x && center.x !== 0) || (!center.y && center.y !== 0)) continue;
        const centerX = center.x > 1 ? center.x : center.x * naturalSize.width;
        const centerY = center.y > 1 ? center.y : center.y * naturalSize.height;
        const distance = Math.sqrt(Math.pow(coords.x - centerX, 2) + Math.pow(coords.y - centerY, 2));
        const threshold = Math.max(20, 40 / scale);
        if (distance < threshold) {
          hovered = d;
          break;
        }
      }
    }
    if (hovered?.id !== internalHoveredNodule?.id) {
      setInternalHoveredNodule(hovered);
      if (onHoverNodule) onHoverNodule(hovered ? hovered.id : null);
    }
    if (isDragging) {
      setPosition({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
    }
  }, [calculateCoordinates, detections, isDragging, dragStart, scale, naturalSize, onHoverNodule, internalHoveredNodule]);

  const handleMouseUp = () => setIsDragging(false);
  const handleMouseLeave = () => {
    setIsDragging(false);
    setInternalHoveredNodule(null);
    if (onHoverNodule) onHoverNodule(null);
  };

  const buttonStyle = {
    padding: '8px 14px',
    background: theme.colors.cardBg,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: theme.borderRadius.md,
    cursor: 'pointer',
    fontSize: '0.9rem',
    fontWeight: 600,
    color: theme.colors.textSecondary,
    transition: 'all 0.2s ease'
  };

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', gap: '10px', marginBottom: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <button onClick={zoomOut} style={buttonStyle} title="Zoom Out">−</button>
        <span style={{ padding: '5px 10px', background: theme.colors.hoverBg, borderRadius: theme.borderRadius.sm, fontSize: '0.9rem', fontWeight: 600, color: theme.colors.textSecondary, minWidth: '50px', textAlign: 'center' }}>
          {Math.round(scale * 100)}%
        </span>
        <button onClick={zoomIn} style={buttonStyle} title="Zoom In">+</button>
        <button onClick={resetZoom} style={{ ...buttonStyle, background: theme.colors.primary, color: theme.colors.textInverse }} title="Reset">Reset</button>
        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.9rem', color: theme.colors.textSecondary, cursor: 'pointer', marginLeft: 'auto' }}>
          <input type="checkbox" checked={showCoords} onChange={(e) => setShowCoords(e.target.checked)} />
          Show Coordinates
        </label>
      </div>

      <div
        ref={containerRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '1 / 1',
          maxHeight: '70vh',
          overflow: 'hidden',
          borderRadius: theme.borderRadius.lg,
          background: theme.special?.isDark ? '#0f172a' : '#0f172a',
          cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'crosshair'
        }}
      >
        {!actualSrc || loadError ? (
          <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', color: 'white', textAlign: 'center', padding: '20px' }}>
            <div style={{ fontSize: '48px', marginBottom: '10px' }}>🖼️</div>
            <p>{loadError ? 'Failed to load image' : 'No image available'}</p>
          </div>
        ) : (
          <>
            <img
              ref={imageRef}
              src={actualSrc}
              alt={alt}
              onLoad={handleImageLoad}
              onError={handleImageError}
              draggable={false}
              style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                transform: `translate(-50%, -50%) translate(${position.x}px, ${position.y}px) scale(${scale})`,
                transformOrigin: 'center center',
                transition: isDragging ? 'none' : 'transform 0.1s ease-out',
                userSelect: 'none',
                pointerEvents: 'none'
              }}
            />
            {imageLoaded && showDetections && detections.length > 0 && (
              <svg
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  width: '100%',
                  height: '100%',
                  transform: `translate(-50%, -50%) translate(${position.x}px, ${position.y}px) scale(${scale})`,
                  transformOrigin: 'center center',
                  transition: isDragging ? 'none' : 'transform 0.1s ease-out',
                  pointerEvents: 'none',
                  zIndex: 5
                }}
                viewBox={`0 0 ${naturalSize.width} ${naturalSize.height}`}
                preserveAspectRatio="xMidYMid meet"
              >
                {detections
                  .filter(d => (d.confidence > 0.3 || d.confidence > 30))
                  .map((d, i) => {
                    const x1 = d.bbox?.x1;
                    const y1 = d.bbox?.y1;
                    const x2 = d.bbox?.x2;
                    const y2 = d.bbox?.y2;
                    if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) return null;
                    const left = x1 > 1 ? x1 : x1 * naturalSize.width;
                    const top = y1 > 1 ? y1 : y1 * naturalSize.height;
                    const right = x2 > 1 ? x2 : x2 * naturalSize.width;
                    const bottom = y2 > 1 ? y2 : y2 * naturalSize.height;
                    const width = right - left;
                    const height = bottom - top;
                    const isHovered = hoveredNodule?.id === d.id;
                    return (
                      <g key={d.id || i}>
                        <rect
                          x={left}
                          y={top}
                          width={width}
                          height={height}
                          fill="none"
                          stroke={borderColor}
                          strokeWidth={isHovered ? 4 : 2}
                          strokeDasharray=""
                        />
                      </g>
                    );
                  })}
              </svg>
            )}
          </>
        )}
        {showCoords && imageLoaded && (
          <div style={{
            position: 'absolute',
            bottom: '12px',
            left: '12px',
            background: theme.colors.cardBg,
            padding: '10px 16px',
            borderRadius: theme.borderRadius.md,
            fontFamily: 'monospace',
            fontSize: '0.95rem',
            fontWeight: 700,
            color: internalHoveredNodule ? theme.colors.noduleHover : theme.colors.textPrimary,
            boxShadow: theme.shadows.elevated,
            zIndex: 10
          }}>
            X: {mousePos.x}px | Y: {mousePos.y}px
            {internalHoveredNodule && (
              <div style={{ marginTop: '6px', fontSize: '0.8rem', color: theme.colors.noduleHover }}>
                Nodule #{internalHoveredNodule.id}
              </div>
            )}
          </div>
        )}
        <div style={{ position: 'absolute', top: '10px', right: '10px', background: 'rgba(0,0,0,0.6)', color: 'white', padding: '4px 10px', borderRadius: theme.borderRadius.sm, fontSize: '0.8rem', fontWeight: 600 }}>
          {Math.round(scale * 100)}%
        </div>
      </div>
    </div>
  );
}

// ==================== MAIN AI ANALYSIS COMPONENT (ONLY PATIENTS WITH RESULTS) ====================
function AIAnalysis() {
  const { theme } = useTheme();
  const [patients, setPatients] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [results, setResults] = useState(null);
  const [viewMode, setViewMode] = useState('current');
  const [isElectron, setIsElectron] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const checkEnv = async () => {
      const electron = !!(window.electronAPI);
      setIsElectron(electron);
      if (electron && window.electronAPI?.isOnline) {
        setIsOnline(await window.electronAPI.isOnline());
      } else {
        setIsOnline(navigator.onLine);
      }
    };
    checkEnv();
  }, []);

  useEffect(() => {
    fetchPatients();
  }, [isElectron, isOnline]);

  const fetchPatients = async () => {
    try {
      setLoading(true);
      const patientsMap = new Map();

      // 1. Load from local storage first
      const allPatientsLocal = await storage.get('all_patients') || {};
      Object.values(allPatientsLocal).forEach(patient => {
        const id = patient._id || patient.id;
        if (id) patientsMap.set(id, { ...patient, source: 'local' });
      });

      // 2. If online, fetch from API and merge
      if (isOnline) {
        try {
          const response = await axios.get(`${API_URL}/patients?limit=5000`);
          const apiPatients = Array.isArray(response.data) ? response.data : (response.data.patients || []);
          for (const apiPatient of apiPatients) {
            const id = apiPatient._id || apiPatient.id;
            const existing = patientsMap.get(id);
            if (existing) {
              const merged = { ...apiPatient };
              if (existing.lastScan && existing.lastScan.startsWith('files/')) {
                merged.lastScan = existing.lastScan;
              }
              if (existing.aiResults) {
                merged.aiResults = {
                  ...apiPatient.aiResults,
                  ...existing.aiResults,
                  result2dImage: existing.aiResults.result2dImage?.startsWith('files/') 
                    ? existing.aiResults.result2dImage 
                    : apiPatient.aiResults?.result2dImage,
                  result25dImage: existing.aiResults.result25dImage?.startsWith('files/')
                    ? existing.aiResults.result25dImage
                    : apiPatient.aiResults?.result25dImage,
                  resultEnsembleImage: existing.aiResults.resultEnsembleImage?.startsWith('files/')
                    ? existing.aiResults.resultEnsembleImage
                    : apiPatient.aiResults?.resultEnsembleImage
                };
              }
              patientsMap.set(id, merged);
            } else {
              patientsMap.set(id, apiPatient);
            }
          }
        } catch (err) {
          console.warn('API fetch failed, using local only', err);
        }
      }

      // 3. Convert map to array and filter ONLY patients with AI results (non-empty)
      const patientsArray = Array.from(patientsMap.values()).filter(p => {
        // Check if patient has aiResults and it contains at least one detection or image
        const ai = p.aiResults;
        return ai && (
          ai.result2dImage ||
          ai.result25dImage ||
          ai.resultEnsembleImage ||
          (ai.detections2d && ai.detections2d.length > 0) ||
          (ai.detections25d && ai.detections25d.length > 0) ||
          (ai.detectionsEnsemble && ai.detectionsEnsemble.length > 0)
        );
      });

      setPatients(patientsArray);
      setLoading(false);
    } catch (err) {
      console.error('Failed to load patients:', err);
      setPatients([]);
      setLoading(false);
    }
  };

  const runAnalysis = async (patientId) => {
    if (!isOnline) {
      alert('AI Analysis requires internet connection.');
      return;
    }
    setAnalyzing(true);
    setResults(null);
    setViewMode('current');
    try {
      const res = await axios.post(`${API_URL}/ai/analyze/${patientId}`, {}, { timeout: 300000 });
      let newResults = res.data.results || res.data;

      if (isDesktopApp()) {
        console.log('🖥️ Desktop mode: downloading images...');
        const downloadIfNeeded = async (field, type) => {
          const image = newResults[field];
          if (image && !image.startsWith('files/')) {
            console.log(`⬇️ Downloading ${type} from ${image}`);
            const localPath = await unifiedApi.downloadAndSaveImage(patientId, image, type);
            if (localPath) {
              console.log(`✅ Saved ${type} to ${localPath}`);
              newResults[field] = localPath;
            } else {
              console.warn(`⚠️ Failed to download ${type}`);
            }
          }
        };
        await downloadIfNeeded('result2dImage', 'ai_2d');
        await downloadIfNeeded('result25dImage', 'ai_25d');
        await downloadIfNeeded('resultEnsembleImage', 'ai_ensemble');
        if (selectedPatient?.lastScan && !selectedPatient.lastScan.startsWith('files/')) {
          console.log(`⬇️ Downloading scan from ${selectedPatient.lastScan}`);
          const localPath = await unifiedApi.downloadAndSaveImage(patientId, selectedPatient.lastScan, 'scan');
          if (localPath) selectedPatient.lastScan = localPath;
        }
        const updatedPatient = {
          ...selectedPatient,
          aiResults: newResults,
          _lastModified: Date.now(),
          _syncPending: false
        };
        await storage.set(`patient_${patientId}`, updatedPatient);
        console.log('💾 Patient saved with local paths');
      }

      setResults(newResults);
      await fetchPatients(); // refresh list
    } catch (err) {
      alert('Analysis failed: ' + (err.response?.data?.error || err.message));
    } finally {
      setAnalyzing(false);
    }
  };

  const viewPreviousResults = () => {
    if (selectedPatient?.aiResults) {
      setResults(selectedPatient.aiResults);
      setViewMode('history');
    }
  };

  const formatDateTime = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const safePatients = Array.isArray(patients) ? patients : [];

  if (loading) {
    return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: theme.colors.pageBg }}>Loading...</div>;
  }

  return (
    <div style={{ minHeight: '100vh', background: theme.colors.pageBg, padding: '20px' }}>
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        <button onClick={() => navigate('/')} style={{ marginBottom: '20px', padding: '12px 20px', background: theme.colors.textSecondary, color: 'white', border: 'none', borderRadius: '10px', cursor: 'pointer' }}>← Back to Dashboard</button>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
          <h1 style={{ color: theme.colors.textPrimary, margin: 0 }}>🤖 AI Analysis Center</h1>
          {!isOnline && <div style={{ background: theme.colors.warning + '20', color: theme.colors.warning, padding: '10px 20px', borderRadius: '8px' }}>⚠️ Offline - AI requires internet</div>}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '25px' }}>

          {/* Patients List - only those with AI results */}
          <div style={{ background: theme.colors.cardBg, borderRadius: '20px', padding: '25px', boxShadow: theme.shadows.card, maxHeight: '700px', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 20px 0', color: theme.colors.primary }}>Patients with AI Results ({safePatients.length})</h3>

            {safePatients.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px', color: theme.colors.textSecondary }}>
                <p>No patients with AI analysis results found.</p>
                <button onClick={() => navigate('/')} style={{ marginTop: '20px', padding: '10px 20px', background: theme.colors.primary, color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer' }}>Go to Dashboard</button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {safePatients.map((patient) => (
                  <div
                    key={patient._id || patient.id}
                    onClick={() => { setSelectedPatient(patient); setResults(null); setViewMode('current'); }}
                    style={{ padding: '15px', borderRadius: '12px', cursor: 'pointer', border: selectedPatient?._id === patient._id ? '2px solid ' + theme.colors.primary : '1px solid ' + theme.colors.border, background: selectedPatient?._id === patient._id ? theme.colors.hoverBg : theme.colors.cardBg }}
                  >
                    <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>{patient.name}</div>
                    <div style={{ fontSize: '0.9rem', color: theme.colors.textSecondary }}>{patient.age} • {patient.gender}</div>
                    {patient.aiResults && (
                      <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                        <span style={{ fontSize: '0.8rem', color: '#10b981', background: '#dcfce7', padding: '4px 10px', borderRadius: '12px' }}>✓ AI Analyzed</span>
                        {patient.aiResults.detections2d?.length > 0 && <span style={{ fontSize: '0.8rem', color: '#22c55e', background: '#f0fdf4', padding: '4px 10px', borderRadius: '12px' }}>{patient.aiResults.detections2d.length} (2D)</span>}
                        {patient.aiResults.detections25d?.length > 0 && <span style={{ fontSize: '0.8rem', color: '#3b82f6', background: '#eff6ff', padding: '4px 10px', borderRadius: '12px' }}>{patient.aiResults.detections25d.length} (2.5D)</span>}
                        {patient.aiResults.detectionsEnsemble?.length > 0 && <span style={{ fontSize: '0.8rem', color: '#ec4899', background: '#fdf2f8', padding: '4px 10px', borderRadius: '12px' }}>{patient.aiResults.detectionsEnsemble.length} (Ensemble)</span>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Analysis Panel - same as before */}
          <div style={{ background: theme.colors.cardBg, borderRadius: '20px', padding: '25px', boxShadow: theme.shadows.card }}>
            {selectedPatient ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                  <h3 style={{ margin: 0, color: theme.colors.primary }}>{selectedPatient.name}</h3>
                  {selectedPatient.aiResults && (
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button onClick={() => setViewMode('current')} style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', cursor: 'pointer', background: viewMode === 'current' ? theme.colors.primary : theme.colors.border, color: viewMode === 'current' ? 'white' : theme.colors.textSecondary }}>New Analysis</button>
                      <button onClick={viewPreviousResults} style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', cursor: 'pointer', background: viewMode === 'history' ? '#8b5cf6' : theme.colors.border, color: viewMode === 'history' ? 'white' : theme.colors.textSecondary }}>View History</button>
                    </div>
                  )}
                </div>

                {/* Original CT Scan - only if exists */}
                {selectedPatient.lastScan && (
                  <div style={{ marginBottom: '20px' }}>
                    <p style={{ fontSize: '14px', color: theme.colors.textSecondary, marginBottom: '10px', fontWeight: 600 }}>Original CT Scan:</p>
                    <ZoomableImage
                      src={selectedPatient.lastScan}
                      alt="CT Scan"
                      detections={[]}
                      showDetections={false}
                      patientId={selectedPatient._id || selectedPatient.id}
                    />
                  </div>
                )}

                {/* Run AI Button */}
                <button onClick={() => runAnalysis(selectedPatient._id || selectedPatient.id)} disabled={analyzing || !selectedPatient.lastScan || !isOnline} style={{ width: '100%', padding: '15px', background: analyzing ? '#94a3b8' : (!selectedPatient.lastScan || !isOnline) ? '#cbd5e1' : 'linear-gradient(135deg, #dc2626 0%, #ef4444 100%)', color: 'white', border: 'none', borderRadius: '12px', fontSize: '1.1rem', fontWeight: 700, cursor: analyzing || !selectedPatient.lastScan || !isOnline ? 'not-allowed' : 'pointer' }}>
                  {analyzing ? '🔬 Analyzing...' : !isOnline ? '📴 Connect to Run AI' : !selectedPatient.lastScan ? 'No Scan Available' : '🚀 Run AI Analysis (2D, 2.5D, Ensemble)'}
                </button>

                {/* CURRENT RESULTS */}
                {results && viewMode === 'current' && (
                  <div style={{ marginTop: '25px', padding: '20px', background: '#f0fdf4', borderRadius: '12px', border: '2px solid #22c55e' }}>
                    <h4 style={{ color: '#166534', margin: '0 0 15px 0' }}>✅ New Analysis Complete - All 3 Models</h4>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '15px' }}>
                      <div style={{ background: 'white', padding: '15px', borderRadius: '10px', textAlign: 'center' }}>
                        <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#22c55e' }}>{results.summary?.total_detections_2d ?? results.detections2d?.length ?? 0}</div>
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>2D Nodules (GREEN)</div>
                      </div>
                      <div style={{ background: 'white', padding: '15px', borderRadius: '10px', textAlign: 'center' }}>
                        <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#3b82f6' }}>{results.summary?.total_detections_25d ?? results.detections25d?.length ?? 0}</div>
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>2.5D Nodules (BLUE)</div>
                      </div>
                      <div style={{ background: 'white', padding: '15px', borderRadius: '10px', textAlign: 'center' }}>
                        <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#ec4899' }}>{results.summary?.total_detections_ensemble ?? results.detectionsEnsemble?.length ?? 0}</div>
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Ensemble Nodules (PINK)</div>
                      </div>
                    </div>
                    {results.isDicom ? (
                      <DicomViewer aiResults={results} patientId={selectedPatient._id || selectedPatient.id} theme={theme} />
                    ) : (
                      <>
                        {(results.result2dImage || results.result_2d_filename) && (
                          <div style={{ marginBottom: '30px' }}>
                            <p style={{ fontSize: '14px', color: '#22c55e', marginBottom: '10px', fontWeight: 600 }}>🟢 2D Model Result</p>
                            <ZoomableImage src={results.result2dImage || results.result_2d_filename} alt="2D AI Detection" detections={results.detections2d || []} borderColor="#22c55e" modelType="2D" patientId={selectedPatient._id || selectedPatient.id} />
                          </div>
                        )}
                        {(results.result25dImage || results.result_25d_filename) && (
                          <div style={{ marginBottom: '30px' }}>
                            <p style={{ fontSize: '14px', color: '#3b82f6', marginBottom: '10px', fontWeight: 600 }}>🔵 2.5D Model Result</p>
                            <ZoomableImage src={results.result25dImage || results.result_25d_filename} alt="2.5D AI Detection" detections={results.detections25d || []} borderColor="#3b82f6" modelType="2.5D" patientId={selectedPatient._id || selectedPatient.id} />
                          </div>
                        )}
                        {(results.resultEnsembleImage || results.result_ensemble_filename) && (
                          <div>
                            <p style={{ fontSize: '14px', color: '#ec4899', marginBottom: '10px', fontWeight: 600 }}>💗 Ensemble Model Result</p>
                            <ZoomableImage src={results.resultEnsembleImage || results.result_ensemble_filename} alt="Ensemble AI Detection" detections={results.detectionsEnsemble || []} borderColor="#ec4899" modelType="Ensemble" patientId={selectedPatient._id || selectedPatient.id} />
                          </div>
                        )}
                      </>
                    )}
                    {results.ensemble_config && (
                      <div style={{ marginTop: '20px', padding: '15px', background: '#f8fafc', borderRadius: '8px', fontSize: '0.9rem', color: '#475569' }}>
                        <strong>Ensemble Configuration:</strong> Conf={results.ensemble_config.conf_threshold}, IoU={results.ensemble_config.iou_threshold} • Models: {results.ensemble_config.general_model} + {results.ensemble_config.hard_model}
                      </div>
                    )}
                  </div>
                )}

                {/* HISTORY RESULTS */}
                {selectedPatient.aiResults && viewMode === 'history' && (
                  <div style={{ marginTop: '25px', padding: '20px', background: '#eff6ff', borderRadius: '12px', border: '2px solid #3b82f6' }}>
                    <h4 style={{ color: '#1e40af', margin: '0 0 15px 0' }}>📋 Previous Analysis • {formatDateTime(selectedPatient.aiResults.analyzedAt)}</h4>
                    <p style={{ marginBottom: '15px' }}>
                      <span style={{ color: '#22c55e' }}>2D: {selectedPatient.aiResults.detections2d?.length || 0}</span> |
                      <span style={{ color: '#3b82f6', marginLeft: '10px' }}>2.5D: {selectedPatient.aiResults.detections25d?.length || 0}</span> |
                      <span style={{ color: '#ec4899', marginLeft: '10px' }}>Ensemble: {selectedPatient.aiResults.detectionsEnsemble?.length || 0}</span>
                    </p>
                    {selectedPatient.aiResults.isDicom ? (
                      <DicomViewer aiResults={selectedPatient.aiResults} patientId={selectedPatient._id || selectedPatient.id} theme={theme} />
                    ) : (
                      <>
                        {selectedPatient.aiResults.result2dImage && (
                          <div style={{ marginBottom: '30px' }}>
                            <p style={{ fontSize: '14px', color: '#22c55e', marginBottom: '10px', fontWeight: 600 }}>🟢 2D Result (History)</p>
                            <ZoomableImage src={selectedPatient.aiResults.result2dImage} alt="Previous 2D Result" detections={selectedPatient.aiResults.detections2d || []} borderColor="#22c55e" modelType="2D" patientId={selectedPatient._id || selectedPatient.id} />
                          </div>
                        )}
                        {selectedPatient.aiResults.result25dImage && (
                          <div style={{ marginBottom: '30px' }}>
                            <p style={{ fontSize: '14px', color: '#3b82f6', marginBottom: '10px', fontWeight: 600 }}>🔵 2.5D Result (History)</p>
                            <ZoomableImage src={selectedPatient.aiResults.result25dImage} alt="Previous 2.5D Result" detections={selectedPatient.aiResults.detections25d || []} borderColor="#3b82f6" modelType="2.5D" patientId={selectedPatient._id || selectedPatient.id} />
                          </div>
                        )}
                        {selectedPatient.aiResults.resultEnsembleImage && (
                          <div>
                            <p style={{ fontSize: '14px', color: '#ec4899', marginBottom: '10px', fontWeight: 600 }}>💗 Ensemble Result (History)</p>
                            <ZoomableImage src={selectedPatient.aiResults.resultEnsembleImage} alt="Previous Ensemble Result" detections={selectedPatient.aiResults.detectionsEnsemble || []} borderColor="#ec4899" modelType="Ensemble" patientId={selectedPatient._id || selectedPatient.id} />
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div style={{ textAlign: 'center', color: theme.colors.textSecondary, padding: '40px' }}>
                <p>Select a patient with existing AI results to view or re-run analysis.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default AIAnalysis;