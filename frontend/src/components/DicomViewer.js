import React, { useState, useEffect, useRef, useCallback } from 'react';

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

/**
 * DicomViewer
 * Scrollable frame-by-frame DICOM viewer with detection overlays.
 *
 * Props:
 *   aiResults   – patient.aiResults (must have isDicom=true)
 *   patientId   – patient _id
 *   theme       – app theme object
 */
export default function DicomViewer({ aiResults, patientId, theme }) {
  const canvasRef = useRef(null);
  const imgRef = useRef(null);
  const containerRef = useRef(null);
  const scrollbarRef = useRef(null);

  const [currentFrame, setCurrentFrame] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgSrc, setImgSrc] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [loadingFrame, setLoadingFrame] = useState(false);
  const [activeModel, setActiveModel] = useState('all'); // 'all' | '2d' | '25d' | '3d'

  const slices = aiResults?.dicomSlices || [];
  const summary = aiResults?.dicomSummary || {};
  const totalSlices = aiResults?.totalSlices || slices.length || 1;
  const framesDir = aiResults?.framesDir || '';

  // Frame URL builder
  const getFrameUrl = useCallback((frameIdx) => {
    // Try server endpoint first
    return `${API_URL}/ai/dicom-frame/${patientId}/${frameIdx}`;
  }, [patientId]);

  // Current slice metadata
  const currentSlice = slices[currentFrame] || null;
  const detections2d  = currentSlice?.detections2d  || [];
  const detections25d = currentSlice?.detections25d || [];
  const detections3d  = currentSlice?.detections3d  || [];

  const getVisibleDetections = () => {
    if (activeModel === '2d')  return detections2d;
    if (activeModel === '25d') return detections25d;
    if (activeModel === '3d')  return detections3d;
    return [...detections2d, ...detections25d, ...detections3d];
  };

  const visibleDetections = getVisibleDetections();
  const hasDetection = visibleDetections.length > 0;

  // Load frame image
  useEffect(() => {
    let active = true;
    setImgLoaded(false);
    setLoadingFrame(true);
    setImgSrc(null);

    const isDesktopApp = typeof window !== 'undefined' && window.electronAPI !== undefined;
    const filename = `frame_${String(currentFrame).padStart(4, '0')}.jpg`;

    const loadFrame = async () => {
      // If desktop, try local file first
      if (isDesktopApp && window.electronAPI?.getLocalFile) {
        const result = await window.electronAPI.getLocalFile({
          patientId,
          filename,
          type: 'dicom_frames'
        });
        if (result.success && active) {
          setImgSrc(result.data);
          setImgLoaded(true);
          setLoadingFrame(false);
          return;
        }
      }

      // Fallback to server URL
      const url = `${API_URL}/ai/dicom-frame/${patientId}/${currentFrame}`;
      const img = new Image();
      img.onload = () => {
        if (active) {
          setImgSrc(url);
          setImgLoaded(true);
          setLoadingFrame(false);
        }
      };
      img.onerror = () => {
        if (active) {
          setImgSrc(null);
          setImgLoaded(false);
          setLoadingFrame(false);
        }
      };
      img.src = url;
    };

    loadFrame();

    return () => { active = false; };
  }, [currentFrame, patientId, getFrameUrl]);

  // Draw canvas overlay with bounding boxes
  useEffect(() => {
    const canvas = canvasRef.current;
    const imgEl = imgRef.current;
    if (!canvas || !imgEl || !imgLoaded) return;

    const ctx = canvas.getContext('2d');
    canvas.width = imgEl.clientWidth;
    canvas.height = imgEl.clientHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!hasDetection) return;

    // Scale factor: model ran on original pixel dims
    // We draw at displayed size
    const naturalW = imgEl.naturalWidth  || imgEl.clientWidth;
    const naturalH = imgEl.naturalHeight || imgEl.clientHeight;
    const scaleX = canvas.width  / naturalW;
    const scaleY = canvas.height / naturalH;

    const drawBoxes = (dets, color, label) => {
      dets.forEach(d => {
        if (!d.bbox) return;
        const { x1, y1, x2, y2 } = d.bbox;
        const bx = x1 * scaleX, by = y1 * scaleY;
        const bw = (x2 - x1) * scaleX, bh = (y2 - y1) * scaleY;

        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, bw, bh);

        // Corner accents
        const cLen = Math.min(bw, bh) * 0.2;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bx, by + cLen); ctx.lineTo(bx, by); ctx.lineTo(bx + cLen, by);
        ctx.moveTo(bx + bw - cLen, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + cLen);
        ctx.moveTo(bx + bw, by + bh - cLen); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw - cLen, by + bh);
        ctx.moveTo(bx + cLen, by + bh); ctx.lineTo(bx, by + bh); ctx.lineTo(bx, by + bh - cLen);
        ctx.stroke();

        // Label
        const confPct = ((d.confidence || 0) * 100).toFixed(0);
        const text = `${label} ${confPct}%`;
        ctx.font = 'bold 11px Inter, sans-serif';
        const tw = ctx.measureText(text).width;
        ctx.fillStyle = color + 'cc';
        ctx.fillRect(bx, by - 16, tw + 8, 16);
        ctx.fillStyle = '#fff';
        ctx.fillText(text, bx + 4, by - 3);
      });
    };

    if (activeModel === 'all' || activeModel === '2d')  drawBoxes(detections2d,  '#00e676', '2D');
    if (activeModel === 'all' || activeModel === '25d') drawBoxes(detections25d, '#2979ff', '2.5D');
    if (activeModel === 'all' || activeModel === '3d')  drawBoxes(detections3d,  '#ff4081', '3D');

  }, [imgLoaded, visibleDetections, activeModel, detections2d, detections25d, detections3d, hasDetection, currentFrame]);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        setCurrentFrame(f => Math.min(f + 1, totalSlices - 1));
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        setCurrentFrame(f => Math.max(f - 1, 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [totalSlices]);

  // Wheel scroll on container
  const onWheel = useCallback((e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 1 : -1;
    setCurrentFrame(f => Math.min(Math.max(f + delta, 0), totalSlices - 1));
  }, [totalSlices]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onWheel]);

  // Scrollbar drag
  const onScrollbarChange = (e) => {
    setCurrentFrame(parseInt(e.target.value, 10));
  };

  const progress = totalSlices > 1 ? currentFrame / (totalSlices - 1) : 0;

  // Summary stats
  const cancerPct  = summary.cancerPercentage  ?? 0;
  const totalNodules = summary.totalNodules   ?? 0;
  const slicesWithDet = summary.slicesWithDetection ?? 0;
  const maxConf   = ((summary.maxConfidenceOverall || 0) * 100).toFixed(1);

  const sBg    = theme?.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : (theme?.colors?.hoverBg || '#1a1a2e');
  const sBrd   = theme?.colors?.border || '#333';
  const sTxt   = theme?.colors?.textPrimary || '#fff';
  const sTxt2  = theme?.colors?.textSecondary || '#aaa';
  const sRadius = theme?.borderRadius?.lg || '12px';

  return (
    <div style={{ width: '100%', userSelect: 'none' }}>

      {/* ── Header / Model Filter ── */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        marginBottom: '12px', flexWrap: 'wrap', gap: '8px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '1.4rem' }}>🔬</span>
          <div>
            <div style={{ color: sTxt, fontWeight: 700, fontSize: '1.1rem' }}>
              DICOM Slice Viewer
            </div>
            <div style={{ color: sTxt2, fontSize: '0.85rem' }}>
              {totalSlices} slices · scroll or use ← → keys to navigate
            </div>
          </div>
        </div>
        {/* Model filter buttons */}
        <div style={{ display: 'flex', gap: '6px' }}>
          {[['all','All','#7c3aed'], ['2d','2D','#00e676'], ['25d','2.5D','#2979ff'], ['3d','3D','#ff4081']].map(([key, label, color]) => (
            <button
              key={key}
              onClick={() => setActiveModel(key)}
              style={{
                padding: '4px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: 600,
                border: `2px solid ${color}`,
                background: activeModel === key ? color : 'transparent',
                color: activeModel === key ? '#fff' : color,
                cursor: 'pointer', transition: 'all 0.2s'
              }}
            >{label}</button>
          ))}
        </div>
      </div>

      {/* ── Viewer + Scrollbar ── */}
      <div ref={containerRef} style={{
        position: 'relative', borderRadius: sRadius,
        overflow: 'hidden', background: '#000',
        border: `2px solid ${hasDetection ? '#ff4081' : sBrd}`,
        boxShadow: hasDetection ? '0 0 20px #ff408140' : 'none',
        cursor: 'crosshair'
      }}>
        {/* Loading overlay */}
        {loadingFrame && (
          <div style={{
            position: 'absolute', inset: 0, zIndex: 10,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(0,0,0,0.6)'
          }}>
            <div style={{ color: '#fff', fontSize: '0.95rem' }}>Loading frame…</div>
          </div>
        )}

        {/* Frame image */}
        {imgSrc ? (
          <img
            ref={imgRef}
            src={imgSrc}
            alt={`Frame ${currentFrame + 1}`}
            onLoad={() => setImgLoaded(true)}
            style={{ width: '100%', height: 'auto', display: 'block', maxHeight: '520px', objectFit: 'contain' }}
          />
        ) : (
          <div style={{
            height: '350px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: sTxt2, fontSize: '0.95rem'
          }}>
            {loadingFrame ? 'Loading…' : '⚠️ Frame unavailable (requires server connection)'}
          </div>
        )}

        {/* Canvas overlay for boxes */}
        <canvas ref={canvasRef} style={{
          position: 'absolute', top: 0, left: 0,
          width: '100%', height: '100%', pointerEvents: 'none'
        }} />

        {/* Frame badge */}
        <div style={{
          position: 'absolute', top: '10px', left: '10px',
          background: 'rgba(0,0,0,0.75)', color: '#fff',
          padding: '4px 12px', borderRadius: '20px',
          fontSize: '0.85rem', fontWeight: 600,
          backdropFilter: 'blur(4px)'
        }}>
          Frame {currentFrame + 1} / {totalSlices}
        </div>

        {/* Detection badge */}
        {hasDetection && (
          <div style={{
            position: 'absolute', top: '10px', right: '10px',
            background: 'rgba(255,64,129,0.85)', color: '#fff',
            padding: '4px 12px', borderRadius: '20px',
            fontSize: '0.8rem', fontWeight: 700,
            animation: 'pulse 1.5s infinite'
          }}>
            ⚠️ {visibleDetections.length} nodule{visibleDetections.length !== 1 ? 's' : ''}
          </div>
        )}
      </div>

      {/* ── Scrollbar ── */}
      <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span style={{ color: sTxt2, fontSize: '0.75rem', minWidth: '24px' }}>1</span>
        <input
          ref={scrollbarRef}
          type="range"
          min={0}
          max={totalSlices - 1}
          value={currentFrame}
          onChange={onScrollbarChange}
          style={{
            flex: 1, accentColor: '#7c3aed',
            height: '6px', cursor: 'pointer'
          }}
        />
        <span style={{ color: sTxt2, fontSize: '0.75rem', minWidth: '28px', textAlign: 'right' }}>
          {totalSlices}
        </span>
      </div>

      {/* ── Navigation Buttons ── */}
      <div style={{ display: 'flex', gap: '8px', marginTop: '8px', justifyContent: 'center' }}>
        <button onClick={() => setCurrentFrame(0)} title="First frame" style={navBtnStyle('#7c3aed')}>⏮</button>
        <button onClick={() => setCurrentFrame(f => Math.max(f - 10, 0))} title="-10 frames" style={navBtnStyle('#7c3aed')}>⏪</button>
        <button onClick={() => setCurrentFrame(f => Math.max(f - 1, 0))} title="Previous" style={navBtnStyle('#7c3aed')}>◀</button>
        <button onClick={() => setCurrentFrame(f => Math.min(f + 1, totalSlices - 1))} title="Next" style={navBtnStyle('#7c3aed')}>▶</button>
        <button onClick={() => setCurrentFrame(f => Math.min(f + 10, totalSlices - 1))} title="+10 frames" style={navBtnStyle('#7c3aed')}>⏩</button>
        <button onClick={() => setCurrentFrame(totalSlices - 1)} title="Last frame" style={navBtnStyle('#7c3aed')}>⏭</button>
        {/* Jump to first detection */}
        {slicesWithDet > 0 && (
          <button
            onClick={() => {
              const firstDetFrame = (slices || []).findIndex(s => s.hasDetection);
              if (firstDetFrame >= 0) setCurrentFrame(firstDetFrame);
            }}
            title="Jump to first nodule"
            style={navBtnStyle('#ff4081')}
          >
            ⚠️ Jump to Nodule
          </button>
        )}
      </div>

      {/* ── Frame Stats Panel ── */}
      <div style={{
        marginTop: '16px',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
        gap: '10px'
      }}>
        {/* Current frame info */}
        <StatCard
          icon="🖼️" label="Current Frame"
          value={`${currentFrame + 1} of ${totalSlices}`}
          subval={currentSlice ? (currentSlice.hasDetection ? '⚠️ Has detection' : '✅ Clear') : '—'}
          color={currentSlice?.hasDetection ? '#ff4081' : '#00e676'}
          bg={sBg} brd={sBrd} txt={sTxt} txt2={sTxt2}
        />
        <StatCard
          icon="🔬" label="Frame Nodules"
          value={currentSlice?.noduleCount ?? 0}
          subval={currentSlice?.maxConfidence ? `Max conf: ${(currentSlice.maxConfidence * 100).toFixed(0)}%` : ''}
          color="#7c3aed"
          bg={sBg} brd={sBrd} txt={sTxt} txt2={sTxt2}
        />
        <StatCard
          icon="📊" label="Cancer Coverage"
          value={`${cancerPct.toFixed(1)}%`}
          subval={`${slicesWithDet} / ${totalSlices} slices`}
          color={cancerPct > 20 ? '#ff4081' : cancerPct > 5 ? '#ffa726' : '#00e676'}
          bg={sBg} brd={sBrd} txt={sTxt} txt2={sTxt2}
        />
        <StatCard
          icon="🎯" label="Max Confidence"
          value={`${maxConf}%`}
          subval={`Overall scan`}
          color={parseFloat(maxConf) > 70 ? '#ff4081' : '#ffa726'}
          bg={sBg} brd={sBrd} txt={sTxt} txt2={sTxt2}
        />
      </div>

      {/* ── Detections on current frame ── */}
      {visibleDetections.length > 0 && (
        <div style={{
          marginTop: '16px', padding: '16px', borderRadius: sRadius,
          background: sBg, border: `1px solid #ff408140`
        }}>
          <div style={{ color: '#ff4081', fontWeight: 700, marginBottom: '10px', fontSize: '0.95rem' }}>
            🎯 Detections on Frame {currentFrame + 1}:
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '8px' }}>
            {visibleDetections.map((d, i) => {
              const modelColor = d.model === '2D' ? '#00e676' : d.model === '2.5D' ? '#2979ff' : '#ff4081';
              return (
                <div key={i} style={{
                  padding: '10px 12px', borderRadius: '8px',
                  background: modelColor + '15',
                  border: `1px solid ${modelColor}40`,
                  fontSize: '0.85rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ color: modelColor, fontWeight: 700 }}>{d.model || '?'} Model</span>
                    <span style={{
                      background: modelColor + '30', color: modelColor,
                      padding: '1px 8px', borderRadius: '10px', fontWeight: 700
                    }}>
                      {((d.confidence || 0) * 100).toFixed(0)}%
                    </span>
                  </div>
                  
                  {d.classification && (
                    <div style={{ 
                      marginTop: '4px', marginBottom: '4px', padding: '4px 6px', borderRadius: '4px', 
                      background: d.isMalignant ? 'rgba(239, 68, 68, 0.1)' : 'rgba(34, 197, 94, 0.1)',
                      border: `1px solid ${d.isMalignant ? 'rgba(239, 68, 68, 0.3)' : 'rgba(34, 197, 94, 0.3)'}`,
                      display: 'flex', justifyContent: 'space-between'
                    }}>
                      <span style={{ 
                        color: d.isMalignant ? '#ef4444' : '#22c55e', 
                        fontWeight: 700, fontSize: '0.8rem' 
                      }}>
                        {d.isMalignant ? '⚠️' : '✅'} {d.classification}
                      </span>
                      <span style={{ 
                        color: d.isMalignant ? '#ef4444' : '#22c55e', 
                        fontWeight: 700, fontSize: '0.8rem' 
                      }}>
                        {((d.malignancyProbability || 0) * 100).toFixed(1)}%
                      </span>
                    </div>
                  )}

                  <div style={{ color: sTxt2, marginTop: '4px' }}>
                    Center: ({d.center?.x?.toFixed(0)}, {d.center?.y?.toFixed(0)})
                  </div>
                  <div style={{ color: sTxt2 }}>
                    Size: {d.size?.width?.toFixed(0)} × {d.size?.height?.toFixed(0)}px
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Overall Summary ── */}
      <div style={{
        marginTop: '16px', padding: '16px', borderRadius: sRadius,
        background: sBg, border: `1px solid ${sBrd}`
      }}>
        <div style={{ color: sTxt, fontWeight: 700, marginBottom: '12px', fontSize: '0.95rem' }}>
          📋 Full Scan Summary
        </div>
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '8px', fontSize: '0.9rem', color: sTxt2
        }}>
          <div>🖼️ <strong style={{color:sTxt}}>Total Slices:</strong> {totalSlices}</div>
          <div>⚠️ <strong style={{color:sTxt}}>Slices with Nodules:</strong> {slicesWithDet}</div>
          <div>📊 <strong style={{color:sTxt}}>Cancer Coverage:</strong> {cancerPct.toFixed(1)}%</div>
          <div>🔢 <strong style={{color:sTxt}}>Max Nodules/Frame:</strong> {totalNodules}</div>
          <div>🎯 <strong style={{color:sTxt}}>Peak Confidence:</strong> {maxConf}%</div>
          <div>🤖 <strong style={{color:sTxt}}>Models:</strong> 2D + 2.5D + 3D YOLO</div>
        </div>
        <div style={{
          marginTop: '12px', padding: '8px 12px', borderRadius: '8px',
          background: 'rgba(255,160,0,0.1)', border: '1px solid rgba(255,160,0,0.3)',
          color: '#ffa726', fontSize: '0.82rem'
        }}>
          ⚕️ <strong>Clinical Notice:</strong> This AI analysis is for diagnostic assistance only. Final clinical decisions must be made by qualified medical professionals.
        </div>
      </div>

      <style>{`
        @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:0.7; } }
      `}</style>
    </div>
  );
}

function StatCard({ icon, label, value, subval, color, bg, brd, txt, txt2 }) {
  return (
    <div style={{
      padding: '14px 16px', borderRadius: '10px',
      background: bg, border: `1px solid ${color}40`,
      boxShadow: `0 0 10px ${color}20`
    }}>
      <div style={{ fontSize: '1.4rem', marginBottom: '4px' }}>{icon}</div>
      <div style={{ color: txt2, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</div>
      <div style={{ color, fontSize: '1.4rem', fontWeight: 800, lineHeight: 1.2 }}>{value}</div>
      {subval && <div style={{ color: txt2, fontSize: '0.78rem', marginTop: '2px' }}>{subval}</div>}
    </div>
  );
}

function navBtnStyle(color) {
  return {
    padding: '6px 14px', borderRadius: '20px',
    background: color + '22', border: `1px solid ${color}60`,
    color: color, cursor: 'pointer', fontSize: '0.85rem',
    transition: 'all 0.2s'
  };
}
