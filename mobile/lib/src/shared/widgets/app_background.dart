import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_system_ui.dart';

/// Adaptive Daylight Hearth / Bedtime Dusk paper ground across routes.
class AppBackground extends StatelessWidget {
  const AppBackground({required this.child, super.key});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [p.canvasWarm, p.canvas],
          stops: const [0, 0.35],
        ),
      ),
      child: child,
    );
  }
}

class AppScreenBackground extends StatelessWidget {
  const AppScreenBackground({super.key});

  @override
  Widget build(BuildContext context) {
    return const AppBackground(child: SizedBox.expand());
  }
}

class AppBackgroundScaffold extends StatelessWidget {
  const AppBackgroundScaffold({
    required this.child,
    this.extendBody = false,
    super.key,
  });

  final Widget child;
  final bool extendBody;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: p.isDusk ? AppSystemUi.dark() : AppSystemUi.light(),
      child: Scaffold(
        backgroundColor: p.canvas,
        extendBody: extendBody,
        body: AppBackground(child: child),
      ),
    );
  }
}
