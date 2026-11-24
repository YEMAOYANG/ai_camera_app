import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:warm_sight/src/core/network/api_client.dart';
import 'package:warm_sight/src/core/theme/app_theme.dart';
import 'package:warm_sight/src/features/homework/application/homework_photo_picker.dart';
import 'package:warm_sight/src/features/homework/domain/homework_models.dart';
import 'package:warm_sight/src/features/homework/presentation/homework_capture_authorization_page.dart';
import 'package:warm_sight/src/features/homework/presentation/homework_create_page.dart';
import 'package:warm_sight/src/features/homework/presentation/homework_detail_page.dart';
import 'package:warm_sight/src/features/homework/presentation/homework_page_editor.dart';
import 'package:warm_sight/src/features/learning/application/learning_observation_repository.dart';
import 'package:warm_sight/src/features/learning/domain/learning_observation_models.dart';
import 'package:warm_sight/src/features/learning/presentation/widgets/parent_learning_observation_sheet.dart';
import 'package:warm_sight/src/features/learning_review/presentation/learning_center_page.dart';
import 'package:warm_sight/src/features/learning_review/presentation/review_detail_page.dart';
import 'package:warm_sight/src/features/learning_review/presentation/review_preferences_page.dart';
import 'support/parent_textbook_visual_capture.dart';

const _photo = {'id': 'page_1', 'width': 640, 'height': 800, 'rotation': 0};
final _submission = <String, dynamic>{
  'id': 'hw_1',
  'childId': 'child_1',
  'title': '周三数学练习',
  'subject': 'math',
  'status': 'ready',
  'revision': 3,
  'pages': [_photo],
  'items': [
    {
      'id': 'item_1',
      'pageId': 'page_1',
      'prompt': '7 + 5 = ?',
      'status': 'incorrect',
      'studentAnswer': '11',
      'expectedAnswer': '12',
      'readyForStudent': true,
    },
  ],
  'summary': {'total': 1, 'incorrect': 1},
};
final _review = <String, dynamic>{
  'id': 'review_1',
  'title': '本周语文与数学小复习',
  'status': 'scheduled',
  'scheduledAt': DateTime(2026, 11, 21, 10).millisecondsSinceEpoch,
  'totalQuestions': 6,
  'estimatedMinutes': 8,
  'appointmentRevision': 2,
};

Dio _server() {
  final dio = Dio(BaseOptions(baseUrl: 'https://unit-test.invalid/api'));
  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (request, handler) {
        Object data;
        if (request.responseType == ResponseType.bytes) {
          data = base64Decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC',
          );
        } else if (request.path.endsWith('review-preferences')) {
          data = {
            'preferences': {
              'weekday': 6,
              'time': '10:00',
              'timezone': 'Asia/Shanghai',
              'enabled': true,
              'reminderEnabled': true,
              'dailyReminderLimit': 2,
              'allowedStart': '09:00',
              'allowedEnd': '20:00',
              'revision': 1,
            },
          };
        } else if (request.path.endsWith('homework-capture-authorization')) {
          data = {
            'learningTasks': [
              {'id': 'task_1', 'title': '放学后数学练习'},
            ],
            'devices': [
              {'id': 'device_1', 'name': '书桌旁的摄像头', 'available': true},
            ],
            'authorizations': [],
          };
        } else if (request.path.endsWith('/reviews/review_1')) {
          data = {
            'review': _review,
            'report': {
              'answeredCount': 2,
              'totalQuestions': 6,
              'independentFirstCount': 1,
              'independentFirstCorrect': 1,
              'items': [
                {
                  'knowledgeLabel': '十以内加减法',
                  'correct': true,
                  'independent': true,
                  'prompt': '3 + 2 = ?',
                  'answerLabel': '5',
                  'correctAnswerLabel': '5',
                },
              ],
            },
          };
        } else if (request.path.endsWith('/reviews')) {
          data = {
            'reviews': [_review],
          };
        } else if (request.path.endsWith('/weaknesses')) {
          data = {
            'weaknesses': [
              {
                'label': '进位加法',
                'status': 'needs_review',
                'sampleCount': 3,
                'wrongCount': 1,
                'independentCount': 2,
                'independentCorrect': 1,
                'nextStep': '再用不同的题目巩固。',
              },
            ],
          };
        } else if (request.path.endsWith('/homework-submissions')) {
          data = {
            'submissions': [_submission],
          };
        } else {
          data = {'submission': _submission};
        }
        handler.resolve(Response(requestOptions: request, data: data));
      },
    ),
  );
  return dio;
}

Future<void> _pump(
  WidgetTester tester,
  Widget page,
  Size size,
  double scale,
) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  SharedPreferences.setMockInitialValues({});
  final preferences = await SharedPreferences.getInstance();
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        apiClientProvider.overrideWithValue(ApiClient(_server())),
        homeworkPhotoPickerProvider.overrideWithValue(
          HomeworkPhotoPicker(
            ImagePicker(),
            preferences,
            () => 'parent-layout',
          ),
        ),
        homeworkPhotoRecoveryProvider.overrideWith((ref, id) async => null),
        pendingLearningObservationsProvider('child_1').overrideWith(
          (ref) async => const [
            ParentObservationLesson(
              lessonId: 'ZH1A01.01',
              title: '和大人一起读一首小诗',
              unitTitle: '快乐读书吧',
              gradeCode: 'primary_1',
              subject: 'chinese',
              criteria: ['能跟着大人读完短句。', '能说说自己喜欢的一句。'],
              confirmationId: 'layout-fixture',
            ),
          ],
        ),
      ],
      child: MaterialApp(
        theme: AppTheme.light,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: RepaintBoundary(key: parentTextbookPreviewKey, child: page),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadParentTextbookPreviewFont);
  final screens = <String, Widget>{
    'learning-overview': const LearningCenterPage(childId: 'child_1'),
    'homework-upload': const HomeworkCreatePage(childId: 'child_1'),
    'review-detail': const ReviewDetailPage(
      childId: 'child_1',
      reviewId: 'review_1',
    ),
    'review-preferences': const ReviewPreferencesPage(childId: 'child_1'),
    'capture-authorization': const HomeworkCaptureAuthorizationPage(
      childId: 'child_1',
    ),
    'homework-detail': const HomeworkDetailPage(submissionId: 'hw_1'),
    'photo-editor': HomeworkPageEditor(
      submission: HomeworkSubmission(_submission),
      page: const HomeworkPage(_photo),
    ),
    'learning-observation': const Scaffold(
      body: ParentLearningObservationSheet(childId: 'child_1', childName: '乐乐'),
    ),
  };
  for (final (size, scale) in [
    (const Size(390, 844), 1.0),
    (const Size(320, 844), 1.5),
    (const Size(372, 530), 1.0),
    (const Size(780, 360), 1.0),
    (const Size(951, 669), 1.0),
  ]) {
    for (final screen in screens.entries) {
      testWidgets('${screen.key} supports $size and text scale $scale', (
        tester,
      ) async {
        await _pump(tester, screen.value, size, scale);
        expect(tester.takeException(), isNull);
        if (size == const Size(390, 844)) {
          await captureParentTextbookPreview(tester, screen.key);
        }
        final lists = find.byType(ListView);
        if (lists.evaluate().isNotEmpty) {
          await tester.drag(lists.first, const Offset(0, -1400));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
        }
        await tester.pumpWidget(const SizedBox());
        await tester.pumpAndSettle();
      });
    }
  }

  testWidgets(
    'upload consent and its action remain reachable above the keyboard',
    (tester) async {
      await _pump(
        tester,
        const HomeworkCreatePage(childId: 'child_1'),
        const Size(320, 844),
        1.5,
      );
      addTearDown(tester.view.resetViewInsets);
      await tester.enterText(find.byType(TextField), '数学练习');
      tester.view.viewInsets = const FakeViewPadding(bottom: 300);
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.byType(CheckboxListTile),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await Scrollable.ensureVisible(
        tester.element(find.byType(CheckboxListTile)),
        alignment: 0.5,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pumpAndSettle();
      expect(
        tester.widget<CheckboxListTile>(find.byType(CheckboxListTile)).value,
        isTrue,
      );
      expect(tester.getBottomLeft(find.text('创建并添加照片')).dy, lessThan(544));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'short photo editor keeps rotation and the saved normalized crop',
    (tester) async {
      Map<String, dynamic>? saved;
      await _pump(
        tester,
        Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () async =>
                  saved = await Navigator.push<Map<String, dynamic>>(
                    context,
                    MaterialPageRoute(
                      builder: (_) => HomeworkPageEditor(
                        submission: HomeworkSubmission(_submission),
                        page: const HomeworkPage(_photo),
                      ),
                    ),
                  ),
              child: const Text('编辑照片'),
            ),
          ),
        ),
        const Size(780, 360),
        1,
      );
      await tester.tap(find.text('编辑照片'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('向右旋转'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('使用此页面'));
      await tester.pumpAndSettle();
      expect(saved, {'id': 'page_1', 'rotation': 90, 'crop': null});
      expect(tester.takeException(), isNull);
    },
  );
}
