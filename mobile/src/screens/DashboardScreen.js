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
  SafeAreaView
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import api from '../services/apiService';
import { useAuth } from '../context/AuthContext';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';
import { 
  Users, 
  Plus, 
  Search, 
  ChevronRight, 
  Calendar,
  PlusCircle,
  Activity as ActivityIcon
} from 'lucide-react-native';

const DashboardScreen = () => {
  const navigation = useNavigation();
  const { user } = useAuth();
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({ total: 0, today: 0 });

  const isSecretary = user?.role === 'secretary';
  const isAdmin = user?.role === 'admin';

  const [reservations, setReservations] = useState([]);

  const fetchPatients = useCallback(async () => {
    try {
      const pData = await api.getPatients();
      setPatients(pData);
      
      const today = new Date().toISOString().split('T')[0];
      const todayCount = pData.filter(p => p.createdAt && p.createdAt.startsWith(today)).length;
      
      let resCount = 0;
      if (user?.role === 'secretary' || user?.role === 'admin') {
        const rData = await api.getReservations();
        setReservations(rData.filter(r => r.date && r.date.startsWith(today)));
        resCount = rData.filter(r => r.date && r.date.startsWith(today)).length;
      }

      setStats({
        total: pData.length,
        today: isSecretary ? resCount : todayCount
      });
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      fetchPatients();
    });
    return unsubscribe;
  }, [navigation, fetchPatients]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchPatients();
  };

  const renderReservationItem = ({ item }) => (
    <View style={styles.resCard}>
      <View style={styles.resInfo}>
        <Text style={styles.resName}>{item.patientName}</Text>
        <Text style={styles.resTime}>{item.time || 'TBD'} • {item.status}</Text>
      </View>
      <View style={styles.resStatus}>
        <View style={[styles.statusBadge, { backgroundColor: item.status === 'confirmed' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)' }]}>
           <Text style={[styles.statusText, { color: item.status === 'confirmed' ? COLORS.success : COLORS.warning }]}>
             {item.status?.toUpperCase()}
           </Text>
        </View>
      </View>
    </View>
  );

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
          <Text style={styles.patientSub}>{item.age} • {item.gender}</Text>
        </View>
      </View>
      <View style={styles.cardAction}>
        <TouchableOpacity 
          onPress={(e) => {
            e.stopPropagation();
            navigation.navigate('EditPatient', { id: item._id });
          }}
          style={styles.editAction}
        >
           <PlusCircle color={COLORS.primary} size={20} />
        </TouchableOpacity>
        <ChevronRight color={COLORS.secondary} size={20} />
      </View>
    </TouchableOpacity>
  );

  const Header = () => (
    <View style={styles.header}>
      <LinearGradient colors={COLORS.primaryGradient} style={styles.headerGradient}>
        <View style={styles.headerTop}>
          <View>
            <Text style={styles.welcomeText}>
              {isSecretary ? 'Secretary Dashboard' : isAdmin ? 'Admin Portal' : 'Doctor Dashboard'}
            </Text>
            <Text style={styles.userName}>{user?.name || 'User'}</Text>
          </View>
          <TouchableOpacity 
            style={styles.searchButton}
            onPress={() => navigation.navigate('Search')}
          >
            <Search color={COLORS.white} size={24} />
          </TouchableOpacity>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <View style={styles.statIconWrapper}>
              <Users color={COLORS.primary} size={20} />
            </View>
            <View>
              <Text style={styles.statValue}>{stats.total}</Text>
              <Text style={styles.statLabel}>Total Patients</Text>
            </View>
          </View>
          <View style={styles.statCard}>
            <View style={[styles.statIconWrapper, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}>
              <Calendar color={COLORS.success} size={20} />
            </View>
            <View>
              <Text style={styles.statValue}>{stats.today}</Text>
              <Text style={styles.statLabel}>{isSecretary ? "Today's Bookings" : "Today's Visits"}</Text>
            </View>
          </View>
        </View>
      </LinearGradient>
      
      {isSecretary && reservations.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Today's Reservations</Text>
          {reservations.map((res, index) => (
             <View key={index}>
               {renderReservationItem({ item: res })}
             </View>
          ))}
          <View style={styles.divider} />
          <Text style={styles.sectionTitle}>Patient Directory</Text>
        </View>
      )}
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
        data={patients}
        keyExtractor={(item) => item._id}
        renderItem={renderPatientItem}
        ListHeaderComponent={Header}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <ActivityIcon color={COLORS.secondary} size={48} />
            <Text style={styles.emptyText}>No patients found</Text>
          </View>
        }
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />
        }
      />
      
      <TouchableOpacity 
        style={styles.fab}
        onPress={() => navigation.navigate('AddPatient')}
      >
        <LinearGradient colors={COLORS.primaryGradient} style={styles.fabGradient}>
          <Plus color={COLORS.white} size={30} />
        </LinearGradient>
      </TouchableOpacity>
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
    marginBottom: SPACING.lg,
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
    fontSize: 16,
    color: 'rgba(255,255,255,0.7)',
  },
  userName: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.white,
  },
  searchButton: {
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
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
  listContent: {
    paddingBottom: 100,
  },
  patientCard: {
    backgroundColor: COLORS.white,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  editAction: {
    padding: 8,
    marginRight: 4,
  },
  cardAction: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  section: {
    padding: SPACING.lg,
    paddingBottom: 0,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.dark,
    marginBottom: SPACING.md,
  },
  resCard: {
    backgroundColor: COLORS.white,
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  resInfo: {
    flex: 1,
  },
  resName: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.dark,
  },
  resTime: {
    fontSize: 12,
    color: COLORS.secondary,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  divider: {
    height: 1,
    backgroundColor: '#e2e8f0',
    marginVertical: SPACING.lg,
  },
  patientInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.primary,
  },
  patientName: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.dark,
  },
  patientSub: {
    fontSize: 13,
    color: COLORS.secondary,
    marginTop: 2,
  },
  emptyContainer: {
    alignItems: 'center',
    marginTop: 50,
  },
  emptyText: {
    marginTop: SPACING.md,
    color: COLORS.secondary,
    fontSize: 16,
  },
  fab: {
    position: 'absolute',
    right: SPACING.lg,
    bottom: SPACING.lg,
    borderRadius: 30,
    elevation: 10,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 15,
  },
  fabGradient: {
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
  }
});

export default DashboardScreen;
