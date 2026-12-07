import 'dart:async';

import 'package:easy_refresh/easy_refresh.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:warm_sight/src/app/realtime/app_realtime_helpers.dart';
import 'package:warm_sight/src/app/router/app_route.dart';
import 'package:warm_sight/src/core/state/async_value_ui.dart';
import 'package:warm_sight/src/core/state/refresh_guard.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/features/setup/presentation/add_camera_sheet.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/features/devices/application/selected_device_controller.dart';
import 'package:warm_sight/src/features/live_care/application/camera_repository.dart';
import 'package:warm_sight/src/features/live_care/domain/camera_models.dart';
import 'package:warm_sight/src/shared/widgets/app_glass_surface.dart';
import 'package:warm_sight/src/shared/widgets/app_list_row.dart';
import 'package:warm_sight/src/shared/widgets/app_screen.dart';
import 'package:warm_sight/src/shared/widgets/app_state_view.dart';
import 'package:warm_sight/src/shared/widgets/app_surface.dart';
import 'package:warm_sight/src/shared/widgets/app_tactile_primitives.dart';
import 'package:warm_sight/src/shared/widgets/status_chip.dart';

class LiveCareScreen extends ConsumerStatefulWidget {
  const LiveCareScreen({super.key});

  @override
  ConsumerState<LiveCareScreen> createState() => _LiveCareScreenState();
}

class _LiveCareScreenState extends ConsumerState<LiveCareScreen> {
  final _refreshGuard = RefreshGuard();
  var _previewRefreshing = false;
  var _privacyShutterClosed = false;
  var _refreshGeneration = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(_refreshLiveCare(analyzeFrame: false));
    });
  }

  @override
  void dispose() {
    _refreshGeneration++;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final selectedDevice = ref.watch(selectedDeviceProvider);
    if (isInitialAsyncLoad(selectedDevice)) {
      return const AppScreen(
        title: '实时看护',
        backgroundColor: AppColors.shellPaper,
        fixedHeader: false,
        showHeader: false,
        padding: EdgeInsets.fromLTRB(
          AppSpacing.pageHorizontal,
          8,
          AppSpacing.pageHorizontal,
          AppSpacing.pageBottom,
        ),
        children: [
          _LiveCareHeading(title: '实时看护'),
          SizedBox(height: 15),
          _LoadingLiveCareState(),
        ],
      );
    }
    if (selectedDevice.hasError) {
      return AppScreen(
        title: '实时看护',
        backgroundColor: AppColors.shellPaper,
        fixedHeader: false,
        showHeader: false,
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.pageHorizontal,
          8,
          AppSpacing.pageHorizontal,
          AppSpacing.pageBottom,
        ),
        children: [
          const _LiveCareHeading(title: '实时看护'),
          const SizedBox(height: 15),
          AppStateView(
            variant: AppStateVariant.serviceUnavailable,
            title: '摄像头状态暂时无法同步',
            message: '请稍后刷新。',
            primaryActionLabel: '重新加载',
            onPrimaryAction: () =>
                silentRefreshProvider(ref, selectedDeviceProvider),
            compact: true,
          ),
        ],
      );
    }
    final titleDevice = selectedDevice.asData?.value;
    if (titleDevice == null) {
      return AppScreen(
        title: '实时看护',
        backgroundColor: AppColors.shellPaper,
        fixedHeader: false,
        showHeader: false,
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.pageHorizontal,
          8,
          AppSpacing.pageHorizontal,
          AppSpacing.pageBottom,
        ),
        children: [
          const _LiveCareHeading(title: '实时看护'),
          const SizedBox(height: 15),
          AppStateView(
            variant: AppStateVariant.deviceOffline,
            title: '还没有连接摄像头',
            message: '连接后可以查看实时画面和看护提醒。',
            primaryActionLabel: '连接看护摄像头',
            onPrimaryAction: () => showAddCameraSheet(context),
            compact: true,
          ),
        ],
      );
    }
    final liveStatus = ref.watch(liveCareStatusProvider);
    final snapshotFrame = ref.watch(cameraSnapshotProvider);
    final events = ref.watch(cameraEventsProvider);
    final subtitle =
        '${titleDevice.displayLocation} · ${titleDevice.displayName}';

    return AppScreen(
      title: '实时看护',
      fixedHeader: false,
      showHeader: false,
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.pageHorizontal,
        8,
        AppSpacing.pageHorizontal,
        AppSpacing.pageBottom,
      ),
      children: [
        _LiveCareHero(
          title: '实时看护',
          subtitle: subtitle,
          status: liveStatus,
          snapshot: snapshotFrame,
          privacyShutterClosed: _privacyShutterClosed,
          onTogglePrivacyShutter: () {
            unawaited(HapticFeedback.mediumImpact());
            setState(() => _privacyShutterClosed = !_privacyShutterClosed);
          },
          onRefresh: () => unawaited(_refreshLiveCare(analyzeFrame: true)),
          previewRefreshing: _previewRefreshing,
        ),
        const SizedBox(height: 12),
        _LiveActions(
          status: liveStatus,
          previewRefreshing: _previewRefreshing,
          onRefresh: () => unawaited(_refreshLiveCare(analyzeFrame: true)),
        ),
        const SizedBox(height: 14),
        _CareFocusPanel(status: liveStatus, events: events),
      ],
    );
  }

  Future<void> _refreshLiveCare({bool analyzeFrame = false}) async {
    if (!mounted) return;
    final generation = ++_refreshGeneration;
    final device = ref.read(selectedDeviceProvider).asData?.value;

    Future<void> refreshSilently() async {
      if (!mounted || generation != _refreshGeneration) return;
      await refreshLiveCareDataSilently(ref);
    }

    if (analyzeFrame) {
      if (mounted) setState(() => _previewRefreshing = true);
      try {
        if (device != null) {
          try {
            // 全 App 的重分析限流只在 triggerMonitorAnalysis 内执行一次。
            await triggerMonitorAnalysis(ref, deviceId: device.id);
          } on CameraException catch (error) {
            applyMonitorAnalysisRefreshFailure(ref, error);
          }
        }
        if (mounted && generation == _refreshGeneration) {
          await _refreshGuard.runLight(refreshSilently);
        }
      } finally {
        if (mounted && generation == _refreshGeneration) {
          setState(() => _previewRefreshing = false);
        }
      }
      return;
    }

    await _refreshGuard.runLight(refreshSilently);
  }
}

class _LoadingLiveCareState extends StatelessWidget {
  const _LoadingLiveCareState();

  @override
  Widget build(BuildContext context) {
    return const AppStateView(
      variant: AppStateVariant.loading,
      title: '正在同步摄像头',
      message: '请稍候。',
      compact: true,
    );
  }
}

class _LiveCareHero extends StatelessWidget {
  const _LiveCareHero({
    required this.title,
    required this.subtitle,
    required this.status,
    required this.snapshot,
    required this.privacyShutterClosed,
    required this.onTogglePrivacyShutter,
    required this.onRefresh,
    this.previewRefreshing = false,
  });

  final String title;
  final String subtitle;
  final AsyncValue<LiveCareStatus> status;
  final AsyncValue<CameraSnapshotFrame> snapshot;
  final bool privacyShutterClosed;
  final VoidCallback onTogglePrivacyShutter;
  final VoidCallback onRefresh;
  final bool previewRefreshing;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final care = status.asData?.value;
    final statusInitialLoad = isInitialAsyncLoad(status);
    final label = statusInitialLoad ? '正在连接' : care?.label ?? '状态检查中';
    final tone = statusInitialLoad
        ? StatusTone.warning
        : care?.tone ?? StatusTone.neutral;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _LiveCareHeading(
          title: title,
          subtitle: subtitle,
          trailing: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              StatusChip(label: label, tone: tone),
              const SizedBox(width: 6),
              Tooltip(
                message: '看护提醒中心',
                child: IconButton(
                  onPressed: () => context.push(AppRoute.alerts.path),
                  style: IconButton.styleFrom(
                    fixedSize: const Size.square(40),
                    backgroundColor: p.surface,
                    foregroundColor: p.ink,
                    side: BorderSide(color: p.borderSoft),
                    shape: const CircleBorder(),
                  ),
                  icon: const Icon(Icons.notifications_none_rounded, size: 19),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        _LiveViewport(
          status: status,
          snapshot: snapshot,
          privacyShutterClosed: privacyShutterClosed,
          onTogglePrivacyShutter: onTogglePrivacyShutter,
          previewRefreshing: previewRefreshing,
          onRefresh: onRefresh,
        ),
      ],
    );
  }
}

class _LiveCareHeading extends StatelessWidget {
  const _LiveCareHeading({required this.title, this.subtitle, this.trailing});

  final String title;
  final String? subtitle;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Padding(
      padding: const EdgeInsets.fromLTRB(2, 7, 2, 0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: AppTypography.shellHeading.copyWith(
                    color: p.ink,
                    fontSize: 28,
                  ),
                ),
                if (subtitle != null) ...[
                  const SizedBox(height: 5),
                  Text(
                    subtitle!,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: p.mutedStrong,
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (trailing != null) ...[const SizedBox(width: 10), trailing!],
        ],
      ),
    );
  }
}

class _LiveViewport extends StatelessWidget {
  const _LiveViewport({
    required this.status,
    required this.snapshot,
    required this.privacyShutterClosed,
    required this.onTogglePrivacyShutter,
    required this.onRefresh,
    this.previewRefreshing = false,
  });

  final AsyncValue<LiveCareStatus> status;
  final AsyncValue<CameraSnapshotFrame> snapshot;
  final bool privacyShutterClosed;
  final VoidCallback onTogglePrivacyShutter;
  final VoidCallback onRefresh;
  final bool previewRefreshing;

  @override
  Widget build(BuildContext context) {
    final care = status.asData?.value;
    final frame = snapshot.asData?.value;
    final available = care?.isAvailable ?? false;
    final streamAvailable = care?.cameraStatus?.streamAvailable ?? available;
    final statusInitialLoad = isInitialAsyncLoad(status);

    if (statusInitialLoad) {
      return const _ViewportPlaceholder(
        icon: Icons.sync_outlined,
        label: '连接中',
        title: '正在确认摄像头状态',
        message: '设备、画面和语音能力会在这里同步。',
        tone: StatusTone.warning,
      );
    }

    if (care == null || !available) {
      return _ViewportPlaceholder(
        icon: Icons.videocam_off_outlined,
        label: care?.label ?? '看护不可用',
        title: '摄像头暂时不在线',
        message: care?.detail ?? '请确认设备电源和家庭网络后再刷新。',
        tone: care?.tone ?? StatusTone.danger,
        onRefresh: onRefresh,
      );
    }

    final icon = available
        ? Icons.videocam_outlined
        : Icons.videocam_off_outlined;
    final copy = _viewportCopy(status, snapshot);

    return Hero(
      tag: 'warmSightLiveViewport',
      child: AppSurface(
        color: const Color(0xFF18262B),
        borderColor: Colors.white.withValues(alpha: 0.12),
        radius: 24,
        padding: EdgeInsets.zero,
        child: AspectRatio(
          aspectRatio: 16 / 10,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(24),
            child: Stack(
              children: [
                Positioned.fill(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: const Color(0xFF1B2A30),
                      gradient: available
                          ? const LinearGradient(
                              begin: Alignment.topLeft,
                              end: Alignment.bottomRight,
                              colors: [Color(0xFF24363C), Color(0xFF16242A)],
                            )
                          : null,
                    ),
                  ),
                ),
                if (frame?.available == true && frame?.bytes != null)
                  Positioned.fill(
                    child: Image.memory(
                      frame!.bytes!,
                      fit: BoxFit.cover,
                      errorBuilder: (_, _, _) => const _ViewportIcon(
                        icon: Icons.broken_image_outlined,
                      ),
                    ),
                  )
                else
                  Positioned.fill(child: _ViewportIcon(icon: icon)),
                Positioned(
                  left: 12,
                  right: 12,
                  top: 12,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.34),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 11,
                        vertical: 7,
                      ),
                      child: Text(
                        copy,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.90),
                          fontFamily: AppTypography.systemFont,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                          height: 1.35,
                        ),
                      ),
                    ),
                  ),
                ),
                // Physical privacy shutter curtain overlay (Plate 2)
                Positioned.fill(
                  child: AppPrivacyShutterCurtain(
                    closed: privacyShutterClosed,
                    onReopen: onTogglePrivacyShutter,
                  ),
                ),
                // Floating Fresnel Liquid Glass optical control capsule (Plate 2)
                Positioned(
                  left: 14,
                  right: 14,
                  bottom: 12,
                  child: Center(
                    child: AppGlassSurface(
                      style: AppGlassStyle.overlayControl,
                      borderRadius: BorderRadius.circular(999),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 5,
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            _ViewportGlassAction(
                              icon: Icons.videocam_rounded,
                              label: '监控',
                              onTap: available && streamAvailable
                                  ? () => context.go(liveMonitorPath)
                                  : null,
                            ),
                            const SizedBox(width: 4),
                            _ViewportGlassAction(
                              icon: previewRefreshing
                                  ? Icons.sync_rounded
                                  : Icons.refresh_rounded,
                              label: '刷新',
                              onTap: previewRefreshing ? null : onRefresh,
                            ),
                            const SizedBox(width: 4),
                            _ViewportGlassAction(
                              icon: privacyShutterClosed
                                  ? Icons.visibility_outlined
                                  : Icons.visibility_off_outlined,
                              label: privacyShutterClosed ? '打开画面' : '隐私快门',
                              emphasized: privacyShutterClosed,
                              onTap: onTogglePrivacyShutter,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  String _viewportCopy(
    AsyncValue<LiveCareStatus> status,
    AsyncValue<CameraSnapshotFrame> snapshot,
  ) {
    final care = status.asData?.value;
    final frame = snapshot.asData?.value;
    if (status.isLoading) return '正在同步摄像头状态。';
    if (care == null) return '摄像头暂时不在线，请稍后刷新。';
    if (!care.isAvailable) return care.detail;
    final currentTask = care.currentTask;
    if (currentTask != null) {
      return '正在看护“${currentTask.title}”，进度会同步更新。';
    }
    if (frame?.available == true) {
      return '这是最近预览画面，点击查看实时画面可进入竖屏监控。';
    }
    if (snapshot.isLoading) return '摄像头在线，正在获取最新快照。';
    return frame?.message ?? '摄像头服务在线，真实画面暂未返回。';
  }
}

class _ViewportPlaceholder extends StatelessWidget {
  const _ViewportPlaceholder({
    required this.icon,
    required this.label,
    required this.title,
    required this.message,
    required this.tone,
    this.onRefresh,
  });

  final IconData icon;
  final String label;
  final String title;
  final String message;
  final StatusTone tone;
  final VoidCallback? onRefresh;

  @override
  Widget build(BuildContext context) {
    final accent = switch (tone) {
      StatusTone.success => AppColors.success,
      StatusTone.warning => AppColors.warning,
      StatusTone.danger => AppColors.danger,
      StatusTone.neutral => AppColors.navInactiveFg,
    };

    return AppSurface(
      color: AppColors.brandSageWash.withValues(alpha: .40),
      borderColor: AppColors.shellRule,
      radius: AppRadii.cardMedium,
      padding: const EdgeInsets.fromLTRB(16, 13, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: StatusChip(label: label, tone: tone),
          ),
          const SizedBox(height: 13),
          Icon(icon, color: accent, size: 34),
          const SizedBox(height: 11),
          Text(
            title,
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: AppColors.ink,
              fontSize: 17,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            message,
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: AppColors.mutedStrong,
              fontSize: 13,
              height: 1.45,
            ),
          ),
          if (onRefresh != null) ...[
            const SizedBox(height: 8),
            Center(
              child: TextButton.icon(
                onPressed: onRefresh,
                icon: const Icon(Icons.refresh, size: 17),
                label: const Text('刷新状态'),
              ),
            ),
          ] else
            const SizedBox(height: 12),
        ],
      ),
    );
  }
}

class _ViewportIcon extends StatelessWidget {
  const _ViewportIcon({required this.icon});

  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Icon(icon, color: Colors.white.withValues(alpha: 0.68), size: 54),
    );
  }
}

class _ViewportGlassAction extends StatelessWidget {
  const _ViewportGlassAction({
    required this.icon,
    required this.label,
    this.emphasized = false,
    this.onTap,
  });

  final IconData icon;
  final String label;
  final bool emphasized;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    return Material(
      color: emphasized
          ? Colors.white.withValues(alpha: 0.92)
          : Colors.white.withValues(alpha: enabled ? 0.14 : 0.06),
      borderRadius: BorderRadius.circular(999),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                icon,
                size: 15,
                color: emphasized
                    ? AppColors.ink
                    : Colors.white.withValues(alpha: enabled ? 0.95 : 0.45),
              ),
              const SizedBox(width: 5),
              Text(
                label,
                style: TextStyle(
                  color: emphasized
                      ? AppColors.ink
                      : Colors.white.withValues(alpha: enabled ? 0.95 : 0.45),
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _LiveActions extends StatelessWidget {
  const _LiveActions({
    required this.status,
    required this.onRefresh,
    this.previewRefreshing = false,
  });

  final AsyncValue<LiveCareStatus> status;
  final VoidCallback onRefresh;
  final bool previewRefreshing;

  @override
  Widget build(BuildContext context) {
    final available = status.asData?.value.isAvailable ?? false;
    final streamAvailable =
        status.asData?.value.cameraStatus?.streamAvailable ?? available;
    final refreshSubtitle = previewRefreshing ? '同步中…' : '同步状态';
    final actions = [
      _LiveAction(
        icon: Icons.play_arrow_rounded,
        title: '实时画面',
        subtitle: streamAvailable ? '进入监控' : '暂不可用',
        highlighted: true,
        onTap: available && streamAvailable
            ? () => context.go(liveMonitorPath)
            : null,
      ),
      _LiveAction(
        icon: Icons.refresh_outlined,
        title: available ? '刷新预览' : '重新连接',
        subtitle: refreshSubtitle,
        loading: previewRefreshing,
        onTap: previewRefreshing ? null : onRefresh,
      ),
    ];

    return LayoutBuilder(
      builder: (context, constraints) {
        final compact = constraints.maxWidth < 360;
        return Row(
          children: [
            for (var index = 0; index < actions.length; index++) ...[
              Expanded(
                child: SizedBox(
                  height: compact ? 74 : 80,
                  child: _LiveActionCard(
                    action: actions[index],
                    compact: compact,
                  ),
                ),
              ),
              if (index != actions.length - 1) const SizedBox(width: 8),
            ],
          ],
        );
      },
    );
  }
}

class _LiveAction {
  const _LiveAction({
    required this.icon,
    required this.title,
    required this.subtitle,
    this.highlighted = false,
    this.loading = false,
    this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final bool highlighted;
  final bool loading;
  final VoidCallback? onTap;
}

class _LiveActionCard extends StatelessWidget {
  const _LiveActionCard({required this.action, this.compact = false});

  final _LiveAction action;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final enabled = action.onTap != null;
    final fg = action.highlighted ? Colors.white : AppColors.ink;
    return Opacity(
      opacity: enabled ? 1 : 0.56,
      child: AppSurface(
        onTap: action.onTap,
        radius: 17,
        padding: EdgeInsets.fromLTRB(10, compact ? 8 : 10, 10, compact ? 8 : 9),
        color: action.highlighted
            ? AppColors.ink
            : Colors.white.withValues(alpha: 0.80),
        borderColor: action.highlighted ? AppColors.ink : AppColors.borderSoft,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Icon(
              action.loading ? Icons.sync_outlined : action.icon,
              color: fg,
              size: compact ? 20 : 21,
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  action.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: fg,
                    fontFamily: AppTypography.systemFont,
                    fontSize: 12.5,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 0,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  action.subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: action.highlighted
                        ? Colors.white.withValues(alpha: 0.62)
                        : AppColors.muted,
                    fontFamily: AppTypography.systemFont,
                    fontSize: 10.5,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _CareFocusPanel extends StatelessWidget {
  const _CareFocusPanel({required this.status, required this.events});

  final AsyncValue<LiveCareStatus> status;
  final AsyncValue<CameraEventsState> events;

  @override
  Widget build(BuildContext context) {
    final care = status.asData?.value;
    final currentTask = care?.currentTask;
    final monitor = care?.monitorStatus;
    final hasRefreshError = monitor?.hasRefreshError == true;
    final hasFreshObservation = monitor?.hasCurrentReliableObservation == true;
    final hasStaleObservation = monitor?.hasStaleObservation == true;
    final isPrefilterOnly =
        monitor?.lastObservationFreshness ==
        CameraObservationFreshness.prefilterOnly;
    final hasObservationDisplay =
        hasRefreshError ||
        hasFreshObservation ||
        hasStaleObservation ||
        isPrefilterOnly;
    final eventItems = events.asData?.value.items ?? const <LiveCareEvent>[];
    final summaryEvents = eventItems
        .where(
          (event) =>
              !(event.eventType == 'ptz_move' && event.status == 'failed'),
        )
        .toList();
    final recentEvent = summaryEvents.isEmpty ? null : summaryEvents.first;
    final recentHasRoutine = recentEvent?.isRoutineRecord == true;

    return AppSurface(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _SectionTitle('当前看护'),
          const SizedBox(height: 8),
          AppListRow(
            icon: hasObservationDisplay
                ? hasRefreshError
                      ? Icons.sync_problem_outlined
                      : Icons.visibility_outlined
                : currentTask == null
                ? Icons.shield_outlined
                : Icons.play_circle_outline,
            title: hasRefreshError
                ? '画面暂时无法更新'
                : hasFreshObservation
                ? monitor!.lastObservation
                : hasStaleObservation
                ? monitor!.displayObservationTitle()
                : isPrefilterOnly
                ? '画面已更新，正在整理观察结果'
                : currentTask == null
                ? '当前没有进行中的看护安排'
                : currentTask.title,
            subtitle: hasRefreshError
                ? monitor!.message.isNotEmpty
                      ? monitor.message
                      : '请稍后重新刷新。'
                : hasFreshObservation
                ? _monitorObservationSubtitle(monitor!)
                : hasStaleObservation
                ? '较早的画面结论，不作为当前状态。'
                : isPrefilterOnly
                ? '预检已更新，稍后会整理新的观察结果。'
                : currentTask == null
                ? recentHasRoutine
                      ? '最近有作息提醒，进入实时画面可查看当前状态。'
                      : '需要查看时进入实时画面，普通状态不会打扰孩子。'
                : '${currentTask.timeLabel} · 看护记录会在这里更新',
            tone: hasRefreshError
                ? AppListRowTone.amber
                : care?.isAvailable == true
                ? AppListRowTone.green
                : AppListRowTone.amber,
            subtitleMaxLines: 1,
          ),
          if (events.isLoading)
            const AppListRow(
              icon: Icons.history_toggle_off_outlined,
              title: '正在整理近期记录',
              subtitle: '正在整理最近的画面观察。',
              tone: AppListRowTone.neutral,
            )
          else if (recentEvent == null)
            AppListRow(
              icon: Icons.history_toggle_off_outlined,
              title: '还没有可靠的画面记录',
              subtitle: '看到孩子、没看到孩子或画面不可判断时会显示在这里。',
              tone: AppListRowTone.neutral,
              onTap: () => context.go(liveEventsPath),
            )
          else
            AppListRow(
              icon: Icons.history_outlined,
              title: '最近记录',
              subtitle: _recentEventPreviewSubtitle(recentEvent),
              tone: _eventListTone(recentEvent),
              onTap: () => context.go(liveEventsPath),
              subtitleMaxLines: 1,
            ),
          if (summaryEvents.length > 1) ...[
            const SizedBox(height: 12),
            Text(
              '今日温暖片刻',
              style: TextStyle(
                color: context.palette.ink,
                fontSize: 13.5,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 8),
            SizedBox(
              height: 76,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: (summaryEvents.length - 1).clamp(0, 6),
                separatorBuilder: (_, _) => const SizedBox(width: 10),
                itemBuilder: (context, index) {
                  final item = summaryEvents[index + 1];
                  final p = context.palette;
                  return SizedBox(
                    width: 186,
                    child: AppSculptedCard(
                      onTap: () => context.go(liveEventsPath),
                      radius: 16,
                      padding: const EdgeInsets.fromLTRB(12, 9, 12, 9),
                      color: p.surfaceSoft,
                      elevated: false,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            '${item.timeLabel} · ${item.recordCategoryLabel}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: p.sage,
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              fontFeatures: const [
                                FontFeature.tabularFigures(),
                              ],
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            item.displayTitle,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: p.ink,
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              height: 1.25,
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ],
      ),
    );
  }
}

AppListRowTone _eventListTone(LiveCareEvent event) {
  return switch (event.toneKey) {
    'success' => AppListRowTone.green,
    'warning' => AppListRowTone.amber,
    'danger' => AppListRowTone.red,
    _ => AppListRowTone.blue,
  };
}

String _recentEventPreviewSubtitle(LiveCareEvent event) {
  final prefix = event.recordCategoryLabel;
  return '$prefix · ${event.timeLabel} · ${event.displayTitle}：${event.displayMessage}';
}

String _playbackCardMessage(LiveCareEvent event) {
  final prefix = event.recordCategoryLabel;
  final message = event.displayMessage.trim();
  if (message.isEmpty) return prefix;
  return '$prefix · $message';
}

String _monitorObservationSubtitle(CameraMonitorStatus monitor) {
  final parts = <String>[
    monitor.lastObservationDescription,
    if (monitor.lastObservationDecisionReason.isNotEmpty)
      monitor.lastObservationDecisionReason,
  ];
  final text = parts.where((part) => part.trim().isNotEmpty).join(' · ');
  final display = parentFacingCameraObservationText(text, maxLength: 42);
  return display.isEmpty ? '这条记录来自摄像头画面。' : display;
}

class LiveEventsScreen extends ConsumerStatefulWidget {
  const LiveEventsScreen({super.key});

  @override
  ConsumerState<LiveEventsScreen> createState() => _LiveEventsScreenState();
}

class _LiveEventsScreenState extends ConsumerState<LiveEventsScreen> {
  final _scrollController = ScrollController();
  final _refreshController = EasyRefreshController(
    controlFinishRefresh: true,
    controlFinishLoad: true,
  );

  @override
  void dispose() {
    _scrollController.dispose();
    _refreshController.dispose();
    super.dispose();
  }

  Future<void> _handleRefresh() {
    return ref.read(cameraEventsProvider.notifier).refresh();
  }

  Future<bool> _handleLoadMore() {
    return ref.read(cameraEventsProvider.notifier).loadMore();
  }

  @override
  Widget build(BuildContext context) {
    final events = ref.watch(cameraEventsProvider);
    return AppScreen(
      title: '看护记录',
      subtitle: '记录画面变化和提醒情况。',
      onBack: () => context.go(AppRoute.live.path),
      scrollController: _scrollController,
      reserveBottomNavigation: false,
      refreshDisplacement: 56,
      easyRefreshController: _refreshController,
      onRefresh: _handleRefresh,
      onLoadMore: _handleLoadMore,
      children: [
        events.when(
          skipLoadingOnRefresh: true,
          loading: () =>
              const AppLoadingState(title: '正在整理最近片段', message: '请稍等一下。'),
          error: (_, _) => const AppStateView(
            variant: AppStateVariant.serviceUnavailable,
            title: '暂时拿不到回放',
            message: '稍后再试，任务记录不会受到影响。',
          ),
          data: (state) {
            final items = state.items;
            if (items.isEmpty) {
              return const AppStateView(
                variant: AppStateVariant.noData,
                title: '还没有可靠的画面记录',
                message: '看到孩子、没看到孩子或画面不可判断时会显示在这里。',
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var index = 0; index < items.length; index++) ...[
                  _PlaybackCard(
                    icon: _eventIcon(items[index]),
                    title: items[index].displayTitle,
                    time: items[index].timeLabel,
                    message: _playbackCardMessage(items[index]),
                    tone: _eventListTone(items[index]),
                  ),
                  if (index != items.length - 1) const SizedBox(height: 8),
                ],
                if (state.isLoadingMore) ...[
                  const SizedBox(height: 12),
                  const Center(
                    child: SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  ),
                ],
              ],
            );
          },
        ),
      ],
    );
  }
}

IconData _eventIcon(LiveCareEvent event) {
  if (event.category == 'camera_observation' ||
      event.category == 'child_presence') {
    return Icons.visibility_outlined;
  }
  if (event.category == 'snapshot') {
    return Icons.camera_alt_outlined;
  }
  if (event.category == 'care_reminder') {
    return Icons.record_voice_over_outlined;
  }
  if (event.category == 'camera_status') {
    return Icons.videocam_off_outlined;
  }
  return switch (event.eventType) {
    'ptz_move' => Icons.control_camera_outlined,
    'speak' => Icons.record_voice_over_outlined,
    'snapshot' => Icons.camera_alt_outlined,
    'start_monitor' || 'stop_monitor' => Icons.visibility_outlined,
    _ =>
      event.source == 'task_event'
          ? Icons.task_alt_outlined
          : Icons.play_circle_outline,
  };
}

class _PlaybackCard extends StatelessWidget {
  const _PlaybackCard({
    required this.icon,
    required this.title,
    required this.time,
    required this.message,
    required this.tone,
  });

  final IconData icon;
  final String title;
  final String time;
  final String message;
  final AppListRowTone tone;

  @override
  Widget build(BuildContext context) {
    final color = _playbackToneColor(tone);
    return AppSurface(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            DecoratedBox(
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(14),
              ),
              child: SizedBox(
                width: 40,
                height: 40,
                child: Center(child: Icon(icon, color: color, size: 20)),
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
                    style: const TextStyle(
                      color: AppColors.ink,
                      fontFamily: AppTypography.systemFont,
                      fontSize: 15,
                      fontWeight: FontWeight.w900,
                      height: 1.25,
                      letterSpacing: 0,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    time,
                    style: const TextStyle(
                      color: AppColors.muted,
                      fontFamily: AppTypography.systemFont,
                      fontSize: 11.5,
                      fontWeight: FontWeight.w700,
                      height: 1.25,
                      letterSpacing: 0,
                    ),
                  ),
                  if (message.trim().isNotEmpty) ...[
                    const SizedBox(height: 5),
                    Text(
                      message,
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontFamily: AppTypography.systemFont,
                        fontSize: 12.5,
                        fontWeight: FontWeight.w600,
                        height: 1.42,
                        letterSpacing: 0,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

Color _playbackToneColor(AppListRowTone tone) {
  return switch (tone) {
    AppListRowTone.blue => AppColors.brand,
    AppListRowTone.green => AppColors.success,
    AppListRowTone.amber => AppColors.warning,
    AppListRowTone.red => AppColors.danger,
    AppListRowTone.neutral => AppColors.ink,
  };
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.title);

  final String title;

  @override
  Widget build(BuildContext context) {
    return Text(
      title,
      style: const TextStyle(
        color: AppColors.ink,
        fontFamily: AppTypography.systemFont,
        fontSize: 16,
        fontWeight: FontWeight.w800,
        letterSpacing: 0,
      ),
    );
  }
}
