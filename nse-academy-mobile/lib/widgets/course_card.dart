import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/theme.dart';
import '../data/models/course.dart';
import '../state/providers.dart';
import 'common.dart';

/// A course with the member's progress and what stands between them and it.
class CourseCard extends ConsumerWidget {
  const CourseCard({super.key, required this.course});
  final Course course;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final tier = ref.watch(tierProvider);
    final owned = course.isAddon && (ref.watch(shelfProvider).value?.ownsCourse(course.documentId) ?? false);
    final done = ref.watch(progressProvider.select((p) => p.lessonsDone));
    final lessons = course.lessonsInOrder;
    final doneHere = lessons.where((l) => done.contains(l.id)).length;
    final progress = lessons.isEmpty ? 0.0 : doneHere / lessons.length;
    final required = CourseAccess.requiredTier(course);
    final open = course.isAddon ? owned : tier.atLeast(required);
    final preview = !open && (course.isAddon || CourseAccess.isFreePreviewCourse(course));
    final hours = (course.totalMinutes / 60);
    final icon = course.isAddon ? Icons.workspace_premium_rounded : (required == Tier.intermediary ? Icons.candlestick_chart_rounded : Icons.menu_book_rounded);
    final action = open ? (doneHere == 0 ? 'Start learning' : 'Continue') : (course.isAddon ? 'Preview the lessons' : (preview ? 'First ${CourseAccess.freePreviewModules} chapters free' : null));
    return Tappable(
      onTap: () => context.push('/course/${course.id}'),
      child: SurfaceCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(width: 40, height: 40, decoration: BoxDecoration(color: c.primarySurface, borderRadius: BorderRadius.circular(10)), child: Icon(icon, color: c.primary)),
            const SizedBox(width: 12),
            Expanded(child: Text(course.title, style: AppText.h3(c.textPrimary).copyWith(fontSize: 16), maxLines: 2, overflow: TextOverflow.ellipsis)),
          ]),
          const SizedBox(height: 10),
          Text('${course.modules.length} chapters · ${course.lessonCount} lessons · ${hours < 1 ? '${course.totalMinutes} min' : '${hours.toStringAsFixed(hours >= 10 ? 0 : 1)} h'}', style: AppText.caption(c.textSecondary)),
          const SizedBox(height: 10),
          if (!course.isAddon || owned) ...[AppProgressBar(progress, showLabel: true), const SizedBox(height: 10)],
          Row(children: [
            Expanded(child: Align(alignment: Alignment.centerLeft, child: action != null ? ArrowLink(action) : Text('Needs the ${required.label} plan', style: AppText.bodySmall(c.primary).copyWith(fontWeight: FontWeight.w600)))),
            if (!open && !preview) Icon(Icons.lock_rounded, size: 16, color: c.textMuted),
          ]),
        ]),
      ),
    );
  }
}
