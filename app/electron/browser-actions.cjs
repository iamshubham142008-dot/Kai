const { webTarget } = require("./policy.cjs");

function composeLink({ to = "", subject = "", body = "" }) {
  if (![to, subject, body].every(value => typeof value === "string"))
    throw Error("Invalid email fields.");
  if (to.length > 254 || (to && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)))
    throw Error("Enter one email address or leave To blank.");
  if (/[\u0000-\u001f\u007f]/.test(to + subject) || /\0/.test(body))
    throw Error("Remove control characters from this draft.");
  const url = new URL("https://mail.google.com/mail/");
  url.search = new URLSearchParams({ view: "cm", fs: "1", to, su: subject, body });
  if (url.href.length > 2000)
    throw Error("This draft is too long for a browser link. Copy the body and paste it into Gmail, or shorten it here.");
  return url.href;
}

function browserActions({ requirePermission, confirm, locate, launch, openExternal }) {
  return async function run(op, args) {
    requirePermission("internet");
    const spotify = op === "spotifyAction", gmail = op === "gmailDraft";
    const browser = spotify ? "default" : args.browser || "default";
    if (!["brave", "chrome", "edge", "default"].includes(browser))
      throw Error("Choose Brave, Chrome, Edge or your default browser.");
    if (browser !== "default") requirePermission("automation");
    let url;
    if (gmail) url = composeLink(args);
    else if (spotify) {
      const query = args.query;
      if (typeof query !== "string" || !query.trim() || query.length > 240 || /[\x00-\x1f]/.test(query) || /^\.{1,2}$/.test(query.trim()))
        throw Error("Enter a shorter song, artist or playlist name.");
      url = "https://open.spotify.com/search/" + encodeURIComponent(query.trim());
    } else if (op === "webAction") url = args.url;
    else throw Error("Unknown browser action.");
    url = webTarget(url, { allowLocal: true });
    let target = {brave:"Brave Browser",chrome:"Google Chrome",edge:"Microsoft Edge",default:"your default browser"}[browser];
    let executable;
    if (browser !== "default") {
      try { executable = await locate(browser); }
      catch {
        await confirm(target + " was not found. Use your default browser instead?", new URL(url).hostname);
        target = "your default browser";
      }
    }
    await confirm(gmail ? "Open this draft in Gmail?" : "Open in " + target + "?",
      gmail ? "To: " + (args.to || "(blank)") + "\nSubject: " + (args.subject || "(blank)") +
        "\n\nThe draft will be shared with Gmail through a link that may appear in browser history. You decide whether to send it in Gmail."
        : spotify ? "Search Spotify for “" + args.query + "”. Select a result to start playback." : url);
    if (executable) await launch(executable, [url]);
    else await openExternal(url);
    if (spotify) return "Sent your search to Spotify. Choose a result and press Play there.";
    return "Sent " + new URL(url).hostname + " to " + target + ".";
  };
}
module.exports = { browserActions, composeLink };
