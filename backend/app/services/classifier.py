import re
from app.models import (
    EmailCategory,
    EmailClassification,
    ExtractedAmount,
    ExtractedDeadline,
    PriorityLevel,
    RawEmail,
)
from app.services.llm_client import complete_json

CLASSIFICATION_SYSTEM_PROMPT = """You are an AI email triage and structured extraction assistant.
Classify the email and extract structured metadata as valid JSON matching this exact schema:
{
  "category": "Deadlines & Action Items" | "Finance & Bills" | "Work & Projects" | "Travel & Bookings" | "Updates & Newsletters" | "Other",
  "priority": "Urgent" | "High" | "Normal" | "Low",
  "summary": "1-2 concise sentences summarizing the email and what matters most.",
  "deadlines": [{"label": "short description", "date": "YYYY-MM-DD or clear date string"}],
  "amounts": [{"label": "what the amount is for", "amount": "$123.45", "due_date": "optional date"}],
  "action_items": ["concrete next step 1", "concrete next step 2"],
  "key_entities": ["Organization", "Person", "Project/Conf ID"]
}
Only include real deadlines, amounts, and action items mentioned in the email."""


def _fallback_classify(raw: RawEmail) -> EmailClassification:
    text = f"{raw.subject}\n{raw.body}"
    lower = text.lower()

    # 1. Category detection
    if any(k in lower for k in ["invoice", "amount due", "billing", "statement", "payout", "tax id", "w-9", "pg&e", "aws"]):
        category = EmailCategory.FINANCE
    elif any(k in lower for k in ["flight", "confirmation #", "hotel", "check-in", "marriott", "united airlines", "seat:"]):
        category = EmailCategory.TRAVEL
    elif any(k in lower for k in ["final reminder", "due tomorrow", "action required", "action needed", "no later than", "sign-off", "deadline"]):
        category = EmailCategory.DEADLINES
    elif any(k in lower for k in ["pr #", "rfc", "architecture review", "sprint", "demo deck", "latency", "github"]):
        category = EmailCategory.WORK
    elif any(k in lower for k in ["newsletter", "weekly ai digest", "what's new", "release notes", "the batch", "figma"]):
        category = EmailCategory.UPDATES
    else:
        category = EmailCategory.OTHER

    # 2. Priority detection
    if any(k in lower for k in ["final reminder", "due tomorrow", "action required", "avoid a temporary pause"]):
        priority = PriorityLevel.URGENT
    elif any(k in lower for k in ["action needed", "review requested", "before thursday", "before friday", "due ", "auto-pay"]):
        priority = PriorityLevel.HIGH
    elif category == EmailCategory.UPDATES:
        priority = PriorityLevel.LOW
    else:
        priority = PriorityLevel.NORMAL

    # 3. Extract dates (YYYY-MM-DD)
    dates = re.findall(r"\b(20\d{2}-\d{2}-\d{2})\b", text)
    deadlines: list[ExtractedDeadline] = []
    seen_dates: set[str] = set()
    for d in dates:
        if d not in seen_dates:
            seen_dates.add(d)
            label = "Scheduled date"
            if "due" in lower or "no later than" in lower or "by " in lower:
                label = "Due date"
            elif "check-in" in lower:
                label = "Check-in / Departure"
            elif "auto-pay" in lower:
                label = "Auto-pay date"
            deadlines.append(ExtractedDeadline(label=label, date=d))

    # 4. Extract monetary amounts
    amounts: list[ExtractedAmount] = []
    money_matches = re.findall(r"\$[0-9][0-9,]*(?:\.[0-9]{2})?", text)
    seen_amounts: set[str] = set()
    for amt in money_matches:
        if amt not in seen_amounts:
            seen_amounts.add(amt)
            amounts.append(
                ExtractedAmount(
                    label=raw.subject[:45],
                    amount=amt,
                    due_date=deadlines[0].date if deadlines else None,
                )
            )

    # 5. Extract action items
    action_items: list[str] = []
    for line in raw.body.splitlines():
        l_clean = line.strip()
        l_low = l_clean.lower()
        if any(
            trigger in l_low
            for trigger in [
                "must be uploaded",
                "please also confirm",
                "could you share",
                "please upload",
                "please sign",
                "can you review",
                "please review",
                "review cost explorer",
                "log in to your",
            ]
        ):
            action_items.append(l_clean[:140])
    if not action_items and category in (EmailCategory.DEADLINES, EmailCategory.FINANCE):
        action_items.append(f"Review and respond to: {raw.subject}")

    # 6. Key entities
    entities: list[str] = [raw.sender_name]
    for candidate in ["NeurIPS", "OpenReview", "AWS", "Stripe", "United Airlines", "Marriott", "PG&E", "Stanford", "GitHub", "Figma", "CS229"]:
        if candidate.lower() in lower and candidate not in entities:
            entities.append(candidate)

    # 7. Concise summary
    clean_lines = [ln.strip() for ln in raw.body.splitlines() if ln.strip() and not ln.strip().lower().startswith(("hi ", "hello", "dear ", "hey ", "best", "thanks", "cheers", "regards"))]
    first_sentence = clean_lines[0] if clean_lines else raw.subject
    summary = f"{raw.sender_name}: {first_sentence}"
    if len(summary) > 190:
        summary = summary[:187].rstrip() + "..."

    return EmailClassification(
        category=category,
        priority=priority,
        summary=summary,
        deadlines=deadlines,
        amounts=amounts,
        action_items=action_items[:3],
        key_entities=entities[:5],
    )


from typing import Any, Optional

def classify_email(raw: RawEmail, user_cfg: Optional[dict[str, Any]] = None) -> EmailClassification:
    user_prompt = (
        f"From: {raw.sender_name} <{raw.sender_email}>\n"
        f"Subject: {raw.subject}\n"
        f"Received: {raw.received_at}\n\n"
        f"Body:\n{raw.body[:3500]}"
    )
    data = complete_json(CLASSIFICATION_SYSTEM_PROMPT, user_prompt, user_cfg=user_cfg)
    if data:
        try:
            return EmailClassification.model_validate(data)
        except Exception:
            pass
    return _fallback_classify(raw)
