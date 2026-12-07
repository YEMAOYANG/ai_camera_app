import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:warm_sight/src/app/router/app_route.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/features/learning/application/textbook_repository.dart';
import 'package:warm_sight/src/features/learning/domain/textbook_models.dart';
import 'package:warm_sight/src/features/learning/presentation/widgets/textbook_cover.dart';
import 'package:warm_sight/src/shared/widgets/app_list_row.dart';
import 'package:warm_sight/src/shared/widgets/app_tactile_primitives.dart';

/// The same school books and server-owned lesson status on home and profile.
class TextbookLearningSummary extends ConsumerWidget {
  const TextbookLearningSummary({
    super.key,
    required this.childId,
    this.onManage,
    this.disabledHint,
  });
  final String childId;
  final VoidCallback? onManage;
  final String? disabledHint;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final provider = schoolTextbooksProvider(childId);
    final catalog = ref.watch(provider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                '教材与课程',
                style: AppTypography.sectionHeading.copyWith(color: p.ink),
              ),
            ),
            TextButton(
              onPressed: onManage,
              style: TextButton.styleFrom(
                foregroundColor: p.isDusk ? p.gold : p.ink,
                minimumSize: const Size(44, 44),
                padding: const EdgeInsets.only(left: 12),
              ),
              child: const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '选教材',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      fontFamily: AppTypography.systemFont,
                    ),
                  ),
                  SizedBox(width: 2),
                  Icon(Icons.chevron_right, size: 17),
                ],
              ),
            ),
          ],
        ),
        if (disabledHint != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(
              disabledHint!,
              style: TextStyle(fontSize: 12, color: p.mutedStrong),
            ),
          ),
        AppSculptedCard(
          color: p.goldWash.withValues(alpha: p.isDusk ? 0.92 : 0.78),
          borderColor: p.gold.withValues(alpha: 0.25),
          radius: 18,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
          child: AppListRow(
            icon: Icons.assignment_outlined,
            tone: AppListRowTone.amber,
            title: '作业检查与周末复习',
            subtitle: '查看具体错题和学习进步',
            onTap: () => context.push(
              '$learningCenterPath?childId=${Uri.encodeQueryComponent(childId)}',
            ),
          ),
        ),
        catalog.when(
          skipLoadingOnRefresh: false,
          loading: () => const _BooksLoading(),
          error: (error, _) => Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    '课本状态暂时无法读取',
                    style: TextStyle(fontSize: 13, color: p.mutedStrong),
                  ),
                ),
                TextButton(
                  onPressed: () => ref.invalidate(provider),
                  child: const Text(
                    '重试',
                    style: TextStyle(fontFamily: AppTypography.systemFont),
                  ),
                ),
              ],
            ),
          ),
          data: (data) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 12),
              Text(
                data.termLabel,
                style: AppTypography.caption.copyWith(color: p.mutedStrong),
              ),

              for (final journey in data.journeys) ...[
                const SizedBox(height: 12),
                Semantics(
                  label: '${journey.title}学习结果',
                  child: AppSculptedCard(
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    radius: 18,
                    child: Material(
                      type: MaterialType.transparency,
                      child: ExpansionTile(
                        tilePadding: EdgeInsets.zero,
                        childrenPadding: const EdgeInsets.only(bottom: 12),
                        initiallyExpanded: journey.parentNeeded,
                        title: Text(
                          '${journey.title} · ${journey.label}',
                          style: TextStyle(
                            fontSize: 14,
                            color: p.ink,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        subtitle: Text(
                          journey.nextStep,
                          style: TextStyle(
                            fontSize: 12,
                            height: 1.5,
                            color: p.mutedStrong,
                          ),
                        ),
                        children: [
                          Align(
                            alignment: Alignment.centerLeft,
                            child: Text(
                              '前测独立 ${journey.before}/6 → 本轮新情境独立 ${journey.verified}/6',
                              style: TextStyle(fontSize: 13, color: p.ink),
                            ),
                          ),
                          if (journey.parentNeeded &&
                              journey.remaining.isNotEmpty)
                            Align(
                              alignment: Alignment.centerLeft,
                              child: Text(
                                '仍需练习：${journey.remaining.join('、')}',
                                style: TextStyle(
                                  fontSize: 13,
                                  color: p.mutedStrong,
                                ),
                              ),
                            ),
                          for (final diagnosis in journey.diagnoses)
                            Align(
                              alignment: Alignment.centerLeft,
                              child: Text(
                                diagnosis,
                                style: TextStyle(
                                  fontSize: 12,
                                  height: 1.5,
                                  color: p.mutedStrong,
                                ),
                              ),
                            ),
                          if (journey.reviewDueAt case final due?)
                            Align(
                              alignment: Alignment.centerLeft,
                              child: Text(
                                '已安排短复习：${due.month}月${due.day}日 ${due.hour.toString().padLeft(2, '0')}:${due.minute.toString().padLeft(2, '0')}',
                                style: TextStyle(
                                  fontSize: 12,
                                  height: 1.5,
                                  color: p.mutedStrong,
                                ),
                              ),
                            ),
                          Align(
                            alignment: Alignment.centerLeft,
                            child: TextButton(
                              onPressed: () => ref.invalidate(provider),
                              child: const Text('刷新学习结果'),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 12),
              LayoutBuilder(
                builder: (context, constraints) {
                  final textScale = MediaQuery.textScalerOf(context).scale(1);
                  final useFourCol =
                      constraints.maxWidth >= 520 && textScale < 1.25;
                  const subjects = [
                    ('chinese', '语文'),
                    ('math', '数学'),
                    ('english', '英语'),
                    ('science', '科学'),
                  ];
                  if (!useFourCol) {
                    return Column(
                      children: [
                        for (var row = 0; row < 2; row++) ...[
                          if (row > 0) const SizedBox(height: 10),
                          IntrinsicHeight(
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                for (var col = 0; col < 2; col++) ...[
                                  if (col > 0) const SizedBox(width: 10),
                                  Expanded(
                                    child: _SubjectShelfCard(
                                      subject: subjects[row * 2 + col],
                                      catalog: data,
                                      onTap: onManage,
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
                  return IntrinsicHeight(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        for (var i = 0; i < subjects.length; i++) ...[
                          if (i > 0) const SizedBox(width: 10),
                          Expanded(
                            child: _SubjectShelfCard(
                              subject: subjects[i],
                              catalog: data,
                              onTap: onManage,
                              compactShelf: true,
                            ),
                          ),
                        ],
                      ],
                    ),
                  );
                },
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _SubjectShelfCard extends StatelessWidget {
  const _SubjectShelfCard({
    required this.subject,
    required this.catalog,
    this.onTap,
    this.compactShelf = false,
  });
  final (String, String) subject;
  final SchoolTextbookCatalog catalog;
  final VoidCallback? onTap;
  final bool compactShelf;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final book = catalog.books
        .where((book) => book.selected && book.subject == subject.$1)
        .firstOrNull;
    final unavailable = catalog.statusFor(subject.$1) == 'unavailable';
    final learning = book?.learningStatus;
    final status = book == null
        ? unavailable
              ? '本年级教材暂未收录'
              : '待选择学校教材'
        : learning != null &&
              (learning.available > 0 || learning.status == 'locked')
        ? learning.label
        : '课程待上架';
    final progress = learning != null && learning.available > 0
        ? (learning.completed / learning.available).clamp(0.0, 1.0)
        : null;
    final style = TextbookSubjectStyle.forSubject(subject.$1);

    return Semantics(
      container: true,
      button: onTap != null,
      child: AppSculptedCard(
        onTap: onTap,
        radius: 18,
        padding: EdgeInsets.fromLTRB(
          compactShelf ? 7 : 10,
          10,
          compactShelf ? 7 : 10,
          10,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            TextbookCover(
              subject: subject.$1,
              width: compactShelf ? 54 : 58,
              volumeLabel: book?.volumeLabel,
              placeholder: book == null && !unavailable,
            ),
            const SizedBox(height: 8),
            Text(
              subject.$2,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: p.ink,
                fontSize: compactShelf ? 13.5 : 14.5,
                fontWeight: FontWeight.w800,
                height: 1.2,
              ),
            ),
            if (book != null) ...[
              const SizedBox(height: 2),
              Semantics(
                label: '${book.versionLabel} · ${book.volumeLabel}',
                excludeSemantics: true,
                child: Text(
                  book.versionLabel,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: p.muted,
                    fontSize: 10.5,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ],
            const SizedBox(height: 6),
            _MiniProgressRing(
              progress: progress,
              color: progress != null ? style.ink : p.border,
              trackColor: p.borderSoft,
            ),
            const SizedBox(height: 5),
            Text(
              status,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: TextStyle(
                color: progress != null ? p.sage : p.mutedStrong,
                fontSize: 10.5,
                fontWeight: FontWeight.w600,
                height: 1.25,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MiniProgressRing extends StatelessWidget {
  const _MiniProgressRing({
    required this.progress,
    required this.color,
    required this.trackColor,
  });

  final double? progress;
  final Color color;
  final Color trackColor;

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: 18,
      child: CustomPaint(
        painter: _RingPainter(
          progress: progress ?? 0.0,
          hasProgress: progress != null,
          color: color,
          trackColor: trackColor,
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  const _RingPainter({
    required this.progress,
    required this.hasProgress,
    required this.color,
    required this.trackColor,
  });

  final double progress;
  final bool hasProgress;
  final Color color;
  final Color trackColor;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (size.shortestSide - 3) / 2;
    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..color = trackColor
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.4,
    );
    if (hasProgress && progress > 0) {
      canvas.drawArc(
        Rect.fromCircle(center: center, radius: radius),
        -math.pi / 2,
        math.pi * 2 * progress.clamp(0.08, 1.0),
        false,
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeCap = StrokeCap.round
          ..strokeWidth = 2.6,
      );
    }
  }

  @override
  bool shouldRepaint(_RingPainter oldDelegate) =>
      oldDelegate.progress != progress ||
      oldDelegate.hasProgress != hasProgress ||
      oldDelegate.color != color;
}

class _BooksLoading extends StatelessWidget {
  const _BooksLoading();

  @override
  Widget build(BuildContext context) => Semantics(
    label: '正在读取课本状态',
    child: Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(
        children: [
          for (var row = 0; row < 3; row++) ...[
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 9),
              child: Row(
                children: [
                  _PlaceholderStroke(width: 42, height: 55),
                  SizedBox(width: 13),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _PlaceholderStroke(width: 86, height: 12),
                        SizedBox(height: 8),
                        _PlaceholderStroke(width: 136, height: 9),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
          ],
        ],
      ),
    ),
  );
}

class _PlaceholderStroke extends StatelessWidget {
  const _PlaceholderStroke({required this.width, required this.height});

  final double width;
  final double height;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: AppColors.surfaceStrong,
      borderRadius: BorderRadius.circular(4),
    ),
    child: SizedBox(width: width, height: height),
  );
}
