import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:warm_sight/src/app/router/app_route.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/features/homework/application/homework_repository.dart';
import 'package:warm_sight/src/features/homework/application/homework_photo_picker.dart';
import 'package:warm_sight/src/features/homework/domain/homework_models.dart';
import 'package:warm_sight/src/features/profile/application/profile_repository.dart';
import 'package:warm_sight/src/features/learning/presentation/widgets/textbook_cover.dart';
import 'package:warm_sight/src/shared/widgets/app_list_row.dart';
import 'package:warm_sight/src/shared/widgets/app_screen.dart';
import 'package:warm_sight/src/shared/widgets/app_surface.dart';
import '../application/learning_review_repository.dart';
import '../domain/learning_review_models.dart';
import 'learning_support_widgets.dart';
import 'learning_page_widgets.dart';

class LearningCenterPage extends ConsumerWidget {
  const LearningCenterPage({this.childId, super.key});
  final String? childId;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (childId case final id? when id.isNotEmpty) return _Center(childId: id);
    final child = ref.watch(currentChildProvider);
    return child.when(
      data: (value) => value == null
          ? AppScreen(
              compactHeader: true,
              title: '学习与作业',
              onBack: () => learningBack(context),
              reserveBottomNavigation: false,
              children: const [
                LearningNotice(
                  message: '请先在孩子资料中添加孩子。',
                  icon: Icons.person_add_alt_outlined,
                ),
              ],
            )
          : _Center(childId: value.id),
      loading: () => AppScreen(
        compactHeader: true,
        title: '学习与作业',
        reserveBottomNavigation: false,
        onBack: () => learningBack(context),
        children: const [LearningLoading()],
      ),
      error: (e, _) => AppScreen(
        compactHeader: true,
        title: '学习与作业',
        reserveBottomNavigation: false,
        onBack: () => learningBack(context),
        children: [
          LearningError(e, () => ref.invalidate(currentChildProvider)),
        ],
      ),
    );
  }
}

class _Center extends ConsumerStatefulWidget {
  const _Center({required this.childId});
  final String childId;
  @override
  ConsumerState<_Center> createState() => _CenterState();
}

class _CenterState extends ConsumerState<_Center> with WidgetsBindingObserver {
  Timer? _timer;
  ProviderSubscription<AsyncValue<List<HomeworkSubmission>>>? _subscription;
  bool _foreground = true, _navigating = false;
  String? _homeworkSyncError;
  String get childId => widget.childId;
  String get query => '?childId=${Uri.encodeQueryComponent(childId)}';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _listenHomework();
  }

  void _listenHomework() {
    _subscription = ref.listenManual(
      homeworkListProvider(childId),
      (old, next) => _poll(next.asData?.value),
      fireImmediately: true,
    );
  }

  @override
  void didUpdateWidget(_Center oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.childId != childId) {
      _timer?.cancel();
      _subscription?.close();
      _homeworkSyncError = null;
      _listenHomework();
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _subscription?.close();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    _timer?.cancel();
    _timer = null;
    if (_foreground && mounted && !_navigating) {
      unawaited(_refresh());
    }
  }

  void _poll(List<HomeworkSubmission>? values) {
    _timer?.cancel();
    _timer = null;
    if (!mounted ||
        !_foreground ||
        _navigating ||
        values == null ||
        !values.any((value) => value.active)) {
      return;
    }
    _timer = Timer(const Duration(seconds: 4), () {
      if (mounted && _foreground && !_navigating) {
        unawaited(_refreshHomework());
      }
    });
  }

  Future<void> _refreshHomework() async {
    try {
      await ref.read(homeworkListProvider(childId).notifier).refresh();
      if (mounted) setState(() => _homeworkSyncError = null);
    } catch (error) {
      if (mounted) {
        setState(() => _homeworkSyncError = learningError(error));
      }
    } finally {
      if (mounted) {
        _poll(ref.read(homeworkListProvider(childId)).asData?.value);
      }
    }
  }

  Future<void> _refresh() async {
    ref.invalidate(reviewListProvider(childId));
    ref.invalidate(learningWeaknessesProvider(childId));
    await _refreshHomework();
  }

  Future<void> _open(String path) async {
    _navigating = true;
    _timer?.cancel();
    _timer = null;
    try {
      await context.push('$path$query');
    } finally {
      _navigating = false;
      if (mounted && _foreground) await _refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final recovery = ref.watch(homeworkPhotoRecoveryProvider(childId));
    final reviews = ref.watch(reviewListProvider(childId));
    final homework = ref.watch(homeworkListProvider(childId));
    final weaknesses = ref.watch(learningWeaknessesProvider(childId));
    return AppScreen(
      compactHeader: true,
      title: '学习与作业',
      reserveBottomNavigation: false,
      onBack: () => learningBack(context),
      onRefresh: _refresh,
      children: [
        const Padding(
          padding: EdgeInsets.only(top: 4, bottom: 16),
          child: Text('看见具体困难，让孩子自己练习', style: AppTypography.caption),
        ),
        if (recovery.asData?.value case final id?)
          AppListRow(
            icon: Icons.restore,
            title: '继续上次选图',
            subtitle: '系统已恢复被中断的照片，点击继续上传',
            onTap: () =>
                _open('$homeworkDetailPath/${Uri.encodeComponent(id)}'),
          ),
        if (recovery.hasError)
          LearningError(
            recovery.error!,
            () => ref.invalidate(homeworkPhotoRecoveryProvider(childId)),
          ),
        _UploadEntry(onTap: () => _open(homeworkCreatePath)),
        const SizedBox(height: 8),
        AppListRow(
          icon: Icons.photo_camera_back_outlined,
          title: '设备拍作业授权',
          subtitle: '指定任务、有效期与可用设备',
          onTap: () => _open(homeworkCaptureAuthorizationPath),
          trailing: const Icon(Icons.chevron_right),
        ),
        LearningHeading(
          '周末小复习',
          trailing: TextButton(
            onPressed: () => _open(reviewPreferencesPath),
            child: const Text(
              '安排设置',
              style: TextStyle(fontFamily: AppTypography.systemFont),
            ),
          ),
        ),
        reviews.when(
          loading: () => const LearningLoading(),
          error: (e, _) => LearningError(
            e,
            () => ref.invalidate(reviewListProvider(childId)),
          ),
          data: (items) => items.isEmpty
              ? const _LearningEmpty(
                  Icons.event_available_outlined,
                  '本周还没有复习安排。系统会根据已完成课程的作答记录准备短复习。',
                )
              : Column(
                  children: [
                    for (final run in items)
                      _LearningRecord(
                        leading: _ReviewDate(run: run),
                        title: run.title,
                        status: run.statusLabel,
                        subtitle:
                            '${learningDate(run.scheduledAt)} · ${run.questionCount} 题 · 约 ${run.estimatedMinutes} 分钟',
                        onTap: () => _open(
                          '$learningReviewDetailPath/${Uri.encodeComponent(run.id)}',
                        ),
                      ),
                  ],
                ),
        ),
        const LearningHeading('作业与试卷'),
        if (_homeworkSyncError != null)
          LearningNotice(
            message: '状态暂未更新。$_homeworkSyncError',
            color: AppColors.danger,
            background: AppColors.dangerWash,
          ),
        homework.when(
          loading: () => const LearningLoading(),
          error: (e, _) =>
              LearningError(e, () => unawaited(_refreshHomework())),
          data: (items) => items.isEmpty
              ? const _LearningEmpty(
                  Icons.description_outlined,
                  '还没有上传记录。先拍清楚整张纸，分析结果会保留在这里。',
                )
              : Column(
                  children: [
                    for (final item in items)
                      _LearningRecord(
                        leading: TextbookCover(
                          subject: textValue(item.data['subject']),
                          volumeLabel: '作业',
                          width: 42,
                        ),
                        title: item.title,
                        status: item.statusLabel,
                        subtitle: '${item.pages.length} 页',
                        onTap: () => _open(
                          '$homeworkDetailPath/${Uri.encodeComponent(item.id)}',
                        ),
                      ),
                  ],
                ),
        ),
        const LearningHeading('薄弱点与进步'),
        const Text(
          '结合课堂、复习与已确认作业记录。看过提示、原题重做和独立完成会分别记录。',
          style: TextStyle(
            color: AppColors.mutedStrong,
            fontSize: 13,
            height: 1.6,
          ),
        ),
        weaknesses.when(
          loading: () => const LearningLoading(),
          error: (e, _) => LearningError(
            e,
            () => ref.invalidate(learningWeaknessesProvider(childId)),
          ),
          data: (items) => items.isEmpty
              ? const _LearningEmpty(
                  Icons.insights_outlined,
                  '还需要更多作答记录，暂不判断孩子的薄弱点。',
                )
              : Column(children: items.map((e) => _Weakness(e)).toList()),
        ),
      ],
    );
  }
}

class _LearningEmpty extends StatelessWidget {
  const _LearningEmpty(this.icon, this.message);

  final IconData icon;
  final String message;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 18),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: AppColors.brandSage, size: 24),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              message,
              style: AppTypography.caption.copyWith(height: 1.75),
            ),
          ),
        ],
      ),
    );
  }
}

class _Weakness extends StatelessWidget {
  const _Weakness(this.value);
  final LearningWeakness value;
  @override
  Widget build(BuildContext context) {
    final d = value.data, e = value.example, q = jsonMap(e['question']);
    return LearningDisclosure(
      title: Text(
        value.label,
        style: const TextStyle(fontWeight: FontWeight.w600),
      ),
      subtitle: Text(
        '${value.statusLabel} · ${number(d['sampleCount'])} 次已确认作答 · ${number(d['wrongCount'])} 次答错',
      ),
      children: [
        Text(
          '独立答对 ${number(d['independentCorrect'])} / ${number(d['independentCount'])} 次 · 使用帮助 ${number(d['helpCount'])} 次 · 待确认 ${number(d['pendingCount'])} 次',
        ),
        const SizedBox(height: 10),
        Text(
          '具体例子：${textValue(q['prompt'])}',
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        Text('孩子的作答：${learningAnswerLabel(e['answer'], q['options'])}'),
        Text(
          '来源：${const {'textbook_play': '互动课堂', 'classroom': '课程练习', 'weekly_review': '周末复习', 'review': '周末复习', 'homework': '作业检查'}[e['source']] ?? '学习记录'} · ${learningDate(e['occurredAt'] is num ? DateTime.fromMillisecondsSinceEpoch(number(e['occurredAt'])) : null)}',
          style: const TextStyle(color: AppColors.mutedStrong, fontSize: 12),
        ),
        const SizedBox(height: 10),
        Text(textValue(d['nextStep']), style: const TextStyle(height: 1.6)),
      ],
    );
  }
}

class _UploadEntry extends StatelessWidget {
  const _UploadEntry({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => AppSurface(
    color: AppColors.brandSageWash,
    borderColor: AppColors.brandSageWash,
    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
    child: AppListRow(
      icon: Icons.document_scanner_outlined,
      title: '拍作业或试卷',
      subtitle: '家长上传照片，孩子在学生端跟老师订正',
      subtitleMaxLines: 3,
      tone: AppListRowTone.green,
      onTap: onTap,
      trailing: const Icon(
        Icons.arrow_forward_rounded,
        size: 20,
        color: AppColors.brandDeep,
      ),
    ),
  );
}

class _ReviewDate extends StatelessWidget {
  const _ReviewDate({required this.run});
  final ReviewRun run;

  @override
  Widget build(BuildContext context) => Container(
    width: 48,
    padding: const EdgeInsets.symmetric(vertical: 10),
    decoration: BoxDecoration(
      color: AppColors.warningWash,
      borderRadius: BorderRadius.circular(10),
    ),
    child: run.scheduledAt == null
        ? const Icon(Icons.event_available_outlined, color: AppColors.warning)
        : Column(
            children: [
              Text(
                '${run.scheduledAt!.month}月',
                style: const TextStyle(color: AppColors.warning, fontSize: 11),
              ),
              Text(
                '${run.scheduledAt!.day}',
                style: const TextStyle(
                  color: AppColors.ink,
                  fontSize: 22,
                  fontWeight: FontWeight.w600,
                  height: 1.3,
                ),
              ),
            ],
          ),
  );
}

class _LearningRecord extends StatelessWidget {
  const _LearningRecord({
    required this.leading,
    required this.title,
    required this.status,
    required this.subtitle,
    required this.onTap,
  });
  final Widget leading;
  final String title, status, subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
    type: MaterialType.transparency,
    child: InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppRadii.card),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 14),
        decoration: const BoxDecoration(
          border: Border(bottom: BorderSide(color: AppColors.shellRule)),
        ),
        child: Row(
          children: [
            leading,
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(
                      fontSize: 15,
                      height: 1.4,
                      color: AppColors.ink,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 5),
                  Text(subtitle, style: AppTypography.caption),
                  const SizedBox(height: 5),
                  LearningStatus(status),
                ],
              ),
            ),
            const SizedBox(width: 8),
            const Icon(
              Icons.chevron_right_rounded,
              size: 20,
              color: AppColors.mutedStrong,
            ),
          ],
        ),
      ),
    ),
  );
}
