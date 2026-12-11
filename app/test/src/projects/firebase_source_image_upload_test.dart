import 'package:app/src/projects/firebase_source_image_upload.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('blobIdForStoragePath computes deterministic SHA-256 hex ID', () {
    const path =
        'users/user-1/projects/project-1/capture-sessions/session-1/images/img-1/front.jpg';

    expect(
      FirebaseSourceImageUpload.blobIdForStoragePath(path),
      '69c9e9153d360616fe3fd98048591466ceec321bd2b9567d06941662fb2e24b3',
    );
    expect(FirebaseSourceImageUpload.firestoreChunkByteLimit % 3, 0);
  });

  test('parseProjectStoragePath extracts ownerUid and projectId across paths', () {
    final sourceParsed = FirebaseSourceImageUpload.parseProjectStoragePath(
      FirebaseSourceImageUpload.storagePath(
        ownerUid: 'owner-1',
        projectId: 'proj-9',
        sourceImageId: 'src-2',
        storedFilename: 'wall.jpg',
      ),
    );
    expect(sourceParsed.ownerUid, 'owner-1');
    expect(sourceParsed.projectId, 'proj-9');

    final captureParsed = FirebaseSourceImageUpload.parseProjectStoragePath(
      FirebaseSourceImageUpload.captureImageStoragePath(
        ownerUid: 'owner-1',
        projectId: 'proj-9',
        captureSessionId: 'sess-1',
        captureImageId: 'cap-1',
        storedFilename: 'corner.jpg',
      ),
    );
    expect(captureParsed.ownerUid, 'owner-1');
    expect(captureParsed.projectId, 'proj-9');

    expect(
      () => FirebaseSourceImageUpload.parseProjectStoragePath('invalid/path.jpg'),
      throwsArgumentError,
    );
  });
}
