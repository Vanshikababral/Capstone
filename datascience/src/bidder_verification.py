
import json
import re
from pathlib import Path


def load_json(path):
    path = Path(path)

    if not path.exists():
        raise FileNotFoundError(f"File not found: {path}")

    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def normalize_text(value):
    if not value:
        return ""

    return re.sub(r"[^A-Z0-9]", "", value.upper())


def identify_document_type(description):
    description = description.lower()

    if "pan" in description:
        return "pan"

    if "aadhaar" in description or "aadhar" in description:
        return "aadhaar"

    if "gst" in description:
        return "gst"

    if "turnover" in description:
        return "turnover"

    return "other"


def identify_document_types(description):
    """Return every supported document type named in one requirement."""

    description = description.lower()
    matched = []
    for document_type, keywords in (
        ("pan", ("pan",)),
        ("aadhaar", ("aadhaar", "aadhar")),
        ("gst", ("gst",)),
        ("turnover", ("turnover",)),
    ):
        if any(keyword in description for keyword in keywords):
            matched.append(document_type)
    return matched or ["other"]


def extract_tender_requirements(tender_data):
    requirements = []

    for cover in tender_data.get("covers", []):
        for document in cover.get("documents", []):
            description = document.get("description", "")

            for document_type in identify_document_types(description):
                requirements.append({
                    "description": description,
                    "document_type": document_type,
                    "cover": cover.get("cover_name"),
                    "source_page": document.get("source_page"),
                })

    return requirements


def check_required_document_fields(document_type, document):
    """Check fields relevant to the tender's requested document type.

    Extraction can omit optional metadata while still extracting the fields
    needed for this prototype's compliance checks. Authenticity is not implied.
    """

    fields = document.get("extracted_fields", {})
    validation = document.get("validation", {})

    if document_type == "pan":
        valid = bool(fields.get("pan_number")) and validation.get("pan_format_valid") is True
    elif document_type == "aadhaar":
        valid = bool(fields.get("masked_aadhaar_number")) and validation.get("masked_number_detected") is True
    elif document_type == "gst":
        valid = bool(fields.get("gstin")) and validation.get("gstin_format_valid") is True
    elif document_type == "turnover":
        valid = bool(fields.get("annual_turnover_records")) and validation.get("turnover_records_found") is True
    else:
        valid = document.get("extraction_status") == "EXTRACTED"

    return valid


def check_pan_gst_consistency(pan_data, gst_data):
    pan_number = (
        pan_data.get("extracted_fields", {})
        .get("pan_number")
    )

    gstin = (
        gst_data.get("extracted_fields", {})
        .get("gstin")
    )

    if not pan_number or not gstin:
        return {
            "check": "PAN_GSTIN_CONSISTENCY",
            "status": "REQUIRES_REVIEW",
            "message": "PAN or GSTIN information is missing."
        }

    # PAN occupies characters 3-12 of a standard GSTIN.
    gst_pan = gstin[2:12].upper()

    if pan_number.upper() == gst_pan:
        return {
            "check": "PAN_GSTIN_CONSISTENCY",
            "status": "PASS",
            "message": "PAN number matches the PAN embedded in GSTIN."
        }

    return {
        "check": "PAN_GSTIN_CONSISTENCY",
        "status": "FAIL",
        "message": "PAN number does not match the PAN embedded in GSTIN."
    }


def check_business_name_consistency(gst_data, turnover_data):
    gst_name = (
        gst_data.get("extracted_fields", {})
        .get("legal_name")
    )

    turnover_name = (
        turnover_data.get("extracted_fields", {})
        .get("business_name")
    )

    if not gst_name or not turnover_name:
        return {
            "check": "BUSINESS_NAME_CONSISTENCY",
            "status": "REQUIRES_REVIEW",
            "message": "Business name missing from one or both documents."
        }

    if normalize_text(gst_name) == normalize_text(turnover_name):
        return {
            "check": "BUSINESS_NAME_CONSISTENCY",
            "status": "PASS",
            "message": "Business names match across GST and turnover documents."
        }

    return {
        "check": "BUSINESS_NAME_CONSISTENCY",
        "status": "FAIL",
        "message": "Business names do not match."
    }


def verify_bidder(tender_path, bidder_documents_dir, output_path, scenario_id=None):
    """
    Verify bidder documents against tender requirements.
    """

    tender_data = load_json(tender_path)

    bidder_documents_dir = (
        Path(bidder_documents_dir) if bidder_documents_dir else None
    )

    requirements = extract_tender_requirements(tender_data)

    document_files = {
        "pan": "pan_extracted.json",
        "gst": "gst_extracted.json",
        "aadhaar": "aadhaar_extracted.json",
        "turnover": "turnover_extracted.json"
    }

    extracted_documents = {}

    for document_type, filename in document_files.items():
        path = bidder_documents_dir / filename if bidder_documents_dir else None

        if path and path.exists():
            extracted_documents[document_type] = load_json(path)

    requirement_results = []

    for requirement in requirements:
        document_type = requirement["document_type"]

        if document_type == "other":
            requirement_results.append({
                **requirement,
                "status": "MISSING",
                "message": "No bidder evidence for this requirement is included in the scenario dataset."
            })
            continue

        document = extracted_documents.get(document_type)

        if not document:
            requirement_results.append({
                **requirement,
                "status": "MISSING",
                "message": "Required document has not been submitted."
            })
            continue

        if not check_required_document_fields(document_type, document):
            requirement_results.append({
                **requirement,
                "status": "REQUIRES_REVIEW",
                "message": "The fields needed to check this requirement were not reliably extracted."
            })
            continue

        requirement_results.append({
            **requirement,
            "status": "SUBMITTED",
            "message": "Required fields were extracted and passed format checks; document authenticity was not verified."
        })

    consistency_checks = []
    required_document_types = {
        requirement["document_type"]
        for requirement in requirements
    }

    if (
        "pan" in required_document_types
        and "gst" in required_document_types
        and "pan" in extracted_documents
        and "gst" in extracted_documents
    ):
        consistency_checks.append(
            check_pan_gst_consistency(
                extracted_documents["pan"],
                extracted_documents["gst"]
            )
        )

    if (
        "turnover" in required_document_types
        and "gst" in required_document_types
        and "gst" in extracted_documents
        and "turnover" in extracted_documents
    ):
        consistency_checks.append(
            check_business_name_consistency(
                extracted_documents["gst"],
                extracted_documents["turnover"]
            )
        )

    missing_count = sum(
        result["status"] == "MISSING"
        for result in requirement_results
    )

    review_count = sum(
        result["status"] == "REQUIRES_REVIEW"
        for result in requirement_results
    )

    failed_checks = sum(
        result["status"] == "FAIL"
        for result in consistency_checks
    )

    review_checks = sum(
        result["status"] == "REQUIRES_REVIEW"
        for result in consistency_checks
    )

    if missing_count or failed_checks:
        final_status = "NON_COMPLIANT"

    elif review_count or review_checks:
        final_status = "REQUIRES_REVIEW"

    else:
        final_status = "COMPLIANT"

    result = {
        "scenario_id": scenario_id,
        "tender_file": Path(tender_path).name,
        "compliance_status": final_status,
        "summary": {
            "total_requirements": len(requirements),
            "missing_documents": missing_count,
            "documents_requiring_review": review_count,
            "failed_consistency_checks": failed_checks,
            "consistency_checks_requiring_review": review_checks
        },
        "document_requirements": requirement_results,
        "consistency_checks": consistency_checks,
        "authenticity_verified": False
    }

    if output_path:
        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)

        with output_path.open("w", encoding="utf-8") as file:
            json.dump(result, file, indent=4, ensure_ascii=False)

    return result


