import 'package:flutter/material.dart';
import '../utils/constants.dart';

class LandingScreen extends StatelessWidget {
  const LandingScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kBg,
      body: Container(
        width: double.infinity,
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [kBg, Color(0xFF1E1E2E)],
          ),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Spacer(),
            // Logo / Icon
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: kPrimary.withAlpha(20),
                shape: BoxShape.circle,
                border: Border.all(color: kPrimary.withAlpha(40), width: 2),
              ),
              child: const Icon(Icons.health_and_safety, color: kPrimary, size: 80),
            ),
            const SizedBox(height: 24),
            const Text(
              'MED-AI PLATFORM',
              style: TextStyle(
                color: Colors.white,
                fontSize: 28,
                fontWeight: FontWeight.bold,
                letterSpacing: 2,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'Advanced Diagnostic Intelligence',
              style: TextStyle(color: kTextSecondary.withAlpha(180), fontSize: 14),
            ),
            const Spacer(),
            
            // Buttons
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 40),
              child: Column(children: [
                kBtn('LOGIN', () => Navigator.pushNamed(context, '/login')),
                const SizedBox(height: 16),
                kBtn(
                  'REGISTER', 
                  () => Navigator.pushNamed(context, '/register'),
                  color: kSecondary,
                ),
                const SizedBox(height: 32),
                TextButton(
                  onPressed: () {}, // Help or Info
                  child: Text(
                    'Need help accessing your records?',
                    style: TextStyle(color: kTextSecondary.withAlpha(120), fontSize: 12),
                  ),
                ),
              ]),
            ),
            const SizedBox(height: 48),
          ],
        ),
      ),
    );
  }
}
