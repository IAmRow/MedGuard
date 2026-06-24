import 'package:flutter/material.dart';

// Brand Colors
const kPrimary = Color(0xFF6366F1);
const kSecondary = Color(0xFF10B981);
const kDanger = Color(0xFFEF4444);
const kWarning = Color(0xFFF59E0B);
const kInfo = Color(0xFF3B82F6);

// Backgrounds
const kBg = Color(0xFF0F172A);
const kCard = Color(0xFF1E293B);
const kBorder = Color(0xFF334155);

// Text
const kTextPrimary = Color(0xFFF1F5F9);
const kTextSecondary = Color(0xFF94A3B8);

// Common UI Elements
Widget kInput(TextEditingController ctrl, String hint, {bool obscure = false, TextInputType keyboardType = TextInputType.text, int maxLines = 1}) {
  return TextField(
    controller: ctrl,
    obscureText: obscure,
    keyboardType: keyboardType,
    maxLines: maxLines,
    style: const TextStyle(color: kTextPrimary, fontSize: 14),
    decoration: InputDecoration(
      hintText: hint,
      hintStyle: const TextStyle(color: kTextSecondary),
      filled: true,
      fillColor: kBg,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kBorder)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kBorder)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: kPrimary, width: 2)),
    ),
  );
}

Widget kBtn(String text, VoidCallback? onPressed, {Color color = kPrimary, bool loading = false, double? width}) {
  return SizedBox(
    width: width ?? double.infinity,
    height: 50,
    child: ElevatedButton(
      onPressed: loading ? null : onPressed,
      style: ElevatedButton.styleFrom(
        backgroundColor: color,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
      child: loading 
        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
        : Text(text, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, letterSpacing: 0.5)),
    ),
  );
}

Widget statusBadge(String status) {
  Color color = kTextSecondary;
  if (status.toLowerCase() == 'active' || status.toLowerCase() == 'confirmed' || status.toLowerCase() == 'completed') color = kSecondary;
  if (status.toLowerCase() == 'pending') color = kWarning;
  if (status.toLowerCase() == 'cancelled' || status.toLowerCase() == 'postponed') color = kDanger;

  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(color: color.withAlpha(30), borderRadius: BorderRadius.circular(20), border: Border.all(color: color.withAlpha(80))),
    child: Text(status.toUpperCase(), style: TextStyle(color: color, fontSize: 10, fontWeight: FontWeight.bold, letterSpacing: 0.5)),
  );
}

Widget roleBadge(String role) {
  Color color = kPrimary;
  if (role.toLowerCase() == 'admin') color = kDanger;
  if (role.toLowerCase() == 'secretary') color = kSecondary;
  if (role.toLowerCase() == 'patient') color = kInfo;

  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
    decoration: BoxDecoration(color: color.withAlpha(40), borderRadius: BorderRadius.circular(6)),
    child: Text(role.toUpperCase(), style: TextStyle(color: color, fontSize: 9, fontWeight: FontWeight.bold)),
  );
}
