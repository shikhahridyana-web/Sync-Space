from datetime import datetime, time, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import models  # noqa: F401
from core.errors import SyncSpaceError
from core.security import hash_password
from database import Base, get_db
from main import create_app
from models import Notification, QueueEntry, Timetable, User
from schemas.faculty import ManualOverrideRequest
from schemas.queue import JoinQueueRequest, ReorderQueueRequest
from seed import seed_database
from services.housekeeping_service import ensure_utc, run_lazy_housekeeping
from services.queue_service import (
    accept_call,
    call_entry,
    get_professor_queue,
    get_student_queues,
    join_queue,
    leave_queue,
    mark_no_show,
    reorder_queue,
    resume_entry,
)
from services.status_service import apply_manual_override

IST = timezone(timedelta(hours=5, minutes=30))

EXPECTED_QUEUE_ENTRY_KEYS = {
    "id",
    "prof_id",
    "professor_name",
    "professor_cabin",
    "professor_status",
    "student_id",
    "student_name",
    "student_roll",
    "is_walkin",
    "purpose",
    "purpose_note",
    "group_size",
    "teammates",
    "status",
    "position",
    "total_waiting",
    "estimated_wait_mins",
    "priority_note",
    "is_student_reachable",
    "created_at",
    "called_at",
    "accept_expires_at",
    "accepted_at",
    "arrival_expires_at",
    "meeting_started_at",
    "completed_at",
}


def _ist_to_utc(year: int, month: int, day: int, hour: int, minute: int) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=IST).astimezone(timezone.utc)


@pytest.fixture()
def test_env():
    """Spin up an isolated in-memory SQLite DB seeded with fictional demo accounts."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    app = create_app()

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestingSession() as session:
        seed_database(session)
        session.commit()

    yield TestClient(app), TestingSession
    app.dependency_overrides.clear()
    engine.dispose()


def _auth_headers(client: TestClient, email: str, password: str = "demo1234") -> dict[str, str]:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _create_user(
    session,
    email: str,
    role: str,
    full_name: str,
    roll_or_faculty_id: str,
    queue_mode: str = "OPEN",
    campus_only_visibility: bool = False,
) -> User:
    user = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password("pass1234"),
        role=role,
        department="Computer Science & Engineering",
        roll_or_faculty_id=roll_or_faculty_id,
        designation="Professor" if role == "PROFESSOR" else None,
        cabin_number="AB3-101" if role == "PROFESSOR" else None,
        avatar_initials="TU",
        approval_status="APPROVED",
        queue_mode=queue_mode,
        campus_hours_start=time(8, 30),
        campus_hours_end=time(18, 0),
        campus_only_visibility=campus_only_visibility,
    )
    session.add(user)
    session.flush()
    return user


def _make_prof_open_for_http(session, email: str) -> int:
    prof = session.execute(select(User).where(User.email == email)).scalar_one()
    prof.queue_mode = "OPEN"
    prof.campus_only_visibility = False
    session.commit()
    return prof.id


def test_idempotent_double_join_and_exact_schema_keys(test_env) -> None:
    """Double-tapping Join returns 201 then 200 with was_duplicate_ignored=True."""
    client, TestingSession = test_env
    with TestingSession() as session:
        prof = _create_user(session, "q.prof1@campus.edu", "PROFESSOR", "Dr. Asha Verma", "FAC-Q1")
        student = _create_user(session, "q.stud1@campus.edu", "STUDENT", "Neha Joshi", "25CS2001")
        session.commit()
        prof_id, student_id = prof.id, student.id

    headers = _auth_headers(client, "q.stud1@campus.edu", "pass1234")
    payload = {
        "prof_id": prof_id,
        "purpose": "PROJECT_REVIEW",
        "purpose_note": "Sprint 3 schema check",
        "group_size": 3,
        "teammates": ["Rohan Kulkarni (25CS2002)", "Tara Rao (25CS2003)"],
    }

    first = client.post("/api/queues/join", json=payload, headers=headers)
    assert first.status_code == 201
    body1 = first.json()
    assert body1["was_duplicate_ignored"] is False
    assert body1["server_time_utc"].endswith("Z")
    assert set(body1["entry"].keys()) == EXPECTED_QUEUE_ENTRY_KEYS
    assert body1["entry"]["group_size"] == 3
    assert body1["entry"]["teammates"] == payload["teammates"]

    second = client.post("/api/queues/join", json=payload, headers=headers)
    assert second.status_code == 200
    body2 = second.json()
    assert body2["was_duplicate_ignored"] is True
    assert body2["entry"]["id"] == body1["entry"]["id"]

    with TestingSession() as session:
        rows = session.execute(
            select(QueueEntry).where(QueueEntry.prof_id == prof_id, QueueEntry.student_id == student_id)
        ).scalars().all()
        assert len(rows) == 1


def test_join_integrity_error_recovers_idempotently(test_env, monkeypatch) -> None:
    """If a concurrent request wins the unique index insert, join_queue returns the winner."""
    _, TestingSession = test_env
    now_utc = _ist_to_utc(2026, 12, 29, 11, 0)
    with TestingSession() as session:
        prof = _create_user(session, "race.prof@campus.edu", "PROFESSOR", "Dr. Race Test", "FAC-R1")
        student = _create_user(session, "race.stud@campus.edu", "STUDENT", "Ishaan Roy", "25CS2050")
        winner = QueueEntry(
            prof_id=prof.id,
            student_id=student.id,
            purpose="DOUBT",
            status="WAITING",
            position=1,
            created_at=now_utc,
        )
        session.add(winner)
        session.commit()
        winner_id = winner.id

        # Simulate the pre-check missing a concurrent insert that hits uq_active_student_prof_queue.
        monkeypatch.setattr("services.queue_service._find_existing_active_entry", lambda db, p, s: None)
        original_commit = session.commit
        call_count = {"n": 0}

        def fail_once_then_real():
            call_count["n"] += 1
            if call_count["n"] == 1:
                raise IntegrityError("INSERT", {}, Exception("UNIQUE constraint failed"))
            return original_commit()

        monkeypatch.setattr(session, "commit", fail_once_then_real)
        # Restore lookup after rollback so recovery finds the committed winner row.
        real_lookup = lambda db, p, s: db.execute(
            select(QueueEntry).where(
                QueueEntry.prof_id == p,
                QueueEntry.student_id == s,
                QueueEntry.status == "WAITING",
            )
        ).scalar_one_or_none()
        original_rollback = session.rollback

        def rollback_and_restore():
            original_rollback()
            monkeypatch.setattr("services.queue_service._find_existing_active_entry", real_lookup)

        monkeypatch.setattr(session, "rollback", rollback_and_restore)
        res = join_queue(
            session,
            student,
            JoinQueueRequest(prof_id=prof.id, purpose="DOUBT"),
            now_utc=now_utc,
        )
        assert res.was_duplicate_ignored is True
        assert res.entry.id == winner_id


def test_third_active_queue_cap_and_join_blockers(test_env) -> None:
    """Enforce Max-2 active cap (409), banned student (403), and CLOSING_SOON/ON_LEAVE/OFFLINE."""
    client, TestingSession = test_env
    now_utc = _ist_to_utc(2026, 12, 29, 11, 0)
    with TestingSession() as session:
        p1 = _create_user(session, "cap1@campus.edu", "PROFESSOR", "Dr. One", "FAC-C1")
        p2 = _create_user(session, "cap2@campus.edu", "PROFESSOR", "Dr. Two", "FAC-C2")
        p3 = _create_user(session, "cap3@campus.edu", "PROFESSOR", "Dr. Three", "FAC-C3")
        p_closing = _create_user(session, "cls@campus.edu", "PROFESSOR", "Dr. Close", "FAC-C4", queue_mode="CLOSING_SOON")
        p_leave = _create_user(session, "lv@campus.edu", "PROFESSOR", "Dr. Leave", "FAC-C5")
        p_offline = _create_user(session, "off@campus.edu", "PROFESSOR", "Dr. Off", "FAC-C6", campus_only_visibility=True)
        _create_user(session, "cap.s@campus.edu", "STUDENT", "Mira Patel", "25CS2010")
        blocker_student = _create_user(session, "blk.s@campus.edu", "STUDENT", "Rhea Bose", "25CS2011")
        session.commit()

        p1_id, p2_id, p3_id, p_cls_id, p_lv_id, p_off_id = (
            p1.id, p2.id, p3.id, p_closing.id, p_leave.id, p_offline.id
        )
        blocker_stud_id = blocker_student.id

    stud_h = _auth_headers(client, "cap.s@campus.edu", "pass1234")
    assert client.post("/api/queues/join", json={"prof_id": p1_id, "purpose": "DOUBT"}, headers=stud_h).status_code == 201
    assert client.post("/api/queues/join", json={"prof_id": p2_id, "purpose": "SIGNATURE"}, headers=stud_h).status_code == 201

    third = client.post("/api/queues/join", json={"prof_id": p3_id, "purpose": "DOUBT"}, headers=stud_h)
    assert third.status_code == 409
    assert third.json()["code"] == "QUEUE_CAP_EXCEEDED"

    # Banned demo student is rejected with 403 ACCOUNT_RESTRICTED.
    banned_h = _auth_headers(client, "restricted@syncspace.demo")
    banned = client.post("/api/queues/join", json={"prof_id": p3_id, "purpose": "DOUBT"}, headers=banned_h)
    assert banned.status_code == 403
    assert banned.json()["code"] == "ACCOUNT_RESTRICTED"

    with TestingSession() as session:
        blocker_stud = session.get(User, blocker_stud_id)
        p_leave_row = session.get(User, p_lv_id)
        apply_manual_override(
            session,
            p_leave_row,
            ManualOverrideRequest(status="ON_LEAVE", expiry_rule="1_HOUR", reason="Conference"),
            now_utc=now_utc,
        )
        for blocked_id, expected_code in ((p_cls_id, "QUEUE_CLOSED"), (p_lv_id, "FACULTY_UNAVAILABLE")):
            with pytest.raises(SyncSpaceError) as exc:
                join_queue(session, blocker_stud, JoinQueueRequest(prof_id=blocked_id, purpose="DOUBT"), now_utc=now_utc)
            assert exc.value.status_code == 409
            assert exc.value.code == expected_code

        # After-hours offline professor blocks join with 409 FACULTY_UNAVAILABLE.
        after_hours = _ist_to_utc(2026, 12, 29, 21, 0)
        with pytest.raises(SyncSpaceError) as exc_off:
            join_queue(session, blocker_stud, JoinQueueRequest(prof_id=p_off_id, purpose="DOUBT"), now_utc=after_hours)
        assert exc_off.value.status_code == 409
        assert exc_off.value.code == "FACULTY_UNAVAILABLE"


def test_expired_accept_returns_410_and_professor_busy_returns_410(test_env) -> None:
    """Late accept returns 410 TURN_EXPIRED; BUSY override mid-countdown returns 410 PROFESSOR_WENT_BUSY."""
    _, TestingSession = test_env
    t0 = _ist_to_utc(2026, 12, 29, 11, 0)
    with TestingSession() as session:
        p1 = _create_user(session, "exp1@campus.edu", "PROFESSOR", "Dr. Timer", "FAC-E1")
        p2 = _create_user(session, "exp2@campus.edu", "PROFESSOR", "Dr. Busy", "FAC-E2")
        student = _create_user(session, "exp.s@campus.edu", "STUDENT", "Karan Gill", "25CS2020")
        session.commit()

        j1 = join_queue(session, student, JoinQueueRequest(prof_id=p1.id, purpose="DOUBT"), now_utc=t0)
        call_entry(session, p1, j1.entry.id, now_utc=t0)

        # 2 minutes + 5 seconds later, accept MUST fail with 410 TURN_EXPIRED.
        with pytest.raises(SyncSpaceError) as exc_exp:
            accept_call(session, student, j1.entry.id, now_utc=t0 + timedelta(seconds=125))
        assert exc_exp.value.status_code == 410
        assert exc_exp.value.code == "TURN_EXPIRED"

        refreshed = session.get(QueueEntry, j1.entry.id)
        assert refreshed.status == "NO_SHOW"
        assert session.get(User, student.id).consecutive_misses == 1

        # Second scenario: professor goes BUSY mid-countdown.
        j2 = join_queue(session, student, JoinQueueRequest(prof_id=p2.id, purpose="SIGNATURE"), now_utc=t0 + timedelta(minutes=3))
        call_entry(session, p2, j2.entry.id, now_utc=t0 + timedelta(minutes=3))
        apply_manual_override(
            session,
            p2,
            ManualOverrideRequest(status="BUSY", expiry_rule="30_MINS", reason="Urgent dean call"),
            now_utc=t0 + timedelta(minutes=3, seconds=20),
        )
        with pytest.raises(SyncSpaceError) as exc_busy:
            accept_call(session, student, j2.entry.id, now_utc=t0 + timedelta(minutes=3, seconds=30))
        assert exc_busy.value.status_code == 410
        assert exc_busy.value.code == "PROFESSOR_WENT_BUSY"
        assert "dean call" in exc_busy.value.message.lower()


def test_spam_join_leave_rate_limit_returns_429(test_env) -> None:
    """Rapidly joining and leaving the same professor triggers 429 RATE_LIMITED at action #7."""
    client, TestingSession = test_env
    with TestingSession() as session:
        prof = _create_user(session, "spam.p@campus.edu", "PROFESSOR", "Dr. Spam", "FAC-S1")
        _create_user(session, "spam.s@campus.edu", "STUDENT", "Dev Shah", "25CS2030")
        session.commit()
        prof_id = prof.id

    stud_h = _auth_headers(client, "spam.s@campus.edu", "pass1234")
    # 3 full JOIN+LEAVE cycles = 6 logged actions in <5 mins.
    for _ in range(3):
        joined = client.post("/api/queues/join", json={"prof_id": prof_id, "purpose": "DOUBT"}, headers=stud_h)
        assert joined.status_code == 201
        entry_id = joined.json()["entry"]["id"]
        left = client.post(f"/api/queues/{entry_id}/leave", headers=stud_h)
        assert left.status_code == 200

    blocked = client.post("/api/queues/join", json={"prof_id": prof_id, "purpose": "DOUBT"}, headers=stud_h)
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "RATE_LIMITED"


def test_two_consecutive_misses_apply_15_min_cooldown(test_env) -> None:
    """Two consecutive NO_SHOW turns apply a 15-minute cooldown blocking re-join (429)."""
    _, TestingSession = test_env
    t0 = _ist_to_utc(2026, 12, 29, 10, 0)
    with TestingSession() as session:
        prof = _create_user(session, "cd.p@campus.edu", "PROFESSOR", "Dr. Cool", "FAC-CD1")
        student = _create_user(session, "cd.s@campus.edu", "STUDENT", "Anvi Nair", "25CS2040")
        session.commit()

        for step in (0, 5):
            j = join_queue(session, student, JoinQueueRequest(prof_id=prof.id, purpose="DOUBT"), now_utc=t0 + timedelta(minutes=step))
            call_entry(session, prof, j.entry.id, now_utc=t0 + timedelta(minutes=step))
            mark_no_show(session, prof, j.entry.id, now_utc=t0 + timedelta(minutes=step, seconds=30))

        fresh_student = session.get(User, student.id)
        assert fresh_student.consecutive_misses == 2
        expected_cd = t0 + timedelta(minutes=20, seconds=30)
        assert ensure_utc(fresh_student.cooldown_until) == expected_cd

        with pytest.raises(SyncSpaceError) as exc:
            join_queue(session, fresh_student, JoinQueueRequest(prof_id=prof.id, purpose="DOUBT"), now_utc=t0 + timedelta(minutes=10))
        assert exc.value.status_code == 429
        assert exc.value.code == "COOLDOWN_ACTIVE"

        # After cooldown ends, student can rejoin cleanly.
        rejoined = join_queue(
            session,
            fresh_student,
            JoinQueueRequest(prof_id=prof.id, purpose="DOUBT"),
            now_utc=expected_cd + timedelta(seconds=1),
        )
        assert rejoined.was_duplicate_ignored is False


def test_accept_auto_pauses_other_waiting_and_called_queues(test_env) -> None:
    """Accepting Queue A transitions to ON_THE_WAY and auto-pauses Queue B (clearing its call timer)."""
    _, TestingSession = test_env
    t0 = _ist_to_utc(2026, 12, 29, 12, 0)
    with TestingSession() as session:
        prof_a = _create_user(session, "pa@campus.edu", "PROFESSOR", "Dr. Alpha", "FAC-A1")
        prof_b = _create_user(session, "pb@campus.edu", "PROFESSOR", "Dr. Beta", "FAC-B1")
        student = _create_user(session, "ab.s@campus.edu", "STUDENT", "Zoya Khan", "25CS2060")
        session.commit()

        ja = join_queue(session, student, JoinQueueRequest(prof_id=prof_a.id, purpose="DOUBT"), now_utc=t0)
        jb = join_queue(session, student, JoinQueueRequest(prof_id=prof_b.id, purpose="SIGNATURE"), now_utc=t0)
        call_entry(session, prof_a, ja.entry.id, now_utc=t0)
        call_entry(session, prof_b, jb.entry.id, now_utc=t0)

        accepted = accept_call(session, student, ja.entry.id, now_utc=t0 + timedelta(seconds=30))
        assert accepted.entry.status == "ON_THE_WAY"
        assert accepted.auto_paused_count == 1
        expected_arrival = t0 + timedelta(seconds=30 + prof_a.arrival_window_sec)
        assert accepted.entry.arrival_expires_at == expected_arrival.strftime("%Y-%m-%dT%H:%M:%SZ")

        paused_b = session.get(QueueEntry, jb.entry.id)
        assert paused_b.status == "PAUSED"
        assert paused_b.accept_expires_at is None

        # Running lazy sweep later must NOT mark auto-paused Queue B as NO_SHOW.
        run_lazy_housekeeping(session, now_utc=t0 + timedelta(minutes=3), prof_id=prof_b.id)
        assert session.get(QueueEntry, jb.entry.id).status == "PAUSED"

        mine = get_student_queues(session, student, now_utc=t0 + timedelta(seconds=35))
        assert mine.active_count == 1
        assert mine.active_session.id == ja.entry.id
        assert [p.id for p in mine.paused_entries] == [jb.entry.id]

        resumed = resume_entry(session, student, jb.entry.id, now_utc=t0 + timedelta(seconds=40))
        assert resumed.entry.status == "WAITING"


def test_reorder_skips_cancelled_and_walkin_meeting_lifecycle(test_env) -> None:
    """Reorder skips cancelled IDs with priority_note; walk-in NEXT/START_NOW & end-meeting work."""
    client, TestingSession = test_env
    t0 = _ist_to_utc(2026, 12, 29, 13, 0)
    with TestingSession() as session:
        prof = _create_user(session, "wk.p@campus.edu", "PROFESSOR", "Dr. Walkin", "FAC-W1")
        s1 = _create_user(session, "wk.s1@campus.edu", "STUDENT", "Student One", "25CS2071")
        s2 = _create_user(session, "wk.s2@campus.edu", "STUDENT", "Student Two", "25CS2072")
        s3 = _create_user(session, "wk.s3@campus.edu", "STUDENT", "Student Three", "25CS2073")
        session.commit()

        j1 = join_queue(session, s1, JoinQueueRequest(prof_id=prof.id, purpose="DOUBT"), now_utc=t0)
        j2 = join_queue(session, s2, JoinQueueRequest(prof_id=prof.id, purpose="DOUBT"), now_utc=t0)
        j3 = join_queue(session, s3, JoinQueueRequest(prof_id=prof.id, purpose="SIGNATURE"), now_utc=t0)

        # Student 2 cancels just before professor submits reorder containing j2.
        leave_queue(session, s2, j2.entry.id, now_utc=t0 + timedelta(seconds=5))
        reordered = reorder_queue(
            session,
            prof,
            ReorderQueueRequest(
                ordered_entry_ids=[j3.entry.id, j2.entry.id, j1.entry.id],
                priority_note="Quick signature prioritized",
            ),
            now_utc=t0 + timedelta(seconds=10),
        )
        assert [(e.id, e.position) for e in reordered.waiting_entries] == [
            (j3.entry.id, 1),
            (j1.entry.id, 2),
        ]
        assert reordered.waiting_entries[1].priority_note == "Quick signature prioritized"
        notif = session.execute(
            select(Notification).where(
                Notification.user_id == s1.id,
                Notification.notif_type == "QUEUE_REORDERED",
            )
        ).scalar_one()
        assert "Quick signature prioritized" in notif.body
        prof_id, j3_id = prof.id, j3.entry.id

    # Walk-in START_NOW via HTTP + end-meeting with call_next=True.
    prof_h = _auth_headers(client, "wk.p@campus.edu", "pass1234")
    walkin_resp = client.post(
        "/api/queues/professor/me/walk-in",
        json={
            "walkin_name": "Guest Rohan",
            "walkin_roll": "25CS9999",
            "purpose": "SIGNATURE",
            "group_size": 1,
            "placement": "START_NOW",
        },
        headers=prof_h,
    )
    assert walkin_resp.status_code == 201
    walkin_id = walkin_resp.json()["entry"]["id"]
    assert walkin_resp.json()["entry"]["status"] == "IN_MEETING"
    assert walkin_resp.json()["entry"]["is_walkin"] is True

    ended = client.post(
        f"/api/queues/{walkin_id}/end-meeting",
        json={"call_next": True},
        headers=prof_h,
    )
    assert ended.status_code == 200
    assert ended.json()["completed_entry"]["status"] == "COMPLETED"
    assert ended.json()["next_called_entry"]["id"] == j3_id
    assert ended.json()["next_called_entry"]["status"] == "CALLED"
    # No recent heartbeat -> professor sees unreachable student warning flag.
    assert ended.json()["next_called_entry"]["is_student_reachable"] is False

    # Professor skips unreachable student and verifies queue-mode toggle works.
    skip = client.post(f"/api/queues/{j3_id}/mark-unreachable", headers=prof_h)
    assert skip.status_code == 200
    assert skip.json()["entry"]["status"] == "UNREACHABLE"

    toggle = client.patch("/api/faculty/me/queue-mode", json={"queue_mode": "CLOSING_SOON"}, headers=prof_h)
    assert toggle.status_code == 200
    assert toggle.json()["professor"]["queue_mode"] == "CLOSING_SOON"
    assert prof_id > 0


def test_lazy_sweep_expires_on_the_way_and_zombie_meetings_past_class_start(test_env) -> None:
    """Lazy housekeeping expires stale ON_THE_WAY arrivals and auto-closes meetings past class start."""
    _, TestingSession = test_env
    t_before_class = _ist_to_utc(2026, 12, 29, 9, 45)  # Tuesday (weekday == 1)
    t_during_class = _ist_to_utc(2026, 12, 29, 10, 5)
    with TestingSession() as session:
        prof = _create_user(session, "zm.p@campus.edu", "PROFESSOR", "Dr. Zombie", "FAC-Z1")
        s_walk = _create_user(session, "zm.s1@campus.edu", "STUDENT", "Walker One", "25CS2081")
        s_meet = _create_user(session, "zm.s2@campus.edu", "STUDENT", "Meeting Two", "25CS2082")
        session.add(
            Timetable(
                prof_id=prof.id,
                day_of_week=1,
                start_time=time(10, 0),
                end_time=time(11, 0),
                block_type="LECTURE",
                title="Operating Systems",
                room="Room 301",
            )
        )
        session.commit()

        # Stale ON_THE_WAY arrival expires after arrival_window_sec.
        jw = join_queue(session, s_walk, JoinQueueRequest(prof_id=prof.id, purpose="DOUBT"), now_utc=t_before_class)
        call_entry(session, prof, jw.entry.id, now_utc=t_before_class)
        accept_call(session, s_walk, jw.entry.id, now_utc=t_before_class + timedelta(seconds=10))
        run_lazy_housekeeping(session, now_utc=t_before_class + timedelta(minutes=6), prof_id=prof.id)
        assert session.get(QueueEntry, jw.entry.id).status == "NO_SHOW"
        assert session.get(User, s_walk.id).consecutive_misses == 1

        # Active IN_MEETING started at 09:45 auto-closes when 10:00 LECTURE starts.
        jm = QueueEntry(
            prof_id=prof.id,
            student_id=s_meet.id,
            purpose="PROJECT_REVIEW",
            status="IN_MEETING",
            position=0,
            meeting_started_at=t_before_class,
        )
        session.add(jm)
        session.commit()

        monitor = get_professor_queue(session, prof, now_utc=t_during_class)
        assert monitor.active_meeting is None
        assert session.get(QueueEntry, jm.id).status == "COMPLETED"
        nudge = session.execute(
            select(Notification).where(
                Notification.user_id == prof.id,
                Notification.notif_type == "ZOMBIE_NUDGE",
            )
        ).scalar_one()
        assert "Operating Systems" in nudge.body


def test_role_guards_and_collision_warning(test_env) -> None:
    """Verify 401/403 role isolation on queue endpoints and 5-min class collision auto-CLOSING_SOON."""
    client, TestingSession = test_env
    assert client.get("/api/queues/mine").status_code == 401
    stud_h = _auth_headers(client, "student@syncspace.demo")
    pending_h = _auth_headers(client, "pending.prof@syncspace.demo")
    assert client.get("/api/queues/professor/me", headers=stud_h).status_code == 403
    assert client.get("/api/queues/professor/me", headers=pending_h).json()["code"] == "FACULTY_PENDING_APPROVAL"
    assert client.patch("/api/faculty/me/queue-mode", json={"queue_mode": "CLOSED"}, headers=stud_h).status_code == 403

    with TestingSession() as session:
        prof_id = _make_prof_open_for_http(session, "prof@syncspace.demo")
        prof = session.get(User, prof_id)
        session.add(
            Timetable(
                prof_id=prof.id,
                day_of_week=1,
                start_time=time(14, 0),
                end_time=time(15, 0),
                block_type="LECTURE",
                title="Algorithms Live",
                room="Room 402",
            )
        )
        session.commit()
        four_mins_before = _ist_to_utc(2026, 12, 29, 13, 56)
        monitor = get_professor_queue(session, prof, now_utc=four_mins_before)
        assert monitor.class_collision_warning is not None
        assert monitor.class_collision_warning.title == "Algorithms Live"
        assert session.get(User, prof.id).queue_mode == "CLOSING_SOON"


def test_walkin_next_decline_pause_and_start_meeting_guards(test_env) -> None:
    """Verify walk-in NEXT shifts waiting students, decline/pause work, and WAITING student cannot start-meeting."""
    client, TestingSession = test_env
    with TestingSession() as session:
        prof = _create_user(session, "mix.p@campus.edu", "PROFESSOR", "Dr. Mix", "FAC-M1")
        _create_user(session, "mix.s@campus.edu", "STUDENT", "Diya Sen", "25CS2090")
        session.commit()
        prof_id = prof.id

    prof_h = _auth_headers(client, "mix.p@campus.edu", "pass1234")
    stud_h = _auth_headers(client, "mix.s@campus.edu", "pass1234")

    joined = client.post("/api/queues/join", json={"prof_id": prof_id, "purpose": "DOUBT"}, headers=stud_h)
    assert joined.status_code == 201
    entry_id = joined.json()["entry"]["id"]

    # Non-walk-in WAITING entry cannot jump straight to start-meeting.
    premature = client.post(f"/api/queues/{entry_id}/start-meeting", headers=prof_h)
    assert premature.status_code == 409

    # Walk-in NEXT places guest at #1 and pushes student to #2 with priority_note.
    next_walkin = client.post(
        "/api/queues/professor/me/walk-in",
        json={"walkin_name": "Walkin Guest", "purpose": "SIGNATURE", "placement": "NEXT"},
        headers=prof_h,
    )
    assert next_walkin.status_code == 201
    assert next_walkin.json()["entry"]["position"] == 1
    monitor = client.get("/api/queues/professor/me", headers=prof_h).json()
    assert [(e["is_walkin"], e["position"]) for e in monitor["waiting_entries"]] == [(True, 1), (False, 2)]
    assert monitor["waiting_entries"][1]["priority_note"] == "Walk-in added ahead by faculty"

    # Student pauses and resumes; professor calls student; student declines.
    assert client.post(f"/api/queues/{entry_id}/pause", headers=stud_h).json()["entry"]["status"] == "PAUSED"
    assert client.post(f"/api/queues/{entry_id}/resume", headers=stud_h).json()["entry"]["status"] == "WAITING"
    assert client.post(f"/api/queues/{entry_id}/call", headers=prof_h).json()["entry"]["status"] == "CALLED"
    # Manual pause is restricted to WAITING entries; CALLED entries must use accept/decline.
    assert client.post(f"/api/queues/{entry_id}/pause", headers=stud_h).status_code == 409
    declined = client.post(f"/api/queues/{entry_id}/decline", headers=stud_h)
    assert declined.status_code == 200
    assert declined.json()["entry"]["status"] == "CANCELLED"


def test_mark_no_show_after_expiry_succeeds_without_double_penalty(test_env) -> None:
    """Tapping Mark No-Show right after accept_expires_at passes returns 200 with 1 miss."""
    _, TestingSession = test_env
    t0 = _ist_to_utc(2026, 12, 29, 11, 0)
    with TestingSession() as session:
        prof = _create_user(session, "ns.p@campus.edu", "PROFESSOR", "Dr. NoShow", "FAC-NS1")
        student = _create_user(session, "ns.s@campus.edu", "STUDENT", "Tarun Bose", "25CS2095")
        session.commit()

        joined = join_queue(session, student, JoinQueueRequest(prof_id=prof.id, purpose="DOUBT"), now_utc=t0)
        call_entry(session, prof, joined.entry.id, now_utc=t0)

        res = mark_no_show(session, prof, joined.entry.id, now_utc=t0 + timedelta(seconds=130))
        assert res.entry.status == "NO_SHOW"
        assert session.get(User, student.id).consecutive_misses == 1

        with pytest.raises(SyncSpaceError) as dup_exc:
            mark_no_show(session, prof, joined.entry.id, now_utc=t0 + timedelta(seconds=135))
        assert dup_exc.value.status_code == 409


def test_http_accept_auto_pause_expired_410_and_reorder(test_env) -> None:
    """Verify HTTP /accept (200 auto-pause + 410 TURN_EXPIRED) and HTTP /reorder contract."""
    client, TestingSession = test_env
    with TestingSession() as session:
        p1 = _create_user(session, "http1.p@campus.edu", "PROFESSOR", "Dr. H1", "FAC-H1")
        p2 = _create_user(session, "http2.p@campus.edu", "PROFESSOR", "Dr. H2", "FAC-H2")
        _create_user(session, "http1.s@campus.edu", "STUDENT", "Sana Ali", "25CS2101")
        _create_user(session, "http2.s@campus.edu", "STUDENT", "Vikash Roy", "25CS2102")
        session.commit()
        p1_id, p2_id = p1.id, p2.id

    p1_h = _auth_headers(client, "http1.p@campus.edu", "pass1234")
    p2_h = _auth_headers(client, "http2.p@campus.edu", "pass1234")
    s1_h = _auth_headers(client, "http1.s@campus.edu", "pass1234")
    s2_h = _auth_headers(client, "http2.s@campus.edu", "pass1234")

    e1 = client.post("/api/queues/join", json={"prof_id": p1_id, "purpose": "DOUBT"}, headers=s1_h).json()["entry"]["id"]
    e2 = client.post("/api/queues/join", json={"prof_id": p2_id, "purpose": "DOUBT"}, headers=s1_h).json()["entry"]["id"]
    e_other = client.post("/api/queues/join", json={"prof_id": p2_id, "purpose": "SIGNATURE"}, headers=s2_h).json()["entry"]["id"]

    reordered = client.patch(
        "/api/queues/professor/me/reorder",
        json={"ordered_entry_ids": [e_other, e2], "priority_note": "Quick sig first"},
        headers=p2_h,
    )
    assert reordered.status_code == 200
    assert [row["id"] for row in reordered.json()["waiting_entries"]] == [e_other, e2]
    assert reordered.json()["professor"]["id"] == p2_id

    assert client.post(f"/api/queues/{e1}/call", headers=p1_h).status_code == 200
    accepted = client.post(f"/api/queues/{e1}/accept", headers=s1_h)
    assert accepted.status_code == 200
    assert accepted.json()["auto_paused_count"] == 1

    assert client.post(f"/api/queues/{e_other}/call", headers=p2_h).status_code == 200
    with TestingSession() as session:
        row = session.get(QueueEntry, e_other)
        row.accept_expires_at = datetime.now(timezone.utc) - timedelta(seconds=5)
        session.commit()
    expired = client.post(f"/api/queues/{e_other}/accept", headers=s2_h)
    assert expired.status_code == 410
    assert expired.json()["code"] == "TURN_EXPIRED"

