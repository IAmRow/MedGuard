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
  Calendar, 
  Plus, 
  Search, 
  Users, 
  Clock,
  ChevronRight,
  ClipboardList
} from 'lucide-react-native';

const SecretaryDashboard = () => {
  const navigation = useNavigation();
  const { user } = useAuth();
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({ bookings: 0, pending: 0 });

  const fetchData = useCallback(async () => {
    try {
      const data = await api.getReservations();
      const today = new Date().toISOString().split('T')[0];
      const todayReservations = data.filter(r => r.date && r.date.startsWith(today));
      
      setReservations(todayReservations);
      setStats({
        bookings: todayReservations.length,
        pending: todayReservations.filter(r => r.status === 'pending').length
      });
    } catch (error) {
      console.error('Failed to fetch secretary data:', error);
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

  const renderReservationItem = ({ item }) => (
    <View style={styles.resCard}>
      <View style={styles.resTimeBox}>
        <Clock size={16} color={COLORS.primary} />
        <Text style={styles.resTimeText}>{item.time || 'TBD'}</Text>
      </View>
      <View style={styles.resInfo}>
        <Text style={styles.resName}>{item.patientName}</Text>
        <Text style={styles.resStatus}>{item.status?.toUpperCase()}</Text>
      </View>
      <TouchableOpacity 
        style={[styles.statusButton, { backgroundColor: item.status === 'confirmed' ? COLORS.success : COLORS.warning }]}
        onPress={() => {/* TODO: Update Status */}}
      >
        <Text style={styles.statusButtonText}>
          {item.status === 'confirmed' ? 'Done' : 'Confirm'}
        </Text>
      </TouchableOpacity>
    </View>
  );

  const Header = () => (
    <View style={styles.header}>
      <LinearGradient colors={COLORS.primaryGradient} style={styles.headerGradient}>
        <View style={styles.headerTop}>
          <View>
            <Text style={styles.welcomeText}>Secretary Portal</Text>
            <Text style={styles.userName}>{user?.name || 'Secretary'}</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity 
              style={styles.actionIcon}
              onPress={() => navigation.navigate('Search')}
            >
              <Search color={COLORS.white} size={24} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <View style={styles.statIconWrapper}>
              <Calendar color={COLORS.primary} size={20} />
            </View>
            <View>
              <Text style={styles.statValue}>{stats.bookings}</Text>
              <Text style={styles.statLabel}>Today's Bookings</Text>
            </View>
          </View>
          <View style={styles.statCard}>
            <View style={[styles.statIconWrapper, { backgroundColor: 'rgba(245, 158, 11, 0.1)' }]}>
              <Clock color={COLORS.warning} size={20} />
            </View>
            <View>
              <Text style={styles.statValue}>{stats.pending}</Text>
              <Text style={styles.statLabel}>Pending</Text>
            </View>
          </View>
        </View>
      </LinearGradient>

      <View style={styles.quickActions}>
        <TouchableOpacity 
          style={styles.quickActionBtn}
          onPress={() => navigation.navigate('AddPatient')}
        >
          <Plus color={COLORS.primary} size={24} />
          <Text style={styles.quickActionText}>New Patient</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={styles.quickActionBtn}
          onPress={() => navigation.navigate('Search')}
        >
          <Users color={COLORS.primary} size={24} />
          <Text style={styles.quickActionText}>Patient Directory</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.sectionHeader}>
        <ClipboardList size={20} color={COLORS.dark} />
        <Text style={styles.sectionTitle}>Today's Schedule</Text>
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
        data={reservations}
        keyExtractor={(item, index) => item._id || index.toString()}
        renderItem={renderReservationItem}
        ListHeaderComponent={Header}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Calendar color={COLORS.secondary} size={48} />
            <Text style={styles.emptyText}>No reservations for today</Text>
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
  headerActions: {
    flexDirection: 'row',
  },
  actionIcon: {
    width: 45,
    height: 45,
    borderRadius: 22.5,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 10,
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
    elevation: 4,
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
  quickActions: {
    flexDirection: 'row',
    padding: SPACING.lg,
    justifyContent: 'space-between',
  },
  quickActionBtn: {
    flex: 0.48,
    backgroundColor: COLORS.white,
    borderRadius: BORDER_RADIUS.xl,
    padding: SPACING.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    elevation: 2,
  },
  quickActionText: {
    marginTop: 8,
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
  resCard: {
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
  resTimeBox: {
    alignItems: 'center',
    marginRight: SPACING.md,
    width: 60,
  },
  resTimeText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
    marginTop: 2,
  },
  resInfo: {
    flex: 1,
  },
  resName: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.dark,
  },
  resStatus: {
    fontSize: 11,
    color: COLORS.secondary,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  statusButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  statusButtonText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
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

export default SecretaryDashboard;
