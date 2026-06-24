import { useState, useRef, useCallback, useEffect } from 'react';

// Detect Electron environment
const isDesktopApp = () => {
  return typeof window !== 'undefined' && window.electronAPI !== undefined;
};

function ZoomableImage({ 
  src, 
  alt, 
  detections = [], 
  borderColor = '#22c55e',
  modelType = '2D',
  onHoverNodule = null,
  hoveredNoduleId = null,
  patientId = null
}) {
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [internalHoveredNodule, setInternalHoveredNodule] = useState(null);
  const [showCoords, setShowCoords] = useState(true);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [imageLoaded, setImageLoaded] = useState(false);
  const [actualSrc, setActualSrc] = useState(null);
  const [loadError, setLoadError] = useState(false);
  
  const containerRef = useRef(null);
  const imageRef = useRef(null);
  const lastMoveTime = useRef(0);

  const hoveredNodule = hoveredNoduleId !== null && hoveredNoduleId !== undefined 
    ? detections.find(d => d.id === hoveredNoduleId) 
    : internalHoveredNodule;

  // ==================== FIXED IMAGE LOADING ====================
 useEffect(() => {
  let isActive = true;

  const loadImageSource = async () => {
    setImageLoaded(false);
    setLoadError(false);

    if (!src) {
      setActualSrc(null);
      return;
    }

    try {
      // Already a data URL
      if (src.startsWith('data:')) {
        if (isActive) setActualSrc(src);
        return;
      }
      
      // Full HTTP/HTTPS URL (but try local first if offline in desktop app)
      if (!isDesktopApp() && (src.startsWith('http://') || src.startsWith('https://'))) {
        if (isActive) setActualSrc(src);
        return;
      }

      // Desktop app: handle local file paths
     // Desktop app: handle local file paths
if (isDesktopApp()) {
  // New format: files/type/patientId/filename (saved by saveLocalFile)
  const normalizedSrc = src.replace(/\\/g, '/');
  if (normalizedSrc.startsWith('files/')) {
    const parts = normalizedSrc.split('/');
    if (parts.length >= 4) {
      const type = parts[1]; // e.g., 'scan', 'ai_2d', etc.
      const patientId = parts[2];
      const filename = parts.slice(3).join('/');
      if (window.electronAPI?.getLocalFile) {
        const result = await window.electronAPI.getLocalFile({ patientId, filename, type });
        if (result.success && isActive) {
          setActualSrc(result.data);
          return;
        } else {
          // File not found locally – show error, do NOT try server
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
      const patientId = parts[0];
      const filename = parts.slice(1).join('/');
      const result = await window.electronAPI.getLocalFile({ patientId, filename, type: 'image' });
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
        if (src.includes('/uploads/') && patientId) {
           const filename = src.split('/').pop();
           const types = ['scan', 'ai_2d', 'ai_25d', 'ai_ensemble'];
           for (const type of types) {
              const result = await window.electronAPI?.getLocalFile({ patientId, filename, type });
              if (result && result.success && isActive) {
                 setActualSrc(result.data);
                 return;
              }
           }
        }
      }

      // Fallback to server URL (web mode or offline fallback)
      if (src.startsWith('http://') || src.startsWith('https://')) {
        if (isActive) setActualSrc(src);
      } else if (src.startsWith('uploads/')) {
        if (isActive) setActualSrc(`http://localhost:5000/${src}`);
      } else {
        if (isActive) setActualSrc(`http://localhost:5000/uploads/${src}`);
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
}, [src]);

  const handleImageLoad = (e) => {
    if (imageRef.current) {
      setImageSize({
        width: imageRef.current.naturalWidth,
        height: imageRef.current.naturalHeight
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
    if (!containerRef.current || !imageRef.current || !imageSize.width) return { x: 0, y: 0 };
    
    const containerRect = containerRef.current.getBoundingClientRect();
    const imageRect = imageRef.current.getBoundingClientRect();
    
    const mouseX = (clientX - imageRect.left) / scale;
    const mouseY = (clientY - imageRect.top) / scale;
    
    const originalX = Math.round((mouseX / imageRect.width) * imageSize.width);
    const originalY = Math.round((mouseY / imageRect.height) * imageSize.height);
    
    const clampedX = Math.max(0, Math.min(originalX, imageSize.width));
    const clampedY = Math.max(0, Math.min(originalY, imageSize.height));
    
    return { x: clampedX, y: clampedY };
  }, [scale, imageSize]);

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
    
    if (!containerRef.current || !imageRef.current) return;
    
    const coords = calculateCoordinates(e.clientX, e.clientY);
    setMousePos(coords);

    let hovered = null;
    if (detections.length > 0 && imageSize.width > 0) {
      for (const d of detections) {
        if (d.center && d.center.x !== undefined && d.center.y !== undefined) {
          const centerX = d.center.x > 1 ? d.center.x : d.center.x * imageSize.width;
          const centerY = d.center.y > 1 ? d.center.y : d.center.y * imageSize.height;
          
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
        
        if (d.bbox && d.bbox.x1 !== undefined && d.bbox.y1 !== undefined && 
            d.bbox.x2 !== undefined && d.bbox.y2 !== undefined) {
          
          const x1 = d.bbox.x1 > 1 ? d.bbox.x1 : d.bbox.x1 * imageSize.width;
          const y1 = d.bbox.y1 > 1 ? d.bbox.y1 : d.bbox.y1 * imageSize.height;
          const x2 = d.bbox.x2 > 1 ? d.bbox.x2 : d.bbox.x2 * imageSize.width;
          const y2 = d.bbox.y2 > 1 ? d.bbox.y2 : d.bbox.y2 * imageSize.height;
          
          if (coords.x >= x1 && coords.x <= x2 && coords.y >= y1 && coords.y <= y2) {
            hovered = d;
            break;
          }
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
  }, [calculateCoordinates, detections, isDragging, dragStart, scale, imageSize, onHoverNodule, internalHoveredNodule]);

  const handleMouseUp = () => setIsDragging(false);
  const handleMouseLeave = () => {
    setIsDragging(false);
    setInternalHoveredNodule(null);
    if (onHoverNodule) {
      onHoverNodule(null);
    }
  };

  const getCoordColor = () => hoveredNodule ? '#8b5cf6' : '#1e293b';
  const getNoduleInfo = () => {
    if (!hoveredNodule) return null;
    const conf = Math.round((hoveredNodule.confidence || 0) * 100);
    return `Nodule #${hoveredNodule.id} • ${conf}%`;
  };

  const getBoundingBox = (detection) => {
    if (!detection.bbox) return null;
    
    if (detection.bbox.x1 !== undefined) {
      const x1 = detection.bbox.x1 > 1 ? detection.bbox.x1 : detection.bbox.x1 * imageSize.width;
      const y1 = detection.bbox.y1 > 1 ? detection.bbox.y1 : detection.bbox.y1 * imageSize.height;
      const x2 = detection.bbox.x2 > 1 ? detection.bbox.x2 : detection.bbox.x2 * imageSize.width;
      const y2 = detection.bbox.y2 > 1 ? detection.bbox.y2 : detection.bbox.y2 * imageSize.height;
      
      return {
        left: Math.min(x1, x2),
        top: Math.min(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1)
      };
    }
    
    if (Array.isArray(detection.bbox) && detection.bbox.length >= 4) {
      const [x, y, width, height] = detection.bbox;
      const left = x > 1 ? x : x * imageSize.width;
      const top = y > 1 ? y : y * imageSize.height;
      const boxWidth = width > 1 ? width : width * imageSize.width;
      const boxHeight = height > 1 ? height : height * imageSize.height;
      
      return { left, top, width: boxWidth, height: boxHeight };
    }
    
    return null;
  };

  const buttonStyle = {
    padding: '6px 12px',
    background: '#f1f5f9',
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    cursor: 'pointer',
    fontWeight: 600,
    color: '#475569'
  };

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Controls */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <button onClick={zoomOut} style={buttonStyle}>−</button>
        <span style={{ padding: '6px 12px', background: '#f1f5f9', borderRadius: '6px', fontSize: '14px', fontWeight: 600, color: '#475569', minWidth: '60px', textAlign: 'center' }}>
          {Math.round(scale * 100)}%
        </span>
        <button onClick={zoomIn} style={buttonStyle}>+</button>
        <button onClick={resetZoom} style={{ ...buttonStyle, background: '#3b82f6', color: 'white', border: 'none' }}>Reset</button>
        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '13px', color: '#64748b', cursor: 'pointer', marginLeft: 'auto' }}>
          <input type="checkbox" checked={showCoords} onChange={(e) => setShowCoords(e.target.checked)} />
          Show Coordinates
        </label>
      </div>

      {/* Image Container */}
      <div 
        ref={containerRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        style={{
          position: 'relative',
          flex: 1,
          minHeight: '300px',
          overflow: 'hidden',
          border: `3px solid ${hoveredNodule ? '#8b5cf6' : borderColor}`,
          borderRadius: '12px',
          background: '#0f172a',
          cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'crosshair',
          transition: 'border-color 0.2s ease'
        }}
      >
        {/* Image */}
        {loadError ? (
          <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', color: 'white', textAlign: 'center' }}>
            <div style={{ fontSize: '48px', marginBottom: '10px' }}>🖼️</div>
            <p>Failed to load image</p>
          </div>
        ) : (
          <img 
            ref={imageRef}
            src={actualSrc || src}
            alt={alt}
            onLoad={handleImageLoad}
            onError={handleImageError}
            draggable={false}
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              maxWidth: '100%',
              maxHeight: '100%',
              transform: `translate(-50%, -50%) translate(${position.x}px, ${position.y}px) scale(${scale})`,
              transformOrigin: 'center center',
              transition: isDragging ? 'none' : 'transform 0.1s ease-out',
              userSelect: 'none',
              pointerEvents: 'none'
            }}
          />
        )}

        {/* Draw bounding boxes */}
        {imageLoaded && imageSize.width > 0 && detections.map((detection, index) => {
          const box = getBoundingBox(detection);
          if (!box) return null;
          
          const isHovered = hoveredNodule?.id === detection.id;
          
          const containerRect = containerRef.current?.getBoundingClientRect();
          const imageRect = imageRef.current?.getBoundingClientRect();
          
          if (!containerRect || !imageRect) return null;
          
          const scaleX = imageRect.width / imageSize.width;
          const scaleY = imageRect.height / imageSize.height;
          
          const left = (box.left * scaleX);
          const top = (box.top * scaleY);
          const width = box.width * scaleX;
          const height = box.height * scaleY;
          
          return (
            <div key={detection.id || index}>
              <div style={{
                position: 'absolute',
                left: imageRect.left - containerRect.left + left * scale,
                top: imageRect.top - containerRect.top + top * scale,
                width: width * scale,
                height: height * scale,
                border: `3px solid ${isHovered ? '#8b5cf6' : borderColor}`,
                backgroundColor: isHovered ? '#8b5cf620' : 'transparent',
                transform: `translate(${position.x}px, ${position.y}px)`,
                pointerEvents: 'none',
                zIndex: isHovered ? 5 : 2,
                boxShadow: isHovered ? '0 0 20px #8b5cf6' : 'none',
                borderRadius: '4px',
                transition: 'all 0.2s ease'
              }} />
              <div style={{
                position: 'absolute',
                left: imageRect.left - containerRect.left + left * scale,
                top: imageRect.top - containerRect.top + (top - 25) * scale,
                transform: `translate(${position.x}px, ${position.y}px)`,
                background: isHovered ? '#8b5cf6' : borderColor,
                color: 'white',
                padding: '4px 8px',
                borderRadius: '4px',
                fontSize: '11px',
                fontWeight: 600,
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
                zIndex: isHovered ? 6 : 3,
                boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
              }}>
                {modelType} • {Math.round((detection.confidence || 0) * 100)}%
              </div>
            </div>
          );
        })}

        {/* Draw center points */}
        {imageLoaded && detections.map((detection, index) => {
          if (!detection.center || !detection.center.x || !detection.center.y) return null;
          
          const isHovered = hoveredNodule?.id === detection.id;
          const markerColor = isHovered ? '#8b5cf6' : borderColor;
          
          const containerRect = containerRef.current?.getBoundingClientRect();
          const imageRect = imageRef.current?.getBoundingClientRect();
          
          if (!containerRect || !imageRect) return null;
          
          const centerX = detection.center.x > 1 ? detection.center.x : detection.center.x * imageSize.width;
          const centerY = detection.center.y > 1 ? detection.center.y : detection.center.y * imageSize.height;
          
          const scaleX = imageRect.width / imageSize.width;
          const scaleY = imageRect.height / imageSize.height;
          
          const left = centerX * scaleX;
          const top = centerY * scaleY;
          
          return (
            <div
              key={`center-${index}`}
              style={{
                position: 'absolute',
                left: imageRect.left - containerRect.left + left * scale - 9,
                top: imageRect.top - containerRect.top + top * scale - 9,
                width: '18px',
                height: '18px',
                borderRadius: '50%',
                border: `3px solid ${markerColor}`,
                backgroundColor: isHovered ? '#8b5cf6' : 'white',
                transform: `translate(${position.x}px, ${position.y}px)`,
                pointerEvents: 'none',
                zIndex: isHovered ? 5 : 2,
                boxShadow: isHovered ? '0 0 15px #8b5cf6' : '0 2px 4px rgba(0,0,0,0.2)'
              }}
            />
          );
        })}

        {/* Coordinates display */}
        {showCoords && (
          <div style={{
            position: 'absolute',
            bottom: '10px',
            left: '10px',
            background: 'rgba(255, 255, 255, 0.95)',
            padding: '8px 12px',
            borderRadius: '6px',
            fontFamily: 'monospace',
            fontSize: '13px',
            fontWeight: 700,
            color: getCoordColor(),
            boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
            border: hoveredNodule ? '2px solid #8b5cf6' : '1px solid #e2e8f0',
            zIndex: 10
          }}>
            <div>X: {mousePos.x}px | Y: {mousePos.y}px</div>
            {hoveredNodule && (
              <div style={{ marginTop: '4px', fontSize: '11px', color: '#8b5cf6', borderTop: '1px solid #e2e8f0', paddingTop: '4px' }}>
                🎯 {getNoduleInfo()}
              </div>
            )}
          </div>
        )}

        {/* Zoom indicator */}
        <div style={{ position: 'absolute', top: '8px', right: '8px', background: 'rgba(0,0,0,0.6)', color: 'white', padding: '4px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: 600 }}>
          {Math.round(scale * 100)}%
        </div>
      </div>

      {/* Instructions */}
      <div style={{ marginTop: '8px', padding: '8px 12px', background: '#f8fafc', borderRadius: '6px', fontSize: '12px', color: '#64748b', display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
        <span><strong>Scroll:</strong> Zoom</span>
        <span><strong>Drag:</strong> Pan (when zoomed)</span>
        <span><strong>Hover:</strong> See detection info</span>
        <span style={{ color: '#8b5cf6' }}>🟣 Violet = Selected Nodule</span>
      </div>

      {/* Nodule List */}
      {detections.length > 0 && (
        <div style={{ marginTop: '10px', maxHeight: '150px', overflowY: 'auto', background: '#f8fafc', borderRadius: '8px', padding: '12px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '8px', display: 'flex', justifyContent: 'space-between' }}>
            <span>{modelType} Detections ({detections.length})</span>
            <span style={{ color: '#64748b', fontWeight: 'normal' }}>Hover to highlight</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {detections.map((d, i) => (
              <div 
                key={d.id || i}
                onMouseEnter={() => {
                  setInternalHoveredNodule(d);
                  if (onHoverNodule) onHoverNodule(d.id);
                }}
                onMouseLeave={() => {
                  setInternalHoveredNodule(null);
                  if (onHoverNodule) onHoverNodule(null);
                }}
                style={{
                  padding: '8px 12px',
                  background: hoveredNodule?.id === d.id ? '#ede9fe' : 'white',
                  borderRadius: '6px',
                  fontSize: '12px',
                  cursor: 'pointer',
                  border: hoveredNodule?.id === d.id ? '2px solid #8b5cf6' : '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  transition: 'all 0.2s ease'
                }}
              >
                <span>
                  <strong style={{ color: '#8b5cf6' }}>#{d.id || i + 1}</strong>
                  {d.bbox && d.bbox.x1 !== undefined && (
                    <span style={{ fontSize: '10px', color: '#64748b', marginLeft: '8px' }}>
                      [x:{Math.round(d.bbox.x1)}, y:{Math.round(d.bbox.y1)}]
                    </span>
                  )}
                </span>
                <span style={{ 
                  background: hoveredNodule?.id === d.id ? '#8b5cf6' : borderColor + '20',
                  color: hoveredNodule?.id === d.id ? 'white' : borderColor,
                  padding: '2px 8px',
                  borderRadius: '10px',
                  fontSize: '11px',
                  fontWeight: 600
                }}>
                  {Math.round((d.confidence || 0) * 100)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default ZoomableImage;