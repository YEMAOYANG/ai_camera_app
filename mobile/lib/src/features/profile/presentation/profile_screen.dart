import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:warm_sight/src/app/router/app_route.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/features/auth/application/auth_repository.dart';
import 'package:warm_sight/src/features/auth/application/session_data_invalidation.dart';
import 'package:warm_sight/src/features/points/application/point_repository.dart';
import 'package:warm_sight/src/features/points/domain/point_models.dart';
import 'package:warm_sight/src/features/profile/application/profile_repository.dart';
import 'package:warm_sight/src/features/profile/domain/profile_avatar_persona.dart';
import 'package:warm_sight/src/features/profile/domain/profile_models.dart';
import 'package:warm_sight/src/shared/domain/guardian_identity.dart';
import 'package:warm_sight/src/shared/widgets/app_bottom_sheet.dart';
import 'package:warm_sight/src/shared/widgets/app_button.dart';
import 'package:warm_sight/src/shared/widgets/app_list_row.dart';
import 'package:warm_sight/src/shared/widgets/app_screen.dart';
import 'package:warm_sight/src/shared/widgets/app_state_view.dart';
import 'package:warm_sight/src/shared/widgets/app_tactile_primitives.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final summary = ref.watch(profileSummaryProvider);
    final subscription = ref.watch(subscriptionStatusProvider);
    final account = ref.watch(accountProfileProvider);
    final identityOptions = ref.watch(guardianIdentityOptionsProvider);
    final points = ref.watch(pointsSummaryProvider);

    return AppScreen(
      title: '我的',
      fixedHeader: false,
      showHeader: false,
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.pageHorizontal,
        8,
        AppSpacing.pageHorizontal,
        AppSpacing.pageBottom,
      ),
      children: [
        summary.when(
          skipLoadingOnRefresh: true,
          data: (data) => _FamilySpaceHero(
            summary: data,
            subscription: subscription.asData?.value,
            account: account.asData?.value,
            identityOptions: identityOptions.asData?.value,
            points: points,
          ),
          loading: () => const _FamilySpaceLoading(),
          error: (error, _) => AppStateView(
            variant: AppStateVariant.serviceUnavailable,
            title: '家庭空间暂时无法同步',
            message: error is ProfileException ? error.message : '请稍后重试。',
            primaryActionLabel: '重新加载',
            onPrimaryAction: () => ref.invalidate(profileSummaryProvider),
            compact: true,
          ),
        ),
        const SizedBox(height: 16),
        const _ProfileBentoGrid(
          items: [
            _ProfileCategory(
              icon: Icons.group_outlined,
              title: '家庭与成员',
              subtitle: '成员、邀请和紧急联系人',
              path: profileFamilyHubPath,
            ),
            _ProfileCategory(
              icon: Icons.child_care_outlined,
              title: '孩子资料',
              subtitle: '昵称、年龄阶段和基础信息',
              path: profileChildPath,
              tone: AppListRowTone.green,
            ),
            _ProfileCategory(
              icon: Icons.videocam_outlined,
              title: '摄像头管理',
              subtitle: '摄像头、房间和默认设备',
              path: profileDevicesPath,
              tone: AppListRowTone.blue,
            ),
            _ProfileCategory(
              icon: Icons.insights_outlined,
              title: '看护报告',
              subtitle: '日报和周报',
              path: profileReportsHubPath,
              tone: AppListRowTone.amber,
            ),
          ],
        ),
        const SizedBox(height: 14),
        const _ProfileCategorySections(
          sections: [
            _ProfileCategorySection(
              title: '看护与安全',
              rows: [
                _ProfileCategory(
                  icon: Icons.auto_awesome_outlined,
                  title: 'AI 规则与提醒',
                  subtitle: '语音提醒、通知和隐私边界',
                  path: profileRulesHubPath,
                ),
                _ProfileCategory(
                  icon: Icons.lock_outline,
                  title: '隐私与数据',
                  subtitle: '画面授权、记录策略和儿童数据',
                  path: profilePrivacyPath,
                  tone: AppListRowTone.blue,
                ),
                _ProfileCategory(
                  icon: Icons.admin_panel_settings_outlined,
                  title: '账号安全',
                  subtitle: '登录设备和账号注销',
                  path: profileSecurityPath,
                  tone: AppListRowTone.green,
                ),
                _ProfileCategory(
                  icon: Icons.support_agent_outlined,
                  title: '帮助与反馈',
                  subtitle: '问题建议和使用帮助',
                  path: profileFeedbackPath,
                ),
                _ProfileCategory(
                  icon: Icons.info_outline,
                  title: '关于',
                  subtitle: '版本、协议和产品原则',
                  path: profileAboutPath,
                ),
              ],
            ),
          ],
        ),
        const SizedBox(height: 14),
        const _CircadianAppearanceCard(),
        const SizedBox(height: 18),
        AppDangerButton(
          label: '退出登录',
          trailing: const Icon(Icons.logout_outlined, size: 18),
          onTap: () => _confirmProfileLogout(context, ref),
        ),
      ],
    );
  }
}

Future<void> _confirmProfileLogout(BuildContext context, WidgetRef ref) async {
  final confirmed = await showAppConfirmSheet(
    context: context,
    title: '退出登录',
    message: '退出后再次进入需要手机号验证码，设备会继续执行已配置的任务和提醒。',
    confirmLabel: '退出',
    danger: true,
  );
  if (!confirmed || !context.mounted) return;
  final auth = ref.read(authRepositoryProvider);
  invalidateAuthenticatedSessionData(ref);
  await auth.logout();
  if (context.mounted) context.go(loginPath);
}

class _FamilySpaceHero extends StatelessWidget {
  const _FamilySpaceHero({
    required this.summary,
    required this.subscription,
    required this.account,
    required this.identityOptions,
    required this.points,
  });

  final ProfileSummary summary;
  final SubscriptionStatus? subscription;
  final AccountProfile? account;
  final GuardianIdentityOptions? identityOptions;
  final AsyncValue<PointsSummary> points;

  @override
  Widget build(BuildContext context) {
    final child = summary.child;
    final childText = child == null
        ? '孩子资料待完善'
        : '${child.name} · ${child.displayStage}';
    final relationship = _relationshipLabel(account: account, summary: summary);
    final relationshipKey = _relationshipKey(
      account: account,
      summary: summary,
      identityOptions: identityOptions,
      relationship: relationship,
    );
    final identityLabel =
        identityOptions?.labelForStoredValue(relationshipKey).trim() ?? '';
    final relationshipLabel = identityLabel.isNotEmpty
        ? identityLabel
        : relationship;
    final planLabel = subscription?.planLabel.isNotEmpty == true
        ? subscription!.planLabel
        : '基础版';
    final resolvedPersona = resolveGuardianAvatarPersona(
      account: account,
      summary: summary,
      relationship: relationship,
      relationshipKey: relationshipKey,
    );
    final configuredAsset =
        identityOptions?.imageAssetForKey(relationshipKey) ?? '';
    final persona = configuredAsset.isEmpty
        ? resolvedPersona
        : resolvedPersona.copyWith(assetPath: configuredAsset);

    final p = context.palette;
    return _HeroPressable(
      onTap: () => context.push(profileAccountPath),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final compact = constraints.maxWidth < 350;
          final artWidth = compact ? 108.0 : 124.0;
          final artHeight = compact ? 168.0 : 182.0;
          final artRight = compact ? 4.0 : 8.0;
          final rightReserve = compact ? 88.0 : 108.0;

          return AppAnchorHeroCard(
            radius: 24,
            padding: EdgeInsets.zero,
            child: Stack(
              children: [
                Positioned(
                  right: artRight,
                  bottom: compact ? -2 : -1,
                  child: _GuardianCharacterArt(
                    persona: persona,
                    width: artWidth,
                    height: artHeight,
                  ),
                ),
                Padding(
                  padding: EdgeInsets.fromLTRB(
                    compact ? 11 : 16,
                    16,
                    compact ? 10 : 12,
                    14,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Padding(
                        padding: EdgeInsets.only(right: rightReserve),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Flexible(
                                  child: Text(
                                    summary.spaceTitle,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppTypography.shellHeading.copyWith(
                                      color: p.onAnchor,
                                      fontSize: compact ? 23 : 26,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 4),
                                Icon(
                                  Icons.chevron_right,
                                  color: p.onAnchorMuted,
                                  size: 18,
                                ),
                              ],
                            ),
                            const SizedBox(height: 5),
                            Text(
                              '$relationshipLabel · ${_phoneMask(summary.phone)}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: p.onAnchorMuted,
                                fontFamily: AppTypography.systemFont,
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                                height: 1.2,
                                letterSpacing: 0,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 7,
                              runSpacing: 7,
                              children: [
                                _HeroStatusAction(
                                  key: const ValueKey('profileHeroPlanEntry'),
                                  label: planLabel,
                                  semanticLabel: '查看订阅套餐',
                                  onTap: () =>
                                      context.push(profileSubscriptionPath),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      SizedBox(height: compact ? 18 : 22),
                      Padding(
                        padding: EdgeInsets.only(right: rightReserve * 0.42),
                        child: _ChildProfileEntry(childText: childText),
                      ),
                      const SizedBox(height: 10),
                      _FamilySignalStrip(
                        signals: [
                          _FamilySignal(
                            icon: Icons.group_outlined,
                            label: '家庭成员',
                            value: '${summary.memberCount}',
                            path: profileFamilyMembersPath,
                            semanticLabel: '查看家庭成员',
                            key: const ValueKey('profileHeroMembersEntry'),
                          ),
                          _FamilySignal(
                            icon: Icons.sensors_outlined,
                            label: '已绑定设备',
                            value: '${summary.deviceCount}',
                            path: profileDevicesPath,
                            semanticLabel: '查看设备管理',
                            key: const ValueKey('profileHeroDevicesEntry'),
                          ),
                          _FamilySignal(
                            icon: Icons.stars_outlined,
                            label: '积分',
                            value: _pointsSignalValue(points),
                            tone: AppListRowTone.amber,
                            path: pointsPath,
                            semanticLabel: '查看积分账户',
                            key: const ValueKey('profileHeroPointsEntry'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _HeroPressable extends StatefulWidget {
  const _HeroPressable({required this.child, required this.onTap});

  final Widget child;
  final VoidCallback onTap;

  @override
  State<_HeroPressable> createState() => _HeroPressableState();
}

class _HeroPressableState extends State<_HeroPressable> {
  var _pressed = false;

  @override
  Widget build(BuildContext context) {
    final scale = MediaQuery.of(context).disableAnimations
        ? 1.0
        : (_pressed ? AppMotion.buttonPressScale : 1.0);

    return Semantics(
      button: true,
      label: '编辑个人信息',
      child: GestureDetector(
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
      ),
    );
  }
}

class _HeroStatusAction extends StatefulWidget {
  const _HeroStatusAction({
    required this.label,
    required this.semanticLabel,
    required this.onTap,
    super.key,
  });

  final String label;
  final String semanticLabel;
  final VoidCallback onTap;

  @override
  State<_HeroStatusAction> createState() => _HeroStatusActionState();
}

class _HeroStatusActionState extends State<_HeroStatusAction> {
  var _pressed = false;

  @override
  Widget build(BuildContext context) {
    final scale = MediaQuery.of(context).disableAnimations
        ? 1.0
        : (_pressed ? AppMotion.buttonPressScale : 1.0);

    return Semantics(
      button: true,
      label: widget.semanticLabel,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: widget.onTap,
        onTapDown: (_) => setState(() => _pressed = true),
        onTapCancel: () => setState(() => _pressed = false),
        onTapUp: (_) => setState(() => _pressed = false),
        child: AnimatedScale(
          scale: scale,
          duration: AppMotion.duration(context, 120),
          curve: Curves.easeOutCubic,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: const Color(0x38DF9E28),
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: const Color(0x88DF9E28)),
            ),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(10, 4, 7, 4),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    widget.label,
                    style: const TextStyle(
                      color: Color(0xFFFFE4A3),
                      fontFamily: AppTypography.systemFont,
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                      height: 1.12,
                      letterSpacing: 0,
                    ),
                  ),
                  const SizedBox(width: 2),
                  const Icon(
                    Icons.chevron_right,
                    color: Color(0xFFFFE4A3),
                    size: 14,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _ChildProfileEntry extends StatelessWidget {
  const _ChildProfileEntry({required this.childText});

  final String childText;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => context.push(profileChildPath),
      child: Semantics(
        button: true,
        container: true,
        excludeSemantics: true,
        label: '查看孩子资料',
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
          ),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(10, 7, 8, 7),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.child_care_outlined,
                  color: Color(0xFF9AD5B4),
                  size: 16,
                ),
                const SizedBox(width: 7),
                Flexible(
                  child: Text(
                    childText,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Color(0xFFFFFBF2),
                      fontFamily: AppTypography.systemFont,
                      fontSize: 12.2,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0,
                    ),
                  ),
                ),
                const SizedBox(width: 5),
                const Icon(
                  Icons.chevron_right,
                  color: Color(0xCCDFD9CC),
                  size: 16,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _GuardianCharacterArt extends StatelessWidget {
  const _GuardianCharacterArt({
    required this.persona,
    required this.width,
    required this.height,
  });

  final GuardianAvatarPersona persona;
  final double width;
  final double height;

  @override
  Widget build(BuildContext context) {
    final staticImage = Image.asset(
      persona.assetPath,
      key: ValueKey('guardianPersona:${persona.id}'),
      width: width,
      height: height,
      fit: BoxFit.contain,
      alignment: Alignment.bottomCenter,
      filterQuality: FilterQuality.high,
      excludeFromSemantics: true,
    );
    final shouldAnimate =
        _hasGuardianLoop(persona) && !MediaQuery.of(context).disableAnimations;
    final image = shouldAnimate
        ? Image.asset(
            persona.loopAssetPath,
            key: ValueKey('guardianPersonaAnimated:${persona.id}'),
            width: width,
            height: height,
            fit: BoxFit.contain,
            alignment: Alignment.bottomCenter,
            filterQuality: FilterQuality.high,
            gaplessPlayback: true,
            excludeFromSemantics: true,
            frameBuilder: (context, child, frame, wasSynchronouslyLoaded) {
              if (wasSynchronouslyLoaded || frame != null) return child;
              return staticImage;
            },
            errorBuilder: (context, error, stackTrace) => staticImage,
          )
        : staticImage;

    return Semantics(image: true, label: persona.semanticLabel, child: image);
  }
}

bool _hasGuardianLoop(GuardianAvatarPersona persona) {
  return persona.id == guardianMomPersona.id ||
      persona.id == guardianDadPersona.id;
}

class _FamilySpaceLoading extends StatelessWidget {
  const _FamilySpaceLoading();

  @override
  Widget build(BuildContext context) {
    return const AppLoadingState(title: '正在同步家庭空间', message: '请稍候。');
  }
}

class _ProfileCategorySections extends StatelessWidget {
  const _ProfileCategorySections({required this.sections});

  final List<_ProfileCategorySection> sections;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (var index = 0; index < sections.length; index++) ...[
          _ProfileCategoryPanel(section: sections[index]),
          if (index != sections.length - 1) const SizedBox(height: 14),
        ],
      ],
    );
  }
}

class _ProfileCategorySection {
  const _ProfileCategorySection({required this.title, required this.rows});

  final String title;
  final List<_ProfileCategory> rows;
}

class _ProfileCategory {
  const _ProfileCategory({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.path,
    this.tone = AppListRowTone.neutral,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final String path;
  final AppListRowTone tone;
}

class _ProfileBentoGrid extends StatelessWidget {
  const _ProfileBentoGrid({required this.items});

  final List<_ProfileCategory> items;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Column(
      children: [
        for (var row = 0; row < items.length; row += 2) ...[
          if (row > 0) const SizedBox(height: 10),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var col = 0; col < 2 && row + col < items.length; col++) ...[
                  if (col > 0) const SizedBox(width: 10),
                  Expanded(
                    child: _ProfileBentoTile(
                      category: items[row + col],
                      palette: p,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _ProfileBentoTile extends StatelessWidget {
  const _ProfileBentoTile({required this.category, required this.palette});

  final _ProfileCategory category;
  final AppPalette palette;

  @override
  Widget build(BuildContext context) {
    final accent = switch (category.tone) {
      AppListRowTone.green => palette.sage,
      AppListRowTone.amber => palette.gold,
      AppListRowTone.blue => palette.isDusk ? palette.gold : palette.anchor,
      AppListRowTone.red => palette.danger,
      AppListRowTone.neutral => palette.ink,
    };
    return Semantics(
      button: true,
      label: category.title,
      child: AppSculptedCard(
        onTap: () => context.push(category.path),
        radius: 20,
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            DecoratedBox(
              decoration: BoxDecoration(
                color: accent.withValues(alpha: palette.isDusk ? 0.18 : 0.10),
                borderRadius: BorderRadius.circular(12),
              ),
              child: SizedBox.square(
                dimension: 38,
                child: Icon(category.icon, color: accent, size: 20),
              ),
            ),
            const SizedBox(height: 11),
            Text(
              category.title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: palette.ink,
                fontFamily: AppTypography.systemFont,
                fontSize: 15,
                fontWeight: FontWeight.w800,
                height: 1.2,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              category.subtitle,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: palette.muted,
                fontFamily: AppTypography.systemFont,
                fontSize: 11.5,
                fontWeight: FontWeight.w500,
                height: 1.35,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CircadianAppearanceCard extends ConsumerWidget {
  const _CircadianAppearanceCard();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final pref = ref.watch(circadianThemePreferenceProvider);
    return AppSculptedCard(
      radius: 20,
      padding: const EdgeInsets.fromLTRB(15, 13, 15, 13),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                p.isDusk
                    ? Icons.dark_mode_outlined
                    : Icons.wb_sunny_outlined,
                size: 18,
                color: p.isDusk ? p.gold : p.sage,
              ),
              const SizedBox(width: 8),
              Text(
                '显示与睡前护眼',
                style: TextStyle(
                  color: p.ink,
                  fontSize: 14.5,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              for (final option in const [
                (CircadianThemePreference.daylight, '日间微光'),
                (CircadianThemePreference.dusk, '睡前护眼'),
                (CircadianThemePreference.auto, '按时间自动'),
              ]) ...[
                if (option.$1 != CircadianThemePreference.daylight)
                  const SizedBox(width: 8),
                Expanded(
                  child: GestureDetector(
                    onTap: () {
                      unawaited(HapticFeedback.selectionClick());
                      unawaited(
                        ref
                            .read(circadianThemePreferenceProvider.notifier)
                            .setPreference(option.$1),
                      );
                    },
                    child: AnimatedContainer(
                      duration: AppMotion.duration(context, 180),
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      decoration: BoxDecoration(
                        color: pref == option.$1
                            ? (p.isDusk ? p.gold : p.anchor)
                            : p.surfaceSoft,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: pref == option.$1
                              ? Colors.transparent
                              : p.borderSoft,
                        ),
                      ),
                      child: Text(
                        option.$2,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: pref == option.$1
                              ? (p.isDusk ? p.anchorDeep : p.onAnchor)
                              : p.mutedStrong,
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

class _ProfileCategoryPanel extends StatelessWidget {
  const _ProfileCategoryPanel({required this.section});

  final _ProfileCategorySection section;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AppSculptedCard(
      radius: 20,
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(left: 2, bottom: 8),
            child: Text(
              section.title,
              style: TextStyle(
                color: p.ink,
                fontFamily: AppTypography.systemFont,
                fontSize: 15.5,
                fontWeight: FontWeight.w800,
                height: 1.2,
                letterSpacing: 0,
              ),
            ),
          ),
          Column(
            children: [
              for (var index = 0; index < section.rows.length; index++)
                _ProfileCategoryRow(
                  category: section.rows[index],
                  emphasized: index == 0,
                  last: index == section.rows.length - 1,
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _ProfileCategoryRow extends StatelessWidget {
  const _ProfileCategoryRow({
    required this.category,
    required this.emphasized,
    required this.last,
  });

  final _ProfileCategory category;
  final bool emphasized;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final tone = _toneData(category.tone);
    final vertical = emphasized ? 12.0 : 10.0;
    const iconSize = 34.0;

    return _CategoryPressable(
      onTap: () => context.push(category.path),
      label: category.title,
      child: Column(
        children: [
          Padding(
            padding: EdgeInsets.fromLTRB(2, vertical, 4, vertical),
            child: Row(
              children: [
                DecoratedBox(
                  decoration: BoxDecoration(
                    color: tone.background,
                    borderRadius: BorderRadius.circular(AppRadii.card),
                  ),
                  child: SizedBox(
                    width: iconSize,
                    height: iconSize,
                    child: Center(
                      child: Icon(
                        category.icon,
                        color: tone.foreground,
                        size: 19,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        category.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: context.palette.ink,
                          fontFamily: AppTypography.systemFont,
                          fontSize: emphasized ? 15 : 14.5,
                          fontWeight: FontWeight.w700,
                          height: 1.18,
                          letterSpacing: 0,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        category.subtitle,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: context.palette.muted,
                          fontFamily: AppTypography.systemFont,
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                          height: 1.36,
                          letterSpacing: 0,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                const Icon(
                  Icons.chevron_right,
                  color: AppColors.subtle,
                  size: 19,
                ),
              ],
            ),
          ),
          if (!last)
            const Padding(
              padding: EdgeInsets.only(left: 2 + iconSize + 12, right: 4),
              child: Divider(
                height: 1,
                thickness: 1,
                color: AppColors.shellRule,
              ),
            ),
        ],
      ),
    );
  }
}

class _CategoryPressable extends StatefulWidget {
  const _CategoryPressable({
    required this.child,
    required this.onTap,
    required this.label,
  });

  final Widget child;
  final VoidCallback onTap;
  final String label;

  @override
  State<_CategoryPressable> createState() => _CategoryPressableState();
}

class _CategoryPressableState extends State<_CategoryPressable> {
  var _pressed = false;

  @override
  Widget build(BuildContext context) {
    final offset = MediaQuery.of(context).disableAnimations || !_pressed
        ? Offset.zero
        : const Offset(0, 1);

    return Semantics(
      button: true,
      label: widget.label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: widget.onTap,
        onTapDown: (_) => setState(() => _pressed = true),
        onTapCancel: () => setState(() => _pressed = false),
        onTapUp: (_) => setState(() => _pressed = false),
        child: AnimatedSlide(
          offset: offset,
          duration: AppMotion.duration(context, 140),
          curve: Curves.easeOutCubic,
          child: widget.child,
        ),
      ),
    );
  }
}

class _FamilySignalStrip extends StatelessWidget {
  const _FamilySignalStrip({required this.signals});

  final List<_FamilySignal> signals;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final dense = constraints.maxWidth < 360;
        return Row(
          children: [
            for (var index = 0; index < signals.length; index++) ...[
              Expanded(
                child: _FamilySignalItem(
                  key: signals[index].key,
                  signal: signals[index],
                  dense: dense,
                ),
              ),
              if (index != signals.length - 1) SizedBox(width: dense ? 6 : 8),
            ],
          ],
        );
      },
    );
  }
}

class _FamilySignal {
  const _FamilySignal({
    required this.icon,
    required this.label,
    required this.value,
    this.tone = AppListRowTone.green,
    this.path,
    this.semanticLabel,
    this.key,
  });

  final IconData icon;
  final String label;
  final String value;
  final AppListRowTone tone;
  final String? path;
  final String? semanticLabel;
  final Key? key;
}

class _FamilySignalItem extends StatefulWidget {
  const _FamilySignalItem({
    required this.signal,
    this.dense = false,
    super.key,
  });

  final _FamilySignal signal;
  final bool dense;

  @override
  State<_FamilySignalItem> createState() => _FamilySignalItemState();
}

class _FamilySignalItemState extends State<_FamilySignalItem> {
  var _pressed = false;

  @override
  Widget build(BuildContext context) {
    final signal = widget.signal;
    final dense = widget.dense;
    final height = dense ? 30.0 : 32.0;
    final horizontalPadding = dense ? 4.0 : 9.0;
    final iconSize = dense ? 12.0 : 15.0;
    final valueFontSize = dense ? 11.5 : 13.5;
    final labelFontSize = dense ? 10.0 : 11.0;
    final scale = MediaQuery.of(context).disableAnimations
        ? 1.0
        : (_pressed ? AppMotion.buttonPressScale : 1.0);
    final content = SizedBox(
      height: height,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: signal.tone == AppListRowTone.amber
              ? const Color(0x38DF9E28)
              : Colors.white.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: signal.tone == AppListRowTone.amber
                ? const Color(0x75DF9E28)
                : Colors.white.withValues(alpha: 0.14),
          ),
        ),
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: horizontalPadding),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Icon(
                signal.icon,
                color: signal.tone == AppListRowTone.amber
                    ? const Color(0xFFF3C662)
                    : const Color(0xFF9AD5B4),
                size: iconSize,
              ),
              SizedBox(width: dense ? 2.5 : 5),
              Text(
                signal.value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textHeightBehavior: const TextHeightBehavior(
                  applyHeightToFirstAscent: false,
                  applyHeightToLastDescent: false,
                ),
                style: TextStyle(
                  color: const Color(0xFFFFFBF2),
                  fontFamily: AppTypography.systemFont,
                  fontSize: valueFontSize,
                  fontWeight: FontWeight.w900,
                  height: 1,
                  letterSpacing: 0,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              SizedBox(width: dense ? 2 : 4),
              Flexible(
                child: Text(
                  signal.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textHeightBehavior: const TextHeightBehavior(
                    applyHeightToFirstAscent: false,
                    applyHeightToLastDescent: false,
                  ),
                  style: TextStyle(
                    color: const Color(0xCCDFD9CC),
                    fontFamily: AppTypography.systemFont,
                    fontSize: labelFontSize,
                    fontWeight: FontWeight.w700,
                    height: 1,
                    letterSpacing: 0,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );

    if (signal.path == null) return content;

    return Semantics(
      button: true,
      label: signal.semanticLabel ?? '${signal.value}${signal.label}',
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => context.push(signal.path!),
        onTapDown: (_) => setState(() => _pressed = true),
        onTapCancel: () => setState(() => _pressed = false),
        onTapUp: (_) => setState(() => _pressed = false),
        child: AnimatedScale(
          scale: scale,
          duration: AppMotion.duration(context, 120),
          curve: Curves.easeOutCubic,
          child: content,
        ),
      ),
    );
  }
}

class _ToneData {
  const _ToneData({required this.foreground, required this.background});

  final Color foreground;
  final Color background;
}

_ToneData _toneData(AppListRowTone tone) {
  return switch (tone) {
    AppListRowTone.blue => _ToneData(
      foreground: AppColors.brand,
      background: AppColors.brand.withValues(alpha: 0.10),
    ),
    AppListRowTone.green => _ToneData(
      foreground: AppColors.success,
      background: AppColors.success.withValues(alpha: 0.10),
    ),
    AppListRowTone.amber => _ToneData(
      foreground: AppColors.warning,
      background: AppColors.warning.withValues(alpha: 0.12),
    ),
    AppListRowTone.red => _ToneData(
      foreground: AppColors.danger,
      background: AppColors.danger.withValues(alpha: 0.10),
    ),
    AppListRowTone.neutral => _ToneData(
      foreground: AppColors.ink,
      background: AppColors.ink.withValues(alpha: 0.06),
    ),
  };
}

String _relationshipLabel({
  required AccountProfile? account,
  required ProfileSummary summary,
}) {
  final relationship = account?.relationship.trim() ?? '';
  if (relationship.isNotEmpty) return relationship;
  final summaryRelationship = summary.relationship.trim();
  if (summaryRelationship.isNotEmpty) return summaryRelationship;
  return '监护人';
}

String _relationshipKey({
  required AccountProfile? account,
  required ProfileSummary summary,
  required GuardianIdentityOptions? identityOptions,
  required String relationship,
}) {
  final accountKey = account?.relationshipKey.trim() ?? '';
  if (accountKey.isNotEmpty) return accountKey;
  final summaryKey = summary.relationshipKey.trim();
  if (summaryKey.isNotEmpty) return summaryKey;
  if (identityOptions == null) return '';
  final relationshipKey = identityOptions.keyForValue(relationship);
  if (relationshipKey.isNotEmpty) return relationshipKey;
  return '';
}

String _phoneMask(String phone) {
  if (phone.length < 7) return phone.isEmpty ? '手机号待同步' : phone;
  return '${phone.substring(0, 3)} **** ${phone.substring(phone.length - 4)}';
}

String _pointsSignalValue(AsyncValue<PointsSummary> points) {
  final summary = points.asData?.value;
  if (summary != null) return '${summary.account.balance}';
  if (points.isLoading) return '同步中';
  return '待同步';
}
