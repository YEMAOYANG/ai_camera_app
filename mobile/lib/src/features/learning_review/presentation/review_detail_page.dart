import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/shared/widgets/app_button.dart';
import 'package:warm_sight/src/shared/widgets/app_screen.dart';
import 'package:warm_sight/src/shared/widgets/app_toast.dart';
import '../application/learning_review_repository.dart';
import '../domain/learning_review_models.dart';
import 'learning_support_widgets.dart';
import 'learning_page_widgets.dart';

class ReviewDetailPage extends ConsumerStatefulWidget {
  const ReviewDetailPage({
    required this.childId,
    required this.reviewId,
    super.key,
  });
  final String childId, reviewId;
  @override
  ConsumerState<ReviewDetailPage> createState() => _ReviewDetailPageState();
}

class _ReviewDetailPageState extends ConsumerState<ReviewDetailPage> {
  bool busy = false;
  String? error;
  String? requestId;
  String? actionSignature;
  ({String childId, String reviewId}) get keyValue =>
      (childId: widget.childId, reviewId: widget.reviewId);
  Future<void> act(ReviewRun run, String action) async {
    DateTime? when;
    if (action == 'reschedule') {
      when = await pickLearningAppointment(context, run.scheduledAt);
      if (when == null) return;
    }
    if (!mounted) return;
    if (action == 'skip' &&
        !await confirmLearningAction(
          context,
          title: '跳过这次复习？',
          message: '会记录为本周未参加，不会记作答错，也不影响已有学习成果。',
          action: '跳过本周',
        )) {
      return;
    }
    if (!mounted) return;
    final signature =
        '$action:${run.appointmentRevision}:${when?.millisecondsSinceEpoch}';
    if (signature != actionSignature) {
      actionSignature = signature;
      requestId = learningRequestId();
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await ref
          .read(learningReviewRepositoryProvider)
          .schedule(
            widget.childId,
            run,
            action,
            scheduledAt: when,
            requestId: requestId!,
          );
      ref.invalidate(reviewDetailProvider(keyValue));
      ref.invalidate(reviewListProvider(widget.childId));
      if (mounted) showAppToast(context, '安排已更新', tone: AppToastTone.success);
    } catch (e) {
      if (mounted) setState(() => error = learningError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(reviewDetailProvider(keyValue));
    return AppScreen(
      compactHeader: true,
      title: '周末复习详情',
      onBack: () => learningBack(context),
      reserveBottomNavigation: false,
      onRefresh: () async {
        ref.invalidate(reviewDetailProvider(keyValue));
      },
      children: [
        value.when(
          loading: () => const LearningLoading(),
          error: (e, _) => LearningError(
            e,
            () => ref.invalidate(reviewDetailProvider(keyValue)),
          ),
          data: (detail) {
            final run = detail.run, r = detail.report;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                LearningPaper(
                  color: AppColors.brandSageWash,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(run.title, style: AppTypography.sectionHeading),
                      const SizedBox(height: 10),
                      LearningStatus(run.statusLabel),
                      const SizedBox(height: 8),
                      Text(
                        learningDate(run.scheduledAt),
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w600,
                          color: AppColors.brandDeep,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Text(
                        '${run.questionCount} 题 · 约 ${run.estimatedMinutes} 分钟',
                        style: AppTypography.caption,
                      ),
                    ],
                  ),
                ),
                for (final note in (run.coverage['notes'] as List? ?? []))
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: LearningNotice(
                      message: textValue(note),
                      background: AppColors.surfaceTinted,
                    ),
                  ),
                if (run.canSchedule) ...[
                  const LearningHeading('调整本次安排'),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      OutlinedButton(
                        onPressed: busy ? null : () => act(run, 'reschedule'),
                        child: const Text(
                          '改期',
                          style: TextStyle(
                            fontFamily: AppTypography.systemFont,
                          ),
                        ),
                      ),
                      OutlinedButton(
                        onPressed: busy
                            ? null
                            : () => act(
                                run,
                                run.status == 'paused' ? 'resume' : 'pause',
                              ),
                        child: Text(
                          run.status == 'paused' ? '恢复' : '暂停',
                          style: const TextStyle(
                            fontFamily: AppTypography.systemFont,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: busy ? null : () => act(run, 'skip'),
                        child: const Text(
                          '本周跳过',
                          style: TextStyle(
                            fontFamily: AppTypography.systemFont,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
                if (busy) const LinearProgressIndicator(),
                if (error != null)
                  LearningNotice(
                    message: error!,
                    color: AppColors.danger,
                    background: AppColors.dangerWash,
                  ),
                const LearningHeading('具体学习记录'),
                ReviewReportEvidence(report: r),
                const SizedBox(height: 16),
                AppSecondaryButton(
                  label: '刷新进度',
                  onTap: busy
                      ? null
                      : () => ref.invalidate(reviewDetailProvider(keyValue)),
                ),
              ],
            );
          },
        ),
      ],
    );
  }
}
