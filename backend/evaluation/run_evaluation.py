import argparse
import asyncio
import json
from pathlib import Path
import sys

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.schemas.resume import ContactInfo, GitHubRepoMatch, ResumeSchema
from app.services.ats_scorer import score_resume_against_jd


SAMPLE_CASES = [
    {
        "name": "backend_python",
        "job_description": "Backend engineer required: Python, FastAPI, PostgreSQL, Docker.",
        "resume": ResumeSchema(
            contact=ContactInfo(full_name="Evaluation Candidate"),
            summary="Backend engineer with Python and FastAPI experience.",
            skills=["Python", "FastAPI", "PostgreSQL"],
            experience=[],
            projects=[],
        ),
        "expected_required": {"Python", "FastAPI", "PostgreSQL"},
    },
]


async def evaluate(output_path: Path) -> dict:
    results = []
    for case in SAMPLE_CASES:
        analysis = await score_resume_against_jd(
            resume=case["resume"],
            job_description=case["job_description"],
            github_repos=[
                GitHubRepoMatch(
                    repo_full_name="candidate/docker-service",
                    name="docker-service",
                    html_url="https://github.com/candidate/docker-service",
                    detected_stack=["Docker"],
                    relevance_score=75,
                )
            ],
        )
        matched = set(analysis.matched_keywords)
        expected = case["expected_required"]
        precision = len(matched & expected) / len(matched) if matched else 0.0
        recall = len(matched & expected) / len(expected) if expected else 0.0
        results.append({
            "name": case["name"],
            "overall_score": analysis.overall_score,
            "required_skill_match_percent": analysis.required_skill_match_percent,
            "skill_precision": round(precision, 4),
            "skill_recall": round(recall, 4),
            "methodology_version": analysis.methodology_version,
        })
    report = {"case_count": len(results), "results": results}
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="evaluation_report.json")
    args = parser.parse_args()
    report = asyncio.run(evaluate(Path(args.output)))
    print(json.dumps(report, indent=2))
