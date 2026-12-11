import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="border-t bg-gray-50 text-gray-500 py-8 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-gray-900">Pinclouds</span>
          <span className="text-xs">CV Intelligence Platform</span>
        </div>
        <div className="flex items-center gap-6 text-sm">
          <Link href="/privacy" className="hover:text-gray-900 transition-colors">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-gray-900 transition-colors">
            Terms of Service
          </Link>
          <Link href="/compare" className="hover:text-gray-900 transition-colors">
            CV vs JD Match
          </Link>
        </div>
        <div className="text-xs text-gray-400">
          © {new Date().getFullYear()} Pinclouds. Recruiter-First CV Repository.
        </div>
      </div>
    </footer>
  );
}

