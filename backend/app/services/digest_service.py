import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from app import database
from app.models import (
    DigestItem,
    EmailCategory,
    InboxDigestReport,
    PriorityLevel,
)
from app.services.llm_client import complete_text, resolve_provider


def generate_inbox_digest(
    user_id: str,
    time_window: str = "all",
    force_refresh: bool = False,
    user_cfg: Optional[dict[str, Any]] = None,
) -> InboxDigestReport:
    if not force_refresh:
        cached = database.get_latest_digest(user_id=user_id, time_window=time_window)
        if cached:
            return cached

    emails = database.list_emails(user_id=user_id, time_window=time_window)
    unread_count = sum(1 for e in emails if not e.is_read)

    category_breakdown: dict[str, int] = {cat.value: 0 for cat in EmailCategory}
    urgent_items: list[DigestItem] = []
    upcoming_deadlines: list[DigestItem] = []
    financial_mentions: list[DigestItem] = []
    pending_followups: list[DigestItem] = []

    for e in emails:
        category_breakdown[e.category.value] = category_breakdown.get(e.category.value, 0) + 1

        if e.priority in (PriorityLevel.URGENT, PriorityLevel.HIGH):
            urgent_items.append(
                DigestItem(
                    email_id=e.id,
                    title=e.subject,
                    detail=e.summary,
                    priority=e.priority,
                    due_date=e.deadlines[0].date if e.deadlines else None,
                    amount=e.amounts[0].amount if e.amounts else None,
                )
            )

        for dl in e.deadlines:
            upcoming_deadlines.append(
                DigestItem(
                    email_id=e.id,
                    title=f"{dl.label}: {e.subject}",
                    detail=f"From {e.sender_name}",
                    priority=e.priority,
                    due_date=dl.date,
                )
            )

        for amt in e.amounts:
            financial_mentions.append(
                DigestItem(
                    email_id=e.id,
                    title=f"{amt.amount} — {e.sender_name}",
                    detail=amt.label,
                    priority=e.priority,
                    due_date=amt.due_date,
                    amount=amt.amount,
                )
            )

        for act in e.action_items:
            if not act.completed:
                pending_followups.append(
                    DigestItem(
                        email_id=e.id,
                        title=act.description,
                        detail=f"From {e.sender_name} ({e.subject})",
                        priority=e.priority,
                        due_date=act.due_date,
                    )
                )

    upcoming_deadlines.sort(key=lambda x: x.due_date or "9999-12-31")

    llm_used = False
    executive_summary = ""
    if resolve_provider(user_cfg) != "fallback" and emails:
        context_lines = [
            f"- [{e.priority.value}] [{e.category.value}] {e.sender_name}: {e.subject} | {e.summary}"
            for e in emails[:20]
        ]
        prompt = (
            f"Time window: {time_window}. Total emails: {len(emails)}, Unread: {unread_count}.\n"
            f"Pending action items: {len(pending_followups)}.\n"
            "Emails:\n" + "\n".join(context_lines)
        )
        llm_text = complete_text(
            "You are an executive assistant. Write a crisp 3-4 sentence Inbox Digest summary "
            "highlighting urgent priorities, upcoming deadlines, financial items, and pending follow-ups. "
            "Do not use markdown bullet lists or raw URLs.",
            prompt,
            user_cfg=user_cfg,
        )
        if llm_text:
            executive_summary = llm_text
            llm_used = True

    if not executive_summary:
        if not emails:
            executive_summary = "No emails found in this time window. Sync your inbox to generate a digest."
        else:
            top_urgent = urgent_items[0].title if urgent_items else "no urgent escalations"
            fin_note = (
                f"{len(financial_mentions)} financial/billing mention(s) including {financial_mentions[0].title}"
                if financial_mentions
                else "no pending billing items"
            )
            executive_summary = (
                f"Across {len(emails)} emails ({unread_count} unread), you have {len(urgent_items)} high-priority "
                f"or urgent item(s) led by '{top_urgent}'. There are {len(upcoming_deadlines)} scheduled date/deadline "
                f"references, {len(pending_followups)} open action item(s) awaiting completion, and {fin_note}."
            )

    report = InboxDigestReport(
        id=str(uuid.uuid4()),
        generated_at=datetime.now(timezone.utc).isoformat(),
        time_window=time_window,
        total_emails=len(emails),
        unread_count=unread_count,
        urgent_items=urgent_items[:8],
        upcoming_deadlines=upcoming_deadlines[:10],
        financial_mentions=financial_mentions[:8],
        pending_followups=pending_followups[:10],
        category_breakdown=category_breakdown,
        executive_summary=executive_summary,
        llm_powered=llm_used,
    )
    database.save_digest(user_id, report)
    return report
