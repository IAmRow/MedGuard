// src/components/GalaxyBackground.js
import React from 'react';

const GalaxyBackground = () => (
  <div style={{
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: 'none',
    zIndex: 0,
    overflow: 'hidden'
  }}>
    {Array.from({ length: 50 }).map((_, i) => (
      <div
        key={i}
        style={{
          position: 'absolute',
          top: `${Math.random() * 100}%`,
          left: `${Math.random() * 100}%`,
          width: `${Math.random() * 3}px`,
          height: `${Math.random() * 3}px`,
          background: 'white',
          borderRadius: '50%',
          opacity: Math.random(),
          animation: `twinkle ${2 + Math.random() * 3}s infinite linear alternate`
        }}
      />
    ))}
    <style>
      {`
        @keyframes twinkle {
          from { opacity: 0.2; transform: scale(1); }
          to { opacity: 1; transform: scale(1.2); }
        }
      `}
    </style>
  </div>
);

export default GalaxyBackground;
