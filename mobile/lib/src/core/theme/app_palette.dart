import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:warm_sight/src/core/storage/onboarding_store.dart';

const circadianThemePreferenceKey = 'warm_sight.circadian_theme_mode';

enum CircadianThemePreference { daylight, dusk, auto }

/// Adaptive palette powering WarmSight's dual circadian themes:
/// - **Daylight Hearth** (`#F5F1E8` warm alabaster canvas, `#FFFDF9` sculpted
///   vessels, `#1A3138` deep ink-teal anchors, `#3B7157` botanical sage,
///   `#DF9E28` warm amber gold)
/// - **Bedtime Dusk** (`#0F1D21` deep moonlight spruce, `#172A30` dusk vessels,
///   `#203840` sculptural slate anchors, `#74B494` moonlight sage, `#F0BC52`
///   warm moonlit gold)
@immutable
class AppPalette extends ThemeExtension<AppPalette> {
  const AppPalette({
    required this.isDusk,
    required this.canvas,
    required this.canvasWarm,
    required this.surface,
    required this.surfaceSoft,
    required this.surfaceTinted,
    required this.anchor,
    required this.anchorDeep,
    required this.anchorBorder,
    required this.onAnchor,
    required this.onAnchorMuted,
    required this.ink,
    required this.muted,
    required this.mutedStrong,
    required this.subtle,
    required this.border,
    required this.borderSoft,
    required this.specularRim,
    required this.shadowColor,
    required this.sage,
    required this.sageWash,
    required this.gold,
    required this.goldWash,
    required this.warningText,
    required this.danger,
    required this.dangerWash,
    required this.dockSurface,
    required this.dockBorder,
    required this.dockActivePill,
    required this.dockActiveFg,
    required this.dockInactiveFg,
    required this.dockFabBg,
    required this.dockFabFg,
    required this.morningWash,
    required this.eveningWash,
  });

  final bool isDusk;
  final Color canvas;
  final Color canvasWarm;
  final Color surface;
  final Color surfaceSoft;
  final Color surfaceTinted;
  final Color anchor;
  final Color anchorDeep;
  final Color anchorBorder;
  final Color onAnchor;
  final Color onAnchorMuted;
  final Color ink;
  final Color muted;
  final Color mutedStrong;
  final Color subtle;
  final Color border;
  final Color borderSoft;
  final Color specularRim;
  final Color shadowColor;
  final Color sage;
  final Color sageWash;
  final Color gold;
  final Color goldWash;
  final Color warningText;
  final Color danger;
  final Color dangerWash;
  final Color dockSurface;
  final Color dockBorder;
  final Color dockActivePill;
  final Color dockActiveFg;
  final Color dockInactiveFg;
  final Color dockFabBg;
  final Color dockFabFg;
  final Color morningWash;
  final Color eveningWash;

  static const daylight = AppPalette(
    isDusk: false,
    canvas: Color(0xFFF5F1E8),
    canvasWarm: Color(0xFFF9F4E8),
    surface: Color(0xFFFFFDF9),
    surfaceSoft: Color(0xFFF6F1E6),
    surfaceTinted: Color(0xFFEFE9DC),
    anchor: Color(0xFF1A3138),
    anchorDeep: Color(0xFF13252B),
    anchorBorder: Color(0x6BDF9E28),
    onAnchor: Color(0xFFFFFBF2),
    onAnchorMuted: Color(0xCCDFD9CC),
    ink: Color(0xFF1A3138),
    muted: Color(0xFF56686C),
    mutedStrong: Color(0xFF47595E),
    subtle: Color(0xFF728388),
    border: Color(0xFFDCD3C2),
    borderSoft: Color(0xFFE8E0D1),
    specularRim: Color(0xE6FFFFFF),
    shadowColor: Color(0x141A3138),
    sage: Color(0xFF3B7157),
    sageWash: Color(0xFFE3EFE6),
    gold: Color(0xFFDF9E28),
    goldWash: Color(0xFFFBF0D4),
    warningText: Color(0xFF8C5B08),
    danger: Color(0xFFC4493B),
    dangerWash: Color(0xFFF9E6E2),
    dockSurface: Color(0xE8FFFDF8),
    dockBorder: Color(0x88FFFFFF),
    dockActivePill: Color(0xFFDAE9DF),
    dockActiveFg: Color(0xFF1A3138),
    dockInactiveFg: Color(0xFF57696B),
    dockFabBg: Color(0xFF1A3138),
    dockFabFg: Color(0xFFFFF9EB),
    morningWash: Color(0x66F8E3B5),
    eveningWash: Color(0x52C9D9D0),
  );

  static const dusk = AppPalette(
    isDusk: true,
    canvas: Color(0xFF0F1D21),
    canvasWarm: Color(0xFF14262C),
    surface: Color(0xFF172A30),
    surfaceSoft: Color(0xFF1C333A),
    surfaceTinted: Color(0xFF213A42),
    anchor: Color(0xFF1E363E),
    anchorDeep: Color(0xFF14272D),
    anchorBorder: Color(0x75F0BC52),
    onAnchor: Color(0xFFF7F2E8),
    onAnchorMuted: Color(0xFFB5C4C1),
    ink: Color(0xFFF2EDE3),
    muted: Color(0xFFA7B8B5),
    mutedStrong: Color(0xFFBFD0CD),
    subtle: Color(0xFF829592),
    border: Color(0xFF2B464E),
    borderSoft: Color(0xFF233B42),
    specularRim: Color(0x1FFFFFFF),
    shadowColor: Color(0x4D050B0D),
    sage: Color(0xFF74B494),
    sageWash: Color(0xFF1F3D34),
    gold: Color(0xFFF0BC52),
    goldWash: Color(0xFF332D1B),
    warningText: Color(0xFFF2C86B),
    danger: Color(0xFFE07568),
    dangerWash: Color(0xFF3B2220),
    dockSurface: Color(0xE6182C32),
    dockBorder: Color(0x33FFFFFF),
    dockActivePill: Color(0xFF28434A),
    dockActiveFg: Color(0xFFF7F2E8),
    dockInactiveFg: Color(0xFF93A8A5),
    dockFabBg: Color(0xFFF0BC52),
    dockFabFg: Color(0xFF14262C),
    morningWash: Color(0x3D23434E),
    eveningWash: Color(0x471E3E48),
  );

  @override
  AppPalette copyWith({
    bool? isDusk,
    Color? canvas,
    Color? canvasWarm,
    Color? surface,
    Color? surfaceSoft,
    Color? surfaceTinted,
    Color? anchor,
    Color? anchorDeep,
    Color? anchorBorder,
    Color? onAnchor,
    Color? onAnchorMuted,
    Color? ink,
    Color? muted,
    Color? mutedStrong,
    Color? subtle,
    Color? border,
    Color? borderSoft,
    Color? specularRim,
    Color? shadowColor,
    Color? sage,
    Color? sageWash,
    Color? gold,
    Color? goldWash,
    Color? warningText,
    Color? danger,
    Color? dangerWash,
    Color? dockSurface,
    Color? dockBorder,
    Color? dockActivePill,
    Color? dockActiveFg,
    Color? dockInactiveFg,
    Color? dockFabBg,
    Color? dockFabFg,
    Color? morningWash,
    Color? eveningWash,
  }) {
    return AppPalette(
      isDusk: isDusk ?? this.isDusk,
      canvas: canvas ?? this.canvas,
      canvasWarm: canvasWarm ?? this.canvasWarm,
      surface: surface ?? this.surface,
      surfaceSoft: surfaceSoft ?? this.surfaceSoft,
      surfaceTinted: surfaceTinted ?? this.surfaceTinted,
      anchor: anchor ?? this.anchor,
      anchorDeep: anchorDeep ?? this.anchorDeep,
      anchorBorder: anchorBorder ?? this.anchorBorder,
      onAnchor: onAnchor ?? this.onAnchor,
      onAnchorMuted: onAnchorMuted ?? this.onAnchorMuted,
      ink: ink ?? this.ink,
      muted: muted ?? this.muted,
      mutedStrong: mutedStrong ?? this.mutedStrong,
      subtle: subtle ?? this.subtle,
      border: border ?? this.border,
      borderSoft: borderSoft ?? this.borderSoft,
      specularRim: specularRim ?? this.specularRim,
      shadowColor: shadowColor ?? this.shadowColor,
      sage: sage ?? this.sage,
      sageWash: sageWash ?? this.sageWash,
      gold: gold ?? this.gold,
      goldWash: goldWash ?? this.goldWash,
      warningText: warningText ?? this.warningText,
      danger: danger ?? this.danger,
      dangerWash: dangerWash ?? this.dangerWash,
      dockSurface: dockSurface ?? this.dockSurface,
      dockBorder: dockBorder ?? this.dockBorder,
      dockActivePill: dockActivePill ?? this.dockActivePill,
      dockActiveFg: dockActiveFg ?? this.dockActiveFg,
      dockInactiveFg: dockInactiveFg ?? this.dockInactiveFg,
      dockFabBg: dockFabBg ?? this.dockFabBg,
      dockFabFg: dockFabFg ?? this.dockFabFg,
      morningWash: morningWash ?? this.morningWash,
      eveningWash: eveningWash ?? this.eveningWash,
    );
  }

  @override
  AppPalette lerp(ThemeExtension<AppPalette>? other, double t) {
    if (other is! AppPalette) return this;
    return AppPalette(
      isDusk: t < 0.5 ? isDusk : other.isDusk,
      canvas: Color.lerp(canvas, other.canvas, t)!,
      canvasWarm: Color.lerp(canvasWarm, other.canvasWarm, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      surfaceSoft: Color.lerp(surfaceSoft, other.surfaceSoft, t)!,
      surfaceTinted: Color.lerp(surfaceTinted, other.surfaceTinted, t)!,
      anchor: Color.lerp(anchor, other.anchor, t)!,
      anchorDeep: Color.lerp(anchorDeep, other.anchorDeep, t)!,
      anchorBorder: Color.lerp(anchorBorder, other.anchorBorder, t)!,
      onAnchor: Color.lerp(onAnchor, other.onAnchor, t)!,
      onAnchorMuted: Color.lerp(onAnchorMuted, other.onAnchorMuted, t)!,
      ink: Color.lerp(ink, other.ink, t)!,
      muted: Color.lerp(muted, other.muted, t)!,
      mutedStrong: Color.lerp(mutedStrong, other.mutedStrong, t)!,
      subtle: Color.lerp(subtle, other.subtle, t)!,
      border: Color.lerp(border, other.border, t)!,
      borderSoft: Color.lerp(borderSoft, other.borderSoft, t)!,
      specularRim: Color.lerp(specularRim, other.specularRim, t)!,
      shadowColor: Color.lerp(shadowColor, other.shadowColor, t)!,
      sage: Color.lerp(sage, other.sage, t)!,
      sageWash: Color.lerp(sageWash, other.sageWash, t)!,
      gold: Color.lerp(gold, other.gold, t)!,
      goldWash: Color.lerp(goldWash, other.goldWash, t)!,
      warningText: Color.lerp(warningText, other.warningText, t)!,
      danger: Color.lerp(danger, other.danger, t)!,
      dangerWash: Color.lerp(dangerWash, other.dangerWash, t)!,
      dockSurface: Color.lerp(dockSurface, other.dockSurface, t)!,
      dockBorder: Color.lerp(dockBorder, other.dockBorder, t)!,
      dockActivePill: Color.lerp(dockActivePill, other.dockActivePill, t)!,
      dockActiveFg: Color.lerp(dockActiveFg, other.dockActiveFg, t)!,
      dockInactiveFg: Color.lerp(dockInactiveFg, other.dockInactiveFg, t)!,
      dockFabBg: Color.lerp(dockFabBg, other.dockFabBg, t)!,
      dockFabFg: Color.lerp(dockFabFg, other.dockFabFg, t)!,
      morningWash: Color.lerp(morningWash, other.morningWash, t)!,
      eveningWash: Color.lerp(eveningWash, other.eveningWash, t)!,
    );
  }
}

extension AppPaletteContext on BuildContext {
  AppPalette get palette =>
      Theme.of(this).extension<AppPalette>() ?? AppPalette.daylight;
}

class CircadianThemeController extends Notifier<CircadianThemePreference> {
  @override
  CircadianThemePreference build() {
    try {
      final prefs = ref.read(sharedPreferencesProvider);
      final raw = prefs.getString(circadianThemePreferenceKey);
      return switch (raw) {
        'dusk' => CircadianThemePreference.dusk,
        'auto' => CircadianThemePreference.auto,
        _ => CircadianThemePreference.daylight,
      };
    } catch (_) {
      return CircadianThemePreference.daylight;
    }
  }

  Future<void> setPreference(CircadianThemePreference preference) async {
    state = preference;
    try {
      final prefs = ref.read(sharedPreferencesProvider);
      await prefs.setString(circadianThemePreferenceKey, preference.name);
    } catch (_) {
      // Isolated widget tests without SharedPreferences override keep in-memory state.
    }
  }

  Future<void> toggleDusk() {
    final next = state == CircadianThemePreference.dusk
        ? CircadianThemePreference.daylight
        : CircadianThemePreference.dusk;
    return setPreference(next);
  }
}

final circadianThemePreferenceProvider =
    NotifierProvider<CircadianThemeController, CircadianThemePreference>(
      CircadianThemeController.new,
    );

final circadianThemeModeProvider = Provider<ThemeMode>((ref) {
  final pref = ref.watch(circadianThemePreferenceProvider);
  return switch (pref) {
    CircadianThemePreference.daylight => ThemeMode.light,
    CircadianThemePreference.dusk => ThemeMode.dark,
    CircadianThemePreference.auto => _isBedtimeHour(DateTime.now())
        ? ThemeMode.dark
        : ThemeMode.light,
  };
});

bool _isBedtimeHour(DateTime now) {
  final minutes = now.hour * 60 + now.minute;
  return minutes >= 20 * 60 + 30 || minutes < 6 * 60 + 30;
}
