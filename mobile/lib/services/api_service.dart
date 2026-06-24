import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'dart:typed_data';

class ApiService {
  static const String baseUrl = "http://localhost:5000";

  // ─── Auth ───────────────────────────────────────────────
  Future<Map<String, dynamic>> login(String username, String password, String role) async {
    final res = await http.post(
      Uri.parse('$baseUrl/auth/login'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'username': username, 'password': password, 'role': role}),
    );
    final body = jsonDecode(res.body);
    if (res.statusCode == 200 && body['success'] == true) return body;
    throw Exception(body['message'] ?? body['error'] ?? 'Login failed');
  }

  Future<void> createUser(Map<String, dynamic> data) async {
    final res = await http.post(
      Uri.parse('$baseUrl/auth/create-user'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({...data, 'adminPassword': 'Aa2468'}),
    );
    final body = jsonDecode(res.body);
    if (res.statusCode != 201 || body['success'] != true) {
      throw Exception(body['message'] ?? 'Failed to create user');
    }
  }

  Future<Map<String, dynamic>> register(Map<String, dynamic> data) async {
    final res = await http.post(
      Uri.parse('$baseUrl/auth/register'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(data),
    );
    final body = jsonDecode(res.body);
    if ((res.statusCode == 201 || res.statusCode == 200) && body['success'] == true) return body;
    throw Exception(body['message'] ?? body['error'] ?? 'Registration failed');
  }

  Future<List<dynamic>> getUsers() async {
    final res = await http.get(Uri.parse('$baseUrl/auth/users'));
    if (res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to load users');
  }

  Future<void> updateUser(String id, Map<String, dynamic> data) async {
    final res = await http.put(
      Uri.parse('$baseUrl/auth/users/$id'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({...data, 'adminPassword': 'Aa2468'}),
    );
    if (res.statusCode != 200) throw Exception('Failed to update user');
  }

  Future<void> deleteUser(String id) async {
    final res = await http.delete(Uri.parse('$baseUrl/auth/users/$id?adminPassword=Aa2468'));
    if (res.statusCode != 200) throw Exception('Failed to delete user');
  }

  Future<List<dynamic>> getDoctors() async {
    final res = await http.get(Uri.parse('$baseUrl/auth/doctors'));
    if (res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to load doctors');
  }

  // ─── Patients ────────────────────────────────────────────
  Future<Map<String, dynamic>> getPatientsData({bool includePending = true}) async {
    final res = await http.get(Uri.parse('$baseUrl/patients?includePending=$includePending&limit=5000'));
    if (res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to load patients');
  }

  Future<List<dynamic>> getPatients({bool includePending = true}) async {
    final data = await getPatientsData(includePending: includePending);
    return data['patients'] ?? [];
  }

  Future<Map<String, dynamic>> getPatient(String id) async {
    final res = await http.get(Uri.parse('$baseUrl/patients/$id'));
    if (res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to load patient');
  }

  Future<Map<String, dynamic>> searchPatients(String query, {String type = 'all'}) async {
    final res = await http.get(Uri.parse('$baseUrl/patients/search?q=${Uri.encodeComponent(query)}&type=$type'));
    if (res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to search patients');
  }

  Future<Map<String, dynamic>> createPatient(Map<String, dynamic> data) async {
    final res = await http.post(
      Uri.parse('$baseUrl/patients'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(data),
    );
    if (res.statusCode == 201 || res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to create patient');
  }

  Future<Map<String, dynamic>> updatePatient(String id, Map<String, dynamic> data) async {
    final res = await http.put(
      Uri.parse('$baseUrl/patients/$id'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(data),
    );
    if (res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to update patient');
  }

  Future<void> deletePatient(String id) async {
    final res = await http.delete(Uri.parse('$baseUrl/patients/$id'));
    if (res.statusCode != 200) throw Exception('Failed to delete patient');
  }

  // ─── Reservations ────────────────────────────────────────
  Future<List<dynamic>> getReservationsByDoctor(String doctorId, String date) async {
    final res = await http.get(Uri.parse('$baseUrl/reservations/doctor/$doctorId?date=$date'));
    if (res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to load reservations');
  }

  Future<List<dynamic>> getPendingUnassigned() async {
    final res = await http.get(Uri.parse('$baseUrl/reservations/pending-unassigned'));
    if (res.statusCode == 200) return jsonDecode(res.body);
    return [];
  }

  Future<List<dynamic>> getReservationsByPatient(String patientId, String name) async {
    final res = await http.get(Uri.parse('$baseUrl/reservations/patient/$patientId?name=${Uri.encodeComponent(name)}'));
    if (res.statusCode == 200) return jsonDecode(res.body);
    return [];
  }

  Future<Map<String, dynamic>> createReservation(Map<String, dynamic> data) async {
    final res = await http.post(
      Uri.parse('$baseUrl/reservations'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(data),
    );
    if (res.statusCode == 201 || res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to create reservation');
  }

  Future<Map<String, dynamic>> updateReservation(String id, Map<String, dynamic> data) async {
    final res = await http.put(
      Uri.parse('$baseUrl/reservations/$id'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(data),
    );
    if (res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to update reservation');
  }

  Future<void> deleteReservation(String id) async {
    final res = await http.delete(Uri.parse('$baseUrl/reservations/$id'));
    if (res.statusCode != 200) throw Exception('Failed to delete reservation');
  }

  // ─── AI Results ──────────────────────────────────────────
  Future<Map<String, dynamic>> getAiResults(String patientId) async {
    final res = await http.get(Uri.parse('$baseUrl/ai/results/$patientId'));
    if (res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('No AI results found');
  }

  Future<void> runAiAnalysis(String patientId) async {
    final res = await http.post(Uri.parse('$baseUrl/ai/analyze/$patientId'));
    if (res.statusCode != 200) {
      final body = jsonDecode(res.body);
      throw Exception(body['error'] ?? 'AI analysis failed');
    }
  }

  Future<Map<String, dynamic>> getAiProgress(String patientId) async {
    final res = await http.get(Uri.parse('$baseUrl/ai/progress/$patientId'));
    if (res.statusCode == 200) return jsonDecode(res.body);
    throw Exception('Failed to fetch AI progress');
  }

  Future<Map<String, dynamic>> uploadScan(String patientId, Uint8List bytes, String filename) async {
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl/patients/$patientId/upload'));
    request.files.add(http.MultipartFile.fromBytes(
      'ct_scan',
      bytes,
      filename: filename,
      contentType: MediaType('image', 'jpeg'),
    ));
    
    final streamedRes = await request.send();
    final res = await http.Response.fromStream(streamedRes);
    final body = jsonDecode(res.body);
    
    if (res.statusCode == 200 && body['success'] == true) return body;
    throw Exception(body['message'] ?? 'Upload failed');
  }

  Future<Map<String, dynamic>> uploadDicomFiles(String patientId, List<dynamic> files) async {
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl/patients/$patientId/upload-folder'));
    
    for (var file in files) {
      final bytes = file is Map ? file['bytes'] : file.bytes;
      final path = file is Map ? file['path'] : file.path;
      final name = file is Map ? file['name'] : file.name;

      if (bytes != null) {
        request.files.add(http.MultipartFile.fromBytes(
          'dicom_folder',
          bytes,
          filename: name,
        ));
      } else if (path != null) {
        request.files.add(await http.MultipartFile.fromPath(
          'dicom_folder',
          path,
          filename: name,
        ));
      }
    }
    
    final streamedRes = await request.send();
    final res = await http.Response.fromStream(streamedRes);
    final body = jsonDecode(res.body);
    
    if (res.statusCode == 200 && body['success'] == true) return body;
    throw Exception(body['message'] ?? 'Upload failed');
  }
}
