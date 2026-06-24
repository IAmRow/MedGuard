import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../utils/app_session.dart';
import '../utils/constants.dart';

class SecretaryDashboardScreen extends StatefulWidget {
  const SecretaryDashboardScreen({super.key});
  @override
  State<SecretaryDashboardScreen> createState() => _SecretaryDashboardScreenState();
}

class _SecretaryDashboardScreenState extends State<SecretaryDashboardScreen> with SingleTickerProviderStateMixin {
  final _api = ApiService();
  late TabController _tabCtrl;

  List<dynamic> _doctors = [];
  List<dynamic> _reservations = [];
  List<dynamic> _portalRequests = [];
  bool _loadingRes = true;
  bool _loadingPortal = true;
  String? _selectedDoctorId;
  String _date = '';

  // New reservation form
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  final _timeCtrl = TextEditingController(text: '10:00');
  String? _editResId;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 2, vsync: this);
    final now = DateTime.now();
    _date = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    _init();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _notesCtrl.dispose();
    _timeCtrl.dispose();
    super.dispose();
  }

  Future<void> _init() async {
    try {
      final docs = await _api.getDoctors();
      if (mounted) {
        setState(() {
          _doctors = docs;
          _selectedDoctorId = docs.isNotEmpty ? docs[0]['_id']?.toString() : null;
        });
      }
      await Future.wait([_loadReservations(), _loadPortalRequests()]);
    } catch (e) {
      if (mounted) setState(() { _loadingRes = false; _loadingPortal = false; });
    }
  }

  Future<void> _loadReservations() async {
    if (_selectedDoctorId == null) { setState(() => _loadingRes = false); return; }
    setState(() => _loadingRes = true);
    try {
      final res = await _api.getReservationsByDoctor(_selectedDoctorId!, _date);
      if (mounted) setState(() { _reservations = res; _loadingRes = false; });
    } catch (_) {
      if (mounted) setState(() { _reservations = []; _loadingRes = false; });
    }
  }

  Future<void> _loadPortalRequests() async {
    setState(() => _loadingPortal = true);
    try {
      final req = await _api.getPendingUnassigned();
      if (mounted) setState(() { _portalRequests = req; _loadingPortal = false; });
    } catch (_) {
      if (mounted) setState(() { _portalRequests = []; _loadingPortal = false; });
    }
  }

  Future<void> _submitReservation() async {
    if (_nameCtrl.text.trim().isEmpty || _selectedDoctorId == null) return;
    setState(() => _submitting = true);
    try {
      final data = {
        'patientName': _nameCtrl.text.trim(),
        'patientPhone': _phoneCtrl.text.trim(),
        'notes': _notesCtrl.text.trim(),
        'time': _timeCtrl.text.trim(),
        'date': _date,
        'doctorId': _selectedDoctorId,
        'status': 'pending',
      };
      if (_editResId != null) {
        await _api.updateReservation(_editResId!, data);
      } else {
        await _api.createReservation(data);
      }
      _nameCtrl.clear(); _phoneCtrl.clear(); _notesCtrl.clear();
      _timeCtrl.text = '10:00'; _editResId = null;
      await _loadReservations();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_editResId != null ? 'Reservation updated!' : 'Reservation created!'), backgroundColor: kSecondary));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: kDanger));
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _assignDoctor(Map<String, dynamic> req, String doctorId) async {
    try {
      await _api.updateReservation(req['_id'].toString(), {
        'status': 'confirmed',
        'doctorId': doctorId,
        'time': 'Awaiting Doctor',
        'notes': '${req['notes'] ?? ''} — Confirmed by Secretary',
      });
      if (req['patientId'] != null) {
        await _api.updatePatient(req['patientId'].toString(), {'doctorId': doctorId, 'status': 'active'});
      }
      await _loadPortalRequests();
      await _loadReservations();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Patient assigned successfully!'), backgroundColor: kSecondary));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e'), backgroundColor: kDanger));
    }
  }

  Future<void> _deleteReservation(String id) async {
    try {
      await _api.deleteReservation(id);
      await _loadReservations();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Delete failed: $e'), backgroundColor: kDanger));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kBg,
      appBar: AppBar(
        backgroundColor: kCard,
        foregroundColor: kTextPrimary,
        title: const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Secretary Dashboard', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          Text('Manage reservations & patients', style: TextStyle(fontSize: 11, color: kTextSecondary)),
        ]),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _init),
          IconButton(icon: const Icon(Icons.logout), onPressed: () async {
            final nav = Navigator.of(context);
            await AppSession.clear();
            nav.pushReplacementNamed('/login');
          }),
        ],
        bottom: TabBar(
          controller: _tabCtrl,
          indicatorColor: kSecondary,
          labelColor: kSecondary,
          unselectedLabelColor: kTextSecondary,
          tabs: [
            const Tab(icon: Icon(Icons.calendar_month), text: 'Reservations'),
            Tab(
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon(Icons.notification_important, size: 18),
                const SizedBox(width: 4),
                Text('Requests (${_portalRequests.length})'),
              ]),
            ),
          ],
        ),
      ),
      body: TabBarView(controller: _tabCtrl, children: [
        _buildReservationsTab(),
        _buildPortalRequestsTab(),
      ]),
    );
  }

  Widget _buildReservationsTab() => Column(children: [
    // Controls row
    Container(
      color: kCard,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Row(children: [
        // Doctor picker
        if (_doctors.isNotEmpty) Expanded(
          child: DropdownButtonFormField<String>(
            initialValue: _selectedDoctorId,
            dropdownColor: kCard,
            style: const TextStyle(color: kTextPrimary),
            decoration: InputDecoration(
              labelText: 'Doctor',
              labelStyle: const TextStyle(color: kTextSecondary),
              filled: true, fillColor: kBg,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: kBorder)),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: kBorder)),
              contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            ),
            items: _doctors.map((d) => DropdownMenuItem<String>(
              value: d['_id']?.toString(),
              child: Text(d['name'] ?? d['username'] ?? '?'),
            )).toList(),
            onChanged: (v) { setState(() => _selectedDoctorId = v); _loadReservations(); },
          ),
        ),
        const SizedBox(width: 12),
        // Date picker
        Expanded(
          child: InkWell(
            onTap: () async {
              final picked = await showDatePicker(context: context, initialDate: DateTime.now(), firstDate: DateTime(2020), lastDate: DateTime(2030));
              if (picked != null) {
                setState(() => _date = '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}');
                _loadReservations();
              }
            },
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(color: kBg, borderRadius: BorderRadius.circular(8), border: Border.all(color: kBorder)),
              child: Row(children: [
                const Icon(Icons.calendar_today, size: 16, color: kTextSecondary),
                const SizedBox(width: 8),
                Text(_date, style: const TextStyle(color: kTextPrimary, fontSize: 13)),
              ]),
            ),
          ),
        ),
      ]),
    ),

    Expanded(child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      // Reservations list
      Expanded(
        flex: 3,
        child: _loadingRes
            ? const Center(child: CircularProgressIndicator(color: kSecondary))
            : _reservations.isEmpty
                ? _emptyState(Icons.calendar_today, 'No reservations for this date')
                : RefreshIndicator(
                    onRefresh: _loadReservations,
                    color: kSecondary,
                    child: ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: _reservations.length,
                      itemBuilder: (ctx, i) => _reservationCard(_reservations[i]),
                    ),
                  ),
      ),

      // Add/Edit form
      Container(
        width: 280,
        decoration: const BoxDecoration(color: kCard, border: Border(left: BorderSide(color: kBorder))),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_editResId != null ? '✏️ Edit Booking' : '➕ New Booking',
                style: const TextStyle(color: kTextPrimary, fontSize: 16, fontWeight: FontWeight.bold)),
            if (_editResId != null) TextButton(
              onPressed: () => setState(() { _editResId = null; _nameCtrl.clear(); _phoneCtrl.clear(); _notesCtrl.clear(); _timeCtrl.text = '10:00'; }),
              child: const Text('Cancel', style: TextStyle(color: kTextSecondary)),
            ),
            const SizedBox(height: 12),
            kInput(_nameCtrl, 'Patient Name'),
            const SizedBox(height: 10),
            kInput(_phoneCtrl, 'Phone Number'),
            const SizedBox(height: 10),
            kInput(_timeCtrl, 'Time (HH:MM)'),
            const SizedBox(height: 10),
            kInput(_notesCtrl, 'Notes / Reason', maxLines: 3),
            const SizedBox(height: 16),
            kBtn(_editResId != null ? 'Update' : 'Create Reservation', _submitReservation, color: kSecondary, loading: _submitting),
          ]),
        ),
      ),
    ])),
  ]);

  Widget _reservationCard(Map<String, dynamic> r) => Container(
    margin: const EdgeInsets.only(bottom: 12),
    decoration: BoxDecoration(
      color: kCard,
      borderRadius: BorderRadius.circular(12),
      border: Border(left: BorderSide(color: r['status'] == 'confirmed' ? kSecondary : kWarning, width: 4)),
    ),
    child: Padding(
      padding: const EdgeInsets.all(14),
      child: Row(children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(r['patientName'] ?? 'Unknown', style: const TextStyle(color: kTextPrimary, fontWeight: FontWeight.w600, fontSize: 15)),
          if ((r['patientPhone'] ?? '').isNotEmpty) Text('📞 ${r['patientPhone']}', style: const TextStyle(color: kTextSecondary, fontSize: 12)),
          if ((r['notes'] ?? '').isNotEmpty) Text(r['notes'], style: const TextStyle(color: kTextSecondary, fontSize: 12), maxLines: 2, overflow: TextOverflow.ellipsis),
          const SizedBox(height: 6),
          statusBadge(r['status'] ?? 'pending'),
        ])),
        Column(children: [
          Text(r['time'] ?? '--', style: const TextStyle(color: kPrimary, fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 8),
          Row(children: [
            GestureDetector(
              onTap: () {
                setState(() {
                  _editResId = r['_id']?.toString();
                  _nameCtrl.text = r['patientName'] ?? '';
                  _phoneCtrl.text = r['patientPhone'] ?? '';
                  _notesCtrl.text = r['notes'] ?? '';
                  _timeCtrl.text = r['time'] ?? '10:00';
                });
              },
              child: Container(padding: const EdgeInsets.all(6), decoration: BoxDecoration(color: kPrimary.withAlpha(30), borderRadius: BorderRadius.circular(6)), child: const Icon(Icons.edit, size: 16, color: kPrimary)),
            ),
            const SizedBox(width: 8),
            GestureDetector(
              onTap: () => showDialog(context: context, builder: (_) => AlertDialog(
                backgroundColor: kCard,
                title: const Text('Delete?', style: TextStyle(color: kTextPrimary)),
                content: Text('Delete reservation for ${r['patientName']}?', style: const TextStyle(color: kTextSecondary)),
                actions: [
                  TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
                  TextButton(onPressed: () { Navigator.pop(context); _deleteReservation(r['_id'].toString()); }, child: const Text('Delete', style: TextStyle(color: kDanger))),
                ],
              )),
              child: Container(padding: const EdgeInsets.all(6), decoration: BoxDecoration(color: kDanger.withAlpha(30), borderRadius: BorderRadius.circular(6)), child: const Icon(Icons.delete, size: 16, color: kDanger)),
            ),
          ]),
        ]),
      ]),
    ),
  );

  Widget _buildPortalRequestsTab() {
    if (_loadingPortal) return const Center(child: CircularProgressIndicator(color: kSecondary));
    if (_portalRequests.isEmpty) {
      return _emptyState(Icons.notifications_none, 'No new patient registration requests');
    }
    return RefreshIndicator(
      onRefresh: _loadPortalRequests,
      color: kSecondary,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _portalRequests.length,
        itemBuilder: (ctx, i) {
          final r = _portalRequests[i];
          return Container(
            margin: const EdgeInsets.only(bottom: 14),
            decoration: BoxDecoration(
              color: kCard,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: kSecondary.withAlpha(80)),
            ),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  const Icon(Icons.person_add, color: kSecondary, size: 20),
                  const SizedBox(width: 8),
                  Text(r['patientName'] ?? 'Unknown', style: const TextStyle(color: kTextPrimary, fontWeight: FontWeight.bold, fontSize: 15)),
                ]),
                if ((r['patientPhone'] ?? '').isNotEmpty) Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text('📞 ${r['patientPhone']}', style: const TextStyle(color: kTextSecondary, fontSize: 13)),
                ),
                if ((r['notes'] ?? '').isNotEmpty) Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(r['notes'], style: const TextStyle(color: kTextSecondary, fontSize: 12)),
                ),
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text('Registered: ${r['createdAt'] ?? ''}', style: const TextStyle(color: kTextSecondary, fontSize: 11)),
                ),
                const SizedBox(height: 12),
                const Text('Assign to Doctor:', style: TextStyle(color: kTextSecondary, fontSize: 12)),
                const SizedBox(height: 8),
                if (_doctors.isEmpty)
                  const Text('No doctors available', style: TextStyle(color: kDanger))
                else
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: _doctors.map((d) => ElevatedButton(
                      onPressed: () => _assignDoctor(r, d['_id'].toString()),
                      style: ElevatedButton.styleFrom(backgroundColor: kSecondary, foregroundColor: Colors.white, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8))),
                      child: Text(d['name'] ?? d['username'] ?? '?', style: const TextStyle(fontSize: 12)),
                    )).toList(),
                  ),
              ]),
            ),
          );
        },
      ),
    );
  }

  Widget _emptyState(IconData icon, String msg) => Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
    Icon(icon, color: kTextSecondary, size: 60),
    const SizedBox(height: 12),
    Text(msg, style: const TextStyle(color: kTextSecondary, fontSize: 15), textAlign: TextAlign.center),
  ]));
}
