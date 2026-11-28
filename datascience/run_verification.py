import json
from pathlib import Path

from src.bidder_verification import verify_bidder


PROJECT_ROOT = Path(__file__).resolve().parent
DATA_ROOT = PROJECT_ROOT / "data"
PROCESSED_ROOT = DATA_ROOT / "processed"


def run_all_scenarios():
    manifest_path = DATA_ROOT / "scenarios.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    results_dir = PROCESSED_ROOT / "verification_results"
    results_dir.mkdir(parents=True, exist_ok=True)

    outcomes = []
    for scenario in manifest["scenarios"]:
        tender_path = PROCESSED_ROOT / scenario["tender_file"]
        bidder_documents_dir = scenario["bidder_documents_dir"]
        if bidder_documents_dir:
            bidder_documents_dir = PROCESSED_ROOT / bidder_documents_dir

        output_path = results_dir / f"{scenario['scenario_id']}.json"
        result = verify_bidder(
            tender_path=tender_path,
            bidder_documents_dir=bidder_documents_dir,
            output_path=output_path,
            scenario_id=scenario["scenario_id"],
        )

        expected = scenario["expected_status"]
        matched = result["compliance_status"] == expected
        outcomes.append({
            "scenario_id": scenario["scenario_id"],
            "expected_status": expected,
            "actual_status": result["compliance_status"],
            "matched": matched,
            "result_file": str(output_path.relative_to(PROJECT_ROOT)),
        })

    summary = {
        "total_scenarios": len(outcomes),
        "matched_expected_status": sum(item["matched"] for item in outcomes),
        "all_expected_statuses_matched": all(item["matched"] for item in outcomes),
        "scenarios": outcomes,
    }
    summary_path = results_dir / "summary.json"
    summary_path.write_text(
        json.dumps(summary, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    for item in outcomes:
        marker = "PASS" if item["matched"] else "MISMATCH"
        print(
            f"{marker}: {item['scenario_id']} -> {item['actual_status']} "
            f"(expected {item['expected_status']})"
        )
    print(f"Summary saved to: {summary_path}")

    if not summary["all_expected_statuses_matched"]:
        raise SystemExit(1)
    return summary


if __name__ == "__main__":
    run_all_scenarios()
