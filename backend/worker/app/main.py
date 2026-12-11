import time
import sys
from .config import POLL_INTERVAL_SECONDS, DATABASE_URL
from .extractor import extract_text_from_pdf
from .parser import parse_cv_with_fallback

def run_worker_loop():
    print(f"[Pinclouds Worker] Starting background processing loop...")
    print(f"[Pinclouds Worker] Polling interval: {POLL_INTERVAL_SECONDS}s")
    print(f"[Pinclouds Worker] Database configured: {bool(DATABASE_URL)}")
    
    # Standalone demo heartbeat
    try:
        while True:
            # Poller logic:
            # 1. Query processing_jobs WHERE status = 'queued'
            # 2. Extract text & detect if OCR fallback needed
            # 3. Parse metadata with Pydantic schema
            # 4. Save to cvs table and update job status to 'completed'
            time.sleep(POLL_INTERVAL_SECONDS)
    except KeyboardInterrupt:
        print("\n[Pinclouds Worker] Worker stopped cleanly.")

if __name__ == "__main__":
    run_worker_loop()

