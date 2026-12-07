import 'package:flutter/material.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/features/home/domain/home_models.dart';
import 'package:warm_sight/src/shared/widgets/status_chip.dart';

IconData homeChipIcon(HomeChipKind kind) {
  return switch (kind) {
    HomeChipKind.device => Icons.sensors_outlined,
    HomeChipKind.stage => Icons.school_outlined,
    HomeChipKind.pending => Icons.fact_check_outlined,
    HomeChipKind.rhythm => Icons.event_outlined,
    HomeChipKind.profile => Icons.person_outline,
  };
}

Color homeToneColor(StatusTone tone) {
  return switch (tone) {
    StatusTone.success => AppColors.success,
    StatusTone.warning => AppColors.warning,
    StatusTone.danger => AppColors.danger,
    StatusTone.neutral => AppColors.ink,
  };
}

Color homeToneWash(StatusTone tone) {
  return switch (tone) {
    StatusTone.success => AppColors.successWash.withValues(alpha: 0.78),
    StatusTone.warning => AppColors.warningWash.withValues(alpha: 0.74),
    StatusTone.danger => AppColors.dangerWash.withValues(alpha: 0.72),
    StatusTone.neutral => AppColors.surfaceTinted,
  };
}

class HomePressable extends StatefulWidget {
  const HomePressable({super.key, required this.child, required this.onTap});

  final Widget child;
  final VoidCallback onTap;

  @override
  State<HomePressable> createState() => _HomePressableState();
}

class _HomePressableState extends State<HomePressable> {
  var _pressed = false;

  @override
  Widget build(BuildContext context) {
    final scale = MediaQuery.of(context).disableAnimations
        ? 1.0
        : (_pressed ? AppMotion.buttonPressScale : 1.0);

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: widget.onTap,
      onTapDown: (_) => setState(() => _pressed = true),
      onTapCancel: () => setState(() => _pressed = false),
      onTapUp: (_) => setState(() => _pressed = false),
      child: AnimatedScale(
        scale: scale,
        duration: AppMotion.duration(context, 150),
        curve: Curves.easeOutCubic,
        child: widget.child,
      ),
    );
  }
}

Color homeToneColorFor(BuildContext context, StatusTone tone) {
  final p = context.palette;
  return switch (tone) {
    StatusTone.success => p.sage,
    StatusTone.warning => p.warningText,
    StatusTone.danger => p.danger,
    StatusTone.neutral => p.ink,
  };
}

Color homeToneWashFor(BuildContext context, StatusTone tone) {
  final p = context.palette;
  return switch (tone) {
    StatusTone.success => p.sageWash.withValues(alpha: p.isDusk ? 0.9 : 0.78),
    StatusTone.warning => p.goldWash.withValues(alpha: p.isDusk ? 0.9 : 0.78),
    StatusTone.danger => p.dangerWash.withValues(alpha: p.isDusk ? 0.9 : 0.76),
    StatusTone.neutral => p.surface,
  };
}

class HomeSoftPanel extends StatelessWidget {
  const HomeSoftPanel({
    super.key,
    required this.child,
    this.tone = StatusTone.neutral,
    this.padding = const EdgeInsets.all(16),
  });

  final Widget child;
  final StatusTone tone;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: homeToneWashFor(context, tone),
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
          color: tone == StatusTone.neutral
              ? p.borderSoft
              : homeToneColorFor(context, tone).withValues(alpha: 0.18),
        ),
        boxShadow: [
          BoxShadow(
            color: p.shadowColor,
            blurRadius: p.isDusk ? 18 : 14,
            offset: const Offset(0, 5),
          ),
        ],
      ),
      child: Padding(padding: padding, child: child),
    );
  }
}

class HomeSectionTitle extends StatelessWidget {
  const HomeSectionTitle({
    super.key,
    required this.title,
    this.subtitle,
    this.actionLabel,
    this.onAction,
  });

  final String title;
  final String? subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: TextStyle(
                  color: p.ink,
                  fontFamily: AppTypography.systemFont,
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  height: 1.18,
                  letterSpacing: 0,
                ),
              ),
              if (subtitle != null) ...[
                const SizedBox(height: 4),
                Text(
                  subtitle!,
                  style: TextStyle(
                    color: p.muted,
                    fontFamily: AppTypography.systemFont,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    height: 1.35,
                    letterSpacing: 0,
                  ),
                ),
              ],
            ],
          ),
        ),
        if (actionLabel != null && onAction != null)
          HomePressable(
            onTap: onAction!,
            child: Semantics(
              button: true,
              label: actionLabel,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
                child: Text(
                  actionLabel!,
                  style: TextStyle(
                    color: p.isDusk ? p.gold : p.ink,
                    fontFamily: AppTypography.systemFont,
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0,
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class HomeToneIcon extends StatelessWidget {
  const HomeToneIcon({super.key, required this.icon, required this.tone});

  final IconData icon;
  final StatusTone tone;

  @override
  Widget build(BuildContext context) {
    final color = homeToneColorFor(context, tone);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(13),
      ),
      child: SizedBox(
        width: 38,
        height: 38,
        child: Center(child: Icon(icon, color: color, size: 19)),
      ),
    );
  }
}
