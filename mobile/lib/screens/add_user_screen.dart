import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../utils/constants.dart';

class AddUserScreen extends StatefulWidget {
  const AddUserScreen({super.key});
  @override
  State<AddUserScreen> createState() => _AddUserScreenState();
}

class _AddUserScreenState extends State<AddUserScreen> {
  final _api = ApiService();
  final _nameCtrl = TextEditingController();
  final _usernameCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  String _role = 'doctor';
  bool _loading = false;
  bool _obscure = true;

  @override
  void dispose() {
    _nameCtrl.dispose(); _usernameCtrl.dispose(); _passwordCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_usernameCtrl.text.trim().isEmpty || _passwordCtrl.text.trim().isEmpty) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Username and password are required'), backgroundColor: kDanger));
      return;
    }
    setState(() => _loading = true);
    try {
      await _api.createUser({
        'name': _nameCtrl.text.trim(),
        'username': _usernameCtrl.text.trim(),
        'password': _passwordCtrl.text.trim(),
        'role': _role,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('✅ ${_nameCtrl.text.isEmpty ? _usernameCtrl.text : _nameCtrl.text} created!'), backgroundColor: kSecondary));
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString().replaceAll('Exception: ', '')), backgroundColor: kDanger));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kBg,
      appBar: AppBar(
        backgroundColor: kCard,
        foregroundColor: kTextPrimary,
        title: const Text('Add New User', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              // Role selector header
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: kDanger.withAlpha(20),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: kDanger.withAlpha(60)),
                ),
                child: const Row(children: [
                  Icon(Icons.admin_panel_settings, color: kDanger, size: 32),
                  SizedBox(width: 12),
                  Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Admin Action', style: TextStyle(color: kDanger, fontSize: 16, fontWeight: FontWeight.bold)),
                    Text('Create a new system user account', style: TextStyle(color: kTextSecondary, fontSize: 13)),
                  ]),
                ]),
              ),
              const SizedBox(height: 28),

              _label('Display Name'),
              kInput(_nameCtrl, 'e.g. Dr. Ahmed Ali'),
              const SizedBox(height: 16),

              _label('Username (for login) *'),
              kInput(_usernameCtrl, 'username'),
              const SizedBox(height: 16),

              _label('Password *'),
              TextField(
                controller: _passwordCtrl,
                obscureText: _obscure,
                style: const TextStyle(color: kTextPrimary),
                decoration: InputDecoration(
                  hintText: '••••••••',
                  hintStyle: const TextStyle(color: kTextSecondary),
                  filled: true, fillColor: kBg,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kBorder)),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kBorder)),
                  focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kPrimary, width: 2)),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  suffixIcon: IconButton(
                    icon: Icon(_obscure ? Icons.visibility_off : Icons.visibility, color: kTextSecondary, size: 20),
                    onPressed: () => setState(() => _obscure = !_obscure),
                  ),
                ),
              ),
              const SizedBox(height: 20),

              _label('System Role'),
              Container(
                decoration: BoxDecoration(border: Border.all(color: kBorder), borderRadius: BorderRadius.circular(10), color: kBg),
                child: Column(children: [
                  _roleOption('doctor', '👨‍⚕️ Doctor', 'Can view and edit patient records'),
                  const Divider(color: kBorder, height: 1),
                  _roleOption('secretary', '📋 Secretary', 'Can manage reservations and registrations'),
                  const Divider(color: kBorder, height: 1),
                  _roleOption('patient', '🏥 Patient', 'Portal access only — view own medical data'),
                  const Divider(color: kBorder, height: 1),
                  _roleOption('admin', '🛡️ Administrator', 'Full system access'),
                ]),
              ),
              const SizedBox(height: 32),

              kBtn('Create User Account', _submit, color: kDanger, loading: _loading),
            ]),
          ),
        ),
      ),
    );
  }

  Widget _roleOption(String value, String title, String subtitle) {
    final selected = _role == value;
    return InkWell(
      onTap: () => setState(() => _role = value),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration: BoxDecoration(
          color: selected ? kPrimary.withAlpha(25) : Colors.transparent,
          borderRadius: value == 'doctor' ? const BorderRadius.vertical(top: Radius.circular(9)) : value == 'admin' ? const BorderRadius.vertical(bottom: Radius.circular(9)) : BorderRadius.zero,
        ),
        child: Row(children: [
          AnimatedContainer(
            duration: const Duration(milliseconds: 150),
            width: 20, height: 20,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: selected ? kPrimary : Colors.transparent,
              border: Border.all(color: selected ? kPrimary : kBorder, width: 2),
            ),
            child: selected ? const Icon(Icons.check, size: 12, color: Colors.white) : null,
          ),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: TextStyle(color: selected ? kPrimary : kTextPrimary, fontWeight: FontWeight.w600, fontSize: 14)),
            Text(subtitle, style: const TextStyle(color: kTextSecondary, fontSize: 12)),
          ])),
        ]),
      ),
    );
  }

  Widget _label(String text) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Text(text, style: const TextStyle(color: kTextSecondary, fontSize: 13, fontWeight: FontWeight.w500)),
  );
}
