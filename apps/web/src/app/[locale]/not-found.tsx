import { ShieldAlert } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default function LocaleNotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-4 text-center">
      <ShieldAlert className="mb-4 h-10 w-10 text-teal-700" aria-hidden="true" />
      <h1 className="text-2xl font-bold text-slate-900">Page not found</h1>
      <p className="mt-2 text-sm text-slate-600">
        The requested SafeHer page could not be found.
      </p>
      <Link href="/" className={buttonVariants({ variant: 'primary', className: 'mt-6' })}>
        Return Home
      </Link>
    </main>
  );
}
