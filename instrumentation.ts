// Runs once when the Next.js server starts.
// Starts reading answers from the managers' phones (M91), if M91_SEND_LINK is set.

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startM91Poller } = await import("./lib/m91-poller");
  startM91Poller();
}
