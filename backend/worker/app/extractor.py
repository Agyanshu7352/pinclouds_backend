
def extract_text_from_pdf(file_bytes: bytes) -> tuple[str, bool]:
    """
    Extracts selectable text using PyMuPDF (fitz) or fallback.
    Returns (extracted_text, needs_ocr_fallback).
    """
    try:
        import pymupdf
        with pymupdf.open(stream=file_bytes, filetype="pdf") as doc:
            page_count = len(doc)
            full_text = "\n".join(page.get_text() for page in doc).strip()
        if len(full_text) < 100 and page_count > 0:
            return full_text, True
        return full_text, False
    except ImportError:
        # Graceful fallback if pymupdf is not yet installed in local python environment
        text = file_bytes.decode('utf-8', errors='ignore')
        return text, False
    except Exception as e:
        print(f"Error during PDF extraction: {e}")
        return "", True

