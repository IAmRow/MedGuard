// src/components/ThemeSelector.js
import React from 'react';
import { useTheme } from '../hooks/useTheme';
import { getAllThemes } from '../utils/themes';
import { Palette } from 'lucide-react';

const ThemeSelector = () => {
  const { theme, changeTheme } = useTheme();
  const allThemes = getAllThemes();

  const themeEmojis = {
    original: '🔵',
    darkMode: '🌙',
    emeraldGold: '💚',
    midnightOcean: '🌊'
  };

  return (
    <div style={{ position: 'relative' }}>
      <select
        value={Object.keys(allThemes).find(k => allThemes[k]?.key === theme.name) || 'original'}
        onChange={(e) => changeTheme(e.target.value)}
        style={{
          padding: '10px 15px',
          borderRadius: '20px',
          border: `2px solid ${theme.colors.border}`,
          backgroundColor: theme.colors.cardBg,
          color: theme.colors.textPrimary,
          fontSize: '0.9rem',
          fontWeight: 600,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}
      >
        {allThemes.map(({ key, name }) => (
          <option key={key} value={key}>
            {themeEmojis[key] || '🎨'} {name}
          </option>
        ))}
      </select>
    </div>
  );
};

export default ThemeSelector;