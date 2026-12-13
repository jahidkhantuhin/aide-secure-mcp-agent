import { sessionRequest } from '@/lib/session-api';
import { ConnectGoogle } from './connect-google';
import { RefreshConnections } from './refresh-connections';

const services = [
  {
    id: 'calendar',
    name: 'Google Calendar',
    description: 'Read timed events from your primary calendar.',
    flag: 'AIDE_GOOGLE_CALENDAR_ENABLED',
  },
  {
    id: 'gmail',
    name: 'Gmail',
    description: 'Search your inbox and read messages.',
    flag: 'AIDE_GOOGLE_GMAIL_ENABLED',
  },
] as const;

const states = {
  connected: {
    label: 'Connected',
    classes: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200',
  },
  'not-connected': {
    label: 'Not connected',
    classes: 'border-slate-400/25 bg-slate-400/10 text-slate-200',
  },
  reconnect: {
    label: 'Reconnect needed',
    classes: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  },
  unavailable: {
    label: 'Status unavailable',
    classes: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  },
  disabled: {
    label: 'Disabled',
    classes: 'border-slate-400/25 bg-slate-400/10 text-slate-200',
  },
};

async function getState(service: (typeof services)[number]) {
  if (
    process.env.SANDBOX_PUBLIC === 'true' ||
    process.env[service.flag] !== 'true'
  )
    return 'disabled';
  const response = await sessionRequest(
    service.id === 'calendar'
      ? '/api/google/calendar/status'
      : '/api/google/gmail/status',
  );
  const payload = response?.ok ? await response.json().catch(() => null) : null;
  switch (payload?.state) {
    case 'connected':
      return 'connected';
    case 'not-connected':
      return 'not-connected';
    case 'reconnect':
      return 'reconnect';
    default:
      return 'unavailable';
  }
}

export async function GoogleConnections({
  result,
}: {
  result: { calendar?: string; gmail?: string };
}) {
  const current = await Promise.all(services.map(getState));
  return (
    <section
      aria-labelledby="google-connections"
      className="my-8 rounded-2xl border border-[#33483f] bg-[#131e19] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="google-connections" className="text-xl font-semibold">
          Google connections
        </h2>
        {current.some((state) => state !== 'disabled') && (
          <RefreshConnections />
        )}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {services.map((service, index) => {
          const state = current[index];
          const badge = states[state];
          const failed = result[service.id] === 'not-connected';
          return (
            <article
              key={service.id}
              aria-labelledby={'google-' + service.id}
              className="flex min-w-0 flex-col gap-3 rounded-xl border border-[#3a4d43] bg-[#192720] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <h3 id={'google-' + service.id} className="font-semibold">
                  {service.name}
                </h3>
                <span
                  className={
                    'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ' +
                    badge.classes
                  }
                >
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-current"
                  />
                  {badge.label}
                </span>
              </div>
              <p className="text-sm text-[#b7c9bd]">{service.description}</p>
              {failed && (
                <p role="alert" className="text-sm text-rose-200">
                  Google consent did not complete. You can try again.
                </p>
              )}
              {state === 'unavailable' && (
                <p className="text-sm text-[#b7c9bd]">
                  Aide could not verify access. Refresh to try again.
                </p>
              )}
              {state === 'disabled' ? (
                <p className="mt-auto text-sm text-[#b7c9bd]">
                  Enable this integration in your local Aide settings.
                </p>
              ) : (
                <div className="mt-auto">
                  <ConnectGoogle
                    service={service.id}
                    label={
                      (state === 'connected' || state === 'reconnect'
                        ? 'Reconnect '
                        : 'Connect ') + service.name
                    }
                  />
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
