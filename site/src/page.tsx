import {
  ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, ChatCircleTextIcon, CheckIcon, CopyIcon,
} from "@phosphor-icons/react/ssr";
import { FeedbackToolbar, type FeedbackRecord } from "@melvynx/ai-feedback";
import { describeFeedback } from "@melvynx/ai-feedback/agent";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Copy } from "./copy";
import { createDemoStore, dockToolbar, HERO_NOTE, startComment } from "./demo-store";
import agentCommands from "./snippets/agent/commands.sh?code";
import agentRoute from "./snippets/agent/route.ts?code";
import agentSetupApi from "./snippets/agent/setup-api.sh?code";
import agentSetupConvex from "./snippets/agent/setup-convex.sh?code";
import apiAdapter from "./snippets/api-adapter.ts?code";
import feedbackConvex from "./snippets/app/feedback-convex.tsx?code";
import feedbackLocal from "./snippets/app/feedback-local.tsx?code";
import convexFunctions from "./snippets/convex/aiFeedback.ts?code";
import convexHttp from "./snippets/convex/http.ts?code";
import convexSchema from "./snippets/convex/schema.ts?code";
import localAdapter from "./snippets/local-adapter.ts?code";

type Backend = "convex" | "api";

const INSTALL = "npm install @melvynx/ai-feedback motion";
const NPM = "https://www.npmjs.com/package/@melvynx/ai-feedback";
const WRAP = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const H2 = "font-display text-4xl leading-[1.05] font-semibold tracking-[-0.025em] sm:text-5xl";
const LEAD = "text-lg leading-relaxed text-soft";

/** A comment bubble drawn in one pen stroke. Same path as public/favicon.svg. */
function Logo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-8 fill-none stroke-pin" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 14.5C22.5 11.6 41.5 10.8 41.5 24.5C41.5 33.6 33 38.5 24 38.5C22 38.5 20 38.2 18.2 37.7L8 43.5L10.6 33.3C7.3 30.6 5.2 27 5.2 23C5.2 12.5 16.5 5.2 34 5" />
    </svg>
  );
}

function CopyButton(props: { text: string; label: string; done: string; showLabel?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const label = copied ? props.done : props.label;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => void navigator.clipboard.writeText(props.text).then(() => setCopied(true), () => {})}
      className={`inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-medium transition-[background-color,scale] duration-150 active:scale-[0.96] ${props.className ?? "text-zinc-300 hover:bg-white/10 hover:text-white"}`}
    >
      {copied ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
      {props.showLabel ? label : null}
    </button>
  );
}

function CommentButton(props: { children: ReactNode; className: string }) {
  return (
    <button
      type="button"
      onClick={startComment}
      className={`inline-flex min-h-13 items-center gap-2.5 rounded-full px-7 text-lg font-semibold transition-[background-color,scale] duration-150 active:scale-[0.96] ${props.className}`}
    >
      <ChatCircleTextIcon size={22} />
      {props.children}
    </button>
  );
}

function Code(props: { file: string; code: { raw: string; html: string }; copy: Copy }) {
  return (
    <figure className="min-w-0 overflow-hidden rounded-3xl bg-code text-zinc-100">
      <figcaption className="flex items-center justify-between gap-3 pt-2 pr-2 pl-5 font-mono text-[13px] text-zinc-400">
        {props.file}
        <CopyButton text={props.code.raw} label={props.copy.tutorial.copy} done={props.copy.copied} />
      </figcaption>
      <div
        className="[&_pre]:max-h-[26rem] [&_pre]:overflow-auto [&_pre]:px-5 [&_pre]:pt-1 [&_pre]:pb-5 [&_pre]:font-mono [&_pre]:text-[13px] [&_pre]:leading-6"
        dangerouslySetInnerHTML={{ __html: props.code.html }}
      />
    </figure>
  );
}

function CommandLine(props: { id?: string; text: string; label: string; done: string }) {
  return (
    <div id={props.id} className="flex max-w-full items-center gap-2 rounded-3xl bg-code py-1 pr-1 pl-5 text-zinc-100">
      <code className="min-w-0 flex-1 py-2.5 font-mono text-[13px] leading-relaxed break-words">{props.text}</code>
      <CopyButton text={props.text} label={props.label} done={props.done} />
    </div>
  );
}

function Rows(props: { title: string; head: Copy["docs"]["head"]; rows: string[][] }) {
  const words: Record<string, string> = { "!": props.head.required, "-": props.head.none, "+": props.head.builtin };
  const withDefault = props.rows[0].length === 3;
  const columns = withDefault ? "md:grid-cols-[11rem_13rem_1fr]" : "md:grid-cols-[20rem_1fr]";
  return (
    <section>
      <h3 className="text-2xl font-semibold tracking-[-0.015em]">{props.title}</h3>
      <dl className="mt-5 divide-y divide-line border-y border-line">
        {props.rows.map((row) => (
          <div key={row[0]} className={`grid gap-x-6 gap-y-1 py-3.5 ${columns}`}>
            <dt className="font-mono text-sm leading-6 font-medium break-words">{row[0]}</dt>
            {withDefault ? (
              <dd className="text-sm leading-6 text-soft">
                {row[1] === "!" ? null : <span className="md:sr-only">{props.head.def}{"\u00a0"}: </span>}
                {words[row[1]] ?? <code className="font-mono text-[13px]">{row[1]}</code>}
              </dd>
            ) : null}
            <dd className="leading-6">{row.at(-1)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Step(props: { number: number; id?: string; text: string[]; children?: ReactNode }) {
  return (
    <li id={props.id} className="grid gap-x-14 gap-y-6 border-t border-line py-10 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <div>
        <h3 className="flex items-start gap-3.5 text-2xl leading-tight font-semibold tracking-[-0.015em]">
          <span className="grid size-8 shrink-0 place-items-center rounded-full rounded-bl-none bg-pin font-sans text-sm font-bold text-white tabular-nums">
            {props.number}
          </span>
          <span className="pt-0.5">{props.text[0]}</span>
        </h3>
        <p className="mt-3 leading-relaxed text-soft">{props.text[1]}</p>
      </div>
      {props.children ? <div className="grid min-w-0 content-start gap-4">{props.children}</div> : null}
    </li>
  );
}

/** What the live panel shows: the note exactly as the agent's `list` command prints it. */
const describe = (note: FeedbackRecord) => JSON.stringify(describeFeedback(note), null, 2);

/** One choice shared by two steps, so a click can also resize the step above: the clicked tab stays put. */
function BackendTabs(props: { copy: Copy["tutorial"]["tabs"]; value: Backend; onChange: (backend: Backend) => void }) {
  return (
    <div role="group" aria-label={props.copy.label} className="flex w-fit gap-1 rounded-full bg-paper p-1">
      {(["convex", "api"] as const).map((tab) => (
        <button
          key={tab}
          type="button"
          aria-pressed={props.value === tab}
          onClick={({ currentTarget }) => {
            const before = currentTarget.getBoundingClientRect().top;
            flushSync(() => props.onChange(tab));
            window.scrollBy({ top: currentTarget.getBoundingClientRect().top - before, behavior: "instant" });
          }}
          className={`min-h-11 rounded-full px-5 font-medium transition-colors duration-150 ${props.value === tab ? "bg-ink text-white" : "text-soft hover:text-ink"}`}
        >
          {props.copy[tab]}
        </button>
      ))}
    </div>
  );
}

export function Page({ copy }: { copy: Copy }) {
  const store = useRef<ReturnType<typeof createDemoStore> | null>(null);
  const [ready, setReady] = useState(false);
  const [wide, setWide] = useState(false);
  const [note, setNote] = useState<FeedbackRecord | null>(null);
  const [cardNotes, setCardNotes] = useState(0);
  const [backend, setBackend] = useState<Backend>("convex");

  useEffect(() => {
    const demo = createDemoStore(copy, copy.path);
    store.current = demo;
    const refresh = () => {
      setNote(demo.latest());
      setCardNotes(demo.countOn("#demo-card"));
    };
    refresh();
    const stop = demo.onChange(refresh);
    // Sample drawings are measured on the page, so wait for the real font.
    let alive = true;
    const loaded = new Promise((resolve) =>
      document.readyState === "complete" ? resolve(null) : window.addEventListener("load", resolve, { once: true }),
    );
    void Promise.all([document.fonts.ready, loaded]).then(() => {
      if (!alive) return;
      // A reload in the middle of the page must stay there.
      setWide(window.innerWidth >= 1100 && window.scrollY < 100 && !window.location.hash);
      setReady(true);
    });
    return () => {
      alive = false;
      stop();
    };
  }, [copy]);

  const { hero, play, agent, control, tutorial, docs, faq } = copy;
  const pad = [
    ["Up", ArrowUpIcon, "col-start-2"],
    ["Left", ArrowLeftIcon, "col-start-1 row-start-2"],
    ["Right", ArrowRightIcon, "col-start-3 row-start-2"],
    ["Down", ArrowDownIcon, "col-start-2 row-start-3"],
  ] as const;

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-4">{copy.skip}</a>
      <header className={`${WRAP} flex items-center justify-between gap-4 py-5`}>
        <a href={copy.lang === "fr" ? "/fr/" : "/"} className="flex min-h-11 items-center gap-2.5 font-display text-lg font-semibold tracking-[0.01em]">
          <Logo />
          AI Feedback
        </a>
        <nav aria-label={copy.nav.label} className="flex items-center gap-5 text-[15px] font-medium sm:gap-7 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:hover:text-pin">
          <a href="#tutorial" className="max-sm:hidden!">{copy.nav.tutorial}</a>
          <a href="#docs" className="max-sm:hidden!">{copy.nav.docs}</a>
          <a href={copy.other.href} hrefLang={copy.other.lang} lang={copy.other.lang}>{copy.other.label}</a>
        </nav>
      </header>

      <main id="main">
        <section className={`${WRAP} pt-12 pb-24 sm:pt-14 lg:pb-32`}>
          <h1 className="max-w-[11.5ch] font-display text-[clamp(3.1rem,8.4vw,6.75rem)] max-[360px]:text-[2.7rem] leading-[0.95] font-semibold tracking-[-0.015em]">
            <span id="hero-word" className="mb-[0.2em] block w-fit tracking-[0.012em]">{hero.word}</span> {hero.after}
          </h1>
          <div className="mt-12 grid items-start gap-x-14 gap-y-9 lg:grid-cols-[minmax(0,1fr)_26rem]">
            <div>
              <p className="max-w-[36rem] text-xl leading-relaxed text-soft">{hero.sub}</p>
              <CommentButton className="mt-8 bg-pin text-white hover:bg-[#6d14e6]">{hero.cta}</CommentButton>
            </div>
            <div className="grid gap-3.5 lg:pt-1.5">
              <CommandLine id="install" text={INSTALL} label={hero.copy} done={copy.copied} />
              <p className="px-5 text-[15px] leading-relaxed text-soft">{hero.live}</p>
            </div>
          </div>
        </section>

        <section className="bg-pin text-white [&_:focus-visible]:outline-white">
          <div className={`${WRAP} grid items-center gap-x-16 gap-y-14 py-20 lg:grid-cols-[1fr_25rem] lg:py-28`}>
            <div>
              <h2 className={`${H2} max-w-[15ch] sm:text-6xl`}>{play.title}</h2>
              <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-violet-50">{play.text}</p>
              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
                <CommentButton className="bg-white text-ink hover:bg-violet-100">{play.cta}</CommentButton>
                <p role="status" className="tabular-nums">{cardNotes ? play.count(cardNotes) : null}</p>
              </div>
              <div className="mt-6 flex flex-wrap items-start gap-x-8">
                <details className="group">
                  <summary className="flex min-h-11 items-center font-medium underline decoration-violet-300 underline-offset-4">{play.reveal}</summary>
                  <ul className="mt-2 max-w-[30rem] list-disc space-y-1.5 pl-5">
                    {play.answers.map((answer) => <li key={answer}>{answer}</li>)}
                  </ul>
                </details>
                {cardNotes ? (
                  <button type="button" onClick={() => store.current?.reset()} className="min-h-11 font-medium underline decoration-violet-300 underline-offset-4">
                    {play.reset}
                  </button>
                ) : null}
              </div>
            </div>
            <div id="demo-card" className="rounded-[2rem] bg-white p-8 text-ink shadow-[0_30px_60px_-20px_rgb(35_0_90/0.55)]">
              <p id="card-name" className="font-display text-xl font-semibold">{play.card.name}</p>
              <p id="card-price" className="mt-3 flex items-baseline gap-2">
                <span className="font-display text-6xl font-semibold tracking-[-0.04em]">{play.card.price}</span>
                <span className="text-soft">{play.card.per}</span>
              </p>
              <ul className="mt-7 space-y-3.5 text-lg">
                {play.card.items.map((item, index) => (
                  <li key={item} id={`card-item-${index + 1}`} className={`flex items-center gap-3 ${index === 2 ? "translate-x-5" : ""}`}>
                    <CheckIcon size={20} weight="bold" className="shrink-0 text-pin" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div id="card-button" className="mt-8 rounded-full bg-ink py-4 text-center text-lg font-semibold text-white">{play.card.button}</div>
            </div>
          </div>
        </section>

        <section className={`${WRAP} grid items-center gap-x-16 gap-y-10 py-24 lg:grid-cols-2 lg:py-32`}>
          <div>
            <h2 className={H2}>{agent.title}</h2>
            <p className={`mt-6 ${LEAD}`}>{agent.text}</p>
            <p className={`mt-4 ${LEAD}`}>{agent.text2}</p>
            <div className="mt-8 grid"><Code file="Terminal" code={agentCommands} copy={copy} /></div>
            <a href="#agent" className="mt-4 inline-flex min-h-11 items-center font-medium underline decoration-pin underline-offset-4 hover:text-pin">{agent.setup}</a>
          </div>
          <figure className="min-w-0 rounded-3xl bg-code p-2 text-zinc-100">
            <figcaption className="flex flex-wrap items-center justify-between gap-x-4 pl-4 text-sm text-zinc-300">
              {agent.caption}
              {note ? <CopyButton key={note.id} text={`${agent.prompt}\n${describe(note)}`} label={agent.copy} done={copy.copied} showLabel className="bg-white/10 px-4 text-white hover:bg-white/20 max-sm:my-2" /> : null}
            </figcaption>
            <pre tabIndex={0} className="max-h-[30rem] min-h-72 overflow-y-auto px-4 pt-3 pb-4 font-mono text-[13px] leading-6 break-words whitespace-pre-wrap">{note ? describe(note) : agent.empty}</pre>
          </figure>
        </section>

        <section className="border-t border-line">
          <div className={`${WRAP} grid gap-x-20 gap-y-14 py-24 lg:grid-cols-[1fr_1fr] lg:py-32`}>
            <div>
              <h2 className={H2}>{control.title}</h2>
              <p className={`mt-6 ${LEAD}`}>{control.text}</p>
              <div className="mt-9 grid w-fit grid-cols-3 gap-1.5">
                {pad.map(([edge, Icon, place]) => (
                  <button
                    key={edge}
                    type="button"
                    aria-label={control.pad[edge]}
                    title={control.pad[edge]}
                    onClick={() => dockToolbar(edge)}
                    className={`grid size-16 place-items-center rounded-2xl bg-white shadow-[0_0_0_1px_var(--color-line),0_2px_4px_rgb(26_21_35/0.05)] transition-[background-color,scale] duration-150 hover:bg-violet-50 active:scale-[0.96] ${place}`}
                  >
                    <Icon size={24} />
                  </button>
                ))}
              </div>
            </div>
            <dl className="grid content-start gap-8 sm:grid-cols-2 lg:pt-2">
              {control.list.map(([name, text]) => (
                <div key={name}>
                  <dt className="font-display text-xl font-semibold">{name}</dt>
                  <dd className="mt-2 leading-relaxed text-soft">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="tutorial" className="bg-white">
          <div className={`${WRAP} py-24 lg:py-32`}>
            <h2 className={H2}>{tutorial.title}</h2>
            <p className={`mt-6 max-w-[36rem] ${LEAD}`}>{tutorial.text}</p>
            <div className="mt-10 mb-14 grid grid-cols-[minmax(0,1fr)] items-center gap-x-14 gap-y-5 rounded-3xl bg-violet-100 p-6 sm:p-8 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <div>
                <h3 className="text-xl font-semibold">{tutorial.agentTitle}</h3>
                <p className="mt-1.5 leading-relaxed text-[#4a3f5c]">{tutorial.agentText}</p>
              </div>
              <CommandLine text={tutorial.agentPrompt} label={tutorial.copy} done={copy.copied} />
            </div>
            <ol>
              <Step number={1} text={tutorial.steps.install}>
                <CommandLine text={INSTALL} label={hero.copy} done={copy.copied} />
              </Step>
              <Step number={2} text={tutorial.steps.local}>
                <Code file="local-adapter.ts" code={localAdapter} copy={copy} />
              </Step>
              <Step number={3} text={tutorial.steps.render}>
                <Code file="app/feedback.tsx" code={feedbackLocal} copy={copy} />
              </Step>
              <Step number={4} text={tutorial.steps.backend}>
                <BackendTabs copy={tutorial.tabs} value={backend} onChange={setBackend} />
                {backend === "convex" ? (
                  <>
                    <Code file="convex/schema.ts" code={convexSchema} copy={copy} />
                    <Code file="convex/aiFeedback.ts" code={convexFunctions} copy={copy} />
                    <Code file="app/feedback.tsx" code={feedbackConvex} copy={copy} />
                    <p className="leading-relaxed text-soft">{tutorial.convexNote}</p>
                  </>
                ) : (
                  <>
                    <Code file="api-adapter.ts" code={apiAdapter} copy={copy} />
                    <p className="leading-relaxed text-soft">{tutorial.apiNote}</p>
                  </>
                )}
              </Step>
              <Step number={5} id="agent" text={tutorial.steps.agent}>
                <BackendTabs copy={tutorial.tabs} value={backend} onChange={setBackend} />
                {backend === "convex" ? (
                  <>
                    <Code file="convex/http.ts" code={convexHttp} copy={copy} />
                    <Code file="Terminal" code={agentSetupConvex} copy={copy} />
                    <p className="leading-relaxed text-soft">{tutorial.agentConvexNote}</p>
                  </>
                ) : (
                  <>
                    <Code file="app/api/feedback/agent/route.ts" code={agentRoute} copy={copy} />
                    <Code file="Terminal" code={agentSetupApi} copy={copy} />
                    <p className="leading-relaxed text-soft">{tutorial.agentApiNote}</p>
                  </>
                )}
                <p className="mt-2 leading-relaxed">{tutorial.agentUse}</p>
                <CommandLine text={tutorial.agentRule} label={tutorial.copy} done={copy.copied} />
              </Step>
              <Step number={6} text={tutorial.steps.who} />
            </ol>
          </div>
        </section>

        <section id="docs" className={`${WRAP} py-24 lg:py-32`}>
          <h2 className={H2}>{docs.title}</h2>
          <div className="mt-14 grid gap-16">
            <Rows title={docs.props} head={docs.head} rows={docs.propRows} />
            <Rows title={docs.adapter} head={docs.head} rows={docs.adapterRows} />
            <Rows title={docs.convex} head={docs.head} rows={docs.convexRows} />
            <Rows title={docs.commands} head={docs.head} rows={docs.commandRows} />
          </div>
        </section>

        <section className="border-t border-line">
          <div className={`${WRAP} grid gap-x-16 gap-y-10 py-24 lg:grid-cols-[22rem_1fr]`}>
            <h2 className={H2}>{faq.title}</h2>
            <dl className="grid gap-8">
              {faq.items.map(([question, answer]) => (
                <div key={question}>
                  <dt className="font-display text-xl font-semibold">{question}</dt>
                  <dd className="mt-2 max-w-[40rem] text-lg leading-relaxed text-soft">{answer}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <footer className={`${WRAP} flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-t border-line pt-8 pb-28 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:font-medium [&_a]:hover:text-pin`}>
        <a href="https://melvynx.com">{copy.footer.by}</a>
        <a href={NPM}>{copy.footer.npm}</a>
      </footer>

      {ready && store.current ? (
        <FeedbackToolbar adapter={store.current.adapter} path={copy.path} focusId={wide ? HERO_NOTE : null} storageKey="ai-feedback-site" />
      ) : null}
    </>
  );
}
