# Notes for coding agents

Human approvals live in lib/approvals.ts.
- requestApproval(action) is where humans should be notified when an action needs approval. Look for the "Extension point" comment.
- resolveApproval(actionId, "approve" | "reject", decidedBy, note) must be called when a human answers, so the action runs (or not) and the ticket continues.
- Refunds of ₹2,000 or more and address changes are urgent (severity HIGH). Everything else is normal (MEDIUM). Never use CRITICAL.
- Secrets (API keys, send links) go in .env.local, never in code. Add any new variable to .env.example without a real value.
- Keep the dashboard Approvals page working, so approvals can be decided there too.
