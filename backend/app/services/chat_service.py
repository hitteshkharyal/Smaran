import re
from typing import Any, Optional

from app import database
from app.models import (
    ChatMessage,
    ChatResponse,
    DraftPreview,
    EmailCategory,
    EmailRecord,
    ToolTrace,
)
from app.services.llm_client import complete_json, complete_text, resolve_provider


def _tool_search_emails(
    user_id: str,
    query: str = "",
    category: Optional[str] = None,
    time_window: Optional[str] = None,
) -> list[EmailRecord]:
    if not query:
        return database.list_emails(user_id=user_id, category=category, time_window=time_window)
    tokens = [t.strip() for t in re.split(r"[\s,]+", query) if len(t.strip()) >= 2]
    all_emails = database.list_emails(user_id=user_id, category=category, time_window=time_window)
    if not tokens:
        return all_emails

    scored: list[tuple[int, EmailRecord]] = []
    for e in all_emails:
        haystack = f"{e.subject} {e.body} {e.summary} {e.sender_name} {e.sender_email} {' '.join(e.key_entities)}".lower()
        score = sum(1 for tok in tokens if tok.lower() in haystack)
        if score > 0:
            scored.append((score, e))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [e for _, e in scored]


def _tool_get_by_sender(user_id: str, sender: str) -> list[EmailRecord]:
    return database.list_emails(user_id=user_id, sender=sender)


def _tool_get_deadlines(user_id: str, time_window: Optional[str] = None) -> list[EmailRecord]:
    emails = database.list_emails(user_id=user_id, time_window=time_window)
    return [e for e in emails if e.deadlines or e.action_items or e.category == EmailCategory.DEADLINES]


def _tool_get_financial(user_id: str, time_window: Optional[str] = None) -> list[EmailRecord]:
    emails = database.list_emails(user_id=user_id, time_window=time_window)
    return [e for e in emails if e.amounts or e.category == EmailCategory.FINANCE]


def _tool_create_reply_draft(
    user_id: str,
    email: EmailRecord,
    instructions: str = "",
    user_cfg: Optional[dict[str, Any]] = None,
) -> DraftPreview:
    subject = email.subject if email.subject.lower().startswith("re:") else f"Re: {email.subject}"
    first_name = email.sender_name.split()[0] if email.sender_name else "there"

    draft_body: Optional[str] = None
    if resolve_provider(user_cfg) != "fallback":
        prompt = (
            f"Original Email From: {email.sender_name} <{email.sender_email}>\n"
            f"Subject: {email.subject}\n"
            f"Body:\n{email.body[:2000]}\n\n"
            f"User instructions: {instructions or 'Write a polite, concise, helpful reply addressing the email.'}"
        )
        draft_body = complete_text(
            "Draft a concise, professional email reply. Output only the email body text (no subject line).",
            prompt,
            user_cfg=user_cfg,
        )

    if not draft_body:
        if email.action_items:
            action_ack = f"I've noted the action item ({email.action_items[0].description}) and will take care of it"
            if email.deadlines:
                action_ack += f" before {email.deadlines[0].date}"
            action_ack += "."
        elif email.amounts:
            action_ack = f"Thank you for sending this over. I am reviewing the {email.amounts[0].amount} item now and will follow up shortly."
        else:
            action_ack = f"Thank you for your note regarding \"{email.subject}\". I will review the details and follow up with you soon."

        extra = f"\n\nAdditional note: {instructions}" if instructions else ""
        draft_body = (
            f"Hi {first_name},\n\n"
            f"{action_ack}{extra}\n\n"
            "Best regards"
        )

    return database.create_draft(
        user_id=user_id,
        to_email=email.sender_email,
        to_name=email.sender_name,
        subject=subject,
        body=draft_body,
        email_id=email.id,
    )


def _find_best_email_for_target(user_id: str, target_hint: str) -> Optional[EmailRecord]:
    emails = database.list_emails(user_id=user_id)
    hint = target_hint.lower().strip()
    if not hint:
        return emails[0] if emails else None
    for e in emails:
        if e.sender_name.lower() in hint or e.sender_email.lower() in hint:
            return e
    tokens = [
        t
        for t in re.findall(r"[a-z0-9]{3,}", hint)
        if t not in {"draft", "reply", "email", "about", "from", "the", "with", "please", "send"}
    ]
    best_score = 0
    best_email: Optional[EmailRecord] = None
    for e in emails:
        hay = f"{e.sender_name} {e.sender_email} {e.subject} {e.body}".lower()
        score = sum(1 for t in tokens if t in hay)
        if score > best_score:
            best_score = score
            best_email = e
    return best_email


def run_chat_turn(
    user_id: str,
    message: str,
    history: list[ChatMessage],
    user_cfg: Optional[dict[str, Any]] = None,
) -> ChatResponse:
    lower = message.lower()
    traces: list[ToolTrace] = []
    referenced: list[EmailRecord] = []
    llm_used = resolve_provider(user_cfg) != "fallback"

    time_window = "7d" if "this week" in lower or "week" in lower else ("24h" if "today" in lower else None)

    planned_tool: Optional[str] = None
    planned_arg: str = ""
    if llm_used:
        plan = complete_json(
            "Decide which email tool to call for the user request. Return JSON: "
            '{"tool": "draft_reply" | "summarize_sender" | "deadlines" | "finance" | "search", "query": "search terms or sender name"}',
            f"User message: {message}",
            user_cfg=user_cfg,
        )
        if plan and isinstance(plan, dict):
            planned_tool = plan.get("tool")
            planned_arg = str(plan.get("query", ""))

    # 1. Draft reply intent (safe workflow: creates draft preview, never auto-sends)
    if planned_tool == "draft_reply" or any(
        k in lower for k in ["draft a reply", "draft reply", "reply to", "write a response", "respond to"]
    ):
        target = _find_best_email_for_target(user_id, planned_arg or message)
        if target:
            draft = _tool_create_reply_draft(user_id, target, instructions=message, user_cfg=user_cfg)
            referenced = [target]
            traces.append(
                ToolTrace(
                    tool="create_reply_draft",
                    args={"email_id": target.id, "to": target.sender_email},
                    result_count=1,
                )
            )
            reply = (
                f"I've prepared a reply draft to {target.sender_name} ({target.sender_email}) regarding \"{target.subject}\". "
                "Please review or edit the draft preview below and click Confirm & Send when you're ready — nothing is sent automatically."
            )
            return ChatResponse(
                reply=reply,
                referenced_emails=referenced,
                draft=draft,
                tool_traces=traces,
                llm_powered=llm_used,
            )
        return ChatResponse(
            reply="I couldn't find a matching email to reply to. Try naming the sender or subject.",
            tool_traces=traces,
        )

    # 2. Summarize by sender
    sender_match = re.search(r"(?:from|by)\s+([a-zA-Z0-9 .@_-]{2,40})", message, re.IGNORECASE)
    if planned_tool == "summarize_sender" or ("summarize" in lower and sender_match):
        sender_q = planned_arg or (sender_match.group(1).strip(" ?.!") if sender_match else "")
        matches = _tool_get_by_sender(user_id, sender_q)
        traces.append(ToolTrace(tool="get_emails_by_sender", args={"sender": sender_q}, result_count=len(matches)))
        referenced = matches[:5]
        if matches:
            lines = [f"- {m.subject} ({m.priority.value}): {m.summary}" for m in referenced]
            reply = f"Found {len(matches)} email(s) from \"{sender_q}\":\n" + "\n".join(lines)
        else:
            reply = f"I didn't find any emails matching sender \"{sender_q}\"."
        return ChatResponse(reply=reply, referenced_emails=referenced, tool_traces=traces, llm_powered=llm_used)

    # 3. Deadlines / financial queries
    if planned_tool in ("deadlines", "finance") or any(
        k in lower for k in ["invoice", "bill", "payment", "deadline", "due", "action item"]
    ):
        results_map: dict[str, EmailRecord] = {}
        if any(k in lower for k in ["invoice", "bill", "payment", "amount", "finance"]) or planned_tool == "finance":
            fin = _tool_get_financial(user_id, time_window=time_window)
            traces.append(
                ToolTrace(tool="get_financial_emails", args={"time_window": time_window or "all"}, result_count=len(fin))
            )
            for e in fin:
                results_map[e.id] = e
        if any(k in lower for k in ["deadline", "due", "action", "urgent"]) or planned_tool == "deadlines":
            dls = _tool_get_deadlines(user_id, time_window=time_window)
            traces.append(
                ToolTrace(tool="get_upcoming_deadlines", args={"time_window": time_window or "all"}, result_count=len(dls))
            )
            for e in dls:
                results_map[e.id] = e

        referenced = list(results_map.values())[:6]
        if referenced:
            lines = []
            for e in referenced:
                extra = []
                if e.deadlines:
                    extra.append(f"Due {e.deadlines[0].date}")
                if e.amounts:
                    extra.append(e.amounts[0].amount)
                tag = f" [{', '.join(extra)}]" if extra else ""
                lines.append(f"- {e.subject} — {e.sender_name}{tag}: {e.summary}")
            window_label = f" ({time_window})" if time_window else ""
            reply = f"Here are {len(referenced)} matching email(s){window_label}:\n" + "\n".join(lines)
        else:
            reply = "No matching invoices or deadlines were found for that filter."
        return ChatResponse(reply=reply, referenced_emails=referenced, tool_traces=traces, llm_powered=llm_used)

    # 4. General search fallback
    search_q = planned_arg or re.sub(
        r"\b(find|search|show|me|emails|email|messages|about|for|the|this|week|please|any)\b",
        " ",
        message,
        flags=re.IGNORECASE,
    ).strip()
    matches = _tool_search_emails(user_id, query=search_q, time_window=time_window)
    traces.append(
        ToolTrace(
            tool="search_emails",
            args={"query": search_q, "time_window": time_window or "all"},
            result_count=len(matches),
        )
    )
    referenced = matches[:5]

    if llm_used and referenced:
        context = "\n".join(f"- {e.sender_name} | {e.subject} | {e.summary}" for e in referenced)
        llm_reply = complete_text(
            "Answer the user's question concisely using only the retrieved emails below.",
            f"Question: {message}\n\nRetrieved Emails:\n{context}",
            user_cfg=user_cfg,
        )
        if llm_reply:
            return ChatResponse(
                reply=llm_reply,
                referenced_emails=referenced,
                tool_traces=traces,
                llm_powered=True,
            )

    if referenced:
        lines = [f"- {e.subject} ({e.sender_name}): {e.summary}" for e in referenced]
        reply = f"I found {len(matches)} relevant email(s):\n" + "\n".join(lines)
    else:
        reply = "I couldn't find any emails matching that query. Try asking about deadlines, invoices, travel, or a specific sender."
    return ChatResponse(reply=reply, referenced_emails=referenced, tool_traces=traces, llm_powered=False)
