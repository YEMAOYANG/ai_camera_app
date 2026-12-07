import 'package:flutter/material.dart';
import 'package:warm_sight/src/features/homework/presentation/homework_capture_authorization_page.dart';
import 'package:warm_sight/src/features/learning_review/presentation/learning_center_page.dart';
import 'package:warm_sight/src/features/learning_review/presentation/review_preferences_page.dart';
import 'package:warm_sight/src/features/learning_review/presentation/review_detail_page.dart';
import 'package:warm_sight/src/features/homework/presentation/homework_create_page.dart';
import 'package:warm_sight/src/features/homework/presentation/homework_detail_page.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:warm_sight/src/features/learning/presentation/school_textbooks_page.dart';
import 'package:go_router/go_router.dart';
import 'package:warm_sight/src/app/router/app_route.dart';
import 'package:warm_sight/src/app/router/app_route_observer.dart';
import 'package:warm_sight/src/app/router/startup_gate.dart';
import 'package:warm_sight/src/app/shell/app_shell.dart';
import 'package:warm_sight/src/core/storage/auth_session_store.dart';
import 'package:warm_sight/src/core/storage/onboarding_store.dart';
import 'package:warm_sight/src/features/alerts/presentation/alerts_screen.dart';
import 'package:warm_sight/src/features/auth/presentation/login_screen.dart';
import 'package:warm_sight/src/features/home/presentation/home_screen.dart';
import 'package:warm_sight/src/features/live_care/presentation/live_monitor_screen.dart';
import 'package:warm_sight/src/features/live_care/presentation/live_care_screen.dart';
import 'package:warm_sight/src/features/points/presentation/points_screen.dart';
import 'package:warm_sight/src/features/profile/presentation/profile_pages.dart';
import 'package:warm_sight/src/features/profile/presentation/profile_screen.dart';
import 'package:warm_sight/src/features/rewards/presentation/reward_detail_screen.dart';
import 'package:warm_sight/src/features/rewards/presentation/rewards_screen.dart';
import 'package:warm_sight/src/features/setup/presentation/add_camera_sheet.dart';
import 'package:warm_sight/src/features/setup/presentation/setup_flow_screens.dart';
import 'package:warm_sight/src/features/student_access/presentation/student_access_pairing_page.dart';
import 'package:warm_sight/src/features/student_access/presentation/student_access_qr_page.dart';
import 'package:warm_sight/src/features/tasks/presentation/task_detail_screen.dart';
import 'package:warm_sight/src/features/tasks/presentation/tasks_screen.dart';
import 'package:warm_sight/src/features/welcome/presentation/welcome_screen.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  final onboardingStore = ref.watch(onboardingStoreProvider);
  final sessionStore = ref.watch(authSessionStoreProvider);
  final initialLocation = _initialLocation(
    onboardingStore: onboardingStore,
    sessionStore: sessionStore,
  );

  return GoRouter(
    initialLocation: initialLocation,
    observers: [appRouteObserver],
    refreshListenable: sessionStore,
    redirect: (_, state) {
      return _authRedirect(
        onboardingStore: onboardingStore,
        sessionStore: sessionStore,
        location: state.uri.path,
      );
    },
    routes: [
      GoRoute(path: '/', builder: (_, _) => const StartupGate()),
      GoRoute(
        path: homeworkCaptureAuthorizationPath,
        name: 'homeworkCaptureAuthorization',
        builder: (_, state) => HomeworkCaptureAuthorizationPage(
          childId: state.uri.queryParameters['childId'] ?? '',
        ),
      ),
      GoRoute(
        path: learningCenterPath,
        name: 'learningCenter',
        pageBuilder: (context, state) => _smoothRoutePage(
          context,
          state,
          LearningCenterPage(childId: state.uri.queryParameters['childId']),
        ),
      ),
      GoRoute(
        path: reviewPreferencesPath,
        name: 'reviewPreferences',
        pageBuilder: (context, state) => _smoothRoutePage(
          context,
          state,
          ReviewPreferencesPage(
            childId: state.uri.queryParameters['childId'] ?? '',
          ),
        ),
      ),
      GoRoute(
        path: '$learningReviewDetailPath/:reviewId',
        name: 'learningReviewDetail',
        pageBuilder: (context, state) => _smoothRoutePage(
          context,
          state,
          ReviewDetailPage(
            childId: state.uri.queryParameters['childId'] ?? '',
            reviewId: state.pathParameters['reviewId']!,
          ),
        ),
      ),
      GoRoute(
        path: homeworkCreatePath,
        name: 'homeworkCreate',
        pageBuilder: (context, state) => _smoothRoutePage(
          context,
          state,
          HomeworkCreatePage(
            childId: state.uri.queryParameters['childId'] ?? '',
          ),
        ),
      ),
      GoRoute(
        path: '$homeworkDetailPath/:submissionId',
        name: 'homeworkDetail',
        pageBuilder: (context, state) => _smoothRoutePage(
          context,
          state,
          HomeworkDetailPage(
            submissionId: state.pathParameters['submissionId']!,
          ),
        ),
      ),
      GoRoute(
        path: welcomePath,
        name: 'welcome',
        redirect: (_, _) {
          return onboardingStore.hasSeenOnboarding ? loginPath : null;
        },
        builder: (context, _) {
          return WelcomeScreen(
            onComplete: () async {
              await onboardingStore.markSeen();
              if (context.mounted) {
                context.go(loginPath);
              }
            },
          );
        },
      ),
      GoRoute(
        path: loginPath,
        name: 'login',
        builder: (_, _) => const LoginScreen(),
      ),
      GoRoute(
        path: userAgreementPath,
        name: 'legalUserAgreement',
        builder: (_, _) =>
            const LegalRemoteDocumentPage(documentKey: 'user-agreement'),
      ),
      GoRoute(
        path: privacyPolicyPath,
        name: 'legalPrivacyPolicy',
        builder: (_, _) =>
            const LegalRemoteDocumentPage(documentKey: 'privacy-policy'),
      ),
      GoRoute(
        path: profileChildPrivacyPath,
        name: 'legalChildPrivacyAuthorization',
        builder: (_, _) => const LegalRemoteDocumentPage(
          documentKey: 'child-privacy-authorization',
        ),
      ),
      GoRoute(
        path: setupParentIdentityPath,
        name: 'setupParentIdentity',
        builder: (_, _) => const ParentIdentitySetupScreen(),
      ),
      GoRoute(
        path: setupDevicePath,
        name: 'setupDevice',
        builder: (_, _) => const DeviceEntrySetupScreen(),
      ),
      GoRoute(
        path: addCameraPath,
        name: 'addCamera',
        builder: (_, _) => const AddCameraRouteScreen(),
      ),
      GoRoute(
        path: setupWifiPath,
        name: 'setupWifi',
        builder: (_, _) => const WifiSetupScreen(),
      ),
      GoRoute(
        path: setupChildProfilePath,
        name: 'setupChildProfile',
        builder: (_, _) => const ChildProfileSetupScreen(),
      ),
      GoRoute(
        path: setupSchoolTextbooksPath,
        name: 'setupSchoolTextbooks',
        builder: (_, _) => const SchoolTextbooksPage(setupMode: true),
      ),
      GoRoute(
        path: setupCameraNamePath,
        name: 'setupCameraName',
        builder: (_, _) => const CameraNameSetupScreen(),
      ),
      GoRoute(
        path: setupEmergencyContactsPath,
        name: 'setupEmergencyContacts',
        builder: (_, _) => const EmergencyContactsSetupScreen(),
      ),
      GoRoute(
        path: liveMonitorPath,
        name: 'liveMonitor',
        builder: (_, _) => const LiveMonitorScreen(),
      ),
      GoRoute(
        path: liveEventsPath,
        name: 'liveEvents',
        builder: (_, _) => const LiveEventsScreen(),
      ),
      GoRoute(
        path: '$taskDetailPath/:taskId',
        name: 'taskDetail',
        builder: (_, state) {
          return TaskDetailScreen(
            taskId: state.pathParameters['taskId'] ?? 'math-homework',
          );
        },
      ),
      GoRoute(
        path: pointsPath,
        name: 'points',
        builder: (_, _) => const PointsScreen(),
      ),
      GoRoute(
        path: rewardsPath,
        name: 'rewards',
        builder: (_, _) => const RewardsScreen(),
      ),
      GoRoute(
        path: redemptionsPath,
        name: 'redemptions',
        builder: (_, _) => const RedemptionsPage(),
      ),
      GoRoute(
        path: rewardEditPath,
        name: 'rewardCreate',
        builder: (_, _) => const RewardEditPage(),
      ),
      GoRoute(
        path: '$rewardEditPath/:itemId',
        name: 'rewardEdit',
        builder: (_, state) {
          return RewardEditPage(itemId: state.pathParameters['itemId']);
        },
      ),
      GoRoute(
        path: '$rewardDetailPath/:itemId',
        name: 'rewardDetail',
        builder: (_, state) {
          return RewardDetailScreen(
            itemId: state.pathParameters['itemId'] ?? 'reward-family-game',
          );
        },
      ),
      GoRoute(
        path: profileFamilyHubPath,
        name: 'profileFamilyHub',
        builder: (_, _) => const FamilyHubPage(),
      ),
      GoRoute(
        path: profileDeviceHubPath,
        name: 'profileDeviceHub',
        builder: (_, _) => const DeviceManagementPage(),
      ),
      GoRoute(
        path: profileTaskRewardHubPath,
        name: 'profileTaskRewardHub',
        builder: (_, _) => const TaskRewardHubPage(),
      ),
      GoRoute(
        path: profileReportsHubPath,
        name: 'profileReportsHub',
        builder: (_, _) => const ReportsHubPage(),
      ),
      GoRoute(
        path: profileRulesHubPath,
        name: 'profileRulesHub',
        builder: (_, _) => const RulesReminderHubPage(),
      ),
      GoRoute(
        path: profileAccountPath,
        name: 'profileAccount',
        builder: (_, _) => const AccountProfilePage(),
      ),
      GoRoute(
        path: profileSecurityPath,
        name: 'profileSecurity',
        builder: (_, _) => const AccountSecurityPage(),
      ),
      GoRoute(
        path: profileFamilyMembersPath,
        name: 'profileFamilyMembers',
        builder: (_, _) => const FamilyMembersPage(),
      ),
      GoRoute(
        path: profileChildPath,
        name: 'profileChild',
        builder: (_, _) => const ChildProfilePage(),
      ),
      GoRoute(
        path: profileStudentAccessPath,
        name: 'profileStudentAccess',
        builder: (_, _) => const StudentAccessPairingPage(),
      ),
      GoRoute(
        path: profileSchoolTextbooksPath,
        name: 'profileSchoolTextbooks',
        builder: (_, _) => const SchoolTextbooksPage(),
      ),
      GoRoute(
        path: studentAccessQrPath,
        name: 'studentAccessQr',
        builder: (_, _) => const StudentAccessQrPage(),
      ),
      GoRoute(
        path: profileContactsPath,
        name: 'profileContacts',
        builder: (_, _) => const EmergencyContactsPage(),
      ),
      GoRoute(
        path: profileDevicesPath,
        name: 'profileDevices',
        builder: (_, _) => const DeviceManagementPage(),
      ),
      GoRoute(
        path: '$profileDeviceDetailPath/:deviceId',
        name: 'profileDeviceDetail',
        builder: (_, state) {
          return DeviceDetailPage(
            deviceId: state.pathParameters['deviceId'] ?? '',
          );
        },
      ),
      GoRoute(
        path: profileAiRulesPath,
        name: 'profileAiRules',
        builder: (_, _) => const AiCareRulesPage(),
      ),
      GoRoute(
        path: profileCareCapabilitiesPath,
        name: 'profileCareCapabilities',
        builder: (_, _) => const CareCapabilitiesPage(),
      ),
      GoRoute(
        path: profileRoutineWindowsPath,
        name: 'profileRoutineWindows',
        builder: (_, _) => const RoutineWindowsPage(),
      ),
      GoRoute(
        path: profileNotificationsPath,
        name: 'profileNotifications',
        builder: (_, _) => const NotificationSettingsPage(),
      ),
      GoRoute(
        path: profilePrivacyPath,
        name: 'profilePrivacy',
        builder: (_, _) => const PrivacyPermissionsPage(),
      ),
      GoRoute(
        path: profileConversationPath,
        name: 'profileConversation',
        builder: (_, _) => const ConversationRulesPage(),
      ),
      GoRoute(
        path: profileEducationPath,
        name: 'profileEducation',
        builder: (_, _) => const EducationContentPage(),
      ),
      GoRoute(
        path: profileAboutPath,
        name: 'profileAbout',
        builder: (_, _) => const AboutPage(),
      ),
      GoRoute(
        path: profileSubscriptionPath,
        name: 'profileSubscription',
        builder: (_, _) => const SubscriptionPage(),
      ),
      GoRoute(
        path: profileDailyReportPath,
        name: 'profileDailyReport',
        builder: (_, _) => const DailyReportPage(),
      ),
      GoRoute(
        path: profileWeeklyReportPath,
        name: 'profileWeeklyReport',
        builder: (_, _) => const WeeklyReportPage(),
      ),
      GoRoute(
        path: profileMomentsPath,
        name: 'profileMoments',
        builder: (_, _) => const GrowthMomentsPage(),
      ),
      GoRoute(
        path: profileFeedbackPath,
        name: 'profileFeedback',
        builder: (_, _) => const FeedbackPage(),
      ),
      ShellRoute(
        builder: (context, state, child) {
          return AppShell(child: child);
        },
        routes: [
          GoRoute(
            path: AppRoute.home.path,
            name: AppRoute.home.name,
            builder: (_, _) => const HomeScreen(),
          ),
          GoRoute(
            path: AppRoute.tasks.path,
            name: AppRoute.tasks.name,
            builder: (_, state) => TasksScreen(
              openTemplatesOnEntry:
                  state.uri.queryParameters['open'] == 'templates',
            ),
          ),
          GoRoute(
            path: AppRoute.live.path,
            name: AppRoute.live.name,
            builder: (_, _) => const LiveCareScreen(),
          ),
          GoRoute(
            path: AppRoute.alerts.path,
            name: AppRoute.alerts.name,
            builder: (_, _) => const AlertsScreen(),
          ),
          GoRoute(
            path: AppRoute.profile.path,
            name: AppRoute.profile.name,
            builder: (_, _) => const ProfileScreen(),
          ),
        ],
      ),
    ],
  );
});

String _initialLocation({
  required OnboardingStore onboardingStore,
  required AuthSessionStore sessionStore,
}) {
  if (!onboardingStore.hasSeenOnboarding) return welcomePath;
  if (!sessionStore.hasUsableSession) return loginPath;
  return '/';
}

String? _authRedirect({
  required OnboardingStore onboardingStore,
  required AuthSessionStore sessionStore,
  required String location,
}) {
  if (_isPublicRoute(location)) return null;
  if (!onboardingStore.hasSeenOnboarding) return welcomePath;
  if (!sessionStore.hasUsableSession) return loginPath;
  return null;
}

bool _isPublicRoute(String location) {
  return location == welcomePath ||
      location == loginPath ||
      location == userAgreementPath ||
      location == privacyPolicyPath ||
      location == profileChildPrivacyPath;
}

AppRoute routeFromLocation(String location) {
  return AppRoute.values.firstWhere(
    (route) => location.startsWith(route.path),
    orElse: () => AppRoute.home,
  );
}

CustomTransitionPage<void> _smoothRoutePage(
  BuildContext context,
  GoRouterState state,
  Widget child,
) {
  final disableAnimations = MediaQuery.disableAnimationsOf(context);
  final duration = disableAnimations
      ? Duration.zero
      : const Duration(milliseconds: 220);
  return CustomTransitionPage<void>(
    key: state.pageKey,
    child: child,
    transitionDuration: duration,
    reverseTransitionDuration: duration,
    transitionsBuilder: (context, animation, secondaryAnimation, child) {
      if (disableAnimations) return child;
      final curved = CurvedAnimation(
        parent: animation,
        curve: Curves.easeOutCubic,
      );
      return FadeTransition(
        opacity: curved,
        child: SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0, 0.03),
            end: Offset.zero,
          ).animate(curved),
          child: child,
        ),
      );
    },
  );
}
