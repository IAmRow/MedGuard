import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../utils/app_session.dart';
import '../utils/constants.dart';

class AddPatientScreen extends StatefulWidget {
  const AddPatientScreen({super.key});
  @override
  State<AddPatientScreen> createState() => _AddPatientScreenState();
}

class _AddPatientScreenState extends State<AddPatientScreen> {
  final _api = ApiService();
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _ageCtrl = TextEditingController();
  String _gender = 'male';
  String _ageUnit = 'years';
  bool _loading = false;

  @override
  void dispose() {
    _nameCtrl.dispose(); _phoneCtrl.dispose(); _ageCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_nameCtrl.text.trim().isEmpty || _ageCtrl.text.trim().isEmpty) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Name and age are required'), backgroundColor: kDanger));
      return;
    }
    setState(() => _loading = true);
    try {
      final doctorId = AppSession.userId;
      final ageVal = int.tryParse(_ageCtrl.text.trim());
      if (ageVal == null) throw Exception('Invalid age value');

      await _api.createPatient({
        'name': _nameCtrl.text.trim(),
        'phone': _phoneCtrl.text.trim(),
        'age': '${_ageCtrl.text.trim()} $_ageUnit',
        'ageValue': ageVal,
        'ageUnit': _ageUnit == 'days' ? 'weeks' : _ageUnit,
        'gender': _gender,
        'doctorId': doctorId.isNotEmpty ? doctorId : null,
        'status': 'active',
        '_source': 'web',
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Patient created successfully!'), backgroundColor: kSecondary));
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Failed: ${e.toString().replaceAll("Exception: ", "")}'), backgroundColor: kDanger));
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
        title: const Text('Add New Patient', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              // Header
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(colors: [kPrimary, Color(0xFF8B5CF6)]),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(Icons.person_add, color: Colors.white, size: 32),
                  SizedBox(height: 8),
                  Text('New Patient Record', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold)),
                  Text('Fill in the patient\'s information below', style: TextStyle(color: Colors.white70, fontSize: 13)),
                ]),
              ),
              const SizedBox(height: 24),

              // Form
              _label('Full Name *'),
              kInput(_nameCtrl, 'Patient full name'),
              const SizedBox(height: 16),

              _label('Phone Number'),
              kInput(_phoneCtrl, 'e.g. +20 123 456 7890', keyboardType: TextInputType.phone),
              const SizedBox(height: 16),

              _label('Age *'),
              Row(children: [
                Expanded(child: kInput(_ageCtrl, 'Enter age', keyboardType: TextInputType.number)),
                const SizedBox(width: 12),
                DropdownButton<String>(
                  value: _ageUnit,
                  dropdownColor: kCard,
                  style: const TextStyle(color: kTextPrimary),
                  underline: Container(),
                  onChanged: (v) => setState(() => _ageUnit = v ?? _ageUnit),
                  items: const [
                    DropdownMenuItem(value: 'years', child: Text('Years')),
                    DropdownMenuItem(value: 'months', child: Text('Months')),
                    DropdownMenuItem(value: 'days', child: Text('Days')),
                  ],
                ),
              ]),
              const SizedBox(height: 16),

              _label('Gender'),
              Row(children: ['male', 'female', 'other'].map((g) => Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: GestureDetector(
                    onTap: () => setState(() => _gender = g),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      decoration: BoxDecoration(
                        color: _gender == g ? kPrimary : kCard,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: _gender == g ? kPrimary : kBorder),
                      ),
                      child: Text(g[0].toUpperCase() + g.substring(1), textAlign: TextAlign.center,
                          style: TextStyle(color: _gender == g ? Colors.white : kTextSecondary, fontWeight: FontWeight.w600)),
                    ),
                  ),
                ),
              )).toList()),
              const SizedBox(height: 32),

              kBtn('Create Patient Record', _submit, loading: _loading),
            ]),
          ),
        ),
      ),
    );
  }

  Widget _label(String text) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Text(text, style: const TextStyle(color: kTextSecondary, fontSize: 13, fontWeight: FontWeight.w500)),
  );
}
