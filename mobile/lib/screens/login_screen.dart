import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../utils/app_session.dart';
import '../utils/constants.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> with SingleTickerProviderStateMixin {
  final _userCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  String _role = 'doctor';
  bool _loading = false;
  String? _error;
  late AnimationController _animCtrl;
  late Animation<double> _fadeAnim;

  final _roles = ['doctor', 'secretary', 'admin', 'patient'];

  @override
  void initState() {
    super.initState();
    _animCtrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 800));
    _fadeAnim = CurvedAnimation(parent: _animCtrl, curve: Curves.easeOut);
    _animCtrl.forward();
  }

  @override
  void dispose() {
    _animCtrl.dispose();
    _userCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _login() async {
    setState(() { _loading = true; _error = null; });
    try {
      final res = await ApiService().login(_userCtrl.text.trim(), _passCtrl.text.trim(), _role);
      await AppSession.save(res['user'] as Map<String, dynamic>);
      if (!mounted) return;
      final role = res['user']['role'] ?? 'doctor';
      if (role == 'admin') {
        Navigator.pushReplacementNamed(context, '/admin');
      } else if (role == 'secretary') {
        Navigator.pushReplacementNamed(context, '/secretary');
      } else if (role == 'patient') {
        Navigator.pushReplacementNamed(context, '/portal');
      } else {
        Navigator.pushReplacementNamed(context, '/dashboard');
      }
    } catch (e) {
      setState(() { _error = e.toString().replaceAll('Exception: ', ''); });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kBg,
      body: Center(
        child: FadeTransition(
          opacity: _fadeAnim,
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  // Logo / Header
                  Container(
                    width: 80, height: 80,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(colors: [kPrimary, Color(0xFF8B5CF6)]),
                      borderRadius: BorderRadius.circular(20),
                      boxShadow: [BoxShadow(color: kPrimary.withAlpha(100), blurRadius: 20, offset: const Offset(0, 8))],
                    ),
                    child: const Icon(Icons.medical_services_rounded, color: Colors.white, size: 40),
                  ),
                  const SizedBox(height: 24),
                  const Text('Medical AI Platform', style: TextStyle(color: kTextPrimary, fontSize: 26, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 6),
                  const Text('Sign in to continue', style: TextStyle(color: kTextSecondary, fontSize: 14)),
                  const SizedBox(height: 40),

                  // Role selector
                  Container(
                    padding: const EdgeInsets.all(4),
                    decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(12)),
                    child: Row(
                      children: _roles.map((r) {
                        final selected = r == _role;
                        return Expanded(
                          child: GestureDetector(
                            onTap: () => setState(() => _role = r),
                            child: AnimatedContainer(
                              duration: const Duration(milliseconds: 200),
                              padding: const EdgeInsets.symmetric(vertical: 8),
                              decoration: BoxDecoration(
                                color: selected ? kPrimary : Colors.transparent,
                                borderRadius: BorderRadius.circular(9),
                              ),
                              child: Text(r[0].toUpperCase() + r.substring(1),
                                textAlign: TextAlign.center,
                                style: TextStyle(color: selected ? Colors.white : kTextSecondary,
                                    fontSize: 13, fontWeight: FontWeight.w600)),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                  const SizedBox(height: 24),

                  // Username
                  _label('Username'),
                  kInput(_userCtrl, 'Enter your username'),
                  const SizedBox(height: 16),

                  // Password
                  _label('Password'),
                  kInput(_passCtrl, 'Enter your password', obscure: true),
                  const SizedBox(height: 24),

                  // Error
                  if (_error != null)
                    Container(
                      margin: const EdgeInsets.only(bottom: 16),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: kDanger.withAlpha(30), borderRadius: BorderRadius.circular(8), border: Border.all(color: kDanger.withAlpha(80))),
                      child: Row(children: [
                        const Icon(Icons.error_outline, color: kDanger, size: 18),
                        const SizedBox(width: 8),
                        Expanded(child: Text(_error!, style: const TextStyle(color: kDanger, fontSize: 13))),
                      ]),
                    ),

                  kBtn('Sign In', _login, loading: _loading),
                  const SizedBox(height: 16),
                  TextButton(
                    onPressed: () => Navigator.pushNamed(context, '/register'),
                    child: const Text('New patient? Create an account'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _label(String text) => Padding(
    padding: const EdgeInsets.only(bottom: 6),
    child: Align(alignment: Alignment.centerLeft, child: Text(text, style: const TextStyle(color: kTextSecondary, fontSize: 13, fontWeight: FontWeight.w500))),
  );
}
