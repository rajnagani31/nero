import React from "react";
import { MessageSquare, ThumbsDown, ThumbsUp } from "lucide-react";
import { AnalyticsPanelShell } from "@/features/dashboard/components/AnalyticsPanelShell";
import type { CommentRatingsData } from "@/types/analytics";

interface CommentRatingsPanelProps {
  data: CommentRatingsData;
  onRetry?: () => void;
}

export const CommentRatingsPanel: React.FC<CommentRatingsPanelProps> =
  React.memo(({ data, onRetry }) => {
    const upvotes = typeof data?.upvotes === "number" ? data.upvotes : 0;
    const downvotes = typeof data?.downvotes === "number" ? data.downvotes : 0;
    const totalVotes = upvotes + downvotes;
    const mostUpvoted = Array.isArray(data?.most_upvoted_comments)
      ? data.most_upvoted_comments
      : [];
    const upvotePct =
      totalVotes > 0 ? Math.round((upvotes / totalVotes) * 100) : null;

    return (
      <AnalyticsPanelShell
        title="Comment ratings"
        icon={<MessageSquare className="h-4 w-4" aria-hidden="true" />}
        tooltip="Shows how users rated Nero's review comments (upvotes, downvotes, and most upvoted comments)."
        onRetry={onRetry}
        headerRight={
          upvotePct !== null ? (
            <span className="font-mono text-xs px-2 py-0.5 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-[var(--greptile-text-primary)]">
              {upvotePct}% Helpful
            </span>
          ) : undefined
        }
        headline={
          <div className="flex items-center gap-6 py-1 border-b border-[var(--greptile-border)]">
            <div className="flex items-center gap-2">
              <ThumbsUp
                className="h-3.5 w-3.5 text-[var(--greptile-text-muted)]"
                aria-hidden="true"
              />
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--greptile-text-muted)]">
                UPVOTES
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-[var(--greptile-text-primary)]">
                {upvotes}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ThumbsDown
                className="h-3.5 w-3.5 text-[var(--greptile-text-muted)]"
                aria-hidden="true"
              />
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--greptile-text-muted)]">
                DOWNVOTES
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-[var(--greptile-text-secondary)]">
                {downvotes}
              </span>
            </div>
          </div>
        }
        footer={
          <div className="space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--greptile-text-muted)]">
              Most Upvoted Comments
            </div>
            {mostUpvoted.length > 0 ? (
              <div className="space-y-2">
                {mostUpvoted.map((comment) => (
                  <div
                    key={comment.id}
                    className="p-2.5 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--greptile-text-primary)] truncate">
                        {comment.title}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--greptile-text-primary)] shrink-0 tabular-nums">
                        <ThumbsUp
                          className="h-3 w-3 text-[var(--greptile-text-muted)]"
                          aria-hidden="true"
                        />
                        <span>+{comment.upvotes}</span>
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-[var(--greptile-text-muted)] truncate">
                      {comment.file_path}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 text-center border border-dashed border-[var(--greptile-border)] rounded-none text-xs font-mono text-[var(--greptile-text-muted)]">
                No data available
              </div>
            )}
          </div>
        }
      >
        {totalVotes === 0 ? (
          <div className="h-[180px] flex items-center justify-center text-xs font-mono text-[var(--greptile-text-muted)]">
            No comment ratings yet
          </div>
        ) : (
          <div className="h-[180px] flex flex-col justify-center space-y-4 px-1">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[var(--greptile-text-secondary)]">
                  Upvotes ({upvotes})
                </span>
                <span className="text-[var(--greptile-text-primary)] tabular-nums">
                  {Math.round((upvotes / totalVotes) * 100)}%
                </span>
              </div>
              <div className="h-2.5 w-full bg-[var(--greptile-surface-2)] border border-[var(--greptile-border)]">
                <div
                  className="h-full bg-[#FFFFFF]"
                  style={{ width: `${(upvotes / totalVotes) * 100}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[var(--greptile-text-secondary)]">
                  Downvotes ({downvotes})
                </span>
                <span className="text-[var(--greptile-text-muted)] tabular-nums">
                  {Math.round((downvotes / totalVotes) * 100)}%
                </span>
              </div>
              <div className="h-2.5 w-full bg-[var(--greptile-surface-2)] border border-[var(--greptile-border)]">
                <div
                  className="h-full bg-[#5A5A5A]"
                  style={{ width: `${(downvotes / totalVotes) * 100}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </AnalyticsPanelShell>
    );
  });

CommentRatingsPanel.displayName = "CommentRatingsPanel";
