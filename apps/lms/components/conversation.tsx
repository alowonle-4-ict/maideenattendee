import { PostAuthor } from "@/components/post-author";

export type ConversationMessage = { subject: string; body: string; sender_name: string; created_at: string };
export type ConversationReply = { id: string; body: string; author_name: string; author_is_staff: boolean; created_at: string };

/** A staff message and the private replies between one student and course staff. */
export function Conversation({ message, replies }: { message: ConversationMessage; replies: ConversationReply[] }) {
  return (
    <div className="space-y-4">
      <article className="space-y-3 rounded-xl border bg-card p-5">
        <PostAuthor name={message.sender_name || "Course staff"} staff at={message.created_at} />
        <h1 className="font-display text-2xl font-bold">{message.subject}</h1>
        <p className="whitespace-pre-wrap leading-relaxed">{message.body}</p>
      </article>
      {replies.length ? (
        <ol className="space-y-3" aria-label="Replies">
          {replies.map((r) => (
            <li key={r.id} className={`space-y-2 rounded-xl border p-4 ${r.author_is_staff ? "border-primary/30 bg-primary/5" : ""}`}>
              <PostAuthor name={r.author_name} staff={r.author_is_staff} at={r.created_at} />
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{r.body}</p>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
