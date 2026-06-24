import 'dart:async';
import 'dart:io';
import 'package:file_picker/file_picker.dart';

Future<List<Map<String, dynamic>>?> pickDicomFolder() async {
  final String? dirPath = await FilePicker.getDirectoryPath();
  if (dirPath == null) return null;

  final dir = Directory(dirPath);
  final List<Map<String, dynamic>> pickedFiles = [];

  await for (final entity in dir.list(recursive: true)) {
    if (entity is File) {
      final name = entity.path.split(Platform.pathSeparator).last;
      if (name.toLowerCase().endsWith('.dcm')) {
        final bytes = await entity.readAsBytes();
        pickedFiles.add({
          'name': name,
          'bytes': bytes,
          'path': entity.path,
        });
      }
    }
  }
  return pickedFiles;
}
