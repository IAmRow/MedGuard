import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAuth } from '../context/AuthContext';
import { COLORS } from '../constants/theme';
import { Users, Activity, User, Search, PlusCircle, LayoutDashboard } from 'lucide-react-native';

// Screens
import LoginScreen from '../screens/LoginScreen';
import SearchScreen from '../screens/SearchScreen';
import ProfileScreen from '../screens/ProfileScreen';
import PatientDetailScreen from '../screens/PatientDetailScreen';
import AIAnalysisScreen from '../screens/AIAnalysisScreen';
import AddPatientScreen from '../screens/AddPatientScreen';
import EditPatientScreen from '../screens/EditPatientScreen';
import DoctorDashboardScreen from '../screens/DoctorDashboardScreen';
import SecretaryDashboardScreen from '../screens/SecretaryDashboardScreen';
import AdminDashboardScreen from '../screens/AdminDashboardScreen';
import AddUserScreen from '../screens/AddUserScreen';
import PatientPortalScreen from '../screens/PatientPortalScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const MainTabs = () => {
  const { user } = useAuth();
  
  const getDashboardComponent = () => {
    switch (user?.role) {
      case 'admin':
        return AdminDashboardScreen;
      case 'secretary':
        return SecretaryDashboardScreen;
      case 'patient':
        return PatientPortalScreen;
      case 'doctor':
      default:
        return DoctorDashboardScreen;
    }
  };

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          height: 65,
          paddingBottom: 10,
          paddingTop: 10,
          borderTopWidth: 0,
          elevation: 10,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.1,
          shadowRadius: 10,
        },
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.secondary,
      }}
    >
      <Tab.Screen 
        name="Dashboard" 
        component={getDashboardComponent()} 
        options={{
          tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size} />,
        }}
      />
    <Tab.Screen 
      name="Search" 
      component={SearchScreen} 
      options={{
        tabBarIcon: ({ color, size }) => <Search color={color} size={size} />,
      }}
    />
    <Tab.Screen 
      name="Profile" 
      component={ProfileScreen} 
      options={{
        tabBarIcon: ({ color, size }) => <User color={color} size={size} />,
      }}
    />
    </Tab.Navigator>
  );
};

const RootNavigator = () => {
  const { user, loading } = useAuth();

  if (loading) return null; // Or a splash screen

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {user ? (
          <>
            <Stack.Screen name="Main" component={MainTabs} />
            <Stack.Screen 
              name="PatientDetail" 
              component={PatientDetailScreen} 
              options={{ headerShown: true, headerTitle: 'Patient Details' }}
            />
            <Stack.Screen 
              name="AIAnalysis" 
              component={AIAnalysisScreen} 
              options={{ headerShown: true, headerTitle: 'AI Results' }}
            />
            <Stack.Screen 
              name="AddPatient" 
              component={AddPatientScreen} 
              options={{ headerShown: false }}
            />
            <Stack.Screen 
              name="EditPatient" 
              component={EditPatientScreen} 
              options={{ headerShown: false }}
            />
            <Stack.Screen 
              name="AddUser" 
              component={AddUserScreen} 
              options={{ headerShown: false }}
            />
          </>
        ) : (
          <Stack.Screen name="Login" component={LoginScreen} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};

export default RootNavigator;
