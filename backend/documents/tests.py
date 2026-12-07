from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from bidders.models import Bid
from compliance.models import ComplianceResult
from compliance.verification import run_bid_verification
from requirements_engine.models import TenderRequirement
from tenders.models import Tender

from .extraction import ExtractionContractError, extract_document, process_document
from .models import BidDocument, TenderDocument


class DocumentExtractionAdapterTests(SimpleTestCase):
    @patch("documents.extraction.extract_text_from_pdf", return_value="PDF text")
    @override_settings(DATASCIENCE_EXTRACTOR="")
    def test_uses_text_extraction_when_provider_is_not_configured(
        self, extract_text
    ):
        output = extract_document("bid.pdf", {"document_type": "FINANCIAL"})

        self.assertEqual(output["extracted_text"], "PDF text")
        self.assertEqual(
            output["extraction_result"]["extraction_status"],
            "TEXT_ONLY",
        )
        extract_text.assert_called_once_with("bid.pdf")

    @patch("documents.extraction.import_string")
    @override_settings(DATASCIENCE_EXTRACTOR="datascience.pipeline.extract")
    def test_normalizes_colleague_extractor_output(self, import_string):
        provider = import_string.return_value
        provider.return_value = {
            "document_type": "GST",
            "extracted_text": "GST certificate text",
            "extracted_fields": {"gstin": "03ABCDE1234F1Z5"},
            "validation": {"gstin_format_valid": True},
            "missing_fields": [],
            "extraction_status": "EXTRACTED",
            "source_pages": [1],
        }

        context = {"document_type": "CERTIFICATION"}
        output = extract_document("gst.pdf", context)

        import_string.assert_called_once_with("datascience.pipeline.extract")
        provider.assert_called_once_with("gst.pdf", context)
        self.assertEqual(output["extracted_text"], "GST certificate text")
        self.assertEqual(output["extraction_result"]["schema_version"], 1)
        self.assertEqual(
            output["extraction_result"]["extracted_fields"]["gstin"],
            "03ABCDE1234F1Z5",
        )

    @patch("documents.extraction.import_string")
    @override_settings(DATASCIENCE_EXTRACTOR="datascience.pipeline.extract")
    def test_rejects_malformed_extractor_output(self, import_string):
        import_string.return_value.return_value = {
            "extracted_text": "",
            "extracted_fields": {"gstin": "value"},
            "missing_fields": "gstin",
        }

        with self.assertRaises(ExtractionContractError):
            extract_document("gst.pdf", {"document_type": "CERTIFICATION"})


@override_settings(DATASCIENCE_EXTRACTOR="documents.ds_adapter.extract")
class DatascienceAdapterIntegrationTests(TestCase):
    @staticmethod
    def _bidder_doc_path(filename):
        return (
            Path(settings.BASE_DIR).parent
            / "datascience"
            / "data"
            / "raw"
            / "bidder documents"
            / filename
        )

    def test_extract_document_runs_all_four_bidder_extractors(self):
        cases = [
            ("01_synthetic_pan.pdf", "PAN", "pan_format_valid", "pan_number"),
            (
                "02_synthetic_aadhaar_masked.pdf",
                "AADHAAR",
                "masked_number_detected",
                "masked_aadhaar_number",
            ),
            (
                "03_synthetic_gst.pdf",
                "GST",
                "gstin_format_valid",
                "gstin",
            ),
            (
                "04_synthetic_turnover_certificate.pdf",
                "TURNOVER",
                "turnover_records_found",
                "annual_turnover_records",
            ),
        ]

        for filename, doc_type, validation_key, field_key in cases:
            pdf_path = self._bidder_doc_path(filename)
            output = extract_document(
                str(pdf_path),
                {
                    "document_kind": "bid",
                    "document_type": "CERTIFICATION",
                    "title": filename,
                    "original_filename": filename,
                    "requirement": {"document_type": doc_type},
                },
            )
            result = output["extraction_result"]
            self.assertTrue(output["extracted_text"])
            self.assertTrue(result["validation"].get(validation_key))
            self.assertTrue(result["extracted_fields"].get(field_key))
            self.assertFalse(result["validation"].get("authenticity_verified", True))

    def test_end_to_end_process_and_verify_synthetic_bid(self):
        user_model = get_user_model()
        admin = user_model.objects.create_superuser(
            email="ds-admin@example.com",
            password="AdminPassword123",
            first_name="Admin",
            last_name="User",
        )
        bidder = user_model.objects.create_user(
            email="ds-bidder@example.com",
            password="BidderPassword123",
            first_name="Bidder",
            last_name="User",
            phone_number="9999999999",
            role="BIDDER",
        )
        tender = Tender.objects.create(
            title="Synthetic KYC & GST Integration",
            reference_number="DS-INT-001",
            description="Integration test tender",
            department="GeM Test",
            submission_deadline=timezone.now(),
            status=Tender.Status.PUBLISHED,
            created_by=admin,
        )
        req_pan = TenderRequirement.objects.create(
            tender=tender,
            title="PAN Card",
            description="Submit PAN card",
            document_type="PAN",
        )
        req_aadhaar = TenderRequirement.objects.create(
            tender=tender,
            title="Aadhaar Card",
            description="Submit masked Aadhaar",
            document_type="AADHAAR",
        )
        req_gst = TenderRequirement.objects.create(
            tender=tender,
            title="GST Registration Certificate",
            description="Submit GST certificate",
            document_type="GST",
        )
        bid = Bid.objects.create(
            tender=tender,
            bidder=bidder,
            bid_amount="50000.00",
            proposal="Synthetic sample bid",
        )

        with TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                for req, filename in [
                    (req_pan, "01_synthetic_pan.pdf"),
                    (req_aadhaar, "02_synthetic_aadhaar_masked.pdf"),
                    (req_gst, "03_synthetic_gst.pdf"),
                ]:
                    raw_bytes = self._bidder_doc_path(filename).read_bytes()
                    doc = BidDocument.objects.create(
                        bid=bid,
                        uploaded_by=bidder,
                        document_type=BidDocument.DocumentType.CERTIFICATION,
                        title=req.title,
                        requirement=req,
                        file=SimpleUploadedFile(
                            filename, raw_bytes, content_type="application/pdf"
                        ),
                    )
                    process_document(doc, "bid")
                    doc.refresh_from_db()
                    self.assertEqual(
                        doc.processing_status, BidDocument.ProcessingStatus.PROCESSED
                    )

                overall_status, summary, results = run_bid_verification(bid)
                self.assertEqual(overall_status, ComplianceResult.Status.COMPLIANT)
                self.assertEqual(summary["compliant"], 3)
                self.assertEqual(len(results), 3)


class PublicTenderDocumentAPITests(TestCase):
    def setUp(self):
        self.admin = get_user_model().objects.create_superuser(
            email="documents-admin@example.test",
            password="test-password",
            first_name="Documents",
            last_name="Admin",
        )
        self.tender = Tender.objects.create(
            title="Public tender documents",
            reference_number="PUBLIC-DOC-001",
            description="Public document API test",
            department="Test department",
            submission_deadline=timezone.now() + timezone.timedelta(days=10),
            status=Tender.Status.PUBLISHED,
            published_at=timezone.now(),
            created_by=self.admin,
        )
        self.public_document = TenderDocument.objects.create(
            tender=self.tender,
            uploaded_by=self.admin,
            title="Public specification",
            file="tender_documents/public-specification.pdf",
            is_public=True,
            extracted_text="Internal extracted text",
            extraction_result={"private": "data"},
        )
        self.private_document = TenderDocument.objects.create(
            tender=self.tender,
            uploaded_by=self.admin,
            title="Confidential attachment",
            file="tender_documents/confidential.pdf",
            is_public=False,
        )
        self.client = APIClient()

    def test_anonymous_can_only_read_public_documents_and_safe_fields(self):
        response = self.client.get(
            "/api/documents/tenders/",
            {"tender": self.tender.id},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], self.public_document.id)
        self.assertNotIn("uploaded_by_email", response.data[0])
        self.assertNotIn("extracted_text", response.data[0])
        self.assertNotIn("extraction_result", response.data[0])

    def test_private_tender_document_and_bid_documents_are_not_public(self):
        detail_response = self.client.get(
            f"/api/documents/tenders/{self.private_document.id}/"
        )
        bidder_documents_response = self.client.get("/api/documents/")

        self.assertEqual(detail_response.status_code, 404)
        self.assertEqual(bidder_documents_response.status_code, 401)

    @patch("documents.views.process_document")
    def test_tender_manager_can_explicitly_publish_an_attachment(self, process):
        self.client.force_authenticate(self.admin)

        with TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                response = self.client.post(
                    "/api/documents/tenders/",
                    {
                        "tender": self.tender.id,
                        "title": "Published tender file",
                        "file": SimpleUploadedFile(
                            "public-tender-file.pdf",
                            b"%PDF-1.4 test",
                            content_type="application/pdf",
                        ),
                        "is_public": True,
                    },
                    format="multipart",
                )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(response.data["is_public"])
        process.assert_called_once()
