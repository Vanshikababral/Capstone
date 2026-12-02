import sys
from pathlib import Path

from django.conf import settings

from compliance.verification import identify_document_types
from .utils import extract_text_from_pdf


def _ensure_datascience_paths():
    repo_root = Path(settings.BASE_DIR).parent
    for path in (repo_root / "datascience", repo_root / "datascience" / "src"):
        path_str = str(path)
        if path.exists() and path_str not in sys.path:
            sys.path.insert(0, path_str)


def _normalize_source_pages(raw_pages):
    if not isinstance(raw_pages, list):
        return []
    return [
        page
        for page in raw_pages
        if isinstance(page, int) and not isinstance(page, bool) and page > 0
    ]


def _detect_bid_document_type(file_path, context, extracted_text=""):
    requirement = context.get("requirement") or {}
    req_doc_type = str(requirement.get("document_type") or "").upper().strip()
    if req_doc_type in {"PAN", "AADHAAR", "GST", "TURNOVER"}:
        return req_doc_type

    detected = identify_document_types(
        requirement.get("title"),
        requirement.get("description"),
        context.get("title"),
        context.get("original_filename"),
        context.get("document_type"),
        Path(file_path).name,
    )
    if detected:
        return detected[0]

    if extracted_text:
        text_detected = identify_document_types(extracted_text)
        if text_detected:
            return text_detected[0]

    return None


def _text_only_response(file_path, context, document_type="", note=""):
    suffix = Path(file_path).suffix.lower()
    extracted_text = extract_text_from_pdf(file_path) if suffix == ".pdf" else ""
    validation = {"authenticity_verified": False}
    if note:
        validation["note"] = note

    return {
        "extracted_text": extracted_text,
        "extraction_result": {
            "document_type": document_type or str(context.get("document_type") or ""),
            "extracted_fields": {},
            "validation": validation,
            "missing_fields": [],
            "extraction_status": "TEXT_ONLY" if extracted_text else "REQUIRES_REVIEW",
            "source_pages": [],
        },
    }


def _extract_tender_document(file_path, context):
    if Path(file_path).suffix.lower() != ".pdf":
        return _text_only_response(file_path, context)

    _ensure_datascience_paths()
    extracted_text = extract_text_from_pdf(file_path)

    try:
        from cover_details_extractor import extract_cover_details

        raw = extract_cover_details(file_path)
    except Exception as exc:
        return _text_only_response(
            file_path,
            context,
            document_type="TENDER_PDF",
            note=f"Cover details extraction skipped: {exc}",
        )

    covers = raw.get("covers", []) if isinstance(raw, dict) else []
    source_pages = sorted(
        {
            doc.get("source_page")
            for cover in covers
            for doc in cover.get("documents", [])
            if isinstance(doc.get("source_page"), int)
            and not isinstance(doc.get("source_page"), bool)
            and doc.get("source_page") > 0
        }
    )
    return {
        "extracted_text": extracted_text,
        "extraction_result": {
            "document_type": "TENDER_COVER_DETAILS",
            "extracted_fields": {
                "file_name": raw.get("file_name", Path(file_path).name),
                "covers": covers,
            },
            "validation": {
                "covers_extracted": bool(covers),
                "authenticity_verified": False,
            },
            "missing_fields": [] if covers else ["covers"],
            "extraction_status": "EXTRACTED" if covers else "REQUIRES_REVIEW",
            "source_pages": source_pages,
        },
    }


def _extract_bid_document(file_path, context):
    suffix = Path(file_path).suffix.lower()
    if suffix != ".pdf":
        return _text_only_response(file_path, context)

    extracted_text = extract_text_from_pdf(file_path)
    doc_type = _detect_bid_document_type(file_path, context, extracted_text)
    if not doc_type:
        return _text_only_response(file_path, context)

    _ensure_datascience_paths()
    from aadhar_extractor import extract_aadhaar_details
    from gst_extractor import extract_gst_details
    from pan_extractor import extract_pan_details
    from turnover_extractor import extract_turnover_details

    extractors = {
        "PAN": extract_pan_details,
        "AADHAAR": extract_aadhaar_details,
        "GST": extract_gst_details,
        "TURNOVER": extract_turnover_details,
    }
    extractor = extractors.get(doc_type)
    if not extractor:
        return _text_only_response(file_path, context, document_type=doc_type)

    try:
        raw = extractor(file_path)
    except Exception as exc:
        return _text_only_response(
            file_path,
            context,
            document_type=doc_type,
            note=f"Data science extractor fallback: {exc}",
        )

    return {
        "extracted_text": extracted_text,
        "extraction_result": {
            "document_type": str(raw.get("document_type") or doc_type),
            "extracted_fields": raw.get("extracted_fields", {}),
            "validation": raw.get("validation", {}),
            "missing_fields": raw.get("missing_fields", []),
            "extraction_status": str(raw.get("extraction_status") or "REQUIRES_REVIEW"),
            "source_pages": _normalize_source_pages(raw.get("source_pages")),
        },
    }


def extract(file_path, context):
    """Bridge BidSentinel document processing to the datascience extractors."""
    document_kind = (context or {}).get("document_kind", "bid")
    if document_kind == "tender":
        return _extract_tender_document(file_path, context or {})
    return _extract_bid_document(file_path, context or {})
