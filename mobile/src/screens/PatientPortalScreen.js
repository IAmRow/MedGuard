import React, { useState, useEffect, useCallback } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  TouchableOpacity, 
  ActivityIndicator, 
  RefreshControl,
  StatusBar,
  SafeAreaView,
  Image,
  Alert
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import api from '../services/apiService';
import { useAuth } from '../context/AuthContext';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';
import { 
  User, 
  Calendar, 
  FileText, 
  Activity, 
  Clipboard, 
  Image as ImageIcon,
  ChevronRight,
  Clock,
  Plus
} from 'lucide-react-native';

const PatientPortalScreen = () => {
  const navigation = useNavigation();
  const { user } = useAuth();
  const [patientData, setPatientData] = useState(null);
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      // 1. Find patient record linked to this user
      const searchRes = await api.searchPatients(user.name); // Simple match by name for demo
      const record = searchRes.find(p => p.name === user.name) || searchRes[0];
      
      if (record) {
        const fullData = await api.getPatient(record._id);
        setPatientData(fullData);
        
        // 2. Fetch reservations
        const resData = await api.getReservations();
        setReservations(resData.filter(r => r.patientName === fullData.name));
      }
    } catch (error) {
      console.error('Failed to fetch patient portal data:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const handleRequestAppointment = () => {
    Alert.alert(
      'Request Appointment',
      'Would you like to request a new consultation for today?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Request', 
          onPress: () => Alert.alert('Success', 'Request sent! We will contact you soon.') 
        }
      ]
    );
  };

  if (loading && !refreshing) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  const upcomingReservations = reservations.filter(r => r.status !== 'completed' && r.status !== 'cancelled');

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />
        }
      >
        <View style={styles.header}>
          <LinearGradient colors={COLORS.primaryGradient} style={styles.headerGradient}>
            <View style={styles.headerTop}>
              <View style={styles.avatarLarge}>
                <Text style={styles.avatarTextLarge}>{user?.name?.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.headerInfo}>
                <Text style={styles.welcomeText}>Patient Portal</Text>
                <Text style={styles.userName}>{user?.name || 'Patient'}</Text>
              </View>
            </View>
          </LinearGradient>
        </View>

        {!patientData ? (
          <View style={styles.emptyCard}>
            <Clock size={60} color={COLORS.secondary} />
            <Text style={styles.emptyTitle}>Records Pending</Text>
            <Text style={styles.emptySub}>Your medical history will appear here once the doctor confirms your record.</Text>
          </View>
        ) : (
          <View style={styles.content}>
            {/* Appointments Card */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Calendar size={20} color={COLORS.primary} />
                <Text style={styles.cardTitle}>Upcoming Visits</Text>
              </View>
              {upcomingReservations.length === 0 ? (
                <Text style={styles.noDataText}>No scheduled visits</Text>
              ) : (
                upcomingReservations.map((res, idx) => (
                  <View key={idx} style={styles.resItem}>
                    <View style={styles.resDate}>
                      <Text style={styles.resDay}>{new Date(res.date).getDate()}</Text>
                      <Text style={styles.resMonth}>{new Date(res.date).toLocaleString('default', { month: 'short' })}</Text>
                    </View>
                    <View style={styles.resInfo}>
                      <Text style={styles.resTime}>{res.time || 'TBD'}</Text>
                      <Text style={styles.resStatus}>{res.status?.toUpperCase()}</Text>
                    </View>
                  </View>
                ))
              )}
              <TouchableOpacity style={styles.bookBtn} onPress={handleRequestAppointment}>
                <Plus size={18} color={COLORS.white} />
                <Text style={styles.bookBtnText}>Book New Visit</Text>
              </TouchableOpacity>
            </View>

            {/* AI Results & Imaging */}
            {patientData.lastScan && (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <ImageIcon size={20} color={COLORS.primary} />
                  <Text style={styles.cardTitle}>Medical Imaging</Text>
                </View>
                <View style={styles.imageBox}>
                  <Image 
                    source={{ uri: `${api.defaults.baseURL}/uploads/${patientData.lastScan}` }} 
                    style={styles.scanPreview}
                    resizeMode="cover"
                  />
                  <LinearGradient colors={['transparent', 'rgba(0,0,0,0.7)']} style={styles.imageOverlay}>
                    <Text style={styles.imageLabel}>Latest CT Scan</Text>
                  </LinearGradient>
                </View>
                <TouchableOpacity 
                  style={styles.viewDetailBtn}
                  onPress={() => navigation.navigate('PatientDetail', { id: patientData._id })}
                >
                  <Text style={styles.viewDetailText}>View Full Results</Text>
                  <ChevronRight size={16} color={COLORS.primary} />
                </TouchableOpacity>
              </View>
            )}

            {/* Visit History */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Clipboard size={20} color={COLORS.primary} />
                <Text style={styles.cardTitle}>Medical History</Text>
              </View>
              {patientData.visitHistory?.length > 0 ? (
                patientData.visitHistory.slice().reverse().slice(0, 3).map((visit, idx) => (
                  <TouchableOpacity key={idx} style={styles.historyItem}>
                    <View>
                      <Text style={styles.historyDate}>{new Date(visit.date).toLocaleDateString()}</Text>
                      <Text style={styles.historyDx}>{visit.dx || 'Checkup'}</Text>
                    </View>
                    <ChevronRight size={18} color={COLORS.secondary} />
                  </TouchableOpacity>
                ))
              ) : (
                <Text style={styles.noDataText}>No history found</Text>
              )}
            </View>
          </View>
        )}
      </ScrollView>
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
  scrollContent: {
    paddingBottom: 50,
  },
  header: {
    marginBottom: SPACING.md,
  },
  headerGradient: {
    paddingTop: 50,
    paddingHorizontal: SPACING.lg,
    paddingBottom: 40,
    borderBottomLeftRadius: 35,
    borderBottomRightRadius: 35,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarLarge: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.lg,
    borderWidth: 2,
    borderColor: COLORS.white,
  },
  avatarTextLarge: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.white,
  },
  headerInfo: {
    flex: 1,
  },
  welcomeText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  userName: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.white,
  },
  content: {
    padding: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: BORDER_RADIUS.xl,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.dark,
    marginLeft: 10,
  },
  noDataText: {
    color: COLORS.secondary,
    fontStyle: 'italic',
    textAlign: 'center',
    marginVertical: 10,
  },
  resItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(59, 130, 246, 0.05)',
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.lg,
    marginBottom: 10,
  },
  resDate: {
    width: 50,
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: 'rgba(0,0,0,0.1)',
    marginRight: 15,
  },
  resDay: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.primary,
  },
  resMonth: {
    fontSize: 10,
    color: COLORS.secondary,
    textTransform: 'uppercase',
  },
  resInfo: {
    flex: 1,
  },
  resTime: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.dark,
  },
  resStatus: {
    fontSize: 11,
    color: COLORS.success,
    fontWeight: '700',
  },
  bookBtn: {
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: BORDER_RADIUS.lg,
    marginTop: 10,
  },
  bookBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    marginLeft: 8,
  },
  imageBox: {
    height: 180,
    borderRadius: BORDER_RADIUS.lg,
    overflow: 'hidden',
    position: 'relative',
  },
  scanPreview: {
    width: '100%',
    height: '100%',
  },
  imageOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 10,
  },
  imageLabel: {
    color: COLORS.white,
    fontWeight: '700',
  },
  viewDetailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 15,
  },
  viewDetailText: {
    color: COLORS.primary,
    fontWeight: '700',
    marginRight: 4,
  },
  historyItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  historyDate: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.dark,
  },
  historyDx: {
    fontSize: 12,
    color: COLORS.secondary,
    marginTop: 2,
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 50,
    marginTop: 40,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.dark,
    marginTop: 20,
  },
  emptySub: {
    textAlign: 'center',
    color: COLORS.secondary,
    marginTop: 10,
    lineHeight: 20,
  }
});

export default PatientPortalScreen;
