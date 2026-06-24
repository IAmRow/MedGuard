import React, { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import GalaxyBackground from '../components/GalaxyBackground';

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

const PatientRegistration = () => {
    const { theme } = useTheme();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [formData, setFormData] = useState({
        name: "",
        username: "",
        password: "",
        phone: "",
        age: "",
        gender: "Male"
    });

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setMessage("");

        try {
            console.log("Submitting registration to:", `${API_URL}/auth/register`);
            const res = await axios.post(`${API_URL}/auth/register`, formData);
            if (res.data.success) {
                setMessage("✅ Registration successful! Logging you in...");
                
                // Set login data
                localStorage.setItem("userId", res.data.user.id);
                localStorage.setItem("username", res.data.user.username);
                localStorage.setItem("userRole", "patient");
                localStorage.setItem("isLoggedIn", "true");

                setTimeout(() => navigate("/patient-portal"), 2000);
            }
        } catch (err) {
            setMessage(`❌ Error: ${err.response?.data?.message || err.message}`);
        } finally {
            setLoading(false);
        }
    };

    const inputStyle = {
        width: '100%', padding: '12px', borderRadius: theme.borderRadius.md, 
        border: `1px solid ${theme.colors.border}`,
        background: theme.colors.inputBg, color: theme.colors.textPrimary,
        marginBottom: '15px', fontSize: '1rem'
    };

    return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: theme.colors.pageBg, padding: '20px' }}>
            {theme.special?.isGalaxy && <GalaxyBackground />}
            
            <div style={{ 
                background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
                borderRadius: theme.borderRadius.xxl, 
                padding: '40px', 
                maxWidth: '500px', 
                width: '100%',
                boxShadow: theme.shadows.card,
                border: `1px solid ${theme.colors.border}`,
                backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none',
                position: 'relative', zIndex: 1
            }}>
                <button 
                    onClick={() => navigate("/choose-role")}
                    style={{ background: 'transparent', border: 'none', color: theme.colors.textSecondary, cursor: 'pointer', marginBottom: '20px' }}
                >
                    ← Back to Roles
                </button>
                <h2 style={{ color: theme.colors.textPrimary, marginBottom: '25px', textAlign: 'center', fontSize: '2rem' }}>📝 Patient Registration</h2>
                
                {message && <div style={{ 
                    padding: '12px', borderRadius: '8px', marginBottom: '20px', textAlign: 'center',
                    background: message.startsWith('✅') ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                    color: message.startsWith('✅') ? '#10b981' : '#ef4444'
                }}>{message}</div>}

                <form onSubmit={handleSubmit}>
                    <label style={{ color: theme.colors.textSecondary, fontSize: '0.9rem', display: 'block', marginBottom: '5px' }}>Full Legal Name</label>
                    <input name="name" placeholder="E.g. John Smith" required style={inputStyle} onChange={handleChange} />
                    
                    <div style={{ display: 'flex', gap: '15px' }}>
                        <div style={{ flex: 1 }}>
                            <label style={{ color: theme.colors.textSecondary, fontSize: '0.9rem', display: 'block', marginBottom: '5px' }}>Age</label>
                            <input name="age" type="number" placeholder="Age" required style={inputStyle} onChange={handleChange} />
                        </div>
                        <div style={{ flex: 1 }}>
                            <label style={{ color: theme.colors.textSecondary, fontSize: '0.9rem', display: 'block', marginBottom: '5px' }}>Gender</label>
                            <select name="gender" style={inputStyle} onChange={handleChange}>
                                <option value="Male">Male</option>
                                <option value="Female">Female</option>
                            </select>
                        </div>
                    </div>

                    <label style={{ color: theme.colors.textSecondary, fontSize: '0.9rem', display: 'block', marginBottom: '5px' }}>Phone Number</label>
                    <input name="phone" placeholder="+20 123..." required style={inputStyle} onChange={handleChange} />

                    <hr style={{ border: 'none', borderTop: `1px solid ${theme.colors.border}`, margin: '20px 0' }} />
                    <p style={{ color: theme.colors.textSecondary, fontSize: '0.85rem', marginBottom: '15px' }}>Create your login credentials:</p>

                    <label style={{ color: theme.colors.textSecondary, fontSize: '0.9rem', display: 'block', marginBottom: '5px' }}>Username</label>
                    <input name="username" placeholder="Pick a username" required style={inputStyle} onChange={handleChange} />

                    <label style={{ color: theme.colors.textSecondary, fontSize: '0.9rem', display: 'block', marginBottom: '5px' }}>Password</label>
                    <input name="password" type="password" placeholder="Choose a password" required style={inputStyle} onChange={handleChange} />

                    <button 
                        type="submit" 
                        disabled={loading}
                        style={{ 
                            width: '100%', padding: '15px', background: theme.colors.primary, 
                            color: 'white', border: 'none', borderRadius: theme.borderRadius.md, 
                            fontWeight: 'bold', cursor: 'pointer', marginTop: '10px', fontSize: '1.1rem'
                        }}
                    >
                        {loading ? "Registering..." : "Create Account & Medical Profile"}
                    </button>
                </form>
            </div>
        </div>
    );
};

export default PatientRegistration;
