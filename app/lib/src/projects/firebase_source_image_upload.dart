import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:crypto/crypto.dart';
import 'package:firebase_storage/firebase_storage.dart';

class FirebaseSourceImageUpload {
  FirebaseSourceImageUpload._();

  static const maxBytes = 10 * 1024 * 1024;
  static const firestoreChunkByteLimit = 450 * 1024;
  static const firestoreMaxChunkCount = 25;

  static const allowedContentTypes = {'image/jpeg', 'image/png', 'image/webp'};

  static bool isAllowedContentType(String contentType) {
    return allowedContentTypes.contains(contentType);
  }

  static String sha256Hex(Uint8List bytes) {
    return sha256.convert(bytes).toString();
  }

  static String sanitizeFilename(String filename) {
    final basename = filename.split(RegExp(r'[/\\]')).last.trim();
    final sanitized = basename.replaceAll(RegExp(r'[^A-Za-z0-9._-]+'), '_');
    if (sanitized.isEmpty || sanitized == '.' || sanitized == '..') {
      return 'source-image';
    }
    return sanitized;
  }

  static String storagePath({
    required String ownerUid,
    required String projectId,
    required String sourceImageId,
    required String storedFilename,
  }) {
    return 'users/$ownerUid/projects/$projectId/source-images/$sourceImageId/$storedFilename';
  }

  static String captureImageStoragePath({
    required String ownerUid,
    required String projectId,
    required String captureSessionId,
    required String captureImageId,
    required String storedFilename,
  }) {
    return 'users/$ownerUid/projects/$projectId/capture-sessions/$captureSessionId/images/$captureImageId/$storedFilename';
  }

  static String blobIdForStoragePath(String storagePath) {
    return sha256.convert(utf8.encode(storagePath)).toString();
  }

  static ({String ownerUid, String projectId}) parseProjectStoragePath(
    String storagePath,
  ) {
    final match = RegExp(
      r'^users/([^/]+)/projects/([^/]+)/',
    ).firstMatch(storagePath);
    if (match == null) {
      throw ArgumentError.value(
        storagePath,
        'storagePath',
        'Expected users/<uid>/projects/<projectId>/... path.',
      );
    }
    return (ownerUid: match.group(1)!, projectId: match.group(2)!);
  }
}

abstract class FirebaseSourceImageUploader {
  Future<void> uploadBytes({
    required String storagePath,
    required Uint8List bytes,
    required String contentType,
    required Map<String, String> metadata,
    void Function(double progress)? onProgress,
  });

  Future<void> deleteObject(String storagePath);
}

class FirebaseStorageSourceImageUploader
    implements FirebaseSourceImageUploader {
  const FirebaseStorageSourceImageUploader({required FirebaseStorage storage})
    : _storage = storage;

  final FirebaseStorage _storage;

  @override
  Future<void> uploadBytes({
    required String storagePath,
    required Uint8List bytes,
    required String contentType,
    required Map<String, String> metadata,
    void Function(double progress)? onProgress,
  }) async {
    final task = _storage
        .ref(storagePath)
        .putData(
          bytes,
          SettableMetadata(contentType: contentType, customMetadata: metadata),
        );
    StreamSubscription<TaskSnapshot>? subscription;
    if (onProgress != null) {
      subscription = task.snapshotEvents.listen(
        (snapshot) {
          final totalBytes = snapshot.totalBytes;
          if (totalBytes <= 0) {
            return;
          }
          onProgress(snapshot.bytesTransferred / totalBytes);
        },
        onError: (_) {
          // The awaited upload task below surfaces the failure path.
        },
      );
    }

    try {
      await task;
      onProgress?.call(1);
    } finally {
      await subscription?.cancel();
    }
  }

  @override
  Future<void> deleteObject(String storagePath) {
    return _storage.ref(storagePath).delete();
  }
}

class FirestoreBlobSourceImageUploader implements FirebaseSourceImageUploader {
  FirestoreBlobSourceImageUploader({
    required FirebaseFirestore firestore,
    DateTime Function()? clock,
  }) : _firestore = firestore,
       _clock = clock ?? _defaultUtcNow;

  final FirebaseFirestore _firestore;
  final DateTime Function() _clock;

  static DateTime _defaultUtcNow() => DateTime.now().toUtc();

  @override
  Future<void> uploadBytes({
    required String storagePath,
    required Uint8List bytes,
    required String contentType,
    required Map<String, String> metadata,
    void Function(double progress)? onProgress,
  }) async {
    if (bytes.isEmpty) {
      throw ArgumentError.value(bytes.length, 'bytes', 'Bytes cannot be empty.');
    }
    if (bytes.length > FirebaseSourceImageUpload.maxBytes) {
      throw ArgumentError.value(
        bytes.length,
        'bytes',
        'Bytes exceed ${FirebaseSourceImageUpload.maxBytes} byte limit.',
      );
    }

    final parsedPath = FirebaseSourceImageUpload.parseProjectStoragePath(
      storagePath,
    );
    final projectId = (metadata['project_id'] ?? '').isNotEmpty
        ? metadata['project_id']!
        : parsedPath.projectId;
    final ownerUid = (metadata['owner_uid'] ?? '').isNotEmpty
        ? metadata['owner_uid']!
        : parsedPath.ownerUid;
    final sha256Hex = (metadata['sha256_hex'] ?? '').isNotEmpty
        ? metadata['sha256_hex']!
        : FirebaseSourceImageUpload.sha256Hex(bytes);
    final blobId = FirebaseSourceImageUpload.blobIdForStoragePath(storagePath);

    const chunkSize = FirebaseSourceImageUpload.firestoreChunkByteLimit;
    final chunkCount = (bytes.length + chunkSize - 1) ~/ chunkSize;
    if (chunkCount > FirebaseSourceImageUpload.firestoreMaxChunkCount) {
      throw StateError(
        'Image requires $chunkCount chunks, exceeding limit of ${FirebaseSourceImageUpload.firestoreMaxChunkCount}.',
      );
    }

    final blobRef = _firestore
        .collection('projects')
        .doc(projectId)
        .collection('image_blobs')
        .doc(blobId);

    for (var i = 0; i < chunkCount; i++) {
      final start = i * chunkSize;
      final end = (start + chunkSize > bytes.length)
          ? bytes.length
          : start + chunkSize;
      final slice = Uint8List.sublistView(bytes, start, end);
      await blobRef.collection('chunks').doc('$i').set(<String, Object?>{
        'blob_id': blobId,
        'project_id': projectId,
        'owner_uid': ownerUid,
        'chunk_index': i,
        'data_base64': base64Encode(slice),
        'schema_version': 1,
      });
      onProgress?.call((i + 1) / (chunkCount + 1));
    }

    await blobRef.set(<String, Object?>{
      'blob_id': blobId,
      'project_id': projectId,
      'owner_uid': ownerUid,
      'storage_path': storagePath,
      'content_type': contentType,
      'byte_size': bytes.length,
      'chunk_count': chunkCount,
      'sha256_hex': sha256Hex,
      'created_at': _clock().toIso8601String(),
      'schema_version': 1,
    });
    onProgress?.call(1);
  }

  @override
  Future<void> deleteObject(String storagePath) async {
    final parsedPath = FirebaseSourceImageUpload.parseProjectStoragePath(
      storagePath,
    );
    final blobId = FirebaseSourceImageUpload.blobIdForStoragePath(storagePath);
    final blobRef = _firestore
        .collection('projects')
        .doc(parsedPath.projectId)
        .collection('image_blobs')
        .doc(blobId);
    final chunks = await blobRef.collection('chunks').get();
    for (final doc in chunks.docs) {
      await doc.reference.delete();
    }
    await blobRef.delete();
  }
}

class DisabledFirebaseSourceImageUploader
    implements FirebaseSourceImageUploader {
  const DisabledFirebaseSourceImageUploader();

  @override
  Future<void> uploadBytes({
    required String storagePath,
    required Uint8List bytes,
    required String contentType,
    required Map<String, String> metadata,
    void Function(double progress)? onProgress,
  }) {
    throw UnsupportedError('Firebase source image upload is unavailable.');
  }

  @override
  Future<void> deleteObject(String storagePath) {
    throw UnsupportedError('Firebase source image upload is unavailable.');
  }
}
