import React, { useState } from 'react';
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
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import api from '../services/apiService';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';
import { User, Calendar, Phone, FileText, ChevronRight, ArrowLeft } from 'lucide-react-native';

const AddPatientScreen = () => {
  const navigation = useNavigation();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    gender: 'Male',
    phone: '',
    comorbidities: '',
    doctorNotes: ''
  });

  const handleSubmit = async () => {
    if (!formData.name || !formData.age) {
      Alert.alert('Error', 'Name and Age are required');
      return;
    }

    setLoading(true);
    try {
      await api.createPatient({
        ...formData,
        age: parseInt(formData.age),
        ageValue: parseInt(formData.age) // Backend sometimes expects ageValue
      });
      Alert.alert('Success', 'Patient added successfully', [
        { text: 'OK', onPress: () => navigation.goBack() }
      ]);
    } catch (error) {
      console.error('Failed to create patient:', error);
      Alert.alert('Error', 'Failed to add patient');
    } finally {
      setLoading(false);
    }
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

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft color={COLORS.dark} size={24} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Add New Patient</Text>
        <View style={{ width: 24 }} />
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
          disabled={loading}
        >
          <LinearGradient colors={COLORS.primaryGradient} style={styles.submitGradient}>
            {loading ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <>
                <Text style={styles.submitText}>Save Patient Record</Text>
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

export default AddPatientScreen;
