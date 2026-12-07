import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';

enum CameraDiscoveryVisualState {
  ready,
  permission,
  searching,
  found,
  connecting,
  success,
  notFound,
  failed,
}

/// CustomPaint layers for the nearby-camera discovery effect.
class DiscoverySonarPainter extends CustomPainter {
  DiscoverySonarPainter({
    required this.state,
    required this.progress,
    this.collapseProgress = 0,
    this.confirmPulse = 0,
  });

  final CameraDiscoveryVisualState state;
  final double progress;
  final double collapseProgress;
  final double confirmPulse;

  bool get _muted =>
      state == CameraDiscoveryVisualState.notFound ||
      state == CameraDiscoveryVisualState.failed;

  bool get _activeSearch =>
      state == CameraDiscoveryVisualState.searching ||
      state == CameraDiscoveryVisualState.found;

  bool get _connecting => state == CameraDiscoveryVisualState.connecting;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final minSide = math.min(size.width, size.height);
    final radius = minSide * 0.4;
    final breath = 0.14 + math.sin(progress * math.pi * 2) * 0.06;

    _drawAmbientGlow(canvas, center, radius, breath);
    if (!_muted && state != CameraDiscoveryVisualState.success) {
      if (_connecting) {
        _drawConnectingPulse(canvas, center, radius);
      } else if (_activeSearch) {
        // Plate 4: Organic concentric sage & warm-gold breathing water ripples
        // (zero military radar wedges, sweep lines, or crosshair grids).
        _drawOrganicRipples(canvas, center, radius);
        _drawTripleRings(canvas, center, radius);
      }
      if (state == CameraDiscoveryVisualState.found && confirmPulse > 0) {
        _drawSuccessRing(canvas, center, radius, confirmPulse);
      }
    }
  }

  void _drawAmbientGlow(
    Canvas canvas,
    Offset center,
    double radius,
    double breath,
  ) {
    final alpha = _muted ? 0.05 : breath;
    for (var layer = 0; layer < 2; layer++) {
      final scale = 1.35 + layer * 0.28;
      final rect = Rect.fromCircle(center: center, radius: radius * scale);
      final glow = Paint()
        ..shader = RadialGradient(
          colors: [
            AppColors.brandSageWash.withValues(
              alpha: alpha * (2.2 - layer * 0.4),
            ),
            AppColors.brandWarmWash.withValues(
              alpha: alpha * (1.4 - layer * 0.2),
            ),
            Colors.transparent,
          ],
          stops: const [0, 0.52, 1],
        ).createShader(rect);
      canvas.drawCircle(center, radius * scale, glow);
    }
  }

  void _drawOrganicRipples(Canvas canvas, Offset center, double radius) {
    final collapse = collapseProgress.clamp(0.0, 1.0);
    final bands = [
      (scale: 1.18, color: AppColors.brandSage, baseAlpha: 0.10),
      (scale: 0.92, color: AppColors.brandSage, baseAlpha: 0.14),
      (scale: 0.70, color: AppColors.brandWarm, baseAlpha: 0.18),
      (scale: 0.50, color: AppColors.brandWarm, baseAlpha: 0.22),
    ];
    for (var i = 0; i < bands.length; i++) {
      final b = bands[i];
      final wave = math.sin(progress * math.pi * 2 - i * 0.75) * 0.045;
      final r = radius * (b.scale + wave) * (1 - collapse * 0.32);
      canvas.drawCircle(
        center,
        r,
        Paint()
          ..color = b.color.withValues(alpha: b.baseAlpha * (1 - collapse * 0.4)),
      );
      canvas.drawCircle(
        center,
        r,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.0
          ..color = b.color.withValues(
            alpha: (b.baseAlpha * 1.45) * (1 - collapse * 0.4),
          ),
      );
    }
  }

  void _drawTripleRings(Canvas canvas, Offset center, double radius) {
    final collapse = collapseProgress.clamp(0.0, 1.0);
    const minScale = 0.36;
    for (var band = 0; band < 3; band++) {
      final phase = ((progress + band * 0.33) % 1);
      final expand = phase * (1 - collapse * 0.85);
      final ringRadius = radius * (minScale + expand * 0.92);
      final opacity = ((1 - phase) * 0.42).clamp(0.0, 0.42) * (1 - collapse);
      final color = band.isEven ? AppColors.brandSage : AppColors.brandWarm;
      canvas.drawCircle(
        center,
        ringRadius,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.0 - phase * 0.9
          ..color = color.withValues(alpha: opacity),
      );
    }
  }

  void _drawConnectingPulse(Canvas canvas, Offset center, double radius) {
    final pulse = (math.sin(progress * math.pi * 2) + 1) / 2;
    for (var i = 0; i < 2; i++) {
      final phase = ((progress + i * 0.5) % 1);
      final ringRadius = radius * (0.48 + phase * 0.42);
      final color = i == 0 ? AppColors.brandSage : AppColors.brand;
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.2
        ..color = color.withValues(alpha: (1 - phase) * 0.5 * pulse + 0.1);
      canvas.drawCircle(center, ringRadius, paint);
    }
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius * 0.16),
      progress * math.pi * 2,
      math.pi * 1.25,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.2
        ..color = AppColors.brandSoft.withValues(alpha: 0.55),
    );
  }

  void _drawSuccessRing(
    Canvas canvas,
    Offset center,
    double radius,
    double pulse,
  ) {
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.8
      ..color = AppColors.success.withValues(alpha: (1 - pulse) * 0.62);
    canvas.drawCircle(center, radius * (0.46 + pulse * 0.38), paint);
  }

  @override
  bool shouldRepaint(DiscoverySonarPainter oldDelegate) {
    return oldDelegate.state != state ||
        oldDelegate.progress != progress ||
        oldDelegate.collapseProgress != collapseProgress ||
        oldDelegate.confirmPulse != confirmPulse;
  }
}

/// Compact pulsing ring for discovered-device tile icon.
class DiscoveryIconRingPainter extends CustomPainter {
  DiscoveryIconRingPainter({required this.progress, required this.active});

  final double progress;
  final bool active;

  @override
  void paint(Canvas canvas, Size size) {
    if (!active) return;
    final center = Offset(size.width / 2, size.height / 2);
    final radius = size.width * 0.46;
    for (var i = 0; i < 2; i++) {
      final phase = ((progress + i * 0.5) % 1);
      final ringR = radius * (0.72 + phase * 0.28);
      final alpha = ((1 - phase) * 0.35).clamp(0.0, 0.35);
      canvas.drawCircle(
        center,
        ringR,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.8
          ..color = AppColors.brandSage.withValues(alpha: alpha),
      );
    }
  }

  @override
  bool shouldRepaint(DiscoveryIconRingPainter oldDelegate) {
    return oldDelegate.progress != progress || oldDelegate.active != active;
  }
}

/// Shared camera body drawing for sonar scene and device glyph.
class CameraDevicePainter extends CustomPainter {
  CameraDevicePainter({
    required this.scale,
    this.statusLightColor = AppColors.brandWarm,
    this.showLensRing = false,
    this.lensRingProgress = 0,
    this.elevated = false,
  });

  final double scale;
  final Color statusLightColor;
  final bool showLensRing;
  final double lensRingProgress;
  final bool elevated;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final minSide = math.min(size.width, size.height) * scale;
    if (elevated) {
      final podRect = Rect.fromCenter(
        center: center,
        width: minSide * 0.92,
        height: minSide * 0.88,
      );
      final podRRect = RRect.fromRectAndRadius(
        podRect,
        Radius.circular(minSide * 0.2),
      );
      canvas.drawRRect(
        podRRect.shift(const Offset(0, 4)),
        Paint()
          ..color = AppColors.brandSage.withValues(alpha: 0.12)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 12),
      );
      canvas.drawRRect(
        podRRect,
        Paint()
          ..shader = LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [
              AppColors.brandSageWash.withValues(alpha: 0.95),
              AppColors.surfaceElevated,
            ],
          ).createShader(podRect),
      );
      canvas.drawRRect(
        podRRect,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1
          ..color = AppColors.brandSage.withValues(alpha: 0.18),
      );
    }
    _drawCameraBody(
      canvas,
      center,
      minSide * (elevated ? 0.78 : 1),
      statusLightColor: statusLightColor,
      showLensRing: showLensRing,
      lensRingProgress: lensRingProgress,
    );
  }

  static void _drawCameraBody(
    Canvas canvas,
    Offset center,
    double minSide, {
    required Color statusLightColor,
    required bool showLensRing,
    required double lensRingProgress,
  }) {
    final bodyWidth = minSide * 0.66;
    final bodyHeight = minSide * 0.58;
    final bodyRect = Rect.fromCenter(
      center: center.translate(0, -minSide * 0.04),
      width: bodyWidth,
      height: bodyHeight,
    );
    final shadow = Paint()
      ..color = const Color(0x22000000)
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 12);
    canvas.drawOval(
      Rect.fromCenter(
        center: bodyRect.bottomCenter.translate(0, minSide * 0.2),
        width: bodyWidth * 0.92,
        height: minSide * 0.11,
      ),
      shadow,
    );

    final bodyPath = Path()
      ..moveTo(bodyRect.left + bodyWidth * 0.18, bodyRect.bottom)
      ..quadraticBezierTo(
        bodyRect.left,
        bodyRect.center.dy,
        bodyRect.left + bodyWidth * 0.18,
        bodyRect.top + bodyHeight * 0.1,
      )
      ..quadraticBezierTo(
        bodyRect.center.dx,
        bodyRect.top - bodyHeight * 0.08,
        bodyRect.right - bodyWidth * 0.18,
        bodyRect.top + bodyHeight * 0.1,
      )
      ..quadraticBezierTo(
        bodyRect.right,
        bodyRect.center.dy,
        bodyRect.right - bodyWidth * 0.18,
        bodyRect.bottom,
      )
      ..quadraticBezierTo(
        bodyRect.center.dx,
        bodyRect.bottom + bodyHeight * 0.08,
        bodyRect.left + bodyWidth * 0.18,
        bodyRect.bottom,
      )
      ..close();

    final bodyPaint = Paint()
      ..shader = LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          Colors.white,
          const Color(0xFFF4EEE1),
          AppColors.brandSageWash.withValues(alpha: 0.48),
        ],
        stops: const [0, 0.58, 1],
      ).createShader(bodyRect.inflate(minSide * 0.08));
    canvas.drawPath(bodyPath, bodyPaint);

    canvas.drawPath(
      bodyPath.shift(Offset(0, minSide * 0.008)),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 0.8
        ..color = Colors.white.withValues(alpha: 0.72),
    );

    final border = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2
      ..color = AppColors.brandSage.withValues(alpha: 0.22);
    canvas.drawPath(bodyPath, border);

    final lensCenter = bodyRect.center.translate(0, -minSide * 0.035);
    final lensRadius = minSide * 0.17;
    canvas.drawCircle(
      lensCenter,
      lensRadius * 1.18,
      Paint()
        ..shader = RadialGradient(
          colors: [AppColors.ink.withValues(alpha: 0.92), AppColors.ink],
        ).createShader(Rect.fromCircle(center: lensCenter, radius: lensRadius)),
    );
    canvas.drawCircle(
      lensCenter,
      lensRadius * 0.72,
      Paint()
        ..shader = RadialGradient(
          center: const Alignment(-0.35, -0.35),
          colors: [
            AppColors.brandSoft.withValues(alpha: 0.34),
            const Color(0xFF18262B),
          ],
        ).createShader(Rect.fromCircle(center: lensCenter, radius: lensRadius)),
    );
    canvas.drawCircle(
      lensCenter.translate(-minSide * 0.04, -minSide * 0.04),
      minSide * 0.035,
      Paint()..color = Colors.white.withValues(alpha: 0.82),
    );
    canvas.drawCircle(
      lensCenter,
      lensRadius * 1.08,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.2
        ..color = Colors.white.withValues(alpha: 0.34),
    );
    if (showLensRing) {
      canvas.drawArc(
        Rect.fromCircle(center: lensCenter, radius: lensRadius * 1.35),
        lensRingProgress * math.pi * 2,
        math.pi * 1.1,
        false,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.8
          ..color = AppColors.brandSoft.withValues(alpha: 0.55),
      );
    }

    final statusCenter = bodyRect.topRight.translate(
      -minSide * 0.13,
      minSide * 0.16,
    );
    canvas.drawCircle(
      statusCenter,
      minSide * 0.05,
      Paint()..color = statusLightColor.withValues(alpha: 0.35),
    );
    canvas.drawCircle(
      statusCenter,
      minSide * 0.035,
      Paint()..color = statusLightColor,
    );

    final baseRect = RRect.fromRectAndRadius(
      Rect.fromCenter(
        center: bodyRect.bottomCenter.translate(0, minSide * 0.15),
        width: bodyWidth * 0.58,
        height: minSide * 0.09,
      ),
      Radius.circular(minSide * 0.06),
    );
    canvas.drawRRect(
      baseRect,
      Paint()
        ..shader = LinearGradient(
          colors: [const Color(0xFFECE5D6), AppColors.surfaceElevated],
        ).createShader(baseRect.outerRect),
    );
    canvas.drawRRect(
      baseRect,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 0.8
        ..color = AppColors.brandSage.withValues(alpha: 0.18),
    );
  }

  @override
  bool shouldRepaint(CameraDevicePainter oldDelegate) {
    return oldDelegate.scale != scale ||
        oldDelegate.statusLightColor != statusLightColor ||
        oldDelegate.showLensRing != showLensRing ||
        oldDelegate.lensRingProgress != lensRingProgress ||
        oldDelegate.elevated != elevated;
  }
}
