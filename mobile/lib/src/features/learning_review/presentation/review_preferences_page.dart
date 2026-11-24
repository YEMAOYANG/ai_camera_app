import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/shared/widgets/app_button.dart';
import 'package:warm_sight/src/shared/widgets/app_screen.dart';
import 'package:warm_sight/src/shared/widgets/app_toast.dart';
import 'package:warm_sight/src/shared/widgets/app_segmented_control.dart';
import '../application/learning_review_repository.dart';
import '../domain/learning_review_models.dart';
import 'learning_support_widgets.dart';
import 'learning_page_widgets.dart';

class ReviewPreferencesPage extends ConsumerWidget {
  const ReviewPreferencesPage({required this.childId, super.key});
  final String childId;
  @override
  Widget build(BuildContext context, WidgetRef ref) => ref
      .watch(reviewPreferencesProvider(childId))
      .when(
        data: (value) => _PreferencesForm(
          key: ValueKey(number(value.data['revision'])),
          childId: childId,
          value: value,
        ),
        loading: () => AppScreen(
          compactHeader: true,
          title: '复习安排',
          reserveBottomNavigation: false,
          onBack: () => learningBack(context),
          children: const [LearningLoading()],
        ),
        error: (e, _) => AppScreen(
          compactHeader: true,
          title: '复习安排',
          reserveBottomNavigation: false,
          onBack: () => learningBack(context),
          children: [
            LearningError(
              e,
              () => ref.invalidate(reviewPreferencesProvider(childId)),
            ),
          ],
        ),
      );
}

class _PreferencesForm extends ConsumerStatefulWidget {
  const _PreferencesForm({
    required this.childId,
    required this.value,
    super.key,
  });
  final String childId;
  final ReviewPreferences value;
  @override
  ConsumerState<_PreferencesForm> createState() => _PreferencesFormState();
}

class _PreferencesFormState extends ConsumerState<_PreferencesForm> {
  late Json values = Map.of(widget.value.data);
  final _scrollController = ScrollController();
  bool busy = false;
  String? error;

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> save() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await ref
          .read(learningReviewRepositoryProvider)
          .savePreferences(widget.childId, values);
      if (!mounted) return;
      ref.invalidate(reviewListProvider(widget.childId));
      showAppToast(context, '复习安排已保存', tone: AppToastTone.success);
      learningBack(context);
    } catch (e) {
      if (mounted) {
        setState(() => error = learningError(e));
        if (_scrollController.hasClients) _scrollController.jumpTo(0);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> chooseTime(String key) async {
    final pieces = textValue(values[key]).split(':');
    final t = await showTimePicker(
      context: context,
      initialTime: TimeOfDay(
        hour: int.tryParse(pieces.first) ?? 10,
        minute: int.tryParse(pieces.last) ?? 0,
      ),
    );
    if (t != null && mounted) {
      setState(
        () => values[key] =
            '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}',
      );
    }
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    compactHeader: true,
    title: '复习安排',
    reserveBottomNavigation: false,
    avoidFooterOverlap: true,
    scrollController: _scrollController,
    onBack: () => learningBack(context),
    footer: AppPrimaryButton(
      label: '保存安排',
      onTap: busy ? null : save,
      loading: busy,
    ),
    children: [
      if (error != null) ...[
        LearningNotice(
          message: error!,
          color: AppColors.danger,
          background: AppColors.dangerWash,
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(
            onPressed: busy
                ? null
                : () =>
                      ref.invalidate(reviewPreferencesProvider(widget.childId)),
            child: const Text('重新读取最新安排'),
          ),
        ),
      ],
      LearningPaper(
        color: AppColors.brandSageWash,
        padding: const EdgeInsets.fromLTRB(16, 10, 12, 10),
        child: SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('每周安排短复习'),
          subtitle: const Text('每周一次，按已有题目安排约十分钟。关闭不会删除历史记录。'),
          value: values['enabled'] == true,
          onChanged: busy ? null : (v) => setState(() => values['enabled'] = v),
        ),
      ),
      const LearningHeading('复习时间'),
      LearningPaper(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AppSegmentedControl<int>(
              semanticLabel: '复习日期',
              options: const [
                AppSegmentOption(value: 6, label: '周六'),
                AppSegmentOption(value: 7, label: '周日'),
              ],
              value: number(values['weekday']),
              onChanged: busy
                  ? null
                  : (v) => setState(() => values['weekday'] = v),
            ),
            const SizedBox(height: 10),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('预约时间'),
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    textValue(values['time']),
                    style: const TextStyle(
                      fontSize: 18,
                      color: AppColors.brandDeep,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(width: 8),
                  const Icon(Icons.chevron_right, size: 18),
                ],
              ),
              onTap: busy ? null : () => chooseTime('time'),
            ),
            Text(
              '时区：${textValue(values['timezone'])}',
              style: AppTypography.caption,
            ),
          ],
        ),
      ),
      const LearningHeading('提醒方式'),
      LearningPaper(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('温和提醒'),
              subtitle: const Text('每天最多两次，忙碌时可以延后'),
              value: values['reminderEnabled'] == true,
              onChanged: busy
                  ? null
                  : (v) => setState(() => values['reminderEnabled'] = v),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<int>(
              initialValue: number(values['dailyReminderLimit']),
              decoration: const InputDecoration(labelText: '每日提醒上限'),
              items: [
                for (final n in [0, 1, 2])
                  DropdownMenuItem(value: n, child: Text('$n 次')),
              ],
              onChanged: busy
                  ? null
                  : (v) => setState(() => values['dailyReminderLimit'] = v),
            ),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('允许提醒的开始时间'),
              trailing: Text(
                textValue(values['allowedStart']),
                style: const TextStyle(
                  color: AppColors.brandDeep,
                  fontWeight: FontWeight.w600,
                ),
              ),
              onTap: busy ? null : () => chooseTime('allowedStart'),
            ),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('允许提醒的结束时间'),
              trailing: Text(
                textValue(values['allowedEnd']),
                style: const TextStyle(
                  color: AppColors.brandDeep,
                  fontWeight: FontWeight.w600,
                ),
              ),
              onTap: busy ? null : () => chooseTime('allowedEnd'),
            ),
          ],
        ),
      ),
      const LearningHeading('暂停与恢复'),
      LearningPaper(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        child: ListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('暂时暂停'),
          subtitle: Text(
            values['pausedUntil'] == null
                ? '未暂停'
                : '暂停至 ${values['pausedUntil']}（含当天）',
          ),
          trailing: values['pausedUntil'] == null
              ? const Icon(Icons.calendar_month_outlined)
              : TextButton(
                  onPressed: busy
                      ? null
                      : () => setState(() => values['pausedUntil'] = null),
                  child: const Text('恢复'),
                ),
          onTap: busy
              ? null
              : () async {
                  final now = DateTime.now();
                  final d = await showDatePicker(
                    context: context,
                    initialDate: now,
                    firstDate: now,
                    lastDate: now.add(const Duration(days: 90)),
                  );
                  if (d != null && mounted) {
                    setState(
                      () => values['pausedUntil'] =
                          '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}',
                    );
                  }
                },
        ),
      ),
      const LearningNotice(
        message: '修改默认时间用于后续安排。本周已经预约的复习，请进入详情单独改期。恢复开关后，已暂停的本周安排也请在详情中恢复。',
        background: AppColors.surfaceTinted,
      ),
    ],
  );
}
