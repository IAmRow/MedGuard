import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useTheme } from '../hooks/useTheme';

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";
const ADMIN_PASSWORD = "Aa2468"; // From auth.js

const AdminDashboard = () => {
  const { theme } = useTheme();
  
  // State for Create User
  const [createData, setCreateData] = useState({
    username: "",
    password: "",
    name: "",
    role: "doctor"
  });
  
  // State for User Lists
  const [users, setUsers] = useState([]);
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("list-users");
  const [searchQuery, setSearchQuery] = useState("");
  const [message, setMessage] = useState({ text: "", type: "" });
  
  // State for Editing
  const [editingUser, setEditingUser] = useState(null);
  const [editingPatient, setEditingPatient] = useState(null);

  useEffect(() => {
    if (activeTab === "list-users") fetchUsers();
    if (activeTab === "list-patients") fetchPatients();
  }, [activeTab]);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/auth/users`);
      setUsers(res.data);
    } catch (err) {
      showMsg("Failed to fetch users", "error");
    } finally {
      setLoading(false);
    }
  };

  const fetchPatients = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/patients`);
      // Backend returns { patients: [], total: ... }
      setPatients(res.data.patients || res.data);
    } catch (err) {
      showMsg("Failed to fetch patients", "error");
    } finally {
      setLoading(false);
    }
  };

  const showMsg = (text, type) => {
    setMessage({ text, type });
    setTimeout(() => setMessage({ text: "", type: "" }), 5000);
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await axios.post(`${API_URL}/auth/create-user`, { 
        ...createData, 
        adminPassword: ADMIN_PASSWORD 
      });
      if (res.data.success) {
        showMsg(`✅ User ${createData.username} created successfully!`, "success");
        setCreateData({ username: "", password: "", name: "", role: "doctor" });
        if (activeTab === "list-users") fetchUsers();
      }
    } catch (err) {
      showMsg(`❌ Error: ${err.response?.data?.message || err.message}`, "error");
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateUser = async (e) => {
    e.preventDefault();
    try {
      const res = await axios.put(`${API_URL}/auth/users/${editingUser._id}`, {
        ...editingUser,
        adminPassword: ADMIN_PASSWORD
      });
      if (res.data.success) {
        showMsg("User updated successfully", "success");
        setEditingUser(null);
        fetchUsers();
      }
    } catch (err) {
      showMsg("Update failed", "error");
    }
  };

  const handleDeleteUser = async (id) => {
    if (!window.confirm("Are you sure you want to delete this user?")) return;
    try {
      const res = await axios.delete(`${API_URL}/auth/users/${id}?adminPassword=${ADMIN_PASSWORD}`);
      if (res.data.success) {
        showMsg("User deleted", "success");
        fetchUsers();
      }
    } catch (err) {
      showMsg("Delete failed", "error");
    }
  };

  const handleUpdatePatient = async (e) => {
    e.preventDefault();
    try {
      const res = await axios.put(`${API_URL}/patients/${editingPatient._id}`, editingPatient);
      if (res.data) {
        showMsg("Patient updated successfully", "success");
        setEditingPatient(null);
        fetchPatients();
      }
    } catch (err) {
      showMsg("Update failed", "error");
    }
  };

  const handleDeletePatient = async (id) => {
    if (!window.confirm("Are you sure you want to delete this patient record?")) return;
    try {
      await axios.delete(`${API_URL}/patients/${id}`);
      showMsg("Patient deleted", "success");
      fetchPatients();
    } catch (err) {
      showMsg("Delete failed", "error");
    }
  };

  const filteredUsers = users.filter(u => 
    u.name?.toLowerCase().includes(searchQuery.toLowerCase()) || 
    u.username?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.role?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredPatients = patients.filter(p => 
    p.name?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Styles
  const cardStyle = {
    background: theme.special?.isGalaxy ? 'rgba(255,255,255,0.05)' : theme.colors.cardBg, 
    borderRadius: theme.borderRadius.xl, 
    padding: '30px', 
    boxShadow: theme.shadows.card,
    border: `1px solid ${theme.colors.border}`,
    backdropFilter: theme.special?.isGalaxy ? 'blur(10px)' : 'none'
  };

  const inputStyle = {
    width: '100%', padding: '12px', borderRadius: theme.borderRadius.md, 
    border: `1px solid ${theme.colors.border}`,
    background: theme.colors.inputBg, color: theme.colors.textPrimary,
    marginBottom: '15px'
  };

  const btnStyle = (color) => ({
    padding: '10px 20px', background: color || theme.colors.primary, color: 'white', 
    border: 'none', borderRadius: theme.borderRadius.md, fontWeight: 'bold', cursor: 'pointer'
  });

  const tabStyle = (active) => ({
    padding: '12px 24px',
    cursor: 'pointer',
    borderBottom: active ? `3px solid ${theme.colors.primary}` : '3px solid transparent',
    color: active ? theme.colors.primary : theme.colors.textSecondary,
    fontWeight: active ? 'bold' : 'normal',
    transition: 'all 0.3s'
  });

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '20px' }}>
      <header style={{ textAlign: 'center', marginBottom: '40px' }}>
        <h1 style={{ color: theme.colors.textPrimary, fontSize: '2.5rem', marginBottom: '10px' }}>🛡️ Admin Control Panel</h1>
        <p style={{ color: theme.colors.textSecondary }}>Manage system users, doctors, and patient records</p>
      </header>

      {message.text && (
        <div style={{ 
          padding: '15px', borderRadius: theme.borderRadius.md, marginBottom: '20px', textAlign: 'center',
          background: message.type === 'success' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
          color: message.type === 'success' ? '#10b981' : '#ef4444',
          border: `1px solid ${message.type === 'success' ? '#10b981' : '#ef4444'}`
        }}>
          {message.text}
        </div>
      )}

      <div style={{ display: 'flex', gap: '20px', marginBottom: '30px', borderBottom: `1px solid ${theme.colors.border}` }}>
        <div style={tabStyle(activeTab === 'list-users')} onClick={() => setActiveTab('list-users')}>👥 Staff & Users</div>
        <div style={tabStyle(activeTab === 'list-patients')} onClick={() => setActiveTab('list-patients')}>🩺 Patient Records</div>
        <div style={tabStyle(activeTab === 'create')} onClick={() => setActiveTab('create')}>➕ Add New User</div>
      </div>

      {activeTab !== 'create' && (
        <div style={{ marginBottom: '20px' }}>
           <input 
            placeholder={`Search ${activeTab === 'list-users' ? 'users' : 'patients'}...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ ...inputStyle, maxWidth: '400px' }}
           />
        </div>
      )}

      {/* --- LIST USERS TAB --- */}
      {activeTab === 'list-users' && (
        <div style={cardStyle}>
          <h3 style={{ color: theme.colors.textPrimary, marginBottom: '20px' }}>System Users (Doctors / Secretaries / Admin)</h3>
          {loading ? <p style={{ color: theme.colors.textSecondary }}>Loading users...</p> : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', color: theme.colors.textPrimary }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${theme.colors.border}`, textAlign: 'left' }}>
                    <th style={{ padding: '12px' }}>Name</th>
                    <th style={{ padding: '12px' }}>Username</th>
                    <th style={{ padding: '12px' }}>Role</th>
                    <th style={{ padding: '12px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map(u => (
                    <tr key={u._id} style={{ borderBottom: `1px solid ${theme.colors.border}` }}>
                      <td style={{ padding: '12px' }}>{u.name || '---'}</td>
                      <td style={{ padding: '12px' }}>{u.username}</td>
                      <td style={{ padding: '12px' }}>
                        <span style={{ 
                          padding: '4px 8px', borderRadius: '4px', fontSize: '0.8rem',
                          background: u.role === 'admin' ? theme.colors.danger : u.role === 'doctor' ? theme.colors.primary : theme.colors.secondary,
                          color: 'white'
                        }}>{u.role}</span>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <div style={{ display: 'flex', gap: '10px' }}>
                          <button onClick={() => setEditingUser(u)} style={{ ...btnStyle(theme.colors.success), padding: '5px 10px', fontSize: '0.9rem' }}>Edit</button>
                          <button onClick={() => handleDeleteUser(u._id)} style={{ ...btnStyle(theme.colors.danger), padding: '5px 10px', fontSize: '0.9rem' }}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* --- LIST PATIENTS TAB --- */}
      {activeTab === 'list-patients' && (
        <div style={cardStyle}>
          <h3 style={{ color: theme.colors.textPrimary, marginBottom: '20px' }}>Medical Patient Records</h3>
          {loading ? <p style={{ color: theme.colors.textSecondary }}>Loading patients...</p> : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', color: theme.colors.textPrimary }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${theme.colors.border}`, textAlign: 'left' }}>
                    <th style={{ padding: '12px' }}>Name</th>
                    <th style={{ padding: '12px' }}>Age</th>
                    <th style={{ padding: '12px' }}>Gender</th>
                    <th style={{ padding: '12px' }}>Last Updated</th>
                    <th style={{ padding: '12px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPatients.map(p => (
                    <tr key={p._id} style={{ borderBottom: `1px solid ${theme.colors.border}` }}>
                      <td style={{ padding: '12px' }}>{p.name}</td>
                      <td style={{ padding: '12px' }}>{p.age}</td>
                      <td style={{ padding: '12px' }}>{p.gender}</td>
                      <td style={{ padding: '12px' }}>{new Date(p.updatedAt).toLocaleDateString()}</td>
                      <td style={{ padding: '12px' }}>
                        <div style={{ display: 'flex', gap: '10px' }}>
                          <button onClick={() => setEditingPatient(p)} style={{ ...btnStyle(theme.colors.success), padding: '5px 10px', fontSize: '0.9rem' }}>Edit Details</button>
                          <button onClick={() => handleDeletePatient(p._id)} style={{ ...btnStyle(theme.colors.danger), padding: '5px 10px', fontSize: '0.9rem' }}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* --- CREATE USER TAB --- */}
      {activeTab === 'create' && (
        <div style={{ ...cardStyle, maxWidth: '600px', margin: '0 auto' }}>
          <h3 style={{ color: theme.colors.textPrimary, marginBottom: '25px', textAlign: 'center' }}>Add New Personnel</h3>
          <form onSubmit={handleCreateUser}>
            <div>
              <label style={{ color: theme.colors.textSecondary, display: 'block', marginBottom: '5px' }}>Display Name</label>
              <input 
                value={createData.name} 
                onChange={(e) => setCreateData({...createData, name: e.target.value})}
                placeholder="e.g. Dr. Ahmed" required style={inputStyle}
              />
            </div>
            <div>
              <label style={{ color: theme.colors.textSecondary, display: 'block', marginBottom: '5px' }}>Username (for login)</label>
              <input 
                value={createData.username} 
                onChange={(e) => setCreateData({...createData, username: e.target.value})}
                placeholder="username" required style={inputStyle}
              />
            </div>
            <div>
              <label style={{ color: theme.colors.textSecondary, display: 'block', marginBottom: '5px' }}>Password</label>
              <input 
                type="password"
                value={createData.password} 
                onChange={(e) => setCreateData({...createData, password: e.target.value})}
                placeholder="password" required style={inputStyle}
              />
            </div>
            <div>
              <label style={{ color: theme.colors.textSecondary, display: 'block', marginBottom: '5px' }}>System Role</label>
              <select 
                value={createData.role} 
                onChange={(e) => setCreateData({...createData, role: e.target.value})}
                style={inputStyle}
              >
                <option value="doctor">Doctor</option>
                <option value="secretary">Secretary</option>
                <option value="patient">Patient (Portal Access Only)</option>
                <option value="admin">System Administrator</option>
              </select>
            </div>
            <button type="submit" disabled={loading} style={{ ...btnStyle(), width: '100%', padding: '15px', marginTop: '10px' }}>
              {loading ? "Processing..." : "Register User"}
            </button>
          </form>
        </div>
      )}

      {/* --- EDIT MODALS (Simple overlays) --- */}
      {editingUser && (
        <div style={{ 
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
          background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 
        }}>
          <div style={{ ...cardStyle, width: '90%', maxWidth: '500px' }}>
            <h3 style={{ color: theme.colors.textPrimary, marginBottom: '20px' }}>Edit User: {editingUser.username}</h3>
            <form onSubmit={handleUpdateUser}>
              <input 
                value={editingUser.name} 
                onChange={(e) => setEditingUser({...editingUser, name: e.target.value})}
                placeholder="Name" required style={inputStyle} 
              />
              <input 
                value={editingUser.username} 
                onChange={(e) => setEditingUser({...editingUser, username: e.target.value})}
                placeholder="Username" required style={inputStyle} 
              />
              <select 
                value={editingUser.role} 
                onChange={(e) => setEditingUser({...editingUser, role: e.target.value})}
                style={inputStyle}
              >
                <option value="doctor">Doctor</option>
                <option value="secretary">Secretary</option>
                <option value="patient">Patient</option>
              </select>
              <p style={{ fontSize: '0.8rem', color: theme.colors.textMuted, marginBottom: '15px' }}>Leave password empty to keep current password.</p>
              <input 
                type="password"
                placeholder="New password (optional)"
                onChange={(e) => setEditingUser({...editingUser, password: e.target.value})}
                style={inputStyle} 
              />
              <div style={{ display: 'flex', gap: '10px' }}>
                <button type="submit" style={{ ...btnStyle(), flex: 1 }}>Save Changes</button>
                <button type="button" onClick={() => setEditingUser(null)} style={{ ...btnStyle(theme.colors.danger), flex: 1 }}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingPatient && (
        <div style={{ 
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
          background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 
        }}>
          <div style={{ ...cardStyle, width: '90%', maxWidth: '500px' }}>
            <h3 style={{ color: theme.colors.textPrimary, marginBottom: '20px' }}>Edit Patient: {editingPatient.name}</h3>
            <form onSubmit={handleUpdatePatient}>
              <input 
                value={editingPatient.name} 
                onChange={(e) => setEditingPatient({...editingPatient, name: e.target.value})}
                placeholder="Name" required style={inputStyle} 
              />
              <div style={{ display: 'flex', gap: '10px' }}>
                <input 
                    value={editingPatient.age} 
                    onChange={(e) => setEditingPatient({...editingPatient, age: e.target.value})}
                    placeholder="Age (e.g. 25 years)" required style={inputStyle} 
                />
                <select 
                    value={editingPatient.gender} 
                    onChange={(e) => setEditingPatient({...editingPatient, gender: e.target.value})}
                    style={inputStyle}
                >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                </select>
              </div>
              <textarea 
                value={editingPatient.doctorNotes} 
                onChange={(e) => setEditingPatient({...editingPatient, doctorNotes: e.target.value})}
                placeholder="Doctor Notes" style={{ ...inputStyle, minHeight: '100px' }} 
              />
              <div style={{ display: 'flex', gap: '10px' }}>
                <button type="submit" style={{ ...btnStyle(), flex: 1 }}>Update Medical Record</button>
                <button type="button" onClick={() => setEditingPatient(null)} style={{ ...btnStyle(theme.colors.danger), flex: 1 }}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
