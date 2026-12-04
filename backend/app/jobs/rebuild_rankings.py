"""CLI & cron job: rebuild `SalesSummary` and `SellerBadge` rows (`rebuild_rankings`)."""

from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.jobs import run_with_advisory_lock
from app.services.rankings import rebuild_all_rankings_and_badges


def _rebuild_and_commit(db: Session) -> dict[str, int]:
    stats = rebuild_all_rankings_and_badges(db)
    db.commit()
    return stats


def run_job(db: Session) -> dict[str, int]:
    return run_with_advisory_lock(
        db,
        901_005,
        _rebuild_and_commit,
        {"summariesWritten": 0, "badgesActive": 0},
    )


def main() -> None:
    with SessionLocal() as db:
        stats = run_job(db)
    print(f"rebuild_rankings: {stats}")


if __name__ == "__main__":
    main()
