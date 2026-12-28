"""The lessons are static files in the web app; these keep them in step with the skill map."""
import json
from pathlib import Path

from pm_tutor.skills import SKILLS, TYPE_BY_PREFIX

DATA = json.loads((Path(__file__).parents[2] / "web/src/lessons/lessons.json").read_text(encoding="utf-8"))
LESSONS = DATA["lessons"]


def test_every_skill_has_exactly_one_lesson():
    taught = [s["id"] for lesson in LESSONS for s in lesson["skills"]]
    assert sorted(taught) == sorted(SKILLS)


def test_skill_names_match_the_skill_map():
    for lesson in LESSONS:
        for s in lesson["skills"]:
            assert s["name"].lower() == SKILLS[s["id"]].split(": ", 1)[1].lower()


def test_practise_opens_an_exercise_that_grades_one_of_the_lesson_skills():
    for lesson in LESSONS:
        kinds = {TYPE_BY_PREFIX[s["id"].split(".")[0]] for s in lesson["skills"]}
        assert ("mock_interview" if lesson["practise"] == "mock" else lesson["practise"]) in kinds, lesson["id"]


def test_lesson_ids_are_unique_and_the_glossary_points_at_real_lessons():
    ids = [lesson["id"] for lesson in LESSONS]
    assert len(ids) == len(set(ids))
    assert {g["lesson"] for g in DATA["glossary"] if "lesson" in g} <= set(ids)
    names = [g["name"] for g in DATA["glossary"]]
    assert names == sorted(names, key=str.lower)
