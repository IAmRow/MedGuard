import React, { useState, useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TextInput, 
  TouchableOpacity, 
  ScrollView, 
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import api from '../services/apiService';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';
import { User, Calendar, Phone, FileText, ChevronRight, ArrowLeft, Trash2 } from 'lucide-react-native';

const EditPatientScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const { id } = route.params;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    gender: 'Male',
    phone: '',
    comorbidities: '',
    doctorNotes: ''
  });

  useEffect(() => {
    fetchPatient();
  }, [id]);

  const fetchPatient = async () => {
    try {
      const data = await api.getPatient(id);
      setFormData({
        name: data.name || '',
        age: String(data.age || ''),
        gender: data.gender || 'Male',
        phone: data.phone || '',
        comorbidities: Array.isArray(data.comorbidities) ? data.comorbidities.join(', ') : (data.comorbidities || ''),
        doctorNotes: data.doctorNotes || ''
      });
    } catch (error) {
      console.error('Failed to fetch patient:', error);
      Alert.alert('Error', 'Could not load patient data');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!formData.name || !formData.age) {
      Alert.alert('Error', 'Name and Age are required');
      return;
    }

    setSaving(true);
    try {
      await api.updatePatient(id, {
        ...formData,
        age: parseInt(formData.age),
        ageValue: parseInt(formData.age)
      });
      Alert.alert('Success', 'Patient updated successfully', [
        { text: 'OK', onPress: () => navigation.goBack() }
      ]);
    } catch (error) {
      console.error('Failed to update patient:', error);
      Alert.alert('Error', 'Failed to update patient');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete Patient',
      'Are you sure you want to delete this patient record? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deletePatient(id);
              navigation.navigate('Main', { screen: 'Dashboard' });
            } catch (error) {
              Alert.alert('Error', 'Failed to delete patient');
            }
          }
        }
      ]
    );
  };

  const renderInput = (label, icon, value, onChangeText, placeholder, keyboardType = 'default', multiline = false) => (
    <View style={styles.inputGroup}>
      <Text style={styles.inputLabel}>{label}</Text>
      <View style={[styles.inputWrapper, multiline && styles.textAreaWrapper]}>
        {icon}
        <TextInput
          style={[styles.input, multiline && styles.textArea]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={COLORS.secondary}
          keyboardType={keyboardType}
          multiline={multiline}
        />
      </View>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft color={COLORS.dark} size={24} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Patient</Text>
        <TouchableOpacity onPress={handleDelete} style={styles.deleteButton}>
          <Trash2 color={COLORS.danger} size={22} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {renderInput('Full Name', <User size={20} color={COLORS.primary} style={styles.inputIcon} />, formData.name, (text) => setFormData({...formData, name: text}), 'Enter patient name')}
        
        <View style={styles.row}>
          <View style={{ flex: 1, marginRight: SPACING.md }}>
            {renderInput('Age', <Calendar size={20} color={COLORS.primary} style={styles.inputIcon} />, formData.age, (text) => setFormData({...formData, age: text}), '0', 'numeric')}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.inputLabel}>Gender</Text>
            <View style={styles.genderContainer}>
              {['Male', 'Female'].map((g) => (
                <TouchableOpacity 
                  key={g}
                  onPress={() => setFormData({...formData, gender: g})}
                  style={[styles.genderButton, formData.gender === g && styles.genderButtonActive]}
                >
                  <Text style={[styles.genderText, formData.gender === g && styles.genderTextActive]}>{g}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>

        {renderInput('Phone Number', <Phone size={20} color={COLORS.primary} style={styles.inputIcon} />, formData.phone, (text) => setFormData({...formData, phone: text}), '01xxxxxxxxx', 'phone-pad')}
        
        {renderInput('Comorbidities', <FileText size={20} color={COLORS.primary} style={styles.inputIcon} />, formData.comorbidities, (text) => setFormData({...formData, comorbidities: text}), 'e.g. Diabetes, Hypertension')}
        
        {renderInput('Doctor Notes', null, formData.doctorNotes, (text) => setFormData({...formData, doctorNotes: text}), 'Additional observations...', 'default', true)}

        <TouchableOpacity 
          style={styles.submitButton}
          onPress={handleSubmit}
          disabled={saving}
        >
          <LinearGradient colors={COLORS.primaryGradient} style={styles.submitGradient}>
            {saving ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <>
                <Text style={styles.submitText}>Update Record</Text>
                <ChevronRight color={COLORS.white} size={20} />
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: 50,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.dark,
  },
  content: {
    padding: SPACING.lg,
  },
  inputGroup: {
    marginBottom: SPACING.lg,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.dark,
    marginBottom: 8,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.light,
    borderRadius: BORDER_RADIUS.lg,
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  inputIcon: {
    marginRight: SPACING.sm,
  },
  input: {
    flex: 1,
    height: 50,
    fontSize: 16,
    color: COLORS.dark,
  },
  textAreaWrapper: {
    alignItems: 'flex-start',
    paddingTop: 12,
  },
  textArea: {
    height: 100,
    textAlignVertical: 'top',
  },
  row: {
    flexDirection: 'row',
    marginBottom: SPACING.lg,
  },
  genderContainer: {
    flexDirection: 'row',
    height: 50,
    backgroundColor: COLORS.light,
    borderRadius: BORDER_RADIUS.lg,
    padding: 4,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  genderButton: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: BORDER_RADIUS.md,
  },
  genderButtonActive: {
    backgroundColor: COLORS.white,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  genderText: {
    fontSize: 14,
    color: COLORS.secondary,
    fontWeight: '600',
  },
  genderTextActive: {
    color: COLORS.primary,
  },
  submitButton: {
    marginTop: SPACING.xl,
    borderRadius: BORDER_RADIUS.lg,
    overflow: 'hidden',
    marginBottom: 30,
  },
  submitGradient: {
    height: 60,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitText: {
    color: COLORS.white,
    fontSize: 18,
    fontWeight: '700',
    marginRight: 8,
  }
});

export default EditPatientScreen;
