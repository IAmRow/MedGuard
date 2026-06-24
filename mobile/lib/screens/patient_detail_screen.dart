import 'dart:async';
import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../utils/app_session.dart';
import '../utils/constants.dart';
import 'package:file_picker/file_picker.dart';
import '../utils/folder_picker.dart';

class DicomViewerWidget extends StatefulWidget {
  final Map<String, dynamic> aiResults;
  final String patientId;

  const DicomViewerWidget({super.key, required this.aiResults, required this.patientId});

  @override
  State<DicomViewerWidget> createState() => _DicomViewerWidgetState();
}

class _DicomViewerWidgetState extends State<DicomViewerWidget> {
  int _currentFrame = 0;

  @override
  Widget build(BuildContext context) {
    final slices = widget.aiResults['dicomSlices'] as List? ?? [];
    final totalSlices = slices.isNotEmpty ? slices.length : 1;
    final summary = widget.aiResults['dicomSummary'] as Map<String, dynamic>? ?? {};

    final currentSlice = (slices.isNotEmpty && _currentFrame < slices.length)
        ? slices[_currentFrame] as Map<String, dynamic>?
        : null;
    final hasDetection = currentSlice?['hasDetection'] == true;
    final frameUrl = '${ApiService.baseUrl}/ai/dicom-frame/${widget.patientId}/$_currentFrame';

    final cancerPct = (summary['cancerPercentage'] ?? 0).toDouble();
    final totalNodules = summary['totalNodules'] ?? 0;
    final slicesWithDet = summary['slicesWithDetection'] ?? 0;
    final maxConf = ((summary['maxConfidenceOverall'] ?? 0) * 100).toDouble();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Header
        Row(children: [
          const Text('\u{1f52c}', style: TextStyle(fontSize: 22)),
          const SizedBox(width: 8),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('DICOM Slice Viewer', style: TextStyle(color: kTextPrimary, fontSize: 16, fontWeight: FontWeight.w700)),
            Text('$totalSlices slices \u00b7 swipe slider to navigate', style: const TextStyle(color: kTextSecondary, fontSize: 12)),
          ])),
        ]),
        const SizedBox(height: 12),

        // Frame viewer
        Container(
          width: double.infinity,
          height: 350,
          decoration: BoxDecoration(
            color: Colors.black,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: hasDetection ? Colors.redAccent : const Color(0xFF334155), width: 2),
            boxShadow: hasDetection ? [BoxShadow(color: Colors.redAccent.withOpacity(0.3), blurRadius: 16)] : [],
          ),
          child: Stack(
            children: [
              Center(
                child: Image.network(
                  frameUrl,
                  fit: BoxFit.contain,
                  gaplessPlayback: true,
                  loadingBuilder: (ctx, child, progress) {
                    if (progress == null) return child;
                    return const Center(child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF6366F1)));
                  },
                  errorBuilder: (ctx, err, st) => const Center(
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Icon(Icons.broken_image, color: kTextSecondary, size: 40),
                      SizedBox(height: 8),
                      Text('Frame unavailable', style: TextStyle(color: kTextSecondary, fontSize: 12)),
                    ]),
                  ),
                ),
              ),
              Positioned(
                top: 10, left: 10,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: Colors.black87, borderRadius: BorderRadius.circular(12)),
                  child: Text('Frame ${_currentFrame + 1} / $totalSlices', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600)),
                ),
              ),
              if (hasDetection)
                Positioned(
                  top: 10, right: 10,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(color: Colors.redAccent.withOpacity(0.9), borderRadius: BorderRadius.circular(12)),
                    child: Text('\u26a0\ufe0f ${currentSlice?['noduleCount'] ?? 1} Nodule(s)', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12)),
                  ),
                ),
            ],
          ),
        ),

        // Slider
        const SizedBox(height: 8),
        Row(children: [
          const Text('1', style: TextStyle(color: kTextSecondary, fontSize: 11)),
          Expanded(
            child: Slider(
              value: _currentFrame.toDouble(),
              min: 0,
              max: (totalSlices > 1 ? totalSlices - 1 : 0).toDouble(),
              divisions: totalSlices > 1 ? totalSlices - 1 : 1,
              onChanged: (val) => setState(() => _currentFrame = val.toInt()),
              activeColor: const Color(0xFF6366F1),
            ),
          ),
          Text('$totalSlices', style: const TextStyle(color: kTextSecondary, fontSize: 11)),
        ]),

        // Navigation buttons
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            _navBtn(Icons.first_page, () => setState(() => _currentFrame = 0)),
            _navBtn(Icons.fast_rewind, () => setState(() => _currentFrame = (_currentFrame - 10).clamp(0, totalSlices - 1).toInt())),
            _navBtn(Icons.skip_previous, () => setState(() => _currentFrame = (_currentFrame - 1).clamp(0, totalSlices - 1).toInt())),
            _navBtn(Icons.skip_next, () => setState(() => _currentFrame = (_currentFrame + 1).clamp(0, totalSlices - 1).toInt())),
            _navBtn(Icons.fast_forward, () => setState(() => _currentFrame = (_currentFrame + 10).clamp(0, totalSlices - 1).toInt())),
            _navBtn(Icons.last_page, () => setState(() => _currentFrame = totalSlices - 1)),
          ],
        ),

        // Stats Grid
        const SizedBox(height: 16),
        Row(children: [
          Expanded(child: _statCard('\u{1f5bc}\ufe0f', 'Frame', '${_currentFrame + 1}/$totalSlices',
            hasDetection ? '\u26a0\ufe0f Detection' : '\u2705 Clear',
            hasDetection ? Colors.redAccent : Colors.greenAccent)),
          const SizedBox(width: 8),
          Expanded(child: _statCard('\u{1f4ca}', 'Cancer', '${cancerPct.toStringAsFixed(1)}%',
            '$slicesWithDet / $totalSlices',
            cancerPct > 20 ? Colors.redAccent : cancerPct > 5 ? Colors.orange : Colors.greenAccent)),
          const SizedBox(width: 8),
          Expanded(child: _statCard('\u{1f3af}', 'Max Conf', '${maxConf.toStringAsFixed(1)}%',
            'Overall',
            maxConf > 70 ? Colors.redAccent : Colors.orange)),
        ]),

        // Clinical notice
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: Colors.orange.withOpacity(0.1),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: Colors.orange.withOpacity(0.3)),
          ),
          child: const Text(
            '\u2695\ufe0f Clinical Notice: This AI analysis is for diagnostic assistance only.',
            style: TextStyle(color: Colors.orange, fontSize: 11),
          ),
        ),

        const SizedBox(height: 24),
        const Text('📍 Frame Detections', style: TextStyle(color: kTextPrimary, fontSize: 16, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        if (currentSlice == null || !hasDetection)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(8), border: Border.all(color: kBorder)),
            child: const Center(child: Text('✅ No nodules detected in this slice', style: TextStyle(color: kTextSecondary, fontSize: 13))),
          )
        else ...[
          ...((currentSlice['detections3d'] as List? ?? []).map((d) => DetectionItemWidget(detection: Map<String, dynamic>.from(d)..['model'] = '3D'))),
          ...((currentSlice['detections25d'] as List? ?? []).map((d) => DetectionItemWidget(detection: Map<String, dynamic>.from(d)..['model'] = '2.5D'))),
          ...((currentSlice['detections2d'] as List? ?? []).map((d) => DetectionItemWidget(detection: Map<String, dynamic>.from(d)..['model'] = '2D'))),
        ],
      ],
    );
  }

  Widget _navBtn(IconData icon, VoidCallback onPressed) => IconButton(
    icon: Icon(icon, size: 22),
    color: const Color(0xFF6366F1),
    onPressed: onPressed,
    splashRadius: 20,
  );

  Widget _statCard(String emoji, String label, String value, String sub, Color color) => Container(
    padding: const EdgeInsets.all(10),
    decoration: BoxDecoration(
      color: kCard,
      borderRadius: BorderRadius.circular(10),
      border: Border.all(color: color.withOpacity(0.3)),
    ),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(emoji, style: const TextStyle(fontSize: 18)),
      const SizedBox(height: 4),
      Text(label, style: const TextStyle(color: kTextSecondary, fontSize: 10, fontWeight: FontWeight.bold)),
      Text(value, style: TextStyle(color: color, fontSize: 16, fontWeight: FontWeight.w800)),
      Text(sub, style: const TextStyle(color: kTextSecondary, fontSize: 10)),
    ]),
  );
}

class PatientDetailScreen extends StatefulWidget {
  final String patientId;
  const PatientDetailScreen({super.key, required this.patientId});
  @override
  State<PatientDetailScreen> createState() => _PatientDetailScreenState();
}

class _PatientDetailScreenState extends State<PatientDetailScreen> with SingleTickerProviderStateMixin {
  final _api = ApiService();
  Map<String, dynamic>? _patient;
  bool _loading = true;
  String? _error;
  late TabController _tabCtrl;

  // Add visit form
  final _dxCtrl = TextEditingController();
  final _complaintsCtrl = TextEditingController();
  final _treatmentCtrl = TextEditingController();
  final _followUpCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  bool _addingVisit = false;
  bool _showVisitForm = false;
  String _visitDate = '';

  // AI analysis progress
  Map<String, dynamic>? _aiProgress;
  Timer? _progressTimer;
  bool _aiAnalyzing = false;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 3, vsync: this);
    final now = DateTime.now();
    _visitDate = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    _loadPatient();
  }

  @override
  void dispose() {
    _stopProgressPolling();
    _tabCtrl.dispose();
    _dxCtrl.dispose(); _complaintsCtrl.dispose(); _treatmentCtrl.dispose();
    _followUpCtrl.dispose(); _notesCtrl.dispose();
    super.dispose();
  }

  void _startProgressPolling() {
    _progressTimer?.cancel();
    _progressTimer = Timer.periodic(const Duration(seconds: 1), (timer) async {
      try {
        final progress = await _api.getAiProgress(widget.patientId);
        if (mounted) {
          setState(() {
            _aiProgress = progress;
          });
        }
        if (progress['status'] == 'completed' || progress['status'] == 'failed') {
          _stopProgressPolling();
          _loadPatient(showSpinner: false);
          if (mounted) {
            setState(() {
              _aiAnalyzing = false;
            });
          }
        }
      } catch (e) {
        // Silent fail on polling errors
      }
    });
  }

  void _stopProgressPolling() {
    _progressTimer?.cancel();
    _progressTimer = null;
  }

  Future<void> _loadPatient({bool showSpinner = true}) async {
    if (showSpinner) {
      setState(() { _loading = true; _error = null; });
    }
    try {
      final p = await _api.getPatient(widget.patientId);
      if (mounted) {
        setState(() {
          _patient = p;
          _loading = false;
          
          final progress = p['aiProgress'] as Map<String, dynamic>?;
          if (progress != null) {
            _aiProgress = progress;
            if (progress['status'] == 'processing') {
              _aiAnalyzing = true;
              _startProgressPolling();
            } else if (progress['status'] == 'completed' || progress['status'] == 'failed') {
              _aiAnalyzing = false;
              _stopProgressPolling();
            }
          }
        });
      }
    } catch (e) {
      if (mounted) setState(() { _error = e.toString().replaceAll('Exception: ', ''); _loading = false; });
    }
  }

  Future<void> _addVisit() async {
    if (_dxCtrl.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Diagnosis is required'), backgroundColor: kDanger));
      return;
    }
    setState(() => _addingVisit = true);
    try {
      final visits = List<dynamic>.from(_patient?['visitHistory'] ?? []);
      visits.insert(0, {
        'date': _visitDate,
        'dx': _dxCtrl.text.trim(),
        'complaints': _complaintsCtrl.text.trim(),
        'treatment': _treatmentCtrl.text.trim(),
        'followUpNotes': _followUpCtrl.text.trim(),
      });
      await _api.updatePatient(widget.patientId, {
        'visitHistory': visits,
        'doctorNotes': _notesCtrl.text.trim().isNotEmpty ? _notesCtrl.text.trim() : _patient?['doctorNotes'],
      });
      _dxCtrl.clear(); _complaintsCtrl.clear(); _treatmentCtrl.clear(); _followUpCtrl.clear();
      setState(() => _showVisitForm = false);
      await _loadPatient();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Visit added successfully!'), backgroundColor: kSecondary));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Failed: $e'), backgroundColor: kDanger));
    } finally {
      if (mounted) setState(() => _addingVisit = false);
    }
  }

  Future<void> _updateNotes() async {
    try {
      await _api.updatePatient(widget.patientId, {'doctorNotes': _notesCtrl.text.trim()});
      await _loadPatient();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Notes saved!'), backgroundColor: kSecondary));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Save failed: $e'), backgroundColor: kDanger));
    }
  }

  Future<void> _deletePatient() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: kCard,
        title: const Text('Delete Patient', style: TextStyle(color: kDanger)),
        content: const Text('Are you sure you want to permanently delete this patient? This action cannot be undone.', style: TextStyle(color: kTextPrimary)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: kDanger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirm != true) return;

    setState(() => _loading = true);
    try {
      await _api.deletePatient(widget.patientId);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Patient deleted successfully'), backgroundColor: kSecondary));
        Navigator.pop(context, true); // Pop and optionally return true to indicate deletion
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Delete failed: $e'), backgroundColor: kDanger));
        setState(() => _loading = false);
      }
    }
  }

  String _imgUrl(String? filename) {
    if (filename == null || filename.isEmpty) return '';
    return '${ApiService.baseUrl}/uploads/$filename';
  }

  Future<void> _runAI() async {
    setState(() {
      _aiAnalyzing = true;
      _aiProgress = {'current': 0, 'total': 0, 'status': 'processing'};
    });
    _startProgressPolling();

    try {
      await _api.runAiAnalysis(widget.patientId);
      await _loadPatient(showSpinner: false);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('AI Analysis started!'), backgroundColor: kSecondary));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Analysis failed: $e'), backgroundColor: kDanger));
      _stopProgressPolling();
      if (mounted) {
        setState(() {
          _aiAnalyzing = false;
        });
      }
    }
  }

  String _formatDate(String? d) {
    if (d == null || d.isEmpty) return 'N/A';
    try {
      final dt = DateTime.parse(d);
      return '${dt.day}/${dt.month}/${dt.year}';
    } catch (_) { return d; }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Scaffold(backgroundColor: kBg, body: Center(child: CircularProgressIndicator(color: kPrimary)));
    if (_error != null) {
      return Scaffold(backgroundColor: kBg, appBar: AppBar(backgroundColor: kCard, foregroundColor: kTextPrimary, title: const Text('Patient Detail')),
        body: Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          const Icon(Icons.error_outline, color: kDanger, size: 60),
          const SizedBox(height: 16),
          Text(_error!, style: const TextStyle(color: kTextSecondary), textAlign: TextAlign.center),
          const SizedBox(height: 24),
          kBtn('Retry', _loadPatient, width: 160),
        ])));
    }

    final p = _patient!;
    final visits = (p['visitHistory'] as List?) ?? [];
    final comorbidities = (p['comorbidities'] as List?) ?? [];
    final role = AppSession.userRole;
    final isDoctor = role == 'doctor' || role == 'admin';

    return Scaffold(
      backgroundColor: kBg,
      appBar: AppBar(
        backgroundColor: kCard,
        foregroundColor: kTextPrimary,
        title: Text(p['name'] ?? 'Patient Detail', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadPatient),
          if (isDoctor) IconButton(
            icon: const Icon(Icons.delete, color: kDanger),
            tooltip: 'Delete Patient',
            onPressed: _deletePatient,
          ),
          if (isDoctor) IconButton(
            icon: const Icon(Icons.edit, color: kPrimary),
            tooltip: 'Edit Patient',
            onPressed: () => _showEditPatientDialog(),
          ),
          if (isDoctor) IconButton(
            icon: Icon(_showVisitForm ? Icons.close : Icons.add_circle_outline, color: kPrimary),
            tooltip: 'Add Visit',
            onPressed: () => setState(() => _showVisitForm = !_showVisitForm),
          ),
        ],
        bottom: TabBar(
          controller: _tabCtrl,
          indicatorColor: kPrimary,
          labelColor: kPrimary,
          unselectedLabelColor: kTextSecondary,
          tabs: [
            const Tab(icon: Icon(Icons.person), text: 'Overview'),
            Tab(icon: const Icon(Icons.history), text: 'Visits (${visits.length})'),
            const Tab(icon: Icon(Icons.psychology), text: 'Radiology / AI'),
          ],
        ),
      ),
      body: TabBarView(controller: _tabCtrl, children: [
        _buildOverview(p, comorbidities, isDoctor),
        _buildVisitsTab(visits, isDoctor),
        _buildAITab(p),
      ]),
    );
  }

  Widget _buildOverview(Map<String, dynamic> p, List comorbidities, bool isDoctor) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // Patient card
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            gradient: const LinearGradient(colors: [kPrimary, Color(0xFF8B5CF6)]),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            CircleAvatar(
              radius: 28,
              backgroundColor: Colors.white.withAlpha(40),
              child: Text((p['name'] ?? '?')[0].toUpperCase(), style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.bold)),
            ),
            const SizedBox(height: 12),
            Text(p['name'] ?? 'Unknown', style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold)),
            Text('${p['gender'] ?? ''} • ${p['age'] ?? ''}', style: const TextStyle(color: Colors.white70)),
            if ((p['phone'] ?? '').isNotEmpty) Text('📞 ${p['phone']}', style: const TextStyle(color: Colors.white70, fontSize: 13)),
            const SizedBox(height: 10),
            statusBadge(p['status'] ?? 'active'),
          ]),
        ),
        const SizedBox(height: 16),

        // Info grid
        _infoGrid(p),
        const SizedBox(height: 16),

        // Comorbidities
        if (comorbidities.isNotEmpty) ...[
          _sectionHeader('🏥 Medical Conditions'),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: comorbidities.map((c) => Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(color: kWarning.withAlpha(30), borderRadius: BorderRadius.circular(20), border: Border.all(color: kWarning.withAlpha(80))),
            child: Text(c.toString(), style: const TextStyle(color: kWarning, fontSize: 13)),
          )).toList()),
          const SizedBox(height: 16),
        ],

        // Doctor notes
        _sectionHeader('📝 Doctor Notes'),
        const SizedBox(height: 8),
        if (isDoctor) ...[
          _notesCtrl.text.isEmpty ? () { _notesCtrl.text = p['doctorNotes'] ?? ''; return const SizedBox.shrink(); }() : const SizedBox.shrink(),
          TextField(
            controller: _notesCtrl..text = p['doctorNotes'] ?? '',
            maxLines: 5,
            style: const TextStyle(color: kTextPrimary, fontSize: 13, height: 1.6),
            decoration: InputDecoration(
              hintText: 'Add doctor notes here...',
              hintStyle: const TextStyle(color: kTextSecondary),
              filled: true, fillColor: kCard,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kBorder)),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kBorder)),
            ),
          ),
          const SizedBox(height: 10),
          Align(alignment: Alignment.centerRight, child: kBtn('Save Notes', _updateNotes, width: 140, color: kSecondary)),
        ] else
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(10), border: Border.all(color: kBorder)),
            child: Text((p['doctorNotes'] ?? '').isEmpty ? 'No notes available' : p['doctorNotes'], style: const TextStyle(color: kTextPrimary, fontSize: 13, height: 1.6)),
          ),

        // Manual Radiologist Report
        if (p['ctResults'] != null && (p['ctResults']?['findings']?.isNotEmpty == true || p['ctResults']?['impression']?.isNotEmpty == true)) ...[
          const SizedBox(height: 24),
          _sectionHeader('📄 Radiologist Report'),
          const SizedBox(height: 8),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(12), border: Border.all(color: kBorder)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (p['ctResults']?['radiologist']?.isNotEmpty == true) 
                _summaryRow('Radiologist', p['ctResults']['radiologist']),
              if (p['ctResults']?['date'] != null)
                _summaryRow('Report Date', _formatDate(p['ctResults']['date'])),
              if (p['ctResults']?['findings']?.isNotEmpty == true) ...[
                const SizedBox(height: 12),
                const Text('Findings:', style: TextStyle(color: kTextSecondary, fontSize: 12, fontWeight: FontWeight.bold)),
                const SizedBox(height: 4),
                Text(p['ctResults']['findings'], style: const TextStyle(color: kTextPrimary, fontSize: 13, height: 1.5)),
              ],
              if (p['ctResults']?['impression']?.isNotEmpty == true) ...[
                const SizedBox(height: 12),
                const Text('Impression:', style: TextStyle(color: kTextSecondary, fontSize: 12, fontWeight: FontWeight.bold)),
                const SizedBox(height: 4),
                Text(p['ctResults']['impression'], style: const TextStyle(color: kWarning, fontSize: 13, height: 1.5, fontWeight: FontWeight.w600)),
              ],
            ]),
          ),
        ],
      ]),
    );
  }

  Widget _infoGrid(Map<String, dynamic> p) => Container(
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(12), border: Border.all(color: kBorder)),
    child: Column(children: [
      _infoRow('Date Registered', _formatDate(p['createdAt'])),
      _infoRow('Last Updated', _formatDate(p['updatedAt'])),
      _infoRow('Total Visits', '${((p['visitHistory'] as List?) ?? []).length}'),
      if ((p['phone'] ?? '').isNotEmpty) _infoRow('Phone', p['phone']),
    ]),
  );

  Widget _infoRow(String label, String value) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(children: [
      Expanded(child: Text(label, style: const TextStyle(color: kTextSecondary, fontSize: 13))),
      Text(value, style: const TextStyle(color: kTextPrimary, fontSize: 13, fontWeight: FontWeight.w600)),
    ]),
  );

  Widget _buildVisitsTab(List visits, bool isDoctor) => Column(children: [
    if (isDoctor && _showVisitForm)
      Container(
        color: kCard,
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('➕ Add New Visit', style: TextStyle(color: kTextPrimary, fontSize: 16, fontWeight: FontWeight.bold)),
          const SizedBox(height: 12),
          // Visit Date
          InkWell(
            onTap: () async {
              final picked = await showDatePicker(context: context, initialDate: DateTime.now(), firstDate: DateTime(2020), lastDate: DateTime(2030));
              if (picked != null) setState(() => _visitDate = '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}');
            },
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(color: kBg, borderRadius: BorderRadius.circular(10), border: Border.all(color: kBorder)),
              child: Row(children: [
                const Icon(Icons.calendar_today, size: 16, color: kTextSecondary),
                const SizedBox(width: 8),
                Text(_visitDate, style: const TextStyle(color: kTextPrimary)),
              ]),
            ),
          ),
          const SizedBox(height: 10),
          kInput(_dxCtrl, 'Diagnosis (required)'),
          const SizedBox(height: 8),
          kInput(_complaintsCtrl, 'Complaints / Symptoms'),
          const SizedBox(height: 8),
          kInput(_treatmentCtrl, 'Treatment / Medications'),
          const SizedBox(height: 8),
          kInput(_followUpCtrl, 'Follow-up Notes'),
          const SizedBox(height: 12),
          kBtn('Save Visit', _addVisit, color: kSecondary, loading: _addingVisit),
        ]),
      ),
    if (visits.isEmpty)
      const Expanded(child: Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        Icon(Icons.history, color: kTextSecondary, size: 60),
        SizedBox(height: 12),
        Text('No visits recorded yet', style: TextStyle(color: kTextSecondary, fontSize: 16)),
      ])))
    else
      Expanded(
        child: ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: visits.length,
          itemBuilder: (ctx, i) {
            final v = visits[i];
            return Container(
              margin: const EdgeInsets.only(bottom: 14),
              decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(14), border: Border.all(color: kBorder)),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  // Visit header
                  Row(children: [
                    const Icon(Icons.calendar_today, color: kPrimary, size: 16),
                    const SizedBox(width: 6),
                    Text(_formatDate(v['date']), style: const TextStyle(color: kPrimary, fontWeight: FontWeight.bold, fontSize: 13)),
                    const Spacer(),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(color: kPrimary.withAlpha(30), borderRadius: BorderRadius.circular(20)),
                      child: Text('Visit ${visits.length - i}', style: const TextStyle(color: kPrimary, fontSize: 11)),
                    ),
                  ]),
                  const SizedBox(height: 10),
                  // Diagnosis
                  if ((v['dx'] ?? v['diagnosis'] ?? '').isNotEmpty)
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: kWarning.withAlpha(20), borderRadius: BorderRadius.circular(8), border: const Border(left: BorderSide(color: kWarning, width: 3))),
                      child: Row(children: [
                        const Icon(Icons.medical_information, color: kWarning, size: 16),
                        const SizedBox(width: 8),
                        Expanded(child: Text('${v['dx'] ?? v['diagnosis']}', style: const TextStyle(color: kWarning, fontWeight: FontWeight.w600))),
                      ]),
                    ),
                  if ((v['complaints'] ?? '').isNotEmpty) ...[
                    const SizedBox(height: 8),
                    _visitDetail('Complaints', v['complaints']),
                  ],
                  if ((v['treatment'] ?? '').isNotEmpty) ...[
                    const SizedBox(height: 6),
                    _visitDetail('Treatment', v['treatment']),
                  ],
                  if ((v['investigations'] ?? '').isNotEmpty) ...[
                    const SizedBox(height: 6),
                    _visitDetail('Investigations', v['investigations']),
                  ],
                  if ((v['followUpNotes'] ?? '').isNotEmpty) ...[
                    const SizedBox(height: 6),
                    _visitDetail('Follow-up', v['followUpNotes'], color: kSecondary),
                  ],
                ]),
              ),
            );
          },
        ),
      ),
  ]);

  Widget _visitDetail(String label, String value, {Color color = kTextSecondary}) => RichText(
    text: TextSpan(children: [
      TextSpan(text: '$label: ', style: TextStyle(color: color, fontSize: 13, fontWeight: FontWeight.w600)),
      TextSpan(text: value, style: const TextStyle(color: kTextPrimary, fontSize: 13)),
    ]),
  );

  Widget _buildAITab(Map<String, dynamic> p) {
    final aiResults = p['aiResults'] as Map<String, dynamic>?;
    final hasScan = p['lastScan'] != null && (p['lastScan'] as String).isNotEmpty;
    final hasAI = aiResults != null && aiResults['analyzedAt'] != null;

    final canEdit = AppSession.userRole == 'doctor' || AppSession.userRole == 'admin';

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // Action Buttons for Radiology
        if (canEdit && !_aiAnalyzing) ...[
          Row(children: [
            Expanded(child: kBtn('Upload Scan', _pickAndUpload, color: kPrimary)),
            const SizedBox(width: 8),
            Expanded(child: kBtn('AI Analysis', 
              hasScan ? _runAI : () => ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Please upload a scan first', style: TextStyle(color: Colors.white)), backgroundColor: kDanger)), 
              color: const Color(0xFF8B5CF6))),
            const SizedBox(width: 8),
            Expanded(child: kBtn('Report', _showRadiologyDialog, color: kSecondary)),
          ]),
          const SizedBox(height: 24),
        ],

        if (_aiAnalyzing) ...[
          _buildAIProgressCard(),
          const SizedBox(height: 24),
        ],

        if (!hasScan && !hasAI)
          Center(child: GestureDetector(
            onTap: canEdit ? _pickAndUpload : null,
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(Icons.psychology, color: kTextSecondary.withAlpha(50), size: 100),
              const SizedBox(height: 12),
              const Text('No CT scan or AI analysis yet', style: TextStyle(color: kTextSecondary, fontSize: 16, fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              Text(canEdit ? 'Tap here or use the button above to upload' : 'Scans will appear here once uploaded', 
                style: const TextStyle(color: kTextSecondary, fontSize: 13)),
            ]),
          )),


        if (hasScan) ...[
          Row(children: [
            _sectionHeader('🖼️ CT Scan'),
            const Spacer(),
          ]),
          const SizedBox(height: 10),
          _imagePreview(p['lastScan'], 'Original Scan'),
          const SizedBox(height: 20),
        ],

        // Manual Radiologist Report
        if (p['ctResults'] != null && (p['ctResults']?['findings']?.isNotEmpty == true || p['ctResults']?['impression']?.isNotEmpty == true)) ...[
          _sectionHeader('📄 Radiologist Report'),
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(12), border: Border.all(color: kBorder)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (p['ctResults']?['radiologist']?.isNotEmpty == true) 
                _summaryRow('Radiologist', p['ctResults']['radiologist']),
              if (p['ctResults']?['date'] != null)
                _summaryRow('Report Date', _formatDate(p['ctResults']['date'])),
              if (p['ctResults']?['findings']?.isNotEmpty == true) ...[
                const SizedBox(height: 12),
                const Text('Findings:', style: TextStyle(color: kTextSecondary, fontSize: 12, fontWeight: FontWeight.bold)),
                const SizedBox(height: 4),
                Text(p['ctResults']['findings'], style: const TextStyle(color: kTextPrimary, fontSize: 13, height: 1.5)),
              ],
              if (p['ctResults']?['impression']?.isNotEmpty == true) ...[
                const SizedBox(height: 12),
                const Text('Impression:', style: TextStyle(color: kTextSecondary, fontSize: 12, fontWeight: FontWeight.bold)),
                const SizedBox(height: 4),
                Text(p['ctResults']['impression'], style: const TextStyle(color: kWarning, fontSize: 13, height: 1.5, fontWeight: FontWeight.w600)),
              ],
            ]),
          ),
          const SizedBox(height: 24),
        ],

        if (hasAI) ...[
          Row(children: [
            _sectionHeader('🧠 AI Analysis Results'),
            const Spacer(),
            Text('Analyzed: ${_formatDate(aiResults['analyzedAt'])}', style: const TextStyle(color: kTextSecondary, fontSize: 11)),
          ]),
          const SizedBox(height: 12),
          
          if (aiResults['isDicom'] == true)
            DicomViewerWidget(aiResults: aiResults, patientId: widget.patientId)
          else
            _aiImageGrid(aiResults),
          const SizedBox(height: 20),

          // Detection Summary
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: kCard, borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFF8B5CF6).withAlpha(80))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Analysis Summary', style: TextStyle(color: kTextPrimary, fontSize: 15, fontWeight: FontWeight.bold)),
              const SizedBox(height: 12),
              if (aiResults['isDicom'] == true) ...[
                _summaryRow('Cancer Risk / Malignancy', '${(aiResults['dicomSummary']?['cancerPercentage'] ?? 0).toStringAsFixed(1)}%'),
                _summaryRow('Max Confidence Overall', '${((aiResults['dicomSummary']?['maxConfidenceOverall'] ?? 0) * 100).toStringAsFixed(1)}%'),
                _summaryRow('Total Nodules', '${aiResults['dicomSummary']?['totalNodules'] ?? 0}'),
                _summaryRow('Slices with Detection', '${aiResults['dicomSummary']?['slicesWithDetection'] ?? 0} / ${aiResults['totalSlices'] ?? 0}'),
              ] else ...[
                _summaryRow('Max Confidence', '${((aiResults['summary']?['max_confidence_ensemble'] ?? 0) * 100).toStringAsFixed(1)}%'),
                _summaryRow('Total Detections', '${aiResults['summary']?['total_detections_ensemble'] ?? 0}'),
              ],
              if (aiResults['findings'] != null) ...[
                const Divider(color: kBorder, height: 24),
                const Text('Clinical Findings:', style: TextStyle(color: kTextSecondary, fontSize: 12, fontWeight: FontWeight.bold)),
                const SizedBox(height: 4),
                Text('${aiResults['findings']}', style: const TextStyle(color: kTextPrimary, fontSize: 13, height: 1.5)),
              ],
            ]),
          ),

          if (aiResults['isDicom'] != true) ...[
            const SizedBox(height: 20),
            _sectionHeader('📍 Detections List'),
            const SizedBox(height: 8),
            ...(aiResults['detectionsEnsemble'] as List? ?? []).map((d) => DetectionItemWidget(detection: Map<String, dynamic>.from(d)..['model'] = 'Ensemble Model')),
          ],
        ],
      ]),
    );
  }

  Future<void> _pickAndUpload() async {
    try {
      final result = await pickDicomFolder();
      if (result == null || result.isEmpty) return;

      setState(() => _loading = true);
      await _api.uploadDicomFiles(widget.patientId, result);
      
      await _loadPatient();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('DICOM files uploaded successfully!'), backgroundColor: kSecondary));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Upload failed: $e'), backgroundColor: kDanger));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _showRadiologyDialog() {
    final p = _patient!;
    final ct = p['ctResults'] ?? {};
    final radiologistC = TextEditingController(text: ct['radiologist'] ?? '');
    final findingsC = TextEditingController(text: ct['findings'] ?? '');
    final impressionC = TextEditingController(text: ct['impression'] ?? '');

    showDialog(context: context, builder: (ctx) => AlertDialog(
      backgroundColor: kCard,
      title: const Text('Radiology Report', style: TextStyle(color: kTextPrimary)),
      content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        kInput(radiologistC, 'Radiologist Name'),
        const SizedBox(height: 12),
        kInput(findingsC, 'Findings', maxLines: 4),
        const SizedBox(height: 12),
        kInput(impressionC, 'Impression', maxLines: 3),
      ])),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        ElevatedButton(
          onPressed: () async {
            final updatedCT = {
              'radiologist': radiologistC.text.trim(),
              'findings': findingsC.text.trim(),
              'impression': impressionC.text.trim(),
              'date': DateTime.now().toIso8601String(),
            };
            Navigator.pop(ctx);
            try {
              await _api.updatePatient(widget.patientId, {'ctResults': updatedCT});
              _loadPatient();
            } catch (e) {
              if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Save failed: $e'), backgroundColor: kDanger));
            }
          },
          child: const Text('Save Report'),
        ),
      ],
    ));
  }

  Widget _summaryRow(String label, String value) => Padding(
    padding: const EdgeInsets.only(bottom: 6),
    child: Row(children: [
      Text(label, style: const TextStyle(color: kTextSecondary, fontSize: 13)),
      const Spacer(),
      Text(value, style: const TextStyle(color: Color(0xFF8B5CF6), fontWeight: FontWeight.bold, fontSize: 14)),
    ]),
  );



  Widget _buildAIProgressCard() {
    final current = _aiProgress?['current'] ?? 0;
    final total = _aiProgress?['total'] ?? 0;
    final status = _aiProgress?['status'] ?? 'processing';
    
    double progressPct = 0.0;
    if (total > 0) {
      progressPct = (current / total).clamp(0.0, 1.0);
    }
    
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: kCard,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF8B5CF6).withOpacity(0.3)),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF8B5CF6).withOpacity(0.1),
            blurRadius: 16,
            offset: const Offset(0, 8),
          )
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF8B5CF6)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  status == 'processing' ? '🧠 AI is analyzing scan...' : 'Preparing analysis...',
                  style: const TextStyle(color: kTextPrimary, fontSize: 15, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: LinearProgressIndicator(
              value: progressPct > 0 ? progressPct : null,
              backgroundColor: kBorder,
              color: const Color(0xFF8B5CF6),
              minHeight: 8,
            ),
          ),
          const SizedBox(height: 12),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                total > 0 ? 'Processing Slice $current of $total' : 'Processing slices...',
                style: const TextStyle(color: kTextSecondary, fontSize: 12),
              ),
              if (total > 0)
                Text(
                  '${(progressPct * 100).toStringAsFixed(0)}%',
                  style: const TextStyle(color: Color(0xFF8B5CF6), fontSize: 13, fontWeight: FontWeight.bold),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _aiImageGrid(Map<String, dynamic> ai) {
    return Column(children: [
      if (ai['resultEnsembleImage'] != null) ...[
        _imagePreview(ai['resultEnsembleImage'], 'AI Ensemble (Best View)'),
        const SizedBox(height: 12),
      ],
      Row(children: [
        if (ai['result2dImage'] != null) Expanded(child: _imagePreview(ai['result2dImage'], '2D Model View')),
        if (ai['result25dImage'] != null) ...[
          const SizedBox(width: 10),
          Expanded(child: _imagePreview(ai['result25dImage'], '2.5D Model View')),
        ],
      ]),
    ]);
  }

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

  Widget _sectionHeader(String title) => Text(title, style: const TextStyle(color: kTextPrimary, fontSize: 16, fontWeight: FontWeight.bold));

  void _showEditPatientDialog() {
    final p = _patient!;
    final nameC = TextEditingController(text: p['name'] ?? '');
    final phoneC = TextEditingController(text: p['phone'] ?? '');
    final ageC = TextEditingController(text: (p['age'] ?? '').toString().split(' ')[0]);
    String gender = p['gender'] ?? 'male';

    showDialog(context: context, builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
      backgroundColor: kCard,
      title: const Text('Edit Patient Record', style: TextStyle(color: kTextPrimary)),
      content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        kInput(nameC, 'Name'),
        const SizedBox(height: 10),
        kInput(phoneC, 'Phone', keyboardType: TextInputType.phone),
        const SizedBox(height: 10),
        kInput(ageC, 'Age', keyboardType: TextInputType.number),
        const SizedBox(height: 10),
        DropdownButtonFormField<String>(
          initialValue: gender,
          dropdownColor: kCard,
          style: const TextStyle(color: kTextPrimary),
          decoration: InputDecoration(filled: true, fillColor: kBg, border: OutlineInputBorder(borderRadius: BorderRadius.circular(8))),
          items: const [
            DropdownMenuItem(value: 'male', child: Text('Male')),
            DropdownMenuItem(value: 'female', child: Text('Female')),
            DropdownMenuItem(value: 'other', child: Text('Other')),
          ],
          onChanged: (v) => setDlg(() => gender = v ?? gender),
        ),
      ])),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        ElevatedButton(
          onPressed: () async {
            final updated = {
              'name': nameC.text.trim(),
              'phone': phoneC.text.trim(),
              'age': ageC.text.trim().isNotEmpty ? '${ageC.text.trim()} years' : p['age'],
              'gender': gender,
            };
            Navigator.pop(ctx);
            try {
              await _api.updatePatient(widget.patientId, updated);
              _loadPatient();
            } catch (e) {
              if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Update failed: $e'), backgroundColor: kDanger));
            }
          },
          child: const Text('Save'),
        ),
      ],
    )));
  }
}

class DetectionItemWidget extends StatelessWidget {
  final Map<String, dynamic> detection;
  const DetectionItemWidget({super.key, required this.detection});

  @override
  Widget build(BuildContext context) {
    final d = detection;
    final isMalignant = d['isMalignant'] == true;
    final classification = d['classification'] as String?;
    final maligProb = d['malignancyProbability'] != null ? (d['malignancyProbability'] as num).toDouble() : null;
    final model = d['model'] ?? 'AI';

    final badgeColor = isMalignant ? Colors.redAccent : Colors.greenAccent;

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: kCard,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: isMalignant ? Colors.redAccent.withOpacity(0.3) : kBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(color: badgeColor.withOpacity(0.1), shape: BoxShape.circle),
              child: Icon(isMalignant ? Icons.warning_rounded : Icons.check_circle_outline, color: badgeColor, size: 16),
            ),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${d['label'] ?? 'Nodule'} ($model Model)', style: const TextStyle(color: kTextPrimary, fontWeight: FontWeight.bold, fontSize: 13)),
              Text('Slice: ${d['slice_index'] ?? d['sliceIndex'] ?? '--'}', style: const TextStyle(color: kTextSecondary, fontSize: 11)),
            ])),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text('${((d['confidence'] ?? 0) * 100).toStringAsFixed(0)}% Conf', style: const TextStyle(color: kSecondary, fontWeight: FontWeight.bold, fontSize: 13)),
                if (classification != null)
                  Text(classification, style: TextStyle(color: badgeColor, fontWeight: FontWeight.bold, fontSize: 11)),
              ],
            ),
          ]),
          if (maligProb != null) ...[
            const SizedBox(height: 8),
            const Divider(color: kBorder, height: 1),
            const SizedBox(height: 6),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Malignancy Probability:', style: TextStyle(color: kTextSecondary, fontSize: 11)),
                Text('${(maligProb * 100).toStringAsFixed(1)}%', style: TextStyle(color: badgeColor, fontWeight: FontWeight.w700, fontSize: 12)),
              ],
            ),
          ]
        ],
      ),
    );
  }
}
