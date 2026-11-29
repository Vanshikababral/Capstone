import re

from django.db import transaction

from bidders.models import Bid
from documents.models import BidDocument
from requirements_engine.models import TenderRequirement

from .models import ComplianceResult


DOCUMENT_KEYWORDS = {
    "PAN": ("pan",),
    "AADHAAR": ("aadhaar", "aadhar"),
    "GST": ("gst", "gstin"),
    "TURNOVER": ("turnover",),
}


def identify_document_type(*values):
    document_types = identify_document_types(*values)
    return document_types[0] if document_types else None


def identify_document_types(*values):
    text = " ".join(
        re.sub(r"[^a-z0-9]+", " ", str(value or "").lower())
        for value in values
    )
    document_types = []
    for document_type, keywords in DOCUMENT_KEYWORDS.items():
        if any(re.search(rf"\b{re.escape(keyword)}\b", text) for keyword in keywords):
            document_types.append(document_type)
    return document_types


def _document_type(document):
    extraction = document.extraction_result or {}
    fields = extraction.get("extracted_fields", {})
    detected_type = identify_document_type(extraction.get("document_type"))
    if detected_type:
        return detected_type

    field_type = {
        "pan_number": "PAN",
        "masked_aadhaar_number": "AADHAAR",
        "gstin": "GST",
        "annual_turnover_records": "TURNOVER",
    }
    for field, document_type in field_type.items():
        if fields.get(field):
            return document_type

    requirement = document.requirement
    return identify_document_type(
        extraction.get("document_type"),
        document.document_type,
        document.title,
        document.original_filename,
        requirement.title if requirement else "",
        requirement.description if requirement else "",
    )


def _document_is_valid(document, document_type):
    extraction = document.extraction_result or {}
    fields = extraction.get("extracted_fields", {})
    validation = extraction.get("validation", {})

    if document_type == "PAN":
        return bool(fields.get("pan_number")) and validation.get("pan_format_valid") is True
    if document_type == "AADHAAR":
        return (
            bool(fields.get("masked_aadhaar_number"))
            and validation.get("masked_number_detected") is True
        )
    if document_type == "GST":
        return bool(fields.get("gstin")) and validation.get("gstin_format_valid") is True
    if document_type == "TURNOVER":
        return (
            bool(fields.get("annual_turnover_records"))
            and validation.get("turnover_records_found") is True
        )
    return False


def _result(requirement, document, status, explanation, recommendation):
    return {
        "requirement": requirement,
        "document": document,
        "status": status,
        "explanation": explanation,
        "recommendation": recommendation,
    }


def evaluate_bid_requirements(requirements, documents):
    typed_documents = [
        (document, _document_type(document))
        for document in documents
    ]
    results = []

    for requirement in requirements:
        document_types = identify_document_types(
            requirement.title,
            requirement.description,
            requirement.condition,
        )
        if not document_types:
            results.append(_result(
                requirement,
                None,
                ComplianceResult.Status.NEEDS_REVIEW,
                "This requirement is outside the supported PAN, Aadhaar, GST, and turnover checks.",
                "Review this requirement and its submitted evidence manually.",
            ))
            continue

        document_outcomes = []
        matched_documents = []
        missing_types = []
        for document_type in document_types:
            candidates = [
                document
                for document, detected_type in typed_documents
                if detected_type == document_type
            ]
            if not candidates:
                missing_types.append(document_type)
                document_outcomes.append((
                    document_type,
                    ComplianceResult.Status.MISSING,
                    f"No {document_type} document was submitted.",
                ))
                continue

            document = next(
                (
                    candidate
                    for candidate in candidates
                    if candidate.processing_status == BidDocument.ProcessingStatus.PROCESSED
                    and _document_is_valid(candidate, document_type)
                ),
                candidates[0],
            )
            matched_documents.append(document)
            if document.processing_status != BidDocument.ProcessingStatus.PROCESSED:
                status = ComplianceResult.Status.NEEDS_REVIEW
                explanation = "The submitted document has not completed extraction."
            elif not _document_is_valid(document, document_type):
                status = ComplianceResult.Status.NEEDS_REVIEW
                explanation = (
                    f"Required {document_type} fields were not reliably extracted "
                    "or did not pass format validation."
                )
            else:
                status = ComplianceResult.Status.COMPLIANT
                explanation = (
                    f"Required {document_type} fields passed format checks. "
                    "Document authenticity has not been independently verified."
                )
            document_outcomes.append((document_type, status, explanation))

        statuses = [outcome[1] for outcome in document_outcomes]
        if ComplianceResult.Status.MISSING in statuses:
            result_status = ComplianceResult.Status.MISSING
            recommendation = (
                "Request the bidder to submit the missing "
                f"{', '.join(missing_types)} document(s)."
            )
        elif ComplianceResult.Status.NEEDS_REVIEW in statuses:
            result_status = ComplianceResult.Status.NEEDS_REVIEW
            recommendation = "Review the submitted documents and extracted fields manually."
        else:
            result_status = ComplianceResult.Status.COMPLIANT
            recommendation = (
                "Verify the original documents and authenticity before final approval."
            )

        result = _result(
            requirement,
            matched_documents[0] if matched_documents else None,
            result_status,
            " ".join(
                f"{document_type}: {explanation}"
                for document_type, _, explanation in document_outcomes
            ),
            recommendation,
        )
        result["evidence_text"] = "; ".join(
            document.original_filename for document in matched_documents
        )
        results.append(result)

    _apply_pan_gst_consistency(results, typed_documents)
    return results


def _apply_pan_gst_consistency(results, typed_documents):
    required_types = set()
    for result in results:
        required_types.update(identify_document_types(
            result["requirement"].title,
            result["requirement"].description,
            result["requirement"].condition,
        ))
    if not {"PAN", "GST"}.issubset(required_types):
        return

    pan_document = next(
        (document for document, doc_type in typed_documents if doc_type == "PAN"),
        None,
    )
    gst_document = next(
        (document for document, doc_type in typed_documents if doc_type == "GST"),
        None,
    )
    if not pan_document or not gst_document:
        return

    pan = (
        (pan_document.extraction_result or {})
        .get("extracted_fields", {})
        .get("pan_number")
    )
    gstin = (
        (gst_document.extraction_result or {})
        .get("extracted_fields", {})
        .get("gstin")
    )
    if (
        pan_document.processing_status != BidDocument.ProcessingStatus.PROCESSED
        or gst_document.processing_status != BidDocument.ProcessingStatus.PROCESSED
        or not _document_is_valid(pan_document, "PAN")
        or not _document_is_valid(gst_document, "GST")
        or not isinstance(pan, str)
        or not isinstance(gstin, str)
        or len(gstin) < 12
    ):
        return

    if pan.upper() == gstin[2:12].upper():
        message = "PAN matches the PAN embedded in the GSTIN."
    else:
        message = "PAN does not match the PAN embedded in the GSTIN."

    for result in results:
        document_types = identify_document_types(
            result["requirement"].title,
            result["requirement"].description,
            result["requirement"].condition,
        )
        if not {"PAN", "GST"}.intersection(document_types):
            continue
        result["explanation"] = f'{result["explanation"]} {message}'
        if pan.upper() != gstin[2:12].upper():
            result["status"] = ComplianceResult.Status.NON_COMPLIANT
            result["recommendation"] = (
                "Resolve the PAN–GSTIN mismatch and verify the source documents."
            )


@transaction.atomic
def run_bid_verification(bid):
    requirements = list(
        TenderRequirement.objects.filter(tender_id=bid.tender_id)
    )
    documents = list(
        BidDocument.objects.filter(bid=bid)
        .select_related("requirement")
        .order_by("-uploaded_at")
    )
    evaluations = evaluate_bid_requirements(requirements, documents)

    persisted_results = []
    for evaluation in evaluations:
        status_value = evaluation["status"]
        if status_value in {
            ComplianceResult.Status.NON_COMPLIANT,
            ComplianceResult.Status.MISSING,
        }:
            risk_level = ComplianceResult.RiskLevel.HIGH
        elif status_value == ComplianceResult.Status.NEEDS_REVIEW:
            risk_level = ComplianceResult.RiskLevel.MEDIUM
        else:
            risk_level = ComplianceResult.RiskLevel.LOW

        result, _ = ComplianceResult.objects.update_or_create(
            bid=bid,
            requirement=evaluation["requirement"],
            defaults={
                "document": evaluation["document"],
                "status": status_value,
                "risk_level": risk_level,
                "confidence_score": None,
                "evidence_text": evaluation.get("evidence_text", ""),
                "reference_page": evaluation["requirement"].reference_page,
                "explanation": evaluation["explanation"],
                "recommendation": evaluation["recommendation"],
                "reviewed_by": None,
            },
        )
        persisted_results.append(result)

    counts = {
        "total": len(persisted_results),
        "compliant": sum(
            result.status == ComplianceResult.Status.COMPLIANT
            for result in persisted_results
        ),
        "non_compliant": sum(
            result.status == ComplianceResult.Status.NON_COMPLIANT
            for result in persisted_results
        ),
        "missing": sum(
            result.status == ComplianceResult.Status.MISSING
            for result in persisted_results
        ),
        "needs_review": sum(
            result.status == ComplianceResult.Status.NEEDS_REVIEW
            for result in persisted_results
        ),
    }
    if counts["non_compliant"] or counts["missing"]:
        overall_status = ComplianceResult.Status.NON_COMPLIANT
    elif counts["needs_review"]:
        overall_status = ComplianceResult.Status.NEEDS_REVIEW
    else:
        overall_status = ComplianceResult.Status.COMPLIANT

    return overall_status, counts, persisted_results
