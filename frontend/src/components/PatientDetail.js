import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import unifiedApi from '../utils/unifiedApi';
import { useTheme } from '../hooks/useTheme';
import DicomViewer from './DicomViewer';

// ============================================
// DETECT ENVIRONMENT
// ============================================
const isDesktopApp = () => {
  return typeof window !== 'undefined' && window.electronAPI !== undefined;
};

// ============================================
// UNIFIED STORAGE - Works for Web and Desktop
// ============================================
// ============================================
// UNIFIED STORAGE - Works for Web and Desktop
// ============================================
// ============================================
// UNIFIED STORAGE - Works for Web and Desktop
// ============================================
const createStorage = () => {
  const useSqlite = isDesktopApp() && window.electronAPI?.patientGet;

  return {
    get: async (key) => {
      try {
        if (useSqlite) {
          if (key.startsWith('patient_')) {
            const patientId = key.replace('patient_', '');
            let patient = await window.electronAPI.patientGet(patientId);
            
            // ⚡ FOR ELECTRON: If SQLite sync hasn't finished yet, fall back to API to prevent "Not Found" error
            if (!patient && navigator.onLine) {
                try {
                    const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";
                    const res = await window.fetch(`${API_URL}/patients/${patientId}`);
                    if (res.ok) {
                        patient = await res.json();
                        // Optional: save to sqlite so it exists locally
                        if (patient) {
                            await window.electronAPI.patientSave({
                                ...patient,
                                _lastModified: Date.now(),
                                synced: true,
                                pending_sync: 0
                            });
                        }
                    }
                } catch(e) {
                    console.warn("Fallback API fetch failed:", e);
                }
            }
            
            if (patient && patient.aiResults) {
              console.log('📦 SQLite GET - Patient has AI results:', {
                hasEnsemble: !!patient.aiResults.resultEnsembleImage,
                ensembleDetections: patient.aiResults.detectionsEnsemble?.length || 0
              });
            }
            
            return patient;
          }
          if (key === 'all_patients') {
            return await window.electronAPI.patientsGetAll();
          }
          // ✅ FIXED: Use storeGet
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
            if (value && value.aiResults) {
              console.log('💾 SQLite SET - Saving patient with AI results:', {
                hasEnsemble: !!value.aiResults.resultEnsembleImage,
                ensembleDetections: value.aiResults.detectionsEnsemble?.length || 0,
                patientId: key.replace('patient_', '')
              });
            }
            
            const result = await window.electronAPI.patientSave(value);
            return result?.success === true;
          }
          // ✅ FIXED: Use storeSet
          return await window.electronAPI.storeSet(key, value);
        }
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        console.error('Storage set error:', key, e);
        return false;
      }
    },

   remove: async (key) => {
  try {
    if (useSqlite) {
      if (key.startsWith('patient_')) {
        const patientId = key.replace('patient_', '');
        console.log(`🗑️ Deleting patient from SQLite: ${patientId}`);
        const result = await window.electronAPI.patientDelete(patientId);
        console.log('🗑️ SQLite patient delete result:', result);
        return result;
      } else {
        console.log(`🗑️ Removing from electron-store: ${key}`);
        const result = await window.electronAPI.storeDelete(key);
        console.log('🗑️ electron-store remove result:', result);
        return result;
      }
    }
    localStorage.removeItem(key);
    return true;
  } catch (e) {
    console.error('Storage remove error:', key, e);
    return false;
  }
}
  };
};

const storage = createStorage();
// ============================================
// ZOOMABLE IMAGE COMPONENT (With Theme Support)
// ============================================
// ============================================
// ZOOMABLE IMAGE COMPONENT (With Theme Support) - FIXED: No server fallback for local files
// ============================================
// ============================================
// ZOOMABLE IMAGE COMPONENT (With Theme Support) - FIXED: No server fallback, tries local for server URLs
// ============================================
// ============================================
// ZOOMABLE IMAGE COMPONENT - COMPLETE FIXED VERSION
// Works with MongoDB when online, local files when offline
// ============================================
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
  patientId = null // 👈 REQUIRED: needed for local file lookup when offline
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

  // Detect if running in desktop app
  const isDesktopApp = () => {
    return typeof window !== 'undefined' && window.electronAPI !== undefined;
  };

  // Monitor online status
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

  // ==================== FIXED IMAGE LOADING ====================
  useEffect(() => {
    let isActive = true;

    const loadImageSource = async () => {
      setImageLoaded(false);
      setLoadError(false);

      // If localScanData is provided, use it immediately
      if (localScanData && localScanData.startsWith('data:')) {
        if (isActive) setActualSrc(localScanData);
        return;
      }

      if (!src) {
        setActualSrc(null);
        return;
      }

      try {
        // Already a data URL or full HTTP/HTTPS URL (but not localhost)
        if (src.startsWith('data:') || (src.startsWith('http') && !src.includes('localhost'))) {
          if (isActive) setActualSrc(src);
          return;
        }

        // Desktop app: handle local file paths
        if (isDesktopApp()) {
          // New format: files/type/patientId/filename (saved by saveLocalFile)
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
                  if (isActive) {
                    setLoadError(true);
                  }
                  return;
                }
              }
            }
          }

          // Legacy local file handling (local:// prefix)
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
                if (isActive) {
                  setLoadError(true);
                }
                return;
              }
            }
          }

          // If it's a server URL (from localhost) and we have patientId, try to load from local files
          if (src.startsWith('http://localhost:5000/uploads/') && patientId) {
            const filename = src.split('/').pop();
            // Try all possible image types
            const types = ['scan', 'ai_2d', 'ai_25d', 'ai_ensemble'];
            for (const type of types) {
              const result = await window.electronAPI.getLocalFile({ patientId, filename, type });
              if (result.success && isActive) {
                setActualSrc(result.data);
                return;
              }
            }
            // If none found, show error
            if (isActive) {
              setLoadError(true);
            }
            return;
          }
        }

        // ========== FIXED: ONLINE/OFFLINE DECISION ==========
        // If we're online, try to load from MongoDB via server
        if (isOnline) {
          const apiBase = unifiedApi.baseURL || "http://localhost:5000";
          // Server URL (web mode or online desktop)
          if (src.startsWith('uploads/')) {
            if (isActive) setActualSrc(`${apiBase}/${src}`);
          } else if (!src.startsWith('http')) {
            // Assume it's just a filename
            if (isActive) setActualSrc(`${apiBase}/uploads/${src}`);
          } else {
            // Already a full URL
            if (isActive) setActualSrc(src);
          }
        } else {
          // ========== OFFLINE MODE ==========
          // Try to load from local uploads folder using filename
          if (patientId && src) {
            const filename = src.split('/').pop();
            if (window.electronAPI?.getLocalFile) {
              // Try scan type first
              const result = await window.electronAPI.getLocalFile({ 
                patientId, 
                filename, 
                type: 'scan' 
              });
              
              if (result.success && isActive) {
                setActualSrc(result.data);
                return;
              }
              
              // If not found, try AI types
              const types = ['ai_2d', 'ai_25d', 'ai_ensemble'];
              for (const type of types) {
                const aiResult = await window.electronAPI.getLocalFile({ patientId, filename, type });
                if (aiResult.success && isActive) {
                  setActualSrc(aiResult.data);
                  return;
                }
              }
            }
            
            // If still not found, try to load from filesystem directly
            if (isActive) {
              // You might want to show a placeholder or error
              setLoadError(true);
            }
          } else {
            // No patientId, can't locate local file
            if (isActive) {
              setLoadError(true);
            }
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

    return () => {
      isActive = false;
    };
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
    const newScale = Math.min(Math.max(scale * delta, 0.5), 5);
    setScale(newScale);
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
      setDragStart({
        x: e.clientX - position.x,
        y: e.clientY - position.y
      });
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

        const distance = Math.sqrt(
          Math.pow(coords.x - centerX, 2) +
          Math.pow(coords.y - centerY, 2)
        );

        const threshold = Math.max(20, 40 / scale);
        if (distance < threshold) {
          hovered = d;
          break;
        }
      }
    }

    if (hovered?.id !== internalHoveredNodule?.id) {
      setInternalHoveredNodule(hovered);
      if (onHoverNodule) {
        onHoverNodule(hovered ? hovered.id : null);
      }
    }

    if (isDragging) {
      setPosition({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      });
    }
  }, [calculateCoordinates, detections, isDragging, dragStart, scale, naturalSize, onHoverNodule, internalHoveredNodule]);

  const handleMouseUp = () => setIsDragging(false);

  const handleMouseLeave = () => {
    setIsDragging(false);
    setInternalHoveredNodule(null);
    if (onHoverNodule) {
      onHoverNodule(null);
    }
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
      <div style={{
        display: 'flex',
        gap: '10px',
        marginBottom: '10px',
        alignItems: 'center',
        flexWrap: 'wrap'
      }}>
        <button onClick={zoomOut} style={buttonStyle} title="Zoom Out">−</button>
        <span style={{
          padding: '5px 10px',
          background: theme.colors.hoverBg,
          borderRadius: theme.borderRadius.sm,
          fontSize: '0.9rem',
          fontWeight: 600,
          color: theme.colors.textSecondary,
          minWidth: '50px',
          textAlign: 'center'
        }}>
          {Math.round(scale * 100)}%
        </span>
        <button onClick={zoomIn} style={buttonStyle} title="Zoom In">+</button>
        <button
          onClick={resetZoom}
          style={{...buttonStyle, background: theme.colors.primary, color: theme.colors.textInverse}}
          title="Reset"
        >
          Reset
        </button>
        <label style={{
          display: 'flex',
          alignItems: 'center',
          gap: '5px',
          fontSize: '0.9rem',
          color: theme.colors.textSecondary,
          cursor: 'pointer',
          marginLeft: 'auto'
        }}>
          <input
            type="checkbox"
            checked={showCoords}
            onChange={(e) => setShowCoords(e.target.checked)}
          />
          Show Coordinates
        </label>
        
        {/* Online/Offline indicator */}
        <span style={{
          padding: '4px 8px',
          borderRadius: '4px',
          fontSize: '0.7rem',
          fontWeight: 600,
          background: isOnline ? '#22c55e20' : '#ef444420',
          color: isOnline ? '#22c55e' : '#ef4444',
          border: `1px solid ${isOnline ? '#22c55e' : '#ef4444'}`
        }}>
          {isOnline ? '🟢 Online' : '🔴 Offline'}
        </span>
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
          <div style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            color: 'white',
            textAlign: 'center',
            padding: '20px'
          }}>
            <div style={{ fontSize: '48px', marginBottom: '10px' }}>🖼️</div>
            <p>{loadError ? 'Failed to load image' : 'No image available'}</p>
            {loadError && !isOnline && patientId && (
              <p style={{ fontSize: '0.8rem', marginTop: '10px', color: '#f97316' }}>
                ⚠️ Offline: Image not found in local storage
              </p>
            )}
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
              <div style={{
                marginTop: '6px',
                fontSize: '0.8rem',
                color: theme.colors.noduleHover
              }}>
                Nodule #{internalHoveredNodule.id}
              </div>
            )}
          </div>
        )}

        <div style={{
          position: 'absolute',
          top: '10px',
          right: '10px',
          background: 'rgba(0,0,0,0.6)',
          color: 'white',
          padding: '4px 10px',
          borderRadius: theme.borderRadius.sm,
          fontSize: '0.8rem',
          fontWeight: 600
        }}>
          {Math.round(scale * 100)}%
        </div>
      </div>
    </div>
  );
}

// ============================================
// MAIN PATIENT DETAIL COMPONENT
// ============================================
function PatientDetail() {
  const { theme } = useTheme();
  const { id } = useParams();
  const navigate = useNavigate();

  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dataLoaded, setDataLoaded] = useState(false);

  // Hover states for all three models
  const [hovered2DId, setHovered2DId] = useState(null);
  const [hovered25DId, setHovered25DId] = useState(null);
  const [hoveredEnsembleId, setHoveredEnsembleId] = useState(null);

  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [showDeleteInput, setShowDeleteInput] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [editForm, setEditForm] = useState({
    name: '',
    ageValue: '',
    ageUnit: 'years',
    gender: '',
    comorbidities: ''
  });

  const [doctorNotes, setDoctorNotes] = useState('');
  const [isEditingNotes, setIsEditingNotes] = useState(false);

  const [ctResults, setCtResults] = useState({
    findings: '',
    impression: '',
    radiologist: '',
    date: ''
  });
  const [isEditingCT, setIsEditingCT] = useState(false);

  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiProgress, setAiProgress] = useState({ current: 0, total: 0, status: 'idle' });

  const [showNewVisit, setShowNewVisit] = useState(false);
  const [newVisit, setNewVisit] = useState({
    complaints: '',
    dx: '',
    investigations: '',
    labs: '',
    radiology: '',
    treatment: '',
    followUpNotes: ''
  });

  const [isOffline, setIsOffline] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');
  const [operationInProgress, setOperationInProgress] = useState(false);
  const [syncPending, setSyncPending] = useState(false);
  
  // Track if this is a legacy patient that needs migration
  const [isLegacyPatient, setIsLegacyPatient] = useState(false);

  // Reactive online status
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  const isMountedRef = useRef(true);
  const isEditingRef = useRef(false);
  const isEditingNotesRef = useRef(false);   // add this
  const isEditingCTRef = useRef(false);       // add this
  const isAddingVisitRef = useRef(false);     // add this

  const syncIntervalRef = useRef(null);
  const scrollPositionRef = useRef(0);
  const folderInputRef = useRef(null);

  // ============================================
  // ONLINE STATUS LISTENER
  // ============================================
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

  // Set webkitdirectory imperatively — React doesn't reliably pass this non-standard attr to DOM
  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.webkitdirectory = true;
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  });


  // ============================================
  // SCROLL MANAGEMENT
  // ============================================
  const saveScrollPosition = useCallback(() => {
    scrollPositionRef.current = window.scrollY || document.documentElement.scrollTop || 0;
  }, [id]);

  const restoreScrollPosition = useCallback(() => {
    const savedPos = scrollPositionRef.current;
    if (savedPos > 0) {
      // Use requestAnimationFrame to restore after DOM has settled
      requestAnimationFrame(() => {
        window.scrollTo({ top: savedPos, behavior: 'instant' });
      });
    }
  }, [id]);

  // Save patient to local storage
  const saveToLocalStorage = useCallback(async (patientData) => {
    try {
      await storage.set(`patient_${id}`, patientData);

      const allPatients = await storage.get('all_patients') || {};
      allPatients[id] = {
        ...patientData,
        _lastModified: Date.now(),
        _syncPending: true
      };
      await storage.set('all_patients', allPatients);

      console.log('✅ Saved to local storage:', patientData.name || id);
      return true;
    } catch (e) {
      console.error('❌ Failed to save to local storage:', e);
      return false;
    }
  }, [id]);



  // Get patient from local storage
  const getFromLocalStorage = useCallback(async () => {
    try {
      let patient = await storage.get(`patient_${id}`);

      if (!patient) {
        const allPatients = await storage.get('all_patients') || {};
        patient = allPatients[id];
      }

      return patient;
    } catch (e) {
      console.error('❌ Failed to get from local storage:', e);
      return null;
    }
  }, [id]);

  // ============================================
  // MIGRATION HELPER
  // ============================================
  const migratePatientData = useCallback((oldPatient) => {
    if (!oldPatient) return null;
    
    if (oldPatient._lastModified) return oldPatient;
    
    console.log('🔄 Migrating legacy patient:', oldPatient.id || id);
    
    return {
      ...oldPatient,
      _lastModified: Date.now(),
      _syncPending: false,
      _migratedAt: Date.now(),
      visitHistory: oldPatient.visitHistory || [],
      visitCount: oldPatient.visitCount || (oldPatient.visitHistory?.length || 1),
      doctorNotes: oldPatient.doctorNotes || '',
      ctResults: oldPatient.ctResults || {
        findings: '',
        impression: '',
        radiologist: '',
        date: ''
      }
    };
  }, [id]);

  // ============================================
  // SYNC QUEUE MANAGEMENT
  // ============================================
  const addToSyncQueue = useCallback(async (operation, data) => {
  console.log(`[PatientDetail] Attempting to add to sync queue: ${operation}`, data);
  try {
    if (isDesktopApp() && window.electronAPI?.queueAdd) {
      console.log('[PatientDetail] Using SQLite queue');
      const result = await window.electronAPI.queueAdd({
        patientId: id,
        operationType: operation,
        data
      });

      if (result.success) {
        setSyncPending(true);
        console.log(`📤 Added to SQLite queue: ${operation} (opId: ${result.opId})`);
        // After adding, immediately check the queue (for debugging)
        if (window.electronAPI?.queueGetPending) {
          const pending = await window.electronAPI.queueGetPending();
          console.log('[PatientDetail] Current pending operations after add:', pending);
        }
        return true;
      } else {
        console.error('[PatientDetail] SQLite queue add failed:', result);
        // fallback to legacy
      }
    }

    // Fallback to localStorage queue
    console.log('[PatientDetail] Using legacy localStorage queue');
    const queue = await storage.get('sync_queue') || [];
    const filtered = queue.filter(item =>
      !(item.patientId === id && item.operation === operation)
    );
    filtered.push({
      patientId: id,
      operation,
      data,
      timestamp: Date.now(),
      attempts: 0
    });
    await storage.set('sync_queue', filtered);
    setSyncPending(true);
    console.log('📤 Added to legacy queue (fallback):', operation);
    return true;
  } catch (e) {
    console.error('❌ Failed to add to sync queue:', e);
    return false;
  }
}, [id]);






// Add the new addToDeleteQueue function right AFTER it
const addToDeleteQueue = useCallback(async (patientId) => {
  try {
    const deleteData = {
      patientId: patientId,
      deletedAt: new Date().toISOString(),
      patientName: patient?.name
    };
    
    if (isDesktopApp() && window.electronAPI?.queueAdd) {
      const result = await window.electronAPI.queueAdd({
        patientId: id,
        operationType: 'delete_patient',
        data: deleteData
      });
      
      if (result.success) {
        console.log(`📤 Added delete operation to queue with ID: ${result.opId}`);
      } else {
        console.error('Failed to add to SQLite queue');
      }
    } else {
      // Fallback to localStorage queue
      const queue = await storage.get('sync_queue') || [];
      queue.push({
        patientId: id,
        operation: 'delete_patient',
        data: deleteData,
        timestamp: Date.now(),
        attempts: 0
      });
      await storage.set('sync_queue', queue);
      console.log('📤 Added delete operation to legacy queue');
    }
    setSyncPending(true);
  } catch (e) {
    console.error('Failed to queue delete operation:', e);
  }
}, [id, patient?.name]);


  // ============================================
  // LOAD PATIENT DATA
  // ============================================
  // ============================================
// LOAD PATIENT DATA – FIXED: preserves local images
// ============================================
// ============================================
// LOAD PATIENT DATA – FIXED: preserves local images
// ============================================

const mergePatientData = (local, server) => {
  if (!local) return server;
  if (!server) return local;
  const localTime = local._lastModified || 0;
  const serverTime = server._lastModified || 0;
  const base = localTime >= serverTime ? { ...local } : { ...server };
  const other = localTime >= serverTime ? server : local;
  // Merge visits
  if (base.visitHistory && other.visitHistory) {
    const merged = [...base.visitHistory];
    for (const v of other.visitHistory) {
      if (!merged.some(ex => ex.date === v.date && ex.complaints === v.complaints && ex.dx === v.dx)) merged.push(v);
    }
    base.visitHistory = merged;
    base.visitCount = merged.length;
  } else if (other.visitHistory) {
    base.visitHistory = other.visitHistory;
    base.visitCount = other.visitHistory.length;
  }
  // Simple fields
  ['doctorNotes', 'ctResults', 'lastScan', 'aiResults', 'name', 'age', 'ageValue', 'ageUnit', 'gender', 'comorbidities'].forEach(f => {
    if (other[f] !== undefined && (base[f] === undefined || other._lastModified > base._lastModified)) base[f] = other[f];
  });
  base._lastModified = Math.max(localTime, serverTime);
  base._syncPending = localTime > serverTime;
  return base;
};


const loadPatientData = useCallback(async (showLoading = true) => {
  // Skip reload if any form is being edited
  if (isEditingRef.current || isEditingNotesRef.current || isEditingCTRef.current || isAddingVisitRef.current) {
    console.log('📝 Editing in progress, skipping reload');
    return;
  }

  if (showLoading && !patient) setLoading(true);
  console.log('📥 Loading patient:', id);

  try {
    let localPatient = await getFromLocalStorage();
    let source = 'local';

    let online = false;
    try { online = await unifiedApi.isOnline(); } catch { online = navigator.onLine; }

    let serverPatient = null;
    if (online) {
      try {
        serverPatient = await unifiedApi.getPatient(id);
        if (serverPatient) source = 'api';
      } catch (apiErr) {
        console.log('📴 API error:', apiErr.message);
      }
    }

    // Merge using timestamps
    let mergedPatient = null;
    if (localPatient && serverPatient) {
      const localTime = localPatient._lastModified || 0;
      const serverTime = serverPatient._lastModified || 0;
      const useLocal = localTime > serverTime;
      mergedPatient = {
        ...(useLocal ? serverPatient : localPatient),
        ...(useLocal ? localPatient : serverPatient),
        _lastModified: Math.max(localTime, serverTime),
        _syncPending: useLocal ? true : false  // if local is newer, mark as pending
      };
      // Merge visits
      const localVisits = localPatient.visitHistory || [];
      const serverVisits = serverPatient.visitHistory || [];
      const mergedVisits = [...(useLocal ? localVisits : serverVisits)];
      const otherVisits = useLocal ? serverVisits : localVisits;
      for (const v of otherVisits) {
        const exists = mergedVisits.some(mv => mv.date === v.date && mv.complaints === v.complaints && mv.dx === v.dx);
        if (!exists) mergedVisits.push(v);
      }
      mergedPatient.visitHistory = mergedVisits;
      mergedPatient.visitCount = mergedVisits.length;
    } else if (serverPatient) {
      mergedPatient = { ...serverPatient, _syncPending: false };
    } else if (localPatient) {
      mergedPatient = { ...localPatient };
    } else {
      mergedPatient = null;
    }

    if (mergedPatient) {
      // Preserve local image paths and DICOM data
      if (isDesktopApp() && localPatient) {
        if (localPatient.lastScan && localPatient.lastScan.startsWith('files/')) {
          mergedPatient.lastScan = localPatient.lastScan;
        }
        if (localPatient.aiResults) {
          if (!mergedPatient.aiResults) mergedPatient.aiResults = {};
          // Legacy: preserve local file paths for result images
          ['result2dImage', 'result25dImage', 'resultEnsembleImage'].forEach(field => {
            if (localPatient.aiResults[field] && localPatient.aiResults[field].startsWith('files/')) {
              mergedPatient.aiResults[field] = localPatient.aiResults[field];
            }
          });
          // DICOM: preserve slice detection data from local store
          if (localPatient.aiResults.isDicom && !mergedPatient.aiResults.isDicom) {
            ['isDicom','totalSlices','framesDir','dicomSlices','dicomSummary','detections3d'].forEach(f => {
              if (localPatient.aiResults[f] !== undefined) {
                mergedPatient.aiResults[f] = localPatient.aiResults[f];
              }
            });
          }
        }
      }

      // Save merged patient back to local storage
      await saveToLocalStorage(mergedPatient);
      setPatient(mergedPatient);
      setDataLoaded(true);
      setEditForm({
        name: mergedPatient.name || '',
        ageValue: mergedPatient.ageValue || '',
        ageUnit: mergedPatient.ageUnit || 'years',
        gender: mergedPatient.gender || '',
        comorbidities: Array.isArray(mergedPatient.comorbidities) ? mergedPatient.comorbidities.join(', ') : (mergedPatient.comorbidities || '')
      });
      setDoctorNotes(mergedPatient.doctorNotes || '');
      setCtResults(mergedPatient.ctResults || { findings: '', impression: '', radiologist: '', date: '' });
      setSyncPending(!!mergedPatient._syncPending);
      setIsOffline(!online);
    } else {
      console.log('❌ No patient data found for:', id);
      setPatient(null);
      setDataLoaded(true);
    }
  } catch (err) {
    console.error('❌ Failed to load patient:', err);
    if (isMountedRef.current) setSyncStatus('❌ Failed to load patient data');
  } finally {
    if (isMountedRef.current && showLoading) setLoading(false);
  }
}, [id, getFromLocalStorage, saveToLocalStorage]);


 // ============================================
  // RELOAD PATIENT WHEN ONLINE OR CACHE COMPLETES
  // ============================================
 useEffect(() => {
  const reloadPatient = () => {
    if (isMountedRef.current && !isEditingRef.current) {
      console.log('🔄 Reloading patient data after online/cache event');
      loadPatientData(true);
    } else if (isEditingRef.current) {
      console.log('🔄 Skipping reload because editing is in progress');
    }
  };

    // Reload when coming online
    if (isOnline) {
      reloadPatient();
    }

    // Listen for custom cache-complete event
    window.addEventListener('images-cached', reloadPatient);

    return () => {
      window.removeEventListener('images-cached', reloadPatient);
    };
  }, [isOnline]); // eslint-disable-line react-hooks/exhaustive-deps

  // Listen for patient list updates (e.g., after sync)
  useEffect(() => {
  const handlePatientUpdate = () => {
    if (patient && patient._id && !isEditingRef.current) {
      console.log('[PatientDetail] Patient list updated, reloading current patient...');
      loadPatientData(false);
    } else if (isEditingRef.current) {
      console.log('[PatientDetail] Skipping reload because editing is in progress');
    }
  };
  window.addEventListener('patient-list-updated', handlePatientUpdate);
  return () => window.removeEventListener('patient-list-updated', handlePatientUpdate);
}, [patient, loadPatientData]);

  // ============================================
  // SYNC QUEUE PROCESSING
  // ============================================
  const processSyncQueue = useCallback(async (force = false) => {
    if (!isMountedRef.current) return;

    let queue = [];
    let isUsingSqlite = false;

    if (isDesktopApp() && window.electronAPI?.queueGetPending) {
      try {
        queue = await window.electronAPI.queueGetPending();
        isUsingSqlite = true;
      } catch (err) {
        console.warn('SQLite queue read failed, falling back:', err);
      }
    }

    if (queue.length === 0 && !isUsingSqlite) {
      queue = await storage.get('sync_queue') || [];
    }

    if (queue.length === 0) {
      setSyncPending(false);
      return;
    }

    let online = false;
    try {
      online = await unifiedApi.isOnline();
    } catch (e) {
      online = navigator.onLine;
    }

    if (!online && !force) {
      console.log('📴 Still offline, skipping sync');
      return;
    }

    console.log(`🔄 Processing ${isUsingSqlite ? 'SQLite' : 'legacy'} queue:`, queue.length, 'items');
    setSyncStatus('🔄 Syncing...');

    const remaining = [];
    let successCount = 0;

    for (const item of queue) {
      const opId = item.op_id;
      const operation = item.operationType || item.operation;
      const attempts = item.attempts || 0;

      if (attempts >= 5) {
        console.log('⚠️ Max retries reached for:', operation);
        continue;
      }

      try {
        console.log('📤 Syncing:', operation);
        if (operation === 'upload_scan') {
          // SPECIAL HANDLING FOR FILE UPLOAD IN SYNC QUEUE
          const { filePath, filename, type } = item.data;
          if (isDesktopApp() && window.electronAPI?.getLocalFile) {
            const fileNameOnly = filePath.split(/[/\\]/).pop();
            const fileResult = await window.electronAPI.getLocalFile({ 
              patientId: item.patientId, 
              filename: fileNameOnly, 
              type: type || 'scan' 
            });
            
            if (fileResult.success) {
              // Convert data URL to File object
              const res = await fetch(fileResult.data);
              const blob = await res.blob();
              const fileObj = new File([blob], filename || fileNameOnly, { type: blob.type || 'image/jpeg' });
              
              // Use unifiedApi.uploadFile which now pushes to server if online
              await unifiedApi.uploadFile(item.patientId, fileObj);
              console.log('✅ File uploaded to server via sync queue');
            } else {
              throw new Error(`Local file not found for sync: ${filePath}`);
            }
          } else {
            throw new Error('Cannot sync file upload without electronAPI');
          }
        } else {
          await unifiedApi.updatePatient(item.patientId, item.data);
        }

        if (isDesktopApp() && window.electronAPI?.patientMarkSynced) {
          await window.electronAPI.patientMarkSynced(item.patientId);
        } else {
          const patientData = await getFromLocalStorage();
          if (patientData) {
            await saveToLocalStorage({ ...patientData, _syncPending: false });
          }
        }

        successCount++;

        if (isUsingSqlite && opId) {
          await window.electronAPI.queueRemove(opId);
        }

        console.log('✅ Synced:', operation);
      } catch (err) {
        console.error('❌ Sync failed:', operation, err.message);
        if (!isUsingSqlite) {
          item.attempts = attempts + 1;
        }
        remaining.push(item);
      }
    }

    if (!isUsingSqlite) {
      await storage.set('sync_queue', remaining);
    }

    if (remaining.length === 0) {
      setSyncPending(false);
    }

    if (isMountedRef.current) {
      if (successCount > 0) {
        setSyncStatus(`✅ Synced ${successCount} change(s)`);
        await loadPatientData(false);
        window.dispatchEvent(new Event('patient-list-updated'));
      } else if (remaining.length > 0) {
        setSyncStatus('⚠️ Some changes failed - will retry');
      } else {
        setSyncStatus('');
      }
      setTimeout(() => setSyncStatus(''), 3000);
    }
  }, [id, getFromLocalStorage, saveToLocalStorage, loadPatientData]);

  // ============================================
  // UNIFIED SAVE FUNCTION
  // ============================================
 const savePatientData = useCallback(async (operation, data, options = {}) => {
  const { onSuccess, skipOptimisticUpdate = false } = options;
  
  saveScrollPosition();
  setOperationInProgress(true);
  setSyncStatus('💾 Saving...');

  try {
    const currentPatient = patient || await getFromLocalStorage() || {};

    let updatedData = { ...data };

    // Safe AI results merge — preserves both legacy image and DICOM fields
    if (data.aiResults) {
      const existingAiResults = currentPatient.aiResults || {};
      updatedData.aiResults = {
        ...existingAiResults,
        ...data.aiResults,
        // Legacy image fields
        resultEnsembleImage: data.aiResults.resultEnsembleImage ?? existingAiResults.resultEnsembleImage ?? null,
        detectionsEnsemble: data.aiResults.detectionsEnsemble ?? existingAiResults.detectionsEnsemble ?? [],
        result2dImage: data.aiResults.result2dImage ?? existingAiResults.result2dImage ?? null,
        result25dImage: data.aiResults.result25dImage ?? existingAiResults.result25dImage ?? null,
        detections2d: data.aiResults.detections2d ?? existingAiResults.detections2d ?? [],
        detections25d: data.aiResults.detections25d ?? existingAiResults.detections25d ?? [],
        // DICOM fields — preserve across saves
        isDicom: data.aiResults.isDicom ?? existingAiResults.isDicom ?? false,
        totalSlices: data.aiResults.totalSlices ?? existingAiResults.totalSlices ?? 0,
        framesDir: data.aiResults.framesDir ?? existingAiResults.framesDir ?? null,
        dicomSlices: data.aiResults.dicomSlices ?? existingAiResults.dicomSlices ?? [],
        dicomSummary: data.aiResults.dicomSummary ?? existingAiResults.dicomSummary ?? {},
        detections3d: data.aiResults.detections3d ?? existingAiResults.detections3d ?? []
      };
    }

    const updatedPatient = {
      ...currentPatient,
      ...updatedData,
      id: id,
      _lastModified: Date.now(),
      _syncPending: true,
      pendingSync: true,   // for electronAPI.patientSave
      pending_sync: 1      // for SQLite column
    };

    const localSaveSuccess = await saveToLocalStorage(updatedPatient);
    if (!localSaveSuccess) throw new Error('Failed to save locally');

    if (!skipOptimisticUpdate) setPatient(updatedPatient);
    if (data.doctorNotes !== undefined) setDoctorNotes(data.doctorNotes);
    if (data.ctResults) setCtResults(data.ctResults);

    const isCurrentlyOnline = await unifiedApi.isOnline();
    if (!isCurrentlyOnline) {
      console.log('📴 Offline, adding to queue directly');
      await addToSyncQueue(operation, updatedData);
      setSyncStatus('💾 Saved locally - will sync when online');
      setSyncPending(true);
      window.dispatchEvent(new Event('patient-list-updated'));
      if (onSuccess) onSuccess();
      restoreScrollPosition();
      return { success: true, synced: false };
    }

    let apiSuccess = false;
    try {
      const serverPatient = await unifiedApi.updatePatient(id, updatedPatient);
await saveToLocalStorage(serverPatient);
setPatient(serverPatient);
      apiSuccess = true;
      if (isDesktopApp() && window.electronAPI?.patientMarkSynced) {
        await window.electronAPI.patientMarkSynced(id);
      }
      await saveToLocalStorage({ ...updatedPatient, _syncPending: false });
      setPatient(prev => ({ ...prev, _syncPending: false }));
      console.log('✅ API save successful');
      window.dispatchEvent(new Event('patient-list-updated'));
    } catch (apiErr) {
      console.log('📴 API save failed (offline?):', apiErr.message);
      await addToSyncQueue(operation, updatedData);
      setIsOffline(true);
      window.dispatchEvent(new Event('patient-list-updated'));
    }

    if (isMountedRef.current) {
      if (apiSuccess) {
  setSyncStatus('✅ Saved');
  setSyncPending(false);
  // 🔥 Notify server to broadcast to Electron
  await unifiedApi.notifyServerChange(id, 'patient_updated');
} else {
        setSyncStatus('💾 Saved locally - will sync when online');
        setSyncPending(true);
      }
      setTimeout(() => setSyncStatus(''), 2000);
    }

    if (onSuccess) onSuccess();
    restoreScrollPosition();
    return { success: true, synced: apiSuccess };
  } catch (err) {
    console.error('❌ Save error:', err);
    if (isMountedRef.current) {
      setSyncStatus('❌ Save failed: ' + err.message);
      setTimeout(() => setSyncStatus(''), 3000);
    }
    throw err;
  } finally {
    if (isMountedRef.current) setOperationInProgress(false);
  }
}, [id, patient, getFromLocalStorage, saveToLocalStorage, addToSyncQueue, saveScrollPosition, restoreScrollPosition]);

// ============================================
  // BACKGROUND SYNC
  // ============================================
  // ============================================
// BACKGROUND SYNC – FIXED: preserves local image paths
// ============================================
// ============================================
// BACKGROUND SYNC – FIXED: preserves local image paths
// ============================================


  // ============================================
  // EFFECTS
  // ============================================
  useEffect(() => {
    isMountedRef.current = true;

    loadPatientData();
    
   

    syncIntervalRef.current = setInterval(() => {
      processSyncQueue();
    }, 60000);

    const handleOnline = async () => {
      console.log('🌐 Online detected');
      setIsOffline(false);
      setSyncStatus('🌐 Back online - syncing...');
      await processSyncQueue(true);
 
    };

    const handleOffline = () => {
      console.log('📴 Offline detected');
      setIsOffline(true);
      setSyncStatus('📴 Offline mode');
      setTimeout(() => setSyncStatus(''), 2000);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      isMountedRef.current = false;
      if (syncIntervalRef.current) {
        clearInterval(syncIntervalRef.current);
      }
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadPatientData, processSyncQueue]);

  // ============================================
  // VERIFICATION EFFECT
  // ============================================
 useEffect(() => {
  if (patient && patient.aiResults) {
    console.log('🔍 Patient image paths:', {
      lastScan: patient.lastScan,
      result2dImage: patient.aiResults.result2dImage,
      result25dImage: patient.aiResults.result25dImage,
      resultEnsembleImage: patient.aiResults.resultEnsembleImage,
    });
    console.log('🔍 Has ensemble?', !!patient.aiResults.resultEnsembleImage);
  }
}, [patient]);

useEffect(() => {
  if (!isEditing && patient) {
    setEditForm({
      name: patient.name || '',
      ageValue: patient.ageValue || '',
      ageUnit: patient.ageUnit || 'years',
      gender: patient.gender || '',
      comorbidities: Array.isArray(patient.comorbidities) ? patient.comorbidities.join(', ') : (patient.comorbidities || '')
    });
  }
}, [patient, isEditing]);



 

// Add this effect to re-load when window gets focus or becomes visible
// Add this effect to re-load when window gets focus or becomes visible
useEffect(() => {
  if (!isDesktopApp()) return;

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      console.log('[PatientDetail] Tab visible, reloading data...');
      setTimeout(() => loadPatientData(false), 500);
    }
  };

  const handleWindowFocus = () => {
    console.log('[PatientDetail] Window focused, reloading...');
    setTimeout(() => loadPatientData(false), 500);
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('window-focus', handleWindowFocus);

  return () => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('window-focus', handleWindowFocus);
  };
}, [loadPatientData]);


// Real-time update listener (Electron only)
useEffect(() => {
  if (!isDesktopApp()) return;

  const handleServerUpdate = (data) => {
    console.log('[PatientDetail] Server update:', data);
    
    if (data.type === 'patient_id_changed' && data.oldId === id) {
       console.log('🔄 Redirecting to new synced ID:', data.newId);
       navigate(`/patient/${data.newId}`, { replace: true });
       return;
    }

    // Reload if this update is for the current patient or any patient update
    if (data.patientId === id || data.type === 'patient_updated' || data.type === 'sync_completed') {
      loadPatientData(false);
    }
  };

  if (window.electronAPI?.onServerUpdate) {
    const removeListener = window.electronAPI.onServerUpdate(handleServerUpdate);
    return removeListener;
  }
}, [id, loadPatientData]);

// ==================== AI PROGRESS POLLING ====================
useEffect(() => {
  let pollingInterval = null;
  const isAnalyzing = aiAnalyzing || patient?.aiProgress?.status === 'processing';

  if (isAnalyzing) {
    const fetchProgress = async () => {
      try {
        const progress = await unifiedApi.getAIProgress(id);
        setAiProgress(progress);
        
        if (progress.status === 'completed' || progress.status === 'failed') {
          clearInterval(pollingInterval);
          setAiAnalyzing(false);
          // Reload to get the final results
          loadPatientData(false);
        }
      } catch (err) {
        console.error("Error polling AI progress:", err);
      }
    };
    
    // Fetch immediately, then start interval
    fetchProgress();
    pollingInterval = setInterval(fetchProgress, 1000);
  } else if (patient?.aiProgress) {
    // If we're not actively analyzing, sync the local state with patient data
    setAiProgress(patient.aiProgress);
  }

  return () => {
    if (pollingInterval) clearInterval(pollingInterval);
  };
}, [aiAnalyzing, patient?.aiProgress?.status, id, loadPatientData]);

// ==================== SYNC COMPLETED LISTENER (NEW) ====================
useEffect(() => {
  const handleSyncCompleted = (event) => {
    console.log('[PatientDetail] Sync completed event received:', event.detail);
    // Reload patient data to get any new images/updates from server
    if (!isEditingRef.current && !isEditingNotesRef.current && !isEditingCTRef.current && !isAddingVisitRef.current) {
      loadPatientData(false);
    }
  };
  
  window.addEventListener('sync-completed', handleSyncCompleted);
  
  return () => {
    window.removeEventListener('sync-completed', handleSyncCompleted);
  };
}, [loadPatientData]);


  const forceSync = useCallback(async () => {
    saveScrollPosition();
    setSyncStatus('🔄 Force syncing...');
    await processSyncQueue(true);
   
    restoreScrollPosition();
  }, [processSyncQueue,  saveScrollPosition, restoreScrollPosition]);

  // ============================================
  // EVENT HANDLERS
  // ============================================
 const handleUpload = async (e) => {
  if (e) e.preventDefault();
  if (!file || (Array.isArray(file) && file.length === 0)) return alert("Please select a DICOM folder first.");

  saveScrollPosition();
  setUploading(true);

  try {
    const isCurrentlyOnline = await unifiedApi.isOnline();

    if (!isCurrentlyOnline) {
      // --- OFFLINE: save file locally and queue for sync ---
      console.log('📴 Offline, saving CT scan locally');

      // Convert file to base64 for saving
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = async () => {
        const base64Data = reader.result;

        // Save file using electron API
        if (isDesktopApp() && window.electronAPI?.saveLocalFile) {
          const localPath = await window.electronAPI.saveLocalFile({
            patientId: id,
            filename: file.name,
            data: base64Data,
            type: 'scan'
          });

          if (localPath.success) {
            // Update patient record with local path
            const updatedPatient = {
              ...patient,
              lastScan: localPath.path,
              aiResults: null
            };
            await saveToLocalStorage(updatedPatient);
            setPatient(updatedPatient);

            // Add to sync queue
            await addToSyncQueue('upload_scan', {
              filePath: localPath.path,
              filename: file.name,
              type: 'scan'
            });

            setSyncStatus('💾 Scan saved locally - will sync when online');
            setSyncPending(true);
            setFile(null);
          } else {
            alert('Failed to save file locally');
          }
        } else {
          alert('Offline upload not supported in web mode');
        }
        setUploading(false);
        restoreScrollPosition();
        setTimeout(() => setSyncStatus(''), 3000);
      };
      reader.onerror = () => {
        alert('Failed to read file');
        setUploading(false);
      };
      return;
    }

    // --- ONLINE: try server upload ---
    const result = await unifiedApi.uploadFile(id, file);
    
    // Clear old AI results when new scan is uploaded
    await unifiedApi.updatePatient(id, { aiResults: null });
    
    await loadPatientData(false);
    setFile(null);
    
    if (result.offline) {
      console.log('⚠️ Uploaded locally but server push failed. Adding to sync queue.');
      // Add to sync queue for later
      await addToSyncQueue('upload_scan', {
        filePath: result.path,
        filename: Array.isArray(file) ? 'dicom_folder' : file.name,
        type: 'scan'
      });
      setSyncStatus('💾 Saved locally - will sync when online');
      setSyncPending(true);
    } else {
      setSyncStatus('✅ Uploaded to server');
      // 🔥 Notify server to broadcast to Electron
      await unifiedApi.notifyServerChange(id, 'image_uploaded');
    }

  } catch (err) {
    console.error(err);
    alert("Upload failed: " + err.message);
  } finally {
    setUploading(false);
    restoreScrollPosition();
    setTimeout(() => setSyncStatus(''), 3000);
  }
};


  const handleUpdatePatient = async (e) => {
    if (e) e.preventDefault();

    const ageString = `${editForm.ageValue} ${editForm.ageUnit.charAt(0).toUpperCase() + editForm.ageUnit.slice(1)}`;
    const comorbidityList = editForm.comorbidities
      .split(',')
      .map(c => c.trim())
      .filter(c => c.length > 0);

    const updates = {
      name: editForm.name.trim(),
      age: ageString,
      ageValue: Number(editForm.ageValue),
      ageUnit: editForm.ageUnit,
      gender: editForm.gender.toLowerCase(),
      comorbidities: comorbidityList
    };

    try {
      await savePatientData('update_patient', updates, {
       onSuccess: () => {
        isEditingRef.current = false;
        setIsEditing(false);
      }
      });
    } catch (err) {
      alert("Failed to update: " + err.message);
    }
  };

  const handleSaveNotes = async (e) => {
    if (e) e.preventDefault();

    isEditingNotesRef.current = true;   // add this

    try {
      await savePatientData('update_notes', { doctorNotes }, {
        onSuccess: () => {
        setIsEditingNotes(false);
        isEditingNotesRef.current = false;   // reset
        }
      });
    } catch (err) {
      alert("Failed to save notes: " + err.message);
      isEditingNotesRef.current = false;
    }
  };

  const handleSaveCTResults = async (e) => {
    if (e) e.preventDefault();
      isEditingCTRef.current = true;   // add this

    const updatedResults = {
      ...ctResults,
      date: new Date().toISOString()
    };

    try {
      await savePatientData('update_ct', { ctResults: updatedResults }, {
        onSuccess: () =>  {
        setIsEditingCT(false);
        isEditingCTRef.current = false;   // reset
      }
      });
    } catch (err) {
      alert("Failed to save CT results: " + err.message);
      isEditingCTRef.current = false;
    }
  };

  // ============================================
  // FIXED handleRunAI - HANDLES BOTH DICOM AND LEGACY IMAGE RESULTS
  // ============================================
 const handleRunAI = async (e) => {
  if (e) e.preventDefault();
  if (!patient?.lastScan) {
    alert("Please upload a CT scan or DICOM file first");
    return;
  }

  saveScrollPosition();
  const online = await unifiedApi.isOnline();

  if (!online) {
    alert("⚠️ You are offline.\n\nAI analysis requires internet connection.");
    return;
  }

  setAiAnalyzing(true);
  setAiError(null);

  try {
    const result = await unifiedApi.runAIAnalysis(id);

    // ── DICOM branch ──
    if (result.results?.isDicom) {
      const aiResultsData = {
        ...result.results,
        analyzedAt: result.results.analyzedAt || new Date().toISOString()
      };

      console.log("📥 DICOM AI Results:", {
        totalSlices: aiResultsData.totalSlices,
        slicesWithDetection: aiResultsData.dicomSummary?.slicesWithDetection,
        cancerPct: aiResultsData.dicomSummary?.cancerPercentage
      });

      // Save locally
      setPatient(prev => ({ ...prev, aiResults: aiResultsData }));
      await savePatientData("ai_analysis", { aiResults: aiResultsData });
      await loadPatientData(false);
      await unifiedApi.notifyServerChange(id, 'ai_updated');

      const s = aiResultsData.dicomSummary || {};
      alert(
        "✅ DICOM Analysis Complete!\n\n" +
        `Total Slices: ${aiResultsData.totalSlices}\n` +
        `Slices with Nodules: ${s.slicesWithDetection ?? 0}\n` +
        `Cancer Coverage: ${(s.cancerPercentage ?? 0).toFixed(1)}%\n` +
        `Peak Confidence: ${((s.maxConfidenceOverall ?? 0) * 100).toFixed(0)}%\n\n` +
        "Models used: 2D + 2.5D + 3D YOLO (from 6models)"
      );
    } else {
      // ── Legacy image branch ──
      const aiResultsData = {
        result2dImage:       result.results?.result2dImage || result.results?.result2d || null,
        result25dImage:      result.results?.result25dImage || result.results?.result25d || null,
        resultEnsembleImage: result.results?.resultEnsembleImage || result.results?.resultEnsemble || null,
        detections2d:        result.results?.detections2d || [],
        detections25d:       result.results?.detections25d || [],
        detectionsEnsemble:  result.results?.detectionsEnsemble || [],
        detections3d:        result.results?.detections3d || [],
        summary:             result.results?.summary || {},
        model2d_config:      result.results?.model2d_config || {},
        model25d_config:     result.results?.model25d_config || {},
        ensemble_config:     result.results?.ensemble_config || {},
        isDicom: false,
        ...result.results
      };

      console.log("📥 AI Results normalized:", {
        hasEnsemble: !!aiResultsData.resultEnsembleImage,
        ensembleCount: aiResultsData.detectionsEnsemble.length
      });

      // Download and save each image file locally (desktop)
      if (isDesktopApp()) {
        const downloadIfNeeded = async (field, type) => {
          const image = aiResultsData[field];
          if (image && !image.startsWith('files/')) {
            const localPath = await unifiedApi.downloadAndSaveImage(id, image, type);
            if (localPath) aiResultsData[field] = localPath;
          }
        };
        await downloadIfNeeded('result2dImage', 'ai_2d');
        await downloadIfNeeded('result25dImage', 'ai_25d');
        await downloadIfNeeded('resultEnsembleImage', 'ai_ensemble');
        if (patient?.lastScan && !patient.lastScan.startsWith('files/')) {
          const localPath = await unifiedApi.downloadAndSaveImage(id, patient.lastScan, 'scan');
          if (localPath) patient.lastScan = localPath;
        }
      }

      setPatient(prev => ({ ...prev, aiResults: aiResultsData }));
      await savePatientData("ai_analysis", { aiResults: aiResultsData });
      await loadPatientData(false);
      await unifiedApi.notifyServerChange(id, 'ai_updated');

      alert(
        "✅ AI Analysis Complete!\n\n" +
        "2D: " + aiResultsData.detections2d.length + " nodules\n" +
        "2.5D: " + aiResultsData.detections25d.length + " nodules\n" +
        "Ensemble: " + aiResultsData.detectionsEnsemble.length + " nodules"
      );
    }

  } catch (err) {
    console.error("AI Analysis error:", err);
    setAiError(err.message);
    alert("AI Analysis failed: " + err.message);
  } finally {
    setAiAnalyzing(false);
    restoreScrollPosition();
  }
};

  const handleAddVisit = async (e) => {
    if (e) e.preventDefault();
      isAddingVisitRef.current = true;   // add this

    const newVisitWithDate = {
      ...newVisit,
      date: new Date().toISOString()
    };

    const updatedHistory = [...(patient?.visitHistory || []), newVisitWithDate];
    const newVisitCount = (patient?.visitCount || 1) + 1;

    try {
      await savePatientData('add_visit', {
        visitHistory: updatedHistory,
        visitCount: newVisitCount
      }, {
        onSuccess: () => {
          setShowNewVisit(false);
          setNewVisit({
            complaints: '',
            dx: '',
            investigations: '',
            labs: '',
            radiology: '',
            treatment: '',
            followUpNotes: ''
          });
            isAddingVisitRef.current = false;   // reset
        }
      });
    } catch (err) {
      alert("Failed to add visit: " + err.message);
      isAddingVisitRef.current = false;

    }
  };

  const handleDeleteClick = () => setShowDeleteInput(true);

  const confirmDelete = async () => {
  if (deleteConfirm !== "DELETE") {
    alert('You must type "DELETE" (all caps) to confirm');
    return;
  }
  if (!window.confirm(`FINAL WARNING: Delete ${patient?.name}?`)) return;

  setDeleting(true);
  try {
    const isDesktop = isDesktopApp();
    const online = await unifiedApi.isOnline();
    
    // Always delete from local storage first (handles SQLite & localStorage)
    await storage.remove(`patient_${id}`);
    
    // Update all_patients list
    const allPatients = await storage.get('all_patients') || {};
    delete allPatients[id];
    await storage.set('all_patients', allPatients);
    
    // Add to deleted patients list immediately to prevent re-download
    if (window.addDeletedPatient) {
      await window.addDeletedPatient(id);
      console.log('📝 Added to deleted patients list');
    } else {
      console.warn('addDeletedPatient not available globally');
    }

    // ALWAYS queue the delete operation for server sync
    if (isDesktop) {
      await addToDeleteQueue(id);
      console.log('📤 Queued delete operation for server sync');
    } else if (!isDesktop && online) {
      try {
        await unifiedApi.deletePatient(id);
        console.log('✅ Deleted from API');
      } catch (e) {
        console.log('API delete error:', e);
        await addToDeleteQueue(id);
      }
    }

    // Dispatch event to refresh patient list
    window.dispatchEvent(new CustomEvent('patient-list-updated'));
    
    navigate('/', { replace: true });
  } catch (err) {
    console.error("Delete error:", err);
    alert("Failed to delete: " + err.message);
    setDeleting(false);
  }
};


  const cancelDelete = () => {
    setShowDeleteInput(false);
    setDeleteConfirm('');
  };

  const formatDateTime = (dateString) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleString('en-GB', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  };

  const handleInputClick = (e) => {
    e.stopPropagation();
  };

  const handleInputFocus = (e) => {
    e.stopPropagation();
  };

  const handleInputMouseDown = (e) => {
    e.stopPropagation();
  };

  const reversedVisits = useMemo(() => {
    if (!patient?.visitHistory) return [];
    return [...patient.visitHistory].reverse();
  }, [patient?.visitHistory]);

  // ============================================
  // DEBUG BUTTON (optional, can be removed)
  // ============================================
  const DebugButton = () => (
    <button
      onClick={async () => {
        console.log('🔍 CURRENT PATIENT DATA:', {
          hasEnsemble: !!patient?.aiResults?.resultEnsembleImage,
          ensembleDetections: patient?.aiResults?.detectionsEnsemble?.length || 0
        });
        
        if (patient?.aiResults) {
          await savePatientData('debug_force_save', { aiResults: patient.aiResults });
          const stored = await getFromLocalStorage();
          console.log('📦 STORED DATA:', {
            hasEnsemble: !!stored?.aiResults?.resultEnsembleImage,
            ensembleDetections: stored?.aiResults?.detectionsEnsemble?.length || 0
          });
          alert('✅ Force saved! Check console.');
        } else {
          alert('❌ No AI results to save');
        }
      }}
      style={{
        padding: '10px 20px',
        background: '#ff9800',
        color: 'white',
        border: 'none',
        borderRadius: '8px',
        cursor: 'pointer',
        marginTop: '10px',
        marginLeft: '10px'
      }}
    >
      💾 Force Save Ensemble
    </button>
  );

  // ============================================
  // RENDER
  // ============================================
  if (loading) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: theme.colors.textSecondary,
        background: theme.colors.pageBg
      }}>
        <div>Loading patient information...</div>
      </div>
    );
  }

  if (!patient && dataLoaded) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: '20px',
        padding: '20px',
        background: theme.colors.pageBg
      }}>
        <div style={{ fontSize: '1.5rem', color: theme.colors.danger }}>❌ Patient Not Found</div>
        <div style={{ color: theme.colors.textSecondary, textAlign: 'center', maxWidth: '400px' }}>
          Patient ID: <strong>{id}</strong>
          <br /><br />
          This patient doesn't exist in local storage.
          {isDesktopApp() && (
            <div style={{ 
              marginTop: '10px', 
              padding: '10px', 
              background: theme.colors.warning + '20', 
              borderRadius: theme.borderRadius.md,
              color: theme.colors.warning
            }}>
              <strong>Desktop Mode:</strong> Patients must be opened online first to cache them locally.
            </div>
          )}
        </div>
        <button
          onClick={() => navigate('/')}
          style={{
            padding: '12px 24px',
            background: theme.colors.primary,
            color: theme.colors.textInverse,
            border: 'none',
            borderRadius: theme.borderRadius.lg,
            cursor: 'pointer',
            fontWeight: 600
          }}
        >
          ← Back to Dashboard
        </button>
      </div>
    );
  }

  if (!patient) {
    return null;
  }

  return (
    <div style={{ 
      minHeight: '100vh', 
      background: theme.colors.pageBg,
      transition: 'background 0.3s ease'
    }}>
      <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '20px' }}>

        {/* Environment Header */}
        {isDesktopApp() && (
          <div style={{
            background: theme.colors.headerBg,
            borderRadius: theme.borderRadius.lg,
            padding: '15px 25px',
            marginBottom: '20px',
            color: theme.colors.textInverse,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            boxShadow: theme.shadows.elevated
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '1.5rem' }}>💻</span>
              <span style={{ fontWeight: 600 }}>Desktop App</span>
              {syncPending && (
                <span style={{
                  background: theme.colors.warning,
                  color: 'white',
                  padding: '4px 12px',
                  borderRadius: '20px',
                  fontSize: '0.75rem',
                  fontWeight: 600
                }}>
                  ⏳ Sync Pending
                </span>
              )}
              {isLegacyPatient && (
                <span style={{
                  background: theme.colors.secondary,
                  color: 'white',
                  padding: '4px 12px',
                  borderRadius: '20px',
                  fontSize: '0.75rem',
                  fontWeight: 600
                }}>
                  🔄 Migrated
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
              {isOffline ? (
                <div style={{
                  background: theme.colors.danger,
                  color: 'white',
                  padding: '6px 16px',
                  borderRadius: '20px',
                  fontSize: '0.9rem',
                  fontWeight: 600
                }}>
                  📴 Offline
                </div>
              ) : (
                <div style={{
                  background: theme.colors.success,
                  color: 'white',
                  padding: '6px 16px',
                  borderRadius: '20px',
                  fontSize: '0.9rem',
                  fontWeight: 600
                }}>
                  🌐 Online
                </div>
              )}
              <button
                onClick={forceSync}
                disabled={operationInProgress || (!syncPending && !isOffline)}
                style={{
                  padding: '8px 16px',
                  background: operationInProgress ? theme.colors.textMuted : theme.colors.primary,
                  color: theme.colors.textInverse,
                  border: 'none',
                  borderRadius: theme.borderRadius.md,
                  cursor: operationInProgress ? 'not-allowed' : 'pointer',
                  fontSize: '0.85rem',
                  fontWeight: 600
                }}
              >
                {operationInProgress ? '⏳' : '🔄'} Sync
              </button>
            </div>
          </div>
        )}

        {/* Web Header */}
        {!isDesktopApp() && (
          <div style={{
            background: theme.colors.gradientGreen,
            borderRadius: theme.borderRadius.lg,
            padding: '15px 25px',
            marginBottom: '20px',
            color: theme.colors.textInverse,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            boxShadow: theme.shadows.elevated
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '1.5rem' }}>🌐</span>
              <span style={{ fontWeight: 600 }}>Web App</span>
            </div>
            {isOffline && (
              <div style={{
                background: theme.colors.warning + '20',
                color: theme.colors.warning,
                padding: '6px 16px',
                borderRadius: '20px',
                fontSize: '0.9rem',
                fontWeight: 600
              }}>
                📴 Offline Mode
              </div>
            )}
          </div>
        )}

        {/* Sync Status */}
        {syncStatus && (
          <div style={{
            background: syncStatus.includes('❌') ? theme.colors.danger + '20' :
                       syncStatus.includes('🔄') ? theme.colors.info + '20' : theme.colors.success + '20',
            border: `2px solid ${syncStatus.includes('❌') ? theme.colors.danger :
                                  syncStatus.includes('🔄') ? theme.colors.info : theme.colors.success}`,
            borderRadius: theme.borderRadius.lg,
            padding: '12px 20px',
            marginBottom: '20px',
            color: syncStatus.includes('❌') ? theme.colors.danger :
                  syncStatus.includes('🔄') ? theme.colors.info : theme.colors.success,
            fontWeight: 500
          }}>
            {syncStatus}
          </div>
        )}

        {/* Back Button */}
        <button
          onClick={() => navigate('/')}
          style={{
            marginBottom: '20px',
            padding: '12px 20px',
            background: theme.colors.textSecondary,
            color: theme.colors.textInverse,
            border: 'none',
            borderRadius: theme.borderRadius.lg,
            cursor: 'pointer',
            fontWeight: 600,
            opacity: operationInProgress ? 0.7 : 1,
            pointerEvents: operationInProgress ? 'none' : 'auto'
          }}
        >
          ← Back to Dashboard
        </button>

        {/* Debug Info - Remove in production */}
        {isDesktopApp() && (
          <div style={{
            background: theme.colors.hoverBg,
            padding: '10px',
            borderRadius: theme.borderRadius.md,
            marginBottom: '20px',
            fontSize: '0.75rem',
            color: theme.colors.textSecondary,
            fontFamily: 'monospace'
          }}>
            ID: {id} | SyncPending: {syncPending ? 'Yes' : 'No'} | Offline: {isOffline ? 'Yes' : 'No'} | Legacy: {isLegacyPatient ? 'Yes' : 'No'} | LastModified: {patient._lastModified ? new Date(patient._lastModified).toLocaleTimeString() : 'N/A'}
          </div>
        )}

        {/* PATIENT INFO */}
        {!isEditing ? (
          <div style={{ 
            background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
            borderRadius: theme.borderRadius.xxl, 
            padding: '30px', 
            marginBottom: '25px', 
            boxShadow: theme.shadows.card, 
            border: `1px solid ${theme.colors.border}`,
            backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none',
            transition: 'all 0.3s ease'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
              <div>
                <h2 style={{ margin: '0 0 10px 0', color: theme.colors.textPrimary, fontSize: '1.8rem' }}>{patient.name || 'Unnamed Patient'}</h2>
                <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', color: theme.colors.textSecondary }}>
                  <span>🎂 {patient.age || 'Unknown'}</span>
                  <span>⚧ {patient.gender ? (patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1)) : 'Unknown'}</span>
                  <span>🏥 Visits: {patient.visitCount || 1}</span>
                  {patient._syncPending && (
                    <span style={{ 
                      color: theme.colors.warning, 
                      fontWeight: 600, 
                      background: theme.colors.warning + '20', 
                      padding: '2px 8px', 
                      borderRadius: theme.borderRadius.sm 
                    }}>
                      ⏳ Pending Sync
                    </span>
                  )}
                  {isLegacyPatient && (
                    <span style={{ 
                      color: theme.colors.secondary, 
                      fontWeight: 600, 
                      background: theme.colors.secondary + '20', 
                      padding: '2px 8px', 
                      borderRadius: theme.borderRadius.sm 
                    }}>
                      🔄 Legacy Migrated
                    </span>
                  )}
                </div>
              </div>
              <button
              onClick={() => {
                  isEditingRef.current = true;
                  setIsEditing(true);
                }}
                disabled={operationInProgress}
                style={{
                  padding: '12px 24px',
                  background: operationInProgress ? theme.colors.textMuted : theme.colors.primary,
                  color: theme.colors.textInverse,
                  border: 'none',
                  borderRadius: theme.borderRadius.lg,
                  cursor: operationInProgress ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                  boxShadow: theme.shadows.button
                }}
              >
                ✏️ Edit Patient
              </button>
            </div>

            {patient.comorbidities && patient.comorbidities.length > 0 && (
              <div style={{ marginTop: '15px' }}>
                <strong style={{ color: theme.colors.textSecondary }}>Comorbidities:</strong>
                <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                  {patient.comorbidities.map((c, i) => (
                    <span key={i} style={{ 
                      background: theme.special?.isGalaxy ? 'rgba(139, 92, 246, 0.2)' : theme.colors.hoverBg, 
                      padding: '6px 12px', 
                      borderRadius: theme.borderRadius.md, 
                      fontSize: '0.9rem', 
                      color: theme.colors.textSecondary,
                      border: theme.special?.isGalaxy ? `1px solid ${theme.colors.border}` : 'none'
                    }}>
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div style={{ 
            background: theme.colors.warning + '20', 
            borderRadius: theme.borderRadius.xxl, 
            padding: '30px', 
            marginBottom: '25px', 
            border: `2px solid ${theme.colors.warning}` 
          }}>
            <h3 style={{ color: theme.colors.warning, margin: '0 0 20px 0' }}>Edit Patient Information</h3>
            <form onSubmit={handleUpdatePatient} style={{ display: 'grid', gap: '15px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Full Name *</label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm(prev => ({...prev, name: e.target.value}))}
                  onClick={handleInputClick}
                  onFocus={handleInputFocus}
                  onMouseDown={handleInputMouseDown}
                  required
                  style={{ 
                    width: '100%', 
                    padding: '12px', 
                    borderRadius: theme.borderRadius.lg, 
                    border: `1px solid ${theme.colors.border}`, 
                    fontSize: '1rem',
                    backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                    color: theme.colors.textPrimary
                  }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Age Value *</label>
                  <input
                    type="number"
                    min="1"
                    value={editForm.ageValue}
                    onChange={(e) => setEditForm(prev => ({...prev, ageValue: e.target.value}))}
                    onClick={handleInputClick}
                    onFocus={handleInputFocus}
                    onMouseDown={handleInputMouseDown}
                    required
                    style={{ 
                      width: '100%', 
                      padding: '12px', 
                      borderRadius: theme.borderRadius.lg, 
                      border: `1px solid ${theme.colors.border}`, 
                      fontSize: '1rem',
                      backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                      color: theme.colors.textPrimary
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Unit</label>
                  <select
                    value={editForm.ageUnit}
                    onChange={(e) => setEditForm(prev => ({...prev, ageUnit: e.target.value}))}
                    onClick={handleInputClick}
                    onFocus={handleInputFocus}
                    onMouseDown={handleInputMouseDown}
                    style={{ 
                      width: '100%', 
                      padding: '12px', 
                      borderRadius: theme.borderRadius.lg, 
                      border: `1px solid ${theme.colors.border}`, 
                      fontSize: '1rem',
                      backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                      color: theme.colors.textPrimary
                    }}
                  >
                    <option value="years">Years</option>
                    <option value="months">Months</option>
                    <option value="weeks">Weeks</option>
                  </select>
                </div>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Gender *</label>
                <select
                  value={editForm.gender}
                  onChange={(e) => setEditForm(prev => ({...prev, gender: e.target.value}))}
                  onClick={handleInputClick}
                  onFocus={handleInputFocus}
                  onMouseDown={handleInputMouseDown}
                  required
                  style={{ 
                    width: '100%', 
                    padding: '12px', 
                    borderRadius: theme.borderRadius.lg, 
                    border: `1px solid ${theme.colors.border}`, 
                    fontSize: '1rem',
                    backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                    color: theme.colors.textPrimary
                  }}
                >
                  <option value="">Select Gender</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Comorbidities (comma separated)</label>
                <input
                  type="text"
                  value={editForm.comorbidities}
                  onChange={(e) => setEditForm(prev => ({...prev, comorbidities: e.target.value}))}
                  onClick={handleInputClick}
                  onFocus={handleInputFocus}
                  onMouseDown={handleInputMouseDown}
                  placeholder="e.g., Diabetes, Hypertension"
                  style={{ 
                    width: '100%', 
                    padding: '12px', 
                    borderRadius: theme.borderRadius.lg, 
                    border: `1px solid ${theme.colors.border}`, 
                    fontSize: '1rem',
                    backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                    color: theme.colors.textPrimary
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: '12px', marginTop: '10px' }}>
                <button
                  type="submit"
                  disabled={operationInProgress}
                  style={{
                    padding: '12px 24px',
                    background: operationInProgress ? theme.colors.textMuted : theme.colors.success,
                    color: theme.colors.textInverse,
                    border: 'none',
                    borderRadius: theme.borderRadius.lg,
                    cursor: operationInProgress ? 'not-allowed' : 'pointer',
                    fontWeight: 600
                  }}
                >
                  {operationInProgress ? '⏳ Saving...' : '💾 Save Changes'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    isEditingRef.current = false;
                    setIsEditing(false);
                  }}
                  disabled={operationInProgress}
                  style={{
                    padding: '12px 24px',
                    background: operationInProgress ? theme.colors.border : theme.colors.textSecondary,
                    color: theme.colors.textInverse,
                    border: 'none',
                    borderRadius: theme.borderRadius.lg,
                    cursor: operationInProgress ? 'not-allowed' : 'pointer',
                    fontWeight: 600
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Doctor Notes */}
        <div style={{ 
          background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
          borderRadius: theme.borderRadius.xxl, 
          padding: '25px', 
          marginBottom: '25px', 
          boxShadow: theme.shadows.card, 
          border: `1px solid ${theme.colors.border}`,
          backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none',
          transition: 'all 0.3s ease'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <h3 style={{ margin: 0, color: theme.colors.primary, fontSize: '1.3rem' }}>📝 Doctor's Notes</h3>
            {!isEditingNotes ? (
              <button
                onClick={() => {
                  setIsEditingNotes(true);
                  isEditingNotesRef.current = true;
                }}
                disabled={operationInProgress}
                style={{
                  padding: '8px 16px',
                  background: operationInProgress ? theme.colors.textMuted : theme.colors.primary,
                  color: theme.colors.textInverse,
                  border: 'none',
                  borderRadius: theme.borderRadius.md,
                  cursor: operationInProgress ? 'not-allowed' : 'pointer',
                  fontWeight: 600
                }}
              >
                {doctorNotes ? 'Edit Notes' : 'Add Notes'}
              </button>
            ) : (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={handleSaveNotes}
                  disabled={operationInProgress}
                  style={{
                    padding: '8px 16px',
                    background: operationInProgress ? theme.colors.textMuted : theme.colors.success,
                    color: theme.colors.textInverse,
                    border: 'none',
                    borderRadius: theme.borderRadius.md,
                    cursor: operationInProgress ? 'not-allowed' : 'pointer',
                    fontWeight: 600
                  }}
                >
                  {operationInProgress ? '⏳' : '💾'} Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingNotes(false);
                    isEditingNotesRef.current = false;
                    setDoctorNotes(patient.doctorNotes || '');
                  }}
                  disabled={operationInProgress}
                  style={{
                    padding: '8px 16px',
                    background: operationInProgress ? theme.colors.border : theme.colors.textSecondary,
                    color: theme.colors.textInverse,
                    border: 'none',
                    borderRadius: theme.borderRadius.md,
                    cursor: operationInProgress ? 'not-allowed' : 'pointer',
                    fontWeight: 600
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          {isEditingNotes ? (
            <form onSubmit={handleSaveNotes}>
              <textarea
                value={doctorNotes}
                onChange={(e) => setDoctorNotes(e.target.value)}
                onClick={handleInputClick}
                onFocus={handleInputFocus}
                onMouseDown={handleInputMouseDown}
                placeholder="Enter clinical notes here..."
                style={{ 
                  width: '100%', 
                  minHeight: '120px', 
                  padding: '15px', 
                  borderRadius: theme.borderRadius.lg, 
                  border: `1px solid ${theme.colors.border}`, 
                  fontSize: '1rem',
                  backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                  color: theme.colors.textPrimary
                }}
              />
              <button
                type="submit"
                disabled={operationInProgress}
                style={{
                  marginTop: '10px',
                  padding: '10px 20px',
                  background: operationInProgress ? theme.colors.textMuted : theme.colors.success,
                  color: theme.colors.textInverse,
                  border: 'none',
                  borderRadius: theme.borderRadius.md,
                  cursor: operationInProgress ? 'not-allowed' : 'pointer',
                  fontWeight: 600
                }}
              >
                {operationInProgress ? '⏳ Saving...' : '💾 Save Notes'}
              </button>
            </form>
          ) : (
            <div style={{ 
              background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.hoverBg, 
              padding: '20px', 
              borderRadius: theme.borderRadius.lg, 
              minHeight: '80px', 
              color: doctorNotes ? theme.colors.textPrimary : theme.colors.textMuted, 
              whiteSpace: 'pre-wrap',
              border: `1px solid ${theme.colors.border}`
            }}>
              {doctorNotes || "No notes added yet."}
            </div>
          )}
        </div>

        {/* CT Scan & AI Analysis */}
        <div style={{ 
          background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
          borderRadius: theme.borderRadius.xxl, 
          padding: '25px', 
          marginBottom: '25px', 
          boxShadow: theme.shadows.card, 
          border: `1px solid ${theme.colors.border}`,
          backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none',
          transition: 'all 0.3s ease'
        }}>
          <h3 style={{ margin: '0 0 20px 0', color: theme.colors.primary, fontSize: '1.3rem' }}>🔬 CT Scan / DICOM & AI Analysis</h3>

          {/* Upload - Web only */}
          {!isDesktopApp() && (
            <div style={{ 
              background: theme.special?.isGalaxy ? 'rgba(59, 130, 246, 0.1)' : theme.colors.info + '10', 
              padding: '20px', 
              borderRadius: theme.borderRadius.lg, 
              border: `2px dashed ${theme.colors.primary}`, 
              marginBottom: '20px' 
            }}>
              {/* Label */}
              <p style={{ margin: '0 0 12px 0', fontWeight: 600, color: theme.colors.textPrimary, fontSize: '0.95rem' }}>
                🗂️ Select DICOM Folder (all slices will be uploaded)
              </p>
              <p style={{ margin: '0 0 14px 0', fontSize: '0.82rem', color: theme.colors.textSecondary }}>
                Choose the folder containing your patient's DICOM files (.dcm). All files inside will be uploaded and analysed.
              </p>

              {/* Folder picker — webkitdirectory set via ref in useEffect */}
              <input
                ref={folderInputRef}
                type="file"
                multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files);
                  console.log('📂 Folder selected, files count:', files.length);
                  setFile(files);
                }}
                style={{ marginBottom: '12px', display: 'block', color: theme.colors.textPrimary }}
              />

              {/* Selection feedback */}
              {file && Array.isArray(file) && file.length > 0 && (
                <p style={{ margin: '0 0 14px 0', color: '#22c55e', fontWeight: 600, fontSize: '0.88rem' }}>
                  ✅ {file.length} DICOM file{file.length !== 1 ? 's' : ''} selected
                </p>
              )}

              <button
                type="button"
                onClick={handleUpload}
                disabled={uploading || !file || (Array.isArray(file) && file.length === 0)}
                style={{
                  padding: '12px 25px',
                  background: uploading ? theme.colors.textMuted : theme.colors.primary,
                  color: theme.colors.textInverse,
                  border: 'none',
                  borderRadius: theme.borderRadius.lg,
                  cursor: (uploading || !file || (Array.isArray(file) && file.length === 0)) ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                  boxShadow: theme.shadows.button
                }}
              >
                {uploading ? `⏳ Uploading ${Array.isArray(file) ? file.length + ' files' : ''}…` : '📤 Upload DICOM Folder'}
              </button>
            </div>
          )}

          {/* Desktop Info */}
          {isDesktopApp() && (
            <div style={{
              background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.hoverBg,
              padding: '15px',
              borderRadius: theme.borderRadius.md,
              marginBottom: '20px',
              color: theme.colors.textSecondary,
              textAlign: 'center',
              border: `1px dashed ${theme.colors.border}`
            }}>
              <span style={{ fontSize: '1rem' }}>
                📷 <strong>Desktop Mode:</strong> CT upload and AI analysis available in web version only.
                <br />
                <span style={{ fontSize: '0.85rem', color: theme.colors.textMuted }}>
                  Viewing cached scans and results.
                </span>
              </span>
            </div>
          )}

          {/* Original CT Scan / DICOM indicator */}
          {patient.lastScan && (
            <div style={{ marginBottom: '40px' }}>
              {/* Check if DICOM */}
              {(patient.lastScan.startsWith('dicom_folders/') || patient.lastScan.toLowerCase().endsWith('.dcm') || patient.lastScan.toLowerCase().endsWith('.dicom')) ? (
                <div style={{
                  border: `2px solid #7c3aed`,
                  borderRadius: theme.borderRadius.lg,
                  padding: '20px',
                  background: theme.special?.isGalaxy ? 'rgba(124,58,237,0.1)' : 'rgba(124,58,237,0.05)',
                  display: 'flex', alignItems: 'center', gap: '16px'
                }}>
                  <span style={{ fontSize: '2.5rem' }}>🗂️</span>
                  <div>
                    <div style={{ color: '#7c3aed', fontWeight: 700, fontSize: '1.1rem' }}>
                      DICOM Folder Uploaded
                    </div>
                    <div style={{ color: theme.colors.textSecondary, fontSize: '0.9rem', marginTop: '4px' }}>
                      {patient.lastScan} · Run AI analysis below to process all slices
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <h4 style={{ color: theme.colors.textPrimary, marginBottom: '15px', fontSize: '1.2rem' }}>Original CT Scan</h4>
                  <div style={{
                    border: `2px solid ${theme.colors.border}`,
                    borderRadius: theme.borderRadius.lg,
                    padding: '15px',
                    background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.hoverBg
                  }}>
                    <ZoomableImage
                      src={patient.lastScan}
                      alt="Original CT Scan"
                      detections={[]}
                      borderColor={theme.colors.aiGreen}
                      modelType="Original"
                      showDetections={false}
                      localScanData={patient._localScanData}
                      patientId={id}
                    />
                  </div>
                </>
              )}

              {/* AI Progress Pending Screen */}
              {(aiAnalyzing || patient.aiProgress?.status === 'processing' || aiProgress?.status === 'processing') && (
                <div style={{
                  marginTop: '30px',
                  padding: '40px',
                  background: theme.special?.isDark ? 'rgba(30, 27, 75, 0.4)' : '#fafafa',
                  borderRadius: theme.borderRadius.xxl,
                  border: `2px solid ${theme.colors.primary}`,
                  textAlign: 'center',
                  boxShadow: theme.shadows.card,
                  position: 'relative',
                  overflow: 'hidden'
                }}>
                  {/* Animated background scanner beam line */}
                  <div className="scanning-bar" style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '4px',
                    background: `linear-gradient(90deg, transparent, ${theme.colors.danger}, transparent)`,
                    animation: 'scanning 2.5s infinite linear'
                  }} />

                  <div style={{ fontSize: '3rem', marginBottom: '20px', animation: 'bounce 2s infinite' }}>🔬</div>
                  
                  <h4 style={{ 
                    color: theme.colors.textPrimary, 
                    margin: '0 0 10px 0', 
                    fontSize: '1.4rem',
                    fontWeight: 700
                  }}>
                    AI Analysis in Progress
                  </h4>
                  
                  <p style={{ 
                    color: theme.colors.textSecondary, 
                    fontSize: '1rem',
                    margin: '0 0 25px 0',
                    maxWidth: '500px',
                    marginLeft: 'auto',
                    marginRight: 'auto'
                  }}>
                    Running multi-model deep learning inference (2D + 2.5D + 3D YOLO) on chest CT scan.
                  </p>

                  {/* Progress info */}
                  {(() => {
                    const displayProgress = aiProgress?.status === 'processing' ? aiProgress : (patient?.aiProgress || { current: 0, total: 0 });
                    const currentSlice = displayProgress.current || 0;
                    const totalSlices = displayProgress.total || 0;
                    const percentage = totalSlices > 0 ? Math.round((currentSlice / totalSlices) * 100) : 0;

                    if (totalSlices > 0) {
                      return (
                        <div style={{ width: '100%', maxWidth: '600px', margin: '0 auto' }}>
                          <div style={{ 
                            display: 'flex', 
                            justifyContent: 'space-between', 
                            alignItems: 'center',
                            marginBottom: '10px',
                            fontWeight: 600,
                            fontSize: '1.1rem',
                            color: theme.colors.primary
                          }}>
                            <span>Slice Processing</span>
                            <span style={{ 
                              background: `${theme.colors.primary}15`, 
                              padding: '4px 12px', 
                              borderRadius: '20px',
                              fontSize: '0.95rem'
                            }}>
                              {currentSlice} / {totalSlices} ({percentage}%)
                            </span>
                          </div>

                          <div style={{
                            width: '100%',
                            height: '14px',
                            background: theme.special?.isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
                            borderRadius: '10px',
                            overflow: 'hidden',
                            border: `1px solid ${theme.colors.border}`,
                            boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.1)'
                          }}>
                            <div style={{
                              width: `${percentage}%`,
                              height: '100%',
                              background: `linear-gradient(90deg, ${theme.colors.primary} 0%, ${theme.colors.danger || '#ef4444'} 100%)`,
                              borderRadius: '10px',
                              transition: 'width 0.4s ease-out',
                              boxShadow: '0 0 8px rgba(239, 68, 68, 0.4)'
                            }} />
                          </div>
                        </div>
                      );
                    } else {
                      return (
                        <div style={{ width: '100%', maxWidth: '600px', margin: '0 auto' }}>
                          <div style={{ 
                            display: 'inline-flex', 
                            alignItems: 'center', 
                            gap: '10px',
                            color: theme.colors.textSecondary,
                            fontSize: '1rem',
                            fontWeight: 500,
                            padding: '8px 16px',
                            borderRadius: '20px',
                            background: theme.special?.isDark ? 'rgba(255,255,255,0.05)' : '#f1f5f9'
                          }}>
                            <span className="spinner" style={{
                              width: '18px',
                              height: '18px',
                              border: `3px solid ${theme.colors.border}`,
                              borderTop: `3px solid ${theme.colors.primary}`,
                              borderRadius: '50%',
                              animation: 'spin 1s linear infinite',
                              display: 'inline-block'
                            }} />
                            Initializing AI Models & loading scan slices...
                          </div>
                        </div>
                      );
                    }
                  })()}

                  <p style={{ 
                    color: theme.colors.textMuted, 
                    fontSize: '0.82rem',
                    marginTop: '30px'
                  }}>
                    ⏳ Do not close the window. This may take 1-2 minutes depending on the slice count.
                  </p>

                  <style>{`
                    @keyframes scanning {
                      0% { transform: translateY(0); opacity: 0.3; }
                      50% { transform: translateY(180px); opacity: 1; }
                      100% { transform: translateY(0); opacity: 0.3; }
                    }
                    @keyframes spin {
                      0% { transform: rotate(0deg); }
                      100% { transform: rotate(360deg); }
                    }
                  `}</style>
                </div>
              )}

              {/* Run AI Button - Web only (Hidden during analysis but stays in DOM to preserve layout) */}
              {!isDesktopApp() && patient.lastScan && (
                <div style={{ marginTop: '30px', textAlign: 'center', display: (aiAnalyzing || patient.aiProgress?.status === 'processing' || aiProgress?.status === 'processing') ? 'none' : 'block' }}>
                  <button
                    type="button"
                    onClick={handleRunAI}
                    style={{
                      padding: '15px 35px',
                      background: `linear-gradient(135deg, ${theme.colors.danger} 0%, ${theme.colors.danger} 100%)`,
                      color: theme.colors.textInverse,
                      border: 'none',
                      borderRadius: theme.borderRadius.lg,
                      fontSize: '1.1rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      boxShadow: theme.shadows.elevated
                    }}
                  >
                    {(patient.lastScan?.startsWith('dicom_folders/') || patient.lastScan?.toLowerCase().endsWith('.dcm') || patient.lastScan?.toLowerCase().endsWith('.dicom'))
                      ? '🔬 Run AI on DICOM (2D + 2.5D + 3D)'
                      : '🚀 Run AI Lung Segmentation'}
                  </button>
                  
                  {/* Debug button */}
                  <DebugButton />
                </div>
              )}
            </div>
          )}

          {/* AI Results - always rendered to preserve layout height and prevent scroll jumps */}
          {patient.aiResults && (
            <div style={{
              display: (patient.aiProgress?.status === 'processing' || aiAnalyzing || aiProgress?.status === 'processing') ? 'none' : 'block',
              marginTop: '40px',
              padding: '30px',
              background: theme.special?.isGalaxy ? 'rgba(34, 197, 94, 0.1)' : theme.colors.success + '10',
              borderRadius: theme.borderRadius.xxl,
              border: `2px solid ${theme.colors.success}`
            }}>
              <h4 style={{ color: theme.colors.success, margin: '0 0 25px 0', fontSize: '1.3rem' }}>
                🤖 AI Analysis Results
              </h4>

              {(() => {
                const results = patient.aiResults;

                // ── DICOM branch: show frame-by-frame viewer ──
                if (results.isDicom) {
                  return (
                    <DicomViewer
                      aiResults={results}
                      patientId={id}
                      theme={theme}
                    />
                  );
                }

                return (
                  <>
                    {/* Summary Cards */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gap: '15px',
                      marginBottom: '30px'
                    }}>
                      <div style={{ 
                        background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.cardBg, 
                        padding: '15px', 
                        borderRadius: theme.borderRadius.lg, 
                        textAlign: 'center', 
                        boxShadow: theme.shadows.card,
                        border: `1px solid ${theme.colors.border}`
                      }}>
                        <div style={{ fontSize: '2rem', fontWeight: 700, color: '#22c55e' }}>
                          {results.summary?.total_detections_2d ?? results.detections2d?.length ?? 0}
                        </div>
                        <div style={{ fontSize: '0.9rem', color: theme.colors.textSecondary, marginTop: '4px' }}>
                          <span style={{ color: '#22c55e' }}>🟢</span> 2D Detections
                        </div>
                      </div>
                      
                      <div style={{ 
                        background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.cardBg, 
                        padding: '15px', 
                        borderRadius: theme.borderRadius.lg, 
                        textAlign: 'center', 
                        boxShadow: theme.shadows.card,
                        border: `1px solid ${theme.colors.border}`
                      }}>
                        <div style={{ fontSize: '2rem', fontWeight: 700, color: '#3b82f6' }}>
                          {results.summary?.total_detections_25d ?? results.detections25d?.length ?? 0}
                        </div>
                        <div style={{ fontSize: '0.9rem', color: theme.colors.textSecondary, marginTop: '4px' }}>
                          <span style={{ color: '#3b82f6' }}>🔵</span> 2.5D Detections
                        </div>
                      </div>
                      
                      <div style={{ 
                        background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.cardBg, 
                        padding: '15px', 
                        borderRadius: theme.borderRadius.lg, 
                        textAlign: 'center', 
                        boxShadow: theme.shadows.card,
                        border: `1px solid ${theme.colors.border}`
                      }}>
                        <div style={{ fontSize: '2rem', fontWeight: 700, color: '#ec4899' }}>
                          {results.summary?.total_detections_ensemble ?? results.detectionsEnsemble?.length ?? 0}
                        </div>
                        <div style={{ fontSize: '0.9rem', color: theme.colors.textSecondary, marginTop: '4px' }}>
                          <span style={{ color: '#ec4899' }}>💗</span> Ensemble Detections
                        </div>
                      </div>
                    </div>

                    {/* 2D and 2.5D - Side by side */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '20px',
                      marginBottom: '30px'
                    }}>
                      {/* 2D Model */}
                      {(results.result2dImage || (results.detections2d && results.detections2d.length > 0)) && (
                        <div style={{
                          background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg,
                          borderRadius: theme.borderRadius.xxl,
                          padding: '20px',
                          border: `2px solid #22c55e`,
                          boxShadow: theme.shadows.card
                        }}>
                          <h5 style={{
                            color: '#22c55e',
                            margin: '0 0 15px 0',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            fontSize: '1.1rem',
                            paddingBottom: '10px',
                            borderBottom: `2px solid #22c55e20`
                          }}>
                            <span style={{
                              width: '16px',
                              height: '16px',
                              background: '#22c55e',
                              borderRadius: '4px',
                              display: 'inline-block'
                            }}></span>
                            2D Model
                            <span style={{
                              marginLeft: 'auto',
                              fontSize: '0.85rem',
                              color: '#22c55e',
                              background: '#22c55e20',
                              padding: '4px 12px',
                              borderRadius: '12px',
                              fontWeight: 600
                            }}>
                              {results.detections2d?.length || 0} nodules
                            </span>
                          </h5>

                          <ZoomableImage
                            src={results.result2dImage || patient.lastScan}
                            alt="AI 2D Detection"
                            detections={results.detections2d || []}
                            borderColor="#22c55e"
                            modelType="2D"
                            onHoverNodule={setHovered2DId}
                            hoveredNoduleId={hovered2DId}
                             patientId={id} // 👈 ADD THIS
                          />

                          {/* 2D Model Configuration Info */}
                          {results.model2d_config && (
                            <div style={{
                              marginTop: '15px',
                              marginBottom: '15px',
                              padding: '12px 16px',
                              background: '#22c55e10',
                              borderRadius: theme.borderRadius.lg,
                              fontSize: '0.9rem',
                              color: '#22c55e',
                              border: `1px solid #22c55e30`,
                              display: 'flex',
                              gap: '15px',
                              flexWrap: 'wrap'
                            }}>
                              <span><strong>⚙️ Config:</strong> Conf={results.model2d_config.conf_threshold}, IoU={results.model2d_config.iou_threshold}</span>
                              <span><strong>🧠 Model:</strong> {results.model2d_config.model_name || 'YOLOv8 2D'}</span>
                            </div>
                          )}

                          {/* 2D Detection Details */}
                          {results.detections2d?.length > 0 && (
                            <div style={{ marginTop: '15px' }}>
                              <div style={{ fontSize: '1rem', fontWeight: 600, color: '#22c55e', marginBottom: '10px' }}>
                                Detection Details:
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '10px', maxHeight: '200px', overflowY: 'auto' }}>
                                {results.detections2d.map((d, i) => (
                                  <div
                                    key={d.id || i}
                                    onMouseEnter={() => setHovered2DId(d.id)}
                                    onMouseLeave={() => setHovered2DId(null)}
                                    style={{
                                      padding: '12px',
                                      background: hovered2DId === d.id ? '#22c55e20' : theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.hoverBg,
                                      borderRadius: theme.borderRadius.md,
                                      border: hovered2DId === d.id ? `2px solid #22c55e` : `1px solid ${theme.colors.border}`,
                                      cursor: 'pointer',
                                      transition: 'all 0.2s ease'
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                      <span style={{ fontWeight: 600, color: '#22c55e' }}>Nodule #{d.id || i + 1}</span>
                                      <span style={{
                                        color: '#22c55e',
                                        fontWeight: 700,
                                        background: '#22c55e20',
                                        padding: '2px 10px',
                                        borderRadius: '12px'
                                      }}>
                                        {(d.confidence * 100).toFixed(0)}%
                                      </span>
                                    </div>
                                    <div style={{ fontSize: '0.9rem', color: theme.colors.textSecondary }}>
                                      <div><strong>Center:</strong> ({d.center?.x?.toFixed(1)}, {d.center?.y?.toFixed(1)})</div>
                                      <div><strong>Size:</strong> {d.size?.width?.toFixed(1)} x {d.size?.height?.toFixed(1)}px</div>
                                      <div><strong>BBox:</strong> ({d.bbox?.x1?.toFixed(1)}, {d.bbox?.y1?.toFixed(1)}) to ({d.bbox?.x2?.toFixed(1)}, {d.bbox?.y2?.toFixed(1)})</div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* 2.5D Model */}
                      {(results.result25dImage || (results.detections25d && results.detections25d.length > 0)) && (
                        <div style={{
                          background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg,
                          borderRadius: theme.borderRadius.xxl,
                          padding: '20px',
                          border: `2px solid #3b82f6`,
                          boxShadow: theme.shadows.card
                        }}>
                          <h5 style={{
                            color: '#3b82f6',
                            margin: '0 0 15px 0',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            fontSize: '1.1rem',
                            paddingBottom: '10px',
                            borderBottom: `2px solid #3b82f620`
                          }}>
                            <span style={{
                              width: '16px',
                              height: '16px',
                              background: '#3b82f6',
                              borderRadius: '4px',
                              display: 'inline-block'
                            }}></span>
                            2.5D Model
                            <span style={{
                              marginLeft: 'auto',
                              fontSize: '0.85rem',
                              color: '#3b82f6',
                              background: '#3b82f620',
                              padding: '4px 12px',
                              borderRadius: '12px',
                              fontWeight: 600
                            }}>
                              {results.detections25d?.length || 0} nodules
                            </span>
                          </h5>

                          <ZoomableImage
                            src={results.result25dImage || patient.lastScan}
                            alt="AI 2.5D Detection"
                            detections={results.detections25d || []}
                            borderColor="#3b82f6"
                            modelType="2.5D"
                            onHoverNodule={setHovered25DId}
                            hoveredNoduleId={hovered25DId}
                             patientId={id} // 👈 ADD THIS
                          />

                          {/* 2.5D Model Configuration Info */}
                          {results.model25d_config && (
                            <div style={{
                              marginTop: '15px',
                              marginBottom: '15px',
                              padding: '12px 16px',
                              background: '#3b82f610',
                              borderRadius: theme.borderRadius.lg,
                              fontSize: '0.9rem',
                              color: '#3b82f6',
                              border: `1px solid #3b82f630`,
                              display: 'flex',
                              gap: '15px',
                              flexWrap: 'wrap'
                            }}>
                              <span><strong>⚙️ Config:</strong> Conf={results.model25d_config.conf_threshold}, IoU={results.model25d_config.iou_threshold}</span>
                              <span><strong>🧠 Model:</strong> {results.model25d_config.model_name || 'YOLOv8 2.5D'}</span>
                              <span><strong>📊 Slices:</strong> {results.model25d_config.slice_thickness || '3'}</span>
                            </div>
                          )}

                          {/* 2.5D Detection Details */}
                          {results.detections25d?.length > 0 && (
                            <div style={{ marginTop: '15px' }}>
                              <div style={{ fontSize: '1rem', fontWeight: 600, color: '#3b82f6', marginBottom: '10px' }}>
                                Detection Details:
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '10px', maxHeight: '200px', overflowY: 'auto' }}>
                                {results.detections25d.map((d, i) => (
                                  <div
                                    key={d.id || i}
                                    onMouseEnter={() => setHovered25DId(d.id)}
                                    onMouseLeave={() => setHovered25DId(null)}
                                    style={{
                                      padding: '12px',
                                      background: hovered25DId === d.id ? '#3b82f620' : theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.hoverBg,
                                      borderRadius: theme.borderRadius.md,
                                      border: hovered25DId === d.id ? `2px solid #3b82f6` : `1px solid ${theme.colors.border}`,
                                      cursor: 'pointer',
                                      transition: 'all 0.2s ease'
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                      <span style={{ fontWeight: 600, color: '#3b82f6' }}>Nodule #{d.id || i + 1}</span>
                                      <span style={{
                                        color: '#3b82f6',
                                        fontWeight: 700,
                                        background: '#3b82f620',
                                        padding: '2px 10px',
                                        borderRadius: '12px'
                                      }}>
                                        {(d.confidence * 100).toFixed(0)}%
                                      </span>
                                    </div>
                                    <div style={{ fontSize: '0.9rem', color: theme.colors.textSecondary }}>
                                      <div><strong>Center:</strong> ({d.center?.x?.toFixed(1)}, {d.center?.y?.toFixed(1)})</div>
                                      <div><strong>Size:</strong> {d.size?.width?.toFixed(1)} x {d.size?.height?.toFixed(1)}px</div>
                                      <div><strong>BBox:</strong> ({d.bbox?.x1?.toFixed(1)}, {d.bbox?.y1?.toFixed(1)}) to ({d.bbox?.x2?.toFixed(1)}, {d.bbox?.y2?.toFixed(1)})</div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* ENSEMBLE Model - Full width */}
                   {(results.resultEnsembleImage || (results.detectionsEnsemble && results.detectionsEnsemble.length > 0)) && (

                      <div style={{
                        background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg,
                        borderRadius: theme.borderRadius.xxl,
                        padding: '25px',
                        border: `3px solid #ec4899`,
                        boxShadow: theme.shadows.card,
                        width: '100%',
                        marginTop: '20px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '15px' }}>
                          <h5 style={{
                            color: '#ec4899',
                            margin: 0,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            fontSize: '1.3rem',
                            fontWeight: 700
                          }}>
                            <span style={{
                              width: '24px',
                              height: '24px',
                              background: '#ec4899',
                              borderRadius: '6px',
                              display: 'inline-block'
                            }}></span>
                            Ensemble Model Results (General + Hard Samples)
                          </h5>
                          <span style={{
                            fontSize: '1rem',
                            color: '#ec4899',
                            background: '#ec489920',
                            padding: '6px 16px',
                            borderRadius: '20px',
                            fontWeight: 600
                          }}>
                            {results.detectionsEnsemble?.length || 0} nodules detected
                          </span>
                        </div>

                        {results.ensemble_config && (
                          <div style={{
                            marginBottom: '15px',
                            padding: '12px 16px',
                            background: '#ec489910',
                            borderRadius: theme.borderRadius.lg,
                            fontSize: '0.9rem',
                            color: '#ec4899',
                            border: `1px solid #ec489930`,
                            display: 'flex',
                            gap: '15px',
                            flexWrap: 'wrap'
                          }}>
                            <span><strong>⚙️ Configuration:</strong> Conf={results.ensemble_config.conf_threshold || 0.15}, IoU={results.ensemble_config.iou_threshold || 0.45}</span>
                            <span><strong>📊 Models:</strong> General + Hard Samples</span>
                            <span><strong>🔄 NMS:</strong> {results.ensemble_config.nms_applied ? 'Applied' : 'Not applied'}</span>
                            <span><strong>⚖️ Weights:</strong> 2D={(results.ensemble_config.weights_2d || 0.4).toFixed(1)}, 2.5D={(results.ensemble_config.weights_25d || 0.6).toFixed(1)}</span>
                          </div>
                        )}

                        <ZoomableImage
                          src={results.resultEnsembleImage || results.result2dImage || patient.lastScan}
                          alt="Ensemble AI Detection"
                          detections={results.detectionsEnsemble || []}
                          borderColor="#ec4899"
                          modelType="Ensemble"
                          onHoverNodule={setHoveredEnsembleId}
                          hoveredNoduleId={hoveredEnsembleId}
                           patientId={id} // 👈 ADD THIS
                        />

                        {/* Add this fallback message */}
                        {(!results.detectionsEnsemble || results.detectionsEnsemble.length === 0) && (
                          <div style={{
                            marginTop: '20px',
                            padding: '20px',
                            textAlign: 'center',
                            background: '#ec489910',
                            borderRadius: theme.borderRadius.lg,
                            color: '#ec4899',
                            border: `1px dashed #ec4899`
                          }}>
                            <span style={{ fontSize: '1.1rem', fontWeight: 600 }}>ℹ️ No nodules detected by ensemble model</span>
                            <p style={{ marginTop: '8px', fontSize: '0.95rem', opacity: 0.8 }}>
                              The ensemble image is still available for review.
                            </p>
                          </div>
                        )}


                        {results.detectionsEnsemble?.length > 0 && (
                          <div style={{ marginTop: '20px' }}>
                            <div style={{ fontSize: '1rem', fontWeight: 600, color: '#ec4899', marginBottom: '10px' }}>
                              Detection Details:
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '10px' }}>
                              {results.detectionsEnsemble.map((d, i) => (
                                <div
                                  key={d.id || i}
                                  onMouseEnter={() => setHoveredEnsembleId(d.id)}
                                  onMouseLeave={() => setHoveredEnsembleId(null)}
                                  style={{
                                    padding: '12px',
                                    background: hoveredEnsembleId === d.id ? '#ec489920' : theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.hoverBg,
                                    borderRadius: theme.borderRadius.md,
                                    border: hoveredEnsembleId === d.id ? `2px solid #ec4899` : `1px solid ${theme.colors.border}`,
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease'
                                  }}
                                >
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                    <span style={{ fontWeight: 600, color: '#ec4899' }}>Nodule #{d.id || i + 1}</span>
                                    <span style={{
                                      color: '#ec4899',
                                      fontWeight: 700,
                                      background: '#ec489920',
                                      padding: '2px 10px',
                                      borderRadius: '12px'
                                    }}>
                                      {(d.confidence * 100).toFixed(0)}%
                                    </span>
                                  </div>
                                  <div style={{ fontSize: '0.9rem', color: theme.colors.textSecondary }}>
                                    <div><strong>Center:</strong> ({d.center?.x?.toFixed(1)}, {d.center?.y?.toFixed(1)})</div>
                                    <div><strong>Size:</strong> {d.size?.width?.toFixed(1)} x {d.size?.height?.toFixed(1)}px</div>
                                    <div><strong>BBox:</strong> ({d.bbox?.x1?.toFixed(1)}, {d.bbox?.y1?.toFixed(1)}) to ({d.bbox?.x2?.toFixed(1)}, {d.bbox?.y2?.toFixed(1)})</div>
                                    {d.source_models && (
                                      <div style={{ marginTop: '4px', color: '#ec4899' }}>
                                        <strong>Sources:</strong> {Array.isArray(d.source_models) ? d.source_models.join(', ') : d.source_models}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* Manual CT Results Entry */}
          <div style={{ borderTop: `2px solid ${theme.colors.border}`, paddingTop: '20px', marginTop: '40px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
              <h4 style={{ margin: 0, color: theme.colors.textPrimary, fontSize: '1.2rem' }}>Radiology Report (Manual Entry)</h4>
              {!isEditingCT ? (
                <button
                  onClick={() => {
                    setIsEditingCT(true);
                    isEditingCTRef.current = true;
                  }}
                  disabled={operationInProgress}
                  style={{
                    padding: '8px 16px',
                    background: operationInProgress ? theme.colors.textMuted : theme.colors.secondary,
                    color: theme.colors.textInverse,
                    border: 'none',
                    borderRadius: theme.borderRadius.md,
                    cursor: operationInProgress ? 'not-allowed' : 'pointer',
                    fontWeight: 600
                  }}
                >
                  {patient.ctResults?.findings ? '✏️ Edit Report' : '➕ Add Report'}
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={handleSaveCTResults}
                    disabled={operationInProgress}
                    style={{
                      padding: '8px 16px',
                      background: operationInProgress ? theme.colors.textMuted : theme.colors.success,
                      color: theme.colors.textInverse,
                      border: 'none',
                      borderRadius: theme.borderRadius.md,
                      cursor: operationInProgress ? 'not-allowed' : 'pointer',
                      fontWeight: 600
                    }}
                  >
                    {operationInProgress ? '⏳' : '💾'} Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingCT(false);
                      isEditingCTRef.current = false;
                      setCtResults(patient.ctResults || {findings: '', impression: '', radiologist: '', date: ''});
                    }}
                    disabled={operationInProgress}
                    style={{
                      padding: '8px 16px',
                      background: operationInProgress ? theme.colors.border : theme.colors.textSecondary,
                      color: theme.colors.textInverse,
                      border: 'none',
                      borderRadius: theme.borderRadius.md,
                      cursor: operationInProgress ? 'not-allowed' : 'pointer',
                      fontWeight: 600
                    }}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            {isEditingCT ? (
              <form onSubmit={handleSaveCTResults} style={{ display: 'grid', gap: '15px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Findings</label>
                  <textarea
                    value={ctResults.findings}
                    onChange={(e) => setCtResults({...ctResults, findings: e.target.value})}
                    onClick={handleInputClick}
                    onFocus={handleInputFocus}
                    onMouseDown={handleInputMouseDown}
                    placeholder="Describe the radiological findings..."
                    style={{ 
                      width: '100%', 
                      minHeight: '100px', 
                      padding: '12px', 
                      borderRadius: theme.borderRadius.lg, 
                      border: `1px solid ${theme.colors.border}`, 
                      fontSize: '1rem',
                      backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                      color: theme.colors.textPrimary
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Impression/Diagnosis</label>
                  <textarea
                    value={ctResults.impression}
                    onChange={(e) => setCtResults({...ctResults, impression: e.target.value})}
                    onClick={handleInputClick}
                    onFocus={handleInputFocus}
                    onMouseDown={handleInputMouseDown}
                    placeholder="Radiological impression or diagnosis..."
                    style={{ 
                      width: '100%', 
                      minHeight: '80px', 
                      padding: '12px', 
                      borderRadius: theme.borderRadius.lg, 
                      border: `1px solid ${theme.colors.border}`, 
                      fontSize: '1rem',
                      backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                      color: theme.colors.textPrimary
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Radiologist Name</label>
                  <input
                    value={ctResults.radiologist}
                    onChange={(e) => setCtResults({...ctResults, radiologist: e.target.value})}
                    onClick={handleInputClick}
                    onFocus={handleInputFocus}
                    onMouseDown={handleInputMouseDown}
                    placeholder="Dr. Name"
                    style={{ 
                      width: '100%', 
                      padding: '12px', 
                      borderRadius: theme.borderRadius.lg, 
                      border: `1px solid ${theme.colors.border}`, 
                      fontSize: '1rem',
                      backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                      color: theme.colors.textPrimary
                    }}
                  />
                </div>
                <button
                  type="submit"
                  disabled={operationInProgress}
                  style={{
                    padding: '12px 24px',
                    background: operationInProgress ? theme.colors.textMuted : theme.colors.success,
                    color: theme.colors.textInverse,
                    border: 'none',
                    borderRadius: theme.borderRadius.lg,
                    cursor: operationInProgress ? 'not-allowed' : 'pointer',
                    fontWeight: 600,
                    justifySelf: 'start'
                  }}
                >
                  {operationInProgress ? '⏳ Saving...' : '💾 Save Report'}
                </button>
              </form>
            ) : (
              <div style={{ 
                background: theme.special?.isGalaxy ? 'rgba(139, 92, 246, 0.1)' : theme.colors.secondary + '10', 
                padding: '20px', 
                borderRadius: theme.borderRadius.lg,
                border: `1px solid ${theme.colors.border}`
              }}>
                {patient.ctResults?.findings ? (
                  <div style={{ display: 'grid', gap: '15px' }}>
                    <div>
                      <strong style={{ color: theme.colors.secondary, display: 'block', marginBottom: '4px' }}>Findings:</strong>
                      <p style={{ margin: 0, color: theme.colors.textPrimary, whiteSpace: 'pre-wrap' }}>{patient.ctResults.findings}</p>
                    </div>
                    {patient.ctResults.impression && (
                      <div>
                        <strong style={{ color: theme.colors.secondary, display: 'block', marginBottom: '4px' }}>Impression:</strong>
                        <p style={{ margin: 0, color: theme.colors.textPrimary, whiteSpace: 'pre-wrap' }}>{patient.ctResults.impression}</p>
                      </div>
                    )}
                    {patient.ctResults.radiologist && (
                      <div>
                        <strong style={{ color: theme.colors.secondary, display: 'block', marginBottom: '4px' }}>Radiologist:</strong>
                        <p style={{ margin: 0, color: theme.colors.textPrimary }}>{patient.ctResults.radiologist}</p>
                      </div>
                    )}
                    {patient.ctResults.date && (
                      <div style={{ 
                        fontSize: '0.9rem', 
                        color: theme.colors.secondary, 
                        marginTop: '10px', 
                        paddingTop: '10px', 
                        borderTop: `1px solid ${theme.colors.border}` 
                      }}>
                        📅 Reported: {formatDateTime(patient.ctResults.date)}
                      </div>
                    )}
                  </div>
                ) : (
                  <p style={{ color: theme.colors.secondary, margin: 0, fontStyle: 'italic' }}>No manual CT report entered. Click "Add Report" to create one.</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Add Visit Button */}
        <div style={{ marginBottom: '25px' }}>
          <button
            onClick={() => setShowNewVisit(!showNewVisit)}
            disabled={operationInProgress}
            style={{
              padding: '14px 28px',
              background: showNewVisit ? theme.colors.textSecondary : theme.colors.success,
              color: theme.colors.textInverse,
              border: 'none',
              borderRadius: theme.borderRadius.lg,
              cursor: operationInProgress ? 'not-allowed' : 'pointer',
              fontWeight: 600,
              fontSize: '1rem',
              boxShadow: theme.shadows.button
            }}
          >
            {showNewVisit ? '✕ Cancel' : '➕ Add New Visit'}
          </button>
        </div>

        {/* New Visit Form */}
        {showNewVisit && (
          <div style={{ 
            background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
            borderRadius: theme.borderRadius.xxl, 
            padding: '25px', 
            marginBottom: '25px', 
            border: `2px solid ${theme.colors.success}`, 
            boxShadow: theme.shadows.card,
            backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none'
          }}>
            <h3 style={{ color: theme.colors.success, margin: '0 0 20px 0' }}>📝 New Visit Entry</h3>
            <form onSubmit={handleAddVisit} style={{ display: 'grid', gap: '15px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Complaints</label>
                <textarea
                  value={newVisit.complaints}
                  onChange={(e) => setNewVisit({...newVisit, complaints: e.target.value})}
                  onClick={handleInputClick}
                  onFocus={handleInputFocus}
                  onMouseDown={handleInputMouseDown}
                  placeholder="Patient complaints..."
                  style={{ 
                    width: '100%', 
                    minHeight: '80px', 
                    padding: '12px', 
                    borderRadius: theme.borderRadius.lg, 
                    border: `1px solid ${theme.colors.border}`, 
                    fontSize: '1rem',
                    backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                    color: theme.colors.textPrimary
                  }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '15px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Diagnosis (DX)</label>
                  <input
                    value={newVisit.dx}
                    onChange={(e) => setNewVisit({...newVisit, dx: e.target.value})}
                    onClick={handleInputClick}
                    onFocus={handleInputFocus}
                    onMouseDown={handleInputMouseDown}
                    placeholder="Primary diagnosis"
                    style={{ 
                      width: '100%', 
                      padding: '12px', 
                      borderRadius: theme.borderRadius.lg, 
                      border: `1px solid ${theme.colors.border}`, 
                      fontSize: '1rem',
                      backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                      color: theme.colors.textPrimary
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Investigations</label>
                  <input
                    value={newVisit.investigations}
                    onChange={(e) => setNewVisit({...newVisit, investigations: e.target.value})}
                    onClick={handleInputClick}
                    onFocus={handleInputFocus}
                    onMouseDown={handleInputMouseDown}
                    placeholder="Tests ordered"
                    style={{ 
                      width: '100%', 
                      padding: '12px', 
                      borderRadius: theme.borderRadius.lg, 
                      border: `1px solid ${theme.colors.border}`, 
                      fontSize: '1rem',
                      backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                      color: theme.colors.textPrimary
                    }}
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '15px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Labs</label>
                  <input
                    value={newVisit.labs}
                    onChange={(e) => setNewVisit({...newVisit, labs: e.target.value})}
                    onClick={handleInputClick}
                    onFocus={handleInputFocus}
                    onMouseDown={handleInputMouseDown}
                    placeholder="Lab results"
                    style={{ 
                      width: '100%', 
                      padding: '12px', 
                      borderRadius: theme.borderRadius.lg, 
                      border: `1px solid ${theme.colors.border}`, 
                      fontSize: '1rem',
                      backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                      color: theme.colors.textPrimary
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Radiology</label>
                  <input
                    value={newVisit.radiology}
                    onChange={(e) => setNewVisit({...newVisit, radiology: e.target.value})}
                    onClick={handleInputClick}
                    onFocus={handleInputFocus}
                    onMouseDown={handleInputMouseDown}
                    placeholder="Imaging results"
                    style={{ 
                      width: '100%', 
                      padding: '12px', 
                      borderRadius: theme.borderRadius.lg, 
                      border: `1px solid ${theme.colors.border}`, 
                      fontSize: '1rem',
                      backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                      color: theme.colors.textPrimary
                    }}
                  />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Treatment</label>
                <textarea
                  value={newVisit.treatment}
                  onChange={(e) => setNewVisit({...newVisit, treatment: e.target.value})}
                  onClick={handleInputClick}
                  onFocus={handleInputFocus}
                  onMouseDown={handleInputMouseDown}
                  placeholder="Treatment plan..."
                  style={{ 
                    width: '100%', 
                    minHeight: '80px', 
                    padding: '12px', 
                    borderRadius: theme.borderRadius.lg, 
                    border: `1px solid ${theme.colors.border}`, 
                    fontSize: '1rem',
                    backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                    color: theme.colors.textPrimary
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', color: theme.colors.textSecondary, fontWeight: 500 }}>Follow-up Notes</label>
                <textarea
                  value={newVisit.followUpNotes}
                  onChange={(e) => setNewVisit({...newVisit, followUpNotes: e.target.value})}
                  onClick={handleInputClick}
                  onFocus={handleInputFocus}
                  onMouseDown={handleInputMouseDown}
                  placeholder="Follow-up instructions..."
                  style={{ 
                    width: '100%', 
                    minHeight: '60px', 
                    padding: '12px', 
                    borderRadius: theme.borderRadius.lg, 
                    border: `1px solid ${theme.colors.border}`, 
                    fontSize: '1rem',
                    backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                    color: theme.colors.textPrimary
                  }}
                />
              </div>
              <button
                type="submit"
                disabled={operationInProgress}
                style={{
                  marginTop: '10px',
                  padding: '14px 28px',
                  background: operationInProgress ? theme.colors.textMuted : theme.colors.success,
                  color: theme.colors.textInverse,
                  border: 'none',
                  borderRadius: theme.borderRadius.lg,
                  cursor: operationInProgress ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                  fontSize: '1rem',
                  boxShadow: theme.shadows.button
                }}
              >
                {operationInProgress ? '⏳ Saving...' : '💾 Save Visit'}
              </button>
            </form>
          </div>
        )}

        {/* Visit History */}
        {patient.visitHistory && patient.visitHistory.length > 0 && (
          <div style={{ 
            background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
            borderRadius: theme.borderRadius.xxl, 
            padding: '25px', 
            marginBottom: '25px', 
            boxShadow: theme.shadows.card, 
            border: `1px solid ${theme.colors.border}`,
            backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none'
          }}>
            <h3 style={{ margin: '0 0 20px 0', color: theme.colors.primary, fontSize: '1.3rem' }}>
              📋 Visit History ({patient.visitHistory.length} visit{patient.visitHistory.length !== 1 ? 's' : ''})
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              {reversedVisits.map((visit, idx) => (
                <div key={idx} style={{ 
                  background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.hoverBg, 
                  padding: '20px', 
                  borderRadius: theme.borderRadius.lg, 
                  border: `1px solid ${theme.colors.border}`,
                  transition: 'all 0.2s ease'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <span style={{ fontWeight: 700, color: theme.colors.primary, fontSize: '1.1rem' }}>Visit #{patient.visitHistory.length - idx}</span>
                    <span style={{ 
                      fontSize: '0.85rem', 
                      color: theme.colors.textSecondary, 
                      background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.border, 
                      padding: '4px 12px', 
                      borderRadius: '20px' 
                    }}>
                      {formatDateTime(visit.date)}
                    </span>
                  </div>
                  {visit.complaints && (
                    <div style={{ marginBottom: '8px', color: theme.colors.textPrimary }}>
                      <strong style={{ color: theme.colors.textSecondary }}>Complaints:</strong> {visit.complaints}
                    </div>
                  )}
                  {visit.dx && (
                    <div style={{ marginBottom: '8px', color: theme.colors.textPrimary }}>
                      <strong style={{ color: theme.colors.textSecondary }}>Diagnosis:</strong> {visit.dx}
                    </div>
                  )}
                  {visit.treatment && (
                    <div style={{ marginBottom: '8px', color: theme.colors.textPrimary }}>
                      <strong style={{ color: theme.colors.textSecondary }}>Treatment:</strong> {visit.treatment}
                    </div>
                  )}
                  {visit.followUpNotes && (
                    <div style={{ color: theme.colors.textPrimary }}>
                      <strong style={{ color: theme.colors.textSecondary }}>Follow-up:</strong> {visit.followUpNotes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Delete Section */}
        <div style={{ 
          background: theme.colors.danger + '10', 
          borderRadius: theme.borderRadius.xxl, 
          padding: '25px', 
          border: `2px solid ${theme.colors.danger}40` 
        }}>
          <h3 style={{ color: theme.colors.danger, margin: '0 0 15px 0' }}>⚠️ Danger Zone</h3>
          {!showDeleteInput ? (
            <button
              onClick={handleDeleteClick}
              disabled={deleting || operationInProgress}
              style={{
                padding: '12px 24px',
                background: (deleting || operationInProgress) ? theme.colors.textMuted : theme.colors.danger,
                color: theme.colors.textInverse,
                border: 'none',
                borderRadius: theme.borderRadius.lg,
                cursor: (deleting || operationInProgress) ? 'not-allowed' : 'pointer',
                fontWeight: 600,
                fontSize: '1rem',
                boxShadow: theme.shadows.button
              }}
            >
              {deleting ? '⏳ Deleting...' : '🗑️ Delete Patient Record'}
            </button>
          ) : (
            <div>
              <p style={{ color: theme.colors.danger, marginBottom: '15px', fontWeight: 500 }}>
                ⚠️ Type "DELETE" to confirm permanent deletion. This cannot be undone.
              </p>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <input
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  placeholder="Type DELETE here"
                  disabled={deleting || operationInProgress}
                  style={{
                    width: '200px',
                    padding: '10px',
                    borderRadius: theme.borderRadius.md,
                    border: `2px solid ${theme.colors.danger}`,
                    fontSize: '1rem',
                    backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                    color: theme.colors.textPrimary
                  }}
                />
                <button
                  onClick={confirmDelete}
                  disabled={deleting || operationInProgress || deleteConfirm !== "DELETE"}
                  style={{
                    padding: '10px 20px',
                    background: (deleting || operationInProgress || deleteConfirm !== "DELETE") ? theme.colors.danger + '50' : theme.colors.danger,
                    color: theme.colors.textInverse,
                    border: 'none',
                    borderRadius: theme.borderRadius.md,
                    cursor: (deleting || operationInProgress || deleteConfirm !== "DELETE") ? 'not-allowed' : 'pointer',
                    fontWeight: 600,
                    fontSize: '1rem'
                  }}
                >
                  {deleting ? '⏳' : '✓'} Confirm Delete
                </button>
                <button
                  onClick={cancelDelete}
                  disabled={deleting || operationInProgress}
                  style={{
                    padding: '10px 20px',
                    background: deleting || operationInProgress ? theme.colors.border : theme.colors.textSecondary,
                    color: theme.colors.textInverse,
                    border: 'none',
                    borderRadius: theme.borderRadius.md,
                    cursor: deleting || operationInProgress ? 'not-allowed' : 'pointer',
                    fontWeight: 600,
                    fontSize: '1rem'
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default PatientDetail;
