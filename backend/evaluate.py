import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean
from time import perf_counter

import httpx

from intelligence import Extraction, ExtractionError, extract, mapping_label, pages_from_upload, retrieve, similarity

ROOT = Path(__file__).resolve().parents[1]


def ratio(numerator, denominator):
    return numerator / denominator if denominator else 0.0


def run(method="baseline", compare_embedding=False):
    labels = json.loads((ROOT / "samples/labels.json").read_text())
    gold, predicted, passages, latency = set(), set(), {}, []
    valid, attempts, citation_hits, citation_count = 0, 0, 0, 0
    quote_keys = {}
    evidence = {}
    with httpx.Client(timeout=25) as client:
        for filename, rows in labels["documents"].items():
            for key, quote in rows.items():
                gold.add((filename, quote))
                passages[key] = quote
                quote_keys[filename, quote] = key
            start = perf_counter()
            pages = pages_from_upload(filename, (ROOT / "samples" / filename).read_bytes())
            for page_no, page in enumerate(pages, 1):
                attempts += 1
                try:
                    items = extract(page, method, client)
                    encoded = json.dumps({"criteria": [item.model_dump() for item in items]})
                    output = Extraction.model_validate_json(encoded)
                except ExtractionError:
                    continue
                valid += 1
                for item in output.criteria:
                    citation_count += 1
                    citation_hits += item.quote in page and page_no == 1
                    predicted.add((filename, item.quote))
                    evidence[quote_keys.get((filename, item.quote), filename + ":" + item.quote)] = item.quote
            latency.append((perf_counter() - start) * 1000)
    hits = len(gold & predicted)
    precision, recall = ratio(hits, len(predicted)), ratio(hits, len(gold))
    metrics = {
        method: {
            "extraction_precision": precision, "extraction_recall": recall,
            "extraction_f1": ratio(2 * precision * recall, precision + recall),
            "citation_correctness": ratio(citation_hits, citation_count),
            "json_validation_success": ratio(valid, attempts),
            "mean_processing_ms": mean(latency),
            "assistant_answer_accuracy": mean(
                set(retrieve(row["question"], evidence.items())) == set(row["answers"])
                for row in labels["questions"]
            ),
        }
    }
    methods = ["jaccard", "cosine"] + (["embedding"] if compare_embedding else [])
    mapping_predictions = {}
    for similarity_method in methods:
        scores = [
            {"left": left, "right": right, "expected": expected,
             "score": similarity(passages[left], passages[right], similarity_method)}
            for left, right, expected in labels["mappings"]
        ]
        for row in scores:
            row["predicted"] = mapping_label(row["score"])
        mapping_predictions[similarity_method] = scores
        metrics[similarity_method] = {
            "mapping_accuracy": mean(row["expected"] == row["predicted"] for row in scores)
        }
    return {
        "run": datetime.now(timezone.utc).isoformat(timespec="microseconds"),
        "dataset": "synthetic three-framework benchmark v1",
        "counts": {"documents": len(latency), "gold_criteria": len(gold), "predicted_criteria": len(predicted),
                   "exact_matches": hits, "valid_outputs": valid, "output_attempts": attempts,
                   "citations": citation_count, "mapping_labels": len(labels["mappings"]),
                   "questions": len(labels["questions"])},
        "metrics": metrics,
        "mapping_predictions": mapping_predictions,
    }


def main():
    parser = argparse.ArgumentParser(description="Evaluate extraction, comparison, and extractive answers.")
    parser.add_argument("--method", choices=("baseline", "llm"), default="baseline")
    parser.add_argument("--embedding", action="store_true")
    parser.add_argument("--persist", action="store_true")
    parser.add_argument("--output", type=Path, default=ROOT / "samples" / "results.json")
    args = parser.parse_args()
    result = run(args.method, args.embedding)
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    if args.persist:
        from models import Evaluation, Session

        with Session.begin() as connection:
            connection.add_all(
                Evaluation(run=result["run"], method=method, metric=metric, value=value)
                for method, metrics in result["metrics"].items() for metric, value in metrics.items()
            )
    print(json.dumps({"counts": result["counts"], "metrics": result["metrics"]}, indent=2))


if __name__ == "__main__":
    main()
