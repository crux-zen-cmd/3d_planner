import 'package:flutter/material.dart';

class CaptureAngleDemo {
  const CaptureAngleDemo({
    required this.roleId,
    required this.title,
    required this.assetPath,
    required this.framingTip,
    required this.standHint,
  });

  final String roleId;
  final String title;
  final String assetPath;
  final String framingTip;
  final String standHint;
}

const Map<String, CaptureAngleDemo> captureAngleDemosByRoleId = {
  'front_wall': CaptureAngleDemo(
    roleId: 'front_wall',
    title: 'Front wall',
    assetPath: 'assets/capture_demos/front_wall.jpg',
    framingTip:
        'Keep the camera level in 16:9 landscape and include both the floor edge and ceiling line.',
    standHint: 'Stand near the back wall facing straight toward the front wall.',
  ),
  'front_right_corner': CaptureAngleDemo(
    roleId: 'front_right_corner',
    title: 'Front-right corner',
    assetPath: 'assets/capture_demos/front_right_corner.jpg',
    framingTip:
        'Center the vertical corner line so both adjacent walls and the floor junction stay visible.',
    standHint: 'Stand near the back-left side aiming diagonally into the front-right corner.',
  ),
  'right_wall': CaptureAngleDemo(
    roleId: 'right_wall',
    title: 'Right wall',
    assetPath: 'assets/capture_demos/right_wall.jpg',
    framingTip:
        'Frame the full wall horizontally so windows, curtains, and the floor edge are clear.',
    standHint: 'Stand near the left wall facing straight toward the right wall.',
  ),
  'back_right_corner': CaptureAngleDemo(
    roleId: 'back_right_corner',
    title: 'Back-right corner',
    assetPath: 'assets/capture_demos/back_right_corner.jpg',
    framingTip:
        'Overlap part of the right wall with the back wall so the corner seam and floor edge connect.',
    standHint: 'Stand near the front-left side aiming diagonally into the back-right corner.',
  ),
  'back_wall': CaptureAngleDemo(
    roleId: 'back_wall',
    title: 'Back wall',
    assetPath: 'assets/capture_demos/back_wall.jpg',
    framingTip:
        'Capture the entire opposite wall straight-on, keeping doorways and baseboards in frame.',
    standHint: 'Stand near the front wall facing straight toward the back wall.',
  ),
  'back_left_corner': CaptureAngleDemo(
    roleId: 'back_left_corner',
    title: 'Back-left corner',
    assetPath: 'assets/capture_demos/back_left_corner.jpg',
    framingTip:
        'Show both the back wall and left wall meeting at the corner from floor to ceiling.',
    standHint: 'Stand near the front-right side aiming diagonally into the back-left corner.',
  ),
  'left_wall': CaptureAngleDemo(
    roleId: 'left_wall',
    title: 'Left wall',
    assetPath: 'assets/capture_demos/left_wall.jpg',
    framingTip:
        'Include doors, desks, or wardrobes along the wall along with visible floor contact.',
    standHint: 'Stand near the right wall facing straight toward the left wall.',
  ),
  'front_left_corner': CaptureAngleDemo(
    roleId: 'front_left_corner',
    title: 'Front-left corner',
    assetPath: 'assets/capture_demos/front_left_corner.jpg',
    framingTip:
        'Keep the vertical corner centered to tie the left wall back into the front wall.',
    standHint: 'Stand near the back-right side aiming diagonally into the front-left corner.',
  ),
  'extra': CaptureAngleDemo(
    roleId: 'extra',
    title: 'Extra detail',
    assetPath: 'assets/capture_demos/extra.jpg',
    framingTip:
        'Capture any blocked wall section or large furniture piece while keeping floor edges visible.',
    standHint: 'Step back enough to include floor-to-furniture context.',
  ),
};

CaptureAngleDemo? captureAngleDemoForRole(String? roleId) {
  if (roleId == null) return null;
  return captureAngleDemosByRoleId[roleId];
}

Future<void> showCaptureAngleDemoDialog(
  BuildContext context, {
  required CaptureAngleDemo demo,
}) {
  return showDialog<void>(
    context: context,
    builder: (dialogContext) {
      final theme = Theme.of(dialogContext);
      final screenSize = MediaQuery.sizeOf(dialogContext);
      final maxWidth = screenSize.width > screenSize.height ? 520.0 : 420.0;

      return Dialog(
        backgroundColor: const Color(0xFF0B0D0F),
        insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: Color(0x3A8292A0)),
        ),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: maxWidth),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    const Icon(
                      Icons.photo_camera_back_outlined,
                      color: Color(0xFF8FB4FF),
                      size: 20,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        '${demo.title} · Example shot',
                        style: theme.textTheme.titleMedium?.copyWith(
                          color: const Color(0xFFF8F8F5),
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Close example',
                      onPressed: () => Navigator.of(dialogContext).pop(),
                      icon: const Icon(Icons.close, color: Color(0xFFA7ADB0)),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(12),
                  child: AspectRatio(
                    aspectRatio: 16 / 9,
                    child: Image.asset(
                      demo.assetPath,
                      fit: BoxFit.cover,
                      errorBuilder: (_, _, _) => const ColoredBox(
                        color: Color(0xFF151719),
                        child: Center(
                          child: Icon(
                            Icons.image_outlined,
                            color: Color(0xFF6E7378),
                            size: 36,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  demo.standHint,
                  style: const TextStyle(
                    color: Color(0xFFF8F8F5),
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    height: 1.35,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  demo.framingTip,
                  style: const TextStyle(
                    color: Color(0xFFA7ADB0),
                    fontSize: 12.5,
                    height: 1.4,
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    },
  );
}

class CaptureAngleDemoCard extends StatelessWidget {
  const CaptureAngleDemoCard({
    required this.demo,
    this.compact = false,
    this.onTap,
    super.key,
  });

  final CaptureAngleDemo demo;
  final bool compact;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap ?? () => showCaptureAngleDemoDialog(context, demo: demo),
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: EdgeInsets.all(compact ? 8 : 10),
          decoration: BoxDecoration(
            color: const Color(0xFF111519),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: const Color(0x3A8292A0)),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: SizedBox(
                  width: compact ? 88 : 112,
                  child: AspectRatio(
                    aspectRatio: 16 / 9,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        Image.asset(
                          demo.assetPath,
                          fit: BoxFit.cover,
                          errorBuilder: (_, _, _) => const ColoredBox(
                            color: Color(0xFF151719),
                            child: Icon(
                              Icons.image_outlined,
                              color: Color(0xFF6E7378),
                              size: 20,
                            ),
                          ),
                        ),
                        Positioned(
                          right: 4,
                          bottom: 4,
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.72),
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: const Padding(
                              padding: EdgeInsets.all(2),
                              child: Icon(
                                Icons.zoom_in,
                                color: Color(0xFFF8F8F5),
                                size: 12,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Text(
                      'Example shot',
                      style: TextStyle(
                        color: Color(0xFF8FB4FF),
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      demo.standHint,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Color(0xFFF8F8F5),
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        height: 1.3,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Tap to preview',
                      style: TextStyle(
                        color: const Color(0xFFA7ADB0).withValues(alpha: 0.9),
                        fontSize: 11,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
