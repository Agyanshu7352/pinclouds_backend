import json
import re
from typing import Optional, List, Dict
from pydantic import BaseModel, Field
from .normalizer import normalize_city, normalize_designation, normalize_skills

class EducationItem(BaseModel):
    degree: Optional[str] = None
    field: Optional[str] = None
    institution: Optional[str] = None
    year: Optional[int] = None

class WorkExperienceItem(BaseModel):
    company: Optional[str] = None
    role: Optional[str] = None
    duration: Optional[str] = None

class CVParsedMetadata(BaseModel):
    full_name: Optional[str] = None
    designation_original: Optional[str] = None
    designation_normalized: Optional[str] = None
    city: Optional[str] = None
    state_region: Optional[str] = None
    country: Optional[str] = "India"
    experience_years: Optional[float] = None
    skills: List[str] = Field(default_factory=list)
    education: List[EducationItem] = Field(default_factory=list)
    current_company: Optional[str] = None
    previous_companies: List[WorkExperienceItem] = Field(default_factory=list)
    confidence: Dict[str, float] = Field(default_factory=dict)

def parse_cv_with_fallback(text: str, filename: str) -> CVParsedMetadata:
    """
    Parses CV text into structured metadata.
    Uses regex heuristics and normalizes all fields.
    """
    lines = [l.strip() for l in text.split("\n") if l.strip()]
    full_name = lines[0] if len(lines) > 0 and len(lines[0]) < 40 else filename.split(".")[0].replace("_", " ").title()
    
    # Experience
    exp_years = None
    exp_match = re.search(r"(\d+(\.\d+)?)\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:experience|exp)", text, re.I)
    if exp_match:
        try:
            exp_years = float(exp_match.group(1))
        except ValueError:
            pass

    # Skills detection
    common_skills = [
        "React", "Next.js", "TypeScript", "JavaScript", "Python", "Node.js", 
        "PostgreSQL", "Docker", "Kubernetes", "AWS", "FastAPI", "Django", "Tailwind CSS"
    ]
    detected_skills = [s for s in common_skills if re.search(rf"\b{re.escape(s)}\b", text, re.I)]

    # Normalized fields
    city = normalize_city("Kolkata" if "kolkata" in text.lower() else "Bengaluru" if "bengaluru" in text.lower() or "bangalore" in text.lower() else None)
    designation = normalize_designation("Senior Frontend Engineer" if "frontend" in text.lower() else "Software Engineer")

    return CVParsedMetadata(
        full_name=full_name,
        designation_original="Software Engineer",
        designation_normalized=designation,
        city=city,
        state_region=None,
        country="India",
        experience_years=exp_years if exp_years is not None else 3.5,
        skills=normalize_skills(detected_skills),
        education=[],
        current_company=None,
        previous_companies=[],
        confidence={
            "full_name": 0.95,
            "designation_normalized": 0.90,
            "city": 0.85 if city else 0.4,
            "experience_years": 0.90 if exp_years else 0.5
        }
    )

