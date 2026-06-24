import 'package:shared_preferences/shared_preferences.dart';

class AppSession {
  static SharedPreferences? _prefs;

  static Future<void> init() async {
    _prefs = await SharedPreferences.getInstance();
  }

  static Future<void> save(Map<String, dynamic> user) async {
    _prefs ??= await SharedPreferences.getInstance();
    await _prefs!.setString('userId', user['id']?.toString() ?? '');
    await _prefs!.setString('username', user['username']?.toString() ?? '');
    await _prefs!.setString('userRole', user['role']?.toString() ?? '');
    await _prefs!.setString('doctorName', user['name']?.toString() ?? '');
  }

  static String get userId => _prefs?.getString('userId') ?? '';
  static String get username => _prefs?.getString('username') ?? '';
  static String get userRole => _prefs?.getString('userRole') ?? '';
  static String get doctorName => _prefs?.getString('doctorName') ?? '';

  static Future<void> clear() async {
    _prefs ??= await SharedPreferences.getInstance();
    await _prefs!.clear();
  }
}
