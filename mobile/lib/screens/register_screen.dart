import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../utils/constants.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});
  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _api = ApiService();
  final _nameCtrl = TextEditingController();
  final _userCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  bool _loading = false;
  String? _error;

  Future<void> _register() async {
    if (_nameCtrl.text.isEmpty || _userCtrl.text.isEmpty || _passCtrl.text.isEmpty) {
      setState(() => _error = 'Please fill in all required fields');
      return;
    }
    setState(() { _loading = true; _error = null; });
    try {
      // 1. Register User
      await _api.register({
        'username': _userCtrl.text.trim(),
        'password': _passCtrl.text.trim(),
        'name': _nameCtrl.text.trim(),
        'phone': _phoneCtrl.text.trim(),
        'age': 25, // Default for registration, secretary will refine
        'gender': 'other',
      });

      if (mounted) {
        showDialog(context: context, builder: (_) => AlertDialog(
          backgroundColor: kCard,
          title: const Text('Registration Successful!', style: TextStyle(color: kTextPrimary)),
          content: const Text('Your account has been created. Please log in to request appointments.', style: TextStyle(color: kTextSecondary)),
          actions: [TextButton(onPressed: () { Navigator.pop(context); Navigator.pop(context); }, child: const Text('Go to Login'))],
        ));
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
      appBar: AppBar(backgroundColor: kBg, elevation: 0, foregroundColor: kTextPrimary),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: Column(children: [
              const Icon(Icons.person_add_rounded, color: kPrimary, size: 60),
              const SizedBox(height: 16),
              const Text('Patient Registration', style: TextStyle(color: kTextPrimary, fontSize: 24, fontWeight: FontWeight.bold)),
              const Text('Create your account to book appointments', style: TextStyle(color: kTextSecondary, fontSize: 13)),
              const SizedBox(height: 32),

              if (_error != null) Container(
                margin: const EdgeInsets.only(bottom: 16),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: kDanger.withAlpha(20), borderRadius: BorderRadius.circular(8), border: Border.all(color: kDanger.withAlpha(50))),
                child: Text(_error!, style: const TextStyle(color: kDanger, fontSize: 13)),
              ),

              _label('Full Name *'),
              kInput(_nameCtrl, 'Enter your full name'),
              const SizedBox(height: 16),

              _label('Phone Number'),
              kInput(_phoneCtrl, 'e.g. +20 123 456 789', keyboardType: TextInputType.phone),
              const SizedBox(height: 16),

              _label('Desired Username *'),
              kInput(_userCtrl, 'e.g. ahmed_99'),
              const SizedBox(height: 16),

              _label('Password *'),
              kInput(_passCtrl, '••••••••', obscure: true),
              const SizedBox(height: 32),

              kBtn('Register Account', _register, loading: _loading),
              const SizedBox(height: 16),
              TextButton(onPressed: () => Navigator.pop(context), child: const Text('Already have an account? Sign In')),
            ]),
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
