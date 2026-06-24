import React, { useState, useEffect, useCallback } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  FlatList, 
  TouchableOpacity, 
  ActivityIndicator, 
  RefreshControl,
  StatusBar,
  SafeAreaView,
  Alert
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import api from '../services/apiService';
import { useAuth } from '../context/AuthContext';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';
import { 
  ShieldCheck, 
  Users, 
  UserPlus, 
  Settings, 
  ChevronRight,
  Database,
  Search,
  Activity as ActivityIcon
} from 'lucide-react-native';

const AdminDashboard = () => {
  const navigation = useNavigation();
  const { user } = useAuth();
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({ users: 0, patients: 0 });

  const fetchData = useCallback(async () => {
    try {
      const pData = await api.getPatients();
      setPatients(pData);
      
      // In a real app, we would fetch users list too
      setStats({
        users: '12', // Placeholder
        patients: pData.length
      });
    } catch (error) {
      console.error('Failed to fetch admin data:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      fetchData();
    });
    return unsubscribe;
  }, [navigation, fetchData]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const renderPatientItem = ({ item }) => (
    <TouchableOpacity 
      style={styles.patientCard}
      onPress={() => navigation.navigate('PatientDetail', { id: item._id })}
    >
      <View style={styles.patientInfo}>
        <View style={styles.avatarContainer}>
          <Text style={styles.avatarText}>{item.name?.charAt(0).toUpperCase()}</Text>
        </View>
        <View>
          <Text style={styles.patientName}>{item.name}</Text>
          <Text style={styles.patientSub}>{item.gender} • {item.age}</Text>
        </View>
      </View>
      <View style={styles.cardAction}>
        <TouchableOpacity 
          onPress={(e) => {
            e.stopPropagation();
            navigation.navigate('EditPatient', { id: item._id });
          }}
          style={styles.actionBtn}
        >
           <Settings color={COLORS.primary} size={18} />
        </TouchableOpacity>
        <ChevronRight color={COLORS.secondary} size={20} />
      </View>
    </TouchableOpacity>
  );

  const Header = () => (
    <View style={styles.header}>
      <LinearGradient colors={COLORS.galaxyGradient} style={styles.headerGradient}>
        <View style={styles.headerTop}>
          <View>
            <Text style={styles.welcomeText}>Admin Control Panel</Text>
            <Text style={styles.userName}>{user?.name || 'Administrator'}</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity style={styles.actionIcon}>
              <Settings color={COLORS.white} size={24} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <View style={styles.statIconWrapper}>
              <Users color={COLORS.primary} size={20} />
            </View>
            <View>
              <Text style={styles.statValue}>{stats.users}</Text>
              <Text style={styles.statLabel}>Staff Members</Text>
            </View>
          </View>
          <View style={styles.statCard}>
            <View style={[styles.statIconWrapper, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}>
              <Database color={COLORS.success} size={20} />
            </View>
            <View>
              <Text style={styles.statValue}>{stats.patients}</Text>
              <Text style={styles.statLabel}>Total Records</Text>
            </View>
          </View>
        </View>
      </LinearGradient>

      <View style={styles.adminGrid}>
        <TouchableOpacity 
          style={styles.gridItem}
          onPress={() => navigation.navigate('AddUser')}
        >
          <LinearGradient colors={['#3b82f6', '#2563eb']} style={styles.gridIcon}>
            <UserPlus color={COLORS.white} size={24} />
          </LinearGradient>
          <Text style={styles.gridLabel}>Add Staff</Text>
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={styles.gridItem}
          onPress={() => navigation.navigate('Search')}
        >
          <LinearGradient colors={['#10b981', '#059669']} style={styles.gridIcon}>
            <Search color={COLORS.white} size={24} />
          </LinearGradient>
          <Text style={styles.gridLabel}>Patient Logs</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.gridItem}>
          <LinearGradient colors={['#f59e0b', '#d97706']} style={styles.gridIcon}>
            <ShieldCheck color={COLORS.white} size={24} />
          </LinearGradient>
          <Text style={styles.gridLabel}>Security</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.gridItem}>
          <LinearGradient colors={['#64748b', '#475569']} style={styles.gridIcon}>
            <Database color={COLORS.white} size={24} />
          </LinearGradient>
          <Text style={styles.gridLabel}>System Info</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.sectionHeader}>
        <ActivityIcon size={20} color={COLORS.dark} />
        <Text style={styles.sectionTitle}>Recent Medical Records</Text>
      </View>
    </View>
  );

  if (loading && !refreshing) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <FlatList
        data={patients.slice(0, 20)}
        keyExtractor={(item) => item._id}
        renderItem={renderPatientItem}
        ListHeaderComponent={Header}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Database color={COLORS.secondary} size={48} />
            <Text style={styles.emptyText}>No patient records found</Text>
          </View>
        }
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.light,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    marginBottom: SPACING.md,
  },
  headerGradient: {
    paddingTop: SPACING.xl,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xl,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  welcomeText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.7)',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  userName: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.white,
  },
  actionIcon: {
    width: 45,
    height: 45,
    borderRadius: 22.5,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statCard: {
    flex: 0.48,
    backgroundColor: COLORS.white,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 8,
  },
  statIconWrapper: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.sm,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.dark,
  },
  statLabel: {
    fontSize: 10,
    color: COLORS.secondary,
    textTransform: 'uppercase',
  },
  adminGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: SPACING.lg,
    justifyContent: 'space-between',
  },
  gridItem: {
    width: '48%',
    backgroundColor: COLORS.white,
    borderRadius: BORDER_RADIUS.xl,
    padding: SPACING.md,
    alignItems: 'center',
    marginBottom: SPACING.md,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  gridIcon: {
    width: 50,
    height: 50,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  gridLabel: {
    fontWeight: '700',
    color: COLORS.dark,
    fontSize: 13,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.dark,
    marginLeft: 8,
  },
  listContent: {
    paddingBottom: 50,
  },
  patientCard: {
    backgroundColor: COLORS.white,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  patientInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    width: 45,
    height: 45,
    borderRadius: 22.5,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.primary,
  },
  patientName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.dark,
  },
  patientSub: {
    fontSize: 12,
    color: COLORS.secondary,
    marginTop: 2,
  },
  cardAction: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionBtn: {
    padding: 8,
    marginRight: 4,
  },
  emptyContainer: {
    alignItems: 'center',
    marginTop: 50,
  },
  emptyText: {
    marginTop: SPACING.md,
    color: COLORS.secondary,
    fontSize: 16,
  }
});

export default AdminDashboard;
