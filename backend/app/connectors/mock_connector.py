from datetime import datetime, timedelta, timezone
from app.connectors.base import EmailConnector
from app.models import RawEmail


def _iso_ago(days: int = 0, hours: int = 0) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days, hours=hours)).isoformat()


def _date_ahead(days: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).strftime("%Y-%m-%d")


class MockEmailConnector(EmailConnector):
    """Built-in Demo / Mock Inbox connector with realistic sample emails."""

    def source_name(self) -> str:
        return "demo"

    def is_connected(self) -> bool:
        return True

    def fetch_emails(self, max_results: int = 25) -> list[RawEmail]:
        samples = [
            RawEmail(
                message_id="demo-msg-001",
                thread_id="demo-thr-001",
                sender_name="Dr. Elena Vance",
                sender_email="evance@stanford-lab.edu",
                subject="FINAL REMINDER: NeurIPS Camera-Ready & Ethics Form Due Tomorrow",
                body=(
                    "Hi Alex,\n\n"
                    "This is a final reminder that the camera-ready PDF and signed ethics checklist "
                    f"for Paper #4182 ('Adaptive Sparse Attention') must be uploaded to OpenReview by {_date_ahead(1)} at 5:00 PM PST.\n\n"
                    "Please also confirm the final author order with Maya before submitting.\n\n"
                    "Best,\nDr. Elena Vance"
                ),
                received_at=_iso_ago(hours=3),
                is_read=False,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-002",
                thread_id="demo-thr-002",
                sender_name="AWS Billing",
                sender_email="no-reply-aws@amazon.com",
                subject="AWS Invoice #INV-2026-8841 Available ($1,248.50)",
                body=(
                    "Hello,\n\n"
                    "Your Amazon Web Services invoice for the previous billing cycle is now available.\n"
                    "Invoice Number: INV-2026-8841\n"
                    "Total Amount Due: $1,248.50 USD\n"
                    f"Auto-pay scheduled for: {_date_ahead(4)}\n\n"
                    "Note: GPU p4d instance usage increased by 32% this month. Review Cost Explorer if unexpected.\n"
                    "AWS Billing Team"
                ),
                received_at=_iso_ago(hours=7),
                is_read=False,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-003",
                thread_id="demo-thr-003",
                sender_name="Marcus Chen",
                sender_email="marcus.chen@acme-ai.io",
                subject="Re: Q4 Architecture Review & API Latency Targets",
                body=(
                    "Hey Alex,\n\n"
                    "Great progress on the streaming inference endpoint. Before Thursday's architecture review, "
                    "could you share the p99 latency benchmark results and update the RFC doc with the Redis caching strategy?\n\n"
                    f"Let's aim to freeze the RFC by {_date_ahead(2)}.\n\n"
                    "Thanks,\nMarcus"
                ),
                received_at=_iso_ago(days=1, hours=2),
                is_read=False,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-004",
                thread_id="demo-thr-004",
                sender_name="United Airlines",
                sender_email="receipts@united.com",
                subject="Flight Confirmation & Check-in Reminder: SFO -> JFK (Conf: UAL94K)",
                body=(
                    "Thank you for flying with United Airlines.\n\n"
                    "Confirmation Number: UAL94K\n"
                    f"Departure: {_date_ahead(3)} at 08:15 AM from San Francisco (SFO), Terminal 3\n"
                    f"Arrival: {_date_ahead(3)} at 04:45 PM at New York (JFK), Terminal 7\n"
                    "Seat: 14A (Economy Plus)\n\n"
                    "Online check-in opens 24 hours before departure."
                ),
                received_at=_iso_ago(days=1, hours=8),
                is_read=True,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-005",
                thread_id="demo-thr-005",
                sender_name="Stripe",
                sender_email="support@stripe.com",
                subject="Action Required: Update Tax ID & Payout Bank Verification",
                body=(
                    "Hi Alex,\n\n"
                    "To avoid a temporary pause on payouts for Acme AI Labs, please upload your updated W-9 "
                    f"and verify your primary checking account in the Stripe Dashboard by {_date_ahead(5)}.\n\n"
                    "Pending payout balance: $4,320.00\n\n"
                    "— The Stripe Compliance Team"
                ),
                received_at=_iso_ago(days=2),
                is_read=False,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-006",
                thread_id="demo-thr-006",
                sender_name="Marriott Bonvoy",
                sender_email="reservations@marriott.com",
                subject="Hotel Reservation Confirmed: Marriott Marquis Times Square",
                body=(
                    "Your stay is confirmed!\n\n"
                    "Confirmation #: MB-772190\n"
                    f"Check-in: {_date_ahead(3)} (3:00 PM)\n"
                    f"Check-out: {_date_ahead(6)} (11:00 AM)\n"
                    "Estimated Total (3 nights incl. taxes): $1,089.00\n"
                    f"Free cancellation until {_date_ahead(2)} at 6:00 PM EST."
                ),
                received_at=_iso_ago(days=2, hours=5),
                is_read=True,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-007",
                thread_id="demo-thr-007",
                sender_name="PG&E Energy",
                sender_email="billing@pge.com",
                subject="Your Monthly Electric & Gas Statement - $164.22 Due",
                body=(
                    "Dear Customer,\n\n"
                    "Your PG&E statement for Account #8839-201 is ready.\n"
                    "Amount Due: $164.22\n"
                    f"Due Date: {_date_ahead(6)}\n\n"
                    "Log in to your PG&E account to schedule a payment or view usage details."
                ),
                received_at=_iso_ago(days=3),
                is_read=True,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-008",
                thread_id="demo-thr-008",
                sender_name="Priya Nair",
                sender_email="priya@acme-ai.io",
                subject="Sprint 14 Demo Deck & Customer Pilot Feedback",
                body=(
                    "Hi team,\n\n"
                    "I've compiled the customer pilot feedback from Northstar Health and FinLedger. "
                    "Overall NPS is 68, and both accounts asked for SSO (SAML) support in Q1.\n\n"
                    "Can you review slides 4-7 in the Sprint 14 deck before Friday's stakeholder sync?\n\n"
                    "Cheers,\nPriya"
                ),
                received_at=_iso_ago(days=4),
                is_read=True,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-009",
                thread_id="demo-thr-009",
                sender_name="The Batch (DeepLearning.AI)",
                sender_email="thebatch@deeplearning.ai",
                subject="Weekly AI Digest: Open-Weight Reasoning Models & Agentic Workflows",
                body=(
                    "Welcome to this week's issue of The Batch!\n\n"
                    "Top Stories:\n"
                    "1. New benchmarks show tool-augmented agents cutting enterprise triage time by 45%.\n"
                    "2. Efficient quantization techniques for 70B models on consumer GPUs.\n"
                    "3. Best practices for structured JSON outputs in production.\n\n"
                    "Read the full newsletter online."
                ),
                received_at=_iso_ago(days=5),
                is_read=True,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-010",
                thread_id="demo-thr-010",
                sender_name="University Registrar",
                sender_email="registrar@stanford.edu",
                subject="Action Needed: Spring QuarterTA Appointment & Payroll Sign-Off",
                body=(
                    "Dear Alex,\n\n"
                    "Your Teaching Assistant appointment for CS229 (Spring Quarter) has been initiated. "
                    f"Please sign the appointment letter in Axess no later than {_date_ahead(2)} "
                    "to ensure timely stipend disbursement ($2,850/month).\n\n"
                    "Regards,\nOffice of the Registrar"
                ),
                received_at=_iso_ago(days=6),
                is_read=False,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-011",
                thread_id="demo-thr-011",
                sender_name="GitHub",
                sender_email="notifications@github.com",
                subject="[acme-ai/smart-mailer] PR #142: Add streaming SSE endpoint (Review Requested)",
                body=(
                    "@marcus-chen requested your review on PR #142: Add streaming SSE endpoint.\n\n"
                    "Changes: +342 -48 across 6 files. CI checks passed (18/18 tests).\n"
                    "Please review and approve when you get a chance."
                ),
                received_at=_iso_ago(days=8),
                is_read=False,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-012",
                thread_id="demo-thr-012",
                sender_name="Figma",
                sender_email="announcements@figma.com",
                subject="What's New in Figma: Dev Mode Annotations & Variable Modes",
                body=(
                    "Discover our latest release designed to bridge design and engineering.\n\n"
                    "Highlights include improved CSS grid inspection, automated token exports, "
                    "and faster prototype loading.\n\n"
                    "Explore the release notes."
                ),
                received_at=_iso_ago(days=12),
                is_read=True,
                source="demo",
            ),
            RawEmail(
                message_id="demo-msg-013",
                thread_id="demo-thr-013",
                sender_name="Sarah Jenkins",
                sender_email="sarah.j@alumni-network.org",
                subject="Coffee catch-up next week in NYC?",
                body=(
                    "Hey Alex!\n\n"
                    "Saw you'll be in New York next week for the AI Summit. Would love to grab coffee "
                    "near Bryant Park if your schedule has a 30-minute window on Thursday afternoon.\n\n"
                    "Let me know!\nSarah"
                ),
                received_at=_iso_ago(days=15),
                is_read=True,
                source="demo",
            ),
        ]
        return samples[:max_results]

    def send_email(self, to_email: str, subject: str, body: str) -> dict:
        return {
            "status": "sent",
            "mode": "demo",
            "to": to_email,
            "subject": subject,
            "message": "Simulated send in Demo Mode (no external email dispatched).",
        }
