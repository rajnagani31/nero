"""Align the partial review status with the enum names stored by SQLAlchemy."""

from alembic import op

revision = "a831edc52f90"
down_revision = "c1e2f3a4b5d6"
branch_labels = None
depends_on = None


def _rename_status(old: str, new: str) -> None:
    # Some databases created from ORM metadata already have the uppercase label.
    op.execute(
        f"""
        DO $$
        DECLARE
            labels text[] := enum_range(NULL::review_job_status_enum)::text[];
        BEGIN
            IF NOT ('{new}' = ANY(labels)) THEN
                ALTER TYPE review_job_status_enum RENAME VALUE '{old}' TO '{new}';
            ELSIF '{old}' = ANY(labels) THEN
                -- Both spellings exist. Normalize rows without rebuilding the type.
                UPDATE review_jobs SET status = '{new}' WHERE status = '{old}';
            END IF;
        END $$;
        """
    )


def upgrade() -> None:
    _rename_status("partially_succeeded", "PARTIALLY_SUCCEEDED")


def downgrade() -> None:
    _rename_status("PARTIALLY_SUCCEEDED", "partially_succeeded")
