import { ApiStatus } from './status';
import { DemoButton } from './demo-button';

export default function Home() {
  return (
    <main className="mx-auto max-w-7xl px-6 py-7 sm:px-10">
      <div className="flex justify-end">
        <ApiStatus />
      </div>
      <section className="max-w-4xl py-16 sm:py-24">
        <h1 className="max-w-3xl text-5xl leading-[1.04] font-semibold tracking-tight sm:text-7xl">
          Agents that ask{' '}
          <span className="text-emerald-300">before they act.</span>
        </h1>
        <p className="mt-7 max-w-xl text-lg leading-relaxed text-[#adbcb4]">
          A personal AI assistant for untrusted inboxes, with action previews
          and human approval.
        </p>
        <div className="mt-8">
          <DemoButton />
        </div>
      </section>
    </main>
  );
}
