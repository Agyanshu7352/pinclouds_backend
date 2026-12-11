# Backend Services & Worker

This directory houses the backend components for the Pinclouds platform.

## Structure

- `worker/`: Standalone Python background processor for asynchronous CV text extraction, normalisation, and matching pipelines.
- `supabase/`: Database schemas, SQL migrations, pgvector configurations, and seed datasets.

## Creating your API / Backend Server

You can initialize your preferred backend framework in this directory (e.g., Express / NestJS / FastAPI / Go):

```bash
# Example if building a Node/Express backend:
cd backend
npm init -y
```

Or run the Python worker:
```bash
cd backend/worker
pip install -r requirements.txt
python -m app.main
```

