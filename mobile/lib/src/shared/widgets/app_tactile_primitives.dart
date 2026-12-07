import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';

/// Tactile sculpted ceramic/linen vessel with specular top rim and soft
/// ink-tinted ambient shadow (Plates 1–6).
class AppSculptedCard extends StatefulWidget {
  const AppSculptedCard({
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.radius = 22,
    this.color,
    this.borderColor,
    this.onTap,
    this.elevated = true,
    super.key,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final Color? color;
  final Color? borderColor;
  final VoidCallback? onTap;
  final bool elevated;

  @override
  State<AppSculptedCard> createState() => _AppSculptedCardState();
}

class _AppSculptedCardState extends State<AppSculptedCard> {
  var _pressed = false;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final disableAnimations = MediaQuery.disableAnimationsOf(context);
    final bg = widget.color ?? p.surface;
    final border = widget.borderColor ?? p.borderSoft;

    final card = DecoratedBox(
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(widget.radius),
        border: Border.all(color: border),
        boxShadow: [
          if (widget.elevated)
            BoxShadow(
              color: p.shadowColor,
              blurRadius: p.isDusk ? 22 : 18,
              offset: const Offset(0, 6),
            ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(widget.radius),
        child: DecoratedBox(
          decoration: BoxDecoration(
            border: Border(
              top: BorderSide(color: p.specularRim, width: 1),
            ),
          ),
          child: Padding(padding: widget.padding, child: widget.child),
        ),
      ),
    );

    if (widget.onTap == null) return card;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: widget.onTap,
      onTapDown: (_) => setState(() => _pressed = true),
      onTapCancel: () => setState(() => _pressed = false),
      onTapUp: (_) => setState(() => _pressed = false),
      child: AnimatedScale(
        scale: disableAnimations || !_pressed ? 1.0 : 0.978,
        duration: AppMotion.duration(context, 130),
        curve: Curves.easeOutCubic,
        child: card,
      ),
    );
  }
}

/// Signature Deep Ink-Teal sculptural anchor card with burnished warm-gold rim
/// used for Single-Focus Decision cards, Family Growth Passport, and Editorial
/// Report Heroes (Plates 1, 3, 6).
class AppAnchorHeroCard extends StatefulWidget {
  const AppAnchorHeroCard({
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.radius = 24,
    this.onTap,
    super.key,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final VoidCallback? onTap;

  @override
  State<AppAnchorHeroCard> createState() => _AppAnchorHeroCardState();
}

class _AppAnchorHeroCardState extends State<AppAnchorHeroCard> {
  var _pressed = false;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final disableAnimations = MediaQuery.disableAnimationsOf(context);

    final box = DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [p.anchor, p.anchorDeep],
        ),
        borderRadius: BorderRadius.circular(widget.radius),
        border: Border.all(color: p.anchorBorder, width: 1.15),
        boxShadow: [
          BoxShadow(
            color: p.anchorDeep.withValues(alpha: p.isDusk ? 0.55 : 0.24),
            blurRadius: 22,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(widget.radius),
        child: Stack(
          children: [
            Positioned(
              top: -36,
              right: -28,
              child: IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: RadialGradient(
                      colors: [
                        p.gold.withValues(alpha: 0.18),
                        p.gold.withValues(alpha: 0),
                      ],
                    ),
                  ),
                  child: const SizedBox.square(dimension: 130),
                ),
              ),
            ),
            Padding(padding: widget.padding, child: widget.child),
          ],
        ),
      ),
    );

    if (widget.onTap == null) return box;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: widget.onTap,
      onTapDown: (_) => setState(() => _pressed = true),
      onTapCancel: () => setState(() => _pressed = false),
      onTapUp: (_) => setState(() => _pressed = false),
      child: AnimatedScale(
        scale: disableAnimations || !_pressed ? 1.0 : 0.98,
        duration: AppMotion.duration(context, 130),
        curve: Curves.easeOutCubic,
        child: box,
      ),
    );
  }
}

/// Warm-gold pill button supporting both instant tap (for accessibility & quick
/// confirmation) and a 550ms tactile hold-to-confirm progress ring with haptic
/// feedback (Plate 1).
class AppLongPressConfirmPill extends StatefulWidget {
  const AppLongPressConfirmPill({
    required this.label,
    required this.onConfirmed,
    this.loading = false,
    super.key,
  });

  final String label;
  final VoidCallback? onConfirmed;
  final bool loading;

  @override
  State<AppLongPressConfirmPill> createState() =>
      _AppLongPressConfirmPillState();
}

class _AppLongPressConfirmPillState extends State<AppLongPressConfirmPill>
    with SingleTickerProviderStateMixin {
  late final AnimationController _holdController;
  var _completedViaHold = false;

  @override
  void initState() {
    super.initState();
    _holdController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 520),
    )..addStatusListener((status) {
        if (status == AnimationStatus.completed && !_completedViaHold) {
          _completedViaHold = true;
          unawaited(HapticFeedback.mediumImpact());
          widget.onConfirmed?.call();
          _holdController.reset();
        }
      });
  }

  @override
  void dispose() {
    _holdController.dispose();
    super.dispose();
  }

  void _startHold() {
    if (widget.onConfirmed == null || widget.loading) return;
    _completedViaHold = false;
    unawaited(HapticFeedback.selectionClick());
    _holdController.forward(from: 0);
  }

  void _cancelHold() {
    if (_holdController.isAnimating) {
      _holdController.reverse();
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final enabled = widget.onConfirmed != null && !widget.loading;
    return Semantics(
      button: true,
      enabled: enabled,
      label: widget.label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: enabled
            ? () {
                if (_completedViaHold) {
                  _completedViaHold = false;
                  return;
                }
                unawaited(HapticFeedback.lightImpact());
                widget.onConfirmed?.call();
              }
            : null,
        onLongPressStart: enabled ? (_) => _startHold() : null,
        onLongPressEnd: (_) => _cancelHold(),
        onLongPressCancel: _cancelHold,
        child: AnimatedBuilder(
          animation: _holdController,
          builder: (context, child) {
            final t = _holdController.value;
            return Transform.scale(
              scale: 1.0 - t * 0.035,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: enabled
                        ? [const Color(0xFFF3C45A), p.gold]
                        : [p.surfaceTinted, p.surfaceTinted],
                  ),
                  borderRadius: BorderRadius.circular(999),
                  boxShadow: [
                    if (enabled)
                      BoxShadow(
                        color: p.gold.withValues(alpha: 0.34),
                        blurRadius: 12,
                        offset: const Offset(0, 4),
                      ),
                  ],
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 9,
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (t > 0.01) ...[
                        SizedBox.square(
                          dimension: 15,
                          child: CustomPaint(
                            painter: _HoldRingPainter(
                              progress: t,
                              color: p.anchorDeep,
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                      ],
                      Text(
                        widget.label,
                        style: TextStyle(
                          color: enabled ? p.anchorDeep : p.muted,
                          fontFamily: AppTypography.systemFont,
                          fontSize: 13,
                          fontWeight: FontWeight.w800,
                          height: 1.15,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}

class _HoldRingPainter extends CustomPainter {
  const _HoldRingPainter({required this.progress, required this.color});

  final double progress;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (size.shortestSide - 2) / 2;
    final track = Paint()
      ..color = color.withValues(alpha: 0.22)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2;
    final active = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2
      ..strokeCap = StrokeCap.round;
    canvas.drawCircle(center, radius, track);
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius),
      -math.pi / 2,
      math.pi * 2 * progress,
      false,
      active,
    );
  }

  @override
  bool shouldRepaint(_HoldRingPainter oldDelegate) =>
      oldDelegate.progress != progress || oldDelegate.color != color;
}

/// Physical linen privacy shutter curtain that slides gently down over a live
/// viewport when privacy mode is toggled on (Plate 2).
class AppPrivacyShutterCurtain extends StatelessWidget {
  const AppPrivacyShutterCurtain({
    required this.closed,
    required this.onReopen,
    super.key,
  });

  final bool closed;
  final VoidCallback onReopen;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final duration = AppMotion.duration(context, 360);
    return IgnorePointer(
      ignoring: !closed,
      child: AnimatedSlide(
        offset: closed ? Offset.zero : const Offset(0, -1.04),
        duration: duration,
        curve: const Cubic(0.32, 0.72, 0, 1),
        child: AnimatedOpacity(
          opacity: closed ? 1 : 0,
          duration: AppMotion.duration(context, 240),
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: p.isDusk
                    ? [const Color(0xF51A2E34), const Color(0xF8132227)]
                    : [const Color(0xF5EDE6D8), const Color(0xF8E3DAC8)],
              ),
            ),
            child: Center(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    DecoratedBox(
                      decoration: BoxDecoration(
                        color: p.sage.withValues(alpha: 0.16),
                        shape: BoxShape.circle,
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Icon(
                          Icons.visibility_off_outlined,
                          color: p.sage,
                          size: 26,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      '隐私快门已合上',
                      style: TextStyle(
                        color: p.ink,
                        fontFamily: AppTypography.systemFont,
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      '画面已本地遮蔽，随时可重新打开查看',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: p.muted,
                        fontFamily: AppTypography.systemFont,
                        fontSize: 12.5,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    const SizedBox(height: 14),
                    TextButton(
                      onPressed: onReopen,
                      style: TextButton.styleFrom(
                        backgroundColor: p.surface,
                        foregroundColor: p.ink,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 18,
                          vertical: 8,
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(999),
                          side: BorderSide(color: p.border),
                        ),
                      ),
                      child: const Text('打开画面'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Reduced-motion-safe wrapper around `flutter_animate` for crisp, tasteful
/// entrance choreography that never loops or delays tests when animations are
/// disabled.
class AppMotionReveal extends StatelessWidget {
  const AppMotionReveal({
    required this.child,
    this.delayMs = 0,
    this.slideY = 0.04,
    super.key,
  });

  final Widget child;
  final int delayMs;
  final double slideY;

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) return child;
    return child
        .animate(delay: Duration(milliseconds: delayMs))
        .fadeIn(duration: 240.ms, curve: Curves.easeOutCubic)
        .slideY(
          begin: slideY,
          end: 0,
          duration: 280.ms,
          curve: Curves.easeOutCubic,
        );
  }
}
