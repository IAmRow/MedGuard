import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'utils/app_session.dart';
import 'screens/landing_screen.dart';
import 'screens/login_screen.dart';
import 'screens/register_screen.dart';
import 'screens/doctor_dashboard_screen.dart';
import 'screens/secretary_dashboard_screen.dart';
import 'screens/admin_dashboard_screen.dart';
import 'screens/patient_portal_screen.dart';
import 'screens/patient_detail_screen.dart';
import 'screens/add_patient_screen.dart';
import 'screens/add_user_screen.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await AppSession.init();
  runApp(const MedicalApp());
}

class MedicalApp extends StatelessWidget {
  const MedicalApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Medical AI Platform',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xFF0F172A),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFF6366F1),
          secondary: Color(0xFF10B981),
          error: Color(0xFFEF4444),
          surface: Color(0xFF1E293B),
        ),
        textTheme: GoogleFonts.interTextTheme(ThemeData.dark().textTheme),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFF1E293B),
          foregroundColor: Color(0xFFF1F5F9),
          elevation: 0,
          centerTitle: false,
        ),
        tabBarTheme: const TabBarThemeData(
          labelColor: Color(0xFF6366F1),
          unselectedLabelColor: Color(0xFF94A3B8),
          indicatorColor: Color(0xFF6366F1),
        ),
        elevatedButtonTheme: ElevatedButtonThemeData(
          style: ElevatedButton.styleFrom(
            backgroundColor: const Color(0xFF6366F1),
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          ),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: const Color(0xFF0F172A),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFF334155))),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFF334155))),
          focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFF6366F1), width: 2)),
          hintStyle: const TextStyle(color: Color(0xFF94A3B8)),
        ),
        dividerColor: const Color(0xFF334155),
        cardColor: const Color(0xFF1E293B),
      ),
      initialRoute: '/',
      routes: {
        '/':          (_) => const LandingScreen(),
        '/login':     (_) => const LoginScreen(),
        '/register':  (_) => const RegisterScreen(),
        '/dashboard': (_) => const DoctorDashboardScreen(),
        '/secretary': (_) => const SecretaryDashboardScreen(),
        '/admin':     (_) => const AdminDashboardScreen(),
        '/portal':    (_) => const PatientPortalScreen(),
        '/add_patient': (_) => const AddPatientScreen(),
        '/add_user':  (_) => const AddUserScreen(),
      },
      onGenerateRoute: (settings) {
        if (settings.name == '/patient_detail') {
          final id = settings.arguments as String?;
          if (id != null && id.isNotEmpty) {
            return MaterialPageRoute(builder: (_) => PatientDetailScreen(patientId: id));
          }
        }
        return MaterialPageRoute(builder: (_) => const LoginScreen());
      },
    );
  }
}
