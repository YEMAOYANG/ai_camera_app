import 'package:flutter/material.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';

class AppTheme {
  const AppTheme._();

  static ThemeData get light => _buildTheme(AppPalette.daylight);

  static ThemeData get dusk => _buildTheme(AppPalette.dusk);

  static ThemeData _buildTheme(AppPalette p) {
    final brightness = p.isDusk ? Brightness.dark : Brightness.light;
    final scheme =
        ColorScheme.fromSeed(
          seedColor: p.anchor,
          brightness: brightness,
          surface: p.canvas,
          error: p.danger,
        ).copyWith(
          primary: p.isDusk ? p.gold : p.anchor,
          onPrimary: p.isDusk ? p.anchorDeep : p.onAnchor,
          secondary: p.sage,
          onSecondary: p.isDusk ? p.anchorDeep : Colors.white,
          surface: p.canvas,
          surfaceContainerLowest: p.surface,
          surfaceContainerLow: p.surfaceSoft,
          surfaceContainer: p.surfaceTinted,
          onSurface: p.ink,
          onSurfaceVariant: p.muted,
          outline: p.border,
          outlineVariant: p.borderSoft,
        );
    final inputShape = OutlineInputBorder(
      borderRadius: BorderRadius.circular(AppRadii.input),
      borderSide: BorderSide(color: p.borderSoft),
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      extensions: [p],
      scaffoldBackgroundColor: p.canvas,
      fontFamily: AppTypography.systemFont,
      dividerTheme: DividerThemeData(
        color: p.borderSoft,
        thickness: 1,
        space: 1,
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: p.sage,
        linearTrackColor: p.border,
        circularTrackColor: Colors.transparent,
      ),
      textSelectionTheme: TextSelectionThemeData(
        cursorColor: p.ink,
        selectionColor: p.sage.withValues(alpha: 0.34),
        selectionHandleColor: p.sage,
      ),
      textTheme: TextTheme(
        headlineSmall: AppTypography.pageHeading.copyWith(color: p.ink),
        titleLarge: AppTypography.sectionHeading.copyWith(color: p.ink),
        titleMedium: TextStyle(
          color: p.ink,
          fontSize: 16,
          fontWeight: FontWeight.w700,
          height: 1.28,
        ),
        bodyLarge: TextStyle(color: p.ink, fontSize: 16, height: 1.45),
        bodyMedium: TextStyle(
          color: p.mutedStrong,
          fontSize: 14,
          height: 1.45,
        ),
        labelLarge: TextStyle(
          color: p.ink,
          fontSize: 14,
          fontWeight: FontWeight.w600,
          height: 1.2,
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: p.canvas,
        foregroundColor: p.ink,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        centerTitle: false,
      ),
      cardTheme: CardThemeData(
        color: p.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadii.cardMedium),
          side: BorderSide(color: p.borderSoft),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: p.anchor,
        elevation: 0,
        insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 18),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        contentTextStyle: TextStyle(
          color: p.onAnchor,
          fontFamily: AppTypography.systemFont,
          fontSize: 13,
          fontWeight: FontWeight.w700,
          height: 1.35,
          letterSpacing: 0,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: p.surface,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 13,
        ),
        isDense: true,
        hintStyle: TextStyle(
          color: p.muted,
          fontSize: 14,
          fontWeight: FontWeight.w500,
        ),
        labelStyle: TextStyle(
          color: p.mutedStrong,
          fontSize: 13,
          fontWeight: FontWeight.w600,
        ),
        helperStyle: TextStyle(
          color: p.muted,
          fontSize: 12,
          fontWeight: FontWeight.w500,
        ),
        errorStyle: TextStyle(
          color: p.danger,
          fontSize: 12,
          fontWeight: FontWeight.w600,
          height: 1.35,
        ),
        border: inputShape,
        enabledBorder: inputShape,
        focusedBorder: inputShape.copyWith(
          borderSide: BorderSide(color: p.isDusk ? p.gold : p.anchor, width: 1.2),
        ),
        errorBorder: inputShape.copyWith(
          borderSide: BorderSide(color: p.danger, width: 1.0),
        ),
        focusedErrorBorder: inputShape.copyWith(
          borderSide: BorderSide(color: p.danger, width: 1.1),
        ),
        disabledBorder: inputShape.copyWith(
          borderSide: BorderSide(color: p.borderSoft),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: p.surface,
        indicatorColor: p.sageWash,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          return TextStyle(
            color: states.contains(WidgetState.selected) ? p.ink : p.muted,
            fontSize: 11,
            fontWeight: FontWeight.w600,
          );
        }),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(
            Size(AppControls.minTouchTarget, AppControls.compactButtonHeight),
          ),
          padding: const WidgetStatePropertyAll(
            EdgeInsets.symmetric(horizontal: 18),
          ),
          backgroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) {
              return p.surfaceTinted;
            }
            if (states.contains(WidgetState.pressed)) {
              return p.isDusk ? p.gold.withValues(alpha: 0.86) : p.anchorDeep;
            }
            return p.isDusk ? p.gold : p.anchor;
          }),
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) {
              return p.subtle;
            }
            return p.isDusk ? p.anchorDeep : p.onAnchor;
          }),
          textStyle: const WidgetStatePropertyAll(
            TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
          ),
          elevation: const WidgetStatePropertyAll(0),
          shape: WidgetStatePropertyAll(
            RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppRadii.button),
            ),
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(
            Size(AppControls.minTouchTarget, AppControls.compactButtonHeight),
          ),
          padding: const WidgetStatePropertyAll(
            EdgeInsets.symmetric(horizontal: 18),
          ),
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) {
              return p.subtle;
            }
            return p.ink;
          }),
          side: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.focused)) {
              return BorderSide(color: p.sage, width: 1.2);
            }
            return BorderSide(color: p.border);
          }),
          textStyle: const WidgetStatePropertyAll(
            TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
          ),
          shape: WidgetStatePropertyAll(
            RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppRadii.buttonSecondary),
            ),
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(
            Size(AppControls.minTouchTarget, AppControls.minTouchTarget),
          ),
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) {
              return p.subtle;
            }
            return p.isDusk ? p.gold : p.anchor;
          }),
          textStyle: const WidgetStatePropertyAll(
            TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
          ),
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(
            Size(AppControls.minTouchTarget, AppControls.minTouchTarget),
          ),
          iconColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) {
              return p.subtle;
            }
            if (states.contains(WidgetState.selected)) {
              return p.isDusk ? p.gold : p.anchor;
            }
            return p.muted;
          }),
        ),
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.disabled)) {
            return p.subtle;
          }
          if (states.contains(WidgetState.selected)) {
            return Colors.white;
          }
          return p.subtle;
        }),
        trackColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.disabled)) {
            return p.surfaceTinted;
          }
          if (states.contains(WidgetState.selected)) {
            return p.sage;
          }
          return p.surfaceTinted;
        }),
        trackOutlineColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return p.sage;
          }
          return p.border;
        }),
      ),
      checkboxTheme: CheckboxThemeData(
        fillColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.disabled)) {
            return p.surfaceTinted;
          }
          if (states.contains(WidgetState.selected)) {
            return p.sage;
          }
          return Colors.transparent;
        }),
        checkColor: const WidgetStatePropertyAll(Colors.white),
        side: BorderSide(color: p.border, width: 1.2),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: p.surfaceSoft,
        selectedColor: p.sageWash,
        disabledColor: p.surfaceTinted,
        labelStyle: TextStyle(
          color: p.ink,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
        secondaryLabelStyle: TextStyle(
          color: p.sage,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadii.control),
          side: BorderSide(color: p.borderSoft),
        ),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(
            Size(AppControls.minTouchTarget, AppControls.minTouchTarget),
          ),
          backgroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.selected)) {
              return p.sageWash;
            }
            return p.surfaceSoft;
          }),
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.selected)) {
              return p.ink;
            }
            return p.muted;
          }),
          side: WidgetStatePropertyAll(BorderSide(color: p.borderSoft)),
          textStyle: const WidgetStatePropertyAll(
            TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
          ),
        ),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: p.surface,
        modalBackgroundColor: p.surface,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: p.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        titleTextStyle: TextStyle(
          color: p.ink,
          fontFamily: AppTypography.systemFont,
          fontSize: 18,
          fontWeight: FontWeight.w700,
          height: 1.25,
        ),
        contentTextStyle: TextStyle(
          color: p.muted,
          fontFamily: AppTypography.systemFont,
          fontSize: 14,
          fontWeight: FontWeight.w500,
          height: 1.5,
        ),
      ),
    );
  }
}
