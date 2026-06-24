// src/pages/SearchPatients.js - WITH THEME SUPPORT
// All logic preserved, only colors changed to use theme

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Search, X, Calendar, User, Stethoscope, Clock,
  ChevronDown, Sparkles, Filter, ArrowRight, Wifi, WifiOff
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme';

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

function SearchPatients() {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [searchType, setSearchType] = useState("all");
  const [results, setResults] = useState([]);
  const [allPatients, setAllPatients] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [dateRange, setDateRange] = useState({ start: "", end: "" });
  const [isSearching, setIsSearching] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [isElectron, setIsElectron] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [loadError, setLoadError] = useState(null);
 
  const searchInputRef = useRef(null);
  const debounceTimer = useRef(null);

  useEffect(() => {
    const checkEnv = async () => {
      const electron = !!(window.electronAPI);
      setIsElectron(electron);
      
      if (electron && window.electronAPI?.isOnline) {
        const online = await window.electronAPI.isOnline();
        setIsOnline(online);
      } else {
        setIsOnline(navigator.onLine);
      }
    };
    checkEnv();
  }, []);

  useEffect(() => {
    fetchAllPatients();
  }, [isElectron, isOnline]);

  const fetchAllPatients = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      
      let patientsData = [];
      
      if (isElectron) {
        console.log('[Search] Desktop mode detected');
        
        if (window.electronAPI?.patientsGetAll) {
          try {
            console.log('[Search] Loading from SQLite...');
            const userRole = localStorage.getItem('userRole');
            const sqlitePatients = await window.electronAPI.patientsGetAll({ 
              includePending: true // Let doctors find newly registered (pending) patients too
            });
            console.log('[Search] SQLite returned:', sqlitePatients?.length || 0, 'patients');
            
            if (Array.isArray(sqlitePatients) && sqlitePatients.length > 0) {
              patientsData = sqlitePatients;
              console.log('[Search] Using SQLite data');
            }
          } catch (sqliteErr) {
            console.error('[Search] SQLite error:', sqliteErr);
          }
        }
        
        if (isOnline) {
          try {
            console.log('[Search] Online - fetching from API...');
            const userRole = localStorage.getItem('userRole');
            const response = await axios.get(`${API_URL}/patients?limit=5000&includePending=true`, { timeout: 10000 });
            const apiPatients = Array.isArray(response.data) 
              ? response.data 
              : (response.data.patients || []);
            
            console.log('[Search] API returned:', apiPatients.length, 'patients');
            
            const serverIds = new Set(apiPatients.map(p => p._id || p.id));
            const localOnlyPatients = patientsData.filter(p => {
              const id = p._id || p.id;
              return id?.startsWith('local_') || !serverIds.has(id);
            });
            
            patientsData = [...apiPatients, ...localOnlyPatients];
            console.log('[Search] Merged total:', patientsData.length);
            
          } catch (apiErr) {
            console.log('[Search] API fetch failed, using SQLite only:', apiErr.message);
          }
        } else {
          console.log('[Search] Offline mode - using SQLite only');
        }
        
        if (patientsData.length === 0 && isOnline) {
          console.log('[Search] SQLite empty, fetching fresh...');
          try {
            const userRole = localStorage.getItem('userRole');
            const response = await axios.get(`${API_URL}/patients?limit=5000&includePending=true`);
            patientsData = Array.isArray(response.data) 
              ? response.data 
              : (response.data.patients || []);
            
            if (window.electronAPI?.patientSaveBulk && patientsData.length > 0) {
              console.log('[Search] Caching', patientsData.length, 'patients to SQLite in bulk...');
              const patientsToCache = patientsData.map(patient => ({
                ...patient,
                _syncPending: false,
                synced: true,
                _cachedFromServer: true
              }));
              await window.electronAPI.patientSaveBulk(patientsToCache);
            } else if (window.electronAPI?.patientSave && patientsData.length > 0) {
              console.log('[Search] Caching', patientsData.length, 'patients to SQLite sequentially (fallback)...');
              for (const patient of patientsData) {
                await window.electronAPI.patientSave({
                  ...patient,
                  _syncPending: false,
                  synced: true,
                  _cachedFromServer: true
                });
              }
            }
          } catch (err) {
            console.error('[Search] Fresh fetch failed:', err);
          }
        }
        
      } else {
        console.log('[Search] Web mode');
        if (navigator.onLine) {
          const userRole = localStorage.getItem('userRole');
          const response = await axios.get(`${API_URL}/patients?limit=5000&includePending=true`);
          patientsData = Array.isArray(response.data) 
            ? response.data 
            : (response.data.patients || []);
        } else {
          const cached = localStorage.getItem('patients_cache');
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              patientsData = Object.values(parsed);
            } catch (e) {
              console.error('localStorage parse error:', e);
            }
          }
        }
      }
      
      patientsData = patientsData.map(p => ({
        ...p,
        visitHistory: p.visitHistory || [],
        visitCount: Array.isArray(p.visitHistory) ? p.visitHistory.length : 0,
        _id: p._id || p.id
      }));
      
      const seenIds = new Set();
      const uniquePatients = patientsData.filter(p => {
        const id = p._id;
        if (!id || seenIds.has(id)) return false;
        seenIds.add(id);
        return true;
      });
      
      console.log('[Search] Final unique patients:', uniquePatients.length);
      
      const userRole = localStorage.getItem('userRole');
      const filteredPatients = userRole === 'doctor' 
        ? uniquePatients.filter(p => p.status !== 'pending')
        : uniquePatients;
      
      setAllPatients(filteredPatients);
      setResults(filteredPatients);
      
      if (uniquePatients.length === 0) {
        setLoadError(isElectron && !isOnline 
          ? 'No patients found offline. Please connect to internet first to download patient data.'
          : 'No patients found in database.'
        );
      }
      
    } catch (error) {
      console.error("[Search] Fatal error:", error);
      setLoadError('Failed to load patients: ' + error.message);
      setAllPatients([]);
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const performSearch = useCallback(() => {
    setLoading(true);
    const q = query.toLowerCase().trim();
    
    if (!q && searchType !== "date") {
      setResults(allPatients);
      setIsSearching(false);
      setLoading(false);
      return;
    }

    const patientList = Array.isArray(allPatients) ? allPatients : [];
   
    const filtered = patientList.filter((patient) => {
      const createdDate = new Date(patient.createdAt || patient.created_at || 0);

      if (searchType === "date") {
        if (!dateRange.start && !dateRange.end) return true;

        const start = dateRange.start ? new Date(dateRange.start) : null;
        const end = dateRange.end ? new Date(dateRange.end) : null;
        if (end) end.setHours(23, 59, 59, 999);

        let match = (!start || createdDate >= start) && (!end || createdDate <= end);

        if (!match && Array.isArray(patient.visitHistory)) {
          match = patient.visitHistory.some((v) => {
            if (!v.date) return false;
            const visitDate = new Date(v.date);
            return (!start || visitDate >= start) && (!end || visitDate <= end);
          });
        }
        return match;
      }

      if (!q) return false;

      const nameMatch = patient.name?.toLowerCase().includes(q);
      const idMatch = patient._id?.toLowerCase().includes(q);
      
      let diagnosisMatch = false;
      if (Array.isArray(patient.visitHistory)) {
        diagnosisMatch = patient.visitHistory.some((v) => {
          const fields = [v.dx, v.diagnosis, v.complaints, v.treatment, v.followUpNotes, v.investigations];
          return fields.some(field => field?.toLowerCase().includes(q));
        });
      }

      const notesMatch = patient.doctorNotes?.toLowerCase().includes(q);
      const ctMatch = patient.ctResults?.findings?.toLowerCase().includes(q) ||
                     patient.ctResults?.impression?.toLowerCase().includes(q);
      const comorbidityMatch = Array.isArray(patient.comorbidities) &&
        patient.comorbidities.some((c) => c.toLowerCase().includes(q));

      switch (searchType) {
        case "name": return nameMatch;
        case "diagnosis": return diagnosisMatch;
        case "id": return idMatch;
        default: return nameMatch || idMatch || diagnosisMatch || notesMatch || ctMatch || comorbidityMatch;
      }
    });

    const sorted = filtered.sort((a, b) => {
      const score = (p) => {
        let s = 0;
        const name = p.name?.toLowerCase() || "";
        if (name === q) s += 100;
        else if (name.startsWith(q)) s += 60;
        else if (name.includes(q)) s += 30;
        if (p.visitHistory?.some(v => v.dx?.toLowerCase() === q)) s += 80;
        return s;
      };
      return score(b) - score(a);
    });

    setResults(sorted);
    setIsSearching(true);
    setLoading(false);
  }, [query, searchType, dateRange, allPatients]);

  useEffect(() => {
    clearTimeout(debounceTimer.current);
    if (query.trim() || (searchType === "date" && (dateRange.start || dateRange.end))) {
      debounceTimer.current = setTimeout(() => performSearch(), 300);
    } else {
      setResults(allPatients);
      setIsSearching(false);
    }
    return () => clearTimeout(debounceTimer.current);
  }, [query, searchType, dateRange, performSearch, allPatients]);

  const formatDate = (dateString) => {
    if (!dateString) return "N/A";
    return new Date(dateString).toLocaleDateString("en-GB");
  };

  const handleClear = () => {
    setQuery("");
    setDateRange({ start: "", end: "" });
    setResults(allPatients);
    setIsSearching(false);
    searchInputRef.current?.focus();
  };

  const getSearchTypeIcon = () => {
    switch (searchType) {
      case "name": return <User size={18} />;
      case "date": return <Calendar size={18} />;
      case "diagnosis": return <Stethoscope size={18} />;
      default: return <Sparkles size={18} />;
    }
  };

  const highlightMatch = (text, query) => {
    if (!query || !text) return text;
    const parts = text.split(new RegExp(`(${query})`, "gi"));
    return parts.map((part, i) =>
      part.toLowerCase() === query.toLowerCase() ? (
        <mark key={i} style={{
          background: theme.colors.gradientPurple,
          color: "white",
          padding: "2px 6px",
          borderRadius: "4px",
          fontWeight: "bold"
        }}>{part}</mark>
      ) : part
    );
  };

  const safeResults = Array.isArray(results) ? results : [];
  const safeAllPatients = Array.isArray(allPatients) ? allPatients : [];

  return (
    <div style={{ 
      minHeight: '100vh', 
      background: theme.colors.pageBg, 
      padding: '40px 20px',
      transition: 'background 0.3s ease',
      position: 'relative'
    }}>
      {theme.special?.isGalaxy && (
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
                width: Math.random() > 0.8 ? '3px' : '2px',
                height: Math.random() > 0.8 ? '3px' : '2px',
                background: Math.random() > 0.7 ? theme.colors.warning : '#ffffff',
                borderRadius: '50%',
                top: `${Math.random() * 100}%`,
                left: `${Math.random() * 100}%`,
                opacity: Math.random() * 0.8 + 0.2,
                boxShadow: Math.random() > 0.9 ? `0 0 6px ${theme.colors.warning}` : '0 0 2px rgba(255,255,255,0.8)',
                animation: `twinkle ${Math.random() * 3 + 2}s infinite alternate`
              }}
            />
          ))}
          <style>{`
            @keyframes twinkle {
              0% { opacity: 0.2; transform: scale(0.8); }
              100% { opacity: 1; transform: scale(1.2); }
            }
          `}</style>
        </div>
      )}
      
      <div style={{ maxWidth: '1400px', margin: '0 auto', position: 'relative', zIndex: 1 }}>
       
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <h1 style={{ 
            color: theme.colors.textInverse, 
            fontSize: '3rem', 
            marginBottom: '10px', 
            textShadow: theme.special?.isGalaxy ? '0 0 20px rgba(139, 92, 246, 0.8)' : '0 4px 6px rgba(0,0,0,0.1)' 
          }}>
            🔍 Patient Search
          </h1>
          <p style={{ 
            color: theme.special?.isGalaxy ? theme.colors.textSecondary : 'rgba(255,255,255,0.9)', 
            fontSize: '1.2rem' 
          }}>
            {safeAllPatients.length} patients • 
            {isElectron && (
              <span style={{ marginLeft: '10px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                {isOnline ? <Wifi size={16} /> : <WifiOff size={16} />}
                {isOnline ? 'Online' : 'Offline Mode'}
              </span>
            )}
          </p>
        </div>

        {/* Search Container */}
        <div style={{ 
          background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
          borderRadius: theme.borderRadius.xxl, 
          padding: '30px', 
          boxShadow: theme.shadows.search, 
          marginBottom: '30px',
          backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none',
          border: `1px solid ${theme.colors.border}`,
          transition: 'all 0.3s ease'
        }}>
          
          {/* Connection Warning */}
          {isElectron && !isOnline && safeAllPatients.length === 0 && (
            <div style={{
              background: theme.colors.warning + '20',
              border: `2px solid ${theme.colors.warning}`,
              borderRadius: theme.borderRadius.lg,
              padding: '20px',
              marginBottom: '20px',
              display: 'flex',
              alignItems: 'center',
              gap: '15px'
            }}>
              <WifiOff size={24} color={theme.colors.warning} />
              <div>
                <div style={{ fontWeight: 600, color: theme.colors.warning }}>Offline - No Cached Data</div>
                <div style={{ color: theme.colors.textSecondary, fontSize: '0.9rem' }}>
                  Please connect to the internet to download patient data. Once downloaded, it will be available offline.
                </div>
              </div>
            </div>
          )}

          {/* Search Input */}
          <div style={{ display: 'flex', gap: '15px', marginBottom: '20px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '300px' }}>
              <span style={{ position: 'absolute', left: '15px', top: '50%', transform: 'translateY(-50%)', color: theme.colors.textSecondary }}>
                {getSearchTypeIcon()}
              </span>
              <input
                ref={searchInputRef}
                type="text"
                placeholder={searchType === "date" ? "Select date range below..." : searchType === "diagnosis" ? "Search diagnosis..." : "Search patients..."}
                value={query}
                disabled={searchType === "date"}
                onChange={(e) => setQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '16px 16px 16px 50px',
                  borderRadius: theme.borderRadius.lg,
                  border: `2px solid ${theme.colors.border}`,
                  fontSize: '1.1rem',
                  outline: 'none',
                  backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : (searchType === "date" ? theme.colors.hoverBg : theme.colors.inputBg),
                  color: theme.colors.textPrimary,
                  transition: 'all 0.3s ease'
                }}
              />
              {query && (
                <button onClick={handleClear} style={{ position: 'absolute', right: '15px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: theme.colors.textSecondary }}>
                  <X size={20} />
                </button>
              )}
            </div>

            <select
              value={searchType}
              onChange={(e) => { setSearchType(e.target.value); setQuery(""); setDateRange({ start: "", end: "" }); }}
              style={{ 
                padding: '16px 20px', 
                borderRadius: theme.borderRadius.lg, 
                border: `2px solid ${theme.colors.border}`, 
                fontSize: '1rem', 
                backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg, 
                cursor: 'pointer', 
                minWidth: '150px',
                color: theme.colors.textPrimary,
                transition: 'all 0.3s ease'
              }}
            >
              <option value="all">🔍 All Fields</option>
              <option value="name">👤 Name Only</option>
              <option value="diagnosis">🩺 Diagnosis</option>
              <option value="date">📅 Date Range</option>
              <option value="id">🆔 Patient ID</option>
            </select>

            <button
              onClick={() => setShowFilters(!showFilters)}
              style={{ 
                padding: '16px 20px', 
                borderRadius: theme.borderRadius.lg, 
                border: `2px solid ${theme.colors.border}`, 
                backgroundColor: showFilters ? theme.colors.primary : (theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg), 
                color: showFilters ? theme.colors.textInverse : theme.colors.textSecondary, 
                cursor: 'pointer', 
                display: 'flex', 
                alignItems: 'center', 
                gap: '8px',
                transition: 'all 0.3s ease'
              }}
            >
              <Filter size={18} /> Filters
              <ChevronDown size={16} style={{ transform: showFilters ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
            </button>
          </div>

          {/* Date Range Filter */}
          {searchType === "date" && (
            <div style={{ 
              display: 'flex', 
              gap: '15px', 
              padding: '20px', 
              backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.hoverBg, 
              borderRadius: theme.borderRadius.lg, 
              marginBottom: '20px', 
              flexWrap: 'wrap',
              border: `1px solid ${theme.colors.border}`
            }}>
              <div style={{ flex: 1, minWidth: '200px' }}>
                <label style={{ display: 'block', marginBottom: '8px', color: theme.colors.textSecondary, fontWeight: 500, fontSize: '0.9rem' }}>From Date</label>
                <input 
                  type="date" 
                  value={dateRange.start} 
                  onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })} 
                  style={{ 
                    width: '100%', 
                    padding: '12px', 
                    borderRadius: theme.borderRadius.md, 
                    border: `2px solid ${theme.colors.border}`, 
                    fontSize: '1rem',
                    backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                    color: theme.colors.textPrimary
                  }} 
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', paddingTop: '25px', color: theme.colors.textSecondary }}>
                <ArrowRight size={24} />
              </div>
              <div style={{ flex: 1, minWidth: '200px' }}>
                <label style={{ display: 'block', marginBottom: '8px', color: theme.colors.textSecondary, fontWeight: 500, fontSize: '0.9rem' }}>To Date</label>
                <input 
                  type="date" 
                  value={dateRange.end} 
                  onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })} 
                  style={{ 
                    width: '100%', 
                    padding: '12px', 
                    borderRadius: theme.borderRadius.md, 
                    border: `2px solid ${theme.colors.border}`, 
                    fontSize: '1rem',
                    backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
                    color: theme.colors.textPrimary
                  }} 
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: '5px' }}>
                <button 
                  onClick={() => { setDateRange({ start: "", end: "" }); setResults(allPatients); }} 
                  style={{ 
                    padding: '12px 20px', 
                    backgroundColor: theme.colors.danger + '20', 
                    color: theme.colors.danger, 
                    border: 'none', 
                    borderRadius: theme.borderRadius.md, 
                    cursor: 'pointer', 
                    fontWeight: 500 
                  }}
                >
                  Clear Dates
                </button>
              </div>
            </div>
          )}

          {/* Results Summary */}
          <div style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center', 
            padding: '15px 20px', 
            backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.hoverBg, 
            borderRadius: theme.borderRadius.lg, 
            marginBottom: '20px',
            border: `1px solid ${theme.colors.border}`
          }}>
            <div style={{ color: theme.colors.textSecondary, fontSize: '0.95rem' }}>
              {isSearching ? (
                <span>🔍 Found <strong style={{ color: theme.colors.secondary }}>{safeResults.length}</strong> matching patients</span>
              ) : (
                <span>📋 Showing all <strong style={{ color: theme.colors.primary }}>{safeAllPatients.length}</strong> patients</span>
              )}
            </div>
            {isSearching && (
              <button 
                onClick={handleClear} 
                style={{ 
                  padding: '8px 16px', 
                  backgroundColor: theme.colors.primary + '20', 
                  color: theme.colors.primary, 
                  border: 'none', 
                  borderRadius: theme.borderRadius.md, 
                  cursor: 'pointer', 
                  fontSize: '0.9rem', 
                  fontWeight: 500 
                }}
              >
                Clear Search
              </button>
            )}
          </div>

          {/* Loading State */}
          {loading && (
            <div style={{ textAlign: 'center', padding: '40px', color: theme.colors.textSecondary }}>
              <div style={{ 
                width: '40px', 
                height: '40px', 
                border: `3px solid ${theme.colors.border}`, 
                borderTopColor: theme.colors.primary, 
                borderRadius: '50%', 
                animation: 'spin 1s linear infinite', 
                margin: '0 auto 15px' 
              }} />
              Loading patients...
            </div>
          )}

          {/* Error State */}
          {!loading && loadError && (
            <div style={{ textAlign: 'center', padding: '40px', color: theme.colors.textSecondary }}>
              <div style={{ fontSize: '3rem', marginBottom: '15px' }}>📭</div>
              <h3 style={{ color: theme.colors.textPrimary, marginBottom: '10px' }}>{loadError}</h3>
              {isElectron && !isOnline && (
                <button
                  onClick={() => window.location.reload()}
                  style={{ 
                    marginTop: '15px', 
                    padding: '12px 24px', 
                    backgroundColor: theme.colors.primary, 
                    color: theme.colors.textInverse, 
                    border: 'none', 
                    borderRadius: theme.borderRadius.lg, 
                    cursor: 'pointer' 
                  }}
                >
                  Try Again
                </button>
              )}
            </div>
          )}

          {/* Results Grid */}
          {!loading && !loadError && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '20px' }}>
              {safeResults.map((patient) => {
                const id = patient._id || patient.id;
                const latestVisit = patient.visitHistory?.[0];
                const hasDiagnosis = latestVisit?.dx || latestVisit?.diagnosis;
               
                return (
                  <div
                    key={id}
                    onClick={() => navigate(`/patient/${id}`)}
                    style={{
                      backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg,
                      borderRadius: theme.borderRadius.xl,
                      padding: '24px',
                      cursor: 'pointer',
                      border: selectedPatient?._id === id ? `3px solid ${theme.colors.primary}` : `2px solid ${theme.colors.border}`,
                      boxShadow: selectedPatient?._id === id ? `0 10px 40px ${theme.colors.primary}40` : theme.shadows.card,
                      transition: 'all 0.2s ease',
                      position: 'relative',
                      overflow: 'hidden',
                      backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none'
                    }}
                    onMouseEnter={(e) => { 
                      e.currentTarget.style.transform = 'translateY(-4px)'; 
                      e.currentTarget.style.boxShadow = theme.shadows.cardHover;
                      e.currentTarget.style.borderColor = theme.colors.primary;
                      if (theme.special?.isGalaxy) {
                        e.currentTarget.style.background = 'rgba(255,255,255,0.1)';
                      }
                    }}
                    onMouseLeave={(e) => { 
                      e.currentTarget.style.transform = 'translateY(0)'; 
                      e.currentTarget.style.boxShadow = selectedPatient?._id === id ? `0 10px 40px ${theme.colors.primary}40` : theme.shadows.card;
                      e.currentTarget.style.borderColor = selectedPatient?._id === id ? theme.colors.primary : theme.colors.border;
                      if (theme.special?.isGalaxy) {
                        e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                      }
                    }}
                  >
                    {/* Sync Status Indicator */}
                    {(patient._syncPending || patient.pendingSync) && (
                      <div style={{ 
                        position: 'absolute', 
                        top: '10px', 
                        left: '10px', 
                        background: theme.colors.warning, 
                        color: 'white', 
                        padding: '4px 8px', 
                        borderRadius: theme.borderRadius.sm, 
                        fontSize: '0.7rem', 
                        fontWeight: 600,
                        boxShadow: theme.special?.isGalaxy ? `0 0 10px ${theme.colors.warning}` : 'none'
                      }}>
                        ⏳ Pending Sync
                      </div>
                    )}
                    
                    {/* Patient Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '15px' }}>
                      <div>
                        <h3 style={{ margin: '0 0 8px 0', color: theme.colors.textPrimary, fontSize: '1.25rem', fontWeight: 600 }}>
                          {highlightMatch(patient.name, query)}
                        </h3>
                        <div style={{ display: 'flex', gap: '12px', fontSize: '0.9rem', color: theme.colors.textSecondary }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><User size={14} />{patient.gender || 'Unknown'}</span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><Clock size={14} />{patient.age || '?'}</span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><Calendar size={14} />{formatDate(patient.createdAt)}</span>
                        </div>
                      </div>
                      <div style={{ 
                        backgroundColor: theme.special?.isGalaxy ? 'rgba(139, 92, 246, 0.2)' : theme.colors.hoverBg, 
                        color: theme.colors.primary, 
                        padding: '8px 14px', 
                        borderRadius: '20px', 
                        fontSize: '0.85rem', 
                        fontWeight: 600,
                        border: theme.special?.isGalaxy ? `1px solid ${theme.colors.primary}` : 'none'
                      }}>
                        {patient.visitCount || patient.visitHistory?.length || 0} visits
                      </div>
                    </div>

                    {/* Diagnosis Preview */}
                    {hasDiagnosis && (
                      <div style={{ 
                        backgroundColor: theme.colors.warning + '20', 
                        padding: '12px 16px', 
                        borderRadius: theme.borderRadius.md, 
                        marginBottom: '15px', 
                        borderLeft: `4px solid ${theme.colors.warning}` 
                      }}>
                        <div style={{ fontSize: '0.75rem', color: theme.colors.warning, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px', fontWeight: 600 }}>Latest Diagnosis</div>
                        <div style={{ color: theme.colors.textPrimary, fontWeight: 500, fontSize: '0.95rem' }}>{highlightMatch(latestVisit.dx || latestVisit.diagnosis, query)}</div>
                      </div>
                    )}

                    {/* Comorbidities */}
                    {patient.comorbidities && patient.comorbidities.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
                        {patient.comorbidities.slice(0, 3).map((c, i) => (
                          <span key={i} style={{ 
                            backgroundColor: theme.special?.isGalaxy ? 'rgba(139, 92, 246, 0.2)' : theme.colors.hoverBg, 
                            color: theme.colors.textSecondary, 
                            padding: '6px 12px', 
                            borderRadius: '20px', 
                            fontSize: '0.8rem',
                            border: theme.special?.isGalaxy ? `1px solid ${theme.colors.border}` : 'none'
                          }}>
                            {highlightMatch(c, query)}
                          </span>
                        ))}
                        {patient.comorbidities.length > 3 && <span style={{ 
                          backgroundColor: theme.colors.border, 
                          color: theme.colors.textMuted, 
                          padding: '6px 12px', 
                          borderRadius: '20px', 
                          fontSize: '0.8rem' 
                        }}>+{patient.comorbidities.length - 3} more</span>}
                      </div>
                    )}

                    {/* CT Scan & AI Indicators */}
                    {patient.lastScan && <div style={{ 
                      position: 'absolute', 
                      top: '15px', 
                      right: '15px', 
                      backgroundColor: theme.colors.success + '20', 
                      color: theme.colors.success, 
                      padding: '6px 10px', 
                      borderRadius: theme.borderRadius.md, 
                      fontSize: '0.75rem', 
                      fontWeight: 600,
                      boxShadow: theme.special?.isGalaxy ? `0 0 10px ${theme.colors.success}` : 'none'
                    }}>🖼️ CT</div>}
                    {patient.aiResults && <div style={{ 
                      position: 'absolute', 
                      top: '15px', 
                      right: patient.lastScan ? '60px' : '15px', 
                      backgroundColor: theme.colors.secondary + '20', 
                      color: theme.colors.secondary, 
                      padding: '6px 10px', 
                      borderRadius: theme.borderRadius.md, 
                      fontSize: '0.75rem', 
                      fontWeight: 600,
                      boxShadow: theme.special?.isGalaxy ? `0 0 10px ${theme.colors.secondary}` : 'none'
                    }}>🤖 AI</div>}
                  </div>
                );
              })}
            </div>
          )}

          {/* Empty State */}
          {!loading && !loadError && safeResults.length === 0 && (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: theme.colors.textSecondary }}>
              <div style={{ 
                width: '80px', 
                height: '80px', 
                backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.hoverBg, 
                borderRadius: '50%', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                margin: '0 auto 20px', 
                fontSize: '2.5rem',
                border: theme.special?.isGalaxy ? `1px solid ${theme.colors.border}` : 'none'
              }}>🔍</div>
              <h3 style={{ color: theme.colors.textPrimary, marginBottom: '10px' }}>No patients found</h3>
              <p style={{ maxWidth: '400px', margin: '0 auto' }}>
                {searchType === "diagnosis" ? "Try searching for different diagnosis terms" : searchType === "date" ? "Try adjusting your date range" : "Try adjusting your search terms"}
              </p>
              <button 
                onClick={handleClear} 
                style={{ 
                  marginTop: '20px', 
                  padding: '12px 24px', 
                  backgroundColor: theme.colors.primary, 
                  color: theme.colors.textInverse, 
                  border: 'none', 
                  borderRadius: theme.borderRadius.lg, 
                  cursor: 'pointer', 
                  fontWeight: 600,
                  boxShadow: theme.shadows.button
                }}
              >
                Clear All Filters
              </button>
            </div>
          )}
        </div>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export default SearchPatients;