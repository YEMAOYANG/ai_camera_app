import 'package:easy_refresh/easy_refresh.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_system_ui.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/shared/widgets/app_background.dart';
import 'package:warm_sight/src/shared/widgets/app_viewport.dart';

const _refreshIndicatorTextStyle = TextStyle(
  color: Color(0xFF74858A),
  fontFamily: AppTypography.systemFont,
  fontSize: 12,
  fontWeight: FontWeight.w600,
  height: 1.2,
  letterSpacing: 0,
);

class AppScreen extends StatelessWidget {
  const AppScreen({
    required this.title,
    required this.children,
    this.subtitle,
    this.trailing,
    this.headerContent,
    this.footer,
    this.onBack,
    this.backLabel = '返回',
    this.fixedHeader = true,
    this.compactHeader = false,
    this.showHeader = true,
    this.plainBackground = false,
    this.backgroundColor,
    this.reserveBottomNavigation = true,
    this.avoidFooterOverlap = false,
    this.pinnedHeaderHeight = AppChrome.pinnedHeaderHeight,
    this.onRefresh,
    this.onLoadMore,
    this.easyRefreshController,
    this.refreshDisplacement = 40,
    this.padding = const EdgeInsets.fromLTRB(
      AppSpacing.pageHorizontal,
      10,
      AppSpacing.pageHorizontal,
      AppSpacing.pageBottom,
    ),
    this.scrollController,
    super.key,
  });

  final String title;
  final String? subtitle;
  final Widget? trailing;
  final Widget? headerContent;
  final Widget? footer;
  final VoidCallback? onBack;
  final String backLabel;
  final bool fixedHeader;
  final bool compactHeader;
  final bool showHeader;
  final bool plainBackground;
  final Color? backgroundColor;
  final bool reserveBottomNavigation;
  final bool avoidFooterOverlap;
  final double pinnedHeaderHeight;
  final List<Widget> children;
  final EdgeInsetsGeometry padding;
  final Future<void> Function()? onRefresh;
  final Future<bool> Function()? onLoadMore;
  final EasyRefreshController? easyRefreshController;
  final double refreshDisplacement;
  final ScrollController? scrollController;

  @override
  Widget build(BuildContext context) {
    final safeArea = MediaQuery.paddingOf(context);
    final width = MediaQuery.sizeOf(context).width;
    final extraInset = ((width - AppChrome.readingWidth) / 2).clamp(
      0.0,
      double.infinity,
    );
    final basePadding = padding.resolve(Directionality.of(context));
    final headerHeight = compactHeader
        ? AppChrome.compactHeaderHeight
        : pinnedHeaderHeight;
    final hasFooter = footer != null;
    final useEasyRefresh = onRefresh != null || onLoadMore != null;
    final pinnedHeaderVisible = fixedHeader && showHeader;
    final scrollBelowPinnedHeader = pinnedHeaderVisible && useEasyRefresh;
    final scrollTopInset = scrollBelowPinnedHeader
        ? safeArea.top + headerHeight
        : 0.0;
    final chromeBottom =
        reserveBottomNavigation &&
            AppViewport.verticalBarEdgeOf(context) == null
        ? AppChrome.tabBarBottomGap(safeArea.bottom) +
              AppChrome.tabBarHeight +
              AppChrome.tabBarContentGap
        : safeArea.bottom + 18;
    final footerBottomPadding = hasFooter
        ? safeArea.bottom + AppControls.buttonHeight + 46
        : 0.0;
    final footerHeight = hasFooter
        ? safeArea.bottom + AppControls.buttonHeight + 24
        : 0.0;
    final scrollBottomInset = avoidFooterOverlap ? footerHeight : 0.0;
    final bottomPadding = [
      basePadding.bottom,
      chromeBottom,
      footerBottomPadding,
    ].reduce((value, item) => value > item ? value : item);
    final topPadding = pinnedHeaderVisible
        ? (scrollBelowPinnedHeader
              ? basePadding.top
              : safeArea.top + headerHeight + basePadding.top)
        : basePadding.top + safeArea.top + 2;
    final adjustedPadding = EdgeInsets.fromLTRB(
      basePadding.left + extraInset,
      topPadding,
      basePadding.right + extraInset,
      bottomPadding,
    );

    final p = context.palette;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: p.isDusk ? AppSystemUi.dark() : AppSystemUi.light(),
      child: Scaffold(
        backgroundColor: backgroundColor ?? p.canvas,
        body: Stack(
          children: [
            if (!plainBackground && backgroundColor == null)
              const Positioned.fill(child: AppScreenBackground()),
            Positioned(
              top: scrollTopInset,
              left: 0,
              right: 0,
              bottom: scrollBottomInset,
              child: _buildScrollBody(
                adjustedPadding,
                scrollBelowPinnedHeader: scrollBelowPinnedHeader,
              ),
            ),
            if (pinnedHeaderVisible)
              _AppPinnedHeader(
                title: title,
                subtitle: subtitle,
                safeTop: safeArea.top,
                horizontalInset: AppSpacing.pageHorizontal + extraInset,
                onBack: onBack,
                backLabel: backLabel,
                trailing: trailing,
                headerContent: headerContent,
                headerHeight: headerHeight,
                compact: compactHeader,
                backgroundColor: backgroundColor,
              ),
            if (footer != null)
              _AppScreenFooter(
                safeBottom: safeArea.bottom,
                horizontalInset: AppSpacing.pageHorizontal + extraInset,
                child: footer!,
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildScrollBody(
    EdgeInsetsGeometry adjustedPadding, {
    required bool scrollBelowPinnedHeader,
  }) {
    final useEasyRefresh = onRefresh != null || onLoadMore != null;
    if (!useEasyRefresh) {
      return ListView(
        controller: scrollController,
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: adjustedPadding,
        children: [
          if (!fixedHeader && showHeader) ...[
            _AppLargeHeader(
              title: title,
              subtitle: subtitle,
              trailing: trailing,
            ),
            const SizedBox(height: 18),
          ],
          ...children,
        ],
      );
    }
    return EasyRefresh.builder(
      controller: easyRefreshController,
      scrollController: scrollController,
      header: ClassicHeader(
        triggerOffset: refreshDisplacement,
        clamping: false,
        position: IndicatorPosition.above,
        safeArea: !scrollBelowPinnedHeader,
        dragText: '下拉刷新',
        armedText: '释放刷新',
        readyText: '刷新中…',
        processingText: '刷新中…',
        processedText: '已更新',
        showMessage: false,
        textStyle: _refreshIndicatorTextStyle,
      ),
      footer: onLoadMore == null
          ? null
          : ClassicFooter(
              triggerOffset: 56,
              clamping: false,
              position: IndicatorPosition.above,
              safeArea: false,
              dragText: '上拉加载更多',
              armedText: '释放加载',
              readyText: '加载中…',
              processingText: '加载中…',
              processedText: '加载完成',
              noMoreText: '没有更多了',
              showMessage: false,
              textStyle: _refreshIndicatorTextStyle,
            ),
      onRefresh: onRefresh == null
          ? null
          : () async {
              try {
                await onRefresh!();
                easyRefreshController?.finishRefresh(IndicatorResult.success);
              } catch (_) {
                easyRefreshController?.finishRefresh(IndicatorResult.fail);
              }
              easyRefreshController?.resetFooter();
            },
      onLoad: onLoadMore == null
          ? null
          : () async {
              try {
                final hasMore = await onLoadMore!();
                easyRefreshController?.finishLoad(
                  hasMore ? IndicatorResult.success : IndicatorResult.noMore,
                );
              } catch (_) {
                easyRefreshController?.finishLoad(IndicatorResult.fail);
              }
            },
      childBuilder: (context, physics) {
        return ListView(
          controller: scrollController,
          physics: physics,
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          padding: adjustedPadding,
          children: [
            if (!fixedHeader && showHeader) ...[
              _AppLargeHeader(
                title: title,
                subtitle: subtitle,
                trailing: trailing,
              ),
              const SizedBox(height: 18),
            ],
            ...children,
          ],
        );
      },
    );
  }
}

class _AppScreenFooter extends StatelessWidget {
  const _AppScreenFooter({
    required this.safeBottom,
    required this.horizontalInset,
    required this.child,
  });

  final double safeBottom;
  final double horizontalInset;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Positioned(
      left: 0,
      right: 0,
      bottom: 0,
      child: DecoratedBox(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [
              p.canvas.withValues(alpha: 0),
              p.canvas.withValues(alpha: 0.94),
              p.canvas,
            ],
            stops: const [0, 0.34, 1],
          ),
        ),
        child: Padding(
          padding: EdgeInsets.fromLTRB(
            horizontalInset,
            12,
            horizontalInset,
            safeBottom + 12,
          ),
          child: child,
        ),
      ),
    );
  }
}

class _AppLargeHeader extends StatelessWidget {
  const _AppLargeHeader({
    required this.title,
    required this.subtitle,
    required this.trailing,
  });

  final String title;
  final String? subtitle;
  final Widget? trailing;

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
              Text(title, style: AppTypography.pageHeading.copyWith(color: p.ink)),
              if (subtitle != null) ...[
                const SizedBox(height: 7),
                Text(
                  subtitle!,
                  style: TextStyle(
                    color: p.mutedStrong,
                    fontFamily: AppTypography.systemFont,
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    height: 1.45,
                    letterSpacing: 0,
                  ),
                ),
              ],
            ],
          ),
        ),
        if (trailing != null) ...[const SizedBox(width: 12), trailing!],
      ],
    );
  }
}

class _AppPinnedHeader extends StatelessWidget {
  const _AppPinnedHeader({
    required this.title,
    required this.subtitle,
    required this.safeTop,
    required this.horizontalInset,
    required this.backLabel,
    this.onBack,
    this.trailing,
    this.headerContent,
    this.headerHeight = AppChrome.pinnedHeaderHeight,
    this.compact = false,
    this.backgroundColor,
  });

  final String title;
  final String? subtitle;
  final double safeTop;
  final double horizontalInset;
  final VoidCallback? onBack;
  final String backLabel;
  final Widget? trailing;
  final Widget? headerContent;
  final double headerHeight;
  final bool compact;
  final Color? backgroundColor;

  Widget _surface(BuildContext context, Widget child) {
    final p = context.palette;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: backgroundColor ?? p.canvas,
        border: headerContent != null || compact
            ? null
            : Border(bottom: BorderSide(color: p.borderSoft)),
      ),
      child: child,
    );
  }

  @override
  Widget build(BuildContext context) {
    final hasBack = onBack != null;
    final p = context.palette;

    return Positioned(
      left: 0,
      right: 0,
      top: 0,
      child: _surface(
        context,
        Padding(
          padding: EdgeInsets.fromLTRB(
            horizontalInset,
            safeTop,
            horizontalInset,
            0,
          ),
          child: SizedBox(
            height: headerHeight,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                if (hasBack) ...[
                  AppIconButton(
                    icon: Icons.arrow_back_ios_new,
                    label: backLabel,
                    onTap: onBack!,
                  ),
                  const SizedBox(width: 12),
                ],
                Expanded(
                  child:
                      headerContent ??
                      Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: compact
                                ? AppTypography.navigationTitle.copyWith(
                                    color: p.ink,
                                  )
                                : AppTypography.pageHeading.copyWith(
                                    color: p.ink,
                                    fontSize: hasBack ? 24 : 28,
                                  ),
                          ),
                          if (subtitle != null && !compact) ...[
                            const SizedBox(height: 7),
                            Text(
                              subtitle!,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: p.mutedStrong,
                                fontFamily: AppTypography.systemFont,
                                fontSize: 14,
                                fontWeight: FontWeight.w500,
                                height: 1.35,
                                letterSpacing: 0,
                              ),
                            ),
                          ],
                        ],
                      ),
                ),
                if (trailing != null) ...[const SizedBox(width: 10), trailing!],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class AppIconButton extends StatelessWidget {
  const AppIconButton({
    required this.icon,
    required this.onTap,
    this.label,
    super.key,
  });

  final IconData icon;
  final VoidCallback onTap;
  final String? label;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return IconButton(
      tooltip: label,
      onPressed: onTap,
      style: IconButton.styleFrom(
        fixedSize: const Size.square(AppControls.iconButtonSize),
        backgroundColor: p.surface.withValues(alpha: p.isDusk ? 0.65 : 0.72),
        foregroundColor: p.ink,
        side: BorderSide(color: p.borderSoft),
        shape: const CircleBorder(),
      ),
      icon: Icon(icon, size: 17),
    );
  }
}
