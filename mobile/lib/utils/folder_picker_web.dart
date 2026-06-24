import 'dart:async';
import 'dart:html' as html;
import 'dart:typed_data';

Future<List<Map<String, dynamic>>?> pickDicomFolder() {
  final completer = Completer<List<Map<String, dynamic>>?>();
  final input = html.FileUploadInputElement()
    ..multiple = true
    ..accept = '.dcm';

  // Enable folder upload
  input.setAttribute('webkitdirectory', '');
  input.setAttribute('directory', '');

  input.onChange.listen((e) async {
    final files = input.files;
    if (files == null || files.isEmpty) {
      completer.complete(null);
      return;
    }

    final List<Map<String, dynamic>> pickedFiles = [];
    for (final file in files) {
      if (file.name.toLowerCase().endsWith('.dcm')) {
        final reader = html.FileReader();
        reader.readAsArrayBuffer(file);
        await reader.onLoad.first;
        pickedFiles.add({
          'name': file.name,
          'bytes': reader.result as Uint8List,
        });
      }
    }
    completer.complete(pickedFiles);
  });

  input.click();
  return completer.future;
}
