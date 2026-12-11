# Controlled dictionaries for normalizer
CITY_MAP = {
    "calcutta": "Kolkata",
    "kolkata": "Kolkata",
    "bombay": "Mumbai",
    "mumbai": "Mumbai",
    "bangalore": "Bengaluru",
    "bengaluru": "Bengaluru",
    "madras": "Chennai",
    "chennai": "Chennai",
    "gurgaon": "Gurugram",
    "gurugram": "Gurugram",
    "delhi": "New Delhi",
    "new delhi": "New Delhi",
    "hyderabad": "Hyderabad",
    "pune": "Pune",
    "noida": "Noida"
}

TITLE_MAP = {
    "frontend developer": "Software Engineer",
    "frontend engineer": "Software Engineer",
    "backend developer": "Software Engineer",
    "backend engineer": "Software Engineer",
    "full stack developer": "Software Engineer",
    "fullstack engineer": "Software Engineer",
    "software engineer": "Software Engineer",
    "sde": "Software Engineer",
    "devops engineer": "DevOps Engineer",
    "cloud engineer": "DevOps Engineer",
    "data scientist": "Data Scientist",
    "ml engineer": "Data Scientist",
    "qa engineer": "QA Engineer"
}

def normalize_city(raw_city: str | None) -> str | None:
    if not raw_city:
        return None
    cleaned = raw_city.strip().lower()
    return CITY_MAP.get(cleaned, raw_city.strip().title())

def normalize_designation(raw_title: str | None) -> str:
    if not raw_title:
        return "Software Engineer"
    cleaned = raw_title.strip().lower()
    return TITLE_MAP.get(cleaned, raw_title.strip())

def normalize_skills(raw_skills: list[str] | None) -> list[str]:
    if not raw_skills:
        return []
    skill_set = set()
    for s in raw_skills:
        if not s:
            continue
        cleaned = s.strip()
        if len(cleaned) > 1:
            skill_set.add(cleaned)
    return sorted(list(skill_set))

