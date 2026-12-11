import 'dart:async';
import 'dart:collection';
import 'dart:io';
import 'dart:typed_data';

import 'package:app/main.dart';
import 'package:app/src/admin/firebase_admin_access_repository.dart';
import 'package:app/src/api/backend_mode.dart';
import 'package:app/src/auth/auth_repository.dart';
import 'package:app/src/firebase/firebase_app_bootstrap.dart';
import 'package:app/src/firebase/firebase_project_repository.dart';
import 'package:app/src/projects/firebase_source_image_upload.dart';
import 'package:app/src/projects/project_api.dart';
import 'package:app/src/users/firebase_user_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker_platform_interface/image_picker_platform_interface.dart';

void main() {
  testWidgets('redirects protected mobile routes to login while signed out', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository();
    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) =>
            _FakeProjectApi(authRepository: authRepository),
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1/capture',
      ),
    );

    await tester.pumpAndSettle();

    expect(find.textContaining('Photos to'), findsOneWidget);
    expect(find.text('Continue with Google'), findsOneWidget);
  });

  testWidgets('opens the authenticated native project list route', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects',
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('My projects'), findsOneWidget);
    expect(find.text('Living Room Renovation'), findsOneWidget);
    expect(find.text('New room capture'), findsOneWidget);
    expect(find.text('Activity'), findsNothing);
    expect(find.text('Settings'), findsNothing);
  });

  testWidgets('project cards expose rename and delete actions', (tester) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects',
      ),
    );

    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byTooltip('Living Room Renovation menu'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Living Room Renovation menu'));
    await tester.pumpAndSettle();

    expect(find.text('Rename'), findsOneWidget);
    expect(find.text('Delete'), findsOneWidget);

    await tester.tap(find.text('Rename'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Bedroom layout');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(api.projectName, 'Bedroom layout');
    expect(find.text('Bedroom layout'), findsOneWidget);
  });

  testWidgets('project delete failure keeps the project visible', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(
      authRepository: authRepository,
      deleteError: const ProjectApiException(
        'You do not have permission to delete this project.',
        code: 'permission-denied',
      ),
    );

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects',
      ),
    );

    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byTooltip('Living Room Renovation menu'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Living Room Renovation menu'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(TextButton, 'Delete'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Delete'));
    await tester.pumpAndSettle();

    expect(api.deleted, isFalse);
    await tester.drag(find.byType(Scrollable).first, const Offset(0, 420));
    await tester.pumpAndSettle();
    expect(find.text('Living Room Renovation'), findsOneWidget);
    expect(find.textContaining('do not have permission'), findsOneWidget);
  });

  testWidgets('system back on the project list asks before exiting', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects',
      ),
    );

    await tester.pumpAndSettle();
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();

    expect(find.text('My projects'), findsOneWidget);
    expect(find.text('Press back again to exit the app.'), findsOneWidget);
  });

  testWidgets('locks the native model preview until source images complete', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1/preview',
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('Living Room Renovation'), findsOneWidget);
    expect(find.text('Sources 2/8'), findsNothing);
    expect(find.text('Source step required'), findsOneWidget);
    expect(find.text('Capture sources'), findsWidgets);
    expect(find.text('Edit on desktop'), findsNothing);
  });

  testWidgets('opens the native model preview after reconstruction succeeds', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(
      authRepository: authRepository,
      capturedRoleIds: _allRequiredRoleIds,
      currentReconstructionStatus: 'succeeded',
      latestFloorPlanId: 'floor-plan-1',
    );

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1/preview',
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('Living Room Renovation'), findsOneWidget);
    expect(find.text('2D layout'), findsOneWidget);
    expect(find.text('Edit ready'), findsNothing);
    expect(find.text('Rotate left'), findsNothing);
    expect(find.text('Rotate right'), findsNothing);
    expect(find.text('Smaller'), findsNothing);
    expect(find.text('Larger'), findsNothing);
    expect(find.text('Save 2D changes'), findsNothing);

    await tester.scrollUntilVisible(
      find.text('Floor plan summary'),
      180,
      maxScrolls: 6,
      scrollable: find
          .descendant(
            of: find.byKey(const ValueKey('mobile-2d-layout-list')),
            matching: find.byType(Scrollable),
          )
          .first,
    );
    expect(find.text('Doors 1'), findsOneWidget);
    expect(find.text('Windows 1'), findsOneWidget);
    expect(find.text('Quality verified'), findsOneWidget);

    await tester.scrollUntilVisible(
      find.textContaining('View only on mobile'),
      220,
      maxScrolls: 8,
      scrollable: find
          .descendant(
            of: find.byKey(const ValueKey('mobile-2d-layout-list')),
            matching: find.byType(Scrollable),
          )
          .first,
    );
    expect(find.text('Chair'), findsWidgets);
    expect(find.text('Furniture list 1'), findsOneWidget);
    expect(find.textContaining('View only on mobile'), findsOneWidget);
    expect(find.text('Edit on desktop'), findsNothing);
    await tester.scrollUntilVisible(
      find.text('Continue editing on computer'),
      220,
      maxScrolls: 8,
      scrollable: find
          .descendant(
            of: find.byKey(const ValueKey('mobile-2d-layout-list')),
            matching: find.byType(Scrollable),
          )
          .first,
    );
    expect(find.text('/projects/project-1/editor'), findsWidgets);
    expect(api.saveLayoutCount, 0);
  });

  testWidgets(
    'opens preview when a floor plan exists without source snapshot',
    (tester) async {
      final authRepository = _FakeAuthRepository(session: _session);
      final api = _FakeProjectApi(
        authRepository: authRepository,
        capturedRoleIds: const [],
        latestFloorPlanId: 'floor-plan-1',
      );

      await tester.pumpWidget(
        RoomForgeMobileApp(
          bootstrap: _bootstrap(authRepository),
          projectApiFactory: (_, session) => api,
          availableCameras: _emptyCameras,
          initialLocation: '/projects/project-1/preview',
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Source step required'), findsNothing);
      expect(find.text('2D layout'), findsOneWidget);
    },
  );

  testWidgets('opens the reconstruction route as the middle workflow step', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(
      authRepository: authRepository,
      capturedRoleIds: _allRequiredRoleIds,
    );

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1/reconstruction',
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('Reconstruction'), findsWidgets);
    expect(find.text('Reconstruction pending'), findsWidgets);
    expect(find.text('Run reconstruction on desktop web'), findsOneWidget);
    expect(find.text('Copy web link'), findsOneWidget);
    expect(find.text('Refresh status'), findsWidgets);
  });

  testWidgets(
    'status refresh opens 2D preview when reconstruction is created',
    (tester) async {
      final authRepository = _FakeAuthRepository(session: _session);
      final api = _FakeProjectApi(
        authRepository: authRepository,
        capturedRoleIds: _allRequiredRoleIds,
        currentReconstructionStatus: 'processing',
      );

      await tester.pumpWidget(
        RoomForgeMobileApp(
          bootstrap: _bootstrap(authRepository),
          projectApiFactory: (_, session) => api,
          availableCameras: _emptyCameras,
          initialLocation: '/projects/project-1/reconstruction',
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Reconstructing'), findsWidgets);
      expect(find.text('2D layout'), findsNothing);

      api.currentReconstructionStatus = 'created';

      await tester.tap(find.widgetWithText(OutlinedButton, 'Refresh status'));
      await tester.pumpAndSettle();

      expect(find.text('2D layout'), findsOneWidget);
    },
  );

  testWidgets('opens upload status as an eight-angle board', (tester) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1/upload',
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('Upload status'), findsWidgets);
    expect(find.text('Sources 2/8'), findsNothing);
    expect(find.text('2 / 8'), findsOneWidget);
    expect(find.text('Front'), findsOneWidget);
    expect(find.text('Front right'), findsOneWidget);
    expect(find.text('Back left'), findsOneWidget);
  });

  testWidgets('system back from a project deep link falls back to projects', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1',
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('2 / 8'), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();

    expect(find.text('My projects'), findsOneWidget);
    expect(find.text('New room capture'), findsOneWidget);
  });

  testWidgets('project overview more menu exposes project management actions', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1',
      ),
    );

    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('More'));
    await tester.pumpAndSettle();

    expect(find.text('Rename'), findsOneWidget);
    expect(find.text('Copy desktop link'), findsOneWidget);
    expect(find.text('Delete'), findsOneWidget);
  });

  testWidgets('system back from capture falls back to the project overview', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1/capture',
      ),
    );

    await tester.pumpAndSettle();
    expect(find.textContaining('16:9 landscape frame'), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();

    expect(find.text('2 / 8'), findsOneWidget);
    expect(find.text('Living Room Renovation'), findsWidgets);
  });

  testWidgets('source image angle slots ask for image source first', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1',
      ),
    );

    await tester.pumpAndSettle();
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -620));
    await tester.pumpAndSettle();

    expect(find.text('Source images'), findsOneWidget);
    expect(find.text('2 / 8'), findsOneWidget);
    expect(find.text('Front right'), findsOneWidget);

    await tester.ensureVisible(find.text('Front right'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Front right'));
    await tester.pumpAndSettle();

    expect(find.text('Choose image'), findsOneWidget);
    expect(find.text('Take photo'), findsOneWidget);
    expect(find.textContaining('Front right angle'), findsNothing);

    await tester.tap(find.text('Take photo'));
    await tester.pumpAndSettle();

    expect(find.textContaining('Front right angle'), findsOneWidget);
  });

  testWidgets('uploads all pending source images concurrently', (tester) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final uploadGate = Completer<void>();
    final api = _FakeProjectApi(
      authRepository: authRepository,
      capturedRoleIds: const ['front_wall', 'right_wall'],
      uploadGate: uploadGate,
    );
    final roomImageBytes = File('assets/design/room.png').readAsBytesSync();
    final originalImagePickerPlatform = ImagePickerPlatform.instance;
    final imagePickerPlatform = _QueuedImagePickerPlatform([
      XFile.fromData(
        roomImageBytes,
        name: 'front-right.png',
        mimeType: 'image/png',
      ),
      XFile.fromData(
        roomImageBytes,
        name: 'back-wall.png',
        mimeType: 'image/png',
      ),
    ]);
    ImagePickerPlatform.instance = imagePickerPlatform;
    addTearDown(() {
      ImagePickerPlatform.instance = originalImagePickerPlatform;
    });

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1',
      ),
    );

    await tester.pumpAndSettle();
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -620));
    await tester.pumpAndSettle();

    await _selectSourceImageFromGallery(tester, 'Front right');
    await _selectSourceImageFromGallery(tester, 'Back');

    expect(imagePickerPlatform.pickCount, 2);
    expect(find.textContaining('image selection failed'), findsNothing);
    await tester.ensureVisible(find.text('Source images'));
    await tester.pumpAndSettle();
    expect(find.text('Upload all'), findsOneWidget);
    expect(find.textContaining('2 pending upload'), findsOneWidget);

    await tester.tap(find.text('Upload all'));
    await tester.pump();

    expect(api.maxConcurrentUploads, 2);
    expect(api.uploadedRoleIds, isEmpty);

    uploadGate.complete();
    await tester.pumpAndSettle();

    expect(
      api.uploadedRoleIds,
      containsAll(['front_right_corner', 'back_wall']),
    );
    expect(find.text('4 / 8'), findsOneWidget);
  });

  testWidgets('uploaded source slots open edit actions instead of capture', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1',
      ),
    );

    await tester.pumpAndSettle();
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -620));
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Right'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Right'));
    await tester.pumpAndSettle();

    expect(find.text('Uploaded to Firebase'), findsOneWidget);
    expect(find.text('Choose image'), findsOneWidget);
    expect(find.text('Take photo'), findsOneWidget);
    expect(find.text('Example shot'), findsOneWidget);
    expect(find.textContaining('Right angle'), findsNothing);
  });

  testWidgets('role sheet and camera screen show angle demo photo preview', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(authRepository: authRepository);

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1',
      ),
    );

    await tester.pumpAndSettle();
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -620));
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Front right'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Front right'));
    await tester.pumpAndSettle();

    expect(find.text('Example shot'), findsOneWidget);
    await tester.tap(find.text('Example shot'));
    await tester.pumpAndSettle();

    expect(find.text('Front-right corner · Example shot'), findsOneWidget);
    await tester.tap(find.byTooltip('Close example'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Take photo'));
    await tester.pumpAndSettle();

    expect(find.text('Example'), findsOneWidget);
    await tester.tap(find.text('Example'));
    await tester.pumpAndSettle();

    expect(find.text('Front-right corner · Example shot'), findsOneWidget);
  });

  testWidgets('normalizes image/jpg mime type and surfaces inline upload failures', (
    tester,
  ) async {
    final authRepository = _FakeAuthRepository(session: _session);
    final api = _FakeProjectApi(
      authRepository: authRepository,
      uploadError: const ProjectApiException(
        'Firebase Storage bucket is not set up yet.',
        code: 'storage_not_configured',
      ),
    );
    final roomImageBytes = File('assets/design/room.png').readAsBytesSync();
    final originalImagePickerPlatform = ImagePickerPlatform.instance;
    final imagePickerPlatform = _QueuedImagePickerPlatform([
      XFile.fromData(
        roomImageBytes,
        name: 'front-right.jpg',
        mimeType: 'image/jpg',
      ),
    ]);
    ImagePickerPlatform.instance = imagePickerPlatform;
    addTearDown(() {
      ImagePickerPlatform.instance = originalImagePickerPlatform;
    });

    await tester.pumpWidget(
      RoomForgeMobileApp(
        bootstrap: _bootstrap(authRepository),
        projectApiFactory: (_, session) => api,
        availableCameras: _emptyCameras,
        initialLocation: '/projects/project-1',
      ),
    );

    await tester.pumpAndSettle();
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -620));
    await tester.pumpAndSettle();

    await _selectSourceImageFromGallery(tester, 'Front right');
    await tester.ensureVisible(find.text('Upload all'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Upload all'));
    await tester.pumpAndSettle();

    expect(api.lastUploadContentType, 'image/jpeg');
    expect(find.text('Upload failed'), findsOneWidget);
    expect(find.text('Retry failed uploads'), findsOneWidget);
    expect(
      find.textContaining('Firebase Storage bucket is not set up yet.'),
      findsWidgets,
    );
  });
}

Future<void> _selectSourceImageFromGallery(
  WidgetTester tester,
  String roleLabel,
) async {
  await tester.ensureVisible(find.text(roleLabel));
  await tester.pumpAndSettle();
  await tester.tap(find.text(roleLabel));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Choose image'));
  for (var i = 0; i < 40; i++) {
    await tester.runAsync(() async {
      await Future<void>.delayed(const Duration(milliseconds: 50));
    });
    await tester.pump();
    if (find
        .bySemanticsLabel(
          RegExp('^${RegExp.escape(roleLabel)} source image Pending upload'),
        )
        .evaluate()
        .isNotEmpty) {
      break;
    }
  }
  await tester.pumpAndSettle();
}

Future<List<Never>> _emptyCameras() async => const [];

const _session = AuthSession(
  uid: 'user-1',
  email: 'sample@example.com',
  displayName: 'Sample Yoon',
);

const _allRequiredRoleIds = [
  'front_wall',
  'front_right_corner',
  'right_wall',
  'back_right_corner',
  'back_wall',
  'back_left_corner',
  'left_wall',
  'front_left_corner',
];

FirebaseAppBootstrapResult _bootstrap(AuthRepository authRepository) {
  return FirebaseAppBootstrapResult(
    authRepository: authRepository,
    adminRepository: const DisabledFirebaseAdminRepository(),
    floorPlanRepository: const DisabledFirebaseFloorPlanRepository(),
    geometryRepository: const DisabledFirebaseGeometryRepository(),
    layoutRepository: const DisabledFirebaseLayoutRepository(),
    projectRepository: const DisabledFirebaseProjectRepository(),
    reconstructionRepository: const DisabledFirebaseReconstructionRepository(),
    roomDimensionsRepository: const DisabledFirebaseRoomDimensionsRepository(),
    sceneUnderstandingRepository:
        const DisabledFirebaseSceneUnderstandingRepository(),
    sourceImageRepository: const DisabledFirebaseSourceImageRepository(),
    sourceImageUploader: const DisabledFirebaseSourceImageUploader(),
    userRepository: DisabledFirebaseUserRepository(),
    backendMode: BackendMode.firebase,
  );
}

class _FakeAuthRepository implements AuthRepository {
  _FakeAuthRepository({this.session});

  final AuthSession? session;

  @override
  Stream<AuthSession?> authStateChanges() => Stream.value(session);

  @override
  Future<String?> idToken() async => 'token';

  @override
  Future<void> signInWithGoogle() async {}

  @override
  Future<void> signOut() async {}
}

class _QueuedImagePickerPlatform extends ImagePickerPlatform {
  _QueuedImagePickerPlatform(List<XFile> images)
    : _images = Queue<XFile>.from(images);

  final Queue<XFile> _images;
  int pickCount = 0;

  @override
  Future<XFile?> getImageFromSource({
    required ImageSource source,
    ImagePickerOptions options = const ImagePickerOptions(),
  }) async {
    pickCount += 1;
    if (_images.isEmpty) return null;
    return _images.removeFirst();
  }
}

class _FakeProjectApi extends ProjectApi {
  _FakeProjectApi({
    required super.authRepository,
    List<String> capturedRoleIds = const ['front_wall', 'right_wall'],
    this.currentReconstructionStatus,
    this.latestFloorPlanId,
    this.deleteError,
    this.uploadError,
    this.uploadGate,
  }) : capturedRoleIds = List<String>.from(capturedRoleIds);

  final now = DateTime.utc(2026, 6, 5, 12);
  final List<String> capturedRoleIds;
  String? currentReconstructionStatus;
  String? latestFloorPlanId;
  final ProjectApiException? deleteError;
  final ProjectApiException? uploadError;
  final Completer<void>? uploadGate;
  final List<String> uploadedRoleIds = [];
  String? lastUploadContentType;
  String projectName = 'Living Room Renovation';
  String? projectDescription;
  SavedLayout? savedLayout;
  bool deleted = false;
  int activeUploads = 0;
  int maxConcurrentUploads = 0;
  int saveLayoutCount = 0;

  @override
  Future<List<RoomProject>> listProjects() async => deleted ? [] : [_project];

  @override
  Future<RoomProject> getProject(String projectId) async {
    if (deleted) {
      throw const ProjectApiException('Project not found.', code: 'not_found');
    }
    return _project;
  }

  @override
  Future<RoomProject> createProject({
    required String name,
    String? description,
  }) async {
    return RoomProject(
      id: 'project-created',
      userId: _session.uid,
      name: name,
      description: description,
      createdAt: now,
      updatedAt: now,
    );
  }

  @override
  Future<RoomProject> updateProject({
    required String projectId,
    required String name,
    String? description,
  }) async {
    projectName = name;
    projectDescription = description;
    return _project;
  }

  @override
  Future<void> deleteProject(String projectId) async {
    final error = deleteError;
    if (error != null) throw error;
    deleted = true;
  }

  @override
  Future<RoomDimensions?> getRoomDimensions({required String projectId}) async {
    return _dimensions;
  }

  @override
  Future<CaptureSessionSnapshot?> loadLatestCaptureSession({
    required String projectId,
  }) async {
    return _captureSnapshot;
  }

  @override
  Future<RoomDimensions> saveRoomDimensions({
    required String projectId,
    required double widthValue,
    required double depthValue,
    double? heightValue,
  }) async {
    return _dimensions;
  }

  @override
  Future<CaptureSession> createCaptureSession({
    required String projectId,
    bool depthEnabled = false,
    String? notes,
  }) async {
    return _captureSnapshot.session;
  }

  @override
  Future<CaptureImage> uploadCaptureImage({
    required String projectId,
    required String captureSessionId,
    required String role,
    required String filename,
    required String contentType,
    required Uint8List bytes,
    int? widthPx,
    int? heightPx,
    int? captureOrder,
    List<CaptureDepthArtifactRef> depthArtifactRefs = const [],
    Map<String, Object?>? cameraPose,
    String? depthWarning,
    void Function(double progress)? onProgress,
  }) async {
    lastUploadContentType = contentType;
    activeUploads += 1;
    if (activeUploads > maxConcurrentUploads) {
      maxConcurrentUploads = activeUploads;
    }
    onProgress?.call(0.2);
    try {
      final gate = uploadGate;
      if (gate != null) await gate.future;
      final error = uploadError;
      if (error != null) throw error;
      onProgress?.call(1);
      uploadedRoleIds.add(role);
      if (!capturedRoleIds.contains(role)) {
        capturedRoleIds.add(role);
      }
    } finally {
      activeUploads -= 1;
    }
    return _captureImage(role);
  }

  @override
  Future<SavedLayout> loadLatestLayout({required String projectId}) async {
    return savedLayout ?? _savedLayout;
  }

  @override
  Future<SavedLayout> saveLayout({
    required String projectId,
    required Map<String, Object?> roomDimensions,
    required Map<String, Object?> floorPlan,
    required Map<String, Object?> sourceMetadata,
    required List<Map<String, Object?>> furnitureObjects,
    required Map<String, Object?> editorScene,
  }) async {
    saveLayoutCount += 1;
    savedLayout = SavedLayout(
      id: 'layout-$saveLayoutCount',
      projectId: projectId,
      userId: _session.uid,
      roomDimensions: roomDimensions,
      floorPlan: floorPlan,
      sourceMetadata: sourceMetadata,
      furnitureObjects: furnitureObjects,
      editorScene: editorScene,
      createdAt: now,
      updatedAt: now,
    );
    return savedLayout!;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);

  RoomProject get _project => RoomProject(
    id: 'project-1',
    userId: _session.uid,
    name: projectName,
    description:
        projectDescription ?? '${capturedRoleIds.length} images · 5.2 x 6.0 m',
    latestFloorPlanId: latestFloorPlanId,
    currentReconstructionStatus: currentReconstructionStatus,
    createdAt: now,
    updatedAt: now,
  );

  SavedLayout get _savedLayout => SavedLayout(
    id: 'layout-1',
    projectId: 'project-1',
    userId: _session.uid,
    roomDimensions: const {
      'width_value': 5.2,
      'depth_value': 6.0,
      'height_value': 2.8,
      'unit': 'meters',
    },
    floorPlan: const {
      'floor_plan_id': 'floor-plan-1',
      'coordinate_space': 'meters',
      'quality_status': 'success',
      'floor_polygon': [
        {'x': 0.0, 'y': 0.0},
        {'x': 5.2, 'y': 0.0},
        {'x': 5.2, 'y': 6.0},
        {'x': 0.0, 'y': 6.0},
      ],
      'structural_fixtures': [
        {
          'fixture_id': 'door-1',
          'category': 'door',
          'position_m': {'x': 2.2, 'z': 0.0},
          'size_m': {'x': 0.9, 'z': 0.1},
          'rotation_deg': 0.0,
        },
        {
          'fixture_id': 'window-1',
          'category': 'window',
          'position_m': {'x': 5.2, 'z': 3.1},
          'size_m': {'x': 1.2, 'z': 0.1},
          'rotation_deg': 90.0,
        },
      ],
    },
    sourceMetadata: const {
      'source_image_id': 'source-front_wall',
      'reconstruction_job_id': 'job-1',
      'reconstruction_status': 'succeeded',
    },
    furnitureObjects: const [
      {
        'id': 'furniture-chair-1',
        'category': 'chair',
        'position': {'x': 1.4, 'y': 1.6},
        'size': {
          'width_meters': 0.8,
          'depth_meters': 0.7,
          'height_meters': 0.9,
        },
        'rotation_degrees': 0.0,
        'color': '#64748b',
        'label': 'Chair',
        'locked': false,
      },
    ],
    editorScene: const {'scene_id': 'scene-1', 'view_mode': '2d'},
    createdAt: now,
    updatedAt: now,
  );

  RoomDimensions get _dimensions => RoomDimensions(
    projectId: 'project-1',
    userId: _session.uid,
    widthValue: 5.2,
    depthValue: 6.0,
    heightValue: 2.8,
    unit: 'meters',
    heightSource: 'user',
    createdAt: now,
    updatedAt: now,
  );

  CaptureSessionSnapshot get _captureSnapshot => CaptureSessionSnapshot(
    session: CaptureSession(
      id: 'capture-1',
      projectId: 'project-1',
      userId: _session.uid,
      roomDimensionsId: 'dimensions-1',
      captureMethod: 'guided_mobile',
      depthEnabled: false,
      createdAt: now,
      updatedAt: now,
    ),
    images: [for (final role in capturedRoleIds) _captureImage(role)],
  );

  CaptureImage _captureImage(String role) => CaptureImage(
    id: 'image-$role',
    captureSessionId: 'capture-1',
    projectId: 'project-1',
    userId: _session.uid,
    sourceImageId: 'source-$role',
    role: role,
    storagePath: 'users/user-1/projects/project-1/$role.jpg',
    contentType: 'image/jpeg',
    widthPx: 1600,
    heightPx: 900,
    captureOrder: 0,
    createdAt: now,
    updatedAt: now,
  );
}
