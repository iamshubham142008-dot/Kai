# Kai 1.3.4 for Windows

Open Kai from the existing desktop shortcut. This upgrade uses the installed Electron and Python runtimes. Windows file properties and the original uninstaller may still show 1.0.0. Check **Settings → General → About Kai** for the app version.

## Open sites and draft mail

Type one request at a time in Home. You can also open **Commands** to choose a shortcut. With voice input, check the transcript and press Send. Kai recognizes supported commands before asking a model. A general chat reply cannot execute an action. These actions need no screenshot or camera access.

| Try this | What happens |
| --- | --- |
| `open youtube on google chrome` | Review the destination. Kai asks Chrome to open YouTube. Edge and your default browser are supported too. |
| `search YouTube for watercolor tutorials` | Opens YouTube search results. |
| `open Gmail` | Opens Gmail in the browser. Sign in there if needed. |
| `write an email to alex@example.com asking for an update` | Opens the editor. Select **Write with Kai**, check the suggested wording and edit it. |
| `open Gmail and write an email to alex@example.com saying See you tomorrow!` | Fills the message directly. No AI call is needed. |
| `play morning jazz on Spotify` | Opens Spotify search results. Choose the track and press Play in Spotify. Kai cannot start a particular track automatically. |

**Permissions.** Approve **Weather and web** for links and **Apps and folders** when requesting a specific browser. You can turn them off in **Settings → Privacy**. If Chrome or Edge is missing, Kai asks before using the default browser. Check the destination in the confirmation before continuing.

**Drafts.** You can type everything manually. The optional **Write with Kai** button sends instructions, subject and message to the model shown in the editor. Names alone do not supply an address. Check the To field, subject and message, mark the review box, then select **Open Gmail**. Confirm the handoff, check the signed-in Google account, and send from Gmail yourself. The compose link includes the draft and can remain in your browser history. Avoid sensitive details. For a long message, copy it and paste it into Gmail. Closing the editor discards unsaved edits. Kai does not read your inbox or send email.

## Choose an AI model

Click the model name at the top or go to **Settings → AI models**.

- **Local** uses Ollama on this PC. Choose Qwen 2.5 VL 3B for lower memory use or 7B for a larger model. Kai preserves a saved model choice. If the connection is offline, click **Start or install** and then **Verify**. Use **Test reply** to check actual generation. The local test sends a short prompt without history, images or saved memories.
- **Cloud** supports OpenAI, Google Gemini, Anthropic Claude, DeepSeek, xAI Grok, Mistral, Groq and NVIDIA NIM (`build.nvidia.com`, `nvapi-...` keys). Choose the provider first, paste its API key, and click **Load models / test key**. Choose an available chat model or enter its model ID, then click **Save & activate**. The provider can charge for API usage. Listing models checks account access. A model may have additional access or image restrictions. A saved key alone does not prove it works.
- To switch back, select **Local → Use local**. To delete a saved key, select its provider in **Cloud → Remove key** and confirm. Removing a key from Kai does not revoke it at the provider.

## Privacy

- Keys are encrypted for the current Windows user through Electron safeStorage. Keep keys out of chat and the model ID field. The app never needs your API key in a chat message.
- Cloud requests send the current prompt and up to three recent successful text turns from that provider and model. Switching models separates context. New chat clears the current conversation. Pinned memory is added only to local AI when enabled. Text you paste or type is part of the prompt.
- Images appear for review before you send them. An additional prompt names the provider before a cloud upload. Cloud dictation waits for a manual send. A provider receives the transcript, not the microphone recording.
- Weather searches and forecasts use Open-Meteo. Browser links, screen capture, app launches, media and power controls have separate permissions in **Settings → Privacy**. Cloud AI is controlled separately on the AI models tab. Local AI does not turn off weather or other network features you enable.
- Memory, preferences and protected keys are separate from the app files under %LOCALAPPDATA%\Kai\config. Keep storage.key with kai.sqlite. Memory exports are unencrypted JSON. Import adds entries and can duplicate them.

## Everyday controls

- Enter sends a message. Shift + Enter adds a line. Reverse them in General. Use **Commands** or type / outside a text field. Try **24 * 7**, **10 km to mi**, **/note Review chapter 3**, **/reminder 20m Stretch**, or **/vitals**.
- Use **Take a note**, **Set timer**, or **Reminder** from Home. Keep Kai running for scheduled alerts. You can enable closing to the tray in General. Use the tray menu to quit.
- Use the plus button, paste, or drop an image. Drag the companion to rotate it, scroll to zoom, and double-click to reset. Use Appearance to choose light, dark or system mode, five accents, chat text size, motion, panel visibility, clock and opacity. In a small window, open Workspace for your projects, reminders and workflow cards. Use Browser to browse the web and Activity to view recent events.
- Ctrl + Shift + Space starts voice input. In Voice settings, check microphone and speaker readiness independently. Use Test transcript for input and Preview voice for output. Camera settings include hand tracking and a gesture guide. Hiding the preview keeps the camera on. Use the active sensor button to stop, or minimize Kai.
- **Settings → Diagnostics → Run checks** verifies local dependencies. If the worker stops, use **Restart backend**. For an answer that failed, use **Edit & retry**.
- Local **/suggest** can propose supported commands. Review them carefully. Cloud text cannot trigger these proposals. Notepad asks before saving a new file under Documents\Kai Notes.

## Upgrade and recovery

The Windows x64 ZIP includes the application and its runtimes for a new installation. Extract it and run Install.ps1. The separate update ZIP requires a working Kai 1.0.0–1.0.2, 1.1.0, 1.2.0, or 1.3.0–1.3.3 installation. Quit Kai through Settings → General → Quit Kai, extract the entire update and run Install-Kai.ps1 in PowerShell. Neither package includes Ollama model weights, optional voice downloads or account keys.

The updater verifies the files and keeps your previous app directory under %LOCALAPPDATA%\Programs\Kai\resources as app-backup- followed by a unique ID. To undo an update, quit Kai, rename the current app directory to a spare name and rename the matching backup to app. Keep the config folder intact.
