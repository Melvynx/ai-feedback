import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { layoutOf } from "../context";
import type { FeedbackRecord, FeedbackViewer } from "../types";
import {
  CheckIcon,
  ReopenIcon,
  SendIcon,
  SpinnerIcon,
  TrashIcon,
  XIcon,
} from "./icons";
import {
  Avatar,
  CARD_WIDTH,
  cn,
  EASE,
  FIELD,
  FOCUS_RING,
  formatDate,
  popIn,
  PRESS,
  SURFACE,
  SwapIcon,
} from "./ui";

/** Where it was written, on hover: `427 × 924 · Safari 18.5 · iOS 18.5`. */
function screenTitle({ viewportWidth, viewportHeight, context }: FeedbackRecord) {
  const size = `${viewportWidth} × ${viewportHeight}`;
  return [size, context?.browser, context?.os].filter(Boolean).join(" · ");
}

/** One feedback opened from its pin: text, thread, reply box and actions. */
export function FeedbackCard(props: {
  record: FeedbackRecord;
  number: number;
  viewer: FeedbackViewer | null;
  style: CSSProperties;
  busy: boolean;
  replying: boolean;
  onClose: () => void;
  onDelete: () => void;
  onToggleStatus: () => void;
  onReply: (text: string) => Promise<unknown>;
}) {
  const { record, viewer } = props;
  const reduceMotion = useReducedMotion();
  const [reply, setReply] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  // The author and admins can both write in the thread.
  const isOwnerOrAdmin = Boolean(
    viewer && (viewer.isAdmin || viewer.id === record.author.id),
  );
  const resolved = record.status === "resolved";
  const replies = record.replies ?? [];

  // Deleting asks for a second click, which expires after a few seconds.
  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDelete(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  // Keep the newest reply in view.
  useEffect(() => {
    const thread = threadRef.current;
    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [replies.length]);

  const sendReply = async () => {
    const value = reply.trim();
    if (!value || props.replying) return;
    try {
      await props.onReply(value);
      setReply("");
    } catch {
      // The toolbar already shows the error.
    }
  };

  return (
    <motion.section
      {...popIn(reduceMotion)}
      aria-label={`Feedback #${props.number}`}
      className={cn(
        "absolute flex flex-col gap-2.5 rounded-[20px] p-3",
        SURFACE,
      )}
      style={{
        transformOrigin: "top left",
        ...props.style,
        width: CARD_WIDTH,
        pointerEvents: "auto",
      }}
    >
      <div className="flex items-center gap-2">
        <Avatar
          name={record.author.name}
          image={record.author.image}
          isAdmin={viewer?.isAdmin && viewer.id === record.author.id}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">
            <span className="tabular-nums">#{props.number}</span> ·{" "}
            {record.author.name}
          </p>
          <p className="flex min-w-0 items-center gap-1.5 text-[11px] text-zinc-400">
            <span className="truncate" title={screenTitle(record)}>
              {formatDate(record.createdAt)} · {layoutOf(record.viewportWidth)}{" "}
              {record.viewportWidth}px
            </span>
            {resolved ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white/10 px-1.5 text-zinc-300">
                <CheckIcon className="size-3" />
                Resolved
              </span>
            ) : null}
          </p>
        </div>
        <button
          type="button"
          onClick={props.onClose}
          title="Close"
          aria-label="Close this feedback"
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white",
            PRESS,
            FOCUS_RING,
          )}
        >
          <XIcon className="size-4" />
        </button>
      </div>
      <p className="text-[13px] leading-relaxed text-pretty whitespace-pre-wrap text-zinc-100">
        {record.text || "(drawing, no text)"}
      </p>
      {replies.length ? (
        <div
          ref={threadRef}
          className="relative -mx-1 flex max-h-60 flex-col gap-3 overflow-y-auto overscroll-contain border-t border-white/10 px-1 pt-3"
        >
          <AnimatePresence initial={false}>
            {replies.map((item) => (
              <motion.div
                key={item.id}
                initial={
                  reduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: 6, filter: "blur(4px)" }
                }
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                transition={{ duration: 0.3, ease: EASE }}
                className="flex gap-2"
              >
                <Avatar
                  name={item.author.name}
                  image={item.author.image}
                  isAdmin={item.isAdmin}
                  isAgent={item.isAgent}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <span className="truncate font-semibold text-zinc-200">
                      {item.author.name}
                    </span>
                    {item.isAgent || item.isAdmin ? (
                      <span className="sr-only">
                        {item.isAgent ? "(agent)" : "(admin)"}
                      </span>
                    ) : null}
                    <span className="shrink-0">
                      {formatDate(item.createdAt)}
                    </span>
                  </p>
                  <p className="text-[13px] leading-relaxed text-pretty whitespace-pre-wrap text-zinc-100">
                    {item.text}
                  </p>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      ) : null}
      {isOwnerOrAdmin ? (
        <form
          className="flex items-end gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            void sendReply();
          }}
        >
          <textarea
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void sendReply();
              }
            }}
            maxLength={2000}
            rows={1}
            aria-label="Reply"
            placeholder="Reply…"
            className={cn(
              FIELD,
              "max-h-32 min-h-[34px] flex-1 resize-y py-1.5",
            )}
          />
          <button
            type="submit"
            title="Send reply"
            aria-label="Send reply"
            aria-busy={props.replying}
            disabled={props.replying || !reply.trim()}
            className={cn(
              "flex size-[34px] shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-50",
              PRESS,
              FOCUS_RING,
            )}
          >
            <SwapIcon id={props.replying ? "loading" : "send"}>
              {props.replying ? (
                <SpinnerIcon className="size-4 animate-spin" />
              ) : (
                <SendIcon className="size-4" />
              )}
            </SwapIcon>
          </button>
        </form>
      ) : null}
      {isOwnerOrAdmin ? (
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            disabled={props.busy}
            onClick={
              confirmDelete ? props.onDelete : () => setConfirmDelete(true)
            }
            className={cn(
              "flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium disabled:opacity-50",
              PRESS,
              FOCUS_RING,
              confirmDelete
                ? "bg-red-500/20 text-red-200 hover:bg-red-500/30"
                : "text-zinc-400 hover:bg-red-500/15 hover:text-red-300",
            )}
          >
            <TrashIcon className="size-3.5" />
            <span aria-live="polite">
              {confirmDelete ? "Click again to delete" : "Delete"}
            </span>
          </button>
          {viewer?.isAdmin ? (
            <button
              type="button"
              disabled={props.busy}
              onClick={props.onToggleStatus}
              className={cn(
                "flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[12px] font-medium hover:bg-white/20 disabled:opacity-50",
                PRESS,
                FOCUS_RING,
              )}
            >
              <SwapIcon id={resolved ? "reopen" : "resolve"}>
                {resolved ? (
                  <ReopenIcon className="size-3.5" />
                ) : (
                  <CheckIcon className="size-3.5" />
                )}
              </SwapIcon>
              {resolved ? "Reopen" : "Resolve"}
            </button>
          ) : null}
        </div>
      ) : null}
    </motion.section>
  );
}
