import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../utils/app_session.dart';
import '../utils/constants.dart';

class PatientPortalScreen extends StatefulWidget {
  const PatientPortalScreen({super.key});
  @override
  State<PatientPortalScreen> createState() => _PatientPortalScreenState();
}

class _PatientPortalScreenState extends State<PatientPortalScreen> {
  final _api = ApiService();
  Map<String, dynamic>? _patient;
  List<dynamic> _reservations = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final userId = AppSession.userId;
      final username = AppSession.username;

      // Search patient by userId first, then by username
      Map<String, dynamic>? patient;
      try {
        final byId = await _api.searchPatients(userId, type: 'userId');
        final results = byId['results'] as List? ?? [];
        if (results.isNotEmpty) patient = results[0];
      } catch (_) {}

      if (patient == null) {
        try {
          final byName = await _api.searchPatients(username, type: 'name');
          final results = byName['results'] as List? ?? [];
          if (results.isNotEmpty) patient = results[0];
        } catch (_) {}
      }

      if (patient == null) {
        // Try getting all patients and find matching userId
        try {
          final all = await _api.getPatients(includePending: true);
          patient = all.firstWhere(
            (p) => p['userId']?.toString() == userId || (p['name'] ?? '').toLowerCase() == username.toLowerCase(),
            orElse: () => null,
          );
        } catch (_) {}
      }

      if (patient != null) {
        // Get full patient detail
        try {
          final full = await _api.getPatient(patient['_id'].toString());
          patient = full;
        } catch (_) {}

        // Get reservations
        List<dynamic> res = [];
        try {
          res = await _api.getReservationsByPatient(patient!['_id'].toString(), patient['name'] ?? '');
        } catch (_) {}

        if (mounted) setState(() { _patient = patient; _reservations = res; _loading = false; });
      } else {
        if (mounted) setState(() { _loading = false; _error = 'No medical record found linked to your account.\nPlease contact your doctor or secretary.'; });
      }
    } catch (e) {
      if (mounted) setState(() { _loading = false; _error = 'Failed to load your data. Please check your connection.'; });
    }
  }

  String _imgUrl(String? filename) {
    if (filename == null || filename.isEmpty) return '';
    return '${ApiService.baseUrl}/uploads/$filename';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kBg,
      appBar: AppBar(
        backgroundColor: kCard,
        foregroundColor: kTextPrimary,
        title: const Text('Patient Portal', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _load),
          IconButton(icon: const Icon(Icons.logout), onPressed: () async {
            final nav = Navigator.of(context);
            await AppSession.clear();
            nav.pushReplacementNamed('/login');
          }),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _showBookingDialog,
        backgroundColor: kPrimary,
        icon: const Icon(Icons.add_task),
        label: const Text('Book Appointment'),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: kPrimary))
          : _error != null
              ? _buildError()
              : _buildPortal(),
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

  Widget _buildPortal() {
    final p = _patient!;
    final visits = (p['visitHistory'] as List?) ?? [];
    final comorbidities = (p['comorbidities'] as List?) ?? [];
    final aiResults = p['aiResults'] as Map<String, dynamic>?;

    return RefreshIndicator(
      onRefresh: _load,
      color: kPrimary,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          // ─── Patient Header Banner ─────────────────────────────
          Container(
            width: double.infinity,
            decoration: const BoxDecoration(
              gradient: LinearGradient(colors: [kPrimary, Color(0xFF8B5CF6)], begin: Alignment.topLeft, end: Alignment.bottomRight),
            ),
            padding: const EdgeInsets.all(24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CircleAvatar(
                radius: 36,
                backgroundColor: Colors.white.withAlpha(40),
                child: Text((p['name'] ?? '?')[0].toUpperCase(), style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold)),
              ),
              const SizedBox(height: 12),
              Text(p['name'] ?? 'Unknown', style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.bold)),
              const SizedBox(height: 4),
              Text('${p['gender'] ?? ''} • ${p['age'] ?? ''}', style: const TextStyle(color: Colors.white70, fontSize: 14)),
              if ((p['phone'] ?? '').isNotEmpty)
                Text('📞 ${p['phone']}', style: const TextStyle(color: Colors.white70, fontSize: 13)),
              const SizedBox(height: 12),
              Row(children: [
                statusBadge(p['status'] ?? 'active'),
                const SizedBox(width: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: Colors.white.withAlpha(30), borderRadius: BorderRadius.circular(20)),
                  child: Text('${visits.length} Visit(s)', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold)),
                ),
              ]),
            ]),
          ),

          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [

              // ─── Upcoming Reservations ────────────────────────
              if (_reservations.isNotEmpty) ...[
                _sectionHeader('📅 My Appointments', kPrimary),
                ..._reservations.take(5).map((r) => Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: kCard,
                    borderRadius: BorderRadius.circular(12),
                    border: Border(left: BorderSide(color: r['status'] == 'confirmed' ? kSecondary : kWarning, width: 4)),
                  ),
                  child: Row(children: [
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(r['date'] ?? '', style: const TextStyle(color: kTextPrimary, fontWeight: FontWeight.w600)),
                      Text('🕐 ${r['time'] ?? '--'}', style: const TextStyle(color: kTextSecondary, fontSize: 13)),
                      if ((r['notes'] ?? '').isNotEmpty) Text(r['notes'], style: const TextStyle(color: kTextSecondary, fontSize: 12)),
                    ])),
                    statusBadge(r['status'] ?? 'pending'),
                  ]),
                )),
                const SizedBox(height: 20),
              ],

              // ─── Comorbidities ────────────────────────────────
              if (comorbidities.isNotEmpty) ...[
                _sectionHeader('🏥 Medical Conditions', kWarning),
                Wrap(spacing: 8, runSpacing: 8, children: comorbidities.map((c) => Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(color: kWarning.withAlpha(30), borderRadius: BorderRadius.circular(20), border: Border.all(color: kWarning.withAlpha(80))),
                  child: Text(c.toString(), style: const TextStyle(color: kWarning, fontSize: 13)),
                )).toList()),
                const SizedBox(height: 20),
              ],

              // ─── Doctor Notes ─────────────────────────────────
              if ((p['doctorNotes'] ?? '').isNotEmpty) ...[
                _sectionHeader('📝 Doctor Notes', kPrimary),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(12), border: Border.all(color: kBorder)),
                  child: Text(p['doctorNotes'], style: const TextStyle(color: kTextPrimary, fontSize: 14, height: 1.6)),
                ),
                const SizedBox(height: 20),
              ],

              // ─── Visit History ────────────────────────────────
              if (visits.isNotEmpty) ...[
                _sectionHeader('🗂️ Visit History (${visits.length})', kSecondary),
                ...visits.map((v) => Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(12), border: Border.all(color: kBorder)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      const Icon(Icons.calendar_month, color: kPrimary, size: 16),
                      const SizedBox(width: 6),
                      Text(v['date'] ?? '', style: const TextStyle(color: kPrimary, fontWeight: FontWeight.bold, fontSize: 13)),
                    ]),
                    if ((v['dx'] ?? v['diagnosis'] ?? '').isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                        decoration: BoxDecoration(color: kWarning.withAlpha(30), borderRadius: BorderRadius.circular(8), border: const Border(left: BorderSide(color: kWarning, width: 3))),
                        child: Text('Dx: ${v['dx'] ?? v['diagnosis']}', style: const TextStyle(color: kWarning, fontWeight: FontWeight.w600, fontSize: 13)),
                      ),
                    ],
                    if ((v['complaints'] ?? '').isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text('Complaints: ${v['complaints']}', style: const TextStyle(color: kTextSecondary, fontSize: 13)),
                    ],
                    if ((v['treatment'] ?? '').isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text('Treatment: ${v['treatment']}', style: const TextStyle(color: kTextSecondary, fontSize: 13)),
                    ],
                  ]),
                )),
                const SizedBox(height: 20),
              ],

              // ─── CT / AI Results ──────────────────────────────
              if (p['lastScan'] != null || aiResults != null) ...[
                _sectionHeader('🧠 AI Analysis Results', const Color(0xFF8B5CF6)),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: kCard,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFF8B5CF6).withAlpha(80)),
                  ),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (aiResults?['resultEnsembleImage'] != null) ...[
                      _imagePreview(aiResults!['resultEnsembleImage'], 'AI Analysis (Ensemble)'),
                      const SizedBox(height: 12),
                    ],
                    if (aiResults?['findings'] != null) ...[
                      const Text('Findings:', style: TextStyle(color: kTextSecondary, fontSize: 12, fontWeight: FontWeight.bold)),
                      const SizedBox(height: 4),
                      Text(aiResults!['findings'], style: const TextStyle(color: kTextPrimary, fontSize: 13, height: 1.5)),
                      const SizedBox(height: 12),
                    ],
                    if (aiResults?['summary'] != null) ...[
                      Text('Max Confidence: ${((aiResults!['summary']?['max_confidence_ensemble'] ?? 0) * 100).toStringAsFixed(1)}%', 
                          style: const TextStyle(color: Color(0xFF8B5CF6), fontWeight: FontWeight.bold, fontSize: 13)),
                    ],
                    if (p['lastScan'] != null) ...[
                      const SizedBox(height: 12),
                      const Text('Full imaging data available with your physician.', style: TextStyle(color: kTextSecondary, fontSize: 12)),
                    ],
                  ]),
                ),
              ],

              if (visits.isEmpty && _reservations.isEmpty)
                const Center(child: Padding(
                  padding: EdgeInsets.symmetric(vertical: 40),
                  child: Column(children: [
                    Icon(Icons.inbox, color: kTextSecondary, size: 60),
                    SizedBox(height: 12),
                    Text('No medical records yet', style: TextStyle(color: kTextSecondary, fontSize: 16)),
                    SizedBox(height: 8),
                    Text('Your visit history will appear here', style: TextStyle(color: kTextSecondary, fontSize: 13)),
                  ]),
                )),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _sectionHeader(String title, Color color) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Row(children: [
      Container(width: 4, height: 20, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(2))),
      const SizedBox(width: 10),
      Text(title, style: TextStyle(color: color, fontSize: 16, fontWeight: FontWeight.bold)),
    ]),
  );

  Widget _imagePreview(String? filename, String title) {
    final url = _imgUrl(filename);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(title, style: const TextStyle(color: kTextSecondary, fontSize: 11, fontWeight: FontWeight.bold)),
      const SizedBox(height: 4),
      ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: Container(
          color: kCard,
          child: Image.network(
            url,
            fit: BoxFit.cover,
            loadingBuilder: (ctx, child, loading) {
              if (loading == null) return child;
              return const AspectRatio(aspectRatio: 1.5, child: Center(child: CircularProgressIndicator(strokeWidth: 2)));
            },
            errorBuilder: (ctx, e, s) => const AspectRatio(aspectRatio: 1.5, child: Center(child: Icon(Icons.broken_image, color: kTextSecondary))),
          ),
        ),
      ),
    ]);
  }

  void _showBookingDialog() {
    final notesC = TextEditingController();
    final dateC = TextEditingController(text: '${DateTime.now().year}-${DateTime.now().month.toString().padLeft(2, '0')}-${DateTime.now().day.toString().padLeft(2, '0')}');

    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      backgroundColor: kCard,
      title: const Text('Request Appointment', style: TextStyle(color: kTextPrimary)),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        const Text('Select a preferred date and add notes for the secretary.', style: TextStyle(color: kTextSecondary, fontSize: 12)),
        const SizedBox(height: 16),
        InkWell(
          onTap: () async {
            final picked = await showDatePicker(context: context, initialDate: DateTime.now(), firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 90)));
            if (picked != null) setDlg(() => dateC.text = '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}');
          },
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: kBg, borderRadius: BorderRadius.circular(8), border: Border.all(color: kBorder)),
            child: Row(children: [const Icon(Icons.calendar_today, size: 16, color: kPrimary), const SizedBox(width: 8), Text(dateC.text, style: const TextStyle(color: kTextPrimary))]),
          ),
        ),
        const SizedBox(height: 12),
        kInput(notesC, 'Reason for visit / symptoms', maxLines: 3),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        ElevatedButton(
          onPressed: () async {
            try {
              await _api.createReservation({
                'patientId': _patient?['_id'],
                'patientName': _patient?['name'],
                'patientPhone': _patient?['phone'],
                'date': dateC.text,
                'notes': notesC.text.trim(),
                'status': 'pending',
                'time': 'Awaiting Assignment',
                '_source': 'patient_portal',
              });
              if (ctx.mounted) Navigator.pop(ctx);
              _load();
              if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Request sent to secretary!'), backgroundColor: kSecondary));
            } catch (e) {
              if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Failed: $e'), backgroundColor: kDanger));
            }
          },
          child: const Text('Send Request'),
        ),
      ],
    )));
  }
}
