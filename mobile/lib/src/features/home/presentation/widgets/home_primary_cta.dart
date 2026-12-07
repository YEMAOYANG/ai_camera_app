import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:warm_sight/src/app/router/app_route.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/features/home/domain/home_models.dart';
import 'package:warm_sight/src/features/home/presentation/widgets/home_shared.dart';
import 'package:warm_sight/src/features/setup/presentation/add_camera_sheet.dart';
import 'package:warm_sight/src/shared/widgets/app_tactile_primitives.dart';

class HomePrimaryCtaBar extends StatelessWidget {
  const HomePrimaryCtaBar({
    super.key,
    required this.cta,
    required this.showLiveCareLink,
  });

  final HomePrimaryCta cta;
  final bool showLiveCareLink;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (cta.kind != HomePrimaryCtaKind.none) ...[
          AppAnchorHeroCard(
            onTap: () => _handlePrimaryTap(context),
            padding: const EdgeInsets.fromLTRB(16, 14, 14, 14),
            child: Row(
              children: [
                DecoratedBox(
                  decoration: BoxDecoration(
                    color: p.gold.withValues(alpha: 0.16),
                    shape: BoxShape.circle,
                  ),
                  child: SizedBox.square(
                    dimension: 40,
                    child: Icon(
                      cta.kind == HomePrimaryCtaKind.pendingActions
                          ? Icons.star_rounded
                          : cta.kind == HomePrimaryCtaKind.connectCamera
                          ? Icons.videocam_outlined
                          : Icons.shield_outlined,
                      color: p.gold,
                      size: 22,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        cta.label,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: p.onAnchor,
                          fontFamily: AppTypography.systemFont,
                          fontSize: 14.5,
                          fontWeight: FontWeight.w800,
                          height: 1.25,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        cta.kind == HomePrimaryCtaKind.pendingActions
                            ? '轻点或长按快速前往处理'
                            : '点击继续配置家庭看护',
                        style: TextStyle(
                          color: p.onAnchorMuted,
                          fontFamily: AppTypography.systemFont,
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                AppLongPressConfirmPill(
                  label: cta.kind == HomePrimaryCtaKind.pendingActions
                      ? '去确认'
                      : '去查看',
                  onConfirmed: () => _handlePrimaryTap(context),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
        ],
        if (showLiveCareLink)
          HomePressable(
            onTap: () => context.go(AppRoute.live.path),
            child: Semantics(
              button: true,
              label: '进入实时看护',
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      Icons.videocam_outlined,
                      size: 16,
                      color: p.isDusk ? p.gold : p.sage,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      '进入实时看护',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: p.isDusk ? p.gold : p.ink,
                        fontFamily: AppTypography.systemFont,
                        fontSize: 13.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }

  void _handlePrimaryTap(BuildContext context) {
    switch (cta.kind) {
      case HomePrimaryCtaKind.connectCamera:
        showAddCameraSheet(context);
      case HomePrimaryCtaKind.pendingActions:
      case HomePrimaryCtaKind.checkDevice:
        if (cta.routePath != null) context.go(cta.routePath!);
      case HomePrimaryCtaKind.none:
        break;
    }
  }
}
