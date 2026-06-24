import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../utils/app_session.dart';
import '../utils/constants.dart';

class DoctorDashboardScreen extends StatefulWidget {
  const DoctorDashboardScreen({super.key});
  @override
  State<DoctorDashboardScreen> createState() => _DoctorDashboardScreenState();
}

class _DoctorDashboardScreenState extends State<DoctorDashboardScreen> with SingleTickerProviderStateMixin {
  final _api = ApiService();
  List<dynamic> _patients = [];
  List<dynamic> _filtered = [];
  List<dynamic> _reservations = [];
  int _totalPatients = 0;
  bool _isLoading = true;
  String? _error;
  final _searchCtrl = TextEditingController();
  late TabController _tabCtrl;
  String _today = '';

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 3, vsync: this);
    final now = DateTime.now();
    _today = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    _load();
    _searchCtrl.addListener(_filterPatients);
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() { _isLoading = true; _error = null; });
    try {
      final doctorId = AppSession.userId;
      final data = await _api.getPatientsData();
      final patients = data['patients'] as List? ?? [];
      final activePatients = patients.where((p) => p['status'] != 'pending').toList();
      
      List<dynamic> reservations = [];
      if (doctorId.isNotEmpty) {
        try {
          reservations = await _api.getReservationsByDoctor(doctorId, _today);
        } catch (_) {}
      }
      
      if (mounted) {
        setState(() {
          _patients = activePatients;
          _filtered = activePatients;
          _reservations = reservations;
          _totalPatients = activePatients.length;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() { _error = e.toString().replaceAll('Exception: ', ''); _isLoading = false; });
    }
  }

  void _filterPatients() {
    final q = _searchCtrl.text.toLowerCase().trim();
    setState(() {
      _filtered = q.isEmpty ? _patients : _patients.where((p) {
        final name = (p['name'] ?? '').toLowerCase();
        final dx = ((p['visitHistory'] as List?)?.firstOrNull?['dx'] ?? '').toLowerCase();
        return name.contains(q) || dx.contains(q);
      }).toList();
    });
  }

  Future<void> _takeReservation(Map<String, dynamic> r) async {
    try {
      // 1. Update reservation to completed
      await _api.updateReservation(r['_id'].toString(), {'status': 'completed'});
      
      // 2. If it has a patientId, navigate to detail. Otherwise search by name or create
      String? pid = r['patientId']?.toString();
      if (pid == null || pid.isEmpty) {
        final search = await _api.searchPatients(r['patientName'] ?? '', type: 'name');
        final results = search['results'] as List? ?? [];
        if (results.isNotEmpty) {
          pid = results[0]['_id']?.toString();
        } else {
          // Create a quick record if missing
          final newP = await _api.createPatient({
            'name': r['patientName'],
            'phone': r['patientPhone'],
            'age': 'TBD',
            'ageValue': 0,
            'ageUnit': 'years',
            'gender': 'other',
            'status': 'active',
            'doctorId': AppSession.userId,
            '_source': 'web',
          });
          pid = newP['_id']?.toString() ?? newP['patient']?['_id']?.toString();
        }
      }

      await _load();
      if (mounted && pid != null) {
        Navigator.pushNamed(context, '/patient_detail', arguments: pid);
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e'), backgroundColor: kDanger));
    }
  }

  Future<void> _deletePatient(String id) async {
    try {
      await _api.deletePatient(id);
      await _load();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Patient deleted successfully'), backgroundColor: kSecondary));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Delete failed: $e'), backgroundColor: kDanger));
    }
  }

  Future<void> _postponeReservation(Map<String, dynamic> r) async {
    try {
      await _api.updateReservation(r['_id'].toString(), {'status': 'pending', 'notes': '${r['notes'] ?? ''} (Postponed)'});
      await _load();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Failed to postpone: $e'), backgroundColor: kDanger));
    }
  }

  @override
  Widget build(BuildContext context) {
    final confirmed = _reservations.where((r) => r['status'] == 'confirmed').toList();
    return Scaffold(
      backgroundColor: kBg,
      appBar: AppBar(
        backgroundColor: kCard,
        foregroundColor: kTextPrimary,
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Doctor Dashboard', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          Text('Welcome, ${AppSession.doctorName.isNotEmpty ? AppSession.doctorName : AppSession.username}',
              style: const TextStyle(fontSize: 12, color: kTextSecondary)),
        ]),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _load),
          IconButton(icon: const Icon(Icons.logout), onPressed: () async {
            final nav = Navigator.of(context);
            await AppSession.clear();
            nav.pushReplacementNamed('/login');
          }),
        ],
        bottom: TabBar(
          controller: _tabCtrl,
          indicatorColor: kPrimary,
          labelColor: kPrimary,
          unselectedLabelColor: kTextSecondary,
          tabs: [
            Tab(icon: const Icon(Icons.people), text: 'Patients ($_totalPatients)'),
            Tab(icon: const Icon(Icons.calendar_today), text: "Today's (${confirmed.length})"),
            const Tab(icon: Icon(Icons.psychology), text: 'AI Center'),
          ],
        ),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: kPrimary))
          : _error != null
                ? _buildError()
                : TabBarView(controller: _tabCtrl, children: [
                    _buildPatientsList(),
                    _buildReservations(confirmed),
                    _buildAICenter(),
                  ]),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: kPrimary,
        icon: const Icon(Icons.person_add),
        label: const Text('New Patient'),
        onPressed: () async {
          await Navigator.pushNamed(context, '/add_patient');
          if (mounted) _load();
        },
      ),
    );
  }

  Widget _buildError() => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        const Icon(Icons.wifi_off, color: kTextSecondary, size: 60),
        const SizedBox(height: 16),
        const Text('Cannot connect to server', style: TextStyle(color: kTextPrimary, fontSize: 18, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        Text(_error ?? '', style: const TextStyle(color: kTextSecondary, fontSize: 13), textAlign: TextAlign.center),
        const SizedBox(height: 24),
        kBtn('Retry', _load, width: 160),
      ]),
    ),
  );

  Widget _buildPatientsList() => Column(children: [
    Padding(
      padding: const EdgeInsets.all(16),
      child: TextField(
        controller: _searchCtrl,
        style: const TextStyle(color: kTextPrimary),
        decoration: InputDecoration(
          hintText: 'Search patients by name or diagnosis...',
          hintStyle: const TextStyle(color: kTextSecondary),
          prefixIcon: const Icon(Icons.search, color: kTextSecondary),
          filled: true, fillColor: kCard,
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: kBorder)),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: kBorder)),
        ),
      ),
    ),
    if (_filtered.isEmpty)
      Expanded(child: Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        const Icon(Icons.person_search, color: kTextSecondary, size: 60),
        const SizedBox(height: 12),
        Text(_searchCtrl.text.isNotEmpty ? 'No patients found' : 'No patients yet',
            style: const TextStyle(color: kTextSecondary, fontSize: 16)),
      ])))
    else
      Expanded(
        child: RefreshIndicator(
          onRefresh: _load,
          color: kPrimary,
          child: ListView.builder(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            itemCount: _filtered.length,
            itemBuilder: (ctx, i) => _patientCard(_filtered[i], i + 1),
          ),
        ),
      ),
  ]);

  Widget _patientCard(Map<String, dynamic> p, int index) {
    final visits = (p['visitHistory'] as List?) ?? [];
    final latestDx = visits.isNotEmpty ? (visits[0]['dx'] ?? '') : '';
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(14), border: Border.all(color: kBorder)),
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        leading: CircleAvatar(
          backgroundColor: kPrimary.withAlpha(50),
          child: Text((p['name'] ?? '?')[0].toUpperCase(), style: const TextStyle(color: kPrimary, fontWeight: FontWeight.bold)),
        ),
        title: Row(children: [
          Text('#$index  ', style: const TextStyle(color: kTextSecondary, fontWeight: FontWeight.w500, fontSize: 14)),
          Expanded(child: Text(p['name'] ?? 'Unknown', style: const TextStyle(color: kTextPrimary, fontWeight: FontWeight.w600))),
        ]),
        subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${p['gender'] ?? ''} • ${p['age'] ?? ''}', style: const TextStyle(color: kTextSecondary, fontSize: 12)),
          if (latestDx.isNotEmpty) Text('Dx: $latestDx', style: const TextStyle(color: kWarning, fontSize: 12)),
          Row(children: [
            const Icon(Icons.timeline, size: 12, color: kTextSecondary),
            const SizedBox(width: 4),
            Text('${visits.length} visit(s)', style: const TextStyle(color: kTextSecondary, fontSize: 12)),
            if (p['lastScan'] != null || p['aiResults'] != null) ...[
              const SizedBox(width: 8),
              const Icon(Icons.psychology_outlined, size: 12, color: kPrimary),
              const SizedBox(width: 4),
              const Text('Imaging Available', style: TextStyle(color: kPrimary, fontSize: 11, fontWeight: FontWeight.bold)),
            ],
          ]),
        ]),
        trailing: Row(mainAxisSize: MainAxisSize.min, children: [
          IconButton(
            icon: const Icon(Icons.delete, color: kDanger, size: 20),
            onPressed: () => showDialog(context: context, builder: (_) => AlertDialog(
              backgroundColor: kCard,
              title: const Text('Delete?', style: TextStyle(color: kTextPrimary)),
              content: Text('Delete patient ${p['name']}?', style: const TextStyle(color: kTextSecondary)),
              actions: [
                TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
                TextButton(onPressed: () { Navigator.pop(context); _deletePatient(p['_id'].toString()); }, child: const Text('Delete', style: TextStyle(color: kDanger))),
              ],
            )),
          ),
          IconButton(icon: const Icon(Icons.edit, color: kPrimary, size: 20), onPressed: () => Navigator.pushNamed(context, '/patient_detail', arguments: p['_id']?.toString())),
          const Icon(Icons.chevron_right, color: kTextSecondary),
        ]),
        onTap: () => Navigator.pushNamed(context, '/patient_detail', arguments: p['_id']?.toString()),
      ),
    );
  }

  Widget _buildReservations(List<dynamic> items) {
    if (items.isEmpty) {
      return Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        const Icon(Icons.calendar_today, color: kTextSecondary, size: 60),
        const SizedBox(height: 12),
        const Text('No confirmed reservations for today', style: TextStyle(color: kTextSecondary, fontSize: 16)),
        const SizedBox(height: 6),
        Text(_today, style: const TextStyle(color: kPrimary, fontSize: 13)),
      ]));
    }
    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: items.length,
      itemBuilder: (ctx, i) {
        final r = items[i];
        final isConfirmed = r['status'] == 'confirmed';
        return Container(
          margin: const EdgeInsets.only(bottom: 12),
          decoration: BoxDecoration(
            color: kCard,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: kBorder),
            boxShadow: [BoxShadow(color: kPrimary.withAlpha(10), blurRadius: 8)],
          ),
          child: Column(children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Row(children: [
                Container(
                  width: 50, height: 50,
                  decoration: BoxDecoration(color: kPrimary.withAlpha(30), borderRadius: BorderRadius.circular(12)),
                  child: Center(child: Text(r['time'] ?? '--', style: const TextStyle(color: kPrimary, fontWeight: FontWeight.bold, fontSize: 13))),
                ),
                const SizedBox(width: 12),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(r['patientName'] ?? 'Unknown', style: const TextStyle(color: kTextPrimary, fontWeight: FontWeight.w600, fontSize: 15)),
                  if ((r['patientPhone'] ?? '').isNotEmpty) Text('📞 ${r['patientPhone']}', style: const TextStyle(color: kTextSecondary, fontSize: 12)),
                  if ((r['notes'] ?? '').isNotEmpty) Text(r['notes'], style: const TextStyle(color: kTextSecondary, fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
                ])),
                statusBadge(r['status'] ?? 'pending'),
              ]),
            ),
            if (isConfirmed) ...[
              const Divider(height: 1, color: kBorder),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                child: Row(children: [
                  Expanded(child: TextButton.icon(
                    onPressed: () => _postponeReservation(r),
                    icon: const Icon(Icons.timer_outlined, size: 18, color: kWarning),
                    label: const Text('Postpone', style: TextStyle(color: kWarning)),
                  )),
                  Container(width: 1, height: 20, color: kBorder),
                  Expanded(child: TextButton.icon(
                    onPressed: () => _takeReservation(r),
                    icon: const Icon(Icons.play_circle_fill, size: 18, color: kSecondary),
                    label: const Text('Take Now', style: TextStyle(color: kSecondary)),
                  )),
                ]),
              ),
            ],
          ]),
        );
      },
    );
  }

  Widget _buildAICenter() {
    final analyzed = _patients.where((p) => p['aiResults'] != null).toList();
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        _statCard('AI Analysis Status', '${analyzed.length} / ${_patients.length} analyzed', Icons.analytics, kPrimary),
        const SizedBox(height: 20),
        const Text('Recent AI Detections', style: TextStyle(color: kTextPrimary, fontSize: 16, fontWeight: FontWeight.bold)),
        const SizedBox(height: 10),
        if (analyzed.isEmpty)
          const Center(child: Padding(padding: EdgeInsets.all(40), child: Text('No analyzed records yet', style: TextStyle(color: kTextSecondary))))
        else
          ...analyzed.take(10).map((p) => Container(
            margin: const EdgeInsets.only(bottom: 12),
            decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(12), border: Border.all(color: kBorder)),
            child: ListTile(
              title: Text(p['name'] ?? 'Unknown', style: const TextStyle(color: kTextPrimary, fontWeight: FontWeight.bold)),
              subtitle: Text('Last analysis: ${p['aiResults']['analyzedAt'] ?? ''}', style: const TextStyle(color: kTextSecondary, fontSize: 11)),
              trailing: const Icon(Icons.chevron_right, color: kPrimary),
              onTap: () => Navigator.pushNamed(context, '/patient_detail', arguments: p['_id']?.toString()),
            ),
          )),
      ]),
    );
  }

  Widget _statCard(String label, String value, IconData icon, Color color) => Container(
    width: double.infinity,
    padding: const EdgeInsets.all(20),
    decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(16), border: Border.all(color: color.withAlpha(50))),
    child: Row(children: [
      Icon(icon, color: color, size: 30),
      const SizedBox(width: 16),
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: const TextStyle(color: kTextSecondary, fontSize: 13)),
        Text(value, style: TextStyle(color: color, fontSize: 22, fontWeight: FontWeight.bold)),
      ]),
    ]),
  );
}
