from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from bidders.models import Bid
from requirements_engine.models import TenderRequirement
from tenders.models import Tender
from .models import ComplianceResult
from .verification import evaluate_bid_requirements


class ComplianceRunEndpointTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.staff = user_model.objects.create_user(
            email="staff@example.com",
            password="test-password",
            phone_number="1234567890",
            role="ADMIN",
            is_profile_complete=True,
        )
        bidder = user_model.objects.create_user(
            email="bidder@example.com",
            password="test-password",
            phone_number="1234567891",
            role="BIDDER",
            is_profile_complete=True,
        )
        tender = Tender.objects.create(
            title="PAN verification test",
            reference_number="TEST-001",
            description="Test tender",
            department="Test department",
            submission_deadline=timezone.now(),
            created_by=self.staff,
        )
        self.bid = Bid.objects.create(
            tender=tender,
            bidder=bidder,
            bid_amount="100.00",
            proposal="Test proposal",
        )
        TenderRequirement.objects.create(
            tender=tender,
            title="PAN card",
            description="Submit PAN document",
            category=TenderRequirement.Category.ELIGIBILITY,
        )
        self.client = APIClient()

    def test_staff_run_persists_idempotent_compliance_results(self):
        self.client.force_authenticate(user=self.staff)

        first_response = self.client.post(
            "/api/compliance/run/",
            {"bid": self.bid.pk},
            format="json",
        )
        second_response = self.client.post(
            "/api/compliance/run/",
            {"bid": self.bid.pk},
            format="json",
        )

        self.assertEqual(first_response.status_code, 200)
        self.assertEqual(
            first_response.data["results"][0]["status"],
            ComplianceResult.Status.MISSING,
        )
        self.assertEqual(second_response.status_code, 200)
        self.assertEqual(
            ComplianceResult.objects.filter(bid=self.bid).count(),
            1,
        )

    def test_invalid_bid_id_returns_client_error(self):
        self.client.force_authenticate(user=self.staff)

        response = self.client.post(
            "/api/compliance/run/",
            {"bid": "not-a-number"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)


class BidVerificationTests(SimpleTestCase):
    def setUp(self):
        self.pan_requirement = SimpleNamespace(
            id=1,
            title="PAN card",
            description="Submit PAN document",
            condition="",
        )
        self.gst_requirement = SimpleNamespace(
            id=2,
            title="GST registration",
            description="Submit GSTIN certificate",
            condition="",
        )

    @staticmethod
    def make_document(document_type, fields, validation):
        return SimpleNamespace(
            extraction_result={
                "document_type": document_type,
                "extracted_fields": fields,
                "validation": validation,
            },
            document_type="CERTIFICATION",
            title=f"{document_type} certificate",
            original_filename=f"{document_type}.pdf",
            requirement=None,
            processing_status="PROCESSED",
        )

    def test_passes_required_documents_when_pan_matches_gstin(self):
        documents = [
            self.make_document(
                "PAN",
                {"pan_number": "ABCDE1234F"},
                {"pan_format_valid": True},
            ),
            self.make_document(
                "GST",
                {"gstin": "03ABCDE1234F1Z5"},
                {"gstin_format_valid": True},
            ),
        ]

        results = evaluate_bid_requirements(
            [self.pan_requirement, self.gst_requirement],
            documents,
        )

        self.assertEqual(
            [result["status"] for result in results],
            [ComplianceResult.Status.COMPLIANT] * 2,
        )
        self.assertIn("PAN matches", results[0]["explanation"])

    def test_flags_pan_gstin_mismatch_as_non_compliant(self):
        documents = [
            self.make_document(
                "PAN",
                {"pan_number": "ABCDE1234F"},
                {"pan_format_valid": True},
            ),
            self.make_document(
                "GST",
                {"gstin": "03FGHIJ5678K1Z5"},
                {"gstin_format_valid": True},
            ),
        ]

        results = evaluate_bid_requirements(
            [self.pan_requirement, self.gst_requirement],
            documents,
        )

        self.assertEqual(
            [result["status"] for result in results],
            [ComplianceResult.Status.NON_COMPLIANT] * 2,
        )

    def test_missing_document_is_not_reported_as_compliant(self):
        results = evaluate_bid_requirements(
            [self.pan_requirement],
            [],
        )

        self.assertEqual(results[0]["status"], ComplianceResult.Status.MISSING)

    def test_unsupported_requirement_is_held_for_review(self):
        requirement = SimpleNamespace(
            id=3,
            title="ISO certificate",
            description="Submit an ISO certificate",
            condition="",
        )

        results = evaluate_bid_requirements([requirement], [])

        self.assertEqual(
            results[0]["status"],
            ComplianceResult.Status.NEEDS_REVIEW,
        )

    def test_invalid_extracted_fields_do_not_trigger_consistency_failure(self):
        documents = [
            self.make_document(
                "PAN",
                {"pan_number": "ABCDE1234F"},
                {"pan_format_valid": False},
            ),
            self.make_document(
                "GST",
                {"gstin": "03FGHIJ5678K1Z5"},
                {"gstin_format_valid": False},
            ),
        ]

        results = evaluate_bid_requirements(
            [self.pan_requirement, self.gst_requirement],
            documents,
        )

        self.assertEqual(
            [result["status"] for result in results],
            [ComplianceResult.Status.NEEDS_REVIEW] * 2,
        )

    def test_requirement_naming_both_pan_and_gst_checks_both_documents(self):
        requirement = SimpleNamespace(
            id=3,
            title="PAN and GST documents",
            description="Submit PAN and GST certificates",
            condition="",
        )
        documents = [
            self.make_document(
                "PAN",
                {"pan_number": "ABCDE1234F"},
                {"pan_format_valid": True},
            ),
            self.make_document(
                "GST",
                {"gstin": "03FGHIJ5678K1Z5"},
                {"gstin_format_valid": True},
            ),
        ]

        results = evaluate_bid_requirements([requirement], documents)

        self.assertEqual(
            results[0]["status"],
            ComplianceResult.Status.NON_COMPLIANT,
        )
        self.assertIn("PAN does not match", results[0]["explanation"])
        self.assertEqual(
            results[0]["evidence_text"],
            "PAN.pdf; GST.pdf",
        )

