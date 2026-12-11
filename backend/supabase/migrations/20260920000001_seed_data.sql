-- Pinclouds CV Intelligence Platform
-- Migration: 20260920000001_seed_data.sql
-- Description: Seed initial demo company and sample searchable CV records

-- 1. Insert default demo company
INSERT INTO public.companies (id, name, status)
VALUES ('00000000-0000-0000-0000-000000000001', 'Acme Recruiting Partners', 'active')
ON CONFLICT (id) DO NOTHING;

-- 2. Insert sample normalized CVs for immediate recruiter testing
INSERT INTO public.cvs (
    id,
    file_storage_path,
    original_file_name,
    mime_type,
    file_size_bytes,
    full_name,
    designation_original,
    designation_normalized,
    city,
    state_region,
    country,
    experience_years,
    skills,
    education,
    current_company,
    previous_companies,
    extracted_text,
    processing_status,
    parser_confidence,
    source
) VALUES 
(
    '11111111-1111-1111-1111-111111111101',
    'cvs/demo_rahul_sharma.pdf',
    'Rahul_Sharma_Resume.pdf',
    'application/pdf',
    145200,
    'Rahul Sharma',
    'Senior Frontend Engineer',
    'Software Engineer',
    'Kolkata',
    'West Bengal',
    'India',
    4.5,
    ARRAY['React', 'Next.js', 'TypeScript', 'Node.js', 'Tailwind CSS', 'Redux'],
    '[{"degree": "B.Tech", "field": "Computer Science", "institution": "Jadavpur University", "year": 2021}]'::JSONB,
    'TechCorp Global',
    '[{"company": "InnoSoft Labs", "role": "Frontend Developer", "duration": "2 years"}]'::JSONB,
    'Rahul Sharma - Senior Frontend Engineer. 4.5 years of experience building high-scale React, Next.js, and TypeScript web applications. Proficient in modern frontend architecture, state management, and performance optimization.',
    'completed',
    '{"full_name": 0.99, "designation_normalized": 0.95, "city": 0.94, "experience_years": 0.92}'::JSONB,
    'admin_single'
),
(
    '11111111-1111-1111-1111-111111111102',
    'cvs/demo_priya_patel.pdf',
    'Priya_Patel_FullStack.pdf',
    'application/pdf',
    168400,
    'Priya Patel',
    'Full Stack Developer',
    'Software Engineer',
    'Bengaluru',
    'Karnataka',
    'India',
    6.0,
    ARRAY['Python', 'Django', 'FastAPI', 'PostgreSQL', 'React', 'Docker', 'AWS'],
    '[{"degree": "M.Tech", "field": "Software Engineering", "institution": "IIIT Bangalore", "year": 2019}]'::JSONB,
    'CloudScale Systems',
    '[{"company": "DataBridge", "role": "Backend Engineer", "duration": "3 years"}]'::JSONB,
    'Priya Patel - Full Stack Developer with 6 years experience in Python, FastAPI, Django, PostgreSQL, and React. Experienced in building microservices and cloud deployments on AWS.',
    'completed',
    '{"full_name": 0.98, "designation_normalized": 0.96, "city": 0.95, "experience_years": 0.95}'::JSONB,
    'admin_bulk'
),
(
    '11111111-1111-1111-1111-111111111103',
    'cvs/demo_amit_verma.pdf',
    'Amit_Verma_DevOps.pdf',
    'application/pdf',
    132000,
    'Amit Verma',
    'Lead DevOps Engineer',
    'DevOps Engineer',
    'Gurugram',
    'Haryana',
    'India',
    8.0,
    ARRAY['Kubernetes', 'Docker', 'Terraform', 'CI/CD', 'AWS', 'GCP', 'Linux', 'Python'],
    '[{"degree": "B.E.", "field": "Information Technology", "institution": "Delhi University", "year": 2017}]'::JSONB,
    'FinTech Solutions',
    '[{"company": "InfraSys", "role": "Cloud Infrastructure Engineer", "duration": "4 years"}]'::JSONB,
    'Amit Verma - Lead DevOps & Cloud Infrastructure Engineer with 8 years of experience. Specializing in Kubernetes cluster orchestration, Terraform IaC, AWS cloud security, and automated GitOps pipelines.',
    'completed',
    '{"full_name": 0.99, "designation_normalized": 0.98, "city": 0.92, "experience_years": 0.97}'::JSONB,
    'admin_bulk'
),
(
    '11111111-1111-1111-1111-111111111104',
    'cvs/demo_ananya_das.pdf',
    'Ananya_Das_AI_ML.pdf',
    'application/pdf',
    182000,
    'Ananya Das',
    'Machine Learning Engineer',
    'Data Scientist',
    'Kolkata',
    'West Bengal',
    'India',
    3.0,
    ARRAY['Python', 'PyTorch', 'TensorFlow', 'LLMs', 'NLP', 'Scikit-learn', 'Pandas', 'SQL'],
    '[{"degree": "B.Tech", "field": "Artificial Intelligence", "institution": "IIT Kharagpur", "year": 2022}]'::JSONB,
    'NeuralAI Works',
    '[{"company": "DataMinds", "role": "AI Research Intern", "duration": "1 year"}]'::JSONB,
    'Ananya Das - Machine Learning Engineer specializing in NLP, Large Language Models, PyTorch, and generative AI pipelines with 3 years of industry experience.',
    'completed',
    '{"full_name": 0.99, "designation_normalized": 0.91, "city": 0.96, "experience_years": 0.89}'::JSONB,
    'admin_bulk'
)
ON CONFLICT (id) DO NOTHING;

