import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../utils/app_session.dart';
import '../utils/constants.dart';

class AdminDashboardScreen extends StatefulWidget {
  const AdminDashboardScreen({super.key});
  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> with SingleTickerProviderStateMixin {
  final _api = ApiService();
  late TabController _tabCtrl;

  List<dynamic> _users = [];
  List<dynamic> _patients = [];
  bool _loadingUsers = true;
  bool _loadingPatients = false;
  String _searchQ = '';

  // Create user form
  final _unCtrl = TextEditingController();
  final _pwCtrl = TextEditingController();
  final _nameCtrl = TextEditingController();
  String _newRole = 'doctor';
  bool _submitting = false;
  String? _msg;
  bool _msgSuccess = false;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 3, vsync: this);
    _tabCtrl.addListener(() {
      if (_tabCtrl.index == 0) _loadUsers();
      if (_tabCtrl.index == 1) _loadPatients();
    });
    _loadUsers();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _unCtrl.dispose(); _pwCtrl.dispose(); _nameCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadUsers() async {
    setState(() => _loadingUsers = true);
    try {
      final u = await _api.getUsers();
      if (mounted) setState(() { _users = u; _loadingUsers = false; });
    } catch (_) {
      if (mounted) setState(() { _users = []; _loadingUsers = false; });
    }
  }

  Future<void> _loadPatients() async {
    setState(() => _loadingPatients = true);
    try {
      final p = await _api.getPatients(includePending: true);
      if (mounted) setState(() { _patients = p; _loadingPatients = false; });
    } catch (_) {
      if (mounted) setState(() { _patients = []; _loadingPatients = false; });
    }
  }

  void _showMsg(String text, {bool success = true}) {
    setState(() { _msg = text; _msgSuccess = success; });
    Future.delayed(const Duration(seconds: 5), () { if (mounted) setState(() => _msg = null); });
  }

  Future<void> _createUser() async {
    if (_unCtrl.text.trim().isEmpty || _pwCtrl.text.trim().isEmpty) {
      _showMsg('Username and password are required', success: false);
      return;
    }
    setState(() => _submitting = true);
    try {
      await _api.createUser({'username': _unCtrl.text.trim(), 'password': _pwCtrl.text.trim(), 'name': _nameCtrl.text.trim(), 'role': _newRole});
      _unCtrl.clear(); _pwCtrl.clear(); _nameCtrl.clear();
      _showMsg('✅ User created successfully!');
      _loadUsers();
    } catch (e) {
      _showMsg('❌ ${e.toString().replaceAll('Exception: ', '')}', success: false);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _deleteUser(String id, String name) async {
    final confirm = await showDialog<bool>(context: context, builder: (_) => AlertDialog(
      backgroundColor: kCard,
      title: const Text('Delete User?', style: TextStyle(color: kTextPrimary)),
      content: Text('Delete "$name"?', style: const TextStyle(color: kTextSecondary)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('Delete', style: TextStyle(color: kDanger))),
      ],
    ));
    if (confirm != true) return;
    try {
      await _api.deleteUser(id);
      _showMsg('User deleted');
      _loadUsers();
    } catch (e) {
      _showMsg('Delete failed: $e', success: false);
    }
  }

  Future<void> _deletePatient(String id, String name) async {
    final confirm = await showDialog<bool>(context: context, builder: (_) => AlertDialog(
      backgroundColor: kCard,
      title: const Text('Delete Patient?', style: TextStyle(color: kTextPrimary)),
      content: Text('Delete record for "$name"?', style: const TextStyle(color: kTextSecondary)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('Delete', style: TextStyle(color: kDanger))),
      ],
    ));
    if (confirm != true) return;
    try {
      await _api.deletePatient(id);
      _showMsg('Patient deleted');
      _loadPatients();
    } catch (e) {
      _showMsg('Delete failed: $e', success: false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kBg,
      appBar: AppBar(
        backgroundColor: kCard,
        foregroundColor: kTextPrimary,
        title: const Text('🛡️ Admin Control Panel', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
        actions: [
          IconButton(icon: const Icon(Icons.logout), onPressed: () async {
            final nav = Navigator.of(context);
            await AppSession.clear();
            nav.pushReplacementNamed('/login');
          }),
        ],
        bottom: TabBar(
          controller: _tabCtrl,
          indicatorColor: kDanger,
          labelColor: kDanger,
          unselectedLabelColor: kTextSecondary,
          tabs: const [
            Tab(icon: Icon(Icons.people), text: 'Staff'),
            Tab(icon: Icon(Icons.medical_services), text: 'Patients'),
            Tab(icon: Icon(Icons.person_add), text: 'Add User'),
          ],
        ),
      ),
      body: Column(children: [
        if (_msg != null)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            color: _msgSuccess ? kSecondary.withAlpha(40) : kDanger.withAlpha(40),
            child: Text(_msg!, style: TextStyle(color: _msgSuccess ? kSecondary : kDanger, fontWeight: FontWeight.w600)),
          ),
        Expanded(child: TabBarView(controller: _tabCtrl, children: [
          _buildUsersTab(),
          _buildPatientsTab(),
          _buildCreateUserTab(),
        ])),
      ]),
    );
  }

  Widget _buildUsersTab() {
    final filtered = _searchQ.isEmpty ? _users : _users.where((u) {
      final q = _searchQ.toLowerCase();
      return (u['name'] ?? '').toLowerCase().contains(q) ||
             (u['username'] ?? '').toLowerCase().contains(q) ||
             (u['role'] ?? '').toLowerCase().contains(q);
    }).toList();

    return Column(children: [
      Padding(
        padding: const EdgeInsets.all(16),
        child: _searchField('Search staff...', (v) => setState(() => _searchQ = v)),
      ),
      _loadingUsers
          ? const Expanded(child: Center(child: CircularProgressIndicator(color: kDanger)))
          : Expanded(
              child: RefreshIndicator(
                onRefresh: _loadUsers,
                color: kDanger,
                child: filtered.isEmpty
                    ? const Center(child: Text('No users found', style: TextStyle(color: kTextSecondary)))
                    : ListView.builder(
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        itemCount: filtered.length,
                        itemBuilder: (ctx, i) => _userCard(filtered[i]),
                      ),
              ),
            ),
    ]);
  }

  Widget _userCard(Map<String, dynamic> u) => Container(
    margin: const EdgeInsets.only(bottom: 10),
    decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(12), border: Border.all(color: kBorder)),
    child: ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      leading: CircleAvatar(
        backgroundColor: kDanger.withAlpha(40),
        child: Text((u['name'] ?? u['username'] ?? '?')[0].toUpperCase(), style: const TextStyle(color: kDanger, fontWeight: FontWeight.bold)),
      ),
      title: Row(children: [
        Text(u['name'] ?? u['username'] ?? 'Unknown', style: const TextStyle(color: kTextPrimary, fontWeight: FontWeight.w600)),
        const SizedBox(width: 8),
        roleBadge(u['role'] ?? 'user'),
      ]),
      subtitle: Text('@${u['username']}', style: const TextStyle(color: kTextSecondary, fontSize: 12)),
      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
        IconButton(
          icon: const Icon(Icons.edit, color: kPrimary, size: 20),
          onPressed: () => _showEditUserDialog(u),
        ),
        IconButton(
          icon: const Icon(Icons.delete, color: kDanger, size: 20),
          onPressed: () => _deleteUser(u['_id'].toString(), u['name'] ?? u['username']),
        ),
      ]),
    ),
  );

  void _showEditUserDialog(Map<String, dynamic> u) {
    final nameC = TextEditingController(text: u['name'] ?? '');
    final userC = TextEditingController(text: u['username'] ?? '');
    final passC = TextEditingController();
    String role = u['role'] ?? 'doctor';
    showDialog(context: context, builder: (_) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      backgroundColor: kCard,
      title: Text('Edit: ${u['username']}', style: const TextStyle(color: kTextPrimary)),
      content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        kInput(nameC, 'Display Name'),
        const SizedBox(height: 10),
        kInput(userC, 'Username'),
        const SizedBox(height: 10),
        kInput(passC, 'New Password (leave empty to keep)', obscure: true),
        const SizedBox(height: 10),
        DropdownButtonFormField<String>(
          initialValue: role,
          dropdownColor: kCard,
          style: const TextStyle(color: kTextPrimary),
          decoration: InputDecoration(filled: true, fillColor: kBg, border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: kBorder)), enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: kBorder))),
          items: const [
            DropdownMenuItem(value: 'doctor', child: Text('Doctor')),
            DropdownMenuItem(value: 'secretary', child: Text('Secretary')),
            DropdownMenuItem(value: 'patient', child: Text('Patient')),
          ],
          onChanged: (v) => setDlg(() => role = v ?? role),
        ),
      ])),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        ElevatedButton(
          style: ElevatedButton.styleFrom(backgroundColor: kPrimary),
          onPressed: () async {
            final data = {'name': nameC.text.trim(), 'username': userC.text.trim(), 'role': role};
            if (passC.text.isNotEmpty) data['password'] = passC.text.trim();
            Navigator.pop(ctx);
            try {
              await _api.updateUser(u['_id'].toString(), data);
              _showMsg('User updated!');
              _loadUsers();
            } catch (e) {
              _showMsg('Update failed: $e', success: false);
            }
          },
          child: const Text('Save'),
        ),
      ],
    )));
  }

  Widget _buildPatientsTab() {
    final filtered = _searchQ.isEmpty ? _patients : _patients.where((p) =>
        (p['name'] ?? '').toLowerCase().contains(_searchQ.toLowerCase())).toList();

    return Column(children: [
      Padding(
        padding: const EdgeInsets.all(16),
        child: _searchField('Search patients...', (v) => setState(() => _searchQ = v)),
      ),
      _loadingPatients
          ? const Expanded(child: Center(child: CircularProgressIndicator(color: kDanger)))
          : Expanded(
              child: RefreshIndicator(
                onRefresh: _loadPatients,
                color: kDanger,
                child: filtered.isEmpty
                    ? const Center(child: Text('No patients found', style: TextStyle(color: kTextSecondary)))
                    : ListView.builder(
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        itemCount: filtered.length,
                        itemBuilder: (ctx, i) => _patientCard(filtered[i]),
                      ),
              ),
            ),
    ]);
  }

  Widget _patientCard(Map<String, dynamic> p) => Container(
    margin: const EdgeInsets.only(bottom: 10),
    decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(12), border: Border.all(color: kBorder)),
    child: ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      leading: CircleAvatar(
        backgroundColor: kPrimary.withAlpha(40),
        child: Text((p['name'] ?? '?')[0].toUpperCase(), style: const TextStyle(color: kPrimary)),
      ),
      title: Text(p['name'] ?? 'Unknown', style: const TextStyle(color: kTextPrimary, fontWeight: FontWeight.w600)),
      subtitle: Text('${p['gender'] ?? ''} • ${p['age'] ?? ''} • ${p['status'] ?? ''}', style: const TextStyle(color: kTextSecondary, fontSize: 12)),
      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
        IconButton(
          icon: const Icon(Icons.visibility, color: kPrimary, size: 20),
          onPressed: () => Navigator.pushNamed(context, '/patient_detail', arguments: p['_id']?.toString()),
        ),
        IconButton(
          icon: const Icon(Icons.delete, color: kDanger, size: 20),
          onPressed: () => _deletePatient(p['_id'].toString(), p['name']),
        ),
      ]),
    ),
  );

  Widget _buildCreateUserTab() => SingleChildScrollView(
    padding: const EdgeInsets.all(24),
    child: Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 480),
        child: Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(16), border: Border.all(color: kBorder)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Add New Personnel', style: TextStyle(color: kTextPrimary, fontSize: 20, fontWeight: FontWeight.bold)),
            const SizedBox(height: 6),
            const Text('Create a new staff account', style: TextStyle(color: kTextSecondary, fontSize: 13)),
            const SizedBox(height: 24),

            const Text('Display Name', style: TextStyle(color: kTextSecondary, fontSize: 13)),
            const SizedBox(height: 6),
            kInput(_nameCtrl, 'e.g. Dr. Ahmed'),
            const SizedBox(height: 16),

            const Text('Username (for login)', style: TextStyle(color: kTextSecondary, fontSize: 13)),
            const SizedBox(height: 6),
            kInput(_unCtrl, 'username'),
            const SizedBox(height: 16),

            const Text('Password', style: TextStyle(color: kTextSecondary, fontSize: 13)),
            const SizedBox(height: 6),
            kInput(_pwCtrl, '••••••••', obscure: true),
            const SizedBox(height: 16),

            const Text('System Role', style: TextStyle(color: kTextSecondary, fontSize: 13)),
            const SizedBox(height: 6),
            DropdownButtonFormField<String>(
              initialValue: _newRole,
              dropdownColor: kCard,
              style: const TextStyle(color: kTextPrimary),
              decoration: InputDecoration(
                filled: true, fillColor: kBg,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kBorder)),
                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kBorder)),
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              ),
              items: const [
                DropdownMenuItem(value: 'doctor', child: Text('Doctor')),
                DropdownMenuItem(value: 'secretary', child: Text('Secretary')),
                DropdownMenuItem(value: 'patient', child: Text('Patient (Portal Access Only)')),
                DropdownMenuItem(value: 'admin', child: Text('System Administrator')),
              ],
              onChanged: (v) => setState(() => _newRole = v ?? _newRole),
            ),
            const SizedBox(height: 24),

            kBtn('Register User', _createUser, color: kDanger, loading: _submitting),
          ]),
        ),
      ),
    ),
  );

  Widget _searchField(String hint, ValueChanged<String> onChanged) => TextField(
    onChanged: onChanged,
    style: const TextStyle(color: kTextPrimary),
    decoration: InputDecoration(
      hintText: hint,
      hintStyle: const TextStyle(color: kTextSecondary),
      prefixIcon: const Icon(Icons.search, color: kTextSecondary),
      filled: true, fillColor: kCard,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kBorder)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kBorder)),
    ),
  );
}
