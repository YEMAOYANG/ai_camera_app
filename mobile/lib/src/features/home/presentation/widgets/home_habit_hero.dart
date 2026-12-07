import 'package:flutter/material.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/features/home/domain/home_models.dart';
import 'package:warm_sight/src/features/home/presentation/widgets/home_shared.dart';
import 'package:warm_sight/src/shared/widgets/status_chip.dart';

class HomeHabitHero extends StatelessWidget {
  const HomeHabitHero({
    required this.focus,
    required this.isLoading,
    this.learnerName,
    super.key,
  });

  final HabitFocusCopy focus;
  final bool isLoading;
  final String? learnerName;

  static const _dayHeroImage = 'assets/images/home/home-hero-paper.webp';
  static const _duskHeroImage =
      'assets/images/home/home-hero-desk-evening.png';

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return LayoutBuilder(
      builder: (context, constraints) {
        final compact = constraints.maxWidth <= 360;
        final tightHeight =
            constraints.hasBoundedHeight && constraints.maxHeight <= 210;
        final expanded = constraints.maxWidth >= 636;
        final name = learnerName;
        final artWidth = (constraints.maxWidth * (name == null ? .68 : .62))
            .clamp(0.0, expanded ? 245.0 : 340.0);
        final copyWidth =
            ((constraints.maxWidth - AppSpacing.pageHorizontalExpanded * 2) *
                    .74)
                .clamp(0.0, 420.0);
        final eyebrowStyle = TextStyle(
          color: p.mutedStrong,
          fontSize: 12.5,
          fontWeight: FontWeight.w600,
          height: 1.3,
        );
        return ConstrainedBox(
          constraints: BoxConstraints(
            minHeight: constraints.constrainHeight(
              tightHeight ? constraints.maxHeight : artWidth / 1.65,
            ),
          ),
          child: Stack(
            children: [
              Positioned(
                top: -4,
                right: -12,
                width: artWidth,
                child: IgnorePointer(
                  child: Opacity(
                    opacity: p.isDusk ? 0.34 : 0.88,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(28),
                      child: Image.asset(
                        p.isDusk ? _duskHeroImage : _dayHeroImage,
                        excludeFromSemantics: true,
                        fit: BoxFit.fitWidth,
                      ),
                    ),
                  ),
                ),
              ),
              Padding(
                padding: EdgeInsets.fromLTRB(
                  AppSpacing.pageHorizontalExpanded,
                  tightHeight ? 8 : 14,
                  AppSpacing.pageHorizontalExpanded,
                  tightHeight ? 8 : 16,
                ),
                child: ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: copyWidth),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        children: [
                          Text(focus.headerTime, style: eyebrowStyle),
                          if (name == null) ...[
                            Text('·', style: eyebrowStyle),
                            Text(focus.headerTitle, style: eyebrowStyle),
                          ],
                        ],
                      ),
                      SizedBox(height: tightHeight ? 5 : 8),
                      if (isLoading)
                        const _HeroSkeleton()
                      else ...[
                        Text(
                          name == null ? focus.title : '$name的学习',
                          style: AppTypography.shellHeading.copyWith(
                            color: p.ink,
                            fontSize: compact ? 27 : 31,
                          ),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        SizedBox(height: tightHeight ? 4 : 7),
                        Text(
                          name == null ? focus.detail : focus.title,
                          maxLines: tightHeight ? 2 : 3,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: p.mutedStrong,
                            fontSize: 13.5,
                            fontWeight: FontWeight.w500,
                            height: 1.4,
                          ),
                        ),
                        if (focus.chips.isNotEmpty) ...[
                          SizedBox(height: tightHeight ? 8 : 13),
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            children: [
                              for (final chip in focus.chips)
                                _HeroStatus(chip: chip),
                            ],
                          ),
                        ],
                      ],
                    ],
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class HomeStudentQrButton extends StatelessWidget {
  const HomeStudentQrButton({required this.onTap, super.key});

  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Tooltip(
      message: '扫码登录学习网页',
      child: Semantics(
        button: true,
        enabled: onTap != null,
        label: '扫码登录学习网页',
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            key: const ValueKey('homeStudentQrScanButton'),
            onTap: onTap,
            borderRadius: BorderRadius.circular(14),
            child: SizedBox.square(
              dimension: 48,
              child: Center(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: p.surface.withValues(alpha: p.isDusk ? 0.72 : 0.88),
                    borderRadius: BorderRadius.circular(13),
                    border: Border.all(color: p.borderSoft),
                    boxShadow: [
                      BoxShadow(
                        color: p.shadowColor,
                        blurRadius: 8,
                        offset: const Offset(0, 3),
                      ),
                    ],
                  ),
                  child: SizedBox.square(
                    dimension: 38,
                    child: Icon(
                      Icons.qr_code_scanner_rounded,
                      color: onTap == null ? p.subtle : p.ink,
                      size: 20,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _HeroSkeleton extends StatelessWidget {
  const _HeroSkeleton();

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final decoration = BoxDecoration(
      color: p.sageWash.withValues(alpha: .85),
      borderRadius: BorderRadius.circular(8),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        DecoratedBox(
          decoration: decoration,
          child: const SizedBox(width: 192, height: 28),
        ),
        const SizedBox(height: 10),
        DecoratedBox(
          decoration: decoration,
          child: const SizedBox(width: 148, height: 12),
        ),
      ],
    );
  }
}

class _HeroStatus extends StatelessWidget {
  const _HeroStatus({required this.chip});

  final HomeChipSpec chip;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final color = switch (chip.tone) {
      StatusTone.success => p.sage,
      StatusTone.warning => p.warningText,
      StatusTone.danger => p.danger,
      StatusTone.neutral => p.mutedStrong,
    };
    final bg = switch (chip.tone) {
      StatusTone.success => p.sageWash,
      StatusTone.warning => p.goldWash,
      StatusTone.danger => p.dangerWash,
      StatusTone.neutral => p.surfaceSoft,
    };

    return DecoratedBox(
      decoration: BoxDecoration(
        color: bg.withValues(alpha: p.isDusk ? 0.9 : 0.86),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.16)),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(homeChipIcon(chip.kind), color: color, size: 13),
            const SizedBox(width: 5),
            Flexible(
              child: Text(
                chip.label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: color,
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
