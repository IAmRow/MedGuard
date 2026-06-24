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
import axios from 'axios';
import { COLORS, SPACING, BORDER_RADIUS, API_URL } from '../constants/theme';
import { User, Lock, Shield, ArrowLeft, ChevronRight, Mail } from 'lucide-react-native';

const ADMIN_PASSWORD = "Aa2468"; // Matches web version

const AddUserScreen = () => {
  const navigation = useNavigation();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    name: '',
    role: 'doctor'
  });

  const handleSubmit = async () => {
    if (!formData.username || !formData.password || !formData.name) {
      Alert.alert('Error', 'All fields are required');
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/auth/create-user`, {
        ...formData,
        adminPassword: ADMIN_PASSWORD
      });

      if (response.data.success) {
        Alert.alert('Success', `User ${formData.username} created successfully`, [
          { text: 'OK', onPress: () => navigation.goBack() }
        ]);
      }
    } catch (error) {
      console.error('Failed to create user:', error);
      Alert.alert('Error', error.response?.data?.message || 'Failed to create user');
    } finally {
      setLoading(false);
    }
  };

  const renderInput = (label, icon, value, onChangeText, placeholder, secureTextEntry = false) => (
    <View style={styles.inputGroup}>
      <Text style={styles.inputLabel}>{label}</Text>
      <View style={styles.inputWrapper}>
        {icon}
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={COLORS.secondary}
          secureTextEntry={secureTextEntry}
          autoCapitalize="none"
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
        <Text style={styles.headerTitle}>Add New Staff</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.infoBox}>
          <Shield size={20} color={COLORS.primary} />
          <Text style={styles.infoText}>Creating a new account for medical personnel.</Text>
        </View>

        {renderInput('Display Name', <User size={20} color={COLORS.primary} style={styles.inputIcon} />, formData.name, (text) => setFormData({...formData, name: text}), 'e.g. Dr. Ahmed')}
        
        {renderInput('Username', <Mail size={20} color={COLORS.primary} style={styles.inputIcon} />, formData.username, (text) => setFormData({...formData, username: text}), 'username')}
        
        {renderInput('Password', <Lock size={20} color={COLORS.primary} style={styles.inputIcon} />, formData.password, (text) => setFormData({...formData, password: text}), '••••••••', true)}

        <Text style={styles.inputLabel}>System Role</Text>
        <View style={styles.roleGrid}>
          {['doctor', 'secretary', 'admin'].map((r) => (
            <TouchableOpacity 
              key={r}
              onPress={() => setFormData({...formData, role: r})}
              style={[styles.roleBtn, formData.role === r && styles.roleBtnActive]}
            >
              <Text style={[styles.roleBtnText, formData.role === r && styles.roleBtnTextActive]}>
                {r.charAt(0).toUpperCase() + r.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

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
                <Text style={styles.submitText}>Register Personnel</Text>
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
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(59, 130, 246, 0.05)',
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.lg,
    marginBottom: SPACING.xl,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.1)',
  },
  infoText: {
    marginLeft: 10,
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '600',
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
  roleGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.xl,
  },
  roleBtn: {
    flex: 0.3,
    height: 45,
    backgroundColor: COLORS.light,
    borderRadius: BORDER_RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  roleBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  roleBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.secondary,
  },
  roleBtnTextActive: {
    color: COLORS.white,
  },
  submitButton: {
    borderRadius: BORDER_RADIUS.lg,
    overflow: 'hidden',
    marginTop: 10,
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

export default AddUserScreen;
