import 'dart:convert';

import 'package:app/src/projects/firebase_source_image_upload.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('blobIdForStoragePath matches UTF-8 SHA-256 hex digest', () {
    const path =
        'users/user-1/projects/project-1/capture-sessions/session-1/images/img-1/front.jpg';
    final expected = sha256.convert(utf8.encode(path)).toString();
    expect(FirebaseSourceImageUpload.blobIdForStoragePath(path), expected);
    expect(FirebaseSourceImageUpload.blobIdForStoragePath('abc'),
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  test('parseProjectStoragePath extracts ownerUid and projectId', () {
    final parsed = FirebaseSourceImageUpload.parseProjectStoragePath(
      'users/u_123/projects/p_456/capture-sessions/s_1/images/i_1/wall.jpg',
    );
    expect(parsed.ownerUid, 'u_123');
    expect(parsed.projectId, 'p_456');

    expect(
      () => FirebaseSourceImageUpload.parseProjectStoragePath('invalid/path.jpg'),
      throwsArgumentError,
    );
  });

  test('firestoreChunkByteLimit is divisible by 3 and fits under 1 MiB', () {
    expect(FirebaseSourceImageUpload.firestoreChunkByteLimit % 3, 0);
    final base64Chars =
        (FirebaseSourceImageUpload.firestoreChunkByteLimit * 4) ~/ 3;
    expect(base64Chars, lessThan(700000));
  });
}
