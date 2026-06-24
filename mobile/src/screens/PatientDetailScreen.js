import React, { useState, useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  TouchableOpacity, 
  ActivityIndicator,
  Image,
  Dimensions,
  Alert
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import api from '../services/apiService';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';
import { 
  User, 
  Clock, 
  FileText, 
  Brain, 
  ChevronRight, 
  Activity,
  Calendar,
  AlertCircle
} from 'lucide-react-native';

const { width } = Dimensions.get('window');

const PatientDetailScreen = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const { id } = route.params;
  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);

  const { user } = useAuth();

  useEffect(() => {
    fetchPatient();
  }, [id]);

  const fetchPatient = async () => {
    try {
      const data = await api.getPatient(id);
      setPatient(data);
    } catch (error) {
      console.error('Failed to fetch patient:', error);
      Alert.alert('Error', 'Could not load patient data');
    } finally {
      setLoading(false);
    }
  };

  const handleRunAI = async () => {
    if (user?.role !== 'doctor' && user?.role !== 'admin') {
      Alert.alert('Permission Denied', 'Only doctors can perform AI analysis.');
      return;
    }

    if (!patient?.lastScan) {
      Alert.alert('Missing Data', 'Please upload a CT scan first.');
      return;
    }
    
    navigation.navigate('AIAnalysis', { id: patient._id });
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!patient) return null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Patient Header Card */}
      <View style={styles.profileCard}>
        <View style={styles.headerRow}>
          <Text style={styles.sectionTitle}>Patient Profile</Text>
          <TouchableOpacity 
            onPress={() => navigation.navigate('EditPatient', { id: patient._id })}
            style={styles.editButton}
          >
            <Text style={styles.editButtonText}>Edit</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.profileTop}>
          <View style={styles.avatarLarge}>
            <Text style={styles.avatarTextLarge}>{patient.name?.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.nameLarge}>{patient.name}</Text>
            <Text style={styles.idText}>ID: {patient._id?.slice(-8).toUpperCase()}</Text>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, { backgroundColor: 'rgba(59, 130, 246, 0.1)' }]}>
                <Text style={[styles.badgeText, { color: COLORS.primary }]}>{patient.gender}</Text>
              </View>
              <View style={[styles.badge, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}>
                <Text style={[styles.badgeText, { color: COLORS.success }]}>{patient.age}</Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* Quick Actions */}
      <View style={styles.actionRow}>
        <TouchableOpacity 
          style={styles.actionButton}
          onPress={handleRunAI}
        >
          <LinearGradient colors={COLORS.primaryGradient} style={styles.actionGradient}>
            <Brain color={COLORS.white} size={24} />
            <Text style={styles.actionText}>AI Analysis</Text>
          </LinearGradient>
        </TouchableOpacity>
        
        <TouchableOpacity style={styles.actionButtonSecondary}>
          <FileText color={COLORS.primary} size={24} />
          <Text style={[styles.actionText, { color: COLORS.primary }]}>Add Visit</Text>
        </TouchableOpacity>
      </View>

      {/* Medical Info Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Medical History</Text>
        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <AlertCircle size={20} color={COLORS.secondary} />
            <Text style={styles.infoLabel}>Comorbidities</Text>
          </View>
          <Text style={styles.infoValue}>
            {Array.isArray(patient.comorbidities) ? patient.comorbidities.join(', ') : (patient.comorbidities || 'None reported')}
          </Text>
        </View>
      </View>

      {/* Visit History */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Visits</Text>
          <TouchableOpacity>
            <Text style={styles.seeAll}>See All</Text>
          </TouchableOpacity>
        </View>
        
        {patient.visitHistory && patient.visitHistory.length > 0 ? (
          patient.visitHistory.slice(0, 3).map((visit, index) => (
            <View key={index} style={styles.visitItem}>
              <View style={styles.visitDate}>
                <Calendar size={16} color={COLORS.secondary} />
                <Text style={styles.visitDateText}>{new Date(visit.date).toLocaleDateString()}</Text>
              </View>
              <Text style={styles.visitDx}>{visit.dx || 'No diagnosis recorded'}</Text>
              <Text style={styles.visitNotes} numberOfLines={2}>{visit.complaints}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.emptyText}>No visit history found</Text>
        )}
      </View>

      {/* Scan Preview */}
      {patient.lastScan && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Latest CT Scan</Text>
          <View style={styles.scanContainer}>
            <Image 
              source={{ uri: `${api.defaults.baseURL}/uploads/${patient.lastScan}` }}
              style={styles.scanImage}
              resizeMode="cover"
            />
            <View style={styles.scanOverlay}>
              <Text style={styles.scanDate}>Uploaded: {new Date(patient.updatedAt).toLocaleDateString()}</Text>
            </View>
          </View>
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.light,
  },
  content: {
    padding: SPACING.lg,
    paddingBottom: 50,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileCard: {
    backgroundColor: COLORS.white,
    borderRadius: BORDER_RADIUS.xl,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 5,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  editButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
  editButtonText: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarLarge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.lg,
  },
  avatarTextLarge: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.primary,
  },
  profileInfo: {
    flex: 1,
  },
  nameLarge: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.dark,
  },
  idText: {
    fontSize: 12,
    color: COLORS.secondary,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    marginTop: SPACING.sm,
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
    marginRight: 8,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.xl,
  },
  actionButton: {
    flex: 0.58,
    borderRadius: BORDER_RADIUS.lg,
    overflow: 'hidden',
  },
  actionGradient: {
    flexDirection: 'row',
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonSecondary: {
    flex: 0.38,
    height: 60,
    backgroundColor: COLORS.white,
    borderRadius: BORDER_RADIUS.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.2)',
  },
  actionText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 15,
    marginLeft: 8,
  },
  section: {
    marginBottom: SPACING.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.dark,
    marginBottom: SPACING.md,
  },
  seeAll: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  infoCard: {
    backgroundColor: COLORS.white,
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.lg,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.secondary,
    marginLeft: 6,
    textTransform: 'uppercase',
  },
  infoValue: {
    fontSize: 15,
    color: COLORS.dark,
    lineHeight: 22,
  },
  visitItem: {
    backgroundColor: COLORS.white,
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.lg,
    marginBottom: SPACING.sm,
  },
  visitDate: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  visitDateText: {
    fontSize: 12,
    color: COLORS.secondary,
    marginLeft: 6,
  },
  visitDx: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.dark,
  },
  visitNotes: {
    fontSize: 13,
    color: COLORS.secondary,
    marginTop: 4,
  },
  scanContainer: {
    borderRadius: BORDER_RADIUS.xl,
    overflow: 'hidden',
    height: 200,
    backgroundColor: '#000',
  },
  scanImage: {
    width: '100%',
    height: '100%',
    opacity: 0.8,
  },
  scanOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: SPACING.md,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  scanDate: {
    color: COLORS.white,
    fontSize: 12,
  },
  emptyText: {
    color: COLORS.secondary,
    fontStyle: 'italic',
  }
});

export default PatientDetailScreen;
