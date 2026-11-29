import json
import re
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone

from requirements_engine.models import TenderRequirement
from tenders.models import Tender


SCENARIO_META = {
    "real_tender_001": {
        "reference_number": "REAL-TENDER-001",
        "title": "Real Tender 001 — Electrical & Infrastructure Works (Sample)",
        "department": "Central Public Works Department (Sample Scenario)",
        "category": "Electrical Works",
        "description": (
            "Prepared prototype scenario from tender_001_cover_details.json. "
            "No bidder evidence is mapped in the sample dataset, so verification yields NON_COMPLIANT."
        ),
    },
    "real_tender_002": {
        "reference_number": "REAL-TENDER-002",
        "title": "Real Tender 002 — Electrical Maintenance & MTF Works (Sample)",
        "department": "Public Works Department (Sample Scenario)",
        "category": "Electrical Maintenance",
        "description": (
            "Prepared prototype scenario from tender_002_cover_details.json. "
            "No bidder evidence is mapped in the sample dataset, so verification yields NON_COMPLIANT."
        ),
    },
    "synthetic_tender_001": {
        "reference_number": "SYNTHETIC-TENDER-001",
        "title": "Synthetic Tender 001 — KYC & GST Compliance (Sample)",
        "department": "GeM Prototype Evaluation Cell",
        "category": "General Procurement",
        "description": (
            "Prepared synthetic scenario from synthetic_tender_001_cover_details.json. "
            "Matches PAN, masked Aadhaar, and GST sample documents (COMPLIANT)."
        ),
    },
    "synthetic_tender_002": {
        "reference_number": "SYNTHETIC-TENDER-002",
        "title": "Synthetic Tender 002 — KYC & Turnover Compliance (Sample)",
        "department": "GeM Prototype Evaluation Cell",
        "category": "General Procurement",
        "description": (
            "Prepared synthetic scenario from synthetic_tender_002_cover_details.json. "
            "Matches PAN, masked Aadhaar, and annual turnover sample documents (COMPLIANT)."
        ),
    },
}


def infer_document_types(description: str):
    """Identify canonical document types; returns multiple if combined (e.g. GST and PAN)."""
    lowered = description.lower()
    found = []
    if re.search(r"\bgst\b|\bgstin\b", lowered):
        found.append(("GST", "GST Registration Certificate"))
    if re.search(r"\bpan\b", lowered):
        found.append(("PAN", "PAN Card"))
    if re.search(r"\baadhaar\b|\baadhar\b", lowered):
        found.append(("AADHAAR", "Aadhaar Card"))
    if re.search(r"\bturnover\b", lowered):
        found.append(("TURNOVER", "Annual Turnover Certificate"))
    return found


def infer_category(cover_name: str, description: str) -> str:
    text = f"{cover_name} {description}".lower()
    if "finance" in text or "boq" in text or "turnover" in text or "price" in text:
        return TenderRequirement.Category.FINANCIAL
    if "experience" in text:
        return TenderRequirement.Category.EXPERIENCE
    if "license" in text or "certificate" in text or "gst" in text or "pan" in text or "aadhaar" in text:
        return TenderRequirement.Category.CERTIFICATION
    return TenderRequirement.Category.DOCUMENTATION


class Command(BaseCommand):
    help = "Seed the 4 prepared GeM prototype tenders and cover-wise requirements from datascience JSONs."

    def handle(self, *args, **options):
        repo_root = Path(settings.BASE_DIR).parent
        ds_data_dir = repo_root / "datascience" / "data"
        scenarios_path = ds_data_dir / "scenarios.json"

        if not scenarios_path.exists():
            self.stderr.write(self.style.ERROR(f"Missing {scenarios_path}"))
            return

        User = get_user_model()
        admin_user = (
            User.objects.filter(is_superuser=True).first()
            or User.objects.filter(role__in=["ADMIN", "TENDER_MANAGER"]).first()
        )
        if not admin_user:
            admin_user = User.objects.create_user(
                email="admin@example.com",
                password="Password123!",
                role="ADMIN",
                is_staff=True,
                is_superuser=True,
            )
            self.stdout.write(self.style.WARNING("Created default demo_admin user."))

        scenarios_payload = json.loads(scenarios_path.read_text(encoding="utf-8"))
        scenarios = scenarios_payload.get("scenarios", [])

        for sc in scenarios:
            scenario_id = sc["scenario_id"]
            meta = SCENARIO_META.get(scenario_id, {
                "reference_number": scenario_id.upper().replace("_", "-"),
                "title": scenario_id,
                "department": "GeM Prototype",
                "category": "General",
                "description": "",
            })

            tender, created = Tender.objects.update_or_create(
                reference_number=meta["reference_number"],
                defaults={
                    "title": meta["title"],
                    "description": meta["description"],
                    "department": meta["department"],
                    "category": meta["category"],
                    "status": Tender.Status.PUBLISHED,
                    "published_at": timezone.now(),
                    "submission_deadline": timezone.now() + timedelta(days=30),
                    "created_by": admin_user,
                },
            )

            cover_path = ds_data_dir / "processed" / sc["tender_file"]
            if not cover_path.exists():
                self.stderr.write(self.style.WARNING(f"Missing {cover_path}"))
                continue

            cover_data = json.loads(cover_path.read_text(encoding="utf-8"))

            # Replace existing seeded requirements cleanly for idempotency
            tender.requirements.all().delete()
            req_count = 0

            for cover in cover_data.get("covers", []):
                cover_number = str(cover.get("cover_number", "")).strip()
                cover_name = str(cover.get("cover_name", "")).strip()

                for doc in cover.get("documents", []):
                    raw_desc = str(doc.get("description", "")).strip()
                    source_page = doc.get("source_page")
                    file_ext = str(doc.get("document_type", "")).strip()

                    detected = infer_document_types(raw_desc)
                    if len(detected) > 1:
                        # Split combined descriptions (e.g. GST and PAN) into separate checklist rows
                        for doc_type, label in detected:
                            TenderRequirement.objects.create(
                                tender=tender,
                                title=label,
                                description=f"{raw_desc} ({label})",
                                category=infer_category(cover_name, label),
                                priority=TenderRequirement.Priority.MANDATORY,
                                condition=f"Expected file format: {file_ext}" if file_ext else "",
                                reference_page=source_page,
                                cover_number=cover_number,
                                cover_name=cover_name,
                                document_type=doc_type,
                            )
                            req_count += 1
                    else:
                        doc_type = detected[0][0] if detected else (file_ext.lstrip(".").upper() or "OTHER")
                        title = raw_desc[:255]
                        TenderRequirement.objects.create(
                            tender=tender,
                            title=title,
                            description=raw_desc,
                            category=infer_category(cover_name, raw_desc),
                            priority=TenderRequirement.Priority.MANDATORY,
                            condition=f"Expected file format: {file_ext}" if file_ext else "",
                            reference_page=source_page,
                            cover_number=cover_number,
                            cover_name=cover_name,
                            document_type=doc_type,
                        )
                        req_count += 1

            action = "Created" if created else "Updated"
            self.stdout.write(
                self.style.SUCCESS(
                    f"{action} {tender.reference_number} with {req_count} requirements."
                )
            )
