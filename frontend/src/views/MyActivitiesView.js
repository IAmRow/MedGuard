import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import { API_URL } from '../utils/unifiedApi';
import axios from 'axios';
import { 
  History, 
  Search, 
  Filter, 
  Calendar, 
  Clock, 
  Tag, 
  ChevronRight,
  Database,
  Globe,
  CheckCircle2,
  Clock as ClockIcon,
  AlertCircle
} from 'lucide-react';

const MyActivitiesView = () => {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const userId = localStorage.getItem("userId");
        const userRole = localStorage.getItem("userRole");
        
        // Fetch real reservations
        let resActivities = [];
        try {
            const res = await axios.get(`${API_URL}/reservations/${userRole === 'doctor' ? 'doctor/'+userId : ''}`);
            resActivities = res.data.map(r => ({
                id: r._id,
                type: 'RESERVATION',
                title: `New Reservation: ${r.patientName}`,
                description: `Scheduled for ${r.time} on ${new Date(r.date).toLocaleDateString()}`,
                timestamp: r.createdAt || new Date().toISOString(),
                status: r.status === 'confirmed' ? 'synced' : 'pending',
                entityId: null,
                icon: <Calendar size={16} color={theme.colors.primary} />
            }));
        } catch (e) { console.error("Res fetch fail", e); }

        const dummyActivities = [
          {
            id: '1',
            type: 'PATIENT_CREATE',
            title: 'Example: New Patient Created',
            description: 'Patient "John Doe" was added to the system.',
            timestamp: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
            status: 'synced',
            entityId: 'p1',
            icon: <CheckCircle2 size={16} color={theme.colors.success} />
          }
        ];

        setActivities([...resActivities, ...dummyActivities].sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp)));
      } catch (err) {
        console.error("Activity load error", err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [theme]);

  const filteredActivities = activities.filter(activity => {
    const matchesSearch = activity.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          activity.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFilter = filter === 'all' || activity.status === filter;
    return matchesSearch && matchesFilter;
  });

  return (
    <div style={{ padding: '20px', color: theme.colors.textPrimary }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '2rem', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <History size={32} color={theme.colors.primary} />
            My Activities
          </h1>
          <p style={{ color: theme.colors.textSecondary, marginTop: '8px' }}>
            Track your recent actions and synchronization status
          </p>
        </div>
      </div>

      <div style={{ 
        display: 'flex', 
        gap: '20px', 
        marginBottom: '24px',
        flexWrap: 'wrap'
      }}>
        {/* Search Bar */}
        <div style={{ 
          position: 'relative', 
          flex: '1', 
          minWidth: '300px' 
        }}>
          <Search style={{ 
            position: 'absolute', 
            left: '12px', 
            top: '50%', 
            transform: 'translateY(-50%)',
            color: theme.colors.textSecondary
          }} size={18} />
          <input
            type="text"
            placeholder="Search activities..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '12px 12px 12px 40px',
              borderRadius: theme.borderRadius.lg,
              border: `1px solid ${theme.colors.border}`,
              backgroundColor: theme.colors.cardBg,
              color: theme.colors.textPrimary,
              outline: 'none',
              fontSize: '1rem',
              transition: 'all 0.2s'
            }}
          />
        </div>

        {/* Filter Tabs */}
        <div style={{ 
          display: 'flex', 
          background: theme.colors.cardBg, 
          padding: '4px', 
          borderRadius: theme.borderRadius.lg,
          border: `1px solid ${theme.colors.border}`
        }}>
          {['all', 'synced', 'pending'].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              style={{
                padding: '8px 16px',
                borderRadius: theme.borderRadius.md,
                border: 'none',
                background: filter === f ? theme.colors.primary : 'transparent',
                color: filter === f ? theme.colors.textInverse : theme.colors.textSecondary,
                cursor: 'pointer',
                fontWeight: '500',
                transition: 'all 0.2s',
                textTransform: 'capitalize'
              }}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div style={{ 
        background: theme.colors.cardBg,
        borderRadius: theme.borderRadius.xl,
        border: `1px solid ${theme.colors.border}`,
        overflow: 'hidden',
        boxShadow: theme.shadows.card
      }}>
        {loading ? (
          <div style={{ padding: '60px', textAlign: 'center' }}>
            <div className="spinner" style={{ 
              width: '40px', 
              height: '40px', 
              border: `4px solid ${theme.colors.border}`,
              borderTop: `4px solid ${theme.colors.primary}`,
              borderRadius: '50%',
              margin: '0 auto 16px',
              animation: 'spin 1s linear infinite'
            }} />
            <p>Loading activities...</p>
          </div>
        ) : filteredActivities.length === 0 ? (
          <div style={{ padding: '60px', textAlign: 'center', color: theme.colors.textSecondary }}>
            <AlertCircle size={48} style={{ marginBottom: '16px', opacity: 0.5 }} />
            <p>No activities found matching your criteria.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {filteredActivities.map((activity, index) => (
              <div 
                key={activity.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '16px 24px',
                  borderBottom: index === filteredActivities.length - 1 ? 'none' : `1px solid ${theme.colors.border}`,
                  transition: 'background 0.2s',
                  cursor: activity.entityId ? 'pointer' : 'default',
                  ':hover': {
                    backgroundColor: 'rgba(0,0,0,0.02)'
                  }
                }}
                className="activity-item"
                onClick={() => activity.entityId && navigate(`/patient/${activity.entityId}`)}
              >
                <div style={{ 
                  width: '40px', 
                  height: '40px', 
                  borderRadius: '12px', 
                  backgroundColor: `${theme.colors.primary}15`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: '16px'
                }}>
                  {activity.icon}
                </div>
                
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '600' }}>{activity.title}</h4>
                    <span style={{ 
                      fontSize: '0.7rem', 
                      padding: '2px 8px', 
                      borderRadius: '10px',
                      backgroundColor: activity.status === 'synced' ? `${theme.colors.success}15` : `${theme.colors.warning}15`,
                      color: activity.status === 'synced' ? theme.colors.success : theme.colors.warning,
                      fontWeight: '700',
                      textTransform: 'uppercase',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}>
                      {activity.status === 'synced' ? <Globe size={10} /> : <Database size={10} />}
                      {activity.status}
                    </span>
                  </div>
                  <p style={{ margin: '4px 0 0', color: theme.colors.textSecondary, fontSize: '0.9rem' }}>
                    {activity.description}
                  </p>
                </div>

                <div style={{ textAlign: 'right', marginLeft: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: theme.colors.textSecondary, fontSize: '0.85rem' }}>
                    <Clock size={14} />
                    {new Date(activity.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: theme.colors.textSecondary, marginTop: '2px' }}>
                    {new Date(activity.timestamp).toLocaleDateString()}
                  </div>
                </div>
                
                {activity.entityId && (
                  <ChevronRight size={20} style={{ marginLeft: '16px', color: theme.colors.border }} />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        .activity-item:hover {
          background-color: ${theme.colors.background}80;
        }
      `}</style>
    </div>
  );
};

export default MyActivitiesView;
