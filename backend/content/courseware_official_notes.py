"""Read official-resource reviews without changing the notes bound to G7."""

RESOURCE_NAMES = {
    "lesson_plandesign": "teachingDesign",
    "coursewares": "courseware",
    "learning_task": "learningTaskSheet",
    "after_class_exercise": "afterClassExercise",
}


def _text(value):
    return isinstance(value, str) and bool(value.strip())


def _require(condition, message):
    if not condition:
        raise ValueError(message)


def official_note_resources(notes, *, expected_pages=None):
    """Validate and project a legacy period review for G0 only.

    The legacy document can prove ordering and declared counts. A separately
    verified inventory is needed to detect an undeclared trailing omission.
    """
    _require(isinstance(notes, dict), "Official notes must be an object")
    canonical = notes.get("resources")
    if "resourcesByOfficialPeriod" not in notes:
        return canonical

    periods = notes["resourcesByOfficialPeriod"]
    _require(isinstance(periods, list) and periods, "Legacy notes need reviewed official periods")
    period_ids, reviewed = [], set()
    projected = {
        name: {"status": "reviewed", "pageRefs": [], "findings": []}
        for name in RESOURCE_NAMES.values()
    }
    for number, period in enumerate(periods, 1):
        hour = f"lesson_{number}"
        _require(isinstance(period, dict) and period.get("id") == hour
                 and _text(period.get("title")) and period.get("status", "reviewed") == "reviewed",
                 "Legacy notes need consecutive, reviewed official periods")
        period_ids.append(hour)
        resources = period.get("resources")
        _require(isinstance(resources, dict) and set(resources) == set(RESOURCE_NAMES),
                 f"{hour} needs all four reviewed official resource types")
        for legacy, name in RESOURCE_NAMES.items():
            item = resources[legacy]
            _require(isinstance(item, dict) and _text(item.get("resourceId"))
                     and item.get("status", "reviewed") == "reviewed",
                     f"{hour}/{legacy} needs a reviewed resource identifier")
            resource_id, pages = item["resourceId"], item.get("pages")
            _require(isinstance(pages, list) and pages, f"{hour}/{legacy} needs reviewed pages")
            count = item.get("pageCount", len(pages))
            _require(type(count) is int and count == len(pages),
                     f"{hour}/{legacy} declared page count does not match the review")
            for expected, page in enumerate(pages, 1):
                _require(isinstance(page, dict) and type(page.get("page")) is int
                         and page["page"] == expected and _text(page.get("finding"))
                         and page.get("status", "reviewed") == "reviewed",
                         f"{hour}/{legacy} page {expected} is missing or unread")
                reviewed.add((hour, legacy, resource_id, expected))
                reference = {"package": hour, "resourceId": resource_id, "pages": [expected]}
                projected[name]["pageRefs"].append(reference)
                projected[name]["findings"].append({
                    "classHour": hour, "pageRefs": [reference.copy()], "finding": page["finding"],
                })

    binding = notes.get("binding")
    if isinstance(binding, dict) and "classHours" in binding:
        _require(binding["classHours"] == period_ids, "Legacy reviews do not cover the bound official periods")
    if "classHours" in notes:
        _require(notes["classHours"] == period_ids, "Legacy reviews do not cover the declared official periods")
    if "resources" in notes:
        _require(canonical == projected, "Canonical and legacy official resource reviews conflict")
    if expected_pages is not None:
        _require(reviewed == expected_pages, "Legacy reviewed pages do not match the pinned official fetch inventory")
    return projected
