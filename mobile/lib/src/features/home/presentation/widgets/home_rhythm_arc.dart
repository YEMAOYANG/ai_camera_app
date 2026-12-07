import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:warm_sight/src/core/theme/app_palette.dart';
import 'package:warm_sight/src/core/theme/app_tokens.dart';
import 'package:warm_sight/src/features/home/domain/home_models.dart';
import 'package:warm_sight/src/shared/widgets/app_tactile_primitives.dart';

typedef _TimedNode = ({
  int minute,
  RhythmNodeState state,
  String title,
  String timeLabel,
});

/// Plate 1 signature **Interactive Scrubbable Solar/Lunar Rhythm Arc ("今日光轨")**:
/// - Renders a luminous golden solar arc in Daylight Hearth and glowing amber
///   crescent lunar arc in Bedtime Dusk inside a sculpted vessel.
/// - Supports horizontal drag / tap scrubbing to preview today's milestones with
///   tactile haptic ticks.
class HomeRhythmArc extends StatefulWidget {
  const HomeRhythmArc({
    required this.nodes,
    required this.now,
    this.padding = const EdgeInsets.fromLTRB(
      AppSpacing.pageHorizontalExpanded,
      0,
      AppSpacing.pageHorizontalExpanded,
      14,
    ),
    super.key,
  });

  final List<RhythmNode> nodes;
  final DateTime now;
  final EdgeInsetsGeometry padding;

  @override
  State<HomeRhythmArc> createState() => _HomeRhythmArcState();
}

class _HomeRhythmArcState extends State<HomeRhythmArc> {
  static final _timePattern = RegExp(r'^(\d{1,2}):(\d{2})(?::\d{2})?$');
  int? _scrubbedIndex;

  List<_TimedNode> _parseNodes() {
    final timed = <_TimedNode>[];
    for (final node in widget.nodes) {
      final match = _timePattern.firstMatch(node.timeLabel.trim());
      if (match == null) continue;
      final hour = int.parse(match[1]!);
      final minute = int.parse(match[2]!);
      if (hour < 24 && minute < 60) {
        timed.add((
          minute: hour * 60 + minute,
          state: node.state,
          title: node.title,
          timeLabel: node.timeLabel,
        ));
      }
    }
    return timed;
  }

  void _updateScrub(
    double localX,
    double width,
    List<_TimedNode> timed,
    int start,
    int end,
  ) {
    if (width <= 0 || timed.isEmpty) return;
    final ratio = (localX / width).clamp(0.0, 1.0);
    final targetMinute = start + ((end - start) * ratio).round();
    var nearest = 0;
    var bestDist = (timed.first.minute - targetMinute).abs();
    for (var i = 1; i < timed.length; i++) {
      final dist = (timed[i].minute - targetMinute).abs();
      if (dist < bestDist) {
        bestDist = dist;
        nearest = i;
      }
    }
    if (_scrubbedIndex != nearest) {
      unawaited(HapticFeedback.selectionClick());
      setState(() => _scrubbedIndex = nearest);
    }
  }

  @override
  Widget build(BuildContext context) {
    final timed = _parseNodes();
    if (timed.isEmpty) return const SizedBox.shrink();

    final p = context.palette;
    final current = widget.now.hour * 60 + widget.now.minute;
    var start = math.min(420, current);
    var end = math.max(1260, current);
    for (final node in timed) {
      start = math.min(start, node.minute);
      end = math.max(end, node.minute);
    }
    start = start ~/ 60 * 60;
    end = (end / 60).ceil() * 60;
    if (end <= start) end = start + 60;

    final activeNode = _scrubbedIndex != null && _scrubbedIndex! < timed.length
        ? timed[_scrubbedIndex!]
        : null;
    final timeStyle = TextStyle(
      color: p.muted,
      fontSize: 11.5,
      fontWeight: FontWeight.w600,
      fontFeatures: const [FontFeature.tabularFigures()],
    );

    return Padding(
      padding: widget.padding,
      child: AppSculptedCard(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
        radius: 22,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Text(
                  '今日光轨',
                  style: TextStyle(
                    color: p.ink,
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: AnimatedSwitcher(
                    duration: AppMotion.duration(context, 180),
                    child: activeNode != null
                        ? Align(
                            key: ValueKey(activeNode.minute),
                            alignment: Alignment.centerRight,
                            child: DecoratedBox(
                              decoration: BoxDecoration(
                                color: p.goldWash,
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 9,
                                  vertical: 3,
                                ),
                                child: Text(
                                  '${activeNode.timeLabel} · ${activeNode.title}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    color: p.warningText,
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ),
                          )
                        : Align(
                            key: const ValueKey('now'),
                            alignment: Alignment.centerRight,
                            child: Text(
                              '现在 ${_clock(current)}',
                              style: timeStyle.copyWith(
                                color: p.isDusk ? p.gold : p.sage,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            LayoutBuilder(
              builder: (context, constraints) => GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTapDown: (d) => _updateScrub(
                  d.localPosition.dx,
                  constraints.maxWidth,
                  timed,
                  start,
                  end,
                ),
                onHorizontalDragUpdate: (d) => _updateScrub(
                  d.localPosition.dx,
                  constraints.maxWidth,
                  timed,
                  start,
                  end,
                ),
                onDoubleTap: () => setState(() => _scrubbedIndex = null),
                child: ExcludeSemantics(
                  child: SizedBox(
                    height: 82,
                    child: CustomPaint(
                      painter: _RhythmArcPainter(
                        nodes: timed,
                        currentMinute: current,
                        startMinute: start,
                        endMinute: end,
                        scrubbedIndex: _scrubbedIndex,
                        palette: p,
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(_clock(start), style: timeStyle),
                if (activeNode != null)
                  GestureDetector(
                    onTap: () => setState(() => _scrubbedIndex = null),
                    child: Text(
                      '回到现在',
                      style: TextStyle(
                        color: p.sage,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  )
                else
                  Text(
                    '滑动光轨预览节点',
                    style: TextStyle(
                      color: p.subtle,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                Text(_clock(end), style: timeStyle),
              ],
            ),
          ],
        ),
      ),
    );
  }

  static String _clock(int minute) =>
      '${(minute ~/ 60).toString().padLeft(2, '0')}:${(minute % 60).toString().padLeft(2, '0')}';
}

class _RhythmArcPainter extends CustomPainter {
  const _RhythmArcPainter({
    required this.nodes,
    required this.currentMinute,
    required this.startMinute,
    required this.endMinute,
    required this.scrubbedIndex,
    required this.palette,
  });

  final List<_TimedNode> nodes;
  final int currentMinute;
  final int startMinute;
  final int endMinute;
  final int? scrubbedIndex;
  final AppPalette palette;

  @override
  void paint(Canvas canvas, Size size) {
    final bottom = size.height - 10;
    final span = math.max(1, endMinute - startMinute);
    double fraction(int minute) =>
        ((minute - startMinute) / span).clamp(0.0, 1.0);
    Offset point(double t) => Offset(
      10 + (size.width - 20) * t,
      bottom - (size.height - 24) * 4 * t * (1 - t),
    );

    Path curve(double from, double to) {
      final first = point(from);
      final last = point(to);
      final mid = point((from + to) / 2);
      final control = mid * 2 - (first + last) * .5;
      return Path()
        ..moveTo(first.dx, first.dy)
        ..quadraticBezierTo(control.dx, control.dy, last.dx, last.dy);
    }

    final nowFrac = fraction(currentMinute);
    final marker = point(nowFrac);
    final startPt = point(0);
    final elapsed = curve(0, nowFrac);

    // Subtle warm sunlit / moonlight wash under elapsed arc
    final tintArea = Path.from(elapsed)
      ..lineTo(marker.dx, bottom)
      ..lineTo(startPt.dx, bottom)
      ..close();
    canvas.drawPath(
      tintArea,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            palette.gold.withValues(alpha: palette.isDusk ? 0.20 : 0.24),
            palette.gold.withValues(alpha: 0.0),
          ],
        ).createShader(Rect.fromLTWH(0, 0, size.width, size.height)),
    );

    // Remaining arc track
    canvas.drawPath(
      curve(nowFrac, 1),
      Paint()
        ..color = palette.border
        ..strokeWidth = 2.0
        ..strokeCap = StrokeCap.round
        ..style = PaintingStyle.stroke,
    );

    // Luminous elapsed solar/lunar trail
    canvas.drawPath(
      elapsed,
      Paint()
        ..shader = LinearGradient(
          colors: [
            palette.gold.withValues(alpha: 0.55),
            palette.gold,
          ],
        ).createShader(Rect.fromLTWH(0, 0, size.width, size.height))
        ..strokeWidth = 3.2
        ..strokeCap = StrokeCap.round
        ..style = PaintingStyle.stroke,
    );

    // Routine nodes along arc
    for (var i = 0; i < nodes.length; i++) {
      final node = nodes[i];
      final center = point(fraction(node.minute));
      final complete = node.state == RhythmNodeState.completed;
      final selected = scrubbedIndex == i;
      final dotColor = complete ? palette.sage : palette.muted;
      if (selected) {
        canvas.drawCircle(
          center,
          9.5,
          Paint()..color = palette.gold.withValues(alpha: 0.26),
        );
      }
      canvas.drawCircle(
        center,
        selected ? 5.2 : 3.8,
        Paint()..color = selected ? palette.gold : dotColor,
      );
      if (!complete && !selected) {
        canvas.drawCircle(center, 2.1, Paint()..color = palette.surface);
      }
    }

    // Current solar orb (daylight) or glowing crescent moon (dusk)
    canvas.drawCircle(
      marker,
      12.5,
      Paint()..color = palette.gold.withValues(alpha: palette.isDusk ? 0.26 : 0.22),
    );
    if (palette.isDusk) {
      // Glowing amber crescent moon
      final moon = Path()
        ..addOval(Rect.fromCircle(center: marker, radius: 7.2));
      final cutout = Path()
        ..addOval(
          Rect.fromCircle(
            center: marker.translate(3.2, -2.0),
            radius: 6.2,
          ),
        );
      final crescent = Path.combine(PathOperation.difference, moon, cutout);
      canvas.drawPath(crescent, Paint()..color = palette.gold);
    } else {
      canvas.drawCircle(marker, 8.2, Paint()..color = palette.surface);
      canvas.drawCircle(marker, 6.2, Paint()..color = palette.gold);
    }
  }

  @override
  bool shouldRepaint(_RhythmArcPainter oldDelegate) =>
      currentMinute != oldDelegate.currentMinute ||
      startMinute != oldDelegate.startMinute ||
      endMinute != oldDelegate.endMinute ||
      scrubbedIndex != oldDelegate.scrubbedIndex ||
      palette.isDusk != oldDelegate.palette.isDusk ||
      !listEquals(nodes, oldDelegate.nodes);
}
