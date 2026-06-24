// src/pages/Login.js - MULTI-ROLE SUPPORT
import React, { useState, useEffect } from "react";
import axios from "axios";
import { useNavigate, useLocation } from "react-router-dom";
import { useTheme } from "../hooks/useTheme";

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

function Login() {
  const { theme } = useTheme();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [role, setRole] = useState("doctor");

  const navigate = useNavigate();
  const location = useLocation();
  const isElectron = !!window.electronAPI;

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const roleParam = params.get("role");
    if (roleParam) {
      setRole(roleParam);
    }
  }, [location]);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);

    try {
      const redirectUser = (role) => {
        if (role === 'admin') window.location.href = "/admin";
        else if (role === 'secretary') window.location.href = "/secretary";
        else if (role === 'patient') window.location.href = "/patient-portal";
        else window.location.href = "/";
      };

      // 1. Try Online Login
      if (!isElectron || navigator.onLine) {
        try {
          const res = await axios.post(`${API_URL}/auth/login`, { username, password, role });
          if (res.data.success) {
            const userData = res.data.user;
            
            localStorage.setItem("userId", userData.id);
            localStorage.setItem("doctorId", userData.role === "doctor" ? userData.id : (userData.doctorId || ""));
            localStorage.setItem("username", userData.username);
            localStorage.setItem("userRole", userData.role);
            localStorage.setItem("doctorName", userData.name || userData.username);

            if (isElectron && window.electronAPI) {
              await window.electronAPI.storeSet("user", userData);
              const credentials = (await window.electronAPI.storeGet("credentials")) || {};
              credentials[username] = { password, role, userData, lastLogin: new Date().toISOString() };
              await window.electronAPI.storeSet("credentials", credentials);
            }

            redirectUser(userData.role);
            return;
          }
        } catch (err) {
          console.log("Online login failed:", err.response?.data?.message || err.message);
          if (!isElectron || navigator.onLine) {
            setError(err.response?.data?.message || "Invalid credentials");
            setLoading(false);
            return;
          }
        }
      }

      // 2. Try Offline/Local Logic for Electron
      if (isElectron && window.electronAPI) {
        const credentials = (await window.electronAPI.storeGet("credentials")) || {};
        
        // Hardcoded fallback for first-time requested credentials
        if (role === "admin" && username === "antonious" && password === "Aa2468") {
            const adminData = { id: "admin_hardcoded", username: "antonious", role: "admin", name: "Antonious" };
            localStorage.setItem("userId", "admin_hardcoded");
            localStorage.setItem("userRole", "admin");
            localStorage.setItem("username", "antonious");
            localStorage.setItem("doctorName", "Antonious");
            redirectUser("admin");
            return;
        }

        if (role === "doctor" && username === "mostafa" && password === "Mm2468") {
            let realId = "doctor_hardcoded";
            try {
                const cachedDoctors = JSON.parse(localStorage.getItem('cached_doctors') || '[]');
                const realDoc = cachedDoctors.find(d => d.username === "mostafa" || d.name?.toLowerCase().includes("mostafa"));
                if (realDoc) {
                    realId = realDoc._id || realDoc.id;
                }
            } catch(e){}

            localStorage.setItem("userId", realId);
            localStorage.setItem("doctorId", realId);
            localStorage.setItem("userRole", "doctor");
            localStorage.setItem("username", "mostafa");
            localStorage.setItem("doctorName", "Mostafa");
            redirectUser("doctor");
            return;
        }
        
        if (role === "secretary" && username === "nardin" && password === "Nn2468") {
            localStorage.setItem("userId", "secretary_hardcoded");
            localStorage.setItem("userRole", "secretary");
            localStorage.setItem("username", "nardin");
            localStorage.setItem("doctorName", "Nardin");
            redirectUser("secretary");
            return;
        }

        if (credentials[username] && credentials[username].password === password && credentials[username].role === role) {
          const userData = credentials[username].userData;
          localStorage.setItem("userId", userData.id);
          localStorage.setItem("doctorId", userData.role === "doctor" ? userData.id : (userData.doctorId || ""));
          localStorage.setItem("userRole", userData.role);
          localStorage.setItem("username", userData.username);
          localStorage.setItem("doctorName", userData.name || userData.username);
          redirectUser(userData.role);
          return;
        }
      }

      // 3. Fallback for demo/hardcoded on web
      if (role === "admin" && username === "antonious" && password === "Aa2468") {
        localStorage.setItem("userId", "admin_fixed");
        localStorage.setItem("userRole", "admin");
        localStorage.setItem("username", "antonious");
        localStorage.setItem("doctorName", "Antonious");
        redirectUser("admin");
        return;
      }
      if (role === "doctor" && username === "mostafa" && password === "Mm2468") {
        let realId = "doctor_fixed";
        try {
            const cachedDoctors = JSON.parse(localStorage.getItem('cached_doctors') || '[]');
            const realDoc = cachedDoctors.find(d => d.username === "mostafa" || d.name?.toLowerCase().includes("mostafa"));
            if (realDoc) {
                realId = realDoc._id || realDoc.id;
            }
        } catch(e){}

        localStorage.setItem("userId", realId);
        localStorage.setItem("doctorId", realId);
        localStorage.setItem("userRole", "doctor");
        localStorage.setItem("username", "mostafa");
        localStorage.setItem("doctorName", "Mostafa");
        redirectUser("doctor");
        return;
      }
      if (role === "secretary" && username === "nardin" && password === "Nn2468") {
        localStorage.setItem("userId", "secretary_fixed");
        localStorage.setItem("userRole", "secretary");
        localStorage.setItem("username", "nardin");
        localStorage.setItem("doctorName", "Nardin");
        redirectUser("secretary");
        return;
      }
      
      setError("Invalid credentials for this role");
    } catch (err) {
      setError("An error occurred during login");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ 
      minHeight: "100vh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: theme.colors.pageBg
    }}>
      <div style={{ 
        maxWidth: "450px", 
        width: "100%",
        padding: "50px", 
        background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
        borderRadius: theme.borderRadius.xxl, 
        boxShadow: theme.shadows.card, 
        textAlign: "center",
        backdropFilter: theme.special?.isGalaxy ? 'blur(15px)' : 'none',
        border: `1px solid ${theme.colors.border}`,
        margin: "20px"
      }}>
        <div style={{ fontSize: "4rem", marginBottom: "20px" }}>
            {role === "admin" ? "🔐" : role === "doctor" ? "👨‍⚕️" : role === "secretary" ? "📋" : "🏥"}
        </div>
        <h2 style={{ 
          color: theme.colors.textPrimary, 
          marginBottom: "10px",
          fontSize: "2rem",
          textShadow: theme.special?.isGalaxy ? '0 0 20px rgba(139, 92, 246, 0.5)' : 'none'
        }}>
          {role.charAt(0).toUpperCase() + role.slice(1)} Login
        </h2>
        <p style={{ color: theme.colors.textSecondary, marginBottom: "30px" }}>
            Enter your credentials to access the platform
        </p>

        <form onSubmit={handleLogin}>
          <input
            style={{ 
              width: "100%", 
              padding: "16px", 
              marginBottom: "15px", 
              borderRadius: theme.borderRadius.lg, 
              border: `1px solid ${theme.colors.border}`,
              fontSize: '1rem',
              backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
              color: theme.colors.textPrimary,
              outline: "none"
            }}
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoComplete="username"
          />
          <input
            style={{ 
              width: "100%", 
              padding: "16px", 
              marginBottom: "20px", 
              borderRadius: theme.borderRadius.lg, 
              border: `1px solid ${theme.colors.border}`,
              fontSize: '1rem',
              backgroundColor: theme.special?.isGalaxy ? 'rgba(255,255,255,0.1)' : theme.colors.inputBg,
              color: theme.colors.textPrimary,
              outline: "none"
            }}
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
          {error && <div style={{ marginBottom: "20px", color: theme.colors.danger, fontWeight: 600 }}>{error}</div>}
          
          <button 
            type="submit" 
            disabled={loading}
            style={{ 
              width: "100%", 
              padding: "16px", 
              background: theme.colors.primary, 
              color: theme.colors.textInverse, 
              border: "none", 
              borderRadius: theme.borderRadius.lg, 
              fontWeight: "bold", 
              cursor: "pointer",
              fontSize: '1.2rem',
              boxShadow: theme.shadows.button,
              transition: 'all 0.3s ease'
            }}
          >
            {loading ? "Verifying..." : "Access Dashboard"}
          </button>
        </form>
        
        <button 
            onClick={() => navigate('/choose-role')}
            style={{ 
                marginTop: "20px",
                background: "transparent",
                border: "none",
                color: theme.colors.textSecondary,
                cursor: "pointer",
                textDecoration: "underline",
                display: 'block',
                width: '100%'
            }}
        >
            Change Role
        </button>

      </div>
    </div>
  );
}

export default Login;