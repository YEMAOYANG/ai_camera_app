import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:warm_sight/src/app/router/app_route.dart';
import 'package:warm_sight/src/app/router/app_router.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_system_ui.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/features/devices/presentation/onvif_auto_discovery_gate.dart';
import 'package:warm_sight/src/features/points/application/point_repository.dart';
import 'package:warm_sight/src/features/profile/application/profile_repository.dart';
import 'package:warm_sight/src/features/profile/presentation/privacy_authorization_gate.dart';
import 'package:warm_sight/src/features/tasks/application/task_repository.dart';
import 'package:warm_sight/src/features/tasks/presentation/tasks_screen.dart';
import 'package:warm_sight/src/shared/widgets/app_glass_surface.dart';
import 'package:warm_sight/src/shared/widgets/app_state_view.dart';
import 'package:warm_sight/src/shared/widgets/app_toast.dart';
import 'package:warm_sight/src/shared/widgets/app_viewport.dart';

class AppShell extends ConsumerWidget {
  const AppShell({required this.child, super.key});

  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final location = GoRouterState.of(context).uri.path;
    final selectedRoute = routeFromLocation(location);
    final canAddTask =
        ref.watch(profileSummaryProvider).asData?.value.can('manage_tasks') ??
        false;
    final rail = AppViewport.sideNavigationOf(context);
    final hasRail = rail != null;
    final onLeft = rail?.edge == AppVerticalBarEdge.left;
    final railWidth = rail?.width ?? 0;
    final p = context.palette;
    final navigation = _AppTabNavigation(
      selectedRoute: selectedRoute,
      onSelected: (route) {
        if (route != selectedRoute) {
          unawaited(HapticFeedback.selectionClick());
        }
        context.go(route.path);
      },
      canAddTask: canAddTask,
      onAddTask: () => _openTaskSheet(context, ref),
      vertical: hasRail,
    );

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: p.isDusk ? AppSystemUi.dark() : AppSystemUi.light(),
      child: Scaffold(
        backgroundColor: p.canvas,
        extendBody: true,
        body: Stack(
          children: [
            Positioned.fill(
              left: hasRail && onLeft ? railWidth : 0,
              right: hasRail && !onLeft ? railWidth : 0,
              child: Builder(
                builder: (context) {
                  final media = MediaQuery.of(context);
                  return MediaQuery(
                    data: hasRail
                        ? media
                              .removePadding(
                                removeLeft: onLeft,
                                removeRight: !onLeft,
                              )
                              .copyWith(
                                size: Size(
                                  media.size.width - railWidth,
                                  media.size.height,
                                ),
                              )
                        : media,
                    child: PrivacyAuthorizationGate(
                      secondaryOverlayBuilder: (content) =>
                          OnvifAutoDiscoveryGate(child: content),
                      child: child,
                    ),
                  );
                },
              ),
            ),
            Positioned(
              left: !hasRail || onLeft ? 0 : null,
              right: !hasRail || !onLeft ? 0 : null,
              top: rail?.top,
              bottom: 0,
              width: hasRail ? railWidth : null,
              child: navigation,
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _openTaskSheet(BuildContext context, WidgetRef ref) async {
    final canAddTask =
        ref.read(profileSummaryProvider).asData?.value.can('manage_tasks') ??
        false;
    if (!canAddTask) {
      _showShellToast(context, '当前身份不能新增安排');
      return;
    }
    String? childId;
    var childAgeGroup = TaskAgeGroup.preschool;
    try {
      final summary = await ref.read(profileSummaryProvider.future);
      final child = summary.child;
      if (child != null) {
        childId = child.id.isNotEmpty ? child.id : null;
        childAgeGroup = taskAgeGroupForChild(
          stage: child.educationStage.isNotEmpty
              ? child.educationStage
              : child.ageStage,
          grade: child.grade,
        );
      }
    } catch (_) {
      childId = null;
    }
    try {
      childId ??= (await ref.read(
        pointsSummaryProvider.future,
      )).account.childId;
    } catch (_) {}
    if (childId == null || childId.isEmpty) {
      try {
        final tasks = await ref.read(taskListProvider.future);
        if (tasks.isEmpty) {
          childId = null;
        } else {
          childId = tasks.first.childId;
        }
      } catch (_) {
        childId = null;
      }
    }
    if (!context.mounted) return;
    if (childId == null || childId.isEmpty) {
      final tasks = ref.read(taskListProvider).asData?.value;
      if (tasks != null && tasks.isNotEmpty) {
        childId = tasks.first.childId;
      }
    }
    if (childId == null || childId.isEmpty) {
      _showShellToast(context, '请先完成孩子资料，再添加生活提醒。');
      return;
    }
    final resolvedChildId = childId;
    final selectedDate = ref.read(taskSelectedDateProvider);
    final selectedWeekStart = _startOfWeek(selectedDate);
    final selectedWeekQuery = TaskWeekQuery(
      startDate: selectedWeekStart,
      endDate: selectedWeekStart.add(const Duration(days: 6)),
      childId: resolvedChildId,
    );
    var existingTasks = ref
        .read(taskWeekProvider(selectedWeekQuery))
        .asData
        ?.value;
    if (existingTasks == null) {
      try {
        existingTasks = await ref.read(
          taskWeekProvider(selectedWeekQuery).future,
        );
      } catch (_) {
        existingTasks = const [];
      }
    }
    if (!context.mounted) return;

    final savedDate = await showTaskFormSheet(
      context,
      childId: resolvedChildId,
      initialDate: selectedDate,
      childAgeGroup: childAgeGroup,
      onSavedProgress: () =>
          _invalidateTaskLists(ref, resolvedChildId, selectedDate),
      existingTasks: existingTasks ?? const [],
    );

    if (savedDate == null) return;
    ref.read(taskSelectedDateProvider.notifier).state = _dayOnly(savedDate);
    _invalidateTaskLists(ref, resolvedChildId, savedDate);
    if (context.mounted) {
      context.go(AppRoute.tasks.path);
      showAppStateSnackBar(
        context,
        variant: AppStateVariant.saved,
        title: '已保存',
        message: '任务已加入安排。',
      );
    }
  }

  void _invalidateTaskLists(WidgetRef ref, String childId, DateTime date) {
    ref
      ..invalidate(taskListProvider)
      ..invalidate(todayTasksProvider)
      ..invalidate(
        taskWeekProvider(
          TaskWeekQuery(
            startDate: _startOfWeek(date),
            endDate: _startOfWeek(date).add(const Duration(days: 6)),
            childId: childId,
          ),
        ),
      );
  }
}

class _AppTabNavigation extends StatelessWidget {
  const _AppTabNavigation({
    required this.selectedRoute,
    required this.onSelected,
    required this.canAddTask,
    required this.onAddTask,
    required this.vertical,
  });

  final AppRoute selectedRoute;
  final ValueChanged<AppRoute> onSelected;
  final bool canAddTask;
  final VoidCallback onAddTask;
  final bool vertical;

  static const _tabRoutes = [
    AppRoute.home,
    AppRoute.tasks,
    AppRoute.live,
    AppRoute.profile,
  ];
  static const _railItemHeight = 52.0;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final bottomInset = MediaQuery.paddingOf(context).bottom;
    if (vertical) {
      return ColoredBox(
        color: p.canvas,
        child: SafeArea(
          left: false,
          right: false,
          minimum: const EdgeInsets.only(bottom: 8),
          child: Align(
            alignment: Alignment.bottomCenter,
            child: SingleChildScrollView(
              reverse: true,
              child: SizedBox(
                key: const ValueKey('sideNavigation'),
                height:
                    _railItemHeight *
                    (_tabRoutes.length + (canAddTask ? 1 : 0)),
                width: AppChrome.sideNavigationWidth,
                child: LayoutBuilder(builder: _buildVerticalRail),
              ),
            ),
          ),
        ),
      );
    }

    final bottomPadding = math.max(10.0, bottomInset);
    return Stack(
      clipBehavior: Clip.none,
      children: [
        Positioned(
          top: -14,
          left: 0,
          right: 0,
          bottom: 0,
          child: IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    p.canvas.withValues(alpha: 0),
                    p.canvas.withValues(alpha: 0.72),
                    p.canvas.withValues(alpha: 0.96),
                  ],
                  stops: const [0, 0.45, 1],
                ),
              ),
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 4, 16, bottomPadding),
          child: Center(
            heightFactor: 1,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(
                          AppChrome.tabBarDockRadius,
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: p.shadowColor.withValues(
                              alpha: p.isDusk ? 0.48 : 0.14,
                            ),
                            blurRadius: 24,
                            offset: const Offset(0, 8),
                          ),
                        ],
                      ),
                      child: AppGlassSurface(
                        style: AppGlassStyle.navigation,
                        borderRadius: BorderRadius.circular(
                          AppChrome.tabBarDockRadius,
                        ),
                        child: SizedBox(
                          height: 60,
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 6,
                              vertical: 5,
                            ),
                            child: LayoutBuilder(builder: _buildFloatingDock),
                          ),
                        ),
                      ),
                    ),
                  ),
                  if (canAddTask) ...[
                    const SizedBox(width: 10),
                    _BottomNavAddAction(onTap: onAddTask),
                  ],
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildFloatingDock(BuildContext context, BoxConstraints constraints) {
    final p = context.palette;
    final selectedIndex = _tabRoutes.indexOf(selectedRoute);
    final tabWidth = constraints.maxWidth / _tabRoutes.length;
    final selectedStart = selectedIndex * tabWidth;

    return Stack(
      fit: StackFit.expand,
      clipBehavior: Clip.none,
      children: [
        if (selectedIndex >= 0)
          AnimatedPositionedDirectional(
            key: const ValueKey('bottomNavSelection'),
            start: selectedStart,
            top: 0,
            bottom: 0,
            width: tabWidth,
            duration: AppMotion.duration(context, 300),
            curve: const Cubic(0.22, 0.84, 0.24, 1),
            child: IgnorePointer(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 1),
                child: CustomPaint(
                  painter: _ActivePillPainter(
                    fill: p.dockActivePill,
                    rim: p.specularRim,
                  ),
                ),
              ),
            ),
          ),
        Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (var index = 0; index < _tabRoutes.length; index++)
              Expanded(
                child: _BottomNavItem(
                  route: _tabRoutes[index],
                  selected: selectedIndex == index,
                  onTap: () => onSelected(_tabRoutes[index]),
                ),
              ),
          ],
        ),
      ],
    );
  }

  Widget _buildVerticalRail(BuildContext context, BoxConstraints constraints) {
    final p = context.palette;
    final selectedIndex = _tabRoutes.indexOf(selectedRoute);
    final addIndex = _tabRoutes.indexOf(AppRoute.live);
    final addExtent = canAddTask ? _railItemHeight : 0.0;
    final tabExtent = (constraints.maxHeight - addExtent) / _tabRoutes.length;
    final selectedStart =
        selectedIndex * tabExtent + (selectedIndex >= addIndex ? addExtent : 0);

    return Stack(
      fit: StackFit.expand,
      clipBehavior: Clip.none,
      children: [
        if (selectedIndex >= 0)
          AnimatedPositionedDirectional(
            key: const ValueKey('bottomNavSelection'),
            start: 4,
            end: 4,
            top: selectedStart + 2,
            height: tabExtent - 4,
            duration: AppMotion.duration(context, 300),
            curve: const Cubic(0.22, 0.84, 0.24, 1),
            child: IgnorePointer(
              child: CustomPaint(
                painter: _ActivePillPainter(
                  fill: p.dockActivePill,
                  rim: p.specularRim,
                ),
              ),
            ),
          ),
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (var index = 0; index < _tabRoutes.length; index++) ...[
              if (index == addIndex && canAddTask)
                SizedBox(
                  height: addExtent,
                  child: Center(child: _BottomNavAddAction(onTap: onAddTask)),
                ),
              Expanded(
                child: _BottomNavItem(
                  route: _tabRoutes[index],
                  selected: selectedIndex == index,
                  onTap: () => onSelected(_tabRoutes[index]),
                ),
              ),
            ],
          ],
        ),
      ],
    );
  }
}

class _ActivePillPainter extends CustomPainter {
  const _ActivePillPainter({required this.fill, required this.rim});

  final Color fill;
  final Color rim;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final rrect = RRect.fromRectAndRadius(
      rect,
      Radius.circular(size.shortestSide / 2),
    );
    canvas.drawRRect(rrect, Paint()..color = fill);
    canvas.drawRRect(
      rrect.deflate(0.5),
      Paint()
        ..color = rim.withValues(alpha: 0.45)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 0.8,
    );
  }

  @override
  bool shouldRepaint(_ActivePillPainter oldDelegate) =>
      oldDelegate.fill != fill || oldDelegate.rim != rim;
}

class _BottomNavItem extends StatelessWidget {
  const _BottomNavItem({
    required this.route,
    required this.selected,
    required this.onTap,
  });

  final AppRoute route;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final duration = AppMotion.duration(context, 200);
    final foreground = selected ? p.dockActiveFg : p.dockInactiveFg;
    return Semantics(
      button: true,
      selected: selected,
      label: route.label,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(24),
          focusColor: p.dockActivePill.withValues(alpha: 0.5),
          highlightColor: Colors.transparent,
          hoverColor: Colors.transparent,
          onTap: onTap,
          splashColor: Colors.transparent,
          child: Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                AnimatedScale(
                  scale: selected ? 1.07 : 1,
                  duration: duration,
                  curve: Curves.easeOutCubic,
                  child: Icon(
                    selected ? route.selectedIcon : route.icon,
                    color: foreground,
                    size: 21,
                  ),
                ),
                const SizedBox(height: 2),
                Flexible(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      route.label,
                      maxLines: 1,
                      style: TextStyle(
                        color: foreground,
                        fontFamily: AppTypography.systemFont,
                        fontSize: 11.5,
                        fontWeight: selected
                            ? FontWeight.w700
                            : FontWeight.w500,
                        height: 1.12,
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
}

class _BottomNavAddAction extends StatefulWidget {
  const _BottomNavAddAction({required this.onTap});

  final VoidCallback onTap;

  @override
  State<_BottomNavAddAction> createState() => _BottomNavAddActionState();
}

class _BottomNavAddActionState extends State<_BottomNavAddAction> {
  var _pressed = false;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final reduceMotion = MediaQuery.of(context).disableAnimations;
    return Semantics(
      button: true,
      label: '新增任务',
      child: SizedBox.square(
        key: const ValueKey('bottomNavAddAction'),
        dimension: AppControls.minTouchTarget,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: (_) => setState(() => _pressed = true),
          onTapCancel: () => setState(() => _pressed = false),
          onTapUp: (_) => setState(() => _pressed = false),
          onTap: () {
            unawaited(HapticFeedback.lightImpact());
            widget.onTap();
          },
          child: AnimatedScale(
            scale: reduceMotion || !_pressed ? 1 : 0.94,
            duration: AppMotion.duration(context, 120),
            curve: Curves.easeOutCubic,
            child: DecoratedBox(
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: p.dockFabBg,
                border: Border.all(
                  color: p.isDusk
                      ? const Color(0x55FFF7DF)
                      : const Color(0x45DF9E28),
                  width: 1,
                ),
                boxShadow: [
                  BoxShadow(
                    color: p.dockFabBg.withValues(alpha: p.isDusk ? 0.42 : 0.3),
                    blurRadius: 14,
                    offset: const Offset(0, 5),
                  ),
                ],
              ),
              child: Center(
                child: Icon(Icons.add, color: p.dockFabFg, size: 24),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

DateTime _startOfWeek(DateTime date) {
  final normalized = DateTime(date.year, date.month, date.day);
  return normalized.subtract(Duration(days: normalized.weekday - 1));
}

DateTime _dayOnly(DateTime date) => DateTime(date.year, date.month, date.day);

void _showShellToast(BuildContext context, String message) {
  showAppToast(context, message, tone: AppToastTone.warning);
}
