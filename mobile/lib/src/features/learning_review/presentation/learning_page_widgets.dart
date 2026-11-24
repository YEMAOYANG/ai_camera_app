import 'package:flutter/material.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/shared/widgets/app_surface.dart';

/// A quiet paper surface for a single form or a related group of records.
class LearningPaper extends StatelessWidget {
  const LearningPaper({
    required this.child,
    this.color = AppColors.surface,
    this.padding = const EdgeInsets.all(16),
    super.key,
  });

  final Widget child;
  final Color color;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => AppSurface(
    color: color,
    padding: EdgeInsets.zero,
    child: Material(
      type: MaterialType.transparency,
      borderRadius: BorderRadius.circular(AppRadii.cardMedium),
      clipBehavior: Clip.antiAlias,
      child: Padding(padding: padding, child: child),
    ),
  );
}

class LearningNotice extends StatelessWidget {
  const LearningNotice({
    required this.message,
    this.title,
    this.icon = Icons.info_outline_rounded,
    this.color = AppColors.brandDeep,
    this.background = AppColors.brandSageWash,
    super.key,
  });

  final String message;
  final String? title;
  final IconData icon;
  final Color color;
  final Color background;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 8),
    child: AppSurface(
      color: background,
      borderColor: background,
      child: Padding(
        padding: EdgeInsets.zero,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Icon(icon, size: 20, color: color),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (title != null) ...[
                    Text(
                      title!,
                      style: TextStyle(
                        color: color,
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        height: 1.45,
                      ),
                    ),
                    const SizedBox(height: 4),
                  ],
                  Text(
                    message,
                    style: TextStyle(color: color, fontSize: 13, height: 1.65),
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

/// Keeps long evidence readable in the list and in its expanded state.
class LearningDisclosure extends StatelessWidget {
  const LearningDisclosure({
    required this.title,
    required this.children,
    this.subtitle,
    this.leading,
    this.initiallyExpanded = false,
    this.onExpansionChanged,
    super.key,
  });

  final Widget title;
  final Widget? subtitle;
  final Widget? leading;
  final bool initiallyExpanded;
  final ValueChanged<bool>? onExpansionChanged;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => ExpansionTile(
    initiallyExpanded: initiallyExpanded,
    onExpansionChanged: onExpansionChanged,
    leading: leading,
    title: DefaultTextStyle.merge(
      style: const TextStyle(
        fontSize: 15,
        height: 1.5,
        fontWeight: FontWeight.w600,
        color: AppColors.ink,
      ),
      child: title,
    ),
    subtitle: subtitle == null
        ? null
        : Padding(
            padding: const EdgeInsets.only(top: 5),
            child: DefaultTextStyle.merge(
              style: const TextStyle(
                fontSize: 12,
                height: 1.6,
                color: AppColors.mutedStrong,
              ),
              child: subtitle!,
            ),
          ),
    tilePadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
    childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 18),
    expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
    backgroundColor: AppColors.surfaceTinted,
    collapsedBackgroundColor: Colors.transparent,
    shape: const Border(bottom: BorderSide(color: AppColors.shellRule)),
    collapsedShape: const Border(
      bottom: BorderSide(color: AppColors.shellRule),
    ),
    iconColor: AppColors.brandSage,
    collapsedIconColor: AppColors.mutedStrong,
    children: [
      for (final child in children)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: DefaultTextStyle.merge(
            style: const TextStyle(fontSize: 14, height: 1.65),
            child: child,
          ),
        ),
    ],
  );
}

class LearningStatus extends StatelessWidget {
  const LearningStatus(
    this.label, {
    this.color = AppColors.brandSage,
    super.key,
  });

  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(Icons.circle, size: 6, color: color),
      const SizedBox(width: 6),
      Flexible(
        child: Text(
          label,
          style: TextStyle(color: color, fontSize: 12, height: 1.5),
        ),
      ),
    ],
  );
}
