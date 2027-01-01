from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from core.security import require_admin
from database import get_db
from models.user import User
from schemas.common import error_responses
from schemas.admin import (
    AdminBanStudentRequest,
    AdminFacultyDecisionResponse,
    AdminLeaveRequest,
    AdminLeaveResponse,
    AdminOverviewResponse,
    AdminResetQueueRequest,
    AdminResetQueueResponse,
    AdminStudentModerationResponse,
    BulkTimetableRequest,
    BulkTimetableResponse,
    DemoResetResponse,
    DepartmentSettingsResponse,
    FlaggedStudentsResponse,
    UpdateDepartmentSettingsRequest,
)
from services.admin_service import (
    ban_student,
    decide_faculty_approval,
    get_admin_overview,
    get_admin_settings,
    list_flagged_students,
    mark_faculty_on_leave,
    reset_demo_environment,
    reset_faculty_queue,
    unban_student,
    update_admin_settings,
    upload_bulk_timetables,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/overview", response_model=AdminOverviewResponse, responses=error_responses(401, 403))
def get_overview(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOverviewResponse:
    """Return pending faculty approvals, live department faculty status, and audit logs."""
    return get_admin_overview(db, current_admin)


@router.post(
    "/faculty/{prof_id}/approve",
    response_model=AdminFacultyDecisionResponse,
    responses=error_responses(401, 403, 404),
)
def post_approve_faculty(
    prof_id: int,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminFacultyDecisionResponse:
    """Approve a pending professor account and write an audit log entry."""
    return decide_faculty_approval(db, current_admin, prof_id, approved=True)


@router.post(
    "/faculty/{prof_id}/reject",
    response_model=AdminFacultyDecisionResponse,
    responses=error_responses(401, 403, 404),
)
def post_reject_faculty(
    prof_id: int,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminFacultyDecisionResponse:
    """Reject a pending professor account and write an audit log entry."""
    return decide_faculty_approval(db, current_admin, prof_id, approved=False)


@router.post(
    "/faculty/{prof_id}/leave",
    response_model=AdminLeaveResponse,
    responses=error_responses(401, 403, 404, 422),
)
def post_faculty_leave(
    prof_id: int,
    payload: AdminLeaveRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminLeaveResponse:
    """Mark faculty ON_LEAVE, cancel today's slots, drain active queue, and log."""
    return mark_faculty_on_leave(db, current_admin, prof_id, payload)


@router.post(
    "/faculty/{prof_id}/reset-queue",
    response_model=AdminResetQueueResponse,
    responses=error_responses(401, 403, 404, 422),
)
def post_reset_faculty_queue(
    prof_id: int,
    payload: AdminResetQueueRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminResetQueueResponse:
    """Close stuck or zombie queue sessions for a professor and log the reset."""
    return reset_faculty_queue(db, current_admin, prof_id, payload)


@router.post(
    "/timetables/bulk",
    response_model=BulkTimetableResponse,
    responses=error_responses(401, 403, 422),
)
def post_bulk_timetables(
    payload: BulkTimetableRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BulkTimetableResponse:
    """Validate and atomically upload bulk faculty timetable blocks."""
    return upload_bulk_timetables(db, current_admin, payload)


@router.get(
    "/flagged-students",
    response_model=FlaggedStudentsResponse,
    responses=error_responses(401, 403),
)
def get_flagged_students(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> FlaggedStudentsResponse:
    """List students with missed turns, cooldowns, bans, or spam logs."""
    return list_flagged_students(db, current_admin)


@router.post(
    "/students/{student_id}/ban",
    response_model=AdminStudentModerationResponse,
    responses=error_responses(401, 403, 404, 422),
)
def post_ban_student(
    student_id: int,
    payload: AdminBanStudentRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminStudentModerationResponse:
    """Apply a temporary student restriction, drain active queues, and log."""
    return ban_student(db, current_admin, student_id, payload)


@router.post(
    "/students/{student_id}/unban",
    response_model=AdminStudentModerationResponse,
    responses=error_responses(401, 403, 404),
)
def post_unban_student(
    student_id: int,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminStudentModerationResponse:
    """Lift a student's temporary ban, cooldown, and missed-turn counter."""
    return unban_student(db, current_admin, student_id)


@router.get(
    "/settings",
    response_model=DepartmentSettingsResponse,
    responses=error_responses(401, 403),
)
def get_settings(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DepartmentSettingsResponse:
    """Return department-wide guardrail defaults."""
    return get_admin_settings(db, current_admin)


@router.patch(
    "/settings",
    response_model=DepartmentSettingsResponse,
    responses=error_responses(401, 403, 422),
)
def patch_settings(
    payload: UpdateDepartmentSettingsRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DepartmentSettingsResponse:
    """Update department-wide guardrail defaults and record an audit log."""
    return update_admin_settings(db, current_admin, payload)


@router.post(
    "/reset-demo",
    response_model=DemoResetResponse,
    responses=error_responses(401, 403),
)
def post_reset_demo(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DemoResetResponse:
    """Restore all demo tables to default seed state and record a DEMO_RESET log."""
    # Why: Keep destructive demo resets behind require_admin and delegate DB work to admin_service.
    return reset_demo_environment(db, current_admin)
