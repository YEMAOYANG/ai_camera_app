import 'package:flutter/material.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';

enum StatusTone { neutral, success, warning, danger }

enum AttentionLevel { normal, watch, urgent }

class StatusChip extends StatelessWidget {
  const StatusChip({
    required this.label,
    this.tone = StatusTone.neutral,
    super.key,
  });

  final String label;
  final StatusTone tone;

  @override
  Widget build(BuildContext context) {
    final colors = _colors(context, tone);

    return DecoratedBox(
      decoration: BoxDecoration(
        color: colors.background,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: colors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        child: Text(
          label,
          style: TextStyle(
            color: colors.foreground,
            fontSize: 11.5,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }

  _ChipColors _colors(BuildContext context, StatusTone tone) {
    final p = context.palette;

    return switch (tone) {
      StatusTone.success => _ChipColors(
        background: p.sageWash,
        foreground: p.sage,
        border: p.sage.withValues(alpha: 0.14),
      ),
      StatusTone.warning => _ChipColors(
        background: p.goldWash,
        foreground: p.warningText,
        border: p.gold.withValues(alpha: 0.22),
      ),
      StatusTone.danger => _ChipColors(
        background: p.dangerWash,
        foreground: p.danger,
        border: p.danger.withValues(alpha: 0.16),
      ),
      StatusTone.neutral => _ChipColors(
        background: p.surfaceSoft,
        foreground: p.mutedStrong,
        border: p.borderSoft,
      ),
    };
  }
}

class StatusToneMapper {
  const StatusToneMapper._();

  static const watchLevel = AttentionLevel.watch;

  static Color colorFor(BuildContext context, AttentionLevel level) {
    final scheme = Theme.of(context).colorScheme;

    return switch (level) {
      AttentionLevel.normal => scheme.primary,
      AttentionLevel.watch => AppColors.warning,
      AttentionLevel.urgent => scheme.error,
    };
  }
}

class _ChipColors {
  const _ChipColors({
    required this.background,
    required this.foreground,
    required this.border,
  });

  final Color background;
  final Color foreground;
  final Color border;
}
