import 'package:flutter/material.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';

class AppListRow extends StatelessWidget {
  const AppListRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    this.trailing,
    this.tone = AppListRowTone.neutral,
    this.onTap,
    this.subtitleMaxLines = 2,
    super.key,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final Widget? trailing;
  final AppListRowTone tone;
  final VoidCallback? onTap;
  final int subtitleMaxLines;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final color = switch (tone) {
      AppListRowTone.blue => p.isDusk ? p.gold : p.anchor,
      AppListRowTone.green => p.sage,
      AppListRowTone.amber => p.warningText,
      AppListRowTone.red => p.danger,
      AppListRowTone.neutral => p.ink,
    };

    final child = Padding(
      padding: const EdgeInsets.symmetric(vertical: 11),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          DecoratedBox(
            decoration: BoxDecoration(
              color: color.withValues(alpha: p.isDusk ? 0.16 : 0.08),
              borderRadius: BorderRadius.circular(11),
            ),
            child: SizedBox.square(
              dimension: 34,
              child: Icon(icon, color: color, size: 19),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: p.ink,
                    fontFamily: AppTypography.systemFont,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    height: 1.25,
                    letterSpacing: 0,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  subtitle,
                  maxLines: subtitleMaxLines,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: p.mutedStrong,
                    fontFamily: AppTypography.systemFont,
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                    height: 1.42,
                    letterSpacing: 0,
                  ),
                ),
              ],
            ),
          ),
          if (trailing != null) ...[const SizedBox(width: 10), trailing!],
          if (onTap != null && trailing == null) ...[
            const SizedBox(width: 8),
            Icon(Icons.chevron_right, color: p.muted, size: 18),
          ],
        ],
      ),
    );

    if (onTap == null) return child;

    return Material(
      type: MaterialType.transparency,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppRadii.card),
        child: child,
      ),
    );
  }
}

enum AppListRowTone { neutral, blue, green, amber, red }
