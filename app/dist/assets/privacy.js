import { summarizeDroppedTurns } from "./kai-planner.js";

// Only model replies carry a scope. Commands, tool results and older unscoped
// messages remain visible in the UI but never become implicit model input.
export function modelContext(messages, engine, cloud, shareNotes) {
  const turns = messages.filter((turn) =>
    turn.role === "assistant" && turn.question && turn.engine === engine &&
    turn.modelReply === true && !turn.error && !turn.proposal &&
    (!cloud || shareNotes || !turn.usedNotes) &&
    typeof turn.content === "string" && turn.content.trim()
  );
  const recent = turns.slice(cloud ? -3 : -8);
  return {
    history: recent.flatMap(({ question, content }) => [
      { role: "user", content: question },
      { role: "assistant", content }
    ]),
    summary: cloud ? "" : summarizeDroppedTurns(turns.slice(0, -8)),
    requiresCloudMemory: cloud && recent.some((turn) => turn.usedNotes === true)
  };
}

export function persistedMessages(messages) {
  return messages.slice(-50).filter((message) => !message.ephemeral).map((message) => {
    if (!message.image) return message;
    const { image, ...rest } = message;
    return { ...rest, hadImage: true };
  });
}

export function pageOrigin(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.origin;
  } catch {
    // Empty and internal browser pages have no shareable origin.
  }
  return "";
}

export function checkRequest(state, id) {
  if (!id || state.busy !== id || state.cancelled === id) throw Error("Stopped");
}
